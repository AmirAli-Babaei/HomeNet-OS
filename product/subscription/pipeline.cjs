// LAB_ONLY: unified offline subscription pipeline chaining:
// parse.cjs -> dedupeNodes -> refresh.cjs (subscription-userinfo) ->
// profile-model.cjs -> probe-contract.cjs -> health.cjs (7 states + quality score) ->
// select.cjs (policy + hysteresis) -> engine-router.cjs (B2/B7) -> geo-profile.cjs (B4) ->
// config-render.cjs (B3) -> core-bridge.cjs (sanitized summary + profile-import payload).
// FIXED (HN-N2 Phase 1): accepts BOTH real runProbes() structured records AND legacy numeric RTTs!
// Pure functions only: zero network calls, zero hardware access, zero secret leaks.
'use strict';

const { parseSubscription, dedupeNodes } = require('./parse.cjs');
const { parseSubscriptionUserinfo } = require('./refresh.cjs');
const { createCanonicalProfile } = require('./profile-model.cjs');
const { normalizeProbeResult } = require('./probe-contract.cjs');
const { classifyHealth, scoreQuality, HEALTH_STATES } = require('./health.cjs');
const { probeCapabilitiesFromVersions, routeNodeToEngine } = require('./engine-router.cjs');
const { DEFAULT_SEED, validateGeoProfile } = require('./geo-profile.cjs');
const {
  renderXrayOutbound,
  renderSingboxOutbound,
  canonicalJson,
  redactOutbound,
} = require('./config-render.cjs');
const {
  sanitizeProfileName,
  buildProfileImportPayload,
  redactPayload,
} = require('./core-bridge.cjs');

const DEFAULT_XRAY_VERSION = 'Xray 26.9.8 (Xray, Penetrates Everything.)';
const DEFAULT_SINGBOX_VERSION = 'sing-box version 1.11.4';

function lookupProbe(probeResults, nodeRaw, profileId) {
  if (!probeResults) return undefined;
  if (probeResults instanceof Map) {
    if (probeResults.has(nodeRaw)) return probeResults.get(nodeRaw);
    if (profileId && probeResults.has(profileId)) return probeResults.get(profileId);
    return undefined;
  }
  if (typeof probeResults === 'object' && !Array.isArray(probeResults)) {
    if (Object.hasOwn(probeResults, nodeRaw)) return probeResults[nodeRaw];
    if (profileId && Object.hasOwn(probeResults, profileId)) return probeResults[profileId];
  }
  return undefined;
}

