// LAB_ONLY tests: WAN provenance, multi-WAN, bonding, accounting, quota,
// and the injected runtime adapter (UNAVAILABLE without one).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeWanState, normalizeWanStates,
  validateMultiWanConfig, detectMultiWanConflicts, previewMultiWan,
  classifyBondingMode, validateBondingConfig, kernelSupportGate, BONDING_MODE_INFO,
  createAccountingLedger, applyCounterSample, exportAccounting,
  validateQuotaPersistence, serializeQuotaPersistence, deserializeQuotaPersistence, evaluateQuota,
  createWanIntegration,
} = require('./wan-integration.cjs');

const NOW = Date.parse('2026-12-26T12:00:00Z');
const wan = (over = {}) => normalizeWanState({
  id: 'wan1', name: 'Fiber', type: 'fiber', enabled: true, linkUp: true,
  health: 'healthy', ipv4: '203.0.113.2', gateway: '203.0.113.1',
  dns: ['1.1.1.1', 'bogus'], latencyMs: 8, lossPercent: 0,
  counters: { rxBytes: 1000, txBytes: 500 }, observedAt: NOW - 1000, source: 'adapter',
  ...over,
}, { now: NOW });

/* provenance */
test('fresh timestamped WAN is LIVE; fields sanitized, nothing invented', () => {
  const w = wan();
  assert.equal(w.provenance, 'LIVE');
  assert.equal(w.health, 'HEALTHY');
  assert.deepEqual(w.dns, ['1.1.1.1']);
  assert.ok(w.warnings.includes('INVALID_DNS_ENTRY'));
  assert.equal(w.ipv6, null);
  assert.equal(w.ageMs, 1000);
});
test('old, untimestamped and future-skewed WANs are STALE, never LIVE', () => {
  assert.equal(wan({ observedAt: NOW - 120000 }).provenance, 'STALE');
  const noTs = wan({ observedAt: undefined });
  assert.equal(noTs.provenance, 'STALE');
  assert.ok(noTs.warnings.includes('OBSERVED_AT_MISSING'));
  const future = wan({ observedAt: NOW + 3600000 });
  assert.equal(future.provenance, 'STALE');
  assert.ok(future.warnings.includes('CLOCK_SKEW_FUTURE_TIMESTAMP'));
  assert.equal(wan({ observedAt: NOW - 30000 }).provenance, 'LIVE'); // boundary
});
test('absent/invalid/declared-unavailable WAN is UNAVAILABLE with null measurements', () => {
  for (const raw of [null, undefined, 42, {}, { id: 'bad id!' }]) {
    assert.equal(normalizeWanState(raw, { now: NOW }).provenance, 'UNAVAILABLE');
  }
  const w = wan({ available: false });
  assert.equal(w.provenance, 'UNAVAILABLE');
  assert.equal(w.id, 'wan1');
  assert.equal(w.ipv4, null);
  assert.equal(w.health, 'UNKNOWN');
});
test('WAN list provenance aggregates honestly and de-duplicates ids', () => {
  assert.equal(normalizeWanStates(null, { now: NOW }).provenance, 'UNAVAILABLE');
  assert.equal(normalizeWanStates([], { now: NOW }).provenance, 'UNAVAILABLE');
  const mixed = normalizeWanStates([
    { id: 'a', linkUp: true, observedAt: NOW },
    { id: 'b', linkUp: true, observedAt: NOW - 999999 },
    { id: 'a', linkUp: true, observedAt: NOW },
  ], { now: NOW });
  assert.equal(mixed.provenance, 'STALE');
  assert.equal(mixed.wans.length, 2);
  assert.ok(mixed.warnings.includes('DUPLICATE_WAN_ID:a'));
});

