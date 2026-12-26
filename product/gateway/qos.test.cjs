// LAB_ONLY tests: pure QoS model.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const q = require('./qos.cjs');

const refs = { wanIds: ['wan1', 'wan2'], deviceIds: ['phone', 'tv'], groupIds: ['family'] };
const base = () => ({
  enabled: true,
  global: { down: { max: '100Mbps' }, up: { max: { value: 20, unit: 'Mbps' } } },
  wans: [{ id: 'wan1', priority: 1, down: { maxKbps: 80000 }, up: 10000 }],
  groups: [{ id: 'family', priority: 4, down: { min: '5Mbps', max: '50Mbps' } }],
  devices: [{ id: 'phone', priority: 2, down: { minKbps: 2000, maxKbps: 30000 }, up: { max: '5Mbps' } }],
});
const codes = (r) => r.errors.map((e) => e.code);

test('Kbps/Mbps/Gbps conversion, parse and format (decimal)', () => {
  assert.equal(q.toKbps(1, 'Mbps'), 1000);
  assert.equal(q.toKbps(1.5, 'Gbps'), 1500000);
  assert.equal(q.toKbps(512, 'kbps'), 512);
  assert.equal(q.fromKbps(2500, 'Mbps'), 2.5);
  assert.equal(q.toKbps(1, 'parsecs'), null);
  assert.equal(q.parseRate('10Mbps'), 10000);
  assert.equal(q.parseRate('512 kbps'), 512);
  assert.equal(q.parseRate('1.5 Gbps'), 1500000);
  assert.equal(q.parseRate(750), 750);
  assert.equal(q.parseRate('-5Mbps'), null);
  assert.equal(q.parseRate('fast'), null);
  assert.equal(q.formatRate(512), '512 Kbps');
  assert.equal(q.formatRate(2500), '2.5 Mbps');
  assert.equal(q.formatRate(2000000), '2 Gbps');
  assert.equal(q.formatRate(null), 'unlimited');
  assert.equal(q.formatRate(0), 'unlimited');
});

test('normalizeLimit forms; 0/null = unlimited', () => {
  assert.deepEqual(q.normalizeLimit('10Mbps'), { minKbps: null, maxKbps: 10000 });
  assert.deepEqual(q.normalizeLimit(0), { minKbps: null, maxKbps: null });
  assert.deepEqual(q.normalizeLimit(null), { minKbps: null, maxKbps: null });
  assert.deepEqual(q.normalizeLimit({ min: { value: 1, unit: 'Mbps' }, maxKbps: 5000 }), { minKbps: 1000, maxKbps: 5000 });
  assert.equal(q.normalizeLimit({ value: 1, unit: 'furlongs' }), null);
});

test('valid config normalizes to Kbps across scopes', () => {
  const r = q.validateQosConfig(base(), refs);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.normalized.global.down.maxKbps, 100000);
  assert.equal(r.normalized.global.up.maxKbps, 20000);
  assert.equal(r.normalized.groups[0].down.minKbps, 5000);
  assert.equal(r.normalized.devices[0].up.maxKbps, 5000);
});

test('negative / invalid unit / min>max / duplicate / invalid refs', () => {
  const bad = base();
  bad.devices.push(
    { id: 'phone', down: 1000 }, // duplicate
    { id: 'ghost', down: 1000 }, // unknown ref
    { id: 'tv', down: { minKbps: 9000, maxKbps: 1000 } }, // min>max
  );
  bad.wans.push({ id: 'wan2', down: -5, up: { value: 3, unit: 'parsecs' }, priority: 99 });
  const r = q.validateQosConfig(bad, refs);
  assert.equal(r.ok, false);
  for (const c of ['DUPLICATE_QOS_ENTRY', 'UNKNOWN_REF', 'MIN_EXCEEDS_MAX', 'NEGATIVE_RATE', 'INVALID_UNIT', 'INVALID_PRIORITY']) {
    assert.ok(codes(r).includes(c), `${c} in ${codes(r)}`);
  }
  // Without refs, reference existence is not asserted.
  assert.equal(q.validateQosConfig({ devices: [{ id: 'anything', down: 100 }] }).ok, true);
  assert.equal(q.validateQosConfig(null).ok, false);
  assert.equal(q.validateQosConfig({ devices: 'x' }).errors[0].code, 'INVALID_QOS_LIST');
});

test('guarantee above global cap and duplicate priority', () => {
  const cfg = base();
  cfg.devices[0].down = { minKbps: 200000 };
  const r = q.validateQosConfig(cfg, refs);
  assert.ok(codes(r).includes('MIN_EXCEEDS_GLOBAL_MAX'));
  const dup = q.validateQosConfig({ wans: [{ id: 'wan1', priority: 1, down: 1 }, { id: 'wan2', priority: 1, down: 1 }] }, refs);
  assert.equal(dup.ok, true);
  assert.ok(dup.warnings.some((w) => w.code === 'DUPLICATE_PRIORITY'));
});

test('effectiveLimit: tightest cap, largest guarantee, priority specificity', () => {
  const r = q.effectiveLimit(base(), { deviceId: 'phone', groupId: 'family', wanId: 'wan1' }, refs);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.down, { minKbps: 5000, maxKbps: 30000 }); // group min, device max
  assert.equal(r.sources.down.min, 'group:family');
  assert.equal(r.sources.down.max, 'device:phone');
  assert.deepEqual(r.up, { minKbps: null, maxKbps: 5000 });
  assert.equal(r.priority, 2);
  assert.equal(r.prioritySource, 'device:phone');
  const groupOnly = q.effectiveLimit(base(), { groupId: 'family' }, refs);
  assert.equal(groupOnly.priority, 4);
  assert.equal(groupOnly.down.maxKbps, 50000);
});

test('effectiveLimit infeasible + disabled + invalid config', () => {
  const cfg = base();
  cfg.groups[0].down = { minKbps: 40000, maxKbps: 50000 }; // min above device cap 30000
  const r = q.effectiveLimit(cfg, { deviceId: 'phone', groupId: 'family' }, refs);
  assert.equal(r.ok, false);
  assert.equal(r.conflicts[0].code, 'INFEASIBLE_LIMIT');
  const off = q.effectiveLimit({ enabled: false, global: { down: 100 } }, {});
  assert.equal(off.enabled, false);
  assert.equal(off.down.maxKbps, null);
  assert.equal(q.effectiveLimit({ devices: [{ id: 'phone', down: -1 }] }, { deviceId: 'phone' }).ok, false);
});
