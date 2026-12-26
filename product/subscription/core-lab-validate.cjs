// LAB_ONLY: Phase 2 — Real Xray & sing-box binary schema validation across the full protocol matrix.
// Requires XRAY_BIN and SINGBOX_BIN env vars (or default PATH names `xray` / `sing-box`).
// Zero internet connections: validates generated configs strictly offline via
//   `xray run -test -config <file>` and `sing-box check -c <file>`.
// Records exact core version, exit code, and stderr errors; NEVER passes on JSON-only check!
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseSubscription } = require('./parse.cjs');
const { parseWireGuardProfile } = require('./profile-model.cjs');
const { renderXrayOutbound, renderSingboxOutbound } = require('./config-render.cjs');

const XRAY_BIN = process.env.XRAY_BIN || 'xray';
const SINGBOX_BIN = process.env.SINGBOX_BIN || 'sing-box';
const UUID = '11111111-2222-4333-8444-555555555555';

function runCmd(bin, args, timeout = 10_000) {
  const res = spawnSync(bin, args, { encoding: 'utf8', timeout });
  return {
    status: res.status,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
    error: res.error ? res.error.message : null,
  };
}

function getRealX25519Key(xrayBin) {
  const out = runCmd(xrayBin, ['x25519']);
  const text = `${out.stdout}\n${out.stderr}`;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([^:\n]+):\s*(\S+)/);
    if (!m) continue;
    const norm = m[1].toLowerCase().replace(/[^a-z]/g, '');
    if (norm.startsWith('password') || norm.startsWith('publickey')) return m[2];
  }
  return null;
}

function wrapXrayClient(outbound) {
  return {
    log: { loglevel: 'warning' },
    inbounds: [{ listen: '127.0.0.1', port: 10808, protocol: 'socks', settings: { auth: 'noauth', udp: true } }],
    outbounds: [outbound],
  };
}

function wrapSingboxClient(outbound) {
  return {
    log: { level: 'warn' },
    inbounds: [{ type: 'socks', tag: 'socks-in', listen: '127.0.0.1', listen_port: 10809 }],
    outbounds: [outbound],
  };
}

