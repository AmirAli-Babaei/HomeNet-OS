// LAB_ONLY / installable=false: Advanced VPN Policy Compilation, US-Egress Groups,
// Controlled Failback, Resource-Budget Guards, Multi-Subscription Refresh Planning,
// and Strict COMPUTED -> APPLIED -> VERIFIED Separation (WP1–WP5).
// Reuses existing groups-policies.cjs, iran-router.cjs, automation.cjs, and
// security-guard.cjs — never creates parallel routing/nftables/Multi-WAN engines.
'use strict';

const { HEALTH_STATES } = require('./health.cjs');
const { validateRoutingPolicies, resolveTrafficPolicy } = require('./groups-policies.cjs');
const { redactObject } = require('./security-guard.cjs');

const US_EGRESS_DEFAULT_SERVICES = Object.freeze([
  'openai',
  'anthropic',
  'gemini',
  'spotify',
  'youtube_music',
]);

// Policy status planes: NEVER conflate computed policy with applied or verified traffic!
const POLICY_PLANES = Object.freeze({
  COMPUTED: 'COMPUTED',
  APPLIED: 'APPLIED',
  NOT_APPLIED: 'NOT_APPLIED',
  VERIFIED: 'VERIFIED',
  UNVERIFIED: 'UNVERIFIED',
  FAILED: 'FAILED',
});

// Create or fetch a dedicated US-Egress VPN group for Gemini/Spotify/YouTube Music/AI apps.
// NOTE: countryVerified is ALWAYS false until confirmed by an independent egress check!
function createUsEgressGroup(groupManager, memberIds = [], extra = {}) {
  const id = extra.id || 'grp_us_egress';
  const existing = groupManager.groups.get(id);
  if (existing) {
    return { ok: true, group: existing, alreadyExists: true, countryVerified: false };
  }
  const res = groupManager.createFromTemplate(id, 'ai_us', memberIds, {
    name: extra.name || 'US Egress (AI & Media)',
    failPolicy: extra.failPolicy === 'fail_open' ? 'fail_open' : 'fail_closed',
    minQualityScore: Number.isFinite(extra.minQualityScore) ? extra.minQualityScore : 50,
    ...extra,
  });
  return { ...res, countryVerified: false, targetServices: [...US_EGRESS_DEFAULT_SERVICES] };
}

// Extended conflict & validation check (builds on validateRoutingPolicies without duplicating).
function detectPolicyConflicts({
  deviceRules = [],
  serviceRules = [],
  geoRouter = null,
  knownGroupIds = new Set(),
} = {}) {
  const base = validateRoutingPolicies({ deviceRules, serviceRules, knownGroupIds });
  const conflicts = [...base.conflicts];
  const errors = [...base.errors];

  // Detect conflicting device vs device+service rules targeting the same device with direct vs vpn_required
  const deviceGlobal = new Map();
  for (const r of deviceRules) {
    if (!r || !r.targetId) continue;
    const key = `${r.targetType}:${r.targetId}`;
    if (!r.service) deviceGlobal.set(key, r.action);
  }
  for (const r of deviceRules) {
    if (!r || !r.targetId || !r.service) continue;
    const key = `${r.targetType}:${r.targetId}`;
    const baseAction = deviceGlobal.get(key);
    if (baseAction && baseAction !== r.action) {
      conflicts.push({
        scope: 'precedence_override',
        key: `${key}:${String(r.service).toLowerCase()}`,
        baseAction,
        overrideAction: r.action,
        winner: 'device_service_override',
      });
    }
  }

  // Detect custom geo direct/proxy/block overlaps
  if (geoRouter) {
    const directSet = new Set(geoRouter.customDirect || []);
    const proxySet = new Set(geoRouter.customProxy || []);
    const blockSet = new Set(geoRouter.customBlock || []);
    for (const d of directSet) {
      if (proxySet.has(d)) conflicts.push({ scope: 'geo', key: d, error: 'GEO_DIRECT_PROXY_CONFLICT', winner: 'custom-direct' });
      if (blockSet.has(d)) conflicts.push({ scope: 'geo', key: d, error: 'GEO_BLOCK_DIRECT_CONFLICT', winner: 'custom-block' });
    }
    for (const d of proxySet) {
      if (blockSet.has(d)) conflicts.push({ scope: 'geo', key: d, error: 'GEO_BLOCK_PROXY_CONFLICT', winner: 'custom-block' });
    }
  }

  return {
    ok: errors.length === 0 && conflicts.filter((c) => c.scope !== 'precedence_override').length === 0,
    errors,
    conflicts,
  };
}

