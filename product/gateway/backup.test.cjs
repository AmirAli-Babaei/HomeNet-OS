// LAB_ONLY tests: Backlog B15 versioned secret-free backup & safe restore preview.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BACKUP_SCHEMA,
  isSafeRelativePath,
  isSecretKey,
  canonicalString,
  sha256Hex,
  createBackup,
  previewRestore,
} = require('./backup.cjs');

test('isSafeRelativePath rejects traversal, absolute paths, Windows drives, backslashes, and nulls', () => {
  for (const good of ['config.json', 'vpn/profiles.json', 'a/b/c_1.json']) {
    assert.equal(isSafeRelativePath(good), true, good);
  }
  for (const bad of ['../etc/passwd', 'a/../b', '/etc/shadow', 'C:\\Windows\\win.ini', 'a\\b.json', 'a\0b', '', './x', 'a//b']) {
    assert.equal(isSafeRelativePath(bad), false, bad);
  }
});

test('plain backup strips secrets recursively and keeps deterministic digest', () => {
  const entries = {
    'config.json': { schema: 2, wan: { mode: 'failover' }, wifi: { password: 'REAL_PASSWORD', ssid: 'Home' } },
    'vpn/meta.json': { id: 1, name: 'wg1', privateKey: 'PRIVKEY', uuid: '6f9619ff-8b86-4011-b42d-00c04fc964ff', text: 'vless://secret' },
  };
  const b1 = createBackup(entries, { createdAt: '2026-12-26T00:00:00Z', target: 'lab' });
  const b2 = createBackup(entries, { createdAt: '2026-12-26T00:00:00Z', target: 'lab' });
  assert.equal(b1.schema, BACKUP_SCHEMA);
  assert.equal(b1.sha256, b2.sha256);
  assert.equal(b1.containsSecrets, false);
  assert.equal(b1.removedFieldsCount, 4);
  const dumped = JSON.stringify(b1);
  for (const leaked of ['REAL_PASSWORD', 'PRIVKEY', '6f9619ff', 'vless://secret']) {
    assert.ok(!dumped.includes(leaked), `backup leaked ${leaked}`);
  }
  assert.equal(b1.files['config.json'].wifi.ssid, 'Home');
});

test('previewRestore verifies digest, computes diff, and rejects tampering or traversal', () => {
  const b = createBackup({
    'config.json': { a: 1 },
    'rules.json': { r: [] },
  }, { target: 'lab' });

  const prev = previewRestore(b, { 'config.json': { a: 1 }, 'old.json': {} });
  assert.deepEqual(prev, {
    ok: true,
    target: 'lab',
    encrypted: false,
    fileCount: 2,
    diff: { added: ['rules.json'], updated: [], unchanged: ['config.json'], removed: ['old.json'] },
  });

  // Tampered content fails SHA-256 verification.
  const tampered = structuredClone(b);
  tampered.files['config.json'].a = 999;
  assert.deepEqual(previewRestore(tampered), { ok: false, error: 'SHA256_MISMATCH' });

  // Path traversal rejected during both create and restore.
  assert.throws(() => createBackup({ '../evil.json': {} }), /UNSAFE_PATH/);
  const evil = structuredClone(b);
  evil.files['../evil.json'] = {};
  assert.equal(previewRestore(evil).error, 'UNSAFE_PATH');

  assert.equal(previewRestore({ schema: 99, files: {} }).error, 'UNSUPPORTED_SCHEMA');
});

test('canonicalString, sha256Hex, and isSecretKey helpers', () => {
  assert.equal(canonicalString({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
  assert.equal(
    sha256Hex(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(isSecretKey('password'), true);
  assert.equal(isSecretKey('Password'), true);
  assert.equal(isSecretKey('api_key'), true);
  assert.equal(isSecretKey('ssid'), false);
  assert.equal(isSecretKey(42), false);
  assert.equal(isSecretKey(undefined), false);
});

test('meta round-trips through createBackup and previewRestore, and is digested', () => {
  const meta = { kind: 'authoritative-config', configRevision: 7, nested: { source: 'lab' } };
  const bundle = createBackup(
    { 'config.json': { schema: 2 } },
    { createdAt: '2026-12-26T00:00:00Z', target: 'lab', meta },
  );
  assert.deepEqual(bundle.meta, meta);
  assert.equal(previewRestore(bundle, { 'config.json': { schema: 2 } }).ok, true);

  // Meta participates in the digest: tampering with it is rejected.
  const tampered = structuredClone(bundle);
  tampered.meta.configRevision = 8;
  assert.deepEqual(previewRestore(tampered), { ok: false, error: 'SHA256_MISMATCH' });

  // Removing meta from a meta bundle also breaks the digest.
  const stripped = structuredClone(bundle);
  delete stripped.meta;
  assert.equal(previewRestore(stripped).error, 'SHA256_MISMATCH');

  // Plain exports stay secret-free inside meta too.
  const secretMeta = createBackup(
    { 'config.json': { schema: 2 } },
    { meta: { kind: 'x', token: 'FAKE_SECRET_MARKER' } },
  );
  assert.deepEqual(secretMeta.meta, { kind: 'x' });
  assert.ok(!JSON.stringify(secretMeta).includes('FAKE_SECRET_MARKER'));
  assert.equal(previewRestore(secretMeta).ok, true);

  assert.throws(() => createBackup({ 'config.json': {} }, { meta: 'nope' }), /INVALID_META/);
});

test('old bundles without meta still verify and preview', () => {
  // Bundle as created before meta existed: no meta key at all.
  const bundle = createBackup(
    { 'config.json': { schema: 2, wan: { mode: 'failover' } } },
    { createdAt: '2026-12-26T00:00:00Z', target: 'lab' },
  );
  assert.equal(Object.hasOwn(bundle, 'meta'), false);
  assert.equal(previewRestore(bundle, { 'config.json': { schema: 2 } }).ok, true);

  // Hand-built legacy payload: digest computed over the pre-meta shape.
  const payload = {
    schema: BACKUP_SCHEMA,
    target: 'lab',
    createdAt: '2026-01-01T00:00:00.000Z',
    encrypted: false,
    containsSecrets: false,
    files: { 'config.json': { schema: 2 } },
  };
  const legacy = { ...payload, sha256: sha256Hex(canonicalString(payload)), removedFieldsCount: 0 };
  const prev = previewRestore(legacy, {});
  assert.equal(prev.ok, true);
  assert.deepEqual(prev.diff.added, ['config.json']);
});
