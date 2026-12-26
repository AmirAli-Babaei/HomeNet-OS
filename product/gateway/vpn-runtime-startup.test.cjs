'use strict';
// LAB_ONLY startup-wiring tests: HOMENET_VPN_RUNTIME resolution with an
// injected FAKE stack (same shape as runtime-factory.cjs
// createRealVpnStack: {gateway, processRuntime, fetcher, stopAll}).
// No real engine, network, guest, or modem is touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseVpnRuntimeMode, resolveVpnRuntimeOptions } = require('./vpn-runtime-startup.cjs');
const { serve } = require('./core/core-host.cjs');
const labStart = require('./lab-start.cjs');

const TOKENS = { admin: 'admin-token-123', operator: 'operator-token-123', viewer: 'viewer-token-123' };

function fakeStack({ fetcher = true } = {}) {
  const calls = { dispatch: [], fetch: [], stopAll: 0, startScheduler: 0 };
  const gateway = {
    contractVersion: '1.0.0',
    async dispatch(op, input) {
      calls.dispatch.push(op);
      if (op === 'refreshSubscription') {
        assert.equal(typeof input.fetchFn, 'function', 'host injects registered fetcher');
        assert.equal(input.headers, undefined, 'client headers never forwarded');
        const r = await input.fetchFn();
        return { ok: true, code: 'OK', data: { refreshed: true, bytes: r.text.length } };
      }
      if (op === 'getRuntimeStatus') return { ok: true, code: 'OK', data: [{ id: 't1', engine: 'xray', state: 'RUNNING', pid: 4242 }] };
      if (op === 'getDiagnostics') return { ok: true, code: 'OK', data: {} };
      if (op === 'getProfileHealth' || op === 'getActiveSelection' || op === 'getSelectionReason') {
        return { ok: true, code: 'OK', data: null };
      }
      return { ok: true, code: 'OK', data: [] };
    },
  };
  const processRuntime = {
    statusAll: () => [{ id: 't1', engine: 'xray', state: 'RUNNING', pid: 4242 }],
    get: () => null,
  };
  const stack = {
    gateway,
    processRuntime,
    fetcher: fetcher ? { fetchText: async (id) => { calls.fetch.push(id); return { text: 'vless://fake', headers: {} }; } } : null,
    startScheduler: () => { calls.startScheduler++; return true; },
    stopAll: async () => { calls.stopAll++; },
  };
  return { stack, calls };
}

async function serveWith(t, options) {
  const request = async () => ({ ok: false, error: 'GUEST_UNUSED' });
  const srv = serve(request, TOKENS, options);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections?.(); srv.close(); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, p, role, body) => {
    const r = await fetch(base + p, {
      method,
      headers: {
        ...(role ? { authorization: `Bearer ${TOKENS[role]}` } : {}),
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  return { srv, call };
}

test('mode parsing: default/real/unavailable, typo fails loudly', () => {
  assert.equal(parseVpnRuntimeMode({}), 'default');
  assert.equal(parseVpnRuntimeMode({ HOMENET_VPN_RUNTIME: ' Real ' }), 'real');
  assert.equal(parseVpnRuntimeMode({ HOMENET_VPN_RUNTIME: 'off' }), 'unavailable');
  assert.throws(() => parseVpnRuntimeMode({ HOMENET_VPN_RUNTIME: 'rael' }),
    /INVALID_HOMENET_VPN_RUNTIME/);
});

test('default: no stack created, process UNAVAILABLE, refresh 501 (never success)', async (t) => {
  let created = 0;
  const vpn = resolveVpnRuntimeOptions({
    env: {}, createStack: () => { created++; return fakeStack().stack; },
  });
  assert.equal(vpn.mode, 'default');
  assert.equal(created, 0);
  assert.deepEqual(vpn.options, {});

  const { call } = await serveWith(t, { env: {}, ...vpn.options });
  const ov = await call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.status, 200);
  assert.equal(ov.body.processHealth.provenance, 'UNAVAILABLE');
  assert.equal(ov.body.processHealth.anyRunning, false);
  assert.equal(ov.body.status, 'PARTIAL'); // bridge present, no process plane
  assert.equal(ov.body.registration.runtime.registered, false);
  assert.equal(ov.body.registration.fetcher.registered, false);
  assert.equal(ov.body.registration.refreshSupported, false);

  const refresh = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'refreshSubscription', input: { sourceId: 's1' } });
  assert.equal(refresh.status, 501);
  assert.equal(refresh.body.ok, false);
  assert.equal(refresh.body.code, 'FETCHER_REQUIRED');
});

