'use strict';
// LAB_ONLY HN-N3 persistent wiring: vpn-runtime-host DI (fetcher/runtime,
// default UNAVAILABLE) + persistent-ledger accounting/quota + backup
// persistent-state sibling, over real HTTP on 127.0.0.1 ephemeral ports.
// Fake guest + fake fetcher/runtime only; no modem, no network fetch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('./core-host.cjs');

const TOKENS = { admin: 'admin-token-123', operator: 'operator-token-123', viewer: 'viewer-token-123' };
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0); // fixed bucket day (Asia/Tehran)
const NODE = 'vless://88888888-9999-4000-8000-222222222222@edge.example.com:443?type=tcp&security=reality&pbk='
  + 'K'.repeat(43) + '&sni=edge.example.com#US-Main';
const NODE2 = 'vless://88888888-9999-4000-8000-333333333333@edge2.example.com:443?type=tcp&security=reality&pbk='
  + 'K'.repeat(43) + '&sni=edge2.example.com#US-Backup';

const baseConfig = () => ({
  schema: 2,
  wan: { mode: 'failover', enabled: [true, true], weights: [1, 1] },
  wifi: { ssid: 'HomeNet', password: 'FAKE_SECRET_PW' },
  devices: [{ id: 'd1', name: 'phone' }],
});

// Mutable fake guest shared across server restarts within one test.
function guest() {
  const state = { config: baseConfig(), revision: 7 };
  const request = async (op, input = {}) => {
    if (op === 'status') return { ok: true, result: { config: structuredClone(state.config), revision: state.revision, history: [], wans: [], tunnels: [], pendingSeconds: null } };
    if (op === 'apply') {
      if (input.revision !== state.revision) return { ok: false, error: 'REVISION_CONFLICT' };
      state.config = structuredClone(input.config); state.revision += 1;
      return { ok: true, result: { config: structuredClone(state.config), revision: state.revision } };
    }
    return { ok: false, error: 'UNKNOWN_OP' };
  };
  return { state, request };
}

