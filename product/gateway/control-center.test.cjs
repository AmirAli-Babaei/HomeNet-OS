// LAB_ONLY tests: WP1 Internet Center + WP3 unified policy editor model.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  POLICY_STATES, buildInternetCenter, validateFailoverSettings,
  validatePolicyRule, validatePolicySet, detectPolicyConflicts,
  previewPolicyChange, buildRollbackPlan, resolveEffectivePolicyFor,
  transitionPolicyState, classifyApplyResult, createPolicyEditor,
} = require('./control-center.cjs');

const WANS = [
  { id: 'wan-fiber', name: 'Fiber', type: 'fiber', priority: 1, weight: 3, preferred: true },
  { id: 'wan-dsl', name: 'DSL', type: 'dsl', priority: 2, weight: 1 },
  { id: 'wan-cell', name: 'Cellular', type: 'cellular', priority: 3, weight: 1, enabled: false },
];
const NOW = Date.parse('2026-12-26T12:00:00.000Z');
const CTX = {
  wanIds: ['wan-fiber', 'wan-dsl', 'wan-cell'],
  primaryWanId: 'wan-fiber',
  devicesConfig: {
    groups: [{ id: 'kids', name: 'Kids', policy: 'restricted', downKbit: 5000 }],
    devices: [
      { id: 'tv', name: 'TV', group: null },
      { id: 'tablet', name: 'Tablet', group: 'kids', downKbit: 20000 },
    ],
  },
  vpnProfiles: [{ id: 'vpn-de', name: 'DE', protocol: 'wireguard', enabled: true, privateKey: 'secret' }],
  dnsConfig: {
    default: { servers: [{ address: '1.1.1.1' }] },
    perDevice: { tv: { servers: [{ address: '9.9.9.9' }] } },
  },
  qosConfig: {
    global: { down: '100Mbps', up: '20Mbps' },
    devices: [{ id: 'tv', down: '25Mbps', priority: 2 }],
  },
};
const RULES = [
  { id: 'tv-via-dsl', priority: 100, match: { deviceId: 'tv' }, action: { wanId: 'wan-dsl', vpnId: 'vpn-de' } },
  { id: 'kids-qos', priority: 200, match: { groupId: 'kids' }, action: { qos: { down: '2Mbps' }, firewallAction: 'allow' } },
  { id: 'streaming', priority: 300, match: { service: 'streaming', protocol: 'tcp', port: 443 }, action: { wanId: 'wan-fiber', dnsServers: [{ address: '8.8.8.8' }] } },
];

/* ---------------- WP1 ---------------- */

test('internet center: fiber/dsl/cellular, primary/backup, weighted shares, honest UNAVAILABLE', () => {
  const r = buildInternetCenter({ multiwan: { mode: 'weighted', wans: WANS } }, { now: NOW });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.primaryWanId, 'wan-fiber');
  assert.deepEqual(r.backupWanIds, ['wan-dsl']);
  assert.deepEqual(r.wans.map((w) => [w.type, w.role]), [
    ['fiber', 'primary'], ['dsl', 'backup'], ['cellular', 'disabled'],
  ]);
  assert.deepEqual(r.loadBalancing.members.map((m) => m.sharePercent), [75, 25]);
  assert.equal(r.loadBalancing.isBonding, false);
  for (const wan of r.wans.filter((w) => w.enabled)) {
    assert.equal(wan.status, 'UNAVAILABLE');
    assert.deepEqual(wan.latencyMs, { value: null, status: 'UNAVAILABLE' });
    assert.deepEqual(wan.lossPercent, { value: null, status: 'UNAVAILABLE' });
    assert.equal(wan.speed.downBps.value, null);
    assert.equal(wan.usage.totalBytes.value, null);
    assert.equal(wan.health.value, null);
  }
  assert.equal(r.bonding.status, 'UNVERIFIED');
  assert.equal(r.bonding.verified, false);
  assert.match(r.bonding.reason, /NO_LIVE_SAME_SOCKET_EVIDENCE/);
});

