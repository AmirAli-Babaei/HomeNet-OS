// LAB_ONLY: authoritative gateway-config backup, diff, validation, and restore preview.
// Builds on backup.cjs (secret-stripped, SHA-256-verified bundles). No device I/O.
'use strict';

const {
  createBackup,
  previewRestore,
  stripSecrets,
  canonicalString,
  sha256Hex,
  isSecretKey,
  redactCredentialString,
  containsSecretMaterial,
  SECRET_MASK,
  MAX_DEPTH,
} = require('./backup.cjs');
const usability = require('./core/usability-view.js');

const MASK = SECRET_MASK;
// 'strict' is offered by the panel (first WAN only); rejecting it here
// made backups of a panel-created config unrestorable.
const WAN_MODES = new Set(['failover', 'weighted', 'latency', 'strict']);
const SECRET_HANDLING = 'preserved-from-active-on-restore-or-reenter';
// Explicit scope of every bundle this module creates/previews: shareable
// and configuration-only, never a full (secret-bearing) recovery.
const SCOPE_FIELDS = {
  confidentiality: 'shareable',
  recoveryScope: 'configuration-only',
  fullRecovery: false,
  shareable: true,
  secretsIncluded: false,
  secretHandling: SECRET_HANDLING,
};

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function safeSet(obj, key, value) {
  if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
    Object.defineProperty(obj, key, {
      value, enumerable: true, writable: true, configurable: true,
    });
  } else {
    obj[key] = value;
  }
}

function deepClone(value, depth = 0) {
  if (depth > MAX_DEPTH) return MASK;
  if (Array.isArray(value)) return value.map((item) => deepClone(item, depth + 1));
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value)) safeSet(out, key, deepClone(value[key], depth + 1));
    return out;
  }
  return value;
}

function safeCanonical(value) {
  try {
    return canonicalString(value);
  } catch {
    return null;
  }
}

// Deep-clone a value for display in a diff, masking every secret-key value.
// `key` is the key under which `value` itself sits (if any).
function maskedValue(value, key, depth = 0) {
  if (key !== undefined && isSecretKey(key)) return MASK;
  if (depth > MAX_DEPTH) return MASK;
  // Credential-bearing strings leak even under innocent keys.
  if (typeof value === 'string') return redactCredentialString(value);
  if (Array.isArray(value)) return value.map((item) => maskedValue(item, undefined, depth + 1));
  if (isPlainObject(value)) {
    const out = {};
    for (const k of Object.keys(value)) safeSet(out, k, maskedValue(value[k], k, depth + 1));
    return out;
  }
  return value;
}

function configDigest(config) {
  return sha256Hex(canonicalString(stripSecrets(config === undefined ? null : config)));
}

function diffConfig(before, after) {
  const diff = { added: [], removed: [], modified: [], unchanged: [] };

  function walk(path, b, a, hasBefore, hasAfter, key, depth = 0) {
    if (!hasBefore) {
      // Added subtree: report once at its root path, secrets masked inside.
      diff.added.push({ path, value: maskedValue(a, key) });
      return;
    }
    if (!hasAfter) {
      diff.removed.push({ path, value: maskedValue(b, key) });
      return;
    }
    if (depth > MAX_DEPTH) {
      const same = safeCanonical(b) !== null && safeCanonical(b) === safeCanonical(a);
      if (same) { if (path) diff.unchanged.push(path); }
      else diff.modified.push({ path, before: maskedValue(b, key), after: maskedValue(a, key) });
      return;
    }
    if (isPlainObject(b) && isPlainObject(a)) {
      const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort();
      if (keys.length === 0) {
        if (path) diff.unchanged.push(path);
        return;
      }
      for (const k of keys) {
        walk(path ? `${path}.${k}` : k, b[k], a[k], Object.hasOwn(b, k), Object.hasOwn(a, k), k, depth + 1);
      }
      return;
    }
    if (Array.isArray(b) && Array.isArray(a)) {
      // Order-sensitive: compare index-wise; extra indices are added/removed.
      if (b.length === 0 && a.length === 0) {
        if (path) diff.unchanged.push(path);
        return;
      }
      const len = Math.max(b.length, a.length);
      for (let i = 0; i < len; i += 1) {
        walk(`${path}[${i}]`, b[i], a[i], i < b.length, i < a.length, undefined, depth + 1);
      }
      return;
    }
    if (Object.is(b, a)
        || (b !== undefined && a !== undefined
          && safeCanonical(b) !== null && safeCanonical(b) === safeCanonical(a))) {
      if (path) diff.unchanged.push(path);
      return;
    }
    diff.modified.push({ path, before: maskedValue(b, key), after: maskedValue(a, key) });
  }

  walk('', before, after, before !== undefined, after !== undefined, undefined);
  return diff;
}