async function start(t, request, options = {}) {
  const srv = serve(request, TOKENS, { now: () => NOW, ...options });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, p, role, body) => {
    const r = await fetch(base + p, {
      method,
      headers: { authorization: `Bearer ${TOKENS[role]}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  return { srv, call, close: () => { srv.closeAllConnections(); srv.close(); } };
}

function tmpLedger(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'ledger.json');
}

const record = (call, counters, role = 'admin') =>
  call('POST', '/api/accounting/record', role, { deviceId: 'dev1', counters });

test('persistent ledger + quota survive restart, replay does not double-count', async (t) => {
  const ledgerPath = tmpLedger(t);
  const g = guest();
  const a = await start(t, g.request, { ledgerPath });
  // First snapshot is a baseline (delta 0): counters predate accounting.
  const first = await record(a.call, { down4: 1000, up4: 200, down6: 500, up6: 100 });
  assert.equal(first.status, 200);
  assert.equal(first.body.data.delta.totalBytes, 0);
  assert.equal(first.body.data.persisted, true);
  assert.equal(first.body.ledger.persistence, 'persistent-file');
  assert.equal(first.body.ledger.resetsOnRestart, false);
  const second = await record(a.call, { down4: 1600, up4: 300, down6: 700, up6: 150 });
  assert.equal(second.body.data.delta.totalBytes, 950);
  assert.equal(second.body.data.day.totalBytes, 950);
  // Viewer reads accounting but never sees the on-disk path; admin does.
  const acct = await a.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(acct.body.data.day.totalBytes, 950);
  assert.equal(acct.body.data.known, true);
  assert.equal(acct.body.ledger.filePath, undefined);
  const acctAdmin = await a.call('GET', '/api/accounting?deviceId=dev1&limitBytes=1000', 'admin');
  assert.equal(acctAdmin.body.ledger.filePath, ledgerPath);
  assert.equal(acctAdmin.body.quota.usedBytes, 950);
  assert.equal(acctAdmin.body.quota.status, 'warning');
  const quota = await a.call('POST', '/api/quota/evaluate', 'operator',
    { quota: { deviceId: 'dev1', limitBytes: 1000, period: 'monthly' } });
  assert.equal(quota.body.status, 'WARNING');
  assert.equal(quota.body.usedBytes, 950);
  assert.equal(quota.body.remainingBytes, 50);
  assert.equal(quota.body.applied, false);
  // Unknown device quota is UNAVAILABLE, never zero usage.
  const unknown = await a.call('POST', '/api/quota/evaluate', 'operator',
    { quota: { deviceId: 'ghost', limitBytes: 1000 } });
  assert.equal(unknown.body.status, 'UNAVAILABLE');
  assert.equal(unknown.body.persistentQuota.usedBytes, null);
  a.close();

  // Restart: fresh bridge/host, same ledger file.
  const b = await start(t, g.request, { ledgerPath });
  const after = await b.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(after.body.data.day.totalBytes, 950);
  assert.equal(after.body.ledger.persistence, 'persistent-file');
  const quotaAfter = await b.call('POST', '/api/quota/evaluate', 'operator',
    { quota: { deviceId: 'dev1', limitBytes: 900, period: 'monthly' } });
  assert.equal(quotaAfter.body.status, 'EXCEEDED');
  // Replaying the last counters after restart adds exactly 0.
  const replay = await record(b.call, { down4: 1600, up4: 300, down6: 700, up6: 150 });
  assert.equal(replay.body.data.delta.totalBytes, 0);
  assert.equal(replay.body.data.day.totalBytes, 950);
  const ov = await b.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.body.ledger.persistence, 'persistent-file');
  assert.equal(ov.body.ledger.resetsOnRestart, false);
  assert.equal(ov.body.planes.traffic.accounting.devices.includes('dev1'), true);
});

test('ledger path from env HOMENET_LEDGER_PATH; corrupt main recovers .bak degraded', async (t) => {
  const ledgerPath = tmpLedger(t);
  const g = guest();
  const a = await start(t, g.request, { env: { HOMENET_LEDGER_PATH: ledgerPath } });
  await record(a.call, { down4: 0, up4: 0, down6: 0, up6: 0 });
  await record(a.call, { down4: 950, up4: 0, down6: 0, up6: 0 });
  await record(a.call, { down4: 1950, up4: 0, down6: 0, up6: 0 });
  a.close();
  fs.writeFileSync(ledgerPath, 'not json{{{'); // torn/corrupt main
  const b = await start(t, g.request, { env: { HOMENET_LEDGER_PATH: ledgerPath } });
  const acct = await b.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  // Previous good generation (.bak, seq 2) recovered, flagged degraded --
  // never silently presented as a healthy zero or as the latest seq.
  assert.equal(acct.body.data.day.totalBytes, 950);
  assert.equal(acct.body.ledger.degraded, true);
  assert.equal(acct.body.ledger.loadSource, 'bak');
});

test('misconfigured ledger is UNAVAILABLE, never silently in-memory', async (t) => {
  const g = guest();
  const a = await start(t, g.request, { ledgerPath: tmpLedger(t), ledgerTimezone: 'Nope/Zone' });
  const rec = await record(a.call, { down4: 1, up4: 0, down6: 0, up6: 0 });
  assert.equal(rec.status, 503);
  assert.equal(rec.body.code, 'LEDGER_UNAVAILABLE');
  const acct = await a.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(acct.status, 503);
  const ov = await a.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.body.ledger.persistence, 'unavailable');
  assert.equal(ov.body.ledger.degraded, true);
});

test('RBAC unchanged: viewer/operator denied writes, viewer reads', async (t) => {
  const g = guest();
  const a = await start(t, g.request, { ledgerPath: tmpLedger(t) });
  for (const role of ['viewer', 'operator']) {
    const denied = await record(a.call, { down4: 5000, up4: 0, down6: 0, up6: 0 }, role);
    assert.equal(denied.status, 403, role);
    assert.equal(denied.body.error, 'ADMIN_REQUIRED');
    const dispatchDenied = await a.call('POST', '/api/vpn/dispatch', role,
      { op: 'recordTraffic', input: { deviceId: 'dev1', counters: { down4: 5000 } } });
    assert.equal(dispatchDenied.status, 403, role);
    assert.equal(dispatchDenied.body.code, 'ADMIN_REQUIRED');
    const refreshDenied = await a.call('POST', '/api/vpn/dispatch', role,
      { op: 'refreshSubscription', input: { sourceId: 's1' } });
    assert.equal(refreshDenied.status, 403, role);
  }
  assert.equal((await a.call('POST', '/api/quota/evaluate', 'viewer',
    { quota: { deviceId: 'dev1', limitBytes: 1 } })).status, 403);
  assert.equal((await a.call('POST', '/api/backup-export', 'viewer', {})).status, 403);
  // Denied writes counted nothing.
  const acct = await a.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(acct.status, 200);
  assert.equal(acct.body.data.known, false);
  assert.equal(acct.body.data.day.totalBytes, 0);
});

test('refresh failure preserves state; injected fetcher success refreshes', async (t) => {
  const g = guest();
  let failFetch = true;
  const seen = [];
  const fetcher = async (sourceId) => {
    seen.push(sourceId);
    if (failFetch) throw new Error('network down (fake)');
    return NODE2;
  };
  const a = await start(t, g.request, { vpnFetcher: fetcher });
  const imp = await a.call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'addSubscription', input: { sourceId: 's1', text: NODE } });
  assert.equal(imp.status, 200);
  const ov0 = await a.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov0.body.profiles.length, 1);
  assert.equal(ov0.body.supportedOps.find((o) => o.op === 'refreshSubscription').supported, true);
  assert.equal(ov0.body.registration.fetcher.registered, true);
  assert.equal(ov0.body.registration.refreshSupported, true);

  // Client-supplied fetchFn/headers are stripped; server fetcher is used.
  const failed = await a.call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'refreshSubscription', input: { sourceId: 's1', fetchFn: 'evil', headers: { x: 'y' } } });
  assert.equal(failed.status, 502);
  assert.equal(failed.body.code, 'FETCH_FAILED');
  assert.equal(failed.body.statePreserved, true);
  assert.equal(failed.body.preservedState.profileCount, 1);
  assert.equal(failed.body.retryable, true);
  assert.deepEqual(seen, ['s1']);
  const ov1 = await a.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov1.body.profiles.length, 1);
  assert.equal(ov1.body.subscriptions[0].sourceId, 's1');
  assert.equal(ov1.body.subscriptions[0].nodeCount, 1);
  assert.ok(!JSON.stringify(ov1.body).includes('88888888'));

  failFetch = false;
  const ok = await a.call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'refreshSubscription', input: { sourceId: 's1' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  const ov2 = await a.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov2.body.profiles.length, 1);
  assert.equal(ov2.body.subscriptions[0].nodeCount, 1);
});

test('default runtime/fetcher UNAVAILABLE honest; no bridge = 503, ledger independent', async (t) => {
  const g = guest();
  const a = await start(t, g.request, {});
  const ov = await a.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.body.status, 'PARTIAL');
  assert.equal(ov.body.processHealth.provenance, 'UNAVAILABLE');
  assert.deepEqual(ov.body.processHealth.tunnels, []);
  assert.equal(ov.body.registration.runtime.registered, false);
  assert.equal(ov.body.registration.fetcher.registered, false);
  assert.equal(ov.body.registration.refreshSupported, false);
  assert.equal(ov.body.supportedOps.find((o) => o.op === 'refreshSubscription').supported, false);
  assert.equal(ov.body.planes.process.provenance, 'UNAVAILABLE');
  assert.equal(ov.body.tunnelHealth.trafficVerified, false);
  const refresh = await a.call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'refreshSubscription', input: { sourceId: 's1' } });
  assert.equal(refresh.status, 501);
  assert.equal(refresh.body.code, 'FETCHER_REQUIRED');
  a.close();

  // Bridge explicitly unavailable: dispatch/overview honest UNAVAILABLE,
  // but persistent accounting (separate plane) still works.
  const b = await start(t, g.request, { vpnGateway: null, ledgerPath: tmpLedger(t) });
  const ovB = await b.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ovB.body.ok, false);
  assert.equal(ovB.body.status, 'UNAVAILABLE');
  assert.equal(ovB.body.provenance, 'UNAVAILABLE');
  assert.deepEqual(ovB.body.subscriptions, []);
  assert.deepEqual(ovB.body.profiles, []);
  const disp = await b.call('POST', '/api/vpn/dispatch', 'viewer', { op: 'listProfiles', input: {} });
  assert.equal(disp.status, 503);
  assert.equal(disp.body.code, 'RUNTIME_UNAVAILABLE');
  assert.equal(disp.body.provenance, 'UNAVAILABLE');
  await record(b.call, { down4: 0, up4: 0, down6: 0, up6: 0 });
  const rec = await record(b.call, { down4: 400, up4: 0, down6: 0, up6: 0 });
  assert.equal(rec.status, 200);
  assert.equal(rec.body.data.day.totalBytes, 400);

  // Env switch removes the bridge the same way.
  const c = await start(t, g.request, { env: { HOMENET_VPN_BRIDGE: 'unavailable' } });
  assert.equal((await c.call('GET', '/api/vpn/overview', 'viewer')).body.status, 'UNAVAILABLE');
});

test('injected runtime process plane is LAB, never traffic-verified', async (t) => {
  const g = guest();
  const runtime = { statusAll: () => [{ id: 't1', engine: 'xray', state: 'RUNNING', pid: 4242, lastError: null }] };
  const a = await start(t, g.request, { runtime });
  const ov = await a.call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.body.status, 'OK');
  assert.equal(ov.body.processHealth.provenance, 'LAB');
  assert.equal(ov.body.processHealth.tunnels[0].state, 'RUNNING');
  assert.equal(ov.body.processHealth.anyRunning, true);
  assert.equal(ov.body.registration.runtime.registered, true);
  // A running process proves neither tunnel health nor traffic.
  assert.equal(ov.body.processHealth.tunnelHealthy, null);
  assert.equal(ov.body.tunnelHealth.trafficVerified, false);
  assert.equal(ov.body.planes.traffic.trafficVerified, false);
});

test('backup/restore includes persistent state as local-only sibling', async (t) => {
  const ledgerPath = tmpLedger(t);
  const g = guest();
  const a = await start(t, g.request, { ledgerPath });
  await record(a.call, { down4: 1000, up4: 200, down6: 500, up6: 100 });
  await record(a.call, { down4: 1600, up4: 300, down6: 700, up6: 150 }); // 950 total

  const exp = await a.call('POST', '/api/backup-export', 'admin', {});
  assert.equal(exp.status, 200);
  // Bundle itself stays shareable/configuration-only, secret-free.
  assert.equal(exp.body.recoveryScope, 'configuration-only');
  assert.equal(exp.body.shareable, true);
  assert.ok(!JSON.stringify(exp.body.bundle).includes('FAKE_SECRET_PW'));
  assert.ok(!JSON.stringify(exp.body.bundle).includes('dev1'));
  // Persistent state is a separate, local-only, digest-bound sibling.
  assert.equal(exp.body.persistentStateIncluded, true);
  assert.equal(exp.body.persistentState.shareable, false);
  assert.equal(exp.body.persistentState.confidentiality, 'local-only');
  assert.equal(exp.body.persistentState.state.devices.dev1.total.down4, 600);
  assert.ok(exp.body.warnings.includes('PERSISTENT_STATE_LOCAL_ONLY'));
  assert.ok(!JSON.stringify(exp.body.persistentState).includes('FAKE_SECRET_PW'));

  const prev = await a.call('POST', '/api/backup-preview', 'admin',
    { bundle: exp.body.bundle, persistentState: exp.body.persistentState });
  assert.equal(prev.status, 200);
  assert.equal(prev.body.persistentState.valid, true);
  assert.equal(prev.body.persistentState.devices, 1);

  // Move both planes forward, then restore: config AND ledger roll back.
  await record(a.call, { down4: 2600, up4: 300, down6: 700, up6: 150 }); // +1000
  g.state.config.wifi.ssid = 'Changed'; g.state.revision = 8;
  const tampered = structuredClone(exp.body.persistentState);
  tampered.state.seq += 1;
  const badPrev = await a.call('POST', '/api/backup-preview', 'admin',
    { bundle: exp.body.bundle, persistentState: tampered });
  assert.equal(badPrev.status, 422);
  assert.equal(badPrev.body.persistentState.valid, false);
  const badRestore = await a.call('POST', '/api/backup-restore', 'admin',
    { bundle: exp.body.bundle, persistentState: tampered, expectedRevision: 8, confirm: true });
  assert.equal(badRestore.status, 422);
  assert.equal(badRestore.body.error, 'INVALID_PERSISTENT_STATE');
  assert.equal(g.state.config.wifi.ssid, 'Changed'); // nothing applied

  const ok = await a.call('POST', '/api/backup-restore', 'admin',
    { bundle: exp.body.bundle, persistentState: exp.body.persistentState, expectedRevision: 8, confirm: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.persistentRestored, true);
  assert.equal(ok.body.persistentSeq, exp.body.persistentState.seq);
  assert.equal(g.state.config.wifi.ssid, 'HomeNet');
  assert.equal(g.state.config.wifi.password, 'FAKE_SECRET_PW'); // preserved from active
  const acct = await a.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(acct.body.data.day.totalBytes, 950); // ledger rolled back too
  a.close();

  // Restored ledger survives a restart on the same file.
  const b = await start(t, g.request, { ledgerPath });
  assert.equal((await b.call('GET', '/api/accounting?deviceId=dev1', 'viewer')).body.data.day.totalBytes, 950);
  b.close();

  // Without a configured ledger, persistent restore fails before applying.
  const c = await start(t, g.request, {});
  const noLedger = await c.call('POST', '/api/backup-restore', 'admin',
    { bundle: exp.body.bundle, persistentState: exp.body.persistentState, expectedRevision: g.state.revision, confirm: true });
  assert.equal(noLedger.status, 409);
  assert.equal(noLedger.body.error, 'PERSISTENT_LEDGER_UNAVAILABLE');
  assert.equal(noLedger.body.applied, false);
  const expNoLedger = await c.call('POST', '/api/backup-export', 'admin', {});
  assert.equal(expNoLedger.body.persistentState, null);
  assert.equal(expNoLedger.body.persistentStateIncluded, false);
  assert.ok(expNoLedger.body.warnings.includes('PERSISTENT_STATE_UNAVAILABLE'));
});
