// LAB_ONLY: Canonical VPN Profile Model + WireGuard / WARP adapter (WP01).
// Pure functions only: zero network calls, zero hardware access, zero secret leaks in public views.
'use strict';

const crypto = require('node:crypto');
const net = require('node:net');
const { sanitizeLabel } = require('./security-guard.cjs');
const { normalizeBase64, parseQueryMap } = require('./parse.cjs');

const VALID_HEALTH_STATES = Object.freeze([
  'HEALTHY', 'DEGRADED', 'UNREACHABLE', 'UNKNOWN', 'STALE', 'DISABLED', 'INVALID',
]);

const KNOWN_QUERY_PARAMS = new Set([
  'type', 'security', 'sni', 'servername', 'fp', 'fingerprint', 'pbk', 'publickey',
  'sid', 'shortid', 'spx', 'spiderx', 'pqv', 'flow', 'alpn', 'path', 'host',
  'mode', 'extra', 'servicename', 'authority', 'headertype', 'allowinsecure',
  'insecure', 'congestion_control', 'udp_relay_mode', 'obfs', 'obfs-password',
  'pinsha256', 'encryption', 'packetencoding',
]);

// Deterministic, secret-free stable profile ID derived via SHA-256 over the canonical identity.
// Never exposes raw UUIDs, passwords, keys, or subscription tokens.
function deriveProfileId(sourceId, nodeOrIdentity) {
  const src = String(sourceId || 'local').trim() || 'local';
  const proto = String(nodeOrIdentity.protocol || 'unknown').toLowerCase();
  const host = String(nodeOrIdentity.host || '').toLowerCase();
  const port = nodeOrIdentity.port ?? '';
  const uniqueMaterial = nodeOrIdentity.raw || `${proto}:${host}:${port}:${nodeOrIdentity.name || ''}`;
  const digest = crypto.createHash('sha256').update(`${src}\0${proto}\0${host}\0${port}\0${uniqueMaterial}`, 'utf8').digest('hex');
  return `prf_${digest.slice(0, 16)}`;
}

