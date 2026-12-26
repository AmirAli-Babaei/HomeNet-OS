// LAB_ONLY: deterministic config renderer for Xray and sing-box from parsed nodes (WP03/WP04/WP14).
// Byte-for-byte reproducible JSON output, strict TLS/REALITY enforcement (no allowInsecure,
// no unencrypted VLESS/Trojan), full transport preservation (raw/tcp, xhttp, ws, grpc, httpupgrade),
// plus VMess and Shadowsocks support. Fail-closed on unsupported transports/protocols/security.
'use strict';

const { extractNodeFeatures } = require('./engine-router.cjs');
const { normalizeBase64 } = require('./parse.cjs');

const VALID_XHTTP_MODES = new Set(['auto', 'packet-up', 'stream-up', 'stream-one']);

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

function parseAlpn(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw.split(',').map((x) => x.trim()).filter(Boolean);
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
    host: urlObj.hostname.replace(/^\[|\]$/g, ''),
    port: validatePort(node.port || urlObj.port),
    user: decodeURIComponent(urlObj.username || ''),
    pass: decodeURIComponent(urlObj.password || ''),
  };
}

function parseVmessPayload(node) {
  const body = node.raw.slice('vmess://'.length).split('#')[0];
  const norm = normalizeBase64(body);
  if (!norm) throw new Error('INVALID_VMESS');
  let j;
  try { j = JSON.parse(Buffer.from(norm, 'base64').toString('utf8')); } catch { throw new Error('INVALID_VMESS'); }
  if (!j || typeof j !== 'object' || !j.add || !j.id) throw new Error('INVALID_VMESS');
  const netType = (typeof j.net === 'string' && j.net.trim() ? j.net.trim().toLowerCase() : 'tcp');
  const transport = netType === 'raw' ? 'tcp' : netType;
  const security = typeof j.tls === 'string' && j.tls.trim().toLowerCase() === 'tls' ? 'tls' : 'none';
  if (security !== 'tls') throw new Error('ENCRYPTION_REQUIRED');
  return {
    host: String(j.add).trim(),
    port: validatePort(j.port),
    uuid: String(j.id).trim(),
    alterId: Number.isInteger(Number(j.aid)) ? Number(j.aid) : 0,
    cipher: typeof j.scy === 'string' && j.scy.trim() ? j.scy.trim() : 'auto',
    transport,
    security,
    sni: (j.sni || j.host || j.add).trim(),
    fp: (j.fp || 'chrome').trim(),
    alpn: parseAlpn(j.alpn),
    path: j.path || '/',
    httpHost: j.host || '',
  };
}

function parseSsPayload(node) {
  const raw = node.raw;
  const withoutFrag = raw.slice('ss://'.length).split('#')[0];
  const body = withoutFrag.split('?')[0];
  let method;
  let password;
  let host = node.host;
  let port = validatePort(node.port);
  if (body.includes('@')) {
    const u = new URL(raw);
    host = u.hostname.replace(/^\[|\]$/g, '');
    port = validatePort(node.port || u.port);
    const userRaw = decodeURIComponent(u.username || '');
    if (u.password) {
      method = userRaw;
      password = decodeURIComponent(u.password);
    } else {
      const norm = normalizeBase64(userRaw);
      if (!norm) throw new Error('INVALID_SS_CREDENTIAL');
      const dec = Buffer.from(norm, 'base64').toString('utf8');
      const sep = dec.indexOf(':');
      if (sep <= 0) throw new Error('INVALID_SS_CREDENTIAL');
      method = dec.slice(0, sep);
      password = dec.slice(sep + 1);
    }
  } else {
    const norm = normalizeBase64(body);
    if (!norm) throw new Error('INVALID_SS_CREDENTIAL');
    const dec = Buffer.from(norm, 'base64').toString('utf8');
    const at = dec.lastIndexOf('@');
    const sep = dec.slice(0, at).indexOf(':');
    if (at <= 0 || sep <= 0) throw new Error('INVALID_SS_CREDENTIAL');
    method = dec.slice(0, sep);
    password = dec.slice(sep + 1, at);
  }
  if (!method || !password) throw new Error('INVALID_SS_CREDENTIAL');
  return { host, port, method, password };
}