test('unavailable: bridge removed, dispatch/overview UNAVAILABLE not success', async (t) => {
  const vpn = resolveVpnRuntimeOptions({ env: { HOMENET_VPN_RUNTIME: 'unavailable' } });
  assert.deepEqual(vpn.options, { vpnGateway: null });
  const { call } = await serveWith(t, { env: {}, ...vpn.options });
  const d = await call('POST', '/api/vpn/dispatch', 'admin', { op: 'listProfiles', input: {} });
  assert.equal(d.status, 503);
  assert.equal(d.body.ok, false);
  assert.equal(d.body.code, 'RUNTIME_UNAVAILABLE');
  const ov = await call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.body.ok, false);
  assert.equal(ov.body.status, 'UNAVAILABLE');
  assert.equal(ov.body.provenance, 'UNAVAILABLE');
});

test('real: ONE injected stack serves dispatch/overview; RBAC 401/403; stop idempotent', async (t) => {
  const { stack, calls } = fakeStack();
  let created = 0;
  let stackOpts = null;
  const env = {
    HOMENET_VPN_RUNTIME: 'real',
    XRAY_BIN: '/opt/xray',
    HOMENET_VPN_SOURCES_JSON: JSON.stringify({ main: 'https://example.invalid/sub' }),
    HOMENET_VPN_TUNNELS_JSON: JSON.stringify([{ id: 't1', engine: 'xray', localPort: 10881 }]),
  };
  const vpn = resolveVpnRuntimeOptions({
    env,
    createStack: (opts) => { created++; stackOpts = opts; return stack; },
  });
  assert.equal(vpn.mode, 'real');
  assert.equal(created, 1, 'exactly one stack: no parallel runtime/fetcher');
  assert.equal(calls.startScheduler, 1, 'AGY refresh scheduler started at startup (stopAll stops it)');
  assert.equal(stackOpts.xrayBin, '/opt/xray');
  assert.deepEqual(Object.keys(stackOpts.sources), ['main']);
  assert.equal(stackOpts.tunnels[0].localPort, 10881);
  // Same objects into the existing DI seams; no second registration seam.
  assert.equal(vpn.options.vpnGateway, stack.gateway);
  assert.equal(vpn.options.vpnProcessRuntime, stack.processRuntime);
  assert.equal(vpn.options.vpnFetcher, stack.fetcher);
  assert.equal(Object.hasOwn(vpn.options, 'vpnRuntime'), false);

  const { call } = await serveWith(t, { env: {}, ...vpn.options });

  // RBAC: no token 401, viewer/operator write 403, before reaching stack.
  assert.equal((await call('POST', '/api/vpn/dispatch', null,
    { op: 'refreshSubscription', input: { sourceId: 'main' } })).status, 401);
  for (const role of ['viewer', 'operator']) {
    const denied = await call('POST', '/api/vpn/dispatch', role,
      { op: 'refreshSubscription', input: { sourceId: 'main' } });
    assert.equal(denied.status, 403, role);
    assert.equal(denied.body.code, 'ADMIN_REQUIRED');
  }
  assert.deepEqual(calls.fetch, [], 'denied requests never reach the fetcher');

  const refresh = await call('POST', '/api/vpn/dispatch', 'admin',
    { op: 'refreshSubscription', input: { sourceId: 'main', headers: { 'x-evil': '1' } } });
  assert.equal(refresh.status, 200);
  assert.equal(refresh.body.ok, true);
  assert.deepEqual(calls.fetch, ['main'], 'registered fetcher used exactly once');

  const ov = await call('GET', '/api/vpn/overview', 'viewer');
  assert.equal(ov.body.registration.bridge.registered, true);
  assert.equal(ov.body.registration.runtime.registered, true);
  assert.equal(ov.body.registration.fetcher.registered, true);
  assert.equal(ov.body.registration.refreshSupported, true);
  assert.equal(ov.body.processHealth.provenance, 'LAB');
  assert.equal(ov.body.processHealth.anyRunning, true);
  assert.equal(ov.body.processHealth.trafficVerified, false, 'process != traffic proof');

  await vpn.stop();
  await vpn.stop();
  assert.equal(calls.stopAll, 1);
});

