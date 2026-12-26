'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const coreDir = path.resolve(__dirname, '..');
const panelPath = path.join(coreDir, 'panel.js');
const panelSrc = fs.readFileSync(panelPath, 'utf8');

function extractPanelErrorCodes() {
  const m = panelSrc.match(/const errors=\{([^}]+)\}/);
  assert.ok(m, 'panel.js must define errors map');
  const codes = new Set();
  for (const hit of m[1].matchAll(/([A-Z][A-Z0-9_]+):'([^']*)'/g)) {
    assert.ok(hit[2].trim().length > 0, `empty translation for ${hit[1]}`);
    codes.add(hit[1]);
  }
  return codes;
}

function extractCodesFromSource(file, pattern) {
  const text = fs.readFileSync(path.join(coreDir, file), 'utf8');
  return [...new Set([...text.matchAll(pattern)].map((m) => m[1]))];
}

test('panel.js parses as valid JavaScript', () => {
  assert.doesNotThrow(() => new vm.Script(panelSrc, { filename: 'panel.js' }));
});

test('panel.js never passes value attribute to textarea via h()', () => {
  const bad = [...panelSrc.matchAll(/h\('textarea'\s*,\s*\{([^}]*)\}/g)]
    .filter((m) => /\bvalue\s*:/.test(m[1]));
  assert.equal(bad.length, 0, 'textarea initial text must be passed as child node, not value attribute');
});

test('panel.js keeps strict CSP and DOM XSS hygiene', () => {
  assert.doesNotMatch(panelSrc, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval)\b/);
  assert.doesNotMatch(panelSrc, /\bnew\s+Function\b/);
  assert.doesNotMatch(panelSrc, /https?:\/\//i);
});

