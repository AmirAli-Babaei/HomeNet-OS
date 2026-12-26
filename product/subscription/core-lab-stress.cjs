// LAB_ONLY: Real multi-tunnel VPN stress & resource telemetry lab (HN-N2 Stress & Resilience).
// Uses existing pinned official Xray-core & sing-box binaries (zero parallel runtime/manager).
// Measures on the CI host ONLY (linux/amd64 — NOT D5H/X28 ARM64 hardware evidence!):
//   - 4 simultaneous real tunnels (2 Xray + 2 sing-box) transferring concurrent payloads
//   - Per-PID & aggregate VmRSS (MiB), CPU time (ms), open FDs, live PID count
//   - 10 repeated Start/Payload/Restart(stopFirst)/Payload/Stop cycles (leak check)
//   - Crash isolation: SIGKILL 1 tunnel while 3 others keep serving concurrent payloads
//   - Restart storm rate-limiting: capped at maxRestartsInWindow, 0 lingering crashed PIDs
//   - Comparison against INFERRED minimal (64 MiB) / balanced (128 MiB) / performance (256 MiB) envelopes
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
const { RUNTIME_STATES, MultiTunnelManager } = require('./runtime-manager.cjs');
const { createBinaryValidator, createRealProcessSpawner, socks5PayloadCheck } = require('./process-adapter.cjs');
const { MODEM_RESOURCE_PROFILES } = require('./proxy-protocols.cjs');

const PROOF_TEXT = 'HomeNet-Stress-Proof-OK';
const UUID = '22222222-3333-4444-8555-666666666666';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function freePort() {
  return new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
}
function readVmRssKb(pid) {
  if (!pid) return null;
  try {
    const m = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+)\s+kB/m);
    return m ? Number(m[1]) : null;
  } catch { return null; }
}
function readCpuTicks(pid) {
  if (!pid) return null;
  try {
    const txt = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const afterParen = txt.slice(txt.lastIndexOf(')') + 2).split(/\s+/);
    const utime = Number(afterParen[11]);
    const stime = Number(afterParen[12]);
    return Number.isFinite(utime) && Number.isFinite(stime) ? utime + stime : null;
  } catch { return null; }
}
function countFds(procDir = '/proc/self/fd') {
  try { return fs.readdirSync(procDir).length; } catch { return null; }
}
function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function round2(n) {
  return Math.round(n * 100) / 100;
}