// Controlled failover & failback wrapper over VpnGroupManager with anti-flapping + active-tunnel budget.
function evaluateGroupWithFailback({
  groupId,
  groupManager,
  candidatesById,
  nowMs = Date.now(),
  minDwellMs = 30_000,
  minImprovementPoints = 10,
  maxConcurrentTunnels = null,
  activeTunnelCount = 0,
  lastSwitchAtMs = null,
  stickinessKey = null,
} = {}) {
  const group = groupManager && groupManager.groups.get(groupId);
  const st = groupManager && groupManager.groupState.get(groupId);
  if (!group || !st) {
    return {
      ok: false,
      action: 'block_fail_closed',
      reason: 'unknown-group',
      selectedProfileId: null,
      fallbackState: 'block_fail_closed',
      countryVerified: false,
    };
  }

  // Enforce active-tunnel resource budget when a new tunnel would need to open
  if (
    Number.isInteger(maxConcurrentTunnels)
    && maxConcurrentTunnels >= 0
    && !st.activeProfileId
    && activeTunnelCount >= maxConcurrentTunnels
  ) {
    return {
      ok: false,
      action: group.failPolicy === 'fail_open' ? 'direct_allowed' : 'block_fail_closed',
      reason: 'max-concurrent-tunnels-reached',
      selectedProfileId: null,
      fallbackState: group.failPolicy === 'fail_open' ? 'direct_fallback_explicit' : 'block_fail_closed',
      countryVerified: false,
    };
  }

  const getEntry = (pid) => (candidatesById instanceof Map ? candidatesById.get(pid) : candidatesById?.[pid]) || null;
  const prevActiveId = st.activeProfileId;
  const prevEntry = prevActiveId ? getEntry(prevActiveId) : null;
  const prevHealthy = Boolean(
    prevEntry
    && prevEntry.profile
    && prevEntry.profile.enabled !== false
    && prevEntry.health
    && (prevEntry.health.state === HEALTH_STATES.HEALTHY || prevEntry.health.state === HEALTH_STATES.DEGRADED),
  );
  const prevScore = prevHealthy && Number.isFinite(prevEntry.health.qualityScore) ? prevEntry.health.qualityScore : 0;

  const pick = groupManager.selectForGroup(groupId, candidatesById, { stickinessKey });

  if (!pick.ok) {
    return {
      ...pick,
      fallbackState: pick.action === 'direct_allowed' ? 'direct_fallback_explicit' : 'block_fail_closed',
      countryVerified: false,
      switched: Boolean(prevActiveId),
    };
  }

  // Controlled failback: if switching between two healthy profiles without manual override,
  // hold previous active unless minDwellMs elapsed AND new score beats old by minImprovementPoints.
  if (
    prevHealthy
    && pick.selectedProfileId !== prevActiveId
    && !st.manualOverrideId
    && pick.reason !== 'group-manual-override'
    && group.mode !== 'round_robin'
    && group.mode !== 'weighted'
  ) {
    const newEntry = getEntry(pick.selectedProfileId);
    const newScore = newEntry && newEntry.health && Number.isFinite(newEntry.health.qualityScore)
      ? newEntry.health.qualityScore
      : 0;
    const withinDwell = Number.isFinite(lastSwitchAtMs) && (nowMs - lastSwitchAtMs < minDwellMs);
    const marginTooSmall = (newScore - prevScore) < minImprovementPoints;
    if (withinDwell || marginTooSmall) {
      st.activeProfileId = prevActiveId;
      return {
        ok: true,
        action: 'forward_vpn',
        reason: withinDwell ? 'failback-held-dwell' : 'failback-held-hysteresis',
        selectedProfileId: prevActiveId,
        fallbackState: 'held_previous',
        countryVerified: false,
        switched: false,
      };
    }
  }

  let fallbackState = 'primary';
  if (pick.reason === 'group-manual-override') fallbackState = 'manual_override';
  else if (pick.reason === 'group-fallback' || pick.reason === 'group-region-fallback') fallbackState = 'fallback';

  return {
    ...pick,
    fallbackState,
    countryVerified: false,
    switched: pick.selectedProfileId !== prevActiveId,
  };
}