test('internet center: fresh observation fills metrics, stale is labelled, missing fields stay UNAVAILABLE', () => {
  const r = buildInternetCenter({
    multiwan: { mode: 'failover', wans: WANS },
    wanStates: [
      {
        id: 'wan-fiber', type: 'fiber', linkUp: true, latencyMs: 12, lossPercent: 0,
        throughput: { downBps: 90000000, upBps: 20000000 },
        counters: { rxBytes: 1000, txBytes: 500 },
        observedAt: new Date(NOW - 1000).toISOString(),
      },
      { id: 'wan-dsl', type: 'dsl', linkUp: true, latencyMs: 40, observedAt: new Date(NOW - 3600000).toISOString() },
    ],
  }, { now: NOW });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const [fiber, dsl] = r.wans;
  assert.equal(fiber.status, 'HEALTHY');
  assert.deepEqual(fiber.latencyMs, { value: 12, status: 'OK' });
  assert.deepEqual(fiber.usage.totalBytes, { value: 1500, status: 'OK' });
  assert.equal(fiber.sharePercent, null); // failover: weight does not split
  assert.equal(dsl.provenance, 'STALE');
  assert.deepEqual(dsl.latencyMs, { value: 40, status: 'STALE' });
  assert.deepEqual(dsl.lossPercent, { value: null, status: 'UNAVAILABLE' });
  assert.deepEqual(r.failoverOrder, ['wan-fiber', 'wan-dsl']);
});

test('internet center: QoS line rates per WAN via qos.cjs, absent entry UNAVAILABLE', () => {
  const r = buildInternetCenter({
    multiwan: { mode: 'failover', wans: WANS },
    qos: { wans: [{ id: 'wan-fiber', down: { min: '10Mbps', max: '90Mbps' }, up: '18Mbps' }] },
  }, { now: NOW });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.wans[0].qosLineRate.down.maxKbps, 90000);
  assert.equal(r.wans[0].qosLineRate.down.max, '90 Mbps');
  assert.equal(r.wans[0].qosLineRate.up.max, '18 Mbps');
  assert.equal(r.wans[1].qosLineRate.status, 'UNAVAILABLE');
  const bad = buildInternetCenter({
    multiwan: { mode: 'failover', wans: WANS },
    qos: { wans: [{ id: 'wan-nope', down: '1Mbps' }] },
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.code === 'UNKNOWN_REF'));
});

test('failover/failback settings: defaults, ranges, flap guards, alias conflict', () => {
  const ok = validateFailoverSettings(undefined);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, {
    healthCheckIntervalMs: 5000, downThreshold: 3, upThreshold: 2,
    hysteresisMs: 0, cooldownMs: 30000, failback: true,
  });
  assert.equal(validateFailoverSettings({ failbackEnabled: false, cooldownMs: 0 }).ok, true);
  const bad = validateFailoverSettings({
    healthCheckIntervalMs: 100, downThreshold: 0, cooldownMs: 0,
    failback: true, failbackEnabled: false,
  });
  assert.equal(bad.ok, false);
  const codes = bad.errors.map((e) => e.code);
  assert.ok(codes.includes('INVALID_FAILOVER_VALUE'));
  assert.ok(codes.includes('FAILBACK_WITHOUT_COOLDOWN'));
  assert.ok(codes.includes('FAILBACK_CONFLICT'));
  const weak = validateFailoverSettings({ upThreshold: 1, hysteresisMs: 0, cooldownMs: 1000 });
  assert.ok(weak.warnings.some((w) => w.code === 'WEAK_HYSTERESIS'));
  assert.ok(weak.warnings.some((w) => w.code === 'COOLDOWN_SHORTER_THAN_PROBE'));
});

