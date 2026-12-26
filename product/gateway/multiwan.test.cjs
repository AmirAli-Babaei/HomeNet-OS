// LAB_ONLY tests: Multi-WAN validation and capability gating.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  WAN_TYPES, ROUTING_MODES, getRoutingModes, isModeSupported,
  validateMultiWanConfig, orderedEnabledWans,
} = require('./multiwan.cjs');

const WANS = [
  { id: 'wan-fiber', type: 'fiber', priority: 1, weight: 3, preferred: true },
  { id: 'wan-cell', name: 'Cellular', type: 'cellular', priority: 2, weight: 1 },
];

test('valid failover config normalises with documented defaults', () => {
  const r = validateMultiWanConfig({ mode: 'failover', wans: WANS });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.value.preferredWanId, 'wan-fiber');
  assert.deepEqual(r.value.enabledWanIds, ['wan-fiber', 'wan-cell']);
  assert.equal(r.value.wans[1].enabled, true);
  assert.equal(r.value.wans[0].name, 'wan-fiber');
  assert.equal(r.value.labOnly, false);
  assert.deepEqual(orderedEnabledWans(r.value).map((w) => w.id), ['wan-fiber', 'wan-cell']);
});

test('all WAN types accepted; invalid type/id/priority/weight are structured errors', () => {
  for (const type of WAN_TYPES) {
    assert.equal(validateMultiWanConfig({ mode: 'single', wans: [{ id: 'w1', type }] }).ok, true, type);
  }
  const r = validateMultiWanConfig({
    mode: 'weighted',
    wans: [
      { id: 'bad id!', type: 'satellite', priority: 0, weight: 0 },
      { id: 'w2', type: 'dsl', priority: 1, weight: 101 },
      { id: 'w2', type: 'other' },
    ],
  });
  assert.equal(r.ok, false);
  assert.equal(r.value, null);
  const codes = r.errors.map((e) => e.code);
  for (const code of ['INVALID_WAN_ID', 'INVALID_WAN_TYPE', 'INVALID_PRIORITY', 'INVALID_WEIGHT', 'DUPLICATE_WAN_ID']) {
    assert.ok(codes.includes(code), code);
  }
  for (const e of r.errors) assert.ok(e.path !== undefined && e.message);
});

test('capability gating: bonding/per-device/sticky disabled by default, lab flag path', () => {
  const catalog = getRoutingModes();
  assert.deepEqual(catalog.map((m) => m.id), [...ROUTING_MODES]);
  const bonding = catalog.find((m) => m.id === 'bonding');
  assert.deepEqual(
    { supported: bonding.supported, enabled: bonding.enabled, labOnly: bonding.labOnly },
    { supported: false, enabled: false, labOnly: true },
  );
  assert.equal(isModeSupported('failover'), true);
  assert.equal(isModeSupported('bonding', { bonding: true }), true);
  assert.equal(isModeSupported('bonding', { modes: { bonding: true } }), true);

  const rejected = validateMultiWanConfig({ mode: 'bonding', wans: WANS });
  assert.equal(rejected.ok, false);
  assert.ok(rejected.errors.some((e) => e.code === 'MODE_UNSUPPORTED' && e.path === 'mode'));

  const lab = validateMultiWanConfig({ mode: 'bonding', wans: WANS }, undefined, { allowLabMode: true });
  assert.equal(lab.ok, true, JSON.stringify(lab.errors));
  assert.equal(lab.value.labOnly, true);
  assert.equal(lab.value.modeSupported, false);
  assert.ok(lab.warnings.some((w) => w.code === 'MODE_LAB_ONLY'));

  const declared = validateMultiWanConfig({ mode: 'bonding', wans: WANS }, { bonding: true });
  assert.equal(declared.ok, true);
  assert.equal(declared.value.labOnly, false);
});

test('mode constraints: weighted/bonding need two enabled, failover single warns', () => {
  const one = [{ id: 'w1', type: 'fiber' }, { id: 'w2', type: 'dsl', enabled: false, weight: 0 }];
  const weighted = validateMultiWanConfig({ mode: 'weighted', wans: one });
  assert.ok(weighted.errors.some((e) => e.code === 'MODE_NEEDS_TWO_WANS'));
  const failover = validateMultiWanConfig({ mode: 'failover', wans: one });
  assert.equal(failover.ok, true);
  assert.ok(failover.warnings.some((w) => w.code === 'FAILOVER_SINGLE_WAN'));
  const none = validateMultiWanConfig({ mode: 'single', wans: [{ id: 'w1', type: 'fiber', enabled: false }] });
  assert.ok(none.errors.some((e) => e.code === 'NO_ENABLED_WAN'));
});

test('preferred WAN: conflicts, unknown and disabled rejected', () => {
  const conflict = validateMultiWanConfig({ mode: 'single', preferredWanId: 'wan-cell', wans: WANS });
  assert.ok(conflict.errors.some((e) => e.code === 'PREFERRED_CONFLICT'));
  const unknown = validateMultiWanConfig({ mode: 'single', preferredWanId: 'nope', wans: [{ id: 'w1', type: 'fiber' }] });
  assert.ok(unknown.errors.some((e) => e.code === 'UNKNOWN_WAN'));
  const disabled = validateMultiWanConfig({
    mode: 'single', wans: [{ id: 'w1', type: 'fiber', enabled: false, preferred: true }, { id: 'w2', type: 'dsl' }],
  });
  assert.ok(disabled.errors.some((e) => e.code === 'PREFERRED_DISABLED'));
});

test('per-device / per-service assignments validated against WANs', () => {
  const caps = { 'per-device': true, 'per-service': true };
  const ok = validateMultiWanConfig({
    mode: 'per-device', wans: WANS,
    assignments: [{ deviceId: 'laptop', wanId: 'wan-cell' }],
  }, caps);
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.equal(ok.value.assignments[0].wanId, 'wan-cell');

  const missing = validateMultiWanConfig({ mode: 'per-service', wans: WANS }, caps);
  assert.ok(missing.errors.some((e) => e.code === 'ASSIGNMENTS_REQUIRED'));

  const bad = validateMultiWanConfig({
    mode: 'per-service', wans: WANS,
    assignments: [{ service: 'dns', protocol: 'icmp', port: 70000, wanId: 'ghost' }],
  }, caps);
  const codes = bad.errors.map((e) => e.code);
  for (const code of ['INVALID_PROTOCOL', 'INVALID_PORT', 'UNKNOWN_WAN']) assert.ok(codes.includes(code), code);
});

test('sticky TTL default and bounds; invalid mode/config', () => {
  const sticky = validateMultiWanConfig({ mode: 'sticky', wans: WANS }, { sticky: true });
  assert.equal(sticky.ok, true);
  assert.equal(sticky.value.stickyTtlSec, 3600);
  const badTtl = validateMultiWanConfig({ mode: 'sticky', stickyTtlSec: 5, wans: WANS }, { sticky: true });
  assert.ok(badTtl.errors.some((e) => e.code === 'INVALID_STICKY_TTL'));
  assert.equal(validateMultiWanConfig(null).ok, false);
  assert.ok(validateMultiWanConfig({ mode: 'turbo', wans: WANS }).errors.some((e) => e.code === 'INVALID_MODE'));
  assert.ok(validateMultiWanConfig({ mode: 'single', wans: [] }).errors.some((e) => e.code === 'WANS_REQUIRED'));
});
