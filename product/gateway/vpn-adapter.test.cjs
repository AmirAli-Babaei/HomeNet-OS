// LAB_ONLY contract tests: VPN adapter interface with the fake adapter.
// No engine, no network: verifies shape, redaction, health, selection.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  REQUIRED_METHODS, redactSecrets, publicProfile, publicSubscription,
  normalizeHealth, validateProfile, validateSubscription, validateAdapter,
  selectBest, createFakeAdapter,
} = require('./vpn-adapter.cjs');

const SECRET = 'SUPER_SECRET_VALUE';
const seed = () => ({
  groups: [{ id: 'g1', name: 'Group 1' }],
  subscriptions: [{
    id: 'sub1', name: 'Sub 1', url: `https://provider.example/sub/${SECRET}`,
    autoRefresh: true, refreshIntervalSec: 3600,
  }],
  profiles: [
    {
      id: 'p-fast', name: 'Fast', protocol: 'VLESS', server: 'a.example.com', port: 443,
      groupId: 'g1', subscriptionId: 'sub1', uuid: SECRET, password: SECRET,
      health: { latencyMs: 40, lossPct: 0, lastProbeAt: '2026-12-26T00:00:00Z' },
    },
    {
      id: 'p-slow', name: 'Slow', protocol: 'trojan', server: 'b.example.com', port: 443,
      groupId: 'g1', subscriptionId: 'sub1', password: SECRET,
      health: { latencyMs: 300, lossPct: 5, lastProbeAt: '2026-12-26T00:00:00Z' },
    },
    {
      id: 'p-down', name: 'Down', protocol: 'wireguard', server: 'c.example.com', port: 51820,
      groupId: 'g1', privateKey: SECRET,
      health: { latencyMs: 10, lossPct: 100, lastProbeAt: '2026-12-26T00:00:00Z' },
    },
    { id: 'p-unprobed', name: 'Unprobed', protocol: 'ss', server: 'd.example.com', port: 8388, groupId: 'g1' },
    {
      id: 'p-off', name: 'Disabled', protocol: 'ss', server: 'e.example.com', port: 8388,
      enabled: false, health: { latencyMs: 5, lossPct: 0, lastProbeAt: '2026-12-26T00:00:00Z' },
    },
  ],
});

test('fake adapter satisfies the contract; incomplete adapters are reported', () => {
  const adapter = createFakeAdapter(seed());
  assert.deepEqual(validateAdapter(adapter), { ok: true, missing: [], methods: [...REQUIRED_METHODS] });
  const partial = validateAdapter({ listProfiles() {} });
  assert.equal(partial.ok, false);
  assert.ok(partial.missing.includes('autoSelect'));
  assert.equal(validateAdapter(null).ok, false);
});

test('no secret ever crosses the contract (profiles, subscriptions, refresh)', () => {
  const adapter = createFakeAdapter(seed(), { now: () => '2026-12-26T01:00:00Z' });
  const everything = JSON.stringify([
    adapter.listProfiles(), adapter.getProfile('p-fast'), adapter.listGroups(),
    adapter.listSubscriptions(), adapter.refreshSubscription('sub1'),
    adapter.autoSelect({ groupId: 'g1' }), adapter.getSelection(),
  ]);
  assert.ok(!everything.includes(SECRET), 'secret leaked through adapter');
  assert.ok(!everything.includes('/sub/'), 'subscription URL path leaked');
  const sub = adapter.listSubscriptions()[0];
  assert.equal(sub.host, 'provider.example');
  assert.equal(sub.profileCount, 2);
  assert.equal(sub.lastRefreshAt, '2026-12-26T01:00:00Z');
  assert.equal(adapter.refreshSubscription('ghost').ok, false);
  assert.equal(adapter.getProfile('ghost'), null);
  assert.equal(adapter.listProfiles({ groupId: 'g1' }).length, 4);
  assert.equal(adapter.listGroups()[0].profileCount, 4);
});