test('bonding claim stays UNVERIFIED with reason; bonding mode capability-gated by multiwan', () => {
  const claimed = buildInternetCenter({
    multiwan: { mode: 'weighted', wans: WANS },
    bonding: { availability: 'available', mode: 'true-bonding', members: [{ id: 'wan-fiber', health: 'healthy' }, { id: 'wan-dsl', health: 'healthy' }] },
  });
  assert.equal(claimed.bonding.status, 'UNVERIFIED');
  assert.equal(claimed.bonding.verified, false);
  assert.equal(claimed.bonding.classification, 'unverified-bonding-claim');
  assert.match(claimed.bonding.reason, /TRUE_BONDING_UNVERIFIED/);
  const gated = buildInternetCenter({ multiwan: { mode: 'bonding', wans: WANS } });
  assert.equal(gated.ok, false);
  assert.ok(gated.errors.some((e) => e.code === 'MODE_UNSUPPORTED'));
  const invalid = buildInternetCenter({ multiwan: { mode: 'failover', wans: [{ id: 'w1', type: 'satellite' }] } });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((e) => e.code === 'INVALID_WAN_TYPE'));
});

/* ---------------- WP3 ---------------- */

test('policy rule validation: normalises flat/nested, refs, DNS/QoS/firewall via existing modules', () => {
  const v = validatePolicyRule(RULES[0], CTX);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.equal(v.value.action.wanId, 'wan-dsl');
  const flat = validatePolicyRule({ id: 'r1', deviceId: 'tv', wanId: 'auto', vpnId: 'direct' }, CTX);
  assert.equal(flat.ok, true, JSON.stringify(flat.errors));
  assert.deepEqual(flat.value.match.deviceId, 'tv');
  const bad = validatePolicyRule({
    id: 'bad', priority: 0, match: { deviceId: 'ghost', groupId: 'kids', port: 70000 },
    action: { wanId: 'wan-nope', vpnId: 'vpn-nope', dnsServers: [{ address: 'not-an-ip' }], firewallAction: 'explode' },
  }, CTX);
  assert.equal(bad.ok, false);
  const codes = bad.errors.map((e) => e.code);
  for (const code of ['INVALID_PRIORITY', 'UNKNOWN_DEVICE', 'INVALID_PORT', 'UNKNOWN_WAN', 'UNKNOWN_VPN', 'INVALID_IP', 'INVALID_FIREWALL_ACTION']) {
    assert.ok(codes.includes(code), code);
  }
  assert.equal(validatePolicyRule({ id: 'empty', match: { deviceId: 'tv' }, action: {} }, CTX).ok, false);
  // DoH is capability-gated by dns-policy.cjs, not silently accepted.
  const doh = validatePolicyRule(
    { id: 'doh', match: {}, action: { dnsServers: [{ address: 'https://dns.example/dns-query', protocol: 'doh' }] } }, CTX,
  );
  assert.ok(doh.errors.some((e) => e.code === 'DOH_NOT_SUPPORTED'));
});

test('policy set: sorted by priority, duplicate ids and same-priority contradictions are errors', () => {
  const set = validatePolicySet([...RULES].reverse(), CTX);
  assert.equal(set.ok, true, JSON.stringify(set.errors));
  assert.deepEqual(set.value.map((r) => r.id), ['tv-via-dsl', 'kids-qos', 'streaming']);
  const dup = validatePolicySet([RULES[0], RULES[0]], CTX);
  assert.ok(dup.errors.some((e) => e.code === 'DUPLICATE_RULE_ID'));
  const clash = validatePolicySet([
    { id: 'a', priority: 100, match: { deviceId: 'tv' }, action: { wanId: 'wan-dsl' } },
    { id: 'b', priority: 100, match: { deviceId: 'tv' }, action: { wanId: 'wan-fiber' } },
  ], CTX);
  assert.equal(clash.ok, false);
  assert.ok(clash.conflicts.some((c) => c.kind === 'SAME_PRIORITY_CONTRADICTION' && c.winnerId === null));
});