function extractCanonicalParams(node) {
  let transport = 'tcp';
  let security = 'none';
  let tls = null;
  let reality = null;
  let xhttp = null;
  let ws = null;
  let grpc = null;
  let httpupgrade = null;
  let flow = null;
  let alpn = [];
  const unknownParams = {};

  if (!node || !node.valid) {
    return { transport: null, security: null, tls, reality, xhttp, ws, grpc, httpupgrade, flow, alpn, unknownParams };
  }

  if (node.protocol === 'hysteria2' || node.protocol === 'tuic') {
    transport = 'quic';
    security = 'tls';
    if (typeof node.raw === 'string') {
      try {
        const u = new URL(node.raw);
        const { params } = parseQueryMap(u.searchParams);
        if (params.alpn) alpn = params.alpn.split(',').map((x) => x.trim()).filter(Boolean);
        tls = {
          enabled: true,
          serverName: params.sni || node.host,
          ...(alpn.length ? { alpn } : {}),
          ...(params.pinsha256 ? { pinSha256: params.pinsha256 } : {}),
        };
        for (const [k, v] of Object.entries(params)) {
          if (!KNOWN_QUERY_PARAMS.has(k)) unknownParams[k] = v;
        }
      } catch {}
    }
    return { transport, security, tls, reality, xhttp, ws, grpc, httpupgrade, flow, alpn, unknownParams };
  }

  if (node.protocol === 'vmess' && typeof node.raw === 'string') {
    const body = node.raw.slice('vmess://'.length).split('#')[0];
    const norm = normalizeBase64(body);
    if (norm) {
      try {
        const j = JSON.parse(Buffer.from(norm, 'base64').toString('utf8'));
        transport = typeof j.net === 'string' && j.net.trim() ? j.net.trim().toLowerCase() : 'tcp';
        if (transport === 'raw') transport = 'tcp';
        security = typeof j.tls === 'string' && j.tls.trim().toLowerCase() === 'tls' ? 'tls' : 'none';
        if (typeof j.alpn === 'string' && j.alpn.trim()) {
          alpn = j.alpn.split(',').map((x) => x.trim()).filter(Boolean);
        }
        if (security === 'tls') {
          tls = { enabled: true, serverName: j.sni || j.host || node.host, fingerprint: j.fp || 'chrome', ...(alpn.length ? { alpn } : {}) };
        }
        if (transport === 'ws') ws = { path: j.path || '/', host: j.host || '' };
        if (transport === 'grpc') grpc = { serviceName: j.path || '', authority: j.host || '' };
        if (transport === 'httpupgrade') httpupgrade = { path: j.path || '/', host: j.host || '' };
      } catch {}
    }
    return { transport, security, tls, reality, xhttp, ws, grpc, httpupgrade, flow, alpn, unknownParams };
  }

  if (node.protocol === 'ss') {
    return { transport: 'tcp', security: 'aead', tls, reality, xhttp, ws, grpc, httpupgrade, flow, alpn, unknownParams };
  }

  if (typeof node.raw === 'string') {
    try {
      const u = new URL(node.raw);
      const { params } = parseQueryMap(u.searchParams);
      transport = (params.type || 'tcp').toLowerCase();
      if (transport === 'raw') transport = 'tcp';
      security = (params.security || (node.protocol === 'trojan' ? 'tls' : 'none')).toLowerCase();
      flow = params.flow || null;
      if (params.alpn) alpn = params.alpn.split(',').map((x) => x.trim()).filter(Boolean);
      const sni = params.sni || params.servername || node.host;
      const fp = params.fp || params.fingerprint || 'chrome';

      if (security === 'tls') {
        tls = { enabled: true, serverName: sni, fingerprint: fp, ...(alpn.length ? { alpn } : {}) };
      } else if (security === 'reality') {
        // Presence flags only; never expose pbk/sid values on public profile projection.
        reality = {
          enabled: true,
          serverName: sni,
          fingerprint: fp,
          hasPublicKey: Boolean(params.pbk || params.publickey),
          hasShortId: Boolean(params.sid || params.shortid),
          hasPqVerifier: Boolean(params.pqv),
          spiderX: params.spx || params.spiderx || '/',
        };
      }
      if (transport === 'xhttp') {
        xhttp = {
          mode: (params.mode || 'auto').toLowerCase(),
          path: params.path || '/',
          host: params.host || '',
          ...(params.extra ? { hasExtra: true } : {}),
        };
      } else if (transport === 'ws') {
        ws = { path: params.path || '/', host: params.host || '' };
      } else if (transport === 'grpc') {
        grpc = { serviceName: params.servicename || params.path || '', authority: params.authority || params.host || '' };
      } else if (transport === 'httpupgrade') {
        httpupgrade = { path: params.path || '/', host: params.host || '' };
      }
      for (const [k, v] of Object.entries(params)) {
        if (!KNOWN_QUERY_PARAMS.has(k)) unknownParams[k] = v;
      }
    } catch {}
  }

  return { transport, security, tls, reality, xhttp, ws, grpc, httpupgrade, flow, alpn, unknownParams };
}

function createCanonicalProfile(node, { sourceId = 'local', enabled = true, priority = 100, group = 'default', country = null, userOverride = null } = {}) {
  const valid = Boolean(node && node.valid);
  const details = extractCanonicalParams(node);
  const profileId = deriveProfileId(sourceId, node || {});
  const displayName = sanitizeLabel(node && node.name, `${node && node.protocol ? node.protocol : 'node'}-${profileId.slice(4, 10)}`);
  return {
    profileId,
    displayName,
    protocol: node && node.protocol ? String(node.protocol).toLowerCase() : null,
    transport: details.transport,
    server: node && node.host ? String(node.host).toLowerCase() : null,
    port: node && Number.isInteger(node.port) ? node.port : null,
    security: details.security,
    tls: details.tls,
    reality: details.reality,
    xhttp: details.xhttp,
    ws: details.ws,
    grpc: details.grpc,
    httpupgrade: details.httpupgrade,
    flow: details.flow,
    alpn: details.alpn,
    unknownParams: details.unknownParams,
    sourceSubscription: String(sourceId || 'local'),
    enabled: Boolean(enabled),
    priority: Number.isFinite(priority) ? priority : 100,
    group: sanitizeLabel(group, 'default', 32),
    country: typeof country === 'string' && /^[A-Z]{2}$/i.test(country.trim()) ? country.trim().toUpperCase() : inferCountryTag(node && node.name),
    healthState: valid ? (enabled ? 'UNKNOWN' : 'DISABLED') : 'INVALID',
    lastSuccessfulProbeAtMs: null,
    validationStatus: valid ? 'VALID' : 'INVALID',
    validationError: valid ? null : (node && node.error ? String(node.error) : 'invalid-node'),
    userOverride,
  };
}