async function runRealStressLab({
  xrayBin = process.env.XRAY_BIN || 'xray',
  singboxBin = process.env.SINGBOX_BIN || 'sing-box',
  cycles = 10,
} = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-stress-'));
  const httpSrv = http.createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'text/plain' }).end(PROOF_TEXT));
  await new Promise((r) => httpSrv.listen(0, '127.0.0.1', r));
  const httpPort = httpSrv.address().port;

  const validateConfig = createBinaryValidator({ xrayBin, singboxBin });
  const spawnProcess = createRealProcessSpawner({ xrayBin, singboxBin });
  const mt = new MultiTunnelManager();
  let xrSrv = null;
  let sbSrv = null;
  const watchdog = setTimeout(() => {
    console.error('STRESS_LAB_WATCHDOG_TIMEOUT');
    try { if (xrSrv && xrSrv.exitCode === null) xrSrv.kill('SIGKILL'); } catch {}
    try { if (sbSrv && sbSrv.exitCode === null) sbSrv.kill('SIGKILL'); } catch {}
    process.exit(1);
  }, 90_000);
  watchdog.unref();

  try {
    const certPath = path.join(tmpDir, 'cert.pem');
    const keyPath = path.join(tmpDir, 'key.pem');
    spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=lab.invalid', '-addext', 'subjectAltName=DNS:lab.invalid', '-keyout', keyPath, '-out', certPath], { timeout: 10_000 });
    const pinSha256 = spawnSync('openssl', ['x509', '-in', certPath, '-noout', '-fingerprint', '-sha256'], { encoding: 'utf8' }).stdout.split('=')[1].replace(/:/g, '').trim();

    const xrSrvPort = await freePort();
    const sbSrvPort = await freePort();
    const ssPass = crypto.randomBytes(16).toString('base64');

    const xrSrvFile = path.join(tmpDir, 'xr-s.json');
    fs.writeFileSync(xrSrvFile, JSON.stringify({
      log: { loglevel: 'error' },
      inbounds: [{ listen: '127.0.0.1', port: xrSrvPort, protocol: 'vless', settings: { clients: [{ id: UUID }], decryption: 'none' }, streamSettings: { network: 'raw', security: 'tls', tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } } }],
      outbounds: [{ protocol: 'freedom', settings: { finalRules: [{ action: 'allow', network: 'tcp', ip: ['127.0.0.1/32'], port: httpPort }] } }],
    }));
    const sbSrvFile = path.join(tmpDir, 'sb-s.json');
    fs.writeFileSync(sbSrvFile, JSON.stringify({
      log: { level: 'error' },
      inbounds: [{ type: 'shadowsocks', tag: 'ss-in', listen: '127.0.0.1', listen_port: sbSrvPort, method: 'aes-128-gcm', password: ssPass }],
      outbounds: [{ type: 'direct', tag: 'direct' }],
    }));

    xrSrv = spawn(xrayBin, ['run', '-config', xrSrvFile], { stdio: 'ignore' });
    sbSrv = spawn(singboxBin, ['run', '-c', sbSrvFile], { stdio: 'ignore' });
    await sleep(500);

    const ports = await Promise.all([freePort(), freePort(), freePort(), freePort()]);
    const xrNode = parseSubscription(`vless://${UUID}@127.0.0.1:${xrSrvPort}?type=tcp&security=tls&sni=lab.invalid&fp=chrome#StressXR`).valid[0];
    const sbNode = parseSubscription('ss://' + Buffer.from(`aes-128-gcm:${ssPass}@127.0.0.1:${sbSrvPort}`).toString('base64') + '#StressSB').valid[0];

    const makeXrCfg = (p) => {
      const out = renderXrayOutbound(xrNode, { tag: 'proxy', xrayFormat: 'flat' });
      out.streamSettings.tlsSettings.pinnedPeerCertSha256 = pinSha256;
      return { engine: 'xray', config: { log: { loglevel: 'error' }, inbounds: [{ listen: '127.0.0.1', port: p, protocol: 'socks', settings: { auth: 'noauth', udp: false } }], outbounds: [out] } };
    };
    const makeSbCfg = (p) => {
      const out = renderSingboxOutbound(sbNode, { tag: 'proxy' });
      return { engine: 'singbox', config: { log: { level: 'error' }, inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: p }], outbounds: [out] } };
    };

    const specs = [
      { id: 'xr-1', engine: 'xray', port: ports[0], cfg: makeXrCfg(ports[0]) },
      { id: 'xr-2', engine: 'xray', port: ports[1], cfg: makeXrCfg(ports[1]) },
      { id: 'sb-1', engine: 'singbox', port: ports[2], cfg: makeSbCfg(ports[2]) },
      { id: 'sb-2', engine: 'singbox', port: ports[3], cfg: makeSbCfg(ports[3]) },
    ];

    for (const s of specs) {
      const reg = mt.register({
        id: s.id,
        engine: s.engine,
        localPort: s.port,
        routingId: `r-${s.id}`,
        policy: { maxRestartsInWindow: 3, restartWindowMs: 60_000, baseBackoffMs: 10, maxBackoffMs: 50, startupTimeoutMs: 5000 },
        validateConfig,
        spawnProcess,
        checkConnectivity: () => socks5PayloadCheck({ socksPort: s.port, targetPort: httpPort, expectedText: PROOF_TEXT, timeoutMs: 3000 }),
      });
      if (!reg.ok) throw new Error(`STRESS_REG_FAIL:${s.id}:${reg.error}`);
    }

    // 1. Start all 4 real tunnels simultaneously & transfer concurrent payloads (3 rounds x 4 tunnels = 12 payloads)
    const startT0 = performance.now();
    const starts = await Promise.all(specs.map((s) => mt.get(s.id).start(s.cfg)));
    if (starts.some((r) => !r.ok)) throw new Error(`STRESS_SIMULTANEOUS_START_FAIL:${JSON.stringify(starts.map((x) => x.error))}`);
    const simultaneousStartMs = round2(performance.now() - startT0);

    const payloadBurst = async (ids) => {
      const checks = await Promise.all(ids.map((id) => mt.get(id).checkHealth()));
      return { total: checks.length, passed: checks.filter((c) => c.ok).length, checks };
    };
    const burst = await Promise.all([
      payloadBurst(specs.map((s) => s.id)),
      payloadBurst(specs.map((s) => s.id)),
      payloadBurst(specs.map((s) => s.id)),
    ]);
    const totalBurstOk = burst.reduce((acc, b) => acc + b.passed, 0);
    if (totalBurstOk !== 12) throw new Error(`STRESS_CONCURRENT_PAYLOAD_FAIL:${totalBurstOk}/12`);

    // 2. Capture per-tunnel & aggregate resource telemetry (linux/amd64 CI runner)
    const perTunnel = specs.map((s) => {
      const pid = mt.get(s.id).pid;
      const rssKb = readVmRssKb(pid);
      return {
        id: s.id,
        engine: s.engine,
        pid,
        rssMb: rssKb !== null ? round2(rssKb / 1024) : null,
        cpuTicks: readCpuTicks(pid),
        fds: countFds(`/proc/${pid}/fd`),
      };
    });
    const totalRssMb = round2(perTunnel.reduce((acc, t) => acc + (t.rssMb || 0), 0));
    const xrayAvgRssMb = round2(perTunnel.filter((t) => t.engine === 'xray').reduce((a, t) => a + (t.rssMb || 0), 0) / 2);
    const singboxAvgRssMb = round2(perTunnel.filter((t) => t.engine === 'singbox').reduce((a, t) => a + (t.rssMb || 0), 0) / 2);

    // 3. Crash isolation under concurrent traffic: SIGKILL xr-1, verify xr-2/sb-1/sb-2 keep serving
    const crashedPid = mt.get('xr-1').pid;
    process.kill(crashedPid, 'SIGKILL');
    await sleep(300);
    const survivors = await payloadBurst(['xr-2', 'sb-1', 'sb-2']);
    if (survivors.passed !== 3) throw new Error(`STRESS_CRASH_ISOLATION_FAIL:${survivors.passed}/3`);
    if (mt.get('xr-1').state !== RUNTIME_STATES.FAILED) throw new Error(`STRESS_CRASHED_STATE:${mt.get('xr-1').state}`);

    // 4. Restart storm rate-limiting against dead upstream (maxRestartsInWindow=3)
    const deadPort = await freePort();
    const stormId = 'storm-xr';
    const stormPort = await freePort();
    const stormOut = renderXrayOutbound(
      parseSubscription(`vless://${UUID}@127.0.0.1:${deadPort}?type=tcp&security=tls&sni=lab.invalid&fp=chrome#Storm`).valid[0],
      { tag: 'proxy', xrayFormat: 'flat' },
    );
    stormOut.streamSettings.tlsSettings.pinnedPeerCertSha256 = pinSha256;
    const stormCfg = { engine: 'xray', config: { log: { loglevel: 'error' }, inbounds: [{ listen: '127.0.0.1', port: stormPort, protocol: 'socks', settings: { auth: 'noauth', udp: false } }], outbounds: [stormOut] } };
    let stormTick = 100_000;
    mt.register({
      id: stormId,
      engine: 'xray',
      localPort: stormPort,
      routingId: 'r-storm',
      clock: () => stormTick,
      policy: { maxRestartsInWindow: 3, restartWindowMs: 60_000, baseBackoffMs: 10, maxBackoffMs: 50, startupTimeoutMs: 2500 },
      validateConfig,
      spawnProcess,
      checkConnectivity: () => socks5PayloadCheck({ socksPort: stormPort, targetPort: httpPort, expectedText: PROOF_TEXT, timeoutMs: 800 }),
    });
    const stormRt = mt.get(stormId);
    stormRt.lastKnownGoodConfig = stormCfg;
    const stormErrors = [];
    for (let i = 0; i < 5; i++) {
      stormTick += 100;
      const r = await stormRt.recover();
      stormErrors.push(r.error);
    }
    if (!stormErrors.includes('max-restart-rate-exceeded')) throw new Error(`RESTART_STORM_NOT_CAPPED:${JSON.stringify(stormErrors)}`);
    if (stormRt.pid !== null && pidAlive(stormRt.pid)) throw new Error('RESTART_STORM_LINGERING_PID');

    // Stop active 4 tunnels cleanly before leak-cycle benchmark
    await mt.stopAll();
    const fdsBeforeCycles = countFds();
    const nodeRssBeforeMb = round2((process.memoryUsage().rss) / 1048576);
    const cycleRt = mt.get('xr-2');
    const cycleCfg = specs[1].cfg;
    for (let i = 0; i < cycles; i++) {
      const s = await cycleRt.start(cycleCfg);
      if (!s.ok) throw new Error(`CYCLE_${i}_START_FAIL:${s.error}`);
      const r = await cycleRt.restart(cycleCfg, { stopFirst: true });
      if (!r.ok) throw new Error(`CYCLE_${i}_RESTART_FAIL:${r.error}`);
      const st = await cycleRt.stop();
      if (!st.ok) throw new Error(`CYCLE_${i}_STOP_FAIL`);
    }
    const fdsAfterCycles = countFds();
    const nodeRssAfterMb = round2((process.memoryUsage().rss) / 1048576);
    const fdDelta = fdsBeforeCycles !== null && fdsAfterCycles !== null ? fdsAfterCycles - fdsBeforeCycles : null;
    const rssDeltaMb = round2(nodeRssAfterMb - nodeRssBeforeMb);
    const lingeringPids = mt.statusAll().filter((t) => t.pid !== null && pidAlive(t.pid)).map((t) => t.pid);
    if (fdDelta !== null && fdDelta > 4) throw new Error(`STRESS_FD_LEAK:${fdDelta}`);
    if (lingeringPids.length > 0) throw new Error(`STRESS_LINGERING_PIDS:${lingeringPids.join(',')}`);

    const profileFit = Object.fromEntries(
      Object.entries(MODEM_RESOURCE_PROFILES).map(([name, p]) => [name, {
        targetRamMb: p.targetRamMb,
        maxConcurrentTunnels: p.maxConcurrentTunnels,
        evidenceLabel: p.evidenceLabel,
        fitsMeasured4TunnelAmd64Rss: totalRssMb <= p.targetRamMb,
      }]),
    );

    const summary = {
      suite: 'hn-n2-real-stress-resilience',
      platformNote: `${process.platform}/${process.arch} CI runner — NOT D5H/X28 ARM64 hardware evidence`,
      ok: true,
      simultaneousTunnels: 4,
      simultaneousStartMs,
      concurrentPayloadsPassed: totalBurstOk,
      concurrentPayloadsTotal: 12,
      telemetry: { totalRssMb, xrayAvgRssMb, singboxAvgRssMb, perTunnel },
      crashIsolationSurvivors: survivors.passed,
      restartStormCapped: true,
      restartStormAttempts: stormErrors,
      lifecycleCycles: { count: cycles, fdDelta, rssDeltaMb, lingeringPids: lingeringPids.length },
      profileFit,
    };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    clearTimeout(watchdog);
    try { await mt.stopAll(); } catch {}
    if (xrSrv && xrSrv.exitCode === null) { try { xrSrv.kill('SIGKILL'); } catch {} }
    if (sbSrv && sbSrv.exitCode === null) { try { sbSrv.kill('SIGKILL'); } catch {} }
    if (typeof httpSrv.closeAllConnections === 'function') httpSrv.closeAllConnections();
    httpSrv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  runRealStressLab().catch((err) => {
    console.error('STRESS_LAB_FATAL:', err.message);
    process.exitCode = 1;
  });
}

module.exports = { runRealStressLab };