test('conflict detection: duplicate, shadowed, redundant, firewall delegation', () => {
  const set = validatePolicySet([
    { id: 'broad', priority: 10, match: {}, action: { wanId: 'wan-fiber', firewallAction: 'deny' } },
    { id: 'narrow', priority: 20, match: { deviceId: 'tv' }, action: { wanId: 'wan-dsl', firewallAction: 'allow' } },
    { id: 'same', priority: 30, match: { groupId: 'kids' }, action: { wanId: 'wan-fiber', firewallAction: 'deny' } },
  ], CTX);
  const kinds = set.conflicts.map((c) => c.kind);
  assert.ok(kinds.includes('SHADOWED'), kinds.join(','));
  assert.ok(kinds.includes('REDUNDANT'), kinds.join(','));
  assert.ok(kinds.some((k) => k.startsWith('FIREWALL_')), kinds.join(','));
  const direct = detectPolicyConflicts(set.value, CTX);
  assert.deepEqual(direct.map((c) => c.kind), kinds);
});

test('preview diff + rollback plan: added/removed/changed, restore snapshot, never applied', () => {
  const next = [
    { ...RULES[0], action: { wanId: 'wan-fiber', vpnId: 'vpn-de' } },
    RULES[2],
    { id: 'new-rule', priority: 400, match: { groupId: 'kids' }, action: { vpnId: 'direct' } },
  ];
  const preview = previewPolicyChange(RULES, next, CTX);
  assert.equal(preview.ok, true, JSON.stringify(preview.errors));
  assert.equal(preview.applied, false);
  assert.equal(preview.dryRun, true);
  assert.deepEqual(preview.diff.added, ['new-rule']);
  assert.deepEqual(preview.diff.removed, ['kids-qos']);
  assert.deepEqual(preview.diff.changed.map((c) => [c.id, c.fields]), [['tv-via-dsl', ['action']]]);
  assert.deepEqual(preview.diff.unchanged, ['streaming']);
  const plan = preview.rollbackPlan;
  assert.deepEqual(plan.steps.map((s) => s.action),
    ['remove-rule', 'restore-rule', 're-add-rule', 'verify-effective-policy']);
  assert.equal(plan.restore.length, 3);
  assert.equal(plan.stateOnFailure, 'Failed');
  assert.deepEqual(buildRollbackPlan([], []).steps.map((s) => s.action), ['verify-effective-policy']);
  const invalid = previewPolicyChange(RULES, [{ id: 'x', action: {} }], CTX);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.diff, null);
});

test('effective policy: per-field winner + reasons, device/DNS/QoS delegation', () => {
  const tv = resolveEffectivePolicyFor(RULES, { deviceId: 'tv', service: 'streaming', protocol: 'tcp', port: 443 }, CTX);
  assert.equal(tv.ok, true, JSON.stringify(tv.errors));
  assert.deepEqual(tv.matchedRuleIds, ['tv-via-dsl', 'streaming']);
  assert.equal(tv.effective.wanId, 'wan-dsl'); // priority 100 beats streaming's fiber
  assert.equal(tv.effective.vpnId, 'vpn-de');
  assert.deepEqual(tv.effective.dnsServers, [{ address: '8.8.8.8', protocol: 'plain', port: 53 }]);
  assert.equal(tv.sources.wanId, 'tv-via-dsl');
  assert.ok(tv.reasons.some((r) => r.field === 'wanId' && /highest-priority/.test(r.reason)));
  // QoS from qos.cjs: device cap 25Mbps tightens global 100Mbps.
  assert.equal(tv.qosEffective.down.maxKbps, 25000);
  assert.equal(tv.qosEffective.sources.down.max, 'device:tv');

  const tablet = resolveEffectivePolicyFor(RULES, { deviceId: 'tablet' }, CTX);
  assert.equal(tablet.subject.groupId, 'kids'); // filled from devices config
  assert.equal(tablet.effective.wanId, 'wan-fiber'); // explicit primary fallback
  assert.equal(tablet.sources.wanId, 'primary');
  assert.equal(tablet.effective.qos.down.maxKbps, 2000); // kids rule cap
  assert.equal(tablet.qosEffective.down.maxKbps, 2000); // tightened, not loosened
  // devices.cjs conflict surfaced: tablet 20000 > kids cap 5000.
  assert.ok(tablet.conflicts.some((c) => c.kind === 'DEVICE_EXCEEDS_GROUP_CAP'));
  assert.equal(tablet.devicePolicy.effective.downKbit, 5000);
  // DNS chain delegated to dns-policy.cjs (default scope for tablet).
  assert.equal(tablet.dns.chain[0].address, '1.1.1.1');
  assert.equal(tablet.dns.source, 'default');

  const noPrimary = resolveEffectivePolicyFor([], { deviceId: 'tv' }, { ...CTX, primaryWanId: null });
  assert.equal(noPrimary.effective.wanId, null); // UNAVAILABLE, not invented
  assert.equal(noPrimary.dns.source, 'perDevice');
});