// Compute effective routing policy (strictly COMPUTED — never claims APPLIED or VERIFIED!).
function evaluateEffectivePolicy({
  deviceId = null,
  deviceGroupId = null,
  isGuest = false,
  isUnknown = false,
  service = 'general',
  domain = null,
  ip = null,
  geoRouter = null,
  deviceRules = [],
  serviceRules = [],
  groupManager = null,
  candidatesById = new Map(),
  defaultGroupId = null,
  killSwitch = true,
  blockUdp443 = false,
  blockIpv6Leak = true,
  failPolicy = 'fail_closed',
} = {}) {
  const knownGroupIds = groupManager ? new Set(groupManager.groups.keys()) : new Set();
  const conflictCheck = detectPolicyConflicts({ deviceRules, serviceRules, geoRouter, knownGroupIds });

  const leakGuards = {
    killSwitch: Boolean(killSwitch),
    udp443Blocked: Boolean(blockUdp443),
    ipv6LeakBlocked: Boolean(blockIpv6Leak),
    tunnelDnsOnly: true,
  };

  // 1. Explicit geo custom block / custom direct take top priority (e.g. local banking/gov override)
  if (geoRouter && domain) {
    const dm = geoRouter.matchDomain(domain);
    if (dm.action === 'block') {
      leakGuards.tunnelDnsOnly = false;
      return {
        policyStatus: POLICY_PLANES.COMPUTED,
        applied: false,
        verified: false,
        action: 'block',
        profileId: null,
        groupId: null,
        reason: `geo:${dm.reason}`,
        fallbackState: 'block_policy',
        countryVerified: false,
        conflicts: conflictCheck.conflicts,
        leakGuards,
      };
    }
    if (dm.action === 'direct' && (dm.reason === 'custom-direct' || dm.reason === 'bank' || dm.reason === 'gov')) {
      leakGuards.tunnelDnsOnly = false;
      return {
        policyStatus: POLICY_PLANES.COMPUTED,
        applied: false,
        verified: false,
        action: 'direct',
        profileId: null,
        groupId: null,
        reason: `geo:${dm.reason}`,
        fallbackState: 'direct_policy',
        countryVerified: false,
        conflicts: conflictCheck.conflicts,
        leakGuards,
      };
    }
  }

  // 2. IPv4 / IPv6 geoip-ir check (when no explicit device/service override forces VPN)
  const hasExplicitRule = Boolean(
    (deviceId && deviceRules.some((r) => r.targetType === 'device' && r.targetId === deviceId))
    || (deviceGroupId && deviceRules.some((r) => r.targetType === 'device_group' && r.targetId === deviceGroupId))
    || (isGuest && deviceRules.some((r) => r.targetType === 'guest'))
    || (isUnknown && deviceRules.some((r) => r.targetType === 'unknown'))
    || serviceRules.some((r) => r.service && r.service.toLowerCase() === String(service || 'general').toLowerCase()),
  );

  if (!hasExplicitRule && geoRouter && ip) {
    const im = geoRouter.matchIp(ip);
    if (im.action === 'direct' || im.action === 'block') {
      leakGuards.tunnelDnsOnly = false;
      return {
        policyStatus: POLICY_PLANES.COMPUTED,
        applied: false,
        verified: false,
        action: im.action,
        profileId: null,
        groupId: null,
        reason: `geo:${im.reason}`,
        fallbackState: im.action === 'direct' ? 'direct_policy' : 'block_policy',
        countryVerified: false,
        conflicts: conflictCheck.conflicts,
        leakGuards,
      };
    }
  }

  if (!hasExplicitRule && geoRouter && domain) {
    const dm = geoRouter.matchDomain(domain);
    if (dm.action === 'direct') {
      leakGuards.tunnelDnsOnly = false;
      return {
        policyStatus: POLICY_PLANES.COMPUTED,
        applied: false,
        verified: false,
        action: 'direct',
        profileId: null,
        groupId: null,
        reason: `geo:${dm.reason}`,
        fallbackState: 'direct_policy',
        countryVerified: false,
        conflicts: conflictCheck.conflicts,
        leakGuards,
      };
    }
  }

  // 3. Delegate device / device_group / guest / unknown / service precedence to existing resolver
  const decision = resolveTrafficPolicy({
    deviceId,
    deviceGroupId,
    isGuest,
    isUnknown,
    service,
    deviceRules,
    serviceRules,
    groupManager,
    candidatesById,
    defaultGroupId,
    killSwitch,
    blockUdp443,
    blockIpv6Leak,
  });

  // Explicit user-selected fail_open fallback ONLY if caller chose failPolicy='fail_open' and rule is NOT vpn_required
  let action = decision.action;
  let reason = decision.reason;
  let fallbackState = 'primary';
  if (action === 'block' && String(reason).startsWith('vpn-fail-closed:')) {
    const isRequired = serviceRules.some((r) => r.service && r.service.toLowerCase() === String(service || 'general').toLowerCase() && r.action === 'vpn_required')
      || deviceRules.some((r) => r.targetId === deviceId && r.action === 'vpn_required');
    if (failPolicy === 'fail_open' && !isRequired) {
      action = 'direct';
      reason = `explicit-direct-fallback:${reason}`;
      fallbackState = 'direct_fallback_explicit';
    } else {
      fallbackState = 'block_fail_closed';
    }
  } else if (action === 'direct') {
    fallbackState = String(reason).startsWith('group-fail-open:') ? 'direct_fallback_explicit' : 'direct_policy';
  } else if (action === 'block') {
    fallbackState = 'block_policy';
  } else if (String(reason).includes('manual-override')) {
    fallbackState = 'manual_override';
  } else if (String(reason).includes('fallback')) {
    fallbackState = 'fallback';
  }

  return {
    policyStatus: POLICY_PLANES.COMPUTED,
    applied: false,
    verified: false,
    action,
    profileId: decision.profileId || null,
    groupId: decision.groupId || null,
    reason,
    fallbackState,
    countryVerified: false,
    conflicts: conflictCheck.conflicts,
    leakGuards: decision.leakGuards,
  };
}

