// LAB_ONLY tests: HN-N2 WP06 (Probe Contract), WP07 (7 Health States), WP08 (Scoring), WP09 (Stale/Clock).
// Explicitly tests the Phase 1 critical bug fix: pipeline.cjs + real runProbes() objects AND Number(null)===0!
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSubscription } = require('./parse.cjs');
const { normalizeProbeResult, toFiniteNonNeg } = require('./probe-contract.cjs');
const { runProbes } = require('./probe.cjs');
const { HEALTH_STATES, classifyHealth, scoreQuality, HealthTracker } = require('./health.cjs');
const { createCanonicalProfile } = require('./profile-model.cjs');
const { buildFullRoutingPlan } = require('./pipeline.cjs');

const UUID = '33333333-4444-5555-6666-777777777777';
const PBK = 'D'.repeat(43);

test('WP06: strict probe normalization rejects null, empty string, booleans, NaN, Infinity, and negatives (fixes Number(null)===0 bug)', async () => {
  for (const bad of [null, undefined, '', '   ', false, true, NaN, Infinity, -Infinity, -1, {}, []]) {
    assert.equal(toFiniteNonNeg(bad), null, `should reject ${String(bad)}`);
  }
  assert.equal(toFiniteNonNeg(0), 0);
  assert.equal(toFiniteNonNeg(42.5), 42.5);
  assert.equal(toFiniteNonNeg('55.2'), 55.2);

  // Legacy numeric still supported
  const leg = normalizeProbeResult(45, { fallbackAtMs: 1000 });
  assert.equal(leg.ok, true);
  assert.equal(leg.latencyMs, 45);
  assert.equal(leg.legacy, true);

  // Structured object with null latency MUST fail, never become 0ms
  const badLat = normalizeProbeResult({ ok: true, latencyMs: null, atMs: 1000 });
  assert.equal(badLat.ok, false);
  assert.equal(badLat.errorCategory, 'invalid-latency');

  // runProbes returning { latencyMs: null } or { latencyMs: '' } MUST count as failure
  const n = parseSubscription(`vless://${UUID}@bad.example.com:443?security=tls#Bad`).valid[0];
  const res = await runProbes([n], async () => ({ latencyMs: null }), { samples: 2, nowMs: () => 5000 });
  assert.equal(res.get(n.raw).ok, false);
  assert.equal(res.get(n.raw).errorCategory, 'invalid-latency');
});

test('Phase 1 CRITICAL FIX: pipeline.cjs consumes real runProbes() objects AND prefers clean 70ms over lossy 40ms', async () => {
  const srvA = `vless://${UUID}@a.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=a.example.com#A-Lossy`;
  const srvB = `vless://${UUID}@b.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=b.example.com#B-Clean`;
  const text = `${srvA}\n${srvB}`;
  const nodes = parseSubscription(text).valid;

  const now = 1_000_000;
  // Server A: 40ms, 30% packet loss. Server B: 70ms, 0% packet loss.
  const probes = new Map([
    [nodes[0].raw, { ok: true, latencyMs: 40, jitterMs: 5, lossPct: 30, atMs: now, samples: 10, failures: 3, probeType: 'tcp' }],
    [nodes[1].raw, { ok: true, latencyMs: 70, jitterMs: 3, lossPct: 0, atMs: now, samples: 10, failures: 0, probeType: 'tcp' }],
  ]);

  const plan = buildFullRoutingPlan({ text, nowMs: now, probeResults: probes });
  assert.equal(plan.ok, true);
  assert.equal(plan.summary.nodes[0].host, 'b.example.com', 'clean 70ms MUST beat lossy 40ms/30%');
  assert.equal(plan.summary.nodes[0].healthState, HEALTH_STATES.HEALTHY);
  assert.equal(plan.summary.nodes[1].healthState, HEALTH_STATES.DEGRADED);
  assert.equal(plan.summary.nodes[1].lossPct, 30);
  assert.equal(plan.summary.coreImport.name, 'B-Clean');

  // Verify real runProbes() output works end-to-end inside pipeline.cjs!
  const realProbes = await runProbes(nodes, async (node) => ({
    latencyMs: node.host === 'a.example.com' ? 120 : 50,
  }), { samples: 2, nowMs: () => now, probeType: 'tcp' });
  const plan2 = buildFullRoutingPlan({ text, nowMs: now, probeResults: realProbes });
  assert.equal(plan2.summary.nodes[0].host, 'b.example.com');
  assert.equal(plan2.summary.nodes[0].healthy, true);
  assert.equal(plan2.summary.nodes[0].rttMs, 50);
  assert.equal(plan2.summary.nodes[0].probeType, 'tcp');
});

