// LAB_ONLY: RBAC permission registry, session expiry/logout helpers, and
// secret-free audit events. Pure helpers only: no credential checking, no
// token storage, no device I/O. Sensitive actions need admin + step-up.
'use strict';

const { stripSecrets } = require('./backup.cjs');

const UNKNOWN = 'UNKNOWN';
const RBAC_SCHEMA = 1;
const ROLES = Object.freeze(['admin', 'operator', 'viewer']);
const AUDIT_LOG_DEFAULT_CAPACITY = 500;
const AUDIT_LOG_MAX_CAPACITY = 5000;
const SESSION_TTL_DEFAULT_MS = 30 * 60 * 1000;
const SESSION_TTL_MIN_MS = 60 * 1000;
const SESSION_TTL_MAX_MS = 12 * 60 * 60 * 1000;

// Registry: permission -> {sensitive, description}. Sensitive = admin-only
// and step-up required even for admin (see authorize()).
const PERMISSIONS = Object.freeze(Object.fromEntries([
  ['config:read', false], ['config:write', true],
  ['wifi:read', false], ['wifi:write', true],
  ['cellular:read', false], ['cellular:write', true],
  ['wan:read', false], ['wan:write', true],
  ['vpn:read', false], ['vpn:write', true],
  ['quota:read', false], ['quota:write', false],
  ['monitoring:read', false],
  ['backup:read', false], ['backup:create', false], ['backup:restore', true],
  ['users:manage', true],
  ['system:reboot', true], ['system:update', true],
  ['audit:read', false],
  ['session:self', false],
].map(([name, sensitive]) => [name, Object.freeze({ name, sensitive })])));

const READ_PERMISSIONS = Object.freeze(
  Object.keys(PERMISSIONS).filter((p) => p.endsWith(':read') || p === 'session:self'),
);
const ROLE_PERMISSIONS = Object.freeze({
  admin: Object.freeze(Object.keys(PERMISSIONS)),
  // Operator: all reads + day-to-day non-sensitive writes only.
  operator: Object.freeze([...READ_PERMISSIONS, 'quota:write', 'backup:create']),
  viewer: READ_PERMISSIONS,
});
const SENSITIVE_PERMISSIONS = Object.freeze(
  Object.values(PERMISSIONS).filter((p) => p.sensitive).map((p) => p.name),
);
const SECRET_KEYS = new Set([
  'password', 'passwd', 'psk', 'secret', 'token', 'auth_token',
  'authorization', 'cookie', 'session_id', 'private_key', 'api_key',
]);

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
function isValidRole(role) { return ROLES.includes(role); }
function isValidPermission(p) { return typeof p === 'string' && Object.hasOwn(PERMISSIONS, p); }
function isSensitivePermission(p) { return isValidPermission(p) && PERMISSIONS[p].sensitive; }
function listPermissions(role) {
  return isValidRole(role) ? [...ROLE_PERMISSIONS[role]] : [];
}
function can(role, permission) {
  return isValidRole(role) && isValidPermission(permission)
    && ROLE_PERMISSIONS[role].includes(permission);
}

// Full decision incl. sensitive restrictions. Unknown role/permission is
// always denied (fail closed).
function authorize(role, permission, options = {}) {
  const opts = isPlainObject(options) ? options : {};
  if (!isValidRole(role)) return { allowed: false, reason: 'UNKNOWN_ROLE', requiresStepUp: false };
  if (!isValidPermission(permission)) return { allowed: false, reason: 'UNKNOWN_PERMISSION', requiresStepUp: false };
  const sensitive = isSensitivePermission(permission);
  if (sensitive && role !== 'admin') {
    return { allowed: false, reason: 'SENSITIVE_ADMIN_ONLY', requiresStepUp: false, sensitive };
  }
  if (!can(role, permission)) return { allowed: false, reason: 'ROLE_LACKS_PERMISSION', requiresStepUp: false, sensitive };
  if (sensitive && opts.stepUpVerified !== true) {
    return { allowed: false, reason: 'STEP_UP_REQUIRED', requiresStepUp: true, sensitive };
  }
  return { allowed: true, reason: 'OK', requiresStepUp: false, sensitive };
}
function assertPermission(role, permission, options) {
  const d = authorize(role, permission, options);
  if (!d.allowed) {
    const e = new Error(`FORBIDDEN:${d.reason}`);
    e.code = 'FORBIDDEN'; e.reason = d.reason;
    throw e;
  }
  return true;
}

// ---- Sessions (metadata only; caller owns any opaque token) ----------------

