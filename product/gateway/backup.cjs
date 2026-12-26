// LAB_ONLY: versioned secret-free backup export, integrity check, and safe restore preview.
// Implements Backlog B15: never includes credentials/keys/UUIDs/tokens in plain exports,
// verifies SHA-256 digest on restore, and rejects path-traversal/unsafe member paths.
//
// Recovery-scope semantics (HN-N3B): a plain bundle is SHAREABLE and
// CONFIGURATION-ONLY. It deliberately contains no secrets, so it is NOT a
// full recovery: restoring it preserves secrets from the still-active
// configuration where possible, and on a fresh/reset gateway the secrets
// must be re-entered. There is no encrypted/confidential bundle format yet;
// claiming `encrypted: true` without real encryption is refused rather
// than producing plaintext secrets under a confidential label. The scope
// fields live inside the SHA-256-digested payload so they cannot be
// relabelled after export without breaking the digest.
'use strict';

const crypto = require('node:crypto');

const BACKUP_SCHEMA = 1;
const SECRET_MASK = '•••';
const RECOVERY_SCOPE_CONFIGURATION_ONLY = 'configuration-only';
const CONFIDENTIALITY_SHAREABLE = 'shareable';
const MAX_DEPTH = 100;

// Exact secret key names (lowercase, separators removed). Kept for
// backwards compatibility with existing importers.
const SECRET_KEYS = new Set([
  'password', 'passwd', 'pass', 'psk', 'wpa_psk', 'secret', 'token',
  'auth_token', 'authorization', 'cookie', 'session_id', 'privatekey',
  'private_key', 'presharedkey', 'preshared_key', 'uuid', 'publickey',
  'public_key', 'shortid', 'short_id', 'apikey', 'api_key', 'text', 'raw',
]);

// Word tokens that mark a key as secret-bearing wherever they appear in a
// camelCase / snake_case / kebab-case key name (wifiPassword, apiToken,
// client_secret, passwordHash, ...). Tokenising first avoids false
// positives such as "tokenizer" or "monkey".
const SECRET_KEY_TOKENS = new Set([
  'password', 'passwd', 'passphrase', 'psk', 'secret', 'token',
  'credential', 'credentials', 'uuid', 'cookie', 'session',
  'authorization', 'otp', 'totp',
  // Compound names (wgPrivateKey, deviceAuthKey, accessKeyId) and
  // subscription carriers: the token in a subscription URL path is a
  // credential, so url/link/subscription values never leave in a
  // bundle labelled shareable. Tokenising avoids monkey/tokenizer.
  'private', 'key', 'auth', 'subscription', 'url', 'link',
]);
// Joined (separator-free, lowercase) key names that are secret-bearing.
const SECRET_KEY_JOINED = new Set([
  'password', 'passwd', 'pass', 'passphrase', 'psk', 'wpapsk', 'secret',
  'clientsecret', 'token', 'accesstoken', 'refreshtoken', 'authtoken',
  'authorization', 'auth', 'cookie', 'session', 'sessionid', 'privatekey',
  'presharedkey', 'uuid', 'publickey', 'shortid', 'apikey', 'secretkey',
  'accesskey', 'authkey', 'encryptionkey', 'signingkey', 'masterkey',
  'sessionkey', 'sshkey', 'wgkey', 'tunnelkey', 'clientkey', 'key',
  'pin', 'otp', 'totp', 'seed', 'mnemonic', 'recoverycode', 'backupcode',
  'text', 'raw', 'credential', 'credentials', 'private',
]);

function isSecretKey(key) {
  if (typeof key !== 'string' || !key) return false;
  const joined = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (SECRET_KEY_JOINED.has(joined)) return true;
  const tokens = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return tokens.some((token) => SECRET_KEY_TOKENS.has(token));
}

