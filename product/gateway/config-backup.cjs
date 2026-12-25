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
} = require('./backup.cjs');

const MASK = '•••';
const WAN_MODES = new Set(['failover', 'weighted', 'latency']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepClone(value) {
  if (Array.isArray(value)) return value.map(deepClone);
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value)) out[key] = deepClone(value[key]);
    return out;
  }
  return value;
}

// Deep-clone a value for display in a diff, masking every secret-key value.
// `key` is the key under which `value` itself sits (if any).
function maskedValue(value, key) {
  if (key !== undefined && isSecretKey(key)) return MASK;
  if (Array.isArray(value)) return value.map((item) => maskedValue(item));
  if (isPlainObject(value)) {
    const out = {};
    for (const k of Object.keys(value)) out[k] = maskedValue(value[k], k);
    return out;
  }
  return value;
}

function configDigest(config) {
  return sha256Hex(canonicalString(stripSecrets(config === undefined ? null : config)));
}

function diffConfig(before, after) {
  const diff = { added: [], removed: [], modified: [], unchanged: [] };

  function walk(path, b, a, hasBefore, hasAfter, key) {
    if (!hasBefore) {
      // Added subtree: report once at its root path, secrets masked inside.
      diff.added.push({ path, value: maskedValue(a, key) });
      return;
    }
    if (!hasAfter) {
      diff.removed.push({ path, value: maskedValue(b, key) });
      return;
    }
    if (isPlainObject(b) && isPlainObject(a)) {
      const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort();
      if (keys.length === 0) {
        if (path) diff.unchanged.push(path);
        return;
      }
      for (const k of keys) {
        walk(path ? `${path}.${k}` : k, b[k], a[k], Object.hasOwn(b, k), Object.hasOwn(a, k), k);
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
        walk(`${path}[${i}]`, b[i], a[i], i < b.length, i < a.length, undefined);
      }
      return;
    }
    if (canonicalString(b) === canonicalString(a)) {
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
  return createBackup(
    { 'config.json': config },
    {
      createdAt,
      target,
      meta: {
        kind: 'authoritative-config',
        configRevision: revision,
        configSchema: isPlainObject(config) ? config.schema : undefined,
        configDigest: configDigest(config),
        source: 'active-configuration',
      },
    },
  );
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
      return canonicalString(config[k]) !== canonicalString(backupConfig[k]);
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

function previewAuthoritativeBackup(bundle, { config, revision } = {}) {
  try {
    const integrity = previewRestore(bundle, { 'config.json': config });
    if (!integrity.ok) {
      return { ok: false, error: integrity.error, errors: [integrity.error] };
    }

    const backupConfig = extractBackupConfig(bundle);
    const { errors } = validateGatewayConfig(backupConfig);

    const meta = isPlainObject(bundle.meta) ? bundle.meta : null;
    const backupRevision = meta?.configRevision ?? null;
    const warnings = [];
    if (backupRevision !== null && typeof revision === 'number' && backupRevision < revision) {
      warnings.push('BACKUP_REVISION_OLDER');
    }
    if (!meta || backupRevision === null) warnings.push('NO_REVISION_METADATA');
    if (!bundle.containsSecrets) warnings.push('SECRETS_NOT_INCLUDED');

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
      containsSecrets: Boolean(bundle.containsSecrets),
      affectedSubsystems: affectedSubsystems(config, backupConfig, diff),
      diff,
    };
  } catch (err) {
    const error = (err && typeof err.message === 'string' && err.message) || 'INVALID_BUNDLE';
    return { ok: false, error, errors: [error] };
  }
}

function mergePreservedSecrets(active, restored) {
  function merge(a, r) {
    if (isPlainObject(a) && isPlainObject(r)) {
      const out = {};
      for (const key of Object.keys(r)) {
        out[key] = Object.hasOwn(a, key) ? merge(a[key], r[key]) : deepClone(r[key]);
      }
      for (const key of Object.keys(a)) {
        if (!Object.hasOwn(r, key) && isSecretKey(key)) out[key] = deepClone(a[key]);
      }
      return out;
    }
    if (Array.isArray(a) && Array.isArray(r)) {
      // Index-wise; restored length wins (active-only elements are not added).
      return r.map((item, i) => (i < a.length ? merge(a[i], item) : deepClone(item)));
    }
    return deepClone(r);
  }
  return merge(active, restored);
}

// --- HN-N3 stretch: compatibility, redaction, history, device summary ---

// Deep-redact a value for diagnostics/diff display: secret-key values are
// masked, and credential-bearing strings (proxy links, UUIDs, bearer tokens)
// are masked wherever they appear, even under innocent keys.
const CREDENTIAL_STRING = /(vless|vmess|trojan|ss|hysteria2|tuic|wireguard):\/\/\S+/gi;
const UUID_STRING = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const BEARER_STRING = /\bBearer\s+\S+/gi;
function redactSecrets(value, key) {
  if (key !== undefined && isSecretKey(key)) return MASK;
  if (typeof value === 'string') {
    return value.replace(CREDENTIAL_STRING, MASK).replace(UUID_STRING, MASK).replace(BEARER_STRING, `Bearer ${MASK}`);
  }
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item));
  if (isPlainObject(value)) {
    const out = {};
    for (const k of Object.keys(value)) out[k] = redactSecrets(value[k], k);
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
    return { compatible: false, checks, errors: ['INVALID_BUNDLE'], warnings: [] };
  }
  const integrity = previewRestore(bundle, {});
  add('integrity-sha256', integrity.ok, integrity.ok ? null : integrity.error);
  add('bundle-schema', bundle.schema === 1, bundle.schema ?? null);
  const backupConfig = extractBackupConfig(bundle);
  add('config-present', isPlainObject(backupConfig), backupConfig === null ? 'MISSING_CONFIG' : null);
  const validation = isPlainObject(backupConfig)
    ? validateGatewayConfig(backupConfig) : { ok: false, errors: ['INVALID_CONFIG'] };
  add('config-schema', isPlainObject(backupConfig) && backupConfig.schema === 2,
    isPlainObject(backupConfig) ? (backupConfig.schema ?? null) : null);
  add('config-validation', validation.ok, validation.errors.length ? validation.errors : null);
  const meta = isPlainObject(bundle.meta) ? bundle.meta : null;
  const metaDigestOk = Boolean(meta && typeof meta.configDigest === 'string'
    && isPlainObject(backupConfig) && meta.configDigest === configDigest(backupConfig));
  add('meta-digest', metaDigestOk, meta ? (metaDigestOk ? null : 'META_DIGEST_MISMATCH') : 'NO_META');
  const warnings = [];
  if (!meta || !Number.isInteger(meta.configRevision)) warnings.push('NO_REVISION_METADATA');
  else if (typeof revision === 'number' && meta.configRevision < revision) warnings.push('BACKUP_REVISION_OLDER');
  if (!bundle.containsSecrets) warnings.push('SECRETS_NOT_INCLUDED');
  if (bundle.encrypted) warnings.push('ENCRYPTED_BUNDLE_UNSUPPORTED');
  const errors = checks.filter((c) => !c.ok && c.id !== 'meta-digest').map((c) => c.id);
  if (bundle.encrypted) errors.push('encrypted-bundle');
  return {
    compatible: errors.length === 0,
    checks,
    errors,
    warnings,
    currentRevision: revision ?? null,
    backupRevision: meta?.configRevision ?? null,
    bundleSchema: bundle.schema ?? null,
    configSchema: isPlainObject(backupConfig) ? (backupConfig.schema ?? null) : null,
    containsSecrets: Boolean(bundle.containsSecrets),
    createdAt: bundle.createdAt ?? null,
    target: bundle.target ?? null,
  };
}

