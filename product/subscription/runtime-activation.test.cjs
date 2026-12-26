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
