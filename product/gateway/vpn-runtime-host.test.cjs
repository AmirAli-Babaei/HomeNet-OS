'use strict';
// HN-N3 VPN runtime host tests. Bridge, runtime and fetcher are ALL fakes
// (mock, labelled isMock:true / provenance 'MOCK') -- no real AGY engine,
// no network fetch, no process spawn, no modem is touched (LAB_ONLY).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createVpnRuntimeHost, mapError, scrubSecrets, VPN_OPS } = require('./vpn-runtime-host.cjs');

// The timers of withTimeout() keep no process alive; a server does. Without this Node 22 ends the run while one is pending.
const alive = setInterval(() => {}, 1000);
test.after(() => clearInterval(alive));

const SECRET_UUID = '88888888-9999-4000-8000-222222222222';
const SECRET_LINK = `vless://${SECRET_UUID}@edge.example.com:443?pbk=SECRETKEY#US-Main`;

// Fake AGY bridge (mock): stateful subscriptions/profiles/selection,
// refresh consumes the injected fetchFn like muse-contract does and keeps
// last-good on failure like the AGY lifecycle.
function fakeBridge(overrides = {}) {
  const state = {
    subscriptions: [{ sourceId: 's1', nodeCount: 1 }],
    profiles: [{ profileId: 'p1', name: 'US-Main', raw: SECRET_LINK, uuid: SECRET_UUID }],
    selection: { profileId: 'p1', reason: 'best' },
  };
  const calls = [];
  return {
    isMock: true, contractVersion: '1.1.0', resourceProfile: { name: 'minimal' },
    state, calls,
    async dispatch(op, input = {}, ctx = {}) {
      calls.push({ op, input, ctx });
      if (overrides[op]) return overrides[op](input, ctx, state);
      switch (op) {
        case 'listSubscriptions': return { ok: true, code: 'OK', data: state.subscriptions };
        case 'listProfiles': return { ok: true, code: 'OK', data: state.profiles };
        case 'listVpnGroups': return { ok: true, code: 'OK', data: [] };
        case 'getProfileHealth': return { ok: true, code: 'OK', data: { p1: { status: 'healthy', latencyMs: 40 } } };
        case 'getActiveSelection': return { ok: true, code: 'OK', data: state.selection };
        case 'getSelectionReason': return { ok: true, code: 'OK', data: { profileId: 'p1', reason: 'best' } };
        case 'getRuntimeStatus': return { ok: true, code: 'OK', data: [] };
        case 'getDiagnostics': return { ok: true, code: 'OK', data: { runtimeCount: 0 } };
        case 'refreshSubscription': {
          let text;
          try { text = await input.fetchFn(); } catch {
            return { ok: false, code: 'fetch-failed-kept-last-good', error: `boom ${SECRET_LINK}` };
          }
          if (!text || !String(text).includes('vless://')) {
            return { ok: false, code: 'empty-or-invalid-kept-last-good', error: 'empty' };
          }
          state.profiles = [{ profileId: 'p2', name: 'DE-New' }];
          state.selection = { profileId: 'p2', reason: 'refreshed' };
          return { ok: true, code: 'OK', data: { validCount: 1 } };
        }
        case 'startTunnel': return { ok: false, code: 'UNKNOWN_TUNNEL', error: 'UNKNOWN_TUNNEL' };
        default: return { ok: true, code: 'OK', data: null };
      }
    },
  };
}
// Fake process runtime (mock): MultiTunnelManager-like statusAll plus
// vpn-integration-like validate/verify.
function fakeRuntime(overrides = {}) {
  return {
    isMock: true,
    statusAll: () => [{ id: 't1', engine: 'xray', state: 'RUNNING', pid: 4242, lastError: null }],
    validate: async () => ({ ok: true, configValid: true }),
    verify: async () => ({ ok: true }), // bare ok: NOT payload proof
    ...overrides,
  };
}
const admin = { role: 'admin' };
const viewer = { role: 'viewer' };

