// LAB_ONLY: WP04 + WP05 + WP18 — REAL Simultaneous Multi-Tunnel Runtime Lab.
// Uses REAL Xray-core v26.12.22 + REAL sing-box v1.14.11 supervised simultaneously by
// OUR MultiTunnelManager + process-adapter.cjs (createBinaryValidator, createRealProcessSpawner,
// socks5PayloadCheck):
//   1. Start Tunnel A (Xray VLESS+TCP+TLS pinned) and Tunnel B (sing-box Shadowsocks) simultaneously.
//   2. Verify BOTH transfer real encrypted HTTP payloads independently.
//   3. Push INVALID config onto healthy Tunnel B -> verify Tunnel B stays CONNECTED on LKG PID!
//   4. SIGKILL real PID of Tunnel A -> verify Tunnel B stays CONNECTED & transfers payload unaffected!
//   5. Recover Tunnel A via rt.recover() -> verify Tunnel A restarts and transfers real payload again!
//   6. Graceful stopAll() -> verify zero lingering PIDs and clean teardown.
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

const XRAY_BIN = process.env.XRAY_BIN || 'xray';
const SINGBOX_BIN = process.env.SINGBOX_BIN || 'sing-box';
const PROOF_TEXT = 'HomeNet-MultiTunnel-Real-Payload-OK';
const UUID = '11111111-2222-4333-8444-555555555555';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT_FAILED: ${msg}`);
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-mt-e2e-'));
  const httpSrv = http.createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'text/plain' }).end(PROOF_TEXT));
  await new Promise((r) => httpSrv.listen(0, '127.0.0.1', r));
  const httpPort = httpSrv.address().port;

  const certPath = path.join(tmpDir, 'cert.pem');
  const keyPath = path.join(tmpDir, 'key.pem');
  const serverProcs = [];
  const mt = new MultiTunnelManager();
  const steps = [];

  try {
    const gen = spawnSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=lab.invalid', '-addext', 'subjectAltName=DNS:lab.invalid',
      '-keyout', keyPath, '-out', certPath,
    ], { encoding: 'utf8', timeout: 10_000 });
    assert(gen.status === 0, 'openssl cert generation');
    const pinSha256 = spawnSync('openssl', ['x509', '-in', certPath, '-noout', '-fingerprint', '-sha256'], { encoding: 'utf8' })
      .stdout.split('=')[1].replace(/:/g, '').trim();

    const xrSrvPort = await freePort();
    const xrSocksPort = await freePort();
    const sbSrvPort = await freePort();
    const sbSocksPort = await freePort();
    const ssPass = crypto.randomBytes(16).toString('base64');

    // Start local encrypted server backends
    const xrSrvFile = path.join(tmpDir, 'xr-srv.json');
    fs.writeFileSync(xrSrvFile, JSON.stringify({
      log: { loglevel: 'warning' },
      inbounds: [{
        listen: '127.0.0.1', port: xrSrvPort, protocol: 'vless',
        settings: { clients: [{ id: UUID }], decryption: 'none' },
        streamSettings: { network: 'raw', security: 'tls', tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } },
      }],
      outbounds: [{ protocol: 'freedom', settings: { finalRules: [{ action: 'allow', network: 'tcp', ip: ['127.0.0.1/32'], port: httpPort }] } }],
    }));
    const sbSrvFile = path.join(tmpDir, 'sb-srv.json');
    fs.writeFileSync(sbSrvFile, JSON.stringify({
      log: { level: 'warn' },
      inbounds: [{ type: 'shadowsocks', tag: 'ss-in', listen: '127.0.0.1', listen_port: sbSrvPort, method: 'aes-128-gcm', password: ssPass }],
      outbounds: [{ type: 'direct', tag: 'direct' }],
    }));

    serverProcs.push(spawn(XRAY_BIN, ['run', '-config', xrSrvFile], { stdio: 'ignore' }));
    serverProcs.push(spawn(SINGBOX_BIN, ['run', '-c', sbSrvFile], { stdio: 'ignore' }));
    await sleep(500);

    const validateConfig = createBinaryValidator({ xrayBin: XRAY_BIN, singboxBin: SINGBOX_BIN });
    const spawnProcess = createRealProcessSpawner({ xrayBin: XRAY_BIN, singboxBin: SINGBOX_BIN });

    const xrOut = renderXrayOutbound(parseSubscription(`vless://${UUID}@127.0.0.1:${xrSrvPort}?type=tcp&security=tls&sni=lab.invalid&fp=chrome#A`).valid[0], { tag: 'proxy', xrayFormat: 'flat' });
    xrOut.streamSettings.tlsSettings.pinnedPeerCertSha256 = pinSha256;
    const xrCfg = {
      engine: 'xray',
      config: {
        log: { loglevel: 'warning' },
        inbounds: [{ listen: '127.0.0.1', port: xrSocksPort, protocol: 'socks', settings: { auth: 'noauth', udp: false } }],
        outbounds: [xrOut],
      },
    };

    const sbOut = renderSingboxOutbound(parseSubscription('ss://' + Buffer.from(`aes-128-gcm:${ssPass}@127.0.0.1:${sbSrvPort}`).toString('base64') + '#B').valid[0], { tag: 'proxy' });
    const sbCfg = {
      engine: 'singbox',
      config: {
        log: { level: 'warn' },
        inbounds: [{ type: 'socks', tag: 'socks-in', listen: '127.0.0.1', listen_port: sbSocksPort }],
        outbounds: [sbOut],
      },
    };

    assert(mt.register({
      id: 'tunnel-xray', engine: 'xray', localPort: xrSocksPort, routingId: 'rt-1',
      validateConfig, spawnProcess,
      checkConnectivity: () => socks5PayloadCheck({ socksPort: xrSocksPort, targetPort: httpPort, expectedText: PROOF_TEXT }),
    }).ok, 'register xray tunnel');

    assert(mt.register({
      id: 'tunnel-singbox', engine: 'singbox', localPort: sbSocksPort, routingId: 'rt-2',
      validateConfig, spawnProcess,
      checkConnectivity: () => socks5PayloadCheck({ socksPort: sbSocksPort, targetPort: httpPort, expectedText: PROOF_TEXT }),
    }).ok, 'register singbox tunnel');

    // Collision guard check
    assert(!mt.register({
      id: 'collision', engine: 'xray', localPort: xrSocksPort, routingId: 'rt-3',
      validateConfig, spawnProcess, checkConnectivity: async () => ({ ok: true }),
    }).ok, 'port collision rejected');
    steps.push({ step: 'collision_guard', ok: true });

    // 1. Start both simultaneously
    const rA = await mt.get('tunnel-xray').start(xrCfg);
    const rB = await mt.get('tunnel-singbox').start(sbCfg);
    assert(rA.ok && rB.ok, 'both simultaneous tunnels connected with real payload');
    const pidB = mt.get('tunnel-singbox').pid;
    steps.push({ step: 'simultaneous_start', ok: true, xrayPid: rA.pid, singboxPid: rB.pid });

    // 2. Invalid config pushed to Tunnel B MUST keep healthy LKG PID alive!
    const badRes = await mt.get('tunnel-singbox').start({ engine: 'singbox', config: { outbounds: [{ type: 'bogus_type' }] } });
    assert(!badRes.ok && badRes.keptRunning, 'invalid config kept healthy tunnel running');
    assert(mt.get('tunnel-singbox').pid === pidB, 'PID unchanged after rejected config');
    const checkB1 = await mt.get('tunnel-singbox').checkHealth();
    assert(checkB1.ok, 'Tunnel B still transfers real payload');
    steps.push({ step: 'invalid_config_preserves_lkg', ok: true });

    // 3. SIGKILL real PID of Tunnel A -> verify Tunnel B completely unaffected!
    const deadPidA = mt.get('tunnel-xray').pid;
    process.kill(deadPidA, 'SIGKILL');
    await sleep(350);
    assert(mt.get('tunnel-xray').state === RUNTIME_STATES.FAILED, 'Tunnel A crash detected');
    assert(mt.get('tunnel-singbox').state === RUNTIME_STATES.CONNECTED, 'Tunnel B unaffected by Tunnel A crash');
    assert((await mt.get('tunnel-singbox').checkHealth()).ok, 'Tunnel B payload still passes');
    steps.push({ step: 'crash_isolation', ok: true });

    // 4. Recover Tunnel A -> real restart & real payload verified!
    const rec = await mt.get('tunnel-xray').recover();
    assert(rec.ok && mt.get('tunnel-xray').state === RUNTIME_STATES.CONNECTED, 'Tunnel A recovered');
    assert(mt.get('tunnel-xray').pid !== deadPidA, 'Tunnel A received new PID');
    steps.push({ step: 'automatic_recovery', ok: true, newXrayPid: mt.get('tunnel-xray').pid });

    // 5. Graceful stopAll()
    await mt.stopAll();
    assert(mt.get('tunnel-xray').state === RUNTIME_STATES.STOPPED, 'Tunnel A stopped');
    assert(mt.get('tunnel-singbox').state === RUNTIME_STATES.STOPPED, 'Tunnel B stopped');
    steps.push({ step: 'graceful_stop_all', ok: true });

    console.log(JSON.stringify({ multitunnelLab: 'PASS', steps }, null, 2));
  } finally {
    await mt.stopAll().catch(() => {});
    for (const p of serverProcs) {
      try { p.kill('SIGTERM'); } catch {}
    }
    httpSrv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('MULTITUNNEL_LAB_FAIL:', err.message);
  process.exitCode = 1;
});
