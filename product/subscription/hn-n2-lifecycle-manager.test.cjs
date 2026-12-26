// LAB_ONLY tests: HN-N2 WP05 (Lifecycle), WP13 (Refresh Integration), WP15 (Integration Contract).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SubscriptionLifecycle } = require('./refresh.cjs');
const { VpnSubscriptionManager, buildServiceEgressContract } = require('./manager.cjs');

const UUID = '44444444-5555-6666-7777-888888888888';
const PBK = 'E'.repeat(43);
const NODE_A = `vless://${UUID}@a.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=a.example.com#DE-Alpha`;
const NODE_B = `vless://${UUID}@b.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=b.example.com#US-Beta`;

test('WP05 + WP13: lifecycle preserves stable IDs, user prefs, LKG on failure, and blocks concurrent refresh', async () => {
  const lc = new SubscriptionLifecycle();
  const imp = lc.importFromText('sub1', `${NODE_A}\n${NODE_B}\nbad-line`, {
    headers: 'upload=10; download=20; total=100; expire=2000',
    nowMs: 5_000_000,
  });
  assert.equal(imp.ok, true);
  assert.equal(imp.uniqueCount, 2);
  assert.equal(imp.invalidCount, 1);
  assert.equal(imp.expired, true);

  const idA = imp.addedIds[0];
  lc.setPreference(idA, { priority: 5, group: 'work', country: 'DE' });

  // Refresh removes Node A and has invalid line -> activeRemoved=true, partial-refresh
  const ref = lc.importFromText('sub1', `${NODE_B}\nalso-bad`, { nowMs: 5_001_000, activeProfileId: idA });
  assert.equal(ref.ok, true);
  assert.equal(ref.reason, 'partial-refresh');
  assert.equal(ref.activeRemoved, true);

  // Node A returns -> SAME stable profileId AND user preferences are preserved!
  const ret = lc.importFromText('sub1', `${NODE_A}\n${NODE_B}`, { nowMs: 5_002_000 });
  assert.equal(ret.addedIds[0], idA);
  assert.equal(lc.getEntry(idA).profile.priority, 5);
  assert.equal(lc.getEntry(idA).profile.group, 'work');

  // Empty/failed refresh keeps last-known-good!
  const badRef = lc.importFromText('sub1', 'garbage-only', { nowMs: 5_003_000 });
  assert.equal(badRef.ok, false);
  assert.equal(badRef.keptLastGood, true);
  assert.equal(lc.allEntries().length, 2);

  // Concurrent single-flight lock prevents overlapping fetches for the same source.
  let release;
  const p1 = lc.refreshSource('sub1', () => new Promise((r) => { release = r; }));
  const p2 = await lc.refreshSource('sub1', async () => NODE_A);
  assert.equal(p2.reason, 'refresh-already-in-flight');
  release(NODE_A);
  const r1 = await p1;
  assert.equal(r1.ok, true);
});

test('WP15: VpnSubscriptionManager exposes full secret-free integration contract and atomic state restore', () => {
  const mgr = new VpnSubscriptionManager({
    selectionPolicy: { minDwellMs: 0, cooldownMs: 0 },
  });
  mgr.importSubscription('main', `${NODE_A}\n${NODE_B}`, { nowMs: 10_000 });
  const list = mgr.listProfiles({ nowMs: 10_000 });
  assert.equal(list.length, 2);
  const idA = list[0].profileId;
  const idB = list[1].profileId;

  mgr.updateProbes({
    [idA]: { ok: true, latencyMs: 40, lossPct: 0, jitterMs: 2, atMs: 10_000 },
    [idB]: { ok: true, latencyMs: 90, lossPct: 0, jitterMs: 3, atMs: 10_000 },
  }, { nowMs: 10_000 });

  const { selection, configBundle } = mgr.selectNow({ nowMs: 10_000 });
  assert.equal(selection.profileId, idA);
  assert.equal(configBundle.engine, 'singbox');
  assert.equal(mgr.getCurrentSelection().profileId, idA);
  assert.equal(mgr.getAvailableCandidates({ nowMs: 10_000 }).length, 2);
  assert.equal(mgr.getHealthSummary(10_000).counts.HEALTHY, 2);
  assert.equal(mgr.getFailoverStatus().activeProfileId, idA);
  assert.ok(mgr.getExplainability().currentSelection);
  assert.ok(Array.isArray(mgr.getValidationErrors()));
  assert.ok(mgr.getRefreshStatus().sources.length === 1);

  // Manual override
  const ov = mgr.setManualOverride(idB, { nowMs: 11_000 });
  assert.equal(ov.profileId, idB);
  assert.equal(ov.reason, 'manual-override');

  // Strict zero-secret check across ALL public integration contract payloads
  const dumped = JSON.stringify([
    mgr.listProfiles({ nowMs: 11_000 }),
    mgr.getHealthSummary(11_000),
    mgr.getCurrentSelection(),
    mgr.getRefreshStatus(),
    mgr.getFailoverStatus(),
    mgr.getExplainability(),
    configBundle.redactedOutbound,
  ]);
  for (const secret of [UUID, PBK, 'vless://']) {
    assert.equal(dumped.includes(secret), false, `integration contract leaked ${secret}`);
  }

  // Export/import policy + corrupted state refusal preserves last-good policy
  const exportedPolicy = mgr.exportPolicy();
  assert.equal(mgr.importPolicy(exportedPolicy).ok, true);
  assert.equal(mgr.importPolicy('{bad json').ok, false);

  const saved = mgr.serializeState();
  assert.equal(mgr.restoreState('{"schema":99}').ok, false);
  assert.equal(mgr.restoreState(saved).ok, true);

  // Stretch #17: service-specific egress contract (zero credentials)
  const windscribeContract = buildServiceEgressContract({
    serviceName: 'Windscribe-US',
    requiredCountry: 'us',
    mode: 'best_quality',
    failPolicy: 'fail_closed',
  });
  assert.equal(windscribeContract.requiredCountry, 'US');
  assert.equal(windscribeContract.failPolicy, 'fail_closed');
});