test('DI registration: invalid shapes rejected, valid late registration works', async () => {
  const host = createVpnRuntimeHost();
  assert.equal(host.registerBridge({}).ok, false);
  assert.equal(host.registerRuntime({}).ok, false);
  assert.equal(host.registerFetcher(42).ok, false);
  assert.deepEqual(host.registration(), {
    bridge: { registered: false, contractVersion: null, mock: false },
    runtime: { registered: false, mock: false },
    fetcher: { registered: false }, refreshSupported: false,
  });
  assert.equal(host.registerBridge(fakeBridge()).ok, true);
  assert.equal(host.registerRuntime(fakeRuntime()).ok, true);
  assert.equal(host.registerFetcher(async () => SECRET_LINK).ok, true);
  const reg = host.registration();
  assert.equal(reg.bridge.mock, true); // fake labelled mock
  assert.equal(reg.runtime.mock, true);
  assert.equal(reg.refreshSupported, true);
  assert.equal((await host.dispatch('listProfiles', {}, viewer)).http, 200);
});

test('UNAVAILABLE honest: no bridge -> 503 dispatch, UNAVAILABLE overview, nothing fabricated', async () => {
  const host = createVpnRuntimeHost({ runtime: fakeRuntime() });
  const r = await host.dispatch('listProfiles', {}, viewer);
  assert.equal(r.http, 503);
  assert.equal(r.body.ok, false);
  assert.equal(r.body.status, 'UNAVAILABLE');
  assert.equal(r.body.code, 'RUNTIME_UNAVAILABLE');
  assert.match(r.body.messageFa, /در دسترس نیست/);
  const ov = await host.overview(viewer);
  assert.equal(ov.body.ok, false);
  assert.equal(ov.body.status, 'UNAVAILABLE');
  assert.deepEqual(ov.body.config.profiles, []);
  assert.equal(ov.body.tunnel.trafficVerified, false);
  assert.equal(ov.body.traffic.accounting, null);
  // Runtime alone still reports its (mock) process plane, separately.
  assert.equal(ov.body.process.provenance, 'MOCK');
  assert.equal(ov.body.process.tunnels[0].state, 'RUNNING');
});

test('no runtime + no tunnels -> process provenance UNAVAILABLE, status PARTIAL', async () => {
  const host = createVpnRuntimeHost({ bridge: fakeBridge() });
  const ov = await host.overview(viewer);
  assert.equal(ov.body.process.provenance, 'UNAVAILABLE');
  assert.deepEqual(ov.body.process.tunnels, []);
  assert.equal(ov.body.process.anyRunning, false);
  assert.equal(ov.body.supportedOps.find((o) => o.op === 'refreshSubscription').supported, false);
});

test('RBAC mirror: viewer/operator cannot write, unknown op 404, FA messages', async () => {
  const host = createVpnRuntimeHost({ bridge: fakeBridge(), fetcher: async () => SECRET_LINK });
  const denied = await host.dispatch('addSubscription', { sourceId: 's2' }, viewer);
  assert.equal(denied.http, 403);
  assert.equal(denied.body.code, 'ADMIN_REQUIRED');
  assert.match(denied.body.messageFa, /مدیر/);
  assert.equal((await host.dispatch('selectProfile', {}, { role: 'operator' })).http, 403);
  assert.equal((await host.dispatch('listProfiles', {}, { role: 'operator' })).http, 200);
  const bad = await host.dispatch('nope', {}, admin);
  assert.equal(bad.http, 404);
  assert.equal(bad.body.code, 'UNKNOWN_OPERATION');
  // 23 prior ops + 4 AGY #153 viewer ops (telemetry/conflicts/compile/groups).
  assert.equal(Object.keys(VPN_OPS).length, 27);
  for (const op of ['getRuntimeTelemetry', 'getPolicyConflicts', 'compilePolicy', 'getGroupStatus']) {
    assert.equal(VPN_OPS[op], 'viewer', op);
  }
});

test('refresh without fetcher -> 501 FETCHER_REQUIRED (core-host contract)', async () => {
  const host = createVpnRuntimeHost({ bridge: fakeBridge() });
  const r = await host.dispatch('refreshSubscription', { sourceId: 's1' }, admin);
  assert.equal(r.http, 501);
  assert.equal(r.body.code, 'FETCHER_REQUIRED');
  assert.equal(r.body.supported, false);
  assert.match(r.body.messageFa, /دستی وارد کنید/);
});

