// LAB_ONLY tests: unified offline subscription pipeline (parse -> dedupe -> userinfo ->
// engine-router -> geo-profile -> config-render -> core-bridge). Zero network/hardware.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildFullRoutingPlan } = require('./pipeline.cjs');

const UUID_1 = '6f9619ff-8b86-4011-b42d-00c04fc964ff';
const UUID_2 = '11111111-2222-3333-4444-555555555555';
const PBK = 'A'.repeat(43);
const SID = 'deadbeef01020304';
const HY_PASS = 'super-secret-hy2-password';
const TROJAN_PASS = 'super-secret-trojan-password';

const VLESS_XHTTP = `vless://${UUID_1}@xhttp.example.com:443?type=xhttp&security=reality&pbk=${PBK}&sid=${SID}&sni=cdn.example.com&path=/api#Iran%20XHTTP`;
const VLESS_TCP = `vless://${UUID_2}@tcp.example.com:443?type=tcp&security=reality&pbk=${PBK}&sid=${SID}&sni=cdn.example.com&flow=xtls-rprx-vision#Fast%20TCP`;
const VLESS_INSECURE = `vless://${UUID_1}@bad.example.com:443?type=tcp&security=tls&allowInsecure=1#Bad%20TLS`;
const TROJAN_TLS = `trojan://${TROJAN_PASS}@trojan.example.com:443?sni=trojan.example.com#Trojan%20Node`;
const HYSTERIA2 = `hysteria2://${HY_PASS}@hy2.example.com:8443?sni=hy2.example.com#QUIC%20Hy2`;

const MIXED_SUB = [
  VLESS_XHTTP,
  VLESS_XHTTP, // duplicate
  VLESS_TCP,
  VLESS_INSECURE,
  TROJAN_TLS,
  HYSTERIA2,
  'not-a-valid-line',
].join('\n');

test('chains full subscription pipeline with engine routing, dedupe, userinfo, and zero secret leaks', () => {
  const b64 = Buffer.from(MIXED_SUB, 'utf8').toString('base64');
  const probes = new Map([
    [VLESS_XHTTP, 180],
    [VLESS_TCP, 45],
    [HYSTERIA2, 60],
  ]);
  const res = buildFullRoutingPlan({
    text: b64,
    headers: 'upload=100; download=400; total=1000; expire=2000000000',
    prefer: 'singbox',
    nowMs: Date.UTC(2026, 11, 26, 0, 0, 0),
    probeResults: probes,
    importId: 2,
    dns: ['1.1.1.1', '9.9.9.9'],
  });

  assert.equal(res.ok, true);
  const s = res.summary;
  assert.equal(s.totalParsed, 7);
  assert.equal(s.validCount, 6);
  assert.equal(s.uniqueCount, 5);
  assert.equal(s.duplicateCount, 1);
  assert.equal(s.invalidCount, 1);
  assert.equal(s.acceptedCount, 4);
  assert.equal(s.rejectedCount, 1); // VLESS_INSECURE rejected by config-render
  assert.deepEqual(s.engineCounts, { xray: 2, singbox: 2 }); // XHTTP + REALITY TCP -> Xray; Trojan + Hy2 -> sing-box
  assert.equal(s.userinfo.remainingBytes, 500);
  assert.equal(s.geoProfileVersion, 'seed-0');

  // Fastest healthy VLESS node selected first for core-bridge import
  assert.equal(s.nodes[0].host, 'tcp.example.com');
  assert.equal(s.nodes[0].rttMs, 45);
  assert.equal(s.coreImport.id, 2);
  assert.equal(s.coreImport.name, 'Fast TCP');
  assert.equal(s.coreImport.redacted, true);
  assert.equal(res.coreImportPayload.text, VLESS_TCP);

  // Strict zero-secret-leak guarantee across the entire summary object
  const summaryJson = JSON.stringify(s);
  for (const secret of [UUID_1, UUID_2, PBK, SID, HY_PASS, TROJAN_PASS, 'vless://', 'trojan://', 'hysteria2://']) {
    assert.equal(summaryJson.includes(secret), false, `secret leaked in summary: ${secret}`);
  }

  // Deterministic JSON output for both engines
  const xr = JSON.parse(res.configs.xrayJson);
  const sb = JSON.parse(res.configs.singboxJson);
  assert.equal(xr.outbounds.length, 2);
  assert.equal(sb.outbounds.length, 2);
  assert.equal(xr.outbounds.some((o) => o.streamSettings.network === 'xhttp'), true);
  assert.equal(sb.outbounds.some((o) => o.type === 'hysteria2'), true);
});

test('fails closed on empty subscription and invalid geo profile', () => {
  assert.deepEqual(buildFullRoutingPlan({ text: '   ' }), { ok: false, error: 'EMPTY_SUBSCRIPTION' });
  const badGeo = buildFullRoutingPlan({ text: VLESS_TCP, geoProfile: { version: 'bad', categories: {} } });
  assert.equal(badGeo.ok, false);
  assert.match(badGeo.error, /MISSING_CATEGORY/);
});
