// LAB_ONLY tests: pure B2 capability router and B7 version-aware REALITY matrix.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSubscription } = require('./parse.cjs');
const {
  parseVersion,
  probeCapabilitiesFromVersions,
  extractNodeFeatures,
  routeNodeToEngine,
} = require('./engine-router.cjs');

const UUID = '6f9619ff-8b86-4011-b42d-00c04fc964ff';
const PBK = 'A'.repeat(43);
const VLESS_XHTTP = `vless://${UUID}@x.example.com:443?type=xhttp&security=reality&pbk=${PBK}&sni=example.com#XHTTP`;
const VLESS_REALITY = `vless://${UUID}@r.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=example.com&flow=xtls-rprx-vision#Reality`;
const VLESS_PQ = `vless://${UUID}@pq.example.com:443?type=tcp&security=reality&pbk=${PBK}&pqv=abc&sni=example.com#PQ`;
const HY2 = 'hysteria2://supersecret@h.example.com:443/?sni=example.com#HY2';
const TUIC = `tuic://${UUID}:supersecret@t.example.com:8443/?congestion_control=bbr#TUIC`;
const TROJAN = 'trojan://supersecret@tr.example.com:443#Trojan';
const VMESS_WS = 'vmess://' + Buffer.from(JSON.stringify({ ps: 'VWS', add: 'v.example.com', port: '443', net: 'ws', tls: 'tls' })).toString('base64');

const parseOne = (raw) => parseSubscription(raw).nodes[0];

test('parseVersion and probeCapabilitiesFromVersions fail closed on unknown outputs', () => {
  assert.equal(parseVersion('unknown output'), null);
  assert.deepEqual(parseVersion('Xray 25.3.6 (Xray, Penetrates Everything.)'), { major: 25, minor: 3, patch: 6, raw: '25.3.6' });

  const empty = probeCapabilitiesFromVersions({});
  assert.equal(empty.xray.present, false);
  assert.equal(empty.singbox.present, false);

  const oldPair = probeCapabilitiesFromVersions({
    xrayText: 'Xray 24.9.30',
    singboxText: 'sing-box version 1.11.4',
  });
  assert.equal(oldPair.xray.transports.includes('xhttp'), false);
  assert.equal(oldPair.singbox.realityMlKemSafe, false);
  assert.equal(oldPair.singbox.protocols.includes('hysteria2'), true);

  const newPair = probeCapabilitiesFromVersions({
    xrayText: 'Xray 25.3.6',
    singboxText: 'sing-box version 1.13.1',
  });
  assert.equal(newPair.xray.transports.includes('xhttp'), true);
  assert.equal(newPair.xray.realityPq, true);
  assert.equal(newPair.singbox.realityMlKemSafe, true);
});

test('B2 routing: XHTTP only Xray, Hysteria2/TUIC only sing-box, never leak secrets', () => {
  const caps = probeCapabilitiesFromVersions({
    xrayText: 'Xray 25.3.6',
    singboxText: 'sing-box version 1.11.4',
  });
  const xhttp = routeNodeToEngine(parseOne(VLESS_XHTTP), caps, { prefer: 'singbox' });
  assert.deepEqual(xhttp, { protocol: 'vless', transport: 'xhttp', security: 'reality', accepted: true, engine: 'xray', reason: 'xhttp-requires-xray' });

  const hy2 = routeNodeToEngine(parseOne(HY2), caps, { prefer: 'xray' });
  assert.deepEqual(hy2, { protocol: 'hysteria2', transport: 'quic', security: 'tls', accepted: true, engine: 'singbox', reason: 'quic-protocol-requires-singbox' });

  const tuic = routeNodeToEngine(parseOne(TUIC), caps, { prefer: 'xray' });
  assert.equal(tuic.accepted, true);
  assert.equal(tuic.engine, 'singbox');

  // Missing required engine refuses instead of guessing.
  const onlySb = probeCapabilitiesFromVersions({ singboxText: 'sing-box version 1.13.0' });
  assert.equal(routeNodeToEngine(parseOne(VLESS_XHTTP), onlySb).accepted, false);
  const onlyXr = probeCapabilitiesFromVersions({ xrayText: 'Xray 25.3.6' });
  assert.equal(routeNodeToEngine(parseOne(HY2), onlyXr).accepted, false);

  const dumped = JSON.stringify([xhttp, hy2, tuic, extractNodeFeatures(parseOne(VLESS_REALITY))]);
  for (const secret of [UUID, 'supersecret', PBK, 'vless://', 'hysteria2://', 'tuic://']) {
    assert.ok(!dumped.includes(secret), `routing output leaked ${secret}`);
  }
});

test('B7 REALITY matrix: unsafe or PQ REALITY falls back to Xray, verified sing-box allowed', () => {
  const unsafeSb = probeCapabilitiesFromVersions({
    xrayText: 'Xray 25.3.6',
    singboxText: 'sing-box version 1.11.9',
  });
  assert.deepEqual(
    routeNodeToEngine(parseOne(VLESS_REALITY), unsafeSb, { prefer: 'singbox' }),
    { protocol: 'vless', transport: 'tcp', security: 'reality', accepted: true, engine: 'xray', reason: 'reality-mlkem-fallback-xray' },
  );

  const safeSb = probeCapabilitiesFromVersions({
    xrayText: 'Xray 25.3.6',
    singboxText: 'sing-box version 1.13.0',
  });
  assert.deepEqual(
    routeNodeToEngine(parseOne(VLESS_REALITY), safeSb, { prefer: 'singbox' }),
    { protocol: 'vless', transport: 'tcp', security: 'reality', accepted: true, engine: 'singbox', reason: 'reality-singbox-verified-safe' },
  );

  // PQ hint (pqv) always falls back to PQ-capable Xray, never sing-box.
  assert.deepEqual(
    routeNodeToEngine(parseOne(VLESS_PQ), safeSb, { prefer: 'singbox' }),
    { protocol: 'vless', transport: 'tcp', security: 'reality', accepted: true, engine: 'xray', reason: 'reality-pq-fallback-xray' },
  );

  // Old Xray without PQ support + safe sing-box must refuse PQ REALITY (fail-closed).
  const oldXr = probeCapabilitiesFromVersions({
    xrayText: 'Xray 24.11.5',
    singboxText: 'sing-box version 1.13.0',
  });
  assert.equal(routeNodeToEngine(parseOne(VLESS_PQ), oldXr, { prefer: 'singbox' }).accepted, false);
});

test('standard protocols respect preference when supported by both engines', () => {
  const caps = probeCapabilitiesFromVersions({
    xrayText: 'Xray 25.3.6',
    singboxText: 'sing-box version 1.12.0',
  });
  assert.equal(routeNodeToEngine(parseOne(TROJAN), caps, { prefer: 'singbox' }).engine, 'singbox');
  assert.equal(routeNodeToEngine(parseOne(TROJAN), caps, { prefer: 'xray' }).engine, 'xray');
  assert.equal(routeNodeToEngine(parseOne(VMESS_WS), caps, { prefer: 'singbox' }).engine, 'singbox');
  assert.equal(routeNodeToEngine(parseOne('garbage'), caps).accepted, false);
});
