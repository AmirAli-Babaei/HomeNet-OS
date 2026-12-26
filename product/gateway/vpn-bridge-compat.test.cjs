// LAB_ONLY: AGY bridge contract #144 compatibility tests.
// Bridge, runtime and fetcher are ALL fakes, labelled isMock:true /
// provenance 'MOCK' -- no real AGY engine, no network fetch, no process
// spawn, no modem is touched. The HTTP test binds 127.0.0.1 on an
// ephemeral port only (isolated HTTP -> compat -> fake bridge).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  BASE_CONTRACT_VERSION, BRIDGE_CONTRACT_VERSION, BASE_OPS, NATIVE_OPS, VPN_OPS,
  versionForOp, resolveRole, createVpnBridgeCompat, createVpnBridgeHttpServer,
} = require('./vpn-bridge-compat.cjs');

const SECRET = 'vless://88888888-9999-4000-8000-222222222222@edge.example.com:443#mock';

// Fake AGY unified gateway (mock): delegated ops answer at 1.0.0, native
// ops at 1.1.0, exactly like gateway-runtime-bridge over muse-contract.
function fakeBridge(overrides = {}) {
  const calls = [];
  return {
    isMock: true, provenance: 'MOCK',
    contractVersion: '1.1.0', baseContractVersion: '1.0.0',
    resourceProfile: { name: 'minimal' }, calls,
    async dispatch(op, input, ctx) {
      calls.push({ op, input, ctx });
      if (overrides.dispatch) return overrides.dispatch(op, input, ctx);
      const v = versionForOp(op);
      if (op === 'listProfiles') {
        return { ok: true, contractVersion: v, op, code: 'OK', data: [{ profileId: 'p1', link: SECRET }] };
      }
      if (op === 'refreshSubscription') {
        const text = await input.fetchFn();
        return { ok: true, contractVersion: v, op, code: 'OK', data: { refreshed: true, bytes: text.length } };
      }
      if (op === 'startTunnel') {
        return input.tunnelId === 't1'
          ? { ok: true, contractVersion: v, op, code: 'OK', data: { id: 't1', state: 'RUNNING' } }
          : { ok: false, contractVersion: v, op, code: 'UNKNOWN_TUNNEL', error: `no tunnel ${SECRET}` };
      }
      if (op === 'getTrafficAccounting') {
        return { ok: true, contractVersion: v, op, code: 'OK', data: { day: { totalBytes: 0 }, persistence: 'in_memory', authoritative: false } };
      }
      return { ok: true, contractVersion: v, op, code: 'OK', data: { op } };
    },
  };
}
// Fake process runtime (mock): MultiTunnelManager-like statusAll only.
function fakeRuntime(tunnels = [{ id: 't1', engine: 'xray', state: 'RUNNING', pid: 4242 }]) {
  return { isMock: true, provenance: 'MOCK', statusAll: () => tunnels };
}

test('contract shape: 15 delegated ops @1.0.0 + 12 native ops @1.1.0, no overlap', () => {
  assert.equal(BASE_CONTRACT_VERSION, '1.0.0');
  assert.equal(BRIDGE_CONTRACT_VERSION, '1.1.0');
  assert.equal(Object.keys(BASE_OPS).length, 15);
  assert.equal(Object.keys(NATIVE_OPS).length, 12);
  assert.equal(Object.keys(VPN_OPS).length, 27);
  for (const op of Object.keys(BASE_OPS)) assert.equal(versionForOp(op), '1.0.0', op);
  for (const op of Object.keys(NATIVE_OPS)) assert.equal(versionForOp(op), '1.1.0', op);
  // RBAC spot checks against both AGY tables.
  assert.equal(VPN_OPS.addSubscription, 'admin');
  assert.equal(VPN_OPS.listProfiles, 'viewer');
  assert.equal(VPN_OPS.startTunnel, 'admin');
  assert.equal(VPN_OPS.recordTraffic, 'admin');
  assert.equal(VPN_OPS.getTrafficAccounting, 'viewer');
  assert.equal(VPN_OPS.evaluatePolicy, 'viewer');
});

