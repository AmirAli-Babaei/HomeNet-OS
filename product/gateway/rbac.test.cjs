// LAB_ONLY tests: RBAC registry, sensitive restrictions, sessions, audit.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('./rbac.cjs');

test('role matrix: viewer read-only, operator limited, admin all', () => {
  assert.equal(m.can('viewer', 'wifi:read'), true);
  assert.equal(m.can('viewer', 'wifi:write'), false);
  assert.equal(m.can('viewer', 'quota:write'), false);
  assert.equal(m.can('operator', 'quota:write'), true);
  assert.equal(m.can('operator', 'backup:create'), true);
  assert.equal(m.can('operator', 'backup:restore'), false);
  assert.equal(m.can('operator', 'users:manage'), false);
  assert.equal(m.can('admin', 'system:update'), true);
  // Fail closed on unknowns.
  assert.equal(m.can('superuser', 'wifi:read'), false);
  assert.equal(m.can('admin', 'wifi:destroy'), false);
  assert.deepEqual(m.listPermissions('superuser'), []);
  assert.ok(m.listPermissions('admin').length > m.listPermissions('operator').length);
  assert.ok(m.listPermissions('operator').length > m.listPermissions('viewer').length);
  for (const p of m.listPermissions('viewer')) assert.equal(m.isSensitivePermission(p), false, p);
});

test('sensitive permissions are admin-only and need step-up', () => {
  assert.ok(m.SENSITIVE_PERMISSIONS.includes('config:write'));
  assert.ok(m.SENSITIVE_PERMISSIONS.includes('backup:restore'));
  assert.deepEqual(m.authorize('operator', 'config:write', { stepUpVerified: true }),
    { allowed: false, reason: 'SENSITIVE_ADMIN_ONLY', requiresStepUp: false, sensitive: true });
  assert.equal(m.authorize('admin', 'config:write').reason, 'STEP_UP_REQUIRED');
  assert.equal(m.authorize('admin', 'config:write').requiresStepUp, true);
  assert.equal(m.authorize('admin', 'config:write', { stepUpVerified: true }).allowed, true);
  assert.equal(m.authorize('viewer', 'monitoring:read').allowed, true);
  assert.equal(m.authorize('viewer', 'quota:write').reason, 'ROLE_LACKS_PERMISSION');
  assert.equal(m.authorize('nope', 'wifi:read').reason, 'UNKNOWN_ROLE');
  assert.equal(m.authorize('admin', 'nope').reason, 'UNKNOWN_PERMISSION');
  assert.throws(() => m.assertPermission('viewer', 'users:manage'), /FORBIDDEN:SENSITIVE_ADMIN_ONLY/);
  assert.equal(m.assertPermission('admin', 'users:manage', { stepUpVerified: true }), true);
});

const T0 = '2026-12-26T00:00:00.000Z';
test('session create/expiry/idle/touch/logout, no secrets accepted', () => {
  const s = m.createSession({
    userId: 'op1', role: 'operator', sessionRef: 'sess-1', now: T0, ttlMs: 3600_000, idleTtlMs: 600_000,
  });
  assert.equal(s.expiresAt, '2026-12-26T01:00:00.000Z');
  assert.equal(s.idleExpiresAt, '2026-12-26T00:10:00.000Z');
  assert.equal(m.sessionStatus(s, '2026-12-26T00:05:00Z'), 'active');
  assert.equal(m.sessionStatus(s, '2026-12-26T00:10:00Z'), 'expired'); // idle
  assert.equal(m.isSessionExpired(s, '2026-12-26T02:00:00Z'), true);
  assert.equal(m.sessionStatus(null, T0), 'UNKNOWN');
  assert.equal(m.sessionStatus({ role: 'nope' }, T0), 'UNKNOWN');

  const touched = m.touchSession(s, '2026-12-26T00:09:00Z', 600_000);
  assert.equal(touched.ok, true);
  assert.equal(touched.session.idleExpiresAt, '2026-12-26T00:19:00.000Z');
  assert.equal(s.idleExpiresAt, '2026-12-26T00:10:00.000Z'); // original untouched
  // Touch never extends past absolute expiry.
  const late = m.touchSession(
    { ...s, idleExpiresAt: '2026-12-26T00:59:00.000Z' }, '2026-12-26T00:58:00Z', 3600_000,
  );
  assert.equal(late.session.idleExpiresAt, '2026-12-26T01:00:00.000Z');
  assert.equal(m.touchSession(s, '2026-12-26T02:00:00Z').ok, false);

  const out = m.logoutSession(s, '2026-12-26T00:05:00Z');
  assert.equal(out.status, 'revoked');
  assert.equal(m.sessionStatus(out.session, '2026-12-26T00:06:00Z'), 'revoked');
  assert.equal(m.logoutSession(out.session, '2026-12-26T00:07:00Z').session.revokedAt,
    '2026-12-26T00:05:00.000Z'); // idempotent

  // TTL clamping.
  assert.equal(m.createSession({ userId: 'a', role: 'viewer', sessionRef: 'r', now: T0, ttlMs: 1 }).expiresAt,
    '2026-12-26T00:01:00.000Z');
  assert.throws(() => m.createSession({ userId: 'a', role: 'viewer', sessionRef: 'r', token: 'FAKE_TOK' }),
    /SECRET_NOT_ALLOWED/);
  assert.throws(() => m.createSession({ userId: 'a', role: 'root', sessionRef: 'r' }), /UNKNOWN_ROLE/);
  assert.throws(() => m.createSession({ userId: 'a b', role: 'viewer', sessionRef: 'r' }), /INVALID_USER_ID/);
});

test('audit events are secret-free, flag sensitive, log is bounded', () => {
  const r = m.auditEvent({
    actor: 'admin1', role: 'admin', action: 'config.write', permission: 'config:write',
    outcome: 'success', target: 'wifi', at: T0,
    details: { ssid: 'Home', password: 'FAKE_PW_MARKER', nested: { token: 'FAKE_TOK_MARKER' } },
  });
  assert.equal(r.ok, true);
  assert.equal(r.value.sensitive, true);
  assert.deepEqual(r.value.details, { ssid: 'Home', nested: {} });
  assert.ok(!JSON.stringify(r).includes('FAKE_'));
  assert.equal(m.auditEvent({ permission: 'nope' }).ok, false);
  assert.equal(m.auditEvent({ outcome: 'maybe' }).ok, false);
  assert.equal(m.auditEvent({}).value.actor, 'UNKNOWN');

  const log = m.createAuditLog({ capacity: 2 });
  log.record({ actor: 'a', action: 'wifi.read', permission: 'wifi:read', outcome: 'allowed' });
  log.record({ actor: 'b', action: 'config.write', permission: 'config:write', outcome: 'denied' });
  log.record({ actor: 'b', action: 'config.write', permission: 'config:write', outcome: 'denied' });
  assert.equal(log.size, 2);
  assert.equal(log.dropped, 1);
  assert.equal(log.list({ sensitive: true }).length, 2);
  assert.equal(log.list({ actor: 'a' }).length, 0);
  const s = log.summary();
  assert.equal(s.byOutcome.denied, 2);
  assert.equal(s.sensitiveCount, 2);
  assert.equal(m.createAuditLog({ capacity: 999999 }).capacity, m.AUDIT_LOG_MAX_CAPACITY);
});
