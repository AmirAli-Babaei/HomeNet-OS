'use strict';
// HTTP -> AGY bridge integration tests. The bridge/managers are the real
// AGY modules (in-memory); tunnel processes in the restart test are a fake
// spawn injected into the real MultiTunnelManager, labelled as such --
// no real engine, network, or modem is touched (LAB_ONLY).
const test = require('node:test');
const assert = require('node:assert/strict');
const { serve } = require('./core-host.cjs');
const { createUnifiedVpnGateway } = require('../../subscription/gateway-runtime-bridge.cjs');
const { VpnSubscriptionManager } = require('../../subscription/manager.cjs');
const { VpnGroupManager } = require('../../subscription/groups-policies.cjs');
const { MultiTunnelManager } = require('../../subscription/runtime-manager.cjs');
const { IranGeoRouter } = require('../../subscription/iran-router.cjs');
const { queryProfiles } = require('../vpn-integration.cjs');
const wanInt = require('../wan-integration.cjs');

const TOKENS = { admin: 'admin-token-123', operator: 'operator-token-123', viewer: 'viewer-token-123' };
const CFG = { schema: 3, devices: [], groups: [], rules: [], vpn: { tunnels: [] },
  wan: { enabled: [true], mode: 'failover', order: [1], weights: [1] },
  dns: { upstreams: [], enforce: false, blocked: [] },
  firewall: { blocks: [], forwards: [] }, unknownDevices: 'block', time: { utcOffsetMinutes: 210 } };
const NODE = 'vless://88888888-9999-4000-8000-222222222222@edge.example.com:443?type=tcp&security=reality&pbk='
  + 'K'.repeat(43) + '&sni=edge.example.com#US-Main';