/* multi-WAN validate/conflict/preview */
const FAILOVER = {
  mode: 'failover',
  members: [
    { wanId: 'wan1', priority: 1, role: 'primary' },
    { wanId: 'wan2', priority: 2, role: 'backup' },
  ],
  failover: { healthCheckIntervalMs: 5000, downThreshold: 3, upThreshold: 2, hysteresisMs: 10000, cooldownMs: 60000, failback: true },
};
test('valid failover config normalizes with order, hysteresis and cooldown', () => {
  const v = validateMultiWanConfig(FAILOVER);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.deepEqual(v.value.failoverOrder, ['wan1', 'wan2']);
  assert.equal(v.value.failover.hysteresisMs, 10000);
  assert.equal(v.value.failover.cooldownMs, 60000);
  assert.equal(v.value.isBonding, false);
});
test('conflicts: duplicate WAN/priority, multiple primary, primary not first, unknown WAN', () => {
  const codes = (cfg, opts) => detectMultiWanConflicts(cfg, opts).map((c) => c.code);
  assert.ok(codes({ mode: 'failover', members: [{ wanId: 'a', priority: 1 }, { wanId: 'a', priority: 2 }] }).includes('DUPLICATE_WAN'));
  assert.ok(codes({ mode: 'failover', members: [{ wanId: 'a', priority: 1 }, { wanId: 'b', priority: 1 }] }).includes('DUPLICATE_PRIORITY'));
  assert.ok(codes({ mode: 'failover', members: [
    { wanId: 'a', priority: 1, role: 'primary' }, { wanId: 'b', priority: 2, role: 'primary' }] }).includes('MULTIPLE_PRIMARY'));
  assert.ok(codes({ mode: 'failover', members: [
    { wanId: 'a', priority: 2, role: 'primary' }, { wanId: 'b', priority: 1 }] }).includes('PRIMARY_NOT_HIGHEST_PRIORITY'));
  assert.ok(codes(FAILOVER, { knownWanIds: ['wan1'] }).includes('UNKNOWN_WAN'));
  assert.ok(codes({ mode: 'single', members: [{ wanId: 'a' }, { wanId: 'b' }] }).includes('SINGLE_WITH_MULTIPLE_ENABLED'));
  assert.ok(codes({ mode: 'failover', members: [{ wanId: 'a' }] }).includes('NEEDS_TWO_ENABLED_WANS'));
  assert.equal(validateMultiWanConfig({ mode: 'bonding', members: FAILOVER.members }).ok, false);
});
test('conflicts: weight misuse and flap-prone hysteresis/cooldown', () => {
  const w = validateMultiWanConfig({ mode: 'weighted', members: [
    { wanId: 'a', weight: 0 }, { wanId: 'b', weight: 0 }] });
  assert.equal(w.ok, false);
  assert.ok(w.conflicts.some((c) => c.code === 'ALL_WEIGHTS_ZERO'));
  const ignored = validateMultiWanConfig({ mode: 'failover', members: [
    { wanId: 'a', priority: 1, weight: 5 }, { wanId: 'b', priority: 2 }] });
  assert.equal(ignored.ok, true); // warning-level conflict only
  assert.ok(ignored.conflicts.some((c) => c.code === 'WEIGHT_IGNORED_IN_FAILOVER' && c.severity === 'warning'));
  const flap = validateMultiWanConfig({ ...FAILOVER, failover: { cooldownMs: 0, failback: true, upThreshold: 1, hysteresisMs: 0 } });
  assert.equal(flap.ok, false);
  assert.ok(flap.conflicts.some((c) => c.code === 'FAILBACK_WITHOUT_COOLDOWN'));
  assert.ok(flap.conflicts.some((c) => c.code === 'WEAK_HYSTERESIS'));
  assert.equal(validateMultiWanConfig({ mode: 'failover', members: [
    { wanId: 'a', priority: 0 }, { wanId: 'b', priority: 2 }] }).ok, false);
  assert.equal(validateMultiWanConfig({ mode: 'weighted', members: [
    { wanId: 'a', weight: -1 }, { wanId: 'b', weight: 1 }] }).ok, false);
});
test('preview selects by priority, excludes DOWN/STALE/UNAVAILABLE, never applies', () => {
  const states = [wan(), wan({ id: 'wan2', name: 'Cell', type: 'cellular' })];
  const p = previewMultiWan(FAILOVER, states, { now: NOW });
  assert.equal(p.applied, false); assert.equal(p.dryRun, true);
  assert.equal(p.selectedWanId, 'wan1');
  const down = previewMultiWan(FAILOVER, [wan({ linkUp: false, health: 'down' }), states[1]], { now: NOW });
  assert.equal(down.selectedWanId, 'wan2');
  assert.deepEqual(down.excluded, [{ wanId: 'wan1', reason: 'WAN_DOWN' }]);
  const stale = previewMultiWan(FAILOVER, [wan({ observedAt: NOW - 999999 }), states[1]], { now: NOW });
  assert.equal(stale.selectedWanId, 'wan2');
  assert.equal(stale.excluded[0].reason, 'WAN_STATE_STALE');
  assert.equal(previewMultiWan(FAILOVER, [wan({ observedAt: NOW - 999999 }), states[1]],
    { now: NOW, allowStale: true }).selectedWanId, 'wan1');
  const disabled = previewMultiWan(FAILOVER, [wan({ enabled: false }), states[1]], { now: NOW });
  assert.equal(disabled.selectedWanId, 'wan2');
  assert.deepEqual(disabled.excluded, [{ wanId: 'wan1', reason: 'WAN_DISABLED' }]);
  const none = previewMultiWan(FAILOVER, [], { now: NOW });
  assert.equal(none.status, 'UNAVAILABLE'); assert.equal(none.selectedWanId, null);
});
test('preview weighted shares are normalized percents of eligible WANs only', () => {
  const cfg = { mode: 'weighted', members: [{ wanId: 'wan1', weight: 3 }, { wanId: 'wan2', weight: 1 }] };
  const p = previewMultiWan(cfg, [wan(), wan({ id: 'wan2' })], { now: NOW });
  assert.deepEqual(p.shares.map((s) => [s.wanId, s.sharePercent]), [['wan1', 75], ['wan2', 25]]);
  const oneDown = previewMultiWan(cfg, [wan(), wan({ id: 'wan2', health: 'down', linkUp: false })], { now: NOW });
  assert.deepEqual(oneDown.shares.map((s) => s.sharePercent), [100]);
});

