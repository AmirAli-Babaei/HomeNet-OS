// LAB_ONLY: VPN selection engine with hysteresis, dwell/cooldown, 6 policy modes,
// manual override, and Failover State Machine (WP10, WP11, WP12).
// Zero network calls, zero hardware access, zero raw-link leakage in reasons/tie-breaks.
'use strict';

const { normalizeProbeResult } = require('./probe-contract.cjs');
const { HEALTH_STATES } = require('./health.cjs');

const SELECTION_MODES = Object.freeze([
  'manual',
  'lowest_latency',
  'best_quality',
  'priority',
  'failover',
  'preferred',
]);

const DEFAULT_SELECTION_POLICY = Object.freeze({
  mode: 'best_quality',
  minImprovementPoints: 5,
  hysteresisMs: 20,
  minDwellMs: 30_000,
  cooldownMs: 60_000,
  failureThreshold: 3,
  recoveryThreshold: 2,
  preferredProfileId: null,
  manualOverrideId: null,
  preferredCountry: null,
  groupFilter: null,
  failPolicy: 'fail_closed', // default never leaks VPN traffic to direct WAN
});

// Strict scorer for legacy selectFastest() compatibility (fixes Number(null)===0 bug).
function scoreProbe(p) {
  const norm = normalizeProbeResult(p);
  if (!norm || !norm.ok || norm.latencyMs === null || norm.lossPct >= 100) return null;
  // Loss dominates: a fast-but-lossy node is worse than a slower clean one.
  return norm.latencyMs + (norm.jitterMs ?? 0) * 0.5 + norm.lossPct * 10;
}

// Legacy-compatible selector over parsed nodes + probe Map/object keyed by node.raw.
function selectFastest(nodes, probes, opts = {}) {
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const maxAgeMs = Number.isFinite(opts.maxAgeMs) ? opts.maxAgeMs : 5 * 60 * 1000;
  const hysteresisMs = Number.isFinite(opts.hysteresisMs) ? opts.hysteresisMs : 20;
  const get = (raw) => (probes instanceof Map ? probes.get(raw) : probes && Object.hasOwn(probes, raw) ? probes[raw] : undefined);
  const ranked = [];
  for (const node of nodes || []) {
    if (!node || !node.valid || !node.raw) continue;
    const rawProbe = get(node.raw);
    const norm = normalizeProbeResult(rawProbe);
    if (!norm) continue;
    if (Number.isFinite(norm.atMs) && (norm.atMs > nowMs || nowMs - norm.atMs > maxAgeMs)) continue;
    const score = scoreProbe(norm);
    if (score === null) continue;
    ranked.push({ node, probe: norm, score });
  }
  ranked.sort((a, b) => a.score - b.score || String(a.node.host || '').localeCompare(String(b.node.host || '')) || (a.node.port || 0) - (b.node.port || 0));
  if (!ranked.length) return { selected: null, ranked, reason: 'no-healthy-node' };
  const best = ranked[0];
  if (opts.currentRaw && opts.currentRaw !== best.node.raw) {
    const cur = ranked.find((r) => r.node.raw === opts.currentRaw);
    if (cur && best.score >= cur.score - hysteresisMs) {
      return { selected: cur, ranked, reason: 'hysteresis-keep-current' };
    }
    return { selected: best, ranked, reason: cur ? 'switch-faster' : 'current-unhealthy' };
  }
  return { selected: best, ranked, reason: opts.currentRaw ? 'current-is-fastest' : 'fastest' };
}

function isSelectable(entry) {
  if (!entry || !entry.profile) return false;
  if (entry.profile.enabled === false) return false;
  if (entry.profile.validationStatus === 'INVALID') return false;
  const state = entry.health && entry.health.state;
  return state === HEALTH_STATES.HEALTHY || state === HEALTH_STATES.DEGRADED;
}

