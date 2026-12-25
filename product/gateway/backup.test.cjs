// LAB_ONLY tests: Backlog B15 versioned secret-free backup & safe restore preview.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BACKUP_SCHEMA,
  isSafeRelativePath,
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
