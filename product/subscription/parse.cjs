// LAB_ONLY: Hardened pure parser for multi-protocol VPN subscription payloads (WP02).
// Zero network calls, zero hardware access. Supports plain text, standard & URL-safe Base64,
// Unicode display names, IPv6 brackets, SIP002/legacy Shadowsocks, VLESS, VMess, Trojan,
// Hysteria2, and TUIC. Malformed lines never crash the whole subscription.
'use strict';

const {
  DEFAULT_MAX_INPUT_BYTES,
  DEFAULT_MAX_NODES,
  guardInputSize,
} = require('./security-guard.cjs');

const PROTOCOLS = new Set(['vless', 'vmess', 'trojan', 'ss', 'hysteria2', 'tuic']);

function normalizeBase64(input) {
  const compact = String(input || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!compact || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
  const pad = compact.length % 4;
  if (pad === 1) return null;
  return pad ? compact + '='.repeat(4 - pad) : compact;
}

function decodeMaybeBase64(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return t;
  // Multi-line plain text with at least one URI scheme should not be Base64-decoded.
  if (t.includes('\n') && /[a-z][a-z0-9+.-]*:\/\//i.test(t)) return t;
  const norm = normalizeBase64(t);
  if (!norm) return t;
  try {
    const decoded = Buffer.from(norm, 'base64').toString('utf8');
    if (decoded.includes('://')) return decoded;
  } catch {}
  return t;
}

function safeDecodeFragment(rawFrag) {
  if (!rawFrag) return null;
  try {
    return decodeURIComponent(rawFrag).trim() || null;
  } catch {
    return rawFrag.trim() || null;
  }
}

function parseQueryMap(searchParams) {
  const params = {};
  const duplicates = [];
  for (const [k, v] of searchParams.entries()) {
    const lk = k.toLowerCase();
    if (Object.hasOwn(params, lk)) duplicates.push(lk);
    params[lk] = v;
  }
  return { params, duplicates };
}

function parseLegacySs(raw, name) {
  const withoutFrag = raw.slice('ss://'.length).split('#')[0];
  const qIdx = withoutFrag.indexOf('?');
  const body = qIdx >= 0 ? withoutFrag.slice(0, qIdx) : withoutFrag;
  if (!body || body.includes('@')) return null;
  const norm = normalizeBase64(body);
  if (!norm) return { protocol: 'ss', name, host: null, port: null, raw, valid: false, error: 'bad-ss-base64' };
  try {
    const decoded = Buffer.from(norm, 'base64').toString('utf8');
    const at = decoded.lastIndexOf('@');
    if (at <= 0) return { protocol: 'ss', name, host: null, port: null, raw, valid: false, error: 'bad-ss-endpoint' };
    const userinfo = decoded.slice(0, at);
    const endpoint = decoded.slice(at + 1);
    const sep = userinfo.indexOf(':');
    if (sep <= 0 || sep === userinfo.length - 1) {
      return { protocol: 'ss', name, host: null, port: null, raw, valid: false, error: 'missing-credentials' };
    }
    const u = new URL('http://' + endpoint);
    const port = u.port ? Number(u.port) : null;
    const valid = !!(u.hostname && Number.isInteger(port) && port >= 1 && port <= 65535);
    return {
      protocol: 'ss',
      name,
      host: valid ? u.hostname : null,
      port: valid ? port : null,
      raw,
      valid,
      ...(valid ? {} : { error: 'bad-ss-endpoint' }),
    };
  } catch {
    return { protocol: 'ss', name, host: null, port: null, raw, valid: false, error: 'bad-ss-base64' };
  }
}

function dedupeNodes(nodes) {
  const seen = new Set();
  const out = [];
  for (const n of nodes || []) {
    if (!n || !n.valid) continue;
    const key = `${n.protocol}|${(n.host || '').toLowerCase()}|${n.port ?? ''}|${n.raw}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(n);
    }
  }
  return out;
}

function parseNode(line, lineIndex = null) {
  const raw = typeof line === 'string' ? line.trim() : '';
  if (!raw) return null;
  const metaLine = lineIndex !== null ? { line: lineIndex } : {};
  if (raw.length > 8192) {
    return { protocol: null, name: null, host: null, port: null, raw, valid: false, error: 'line-too-long', ...metaLine };
  }
  const m = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (!m) return { protocol: null, name: null, host: null, port: null, raw, valid: false, error: 'no-scheme', ...metaLine };
  const protocol = m[1].toLowerCase();
  if (!PROTOCOLS.has(protocol)) {
    return { protocol, name: null, host: null, port: null, raw, valid: false, error: 'unsupported-protocol', ...metaLine };
  }
  const hash = raw.indexOf('#');
  const name = hash >= 0 ? safeDecodeFragment(raw.slice(hash + 1)) : null;

  if (protocol === 'vmess') {
    const body = raw.slice('vmess://'.length).split('#')[0];
    const norm = normalizeBase64(body);
    if (!norm) return { protocol, name, host: null, port: null, raw, valid: false, error: 'bad-vmess-base64', ...metaLine };
    try {
      const j = JSON.parse(Buffer.from(norm, 'base64').toString('utf8'));
      if (!j || typeof j !== 'object' || Array.isArray(j)) {
        return { protocol, name, host: null, port: null, raw, valid: false, error: 'bad-vmess-json', ...metaLine };
      }
      const host = typeof j.add === 'string' && j.add.trim() && !/\s/.test(j.add.trim()) ? j.add.trim() : null;
      const portNum = Number(j.port);
      const port = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : null;
      const valid = !!(host && port);
      const label = name || (typeof j.ps === 'string' && j.ps.trim() ? j.ps.trim() : null);
      return { protocol, name: label, host, port, raw, valid, ...metaLine, ...(valid ? {} : { error: 'bad-vmess-endpoint' }) };
    } catch {
      return { protocol, name, host: null, port: null, raw, valid: false, error: 'bad-vmess-json', ...metaLine };
    }
  }

  if (protocol === 'ss') {
    const legacy = parseLegacySs(raw, name);
    if (legacy) return { ...legacy, ...metaLine };
  }

  try {
    const u = new URL(raw);
    const port = u.port ? Number(u.port) : null;
    const validPort = port === null || (Number.isInteger(port) && port >= 1 && port <= 65535);
    const needsUser = protocol === 'trojan' || protocol === 'hysteria2' || protocol === 'ss' || protocol === 'tuic';
    const hasCreds = (!needsUser || !!u.username) && (protocol !== 'tuic' || !!u.password);
    const { duplicates } = parseQueryMap(u.searchParams);
    const hostVal = u.hostname ? u.hostname.replace(/^\[|\]$/g, '') : null;
    const valid = !!(hostVal && validPort && hasCreds && !duplicates.length);
    let error;
    if (!hostVal || !validPort) error = 'bad-endpoint';
    else if (!hasCreds) error = 'missing-credentials';
    else if (duplicates.length) error = 'duplicate-query-param';
    return {
      protocol,
      name,
      host: hostVal,
      port: validPort ? port : null,
      raw,
      valid,
      ...metaLine,
      ...(valid ? {} : { error }),
    };
  } catch {
    return { protocol, name, host: null, port: null, raw, valid: false, error: 'bad-url', ...metaLine };
  }
}

function parseSubscription(text, opts = {}) {
  const maxBytes = Number.isFinite(opts.maxBytes) && opts.maxBytes > 0 ? opts.maxBytes : DEFAULT_MAX_INPUT_BYTES;
  const maxNodes = Number.isInteger(opts.maxNodes) && opts.maxNodes > 0 ? opts.maxNodes : DEFAULT_MAX_NODES;
  if (typeof text !== 'string') {
    return { nodes: [], valid: [], invalid: [], truncated: false, error: 'INVALID_INPUT_TYPE' };
  }
  const sized = guardInputSize(text, maxBytes);
  if (!sized.ok) {
    return { nodes: [], valid: [], invalid: [], truncated: false, error: sized.error };
  }
  const decoded = decodeMaybeBase64(text);
  const rawLines = decoded.split(/\r?\n/);
  const nodes = [];
  let truncated = false;
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) continue;
    if (nodes.length >= maxNodes) {
      truncated = true;
      break;
    }
    const parsed = parseNode(line, i + 1);
    if (parsed) nodes.push(parsed);
  }
  return {
    nodes,
    valid: nodes.filter((n) => n.valid),
    invalid: nodes.filter((n) => !n.valid),
    ...(truncated ? { truncated: true } : {}),
  };
}

module.exports = {
  parseSubscription,
  parseNode,
  dedupeNodes,
  normalizeBase64,
  parseQueryMap,
  PROTOCOLS,
};
