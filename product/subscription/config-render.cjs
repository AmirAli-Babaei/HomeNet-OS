// LAB_ONLY: deterministic config renderer for Xray and sing-box from parsed nodes.
// Implements Backlog B3: byte-for-byte reproducible JSON output, strict TLS/REALITY
// enforcement (no allowInsecure, no unencrypted VLESS/Trojan), zero secret leaks in
// error messages or redacted summaries.
'use strict';

const { extractNodeFeatures } = require('./engine-router.cjs');

function getParams(urlObj) {
  const out = {};
  for (const [k, v] of urlObj.searchParams.entries()) {
    const lk = k.toLowerCase();
    if (Object.hasOwn(out, lk)) throw new Error('DUPLICATE_QUERY_PARAM');
    out[lk] = v;
  }
  return out;
}

function rejectInsecure(params) {
  for (const key of ['allowinsecure', 'insecure']) {
    const val = (params[key] || '').toLowerCase();
    if (val && val !== '0' && val !== 'false') throw new Error('INSECURE_TLS_REFUSED');
  }
}

function validatePort(port) {
  const p = Number(port);
  if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error('INVALID_PORT');
  return p;
}

function parseLink(node) {
  if (!node || !node.valid || typeof node.raw !== 'string') throw new Error('INVALID_NODE');
  let urlObj;
  try { urlObj = new URL(node.raw); } catch { throw new Error('INVALID_NODE'); }
  const params = getParams(urlObj);
  rejectInsecure(params);
  return {
    url: urlObj,
    params,
    host: urlObj.hostname,
    port: validatePort(node.port || urlObj.port),
    user: decodeURIComponent(urlObj.username || ''),
    pass: decodeURIComponent(urlObj.password || ''),
  };
}

// Render a deterministic Xray outbound JSON object (no random/clock fields).
function renderXrayOutbound(node, { tag = 'proxy' } = {}) {
  const f = extractNodeFeatures(node);
  if (!f.valid) throw new Error('INVALID_NODE');
  const link = parseLink(node);

  if (f.protocol === 'vless') {
    if (f.security !== 'tls' && f.security !== 'reality') throw new Error('ENCRYPTION_REQUIRED');
    if (!link.user) throw new Error('INVALID_NODE');
    const stream = {
      network: f.transport === 'tcp' ? 'raw' : f.transport,
      security: f.security,
    };
    const sni = link.params.sni || link.host;
    if (f.security === 'reality') {
      if (!link.params.pbk) throw new Error('MISSING_REALITY_KEY');
      stream.realitySettings = {
        fingerprint: link.params.fp || 'chrome',
        publicKey: link.params.pbk,
        serverName: sni,
        shortId: link.params.sid || '',
        spiderX: link.params.spx || '/',
      };
    } else {
      stream.tlsSettings = {
        fingerprint: link.params.fp || 'chrome',
        serverName: sni,
      };
    }
    if (f.transport === 'xhttp') {
      stream.xhttpSettings = {
        mode: 'auto',
        path: link.params.path || '/',
        ...(link.params.host ? { host: link.params.host } : {}),
      };
    }
    const user = {
      encryption: 'none',
      ...(link.params.flow ? { flow: link.params.flow } : {}),
      id: link.user,
    };
    return {
      protocol: 'vless',
      settings: { vnext: [{ address: link.host, port: link.port, users: [user] }] },
      streamSettings: stream,
      tag,
    };
  }

  if (f.protocol === 'trojan') {
    if (f.security !== 'tls') throw new Error('ENCRYPTION_REQUIRED');
    if (!link.user) throw new Error('INVALID_NODE');
    return {
      protocol: 'trojan',
      settings: { servers: [{ address: link.host, password: link.user, port: link.port }] },
      streamSettings: {
        network: 'raw',
        security: 'tls',
        tlsSettings: { serverName: link.params.sni || link.host },
      },
      tag,
    };
  }

  throw new Error('UNSUPPORTED_XRAY_PROTOCOL');
}

// Render a deterministic sing-box outbound JSON object (no random/clock fields).
function renderSingboxOutbound(node, { tag = 'proxy' } = {}) {
  const f = extractNodeFeatures(node);
  if (!f.valid) throw new Error('INVALID_NODE');
  if (f.transport === 'xhttp') throw new Error('XHTTP_REQUIRES_XRAY');
  const link = parseLink(node);

  if (f.protocol === 'vless') {
    if (f.security !== 'tls' && f.security !== 'reality') throw new Error('ENCRYPTION_REQUIRED');
    if (!link.user) throw new Error('INVALID_NODE');
    const tls = {
      enabled: true,
      server_name: link.params.sni || link.host,
      utls: { enabled: true, fingerprint: link.params.fp || 'chrome' },
    };
    if (f.security === 'reality') {
      if (!link.params.pbk) throw new Error('MISSING_REALITY_KEY');
      tls.reality = {
        enabled: true,
        public_key: link.params.pbk,
        short_id: link.params.sid || '',
      };
    }
    return {
      ...(link.params.flow ? { flow: link.params.flow } : {}),
      server: link.host,
      server_port: link.port,
      tag,
      tls,
      type: 'vless',
      uuid: link.user,
    };
  }

  if (f.protocol === 'trojan') {
    if (!link.user) throw new Error('INVALID_NODE');
    return {
      password: link.user,
      server: link.host,
      server_port: link.port,
      tag,
      tls: { enabled: true, server_name: link.params.sni || link.host },
      type: 'trojan',
    };
  }

  if (f.protocol === 'hysteria2') {
    if (!link.user) throw new Error('INVALID_NODE');
    return {
      password: link.user,
      server: link.host,
      server_port: link.port,
      tag,
      tls: { enabled: true, server_name: link.params.sni || link.host },
      type: 'hysteria2',
    };
  }

  if (f.protocol === 'tuic') {
    if (!link.user || !link.pass) throw new Error('INVALID_NODE');
    return {
      congestion_control: link.params.congestion_control || 'bbr',
      password: link.pass,
      server: link.host,
      server_port: link.port,
      tag,
      tls: { enabled: true, server_name: link.params.sni || link.host },
      type: 'tuic',
      uuid: link.user,
    };
  }

  throw new Error('UNSUPPORTED_SINGBOX_PROTOCOL');
}

// Deterministic canonical JSON string (sorted keys recursively).
function canonicalJson(value) {
  const sort = (v) => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.keys(v).sort().map((k) => [k, sort(v[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(sort(value), null, 2);
}

// Safe log/UI summary that strips all secret credential fields recursively.
const SECRET_KEYS = new Set(['id', 'uuid', 'password', 'publicKey', 'public_key', 'shortId', 'short_id']);
function redactOutbound(obj) {
  if (Array.isArray(obj)) return obj.map(redactOutbound);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = SECRET_KEYS.has(k) ? '[REDACTED]' : redactOutbound(v);
    }
    return out;
  }
  return obj;
}

module.exports = {
  renderXrayOutbound,
  renderSingboxOutbound,
  canonicalJson,
  redactOutbound,
};
