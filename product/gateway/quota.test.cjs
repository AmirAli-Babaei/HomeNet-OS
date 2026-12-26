// LAB_ONLY tests: pure quota model. Fixed instants only; no wall clock.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const quota = require('./quota.cjs');

const refs = { deviceIds: ['phone', 'tv'], groupIds: ['family'], wanIds: ['wan1', 'wan2'] };
const daily = (extra = {}) => ({
  id: 'q1', scope: 'device', targetId: 'phone', period: 'daily', direction: 'combined',
  limitBytes: 10e9, warningPercent: 80, action: 'block',
  reset: { time: '00:00', timezone: 'Asia/Tehran' }, ...extra,
});
const codes = (r) => r.errors.map((e) => e.code);

test('byte units: decimal vs binary', () => {
  assert.equal(quota.toBytes(1, 'GB'), 1e9);
  assert.equal(quota.toBytes(1, 'GiB'), 1073741824);
  assert.equal(quota.toBytes(500, 'MB'), 5e8);
  assert.equal(quota.toBytes(1, 'parsecs'), null);
  assert.equal(quota.isValidTimezone('Asia/Tehran'), true);
  assert.equal(quota.isValidTimezone('Mars/Olympus'), false);
});

test('validation: scope/period/direction/action/refs/duplicates', () => {
  const list = [
    daily(),
    daily({ id: 'q1' }), // duplicate id + tuple
    daily({ id: 'q2', targetId: 'ghost' }),
    daily({ id: 'q3', scope: 'planet', period: 'hourly', direction: 'sideways', action: 'explode' }),
    daily({ id: 'q4', period: 'weekly', direction: 'download', action: 'reduce' }), // no rate
    daily({ id: 'q5', period: 'monthly', direction: 'upload', action: 'alternative' }), // no wan
    daily({ id: 'q6', period: 'monthly', direction: 'download', action: 'alternative', alternativeWanId: 'wan9' }),
    daily({ id: 'q7', period: 'weekly', direction: 'upload', limitBytes: -1, warningPercent: 101, reset: { time: '24:00', timezone: 'Nope/Zone', dayOfWeek: 9 } }),
    daily({ id: 'q8', period: 'monthly', direction: 'combined', scope: 'group', targetId: 'family', reset: { dayOfMonth: 32 } }),
  ];
  const r = quota.validateQuotaConfig(list, refs);
  assert.equal(r.ok, false);
  for (const c of ['DUPLICATE_QUOTA_ID', 'DUPLICATE_QUOTA', 'UNKNOWN_REF', 'INVALID_SCOPE', 'INVALID_PERIOD',
    'INVALID_DIRECTION', 'INVALID_ACTION', 'MISSING_REDUCE_RATE', 'MISSING_ALTERNATIVE_WAN',
    'INVALID_LIMIT_BYTES', 'INVALID_WARNING_PERCENT', 'INVALID_RESET_TIME', 'INVALID_TIMEZONE',
    'INVALID_RESET_DAY_OF_WEEK', 'INVALID_RESET_DAY_OF_MONTH']) {
    assert.ok(codes(r).includes(c), `${c} in ${codes(r)}`);
  }
  assert.equal(quota.validateQuotaConfig([daily()], refs).ok, true);
  assert.equal(quota.validateQuotaConfig('nope').ok, false);
  // limit via {value,unit}
  const viaUnit = quota.validateQuota(daily({ limitBytes: undefined, limit: { value: 10, unit: 'GB' } }));
  assert.equal(viaUnit.normalized.limitBytes, 10e9);
});

test('daily window in Asia/Tehran (UTC+03:30), reset time honoured', () => {
  // 2026-12-26T12:00+03:30 == 08:30Z
  const w = quota.periodWindow(daily(), '2026-12-26T08:30:00Z');
  assert.equal(w.start, '2026-12-25T20:30:00.000Z'); // local midnight
  assert.equal(w.end, '2026-12-26T20:30:00.000Z');
  assert.equal(quota.nextReset(daily(), '2026-12-26T08:30:00Z'), w.end);
  // reset at 06:00 local: before 06:00 belongs to yesterday's window
  const q6 = daily({ reset: { time: '06:00', timezone: 'Asia/Tehran' } });
  const w2 = quota.periodWindow(q6, '2026-12-26T01:30:00Z'); // 05:00 local
  assert.equal(w2.start, '2026-12-25T02:30:00.000Z'); // Dec 25 06:00 local
  assert.equal(w2.end, '2026-12-26T02:30:00.000Z');
});