/* bonding distinction + kernel gate */
test('load-balancing and active-backup are never labelled true bonding', () => {
  for (const mode of ['load-balancing', 'active-backup', 'disabled']) {
    const c = classifyBondingMode(mode);
    assert.equal(c.isTrueBonding, false, mode);
    assert.equal(c.aggregatesSingleFlow, false, mode);
    assert.ok(!/true bonding/i.test(c.label), c.label);
  }
  assert.equal(classifyBondingMode('lb').mode, 'load-balancing');
  assert.equal(classifyBondingMode('lb').isTrueBonding, false);
  for (const mode of ['mptcp', 'userspace']) {
    assert.equal(BONDING_MODE_INFO[mode].isTrueBonding, true, mode);
    assert.equal(BONDING_MODE_INFO[mode].aggregatesSingleFlow, true, mode);
  }
  assert.notEqual(BONDING_MODE_INFO.mptcp.transport, BONDING_MODE_INFO.userspace.transport);
  // Bare "bonding" is an ambiguous claim, not a mode.
  assert.equal(classifyBondingMode('bonding').ambiguous, true);
  assert.equal(validateBondingConfig({ mode: 'bonding', members: ['a', 'b'] }).ok, false);
  const claim = validateBondingConfig(
    { mode: 'load-balancing', claimTrueBonding: true, members: ['a', 'b'] },
    { kernel: { features: { multipathRouting: true } } });
  assert.equal(claim.ok, false);
  assert.ok(claim.conflicts.some((c) => c.code === 'LOAD_BALANCING_IS_NOT_BONDING'));
});
test('kernel gate: explicit feature, version rule for MPTCP, unknown fails closed', () => {
  assert.equal(kernelSupportGate('mptcp', { features: { mptcp: true } }).allowed, true);
  assert.equal(kernelSupportGate('mptcp', { version: '5.10.1', features: { mptcp: false } }).allowed, false);
  assert.equal(kernelSupportGate('mptcp', { version: '4.19.0' }).status, 'UNSUPPORTED');
  assert.equal(kernelSupportGate('mptcp', { version: '6.1.0' }).allowed, true);
  const unknown = kernelSupportGate('mptcp', {});
  assert.equal(unknown.allowed, false); assert.equal(unknown.status, 'UNKNOWN');
  // A device model name proves nothing about the kernel.
  assert.equal(kernelSupportGate('mptcp', { device: 'D5H-EA62', model: 'ZLT X28' }).allowed, false);
  assert.equal(kernelSupportGate('userspace', { features: { tun: true } }).allowed, true);
  assert.equal(kernelSupportGate('userspace', { version: '6.1.0' }).allowed, false);
  assert.equal(kernelSupportGate('load-balancing', { features: { multipathRouting: true } }).allowed, true);
  assert.equal(kernelSupportGate('active-backup', {}).allowed, true);
});
test('bonding validation requires members, endpoint for aggregation, passing gate', () => {
  const kernel = { version: '6.1.0', features: { mptcp: true, tun: true, multipathRouting: true } };
  const ok = validateBondingConfig(
    { mode: 'mptcp', members: ['wan1', 'wan2'], endpoint: { host: '198.51.100.9', port: 443 } }, { kernel });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.value.isTrueBonding, true);
  assert.equal(validateBondingConfig({ mode: 'mptcp', members: ['wan1', 'wan2'] }, { kernel }).ok, false);
  assert.equal(validateBondingConfig({ mode: 'userspace', members: ['wan1'], endpoint: '198.51.100.9' }, { kernel }).ok, false);
  const blocked = validateBondingConfig(
    { mode: 'mptcp', members: ['wan1', 'wan2'], endpoint: '198.51.100.9' }, { kernel: { version: '4.19.0' } });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.conflicts.some((c) => c.code === 'KERNEL_UNSUPPORTED'));
  const lb = validateBondingConfig({ mode: 'load-balancing', members: ['wan1', 'wan2'] }, { kernel });
  assert.equal(lb.ok, true);
  assert.equal(lb.value.isTrueBonding, false);
  assert.ok(!/bonding/i.test(lb.value.effectiveLabel));
});