// Config history / last-known-good summary from the guest status payload.
// History entries are metadata (revision + timestamp) unless the guest
// embeds config content; content is never invented here.
function summarizeConfigHistory(statusResult) {
  const currentRevision = Number.isInteger(statusResult?.revision) ? statusResult.revision : null;
  const pending = Boolean(statusResult?.pending) || (statusResult?.pendingSeconds ?? null) !== null;
  const raw = Array.isArray(statusResult?.history) ? statusResult.history : [];
  const entries = raw
    .filter((e) => e && Number.isInteger(e.revision))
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
  } else if (entries.length) {
    const prev = [...entries].reverse().find((e) => e.revision !== currentRevision) ?? entries[entries.length - 1];
    lastKnownGood = { revision: prev.revision, at: prev.at, basis: 'history-before-pending' };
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
  const countFor = (list, id) => list.filter((r) => r && r.device === id).length;
  return {
    source: 'active-configuration',
    liveStatus: 'UNAVAILABLE',
    unknownDevicesPolicy: typeof cfg.unknownDevices === 'string' ? cfg.unknownDevices : 'UNKNOWN',
    devices: devices.filter(isPlainObject).map((d) => ({
      id: d.id ?? null,
      name: typeof d.name === 'string' ? d.name : null,
      group: d.group ?? null,
      blocked: Boolean(d.blocked),
      limits: {
        downKbit: d.downKbit ?? null, upKbit: d.upKbit ?? null,
        dailyBytes: d.dailyBytes ?? null, monthlyBytes: d.monthlyBytes ?? null,
      },
      hours: Array.isArray(d.hours) ? d.hours : null,
      policy: {
        rules: countFor(rules, d.id),
        blocks: countFor(blocks, d.id),
        forwards: countFor(forwards, d.id),
      },
    })),
    groups: groups.filter(isPlainObject).map((g) => ({
      id: g.id ?? null,
      name: typeof g.name === 'string' ? g.name : null,
      members: devices.filter((d) => isPlainObject(d) && d.group === g.id).length,
    })),
  };
}

module.exports = {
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
