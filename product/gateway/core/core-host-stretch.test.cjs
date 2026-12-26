// LAB_ONLY HN-N3 stretch: history/LKG, compatibility, redaction,
// diagnostics export, device policy summary. Fake guest; 127.0.0.1 only.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { serve } = require('./core-host.cjs');
const {
  createAuthoritativeBackup, checkBackupCompatibility, redactSecrets,
  summarizeConfigHistory, devicePolicySummary,
} = require('../config-backup.cjs');

const FAKE_UUID = '11111111-2222-3333-4444-555555555555';
const baseConfig = () => ({
  schema: 2,
  wan: { mode: 'failover', enabled: [true, true], weights: [1, 1] },
  wifi: { ssid: 'HomeNet', password: 'FAKE_SECRET_PW' },
  vpn: { note: `vless://${FAKE_UUID}@example.invalid:443`, token: 'FAKE_TOKEN' },
  devices: [
    { id: 'd1', name: 'phone', group: 'g1', blocked: false, downKbit: 5000, hours: [0, 24] },
    { id: 'd2', name: 'tv', group: null, blocked: true },
  ],
  groups: [{ id: 'g1', name: 'family' }],
  rules: [{ device: 'd1', action: 'vpn' }],
  firewall: { blocks: [{ device: 'd2' }], forwards: [{ device: 'd1', port: 8080 }] },
  unknownDevices: 'block',
});

async function harness(t) {
  const state = {
    config: baseConfig(), revision: 9, pending: false,
    history: [
      { revision: 7, at: '2026-12-25T20:00:00.000Z' },
      { revision: 8, at: '2026-12-25T21:00:00.000Z', config: { schema: 2, wifi: { password: 'FAKE_OLD_PW' } } },
    ],
  };
  const request = async (op, input = {}) => {
    if (op === 'status') return { ok: true, result: structuredClone({ config: state.config, revision: state.revision, pending: state.pending, history: state.history, wans: [{ id: 1, healthy: true }], tunnels: [{ id: 1, name: 't', type: 'vless', healthy: true, host: 'example.invalid' }] }) };
    if (op === 'apply') { state.config = structuredClone(input.config); state.revision += 1; return { ok: true, result: { config: structuredClone(state.config), revision: state.revision } }; }
    return { ok: false, error: 'UNKNOWN_OP' };
  };
  const tokens = { admin: 'admin-test-token', viewer: 'viewer-test-token' };
  const server = serve(request, tokens);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { token = tokens.admin, body } = {}) => {
    const r = await fetch(url + path, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { code: r.status, data: await r.json().catch(() => ({})) };
  };
  return { state, tokens, call };
}

test('config history + LKG: confirmed current, pending falls back to history, content redacted', async (t) => {
  const h = await harness(t);
  const v = await h.call('GET', '/api/config/history', { token: h.tokens.viewer });
  assert.equal(v.code, 200);
  assert.equal(v.data.currentRevision, 9);
  assert.equal(v.data.lastKnownGood.revision, 9);
  assert.equal(v.data.lastKnownGood.basis, 'current-confirmed');
  assert.deepEqual(v.data.entries.map((e) => e.revision), [7, 8]);
  assert.equal(v.data.entries[0].configContent, 'UNAVAILABLE');
  assert.equal(v.data.entries[1].configContent, 'available-redacted');
  assert.ok(!JSON.stringify(v.data).includes('FAKE_OLD_PW'));
  h.state.pending = true;
  const p = await h.call('GET', '/api/config/history');
  assert.equal(p.data.applyStatus, 'pending');
  assert.equal(p.data.lastKnownGood.revision, 8);
  assert.equal(p.data.lastKnownGood.basis, 'history-before-pending');
});

