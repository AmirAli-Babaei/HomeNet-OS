// LAB_ONLY tests: authoritative config backup, diff, validation, restore preview.
// All secret values below are fake markers, never real credentials.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackup } = require('./backup.cjs');
const {
  configDigest,
  diffConfig,
  validateGatewayConfig,
  createAuthoritativeBackup,
  extractBackupConfig,
  previewAuthoritativeBackup,
  mergePreservedSecrets,
} = require('./config-backup.cjs');

const FAKE_SECRET = 'FAKE_SECRET_MARKER';

function validConfig(overrides = {}) {
  return {
    schema: 2,
    wan: { mode: 'failover', weights: [2, 1] },
    devices: [{ id: 'wan1', name: 'Primary' }, { id: 'wan2', name: 'Backup' }],
    wifi: { ssid: 'Home', password: FAKE_SECRET },
    ...overrides,
  };
}

test('diffConfig recurses nested objects and lists unchanged leaves', () => {
  const diff = diffConfig(
    { wan: { mode: 'failover', mtu: 1500 }, dns: { primary: '1.1.1.1' } },
    { wan: { mode: 'weighted', mtu: 1500 }, dns: { primary: '1.1.1.1' } },
  );
  assert.deepEqual(diff.added, []);
  assert.deepEqual(diff.removed, []);
  assert.deepEqual(diff.modified, [{ path: 'wan.mode', before: 'failover', after: 'weighted' }]);
  assert.deepEqual(diff.unchanged, ['dns.primary', 'wan.mtu']);
});

test('diffConfig is array order-sensitive with index paths', () => {
  const diff = diffConfig(
    { devices: [{ name: 'a' }, { name: 'b' }] },
    { devices: [{ name: 'b' }, { name: 'a' }, { name: 'c' }] },
  );
  assert.deepEqual(diff.modified, [
    { path: 'devices[0].name', before: 'a', after: 'b' },
    { path: 'devices[1].name', before: 'b', after: 'a' },
  ]);
  assert.deepEqual(diff.added, [{ path: 'devices[2]', value: { name: 'c' } }]);
  assert.deepEqual(diff.removed, []);

  const shrunk = diffConfig({ list: [1, 2, 3] }, { list: [1, 2] });
  assert.deepEqual(shrunk.removed, [{ path: 'list[2]', value: 3 }]);
  assert.deepEqual(shrunk.unchanged, ['list[0]', 'list[1]']);
});

test('diffConfig distinguishes null from missing', () => {
  const diff = diffConfig({ a: null, b: 1 }, { b: 1, c: null });
  assert.deepEqual(diff.added, [{ path: 'c', value: null }]);
  assert.deepEqual(diff.removed, [{ path: 'a', value: null }]);
  assert.deepEqual(diff.modified, []);
  assert.deepEqual(diff.unchanged, ['b']);

  const nullVsValue = diffConfig({ a: null }, { a: 0 });
  assert.deepEqual(nullVsValue.modified, [{ path: 'a', before: null, after: 0 }]);
});

test('diffConfig masks secret values everywhere and reports subtrees once', () => {
  const diff = diffConfig(
    {
      wifi: { ssid: 'Home', password: FAKE_SECRET },
      vpn: { token: FAKE_SECRET, enabled: true },
      gone: { api_key: FAKE_SECRET, label: 'x' },
    },
    {
      wifi: { ssid: 'Home', password: 'FAKE_OTHER_MARKER' },
      vpn: { token: FAKE_SECRET, enabled: true },
      fresh: { ssid: 'Guest', password: FAKE_SECRET },
    },
  );
  assert.deepEqual(diff.modified, [{ path: 'wifi.password', before: '•••', after: '•••' }]);
  // Added/removed subtrees appear once at their root, secrets masked inside.
  assert.deepEqual(diff.added, [{ path: 'fresh', value: { password: '•••', ssid: 'Guest' } }]);
  assert.deepEqual(diff.removed, [{ path: 'gone', value: { api_key: '•••', label: 'x' } }]);
  assert.ok(diff.unchanged.includes('vpn.token'));
  const dumped = JSON.stringify(diff);
  assert.ok(!dumped.includes(FAKE_SECRET), 'diff leaked a secret marker');
  assert.ok(!dumped.includes('FAKE_OTHER_MARKER'), 'diff leaked a secret marker');
});

