// LAB_ONLY tests: HN-N2 WP10 (Hysteresis/Dwell/Cooldown), WP11 (6 Modes), WP12 (Failover FSM).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { selectProfile, FailoverStateMachine } = require('./select.cjs');
const { HEALTH_STATES } = require('./health.cjs');

function mk(id, { score = 80, lat = 50, state = HEALTH_STATES.HEALTHY, priority = 100, enabled = true, group = 'default', country = null, consecutiveSuccesses = 2 } = {}) {
  return {
    profile: { profileId: id, enabled, priority, group, country, validationStatus: 'VALID' },
    health: { state, qualityScore: score, lastProbe: { ok: state === 'HEALTHY' || state === 'DEGRADED', latencyMs: lat }, consecutiveSuccesses, reason: 'ok' },
  };
}

test('WP10: hysteresis, dwell, and cooldown prevent flapping — but real failure bypasses them immediately', () => {
  const a = mk('prf_a', { score: 80, lat: 60 });
  const b = mk('prf_b', { score: 83, lat: 55 }); // only +3 pts better (< 5)

  // Hysteresis keeps A
  let r = selectProfile([a, b], { nowMs: 200_000, currentProfileId: 'prf_a', lastSwitchAtMs: 0, policy: { minImprovementPoints: 5 } });
  assert.equal(r.selected.profile.profileId, 'prf_a');
  assert.equal(r.reason, 'hysteresis-keep-current');

  // Even a much better challenger (+15 pts) respects dwell time while A is healthy
  const c = mk('prf_c', { score: 95, lat: 20 });
  r = selectProfile([a, c], { nowMs: 10_000, currentProfileId: 'prf_a', lastSwitchAtMs: 0, policy: { minDwellMs: 30_000, cooldownMs: 60_000 } });
  assert.equal(r.selected.profile.profileId, 'prf_a');
  assert.equal(r.reason, 'dwell-keep-current');

  // Cooldown also protects healthy A
  r = selectProfile([a, c], { nowMs: 40_000, currentProfileId: 'prf_a', lastSwitchAtMs: 0, policy: { minDwellMs: 30_000, cooldownMs: 60_000 } });
  assert.equal(r.selected.profile.profileId, 'prf_a');
  assert.equal(r.reason, 'cooldown-keep-current');

  // Real failure of A MUST bypass dwell and cooldown immediately!
  const aDead = mk('prf_a', { state: HEALTH_STATES.UNREACHABLE, score: null });
  r = selectProfile([aDead, c], { nowMs: 5_000, currentProfileId: 'prf_a', lastSwitchAtMs: 0, policy: { minDwellMs: 30_000, cooldownMs: 60_000 } });
  assert.equal(r.selected.profile.profileId, 'prf_c');
  assert.equal(r.reason, 'current-failed-failover');
  assert.equal(r.switched, true);
});

test('WP11: supports all 6 selection modes, excludes disabled, and breaks ties deterministically', () => {
  const p1 = mk('prf_1', { score: 75, lat: 30, priority: 50, country: 'US' });
  const p2 = mk('prf_2', { score: 90, lat: 70, priority: 10, country: 'DE' });
  const p3 = mk('prf_3', { score: 99, lat: 10, enabled: false });

  assert.equal(selectProfile([p1, p2, p3], { policy: { mode: 'best_quality' } }).selected.profile.profileId, 'prf_2');
  assert.equal(selectProfile([p1, p2, p3], { policy: { mode: 'lowest_latency' } }).selected.profile.profileId, 'prf_1');
  assert.equal(selectProfile([p1, p2, p3], { policy: { mode: 'priority' } }).selected.profile.profileId, 'prf_2');
  assert.equal(selectProfile([p1, p2, p3], { policy: { mode: 'preferred', preferredProfileId: 'prf_1' } }).selected.profile.profileId, 'prf_1');
  assert.equal(selectProfile([p1, p2, p3], { policy: { mode: 'manual', preferredProfileId: 'prf_1' } }).selected.profile.profileId, 'prf_1');
  assert.equal(selectProfile([p1, p2, p3], { policy: { mode: 'manual', preferredProfileId: 'prf_3' } }).selected, null);
  assert.equal(selectProfile([p1, p2, p3], { policy: { mode: 'best_quality', preferredCountry: 'US' } }).selected.profile.profileId, 'prf_1');

  // Equal scores: deterministic by profileId regardless of input order
  const t1 = mk('prf_alpha', { score: 80 });
  const t2 = mk('prf_beta', { score: 80 });
  assert.equal(selectProfile([t2, t1]).selected.profile.profileId, 'prf_alpha');
  assert.equal(selectProfile([t1, t2]).selected.profile.profileId, 'prf_alpha');
});

test('WP12: FailoverStateMachine defaults strictly to fail-closed and recovers cleanly', () => {
  const fsm = new FailoverStateMachine({ failPolicy: 'fail_closed', minDwellMs: 0, cooldownMs: 0 });
  const a = mk('prf_a', { score: 90 });
  const b = mk('prf_b', { score: 70 });

  let r = fsm.evaluate([a, b], { nowMs: 1000 });
  assert.equal(r.state, 'HEALTHY');
  assert.equal(r.activeProfileId, 'prf_a');
  assert.equal(r.egressAction, 'forward_vpn');

  // Active fails -> immediate switch to B
  r = fsm.evaluate([mk('prf_a', { state: HEALTH_STATES.UNREACHABLE, score: null }), b], { nowMs: 2000 });
  assert.equal(r.activeProfileId, 'prf_b');
  assert.equal(r.switched, true);
  assert.equal(fsm.switchCount, 1);

  // All fail -> NO_CANDIDATE + block_fail_closed (zero direct WAN leak!)
  r = fsm.evaluate([
    mk('prf_a', { state: HEALTH_STATES.UNREACHABLE, score: null }),
    mk('prf_b', { state: HEALTH_STATES.STALE, score: null }),
  ], { nowMs: 3000 });
  assert.equal(r.state, 'NO_CANDIDATE');
  assert.equal(r.egressAction, 'block_fail_closed');

  // Recovery
  r = fsm.evaluate([a, b], { nowMs: 4000 });
  assert.equal(r.activeProfileId, 'prf_a');
  assert.equal(r.egressAction, 'forward_vpn');
});