// Compile effective policy into engine-specific routing config (Xray or sing-box).
// Separates COMPUTED policy, APPLIED engine config, VERIFIED payload, and HN-N4 Linux handoff.
function compilePolicyRouting(effective, {
  engine = 'xray',
  proxyTag = 'proxy',
  directTag = 'direct',
  blockTag = 'block',
  geoRouter = null,
} = {}) {
  if (!effective || typeof effective !== 'object') {
    return { ok: false, error: 'INVALID_EFFECTIVE_POLICY' };
  }
  const guards = effective.leakGuards || {};
  const finalTag = effective.action === 'forward_vpn'
    ? proxyTag
    : (effective.action === 'direct' ? directTag : blockTag);

  const irDomains = geoRouter ? [
    ...(geoRouter.customDirect || []),
    ...((geoRouter.profile && geoRouter.profile.categories && geoRouter.profile.categories.bank) || []),
    ...((geoRouter.profile && geoRouter.profile.categories && geoRouter.profile.categories.gov) || []),
    ...((geoRouter.profile && geoRouter.profile.categories && geoRouter.profile.categories['geosite-ir']) || []),
  ] : [];
  const irCidrs = geoRouter ? ((geoRouter.profile && geoRouter.profile.categories && geoRouter.profile.categories['geoip-ir']) || []) : [];

  let compiledRouting;
  if (engine === 'xray') {
    const rules = [];
    // DNS leak guard: route port 53 through VPN when tunnelDnsOnly is active
    if (guards.tunnelDnsOnly && effective.action === 'forward_vpn') {
      rules.push({ type: 'field', port: '53', outboundTag: proxyTag });
    }
    // UDP/443 QUIC policy
    if (guards.udp443Blocked) {
      rules.push({ type: 'field', network: 'udp', port: '443', outboundTag: blockTag });
    }
    // IPv6 leak guard when forcing VPN
    if (guards.ipv6LeakBlocked && effective.action === 'forward_vpn') {
      rules.push({ type: 'field', ip: ['::/0'], outboundTag: blockTag });
    }
    if (irDomains.length) {
      rules.push({ type: 'field', domain: [...new Set(irDomains)].map((d) => `domain:${d}`), outboundTag: directTag });
    }
    if (irCidrs.length) {
      rules.push({ type: 'field', ip: [...new Set(irCidrs)], outboundTag: directTag });
    }
    // Default catch-all enforces kill-switch (blockTag) on fail-closed!
    rules.push({ type: 'field', network: 'tcp,udp', outboundTag: finalTag });
    compiledRouting = { domainStrategy: 'IPIfNonMatch', rules };
  } else if (engine === 'singbox') {
    const rules = [];
    if (guards.tunnelDnsOnly && effective.action === 'forward_vpn') {
      rules.push({ port: [53], outbound: proxyTag });
    }
    if (guards.udp443Blocked) {
      rules.push({ network: ['udp'], port: [443], action: 'reject' });
    }
    if (guards.ipv6LeakBlocked && effective.action === 'forward_vpn') {
      rules.push({ ip_cidr: ['::/0'], action: 'reject' });
    }
    if (irDomains.length) {
      rules.push({ domain_suffix: [...new Set(irDomains)], outbound: directTag });
    }
    if (irCidrs.length) {
      rules.push({ ip_cidr: [...new Set(irCidrs)], outbound: directTag });
    }
    compiledRouting = { rules, final: finalTag };
  } else {
    return { ok: false, error: 'UNSUPPORTED_ENGINE' };
  }

  return {
    ok: true,
    engine,
    computed: redactObject(effective),
    applied: { status: POLICY_PLANES.NOT_APPLIED, validationOk: null },
    verified: { status: POLICY_PLANES.UNVERIFIED, trafficVerified: false },
    compiledRouting,
    // Declarative contract for HN-N4 Linux/nftables/Multi-WAN layer (never rebuilt here!).
    hnN4Handoff: {
      requiresLinuxDataplane: Boolean(guards.killSwitch || guards.ipv6LeakBlocked),
      needsKillSwitchNft: Boolean(guards.killSwitch && effective.action !== 'direct'),
      ipv6LeakGuard: Boolean(guards.ipv6LeakBlocked),
      udp443Policy: guards.udp443Blocked ? 'block' : 'allow',
    },
  };
}

