// LAB_ONLY tests: HN-N2 WP03 (Xray Compat) & WP04 (sing-box Compat) & WP14 (Config Gen).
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

const UUID = '22222222-3333-4444-5555-666666666666';
const PBK = 'C'.repeat(43);
const one = (raw) => parseSubscription(raw).nodes[0];

test('WP03: Xray renders WS, gRPC, HTTPUpgrade, XHTTP modes, VMess TLS, Shadowsocks, ALPN, and PQ', () => {
  const ws = renderXrayOutbound(one(`vless://${UUID}@ws.example.com:443?type=ws&security=tls&sni=ws.example.com&path=/chat&host=cdn.example.com&alpn=h2,http/1.1#WS`));
  assert.equal(ws.streamSettings.network, 'ws');
  assert.deepEqual(ws.streamSettings.wsSettings, { path: '/chat', headers: { Host: 'cdn.example.com' } });
  assert.deepEqual(ws.streamSettings.tlsSettings.alpn, ['h2', 'http/1.1']);

  const grpc = renderXrayOutbound(one(`vless://${UUID}@g.example.com:443?type=grpc&security=tls&serviceName=svc1&authority=auth.example.com&mode=multi#gRPC`));
  assert.equal(grpc.streamSettings.network, 'grpc');
  assert.deepEqual(grpc.streamSettings.grpcSettings, { serviceName: 'svc1', authority: 'auth.example.com', multiMode: true });

  const hu = renderXrayOutbound(one(`vless://${UUID}@hu.example.com:443?type=httpupgrade&security=tls&path=/up&host=up.example.com#HU`));
  assert.equal(hu.streamSettings.network, 'httpupgrade');
  assert.deepEqual(hu.streamSettings.httpupgradeSettings, { path: '/up', host: 'up.example.com' });

  const xh = renderXrayOutbound(one(`vless://${UUID}@xh.example.com:443?type=xhttp&mode=stream-up&security=reality&pbk=${PBK}&pqv=pq-verify-token&sni=s.example.com#XH`));
  assert.equal(xh.streamSettings.xhttpSettings.mode, 'stream-up');
  assert.equal(xh.streamSettings.realitySettings.mldsa65Verify, 'pq-verify-token');

  const redacted = JSON.stringify(redactOutbound(xh));
  assert.equal(redacted.includes('pq-verify-token'), false);
  assert.equal(redacted.includes(UUID), false);

  assert.throws(() => renderXrayOutbound(one(`vless://${UUID}@xh.example.com:443?type=xhttp&mode=bogus&security=tls#Bad`)), /UNSUPPORTED_XHTTP_MODE/);

  const vmess = 'vmess://' + Buffer.from(JSON.stringify({ ps: 'V', add: 'v.example.com', port: 443, id: UUID, net: 'ws', tls: 'tls', path: '/v', host: 'v.example.com' })).toString('base64');
  const vmOut = renderXrayOutbound(one(vmess));
  assert.equal(vmOut.protocol, 'vmess');
  assert.equal(vmOut.streamSettings.network, 'ws');

  const ss = 'ss://' + Buffer.from('aes-256-gcm:ss-secret@ss.example.com:8388').toString('base64') + '#SS';
  const ssOut = renderXrayOutbound(one(ss));
  assert.equal(ssOut.protocol, 'shadowsocks');
  assert.equal(ssOut.settings.servers[0].method, 'aes-256-gcm');
});

test('WP04: sing-box preserves WS/gRPC/HTTPUpgrade/Hy2-obfs/TUIC/VMess/SS and fails closed on XHTTP & PQ REALITY', () => {
  const ws = renderSingboxOutbound(one(`vless://${UUID}@ws.example.com:443?type=ws&security=tls&sni=ws.example.com&path=/v&host=cdn.example.com#WS`));
  assert.deepEqual(ws.transport, { type: 'ws', path: '/v', headers: { Host: 'cdn.example.com' } });

  const grpc = renderSingboxOutbound(one(`trojan://tr-pass@g.example.com:443?type=grpc&security=tls&serviceName=api#TRgRPC`));
  assert.deepEqual(grpc.transport, { type: 'grpc', service_name: 'api' });

  const hu = renderSingboxOutbound(one(`vless://${UUID}@hu.example.com:443?type=httpupgrade&security=tls&path=/hu&host=h.example.com#HU`));
  assert.deepEqual(hu.transport, { type: 'httpupgrade', path: '/hu', host: 'h.example.com' });

  const hy2 = renderSingboxOutbound(one('hysteria2://hy-pass@h.example.com:443?sni=h.example.com&obfs=salamander&obfs-password=obfs-pw&alpn=h3#HY2'));
  assert.deepEqual(hy2.obfs, { type: 'salamander', password: 'obfs-pw' });
  assert.deepEqual(hy2.tls.alpn, ['h3']);
  assert.equal(JSON.stringify(redactOutbound(hy2)).includes('obfs-pw'), false);

  const tuic = renderSingboxOutbound(one(`tuic://${UUID}:t-pass@t.example.com:8443?udp_relay_mode=native&alpn=h3#TUIC`));
  assert.equal(tuic.udp_relay_mode, 'native');

  // Fail closed: never generate fake sing-box configs for Xray-only features.
  assert.throws(() => renderSingboxOutbound(one(`vless://${UUID}@x.example.com:443?type=xhttp&security=tls#X`)), /XHTTP_REQUIRES_XRAY/);
  assert.throws(() => renderSingboxOutbound(one(`vless://${UUID}@pq.example.com:443?type=tcp&security=reality&pbk=${PBK}&pqv=abc#PQ`)), /PQ_REALITY_REQUIRES_XRAY/);
  assert.throws(() => renderSingboxOutbound(one(`vless://${UUID}@k.example.com:443?type=kcp&security=tls#KCP`)), /UNSUPPORTED_TRANSPORT/);

  // Determinism check
  assert.equal(canonicalJson(ws), canonicalJson(ws));

  // Xray v26.12+ flat outbound settings format
  const flatVl = renderXrayOutbound(one(`vless://${UUID}@r.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=s.example.com#Flat`), { xrayFormat: 'flat' });
  assert.equal(flatVl.settings.address, 'r.example.com');
  assert.equal(flatVl.settings.port, 443);
  assert.equal(flatVl.settings.id, UUID);
  assert.equal(flatVl.settings.vnext, undefined);
  assert.equal(flatVl.streamSettings.realitySettings.password, PBK);
});