test('states: Saved/Applied/Failed/Unverified transitions and classification', () => {
  assert.deepEqual([...POLICY_STATES], ['Saved', 'Applied', 'Failed', 'Unverified']);
  assert.equal(transitionPolicyState('Saved', 'apply-verified').state, 'Applied');
  assert.equal(transitionPolicyState('Saved', 'apply-unverified').state, 'Unverified');
  assert.equal(transitionPolicyState('Unverified', 'verify-ok').state, 'Applied');
  assert.equal(transitionPolicyState('Unverified', 'verify-failed').state, 'Failed');
  assert.equal(transitionPolicyState('Applied', 'save').state, 'Saved');
  const invalid = transitionPolicyState('Saved', 'verify-ok');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.state, 'Saved');
  assert.equal(classifyApplyResult({ saved: true }).state, 'Saved');
  assert.equal(classifyApplyResult({ applied: true }).state, 'Unverified');
  assert.equal(classifyApplyResult({ applied: true, verified: true }).state, 'Applied');
  assert.equal(classifyApplyResult({ applied: true, verified: true, error: 'boom' }).state, 'Failed');
});

test('editor: draft preview, save, recorded apply outcomes, rollback restores snapshot', () => {
  const editor = createPolicyEditor(RULES, CTX);
  assert.equal(editor.getState().state, 'Saved');
  const preview = editor.setDraft([...RULES, { id: 'extra', priority: 500, match: {}, action: { vpnId: 'direct' } }]);
  assert.equal(preview.ok, true);
  assert.equal(editor.getState().dirty, true);
  assert.equal(editor.save().state, 'Saved');
  assert.equal(editor.recordApplyResult({ applied: true }).state, 'Unverified');
  assert.equal(editor.recordVerification(true).state, 'Applied');
  assert.equal(editor.getState().applied.length, 4);

  editor.setDraft(RULES);
  editor.save();
  assert.equal(editor.recordApplyResult({ applied: false, error: 'APPLIER_DOWN' }).state, 'Failed');
  assert.equal(editor.getState().lastError, 'APPLIER_DOWN');
  const rolled = editor.rollback();
  assert.equal(rolled.state, 'Saved');
  assert.equal(rolled.rules.length, 4); // back to last applied snapshot
  assert.ok(rolled.rollbackPlan.steps.length >= 1);
  assert.equal(editor.resolve({ deviceId: 'tv' }).effective.wanId, 'wan-dsl');
  assert.throws(() => createPolicyEditor([{ id: 'x', action: {} }], CTX), /INVALID_INITIAL_RULES/);
});

test('inputs are not mutated', () => {
  const rules = structuredClone(RULES);
  const before = JSON.stringify(rules);
  validatePolicySet(rules, CTX);
  resolveEffectivePolicyFor(rules, { deviceId: 'tv' }, CTX);
  buildInternetCenter({ multiwan: { mode: 'weighted', wans: WANS } });
  assert.equal(JSON.stringify(rules), before);
});