function validateGatewayConfig(config) {
  const errors = [];
  const add = (code) => { if (!errors.includes(code)) errors.push(code); };

  if (!isPlainObject(config)) {
    return { ok: false, errors: ['INVALID_CONFIG'] };
  }
  if (config.schema !== 2) add('UNSUPPORTED_CONFIG_SCHEMA');

  if (!isPlainObject(config.wan)) {
    add('INVALID_WAN');
  } else {
    if (Object.hasOwn(config.wan, 'mode') && config.wan.mode !== undefined
        && !WAN_MODES.has(config.wan.mode)) {
      add('INVALID_WAN_MODE');
    }
    if (Object.hasOwn(config.wan, 'weights') && config.wan.weights !== undefined) {
      const weights = config.wan.weights;
      if (!Array.isArray(weights)
          || weights.some((w) => typeof w !== 'number' || !Number.isFinite(w) || w <= 0)) {
        add('INVALID_WEIGHTS');
      }
    }
  }
  // Tolerate a top-level weights array too, validating it the same way.
  if (Object.hasOwn(config, 'weights') && config.weights !== undefined) {
    const weights = config.weights;
    if (!Array.isArray(weights)
        || weights.some((w) => typeof w !== 'number' || !Number.isFinite(w) || w <= 0)) {
      add('INVALID_WEIGHTS');
    }
  }

  if (!Array.isArray(config.devices)) {
    add('INVALID_DEVICES');
  } else if (config.devices.length > 10000) {
    add('TOO_MANY_DEVICES');
  } else {
    const seen = new Set();
    for (const device of config.devices) {
      const id = isPlainObject(device) ? device.id : undefined;
      const present = (typeof id === 'string' && id.length > 0)
        || (typeof id === 'number' && Number.isFinite(id));
      if (!present) {
        add('MISSING_DEVICE_ID');
        continue;
      }
      const marker = `${typeof id}:${String(id)}`;
      if (seen.has(marker)) add('DUPLICATE_DEVICE_ID');
      seen.add(marker);
    }
  }

  return { ok: errors.length === 0, errors };
}

function createAuthoritativeBackup({ config, revision, createdAt, target } = {}) {
  if (!Number.isInteger(revision) || revision < 0) {
    throw new Error('INVALID_REVISION');
  }
  // Never label a corrupted/invalid active config as an authoritative
  // backup: it would preview as unrestorable only when needed most.
  const validation = validateGatewayConfig(config);
  if (!validation.ok) {
    throw new Error(`INVALID_ACTIVE_CONFIG:${validation.errors.join(',')}`);
  }
  const bundle = createBackup(
    { 'config.json': config },
    {
      createdAt,
      target,
      meta: {
        kind: 'authoritative-config',
        configRevision: revision,
        configSchema: config.schema,
        configDigest: configDigest(config),
        source: 'active-configuration',
        confidentiality: SCOPE_FIELDS.confidentiality,
        recoveryScope: SCOPE_FIELDS.recoveryScope,
        fullRecovery: false,
        secretsIncluded: false,
      },
    },
  );
  // Secret stripping/masking must not silently corrupt the config
  // (e.g. credential-looking device ids collapsing to duplicates).
  const strippedValidation = validateGatewayConfig(extractBackupConfig(bundle));
  if (!strippedValidation.ok) {
    throw new Error(`INVALID_ACTIVE_CONFIG:${strippedValidation.errors.join(',')}`);
  }
  return bundle;
}