function buildFullRoutingPlan({
  text,
  sourceId = 'inline',
  headers = null,
  xrayText = DEFAULT_XRAY_VERSION,
  singboxText = DEFAULT_SINGBOX_VERSION,
  prefer = 'singbox',
  geoProfile = null,
  nowMs = Date.now(),
  probeResults = null,
  healthPolicy = null,
  scoringProfile = 'default',
  importId = 1,
  dns = ['1.1.1.1'],
} = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'EMPTY_SUBSCRIPTION' };
  }
  const geoChecked = validateGeoProfile(geoProfile || DEFAULT_SEED);
  if (!geoChecked.ok) {
    return { ok: false, error: geoChecked.error };
  }

  const capabilities = probeCapabilitiesFromVersions({ xrayText, singboxText });
  const parsed = parseSubscription(text);
  if (parsed.error) {
    return { ok: false, error: parsed.error };
  }
  const uniqueNodes = dedupeNodes(parsed.valid);
  const duplicateCount = parsed.valid.length - uniqueNodes.length;
  const userinfo = headers
    ? parseSubscriptionUserinfo(
      typeof headers === 'string'
        ? headers
        : (typeof headers.get === 'function' ? headers.get('subscription-userinfo') : headers['subscription-userinfo']),
      nowMs,
    )
    : null;

  const accepted = [];
  const rejected = [];
  const xrayOutbounds = [];
  const singboxOutbounds = [];
  let bestVless = null;

  uniqueNodes.forEach((node, idx) => {
    const profile = createCanonicalProfile(node, { sourceId });
    const label = sanitizeProfileName(node.name, idx + 1);
    const route = routeNodeToEngine(node, capabilities, { prefer });
    if (!route.accepted) {
      rejected.push({
        index: idx,
        profileId: profile.profileId,
        name: label,
        protocol: route.protocol,
        reason: route.reason,
      });
      return;
    }

    const tag = `node-${idx + 1}`;
    let outbound;
    try {
      outbound = route.engine === 'xray'
        ? renderXrayOutbound(node, { tag })
        : renderSingboxOutbound(node, { tag });
    } catch (err) {
      rejected.push({
        index: idx,
        profileId: profile.profileId,
        name: label,
        protocol: route.protocol,
        reason: `render-error:${err.message}`,
      });
      return;
    }

    const rawProbe = lookupProbe(probeResults, node.raw, profile.profileId);
    // Preserve timestamp fallback for legacy numeric probes (`Map<raw, 45>`).
    const normProbe = rawProbe !== undefined
      ? normalizeProbeResult(rawProbe, { fallbackAtMs: typeof rawProbe === 'number' ? nowMs : null })
      : null;

    const health = classifyHealth(profile, normProbe, { nowMs, policy: healthPolicy || {} });
    const isSelectableState = health.state === HEALTH_STATES.HEALTHY || health.state === HEALTH_STATES.DEGRADED;
    const scored = isSelectableState && normProbe
      ? scoreQuality({ probe: normProbe, nowMs, policy: healthPolicy || {}, scoringProfile, priority: profile.priority })
      : { score: null, breakdown: null };

    // Keep backwards-compatible boolean `healthy` field alongside rich `healthState`.
    const healthy = health.state === HEALTH_STATES.UNKNOWN
      ? null
      : (health.state === HEALTH_STATES.HEALTHY || health.state === HEALTH_STATES.DEGRADED);

    if (route.engine === 'xray') xrayOutbounds.push(outbound);
    else singboxOutbounds.push(outbound);

    const entry = {
      index: idx,
      profileId: profile.profileId,
      tag,
      name: label,
      host: node.host,
      port: node.port,
      protocol: route.protocol,
      transport: route.transport,
      security: route.security,
      engine: route.engine,
      reason: route.reason,
      healthy,
      healthState: health.state,
      healthReason: health.reason,
      rttMs: normProbe && normProbe.ok ? normProbe.latencyMs : null,
      lossPct: normProbe ? normProbe.lossPct : null,
      jitterMs: normProbe && normProbe.ok ? normProbe.jitterMs : null,
      probeAtMs: normProbe ? normProbe.atMs : null,
      probeType: normProbe ? normProbe.probeType : null,
      errorCategory: normProbe ? normProbe.errorCategory : null,
      qualityScore: scored.score,
      scoreBreakdown: scored.breakdown,
      redactedOutbound: redactOutbound(outbound),
    };
    accepted.push(entry);

    if (node.protocol === 'vless' && healthy !== false) {
      const candidateScore = entry.qualityScore !== null ? entry.qualityScore : -1;
      const bestScore = bestVless && bestVless.entry.qualityScore !== null ? bestVless.entry.qualityScore : -1;
      if (!bestVless || candidateScore > bestScore || (candidateScore === bestScore && entry.profileId < bestVless.entry.profileId)) {
        bestVless = { node, entry };
      }
    }
  });

  // Sort accepted entries: selectable (highest qualityScore first), then UNKNOWN, then STALE/UNREACHABLE.
  accepted.sort((a, b) => {
    const rank = (x) => (x.healthy === true ? 0 : x.healthy === null ? 1 : 2);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.healthy === true && b.healthy === true) {
      const diff = (b.qualityScore ?? -1) - (a.qualityScore ?? -1);
      if (diff !== 0) return diff;
    }
    return a.index - b.index;
  });

  let coreImport = null;
  let coreImportPayload = null;
  if (bestVless) {
    try {
      coreImportPayload = buildProfileImportPayload({ selected: { node: bestVless.node } }, { id: importId, dns });
      coreImport = redactPayload(coreImportPayload);
    } catch {
      coreImport = null;
      coreImportPayload = null;
    }
  }

  // Secret-free summary safe for logs, API responses, and UI tables.
  const summary = Object.freeze({
    ok: true,
    totalParsed: parsed.nodes.length,
    validCount: parsed.valid.length,
    uniqueCount: uniqueNodes.length,
    duplicateCount,
    invalidCount: parsed.invalid.length,
    acceptedCount: accepted.length,
    rejectedCount: rejected.length,
    engineCounts: {
      xray: xrayOutbounds.length,
      singbox: singboxOutbounds.length,
    },
    geoProfileVersion: geoChecked.profile.version,
    geoProfileSha256: geoChecked.profile.sha256,
    userinfo,
    capabilities,
    nodes: accepted,
    rejected,
    coreImport,
  });

  return {
    ok: true,
    summary,
    configs: {
      xrayJson: canonicalJson({ outbounds: xrayOutbounds }),
      singboxJson: canonicalJson({ outbounds: singboxOutbounds }),
    },
    coreImportPayload,
  };
}

module.exports = {
  DEFAULT_XRAY_VERSION,
  DEFAULT_SINGBOX_VERSION,
  buildFullRoutingPlan,
};
