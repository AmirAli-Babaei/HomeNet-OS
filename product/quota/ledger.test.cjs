// LAB_ONLY tests: Backlog B9 persistent quota ledger, reboot recovery, IPv6 parity, soft throttle.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createLedger,
  recordSample,
  summarizeDevice,
  evaluateQuota,
  serializeLedger,
  deserializeLedger,
} = require('./ledger.cjs');

const DAY1 = Date.UTC(2026, 11, 25, 20, 0, 0); // 2026-12-25 23:30 Tehran (+03:30)
const DAY2_TEHRAN = Date.UTC(2026, 11, 25, 21, 0, 0); // 2026-12-26 00:30 Tehran (+03:30)
const NEXT_MONTH = Date.UTC(2027, 0, 1, 10, 0, 0);

test('tracks IPv4 and IPv6 equally and survives simulated reboot without double-counting', () => {
  let l = createLedger(DAY1, 210);
  // First observation: 1000 down4, 200 up4, 500 down6, 100 up6 -> total 1800
  l = recordSample(l, 'd1', { down4: 1000, up4: 200, down6: 500, up6: 100 }, { nowMs: DAY1 }).ledger;
  assert.deepEqual(summarizeDevice(l, 'd1').day, {
    downBytes: 1500, upBytes: 300, ipv4Bytes: 1200, ipv6Bytes: 600, totalBytes: 1800,
  });

  // Normal monotonic increment: +500 down4, +200 down6 -> delta 700, total 2500
  const r2 = recordSample(l, 'd1', { down4: 1500, up4: 200, down6: 700, up6: 100 }, { nowMs: DAY1 + 5000 });
  assert.equal(r2.delta.down4, 500);
  assert.equal(r2.delta.down6, 200);
  assert.equal(summarizeDevice(r2.ledger, 'd1').day.totalBytes, 2500);

  // Persist & reload across reboot; kernel counters reset to small values.
  const restored = deserializeLedger(serializeLedger(r2.ledger));
  const afterReboot = recordSample(restored, 'd1', { down4: 300, up4: 50, down6: 100, up6: 25 }, { nowMs: DAY1 + 10000 });
  assert.deepEqual(afterReboot.delta, { down4: 300, up4: 50, down6: 100, up6: 25 });
  assert.equal(summarizeDevice(afterReboot.ledger, 'd1').day.totalBytes, 2975);
  assert.equal(summarizeDevice(afterReboot.ledger, 'd1').month.totalBytes, 2975);
});

test('explicit reboot flag counts counter even when post-reboot value equals prior value', () => {
  let l = createLedger(DAY1, 0);
  l = recordSample(l, 'd1', { down4: 100, up4: 0, down6: 0, up6: 0 }, { nowMs: DAY1 }).ledger;
  const r2 = recordSample(l, 'd1', { down4: 100, up4: 0, down6: 0, up6: 0 }, { nowMs: DAY1 + 1000, reboot: true });
  assert.equal(summarizeDevice(r2.ledger, 'd1').day.totalBytes, 200);
});

test('daily and monthly rollover honor UTC offset', () => {
  let l = createLedger(DAY1, 210);
  l = recordSample(l, 'd1', { down4: 1000, up4: 0, down6: 0, up6: 0 }, { nowMs: DAY1 }).ledger;

  // Crosses midnight in Tehran (+03:30) -> day resets, month keeps 1000!
  l = recordSample(l, 'd1', { down4: 1200, up4: 0, down6: 0, up6: 0 }, { nowMs: DAY2_TEHRAN }).ledger;
  assert.equal(summarizeDevice(l, 'd1').day.totalBytes, 200);
  assert.equal(summarizeDevice(l, 'd1').month.totalBytes, 1200);

  // Next month resets both day and month.
  l = recordSample(l, 'd1', { down4: 1500, up4: 0, down6: 0, up6: 0 }, { nowMs: NEXT_MONTH }).ledger;
  assert.equal(summarizeDevice(l, 'd1').day.totalBytes, 300);
  assert.equal(summarizeDevice(l, 'd1').month.totalBytes, 300);
});

test('evaluateQuota transitions ok -> soft_throttle -> quota_exceeded', () => {
  assert.equal(evaluateQuota(500, 0).state, 'ok');
  assert.equal(evaluateQuota(799, 1000).state, 'ok');
  assert.deepEqual(evaluateQuota(800, 1000, { softPct: 80, softThrottleKbit: 256 }), {
    state: 'soft_throttle', usedBytes: 800, limitBytes: 1000, remainingBytes: 200, pctUsed: 80, throttleKbit: 256,
  });
  assert.deepEqual(evaluateQuota(1200, 1000), {
    state: 'quota_exceeded', usedBytes: 1200, limitBytes: 1000, remainingBytes: 0, pctUsed: 100, throttleKbit: 0,
  });
});

test('rejects corrupt ledger JSON and negative counters', () => {
  assert.throws(() => deserializeLedger('{"schema":99}'), /INVALID_LEDGER/);
  const l = createLedger(DAY1, 0);
  assert.throws(() => recordSample(l, 'd1', { down4: -1, up4: 0, down6: 0, up6: 0 }, { nowMs: DAY1 }), TypeError);
});

test('rejects prototype-polluting device IDs and preserves totals on backward clock skew', () => {
  let l = createLedger(DAY2_TEHRAN, 210);
  for (const bad of ['__proto__', 'constructor', 'prototype']) {
    assert.throws(() => recordSample(l, bad, { down4: 1, up4: 0, down6: 0, up6: 0 }, { nowMs: DAY2_TEHRAN }), TypeError);
    assert.throws(() => summarizeDevice(l, bad), TypeError);
    assert.throws(() => deserializeLedger(JSON.stringify({ schema: 1, devices: { [bad]: {} }, lastSeen: {} })), /INVALID_LEDGER/);
  }
  l = recordSample(l, 'd1', { down4: 500, up4: 100, down6: 0, up6: 0 }, { nowMs: DAY2_TEHRAN }).ledger;
  // Backward jump (pre-NTP clock) must NOT reset today's or month's usage.
  l = recordSample(l, 'd1', { down4: 600, up4: 100, down6: 0, up6: 0 }, { nowMs: DAY1 }).ledger;
  assert.equal(summarizeDevice(l, 'd1').day.totalBytes, 700);
  assert.equal(summarizeDevice(l, 'd1').month.totalBytes, 700);
});
