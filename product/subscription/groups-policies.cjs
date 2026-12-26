// LAB_ONLY: VPN Groups, Per-Service Routing Contracts & Per-Device Policies (Phases 6, 7, 8).
// Also includes VPN Group Templates & Kill-Switch / UDP-443 / IPv6-leak / DNS policy contracts.
// Pure deterministic policy engine: zero network calls, zero hardware access, fail-closed default.
'use strict';

const { HEALTH_STATES } = require('./health.cjs');

const GROUP_SELECTION_MODES = Object.freeze([
  'manual',
  'lowest_latency',
  'lowest_packet_loss',
  'best_quality',
  'priority',
  'failover',
  'preferred_region',
  'weighted',
  'round_robin',
  'sticky',
]);

const DEFAULT_SERVICE_GROUPS = Object.freeze({
  openai: { label: 'OpenAI', defaultAction: 'vpn_required', priority: 20 },
  anthropic: { label: 'Anthropic', defaultAction: 'vpn_required', priority: 20 },
  gemini: { label: 'Gemini', defaultAction: 'vpn_required', priority: 20 },
  youtube: { label: 'YouTube', defaultAction: 'vpn_group', priority: 30 },
  youtube_music: { label: 'YouTube Music', defaultAction: 'vpn_group', priority: 30 },
  spotify: { label: 'Spotify', defaultAction: 'vpn_group', priority: 30 },
  discord: { label: 'Discord', defaultAction: 'vpn_group', priority: 30 },
  gaming: { label: 'Gaming', defaultAction: 'direct', priority: 15 },
  microsoft: { label: 'Microsoft', defaultAction: 'vpn_group', priority: 40 },
  google: { label: 'Google Services', defaultAction: 'vpn_group', priority: 40 },
  streaming: { label: 'Streaming', defaultAction: 'vpn_group', priority: 35 },
  general: { label: 'General Traffic', defaultAction: 'vpn_group', priority: 100 },
});

const GROUP_TEMPLATES = Object.freeze({
  ai_us: { name: 'AI / US Preferred', mode: 'preferred_region', preferredRegion: 'US', failPolicy: 'fail_closed', minQualityScore: 60 },
  streaming_balanced: { name: 'Streaming Balanced', mode: 'best_quality', preferredRegion: null, failPolicy: 'fail_closed', minQualityScore: 55 },
  low_latency_auto: { name: 'Low Latency Auto', mode: 'lowest_latency', preferredRegion: null, failPolicy: 'fail_closed', minQualityScore: 50 },
  strict_failover: { name: 'Strict Priority Failover', mode: 'failover', preferredRegion: null, failPolicy: 'fail_closed', minQualityScore: 65 },
});

// Phase 6: VPN Groups supporting shared profile membership without cross-group state corruption.
class VpnGroupManager {
  constructor() {
    this.groups = new Map();
    this.groupState = new Map(); // groupId -> { activeProfileId, rrIndex, manualOverrideId }
  }

  createGroup(spec = {}) {
    const id = String(spec.id || '').trim();
    if (!id || !/^[a-z0-9][a-z0-9_-]{0,47}$/i.test(id)) return { ok: false, error: 'INVALID_GROUP_ID' };
    if (this.groups.has(id)) return { ok: false, error: 'DUPLICATE_GROUP_ID' };
    const mode = spec.mode || 'best_quality';
    if (!GROUP_SELECTION_MODES.includes(mode)) return { ok: false, error: 'INVALID_GROUP_MODE' };
    const failPolicy = spec.failPolicy === 'fail_open' ? 'fail_open' : 'fail_closed';
    const memberIds = [...new Set(Array.isArray(spec.memberIds) ? spec.memberIds.map(String) : [])];
    const weights = {};
    if (spec.weights && typeof spec.weights === 'object') {
      for (const [k, v] of Object.entries(spec.weights)) {
        if (Number.isFinite(v) && v > 0) weights[k] = v;
      }
    }
    const group = {
      id,
      name: String(spec.name || id).trim().slice(0, 64),
      enabled: spec.enabled !== false,
      mode,
      memberIds,
      weights,
      defaultProfileId: spec.defaultProfileId || null,
      fallbackProfileId: spec.fallbackProfileId || null,
      preferredRegion: spec.preferredRegion ? String(spec.preferredRegion).toUpperCase() : null,
      minQualityScore: Number.isFinite(spec.minQualityScore) ? Math.max(0, Math.min(100, spec.minQualityScore)) : 0,
      failPolicy,
    };
    this.groups.set(id, group);
    this.groupState.set(id, { activeProfileId: null, rrIndex: 0, manualOverrideId: spec.manualOverrideId || null });
    return { ok: true, group };
  }

