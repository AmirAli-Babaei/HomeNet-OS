// LAB_ONLY: P1 — Real Protocol Transfers (Hysteria2/QUIC, TUIC/QUIC, UDP relay, DNS-over-tunnel,
// XHTTP-TLS, gRPC-TLS, HTTPUpgrade-TLS, IPv6 loopback, and negative auth rejections).
// Uses ONLY freshly generated ephemeral self-signed certs and synthetic 127.0.0.1/[::1] endpoints.
// Zero external internet connections, guaranteed child cleanup in finally blocks.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const dgram = require('node:dgram');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { parseSubscription } = require('./parse.cjs');
const { renderXrayOutbound, renderSingboxOutbound } = require('./config-render.cjs');

const XRAY_BIN = process.env.XRAY_BIN || 'xray';
const SINGBOX_BIN = process.env.SINGBOX_BIN || 'sing-box';
const PROOF_TEXT = 'HomeNet-P1-Real-Payload-OK';
const UDP_ECHO_TEXT = Buffer.from('HomeNet-P1-UDP-Echo-Payload');
const UUID = '11111111-2222-4333-8444-555555555555';
const WRONG_UUID = '99999999-8888-4777-8666-555555555555';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freeTcpPort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, host, () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

function freeUdpPort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const s = dgram.createSocket(host.includes(':') ? 'udp6' : 'udp4');
    s.bind(0, host, () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

function startHttpServer(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const s = http.createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'text/plain' }).end(PROOF_TEXT));
    s.listen(0, host, () => resolve({ server: s, port: s.address().port }));
    s.on('error', reject);
  });
}

function startUdpEchoServer() {
  return new Promise((resolve) => {
    const s = dgram.createSocket('udp4');
    s.on('message', (msg, rinfo) => s.send(msg, rinfo.port, rinfo.address));
    s.bind(0, '127.0.0.1', () => resolve({ server: s, port: s.address().port }));
  });
}

// Minimal synthetic DNS server over TCP (answers lab.invalid A -> 198.51.100.77).
function startDnsTcpServer() {
  return new Promise((resolve) => {
    const s = net.createServer((sock) => {
      sock.once('data', (chunk) => {
        if (chunk.length < 14) return sock.end();
        const q = chunk.subarray(2);
        const id = q.subarray(0, 2);
        const question = q.subarray(12);
        const header = Buffer.from([id[0], id[1], 0x81, 0x80, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00]);
        const answer = Buffer.from([0xc0, 0x0c, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x3c, 0x00, 0x04, 198, 51, 100, 77]);
        const resp = Buffer.concat([header, question, answer]);
        const framed = Buffer.alloc(2 + resp.length);
        framed.writeUInt16BE(resp.length, 0);
        resp.copy(framed, 2);
        sock.end(framed);
      });
    });
    s.listen(0, '127.0.0.1', () => resolve({ server: s, port: s.address().port }));
  });
}

function socks5HttpGet(socksPort, targetHost, targetPort, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const isV6 = targetHost.includes(':');
    const sock = net.connect({ host: '127.0.0.1', port: socksPort });
    let stage = 0;
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { sock.destroy(); } catch {}
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error('timeout')), timeoutMs);
    sock.on('error', finish);
    sock.on('connect', () => sock.write(Buffer.from([0x05, 0x01, 0x00])));
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0 && buf.length >= 2) {
        if (buf[0] !== 0x05 || buf[1] !== 0x00) return finish(new Error('socks-auth-fail'));
        buf = buf.subarray(2);
        stage = 1;
        if (isV6) {
          const req = Buffer.alloc(22);
          req[0] = 0x05; req[1] = 0x01; req[2] = 0x00; req[3] = 0x04;
          req[19] = 1; // ::1
          req.writeUInt16BE(targetPort, 20);
          sock.write(req);
        } else {
          const oct = targetHost.split('.').map(Number);
          const req = Buffer.alloc(10);
          req[0] = 0x05; req[1] = 0x01; req[2] = 0x00; req[3] = 0x01;
          req[4] = oct[0]; req[5] = oct[1]; req[6] = oct[2]; req[7] = oct[3];
          req.writeUInt16BE(targetPort, 8);
          sock.write(req);
        }
      }
      if (stage === 1 && buf.length >= 4) {
        const replyLen = buf[3] === 0x01 ? 10 : buf[3] === 0x04 ? 22 : 0;
        if (!replyLen || buf.length < replyLen) return;
        if (buf[1] !== 0x00) return finish(new Error(`socks-connect-fail:${buf[1]}`));
        buf = buf.subarray(replyLen);
        stage = 2;
        sock.write(`GET / HTTP/1.0\r\nHost: lab.invalid\r\n\r\n`);
      }
      if (stage === 2 && buf.toString('utf8').includes(PROOF_TEXT)) {
        finish(null, { latencyMs: Math.round((performance.now() - t0) * 100) / 100, bytes: buf.length });
      }
    });
    sock.on('end', () => { if (!done) finish(new Error('eof-before-proof')); });
  });
}

