// LAB_ONLY tests: Persian error registry, statuses, retryable, no leakage.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('./errors-fa.cjs');

const DOMAIN = {
  ACTIVE_CONFIG_UNAVAILABLE: [503, true],
  EXPECTED_REVISION_REQUIRED: [400, false],
  GUEST_PROTOCOL_ERROR: [503, true],
  INVALID_ACTIVE_CONFIG: [409, false],
  INVALID_CONFIRM_SECONDS: [400, false],
  INVALID_TARGET: [400, false],
  OPERATOR_REQUIRED: [403, false],
  RESTORE_UNVERIFIED: [409, false],
  TEMPLATE_ID_REQUIRED: [400, false],
  UNEXPECTED_FIELD: [400, false],
};

test('domain codes: status, retryable, Persian message present', () => {
  for (const [code, [status, retryable]] of Object.entries(DOMAIN)) {
    const entry = m.getError(code);
    assert.ok(entry, code);
    assert.equal(entry.httpStatus, status, code);
    assert.equal(entry.status, status, code);
    assert.equal(entry.retryable, retryable, code);
    assert.equal(m.httpStatusFor(code), status, code);
    assert.equal(m.isRetryable(code), retryable, code);
    assert.equal(m.isKnownError(code), true, code);
    // Persian (Arabic-script) text, non-empty, not just the code echoed.
    assert.match(entry.messageFa, /[\u0600-\u06FF]/, code);
    assert.notEqual(entry.messageFa, code);
    assert.ok(entry.messageEn.length > 0, code);
  }
});

test('common HTTP statuses 400/401/403/404/409/413/415/422/500/503 covered', () => {
  for (const status of [400, 401, 403, 404, 409, 413, 415, 422, 500, 503]) {
    const entry = m.errorForStatus(status);
    assert.ok(entry, String(status));
    assert.equal(entry.httpStatus, status);
    assert.match(entry.messageFa, /[\u0600-\u06FF]/);
    assert.equal(typeof entry.retryable, 'boolean');
  }
  assert.equal(m.errorForStatus(418), null);
  assert.equal(m.getError('PAYLOAD_TOO_LARGE').httpStatus, 413);
  assert.equal(m.getError('UNSUPPORTED_MEDIA_TYPE').httpStatus, 415);
  assert.equal(m.getError('VALIDATION_FAILED').httpStatus, 422);
  assert.equal(m.getError('SERVICE_UNAVAILABLE').retryable, true);
  assert.equal(m.getError('INTERNAL_ERROR').retryable, false);
  // Registry is frozen against tampering.
  assert.equal(Object.isFrozen(m.ERRORS), true);
  assert.equal(Object.isFrozen(m.ERRORS.BAD_REQUEST), true);
  assert.ok(m.listErrors().length >= Object.keys(DOMAIN).length + 10);
});

test('formatError: string, Error, and {error,field} inputs', () => {
  const a = m.formatError('OPERATOR_REQUIRED');
  assert.deepEqual(
    { ok: a.ok, error: a.error, status: a.status, retryable: a.retryable },
    { ok: false, error: 'OPERATOR_REQUIRED', status: 403, retryable: false },
  );
  assert.equal(a.message, a.messageFa);

  const b = m.formatError(new Error('ACTIVE_CONFIG_UNAVAILABLE'));
  assert.equal(b.code, 'ACTIVE_CONFIG_UNAVAILABLE');
  assert.equal(b.httpStatus, 503);
  assert.equal(b.retryable, true);

  const c = m.formatError({ error: 'UNEXPECTED_FIELD', field: 'evil' });
  assert.equal(c.code, 'UNEXPECTED_FIELD');
  assert.deepEqual(c.details, { field: 'evil' });

  // config-backup style CODE:SUB1,SUB2 keeps only safe sub-code tokens.
  const d = m.formatError(new Error('INVALID_ACTIVE_CONFIG:DUPLICATE_DEVICE_ID,BAD sub!,X'));
  assert.equal(d.code, 'INVALID_ACTIVE_CONFIG');
  assert.equal(d.httpStatus, 409);
  assert.deepEqual(d.subCodes, ['DUPLICATE_DEVICE_ID', 'X']);
});

test('formatError: unknown input collapses to generic 500, no raw echo', () => {
  const secret = 'hunter2-super-secret';
  for (const input of [
    new Error(`connect failed password=${secret}`),
    `totally unknown ${secret}`,
    { code: 'NOPE', message: secret, details: { password: secret } },
    null, undefined, 42, {},
  ]) {
    const out = m.formatError(input);
    assert.equal(out.code, 'INTERNAL_ERROR');
    assert.equal(out.httpStatus, 500);
    assert.equal(out.retryable, false);
    const wire = JSON.stringify(out);
    assert.ok(!wire.includes(secret), wire);
    assert.ok(!wire.includes('stack'), wire);
    assert.match(out.messageFa, /[\u0600-\u06FF]/);
  }
});

test('formatError: details sanitised — secret keys dropped, strings redacted', () => {
  const out = m.formatError('VALIDATION_FAILED', {
    details: {
      field: 'target',
      password: 'p@ss',
      nested: { api_key: 'k-123', note: 'token=abc123 ok', count: 3 },
      list: ['vless://uuid@host:443#x', 'plain', { cookie: 'c=1', keep: true }],
      auth: 'Bearer abc.def.ghi',
      long: 'x'.repeat(500),
    },
  });
  const wire = JSON.stringify(out);
  for (const leaked of ['p@ss', 'k-123', 'abc123', 'uuid@host', 'c=1', 'abc.def.ghi']) {
    assert.ok(!wire.includes(leaked), leaked);
  }
  assert.equal(out.details.field, 'target');
  assert.equal(out.details.nested.count, 3);
  assert.equal(out.details.list[1], 'plain');
  assert.equal(out.details.list[2].keep, true);
  assert.ok(out.details.long.length <= 201);
  assert.ok(!('password' in out.details));
  assert.ok(!('auth' in out.details));
});

test('createError carries registry fields; unknown code becomes 500', () => {
  const err = m.createError('RESTORE_UNVERIFIED', { password: 'x', revision: 7 });
  assert.ok(err instanceof Error);
  assert.equal(err.code, 'RESTORE_UNVERIFIED');
  assert.equal(err.httpStatus, 409);
  assert.equal(err.retryable, false);
  assert.match(err.messageFa, /[\u0600-\u06FF]/);
  assert.deepEqual(err.details, { revision: 7 });

  const unknown = m.createError('WHATEVER password=x');
  assert.equal(unknown.code, 'INTERNAL_ERROR');
  assert.equal(unknown.httpStatus, 500);
  assert.ok(!JSON.stringify(m.formatError(unknown)).includes('password=x'));
});
