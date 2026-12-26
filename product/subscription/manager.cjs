// LAB_ONLY: Unified stateful VPN Subscription & Selection Manager (WP15 + Stretch Goals).
// Exposes a clean, secret-free Integration Contract for Backend/Dashboard (Muse AI)
// without modifying any files owned by other agents.
'use strict';

const { SubscriptionLifecycle } = require('./refresh.cjs');
const { HealthTracker, HEALTH_STATES } = require('./health.cjs');
const { DEFAULT_SELECTION_POLICY, SELECTION_MODES, FailoverStateMachine } = require('./select.cjs');
const { toPublicProfile } = require('./profile-model.cjs');
const { probeCapabilitiesFromVersions, routeNodeToEngine } = require('./engine-router.cjs');
const { renderXrayOutbound, renderSingboxOutbound, canonicalJson, redactOutbound } = require('./config-render.cjs');
const { safeJsonParse } = require('./security-guard.cjs');

const STATE_SCHEMA_VERSION = 1;

// Pure service-specific egress contract helper (Stretch #3/#4/#17 — zero real credentials).
function buildServiceEgressContract({ serviceName, requiredCountry = null, mode = 'best_quality', failPolicy = 'fail_closed', allowedProtocols = null } = {}) {
  return Object.freeze({
    schema: 1,
    serviceName: String(serviceName || 'default').trim().toLowerCase().slice(0, 48),
    requiredCountry: typeof requiredCountry === 'string' && /^[A-Z]{2}$/i.test(requiredCountry.trim())
      ? requiredCountry.trim().toUpperCase()
      : null,
    mode: SELECTION_MODES.includes(mode) ? mode : 'best_quality',
    failPolicy: failPolicy === 'fail_open' ? 'fail_open' : 'fail_closed',
    allowedProtocols: Array.isArray(allowedProtocols) ? allowedProtocols.map((p) => String(p).toLowerCase()) : null,
  });
}

class VpnSubscriptionManager {
  constructor({
    healthPolicy = {},
    selectionPolicy = {},
    xrayText = 'Xray 26.9.8 (Xray, Penetrates Everything.)',
    singboxText = 'sing-box version 1.13.0',
  } = {}) {
    this.lifecycle = new SubscriptionLifecycle();
    this.health = new HealthTracker(healthPolicy);
    this.policy = { ...DEFAULT_SELECTION_POLICY, ...selectionPolicy };
    this.fsm = new FailoverStateMachine(this.policy);
    this.capabilities = probeCapabilitiesFromVersions({ xrayText, singboxText });
    this.lastSelection = null;
    this.lastProbeAtMs = null;
    this.lastRefreshResult = null;
  }

  importSubscription(sourceId, text, opts = {}) {
    const activeId = this.fsm.activeProfileId;
    const res = this.lifecycle.importFromText(sourceId, text, { ...opts, activeProfileId: activeId });
    this.lastRefreshResult = res;
    if (res.ok && res.activeRemoved) {
      this.selectNow({ nowMs: opts.nowMs });
    }
    return res;
  }

  async refreshSubscription(sourceId, fetchFn, opts = {}) {
    const activeId = this.fsm.activeProfileId;
    const res = await this.lifecycle.refreshSource(sourceId, fetchFn, { ...opts, activeProfileId: activeId });
    this.lastRefreshResult = res;
    if (res.ok && (res.activeRemoved || res.activeDisabled)) {
      this.selectNow({ nowMs: opts.nowMs });
    }
    return res;
  }

  updateProbes(probeResults, { nowMs = Date.now(), scoringProfile = 'default' } = {}) {
    const entries = this.lifecycle.allEntries();
    let updated = 0;
    for (const { profile, rawNode } of entries) {
      let probe;
      if (probeResults instanceof Map) {
        probe = probeResults.has(profile.profileId)
          ? probeResults.get(profile.profileId)
          : probeResults.get(rawNode.raw);
      } else if (probeResults && typeof probeResults === 'object' && !Array.isArray(probeResults)) {
        probe = Object.hasOwn(probeResults, profile.profileId)
          ? probeResults[profile.profileId]
          : Object.hasOwn(probeResults, rawNode.raw)
            ? probeResults[rawNode.raw]
            : undefined;
      }
      if (probe !== undefined) {
        this.health.record(profile, probe, { nowMs, scoringProfile });
        updated++;
      }
    }
    if (updated > 0) this.lastProbeAtMs = nowMs;
    return { updated, total: entries.length, lastProbeAtMs: this.lastProbeAtMs };
  }