function extractBackupConfig(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) return null;
  if (!bundle.files || typeof bundle.files !== 'object' || Array.isArray(bundle.files)) return null;
  return bundle.files['config.json'] ?? null;
}

function affectedSubsystems(config, backupConfig, diff) {
  if (isPlainObject(config) && isPlainObject(backupConfig)) {
    const keys = [...new Set([...Object.keys(config), ...Object.keys(backupConfig)])].sort();
    return keys.filter((k) => {
      const inBefore = Object.hasOwn(config, k);
      const inAfter = Object.hasOwn(backupConfig, k);
      if (inBefore !== inAfter) return true;
      return safeCanonical(config[k]) !== safeCanonical(backupConfig[k]);
    });
  }
  const changed = new Set();
  for (const entry of [...diff.added, ...diff.removed, ...diff.modified]) {
    const top = entry.path.split(/[.[]/)[0];
    if (top) changed.add(top);
  }
  if (changed.size === 0) {
    const plain = isPlainObject(backupConfig) ? backupConfig
      : (isPlainObject(config) ? config : null);
    if (plain) return Object.keys(plain).sort();
  }
  return [...changed].sort();
}

// Validate bundle meta against the actual config. SHA-256 proves the
// bundle is self-consistent, not that its meta tells the truth: a crafted
// bundle can carry a valid digest over a lying revision/digest/schema.
function metaErrors(bundle, backupConfig) {
  const errors = [];
  if (!Object.hasOwn(bundle, 'meta')) return errors; // legacy: warning only
  const meta = bundle.meta;
  if (!isPlainObject(meta) || meta.kind !== 'authoritative-config') {
    errors.push('INVALID_BACKUP_META');
    return errors;
  }
  if (!Number.isInteger(meta.configRevision) || meta.configRevision < 0) {
    errors.push('INVALID_BACKUP_REVISION');
  }
  if (typeof meta.configDigest !== 'string'
      || !isPlainObject(backupConfig)
      || meta.configDigest !== configDigest(backupConfig)) {
    errors.push('META_DIGEST_MISMATCH');
  }
  if (Object.hasOwn(meta, 'configSchema') && isPlainObject(backupConfig)
      && meta.configSchema !== backupConfig.schema) {
    errors.push('META_SCHEMA_MISMATCH');
  }
  if ((Object.hasOwn(meta, 'recoveryScope') && meta.recoveryScope !== SCOPE_FIELDS.recoveryScope)
      || (Object.hasOwn(meta, 'confidentiality') && meta.confidentiality !== SCOPE_FIELDS.confidentiality)
      || (Object.hasOwn(meta, 'fullRecovery') && meta.fullRecovery !== false)
      || (Object.hasOwn(meta, 'secretsIncluded') && meta.secretsIncluded !== false)) {
    errors.push('INCONSISTENT_RECOVERY_SCOPE');
  }
  return errors;
}

function previewAuthoritativeBackup(bundle, { config, revision } = {}) {
  try {
    const integrity = previewRestore(bundle, { 'config.json': config });
    if (!integrity.ok) {
      return {
        ok: false, error: integrity.error, errors: [integrity.error],
        containsSecrets: Boolean(bundle?.containsSecrets),
        confidentiality: null, recoveryScope: null, fullRecovery: false,
        shareable: false, secretsIncluded: Boolean(bundle?.containsSecrets),
      };
    }

    const backupConfig = extractBackupConfig(bundle);
    const errors = [];
    const filePaths = Object.keys(bundle.files);
    if (!Object.hasOwn(bundle.files, 'config.json')) errors.push('MISSING_CONFIG');
    if (filePaths.some((path) => path !== 'config.json')) errors.push('UNEXPECTED_FILES');
    errors.push(...validateGatewayConfig(backupConfig).errors);
    errors.push(...metaErrors(bundle, backupConfig));

    const meta = isPlainObject(bundle.meta) ? bundle.meta : null;
    const backupRevision = meta && Number.isInteger(meta.configRevision)
      ? meta.configRevision : null;
    const warnings = [];
    if (backupRevision !== null && Number.isInteger(revision) && backupRevision < revision) {
      warnings.push('BACKUP_REVISION_OLDER');
    }
    if (backupRevision !== null && Number.isInteger(revision) && backupRevision > revision) {
      // From another gateway or a reset revision counter: restoring is
      // allowed only with explicit confirm, never silently "newer".
      warnings.push('BACKUP_REVISION_NEWER');
    }
    if (!meta) warnings.push('NO_REVISION_METADATA');
    // Always: this bundle has no secrets and is not a full recovery.
    warnings.push('SECRETS_NOT_INCLUDED');

    const diff = diffConfig(config, backupConfig);
    return {
      ok: errors.length === 0,
      errors,
      warnings,
      currentRevision: revision ?? null,
      backupRevision,
      schemaVersion: bundle.schema,
      configSchema: (isPlainObject(backupConfig) ? backupConfig.schema : undefined)
        ?? meta?.configSchema ?? null,
      createdAt: bundle.createdAt,
      target: bundle.target,
      containsSecrets: false,
      ...SCOPE_FIELDS,
      affectedSubsystems: affectedSubsystems(config, backupConfig, diff),
      diff,
    };
  } catch (err) {
    const raw = (err && typeof err.message === 'string' && err.message) || 'INVALID_BUNDLE';
    // Never echo arbitrary exception text (could carry config fragments).
    const error = /^[A-Z][A-Z0-9_]*$/.test(raw) ? raw : 'INVALID_BUNDLE';
    return { ok: false, error, errors: [error] };
  }
}

function mergePreservedSecrets(active, restored) {
  // Restoring a shareable (secret-free) bundle onto the same gateway
  // preserves secrets from the active config. Identity matters: array
  // elements carrying an id inherit secrets only from the active element
  // with the same id, never from whichever element sat at their index
  // (reordering devices/profiles must not swap their credentials).
  function merge(a, r, depth) {
    if (depth > MAX_DEPTH) return deepClone(r);
    if (typeof r === 'string' && r.includes(MASK)
        && typeof a === 'string' && containsSecretMaterial(a)) {
      // Credential string was masked out of the shareable bundle.
      return a;
    }
    if (isPlainObject(a) && isPlainObject(r)) {
      const out = {};
      for (const key of Object.keys(r)) {
        if (Object.hasOwn(a, key)) {
          // A masked secret placeholder means "not in the bundle":
          // keep the active secret instead of applying the mask.
          if (isSecretKey(key) && r[key] === MASK) safeSet(out, key, deepClone(a[key]));
          else safeSet(out, key, merge(a[key], r[key], depth + 1));
        } else {
          safeSet(out, key, deepClone(r[key]));
        }
      }
      for (const key of Object.keys(a)) {
        if (Object.hasOwn(r, key)) continue;
        if (isSecretKey(key)) safeSet(out, key, deepClone(a[key]));
        // Credential-bearing strings under innocent keys (masked out of
        // the bundle) are preserved; whole missing subsystems are not
        // resurrected just because they once contained a secret.
        else if (typeof a[key] === 'string' && containsSecretMaterial(a[key])) {
          safeSet(out, key, a[key]);
        }
      }
      return out;
    }
    if (Array.isArray(a) && Array.isArray(r)) {
      const idOf = (item) => (isPlainObject(item)
        && (typeof item.id === 'string' || typeof item.id === 'number')
        ? `${typeof item.id}:${String(item.id)}` : null);
      const activeById = new Map();
      for (const item of a) {
        const id = idOf(item);
        if (id !== null && !activeById.has(id)) activeById.set(id, item);
      }
      const anyIds = activeById.size > 0 || r.some((item) => idOf(item) !== null);
      // Restored length wins (active-only elements are not added).
      return r.map((item, i) => {
        if (anyIds) {
          const id = idOf(item);
          const match = id !== null ? activeById.get(id) : undefined;
          return match !== undefined ? merge(match, item, depth + 1) : deepClone(item);
        }
        return i < a.length ? merge(a[i], item, depth + 1) : deepClone(item);
      });
    }
    return deepClone(r);
  }
  return merge(active, restored, 0);
}

// --- HN-N3 stretch: compatibility, redaction, history, device summary ---

// Deep-redact a value for diagnostics/diff display: secret-key values are
// masked, and credential-bearing strings (proxy links, UUIDs, bearer tokens)
// are masked wherever they appear, even under innocent keys.
function redactSecrets(value, key, depth = 0) {
  if (key !== undefined && isSecretKey(key)) return MASK;
  if (depth > MAX_DEPTH) return MASK;
  if (typeof value === 'string') return redactCredentialString(value);
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, undefined, depth + 1));
  if (isPlainObject(value)) {
    const out = {};
    for (const k of Object.keys(value)) safeSet(out, k, redactSecrets(value[k], k, depth + 1));
    return out;
  }
  return value;
}