test('client fetchFn/headers are stripped; only registered fetcher is injected', async () => {
  const bridge = fakeBridge();
  let fetchedFor = null;
  const host = createVpnRuntimeHost({
    bridge,
    fetcher: async (sourceId) => { fetchedFor = sourceId; return SECRET_LINK; },
  });
  const evil = async () => 'vless://evil';
  const r = await host.dispatch('refreshSubscription',
    { sourceId: 's1', fetchFn: evil, headers: { authorization: 'Bearer SECRET' } }, admin);
  assert.equal(r.http, 200);
  assert.equal(fetchedFor, 's1');
  const call = bridge.calls.find((c) => c.op === 'refreshSubscription');
  assert.notEqual(call.input.fetchFn, evil);
  assert.equal(call.input.headers, undefined);
  // Non-refresh ops never receive a fetchFn either.
  await host.dispatch('listProfiles', { fetchFn: evil, headers: {} }, viewer);
  const read = bridge.calls.find((c) => c.op === 'listProfiles');
  assert.equal(read.input.fetchFn, undefined);
  assert.equal(read.input.headers, undefined);
});

test('refresh success updates state and last-known-good', async () => {
  const host = createVpnRuntimeHost({ bridge: fakeBridge(), fetcher: async () => SECRET_LINK });
  await host.overview(viewer);
  assert.equal(host.lastKnownGood().profiles[0].profileId, 'p1');
  const r = await host.dispatch('refreshSubscription', { sourceId: 's1' }, admin);
  assert.equal(r.http, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.preservedState.profileCount, 1);
  assert.equal(host.lastKnownGood().profiles[0].profileId, 'p2');
  assert.equal(host.lastKnownGood().activeSelection.profileId, 'p2');
});

test('refresh fetch failure preserves prior state (verified) and scrubs secrets', async () => {
  const bridge = fakeBridge();
  const host = createVpnRuntimeHost({
    bridge, fetcher: async () => { throw new Error(`net down ${SECRET_LINK}`); },
  });
  await host.overview(viewer);
  const before = host.lastKnownGood();
  const r = await host.dispatch('refreshSubscription', { sourceId: 's1' }, admin);
  assert.equal(r.http, 502);
  assert.equal(r.body.ok, false);
  assert.equal(r.body.code, 'FETCH_FAILED');
  assert.match(r.body.messageFa, /وضعیت قبلی حفظ شد/);
  assert.equal(r.body.statePreserved, true);
  assert.equal(r.body.preservedState.profileCount, 1);
  assert.equal(r.body.preservedState.activeProfileId, 'p1');
  assert.deepEqual(host.lastKnownGood(), before); // byte-identical, untouched
  assert.equal(bridge.state.profiles[0].profileId, 'p1');
  assert.ok(!JSON.stringify(r.body).includes(SECRET_UUID));
  assert.ok(!JSON.stringify(r.body).includes('SECRETKEY'));
});

test('refresh empty/invalid payload preserves prior state', async () => {
  const host = createVpnRuntimeHost({ bridge: fakeBridge(), fetcher: async () => 'garbage' });
  await host.overview(viewer);
  const r = await host.dispatch('refreshSubscription', { sourceId: 's1' }, admin);
  assert.equal(r.body.ok, false);
  assert.equal(r.body.code, 'REFRESH_FAILED');
  assert.equal(r.body.statePreserved, true);
  assert.equal(host.lastKnownGood().profiles[0].profileId, 'p1');
});

test('refresh bridge throw/timeout preserves prior state, FA mapped', async () => {
  const hanging = fakeBridge({ refreshSubscription: () => new Promise(() => {}) });
  const host = createVpnRuntimeHost({ bridge: hanging, fetcher: async () => SECRET_LINK, timeoutMs: 30 });
  await host.overview(viewer);
  const r = await host.dispatch('refreshSubscription', { sourceId: 's1' }, admin);
  assert.equal(r.http, 503);
  assert.equal(r.body.code, 'OPERATION_TIMEOUT');
  assert.equal(r.body.retryable, true);
  assert.equal(r.body.statePreserved, true);
  assert.equal(host.lastKnownGood().profiles[0].profileId, 'p1');
});