/* accounting */
const sample = (over = {}) => ({
  sampleId: 's1', subjectId: 'dev1', wanId: 'wan1',
  rxBytes: 1000, txBytes: 400, observedAt: NOW, bootId: 'boot-a', ...over,
});
test('accounting: first sample is a baseline, deltas accumulate, input not mutated', () => {
  const empty = createAccountingLedger();
  const r1 = applyCounterSample(empty, sample());
  assert.deepEqual(r1.delta, { rxBytes: 0, txBytes: 0 });
  assert.ok(r1.events.includes('BASELINE'));
  assert.deepEqual(empty.subjects, {});
  const r2 = applyCounterSample(r1.ledger, sample({ sampleId: 's2', rxBytes: 1600, txBytes: 900, observedAt: NOW + 1000 }));
  assert.deepEqual(r2.delta, { rxBytes: 600, txBytes: 500 });
  const row = JSON.parse(exportAccounting(r2.ledger, 'json', { now: NOW })).rows[0];
  assert.equal(row.totalBytes, 1100);
});
test('accounting: duplicate sample id and out-of-order sample never double-count', () => {
  let r = applyCounterSample(createAccountingLedger(), sample());
  r = applyCounterSample(r.ledger, sample({ sampleId: 's2', rxBytes: 2000, txBytes: 800, observedAt: NOW + 1000 }));
  const dup = applyCounterSample(r.ledger, sample({ sampleId: 's2', rxBytes: 2000, txBytes: 800, observedAt: NOW + 2000 }));
  assert.equal(dup.counted, false);
  assert.ok(dup.events.includes('DUPLICATE_SAMPLE'));
  const ooo = applyCounterSample(r.ledger, sample({ sampleId: 's3', rxBytes: 9999, txBytes: 9999, observedAt: NOW + 500 }));
  assert.equal(ooo.counted, false);
  assert.ok(ooo.events.includes('OUT_OF_ORDER_SAMPLE'));
  const row = JSON.parse(exportAccounting(ooo.ledger, 'json', { now: NOW })).rows[0];
  assert.equal(row.rxBytes, 1000); assert.equal(row.txBytes, 400);
});
test('accounting: counter reset on new boot counts from zero; same-boot decrease counts nothing', () => {
  let r = applyCounterSample(createAccountingLedger(), sample({ rxBytes: 5000, txBytes: 2000 }));
  r = applyCounterSample(r.ledger, sample({ sampleId: 's2', rxBytes: 300, txBytes: 100, observedAt: NOW + 1000, bootId: 'boot-b' }));
  assert.deepEqual(r.delta, { rxBytes: 300, txBytes: 100 });
  assert.ok(r.events.includes('COUNTER_RESET'));
  const weird = applyCounterSample(r.ledger, sample({ sampleId: 's3', rxBytes: 10, txBytes: 5, observedAt: NOW + 2000, bootId: 'boot-b' }));
  assert.deepEqual(weird.delta, { rxBytes: 0, txBytes: 0 });
  assert.ok(weird.events.includes('COUNTER_DECREASE_SAME_BOOT'));
  // After rebasing, normal growth counts again.
  const after = applyCounterSample(weird.ledger, sample({ sampleId: 's4', rxBytes: 60, txBytes: 25, observedAt: NOW + 3000, bootId: 'boot-b' }));
  assert.deepEqual(after.delta, { rxBytes: 50, txBytes: 20 });
});
test('accounting: 32-bit counter wrap is counted once', () => {
  let r = applyCounterSample(createAccountingLedger(),
    sample({ rxBytes: 4294967200, txBytes: 0, counterBits: 32 }));
  r = applyCounterSample(r.ledger,
    sample({ sampleId: 's2', rxBytes: 50, txBytes: 10, observedAt: NOW + 1000, counterBits: 32 }));
  assert.equal(r.delta.rxBytes, 146); // (2^32 - 4294967200) + 50
  assert.ok(r.events.includes('COUNTER_WRAP'));
  assert.equal(applyCounterSample(createAccountingLedger(), sample({ rxBytes: -1 })).counted, false);
});
test('accounting export CSV escapes and neutralizes formulas; JSON has totals', () => {
  let r = applyCounterSample(createAccountingLedger(), sample({ subjectId: '=evil,"x"' }));
  r = applyCounterSample(r.ledger, sample({ sampleId: 's2', subjectId: '=evil,"x"', rxBytes: 1100, txBytes: 400, observedAt: NOW + 1 }));
  const csv = exportAccounting(r.ledger, 'csv');
  assert.ok(csv.startsWith('subjectId,wanId,rxBytes,txBytes,totalBytes,samples,resets,lastObservedAt\n'));
  assert.ok(csv.includes(`"'=evil,""x""",wan1,100,0,100,2,0,`), csv);
  const json = JSON.parse(exportAccounting(r.ledger, 'json', { now: NOW }));
  assert.equal(json.totals.totalBytes, 100);
  assert.throws(() => exportAccounting(r.ledger, 'xml'), RangeError);
});

