// LAB_ONLY: unified offline subscription pipeline chaining:
// parse.cjs -> dedupeNodes -> refresh.cjs (subscription-userinfo) ->
// engine-router.cjs (B2/B7) -> geo-profile.cjs (B4) -> config-render.cjs (B3) ->
// core-bridge.cjs (sanitized summary + profile-import payload).
// Pure functions only: zero network calls, zero hardware access, zero secret leaks.
'use strict';

const { parseSubscription, dedupeNodes } = require('./parse.cjs');
const { parseSubscriptionUserinfo } = require('./refresh.cjs');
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

function buildFullRoutingPlan({ text, headers = null, xrayText = DEFAULT_XRAY_VERSION, singboxText = DEFAULT_SINGBOX_VERSION, prefer = 'singbox', geoProfile = null, nowMs = Date.now(), probeResults = null, importId = 1, dns = ['1.1.1.1'] } = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'EMPTY_SUBSCRIPTION' };
  }
  const geoChecked = validateGeoProfile(geoProfile || DEFAULT_SEED);
  if (!geoChecked.ok) {
    return { ok: false, error: geoChecked.error };
  }

  const capabilities = probeCapabilitiesFromVersions({ xrayText, singboxText });
  const parsed = parseSubscription(text);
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
  let bestVlessRtt = Infinity;

  uniqueNodes.forEach((node, idx) => {
    const label = sanitizeProfileName(node.name, idx + 1);
    const route = routeNodeToEngine(node, capabilities, { prefer });
    if (!route.accepted) {
      rejected.push({
        index: idx,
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
        name: label,
        protocol: route.protocol,
        reason: `render-error:${err.message}`,
      });
      return;
    }

    const rttMs = probeResults instanceof Map ? probeResults.get(node.raw) : undefined;
    const healthy = rttMs === undefined ? null : (Number.isFinite(rttMs) && rttMs >= 0);

    if (route.engine === 'xray') xrayOutbounds.push(outbound);
    else singboxOutbounds.push(outbound);

    const entry = {
      index: idx,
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
      rttMs: healthy ? rttMs : null,
      redactedOutbound: redactOutbound(outbound),
    };
    accepted.push(entry);

    if (node.protocol === 'vless' && healthy !== false) {
      const score = healthy ? rttMs : Infinity;
      if (!bestVless || score < bestVlessRtt) {
        bestVless = { node, entry };
        bestVlessRtt = score;
      }
    }
  });

  // Sort accepted entries: measured healthy nodes by lowest RTT, then unprobed, then failed.
  accepted.sort((a, b) => {
    const rank = (x) => (x.healthy === true ? 0 : x.healthy === null ? 1 : 2);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.healthy === true && b.healthy === true) return a.rttMs - b.rttMs;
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
    // Config bundles stay separate from `summary` so callers never accidentally log credentials.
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
