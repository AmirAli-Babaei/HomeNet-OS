'use strict';
const assert = require('node:assert');
const {parseSubscription, dedupeNodes} = require('./parse.cjs');
const vmess = 'vmess://' + Buffer.from(JSON.stringify({ps:'Node A',add:'a.example.com',port:'443'})).toString('base64');
const lines = [
  'vless://00000000-0000-0000-0000-000000000000@b.example.com:443?security=reality#Reality%20Node',
  vmess,
  'trojan://pass@c.example.com:8443#TrojanNode',
  'hysteria2://pass@d.example.com:443#Hy2',
  'not-a-link',
  'ftp://x.example.com/file',
].join('\n');
let r = parseSubscription(lines);
assert.equal(r.valid.length, 4);
assert.equal(r.invalid.length, 2);
assert.equal(r.valid[0].name, 'Reality Node');
assert.equal(r.valid[1].host, 'a.example.com');
r = parseSubscription(Buffer.from(lines).toString('base64'));
assert.equal(r.valid.length, 4, 'base64 subscription');
// Invalid vmess endpoints (bad port / whitespace host) must be rejected.
for (const bad of [
  {ps:'neg', add:'a.example.com', port:-1},
  {ps:'high', add:'a.example.com', port:99999},
  {ps:'zero', add:'a.example.com', port:0},
  {ps:'nan', add:'a.example.com', port:'abc'},
  {ps:'ws', add:'a.example.com bad', port:443},
]) {
  const line = 'vmess://' + Buffer.from(JSON.stringify(bad)).toString('base64');
  assert.equal(parseSubscription(line).valid.length, 0, bad.ps);
}
// Backlog B6: Shadowsocks (SIP002 & legacy), Trojan, Hysteria2, TUIC & dedupeNodes.
const ssSip002 = 'ss://' + Buffer.from('aes-128-gcm:pass').toString('base64') + '@ss1.example.com:8388#SS1';
const ssLegacy = 'ss://' + Buffer.from('chacha20-ietf-poly1305:secret@ss2.example.com:8443').toString('base64') + '#SS2';
const tuicOk = 'tuic://00000000-0000-0000-0000-000000000000:pw@tuic.example.com:443#TUIC';
const multi = [ssSip002, ssLegacy, tuicOk, ssSip002].join('\n');
const mr = parseSubscription(multi);
assert.equal(mr.valid.length, 4);
assert.equal(mr.valid[0].host, 'ss1.example.com');
assert.equal(mr.valid[1].host, 'ss2.example.com');
assert.equal(mr.valid[1].port, 8443);
assert.equal(mr.valid[2].protocol, 'tuic');
assert.equal(dedupeNodes(mr.valid).length, 3);
// Missing credentials rejected on trojan/hysteria2/tuic/legacy-ss.
for (const bad of [
  'trojan://no-pass.example.com:443#bad',
  'hysteria2://no-pass.example.com:443#bad',
  'tuic://only-uuid@tuic.example.com:443#bad',
  'ss://' + Buffer.from('missingcolon@ss.example.com:8388').toString('base64') + '#bad',
  'ss://' + Buffer.from('aes-128-gcm:pass@ss.example.com:99999').toString('base64') + '#bad',
]) {
  assert.equal(parseSubscription(bad).valid.length, 0, bad);
}
console.log('subscription parser tests: PASS (4 valid, 2 invalid, base64 ok, bad vmess/ss/trojan/hy2/tuic rejected, dedupe ok)');
