// LAB_ONLY tests: Backlog B19 LTE/NR normalized signal model.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSignal } = require('./signal.cjs');

test('missing and out-of-range values become null/UNKNOWN, never zero', () => {
  const empty = normalizeSignal({});
  assert.deepEqual(empty, {
    workMode: 'UNKNOWN',
    rsrp: null,
    rsrq: null,
    sinr: null,
    rssi: null,
    lteBands: [],
    nrBands: [],
    quality: 'UNKNOWN',
    source: 'UNKNOWN',
  });

  const bad = normalizeSignal({
    workMode: '6G-FAKE',
    rsrp: -999,
    rsrq: 99,
    sinr: 'NaN',
    rssi: false,
    lteBands: ['B3', 'INVALID', 'b3', 'N78'],
    nrBands: ['n78', 'B7'],
  });
  assert.equal(bad.workMode, 'UNKNOWN');
  assert.equal(bad.rsrp, null);
  assert.equal(bad.rsrq, null);
  assert.equal(bad.sinr, null);
  assert.equal(bad.rssi, null);
  assert.deepEqual(bad.lteBands, ['B3']);
  assert.deepEqual(bad.nrBands, ['N78']);
  assert.equal(bad.quality, 'UNKNOWN');
});

test('valid NSA N78 + B3/B7 signal normalizes cleanly with honest quality bucket', () => {
  const n = normalizeSignal({
    workMode: 'nsa',
    rsrp: -92.4,
    rsrq: -9,
    sinr: 16,
    rssi: -65,
    lteBands: ['b3', 'B7'],
    nrBands: ['n78'],
    source: 'd5h-mock',
  });
  assert.equal(n.workMode, 'NSA');
  assert.equal(n.rsrp, -92.4);
  assert.equal(n.quality, 'GOOD');
  assert.deepEqual(n.lteBands, ['B3', 'B7']);
  assert.deepEqual(n.nrBands, ['N78']);
  assert.equal(normalizeSignal({ rsrp: -80, sinr: 20 }).quality, 'EXCELLENT');
  assert.equal(normalizeSignal({ rsrp: -102, sinr: 5 }).quality, 'FAIR');
  assert.equal(normalizeSignal({ rsrp: -118, sinr: -5 }).quality, 'POOR');
});