// Backup compatibility checker: answers "can this bundle be restored onto
// the current gateway?" without mutating anything. Every check is explicit;
// SHA-256 proves integrity only, never source authenticity.
function checkBackupCompatibility(bundle, { config, revision } = {}) {
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: Boolean(ok), detail: detail ?? null });
  if (!isPlainObject(bundle)) {
    add('bundle-shape', false, 'INVALID_BUNDLE');
    return {
      compatible: false, checks, errors: ['INVALID_BUNDLE'], warnings: [],
      confidentiality: null, recoveryScope: null, fullRecovery: false,
      shareable: false, secretsIncluded: false,
    };
  }
  let integrity;
  try {
    integrity = previewRestore(bundle, {});
  } catch {
    integrity = { ok: false, error: 'INVALID_BUNDLE' };
  }
  add('integrity-sha256', integrity.ok, integrity.ok ? null : integrity.error);
  add('bundle-schema', bundle.schema === 1, bundle.schema ?? null);
  const backupConfig = extractBackupConfig(bundle);
  add('config-present', isPlainObject(backupConfig), backupConfig === null ? 'MISSING_CONFIG' : null);
  const filePaths = isPlainObject(bundle.files) ? Object.keys(bundle.files) : [];
  add('single-config-file',
    filePaths.length === 1 && filePaths[0] === 'config.json',
    filePaths.length === 1 ? null : 'UNEXPECTED_FILES');
  const validation = isPlainObject(backupConfig)
    ? validateGatewayConfig(backupConfig) : { ok: false, errors: ['INVALID_CONFIG'] };
  add('config-schema', isPlainObject(backupConfig) && backupConfig.schema === 2,
    isPlainObject(backupConfig) ? (backupConfig.schema ?? null) : null);
  add('config-validation', validation.ok, validation.errors.length ? validation.errors : null);
  const meta = isPlainObject(bundle.meta) ? bundle.meta : null;
  // No meta (legacy bundle) is a warning; meta that lies about the
  // config it describes makes the bundle incompatible, not just noted.
  const metaErrs = integrity.ok ? metaErrors(bundle, backupConfig) : [];
  add('meta-digest', metaErrs.length === 0,
    meta ? (metaErrs.length ? metaErrs : null) : 'NO_META');
  add('recovery-scope', integrity.ok && integrity.recoveryScope === SCOPE_FIELDS.recoveryScope,
    integrity.ok ? integrity.recoveryScope : (integrity.error ?? null));
  const warnings = [];
  if (!meta) warnings.push('NO_REVISION_METADATA');
  else if (Number.isInteger(meta.configRevision) && Number.isInteger(revision)
      && meta.configRevision < revision) warnings.push('BACKUP_REVISION_OLDER');
  else if (Number.isInteger(meta.configRevision) && Number.isInteger(revision)
      && meta.configRevision > revision) warnings.push('BACKUP_REVISION_NEWER');
  warnings.push('SECRETS_NOT_INCLUDED');
  if (bundle.encrypted) warnings.push('ENCRYPTED_BUNDLE_UNSUPPORTED');
  const errors = checks.filter((c) => !c.ok).map((c) => c.id);
  if (bundle.encrypted && !errors.includes('encrypted-bundle')) errors.push('encrypted-bundle');
  return {
    // "Compatible" means restorable as configuration-only; it never
    // implies full recovery (see recoveryScope/fullRecovery below).
    compatible: errors.length === 0,
    checks,
    errors,
    warnings,
    currentRevision: revision ?? null,
    backupRevision: meta && Number.isInteger(meta.configRevision) ? meta.configRevision : null,
    bundleSchema: bundle.schema ?? null,
    configSchema: isPlainObject(backupConfig) ? (backupConfig.schema ?? null) : null,
    containsSecrets: Boolean(bundle.containsSecrets),
    ...(integrity.ok ? SCOPE_FIELDS : {
      confidentiality: null, recoveryScope: null, fullRecovery: false,
      shareable: false, secretsIncluded: Boolean(bundle.containsSecrets),
    }),
    createdAt: typeof bundle.createdAt === 'string' ? bundle.createdAt : null,
    target: typeof bundle.target === 'string' ? bundle.target : null,
  };
}

