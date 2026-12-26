// LAB_ONLY: Intelligent VPN Health Classifier, Explainable Quality Scorer,
// Stale-Data/Clock Guard, and Local-Only Health History (WP07, WP08, WP09 + Stretch #1/#8/#9).
// Pure deterministic functions (clock injected via `nowMs`). Zero network, zero secret leaks.
'use strict';

const { normalizeProbeResult } = require('./probe-contract.cjs');

const HEALTH_STATES = Object.freeze({
  HEALTHY: 'HEALTHY',
  DEGRADED: 'DEGRADED',
  UNREACHABLE: 'UNREACHABLE',
  UNKNOWN: 'UNKNOWN',
  STALE: 'STALE',
  DISABLED: 'DISABLED',
  INVALID: 'INVALID',
});

const DEFAULT_HEALTH_POLICY = Object.freeze({
  maxAgeMs: 5 * 60 * 1000, // 5 min
  futureSkewToleranceMs: 0,
  degradedLatencyMs: 250,
  degradedLossPct: 10,
  degradedJitterMs: 50,
  unreachableLossPct: 90,
  failureThreshold: 3,
  recoveryThreshold: 2,
  historyLimit: 60,
});

// Service-specific scoring weight presets (Stretch Goal #8).
// All weights are non-negative penalty/bonus factors; higher final score (0..100) is better.
const SCORING_PROFILES = Object.freeze({
  default: Object.freeze({ latency: 0.08, loss: 2.2, jitter: 0.25, failStreak: 6, freshness: 8, stability: 10, priorityBonus: 0.05 }),
  low_latency: Object.freeze({ latency: 0.16, loss: 1.8, jitter: 0.4, failStreak: 5, freshness: 10, stability: 8, priorityBonus: 0.04 }),
  reliability: Object.freeze({ latency: 0.04, loss: 3.0, jitter: 0.3, failStreak: 10, freshness: 8, stability: 15, priorityBonus: 0.05 }),
  streaming: Object.freeze({ latency: 0.06, loss: 2.6, jitter: 0.5, failStreak: 7, freshness: 8, stability: 12, priorityBonus: 0.05 }),
});

function resolvePolicy(policy = {}) {
  return { ...DEFAULT_HEALTH_POLICY, ...(policy && typeof policy === 'object' ? policy : {}) };
}

function classifyFreshness(probe, nowMs, policy = DEFAULT_HEALTH_POLICY) {
  if (!probe) return { fresh: false, reason: 'no-probe', ageMs: null };
  if (!Number.isFinite(probe.atMs)) {
    // Missing timestamp: legacy numeric probes explicitly without timestamp must be marked stale.
    return { fresh: false, reason: 'missing-timestamp', ageMs: null };
  }
  const ageMs = nowMs - probe.atMs;
  if (ageMs < -policy.futureSkewToleranceMs) {
    return { fresh: false, reason: 'future-timestamp', ageMs };
  }
  if (ageMs > policy.maxAgeMs) {
    return { fresh: false, reason: 'expired', ageMs };
  }
  return { fresh: true, reason: 'fresh', ageMs: Math.max(0, ageMs) };
}

// WP07: Classify a profile into one of the 7 explicit health states.
function classifyHealth(profile, rawProbe, { nowMs = Date.now(), policy = {}, consecutiveFailures = 0, consecutiveSuccesses = 0 } = {}) {
  const pol = resolvePolicy(policy);
  if (!profile || profile.validationStatus === 'INVALID' || profile.valid === false) {
    return { state: HEALTH_STATES.INVALID, reason: 'invalid-profile', probe: null, ageMs: null };
  }
  if (profile.enabled === false) {
    return { state: HEALTH_STATES.DISABLED, reason: 'profile-disabled', probe: null, ageMs: null };
  }
  if (rawProbe === null || rawProbe === undefined) {
    return { state: HEALTH_STATES.UNKNOWN, reason: 'not-probed', probe: null, ageMs: null };
  }
  const probe = normalizeProbeResult(rawProbe);
  if (!probe) {
    return { state: HEALTH_STATES.UNKNOWN, reason: 'unrecognized-probe', probe: null, ageMs: null };
  }

  const freshness = classifyFreshness(probe, nowMs, pol);
  if (!freshness.fresh) {
    return { state: HEALTH_STATES.STALE, reason: freshness.reason, probe, ageMs: freshness.ageMs };
  }

  if (!probe.ok || probe.lossPct >= pol.unreachableLossPct) {
    if (consecutiveFailures >= pol.failureThreshold || probe.lossPct >= 100) {
      return { state: HEALTH_STATES.UNREACHABLE, reason: probe.errorCategory || 'packet-loss-total', probe, ageMs: freshness.ageMs };
    }
    return { state: HEALTH_STATES.DEGRADED, reason: probe.errorCategory || 'transient-failure', probe, ageMs: freshness.ageMs };
  }

  const degraded = (
    probe.latencyMs > pol.degradedLatencyMs
    || probe.lossPct >= pol.degradedLossPct
    || probe.jitterMs > pol.degradedJitterMs
  );
  if (degraded) {
    return {
      state: HEALTH_STATES.DEGRADED,
      reason: probe.lossPct >= pol.degradedLossPct
        ? 'high-packet-loss'
        : probe.latencyMs > pol.degradedLatencyMs
          ? 'high-latency'
          : 'high-jitter',
      probe,
      ageMs: freshness.ageMs,
    };
  }

  if (consecutiveFailures > 0 && consecutiveSuccesses < pol.recoveryThreshold) {
    return { state: HEALTH_STATES.DEGRADED, reason: 'recovering', probe, ageMs: freshness.ageMs };
  }

  return { state: HEALTH_STATES.HEALTHY, reason: 'ok', probe, ageMs: freshness.ageMs };
}