test('process/config/tunnel/traffic separation in overview', async () => {
  const host = createVpnRuntimeHost({ bridge: fakeBridge(), runtime: fakeRuntime() });
  const ov = (await host.overview(viewer)).body;
  assert.equal(ov.provenance, 'MOCK'); // fakes labelled, never LAB/LIVE
  // process plane: running process claims nothing about tunnel/traffic
  assert.equal(ov.process.anyRunning, true);
  assert.equal(ov.process.tunnelHealthy, null);
  assert.equal(ov.process.trafficVerified, false);
  // config plane: profiles present is not a validated config, not traffic
  assert.equal(ov.config.profiles.length, 1);
  assert.equal(ov.config.configValid, null);
  assert.equal(ov.config.trafficVerified, false);
  // tunnel plane: probe health present, traffic still unverified
  assert.equal(ov.tunnel.health.p1.status, 'healthy');
  assert.equal(ov.tunnel.activeSelection.profileId, 'p1');
  assert.equal(ov.tunnel.trafficVerified, false);
  // traffic plane: ledger in-memory, no accounting fabricated
  assert.equal(ov.traffic.accounting, null);
  assert.equal(ov.traffic.trafficVerified, false);
  assert.equal(ov.traffic.ledger.persistence, 'in-memory');
  assert.ok(!JSON.stringify(ov).includes(SECRET_UUID));
  assert.ok(!JSON.stringify(ov).includes('vless://'));
});

test('validateConfig vs verifyTraffic: valid config and bare ok never verify traffic', async () => {
  const host = createVpnRuntimeHost({ runtime: fakeRuntime() });
  const v = await host.validateConfig({ any: true });
  assert.equal(v.configValid, true);
  assert.equal(v.trafficVerified, false);
  const t = await host.verifyTraffic({});
  assert.equal(t.ok, false); // fake runtime returned bare {ok:true}
  assert.equal(t.trafficVerified, false);
  assert.equal(t.code, 'TRAFFIC_NOT_VERIFIED');
  assert.match(t.messageFa, /تأیید نشده/);
  const proof = createVpnRuntimeHost({
    runtime: fakeRuntime({ verify: async () => ({ payloadOk: true, latencyMs: 12 }) }),
  });
  const t2 = await proof.verifyTraffic({});
  assert.equal(t2.trafficVerified, true);
  assert.equal(t2.latencyMs, 12);
  const bare = createVpnRuntimeHost();
  assert.equal((await bare.validateConfig({})).status, 'UNAVAILABLE');
  assert.equal((await bare.verifyTraffic({})).status, 'UNAVAILABLE');
});

test('concurrency lock: concurrent mutation 409, reads unblocked, lock released after', async () => {
  let release;
  const bridge = fakeBridge({
    addSubscription: () => new Promise((res) => { release = () => res({ ok: true, code: 'OK', data: {} }); }),
  });
  const host = createVpnRuntimeHost({ bridge, fetcher: async () => SECRET_LINK });
  const first = host.dispatch('addSubscription', { sourceId: 's2' }, admin);
  assert.equal(host.isBusy(), true);
  const second = await host.dispatch('removeSubscription', { sourceId: 's1' }, admin);
  assert.equal(second.http, 409);
  assert.equal(second.body.code, 'OPERATION_IN_PROGRESS');
  assert.equal(second.body.retryable, true);
  assert.match(second.body.messageFa, /عملیات دیگری/);
  const refresh = await host.dispatch('refreshSubscription', { sourceId: 's1' }, admin);
  assert.equal(refresh.http, 409);
  assert.equal((await host.dispatch('listProfiles', {}, viewer)).http, 200); // read unblocked
  release();
  assert.equal((await first).http, 200);
  assert.equal(host.isBusy(), false);
  assert.equal((await host.dispatch('removeSubscription', { sourceId: 's1' }, admin)).http, 200);
});