test('WP07 + WP09: classifies all 7 health states and handles stale/missing/future timestamps', () => {
  const validNode = parseSubscription(`vless://${UUID}@h.example.com:443?security=tls#H`).valid[0];
  const invalidNode = parseSubscription('garbage').invalid[0];
  const prof = createCanonicalProfile(validNode);
  const disabledProf = createCanonicalProfile(validNode, { enabled: false });
  const invalidProf = createCanonicalProfile(invalidNode);
  const now = 500_000;

  assert.equal(classifyHealth(invalidProf, null, { nowMs: now }).state, HEALTH_STATES.INVALID);
  assert.equal(classifyHealth(disabledProf, { ok: true, latencyMs: 10, atMs: now }, { nowMs: now }).state, HEALTH_STATES.DISABLED);
  assert.equal(classifyHealth(prof, null, { nowMs: now }).state, HEALTH_STATES.UNKNOWN);
  assert.equal(classifyHealth(prof, { ok: true, latencyMs: 20 }, { nowMs: now }).state, HEALTH_STATES.STALE); // missing ts
  assert.equal(classifyHealth(prof, { ok: true, latencyMs: 20, atMs: now + 1000 }, { nowMs: now }).state, HEALTH_STATES.STALE); // future ts
  assert.equal(classifyHealth(prof, { ok: true, latencyMs: 20, atMs: now - 600_000 }, { nowMs: now }).state, HEALTH_STATES.STALE); // expired
  assert.equal(classifyHealth(prof, { ok: true, latencyMs: 300, atMs: now }, { nowMs: now }).state, HEALTH_STATES.DEGRADED);
  assert.equal(classifyHealth(prof, { ok: false, lossPct: 100, atMs: now }, { nowMs: now, consecutiveFailures: 3 }).state, HEALTH_STATES.UNREACHABLE);
  assert.equal(classifyHealth(prof, { ok: true, latencyMs: 40, lossPct: 0, jitterMs: 2, atMs: now }, { nowMs: now }).state, HEALTH_STATES.HEALTHY);
});

test('WP08 + Stretch #1/#9: HealthTracker maintains streaks, bounded history, adaptive interval, and score breakdown', () => {
  const node = parseSubscription(`vless://${UUID}@t.example.com:443?security=tls#T`).valid[0];
  const prof = createCanonicalProfile(node);
  const tracker = new HealthTracker({ historyLimit: 5, failureThreshold: 2, recoveryThreshold: 2 });
  for (let i = 0; i < 8; i++) {
    tracker.record(prof, { ok: true, latencyMs: 40, lossPct: 0, jitterMs: 2, atMs: 1000 + i * 1000 }, { nowMs: 1000 + i * 1000 });
  }
  const entry = tracker.get(prof.profileId);
  assert.equal(entry.history.length, 5);
  assert.equal(entry.state, HEALTH_STATES.HEALTHY);
  assert.equal(entry.qualityScore > 80, true);
  assert.ok(entry.scoreBreakdown.lossPenalty === 0);
  assert.equal(tracker.recommendedIntervalMs(prof.profileId, 60_000), 90_000);

  // Scoring profile reliability penalizes loss more heavily than low_latency
  const sLow = scoreQuality({ probe: { ok: true, latencyMs: 50, lossPct: 10, atMs: 10_000 }, nowMs: 10_000, scoringProfile: 'low_latency' });
  const sRel = scoreQuality({ probe: { ok: true, latencyMs: 50, lossPct: 10, atMs: 10_000 }, nowMs: 10_000, scoringProfile: 'reliability' });
  assert.ok(sRel.score < sLow.score);
});