  createFromTemplate(id, templateKey, memberIds = [], extra = {}) {
    const tpl = GROUP_TEMPLATES[templateKey];
    if (!tpl) return { ok: false, error: 'UNKNOWN_TEMPLATE' };
    return this.createGroup({ ...tpl, ...extra, id, memberIds });
  }

  setManualOverride(groupId, profileIdOrNull) {
    const st = this.groupState.get(groupId);
    if (!st) return { ok: false, error: 'UNKNOWN_GROUP' };
    st.manualOverrideId = profileIdOrNull || null;
    return { ok: true, manualOverrideId: st.manualOverrideId };
  }

  listGroups() {
    return [...this.groups.values()].map((g) => ({
      ...g,
      activeProfileId: this.groupState.get(g.id)?.activeProfileId || null,
      manualOverrideId: this.groupState.get(g.id)?.manualOverrideId || null,
    }));
  }

  // Evaluate one group independently (never mutates shared profile/health objects).
  selectForGroup(groupId, candidatesById, { stickinessKey = null } = {}) {
    const group = this.groups.get(groupId);
    const st = this.groupState.get(groupId);
    if (!group || !st) return { ok: false, action: 'block_fail_closed', reason: 'unknown-group', selectedProfileId: null };
    if (!group.enabled) return { ok: false, action: 'block_fail_closed', reason: 'group-disabled', selectedProfileId: null };

    const getEntry = (pid) => (candidatesById instanceof Map ? candidatesById.get(pid) : candidatesById?.[pid]) || null;
    const eligible = [];
    for (const pid of group.memberIds) {
      const entry = getEntry(pid);
      if (!entry || !entry.profile || entry.profile.enabled === false || entry.profile.validationStatus === 'INVALID') continue;
      const hs = entry.health?.state;
      if (hs !== HEALTH_STATES.HEALTHY && hs !== HEALTH_STATES.DEGRADED) continue;
      const score = Number.isFinite(entry.health?.qualityScore) ? entry.health.qualityScore : 0;
      if (score < group.minQualityScore && group.minQualityScore > 0) continue;
      eligible.push(entry);
    }

    if (st.manualOverrideId) {
      const ov = eligible.find((e) => e.profile.profileId === st.manualOverrideId);
      if (ov) {
        st.activeProfileId = ov.profile.profileId;
        return { ok: true, action: 'forward_vpn', reason: 'group-manual-override', selectedProfileId: ov.profile.profileId };
      }
      if (group.mode === 'manual') {
        st.activeProfileId = null;
        return { ok: false, action: group.failPolicy === 'fail_open' ? 'direct_allowed' : 'block_fail_closed', reason: 'manual-target-unavailable', selectedProfileId: null };
      }
    }

    if (!eligible.length) {
      // Optional explicit fallback profile only if healthy & enabled.
      if (group.fallbackProfileId) {
        const fb = getEntry(group.fallbackProfileId);
        if (fb && fb.profile?.enabled && (fb.health?.state === HEALTH_STATES.HEALTHY || fb.health?.state === HEALTH_STATES.DEGRADED)) {
          st.activeProfileId = fb.profile.profileId;
          return { ok: true, action: 'forward_vpn', reason: 'group-fallback', selectedProfileId: fb.profile.profileId };
        }
      }
      st.activeProfileId = null;
      return {
        ok: false,
        action: group.failPolicy === 'fail_open' ? 'direct_allowed' : 'block_fail_closed',
        reason: 'no-healthy-member',
        selectedProfileId: null,
      };
    }

    let picked = eligible[0];
    let reason = `group-${group.mode}`;

    if (group.mode === 'round_robin') {
      picked = eligible[st.rrIndex % eligible.length];
      st.rrIndex = (st.rrIndex + 1) % 1_000_000;
    } else if (group.mode === 'weighted') {
      const total = eligible.reduce((acc, e) => acc + (group.weights[e.profile.profileId] || 1), 0);
      const bucket = st.rrIndex % Math.max(1, Math.round(total));
      st.rrIndex = (st.rrIndex + 1) % 1_000_000;
      let cursor = 0;
      for (const e of eligible) {
        cursor += (group.weights[e.profile.profileId] || 1);
        if (bucket < cursor) { picked = e; break; }
      }
    } else if (group.mode === 'sticky') {
      const targetId = stickinessKey ? eligible[simpleHash(stickinessKey) % eligible.length].profile.profileId : st.activeProfileId;
      const found = eligible.find((e) => e.profile.profileId === targetId);
      picked = found || eligible[0];
    } else if (group.mode === 'lowest_latency') {
      eligible.sort((a, b) => (a.health.lastProbe?.latencyMs ?? Infinity) - (b.health.lastProbe?.latencyMs ?? Infinity) || a.profile.profileId.localeCompare(b.profile.profileId));
      picked = eligible[0];
    } else if (group.mode === 'lowest_packet_loss') {
      eligible.sort((a, b) => (a.health.lastProbe?.lossPct ?? 100) - (b.health.lastProbe?.lossPct ?? 100) || (a.health.lastProbe?.latencyMs ?? Infinity) - (b.health.lastProbe?.latencyMs ?? Infinity) || a.profile.profileId.localeCompare(b.profile.profileId));
      picked = eligible[0];
    } else if (group.mode === 'preferred_region' && group.preferredRegion) {
      const regional = eligible.filter((e) => e.profile.country === group.preferredRegion);
      const pool = regional.length ? regional : eligible;
      pool.sort((a, b) => (b.health.qualityScore ?? -1) - (a.health.qualityScore ?? -1) || a.profile.profileId.localeCompare(b.profile.profileId));
      picked = pool[0];
      reason = regional.length ? 'group-preferred-region' : 'group-region-fallback';
    } else if (group.mode === 'priority' || group.mode === 'failover') {
      eligible.sort((a, b) => (a.profile.priority ?? 100) - (b.profile.priority ?? 100) || (b.health.qualityScore ?? -1) - (a.health.qualityScore ?? -1) || a.profile.profileId.localeCompare(b.profile.profileId));
      picked = eligible[0];
    } else if (group.mode === 'manual' && group.defaultProfileId) {
      const def = eligible.find((e) => e.profile.profileId === group.defaultProfileId);
      if (!def) {
        st.activeProfileId = null;
        return { ok: false, action: group.failPolicy === 'fail_open' ? 'direct_allowed' : 'block_fail_closed', reason: 'manual-target-unavailable', selectedProfileId: null };
      }
      picked = def;
    } else {
      eligible.sort((a, b) => (b.health.qualityScore ?? -1) - (a.health.qualityScore ?? -1) || a.profile.profileId.localeCompare(b.profile.profileId));
      picked = eligible[0];
    }

    st.activeProfileId = picked.profile.profileId;
    return { ok: true, action: 'forward_vpn', reason, selectedProfileId: picked.profile.profileId };
  }
}

