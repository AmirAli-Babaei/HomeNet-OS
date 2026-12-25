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

module.exports = {
  configDigest,
  diffConfig,
  validateGatewayConfig,
  createAuthoritativeBackup,
  extractBackupConfig,
  previewAuthoritativeBackup,
  mergePreservedSecrets,
};