// Credential-bearing strings are secrets even under innocent keys
// (note/endpoint/profile/...): proxy links, bearer/basic credentials,
// URL userinfo passwords, key=value secret pairs, PEM private keys and
// bare UUIDs (VLESS client UUIDs are credentials; this config schema
// has no legitimate bare-UUID field).
const CREDENTIAL_PATTERNS = [
  /\b(?:vless|vmess|trojan|ss|ssr|hysteria2?|tuic|wireguard|socks5?):\/\/\S+/gi,
  /\bBearer\s+\S+/gi,
  /\bBasic\s+[A-Za-z0-9+/=_-]{8,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
];
// scheme://user:password@host -> keep scheme and host, mask userinfo.
const URL_USERINFO = /(\b[a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi;
// password=... / token: ... pairs inside connection strings or notes.
const SECRET_PAIR = /\b(password|passwd|pwd|secret|token|api[_-]?key|psk)(\s*[:=]\s*)\S+/gi;

function redactCredentialString(value) {
  if (typeof value !== 'string') return value;
  let out = value;
  for (const pattern of CREDENTIAL_PATTERNS) {
    pattern.lastIndex = 0;
    out = out.replace(pattern, (match) => (
      /^Bearer\s/i.test(match) ? `Bearer ${SECRET_MASK}` : SECRET_MASK
    ));
  }
  out = out.replace(URL_USERINFO, `$1${SECRET_MASK}@`);
  out = out.replace(SECRET_PAIR, `$1$2${SECRET_MASK}`);
  return out;
}

function stringHasCredential(value) {
  return typeof value === 'string' && redactCredentialString(value) !== value;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// Assign without letting "__proto__" (or constructor/prototype) keys from
// untrusted bundles mutate the new object's prototype or vanish silently.
function safeSet(obj, key, value) {
  if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
    Object.defineProperty(obj, key, {
      value, enumerable: true, writable: true, configurable: true,
    });
  } else {
    obj[key] = value;
  }
}

function isSafeRelativePath(p) {
  if (typeof p !== 'string' || !p.length || p.length > 256) return false;
  if (p.includes('\0') || p.includes('\\') || p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return false;
  const parts = p.split('/');
  if (parts.some((seg) => !seg || seg === '.' || seg === '..')) return false;
  return /^[A-Za-z0-9._\-/]+$/.test(p);
}

// True when a value carries secret material: a secret-named key with a
// non-empty value, or a credential-bearing string anywhere inside.
function containsSecretMaterial(value, depth = 0) {
  if (depth > MAX_DEPTH) return true; // uninspectable: fail closed
  if (typeof value === 'string') return stringHasCredential(value);
  if (Array.isArray(value)) return value.some((item) => containsSecretMaterial(item, depth + 1));
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      const item = value[key];
      if (isSecretKey(key) && item !== null && item !== undefined
          && item !== '' && item !== SECRET_MASK && item !== false && item !== 0) {
        return true;
      }
      if (containsSecretMaterial(item, depth + 1)) return true;
    }
  }
  return false;
}

function stripSecrets(value, removed = [], depth = 0) {
  if (depth > MAX_DEPTH) {
    removed.push('(too-deep)');
    return SECRET_MASK;
  }
  if (typeof value === 'string') {
    const redacted = redactCredentialString(value);
    if (redacted !== value) removed.push('(credential-string)');
    return redacted;
  }
  if (Array.isArray(value)) return value.map((item) => stripSecrets(item, removed, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (isSecretKey(key)) {
        removed.push(key);
        continue;
      }
      safeSet(out, key, stripSecrets(value[key], removed, depth + 1));
    }
    return out;
  }
  return value;
}

function canonicalString(obj) {
  return serializeCanonical(obj, 0, new Set());
}

function serializeCanonical(value, depth, ancestors) {
  if (depth > 512) throw new Error('TOO_DEEP');
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('INVALID_NUMBER');
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value !== 'object') throw new Error('INVALID_VALUE');
  if (ancestors.has(value)) throw new Error('CYCLIC_VALUE');
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value.map((item) => serializeCanonical(item, depth + 1, ancestors)).join(',')}]`;
    }
    const parts = [];
    for (const key of Object.keys(value).sort()) {
      const item = value[key];
      // Match JSON.stringify: undefined/function/symbol members are dropped.
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue;
      parts.push(`${JSON.stringify(key)}:${serializeCanonical(item, depth + 1, ancestors)}`);
    }
    return `{${parts.join(',')}}`;
  } finally {
    ancestors.delete(value);
  }
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

// Reject values JSON cannot represent faithfully (NaN/Infinity would
// silently become null, cycles/functions/bigints would corrupt or throw
// later) instead of producing a bundle that differs from its source.
function assertJsonValue(value, depth = 0, ancestors = new Set()) {
  if (depth > MAX_DEPTH) throw new Error('TOO_DEEP');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('INVALID_NUMBER');
    return;
  }
  if (Array.isArray(value) || isPlainObject(value)) {
    if (ancestors.has(value)) throw new Error('CYCLIC_VALUE');
    ancestors.add(value);
    try {
      const items = Array.isArray(value) ? value : Object.values(value);
      for (const item of items) assertJsonValue(item, depth + 1, ancestors);
    } finally {
      ancestors.delete(value);
    }
    return;
  }
  throw new Error('INVALID_VALUE');
}

const TARGET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,63}$/;

function createBackup(entries, { createdAt = '1970-01-01T00:00:00.000Z', target = 'lab', encrypted = false, meta } = {}) {
  if (encrypted) {
    // No encryption format exists yet. Refuse instead of emitting
    // plaintext secrets labelled encrypted/confidential.
    throw new Error('ENCRYPTED_BACKUP_UNSUPPORTED');
  }
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)
      || Object.keys(entries).length === 0) {
    throw new TypeError('INVALID_ENTRIES');
  }
  if (meta !== undefined && meta !== null && !isPlainObject(meta)) {
    throw new TypeError('INVALID_META');
  }
  if (typeof target !== 'string' || !TARGET_PATTERN.test(target)) {
    throw new Error('INVALID_TARGET');
  }
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) {
    throw new Error('INVALID_CREATED_AT');
  }
  const removedFields = [];
  const files = {};
  for (const relPath of Object.keys(entries).sort()) {
    if (!isSafeRelativePath(relPath)) throw new Error('UNSAFE_PATH');
    assertJsonValue(entries[relPath]);
    files[relPath] = stripSecrets(entries[relPath], removedFields);
  }
  const payload = {
    schema: BACKUP_SCHEMA,
    target,
    createdAt,
    encrypted: false,
    containsSecrets: false,
    confidentiality: CONFIDENTIALITY_SHAREABLE,
    recoveryScope: RECOVERY_SCOPE_CONFIGURATION_ONLY,
    fullRecovery: false,
    files,
  };
  if (meta !== undefined && meta !== null) {
    // Meta is part of the digested payload and keeps the secret-free
    // invariant of a plain (shareable) export.
    assertJsonValue(meta);
    payload.meta = stripSecrets(meta, removedFields);
  }
  // Defence in depth: a shareable bundle must provably carry no secret
  // material before it is labelled as such.
  if (containsSecretMaterial(files) || (payload.meta && containsSecretMaterial(payload.meta))) {
    throw new Error('SECRET_REDACTION_FAILED');
  }
  payload.removedFieldsCount = removedFields.length;
  return {
    ...payload,
    sha256: sha256Hex(canonicalString(payload)),
  };
}

const BUNDLE_KEYS = new Set([
  'schema', 'target', 'createdAt', 'encrypted', 'containsSecrets',
  'confidentiality', 'recoveryScope', 'fullRecovery', 'files', 'meta',
  'sha256', 'removedFieldsCount',
]);

function previewRestore(bundle, currentEntries = {}) {
  if (!isPlainObject(bundle)) {
    return { ok: false, error: 'INVALID_BUNDLE' };
  }
  // Undigested top-level fields must never be trusted; reject unknown
  // ones instead of ignoring a relabelled bundle.
  for (const key of Object.keys(bundle)) {
    if (!BUNDLE_KEYS.has(key)) return { ok: false, error: 'INVALID_BUNDLE' };
  }
  if (bundle.schema !== BACKUP_SCHEMA) {
    return { ok: false, error: 'UNSUPPORTED_SCHEMA' };
  }
  if (!isPlainObject(bundle.files) || Object.keys(bundle.files).length === 0) {
    return { ok: false, error: 'INVALID_FILES' };
  }
  if (typeof bundle.target !== 'string' || !TARGET_PATTERN.test(bundle.target)
      || typeof bundle.createdAt !== 'string' || Number.isNaN(Date.parse(bundle.createdAt))
      || typeof bundle.encrypted !== 'boolean'
      || typeof bundle.containsSecrets !== 'boolean'
      || (Object.hasOwn(bundle, 'meta') && !isPlainObject(bundle.meta))) {
    return { ok: false, error: 'INVALID_BUNDLE' };
  }
  if (!isPlainObject(currentEntries)) {
    return { ok: false, error: 'INVALID_CURRENT_ENTRIES' };
  }
  const paths = Object.keys(bundle.files).sort();
  for (const p of paths) {
    if (!isSafeRelativePath(p)) return { ok: false, error: 'UNSAFE_PATH', path: p };
  }
  const hasScope = Object.hasOwn(bundle, 'recoveryScope');
  if (hasScope && (!Object.hasOwn(bundle, 'confidentiality')
      || !Object.hasOwn(bundle, 'fullRecovery')
      || !Number.isInteger(bundle.removedFieldsCount) || bundle.removedFieldsCount < 0)) {
    return { ok: false, error: 'INVALID_BUNDLE' };
  }
  let actualSha;
  try {
    assertJsonValue(bundle.files);
    if (Object.hasOwn(bundle, 'meta')) assertJsonValue(bundle.meta);
    const payload = {
      schema: bundle.schema,
      target: bundle.target,
      createdAt: bundle.createdAt,
      encrypted: bundle.encrypted,
      containsSecrets: bundle.containsSecrets,
      files: bundle.files,
    };
    if (hasScope) {
      payload.confidentiality = bundle.confidentiality;
      payload.recoveryScope = bundle.recoveryScope;
      payload.fullRecovery = bundle.fullRecovery;
    }
    // Include meta in the reconstructed payload only when present, so
    // bundles created before meta existed still verify. Likewise the
    // scope fields/removedFieldsCount are digested only in new bundles;
    // adding or stripping them on either format breaks the digest.
    if (Object.hasOwn(bundle, 'meta')) payload.meta = bundle.meta;
    if (hasScope) payload.removedFieldsCount = bundle.removedFieldsCount;
    actualSha = sha256Hex(canonicalString(payload));
  } catch (err) {
    return { ok: false, error: err.message === 'TOO_DEEP' ? 'TOO_DEEP' : 'INVALID_BUNDLE' };
  }
  if (typeof bundle.sha256 !== 'string' || bundle.sha256.toLowerCase() !== actualSha) {
    return { ok: false, error: 'SHA256_MISMATCH' };
  }
  // Semantic checks after integrity: the labels must match reality.
  if (bundle.encrypted) return { ok: false, error: 'ENCRYPTED_BUNDLE_UNSUPPORTED' };
  if (bundle.containsSecrets) return { ok: false, error: 'SECRET_BEARING_PLAIN_BUNDLE' };
  const recoveryScope = hasScope ? bundle.recoveryScope : RECOVERY_SCOPE_CONFIGURATION_ONLY;
  const confidentiality = hasScope ? bundle.confidentiality : CONFIDENTIALITY_SHAREABLE;
  const fullRecovery = hasScope ? bundle.fullRecovery : false;
  if (recoveryScope !== RECOVERY_SCOPE_CONFIGURATION_ONLY
      || confidentiality !== CONFIDENTIALITY_SHAREABLE
      || fullRecovery !== false) {
    // A secret-free bundle can never claim full/confidential recovery.
    return { ok: false, error: 'INCONSISTENT_RECOVERY_SCOPE' };
  }
  if (containsSecretMaterial(bundle.files)
      || (Object.hasOwn(bundle, 'meta') && containsSecretMaterial(bundle.meta))) {
    // Labelled shareable/secret-free but actually carries secrets:
    // restoring it would plant credentials the preview never showed.
    return { ok: false, error: 'SECRETS_IN_PLAIN_BUNDLE' };
  }
  const added = [];
  const updated = [];
  const unchanged = [];
  try {
    for (const p of paths) {
      if (!Object.hasOwn(currentEntries, p)) added.push(p);
      else if (canonicalString(currentEntries[p]) === canonicalString(bundle.files[p])) unchanged.push(p);
      else updated.push(p);
    }
  } catch {
    return { ok: false, error: 'INVALID_CURRENT_ENTRIES' };
  }
  const removed = Object.keys(currentEntries).filter((p) => !Object.hasOwn(bundle.files, p)).sort();
  return {
    ok: true,
    target: bundle.target,
    encrypted: false,
    containsSecrets: false,
    confidentiality,
    recoveryScope,
    fullRecovery,
    shareable: true,
    secretsIncluded: false,
    removedFieldsCount: hasScope ? bundle.removedFieldsCount : null,
    fileCount: paths.length,
    diff: { added, updated, unchanged, removed },
  };
}

module.exports = {
  BACKUP_SCHEMA,
  SECRET_KEYS,
  SECRET_MASK,
  RECOVERY_SCOPE_CONFIGURATION_ONLY,
  CONFIDENTIALITY_SHAREABLE,
  MAX_DEPTH,
  isSafeRelativePath,
  isSecretKey,
  redactCredentialString,
  stringHasCredential,
  containsSecretMaterial,
  stripSecrets,
  canonicalString,
  sha256Hex,
  createBackup,
  previewRestore,
};