test('op table aligns with AGY/host tables when run inside the repo tree', () => {
  // Guarded: in this isolated tree the AGY files are absent and the shape
  // test above stands; in the repo this pins compat to the real tables
  // without editing them.
  const musePath = path.join(__dirname, '..', 'subscription', 'muse-contract.cjs');
  const bridgePath = path.join(__dirname, '..', 'subscription', 'gateway-runtime-bridge.cjs');
  const hostPath = path.join(__dirname, 'vpn-runtime-host.cjs');
  if (!fs.existsSync(musePath) || !fs.existsSync(bridgePath)) return;
  const muse = require(musePath);
  const bridge = require(bridgePath);
  assert.equal(muse.CONTRACT_VERSION, BASE_CONTRACT_VERSION);
  assert.equal(bridge.BRIDGE_CONTRACT_VERSION, BRIDGE_CONTRACT_VERSION);
  assert.deepEqual({ ...BASE_OPS }, { ...muse.OPERATION_RBAC });
  assert.deepEqual({ ...NATIVE_OPS }, { ...bridge.BRIDGE_NATIVE_RBAC });
  if (fs.existsSync(hostPath)) {
    assert.deepEqual({ ...VPN_OPS }, { ...require(hostPath).VPN_OPS });
  }
});

test('both envelopes preserved per op, with both versions named', async () => {
  const compat = createVpnBridgeCompat({ bridge: fakeBridge(), runtime: fakeRuntime() });
  const delegated = await compat.dispatch('listProfiles', {}, { role: 'viewer' });
  assert.equal(delegated.http, 200);
  assert.equal(delegated.body.contractVersion, '1.0.0');
  assert.equal(delegated.body.baseContractVersion, '1.0.0');
  assert.equal(delegated.body.bridgeContractVersion, '1.1.0');
  assert.equal(delegated.body.provenance, 'MOCK'); // fake labelled, never LAB
  assert.equal(JSON.stringify(delegated.body).includes('88888888'), false); // secret scrubbed

  const native = await compat.dispatch('getTrafficAccounting', { deviceId: 'd1' }, { role: 'viewer' });
  assert.equal(native.http, 200);
  assert.equal(native.body.contractVersion, '1.1.0');
  assert.equal(native.body.data.persistence, 'in_memory');
  assert.equal(native.body.data.authoritative, false);

  const unknown = await compat.dispatch('doesNotExist', {}, { role: 'admin' });
  assert.equal(unknown.http, 404);
  assert.equal(unknown.body.ok, false);
  assert.equal(unknown.body.code, 'UNKNOWN_OPERATION');
  assert.equal(unknown.body.contractVersion, '1.0.0'); // muse-contract delegation
});