test('configDigest is stable, key-order independent, and secret-insensitive', () => {
  const a = validConfig();
  const reordered = {
    wifi: { password: 'FAKE_DIFFERENT_MARKER', ssid: 'Home' },
    devices: [{ name: 'Primary', id: 'wan1' }, { name: 'Backup', id: 'wan2' }],
    wan: { weights: [2, 1], mode: 'failover' },
    schema: 2,
  };
  assert.match(configDigest(a), /^[0-9a-f]{64}$/);
  assert.equal(configDigest(a), configDigest(reordered));
  const noSecret = validConfig({ wifi: { ssid: 'Home' } });
  assert.equal(configDigest(a), configDigest(noSecret));
  const changed = validConfig({ wan: { mode: 'latency', weights: [2, 1] } });
  assert.notEqual(configDigest(a), configDigest(changed));
});

test('createAuthoritativeBackup embeds revision and digest, leaks no secret', () => {
  const config = validConfig();
  const bundle = createAuthoritativeBackup({
    config, revision: 7, createdAt: '2026-12-26T00:00:00.000Z', target: 'lab',
  });
  assert.deepEqual(bundle.meta, {
    kind: 'authoritative-config',
    configRevision: 7,
    configSchema: 2,
    configDigest: configDigest(config),
    source: 'active-configuration',
  });
  assert.equal(bundle.containsSecrets, false);
  assert.ok(!JSON.stringify(bundle).includes(FAKE_SECRET), 'bundle leaked a secret marker');
  assert.deepEqual(extractBackupConfig(bundle), {
    schema: 2,
    wan: { mode: 'failover', weights: [2, 1] },
    devices: [{ id: 'wan1', name: 'Primary' }, { id: 'wan2', name: 'Backup' }],
    wifi: { ssid: 'Home' },
  });
  assert.equal(extractBackupConfig(null), null);
  assert.equal(extractBackupConfig({ files: {} }), null);
  assert.equal(extractBackupConfig({ files: { 'other.json': {} } }), null);
});

test('createAuthoritativeBackup rejects invalid revisions', () => {
  for (const revision of [-1, 1.5, '7', NaN, undefined, null]) {
    assert.throws(
      () => createAuthoritativeBackup({ config: validConfig(), revision }),
      /INVALID_REVISION/,
      String(revision),
    );
  }
  assert.doesNotThrow(() => createAuthoritativeBackup({ config: validConfig(), revision: 0 }));
});

test('previewAuthoritativeBackup reports added/removed/modified and affected subsystems', () => {
  const current = validConfig({ legacy: { enabled: true } });
  const backupConfig = validConfig({
    wan: { mode: 'weighted', weights: [3, 1] },
    dns: { primary: '9.9.9.9' },
  });
  delete backupConfig.wifi.password;
  const bundle = createAuthoritativeBackup({
    config: backupConfig, revision: 9, createdAt: '2026-12-26T00:00:00.000Z', target: 'lab',
  });
  const preview = previewAuthoritativeBackup(bundle, { config: current, revision: 9 });
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.currentRevision, 9);
  assert.equal(preview.backupRevision, 9);
  assert.equal(preview.schemaVersion, 1);
  assert.equal(preview.configSchema, 2);
  assert.equal(preview.createdAt, '2026-12-26T00:00:00.000Z');
  assert.equal(preview.containsSecrets, false);
  assert.ok(preview.warnings.includes('SECRETS_NOT_INCLUDED'));
  assert.ok(!preview.warnings.includes('BACKUP_REVISION_OLDER'));
  assert.ok(!preview.warnings.includes('NO_REVISION_METADATA'));
  assert.deepEqual(
    preview.diff.added.map((e) => e.path),
    ['dns'],
  );
  assert.ok(preview.diff.removed.some((e) => e.path === 'legacy'));
  assert.ok(preview.diff.modified.some(
    (e) => e.path === 'wan.mode' && e.before === 'failover' && e.after === 'weighted',
  ));
  for (const subsystem of ['dns', 'legacy', 'wan']) {
    assert.ok(preview.affectedSubsystems.includes(subsystem), subsystem);
  }
  assert.ok(!JSON.stringify(preview).includes(FAKE_SECRET), 'preview leaked a secret marker');
});

