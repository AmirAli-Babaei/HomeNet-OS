// LAB_ONLY tests: Backlog B3 deterministic Xray/sing-box outbound renderer + golden snapshots.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSubscription } = require('./parse.cjs');
const {
  renderXrayOutbound,
  renderSingboxOutbound,
  canonicalJson,
  redactOutbound,
} = require('./config-render.cjs');

const UUID = '6f9619ff-8b86-4011-b42d-00c04fc964ff';
const PBK = 'A'.repeat(43);
const VLESS_REALITY = `vless://${UUID}@r.example.com:443?type=tcp&security=reality&pbk=${PBK}&sid=ab12&sni=sni.example.com&flow=xtls-rprx-vision#R`;
const VLESS_XHTTP = `vless://${UUID}@x.example.com:443?type=xhttp&security=reality&pbk=${PBK}&sid=cd34&sni=sni.example.com&path=/api/v1&host=cdn.example.com#X`;
const VLESS_INSECURE = `vless://${UUID}@r.example.com:443?type=tcp&security=tls&allowInsecure=1#Bad`;
const VLESS_PLAIN = `vless://${UUID}@r.example.com:443?type=tcp&security=none#Plain`;
const VLESS_DUP = `vless://${UUID}@r.example.com:443?type=tcp&security=tls&sni=a.example&SNI=b.example#Dup`;
const HY2 = 'hysteria2://supersecret@h.example.com:443/?sni=h.example.com#HY2';
const TUIC = `tuic://${UUID}:supersecret@t.example.com:8443/?congestion_control=bbr&sni=t.example.com#TUIC`;

const parseOne = (raw) => parseSubscription(raw).nodes[0];

test('Xray VLESS REALITY and XHTTP render deterministically (golden JSON)', () => {
  const r1 = canonicalJson(renderXrayOutbound(parseOne(VLESS_REALITY)));
  const r2 = canonicalJson(renderXrayOutbound(parseOne(VLESS_REALITY)));
  assert.equal(r1, r2, 'output must be byte-for-byte stable');
  assert.deepEqual(JSON.parse(r1), {
    protocol: 'vless',
    settings: {
      vnext: [{
        address: 'r.example.com',
        port: 443,
        users: [{ encryption: 'none', flow: 'xtls-rprx-vision', id: UUID }],
      }],
    },
    streamSettings: {
      network: 'raw',
      realitySettings: {
        fingerprint: 'chrome',
        publicKey: PBK,
        serverName: 'sni.example.com',
        shortId: 'ab12',
        spiderX: '/',
      },
      security: 'reality',
    },
    tag: 'proxy',
  });

  const xhttp = renderXrayOutbound(parseOne(VLESS_XHTTP));
  assert.equal(xhttp.streamSettings.network, 'xhttp');
  assert.deepEqual(xhttp.streamSettings.xhttpSettings, {
    mode: 'auto',
    path: '/api/v1',
    host: 'cdn.example.com',
  });
});

test('sing-box renders VLESS, Hysteria2, TUIC deterministically and refuses XHTTP', () => {
  const hy2 = renderSingboxOutbound(parseOne(HY2));
  assert.deepEqual(hy2, {
    password: 'supersecret',
    server: 'h.example.com',
    server_port: 443,
    tag: 'proxy',
    tls: { enabled: true, server_name: 'h.example.com' },
    type: 'hysteria2',
  });

  const tuic = renderSingboxOutbound(parseOne(TUIC));
  assert.equal(tuic.type, 'tuic');
  assert.equal(tuic.congestion_control, 'bbr');
  assert.equal(tuic.uuid, UUID);

  const vl = renderSingboxOutbound(parseOne(VLESS_REALITY));
  assert.equal(vl.type, 'vless');
  assert.equal(vl.tls.reality.enabled, true);

  assert.throws(() => renderSingboxOutbound(parseOne(VLESS_XHTTP)), /XHTTP_REQUIRES_XRAY/);
});

test('strictly refuses insecure, unencrypted, and duplicate query parameters without leaking secrets', () => {
  for (const [raw, code] of [
    [VLESS_INSECURE, /INSECURE_TLS_REFUSED/],
    [VLESS_PLAIN, /ENCRYPTION_REQUIRED/],
    [VLESS_DUP, /DUPLICATE_QUERY_PARAM/],
  ]) {
    assert.throws(() => renderXrayOutbound(parseOne(raw)), (e) => code.test(e.message) && !e.message.includes(UUID));
  }
  const redacted = JSON.stringify(redactOutbound(renderSingboxOutbound(parseOne(TUIC))));
  for (const secret of [UUID, 'supersecret']) {
    assert.ok(!redacted.includes(secret), `redacted output leaked ${secret}`);
  }
  assert.ok(redacted.includes('[REDACTED]'));
});