function applyXrayTransport(stream, transport, params, httpHostFallback = '') {
  if (transport === 'tcp' || transport === 'raw') {
    stream.network = 'raw';
    return;
  }
  if (transport === 'xhttp') {
    const mode = (params.mode || 'auto').toLowerCase();
    if (!VALID_XHTTP_MODES.has(mode)) throw new Error('UNSUPPORTED_XHTTP_MODE');
    stream.network = 'xhttp';
    stream.xhttpSettings = {
      mode,
      path: params.path || '/',
      ...(params.host || httpHostFallback ? { host: params.host || httpHostFallback } : {}),
    };
    return;
  }
  if (transport === 'ws') {
    stream.network = 'ws';
    const hostHdr = params.host || httpHostFallback;
    stream.wsSettings = {
      path: params.path || '/',
      ...(hostHdr ? { headers: { Host: hostHdr } } : {}),
    };
    return;
  }
  if (transport === 'grpc') {
    stream.network = 'grpc';
    stream.grpcSettings = {
      serviceName: params.servicename || params.path || '',
      ...(params.authority || httpHostFallback ? { authority: params.authority || httpHostFallback } : {}),
      ...(params.mode === 'multi' ? { multiMode: true } : {}),
    };
    return;
  }
  if (transport === 'httpupgrade') {
    stream.network = 'httpupgrade';
    stream.httpupgradeSettings = {
      path: params.path || '/',
      ...(params.host || httpHostFallback ? { host: params.host || httpHostFallback } : {}),
    };
    return;
  }
  throw new Error('UNSUPPORTED_TRANSPORT');
}

function buildSingboxTransport(transport, params, httpHostFallback = '') {
  if (transport === 'tcp' || transport === 'raw' || transport === 'quic') return null;
  if (transport === 'xhttp') throw new Error('XHTTP_REQUIRES_XRAY');
  if (transport === 'ws') {
    const hostHdr = params.host || httpHostFallback;
    return {
      type: 'ws',
      path: params.path || '/',
      ...(hostHdr ? { headers: { Host: hostHdr } } : {}),
    };
  }
  if (transport === 'grpc') {
    return {
      type: 'grpc',
      service_name: params.servicename || params.path || '',
    };
  }
  if (transport === 'httpupgrade') {
    const hostHdr = params.host || httpHostFallback;
    return {
      type: 'httpupgrade',
      path: params.path || '/',
      ...(hostHdr ? { host: hostHdr } : {}),
    };
  }
  throw new Error('UNSUPPORTED_TRANSPORT');
}

// Render a deterministic Xray outbound JSON object (no random/clock fields).
// Supports xrayFormat: 'legacy' (settings.vnext/servers for Xray <=26.9) and
// 'flat' (flat settings.{address,port,...} required by Xray >=26.12.22).
function renderXrayOutbound(node, { tag = 'proxy', xrayFormat = 'legacy' } = {}) {
  if (node && node.error === 'duplicate-query-param') throw new Error('DUPLICATE_QUERY_PARAM');
  const f = extractNodeFeatures(node);
  if (!f.valid) throw new Error('INVALID_NODE');
  const flat = xrayFormat === 'flat';

  if (f.protocol === 'vmess') {
    const vm = parseVmessPayload(node);
    const stream = {
      security: 'tls',
      tlsSettings: {
        fingerprint: vm.fp,
        serverName: vm.sni,
        ...(vm.alpn.length ? { alpn: vm.alpn } : {}),
      },
    };
    applyXrayTransport(stream, vm.transport, { path: vm.path, host: vm.httpHost, servicename: vm.path });
    const settings = flat
      ? { address: vm.host, port: vm.port, id: vm.uuid, alterId: vm.alterId, security: vm.cipher }
      : { vnext: [{ address: vm.host, port: vm.port, users: [{ id: vm.uuid, alterId: vm.alterId, security: vm.cipher }] }] };
    return { protocol: 'vmess', settings, streamSettings: stream, tag };
  }

  if (f.protocol === 'ss') {
    const ss = parseSsPayload(node);
    const settings = flat
      ? { address: ss.host, method: ss.method, password: ss.password, port: ss.port }
      : { servers: [{ address: ss.host, method: ss.method, password: ss.password, port: ss.port }] };
    return { protocol: 'shadowsocks', settings, tag };
  }

  const link = parseLink(node);

  if (f.protocol === 'vless') {
    if (f.security !== 'tls' && f.security !== 'reality') throw new Error('ENCRYPTION_REQUIRED');
    if (!link.user) throw new Error('INVALID_NODE');
    const stream = { security: f.security };
    applyXrayTransport(stream, f.transport, link.params);
    const sni = link.params.sni || link.host;
    const alpn = parseAlpn(link.params.alpn);
    if (f.security === 'reality') {
      if (!link.params.pbk) throw new Error('MISSING_REALITY_KEY');
      stream.realitySettings = {
        fingerprint: link.params.fp || 'chrome',
        [flat ? 'password' : 'publicKey']: link.params.pbk,
        serverName: sni,
        shortId: link.params.sid || '',
        spiderX: link.params.spx || '/',
        ...(link.params.pqv ? { mldsa65Verify: link.params.pqv } : {}),
      };
    } else {
      stream.tlsSettings = {
        fingerprint: link.params.fp || 'chrome',
        serverName: sni,
        ...(alpn.length ? { alpn } : {}),
      };
    }
    const user = {
      encryption: 'none',
      ...(link.params.flow ? { flow: link.params.flow } : {}),
      id: link.user,
    };
    const settings = flat
      ? { address: link.host, port: link.port, id: link.user, encryption: 'none', ...(link.params.flow ? { flow: link.params.flow } : {}) }
      : { vnext: [{ address: link.host, port: link.port, users: [user] }] };
    return { protocol: 'vless', settings, streamSettings: stream, tag };
  }

  if (f.protocol === 'trojan') {
    if (f.security !== 'tls') throw new Error('ENCRYPTION_REQUIRED');
    if (!link.user) throw new Error('INVALID_NODE');
    const alpn = parseAlpn(link.params.alpn);
    const stream = {
      security: 'tls',
      tlsSettings: {
        serverName: link.params.sni || link.host,
        ...(alpn.length ? { alpn } : {}),
      },
    };
    applyXrayTransport(stream, f.transport, link.params);
    const settings = flat
      ? { address: link.host, password: link.user, port: link.port }
      : { servers: [{ address: link.host, password: link.user, port: link.port }] };
    return { protocol: 'trojan', settings, streamSettings: stream, tag };
  }

  throw new Error('UNSUPPORTED_XRAY_PROTOCOL');
}