function inferCountryTag(name) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const m = name.match(/(?:^|[\s\-_([\]])(DE|NL|FR|GB|UK|US|TR|FI|SE|CH|AT|CA|JP|SG|AE|IR)(?:$|[\s\-_)\]])/i);
  if (!m) return null;
  const code = m[1].toUpperCase();
  return code === 'UK' ? 'GB' : code;
}

// Strict public projection safe for Backend/Dashboard/Logs (zero raw links or secrets).
function toPublicProfile(profile, healthEntry = null) {
  if (!profile || typeof profile !== 'object') return null;
  return {
    profileId: profile.profileId,
    displayName: profile.displayName,
    protocol: profile.protocol,
    transport: profile.transport,
    server: profile.server,
    port: profile.port,
    security: profile.security,
    tls: profile.tls ? { enabled: profile.tls.enabled, serverName: profile.tls.serverName, alpn: profile.tls.alpn || [] } : null,
    reality: profile.reality ? { enabled: true, serverName: profile.reality.serverName, hasPublicKey: profile.reality.hasPublicKey, hasPqVerifier: profile.reality.hasPqVerifier } : null,
    xhttp: profile.xhttp ? { mode: profile.xhttp.mode, path: profile.xhttp.path } : null,
    sourceSubscription: profile.sourceSubscription,
    enabled: profile.enabled,
    priority: profile.priority,
    group: profile.group,
    country: profile.country,
    healthState: healthEntry ? healthEntry.state : profile.healthState,
    qualityScore: healthEntry ? healthEntry.qualityScore : null,
    lastSuccessfulProbeAtMs: healthEntry ? healthEntry.lastSuccessAtMs : profile.lastSuccessfulProbeAtMs,
    validationStatus: profile.validationStatus,
    validationError: profile.validationError,
  };
}

// WireGuard & Cloudflare WARP profile validator/adapter (Stretch Goal #16).
// Enforces the same security invariants as hn_vpn.py:
//   - refuses PreUp/PostUp/PreDown/PostDown hooks
//   - requires exactly 1 [Interface] and 1 [Peer]
//   - requires full-tunnel 0.0.0.0/0
//   - rejects loopback/unspecified interface addresses
//   - validates 32-byte Base64 keys
//   - never exposes private/preshared/public key material in public summary
function isValidWgKey(val) {
  if (typeof val !== 'string') return false;
  const norm = normalizeBase64(val.trim());
  if (!norm) return false;
  try {
    return Buffer.from(norm, 'base64').length === 32;
  } catch {
    return false;
  }
}

