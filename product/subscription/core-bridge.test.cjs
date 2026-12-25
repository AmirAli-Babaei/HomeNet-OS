// LAB_ONLY tests: pure contract and Python hn_vpn.parse_vless cross-language check.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const {
  sanitizeProfileName,
  redactPayload,
  filterVlessNodes,
  buildProfileImportPayload,
  refreshAndSelect,
} = require('./core-bridge.cjs');
const { parseSubscription } = require('./parse.cjs');

const PBK = 'A'.repeat(43);
const UUID_A = '6f9619ff-8b86-4011-b42d-00c04fc964ff';
const UUID_B = '7a9619ff-8b86-4011-b42d-00c04fc96400';
const VLESS_A = `vless://${UUID_A}@slow.example.com:443?type=tcp&security=reality&pbk=${PBK}&sid=ab12&sni=example.com&flow=xtls-rprx-vision#سرور%E2%80%8Cآهسته`;
const VLESS_B = `vless://${UUID_B}@fast.example.com:443?type=tcp&security=reality&pbk=${PBK}&sid=cd34&sni=example.com&flow=xtls-rprx-vision#Fast%20Node`;
const TROJAN = 'trojan://supersecret@trojan.example.com:8443#Trojan';
const VMESS = 'vmess://' + Buffer.from(JSON.stringify({ ps: 'VMess', add: 'vmess.example.com', port: '443' })).toString('base64');
const SUB_TEXT = [TROJAN, VMESS, VLESS_A, VLESS_B, 'garbage'].join('\n');

test('sanitizeProfileName respects hn_config limits, strips unsafe chars, rejects secrets, and preserves surrogate pairs', () => {
  assert.equal(sanitizeProfileName('سرور\u200cتست', 1), 'سرور\u200cتست');
  assert.equal(sanitizeProfileName('a\nb\tc', 2), 'a b c');
  assert.equal(sanitizeProfileName('   \n  ', 3), 'sub-vless-3');
  assert.equal(sanitizeProfileName(null, 4), 'sub-vless-4');
  assert.equal(sanitizeProfileName('x'.repeat(20), 5), 'x'.repeat(20));
  assert.equal(sanitizeProfileName('germany-frankfurt-01-fast', 6), 'germany-frankfurt-01-fast');
  // AUDIT F2: secret-like names fall back to a safe placeholder.
  assert.equal(sanitizeProfileName(`node-${UUID_A}`, 7), 'sub-vless-7');
  assert.equal(sanitizeProfileName('vless://secret@host:443', 8), 'sub-vless-8');
  assert.equal(sanitizeProfileName('A'.repeat(24), 1), 'sub-vless-1');
  assert.equal(sanitizeProfileName('0123456789abcdef0123456789abcdef', 2), 'sub-vless-2');
  assert.equal(sanitizeProfileName('<script>alert(1)</script>', 3), 'scriptalert(1)/script');
  // Trailing ZWNJ trimmed and emoji surrogate pairs never split.
  assert.equal(sanitizeProfileName('سرور\u200c', 4), 'سرور');
  const emojis = '🚀'.repeat(45);
  const sliced = sanitizeProfileName(emojis, 5);
  assert.equal(Array.from(sliced).length, 40);
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(sliced), 'must not leave lone high surrogate');
});

test('redactPayload removes raw link and credentials', () => {
  assert.equal(redactPayload(null), null);
  const redacted = redactPayload({ id: 3, name: 'Fast Node', text: VLESS_B, dns: ['9.9.9.9'] });
  assert.deepEqual(redacted, { id: 3, name: 'Fast Node', dns: ['9.9.9.9'], redacted: true });
  const dumped = JSON.stringify(redacted);
  assert.ok(!dumped.includes(UUID_B) && !dumped.includes('vless://'));
});

test('filterVlessNodes keeps only valid VLESS entries', () => {
  const { valid } = parseSubscription(SUB_TEXT);
  const { vless, skippedNonVless } = filterVlessNodes(valid);
  assert.equal(vless.length, 2);
  assert.equal(skippedNonVless, 2);
});

test('buildProfileImportPayload rejects invalid tunnel id or DNS list', () => {
  const { valid } = parseSubscription(VLESS_B);
  const sel = { selected: { node: valid[0], probe: { latencyMs: 25, lossPct: 0 } } };
  for (const badId of [0, 9, '1', null, 1.5]) {
    assert.throws(() => buildProfileImportPayload(sel, { id: badId, dns: ['9.9.9.9'] }), { name: 'RangeError' });
  }
  for (const badDns of [[], ['not-an-ip'], ['2001:db8::1'], ['1.1.1.1', '1.1.1.2', '1.1.1.3', '1.1.1.4', '1.1.1.5'], '9.9.9.9']) {
    assert.throws(() => buildProfileImportPayload(sel, { id: 1, dns: badDns }), { name: 'TypeError' });
  }
});

