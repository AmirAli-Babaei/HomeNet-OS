// LAB_ONLY HN-N3 accounting validation: bridge in-memory ledger vs
// persistent backend ledger must never double-count the same counter
// stream; restart / counter-reset / backup-restore / quota timezone;
// bonding display consumes the observer contract as UNVERIFIED.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('./core-host.cjs');

const TOKENS = { admin: 'admin-token-123', operator: 'operator-token-123', viewer: 'viewer-token-123' };
const baseConfig = () => ({ schema: 2, wan: { mode: 'failover', enabled: [true, true], weights: [1, 1] },
  wifi: { ssid: 'HomeNet', password: 'FAKE_SECRET_PW' }, devices: [{ id: 'd1', name: 'phone' }] });
function guest() {
  const state = { config: baseConfig(), revision: 7 };
  const request = async (op, input = {}) => {
    if (op === 'status') return { ok: true, result: { config: structuredClone(state.config), revision: state.revision, history: [], wans: [], tunnels: [], pendingSeconds: null } };
    if (op === 'apply') { state.config = structuredClone(input.config); state.revision += 1;
      return { ok: true, result: { config: structuredClone(state.config), revision: state.revision } }; }
    return { ok: false, error: 'UNKNOWN_OP' };
  };
  return { state, request };
}
async function start(t, request, options = {}) {
  const srv = serve(request, TOKENS, options);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, p, role, body) => {
    const r = await fetch(base + p, { method,
      headers: { authorization: `Bearer ${TOKENS[role]}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return { call, close: () => { srv.closeAllConnections(); srv.close(); } };
}
const tmpLedger = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-acct-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return path.join(dir, 'ledger.json'); };
const rec = (call, body) => call('POST', '/api/accounting/record', 'admin', { deviceId: 'dev1', ...body });
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

test('persistent mode: bridge in-memory ledger is never also fed (no double count)', async (t) => {
  const seen = [];
  const spyBridge = { contractVersion: 'spy', dispatch: async (op) => { seen.push(op);
    return { ok: true, code: 'OK', data: { day: { totalBytes: 999999 } } }; } };
  const a = await start(t, guest().request,
    { now: () => NOW, ledgerPath: tmpLedger(t), vpnGateway: spyBridge });
  await rec(a.call, { counters: { down4: 1000 }, sampleId: 's1' });
  const r = await rec(a.call, { counters: { down4: 1600 }, sampleId: 's2' });
  assert.equal(r.body.data.day.totalBytes, 600); // persistent only, not 600+bridge
  const acct = await a.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(acct.body.data.day.totalBytes, 600);
  assert.deepEqual(seen.filter((op) => op === 'recordTraffic' || op === 'getTrafficAccounting'), []);
});

test('in-memory mode: baseline, sampleId replay and bootId reset match persistent semantics', async (t) => {
  let now = NOW;
  const a = await start(t, guest().request, { now: () => now, env: {} });
  const first = await rec(a.call, { counters: { down4: 5000, up4: 500 }, sampleId: 'a1', bootId: 'boot-1' });
  assert.equal(first.body.data.day.totalBytes, 0); // baseline, not lifetime counters
  assert.equal(first.body.ledger.persistence, 'in-memory');
  assert.equal(first.body.ledger.resetsOnRestart, true);
  const second = await rec(a.call, { counters: { down4: 5600, up4: 600 }, sampleId: 'a2', bootId: 'boot-1' });
  assert.equal(second.body.data.day.totalBytes, 700);
  // Replay with reboot flag must not recount.
  const dup = await rec(a.call, { counters: { down4: 5600, up4: 600 }, sampleId: 'a2', reboot: true });
  assert.equal(dup.body.data.duplicate, true);
  assert.equal(dup.body.data.day.totalBytes, 700);
  // Counter reset via bootId change: post-reset value is the delta, once.
  const reset = await rec(a.call, { counters: { down4: 100, up4: 10 }, sampleId: 'a3', bootId: 'boot-2' });
  assert.equal(reset.body.data.day.totalBytes, 810);
  const resetDup = await rec(a.call, { counters: { down4: 100, up4: 10 }, sampleId: 'a3', bootId: 'boot-2' });
  assert.equal(resetDup.body.data.day.totalBytes, 810);
  a.close();
  // Restart in-memory: totals reset (labelled), but first snapshot is a
  // baseline so lifetime counters are not recounted as today's usage.
  const b = await start(t, guest().request, { now: () => now, env: {} });
  const after = await rec(b.call, { counters: { down4: 9000, up4: 900 }, sampleId: 'b1' });
  assert.equal(after.body.data.day.totalBytes, 0);
});

test('quota timezone: Asia/Tehran midnight, not UTC, in persistent mode', async (t) => {
  let now = Date.UTC(2026, 11, 25, 20, 29, 0); // 2026-12-25 23:59 Tehran
  const a = await start(t, guest().request, { now: () => now, ledgerPath: tmpLedger(t) });
  await rec(a.call, { counters: { down4: 0 }, sampleId: 't1' });
  await rec(a.call, { counters: { down4: 400 }, sampleId: 't2' });
  now = Date.UTC(2026, 11, 25, 20, 31, 0); // 2026-12-26 00:01 Tehran, still 25th UTC
  const r = await rec(a.call, { counters: { down4: 700 }, sampleId: 't3' });
  assert.equal(r.body.data.dayKey, '2026-12-26');
  assert.equal(r.body.data.day.totalBytes, 300); // new Tehran day
  assert.equal(r.body.data.month.totalBytes, 700);
  const q = await a.call('GET', '/api/accounting?deviceId=dev1&limitBytes=1000&period=daily', 'viewer');
  assert.equal(q.body.quota.usedBytes, 300);
  assert.equal(q.body.quota.timezone, 'Asia/Tehran');
});

test('backup restore of older ledger seq is flagged; sampleId replay after restore dedupes', async (t) => {
  const a = await start(t, guest().request, { now: () => NOW, ledgerPath: tmpLedger(t) });
  await rec(a.call, { counters: { down4: 0 }, sampleId: 's1' });
  await rec(a.call, { counters: { down4: 500 }, sampleId: 's2' });
  const exp = await a.call('POST', '/api/backup-export', 'admin', {});
  assert.equal(exp.body.persistentStateIncluded, true);
  const older = exp.body.persistentState;
  await rec(a.call, { counters: { down4: 900 }, sampleId: 's3' }); // seq advances past backup
  const prev = await a.call('POST', '/api/backup-preview', 'admin',
    { bundle: exp.body.bundle, persistentState: older });
  assert.equal(prev.body.persistentState.seqRegression, true);
  assert.match(prev.body.persistentState.warning, /PERSISTENT_SEQ_REGRESSION/);
  const status = await a.call('GET', '/api/status', 'admin');
  const restored = await a.call('POST', '/api/backup-restore', 'admin',
    { bundle: exp.body.bundle, persistentState: older, confirm: true,
      expectedRevision: status.body.revision ?? 7 });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal(restored.body.persistentRestored, true);
  assert.equal(restored.body.persistentSeqRegression, true);
  // s2 was inside the restored snapshot: replaying it adds 0.
  const replay = await rec(a.call, { counters: { down4: 500 }, sampleId: 's2' });
  assert.equal(replay.body.data.duplicate, true);
  assert.equal(replay.body.data.day.totalBytes, 500);
});

test('bonding display consumes observer contract, stays UNVERIFIED', async (t) => {
  const observer = { status: 'UNVERIFIED', mptcp: true, subflowCount: 2,
    paths: [{ wanId: 'wan1' }, { wanId: 'wan2' }], reason: 'NO_PER_PATH_PAYLOAD_PROOF' };
  const a = await start(t, guest().request, { now: () => NOW, env: {},
    bondingObserver: async () => observer,
    bondingStatus: { availability: 'available', mode: 'true-bonding', members: [{ id: 'wan1' }, { id: 'wan2' }] } });
  const b = await a.call('GET', '/api/bonding', 'viewer');
  assert.equal(b.body.verifiedTrueBonding, false);
  assert.equal(b.body.classification, 'unverified-bonding-claim');
  assert.equal(b.body.observer.status, 'UNVERIFIED');
  assert.equal(b.body.display.label, 'UNVERIFIED');
  assert.deepEqual(b.body.observer.paths, [{ wanId: 'wan1' }, { wanId: 'wan2' }]);
  // Default (no observer injected) is also UNVERIFIED, never verified.
  const c = await start(t, guest().request, { now: () => NOW, env: {} });
  const d = await c.call('GET', '/api/bonding', 'viewer');
  assert.equal(d.body.observer.status, 'UNVERIFIED');
  assert.equal(d.body.observer.reason, 'OBSERVER_UNAVAILABLE');
  assert.equal(d.body.verifiedTrueBonding, false);
  // Throwing observer fails closed, does not 500 or verify.
  const e = await start(t, guest().request, { now: () => NOW, env: {},
    bondingObserver: async () => { throw new Error('boom 10.0.0.1'); } });
  const f = await e.call('GET', '/api/bonding', 'viewer');
  assert.equal(f.status, 200);
  assert.equal(f.body.observer.reason, 'OBSERVER_UNAVAILABLE');
  assert.equal(JSON.stringify(f.body).includes('10.0.0.1'), false);
});