test('real without sources: fetcher null stays honest 501 seam', () => {
  const { stack, calls } = fakeStack({ fetcher: false });
  // AGY #153 checkPrerequisites shape: {issues,budgetEnforced}, no
  // `missing` — must not throw, and one missing engine is not total.
  stack.checkPrerequisites = () => ({ status: 'UNAVAILABLE', issues: ['XRAY_BINARY_MISSING', 'FETCHER_UNCONFIGURED'], budgetEnforced: false });
  const vpn = resolveVpnRuntimeOptions({
    env: { HOMENET_VPN_RUNTIME: 'real' }, createStack: () => stack,
  });
  assert.equal(vpn.mode, 'real');
  assert.equal(vpn.prerequisites.budgetEnforced, false);
  assert.equal(calls.startScheduler, 1);
  assert.equal(vpn.options.vpnFetcher, null);
  const dead = fakeStack().stack;
  dead.checkPrerequisites = () => ({ status: 'UNAVAILABLE', issues: ['NO_VPN_BINARY_AVAILABLE'], budgetEnforced: true });
  const off = resolveVpnRuntimeOptions({
    env: { HOMENET_VPN_RUNTIME: 'real' }, createStack: () => dead,
  });
  assert.equal(off.mode, 'unavailable'); assert.equal(off.reason, 'BINARY_MISSING');
  assert.deepEqual(off.options, { vpnGateway: null });
});

test('explicit DI wins over env flag: no stack created beside caller seams', () => {
  let created = 0;
  const vpn = resolveVpnRuntimeOptions({
    env: { HOMENET_VPN_RUNTIME: 'real' },
    existingOptions: { vpnGateway: { dispatch: async () => ({ ok: true }) } },
    createStack: () => { created++; return fakeStack().stack; },
  });
  assert.equal(vpn.mode, 'injected');
  assert.equal(created, 0);
  assert.deepEqual(vpn.options, {});
});

test('invalid sources/tunnels env: stable code, secret value never echoed', () => {
  const secret = 'https://example.invalid/SECRET-TOKEN';
  assert.throws(
    () => resolveVpnRuntimeOptions({
      env: { HOMENET_VPN_RUNTIME: 'real', HOMENET_VPN_SOURCES_JSON: `{"main":${secret}}` },
      createStack: () => fakeStack().stack,
    }),
    (e) => e.code === 'INVALID_HOMENET_VPN_SOURCES' && !e.message.includes('SECRET'),
  );
  assert.throws(
    () => resolveVpnRuntimeOptions({
      env: {
        HOMENET_VPN_RUNTIME: 'real',
        HOMENET_VPN_TUNNELS_JSON: JSON.stringify([{ id: 't1', localPort: 80, config: 'x' }]),
      },
      createStack: () => fakeStack().stack,
    }),
    /INVALID_HOMENET_VPN_TUNNELS/,
  );
});