function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Phase 7 & 8: Combined Service + Device VPN policy contract validator & resolver.
function validateRoutingPolicies({ serviceRules = [], deviceRules = [], knownGroupIds = new Set() } = {}) {
  const errors = [];
  const conflicts = [];
  const seenServices = new Map();
  const seenDevices = new Map();
  const validActions = new Set(['vpn_group', 'vpn_required', 'direct', 'block']);

  for (const r of serviceRules) {
    if (!r || !r.service || !validActions.has(r.action)) {
      errors.push({ scope: 'service', error: 'INVALID_SERVICE_RULE', service: r?.service || null });
      continue;
    }
    const key = String(r.service).toLowerCase();
    if (seenServices.has(key)) {
      conflicts.push({ scope: 'service', key, error: 'DUPLICATE_SERVICE_RULE' });
    }
    seenServices.set(key, r);
    if ((r.action === 'vpn_group' || r.action === 'vpn_required') && r.vpnGroupId && !knownGroupIds.has(r.vpnGroupId)) {
      errors.push({ scope: 'service', service: key, error: 'MISSING_VPN_GROUP', vpnGroupId: r.vpnGroupId });
    }
  }

  for (const r of deviceRules) {
    if (!r || !r.targetId || !['device', 'device_group', 'guest', 'unknown'].includes(r.targetType) || !validActions.has(r.action)) {
      errors.push({ scope: 'device', error: 'INVALID_DEVICE_RULE', targetId: r?.targetId || null });
      continue;
    }
    const key = `${r.targetType}:${r.targetId}`;
    if (seenDevices.has(key)) {
      conflicts.push({ scope: 'device', key, error: 'DUPLICATE_DEVICE_RULE' });
    }
    seenDevices.set(key, r);
    if ((r.action === 'vpn_group' || r.action === 'vpn_required') && r.vpnGroupId && !knownGroupIds.has(r.vpnGroupId)) {
      errors.push({ scope: 'device', targetId: r.targetId, error: 'MISSING_VPN_GROUP', vpnGroupId: r.vpnGroupId });
    }
  }

  return { ok: errors.length === 0 && conflicts.length === 0, errors, conflicts };
}