function socks5UdpEcho(socksPort, udpTargetPort, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const tcp = net.connect({ host: '127.0.0.1', port: socksPort });
    const udp = dgram.createSocket('udp4');
    let stage = 0;
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { udp.close(); } catch {}
      try { tcp.destroy(); } catch {}
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error('udp-timeout')), timeoutMs);
    tcp.on('error', finish);
    udp.on('error', finish);
    tcp.on('connect', () => tcp.write(Buffer.from([0x05, 0x01, 0x00])));
    tcp.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0 && buf.length >= 2) {
        if (buf[0] !== 0x05 || buf[1] !== 0x00) return finish(new Error('socks-auth-fail'));
        buf = buf.subarray(2);
        stage = 1;
        tcp.write(Buffer.from([0x05, 0x03, 0x00, 0x01, 0, 0, 0, 0, 0, 0])); // UDP ASSOCIATE
      }
      if (stage === 1 && buf.length >= 10) {
        if (buf[1] !== 0x00) return finish(new Error(`udp-assoc-fail:${buf[1]}`));
        const relayPort = buf.readUInt16BE(8);
        stage = 2;
        udp.on('message', (msg) => {
          if (msg.length > 10 && msg.subarray(10).equals(UDP_ECHO_TEXT)) {
            finish(null, { latencyMs: Math.round((performance.now() - t0) * 100) / 100, bytes: UDP_ECHO_TEXT.length });
          }
        });
        const hdr = Buffer.alloc(10);
        hdr[3] = 0x01; hdr[4] = 127; hdr[5] = 0; hdr[6] = 0; hdr[7] = 1;
        hdr.writeUInt16BE(udpTargetPort, 8);
        udp.send(Buffer.concat([hdr, UDP_ECHO_TEXT]), relayPort, '127.0.0.1');
      }
    });
  });
}

function socks5DnsQuery(socksPort, dnsPort, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const sock = net.connect({ host: '127.0.0.1', port: socksPort });
    let stage = 0;
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { sock.destroy(); } catch {}
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error('dns-timeout')), timeoutMs);
    sock.on('error', finish);
    sock.on('connect', () => sock.write(Buffer.from([0x05, 0x01, 0x00])));
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0 && buf.length >= 2) {
        buf = buf.subarray(2); stage = 1;
        const req = Buffer.alloc(10);
        req[0] = 0x05; req[1] = 0x01; req[2] = 0x00; req[3] = 0x01;
        req[4] = 127; req[5] = 0; req[6] = 0; req[7] = 1;
        req.writeUInt16BE(dnsPort, 8);
        sock.write(req);
      }
      if (stage === 1 && buf.length >= 10) {
        if (buf[1] !== 0x00) return finish(new Error('socks-dns-connect-fail'));
        buf = buf.subarray(10); stage = 2;
        const q = Buffer.from('abcd01000001000000000000036c616207696e76616c69640000010001', 'hex');
        const framed = Buffer.alloc(2 + q.length);
        framed.writeUInt16BE(q.length, 0);
        q.copy(framed, 2);
        sock.write(framed);
      }
      if (stage === 2 && buf.length >= 2) {
        const len = buf.readUInt16BE(0);
        if (buf.length >= 2 + len) {
          const resp = buf.subarray(2, 2 + len);
          const expectedIp = Buffer.from([198, 51, 100, 77]);
          if (resp.includes(expectedIp)) {
            finish(null, { latencyMs: Math.round((performance.now() - t0) * 100) / 100, answer: '198.51.100.77' });
          } else {
            finish(new Error('dns-wrong-answer'));
          }
        }
      }
    });
  });
}