test('lab-start: invalid flag exits 2 without starting; env passed to host, mode logged', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-vpn-start-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const f of labStart.REQUIRED_FILES) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), '// fake\n');
  }
  let started = 0;
  const err = [];
  const bad = await labStart.main(['--home', path.join(root, 'state')], {
    env: { HOMENET_VPN_RUNTIME: 'rael' }, root,
    log: () => {}, error: (s) => err.push(s),
    startHost: async () => { started++; throw Error('must not start'); },
  });
  assert.equal(bad, 2);
  assert.equal(started, 0);
  assert.match(err.join('\n'), /INVALID_HOMENET_VPN_RUNTIME/);

  const out = [];
  let seenEnv = null;
  const running = labStart.main(['--home', path.join(root, 'state2'), '--port', '0'], {
    env: { HOMENET_VPN_RUNTIME: 'real' }, root,
    log: (s) => out.push(s), error: () => {},
    startHost: async ({ options }) => {
      seenEnv = options.env;
      return {
        url: 'http://127.0.0.1:4321',
        tokens: { admin: 'FAKE_ADMIN', viewer: 'FAKE_VIEWER' },
        vpnRuntime: { mode: 'real' },
        exit: new Promise(() => {}), close: async () => {},
      };
    },
  });
  await new Promise((r) => setTimeout(r, 50));
  process.emit('SIGTERM');
  assert.equal(await running, 0);
  assert.equal(seenEnv.HOMENET_VPN_RUNTIME, 'real');
  assert.match(out.join('\n'), /VPN runtime: real/);
});

test('real mode: enforceBudget true + configurable budget, no RAM assumption', () => {
  let seen = null;
  const { stack } = fakeStack();
  resolveVpnRuntimeOptions({
    env: { HOMENET_VPN_RUNTIME: 'real', HOMENET_VPN_BUDGET_JSON: '{"maxRssMb":180,"maxProcesses":3}' },
    createStack: (opts) => { seen = opts; return stack; },
  });
  assert.equal(seen.enforceBudget, true);
  assert.deepEqual(seen.budgetOptions, { maxRssMb: 180, maxProcesses: 3 });
  assert.equal(seen.confirmedRamMb, undefined, 'hardware capacity not assumed');
  assert.throws(() => resolveVpnRuntimeOptions({
    env: { HOMENET_VPN_RUNTIME: 'real', HOMENET_VPN_BUDGET_JSON: '{"evil":1}' },
    createStack: () => stack,
  }), /INVALID_HOMENET_VPN_BUDGET/);
});

test('scheduler: restore before start, atomic persist on shutdown, partial failure reported', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-sched-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'scheduler.json');
  fs.writeFileSync(statePath, JSON.stringify({ schema: 1, lastRefreshAtMs: 1000, sources: [{ sourceId: 'main', nextDueAtMs: 9999999999999 }] }));
  const order = [];
  const { stack } = fakeStack();
  stack.restoreSchedulerState = (snap) => { order.push('restore'); assert.equal(snap.sources[0].nextDueAtMs, 9999999999999); return { ok: true, restored: 1 }; };
  stack.startScheduler = () => { order.push('start'); return true; };
  stack.stopScheduler = () => { order.push('stopScheduler'); return { ok: true }; };
  stack.exportSchedulerState = () => ({ schema: 1, lastRefreshAtMs: 2000, sources: [{ sourceId: 'main', nextDueAtMs: 9999999999999 }] });
  const vpn = resolveVpnRuntimeOptions({
    env: { HOMENET_VPN_RUNTIME: 'real', HOMENET_VPN_SCHEDULER_STATE_PATH: statePath },
    createStack: () => stack,
  });
  assert.deepEqual(order, ['restore', 'start'], 'restore prevents duplicate refresh after restart');
  const report = await vpn.stop();
  assert.equal(report.ok, true);
  assert.equal(JSON.parse(fs.readFileSync(statePath, 'utf8')).lastRefreshAtMs, 2000);
  // partial stopAll failure is explicit, retryable
  stack.stopAll = async () => ({ ok: false, failed: ['t1'] });
  const vpn2 = resolveVpnRuntimeOptions({
    env: { HOMENET_VPN_RUNTIME: 'real', HOMENET_VPN_SCHEDULER_STATE_PATH: statePath },
    createStack: () => stack,
  });
  await assert.rejects(() => vpn2.stop(), (e) => e.code === 'VPN_SHUTDOWN_PARTIAL_FAILURE' && e.report.failures.length >= 1);
});