// Resolve effective policy with precedence:
// explicit device+service override > device rule > device_group rule > guest/unknown > service rule > default (fail-closed VPN).
function resolveTrafficPolicy({
  deviceId = null,
  deviceGroupId = null,
  isGuest = false,
  isUnknown = false,
  service = 'general',
  deviceRules = [],
  serviceRules = [],
  groupManager,
  candidatesById,
  defaultGroupId = null,
  killSwitch = true,
  blockUdp443 = false,
  blockIpv6Leak = true,
} = {}) {
  const svc = String(service || 'general').toLowerCase();
  const findDeviceRule = (type, id, withService = false) => deviceRules.find((r) => (
    r.targetType === type && r.targetId === id && (withService ? (r.service && r.service.toLowerCase() === svc) : !r.service)
  ));

  const matched = (
    (deviceId ? findDeviceRule('device', deviceId, true) : null)
    || (deviceId ? findDeviceRule('device', deviceId, false) : null)
    || (deviceGroupId ? findDeviceRule('device_group', deviceGroupId, true) : null)
    || (deviceGroupId ? findDeviceRule('device_group', deviceGroupId, false) : null)
    || (isGuest ? findDeviceRule('guest', 'guest', false) : null)
    || (isUnknown ? findDeviceRule('unknown', 'unknown', false) : null)
    || serviceRules.find((r) => r.service && r.service.toLowerCase() === svc)
    || (defaultGroupId ? { action: 'vpn_group', vpnGroupId: defaultGroupId, source: 'default' } : { action: 'block', source: 'no-default-fail-closed' })
  );

  const leakGuards = {
    killSwitch: Boolean(killSwitch),
    udp443Blocked: Boolean(blockUdp443),
    ipv6LeakBlocked: Boolean(blockIpv6Leak),
    tunnelDnsOnly: matched.action === 'vpn_group' || matched.action === 'vpn_required',
  };

  if (matched.action === 'block') {
    return { action: 'block', profileId: null, groupId: null, reason: matched.source || 'policy-block', leakGuards };
  }
  if (matched.action === 'direct') {
    return { action: 'direct', profileId: null, groupId: null, reason: matched.source || 'policy-direct', leakGuards };
  }

  const gid = matched.vpnGroupId || defaultGroupId;
  if (!gid || !groupManager) {
    return { action: 'block', profileId: null, groupId: gid || null, reason: 'missing-vpn-group-fail-closed', leakGuards };
  }

  const pick = groupManager.selectForGroup(gid, candidatesById, { stickinessKey: deviceId || svc });
  if (!pick.ok) {
    // Strictly never leak vpn_required traffic to direct even if a group has fail_open.
    if (matched.action === 'vpn_required' || pick.action === 'block_fail_closed') {
      return { action: 'block', profileId: null, groupId: gid, reason: `vpn-fail-closed:${pick.reason}`, leakGuards };
    }
    return { action: 'direct', profileId: null, groupId: gid, reason: `group-fail-open:${pick.reason}`, leakGuards };
  }

  return {
    action: 'forward_vpn',
    profileId: pick.selectedProfileId,
    groupId: gid,
    reason: pick.reason,
    leakGuards,
  };
}

module.exports = {
  GROUP_SELECTION_MODES,
  DEFAULT_SERVICE_GROUPS,
  GROUP_TEMPLATES,
  VpnGroupManager,
  validateRoutingPolicies,
  resolveTrafficPolicy,
};
