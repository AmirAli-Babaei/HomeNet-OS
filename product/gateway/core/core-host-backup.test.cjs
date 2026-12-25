// LAB_ONLY HN-N3: real HTTP integration tests for authoritative backup/restore.
// Fake guest only; no modem, no network beyond 127.0.0.1 ephemeral port.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { serve } = require('./core-host.cjs');

const baseConfig = () => ({
  schema: 2,
  wan: { mode: 'failover', enabled: [true, true], weights: [1, 1] },
  wifi: { ssid: 'HomeNet', password: 'FAKE_SECRET_PW' },
  devices: [{ id: 'd1', name: 'phone' }],
});

async function harness(t, { failApply = false, applyDelayMs = 0 } = {}) {
  const state = { config: baseConfig(), revision: 7 };
  const request = async (op, input = {}) => {
    if (op === 'status') return { ok: true, result: { config: structuredClone(state.config), revision: state.revision, history: [], wans: [] } };
    if (op === 'apply') {
      if (applyDelayMs) await new Promise((r) => setTimeout(r, applyDelayMs));
      if (failApply) return { ok: false, error: 'APPLY_FAILED_LAB' };
      if (input.revision !== state.revision) return { ok: false, error: 'REVISION_CONFLICT' };
      state.config = structuredClone(input.config); state.revision += 1;
      return { ok: true, result: { config: structuredClone(state.config), revision: state.revision } };
    }
    return { ok: false, error: 'UNKNOWN_OP' };
  };
  const tokens = { admin: 'admin-test-token', viewer: 'viewer-test-token' };
  const server = serve(request, tokens);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { token = tokens.admin, body, headers = {} } = {}) => {
    const r = await fetch(url + path, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
    });
    return { code: r.status, data: await r.json().catch(() => ({})) };
  };
  return { state, tokens, call, url };
}

test('active config API: viewer redacted, admin full, unauthenticated 401', async (t) => {
  const h = await harness(t);
  const v = await h.call('GET', '/api/config/active', { token: h.tokens.viewer });
  assert.equal(v.code, 200); assert.equal(v.data.revision, 7);
  assert.ok(v.data.digest); assert.equal(v.data.applyStatus, 'applied');
  assert.ok(!JSON.stringify(v.data).includes('FAKE_SECRET_PW'));
  const a = await h.call('GET', '/api/config/active');
  assert.equal(a.data.config.wifi.password, 'FAKE_SECRET_PW');
  const no = await fetch(h.url + '/api/config/active');
  assert.equal(no.status, 401);
});

test('backup export is authoritative: client entries rejected, secrets stripped, revision bound', async (t) => {
  const h = await harness(t);
  const bad = await h.call('POST', '/api/backup-export', { body: { entries: { 'config.json': { schema: 2, wan: {}, devices: [] } } } });
  assert.equal(bad.code, 400); assert.equal(bad.data.error, 'CLIENT_ENTRIES_NOT_ACCEPTED');
  const ok = await h.call('POST', '/api/backup-export', { body: {} });
  assert.equal(ok.code, 200); assert.equal(ok.data.revision, 7);
  assert.equal(ok.data.bundle.meta.configRevision, 7);
  assert.equal(ok.data.bundle.files['config.json'].wifi.ssid, 'HomeNet');
  assert.ok(!JSON.stringify(ok.data.bundle).includes('FAKE_SECRET_PW'));
  const viewer = await h.call('POST', '/api/backup-export', { token: h.tokens.viewer, body: {} });
  assert.equal(viewer.code, 403);
});

test('preview diffs against active config, rejects currentEntries and tampering', async (t) => {
  const h = await harness(t);
  const exp = await h.call('POST', '/api/backup-export', { body: {} });
  h.state.config.wifi.ssid = 'Changed'; h.state.revision = 8;
  const bad = await h.call('POST', '/api/backup-preview', { body: { bundle: exp.data.bundle, currentEntries: {} } });
  assert.equal(bad.code, 400); assert.equal(bad.data.error, 'CLIENT_ENTRIES_NOT_ACCEPTED');
  const prev = await h.call('POST', '/api/backup-preview', { body: { bundle: exp.data.bundle } });
  assert.equal(prev.code, 200); assert.equal(prev.data.currentRevision, 8);
  assert.equal(prev.data.backupRevision, 7);
  assert.ok(prev.data.diff.modified.some((m) => m.path === 'wifi.ssid'));
  assert.ok(prev.data.warnings.includes('BACKUP_REVISION_OLDER'));
  assert.equal(h.state.config.wifi.ssid, 'Changed'); // preview mutates nothing
  const tampered = structuredClone(exp.data.bundle);
  tampered.files['config.json'].wifi.ssid = 'Evil';
  const tp = await h.call('POST', '/api/backup-preview', { body: { bundle: tampered } });
  assert.equal(tp.code, 422); assert.ok(JSON.stringify(tp.data).includes('SHA256_MISMATCH'));
});