function parseWireGuardProfile(text, { name = 'wg-profile', sourceId = 'wireguard', isWarp = false } = {}) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'INVALID_WG_CONF' };
  let section = null;
  let interfaces = 0;
  let peers = 0;
  const data = new Map();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split('#', 1)[0].trim();
    if (!line) continue;
    if (/^\[(interface|peer)\]$/i.test(line)) {
      section = line.slice(1, -1).toLowerCase();
      if (section === 'interface') interfaces++;
      else peers++;
      continue;
    }
    const eq = line.indexOf('=');
    if (!section || eq <= 0) return { ok: false, error: 'INVALID_WG_CONF' };
    const k = line.slice(0, eq).trim().toLowerCase();
    const v = line.slice(eq + 1).trim();
    if (['preup', 'postup', 'predown', 'postdown'].includes(k)) return { ok: false, error: 'WG_HOOKS_REFUSED' };
    const key = `${section}.${k}`;
    if (['address', 'dns', 'allowedips'].includes(k) && data.has(key)) {
      data.set(key, `${data.get(key)},${v}`);
    } else if (data.has(key)) {
      return { ok: false, error: 'INVALID_WG_CONF' };
    } else {
      data.set(key, v);
    }
  }
  if (interfaces !== 1 || peers !== 1) return { ok: false, error: 'WG_ONE_PEER_REQUIRED' };

  const endpoint = data.get('peer.endpoint') || '';
  const em = endpoint.match(/^\[([^\]]+)\]:(\d{1,5})$/) || endpoint.match(/^([^:]+):(\d{1,5})$/);
  if (!em) return { ok: false, error: 'INVALID_ENDPOINT' };
  const host = em[1];
  const port = Number(em[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || host.includes('%')) {
    return { ok: false, error: 'INVALID_ENDPOINT' };
  }

  const addresses = (data.get('interface.address') || '').split(',').map((x) => x.trim()).filter(Boolean);
  const allowed = (data.get('peer.allowedips') || '').split(',').map((x) => x.trim()).filter(Boolean);
  const dns = (data.get('interface.dns') || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!addresses.length) return { ok: false, error: 'INVALID_WG_ADDRESS' };
  for (const addr of addresses) {
    const ipPart = addr.split('/')[0];
    if (!net.isIP(ipPart) || ipPart === '127.0.0.1' || ipPart === '0.0.0.0' || ipPart === '::1' || ipPart === '::') {
      return { ok: false, error: 'INVALID_WG_ADDRESS' };
    }
  }
  if (!allowed.includes('0.0.0.0/0')) return { ok: false, error: 'WG_FULL_TUNNEL_REQUIRED' };
  if (!dns.length || dns.some((d) => !net.isIP(d))) return { ok: false, error: 'VPN_DNS_REQUIRED' };
  if (!isValidWgKey(data.get('interface.privatekey')) || !isValidWgKey(data.get('peer.publickey'))) {
    return { ok: false, error: 'INVALID_KEY' };
  }
  if (data.has('peer.presharedkey') && !isValidWgKey(data.get('peer.presharedkey'))) {
    return { ok: false, error: 'INVALID_KEY' };
  }
  const mtu = Number(data.get('interface.mtu') || (isWarp ? 1280 : 1420));
  if (!Number.isInteger(mtu) || mtu < 1280 || mtu > 1500) return { ok: false, error: 'INVALID_MTU' };
  const keepalive = Number(data.get('peer.persistentkeepalive') || 25);
  if (!Number.isInteger(keepalive) || keepalive < 0 || keepalive > 65535) return { ok: false, error: 'INVALID_KEEPALIVE' };

  const proto = isWarp ? 'warp' : 'wireguard';
  const profileId = deriveProfileId(sourceId, { protocol: proto, host, port, name });
  return {
    ok: true,
    profile: {
      profileId,
      displayName: sanitizeLabel(name, isWarp ? 'warp-tunnel' : 'wg-tunnel'),
      protocol: proto,
      transport: 'udp',
      server: host.toLowerCase(),
      port,
      security: 'noise-ik',
      mtu,
      keepalive,
      ipv6: allowed.includes('::/0') && addresses.some((a) => a.includes(':')),
      hasPresharedKey: data.has('peer.presharedkey'),
      dnsCount: dns.length,
      sourceSubscription: String(sourceId || proto),
      enabled: true,
      priority: 100,
      group: isWarp ? 'warp' : 'wireguard',
      country: null,
      healthState: 'UNKNOWN',
      lastSuccessfulProbeAtMs: null,
      validationStatus: 'VALID',
      validationError: null,
    },
  };
}

module.exports = {
  VALID_HEALTH_STATES,
  KNOWN_QUERY_PARAMS,
  deriveProfileId,
  extractCanonicalParams,
  createCanonicalProfile,
  inferCountryTag,
  toPublicProfile,
  isValidWgKey,
  parseWireGuardProfile,
};