test('FA error mapping: known, AGY reason, unknown code, raw text dropped', async () => {
  assert.deepEqual(mapError('UNKNOWN_TUNNEL'), {
    code: 'UNKNOWN_TUNNEL', http: 404, retryable: false,
    messageFa: 'تونل درخواستی یافت نشد؛ فرآیندی برای آن ثبت نشده است.',
  });
  assert.equal(mapError('fetch-failed-kept-last-good').code, 'FETCH_FAILED');
  const unknown = mapError('SOME_BRIDGE_CODE');
  assert.equal(unknown.code, 'SOME_BRIDGE_CODE');
  assert.equal(unknown.http, 409);
  assert.ok(unknown.messageFa.length > 0);
  assert.equal(mapError(`boom ${SECRET_LINK}`).code, 'RUNTIME_UNAVAILABLE');

  const host = createVpnRuntimeHost({ bridge: fakeBridge() });
  const r = await host.dispatch('startTunnel', { tunnelId: 'nope' }, admin);
  assert.equal(r.http, 404);
  assert.equal(r.body.code, 'UNKNOWN_TUNNEL');
  assert.match(r.body.messageFa, /تونل/);

  const leaky = fakeBridge({
    selectProfile: async () => ({ ok: false, code: 'SELECT_FAILED', error: `bad ${SECRET_LINK} password=hunter2` }),
  });
  const r2 = await createVpnRuntimeHost({ bridge: leaky }).dispatch('selectProfile', {}, admin);
  assert.equal(r2.body.code, 'SELECT_FAILED');
  assert.ok(!JSON.stringify(r2.body).includes(SECRET_UUID));
  assert.ok(!JSON.stringify(r2.body).includes('hunter2'));
});

test('secret scrub: keys, links, uuid, bearer, url userinfo, proto guard, cycles', () => {
  const cyclic = { name: 'x' }; cyclic.self = cyclic;
  const out = scrubSecrets({
    uuid: SECRET_UUID, raw: SECRET_LINK, password: 'hunter2',
    note: `see ${SECRET_LINK} and Bearer abc.def-123 uuid=${SECRET_UUID}`,
    sub: 'https://user:pass@example.com/sub?token=abc',
    nested: [{ api_key: 'k', host: 'edge.example.com' }],
    cyclic, fn: () => {}, ['__proto__']: { polluted: true },
  });
  const s = JSON.stringify(out);
  assert.ok(!s.includes(SECRET_UUID));
  assert.ok(!s.includes('hunter2'));
  assert.ok(!s.includes('abc.def-123'));
  assert.ok(!s.includes('user:pass'));
  assert.equal(out.nested[0].host, 'edge.example.com');
  assert.equal({}.polluted, undefined);
});

test('bridge throw on read -> 503 RUNTIME_UNAVAILABLE, event emitted scrubbed', async () => {
  const events = [];
  const bridge = fakeBridge({
    listProfiles: async () => { throw new Error(`down ${SECRET_LINK}`); },
  });
  const host = createVpnRuntimeHost({ bridge, onEvent: (e) => events.push(e) });
  const r = await host.dispatch('listProfiles', {}, viewer);
  assert.equal(r.http, 503);
  assert.equal(r.body.code, 'RUNTIME_UNAVAILABLE');
  assert.ok(!JSON.stringify(r.body).includes(SECRET_UUID));
  assert.deepEqual(events, [{ category: 'vpn', severity: 'error', op: 'listProfiles', code: 'RUNTIME_UNAVAILABLE' }]);
});

test('fetcher object forms {fetchText}/{fetch} accepted', async () => {
  for (const fetcher of [{ fetchText: async () => SECRET_LINK }, { fetch: async () => SECRET_LINK }]) {
    const host = createVpnRuntimeHost({ bridge: fakeBridge(), fetcher });
    assert.equal(host.registration().refreshSupported, true);
    assert.equal((await host.dispatch('refreshSubscription', { sourceId: 's1' }, admin)).http, 200);
  }
  const host = createVpnRuntimeHost({ bridge: fakeBridge(), fetcher: async () => SECRET_LINK });
  const noId = await host.dispatch('refreshSubscription', {}, admin);
  assert.equal(noId.http, 400);
  assert.equal(noId.body.code, 'SOURCE_ID_REQUIRED');
});