test('redactSecrets is deep, non-mutating, and strips URL credentials', () => {
  const input = { a: { token: SECRET, keep: 1 }, list: [{ uuid: SECRET }], note: `https://user:${SECRET}@h.example/x` };
  const out = redactSecrets(input);
  assert.ok(!JSON.stringify(out).includes(SECRET));
  assert.equal(out.a.keep, 1);
  assert.equal(input.a.token, SECRET); // input untouched
  assert.equal(publicProfile({ id: 'x', name: 'X', password: SECRET }).password, undefined);
  assert.equal(publicSubscription({ id: 's', name: 'S', url: `https://h.example/${SECRET}` }).host, 'h.example');
});

test('normalizeHealth: unknown by default, derives status only from measurements', () => {
  assert.deepEqual(normalizeHealth(undefined), {
    status: 'unknown', latencyMs: null, lossPct: null, lastProbeAt: null, selectionReason: null,
  });
  assert.equal(normalizeHealth({ latencyMs: 40, lossPct: 0 }).status, 'healthy');
  assert.equal(normalizeHealth({ latencyMs: 900, lossPct: 0 }).status, 'degraded');
  assert.equal(normalizeHealth({ latencyMs: 10, lossPct: 100 }).status, 'down');
  assert.equal(normalizeHealth({ latencyMs: -5, lossPct: 140, lastProbeAt: 'junk' }).status, 'unknown');
  const h = normalizeHealth({ status: 'healthy', latencyMs: 40, lossPct: 0, lastProbeAt: '2026-12-26T00:00:00Z', selectionReason: 'auto' });
  assert.equal(h.selectionReason, 'auto');
});

test('selection: manual honoured exactly, auto ranks health/loss/latency with reason', () => {
  const adapter = createFakeAdapter(seed());
  const auto = adapter.autoSelect({ groupId: 'g1' });
  assert.equal(auto.selectedId, 'p-fast'); // healthy, 0% loss, 40ms; down/disabled/unprobed lose
  assert.match(auto.selectionReason, /auto:healthy loss=0% latency=40ms/);
  assert.equal(adapter.getSelection().mode, 'auto');

  const manual = adapter.selectProfile('p-slow');
  assert.equal(manual.selectedId, 'p-slow');
  assert.equal(manual.selectionReason, 'manual-selection');
  // Failed manual selection leaves prior selection untouched, never substitutes.
  assert.equal(adapter.selectProfile('p-off').errors[0].code, 'DISABLED');
  assert.equal(adapter.selectProfile('ghost').errors[0].code, 'NOT_FOUND');
  assert.equal(adapter.getSelection().selectedId, 'p-slow');

  assert.equal(selectBest(seed().profiles, { mode: 'bogus' }).ok, false);
  assert.equal(selectBest([], { mode: 'auto' }).errors[0].code, 'NO_CANDIDATES');
  // Unprobed-only group still selects deterministically, with honest reason.
  const unprobed = selectBest([{ id: 'only', name: 'Only' }], { mode: 'auto' });
  assert.equal(unprobed.selectedId, 'only');
  assert.match(unprobed.selectionReason, /no-probe-data/);
});

test('validateProfile / validateSubscription reject bad shapes, return public views', () => {
  assert.equal(validateProfile({ id: 'ok', name: 'Ok', port: 443 }).ok, true);
  assert.ok(validateProfile({ id: 'bad id!', name: 'x' }).errors.some((e) => e.code === 'INVALID_ID'));
  assert.ok(validateProfile({ id: 'ok', name: 'x', port: 70000 }).errors.some((e) => e.code === 'INVALID_PORT'));
  assert.equal(validateSubscription({ id: 's', name: 'S', refreshIntervalSec: 3600 }).ok, true);
  assert.ok(validateSubscription({ id: 's', name: 'S', refreshIntervalSec: 10 })
    .errors.some((e) => e.code === 'INVALID_REFRESH_INTERVAL'));
  assert.throws(() => createFakeAdapter({ profiles: [{ id: 'bad id!' }] }), /INVALID_PROFILE/);
});