// WP08: Deterministic, explainable 0..100 quality scorer (higher = better).
// Ensures a fast-but-lossy server (40ms, 30% loss) clearly LOSES to a clean slower one (70ms, 0% loss).
function scoreQuality({
  probe,
  nowMs = Date.now(),
  policy = {},
  scoringProfile = 'default',
  consecutiveFailures = 0,
  recentSuccessRate = 1,
  stabilityPenalty = 0,
  priority = 100,
} = {}) {
  const pol = resolvePolicy(policy);
  const weights = SCORING_PROFILES[scoringProfile] || SCORING_PROFILES.default;
  const p = normalizeProbeResult(probe);
  if (!p || !p.ok) return { score: null, breakdown: null, reason: 'unhealthy-or-invalid' };

  const freshness = classifyFreshness(p, nowMs, pol);
  if (!freshness.fresh) return { score: null, breakdown: null, reason: freshness.reason };

  const latencyPen = Math.min(60, p.latencyMs * weights.latency);
  const lossPen = Math.min(95, p.lossPct * weights.loss);
  const jitterPen = Math.min(30, p.jitterMs * weights.jitter);
  const failPen = Math.min(40, Math.max(0, consecutiveFailures) * weights.failStreak);
  const sr = Number.isFinite(recentSuccessRate) ? Math.min(1, Math.max(0, recentSuccessRate)) : 1;
  const successRatePen = (1 - sr) * 25;
  const freshRatio = pol.maxAgeMs > 0 ? Math.min(1, freshness.ageMs / pol.maxAgeMs) : 0;
  const freshnessPen = freshRatio * weights.freshness;
  const stabPen = Math.min(20, Math.max(0, stabilityPenalty) * weights.stability);
  // Lower numeric priority (e.g. 10) gets higher bonus than priority 100.
  const prioBonus = Math.max(-5, Math.min(10, (100 - (Number.isFinite(priority) ? priority : 100)) * weights.priorityBonus));

  const raw = 100 - latencyPen - lossPen - jitterPen - failPen - successRatePen - freshnessPen - stabPen + prioBonus;
  const score = Math.round(Math.max(0, Math.min(100, raw)) * 100) / 100;

  return {
    score,
    reason: 'scored',
    breakdown: {
      base: 100,
      latencyPenalty: Math.round(latencyPen * 100) / 100,
      lossPenalty: Math.round(lossPen * 100) / 100,
      jitterPenalty: Math.round(jitterPen * 100) / 100,
      failStreakPenalty: Math.round(failPen * 100) / 100,
      successRatePenalty: Math.round(successRatePen * 100) / 100,
      freshnessPenalty: Math.round(freshnessPen * 100) / 100,
      stabilityPenalty: Math.round(stabPen * 100) / 100,
      priorityBonus: Math.round(prioBonus * 100) / 100,
    },
  };
}

// Local-only bounded health tracker storing streaks, success rate, history, and lastSuccessAtMs.
class HealthTracker {
  constructor(policy = {}) {
    this.policy = resolvePolicy(policy);
    this.entries = new Map();
  }

  record(profile, rawProbe, { nowMs = Date.now(), scoringProfile = 'default' } = {}) {
    const id = profile.profileId;
    const prev = this.entries.get(id) || {
      profileId: id,
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      lastSuccessAtMs: null,
      history: [],
      lastProbe: null,
      state: HEALTH_STATES.UNKNOWN,
      reason: 'not-probed',
      qualityScore: null,
      scoreBreakdown: null,
    };

    const norm = normalizeProbeResult(rawProbe);
    const isFreshUpdate = norm && Number.isFinite(norm.atMs) && norm.atMs <= nowMs + this.policy.futureSkewToleranceMs;
    const isNonRegressing = isFreshUpdate && (!prev.lastProbe || !Number.isFinite(prev.lastProbe.atMs) || norm.atMs >= prev.lastProbe.atMs);
    let consecutiveFailures = prev.consecutiveFailures;
    let consecutiveSuccesses = prev.consecutiveSuccesses;
    let lastSuccessAtMs = prev.lastSuccessAtMs;

