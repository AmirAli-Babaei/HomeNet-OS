'use strict';
const assert = require('node:assert');
const {parseSubscription} = require('./parse.cjs');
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
console.log('subscription parser tests: PASS (4 valid, 2 invalid, base64 ok, bad vmess rejected)');
