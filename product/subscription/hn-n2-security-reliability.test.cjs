// LAB_ONLY tests: HN-N2 Phase 6 Security (SSRF, redirects, JSON/size limits, redaction).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isInternalOrUnsafeIp,
  validateSubscriptionUrl,
  validateRedirect,
  safeJsonParse,
  redactText,
  redactObject,
  sanitizeLabel,
} = require('./security-guard.cjs');

const SECRET_UUID = '55555555-6666-7777-8888-999999999999';
const SECRET_TOKEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef123456';

test('Phase 6 Security: blocks SSRF targets, non-HTTPS schemes, and HTTPS downgrade redirects', () => {
  for (const unsafe of [
    '127.0.0.1', '10.0.0.1', '172.16.5.4', '192.168.0.1', '169.254.169.254',
    '100.64.0.10', '0.0.0.0', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fc00::1',
    'localhost', 'modem.local', 'internal.localhost',
  ]) {
    assert.equal(isInternalOrUnsafeIp(unsafe), true, `expected unsafe: ${unsafe}`);
  }
  assert.equal(isInternalOrUnsafeIp('sub.example.com'), false);
  assert.equal(isInternalOrUnsafeIp('198.51.100.10'), false);

  assert.equal(validateSubscriptionUrl('https://sub.example.com/list').ok, true);
  assert.equal(validateSubscriptionUrl('http://sub.example.com/list').error, 'UNSAFE_SCHEME');
  assert.equal(validateSubscriptionUrl('file:///etc/passwd').error, 'UNSAFE_SCHEME');
  assert.equal(validateSubscriptionUrl('https://192.168.0.1/api').error, 'SSRF_BLOCKED');
  assert.equal(validateSubscriptionUrl('https://[::1]/sub').error, 'SSRF_BLOCKED');
  assert.equal(validateRedirect('https://a.example.com/sub', 'http://b.example.com/sub').error, 'INSECURE_REDIRECT_DOWNGRADE');
  assert.equal(validateRedirect('https://a.example.com/sub', 'https://127.0.0.1/sub').error, 'SSRF_BLOCKED');
});

test('Phase 6 Security: bounded JSON parsing, deep secret redaction, and label sanitization', () => {
  assert.equal(safeJsonParse('{"ok":true}').ok, true);
  assert.equal(safeJsonParse('{broken').error, 'MALFORMED_JSON');
  assert.equal(safeJsonParse('"' + 'x'.repeat(200) + '"', 50).error, 'OVERSIZED_INPUT');

  const leak = `failed on vless://${SECRET_UUID}@h.example:443 with ${SECRET_TOKEN}`;
  const clean = redactText(leak);
  assert.equal(clean.includes(SECRET_UUID), false);
  assert.equal(clean.includes(SECRET_TOKEN), false);
  assert.equal(clean.includes('vless://'), false);

  const obj = redactObject({
    name: 'DE',
    password: 'pw',
    privateKey: 'priv',
    nested: { uuid: SECRET_UUID, raw: `trojan://pw@h.example:443` },
  });
  assert.equal(obj.password, '[REDACTED]');
  assert.equal(obj.privateKey, '[REDACTED]');
  assert.equal(obj.nested.uuid, '[REDACTED]');
  assert.equal(obj.nested.raw, '[REDACTED]');

  assert.equal(sanitizeLabel('<b>Fast DE</b>'), 'bFast DE/b');
  assert.equal(sanitizeLabel(`vless://${SECRET_UUID}@x:443`, 'safe-fallback'), 'safe-fallback');
  assert.equal(sanitizeLabel(SECRET_UUID, 'safe-fallback'), 'safe-fallback');
});