/* quota persistence + thresholds */
const QUOTA_DOC = {
  version: 1,
  quotas: [{
    id: 'q1', subjectId: 'dev1', wanId: 'wan1', limitBytes: 1000, usedBytes: 820,
    period: 'monthly', periodStart: '2026-12-01T00:00:00Z', resetAt: '2027-01-01T00:00:00Z',
    warningThresholds: [95, 50, 80, 80], action: 'notify', updatedAt: '2026-12-26T00:00:00Z',
  }],
};
test('quota persistence shape validates, thresholds sorted/deduped, round-trips', () => {
  const v = validateQuotaPersistence(QUOTA_DOC);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.deepEqual(v.value.quotas[0].warningThresholds, [50, 80, 95]);
  assert.ok(v.warnings.some((w) => w.code === 'WARNING_THRESHOLDS_NORMALIZED'));
  const back = deserializeQuotaPersistence(serializeQuotaPersistence(v.value));
  assert.equal(back.ok, true);
  assert.deepEqual(back.value, v.value);
});
test('corrupt quota persistence is UNAVAILABLE, never zeroed usage', () => {
  for (const bad of ['{nope', null, { version: 2, quotas: [] },
    { version: 1, quotas: [{ id: 'q', subjectId: 'd', limitBytes: 0, usedBytes: 5, resetAt: '2027-01-01' }] },
    { version: 1, quotas: [{ id: 'q', subjectId: 'd', limitBytes: 100, usedBytes: -1, resetAt: '2027-01-01' }] },
    { version: 1, quotas: [{ id: 'q', subjectId: 'd', limitBytes: 100, usedBytes: 5, resetAt: '2027-01-01', warningThresholds: [100] }] },
  ]) {
    const v = validateQuotaPersistence(bad);
    assert.equal(v.ok, false);
    assert.equal(v.value, null);
    assert.equal(v.provenance, 'UNAVAILABLE');
  }
  assert.throws(() => serializeQuotaPersistence({ version: 1, quotas: 'x' }), TypeError);
});
test('quota evaluation: warning thresholds, exceeded, reset-due, unavailable', () => {
  const q = validateQuotaPersistence(QUOTA_DOC).value.quotas[0];
  const e = evaluateQuota(q, { now: NOW });
  assert.equal(e.status, 'WARNING');
  assert.equal(e.percentUsed, 82);
  assert.deepEqual(e.crossedThresholds, [50, 80]);
  assert.equal(e.highestCrossedThreshold, 80);
  assert.equal(e.nextThreshold, 95);
  assert.equal(e.remainingBytes, 180);
  assert.equal(evaluateQuota({ ...q, usedBytes: 100 }, { now: NOW }).status, 'OK');
  assert.equal(evaluateQuota({ ...q, usedBytes: 1500 }, { now: NOW }).status, 'EXCEEDED');
  const due = evaluateQuota(q, { now: Date.parse('2027-01-02T00:00:00Z') });
  assert.equal(due.status, 'RESET_DUE');
  assert.equal(due.usedBytes, 820); // not auto-zeroed
  assert.equal(evaluateQuota(null).status, 'UNAVAILABLE');
  assert.equal(evaluateQuota({ limitBytes: 0, usedBytes: 0 }).status, 'UNAVAILABLE');
});