test('auth/RBAC alignment: invalid explicit role 401, operator->viewer, viewer write 403, zero bridge calls', async () => {
  const bridge = fakeBridge();
  const compat = createVpnBridgeCompat({ bridge, runtime: fakeRuntime() });

  for (const bad of [null, '', 'guest', 'root', 123]) {
    for (const op of ['listProfiles', 'addSubscription', 'startTunnel', 'evaluatePolicy']) {
      const r = await compat.dispatch(op, {}, { role: bad });
      assert.equal(r.http, 401, `${op}/${String(bad)}`);
      assert.equal(r.body.code, 'AUTH_REQUIRED');
      assert.equal(r.body.contractVersion, versionForOp(op));
    }
  }
  assert.equal(bridge.calls.length, 0);

  // Operator (core-host RBAC) reads as viewer and never writes; the bridge
  // only ever sees admin|viewer.
  assert.equal((await compat.dispatch('listProfiles', {}, { role: 'operator' })).http, 200);
  assert.equal(bridge.calls.at(-1).ctx.role, 'viewer');
  for (const op of ['addSubscription', 'startTunnel', 'recordTraffic']) {
    const r = await compat.dispatch(op, {}, { role: 'operator' });
    assert.equal(r.http, 403, op);
    assert.equal(r.body.code, 'ADMIN_REQUIRED');
    assert.equal(r.body.contractVersion, versionForOp(op));
  }
  for (const op of Object.keys(VPN_OPS).filter((o) => VPN_OPS[o] === 'admin')) {
    const r = await compat.dispatch(op, { tunnelId: 't1', sourceId: 's1' }, { role: 'viewer' });
    assert.equal(r.http, 403, op);
    assert.equal(r.body.code, 'ADMIN_REQUIRED', op);
  }
  // Omitted role defaults to viewer (AGY semantics): read ok, write denied.
  assert.equal((await compat.dispatch('listProfiles')).http, 200);
  assert.equal((await compat.dispatch('startTunnel', { tunnelId: 't1' })).body.code, 'ADMIN_REQUIRED');
  assert.equal(resolveRole({}).role, 'viewer');
  assert.equal(resolveRole({ role: 'operator' }).role, 'viewer');
  assert.equal(resolveRole({ role: null }).error, 'AUTH_REQUIRED');

  // Admin reaches the bridge for both versions.
  assert.equal((await compat.dispatch('startTunnel', { tunnelId: 't1' }, { role: 'admin' })).http, 200);
  const missing = await compat.dispatch('startTunnel', { tunnelId: 'nope' }, { role: 'admin' });
  assert.equal(missing.http, 404);
  assert.equal(missing.body.code, 'UNKNOWN_TUNNEL');
  assert.equal(JSON.stringify(missing.body).includes('88888888'), false);
});

test('pre-#144 envelope normalised; wrong-version/malformed/unavailable-as-ok never success', async () => {
  // Legacy native reply: no contractVersion/op (pre-#144 shape).
  const legacy = createVpnBridgeCompat({
    bridge: fakeBridge({ dispatch: async () => ({ ok: true, code: 'OK', data: { state: 'RUNNING' } }) }),
  });
  const r = await legacy.dispatch('startTunnel', { tunnelId: 't1' }, { role: 'admin' });
  assert.equal(r.http, 200);
  assert.equal(r.body.contractVersion, '1.1.0');
  assert.equal(r.body.op, 'startTunnel');

  const cases = [
    { ok: true, contractVersion: '1.0.0', op: 'startTunnel', code: 'OK', data: {} }, // wrong version
    { ok: true, contractVersion: '1.1.0', op: 'stopTunnel', code: 'OK', data: {} }, // wrong op
    { ok: true, contractVersion: '1.1.0', op: 'startTunnel', code: 'RUNTIME_UNAVAILABLE', data: {} },
    { ok: true, contractVersion: '1.1.0', op: 'startTunnel', code: 'OK', status: 'UNAVAILABLE', data: {} },
    { ok: false, contractVersion: '1.1.0', op: 'startTunnel', code: 'OK' },
    { contractVersion: '1.1.0', op: 'startTunnel', code: 'OK', data: {} }, // ok missing
    null, 'RUNNING',
  ];
  for (const reply of cases) {
    const compat = createVpnBridgeCompat({ bridge: fakeBridge({ dispatch: async () => reply }) });
    const out = await compat.dispatch('startTunnel', { tunnelId: 't1' }, { role: 'admin' });
    assert.equal(out.body.ok, false, JSON.stringify(reply));
    assert.equal(out.http, 503, JSON.stringify(reply));
    assert.equal(out.body.code, 'RUNTIME_UNAVAILABLE');
    assert.equal(out.body.status, 'UNAVAILABLE');
  }
});

