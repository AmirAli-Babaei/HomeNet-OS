'use strict';
// LAB_ONLY: the panel's reader (contract-integration.cjs, HN-N3) against what the core promises (core/status-contract.json,
// HN-N4). core/tests/test_status_contract.py holds the core to the same file, so neither side can drift alone.
const test = require('node:test'), assert = require('node:assert/strict');
const contract = require('./core/status-contract.json');
const { familyHealth } = require('./contract-integration.cjs');

const VALUE = { int: 1, number: 9.5, bool: true, str: 'x', dict: {}, list: [] };
const row = (part, over = {}) => ({ ...Object.fromEntries(Object.entries(contract[part]).map(([k, kind]) =>
  [k, k in contract.values ? contract.values[k][0] : VALUE[kind.replace('?', '')]])), ...over });
const status = (over = {}) => row('top', { selected: [1], selected6: [2], wans: [row('wan', { ipv4: row('family'), ipv6: row('family'), shapedKbit: { downKbit: 5000, upKbit: 0 } })], ...over });

test('every field that the panel reads is one that the core promises', () => {
  const read = { top: new Set(), wan: new Set(), family: new Set() };
  const spy = (part, value) => new Proxy(value, { get: (o, k) => { if (typeof k === 'string') read[part].add(k); return o[k]; } });
  const s = status();
  s.wans = s.wans.map((w) => spy('wan', { ...w, ipv4: spy('family', w.ipv4), ipv6: spy('family', w.ipv6) }));
  familyHealth(spy('top', s));
  for (const part of Object.keys(read)) {
    assert.ok(read[part].size, part);
    assert.deepEqual([...read[part]].filter((k) => !(k in contract[part])), [], part);
  }
});

test('what the core says arrives unchanged, and unknown stays unknown', () => {
  const f = familyHealth(status());
  assert.deepEqual([f.status, f.selected, f.selected6, f.uplink, f.uplink6], ['OK', [1], [2], 1, 1]);
  assert.deepEqual(f.wans[0].ipv4, { present: true, measured: true, healthy: true, rttMs: 9.5, verified: true });
  assert.deepEqual(f.wans[0].shapedKbit, { downKbit: 5000, upKbit: 0 });
  for (const clock of contract.values.clock) assert.equal(familyHealth(status({ clock })).clock, clock);
  const nothing = familyHealth(status({ uplink: null, uplink6: null, selected: [], selected6: [], wans: [row('wan', { healthy: false, rttMs: null, shapedKbit: null, ipv4: row('family', { healthy: false, rttMs: null }), ipv6: row('family', { measured: false }) })] }));
  assert.deepEqual([nothing.uplink, nothing.uplink6, nothing.wans[0].rttMs, nothing.wans[0].shapedKbit], [null, null, null, null]);
  assert.equal(nothing.wans[0].ipv4.verified, false);
  assert.equal(nothing.wans[0].ipv6.verified, false, 'not measured by itself');
});