// Config history / last-known-good summary from the guest status payload.
// History entries are metadata (revision + timestamp) unless the guest
// embeds config content; content is never invented here.
function summarizeConfigHistory(statusResult) {
  const currentRevision = Number.isInteger(statusResult?.revision) ? statusResult.revision : null;
  const pending = Boolean(statusResult?.pending) || (statusResult?.pendingSeconds ?? null) !== null;
  const raw = Array.isArray(statusResult?.history) ? statusResult.history : [];
  const byRevision = new Map();
  for (const e of raw) {
    if (e && Number.isInteger(e.revision)) byRevision.set(e.revision, e);
  }
  const entries = [...byRevision.values()]
    .map((e) => ({
      revision: e.revision,
      at: typeof e.at === 'string' ? e.at : null,
      isCurrent: e.revision === currentRevision,
      configContent: isPlainObject(e.config) ? 'available-redacted' : 'UNAVAILABLE',
      ...(isPlainObject(e.config) ? { config: redactSecrets(e.config) } : {}),
    }))
    .sort((a, b) => a.revision - b.revision);
  // LKG: the confirmed-applied config. While a change is pending
  // confirmation, the previous history entry is the last known good.
  let lastKnownGood = null;
  if (currentRevision !== null && !pending) {
    lastKnownGood = { revision: currentRevision, basis: 'current-confirmed' };
  } else if (pending) {
    // The pending current revision is by definition not yet confirmed;
    // if history holds nothing older, LKG is unknown, not the pending
    // config itself.
    const prev = [...entries].reverse().find((e) => e.revision !== currentRevision);
    if (prev) {
      lastKnownGood = { revision: prev.revision, at: prev.at, basis: 'history-before-pending' };
    }
  } else if (entries.length) {
    const prev = entries[entries.length - 1];
    lastKnownGood = { revision: prev.revision, at: prev.at, basis: 'history' };
  }
  return {
    currentRevision,
    applyStatus: pending ? 'pending' : 'applied',
    entries,
    lastKnownGood,
    source: 'active-configuration',
  };
}