test('previewAuthoritativeBackup rejects a tampered bundle and never throws', () => {
  const bundle = createAuthoritativeBackup({ config: validConfig(), revision: 3 });
  const tampered = structuredClone(bundle);
  tampered.files['config.json'].wan.mode = 'latency';
  assert.deepEqual(
    previewAuthoritativeBackup(tampered, { config: validConfig(), revision: 3 }),
    { ok: false, error: 'SHA256_MISMATCH', errors: ['SHA256_MISMATCH'] },
  );
  const tamperedMeta = structuredClone(bundle);
  tamperedMeta.meta.configRevision = 99;
  assert.equal(
    previewAuthoritativeBackup(tamperedMeta, { config: validConfig(), revision: 3 }).error,
    'SHA256_MISMATCH',
  );
  for (const bad of [null, undefined, 42, 'x', [], {}]) {
    const result = previewAuthoritativeBackup(bad, { config: validConfig(), revision: 1 });
    assert.equal(result.ok, false);
    assert.ok(Array.isArray(result.errors) && result.errors.length > 0);
  }
  assert.equal(previewAuthoritativeBackup(bundle).ok, true);
});

test('previewAuthoritativeBackup flags unsupported schema and duplicate device ids', () => {
  const badSchema = createAuthoritativeBackup({
    config: validConfig({ schema: 3 }), revision: 1,
  });
  const schemaPreview = previewAuthoritativeBackup(badSchema, { config: validConfig(), revision: 1 });
  assert.equal(schemaPreview.ok, false);
  assert.ok(schemaPreview.errors.includes('UNSUPPORTED_CONFIG_SCHEMA'));
  assert.equal(schemaPreview.configSchema, 3);

  const dupes = createAuthoritativeBackup({
    config: validConfig({ devices: [{ id: 'wan1' }, { id: 'wan1' }] }), revision: 1,
  });
  const dupePreview = previewAuthoritativeBackup(dupes, { config: validConfig(), revision: 1 });
  assert.equal(dupePreview.ok, false);
  assert.ok(dupePreview.errors.includes('DUPLICATE_DEVICE_ID'));
});

test('previewAuthoritativeBackup warns on older revision and missing meta', () => {
  const older = createAuthoritativeBackup({ config: validConfig(), revision: 2 });
  const olderPreview = previewAuthoritativeBackup(older, { config: validConfig(), revision: 5 });
  assert.equal(olderPreview.ok, true);
  assert.ok(olderPreview.warnings.includes('BACKUP_REVISION_OLDER'));
  assert.equal(olderPreview.backupRevision, 2);
  assert.equal(olderPreview.currentRevision, 5);

  // Plain bundle without meta (e.g. created before authoritative backups).
  const plain = createBackup(
    { 'config.json': validConfig() },
    { createdAt: '2026-12-26T00:00:00.000Z', target: 'lab' },
  );
  const plainPreview = previewAuthoritativeBackup(plain, { config: validConfig(), revision: 5 });
  assert.equal(plainPreview.ok, true);
  assert.ok(plainPreview.warnings.includes('NO_REVISION_METADATA'));
  assert.equal(plainPreview.backupRevision, null);
});

