// LAB_ONLY tests: overview built only from injected sources, never fabricated.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOverview, OVERVIEW_SECTIONS } = require('./overview.cjs');

const NOW = '2026-12-26T00:00:00.000Z';

test('absent sources are UNAVAILABLE, nothing fabricated', async () => {
  const o = await buildOverview({}, { now: NOW });
  assert.equal(o.status, 'UNAVAILABLE');
  assert.equal(o.lastUpdated, NOW);
  assert.deepEqual(Object.keys(o.sections), [...OVERVIEW_SECTIONS]);
  for (const s of Object.values(o.sections)) {
    assert.deepEqual(s, { status: 'UNAVAILABLE', data: null, lastUpdated: null });
  }
  assert.deepEqual(o.summary, { total: 9, ok: 0, unavailable: 9, unknown: 0, error: 0 });
  assert.deepEqual(o.errors, []);
});

test('injected values, functions, async functions and envelopes pass through', async () => {
  const o = await buildOverview({
    system: { model: 'lab', uptimeSec: 42 },
    multiwan: () => ({ mode: 'failover' }),
    bonding: async () => ({ data: { mode: 'load-balancing' }, lastUpdated: '2026-12-25T23:00:00Z' }),
    devices: () => null,
  }, { now: NOW });
  assert.equal(o.status, 'PARTIAL');
  assert.deepEqual(o.sections.system, { status: 'OK', data: { model: 'lab', uptimeSec: 42 }, lastUpdated: NOW });
  assert.equal(o.sections.multiwan.status, 'OK');
  assert.equal(o.sections.bonding.lastUpdated, '2026-12-25T23:00:00.000Z');
  assert.deepEqual(o.sections.devices, { status: 'UNKNOWN', data: null, lastUpdated: null });
  assert.equal(o.sections.dns.status, 'UNAVAILABLE');
});

test('throwing sources become bounded ERROR sections, others unaffected', async () => {
  const boom = new Error('x'.repeat(500)); boom.code = 'SOURCE_DOWN';
  const o = await buildOverview({ system: () => { throw boom; }, dns: { ok: true } }, { now: NOW });
  assert.equal(o.sections.system.status, 'ERROR');
  assert.equal(o.sections.system.error.code, 'SOURCE_DOWN');
  assert.equal(o.sections.system.error.message.length, 200);
  assert.equal(o.sections.dns.status, 'OK');
  assert.equal(o.errors.length, 1);
  assert.equal(o.errorsTruncated, false);
});

test('errors list is bounded by maxErrors', async () => {
  const sources = {};
  for (const s of OVERVIEW_SECTIONS) sources[s] = () => { throw new Error('down'); };
  const o = await buildOverview(sources, { now: NOW, maxErrors: 3 });
  assert.equal(o.summary.error, 9);
  assert.equal(o.errors.length, 3);
  assert.equal(o.errorsTruncated, true);
});

test('secrets stripped, cycles/non-finite neutralised, extra sections appended', async () => {
  const cyclic = { name: 'x', password: 'REAL', ratio: Infinity };
  cyclic.self = cyclic;
  const o = await buildOverview({ system: cyclic, custom: { a: 1 } }, { now: NOW });
  assert.equal(o.sections.system.data.password, undefined);
  assert.equal(o.sections.system.data.ratio, 'UNKNOWN');
  assert.equal(o.sections.system.data.self, 'UNKNOWN');
  assert.ok(!JSON.stringify(o).includes('REAL'));
  assert.equal(Object.keys(o.sections).at(-1), 'custom');
  assert.equal(o.sections.custom.status, 'OK');
});

test('explicit sections list and invalid input', async () => {
  const o = await buildOverview({ system: { a: 1 } }, { now: NOW, sections: ['system'] });
  assert.equal(o.status, 'OK');
  assert.deepEqual(Object.keys(o.sections), ['system']);
  await assert.rejects(() => buildOverview(null), /INVALID_SOURCES/);
});