async function start(options = {}, guestOk = true) {
  const request = async () => guestOk
    ? { ok: true, result: { config: CFG, revision: 1, wans: [{ id: 1, healthy: true, rttMs: 10, rxBytes: 5, txBytes: 6 }],
        tunnels: [], history: [], pendingSeconds: null, selected: [1] } }
    : { ok: false, error: 'GUEST_DOWN' };
  const srv = serve(request, TOKENS, options);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, role, body) => {
    const r = await fetch(base + path, { method,
      headers: { authorization: `Bearer ${TOKENS[role]}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return { srv, call };
}

test('RBAC: viewer/operator cannot write, operator reads via viewer mapping', async (t) => {
  const { srv, call } = await start(); t.after(() => srv.close());
  const denied = await call('POST', '/api/vpn/dispatch', 'viewer',
    { op: 'addSubscription', input: { sourceId: 's1', text: NODE } });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, 'ADMIN_REQUIRED');
  assert.match(denied.body.messageFa, /مدیر/);
  assert.equal((await call('POST', '/api/vpn/dispatch', 'operator',
    { op: 'selectProfile', input: {} })).status, 403);
  const read = await call('POST', '/api/vpn/dispatch', 'operator', { op: 'listProfiles', input: {} });
  assert.equal(read.status, 200);
  assert.equal(read.body.contractVersion, '1.0.0'); // AGY envelope untouched
  const bad = await call('POST', '/api/vpn/dispatch', 'admin', { op: 'nope', input: {} });
  assert.equal(bad.status, 404);
  assert.equal((await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'listProfiles', input: {}, extra: 1 })).status, 400); // UNEXPECTED_FIELD
  const refresh = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'refreshSubscription', input: { sourceId: 's1' } });
  assert.equal(refresh.status, 501); // no server-side fetch, honestly unsupported
  assert.equal(refresh.body.code, 'FETCHER_REQUIRED');
});

test('real bridge: import, overview separates process vs tunnel health, no secrets', async (t) => {
  const { srv, call } = await start(); t.after(() => srv.close());
  const imp = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'addSubscription', input: { sourceId: 's1', text: NODE } });
  assert.equal(imp.status, 200);
  assert.equal(imp.body.data.validCount, 1);
  const ov = await call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.status, 200);
  assert.equal(ov.body.contractVersion, '1.1.0');
  assert.equal(ov.body.profiles.length, 1);
  assert.equal(ov.body.processHealth.provenance, 'UNAVAILABLE'); // no process registered
  assert.equal(ov.body.tunnelHealth.trafficVerified, false);
  assert.equal(ov.body.ledger.persistence, 'in-memory');
  assert.ok(!JSON.stringify(ov.body).includes('88888888')); // UUID never crosses
  assert.ok(!JSON.stringify(ov.body).includes('vless://'));
  const startUnknown = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'startTunnel', input: { tunnelId: 'nope', config: { valid: true } } });
  assert.equal(startUnknown.status, 404);
  assert.equal(startUnknown.body.code, 'UNKNOWN_TUNNEL');
});

test('runtime disconnect/restart with fake spawn in real MultiTunnelManager', async (t) => {
  const runtimeManager = new MultiTunnelManager();
  let spawns = 0;
  runtimeManager.register({ id: 't1', engine: 'xray', localPort: 10851, routingId: 'r1',
    validateConfig: (c) => (c && c.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
    spawnProcess: async () => { spawns += 1; return { pid: 4242, async stop() {} }; },
    checkConnectivity: async () => ({ ok: true }) });
  const gateway = createUnifiedVpnGateway({ manager: new VpnSubscriptionManager(),
    groupManager: new VpnGroupManager(), runtimeManager, geoRouter: new IranGeoRouter() });
  const { srv, call } = await start({ vpnGateway: gateway }); t.after(() => srv.close());
  const started = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'startTunnel', input: { tunnelId: 't1', config: { valid: true } } });
  assert.equal(started.body.ok, true);
  const restarted = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'restartTunnel', input: { tunnelId: 't1', config: { valid: true } } });
  assert.equal(restarted.body.ok, true);
  assert.ok(spawns >= 2);
  const stopped = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'stopTunnel', input: { tunnelId: 't1' } });
  assert.equal(stopped.body.data.state, 'STOPPED');
  const ov = await call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.body.processHealth.tunnels[0].state, 'STOPPED');
});

test('failure injection: hanging bridge times out, guest down stays honest', async (t) => {
  const hanging = { contractVersion: '1.1.0', resourceProfile: { name: 'minimal' },
    dispatch: () => new Promise(() => {}) };
  const a = await start({ vpnGateway: hanging, vpnTimeoutMs: 50 }); t.after(() => a.srv.close());
  const timed = await a.call('POST', '/api/vpn/dispatch', 'viewer', { op: 'listProfiles', input: {} });
  assert.equal(timed.status, 503);
  assert.equal(timed.body.code, 'OPERATION_TIMEOUT');
  assert.equal(timed.body.retryable, true);
  const b = await start({}, false); t.after(() => b.srv.close());
  const wan = await b.call('GET', '/api/wan', 'viewer');
  assert.equal(wan.body.provenance, 'UNAVAILABLE');
  assert.deepEqual(wan.body.wans, []);
  const health = await b.call('GET', '/api/health', 'viewer');
  assert.notEqual(health.body.overall, 'HEALTHY');
  assert.equal(health.body.realHealthy, false);
});

test('accounting ledger is in-memory and resets on restart', async (t) => {
  const a = await start(); t.after(() => a.srv.close());
  // First snapshot is a baseline (same as persistent ledger): lifetime
  // counters are not recounted; the delta to the next snapshot counts.
  await a.call('POST', '/api/accounting/record', 'admin',
    { deviceId: 'dev1', counters: { down4: 1000, up4: 200, down6: 500, up6: 100 }, sampleId: 'v1' });
  await a.call('POST', '/api/accounting/record', 'admin',
    { deviceId: 'dev1', counters: { down4: 2000, up4: 400, down6: 1000, up6: 200 }, sampleId: 'v2' });
  const acct = await a.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(acct.body.data.day.totalBytes, 1800);
  assert.equal(acct.body.ledger.resetsOnRestart, true);
  const b = await start(); t.after(() => b.srv.close()); // fresh process state
  const after = await b.call('GET', '/api/accounting?deviceId=dev1', 'viewer');
  assert.equal(after.body.data.day.totalBytes, 0);
});

test('WAN/bonding/modem/events contracts only, historical never LIVE', async (t) => {
  const { srv, call } = await start(); t.after(() => srv.close());
  const wan = await call('GET', '/api/wan', 'viewer');
  assert.equal(wan.body.environment, 'LAB');
  assert.notEqual(wan.body.provenance, 'LIVE');
  const bonding = await call('POST', '/api/validate/bonding', 'operator',
    { config: { mode: 'mptcp', members: ['wan1', 'wan2'] }, kernel: { version: '4.19.205', features: {} } });
  assert.equal(bonding.body.applied, false);
  assert.equal(bonding.body.ok, false); // 4.19 kernel gate fails closed
  const modem = await call('GET', '/api/modem', 'viewer');
  assert.equal(modem.body.d5h.isLive, false);
  assert.equal(modem.body.d5h.historical, true);
  assert.equal(modem.body.x28.provenance, 'UNAVAILABLE');
  await call('POST', '/api/vpn/dispatch', 'viewer', { op: 'addSubscription', input: {} });
  const events = await call('GET', '/api/events', 'viewer');
  assert.ok(events.body.summary.size >= 0);
});

test('perf scale: 10k profiles query, 1000-device accounting rows bounded', () => {
  const profiles = Array.from({ length: 10000 }, (_, i) => ({
    id: `p${i}`, name: `node-${i}`, protocol: i % 2 ? 'vless' : 'trojan',
    host: 'edge.example.com', port: 443, health: { status: 'healthy', latencyMs: i % 500 } }));
  const t0 = Date.now();
  const page = queryProfiles(profiles, { protocols: ['vless'], sort: 'latency', pageSize: 50 });
  const ms = Date.now() - t0;
  assert.equal(page.total, 5000);
  assert.equal(page.items.length, 50);
  assert.ok(ms < 2000, `10k query took ${ms}ms`);
  const ledger = wanInt.createAccountingLedger();
  for (let i = 0; i < 1000; i += 1) {
    wanInt.applyCounterSample(ledger, { subjectType: 'device', subjectId: `d${i}`,
      rxBytes: 100, txBytes: 10, at: new Date().toISOString() });
  }
  assert.ok(wanInt.accountingRows(ledger).length <= 1000);
});