test('restore: confirm required, revision conflict, success preserves secrets', async (t) => {
  const h = await harness(t);
  const exp = await h.call('POST', '/api/backup-export', { body: {} });
  h.state.config.wifi.ssid = 'Changed'; h.state.revision = 8;
  const noConfirm = await h.call('POST', '/api/backup-restore', { body: { bundle: exp.data.bundle, expectedRevision: 8 } });
  assert.equal(noConfirm.code, 400); assert.equal(noConfirm.data.error, 'CONFIRM_REQUIRED');
  const stale = await h.call('POST', '/api/backup-restore', { body: { bundle: exp.data.bundle, expectedRevision: 7, confirm: true } });
  assert.equal(stale.code, 409); assert.equal(stale.data.error, 'REVISION_CONFLICT');
  assert.equal(h.state.config.wifi.ssid, 'Changed');
  const viewer = await h.call('POST', '/api/backup-restore', { token: h.tokens.viewer, body: { bundle: exp.data.bundle, expectedRevision: 8, confirm: true } });
  assert.equal(viewer.code, 403);
  const ok = await h.call('POST', '/api/backup-restore', { body: { bundle: exp.data.bundle, expectedRevision: 8, confirm: true } });
  assert.equal(ok.code, 200); assert.equal(ok.data.revision, 9);
  assert.equal(h.state.config.wifi.ssid, 'HomeNet');
  assert.equal(h.state.config.wifi.password, 'FAKE_SECRET_PW'); // preserved, not in bundle
});

test('restore failure injection: apply failure leaves active config untouched', async (t) => {
  const h = await harness(t, { failApply: true });
  const exp = await h.call('POST', '/api/backup-export', { body: {} });
  h.state.config.wifi.ssid = 'Changed'; h.state.revision = 8;
  const r = await h.call('POST', '/api/backup-restore', { body: { bundle: exp.data.bundle, expectedRevision: 8, confirm: true } });
  assert.equal(r.code, 409); assert.equal(r.data.rolledBack, true);
  assert.equal(h.state.config.wifi.ssid, 'Changed'); assert.equal(h.state.revision, 8);
});

test('concurrent restore rejected with OPERATION_IN_PROGRESS, lock released after', async (t) => {
  const h = await harness(t, { applyDelayMs: 150 });
  const exp = await h.call('POST', '/api/backup-export', { body: {} });
  const body = { bundle: exp.data.bundle, expectedRevision: 7, confirm: true };
  const [r1, r2] = await Promise.all([
    h.call('POST', '/api/backup-restore', { body }),
    h.call('POST', '/api/backup-restore', { body }),
  ]);
  assert.deepEqual([r1.code, r2.code].sort(), [200, 409]);
  const again = await h.call('POST', '/api/backup-export', { body: {} });
  assert.equal(again.code, 200);
});

test('request validation: unexpected field, invalid JSON, wrong content-type, oversized, unknown route', async (t) => {
  const h = await harness(t);
  const un = await h.call('POST', '/api/backup-export', { body: { nope: 1 } });
  assert.equal(un.code, 400); assert.equal(un.data.error, 'UNEXPECTED_FIELD');
  const ij = await h.call('POST', '/api/backup-export', { body: '{broken' });
  assert.equal(ij.code, 400); assert.equal(ij.data.error, 'INVALID_REQUEST');
  const ct = await h.call('POST', '/api/backup-export', { body: '{}', headers: { 'content-type': 'text/plain' } });
  assert.equal(ct.code, 415);
  const big = await h.call('POST', '/api/backup-preview', { body: { bundle: { pad: 'x'.repeat(300000) } } });
  assert.equal(big.code, 413); assert.equal(big.data.error, 'BODY_LIMIT');
  const nf = await h.call('GET', '/api/nope');
  assert.equal(nf.code, 404);
});

test('audit log records backup events without secrets, admin only', async (t) => {
  const h = await harness(t);
  const exp = await h.call('POST', '/api/backup-export', { body: {} });
  await h.call('POST', '/api/backup-preview', { body: { bundle: exp.data.bundle } });
  const a = await h.call('GET', '/api/audit');
  assert.equal(a.code, 200);
  assert.deepEqual(a.data.events.map((e) => e.op), ['backup-preview', 'backup-export']);
  assert.ok(!JSON.stringify(a.data).includes('FAKE_SECRET_PW'));
  const v = await h.call('GET', '/api/audit', { token: h.tokens.viewer });
  assert.equal(v.code, 403);
});

test('backup round-trip: export, mutate, preview, restore returns to exported state', async (t) => {
  const h = await harness(t);
  const exp = await h.call('POST', '/api/backup-export', { body: {} });
  h.state.config = { ...baseConfig(), wifi: { ssid: 'Other', password: 'FAKE_SECRET_PW' }, devices: [] };
  h.state.revision = 20;
  const prev = await h.call('POST', '/api/backup-preview', { body: { bundle: exp.data.bundle } });
  assert.equal(prev.code, 200);
  assert.ok(prev.data.diff.added.some((x) => x.path.startsWith('devices')));
  const ok = await h.call('POST', '/api/backup-restore', { body: { bundle: exp.data.bundle, expectedRevision: 20, confirm: true } });
  assert.equal(ok.code, 200);
  assert.equal(h.state.config.wifi.ssid, 'HomeNet');
  assert.equal(h.state.config.devices.length, 1);
});