  _candidates(nowMs = Date.now(), scoringProfile = 'default') {
    return this.lifecycle.allEntries().map(({ profile, rawNode }) => ({
      profile,
      rawNode,
      health: this.health.evaluate(profile, { nowMs, scoringProfile }),
    }));
  }

  selectNow({ nowMs = Date.now(), scoringProfile = 'default', prefer = 'singbox' } = {}) {
    const candidates = this._candidates(nowMs, scoringProfile);
    const result = this.fsm.evaluate(candidates, { nowMs, policyOverride: this.policy });
    let configBundle = null;
    if (result.selected) {
      const { profile, rawNode } = result.selected;
      const route = routeNodeToEngine(rawNode, this.capabilities, { prefer });
      if (route.accepted) {
        try {
          const outbound = route.engine === 'xray'
            ? renderXrayOutbound(rawNode, { tag: profile.profileId })
            : renderSingboxOutbound(rawNode, { tag: profile.profileId });
          configBundle = {
            engine: route.engine,
            profileId: profile.profileId,
            outboundJson: canonicalJson(outbound),
            redactedOutbound: redactOutbound(outbound),
          };
        } catch (err) {
          configBundle = { engine: route.engine, profileId: profile.profileId, error: err.message };
        }
      }
    }
    this.lastSelection = {
      profileId: result.activeProfileId,
      state: result.state,
      egressAction: result.egressAction,
      reason: result.reason,
      switched: result.switched,
      lastProbeAtMs: this.lastProbeAtMs,
      engine: configBundle ? configBundle.engine : null,
      qualityScore: result.selected ? result.selected.health.qualityScore : null,
      scoreBreakdown: result.selected ? result.selected.health.scoreBreakdown : null,
    };
    return { selection: this.lastSelection, configBundle };
  }

  // ===== WP15 Integration Contract (strictly secret-free) =====

  listProfiles({ group = null, country = null, onlyEnabled = false, nowMs = Date.now() } = {}) {
    return this._candidates(nowMs)
      .filter(({ profile }) => {
        if (onlyEnabled && !profile.enabled) return false;
        if (group && profile.group !== group) return false;
        if (country && profile.country !== country.toUpperCase()) return false;
        return true;
      })
      .map(({ profile, health }) => toPublicProfile(profile, health));
  }

  getHealthSummary(nowMs = Date.now()) {
    const counts = Object.fromEntries(Object.values(HEALTH_STATES).map((s) => [s, 0]));
    for (const { health } of this._candidates(nowMs)) {
      counts[health.state] = (counts[health.state] || 0) + 1;
    }
    return { total: this.lifecycle.allEntries().length, counts, lastProbeAtMs: this.lastProbeAtMs };
  }

  getCurrentSelection() {
    return this.lastSelection ? { ...this.lastSelection } : null;
  }

  getAvailableCandidates({ nowMs = Date.now() } = {}) {
    return this._candidates(nowMs)
      .filter(({ profile, health }) => profile.enabled && (health.state === HEALTH_STATES.HEALTHY || health.state === HEALTH_STATES.DEGRADED))
      .map(({ profile, health }) => toPublicProfile(profile, health));
  }

  // Public, secret-free evaluated candidate view for group/policy engines (no rawNode).
  getEvaluatedCandidates({ nowMs = Date.now(), scoringProfile = 'default' } = {}) {
    return this._candidates(nowMs, scoringProfile)
      .map(({ profile, health }) => ({ profile: toPublicProfile(profile, health), health }));
  }

  getRefreshStatus() {
    return { sources: this.lifecycle.status(), lastRefreshResult: this.lastRefreshResult };
  }

  getValidationErrors() {
    return this.lifecycle.validationErrors();
  }

  getSelectionPolicy() {
    return { ...this.policy };
  }