// Render a deterministic sing-box outbound JSON object (no random/clock fields).
function renderSingboxOutbound(node, { tag = 'proxy' } = {}) {
  if (node && node.error === 'duplicate-query-param') throw new Error('DUPLICATE_QUERY_PARAM');
  const f = extractNodeFeatures(node);
  if (!f.valid) throw new Error('INVALID_NODE');
  if (f.transport === 'xhttp') throw new Error('XHTTP_REQUIRES_XRAY');
  if (f.security === 'reality' && f.hasPqReality) throw new Error('PQ_REALITY_REQUIRES_XRAY');

  if (f.protocol === 'vmess') {
    const vm = parseVmessPayload(node);
    const transportObj = buildSingboxTransport(vm.transport, { path: vm.path, host: vm.httpHost, servicename: vm.path });
    return {
      alter_id: vm.alterId,
      security: vm.cipher,
      server: vm.host,
      server_port: vm.port,
      tag,
      tls: {
        enabled: true,
        server_name: vm.sni,
        utls: { enabled: true, fingerprint: vm.fp },
        ...(vm.alpn.length ? { alpn: vm.alpn } : {}),
      },
      ...(transportObj ? { transport: transportObj } : {}),
      type: 'vmess',
      uuid: vm.uuid,
    };
  }

  if (f.protocol === 'ss') {
    const ss = parseSsPayload(node);
    return {
      method: ss.method,
      password: ss.password,
      server: ss.host,
      server_port: ss.port,
      tag,
      type: 'shadowsocks',
    };
  }

  const link = parseLink(node);
  const alpn = parseAlpn(link.params.alpn);

  if (f.protocol === 'vless') {
    if (f.security !== 'tls' && f.security !== 'reality') throw new Error('ENCRYPTION_REQUIRED');
    if (!link.user) throw new Error('INVALID_NODE');
    const transportObj = buildSingboxTransport(f.transport, link.params);
    const tls = {
      enabled: true,
      server_name: link.params.sni || link.host,
      utls: { enabled: true, fingerprint: link.params.fp || 'chrome' },
      ...(alpn.length ? { alpn } : {}),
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
      ...(transportObj ? { transport: transportObj } : {}),
      type: 'vless',
      uuid: link.user,
    };
  }

  if (f.protocol === 'trojan') {
    if (f.security !== 'tls') throw new Error('ENCRYPTION_REQUIRED');
    if (!link.user) throw new Error('INVALID_NODE');
    const transportObj = buildSingboxTransport(f.transport, link.params);
    return {
      password: link.user,
      server: link.host,
      server_port: link.port,
      tag,
      tls: {
        enabled: true,
        server_name: link.params.sni || link.host,
        ...(alpn.length ? { alpn } : {}),
      },
      ...(transportObj ? { transport: transportObj } : {}),
      type: 'trojan',
    };
  }

  if (f.protocol === 'hysteria2') {
    if (!link.user) throw new Error('INVALID_NODE');
    const obfs = link.params.obfs && link.params['obfs-password']
      ? { type: link.params.obfs, password: link.params['obfs-password'] }
      : null;
    return {
      ...(obfs ? { obfs } : {}),
      password: link.user,
      server: link.host,
      server_port: link.port,
      tag,
      tls: {
        enabled: true,
        server_name: link.params.sni || link.host,
        ...(alpn.length ? { alpn } : {}),
      },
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
      tls: {
        enabled: true,
        server_name: link.params.sni || link.host,
        ...(alpn.length ? { alpn } : {}),
      },
      ...(link.params.udp_relay_mode ? { udp_relay_mode: link.params.udp_relay_mode } : {}),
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
const SECRET_KEYS = new Set(['id', 'uuid', 'password', 'publicKey', 'public_key', 'shortId', 'short_id', 'mldsa65Verify']);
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
  VALID_XHTTP_MODES,
  renderXrayOutbound,
  renderSingboxOutbound,
  canonicalJson,
  redactOutbound,
};
