// LAB_ONLY: versioned secret-free backup export, integrity check, and safe restore preview.
// Implements Backlog B15: never includes credentials/keys/UUIDs/tokens in plain exports,
// verifies SHA-256 digest on restore, and rejects path-traversal/unsafe member paths.
'use strict';

const crypto = require('node:crypto');

const BACKUP_SCHEMA = 1;
const SECRET_KEYS = new Set([
  'password', 'passwd', 'pass', 'psk', 'wpa_psk', 'secret', 'token',
  'auth_token', 'authorization', 'cookie', 'session_id', 'privatekey',
  'private_key', 'presharedkey', 'preshared_key', 'uuid', 'publickey',
  'public_key', 'shortid', 'short_id', 'apikey', 'api_key', 'text', 'raw',
]);

function isSecretKey(key) {
  return typeof key === 'string' && SECRET_KEYS.has(key.toLowerCase());
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isSafeRelativePath(p) {
  if (typeof p !== 'string' || !p.length || p.length > 256) return false;
  if (p.includes('\0') || p.includes('\\') || p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return false;
  const parts = p.split('/');
  if (parts.some((seg) => !seg || seg === '.' || seg === '..')) return false;
  return /^[A-Za-z0-9._\-/]+$/.test(p);
}

function stripSecrets(value, removed = []) {
  if (Array.isArray(value)) return value.map((item) => stripSecrets(item, removed));
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (SECRET_KEYS.has(key.toLowerCase())) {
        removed.push(key);
        continue;
      }
      out[key] = stripSecrets(value[key], removed);
    }
    return out;
  }
  return value;
}

function canonicalString(obj) {
  return JSON.stringify(stripOnlySort(obj));
}

function stripOnlySort(value) {
  if (Array.isArray(value)) return value.map(stripOnlySort);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, stripOnlySort(value[k])]));
  }
  return value;
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function createBackup(entries, { createdAt = '1970-01-01T00:00:00.000Z', target = 'lab', encrypted = false, meta } = {}) {
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    throw new TypeError('INVALID_ENTRIES');
  }
  if (meta !== undefined && meta !== null && !isPlainObject(meta)) {
    throw new TypeError('INVALID_META');
  }
  const removedFields = [];
  const files = {};
  for (const relPath of Object.keys(entries).sort()) {
    if (!isSafeRelativePath(relPath)) throw new Error('UNSAFE_PATH');
    files[relPath] = encrypted ? entries[relPath] : stripSecrets(entries[relPath], removedFields);
  }
  const payload = {
    schema: BACKUP_SCHEMA,
    target: String(target),
    createdAt: String(createdAt),
    encrypted: Boolean(encrypted),
    containsSecrets: Boolean(encrypted),
    files,
  };
  if (meta !== undefined && meta !== null) {
    // Meta is part of the digested payload. Plain (unencrypted) exports keep
    // the secret-free invariant for meta too; encrypted exports keep it as-is
    // (cloned with sorted keys so later mutation cannot alter the bundle).
    payload.meta = encrypted ? stripOnlySort(meta) : stripSecrets(meta, removedFields);
  }
  return {
    ...payload,
    sha256: sha256Hex(canonicalString(payload)),
    removedFieldsCount: removedFields.length,
  };
}

function previewRestore(bundle, currentEntries = {}) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return { ok: false, error: 'INVALID_BUNDLE' };
  }
  if (bundle.schema !== BACKUP_SCHEMA) {
    return { ok: false, error: 'UNSUPPORTED_SCHEMA' };
  }
  if (!bundle.files || typeof bundle.files !== 'object' || Array.isArray(bundle.files)) {
    return { ok: false, error: 'INVALID_FILES' };
  }
  const paths = Object.keys(bundle.files).sort();
  for (const p of paths) {
    if (!isSafeRelativePath(p)) return { ok: false, error: 'UNSAFE_PATH', path: p };
  }
  const payload = {
    schema: bundle.schema,
    target: bundle.target,
    createdAt: bundle.createdAt,
    encrypted: Boolean(bundle.encrypted),
    containsSecrets: Boolean(bundle.containsSecrets),
    files: bundle.files,
  };
  // Include meta in the reconstructed payload only when present, so bundles
  // created before meta existed still verify against their original digest.
  if (Object.hasOwn(bundle, 'meta')) payload.meta = bundle.meta;
  const actualSha = sha256Hex(canonicalString(payload));
  if (typeof bundle.sha256 !== 'string' || bundle.sha256.toLowerCase() !== actualSha) {
    return { ok: false, error: 'SHA256_MISMATCH' };
  }
  const added = [];
  const updated = [];
  const unchanged = [];
  for (const p of paths) {
    if (!Object.hasOwn(currentEntries, p)) added.push(p);
    else if (canonicalString(currentEntries[p]) === canonicalString(bundle.files[p])) unchanged.push(p);
    else updated.push(p);
  }
  const removed = Object.keys(currentEntries).filter((p) => !Object.hasOwn(bundle.files, p)).sort();
  return {
    ok: true,
    target: bundle.target,
    encrypted: Boolean(bundle.encrypted),
    fileCount: paths.length,
    diff: { added, updated, unchanged, removed },
  };
}

module.exports = {
  BACKUP_SCHEMA,
  SECRET_KEYS,
  isSafeRelativePath,
  isSecretKey,
  stripSecrets,
  canonicalString,
  sha256Hex,
  createBackup,
  previewRestore,
};