  setSelectionPolicy(patch = {}) {
    if (!patch || typeof patch !== 'object') throw new TypeError('INVALID_POLICY');
    const next = { ...this.policy };
    if (patch.mode !== undefined) {
      if (!SELECTION_MODES.includes(patch.mode)) throw new Error('INVALID_SELECTION_MODE');
      next.mode = patch.mode;
    }
    for (const k of ['minImprovementPoints', 'hysteresisMs', 'minDwellMs', 'cooldownMs', 'failureThreshold', 'recoveryThreshold']) {
      if (patch[k] !== undefined) {
        if (!Number.isFinite(patch[k]) || patch[k] < 0) throw new Error('INVALID_POLICY_VALUE');
        next[k] = patch[k];
      }
    }
    if (patch.failPolicy !== undefined) {
      if (!['fail_closed', 'fail_open'].includes(patch.failPolicy)) throw new Error('INVALID_FAIL_POLICY');
      next.failPolicy = patch.failPolicy;
    }
    if (patch.preferredProfileId !== undefined) next.preferredProfileId = patch.preferredProfileId || null;
    if (patch.preferredCountry !== undefined) next.preferredCountry = patch.preferredCountry ? String(patch.preferredCountry).toUpperCase() : null;
    if (patch.groupFilter !== undefined) next.groupFilter = patch.groupFilter || null;
    this.policy = next;
    this.fsm.policy = { ...next };
    return this.getSelectionPolicy();
  }

  setManualOverride(profileIdOrNull, { nowMs = Date.now() } = {}) {
    this.policy.manualOverrideId = profileIdOrNull || null;
    this.fsm.policy.manualOverrideId = this.policy.manualOverrideId;
    return this.selectNow({ nowMs }).selection;
  }

  setProfilePreference(profileId, patch) {
    return this.lifecycle.setPreference(profileId, patch);
  }

  getFailoverStatus() {
    return this.fsm.status();
  }

  getExplainability() {
    return {
      currentSelection: this.getCurrentSelection(),
      policy: this.getSelectionPolicy(),
      failover: this.getFailoverStatus(),
      healthSummary: this.getHealthSummary(),
    };
  }

  // Export/import policy safely (Stretch #11).
  exportPolicy() {
    return JSON.stringify({ schema: STATE_SCHEMA_VERSION, policy: this.getSelectionPolicy() }, null, 2);
  }

  importPolicy(jsonText) {
    const parsed = safeJsonParse(jsonText);
    if (!parsed.ok) return parsed;
    if (!parsed.value || parsed.value.schema !== STATE_SCHEMA_VERSION || !parsed.value.policy) {
      return { ok: false, error: 'UNSUPPORTED_POLICY_SCHEMA' };
    }
    try {
      return { ok: true, policy: this.setSelectionPolicy(parsed.value.policy) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  // Reliability across restart: persists non-secret preferences + policy + FSM summary.
  serializeState() {
    return JSON.stringify({
      schema: STATE_SCHEMA_VERSION,
      policy: this.getSelectionPolicy(),
      preferences: Object.fromEntries(this.lifecycle.preferences.entries()),
      activeProfileId: this.fsm.activeProfileId,
      switchCount: this.fsm.switchCount,
    });
  }

  restoreState(jsonText) {
    const parsed = safeJsonParse(jsonText);
    if (!parsed.ok) return parsed;
    const data = parsed.value;
    if (!data || typeof data !== 'object' || data.schema !== STATE_SCHEMA_VERSION) {
      return { ok: false, error: 'INVALID_STATE_SCHEMA' };
    }
    // Validate policy before mutating anything (atomic restore: preserves last-good on error).
    const prevPolicy = { ...this.policy };
    try {
      if (data.policy) this.setSelectionPolicy(data.policy);
      if (data.preferences && typeof data.preferences === 'object' && !Array.isArray(data.preferences)) {
        for (const [id, prefs] of Object.entries(data.preferences)) {
          if (id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
          this.lifecycle.setPreference(id, prefs);
        }
      }
      return { ok: true };
    } catch (err) {
      this.policy = prevPolicy;
      this.fsm.policy = { ...prevPolicy };
      return { ok: false, error: err.message };
    }
  }
}

module.exports = {
  STATE_SCHEMA_VERSION,
  buildServiceEgressContract,
  VpnSubscriptionManager,
};