async function runPair({ name, bin, serverCfgFile, clientCfgFile, serverFlag, fn, expectPass = true }) {
  const procs = [];
  const logs = [];
  const launch = (args, label) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let txt = '';
    p.stderr.on('data', (d) => { txt = (txt + d.toString()).slice(-600); });
    p.stdout.on('data', (d) => { txt = (txt + d.toString()).slice(-600); });
    procs.push(p);
    logs.push(() => `${label}:${txt.replace(/\s+/g, ' ').slice(-200)}`);
  };
  try {
    launch(['run', serverFlag, serverCfgFile], 'srv');
    await sleep(500);
    launch(['run', serverFlag, clientCfgFile], 'cli');
    await sleep(500);
    const val = await fn();
    return { name, ok: expectPass, expectPass, ...val };
  } catch (err) {
    return { name, ok: !expectPass, expectPass, error: expectPass ? `${err.message} | ${logs.map((f) => f()).join(' || ')}` : err.message };
  } finally {
    for (const p of procs) { try { p.kill('SIGTERM'); } catch {} }
    await sleep(150);
    for (const p of procs) { try { if (p.exitCode === null) p.kill('SIGKILL'); } catch {} }
  }
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-p1-'));
  const { server: httpSrv, port: httpPort } = await startHttpServer('127.0.0.1');
  const { server: udpSrv, port: udpPort } = await startUdpEchoServer();
  const { server: dnsSrv, port: dnsPort } = await startDnsTcpServer();
  let httpSrv6 = null;
  let httpPort6 = null;
  try {
    const v6 = await startHttpServer('::1');
    httpSrv6 = v6.server;
    httpPort6 = v6.port;
  } catch {}

  const certPath = path.join(tmpDir, 'cert.pem');
  const keyPath = path.join(tmpDir, 'key.pem');
  const results = [];

  try {
    spawnSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=lab.invalid', '-addext', 'subjectAltName=DNS:lab.invalid',
      '-keyout', keyPath, '-out', certPath,
    ], { encoding: 'utf8', timeout: 10_000 });
    const pinSha256 = spawnSync('openssl', ['x509', '-in', certPath, '-noout', '-fingerprint', '-sha256'], { encoding: 'utf8' })
      .stdout.split('=')[1].replace(/:/g, '').trim();
    const one = (raw) => parseSubscription(raw).valid[0];
    const wf = (n, o) => { const f = path.join(tmpDir, n); fs.writeFileSync(f, JSON.stringify(o)); return f; };

    // 1. sing-box Hysteria2 (QUIC/TLS + obfs salamander) TCP payload
    {
      const srvPort = await freeUdpPort();
      const socksPort = await freeTcpPort();
      const pw = crypto.randomBytes(12).toString('hex');
      const obfsPw = crypto.randomBytes(12).toString('hex');
      const cliOut = renderSingboxOutbound(one(`hysteria2://${pw}@127.0.0.1:${srvPort}?sni=lab.invalid&obfs=salamander&obfs-password=${obfsPw}&alpn=h3#HY2`), { tag: 'proxy' });
      cliOut.tls.certificate_path = certPath;
      const srv = wf('hy2-s.json', {
        log: { level: 'warn' },
        inbounds: [{ type: 'hysteria2', tag: 'hy-in', listen: '127.0.0.1', listen_port: srvPort, users: [{ password: pw }], obfs: { type: 'salamander', password: obfsPw }, tls: { enabled: true, alpn: ['h3'], certificate_path: certPath, key_path: keyPath } }],
        outbounds: [{ type: 'direct', tag: 'direct' }],
      });
      const cli = wf('hy2-c.json', { log: { level: 'warn' }, inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: socksPort }], outbounds: [cliOut] });
      results.push(await runPair({ name: 'p1: singbox hysteria2-quic tcp', bin: SINGBOX_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-c', fn: () => socks5HttpGet(socksPort, '127.0.0.1', httpPort) }));
      results.push(await runPair({ name: 'p1: singbox hysteria2-quic udp-echo', bin: SINGBOX_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-c', fn: () => socks5UdpEcho(socksPort, udpPort) }));
      // Negative wrong password
      const badOut = renderSingboxOutbound(one(`hysteria2://wrong-pass@127.0.0.1:${srvPort}?sni=lab.invalid&obfs=salamander&obfs-password=${obfsPw}&alpn=h3#BAD`), { tag: 'proxy' });
      badOut.tls.certificate_path = certPath;
      const badCli = wf('hy2-bad-c.json', { log: { level: 'warn' }, inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: socksPort }], outbounds: [badOut] });
      results.push(await runPair({ name: 'neg: hysteria2 wrong-password', bin: SINGBOX_BIN, serverCfgFile: srv, clientCfgFile: badCli, serverFlag: '-c', expectPass: false, fn: () => socks5HttpGet(socksPort, '127.0.0.1', httpPort, 3000) }));
    }

    // 2. sing-box TUIC v5 (QUIC/TLS + bbr + native UDP)
    {
      const srvPort = await freeUdpPort();
      const socksPort = await freeTcpPort();
      const pw = crypto.randomBytes(12).toString('hex');
      const cliOut = renderSingboxOutbound(one(`tuic://${UUID}:${pw}@127.0.0.1:${srvPort}?sni=lab.invalid&congestion_control=bbr&udp_relay_mode=native&alpn=h3#TUIC`), { tag: 'proxy' });
      cliOut.tls.certificate_path = certPath;
      const srv = wf('tuic-s.json', {
        log: { level: 'warn' },
        inbounds: [{ type: 'tuic', tag: 't-in', listen: '127.0.0.1', listen_port: srvPort, users: [{ uuid: UUID, password: pw }], congestion_control: 'bbr', tls: { enabled: true, alpn: ['h3'], certificate_path: certPath, key_path: keyPath } }],
        outbounds: [{ type: 'direct', tag: 'direct' }],
      });
      const cli = wf('tuic-c.json', { log: { level: 'warn' }, inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: socksPort }], outbounds: [cliOut] });
      results.push(await runPair({ name: 'p1: singbox tuic-v5-quic tcp', bin: SINGBOX_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-c', fn: () => socks5HttpGet(socksPort, '127.0.0.1', httpPort) }));
      const badOut = renderSingboxOutbound(one(`tuic://${WRONG_UUID}:${pw}@127.0.0.1:${srvPort}?sni=lab.invalid&congestion_control=bbr&udp_relay_mode=native&alpn=h3#TBAD`), { tag: 'proxy' });
      badOut.tls.certificate_path = certPath;
      const badCli = wf('tuic-bad-c.json', { log: { level: 'warn' }, inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: socksPort }], outbounds: [badOut] });
      results.push(await runPair({ name: 'neg: tuic wrong-uuid', bin: SINGBOX_BIN, serverCfgFile: srv, clientCfgFile: badCli, serverFlag: '-c', expectPass: false, fn: () => socks5HttpGet(socksPort, '127.0.0.1', httpPort, 3000) }));
    }

    // 3. sing-box Shadowsocks UDP relay
    {
      const srvPort = await freeTcpPort();
      const socksPort = await freeTcpPort();
      const pw = crypto.randomBytes(16).toString('base64');
      const cliOut = renderSingboxOutbound(one('ss://' + Buffer.from(`aes-128-gcm:${pw}@127.0.0.1:${srvPort}`).toString('base64') + '#SSU'), { tag: 'proxy' });
      const srv = wf('ssu-s.json', {
        log: { level: 'warn' },
        inbounds: [{ type: 'shadowsocks', tag: 'ss-in', listen: '127.0.0.1', listen_port: srvPort, method: 'aes-128-gcm', password: pw }],
        outbounds: [{ type: 'direct', tag: 'direct' }],
      });
      const cli = wf('ssu-c.json', { log: { level: 'warn' }, inbounds: [{ type: 'socks', tag: 's', listen: '127.0.0.1', listen_port: socksPort }], outbounds: [cliOut] });
      results.push(await runPair({ name: 'p1: singbox shadowsocks udp-echo', bin: SINGBOX_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-c', fn: () => socks5UdpEcho(socksPort, udpPort) }));
    }

    // 4. Xray VLESS XHTTP/gRPC/HTTPUpgrade TLS + DNS-through-tunnel + IPv6 loopback
    for (const [label, qs, srvStream] of [
      ['xhttp-tls', 'type=xhttp&mode=auto&security=tls&sni=lab.invalid&path=/x', { network: 'xhttp', security: 'tls', xhttpSettings: { path: '/x' }, tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } }],
      ['grpc-tls', 'type=grpc&security=tls&sni=lab.invalid&serviceName=p1grpc', { network: 'grpc', security: 'tls', grpcSettings: { serviceName: 'p1grpc' }, tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } }],
      ['httpupgrade-tls', 'type=httpupgrade&security=tls&sni=lab.invalid&path=/hu&host=lab.invalid', { network: 'httpupgrade', security: 'tls', httpupgradeSettings: { path: '/hu', host: 'lab.invalid' }, tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } }],
    ]) {
      const srvPort = await freeTcpPort();
      const socksPort = await freeTcpPort();
      const cliOut = renderXrayOutbound(one(`vless://${UUID}@127.0.0.1:${srvPort}?${qs}#${label}`), { tag: 'proxy', xrayFormat: 'flat' });
      cliOut.streamSettings.tlsSettings.pinnedPeerCertSha256 = pinSha256;
      const srv = wf(`xr-${label}-s.json`, {
        log: { loglevel: 'warning' },
        inbounds: [{ listen: '127.0.0.1', port: srvPort, protocol: 'vless', settings: { clients: [{ id: UUID }], decryption: 'none' }, streamSettings: srvStream }],
        outbounds: [{ protocol: 'freedom', settings: { finalRules: [{ action: 'allow', network: 'tcp', ip: ['127.0.0.1/32'], port: httpPort }] } }],
      });
      const cli = wf(`xr-${label}-c.json`, { log: { loglevel: 'warning' }, inbounds: [{ listen: '127.0.0.1', port: socksPort, protocol: 'socks', settings: { auth: 'noauth', udp: true } }], outbounds: [cliOut] });
      results.push(await runPair({ name: `p1: xray vless-${label}`, bin: XRAY_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-config', fn: () => socks5HttpGet(socksPort, '127.0.0.1', httpPort) }));
    }

    // 5. Xray DNS-over-TCP through tunnel + IPv6 loopback (::1) + VLESS UDP relay
    {
      const srvPort = await freeTcpPort();
      const socksPort = await freeTcpPort();
      const cliOut = renderXrayOutbound(one(`vless://${UUID}@127.0.0.1:${srvPort}?type=tcp&security=tls&sni=lab.invalid#D`), { tag: 'proxy', xrayFormat: 'flat' });
      cliOut.streamSettings.tlsSettings.pinnedPeerCertSha256 = pinSha256;
      const rules = [
        { action: 'allow', network: 'tcp', ip: ['127.0.0.1/32'], port: dnsPort },
        { action: 'allow', network: 'udp', ip: ['127.0.0.1/32'], port: udpPort },
      ];
      if (httpPort6) rules.push({ action: 'allow', network: 'tcp', ip: ['::1/128'], port: httpPort6 });
      const srv = wf('xr-multi-s.json', {
        log: { loglevel: 'warning' },
        inbounds: [{ listen: '127.0.0.1', port: srvPort, protocol: 'vless', settings: { clients: [{ id: UUID }], decryption: 'none' }, streamSettings: { network: 'raw', security: 'tls', tlsSettings: { certificates: [{ certificateFile: certPath, keyFile: keyPath }] } } }],
        outbounds: [{ protocol: 'freedom', settings: { finalRules: rules } }],
      });
      const cli = wf('xr-multi-c.json', { log: { loglevel: 'warning' }, inbounds: [{ listen: '127.0.0.1', port: socksPort, protocol: 'socks', settings: { auth: 'noauth', udp: true } }], outbounds: [cliOut] });
      results.push(await runPair({ name: 'p1: xray dns-through-tunnel (tcp)', bin: XRAY_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-config', fn: () => socks5DnsQuery(socksPort, dnsPort) }));
      results.push(await runPair({ name: 'p1: xray vless udp-echo', bin: XRAY_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-config', fn: () => socks5UdpEcho(socksPort, udpPort) }));
      if (httpPort6) {
        results.push(await runPair({ name: 'p1: xray ipv6-loopback ([::1])', bin: XRAY_BIN, serverCfgFile: srv, clientCfgFile: cli, serverFlag: '-config', fn: () => socks5HttpGet(socksPort, '::1', httpPort6) }));
      }
    }

    const failed = results.filter((r) => !r.ok).length;
    console.log(JSON.stringify({ suite: 'p1-protocols-real-e2e', total: results.length, passed: results.length - failed, failed, results }, null, 2));
    if (failed > 0) process.exitCode = 1;
  } finally {
    httpSrv.close();
    if (httpSrv6) httpSrv6.close();
    udpSrv.close();
    dnsSrv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('P1_LAB_FATAL:', err.message);
  process.exitCode = 1;
});