test('weekly and monthly windows incl. month boundary + clamp', () => {
  const weekly = daily({ period: 'weekly', reset: { time: '00:00', timezone: 'UTC', dayOfWeek: 1 } });
  // 2026-12-26 is a Saturday; window starts Mon 2026-12-21
  const w = quota.periodWindow(weekly, '2026-12-26T12:00:00Z');
  assert.equal(w.start, '2026-12-21T00:00:00.000Z');
  assert.equal(w.end, '2026-12-28T00:00:00.000Z');
  const monthly = daily({ period: 'monthly', reset: { time: '00:00', timezone: 'UTC', dayOfMonth: 15 } });
  const m = quota.periodWindow(monthly, '2026-12-10T12:00:00Z'); // before reset day
  assert.equal(m.start, '2026-11-15T00:00:00.000Z');
  assert.equal(m.end, '2026-12-15T00:00:00.000Z');
  // dayOfMonth 31 clamps in February (2027 not a leap year)
  const clamp = daily({ period: 'monthly', reset: { time: '00:00', timezone: 'UTC', dayOfMonth: 31 } });
  const c = quota.periodWindow(clamp, '2027-02-15T12:00:00Z');
  assert.equal(c.start, '2027-01-31T00:00:00.000Z');
  assert.equal(c.end, '2027-02-28T00:00:00.000Z');
  const c2 = quota.periodWindow(clamp, '2027-03-01T12:00:00Z');
  assert.equal(c2.start, '2027-02-28T00:00:00.000Z');
  assert.equal(c2.end, '2027-03-31T00:00:00.000Z');
  // year boundary
  const y = quota.periodWindow(monthly, '2027-01-05T00:00:00Z');
  assert.equal(y.start, '2026-12-15T00:00:00.000Z');
});

test('evaluate: ok / warning / exceeded, remaining, overflow, actions', () => {
  const now = '2026-12-26T08:30:00Z';
  const ok = quota.evaluateQuota(daily(), { downloadBytes: 4e9, uploadBytes: 1e9 }, now);
  assert.equal(ok.status, 'ok');
  assert.equal(ok.usedBytes, 5e9);
  assert.equal(ok.remainingBytes, 5e9);
  assert.equal(ok.usagePercent, 50);
  assert.equal(ok.action, null);
  const warn = quota.evaluateQuota(daily(), { downloadBytes: 8.5e9, uploadBytes: 0 }, now);
  assert.equal(warn.status, 'warning');
  assert.equal(warn.remainingBytes, 1.5e9);
  const over = quota.evaluateQuota(daily(), { downloadBytes: 12e9, uploadBytes: 1e9 }, now);
  assert.equal(over.status, 'exceeded');
  assert.equal(over.remainingBytes, 0);
  assert.equal(over.overByBytes, 3e9);
  assert.equal(over.usagePercent, 130);
  assert.deepEqual(over.action, { type: 'block', reduceToKbps: null, alternativeWanId: null });
  const reduce = quota.evaluateQuota(daily({ action: 'reduce', reduceToKbps: 512 }),
    { downloadBytes: 10e9, uploadBytes: 0 }, now);
  assert.equal(reduce.status, 'exceeded'); // exactly at limit counts as exceeded
  assert.deepEqual(reduce.action, { type: 'reduce', reduceToKbps: 512, alternativeWanId: null });
  const alt = quota.evaluateQuota(daily({ action: 'alternative', alternativeWanId: 'wan2' }),
    { downloadBytes: 11e9, uploadBytes: 0 }, now);
  assert.equal(alt.action.alternativeWanId, 'wan2');
  const notify = quota.evaluateQuota(daily({ action: 'notify' }), { downloadBytes: 11e9, uploadBytes: 0 }, now);
  assert.equal(notify.action.type, 'notify');
  // direction filters which counters count
  const dl = quota.evaluateQuota(daily({ direction: 'download' }), { downloadBytes: 1e9 }, now);
  assert.equal(dl.status, 'ok');
  assert.equal(dl.usedBytes, 1e9);
});

test('missing counter != 0; stale/invalid counters', () => {
  const now = '2026-12-26T08:30:00Z';
  for (const counter of [null, undefined, {}, { downloadBytes: 5e9 }]) {
    const r = quota.evaluateQuota(daily(), counter, now);
    assert.equal(r.status, 'unknown', JSON.stringify(counter));
    assert.equal(r.usedBytes, null);
    assert.equal(r.remainingBytes, null);
    assert.equal(r.action, null);
  }
  assert.equal(quota.remainingBytes(daily(), null, now), null);
  const stale = quota.evaluateQuota(daily(),
    { downloadBytes: 99e9, uploadBytes: 0, periodStart: '2026-12-20T00:00:00Z' }, now);
  assert.equal(stale.status, 'unknown');
  assert.equal(stale.reason, 'STALE_COUNTER');
  assert.equal(stale.resetDue, true);
  assert.equal(quota.evaluateQuota(daily(), { downloadBytes: -1, uploadBytes: 0 }, now).error, 'INVALID_COUNTER_VALUE');
  assert.equal(quota.evaluateQuota(daily(),
    { downloadBytes: Number.MAX_SAFE_INTEGER, uploadBytes: Number.MAX_SAFE_INTEGER }, now).error, 'INVALID_COUNTER_VALUE');
  assert.equal(quota.evaluateQuota(daily(),
    { downloadBytes: 0, uploadBytes: 0, periodStart: '2999-01-01T00:00:00Z' }, now).error, 'COUNTER_FROM_FUTURE');
  assert.equal(quota.evaluateQuota(daily({ period: 'hourly' }), {}, now).ok, false);
});
