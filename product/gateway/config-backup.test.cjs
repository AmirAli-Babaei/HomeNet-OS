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
  redactSecrets,
  checkBackupCompatibility,
  summarizeConfigHistory,
  devicePolicySummary,
} = require('./config-backup.cjs');
const { canonicalString, sha256Hex } = require('./backup.cjs');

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
    confidentiality: 'shareable',
    recoveryScope: 'configuration-only',
    fullRecovery: false,
    secretsIncluded: false,
  });
  // A secret-free bundle must never be labelled full recovery.
  assert.equal(bundle.recoveryScope, 'configuration-only');
  assert.equal(bundle.confidentiality, 'shareable');
  assert.equal(bundle.fullRecovery, false);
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
  const tamperedPreview = previewAuthoritativeBackup(
    tampered, { config: validConfig(), revision: 3 },
  );
  assert.equal(tamperedPreview.ok, false);
  assert.equal(tamperedPreview.error, 'SHA256_MISMATCH');
  assert.deepEqual(tamperedPreview.errors, ['SHA256_MISMATCH']);
  assert.equal(tamperedPreview.fullRecovery, false);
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
  // Creating an authoritative backup of an invalid config is refused;
  // preview must still reject such bundles arriving from elsewhere.
  assert.throws(
    () => createAuthoritativeBackup({ config: validConfig({ schema: 3 }), revision: 1 }),
    /INVALID_ACTIVE_CONFIG:UNSUPPORTED_CONFIG_SCHEMA/,
  );
  const badSchema = createBackup(
    { 'config.json': validConfig({ schema: 3 }) }, { target: 'lab' },
  );
  const schemaPreview = previewAuthoritativeBackup(badSchema, { config: validConfig(), revision: 1 });
  assert.equal(schemaPreview.ok, false);
  assert.ok(schemaPreview.errors.includes('UNSUPPORTED_CONFIG_SCHEMA'));
  assert.equal(schemaPreview.configSchema, 3);

  assert.throws(
    () => createAuthoritativeBackup({
      config: validConfig({ devices: [{ id: 'wan1' }, { id: 'wan1' }] }), revision: 1,
    }),
    /INVALID_ACTIVE_CONFIG:DUPLICATE_DEVICE_ID/,
  );
  const dupes = createBackup(
    { 'config.json': validConfig({ devices: [{ id: 'wan1' }, { id: 'wan1' }] }) },
    { target: 'lab' },
  );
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
  for (const mode of ['failover', 'weighted', 'latency', 'strict']) {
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

// --- HN-N3B regression tests ---

function craftedBundle({ config, meta, files } = {}) {
  const payload = {
    schema: 1, target: 'lab', createdAt: '2026-01-01T00:00:00.000Z',
    encrypted: false, containsSecrets: false, confidentiality: 'shareable',
    recoveryScope: 'configuration-only', fullRecovery: false,
    files: files ?? { 'config.json': config }, removedFieldsCount: 0,
  };
  if (meta !== undefined) payload.meta = meta;
  return { ...payload, sha256: sha256Hex(canonicalString(payload)) };
}

test('preview rejects lying meta, extra files, planted secrets; warns on newer revision', () => {
  const config = validConfig();
  delete config.wifi.password;
  // Valid digest over meta that lies about revision type and digest.
  const lying = craftedBundle({
    config,
    meta: {
      kind: 'authoritative-config', configRevision: '999',
      configDigest: 'deadbeef', configSchema: 2,
    },
  });
  const lyingPreview = previewAuthoritativeBackup(lying, { config: validConfig(), revision: 5 });
  assert.equal(lyingPreview.ok, false);
  assert.ok(lyingPreview.errors.includes('INVALID_BACKUP_REVISION'));
  assert.ok(lyingPreview.errors.includes('META_DIGEST_MISMATCH'));
  assert.equal(lyingPreview.backupRevision, null);
  const lyingCompat = checkBackupCompatibility(lying, { config: validConfig(), revision: 5 });
  assert.equal(lyingCompat.compatible, false);
  assert.ok(lyingCompat.errors.includes('meta-digest'));

  const extra = craftedBundle({
    config, files: { 'config.json': config, 'evil.json': { x: 1 } },
  });
  const extraPreview = previewAuthoritativeBackup(extra, { config: validConfig(), revision: 5 });
  assert.equal(extraPreview.ok, false);
  assert.ok(extraPreview.errors.includes('UNEXPECTED_FILES'));
  assert.equal(checkBackupCompatibility(extra, { revision: 5 }).compatible, false);

  const planted = craftedBundle({
    config: { ...config, wifi: { ssid: 'Home', password: 'FAKE_PLANTED' } },
  });
  const plantedPreview = previewAuthoritativeBackup(planted, { config: validConfig(), revision: 5 });
  assert.equal(plantedPreview.ok, false);
  assert.equal(plantedPreview.error, 'SECRETS_IN_PLAIN_BUNDLE');

  const newer = createAuthoritativeBackup({ config: validConfig(), revision: 99 });
  const newerPreview = previewAuthoritativeBackup(newer, { config: validConfig(), revision: 5 });
  assert.equal(newerPreview.ok, true);
  assert.ok(newerPreview.warnings.includes('BACKUP_REVISION_NEWER'));
  // Scope semantics are explicit on every successful preview.
  assert.equal(newerPreview.recoveryScope, 'configuration-only');
  assert.equal(newerPreview.confidentiality, 'shareable');
  assert.equal(newerPreview.shareable, true);
  assert.equal(newerPreview.fullRecovery, false);
  assert.equal(newerPreview.secretsIncluded, false);
  const compat = checkBackupCompatibility(newer, { config: validConfig(), revision: 5 });
  assert.equal(compat.compatible, true);
  assert.equal(compat.fullRecovery, false);
  assert.equal(compat.recoveryScope, 'configuration-only');
});

test('diff and redaction mask credential strings under innocent keys', () => {
  const link = 'vless://11111111-2222-3333-4444-555555555555@h.example:443';
  const diff = diffConfig(
    { vpn: { note: link }, endpoint: 'https://user:FAKE_PASS@h.example/' },
    { vpn: { note: 'changed' }, endpoint: 'https://h.example/' },
  );
  const dumped = JSON.stringify(diff);
  assert.ok(!dumped.includes('11111111') && !dumped.includes('FAKE_PASS'));
  const redacted = redactSecrets({ note: link, pair: 'token=FAKE_TOK' });
  assert.ok(!JSON.stringify(redacted).includes('FAKE_TOK'));
  assert.ok(!JSON.stringify(redacted).includes('vless://'));
});

test('mergePreservedSecrets matches array secrets by id, not index', () => {
  const active = {
    devices: [
      { id: 1, token: 'FAKE_A' },
      { id: 2, token: 'FAKE_B' },
    ],
    vpn: { note: 'vless://11111111-2222-3333-4444-555555555555@h:443', enabled: true },
    wifi: { ssid: 'Old', password: FAKE_SECRET },
  };
  const restored = {
    devices: [{ id: 2 }, { id: 1 }, { id: 3 }],
    vpn: { note: '•••', enabled: false },
    wifi: { ssid: 'New', password: '•••' },
  };
  const merged = mergePreservedSecrets(active, restored);
  assert.deepEqual(merged.devices, [
    { id: 2, token: 'FAKE_B' },
    { id: 1, token: 'FAKE_A' },
    { id: 3 }, // unknown id inherits nothing
  ]);
  assert.equal(merged.vpn.note, active.vpn.note);
  assert.equal(merged.vpn.enabled, false);
  assert.equal(merged.wifi.password, FAKE_SECRET);
  // Missing credential-string key preserved; missing subsystem not resurrected.
  const merged2 = mergePreservedSecrets(active, { vpn: { enabled: true } });
  assert.equal(merged2.vpn.note, active.vpn.note);
  assert.equal(merged2.wifi, undefined);
});

test('deep/corrupt inputs fail closed without stack overflow or leaked text', () => {
  let deep = {};
  let cur = deep;
  for (let i = 0; i < 5000; i += 1) { cur.a = {}; cur = cur.a; }
  // Built by hand: even canonicalising this for a digest must not be
  // required before the bundle is rejected as too deep.
  const bundle = {
    schema: 1, target: 'lab', createdAt: '2026-01-01T00:00:00.000Z',
    encrypted: false, containsSecrets: false, confidentiality: 'shareable',
    recoveryScope: 'configuration-only', fullRecovery: false,
    files: { 'config.json': { schema: 2, wan: {}, devices: [], deep } },
    removedFieldsCount: 0, sha256: '0'.repeat(64),
  };
  const preview = previewAuthoritativeBackup(bundle, { config: validConfig(), revision: 1 });
  assert.equal(preview.ok, false);
  assert.match(preview.error, /^[A-Z][A-Z0-9_]*$/);
  const compat = checkBackupCompatibility(bundle, { revision: 1 });
  assert.equal(compat.compatible, false);
  const diff = diffConfig({ deep }, { deep: { a: 1 } });
  assert.ok(JSON.stringify(diff).length < 10000);
  assert.equal({}.polluted, undefined);
  const protoRestored = JSON.parse('{"__proto__":{"polluted":true},"schema":2}');
  mergePreservedSecrets({ schema: 2 }, protoRestored);
  assert.equal({}.polluted, undefined);
});

test('history LKG is never the pending current revision', () => {
  const only = summarizeConfigHistory({
    revision: 9, pending: true, history: [{ revision: 9, at: '2026-01-01T00:00:00.000Z' }],
  });
  assert.equal(only.lastKnownGood, null);
  const dup = summarizeConfigHistory({
    revision: 9,
    history: [
      { revision: 8, at: '2026-01-01T00:00:00.000Z' },
      { revision: 8, at: '2026-01-02T00:00:00.000Z' },
    ],
  });
  assert.equal(dup.entries.length, 1);
  assert.equal(dup.entries[0].at, '2026-01-02T00:00:00.000Z');
});

test('perf sanity: 1000-device diff and 10000-profile redaction', () => {
  const devices = Array.from({ length: 1000 }, (_, i) => ({
    id: i + 1, name: `device-${i}`, group: i % 10, downKbit: 1000 + i, hours: [0, 24],
  }));
  const before = { schema: 2, wan: { mode: 'failover' }, devices };
  const after = structuredClone(before);
  after.devices[999].name = 'changed';
  after.devices.push({ id: 1001, name: 'new', group: 1, downKbit: 0, hours: [0, 24] });
  let start = performance.now();
  const diff = diffConfig(before, after);
  const diffMs = performance.now() - start;
  assert.deepEqual(diff.modified.map((m) => m.path), ['devices[999].name']);
  assert.equal(diff.added.length, 1);
  assert.ok(diffMs < 2000, `1000-device diff took ${diffMs}ms`);

  const profiles = Array.from({ length: 10000 }, (_, i) => ({
    id: i,
    name: `profile-${i}`,
    note: `vless://11111111-2222-3333-4444-${String(i).padStart(12, '0')}@h.example:443`,
    password: `FAKE_PW_${i}`,
  }));
  start = performance.now();
  const redacted = redactSecrets({ profiles });
  const redactMs = performance.now() - start;
  const dumped = JSON.stringify(redacted);
  assert.ok(!dumped.includes('FAKE_PW_') && !dumped.includes('vless://'));
  assert.ok(redactMs < 2000, `10000-profile redaction took ${redactMs}ms`);

  start = performance.now();
  const summary = devicePolicySummary({
    devices,
    groups: Array.from({ length: 10 }, (_, i) => ({ id: i })),
    rules: devices.map((d) => ({ device: d.id })),
    firewall: { blocks: devices.map((d) => ({ device: d.id })), forwards: [] },
  });
  const summaryMs = performance.now() - start;
  assert.equal(summary.devices[0].policy.rules, 1);
  assert.equal(summary.groups[0].members, 100);
  assert.ok(summaryMs < 2000, `device summary took ${summaryMs}ms`);
});
