// LAB_ONLY: P2 (Kill-Switch Under Crash, Live Refresh During Active Tunnel, FD/RSS/Process Leak Test)
// + P3 (Real Xray-core v26.12.22 vs sing-box v1.14.11 RAM/CPU/Startup/Binary-Size Comparison).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { parseSubscription } = require('./parse.cjs');
const { renderXrayOutbound, renderSingboxOutbound } = require('./config-render.cjs');
const { RUNTIME_STATES, TunnelRuntime } = require('./runtime-manager.cjs');
const { createBinaryValidator, createRealProcessSpawner, socks5PayloadCheck } = require('./process-adapter.cjs');
const { VpnSubscriptionManager } = require('./manager.cjs');

const XRAY_BIN = process.env.XRAY_BIN || 'xray';
const SINGBOX_BIN = process.env.SINGBOX_BIN || 'sing-box';
const PROOF_TEXT = 'HomeNet-P2-P3-Proof';
const UUID = '11111111-2222-4333-8444-555555555555';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function freePort() {
  return new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
}
function readVmRssKb(pid) {
  try {
    const txt = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const m = txt.match(/^VmRSS:\s+(\d+)\s+kB/m);
    return m ? Number(m[1]) : null;
  } catch { return null; }
}
function countOpenFds() {
  try { return fs.readdirSync('/proc/self/fd').length; } catch { return null; }
}
function fileSizeMb(file) {
  try { return Math.round((fs.statSync(file).size / 1048576) * 100) / 100; } catch { return null; }
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-p2p3-'));
  const httpSrv = http.createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'text/plain' }).end(PROOF_TEXT));
  await new Promise((r) => httpSrv.listen(0, '127.0.0.1', r));
  const httpPort = httpSrv.address().port;
  const certPath = path.join(tmpDir, 'cert.pem');
  const keyPath = path.join(tmpDir, 'key.pem');

  const validateConfig = createBinaryValidator({ xrayBin: XRAY_BIN, singboxBin: SINGBOX_BIN });
  const spawnProcess = createRealProcessSpawner({ xrayBin: XRAY_BIN, singboxBin: SINGBOX_BIN });

  let srvProc = null;
  let sbSrv = null;
  let rt = null;
  let sbRt = null;
  const watchdog = setTimeout(() => {
    console.error('P2P3_WATCHDOG_TIMEOUT');
    try { if (srvProc && srvProc.exitCode === null) srvProc.kill('SIGKILL'); } catch {}
    try { if (sbSrv && sbSrv.exitCode === null) sbSrv.kill('SIGKILL'); } catch {}
    process.exit(1);
  }, 60_000);
  watchdog.unref();

  try {
    spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=lab.invalid', '-addext', 'subjectAltName=DNS:lab.invalid', '-keyout', keyPath, '-out', certPath], { timeout: 10_000 });
    const pinSha256 = spawnSync('openssl', ['x509', '-in', certPath, '-noout', '-fingerprint', '-sha256'], { encoding: 'utf8' }).stdout.split('=')[1].replace(/:/g, '').trim();

    // === P2.1: Kill-Switch Fail-Closed Under Upstream Server Crash + Live Refresh Safety ===
    const xrSrvPort = await freePort();
    const xrSocksPort = await freePort();
    const xrSrvFile = path.join(tmpDir, 'xr-s.json');
    fs.writeFileSync(xrSrvFile, JSON.stringify({
      log: { loglevel: 'warning' },
      inbounds: [{ listen: '127.0.0.1', port: xrSrvPort, protocol: 'vless', settings: { clients: [{ id: UUID }], decryption: 'none' }, streamSettings: { network: 'raw', security: 'tls', tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } } }],
      outbounds: [{ protocol: 'freedom', settings: { finalRules: [{ action: 'allow', network: 'tcp', ip: ['127.0.0.1/32'], port: httpPort }] } }],
    }));

    srvProc = spawn(XRAY_BIN, ['run', '-config', xrSrvFile], { stdio: 'ignore' });
    await sleep(450);

    const xrNodeStr = `vless://${UUID}@127.0.0.1:${xrSrvPort}?type=tcp&security=tls&sni=lab.invalid&fp=chrome#Active`;
    const xrOut = renderXrayOutbound(parseSubscription(xrNodeStr).valid[0], { tag: 'proxy', xrayFormat: 'flat' });
    xrOut.streamSettings.tlsSettings.pinnedPeerCertSha256 = pinSha256;
    const xrCfg = { engine: 'xray', config: { log: { loglevel: 'warning' }, inbounds: [{ listen: '127.0.0.1', port: xrSocksPort, protocol: 'socks', settings: { auth: 'noauth', udp: false } }], outbounds: [xrOut] } };

    rt = new TunnelRuntime({
      id: 'p2-xr', engine: 'xray', localPort: xrSocksPort,
      validateConfig, spawnProcess,
      checkConnectivity: () => socks5PayloadCheck({ socksPort: xrSocksPort, targetPort: httpPort, expectedText: PROOF_TEXT, timeoutMs: 2500 }),
    });

    const started = await rt.start(xrCfg);
    if (!started.ok) throw new Error('P2_START_FAILED');

    // Live subscription refresh with corrupt payload while active tunnel transfers traffic
    const mgr = new VpnSubscriptionManager();
    mgr.importSubscription('live', xrNodeStr, { nowMs: 1000 });
    const badRefresh = mgr.importSubscription('live', 'corrupt-data-only', { nowMs: 2000 });
    const stillAliveAfterBadRefresh = await rt.checkHealth();
    if (badRefresh.ok || !badRefresh.keptLastGood || !stillAliveAfterBadRefresh.ok) throw new Error('P2_REFRESH_SAFETY_FAILED');

    // Kill upstream server -> client MUST fail closed (no direct leak!)
    srvProc.kill('SIGKILL');
    await sleep(300);
    const deadCheck = await rt.checkHealth();
    if (deadCheck.ok) throw new Error('P2_KILL_SWITCH_LEAK');

    // Restart upstream server -> tunnel recovers cleanly
    srvProc = spawn(XRAY_BIN, ['run', '-config', xrSrvFile], { stdio: 'ignore' });
    await sleep(450);
    const recCheck = await rt.checkHealth();
    if (!recCheck.ok) throw new Error('P2_RECOVERY_FAILED');

    // === P3: Real Xray vs sing-box Binary Size, Startup Time & RSS Memory ===
    const xrayRssMb = Math.round(((readVmRssKb(rt.pid) || 0) / 1024) * 100) / 100;
    const xrayStartT0 = performance.now();
    await rt.stop();
    const xrayRestart = await rt.start(xrCfg);
    const xrayStartMs = Math.round((performance.now() - xrayStartT0) * 100) / 100;
    if (!xrayRestart.ok) throw new Error(`P3_XRAY_RESTART_FAILED:${xrayRestart.error || 'unknown'}`);
    await rt.stop();
    try { srvProc.kill('SIGTERM'); } catch {}
    srvProc = null;

    const sbSrvPort = await freePort();
    const sbSocksPort = await freePort();
    const ssPass = crypto.randomBytes(16).toString('base64');
    const sbSrvFile = path.join(tmpDir, 'sb-s.json');
    fs.writeFileSync(sbSrvFile, JSON.stringify({
      log: { level: 'warn' },
      inbounds: [{ type: 'shadowsocks', tag: 'ss-in', listen: '127.0.0.1', listen_port: sbSrvPort, method: 'aes-128-gcm', password: ssPass }],
      outbounds: [{ type: 'direct', tag: 'direct' }],
    }));
    sbSrv = spawn(SINGBOX_BIN, ['run', '-c', sbSrvFile], { stdio: 'ignore' });
    await sleep(400);
    const sbOut = renderSingboxOutbound(parseSubscription('ss://' + Buffer.from(`aes-128-gcm:${ssPass}@127.0.0.1:${sbSrvPort}`).toString('base64') + '#SB').valid[0], { tag: 'proxy' });
    const sbCfg = { engine: 'singbox', config: { log: { level: 'warn' }, inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: sbSocksPort }], outbounds: [sbOut] } };
    sbRt = new TunnelRuntime({
      id: 'p3-sb', engine: 'singbox', localPort: sbSocksPort,
      validateConfig, spawnProcess,
      checkConnectivity: () => socks5PayloadCheck({ socksPort: sbSocksPort, targetPort: httpPort, expectedText: PROOF_TEXT }),
    });
    const sbStartT0 = performance.now();
    const sbStart = await sbRt.start(sbCfg);
    const sbStartMs = Math.round((performance.now() - sbStartT0) * 100) / 100;
    if (!sbStart.ok) throw new Error('P3_SB_START_FAILED');
    const sbRssMb = Math.round(((readVmRssKb(sbRt.pid) || 0) / 1024) * 100) / 100;
    await sbRt.stop();

    // === P2.2: 8-Cycle Start/Check/Stop FD & Leak Check ===
    const fdsBefore = countOpenFds();
    for (let i = 0; i < 8; i++) {
      const s = await sbRt.start(sbCfg);
      if (!s.ok) throw new Error(`LEAK_CYCLE_${i}_FAILED:${s.error || 'unknown'}`);
      await sbRt.stop();
    }
    const fdsAfter = countOpenFds();
    const fdDelta = fdsBefore !== null && fdsAfter !== null ? fdsAfter - fdsBefore : null;
    try { sbSrv.kill('SIGTERM'); } catch {}
    sbSrv = null;
    if (sbRt.state !== RUNTIME_STATES.STOPPED) throw new Error('SB_NOT_STOPPED');
    if (fdDelta !== null && fdDelta > 4) throw new Error(`FD_LEAK_DETECTED:${fdDelta}`);

    // Validate compiled WP4 Xray & sing-box routing configs against real pinned binaries
    const { IranGeoRouter } = require('./iran-router.cjs');
    const { evaluateEffectivePolicy, compilePolicyRouting } = require('./policy-compiler.cjs');
    const geo = new IranGeoRouter();
    const eff = evaluateEffectivePolicy({ service: 'gemini', geoRouter: geo, killSwitch: true, blockUdp443: true, blockIpv6Leak: true });
    const xrPol = compilePolicyRouting(eff, { engine: 'xray', geoRouter: geo });
    const sbPol = compilePolicyRouting(eff, { engine: 'singbox', geoRouter: geo });
    const xrPolVal = validateConfig({
      engine: 'xray',
      config: {
        log: { loglevel: 'warning' },
        inbounds: [{ listen: '127.0.0.1', port: 10930, protocol: 'socks', settings: { auth: 'noauth' } }],
        outbounds: [{ protocol: 'freedom', tag: 'proxy' }, { protocol: 'freedom', tag: 'direct' }, { protocol: 'blackhole', tag: 'block' }],
        routing: xrPol.compiledRouting,
      },
    });
    const sbPolVal = validateConfig({
      engine: 'singbox',
      config: {
        log: { level: 'warn' },
        inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: 10931 }],
        outbounds: [{ type: 'direct', tag: 'proxy' }, { type: 'direct', tag: 'direct' }, { type: 'block', tag: 'block' }],
        route: sbPol.compiledRouting,
      },
    });
    if (!xrPolVal.ok) throw new Error(`WP4_XRAY_ROUTING_INVALID:${xrPolVal.detail || xrPolVal.error}`);
    if (!sbPolVal.ok) throw new Error(`WP4_SINGBOX_ROUTING_INVALID:${sbPolVal.detail || sbPolVal.error}`);

    console.log(JSON.stringify({
      p2: {
        killSwitchFailClosed: true,
        liveBadRefreshPreservedTunnel: true,
        upstreamRecovery: true,
        cycleCount: 8,
        fdsBefore,
        fdsAfter,
        fdDelta,
      },
      p3: {
        xray: { binaryMb: fileSizeMb(XRAY_BIN), rssMb: xrayRssMb, restartMs: xrayStartMs },
        singbox: { binaryMb: fileSizeMb(SINGBOX_BIN), rssMb: sbRssMb, startMs: sbStartMs },
      },
      wp4CompiledRoutingValidated: { xray: true, singbox: true },
      ok: true,
    }, null, 2));
  } finally {
    clearTimeout(watchdog);
    if (rt) { try { await rt.stop(); } catch {} }
    if (sbRt) { try { await sbRt.stop(); } catch {} }
    if (srvProc && srvProc.exitCode === null) { try { srvProc.kill('SIGKILL'); } catch {} }
    if (sbSrv && sbSrv.exitCode === null) { try { sbSrv.kill('SIGKILL'); } catch {} }
    if (typeof httpSrv.closeAllConnections === 'function') httpSrv.closeAllConnections();
    httpSrv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  await require('./core-lab-stress.cjs').runRealStressLab({ xrayBin: XRAY_BIN, singboxBin: SINGBOX_BIN, cycles: 10 });
  await require('./core-lab-shared-vs-dedicated.cjs').runSharedVsDedicatedAndPolicyLab({ xrayBin: XRAY_BIN, singboxBin: SINGBOX_BIN });
}

main().catch((err) => {
  console.error('P2P3_FATAL:', err.message);
  process.exitCode = 1;
});