function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-n2b-validate-'));
  const results = [];
  let failed = 0;

  try {
    const xrayVer = runCmd(XRAY_BIN, ['version']);
    const sbVer = runCmd(SINGBOX_BIN, ['version']);
    if (xrayVer.status !== 0) throw new Error(`Xray binary unavailable: ${xrayVer.error || xrayVer.stderr}`);
    if (sbVer.status !== 0) throw new Error(`sing-box binary unavailable: ${sbVer.error || sbVer.stderr}`);

    const pubKey = getRealX25519Key(XRAY_BIN);
    if (!pubKey) throw new Error('Failed to generate X25519 public key via xray x25519');
    const shortId = '0123456789abcdef';

    const one = (raw) => {
      const p = parseSubscription(raw);
      if (!p.valid.length) throw new Error(`parse failed: ${p.invalid[0]?.error || 'empty'}`);
      return p.valid[0];
    };

    const matrix = [
      // Xray validations
      { name: 'xray: vless-tcp-tls', core: 'xray', raw: `vless://${UUID}@lab.invalid:443?type=tcp&security=tls&sni=lab.invalid#T` },
      { name: 'xray: vless-tcp-reality', core: 'xray', raw: `vless://${UUID}@lab.invalid:443?type=tcp&security=reality&pbk=${pubKey}&sid=${shortId}&sni=lab.invalid&fp=chrome&flow=xtls-rprx-vision#R` },
      { name: 'xray: vless-xhttp-tls', core: 'xray', raw: `vless://${UUID}@lab.invalid:443?type=xhttp&mode=auto&security=tls&sni=lab.invalid&path=/hn#XT` },
      { name: 'xray: vless-xhttp-reality', core: 'xray', raw: `vless://${UUID}@lab.invalid:443?type=xhttp&mode=auto&security=reality&pbk=${pubKey}&sid=${shortId}&sni=lab.invalid&path=/hn#XR` },
      { name: 'xray: vless-ws-tls', core: 'xray', raw: `vless://${UUID}@lab.invalid:443?type=ws&security=tls&sni=lab.invalid&path=/ws&host=lab.invalid#WS` },
      { name: 'xray: vless-grpc-tls', core: 'xray', raw: `vless://${UUID}@lab.invalid:443?type=grpc&security=tls&sni=lab.invalid&serviceName=hngrpc#GR` },
      { name: 'xray: vless-httpupgrade-tls', core: 'xray', raw: `vless://${UUID}@lab.invalid:443?type=httpupgrade&security=tls&sni=lab.invalid&path=/hu&host=lab.invalid#HU` },
      { name: 'xray: vmess-ws-tls', core: 'xray', raw: 'vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: 'VM', add: 'lab.invalid', port: 443, id: UUID, aid: 0, scy: 'auto', net: 'ws', tls: 'tls', path: '/vm', host: 'lab.invalid' })).toString('base64') },
      { name: 'xray: trojan-tcp-tls', core: 'xray', raw: 'trojan://lab-pass@lab.invalid:443?type=tcp&security=tls&sni=lab.invalid#TR' },
      { name: 'xray: shadowsocks-aead', core: 'xray', raw: 'ss://' + Buffer.from('aes-128-gcm:lab-ss-password@lab.invalid:8388').toString('base64') + '#SS' },
      // sing-box validations
      { name: 'singbox: vless-tcp-tls', core: 'singbox', raw: `vless://${UUID}@lab.invalid:443?type=tcp&security=tls&sni=lab.invalid#T` },
      { name: 'singbox: vless-tcp-reality', core: 'singbox', raw: `vless://${UUID}@lab.invalid:443?type=tcp&security=reality&pbk=${pubKey}&sid=${shortId}&sni=lab.invalid&fp=chrome&flow=xtls-rprx-vision#R` },
      { name: 'singbox: vless-ws-tls', core: 'singbox', raw: `vless://${UUID}@lab.invalid:443?type=ws&security=tls&sni=lab.invalid&path=/ws&host=lab.invalid#WS` },
      { name: 'singbox: vless-grpc-tls', core: 'singbox', raw: `vless://${UUID}@lab.invalid:443?type=grpc&security=tls&sni=lab.invalid&serviceName=hngrpc#GR` },
      { name: 'singbox: vless-httpupgrade-tls', core: 'singbox', raw: `vless://${UUID}@lab.invalid:443?type=httpupgrade&security=tls&sni=lab.invalid&path=/hu&host=lab.invalid#HU` },
      { name: 'singbox: vmess-ws-tls', core: 'singbox', raw: 'vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: 'VM', add: 'lab.invalid', port: 443, id: UUID, aid: 0, scy: 'auto', net: 'ws', tls: 'tls', path: '/vm', host: 'lab.invalid' })).toString('base64') },
      { name: 'singbox: trojan-tcp-tls', core: 'singbox', raw: 'trojan://lab-pass@lab.invalid:443?type=tcp&security=tls&sni=lab.invalid#TR' },
      { name: 'singbox: shadowsocks-aead', core: 'singbox', raw: 'ss://' + Buffer.from('aes-128-gcm:lab-ss-password@lab.invalid:8388').toString('base64') + '#SS' },
      { name: 'singbox: hysteria2-obfs', core: 'singbox', raw: 'hysteria2://lab-hy-pass@lab.invalid:443?sni=lab.invalid&obfs=salamander&obfs-password=lab-obfs#HY2' },
      { name: 'singbox: tuic-v5', core: 'singbox', raw: `tuic://${UUID}:lab-tuic-pass@lab.invalid:8443?sni=lab.invalid&congestion_control=bbr&udp_relay_mode=native&alpn=h3#TUIC` },
      // Explicit unsupported negative checks (must be rejected cleanly by renderer)
      { name: 'reject: singbox-xhttp', core: 'reject-sb', raw: `vless://${UUID}@lab.invalid:443?type=xhttp&security=tls&sni=lab.invalid#X`, expectError: 'XHTTP_REQUIRES_XRAY' },
      { name: 'reject: singbox-pq-reality', core: 'reject-sb', raw: `vless://${UUID}@lab.invalid:443?type=tcp&security=reality&pbk=${pubKey}&pqv=abc&sni=lab.invalid#PQ`, expectError: 'PQ_REALITY_REQUIRES_XRAY' },
      { name: 'reject: xray-hysteria2', core: 'reject-xr', raw: 'hysteria2://lab-hy-pass@lab.invalid:443?sni=lab.invalid#HY2', expectError: 'UNSUPPORTED_XRAY_PROTOCOL' },
      { name: 'reject: insecure-tls', core: 'reject-xr', raw: `vless://${UUID}@lab.invalid:443?type=tcp&security=tls&allowInsecure=1#BAD`, expectError: 'INSECURE_TLS_REFUSED' },
    ];

    for (const row of matrix) {
      try {
        const node = one(row.raw);
        if (row.core.startsWith('reject-')) {
          let threw = null;
          try {
            if (row.core === 'reject-sb') renderSingboxOutbound(node);
            else renderXrayOutbound(node);
          } catch (err) {
            threw = err.message;
          }
          const ok = threw === row.expectError;
          if (!ok) failed++;
          results.push({ name: row.name, core: row.core, ok, exitCode: ok ? 0 : 1, error: ok ? null : `expected ${row.expectError}, got ${threw}` });
          continue;
        }
        const file = path.join(tmpDir, `${row.name.replace(/[^a-z0-9_-]/gi, '_')}.json`);
        const cfg = row.core === 'xray'
          ? wrapXrayClient(renderXrayOutbound(node, { tag: 'proxy', xrayFormat: 'flat' }))
          : wrapSingboxClient(renderSingboxOutbound(node, { tag: 'proxy' }));
        fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
        const res = row.core === 'xray'
          ? runCmd(XRAY_BIN, ['run', '-test', '-config', file])
          : runCmd(SINGBOX_BIN, ['check', '-c', file]);
        const ok = res.status === 0;
        if (!ok) failed++;
        results.push({
          name: row.name,
          core: row.core,
          ok,
          exitCode: res.status,
          error: ok ? null : (res.stderr || res.stdout).slice(-500),
        });
      } catch (err) {
        failed++;
        results.push({ name: row.name, core: row.core, ok: false, exitCode: -1, error: err.message });
      }
    }

    // WireGuard / WARP profile model validation check
    const wgKey = Buffer.alloc(32, 7).toString('base64');
    const wgPub = Buffer.alloc(32, 9).toString('base64');
    const wgCfg = `[Interface]\nPrivateKey = ${wgKey}\nAddress = 10.7.0.2/32\nDNS = 1.1.1.1\nMTU = 1280\n[Peer]\nPublicKey = ${wgPub}\nAllowedIPs = 0.0.0.0/0\nEndpoint = 198.51.100.10:2408\n`;
    const wgRes = parseWireGuardProfile(wgCfg, { name: 'WARP-Lab', isWarp: true });
    results.push({ name: 'model: warp-wireguard', core: 'adapter', ok: wgRes.ok, exitCode: wgRes.ok ? 0 : 1, error: wgRes.error || null });
    if (!wgRes.ok) failed++;

    const summary = {
      xrayVersion: xrayVer.stdout.split('\n')[0],
      singboxVersion: sbVer.stdout.split('\n')[0],
      total: results.length,
      passed: results.length - failed,
      failed,
      results,
    };
    console.log(JSON.stringify(summary, null, 2));
    if (failed > 0) process.exitCode = 1;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