function toMs(at) {
  if (typeof at === 'number' && Number.isFinite(at)) return at;
  if (typeof at === 'string' && Number.isFinite(Date.parse(at))) return Date.parse(at);
  if (at instanceof Date && Number.isFinite(at.getTime())) return at.getTime();
  return null;
}
function clampTtl(ttlMs) {
  if (ttlMs === undefined) return SESSION_TTL_DEFAULT_MS;
  if (typeof ttlMs !== 'number' || !Number.isFinite(ttlMs)) return null;
  return Math.min(Math.max(Math.round(ttlMs), SESSION_TTL_MIN_MS), SESSION_TTL_MAX_MS);
}

function createSession(input = {}) {
  if (!isPlainObject(input)) throw new TypeError('INVALID_SESSION_INPUT');
  for (const k of Object.keys(input)) {
    if (SECRET_KEYS.has(k.toLowerCase())) throw new TypeError('SECRET_NOT_ALLOWED');
  }
  const { userId, role, sessionRef } = input;
  if (typeof userId !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(userId)) throw new TypeError('INVALID_USER_ID');
  if (!isValidRole(role)) throw new TypeError('UNKNOWN_ROLE');
  // sessionRef is a non-secret correlation id supplied by the caller;
  // never a bearer token.
  if (typeof sessionRef !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(sessionRef)) {
    throw new TypeError('INVALID_SESSION_REF');
  }
  const now = toMs(input.now === undefined ? Date.now() : input.now);
  if (now === null) throw new TypeError('INVALID_TIME');
  const ttlMs = clampTtl(input.ttlMs);
  if (ttlMs === null) throw new TypeError('INVALID_TTL');
  const idleTtlMs = input.idleTtlMs === undefined ? ttlMs : clampTtl(input.idleTtlMs);
  if (idleTtlMs === null) throw new TypeError('INVALID_TTL');
  return {
    schema: RBAC_SCHEMA, labOnly: true,
    userId, role, sessionRef,
    createdAt: new Date(now).toISOString(),
    lastSeenAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
    idleExpiresAt: new Date(now + Math.min(idleTtlMs, ttlMs)).toISOString(),
    revokedAt: null,
  };
}

function sessionStatus(session, now) {
  if (!isPlainObject(session) || !isValidRole(session.role)) return UNKNOWN;
  const t = toMs(now === undefined ? Date.now() : now);
  if (t === null) return UNKNOWN;
  if (session.revokedAt) return 'revoked';
  const exp = toMs(session.expiresAt);
  const idle = toMs(session.idleExpiresAt);
  if (exp === null) return UNKNOWN;
  if (t >= exp || (idle !== null && t >= idle)) return 'expired';
  return 'active';
}
function isSessionExpired(session, now) { return sessionStatus(session, now) === 'expired'; }

// Refresh idle expiry, never past the absolute expiry; no-op copy if the
// session is not active.
function touchSession(session, now, idleTtlMs) {
  const status = sessionStatus(session, now);
  if (status !== 'active') return { ok: false, status, session: isPlainObject(session) ? { ...session } : null };
  const t = toMs(now === undefined ? Date.now() : now);
  const idle = clampTtl(idleTtlMs === undefined ? SESSION_TTL_DEFAULT_MS : idleTtlMs);
  if (idle === null) return { ok: false, status: 'invalid', session: { ...session } };
  const next = {
    ...session,
    lastSeenAt: new Date(t).toISOString(),
    idleExpiresAt: new Date(Math.min(t + idle, toMs(session.expiresAt))).toISOString(),
  };
  return { ok: true, status: 'active', session: next };
}

function logoutSession(session, now) {
  if (!isPlainObject(session)) return { ok: false, status: UNKNOWN, session: null };
  const t = toMs(now === undefined ? Date.now() : now);
  if (t === null) return { ok: false, status: UNKNOWN, session: { ...session } };
  if (session.revokedAt) return { ok: true, status: 'revoked', session: { ...session } };
  return {
    ok: true, status: 'revoked',
    session: { ...session, revokedAt: new Date(t).toISOString() },
  };
}

// ---- Audit (secret-free) -----------------------------------------------------

const AUDIT_OUTCOMES = Object.freeze(['allowed', 'denied', 'success', 'failure']);