function compareCandidates(a, b, policy) {
  const mode = policy.mode;
  // Optional country preference promotes matching healthy profiles when scores are close.
  if (policy.preferredCountry) {
    const am = a.profile.country === policy.preferredCountry ? 0 : 1;
    const bm = b.profile.country === policy.preferredCountry ? 0 : 1;
    if (am !== bm && a.health.state === HEALTH_STATES.HEALTHY && b.health.state === HEALTH_STATES.HEALTHY) {
      return am - bm;
    }
  }
  if (mode === 'lowest_latency') {
    const al = a.health.lastProbe && Number.isFinite(a.health.lastProbe.latencyMs) ? a.health.lastProbe.latencyMs : Infinity;
    const bl = b.health.lastProbe && Number.isFinite(b.health.lastProbe.latencyMs) ? b.health.lastProbe.latencyMs : Infinity;
    if (al !== bl) return al - bl;
  } else if (mode === 'priority' || mode === 'failover' || mode === 'preferred') {
    if (mode === 'preferred' && policy.preferredProfileId) {
      const ap = a.profile.profileId === policy.preferredProfileId ? 0 : 1;
      const bp = b.profile.profileId === policy.preferredProfileId ? 0 : 1;
      if (ap !== bp) return ap - bp;
    }
    const ap = Number.isFinite(a.profile.priority) ? a.profile.priority : 100;
    const bp = Number.isFinite(b.profile.priority) ? b.profile.priority : 100;
    if (ap !== bp) return ap - bp;
    const as = Number.isFinite(a.health.qualityScore) ? a.health.qualityScore : -1;
    const bs = Number.isFinite(b.health.qualityScore) ? b.health.qualityScore : -1;
    if (as !== bs) return bs - as;
  } else {
    // best_quality (default): higher score wins; HEALTHY preferred over DEGRADED on ties.
    const as = Number.isFinite(a.health.qualityScore) ? a.health.qualityScore : -1;
    const bs = Number.isFinite(b.health.qualityScore) ? b.health.qualityScore : -1;
    if (as !== bs) return bs - as;
    const ah = a.health.state === HEALTH_STATES.HEALTHY ? 0 : 1;
    const bh = b.health.state === HEALTH_STATES.HEALTHY ? 0 : 1;
    if (ah !== bh) return ah - bh;
  }
  // Stable deterministic tie-breaker using non-secret profileId.
  return String(a.profile.profileId).localeCompare(String(b.profile.profileId));
}

// WP10 + WP11: Rich policy-driven selection over canonical {profile, health} entries.
function selectProfile(candidates, opts = {}) {
  const policy = { ...DEFAULT_SELECTION_POLICY, ...(opts.policy || {}) };
  if (!SELECTION_MODES.includes(policy.mode)) policy.mode = 'best_quality';
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const currentId = opts.currentProfileId || null;
  const lastSwitchAtMs = Number.isFinite(opts.lastSwitchAtMs) ? opts.lastSwitchAtMs : null;

  const filtered = (candidates || []).filter((entry) => {
    if (!isSelectable(entry)) return false;
    if (policy.groupFilter && entry.profile.group !== policy.groupFilter) return false;
    return true;
  });

  // Manual selection / manual override always wins when valid, enabled, and selectable.
  const forcedId = policy.manualOverrideId || (policy.mode === 'manual' ? policy.preferredProfileId : null);
  if (forcedId) {
    const manual = filtered.find((e) => e.profile.profileId === forcedId);
    if (manual) {
      return {
        selected: manual,
        ranked: [manual, ...filtered.filter((e) => e !== manual).sort((a, b) => compareCandidates(a, b, policy))],
        reason: policy.manualOverrideId ? 'manual-override' : 'manual-selection',
        switched: Boolean(currentId && currentId !== manual.profile.profileId),
        failPolicy: policy.failPolicy,
      };
    }
    if (policy.mode === 'manual') {
      return {
        selected: null,
        ranked: [],
        reason: 'manual-target-unavailable',
        switched: Boolean(currentId),
        failPolicy: policy.failPolicy,
      };
    }
  }

  const ranked = [...filtered].sort((a, b) => compareCandidates(a, b, policy));
  if (!ranked.length) {
    return {
      selected: null,
      ranked: [],
      reason: 'no-healthy-candidate',
      switched: Boolean(currentId),
      failPolicy: policy.failPolicy,
    };
  }

  const best = ranked[0];
  if (!currentId || currentId === best.profile.profileId) {
    return {
      selected: best,
      ranked,
      reason: currentId ? 'keep-best-current' : `selected-${policy.mode}`,
      switched: false,
      failPolicy: policy.failPolicy,
    };
  }

  const current = ranked.find((e) => e.profile.profileId === currentId);
  // Real failure/unavailability: ALWAYS fail over immediately, never blocked by dwell/cooldown!
  if (!current) {
    return {
      selected: best,
      ranked,
      reason: 'current-failed-failover',
      switched: true,
      failPolicy: policy.failPolicy,
    };
  }

  // Enforce dwell time & cooldown only while current is still usable (HEALTHY or DEGRADED).
  if (lastSwitchAtMs !== null) {
    const elapsed = Math.max(0, nowMs - lastSwitchAtMs);
    if (elapsed < policy.minDwellMs) {
      return { selected: current, ranked, reason: 'dwell-keep-current', switched: false, failPolicy: policy.failPolicy };
    }
    if (elapsed < policy.cooldownMs) {
      return { selected: current, ranked, reason: 'cooldown-keep-current', switched: false, failPolicy: policy.failPolicy };
    }
  }

  // Enforce minimum improvement margin (hysteresis) when switching between healthy candidates.
  const curScore = Number.isFinite(current.health.qualityScore) ? current.health.qualityScore : 0;
  const bestScore = Number.isFinite(best.health.qualityScore) ? best.health.qualityScore : 0;
  if (policy.mode === 'best_quality' && bestScore - curScore < policy.minImprovementPoints && current.health.state === HEALTH_STATES.HEALTHY) {
    return { selected: current, ranked, reason: 'hysteresis-keep-current', switched: false, failPolicy: policy.failPolicy };
  }

  if (policy.mode === 'lowest_latency' && current.health.state === HEALTH_STATES.HEALTHY) {
    const curLat = current.health.lastProbe?.latencyMs ?? Infinity;
    const bestLat = best.health.lastProbe?.latencyMs ?? Infinity;
    if (curLat - bestLat < policy.hysteresisMs) {
      return { selected: current, ranked, reason: 'hysteresis-keep-current', switched: false, failPolicy: policy.failPolicy };
    }
  }

  return {
    selected: best,
    ranked,
    reason: `switch-${policy.mode}`,
    switched: true,
    failPolicy: policy.failPolicy,
  };
}