    if (isNonRegressing) {
      if (norm.ok && norm.lossPct < this.policy.unreachableLossPct) {
        consecutiveSuccesses += 1;
        consecutiveFailures = 0;
        if (lastSuccessAtMs === null || norm.atMs >= lastSuccessAtMs) lastSuccessAtMs = norm.atMs;
      } else {
        consecutiveFailures += 1;
        consecutiveSuccesses = 0;
      }
    }

    const classified = classifyHealth(profile, norm, {
      nowMs,
      policy: this.policy,
      consecutiveFailures,
      consecutiveSuccesses,
    });

    const history = [...prev.history];
    if (norm && isNonRegressing) {
      history.push({
        atMs: norm.atMs,
        ok: norm.ok,
        latencyMs: norm.latencyMs,
        lossPct: norm.lossPct,
        jitterMs: norm.jitterMs,
        state: classified.state,
      });
      if (history.length > this.policy.historyLimit) {
        history.splice(0, history.length - this.policy.historyLimit);
      }
    }

    const recentWindow = history.slice(-10);
    const recentSuccessRate = recentWindow.length
      ? recentWindow.filter((h) => h.ok).length / recentWindow.length
      : 1;
    let stateChanges = 0;
    for (let i = 1; i < recentWindow.length; i++) {
      if (recentWindow[i].state !== recentWindow[i - 1].state) stateChanges++;
    }
    const stabilityPenalty = recentWindow.length > 1 ? stateChanges / (recentWindow.length - 1) : 0;

    const scored = (classified.state === HEALTH_STATES.HEALTHY || classified.state === HEALTH_STATES.DEGRADED)
      ? scoreQuality({
        probe: norm,
        nowMs,
        policy: this.policy,
        scoringProfile,
        consecutiveFailures,
        recentSuccessRate,
        stabilityPenalty,
        priority: profile.priority,
      })
      : { score: null, breakdown: null, reason: classified.reason };

    const next = {
      profileId: id,
      consecutiveFailures,
      consecutiveSuccesses,
      lastSuccessAtMs,
      history,
      lastProbe: norm,
      state: classified.state,
      reason: classified.reason,
      ageMs: classified.ageMs,
      recentSuccessRate: Math.round(recentSuccessRate * 1000) / 1000,
      stabilityPenalty,
      qualityScore: scored.score,
      scoreBreakdown: scored.breakdown,
    };
    this.entries.set(id, next);
    return next;
  }

  evaluate(profile, { nowMs = Date.now(), scoringProfile = 'default' } = {}) {
    const prev = this.entries.get(profile.profileId);
    if (!prev || !prev.lastProbe) {
      const classified = classifyHealth(profile, null, { nowMs, policy: this.policy });
      return {
        profileId: profile.profileId,
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
        lastSuccessAtMs: null,
        history: [],
        lastProbe: null,
        state: classified.state,
        reason: classified.reason,
        ageMs: null,
        recentSuccessRate: null,
        qualityScore: null,
        scoreBreakdown: null,
      };
    }
    const classified = classifyHealth(profile, prev.lastProbe, {
      nowMs,
      policy: this.policy,
      consecutiveFailures: prev.consecutiveFailures,
      consecutiveSuccesses: prev.consecutiveSuccesses,
    });
    const scored = (classified.state === HEALTH_STATES.HEALTHY || classified.state === HEALTH_STATES.DEGRADED)
      ? scoreQuality({
        probe: prev.lastProbe,
        nowMs,
        policy: this.policy,
        scoringProfile,
        consecutiveFailures: prev.consecutiveFailures,
        recentSuccessRate: prev.recentSuccessRate ?? 1,
        stabilityPenalty: prev.stabilityPenalty ?? 0,
        priority: profile.priority,
      })
      : { score: null, breakdown: null, reason: classified.reason };
    return {
      ...prev,
      state: classified.state,
      reason: classified.reason,
      ageMs: classified.ageMs,
      qualityScore: scored.score,
      scoreBreakdown: scored.breakdown,
    };
  }

  get(profileId) {
    return this.entries.get(profileId) || null;
  }

  // Adaptive probe scheduling helper (Stretch Goal #1):
  // unhealthy/degraded nodes get probed faster; stable healthy nodes back off slightly.
  recommendedIntervalMs(profileId, baseIntervalMs = 60_000) {
    const e = this.entries.get(profileId);
    if (!e) return baseIntervalMs;
    if (e.state === HEALTH_STATES.DEGRADED || e.state === HEALTH_STATES.STALE) return Math.round(baseIntervalMs * 0.5);
    if (e.state === HEALTH_STATES.UNREACHABLE) return Math.min(baseIntervalMs * 3, 180_000);
    if (e.state === HEALTH_STATES.HEALTHY && e.consecutiveSuccesses >= 5) return Math.round(baseIntervalMs * 1.5);
    return baseIntervalMs;
  }
}

module.exports = {
  HEALTH_STATES,
  DEFAULT_HEALTH_POLICY,
  SCORING_PROFILES,
  classifyFreshness,
  classifyHealth,
  scoreQuality,
  HealthTracker,
};
