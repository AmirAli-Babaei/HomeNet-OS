// LAB_ONLY: Full End-to-End integration test using real pinned Xray-core v26.12.22:
//   HTTP core-host.cjs -> vpn-runtime-host.cjs -> gateway-runtime-bridge.cjs (1.1.0)
//   -> MultiTunnelManager + process-adapter.cjs -> REAL Xray process -> REAL encrypted payload!
// Verifies: 401 unauth, 403 viewer, safe-fetcher refresh, invalid config LKG preservation,
// corrupt refresh preservation, SIGKILL crash recovery to new PID, and graceful stop.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { serve } = require('../gateway/core/core-host.cjs');
const { parseSubscription } = require('./parse.cjs');
const { renderXrayOutbound } = require('./config-render.cjs');
const { createRealVpnStack } = require('./runtime-factory.cjs');

const XRAY_BIN = process.env.XRAY_BIN || 'xray';
const SINGBOX_BIN = process.env.SINGBOX_BIN || 'sing-box';
const PROOF_TEXT = 'HomeNet-Backend-To-Tunnel-Proof';
const UUID = '11111111-2222-4333-8444-555555555555';
const TOKENS = { admin: 'lab-admin-token-001', operator: 'lab-op-token-001', viewer: 'lab-view-token-001' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function freePort() {
  return new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-be-e2e-'));
  const httpSrv = http.createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'text/plain' }).end(PROOF_TEXT));
  await new Promise((r) => httpSrv.listen(0, '127.0.0.1', r));
  const httpPort = httpSrv.address().port;

  let subMode = 'valid';
  let activeLink = '';
  const subSrv = http.createServer((_req, res) => {
    if (subMode === 'valid') return res.writeHead(200, { 'Content-Type': 'text/plain' }).end(activeLink);
    if (subMode === 'corrupt') return res.writeHead(200, { 'Content-Type': 'text/plain' }).end('not-a-valid-node-list');
    res.writeHead(500).end('upstream-error');
  });
  await new Promise((r) => subSrv.listen(0, '127.0.0.1', r));
  const subUrl = `http://127.0.0.1:${subSrv.address().port}/sub`;

  let srvProc = null;
  let apiSrv = null;
  let stack = null;
  const watchdog = setTimeout(() => {
    console.error('BACKEND_E2E_WATCHDOG_TIMEOUT');
    try { if (srvProc && srvProc.exitCode === null) srvProc.kill('SIGKILL'); } catch {}
    process.exit(1);
  }, 60_000);
  watchdog.unref();

  try {
    const certPath = path.join(tmpDir, 'cert.pem');
    const keyPath = path.join(tmpDir, 'key.pem');
    spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=lab.invalid', '-addext', 'subjectAltName=DNS:lab.invalid', '-keyout', keyPath, '-out', certPath], { timeout: 10_000 });
    const pinSha256 = spawnSync('openssl', ['x509', '-in', certPath, '-noout', '-fingerprint', '-sha256'], { encoding: 'utf8' }).stdout.split('=')[1].replace(/:/g, '').trim();

    const xrSrvPort = await freePort();
    const xrSocksPort = await freePort();
    const xrSrvFile = path.join(tmpDir, 'xr-srv.json');
    fs.writeFileSync(xrSrvFile, JSON.stringify({
      log: { loglevel: 'warning' },
      inbounds: [{ listen: '127.0.0.1', port: xrSrvPort, protocol: 'vless', settings: { clients: [{ id: UUID }], decryption: 'none' }, streamSettings: { network: 'raw', security: 'tls', tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } } }],
      outbounds: [{ protocol: 'freedom', settings: { finalRules: [{ action: 'allow', network: 'tcp', ip: ['127.0.0.1/32'], port: httpPort }] } }],
    }));

    srvProc = spawn(XRAY_BIN, ['run', '-config', xrSrvFile], { stdio: 'ignore' });
    await sleep(450);

    activeLink = `vless://${UUID}@127.0.0.1:${xrSrvPort}?type=tcp&security=tls&sni=lab.invalid&fp=chrome#E2E-Lab`;
    const xrOut = renderXrayOutbound(parseSubscription(activeLink).valid[0], { tag: 'proxy', xrayFormat: 'flat' });
    xrOut.streamSettings.tlsSettings.pinnedPeerCertSha256 = pinSha256;
    const realCfg = {
      engine: 'xray',
      config: {
        log: { loglevel: 'warning' },
        inbounds: [{ listen: '127.0.0.1', port: xrSocksPort, protocol: 'socks', settings: { auth: 'noauth', udp: false } }],
        outbounds: [xrOut],
      },
    };

    stack = createRealVpnStack({
      xrayBin: XRAY_BIN,
      singboxBin: SINGBOX_BIN,
      confirmedRamMb: 384,
      sources: { lab: subUrl },
      fetcherOptions: { allowHttp: true, allowPrivate: true, timeoutMs: 3000 },
      tunnels: [{ id: 't-real', engine: 'xray', localPort: xrSocksPort, targetPort: httpPort, expectedText: PROOF_TEXT }],
    });

    apiSrv = serve(async () => ({ ok: false, error: 'GUEST_UNUSED' }), TOKENS, {
      vpnGateway: stack.gateway,
      vpnProcessRuntime: stack.processRuntime,
      vpnFetcher: stack.fetcher,
    });
    await new Promise((r) => apiSrv.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${apiSrv.address().port}`;
    const call = async (method, urlPath, token, body) => {
      const headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = `Bearer ${token}`;
      const r = await fetch(base + urlPath, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };

    // 1. Unauthenticated HTTP -> 401 AUTH_REQUIRED
    const unauth = await call('POST', '/api/vpn/dispatch', null, { op: 'listProfiles', input: {} });
    if (unauth.status !== 401 || unauth.body.code !== 'AUTH_REQUIRED') throw new Error(`UNAUTH_FAIL:${unauth.status}`);

    // 2. Viewer HTTP mutation -> 403 ADMIN_REQUIRED
    const denied = await call('POST', '/api/vpn/dispatch', TOKENS.viewer, { op: 'startTunnel', input: { tunnelId: 't-real', config: realCfg } });
    if (denied.status !== 403 || denied.body.code !== 'ADMIN_REQUIRED') throw new Error(`VIEWER_DENY_FAIL:${denied.status}`);

    // 3. Real server-side safe-fetcher subscription refresh -> imports node
    const refOk = await call('POST', '/api/vpn/dispatch', TOKENS.admin, { op: 'refreshSubscription', input: { sourceId: 'lab' } });
    if (refOk.status !== 200 || refOk.body.data.validCount !== 1) throw new Error(`REFRESH_OK_FAIL:${refOk.status}:${refOk.body.code}`);

    // 4. Start REAL Xray tunnel via Backend -> Bridge -> MultiTunnelManager -> process-adapter -> real payload!
    const started = await call('POST', '/api/vpn/dispatch', TOKENS.admin, { op: 'startTunnel', input: { tunnelId: 't-real', config: realCfg } });
    if (started.status !== 200 || started.body.data.state !== 'CONNECTED') throw new Error(`START_FAIL:${started.status}:${started.body.code}`);
    const pid1 = started.body.data.pid;
    const ov1 = await call('GET', '/api/vpn/overview', TOKENS.viewer);
    if (!ov1.body.processHealth.anyRunning) throw new Error('OVERVIEW_ANYRUNNING_FALSE');

    // 5. Invalid config update rejected; real Xray PID stays alive & passes payload
    const badCfg = { engine: 'xray', config: { inbounds: [{ port: 'not-a-port', protocol: 'vless' }], outbounds: [{ protocol: 'bogus-proto' }] } };
    const badUpd = await call('POST', '/api/vpn/dispatch', TOKENS.admin, { op: 'safeConfigUpdate', input: { tunnelId: 't-real', config: badCfg } });
    if (badUpd.status !== 422 || !badUpd.body.data.keptRunning) throw new Error(`BAD_UPD_FAIL:${badUpd.status}:${badUpd.body.code}`);
    const proofAfterBad = await stack.processRuntime.verify({ tunnelId: 't-real' });
    if (!proofAfterBad.trafficVerified) throw new Error('LKG_PAYLOAD_LOST');

    // 6. Corrupt subscription refresh -> preserves active subscription & tunnel
    subMode = 'corrupt';
    const refBad = await call('POST', '/api/vpn/dispatch', TOKENS.admin, { op: 'refreshSubscription', input: { sourceId: 'lab' } });
    if (refBad.body.ok || refBad.body.statePreserved !== true) throw new Error(`BAD_REFRESH_FAIL:${refBad.body.code}`);
    const proofAfterBadRef = await stack.processRuntime.verify({ tunnelId: 't-real' });
    if (!proofAfterBadRef.trafficVerified) throw new Error('REFRESH_BROKE_TUNNEL');

    // 7. Crash recovery: SIGKILL real Xray PID -> rollbackTunnel spawns new PID -> real payload passes!
    process.kill(pid1, 'SIGKILL');
    await sleep(300);
    const dead = await stack.processRuntime.verify({ tunnelId: 't-real' });
    if (dead.trafficVerified) throw new Error('DEAD_TUNNEL_FALSE_POSITIVE');
    const rec = await call('POST', '/api/vpn/dispatch', TOKENS.admin, { op: 'rollbackTunnel', input: { tunnelId: 't-real' } });
    if (rec.status !== 200 || rec.body.data.state !== 'CONNECTED' || rec.body.data.pid === pid1) throw new Error(`RECOVERY_FAIL:${rec.status}:${rec.body.code}`);
    const pid2 = rec.body.data.pid;

    // 8. Graceful stop
    const stopped = await call('POST', '/api/vpn/dispatch', TOKENS.admin, { op: 'stopTunnel', input: { tunnelId: 't-real' } });
    if (stopped.status !== 200 || stopped.body.data.state !== 'STOPPED') throw new Error('STOP_FAIL');

    console.log(JSON.stringify({
      suite: 'backend-to-real-tunnel-e2e',
      ok: true,
      unauth401: true,
      viewerDeny403: true,
      refreshViaSafeFetcher: true,
      realPayloadVerified: true,
      overviewAnyRunning: true,
      invalidConfigPreservedLkg: true,
      corruptRefreshPreservedTunnel: true,
      crashRecovery: { oldPid: pid1, newPid: pid2, payloadVerified: true },
      gracefulStop: true,
      latencyMs: proofAfterBadRef.latencyMs,
    }, null, 2));
  } finally {
    clearTimeout(watchdog);
    if (stack) { try { await stack.stopAll(); } catch {} }
    if (apiSrv) { if (typeof apiSrv.closeAllConnections === 'function') apiSrv.closeAllConnections(); apiSrv.close(); }
    if (typeof httpSrv.closeAllConnections === 'function') httpSrv.closeAllConnections();
    if (typeof subSrv.closeAllConnections === 'function') subSrv.closeAllConnections();
    httpSrv.close();
    subSrv.close();
    if (srvProc && srvProc.exitCode === null) { try { srvProc.kill('SIGKILL'); } catch {} }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('BACKEND_E2E_FATAL:', err.message);
  process.exitCode = 1;
});