function auditEvent(input = {}) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(input)) return { ok: false, errors: [{ field: '$', code: 'INVALID_OBJECT' }], value: null };
  const v = {
    schema: RBAC_SCHEMA, labOnly: true,
    actor: UNKNOWN, role: UNKNOWN, action: UNKNOWN,
    permission: null, sensitive: false, outcome: 'failure',
    target: null, at: null, details: null,
  };
  if (typeof input.actor === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(input.actor)) v.actor = input.actor;
  else if (input.actor !== undefined) err('actor', 'INVALID_ACTOR');
  if (input.role !== undefined) {
    if (isValidRole(input.role)) v.role = input.role; else err('role', 'UNKNOWN_ROLE');
  }
  if (typeof input.action === 'string' && /^[a-z0-9][a-z0-9._:-]{0,63}$/i.test(input.action)) v.action = input.action;
  else if (input.action !== undefined) err('action', 'INVALID_ACTION');
  if (input.permission !== undefined && input.permission !== null) {
    if (isValidPermission(input.permission)) {
      v.permission = input.permission;
      v.sensitive = isSensitivePermission(input.permission);
    } else err('permission', 'UNKNOWN_PERMISSION');
  }
  if (input.outcome !== undefined) {
    if (AUDIT_OUTCOMES.includes(input.outcome)) v.outcome = input.outcome;
    else err('outcome', 'INVALID_OUTCOME');
  }
  if (input.target !== undefined && input.target !== null) {
    if (typeof input.target === 'string' && input.target.length <= 128
      && !/[\u0000-\u001f\u007f]/.test(input.target)) v.target = input.target;
    else err('target', 'INVALID_TARGET');
  }
  if (input.at !== undefined && input.at !== null) {
    const t = toMs(input.at);
    if (t !== null) v.at = new Date(t).toISOString(); else err('at', 'INVALID_TIMESTAMP');
  }
  if (input.details !== undefined && input.details !== null) {
    if (!isPlainObject(input.details)) err('details', 'INVALID_DETAILS');
    else {
      const clean = stripSecrets(input.details);
      if (JSON.stringify(clean).length > 2048) err('details', 'DETAILS_TOO_LARGE');
      else v.details = clean;
    }
  }
  return { ok: errors.length === 0, errors, value: errors.length === 0 ? v : null };
}

function createAuditLog(options = {}) {
  const opts = isPlainObject(options) ? options : {};
  let capacity = opts.capacity === undefined ? AUDIT_LOG_DEFAULT_CAPACITY : opts.capacity;
  if (!Number.isInteger(capacity) || capacity < 1) throw new TypeError('INVALID_CAPACITY');
  capacity = Math.min(capacity, AUDIT_LOG_MAX_CAPACITY);
  const items = [];
  let dropped = 0;
  let nextSeq = 1;
  return {
    capacity,
    get size() { return items.length; },
    get dropped() { return dropped; },
    record(input) {
      const r = auditEvent(input);
      if (!r.ok) return { ok: false, errors: r.errors };
      const stored = { seq: nextSeq, ...r.value };
      nextSeq += 1;
      items.push(stored);
      while (items.length > capacity) { items.shift(); dropped += 1; }
      return { ok: true, event: { ...stored }, size: items.length, dropped };
    },
    list(filter = {}) {
      const f = isPlainObject(filter) ? filter : {};
      let limit = f.limit === undefined ? 100 : f.limit;
      if (!Number.isInteger(limit) || limit < 0) limit = 0;
      limit = Math.min(limit, 1000);
      const out = items.filter((e) =>
        (f.actor === undefined || e.actor === f.actor)
        && (f.outcome === undefined || e.outcome === f.outcome)
        && (f.sensitive === undefined || e.sensitive === f.sensitive));
      return out.slice(Math.max(0, out.length - limit)).map((e) => ({ ...e }));
    },
    summary() {
      const byOutcome = {}; let sensitiveCount = 0;
      for (const e of items) {
        byOutcome[e.outcome] = (byOutcome[e.outcome] || 0) + 1;
        if (e.sensitive) sensitiveCount += 1;
      }
      return {
        labOnly: true, capacity, size: items.length, dropped, nextSeq,
        byOutcome, sensitiveCount,
      };
    },
  };
}

module.exports = {
  UNKNOWN, RBAC_SCHEMA, ROLES, PERMISSIONS, ROLE_PERMISSIONS,
  SENSITIVE_PERMISSIONS, READ_PERMISSIONS,
  AUDIT_OUTCOMES, AUDIT_LOG_DEFAULT_CAPACITY, AUDIT_LOG_MAX_CAPACITY,
  SESSION_TTL_DEFAULT_MS, SESSION_TTL_MIN_MS, SESSION_TTL_MAX_MS,
  isValidRole, isValidPermission, isSensitivePermission,
  listPermissions, can, authorize, assertPermission,
  createSession, sessionStatus, isSessionExpired, touchSession, logoutSession,
  auditEvent, createAuditLog,
};