test('unavailable never success: no bridge, bridge throw, timeout', async () => {
  const bare = createVpnBridgeCompat({});
  for (const op of ['listProfiles', 'startTunnel']) {
    const r = await bare.dispatch(op, {}, { role: 'admin' });
    assert.equal(r.http, 503, op);
    assert.equal(r.body.ok, false);
    assert.equal(r.body.status, 'UNAVAILABLE');
    assert.equal(r.body.provenance, 'UNAVAILABLE');
    assert.equal(r.body.contractVersion, versionForOp(op)); // per-op, not blanket 1.1.0
  }
  const ov = await bare.overview({ role: 'viewer' });
  assert.equal(ov.http, 503);
  assert.equal(ov.body.ok, false);
  assert.equal(ov.body.status, 'UNAVAILABLE');
  assert.equal(ov.body.process.provenance, 'UNAVAILABLE');
  assert.deepEqual(ov.body.process.tunnels, []);
  assert.equal(ov.body.trafficVerified, false);
  assert.equal(bare.registration().refreshSupported, false);

  const throwing = createVpnBridgeCompat({
    bridge: fakeBridge({ dispatch: async () => { throw new Error(`boom ${SECRET}`); } }),
  });
  const tr = await throwing.dispatch('listProfiles', {}, { role: 'viewer' });
  assert.equal(tr.http, 503);
  assert.equal(tr.body.code, 'RUNTIME_UNAVAILABLE');
  assert.equal(JSON.stringify(tr.body).includes('88888888'), false);

  const hanging = createVpnBridgeCompat({
    bridge: fakeBridge({ dispatch: () => new Promise(() => {}) }), timeoutMs: 30,
  });
  const hr = await hanging.dispatch('listProfiles', {}, { role: 'viewer' });
  assert.equal(hr.http, 503);
  assert.equal(hr.body.code, 'OPERATION_TIMEOUT');
  assert.equal(hr.body.ok, false);
});

test('fetcher/runtime injection points: strip client fetchFn, 501 without fetcher, mock provenance', async () => {
  const bridge = fakeBridge();
  const noFetcher = createVpnBridgeCompat({ bridge, runtime: fakeRuntime() });
  const denied = await noFetcher.dispatch('refreshSubscription',
    { sourceId: 's1', fetchFn: async () => SECRET, headers: { authorization: 'x' } },
    { role: 'admin' });
  assert.equal(denied.http, 501);
  assert.equal(denied.body.code, 'FETCHER_REQUIRED');
  assert.equal(denied.body.contractVersion, '1.0.0');
  assert.equal(bridge.calls.length, 0); // client fetcher never used

  let fetchedFor = null;
  const withFetcher = createVpnBridgeCompat({
    bridge, runtime: fakeRuntime(),
    fetcher: async (sourceId) => { fetchedFor = sourceId; return SECRET; },
  });
  const evil = async () => 'evil';
  const ok = await withFetcher.dispatch('refreshSubscription',
    { sourceId: 's1', fetchFn: evil, headers: { authorization: 'x' } }, { role: 'admin' });
  assert.equal(ok.http, 200);
  assert.equal(fetchedFor, 's1');
  const call = bridge.calls.at(-1);
  assert.notEqual(call.input.fetchFn, evil);
  assert.equal(call.input.headers, undefined);
  assert.equal(withFetcher.registration().refreshSupported, true);
  assert.equal(withFetcher.registration().runtime.mock, true);

  // Overview: fake runtime labelled MOCK; absent runtime UNAVAILABLE/PARTIAL.
  const ovMock = await withFetcher.overview({ role: 'operator' });
  assert.equal(ovMock.http, 200);
  assert.equal(ovMock.body.provenance, 'MOCK');
  assert.equal(ovMock.body.process.provenance, 'MOCK');
  assert.equal(ovMock.body.process.anyRunning, true);
  assert.equal(ovMock.body.process.trafficVerified, false);
  assert.equal(ovMock.body.trafficVerified, false);
  assert.equal(ovMock.body.contractVersion, '1.1.0');
  assert.equal(ovMock.body.baseContractVersion, '1.0.0');

  const noRuntime = createVpnBridgeCompat({ bridge: fakeBridge() });
  const ovPartial = await noRuntime.overview({ role: 'viewer' });
  assert.equal(ovPartial.body.status, 'PARTIAL');
  assert.equal(ovPartial.body.process.provenance, 'UNAVAILABLE');
  assert.deepEqual(ovPartial.body.process.tunnels, []);
});

