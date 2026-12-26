// LAB_ONLY unit tests for safe-fetcher.cjs, runtime-factory.cjs,
// and vpn-runtime-host auth boundary / CONNECTED anyRunning / error mapping fixes.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createSafeSubscriptionFetcher } = require('./safe-fetcher.cjs');
const { createRealVpnStack } = require('./runtime-factory.cjs');
const { createVpnRuntimeHost, mapError } = require('../gateway/vpn-runtime-host.cjs');

const FAKE_NODE = 'vless://11111111-2222-4333-8444-555555555555@edge.example.com:443?type=tcp&security=tls&sni=edge.example.com#Lab';

test('safe-fetcher enforces registry, SSRF, DNS rebinding, redirect downgrade, timeout, and size cap', async () => {
  const fetcher = createSafeSubscriptionFetcher({
    sources: {
      badIp: 'https://127.0.0.1/sub',
      scheme: 'file:///etc/passwd',
      rebind: 'https://rebind.example.com/sub',
    },
    dnsLookup: async (host) => (host === 'rebind.example.com' ? [{ address: '10.0.0.5', family: 4 }] : [{ address: '93.184.216.34', family: 4 }]),
  });

  await assert.rejects(() => fetcher.fetchText('missing'), /UNKNOWN_SOURCE/);
  await assert.rejects(() => fetcher.fetchText('badIp'), /SSRF_BLOCKED/);
  await assert.rejects(() => fetcher.fetchText('scheme'), /UNSAFE_SCHEME/);
  await assert.rejects(() => fetcher.fetchText('rebind'), /SSRF_BLOCKED/);
  assert.deepEqual(fetcher.listSourceIds().sort(), ['badIp', 'rebind', 'scheme']);
  assert.equal(fetcher.registerSource('ok', 'http://edge.example.com/sub').error, 'UNSAFE_SCHEME');

  // Local loopback test with explicit LAB_ONLY allowHttp + allowPrivate
  let mode = 'ok';
  const srv = http.createServer((req, res) => {
    if (req.url === '/redir-loop') { res.writeHead(302, { Location: '/redir-loop' }).end(); return; }
    if (req.url === '/big') { res.writeHead(200).end('x'.repeat(2048)); return; }
    if (req.url === '/slow') { setTimeout(() => res.writeHead(200).end('late'), 500); return; }
    if (mode === 'ok') { res.writeHead(200, { 'Content-Type': 'text/plain', 'subscription-userinfo': 'upload=10; download=20; total=100' }).end(FAKE_NODE); return; }
    res.writeHead(500).end('boom');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const labFetcher = createSafeSubscriptionFetcher({
      sources: { good: `${base}/sub`, loop: `${base}/redir-loop`, big: `${base}/big`, slow: `${base}/slow` },
      allowHttp: true,
      allowPrivate: true,
      maxBytes: 1024,
      timeoutMs: 120,
      maxRedirects: 2,
    });
    const ok = await labFetcher.fetchText('good');
    assert.equal(ok.text, FAKE_NODE);
    assert.match(ok.headers['subscription-userinfo'], /total=100/);

    await assert.rejects(() => labFetcher.fetchText('loop'), /REDIRECT_LIMIT/);
    await assert.rejects(() => labFetcher.fetchText('big'), /RESPONSE_TOO_LARGE/);
    await assert.rejects(() => labFetcher.fetchText('slow'), /FETCH_TIMEOUT/);
    mode = 'fail';
    await assert.rejects(() => labFetcher.fetchText('good'), /FETCH_FAILED/);
  } finally {
    if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
    await new Promise((r) => srv.close(r));
  }
});

test('runtime-factory wires MultiTunnelManager into vpn-runtime-host with honest payload verification and strict auth boundary', async () => {
  let payloadAlive = true;
  const stack = createRealVpnStack({
    confirmedRamMb: 384,
    validateConfig: (c) => (c && c.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
    spawnProcess: async () => ({ pid: 7777, async stop() {} }),
    checkConnectivityFactory: () => async () => (payloadAlive ? { ok: true, latencyMs: 5.5 } : { ok: false, error: 'eof' }),
    tunnels: [{ id: 't1', engine: 'xray', localPort: 10881 }],
  });
  assert.equal(stack.gateway.resourceProfile.name, 'balanced');

  const host = createVpnRuntimeHost({ bridge: stack.gateway, runtime: stack.processRuntime });

  // Direct calls without valid role MUST fail closed with 401 AUTH_REQUIRED (never silently viewer)
  for (const badCtx of [undefined, null, {}, { role: '' }, { role: null }, { role: 'guest' }]) {
    const d = await host.dispatch('listProfiles', {}, badCtx);
    assert.equal(d.http, 401);
    assert.equal(d.body.code, 'AUTH_REQUIRED');
    const ov = await host.overview(badCtx);
    assert.equal(ov.http, 401);
    assert.equal(ov.body.code, 'AUTH_REQUIRED');
  }

  // Runtime error mappings preserve specific diagnostic codes
  assert.equal(mapError('port-collision').code, 'PORT_COLLISION');
  assert.equal(mapError('process-crash').code, 'PROCESS_CRASH');
  assert.equal(mapError('startup-timeout').code, 'OPERATION_TIMEOUT');

  // Start tunnel -> overview reports anyRunning=true for CONNECTED state (not just RUNNING!)
  const st = await host.dispatch('startTunnel', { tunnelId: 't1', config: { valid: true } }, { role: 'admin' });
  assert.equal(st.http, 200);
  const ov = await host.overview({ role: 'viewer' });
  assert.equal(ov.body.process.anyRunning, true);
  assert.equal(ov.body.process.tunnels[0].state, 'CONNECTED');

  // verifyTraffic strictly reflects real checkHealth() payload result
  const vOk = await host.verifyTraffic({ tunnelId: 't1' });
  assert.equal(vOk.trafficVerified, true);
  assert.equal(vOk.latencyMs, 5.5);
  payloadAlive = false;
  const vDead = await host.verifyTraffic({ tunnelId: 't1' });
  assert.equal(vDead.trafficVerified, false);
  assert.equal(vDead.code, 'TRAFFIC_NOT_VERIFIED');

  await stack.stopAll();
});

test('fail-closed prerequisites, registerTunnel validation, stopAll isolation, and restart stopFirst safety', async () => {
  // Missing binaries, fetcher, and tunnels -> UNAVAILABLE (fail-closed)
  const bare = createRealVpnStack({
    xrayBin: '/nonexistent/homenet-missing-xray',
    singboxBin: '/nonexistent/homenet-missing-singbox',
  });
  const pre = bare.checkPrerequisites();
  assert.equal(pre.status, 'UNAVAILABLE');
  assert.equal(pre.binaries.xray.available, false);
  assert.equal(pre.binaries.singbox.available, false);
  assert.equal(pre.fetcherConfigured, false);
  assert.equal(pre.registeredTunnels, 0);
  assert.ok(pre.issues.includes('NO_VPN_BINARY_AVAILABLE'));
  assert.ok(pre.issues.includes('FETCHER_UNCONFIGURED'));
  assert.ok(pre.issues.includes('NO_TUNNEL_REGISTERED'));
  const valMissing = await bare.processRuntime.validate({ engine: 'xray', config: {} });
  assert.equal(valMissing.ok, false);
  assert.deepEqual(valMissing.errors, ['binary-missing']);

  // registerTunnel rejects bad id / engine / port
  assert.equal(bare.registerTunnel({ id: '', engine: 'xray', localPort: 10880 }).error, 'INVALID_TUNNEL_ID');
  assert.equal(bare.registerTunnel({ id: 'x1', engine: 'openvpn', localPort: 10880 }).error, 'UNSUPPORTED_ENGINE');
  assert.equal(bare.registerTunnel({ id: 'x1', engine: 'xray', localPort: 70000 }).error, 'INVALID_PORT');

  // stopAll isolates stop failure so remaining tunnels still stop cleanly
  const stoppedIds = [];
  const stack = createRealVpnStack({
    validateConfig: (c) => (c && c.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
    spawnProcess: async (_cfg, ctx) => ({
      pid: ctx.id === 'a' ? 1001 : 1002,
      async stop() {
        stoppedIds.push(ctx.id);
        if (ctx.id === 'a') throw new Error('stop-boom');
      },
    }),
    checkConnectivityFactory: () => async () => ({ ok: true }),
    tunnels: [
      { id: 'a', engine: 'xray', localPort: 10891 },
      { id: 'b', engine: 'singbox', localPort: 10892 },
    ],
  });
  await stack.runtimeManager.get('a').start({ valid: true });
  await stack.runtimeManager.get('b').start({ valid: true });

  // restart({ stopFirst: true }) validates BEFORE stopping so invalid config keeps tunnel alive
  const badRestart = await stack.runtimeManager.get('b').restart({ valid: false }, { stopFirst: true });
  assert.equal(badRestart.ok, false);
  assert.equal(badRestart.keptRunning, true);
  assert.equal(stack.runtimeManager.get('b').state, 'CONNECTED');
  assert.equal(stoppedIds.length, 0);

  // Valid stopFirst restart stops old handle before starting new one
  const goodRestart = await stack.runtimeManager.get('b').restart({ valid: true }, { stopFirst: true });
  assert.equal(goodRestart.ok, true);
  assert.deepEqual(stoppedIds, ['b']);

  // stopAll stops both even when 'a' throws
  const stopRes = await stack.stopAll();
  assert.equal(stopRes.ok, false);
  assert.equal(stopRes.stopped, 1);
  assert.deepEqual(stopRes.failed, ['a']);
  assert.equal(stack.runtimeManager.get('a').state, 'STOPPED');
  assert.equal(stack.runtimeManager.get('b').state, 'STOPPED');
});

test('security & reliability gate: binary integrity/version, stopFirst LKG recovery, safe-fetcher DNS/pinning/truncation, and mutation timeout lock', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const net = require('node:net');
  const { verifyBinaryIntegrity } = require('./runtime-factory.cjs');

  // 1. Binary trust requires matching SHA-256 (existence alone is NOT trusted)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-gate-'));
  const fakeBin = path.join(dir, 'xray');
  try {
    fs.writeFileSync(fakeBin, 'not-a-real-binary', { mode: 0o755 });
    const goodHash = crypto.createHash('sha256').update('not-a-real-binary').digest('hex');
    const badHash = '0'.repeat(64);
    assert.equal(verifyBinaryIntegrity(fakeBin, 'xray').trusted, false);
    assert.equal(verifyBinaryIntegrity(fakeBin, 'xray').reason, 'BINARY_HASH_UNCONFIGURED');
    assert.equal(verifyBinaryIntegrity(fakeBin, 'xray', { expectedSha256: badHash }).trusted, false);
    assert.equal(verifyBinaryIntegrity(fakeBin, 'xray', { expectedSha256: badHash }).reason, 'BINARY_HASH_MISMATCH');
    assert.equal(verifyBinaryIntegrity(fakeBin, 'xray', { expectedSha256: goodHash }).trusted, true);

    const untrustedStack = createRealVpnStack({ xrayBin: fakeBin, singboxBin: '/missing' });
    assert.equal(untrustedStack.checkPrerequisites().status, 'UNAVAILABLE');
    const valUntrusted = await untrustedStack.processRuntime.validate({ engine: 'xray', config: {} });
    assert.equal(valUntrusted.ok, false);
    assert.deepEqual(valUntrusted.errors, ['binary_hash_unconfigured']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 2. restart({ stopFirst: true }) recovers LKG on candidate failure and never falsely reports CONNECTED when LKG also fails
  let failCandidate = true;
  let failLkg = false;
  let nextPid = 100;
  const rtStack = createRealVpnStack({
    validateConfig: () => ({ ok: true }),
    spawnProcess: async (cfg) => {
      if (cfg.tag === 'bad' && failCandidate) throw new Error('spawn-boom');
      if (cfg.tag === 'lkg' && failLkg) throw new Error('lkg-boom');
      return { pid: ++nextPid, async stop() {} };
    },
    checkConnectivityFactory: () => async () => ({ ok: true }),
    tunnels: [{ id: 'rt1', engine: 'xray', localPort: 10895 }],
  });
  const rt = rtStack.runtimeManager.get('rt1');
  assert.equal((await rt.start({ tag: 'lkg' })).ok, true);
  const recOk = await rt.restart({ tag: 'bad' }, { stopFirst: true });
  assert.equal(recOk.ok, false);
  assert.equal(recOk.recoveredLkg, true);
  assert.equal(rt.state, 'CONNECTED');

  failLkg = true;
  const recFail = await rt.restart({ tag: 'bad' }, { stopFirst: true });
  assert.equal(recFail.ok, false);
  assert.equal(recFail.recoveredLkg, false);
  assert.equal(rt.state, 'FAILED');
  assert.equal(rt.pid, null);

  // 2b. Rollback from DEGRADED state never falsely promotes to CONNECTED
  failLkg = false;
  assert.equal((await rt.start({ tag: 'lkg' })).ok, true);
  rt.state = 'DEGRADED';
  let candAttempt = false;
  rt.checkConnectivity = async (_h, cfg) => {
    if (cfg.tag === 'cand2') { candAttempt = true; return { ok: false }; }
    return { ok: true };
  };
  const degRollback = await rt.start({ tag: 'cand2' });
  assert.equal(candAttempt, true);
  assert.equal(degRollback.rolledBack, true);
  assert.equal(rt.state, 'DEGRADED');

  // 3. safe-fetcher: DNS timeout, Node opts.all=true lookup pinning, redirect downgrade & private IP block, truncated response
  const slowDns = createSafeSubscriptionFetcher({
    sources: { s: 'https://slow.example.com/sub' },
    timeoutMs: 60,
    dnsLookup: () => new Promise(() => {}),
  });
  await assert.rejects(() => slowDns.fetchText('s'), /FETCH_TIMEOUT/);

  // Verify custom lookup handles Node 20/22/24 { all: true } callback format
  let lookupAllResult = null;
  const mockHttp = {
    request: (opts, cb) => {
      if (typeof opts.lookup === 'function') {
        opts.lookup('edge.example.com', { all: true }, (_e, addrs) => { lookupAllResult = addrs; });
      }
      const { EventEmitter } = require('node:events');
      const req = new EventEmitter();
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 302;
        res.headers = { location: opts.protocol === 'https:' ? 'http://edge.example.com/down' : 'https://127.0.0.1/priv' };
        res.resume = () => {};
        cb(res);
      };
      req.destroy = () => {};
      return req;
    },
  };
  const downFetcher = createSafeSubscriptionFetcher({
    sources: { d: 'https://edge.example.com/sub' },
    dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    httpsModule: mockHttp,
    httpModule: mockHttp,
  });
  await assert.rejects(() => downFetcher.fetchText('d'), /INSECURE_REDIRECT_DOWNGRADE/);
  assert.deepEqual(lookupAllResult, [{ address: '93.184.216.34', family: 4 }]);

  // Redirect to private IP blocked
  const privHttp = {
    request: (_opts, cb) => {
      const { EventEmitter } = require('node:events');
      const req = new EventEmitter();
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 302;
        res.headers = { location: 'https://127.0.0.1/internal' };
        res.resume = () => {};
        cb(res);
      };
      req.destroy = () => {};
      return req;
    },
  };
  const privFetcher = createSafeSubscriptionFetcher({
    sources: { p: 'https://edge.example.com/sub' },
    dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    httpsModule: privHttp,
  });
  await assert.rejects(() => privFetcher.fetchText('p'), /SSRF_BLOCKED/);

  // Truncated raw HTTP response (Content-Length mismatch / early socket close) rejected
  const rawSrv = net.createServer((sock) => {
    sock.once('data', () => {
      sock.write('HTTP/1.1 200 OK\r\nContent-Length: 100\r\nContent-Type: text/plain\r\n\r\npartial');
      sock.end();
    });
  });
  await new Promise((r) => rawSrv.listen(0, '127.0.0.1', r));
  try {
    const truncFetcher = createSafeSubscriptionFetcher({
      sources: { t: `http://127.0.0.1:${rawSrv.address().port}/sub` },
      allowHttp: true,
      allowPrivate: true,
      timeoutMs: 1000,
    });
    await assert.rejects(() => truncFetcher.fetchText('t'), /FETCH_FAILED/);
  } finally {
    await new Promise((r) => rawSrv.close(r));
  }

  // 4. Timed-out mutation holds lock until underlying promise settles (no hidden overlapping mutation)
  let releaseMutation;
  const slowBridge = {
    contractVersion: '1.1.0',
    dispatch: async (op) => {
      if (op === 'startTunnel') {
        await new Promise((r) => { releaseMutation = r; });
        return { ok: true, contractVersion: '1.1.0', op, code: 'OK', data: {} };
      }
      return { ok: true, contractVersion: '1.1.0', op, code: 'OK', data: null };
    },
  };
  const host = createVpnRuntimeHost({ bridge: slowBridge, timeoutMs: 30 });
  const t1 = await host.dispatch('startTunnel', { tunnelId: 't1', config: {} }, { role: 'admin' });
  assert.equal(t1.http, 503);
  assert.equal(t1.body.code, 'OPERATION_TIMEOUT');
  assert.equal(host.isBusy(), true);
  const overlap = await host.dispatch('stopTunnel', { tunnelId: 't1' }, { role: 'admin' });
  assert.equal(overlap.http, 409);
  assert.equal(overlap.body.code, 'OPERATION_IN_PROGRESS');
  releaseMutation();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(host.isBusy(), false);
  assert.equal((await host.dispatch('stopTunnel', { tunnelId: 't1' }, { role: 'admin' })).http, 200);
});

require('./policy-routing-tests.cjs').registerPolicyRoutingTests(test);
require('./runtime-stress-resilience.cjs').registerStressResilienceTests(test);
require('./shared-core-tests.cjs').registerSharedCoreTests(test);