test('mergePreservedSecrets fills missing secrets without overwriting or mutating', () => {
  const active = {
    wifi: { ssid: 'Old', password: FAKE_SECRET },
    devices: [{ id: 'wan1', token: FAKE_SECRET }, { id: 'wan2', token: FAKE_SECRET }],
    extra: { onlyInActive: true },
    vpn: { private_key: FAKE_SECRET },
  };
  const restored = {
    wifi: { ssid: 'New' },
    devices: [{ id: 'wan1' }],
    vpn: { private_key: 'FAKE_RESTORED_MARKER', enabled: true },
  };
  const merged = mergePreservedSecrets(active, restored);
  assert.deepEqual(merged, {
    wifi: { ssid: 'New', password: FAKE_SECRET },
    devices: [{ id: 'wan1', token: FAKE_SECRET }],
    vpn: { private_key: 'FAKE_RESTORED_MARKER', enabled: true },
  });
  // Inputs untouched, result is a clone.
  assert.deepEqual(restored.wifi, { ssid: 'New' });
  merged.wifi.ssid = 'Mutated';
  assert.equal(restored.wifi.ssid, 'New');
  // A present-but-null secret in restored counts as present and is kept.
  assert.deepEqual(
    mergePreservedSecrets({ password: FAKE_SECRET }, { password: null }),
    { password: null },
  );
});

test('validateGatewayConfig accepts valid and unknown-field configs', () => {
  assert.deepEqual(validateGatewayConfig(validConfig()), { ok: true, errors: [] });
  assert.deepEqual(
    validateGatewayConfig(validConfig({ futureSubsystem: { anything: [1, 2] } })),
    { ok: true, errors: [] },
  );
  assert.equal(validateGatewayConfig({ schema: 2, wan: {}, devices: [] }).ok, true);
});

test('validateGatewayConfig reports each error code', () => {
  assert.deepEqual(validateGatewayConfig(null), { ok: false, errors: ['INVALID_CONFIG'] });
  assert.deepEqual(validateGatewayConfig([1, 2]).errors, ['INVALID_CONFIG']);
  assert.ok(validateGatewayConfig(validConfig({ schema: 1 })).errors
    .includes('UNSUPPORTED_CONFIG_SCHEMA'));
  assert.ok(validateGatewayConfig(validConfig({ wan: null })).errors.includes('INVALID_WAN'));
  assert.ok(validateGatewayConfig(validConfig({ wan: { mode: 'bonding' } })).errors
    .includes('INVALID_WAN_MODE'));
  for (const mode of ['failover', 'weighted', 'latency']) {
    assert.equal(validateGatewayConfig(validConfig({ wan: { mode } })).ok, true, mode);
  }
  assert.ok(validateGatewayConfig(validConfig({ devices: {} })).errors
    .includes('INVALID_DEVICES'));
  assert.ok(validateGatewayConfig(validConfig({ devices: [{ name: 'no-id' }] })).errors
    .includes('MISSING_DEVICE_ID'));
  assert.ok(validateGatewayConfig(validConfig({ devices: [{ id: '' }] })).errors
    .includes('MISSING_DEVICE_ID'));
  assert.ok(validateGatewayConfig(validConfig({ devices: [{ id: 'a' }, { id: 'a' }] })).errors
    .includes('DUPLICATE_DEVICE_ID'));
  for (const weights of [[0], [-1], ['2'], [NaN], 'heavy']) {
    assert.ok(
      validateGatewayConfig(validConfig({ wan: { mode: 'weighted', weights } })).errors
        .includes('INVALID_WEIGHTS'),
      JSON.stringify(weights),
    );
  }
  assert.equal(
    validateGatewayConfig(validConfig({ wan: { mode: 'weighted', weights: [0.5, 2] } })).ok,
    true,
  );
});