test('panel.js translates all user-reachable backend and host error codes', () => {
  const uiCodes = extractPanelErrorCodes();
  const hostOnlyBootErrors = new Set(['GUEST_EXITED', 'GUEST_NOT_READY']);
  const expected = new Set([
    ...extractCodesFromSource('core-host.cjs', /(?:error:'|Error\(')([A-Z][A-Z0-9_]{2,})'/g)
      .filter((c) => !hostOnlyBootErrors.has(c)),
    ...extractCodesFromSource('hn_vpn.py', /(?:need\([^,]+,\s*|ValueError\()'([A-Z][A-Z0-9_]{2,})'/g),
    ...extractCodesFromSource('hn_service.py', /(?:ValueError\(|'error':\s*)'([A-Z][A-Z0-9_]{2,})'/g),
    ...extractCodesFromSource('hn_core.py', /(?:need\([^,]+,\s*|ValueError\()'([A-Z][A-Z0-9_]{2,})'/g),
    ...extractCodesFromSource('hn_config.py', /(?:need\([^,]+,\s*|ValueError\()'([A-Z][A-Z0-9_]{2,})'/g),
  ]);
  const missing = [...expected].filter((c) => !uiCodes.has(c)).sort();
  assert.deepEqual(missing, [], `missing Persian translations in panel.js: ${missing.join(', ')}`);
});

// --- HN-N3 usability B: device policy + diagnostics (usability-view.js) ---
// Kept in this CI-wired file; a new *.test.cjs would need a workflow edit.
const u = require('../usability-view.js');
test('panel wiring: usability asset served, loaded before panel.js, honest usage', () => {
  const html = fs.readFileSync(path.join(coreDir, 'panel.html'), 'utf8');
  assert.ok(html.indexOf('/usability-view.js') > -1
    && html.indexOf('/usability-view.js') < html.indexOf('/panel.js'));
  const host = fs.readFileSync(path.join(coreDir, 'core-host.cjs'), 'utf8');
  assert.match(host, /'\/usability-view\.js':\['usability-view\.js'/);
  for (const needle of ['effectiveDevicePolicy', 'expandGroupRule', 'diagnosticsSummary', 'unknownGuestPolicy']) {
    assert.ok(panelSrc.includes(needle), needle);
  }
  assert.doesNotMatch(panelSrc, /\?\?\[0,0\]/); // missing usage is UNKNOWN, never 0
});


const cfg = () => ({
  schema: 2,
  wan: { mode: 'failover', weights: [2, 1, 1], enabled: [true, true, true], order: [1, 2, 3] },
  groups: [{ id: 1, name: 'kids', downKbit: 5000, upKbit: 0, dailyBytes: 1000, monthlyBytes: 0 }],
  devices: [
    { id: 1, name: 'tv', ipv4: '10.200.0.10', ipv6: null, group: 1, hours: [0, 24], blocked: false, downKbit: 20000, upKbit: 1000, dailyBytes: 0, monthlyBytes: 5000 },
    { id: 2, name: 'guest-phone', ipv4: '10.200.1.10', ipv6: null, group: null, hours: [8, 22], blocked: false, downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0 },
  ],
  unknownDevices: 'block',
  rules: [{ device: 1, action: 'vpn', wan: null, tunnels: [2, 3], protocol: null, port: null }],
  vpn: { tunnels: [{ id: 2, enabled: true, bond: false }, { id: 3, enabled: true, bond: false }] },
  firewall: { blocks: [], forwards: [] },
  dns: { upstreams: ['198.18.9.53'], blocked: [], enforce: true },
  time: { utcOffsetMinutes: 210 },
});
const usage = { today: { d1: [100, 900], g1: [200, 800], d2: [0, 0] }, thisMonth: { d1: [0, 6000], g1: [0, 900] } };

test('effective limits: tighter of device/group, source + shared labelled', () => {
  const p = u.effectiveDevicePolicy(cfg(), 1, { aliveWans: [1], upTunnels: [3], hour: 12, usage });
  assert.equal(p.ok, true);
  assert.deepEqual([p.limits.downKbit.value, p.limits.downKbit.source, p.limits.downKbit.shared], [5000, 'group', true]);
  assert.deepEqual([p.limits.upKbit.value, p.limits.upKbit.source], [1000, 'device']);
  assert.equal(p.limits.dailyBytes.value, 1000); // group shared quota
  assert.equal(p.limits.monthlyBytes.value, 5000);
  assert.equal(p.groupRoute, 'UNAVAILABLE');
});

test('active policy + reason: vpn live, vpn fail-closed, unknown runtime', () => {
  const live = u.effectiveDevicePolicy(cfg(), 1, { aliveWans: [1], upTunnels: [3], hour: 12, usage: { today: { d1: [0, 0], g1: [0, 0] }, thisMonth: { d1: [0, 0] } } });
  assert.equal(live.active.state, 'vpn'); assert.equal(live.active.tunnel, 3);
  const down = u.effectiveDevicePolicy(cfg(), 1, { aliveWans: [1], upTunnels: [], hour: 12, usage });
  // quota also exceeded in fixture; blocked/schedule/quota precede route
  assert.equal(down.active.state, 'quota-exceeded');
  const c = cfg(); c.devices[0].monthlyBytes = 0; c.groups[0].dailyBytes = 0;
  const fc = u.effectiveDevicePolicy(c, 1, { aliveWans: [1], upTunnels: [], hour: 12, usage });
  assert.equal(fc.active.state, 'vpn-down-fail-closed');
  assert.match(fc.active.reasonFa, /Fail-Closed/);
  const unk = u.effectiveDevicePolicy(c, 1, {});
  assert.equal(unk.active.state, 'UNKNOWN');
  assert.equal(unk.runtimeKnown.upTunnels, false);
});

test('blocked, outside-hours (incl overnight), forced-wan-down, default', () => {
  const c = cfg(); c.rules = [];
  c.devices[1].blocked = true;
  assert.equal(u.effectiveDevicePolicy(c, 2, { hour: 12 }).active.state, 'blocked');
  c.devices[1].blocked = false;
  assert.equal(u.effectiveDevicePolicy(c, 2, { hour: 23, aliveWans: [1] }).active.state, 'outside-hours');
  c.devices[1].hours = [22, 6];
  assert.equal(u.effectiveDevicePolicy(c, 2, { hour: 23, aliveWans: [1] }).active.state, 'default-wan');
  assert.equal(u.effectiveDevicePolicy(c, 2, { hour: 12, aliveWans: [1] }).active.state, 'outside-hours');
  c.devices[1].hours = [0, 24];
  c.rules = [{ device: null, action: 'forced', wan: 2, tunnels: [], protocol: null, port: null }];
  const f = u.effectiveDevicePolicy(c, 2, { hour: 12, aliveWans: [1] });
  assert.equal(f.active.state, 'forced-wan-down'); assert.equal(f.active.source, 'global-rule');
  // device rule beats global rule (ordered_rules)
  c.rules.push({ device: 2, action: 'preferred', wan: 1, tunnels: [], protocol: null, port: null });
  assert.equal(u.effectiveDevicePolicy(c, 2, { hour: 12, aliveWans: [1] }).active.state, 'preferred-wan');
  assert.equal(u.effectiveDevicePolicy(c, 99, {}).error, 'DEVICE_NOT_FOUND');
});

test('usage: daily/monthly device+group, missing is UNAVAILABLE never 0', () => {
  const v = u.usageView(cfg(), usage);
  assert.equal(v.devices[0].daily.state, 'unlimited');
  assert.equal(v.devices[0].monthly.state, 'exceeded');
  assert.equal(v.groups[0].daily.state, 'exceeded'); // shared counter g1
  assert.equal(v.devices[1].thisMonth, null);
  assert.equal(v.devices[1].monthly.state, 'UNAVAILABLE');
  const none = u.usageView(cfg(), null);
  assert.equal(none.source, 'UNAVAILABLE');
  assert.equal(none.devices[0].today, null);
  const p = u.effectiveDevicePolicy(cfg(), 2, { hour: 12, aliveWans: [1] });
  assert.equal(p.zone, 'guest');
});

test('unknown/guest honest: guest policy UNAVAILABLE', () => {
  const g = u.unknownGuestPolicy(cfg());
  assert.equal(g.unknownDevices, 'block');
  assert.equal(g.guestPolicy, 'UNAVAILABLE');
  assert.equal(u.unknownGuestPolicy({}).unknownDevices, 'UNKNOWN');
});

test('expandGroupRule: per-member rules, skips existing, cap, invalid', () => {
  const c = cfg();
  c.devices.push({ id: 3, name: 'tablet', ipv4: '10.200.0.11', ipv6: null, group: 1, hours: [0, 24], blocked: false, downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0 });
  const r = u.expandGroupRule(c, 1, { action: 'preferred', wan: 2 });
  assert.equal(r.ok, true); assert.equal(r.groupRoute, 'UNAVAILABLE');
  assert.deepEqual(r.rules.map((x) => x.device), [3]); // device 1 already has whole-traffic rule
  assert.deepEqual(r.skipped, [1]);
  assert.equal(u.expandGroupRule(c, 9, { action: 'preferred', wan: 2 }).error, 'UNKNOWN_GROUP');
  assert.equal(u.expandGroupRule(c, 1, { action: 'vpn', tunnels: [] }).error, 'INVALID_RULE');
  const big = cfg(); big.rules = Array.from({ length: 100 }, () => ({ device: null, action: 'preferred', wan: 1, tunnels: [], protocol: 1, port: 80 }));
  assert.equal(u.expandGroupRule(big, 1, { action: 'preferred', wan: 2 }).error, 'RULE_LIMIT');
});

test('diagnostics: categories config/runtime/network/prereq + cause/action', () => {
  const cases = [
    [{ category: 'config', message: 'CONFIG_COMMITTED' }, 'config'],
    [{ event: 'CONFIG_ROLLBACK' }, 'runtime'],
    [{ event: 'TUNNEL_RESTARTED' }, 'network'],
    [{ category: 'auth', message: 'ADMIN_REQUIRED' }, 'prereq'],
    [{ category: 'wan', message: 'PATHS' }, 'network'],
    [{ message: 'something odd' }, 'unknown'],
  ];
  for (const [ev, cat] of cases) {
    const c = u.classifyEvent(ev);
    assert.equal(c.category, cat, JSON.stringify(ev));
    assert.ok(c.causeFa.length > 5 && c.actionFa.length > 5);
  }
  const d = u.diagnosticsSummary({ config: cfg(), aliveWans: [], upTunnels: null, usage: null, events: null });
  const cats = new Set(d.findings.map((f) => f.category));
  assert.ok(cats.has('network') && cats.has('runtime'));
  assert.equal(d.events, 'UNAVAILABLE');
  const noCfg = u.diagnosticsSummary({});
  assert.ok(noCfg.findings.some((f) => f.category === 'prereq'));
  const vpnNoTunnel = cfg(); vpnNoTunnel.vpn.tunnels = [];
  const d2 = u.diagnosticsSummary({ config: vpnNoTunnel, aliveWans: [1], upTunnels: [], usage, events: [] });
  assert.ok(d2.findings.some((f) => f.category === 'prereq' && /تونل/.test(f.causeFa)));
});

test('secret-safe: token/password/subscription URL never survive', () => {
  const secret = 'vless://11111111-2222-3333-4444-555555555555@h.example:443?token=abc123';
  const c = u.classifyEvent({ category: 'vpn', message: `refresh failed ${secret} password=hunter2 Bearer xyz.123 https://sub.example/feed?token=zzz` });
  const blob = JSON.stringify(c);
  for (const s of ['11111111', 'hunter2', 'xyz.123', 'abc123', 'zzz', 'sub.example']) assert.ok(!blob.includes(s), s);
  assert.ok(!u.redactText('https://example.com/help').includes('REDACTED')); // plain https kept
  const d = u.diagnosticsSummary({ config: cfg(), aliveWans: [1], upTunnels: [2], usage, events: [{ message: secret }] });
  assert.ok(!JSON.stringify(d).includes('11111111'));
});

// --- HN-N3 usability A: evidence/freshness/timeout logic (panel.js) ---
// Folded into this CI-wired file (no workflow edit for a new *.test.cjs).
{
const coreDir = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(coreDir, 'panel.js'), 'utf8');
const html = fs.readFileSync(path.join(coreDir, 'panel.html'), 'utf8');
const css = fs.readFileSync(path.join(coreDir, 'panel.css'), 'utf8');
const m = src.match(/\/\* HN_LOGIC_START[\s\S]*?\*\/([\s\S]*?)\/\* HN_LOGIC_END \*\//);
assert.ok(m, 'panel.js must carry the pure Logic block');
const Logic = vm.runInNewContext(m[1] + '\nLogic;', Object.create(null));

const goodConfig = () => ({
  schema: 2,
  wan: { mode: 'failover', weights: [2, 1, 1], enabled: [true, true, false], order: [1, 2, 3] },
  groups: [{ id: 1, name: 'خانه', downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0 }],
  devices: [{ id: 1, name: 'لپ‌تاپ', ipv4: '10.200.0.10', ipv6: 'fd42:6:200::10', group: 1,
    downKbit: 0, upKbit: 64, dailyBytes: 0, monthlyBytes: 0, hours: [0, 24], blocked: false }],
  unknownDevices: 'block', rules: [],
  vpn: { tunnels: [{ id: 1, enabled: true, bond: false }] },
  firewall: { blocks: [], forwards: [] },
  dns: { upstreams: ['1.1.1.1'], blocked: ['ads.example'], enforce: true },
  time: { utcOffsetMinutes: 210 },
});

test('WAN evidence: VERIFIED only fresh+probed; DEGRADED/FAILED/UNAVAILABLE/UNVERIFIED distinct', () => {
  assert.equal(Logic.classifyWan({ healthy: true, rttMs: 20 }, { fresh: true }).state, 'VERIFIED');
  assert.equal(Logic.classifyWan({ healthy: true, rttMs: 20 }, { fresh: true }).green, true);
  assert.equal(Logic.classifyWan({ healthy: true, rttMs: 900 }, { fresh: true }).state, 'DEGRADED');
  assert.equal(Logic.classifyWan({ health: 'DEGRADED' }, { fresh: true }).cls, 'degraded');
  assert.equal(Logic.classifyWan({ healthy: false }, { fresh: true }).state, 'FAILED');
  assert.equal(Logic.classifyWan(null, { fresh: true }).state, 'UNAVAILABLE');
  assert.equal(Logic.classifyWan({ healthy: null }, { fresh: true }).state, 'UNVERIFIED');
  // Stale healthy data must never stay green.
  const stale = Logic.classifyWan({ healthy: true, rttMs: 10 }, { fresh: false });
  assert.equal(stale.state, 'UNVERIFIED'); assert.equal(stale.green, false);
  assert.equal(Logic.classifyWan({ healthy: true }, { fresh: true, enabled: false }).state, 'OFF');
});

test('process / tunnel probe / traffic are separate planes', () => {
  const runningNoTraffic = { running: true, healthy: false };
  assert.equal(Logic.classifyTunnelProcess(runningNoTraffic, { fresh: true }).state, 'VERIFIED');
  assert.equal(Logic.classifyTunnelTraffic(runningNoTraffic, { fresh: true }).state, 'FAILED');
  assert.equal(Logic.classifyTunnelTraffic({ running: true, healthy: null }, { fresh: true }).state, 'UNVERIFIED');
  assert.equal(Logic.classifyTunnelTraffic({ running: true, healthy: true }, { fresh: true }).state, 'VERIFIED');
  assert.equal(Logic.classifyTunnelTraffic({ running: true, healthy: true }, { fresh: false }).green, false);
  assert.equal(Logic.classifyTunnelProcess({ state: 'DEGRADED' }, { fresh: true }).state, 'DEGRADED');
  assert.equal(Logic.classifyTunnelProcess({ state: 'DEGRADED' }, { fresh: true }).cls, 'degraded');
  assert.equal(Logic.classifyTunnelTraffic({ running: false, healthy: false }, { fresh: true }).state, 'UNAVAILABLE');
  assert.equal(Logic.classifyVpnOverall([], { fresh: true }).state, 'UNAVAILABLE');
  assert.equal(Logic.classifyVpnOverall(null, { fresh: true }).state, 'UNAVAILABLE');
});

test('bonding evidence: lab/unknown is UNVERIFIED, never VERIFIED without proof', () => {
  assert.equal(Logic.classifyBonding(null, {}).state, 'UNAVAILABLE');
  assert.equal(Logic.classifyBonding(null, { bondConfigured: true }).state, 'UNVERIFIED');
  assert.equal(Logic.classifyBonding({ availability: 'unavailable' }, { fresh: true }).state, 'UNAVAILABLE');
  assert.equal(Logic.classifyBonding({ availability: 'lab-only', health: 'healthy', verifiedTrueBonding: false }, { fresh: true }).state, 'UNVERIFIED');
  assert.equal(Logic.classifyBonding({ availability: 'available', health: 'degraded', verifiedTrueBonding: true }, { fresh: true }).state, 'DEGRADED');
  assert.equal(Logic.classifyBonding({ availability: 'available', health: 'down' }, { fresh: true }).state, 'FAILED');
  assert.equal(Logic.classifyBonding({ availability: 'available', health: 'healthy', verifiedTrueBonding: true }, { fresh: true }).state, 'VERIFIED');
  assert.equal(Logic.classifyBonding({ availability: 'available', health: 'healthy', verifiedTrueBonding: true }, { fresh: false }).green, false);
});

test('freshness + badge: disconnect/stale kills false green, last-data age exposed', () => {
  const now = 1_000_000;
  const status = { selected: [1], wans: [{ id: 1, healthy: true, rttMs: 10 }],
    config: { wan: { enabled: [true, false, false] } } };
  assert.equal(Logic.badge(status, { lastOkAt: now - 1000, now }).cls, 'ok');
  const stale = Logic.badge(status, { lastOkAt: now - Logic.STALE_AFTER_MS - 1, now });
  assert.notEqual(stale.cls, 'ok'); assert.match(stale.text, /STALE/);
  const down = Logic.badge(status, { lastOkAt: now - 1000, now, backendDown: true });
  assert.equal(down.state, 'UNAVAILABLE'); assert.notEqual(down.cls, 'ok');
  assert.equal(Logic.badge({ ...status, selected: [] }, { lastOkAt: now, now }).state, 'FAILED');
  assert.equal(Logic.badge(null, { lastOkAt: null, now }).green, false);
  const f = Logic.freshness(now - 5000, now, false);
  assert.equal(f.ageMs, 5000); assert.equal(f.stale, false);
  assert.equal(Logic.freshness(null, now, true).state, 'DOWN');
  // Partial WAN health is DEGRADED, not green.
  const partial = { selected: [1], wans: [{ id: 1, healthy: true, rttMs: 10 }, { id: 2, healthy: false }],
    config: { wan: { enabled: [true, true, false] } } };
  assert.equal(Logic.badge(partial, { lastOkAt: now, now }).state, 'DEGRADED');
});

test('section evidence mapping never greens stale OK', () => {
  assert.equal(Logic.sectionEvidence('OK', true).state, 'VERIFIED');
  assert.equal(Logic.sectionEvidence('OK', false).state, 'UNVERIFIED');
  assert.equal(Logic.sectionEvidence('PARTIAL', true).state, 'DEGRADED');
  assert.equal(Logic.sectionEvidence('ERROR', true).state, 'FAILED');
  assert.equal(Logic.sectionEvidence('UNAVAILABLE', true).state, 'UNAVAILABLE');
  assert.equal(Logic.sectionEvidence(undefined, true).state, 'UNVERIFIED');
});

test('pre-validate: good draft passes; FA errors for bad IP/DNS/port/refs/bond', () => {
  assert.deepEqual([...Logic.validateDraft(goodConfig(), { tunnelTypes: { 1: 'vless' } })], []);
  const bad = goodConfig();
  bad.devices[0].ipv4 = '192.168.1.5';
  bad.devices[0].ipv6 = 'fd42:6:201::10';
  bad.dns.upstreams = ['not-an-ip'];
  bad.dns.blocked = ['bad domain!'];
  bad.firewall.forwards = [{ wan: 1, protocol: 'tcp', port: 70000, device: 99, toPort: 80 },
    { wan: 1, protocol: 'tcp', port: 70000, device: 1, toPort: 80 }];
  bad.rules = [{ device: 1, action: 'vpn', wan: null, tunnels: [7], protocol: null, port: null }];
  bad.vpn.tunnels[0].bond = true;
  bad.wan.weights = [0, 1, 1]; bad.wan.order = [1, 1, 2];
  const errs = Logic.validateDraft(bad, { tunnelTypes: { 1: 'wireguard' } });
  assert.ok(errs.length >= 7, errs.join(' | '));
  assert.ok(errs.every((e) => /[؀-ۿ]/.test(e)), 'all pre-validation errors are Persian');
  assert.ok(errs.some((e) => e.includes('VLESS')));
  assert.ok(errs.some((e) => e.includes('DNS')));
  const dup = goodConfig();
  dup.devices.push({ ...dup.devices[0], id: 2, name: 'دیگر' });
  assert.ok(Logic.validateDraft(dup, {}).some((e) => e.includes('تکراری')));
  const none = goodConfig(); none.wan.enabled = [false, false, false];
  assert.ok(Logic.validateDraft(none, {}).some((e) => e.includes('دست‌کم یک خط')));
});

test('sensitive changes are listed for explicit confirm', () => {
  const before = goodConfig(); const after = goodConfig();
  after.firewall.forwards.push({ wan: 1, protocol: 'tcp', port: 8080, device: 1, toPort: 80 });
  after.vpn.tunnels[0].bond = true;
  after.dns.upstreams = ['8.8.8.8']; after.dns.enforce = false;
  after.unknownDevices = 'allow'; after.wan.enabled[0] = false;
  after.devices[0].blocked = true;
  const s = Logic.sensitiveChanges(before, after);
  assert.ok(s.length >= 6, s.join(' | '));
  assert.deepEqual([...Logic.sensitiveChanges(before, goodConfig())], []);
});

test('double-submit guard, timeout pending (not cancel), preserve prior', () => {
  const g = Logic.createSubmitGuard();
  assert.equal(g.tryAcquire('act'), true);
  assert.equal(g.tryAcquire('act'), false);
  g.release('act'); assert.equal(g.tryAcquire('act'), true);
  const t = Logic.timeoutOutcome(true);
  assert.equal(t.state, 'PENDING_UNKNOWN'); assert.equal(t.cancelled, false); assert.equal(t.success, false);
  assert.match(t.fa, /لغو نشده/);
  assert.equal(Logic.isTimeoutCode('REQUEST_TIMEOUT_PENDING'), true);
  const prior = { status: { revision: 3 }, draft: { a: 1 } };
  const kept = Logic.preserveOnFailure(prior, 'REQUEST_TIMEOUT_PENDING');
  assert.equal(kept.status, prior.status); assert.equal(kept.draft, prior.draft);
  assert.equal(kept.pending, true); assert.equal(kept.announceSuccess, false);
  assert.match(Logic.errorFa('SOME_NEW_CODE', {}), /موفقیت اعلام نمی‌شود/);
  assert.equal(Logic.errorFa('X', { X: 'خطای فارسی' }), 'خطای فارسی');
});

test('panel wiring: freshness/pending UI, timeout, no DEGRADED green in source', () => {
  assert.match(html, /id="freshness"/);
  assert.match(html, /id="pending-recheck"/);
  assert.match(css, /\.degraded\{/);
  assert.match(css, /\.badge\.degraded/);
  assert.match(src, /AbortController/);
  assert.match(src, /REQUEST_TIMEOUT_PENDING/);
  assert.match(src, /pendingUnknown&&mutating/);
  assert.match(src, /markStatus\(s,true\)/); // poll cannot clear pending
  assert.doesNotMatch(src, /class: running\.includes\(t\.state\) \? 'ok'/);
  assert.doesNotMatch(src, /status\.selected\.length\?'اینترنت وصل است'/);
});
}