test('backup compatibility: good bundle compatible, tampered/old-schema incompatible, viewer 403', async (t) => {
  const h = await harness(t);
  const bundle = createAuthoritativeBackup({ config: baseConfig(), revision: 9, createdAt: '2026-12-26T00:00:00.000Z', target: 'lab' });
  const ok = await h.call('POST', '/api/backup-compatibility', { body: { bundle } });
  assert.equal(ok.code, 200); assert.equal(ok.data.compatible, true);
  assert.equal(ok.data.recoveryScope, 'configuration-only');
  assert.equal(ok.data.fullRecovery, false);
  assert.equal(ok.data.shareable, true);
  assert.ok(ok.data.checks.every((c) => c.ok));
  assert.ok(ok.data.warnings.includes('SECRETS_NOT_INCLUDED'));
  const tampered = structuredClone(bundle);
  tampered.files['config.json'].wifi.ssid = 'Evil';
  const bad = await h.call('POST', '/api/backup-compatibility', { body: { bundle: tampered } });
  assert.equal(bad.code, 200); assert.equal(bad.data.compatible, false);
  assert.ok(bad.data.errors.includes('integrity-sha256'));
  const viewer = await h.call('POST', '/api/backup-compatibility', { token: h.tokens.viewer, body: { bundle } });
  assert.equal(viewer.code, 403);
  // unit: unsupported config schema is incompatible even with valid digest
  // (authoritative creation of an invalid config is now refused, so craft
  // the plain bundle directly)
  const { createBackup } = require('../backup.cjs');
  const old = createBackup(
    { 'config.json': { schema: 1, wan: {}, devices: [] } },
    { createdAt: '2026-12-26T00:00:00.000Z', target: 'lab' },
  );
  const rep = checkBackupCompatibility(old, { config: baseConfig(), revision: 9 });
  assert.equal(rep.compatible, false);
  assert.ok(rep.errors.includes('config-schema'));
});

test('redaction: secret keys, proxy links, UUIDs and bearer tokens masked anywhere', () => {
  const out = redactSecrets({
    password: 'FAKE_SECRET_PW',
    nested: [{ api_key: 'FAKE_KEY', note: `see vless://${FAKE_UUID}@h:443 and Bearer abc123` }],
    plain: 'HomeNet',
    id: FAKE_UUID,
  });
  const text = JSON.stringify(out);
  for (const secret of ['FAKE_SECRET_PW', 'FAKE_KEY', FAKE_UUID, 'abc123']) {
    assert.ok(!text.includes(secret), `leaked ${secret}`);
  }
  assert.equal(out.plain, 'HomeNet');
});

test('diagnostics export: redacted, admin only, no fabricated live data', async (t) => {
  const h = await harness(t);
  await h.call('POST', '/api/backup-export', { body: {} });
  const d = await h.call('GET', '/api/diagnostics/export');
  assert.equal(d.code, 200);
  assert.equal(d.data.containsSecrets, false);
  assert.equal(d.data.recoveryScope, 'diagnostics-only');
  assert.equal(d.data.fullRecovery, false);
  assert.equal(d.data.shareable, true);
  assert.equal(d.data.revision, 9);
  assert.ok(d.data.digest);
  const text = JSON.stringify(d.data);
  for (const secret of ['FAKE_SECRET_PW', 'FAKE_TOKEN', FAKE_UUID]) {
    assert.ok(!text.includes(secret), `leaked ${secret}`);
  }
  assert.equal(d.data.devices.liveStatus, 'UNAVAILABLE');
  assert.ok(d.data.audit.some((e) => e.op === 'backup-export'));
  const v = await h.call('GET', '/api/diagnostics/export', { token: h.tokens.viewer });
  assert.equal(v.code, 403);
});

test('device list/policy summary from active config only, live status UNAVAILABLE', async (t) => {
  const h = await harness(t);
  const d = await h.call('GET', '/api/devices', { token: h.tokens.viewer });
  assert.equal(d.code, 200);
  assert.equal(d.data.source, 'active-configuration');
  assert.equal(d.data.liveStatus, 'UNAVAILABLE');
  assert.equal(d.data.unknownDevicesPolicy, 'block');
  const phone = d.data.devices.find((x) => x.id === 'd1');
  assert.deepEqual(phone.policy, { rules: 1, blocks: 0, forwards: 1 });
  assert.equal(phone.limits.downKbit, 5000);
  assert.equal(d.data.groups[0].members, 1);
  assert.ok(!JSON.stringify(d.data).includes('FAKE_SECRET_PW'));
  // unit: empty config yields empty lists, not mock devices
  assert.deepEqual(devicePolicySummary({}).devices, []);
  assert.equal(summarizeConfigHistory({ revision: 3 }).lastKnownGood.revision, 3);
});