// Device list + policy summary derived ONLY from the active configuration.
// Live presence/traffic is not measured by this layer: reported UNAVAILABLE,
// never fabricated.
function devicePolicySummary(config) {
  const cfg = isPlainObject(config) ? config : {};
  const devices = Array.isArray(cfg.devices) ? cfg.devices : [];
  const groups = Array.isArray(cfg.groups) ? cfg.groups : [];
  const rules = Array.isArray(cfg.rules) ? cfg.rules : [];
  const blocks = Array.isArray(cfg.firewall?.blocks) ? cfg.firewall.blocks : [];
  const forwards = Array.isArray(cfg.firewall?.forwards) ? cfg.firewall.forwards : [];
  // Linear-time counts (was O(devices x rules) per list).
  const marker = (id) => `${typeof id}:${String(id)}`;
  const counts = (list) => {
    const map = new Map();
    for (const r of list) {
      if (r && typeof r === 'object' && 'device' in r) {
        map.set(marker(r.device), (map.get(marker(r.device)) ?? 0) + 1);
      }
    }
    return map;
  };
  const ruleCounts = counts(rules);
  const blockCounts = counts(blocks);
  const forwardCounts = counts(forwards);
  const memberCounts = new Map();
  for (const d of devices) {
    if (isPlainObject(d)) {
      memberCounts.set(marker(d.group), (memberCounts.get(marker(d.group)) ?? 0) + 1);
    }
  }
  const countFor = (map, id) => map.get(marker(id)) ?? 0;
  // Effective (device vs shared-group) limits + whole-traffic route, linear:
  // group lookup map and first whole-traffic rule per device/global.
  const groupById = new Map(groups.filter(isPlainObject).map((g) => [marker(g.id), g]));
  const wholeRule = new Map();
  for (const r of usability.orderedRules(rules)) {
    if (r.port != null || r.protocol != null) continue;
    const key = marker(r.device ?? null);
    if (!wholeRule.has(key)) wholeRule.set(key, r);
  }
  const routeFor = (d) => {
    const r = wholeRule.get(marker(d.id)) ?? wholeRule.get(marker(null));
    return r
      ? { action: r.action ?? null, wan: r.wan ?? null, tunnels: Array.isArray(r.tunnels) ? r.tunnels.slice() : [], scope: r.device == null ? 'all-devices' : 'device' }
      : { action: 'default', wan: null, tunnels: [], scope: 'default' };
  };
  const effectiveLimits = (d) => {
    const g = d.group != null ? groupById.get(marker(d.group)) ?? null : null;
    return {
      downKbit: usability.capOf(d, g, 'downKbit'), upKbit: usability.capOf(d, g, 'upKbit'),
      dailyBytes: usability.capOf(d, g, 'dailyBytes'), monthlyBytes: usability.capOf(d, g, 'monthlyBytes'),
    };
  };
  return {
    source: 'active-configuration',
    liveStatus: 'UNAVAILABLE',
    unknownDevicesPolicy: typeof cfg.unknownDevices === 'string' ? cfg.unknownDevices : 'UNKNOWN',
    // Guest is a zone, not a policy object; group route does not exist in
    // the schema-2 backend. Both are UNAVAILABLE, never implied.
    guestPolicy: 'UNAVAILABLE',
    groupRoutePolicy: 'UNAVAILABLE',
    devices: devices.filter(isPlainObject).map((d) => ({
      id: d.id ?? null,
      name: typeof d.name === 'string' ? redactCredentialString(d.name) : null,
      group: d.group ?? null,
      blocked: Boolean(d.blocked),
      limits: {
        downKbit: d.downKbit ?? null, upKbit: d.upKbit ?? null,
        dailyBytes: d.dailyBytes ?? null, monthlyBytes: d.monthlyBytes ?? null,
      },
      hours: Array.isArray(d.hours) ? d.hours : null,
      effectiveLimits: effectiveLimits(d),
      route: routeFor(d),
      policy: {
        rules: countFor(ruleCounts, d.id),
        blocks: countFor(blockCounts, d.id),
        forwards: countFor(forwardCounts, d.id),
      },
    })),
    groups: groups.filter(isPlainObject).map((g) => ({
      id: g.id ?? null,
      name: typeof g.name === 'string' ? redactCredentialString(g.name) : null,
      members: countFor(memberCounts, g.id),
      sharedLimits: {
        downKbit: g.downKbit ?? null, upKbit: g.upKbit ?? null,
        dailyBytes: g.dailyBytes ?? null, monthlyBytes: g.monthlyBytes ?? null,
      },
      routePolicy: 'UNAVAILABLE',
    })),
  };
}

module.exports = {
  SCOPE_FIELDS,
  configDigest,
  diffConfig,
  validateGatewayConfig,
  createAuthoritativeBackup,
  extractBackupConfig,
  previewAuthoritativeBackup,
  mergePreservedSecrets,
  redactSecrets,
  checkBackupCompatibility,
  summarizeConfigHistory,
  devicePolicySummary,
};
