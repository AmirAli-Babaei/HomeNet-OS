// LAB_ONLY tests: HN-N2 WP01 (Canonical Profile Model + WG/WARP) & WP02 (Hardened Parser).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSubscription, dedupeNodes } = require('./parse.cjs');
const {
  deriveProfileId,
  createCanonicalProfile,
  toPublicProfile,
  parseWireGuardProfile,
} = require('./profile-model.cjs');

const UUID = '11111111-2222-3333-4444-555555555555';
const PBK = 'B'.repeat(43);
const WG_KEY = Buffer.alloc(32, 7).toString('base64');
const WG_PUB = Buffer.alloc(32, 9).toString('base64');

test('WP02: parses Unicode names, URL-safe Base64, IPv6 brackets, and rejects bad lines without crashing', () => {
  const vlessUnicode = `vless://${UUID}@[2001:db8::1]:443?type=xhttp&mode=packet-up&security=reality&pbk=${PBK}&sid=ab12&sni=cdn.example.com&custom=keepme#${encodeURIComponent('آلمان DE — سریع')}`;
  const vmessObj = { ps: 'US Edge', add: 'us.example.com', port: 443, id: UUID, net: 'ws', tls: 'tls', path: '/ws', host: 'ws.example.com' };
  const vmessUrlSafe = 'vmess://' + Buffer.from(JSON.stringify(vmessObj)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const ssSip = 'ss://' + Buffer.from('aes-256-gcm:secret').toString('base64') + '@ss.example.com:8388?plugin=obfs#SS-NL';
  const payload = [
    vlessUnicode,
    vmessUrlSafe,
    ssSip,
    'vless://bad-port@x.example.com:99999#BadPort',
    'vless://dup@x.example.com:443?sni=a&SNI=b#Dup',
    'ftp://nope.example.com',
    'garbage-line',
    vlessUnicode, // duplicate
  ].join('\n');

  const urlSafeSub = Buffer.from(payload, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const res = parseSubscription(urlSafeSub);
  assert.equal(res.valid.length, 4);
  assert.equal(res.invalid.length, 4);
  assert.equal(res.valid[0].host, '2001:db8::1');
  assert.equal(res.valid[0].name, 'آلمان DE — سریع');
  assert.equal(res.valid[1].host, 'us.example.com');
  assert.equal(res.valid[2].host, 'ss.example.com');
  assert.equal(dedupeNodes(res.valid).length, 3);
  assert.ok(res.invalid.some((x) => x.error === 'duplicate-query-param'));
  assert.ok(res.invalid.some((x) => x.error === 'unsupported-protocol'));
  assert.ok(res.invalid.some((x) => x.error === 'no-scheme'));
});

test('WP02: rejects oversized subscription and caps node count', () => {
  const huge = 'a'.repeat(3000);
  const res = parseSubscription(huge, { maxBytes: 1000 });
  assert.equal(res.error, 'OVERSIZED_INPUT');
  assert.equal(res.valid.length, 0);

  const many = Array.from({ length: 10 }, (_, i) => `trojan://p@n${i}.example.com:443#N${i}`).join('\n');
  const capped = parseSubscription(many, { maxNodes: 4 });
  assert.equal(capped.valid.length, 4);
  assert.equal(capped.truncated, true);
});

test('WP01: canonical profile model generates stable secret-free IDs and preserves unknown params', () => {
  const raw = `vless://${UUID}@de.example.com:443?type=xhttp&mode=packet-up&security=reality&pbk=${PBK}&sid=aa11&sni=cdn.example.com&customFlag=123#DE-Fast`;
  const node = parseSubscription(raw).valid[0];
  const p1 = createCanonicalProfile(node, { sourceId: 'sub-a' });
  const p2 = createCanonicalProfile(node, { sourceId: 'sub-a' });
  const p3 = createCanonicalProfile(node, { sourceId: 'sub-b' });

  assert.equal(p1.profileId, p2.profileId);
  assert.notEqual(p1.profileId, p3.profileId);
  assert.equal(p1.country, 'DE');
  assert.equal(p1.xhttp.mode, 'packet-up');
  assert.equal(p1.unknownParams.customflag, '123');
  assert.equal(p1.healthState, 'UNKNOWN');

  const pub = JSON.stringify(toPublicProfile(p1));
  for (const secret of [UUID, PBK, 'aa11', 'vless://']) {
    assert.equal(pub.includes(secret), false, `public profile leaked ${secret}`);
  }
  assert.equal(deriveProfileId('sub-a', node).startsWith('prf_'), true);
});

test('WP01 / Stretch #16: WireGuard & WARP adapter enforces hooks, full-tunnel, loopback, and key checks', () => {
  const validWg = `[Interface]\nPrivateKey = ${WG_KEY}\nAddress = 10.7.0.2/32, fd00::2/128\nDNS = 1.1.1.1\nMTU = 1280\n[Peer]\nPublicKey = ${WG_PUB}\nAllowedIPs = 0.0.0.0/0, ::/0\nEndpoint = 198.51.100.10:2408\nPersistentKeepalive = 25\n`;
  const ok = parseWireGuardProfile(validWg, { name: 'WARP-Lab', isWarp: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.profile.protocol, 'warp');
  assert.equal(ok.profile.ipv6, true);
  assert.equal(JSON.stringify(ok.profile).includes(WG_KEY), false);
  assert.equal(JSON.stringify(ok.profile).includes(WG_PUB), false);

  assert.deepEqual(parseWireGuardProfile(validWg + '\nPostUp = /bin/sh\n'), { ok: false, error: 'WG_HOOKS_REFUSED' });
  assert.deepEqual(parseWireGuardProfile(validWg.replace('0.0.0.0/0, ', '')), { ok: false, error: 'WG_FULL_TUNNEL_REQUIRED' });
  assert.deepEqual(parseWireGuardProfile(validWg.replace('10.7.0.2/32', '127.0.0.1/32')), { ok: false, error: 'INVALID_WG_ADDRESS' });
  assert.deepEqual(parseWireGuardProfile(validWg.replace(WG_KEY, 'short')), { ok: false, error: 'INVALID_KEY' });
});