test('HTTP -> bridge isolated: auth, both versions, RBAC, unavailable (fake runtime labelled mock)', async (t) => {
  const tokens = {
    admin: 'admin-token-123', operator: 'operator-token-123', viewer: 'viewer-token-123',
  };
  const compat = createVpnBridgeCompat({
    bridge: fakeBridge(), runtime: fakeRuntime(),
    fetcher: async () => SECRET,
  });
  const server = createVpnBridgeHttpServer({ compat, tokens });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, pathName, role, body) => {
    const r = await fetch(base + pathName, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(role ? { authorization: `Bearer ${tokens[role] ?? role}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };

  // No/invalid token: 401, never a viewer default.
  assert.equal((await call('POST', '/api/vpn/dispatch', null, { op: 'listProfiles', input: {} })).status, 401);
  assert.equal((await call('GET', '/api/vpn/overview', 'bogus-token-123')).status, 401);

  // Delegated read @1.0.0 for viewer and operator; native read @1.1.0.
  const profiles = await call('POST', '/api/vpn/dispatch', 'viewer', { op: 'listProfiles', input: {} });
  assert.equal(profiles.status, 200);
  assert.equal(profiles.body.contractVersion, '1.0.0');
  assert.equal(profiles.body.provenance, 'MOCK');
  assert.equal(profiles.body.role, 'viewer');
  assert.equal(JSON.stringify(profiles.body).includes('88888888'), false);
  assert.equal((await call('POST', '/api/vpn/dispatch', 'operator', { op: 'listProfiles', input: {} })).status, 200);
  const acct = await call('POST', '/api/vpn/dispatch', 'viewer',
    { op: 'getTrafficAccounting', input: { deviceId: 'd1' } });
  assert.equal(acct.body.contractVersion, '1.1.0');

  // Writes: viewer/operator 403 with per-op version, admin 200 @1.1.0.
  const viewerWrite = await call('POST', '/api/vpn/dispatch', 'viewer',
    { op: 'startTunnel', input: { tunnelId: 't1' } });
  assert.equal(viewerWrite.status, 403);
  assert.equal(viewerWrite.body.code, 'ADMIN_REQUIRED');
  assert.equal(viewerWrite.body.contractVersion, '1.1.0');
  assert.equal((await call('POST', '/api/vpn/dispatch', 'operator',
    { op: 'addSubscription', input: {} })).body.contractVersion, '1.0.0');
  const adminWrite = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'startTunnel', input: { tunnelId: 't1' } });
  assert.equal(adminWrite.status, 200);
  assert.equal(adminWrite.body.data.state, 'RUNNING');

  const ov = await call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.status, 200);
  assert.equal(ov.body.provenance, 'MOCK');
  assert.equal(ov.body.process.provenance, 'MOCK');
  assert.equal(ov.body.contractVersion, '1.1.0');
  assert.equal(ov.body.baseContractVersion, '1.0.0');
  assert.equal(ov.body.trafficVerified, false);

  // Same HTTP seam, no bridge: 503 UNAVAILABLE, never 200 success.
  const bareServer = createVpnBridgeHttpServer({ compat: createVpnBridgeCompat({}), tokens });
  await new Promise((resolve) => bareServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => bareServer.close(resolve)));
  const bareBase = `http://127.0.0.1:${bareServer.address().port}`;
  const bareDispatch = await fetch(`${bareBase}/api/vpn/dispatch`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.admin}` },
    body: JSON.stringify({ op: 'listProfiles', input: {} }),
  });
  assert.equal(bareDispatch.status, 503);
  assert.equal((await bareDispatch.json()).ok, false);
  const bareOverview = await fetch(`${bareBase}/api/vpn/overview`, {
    headers: { authorization: `Bearer ${tokens.viewer}` },
  });
  assert.equal(bareOverview.status, 503);
  const bareBody = await bareOverview.json();
  assert.equal(bareBody.ok, false);
  assert.equal(bareBody.status, 'UNAVAILABLE');
});

test('real AGY gateway through compat when run inside the repo tree (fake spawn, mock-labelled)', async () => {
  const sub = path.join(__dirname, '..', 'subscription');
  if (!fs.existsSync(path.join(sub, 'gateway-runtime-bridge.cjs'))) return;
  const { VpnSubscriptionManager } = require(path.join(sub, 'manager.cjs'));
  const { VpnGroupManager } = require(path.join(sub, 'groups-policies.cjs'));
  const { MultiTunnelManager } = require(path.join(sub, 'runtime-manager.cjs'));
  const { IranGeoRouter } = require(path.join(sub, 'iran-router.cjs'));
  const { createUnifiedVpnGateway } = require(path.join(sub, 'gateway-runtime-bridge.cjs'));

  const manager = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
  const groupManager = new VpnGroupManager();
  const runtimeManager = new MultiTunnelManager();
  const imp = manager.importSubscription('main', SECRET, { nowMs: 1000 });
  const pid = imp.addedIds[0];
  manager.updateProbes({ [pid]: { ok: true, latencyMs: 42, lossPct: 0, jitterMs: 1, atMs: 1000 } }, { nowMs: 1000 });
  groupManager.createGroup({ id: 'grp_us', mode: 'best_quality', memberIds: [pid] });
  runtimeManager.register({
    id: 't1', engine: 'xray', localPort: 10852, routingId: 'r1',
    validateConfig: (c) => (c && c.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
    spawnProcess: async () => ({ pid: 4243, async stop() {} }), // fake spawn (mock)
    checkConnectivity: async () => ({ ok: true }),
  });
  const gateway = createUnifiedVpnGateway({
    manager, groupManager, runtimeManager, geoRouter: new IranGeoRouter(),
    serviceRules: [{ service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us' }],
    defaultGroupId: 'grp_us',
  });
  const compat = createVpnBridgeCompat({
    bridge: gateway,
    runtime: { isMock: true, provenance: 'MOCK', statusAll: () => runtimeManager.statusAll() },
    // no fetcher: refresh must stay honestly unsupported
  });

  const profiles = await compat.dispatch('listProfiles', {}, { role: 'operator' });
  assert.equal(profiles.http, 200);
  assert.equal(profiles.body.contractVersion, '1.0.0');
  const policy = await compat.dispatch('evaluatePolicy',
    { deviceId: 'd1', service: 'gemini', domain: 'api.example.org' }, { role: 'viewer', nowMs: 1000 });
  assert.equal(policy.http, 200);
  assert.equal(policy.body.contractVersion, '1.1.0');
  assert.equal(policy.body.data.action, 'forward_vpn');
  assert.equal((await compat.dispatch('startTunnel', { tunnelId: 't1', config: { valid: true } },
    { role: 'viewer' })).body.code, 'ADMIN_REQUIRED');
  assert.equal((await compat.dispatch('listProfiles', {}, { role: 'guest' })).http, 401);
  const refresh = await compat.dispatch('refreshSubscription', { sourceId: 'main' }, { role: 'admin' });
  assert.equal(refresh.http, 501);
  assert.equal(refresh.body.code, 'FETCHER_REQUIRED');
  const started = await compat.dispatch('startTunnel', { tunnelId: 't1', config: { valid: true } },
    { role: 'admin', nowMs: 1000 });
  assert.equal(started.http, 200);
  assert.equal(started.body.contractVersion, '1.1.0');
  const ov = await compat.overview({ role: 'viewer' });
  assert.equal(ov.body.provenance, 'MOCK'); // fake runtime labelled, never LAB/LIVE
  assert.equal(ov.body.process.provenance, 'MOCK');
  assert.equal(ov.body.trafficVerified, false);
});