test('refreshAndSelect picks fastest VLESS, hides credentials from summary, and keeps last-good on failure', async () => {
  const now = 1_000_000;
  const probeOnce = async (node) => ({ latencyMs: node.host === 'fast.example.com' ? 20 : 180 });
  const r1 = await refreshAndSelect(
    null,
    async () => SUB_TEXT,
    probeOnce,
    { id: 2, dns: ['9.9.9.9'], nowMs: now, samples: 2, concurrency: 2 },
  );
  // AUDIT F1: default return must NOT include raw state or selection lists.
  assert.deepEqual(Object.keys(r1).sort(), ['payload', 'summary']);
  assert.equal('state' in r1, false);
  assert.equal('selection' in r1, false);
  assert.equal(r1.summary.refreshReason, 'refreshed');
  assert.equal(r1.summary.vlessCount, 2);
  assert.equal(r1.summary.skippedNonVless, 2);
  assert.equal(r1.summary.invalidCount, 1);
  assert.equal(r1.summary.selectedName, 'Fast Node');
  assert.equal(r1.summary.selectedLatencyMs, 20);
  assert.equal(r1.payload.id, 2);
  assert.equal(r1.payload.text, VLESS_B);
  // Summary + redacted payload must never leak UUIDs, secrets, or raw links.
  const dumped = JSON.stringify({ summary: r1.summary, payload: redactPayload(r1.payload) });
  for (const secret of [UUID_A, UUID_B, 'supersecret', 'vless://', 'trojan://', 'vmess://']) {
    assert.ok(!dumped.includes(secret), `output leaked ${secret}`);
  }

  // Explicit opt-in exposes sensitiveState/sensitiveSelection for follow-up hysteresis.
  const rWithState = await refreshAndSelect(
    null,
    async () => SUB_TEXT,
    probeOnce,
    { id: 2, dns: ['9.9.9.9'], nowMs: now, samples: 2, concurrency: 2, includeSensitiveState: true },
  );
  assert.ok(rWithState.sensitiveState && rWithState.sensitiveSelection);
  assert.equal('state' in rWithState, false);

  // Hysteresis keeps current node when challenger is barely faster.
  const rHyst = await refreshAndSelect(
    rWithState.sensitiveState,
    async () => { throw new Error('offline'); },
    async (node) => ({ latencyMs: node.host === 'fast.example.com' ? 95 : 100 }),
    { id: 2, dns: ['9.9.9.9'], nowMs: now + 1000, force: true, samples: 1, currentRaw: VLESS_A, hysteresisMs: 20 },
  );
  assert.equal(rHyst.summary.refreshReason, 'fetch-failed-kept-last-good');
  assert.equal(rHyst.summary.selectionReason, 'hysteresis-keep-current');
  assert.equal(rHyst.payload.text, VLESS_A);
  assert.equal(rHyst.payload.name, 'سرور\u200cآهسته');
});

test('generated profile-import payload is accepted by Python hn_vpn.parse_vless and xray_config', async () => {
  const r = await refreshAndSelect(
    null,
    async () => VLESS_B,
    async () => ({ latencyMs: 15 }),
    { id: 1, dns: ['9.9.9.9'], nowMs: 1000, samples: 1 },
  );
  const coreDir = path.resolve(__dirname, '../gateway/core');
  const script = [
    'import json, sys',
    `sys.path.insert(0, ${JSON.stringify(coreDir)})`,
    'import hn_config, hn_vpn',
    'p = json.loads(sys.stdin.read())',
    'hn_config.name(p["name"], "INVALID_NAME")',
    'prof = hn_vpn.parse_vless(p["text"], p["name"], p["dns"])',
    'cfg = hn_vpn.xray_config(p["id"], prof, False)',
    'assert cfg["outbounds"][0]["protocol"] == "vless"',
    'print(json.dumps({"ok": True, "type": prof["type"], "transport": prof["transport"]}))',
  ].join('\n');
  const out = execFileSync('python3', ['-B', '-c', script], {
    input: JSON.stringify(r.payload),
    encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(out), { ok: true, type: 'vless', transport: 'raw' });
});
