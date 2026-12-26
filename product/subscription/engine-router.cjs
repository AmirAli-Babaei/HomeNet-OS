// LAB_ONLY: core-agnostic normalized node features + version-aware engine capability router.
// Implements Backlog B2 (capability matrix) and B7 (version-aware REALITY routing / Xray fallback).
// Pure functions only: zero network calls, zero process execution, zero raw-link/UUID leaks.
'use strict';

const SUPPORTED_PROTOCOLS = new Set(['vless', 'vmess', 'trojan', 'ss', 'hysteria2', 'tuic']);

function parseVersion(text) {
  if (typeof text !== 'string') return null;
  const m = text.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), raw: `${m[1]}.${m[2]}.${m[3]}` };
}

function cmpVersion(a, b) {
  if (!a || !b) return null;
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

// Pure parser over recorded version outputs (e.g. `xray version`, `sing-box version`).
// Unknown or missing outputs fail closed (present: false, version: null).
function probeCapabilitiesFromVersions({ xrayText = '', singboxText = '' } = {}) {
  const xrayVer = parseVersion(xrayText);
  const sbVer = parseVersion(singboxText);
  const xrayXhttp = Boolean(xrayVer && (xrayVer.major > 24 || (xrayVer.major === 24 && xrayVer.minor >= 11) || (xrayVer.major === 1 && xrayVer.minor >= 8 && xrayVer.patch >= 24)));
  const xrayReality = Boolean(xrayVer && (xrayVer.major >= 24 || (xrayVer.major === 1 && xrayVer.minor >= 8)));
  // Conservative rule (B7): only treat sing-box as MLKEM-safe when explicitly verified via flag
  // or future baseline >= 1.13.0; unknown/older versions fall back to Xray for REALITY.
  const sbQuic = Boolean(sbVer && (sbVer.major > 1 || (sbVer.major === 1 && sbVer.minor >= 8)));
  const sbRealityMlKemSafe = Boolean(sbVer && cmpVersion(sbVer, { major: 1, minor: 13, patch: 0 }) >= 0);

  return {
    xray: {
      present: Boolean(xrayVer),
      version: xrayVer ? xrayVer.raw : null,
      protocols: xrayVer ? ['vless', 'vmess', 'trojan', 'ss'] : [],
      transports: xrayVer ? ['tcp', 'raw', 'ws', 'grpc', 'httpupgrade', ...(xrayXhttp ? ['xhttp'] : [])] : [],
      reality: xrayReality,
      realityPq: xrayVer ? xrayVer.major >= 25 : false,
      flatSettings: Boolean(xrayVer && (xrayVer.major > 26 || (xrayVer.major === 26 && xrayVer.minor >= 10))),
    },
    singbox: {
      present: Boolean(sbVer),
      version: sbVer ? sbVer.raw : null,
      protocols: sbVer ? ['vless', 'vmess', 'trojan', 'ss', ...(sbQuic ? ['hysteria2', 'tuic'] : [])] : [],
      transports: sbVer ? ['tcp', 'raw', 'ws', 'grpc', 'httpupgrade'] : [],
      reality: Boolean(sbVer),
      realityMlKemSafe: sbRealityMlKemSafe,
    },
  };
}

// Extract normalized non-secret protocol features from a parsed node.
// Never returns node.raw, UUID, password, publicKey, shortId, or query string values.
function extractNodeFeatures(node) {
  if (!node || !node.valid || !SUPPORTED_PROTOCOLS.has(node.protocol)) {
    return { valid: false, protocol: node && node.protocol || null, transport: null, security: null, hasPqReality: false, hasVisionFlow: false };
  }
  let transport = null;
  let security = null;
  let hasPqReality = false;
  let hasVisionFlow = false;

  if (node.protocol === 'hysteria2' || node.protocol === 'tuic') {
    transport = 'quic';
    security = 'tls';
  } else if (typeof node.raw === 'string' && node.protocol !== 'vmess' && node.protocol !== 'ss') {
    try {
      const u = new URL(node.raw);
      const q = new Map();
      for (const [k, v] of u.searchParams.entries()) q.set(k.toLowerCase(), v.toLowerCase());
      transport = q.get('type') || 'tcp';
      if (transport === 'raw') transport = 'tcp';
      security = q.get('security') || (node.protocol === 'trojan' ? 'tls' : 'none');
      hasPqReality = Boolean(q.get('pqv'));
      hasVisionFlow = q.get('flow') === 'xtls-rprx-vision';
    } catch {
      return { valid: false, protocol: node.protocol, transport: null, security: null, hasPqReality: false, hasVisionFlow: false };
    }
  } else if (node.protocol === 'vmess' && typeof node.raw === 'string') {
    try {
      const b64 = node.raw.slice('vmess://'.length).split('#')[0].replace(/\s+/g, '');
      const j = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
      transport = typeof j.net === 'string' && j.net.trim() ? j.net.trim().toLowerCase() : 'tcp';
      security = typeof j.tls === 'string' && j.tls.trim().toLowerCase() === 'tls' ? 'tls' : 'none';
    } catch {
      return { valid: false, protocol: 'vmess', transport: null, security: null, hasPqReality: false, hasVisionFlow: false };
    }
  } else if (node.protocol === 'ss') {
    transport = 'tcp';
    security = 'aead';
  }

  return {
    valid: true,
    protocol: node.protocol,
    transport,
    security,
    hasPqReality,
    hasVisionFlow,
  };
}

function canRun(cap, features) {
  if (!cap || !cap.present) return false;
  if (!Array.isArray(cap.protocols) || !cap.protocols.includes(features.protocol)) return false;
  if (features.protocol === 'hysteria2' || features.protocol === 'tuic') return true;
  if (features.transport && (!Array.isArray(cap.transports) || !cap.transports.includes(features.transport))) return false;
  if (features.security === 'reality' && !cap.reality) return false;
  return true;
}

// Route a normalized node to 'xray' or 'singbox' using observed capabilities.
// Fails closed (accepted: false, engine: null) whenever compatibility is unknown or missing.
function routeNodeToEngine(node, capabilities, opts = {}) {
  const f = extractNodeFeatures(node);
  const base = { protocol: f.protocol, transport: f.transport, security: f.security };
  if (!f.valid) return { ...base, accepted: false, engine: null, reason: 'invalid-or-unsupported-node' };

  const prefer = opts.prefer === 'singbox' ? 'singbox' : 'xray';
  const xray = capabilities && capabilities.xray;
  const sb = capabilities && capabilities.singbox;

  // Rule 1 (B2): XHTTP is Xray-only.
  if (f.transport === 'xhttp') {
    if (canRun(xray, f)) return { ...base, accepted: true, engine: 'xray', reason: 'xhttp-requires-xray' };
    return { ...base, accepted: false, engine: null, reason: 'xhttp-xray-unavailable' };
  }

  // Rule 2 (B2): Hysteria2 / TUIC are sing-box-only.
  if (f.protocol === 'hysteria2' || f.protocol === 'tuic') {
    if (canRun(sb, f)) return { ...base, accepted: true, engine: 'singbox', reason: 'quic-protocol-requires-singbox' };
    return { ...base, accepted: false, engine: null, reason: 'quic-singbox-unavailable' };
  }

  // Rule 3 (B7): Version-aware REALITY routing with safe fallback to Xray on MLKEM/PQ uncertainty.
  if (f.security === 'reality') {
    const sbSafe = canRun(sb, f) && sb.realityMlKemSafe === true && !f.hasPqReality;
    const xrOk = canRun(xray, f) && (!f.hasPqReality || xray.realityPq === true);
    if (prefer === 'singbox' && sbSafe) {
      return { ...base, accepted: true, engine: 'singbox', reason: 'reality-singbox-verified-safe' };
    }
    if (xrOk) {
      const reason = prefer === 'singbox'
        ? (f.hasPqReality ? 'reality-pq-fallback-xray' : 'reality-mlkem-fallback-xray')
        : 'reality-xray';
      return { ...base, accepted: true, engine: 'xray', reason };
    }
    if (sbSafe) return { ...base, accepted: true, engine: 'singbox', reason: 'reality-singbox-verified-safe' };
    return { ...base, accepted: false, engine: null, reason: 'reality-no-compatible-engine' };
  }

  // Rule 4: Standard protocols follow preference when both engines support them.
  const order = prefer === 'singbox' ? [['singbox', sb], ['xray', xray]] : [['xray', xray], ['singbox', sb]];
  for (const [name, cap] of order) {
    if (canRun(cap, f)) return { ...base, accepted: true, engine: name, reason: 'capability-match' };
  }
  return { ...base, accepted: false, engine: null, reason: 'no-compatible-engine' };
}

module.exports = {
  parseVersion,
  probeCapabilitiesFromVersions,
  extractNodeFeatures,
  routeNodeToEngine,
};