// Safe validate -> apply -> verify helper keeping COMPUTED / APPLIED / VERIFIED distinct.
async function applyCompiledPolicy({ compiled, engineConfig, runtime, validateConfig }) {
  if (!compiled || !compiled.ok || !runtime) {
    return {
      ok: false,
      error: 'INVALID_COMPILED_POLICY',
      applied: { status: POLICY_PLANES.FAILED, validationOk: false },
      verified: { status: POLICY_PLANES.UNVERIFIED, trafficVerified: false },
    };
  }
  const val = await Promise.resolve().then(() => validateConfig(engineConfig));
  if (!val || val.ok !== true) {
    return {
      ok: false,
      error: (val && val.error) || 'config-invalid',
      applied: { status: POLICY_PLANES.FAILED, validationOk: false },
      verified: { status: POLICY_PLANES.UNVERIFIED, trafficVerified: false },
    };
  }
  const startRes = await runtime.start(engineConfig);
  if (!startRes.ok) {
    return {
      ok: false,
      error: startRes.error,
      rolledBack: Boolean(startRes.rolledBack),
      applied: { status: POLICY_PLANES.FAILED, validationOk: true },
      verified: { status: POLICY_PLANES.UNVERIFIED, trafficVerified: false },
    };
  }
  const health = await runtime.checkHealth();
  return {
    ok: true,
    applied: { status: POLICY_PLANES.APPLIED, validationOk: true, pid: startRes.pid ?? null },
    verified: {
      status: health && health.ok === true ? POLICY_PLANES.VERIFIED : POLICY_PLANES.UNVERIFIED,
      trafficVerified: Boolean(health && health.ok === true),
      latencyMs: health ? (health.latencyMs ?? null) : null,
    },
  };
}

// Plan due refreshes across multiple independent SubscriptionAutomation sources (reuses automation.cjs).
function planScheduledRefreshes(automation, nowMs = Date.now()) {
  if (!automation || !(automation.meta instanceof Map)) return [];
  const due = [];
  for (const [sourceId, meta] of automation.meta.entries()) {
    const lastAt = meta.lastSuccessAtMs ?? meta.lastFailedAtMs ?? null;
    const elapsed = lastAt === null ? Infinity : (nowMs - lastAt);
    if (elapsed >= meta.intervalMs) {
      due.push({
        sourceId,
        intervalMs: meta.intervalMs,
        conditionalHeaders: automation.buildConditionalHeaders(sourceId),
        failures: meta.failures || 0,
      });
    }
  }
  return due;
}

module.exports = {
  US_EGRESS_DEFAULT_SERVICES,
  POLICY_PLANES,
  createUsEgressGroup,
  detectPolicyConflicts,
  evaluateGroupWithFailback,
  evaluateEffectivePolicy,
  compilePolicyRouting,
  applyCompiledPolicy,
  planScheduledRefreshes,
};