/* injected runtime adapter */
test('no adapter: state and apply are UNAVAILABLE, nothing fabricated or applied', async () => {
  const gw = createWanIntegration({ now: NOW });
  assert.equal(gw.hasRuntimeAdapter, false);
  const states = await gw.getWanStates();
  assert.equal(states.provenance, 'UNAVAILABLE');
  assert.deepEqual(states.wans, []);
  const applied = await gw.applyMultiWan(FAILOVER);
  assert.equal(applied.ok, false);
  assert.equal(applied.applied, false);
  assert.equal(applied.code, 'RUNTIME_ADAPTER_UNAVAILABLE');
  const bonding = await gw.applyBonding(
    { mode: 'mptcp', members: ['wan1', 'wan2'], endpoint: '198.51.100.9' },
    { features: { mptcp: true } });
  assert.equal(bonding.applied, false);
  assert.equal(bonding.code, 'RUNTIME_ADAPTER_UNAVAILABLE');
});
test('adapter data is normalized with provenance; apply reaches adapter only when valid', async () => {
  const calls = [];
  const gw = createWanIntegration({
    now: NOW,
    adapter: {
      getWanStates: async () => [{ id: 'wan1', linkUp: true, observedAt: NOW - 500 },
        { id: 'wan2', linkUp: true, observedAt: NOW - 999999 }],
      applyMultiWan: async (value) => { calls.push(value.mode); return { ok: true }; },
    },
  });
  const states = await gw.getWanStates();
  assert.equal(states.wans[0].provenance, 'LIVE');
  assert.equal(states.wans[1].provenance, 'STALE');
  assert.equal(states.provenance, 'STALE');
  const bad = await gw.applyMultiWan({ mode: 'failover', members: [{ wanId: 'wan1' }] });
  assert.equal(bad.applied, false);
  assert.deepEqual(calls, []); // invalid config never reaches the adapter
  const good = await gw.applyMultiWan(FAILOVER);
  assert.equal(good.applied, true);
  assert.deepEqual(calls, ['failover']);
});
test('throwing or lying adapter yields UNAVAILABLE, not a fake success', async () => {
  const throwing = createWanIntegration({
    now: NOW,
    adapter: { getWanStates: () => { throw new Error('secret detail'); },
      applyMultiWan: () => { throw new Error('secret detail'); } },
  });
  assert.equal((await throwing.getWanStates()).code, 'RUNTIME_ADAPTER_ERROR');
  const r = await throwing.applyMultiWan(FAILOVER);
  assert.equal(r.applied, false);
  assert.ok(!JSON.stringify(r).includes('secret detail'));
  const lying = createWanIntegration({ now: NOW, adapter: { applyMultiWan: async () => ({}) } });
  assert.equal((await lying.applyMultiWan(FAILOVER)).code, 'RUNTIME_ADAPTER_BAD_RESPONSE');
});
test('bonding apply is kernel-gated before the adapter; unknown kernel blocks', async () => {
  const calls = [];
  const gw = createWanIntegration({
    now: NOW,
    adapter: { applyBonding: async () => { calls.push(1); return { ok: true }; } },
  });
  const blocked = await gw.applyBonding({ mode: 'mptcp', members: ['wan1', 'wan2'], endpoint: '198.51.100.9' });
  assert.equal(blocked.applied, false); // no kernel info anywhere -> fail closed
  assert.deepEqual(calls, []);
  const ok = await gw.applyBonding(
    { mode: 'load-balancing', members: ['wan1', 'wan2'] },
    { features: { multipathRouting: true } });
  assert.equal(ok.applied, true);
  assert.equal(ok.value.isTrueBonding, false);
  assert.deepEqual(calls, [1]);
});