// WP12: Stateful Failover State Machine. Defaults strictly to fail-closed.
class FailoverStateMachine {
  constructor(policy = {}) {
    this.policy = { ...DEFAULT_SELECTION_POLICY, ...(policy || {}) };
    this.state = 'IDLE';
    this.activeProfileId = null;
    this.lastSwitchAtMs = null;
    this.lastReason = 'initialized';
    this.switchCount = 0;
    this.events = [];
  }

  _recordEvent(nowMs, event, detail) {
    this.events.push({ atMs: nowMs, event, detail, state: this.state, activeProfileId: this.activeProfileId });
    if (this.events.length > 50) this.events.shift();
  }

  evaluate(candidates, { nowMs = Date.now(), policyOverride = null } = {}) {
    const pol = policyOverride ? { ...this.policy, ...policyOverride } : this.policy;
    const activeEntry = this.activeProfileId
      ? (candidates || []).find((c) => c.profile && c.profile.profileId === this.activeProfileId) || null
      : null;

    const decision = selectProfile(candidates, {
      policy: pol,
      nowMs,
      currentProfileId: this.activeProfileId,
      lastSwitchAtMs: this.lastSwitchAtMs,
    });

    if (!decision.selected) {
      const prevState = this.state;
      this.state = 'NO_CANDIDATE';
      this.activeProfileId = null;
      this.lastReason = decision.reason;
      if (prevState !== 'NO_CANDIDATE') {
        this._recordEvent(nowMs, 'NO_CANDIDATE', `${decision.reason}:${pol.failPolicy}`);
      }
      return {
        state: this.state,
        activeProfileId: null,
        egressAction: pol.failPolicy === 'fail_open' ? 'direct_allowed' : 'block_fail_closed',
        reason: decision.reason,
        switched: Boolean(decision.switched),
        selected: null,
        ranked: [],
      };
    }

    const nextId = decision.selected.profile.profileId;
    const nextHealth = decision.selected.health.state;

    if (!this.activeProfileId) {
      this.activeProfileId = nextId;
      this.lastSwitchAtMs = nowMs;
      this.state = nextHealth === HEALTH_STATES.HEALTHY ? 'HEALTHY' : 'DEGRADED';
      this.lastReason = decision.reason;
      this._recordEvent(nowMs, 'INITIAL_SELECT', decision.reason);
    } else if (nextId !== this.activeProfileId) {
      const prevActiveState = activeEntry?.health?.state || 'REMOVED';
      this.state = 'SWITCHING';
      this._recordEvent(nowMs, 'SWITCH', `${prevActiveState}->${nextId}`);
      this.activeProfileId = nextId;
      this.lastSwitchAtMs = nowMs;
      this.switchCount += 1;
      this.state = nextHealth === HEALTH_STATES.HEALTHY ? 'HEALTHY' : 'DEGRADED';
      this.lastReason = decision.reason;
    } else {
      const prevState = this.state;
      if (nextHealth === HEALTH_STATES.HEALTHY) {
        this.state = prevState === 'DEGRADED' || prevState === 'NO_CANDIDATE' ? 'RECOVERING' : 'HEALTHY';
        if (this.state === 'RECOVERING' && (decision.selected.health.consecutiveSuccesses || 0) >= pol.recoveryThreshold) {
          this.state = 'HEALTHY';
          this._recordEvent(nowMs, 'RECOVERED', 'threshold-met');
        }
      } else {
        this.state = 'DEGRADED';
        if (prevState === 'HEALTHY') this._recordEvent(nowMs, 'DEGRADED', decision.selected.health.reason);
      }
      this.lastReason = decision.reason;
    }

    return {
      state: this.state,
      activeProfileId: this.activeProfileId,
      egressAction: 'forward_vpn',
      reason: decision.reason,
      switched: Boolean(decision.switched),
      selected: decision.selected,
      ranked: decision.ranked,
    };
  }

  status() {
    return {
      state: this.state,
      activeProfileId: this.activeProfileId,
      lastSwitchAtMs: this.lastSwitchAtMs,
      lastReason: this.lastReason,
      switchCount: this.switchCount,
      failPolicy: this.policy.failPolicy,
      recentEvents: this.events.slice(-10),
    };
  }
}

module.exports = {
  SELECTION_MODES,
  DEFAULT_SELECTION_POLICY,
  scoreProbe,
  selectFastest,
  isSelectable,
  selectProfile,
  FailoverStateMachine,
};
