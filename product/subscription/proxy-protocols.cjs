// LAB_ONLY: SOCKS5, HTTP/HTTPS Proxy, Direct, Block outbounds (WP03) +
// Resource-constrained modem runtime profiles for D5H-EA62 / ZLT X28 (WP14).
// Zero network calls, zero hardware access, strict secret redaction.
'use strict';

// Resource budgets (INFERRED planning envelopes until real D5H early_system.log & X28 hn-preflight arrive).
const MODEM_RESOURCE_PROFILES = Object.freeze({
  minimal: Object.freeze({
    name: 'minimal',
    targetRamMb: 64,
    maxConcurrentTunnels: 2,
    maxCachedProfiles: 500,
    probeConcurrency: 4,
    dnsCacheSize: 512,
    logLevel: 'error',
    maxLogBytes: 256 * 1024,
    flashFlushIntervalSec: 300,
    evidenceLabel: 'INFERRED',
  }),
  balanced: Object.freeze({
    name: 'balanced',
    targetRamMb: 128,
    maxConcurrentTunnels: 4,
    maxCachedProfiles: 2000,
    probeConcurrency: 8,
    dnsCacheSize: 2048,
    logLevel: 'warning',
    maxLogBytes: 1024 * 1024,
    flashFlushIntervalSec: 120,
    evidenceLabel: 'INFERRED',
  }),
  performance: Object.freeze({
    name: 'performance',
    targetRamMb: 256,
    maxConcurrentTunnels: 8,
    maxCachedProfiles: 10_000,
    probeConcurrency: 16,
    dnsCacheSize: 4096,
    logLevel: 'warning',
    maxLogBytes: 2 * 1024 * 1024,
    flashFlushIntervalSec: 60,
    evidenceLabel: 'INFERRED',
  }),
});

function getModemProfile(name = 'balanced') {
  return MODEM_RESOURCE_PROFILES[name] || MODEM_RESOURCE_PROFILES.balanced;
}

function parseProxyUri(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, error: 'INVALID_URI' };
  const trimmed = raw.trim();
  if (trimmed === 'direct://') return { ok: true, protocol: 'direct', host: null, port: null, hasAuth: false, tls: false };
  if (trimmed === 'block://') return { ok: true, protocol: 'block', host: null, port: null, hasAuth: false, tls: false };
  let u;
  try { u = new URL(trimmed); } catch { return { ok: false, error: 'INVALID_URI' }; }
  const scheme = u.protocol.replace(/:$/, '').toLowerCase();
  if (!['socks5', 'socks', 'http', 'https'].includes(scheme)) return { ok: false, error: 'UNSUPPORTED_SCHEME' };
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const port = u.port ? Number(u.port) : (scheme === 'https' ? 443 : scheme === 'http' ? 80 : 1080);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, error: 'INVALID_ENDPOINT' };
  const protocol = scheme === 'socks' ? 'socks5' : (scheme === 'https' ? 'http' : scheme);
  return {
    ok: true,
    protocol,
    host,
    port,
    tls: scheme === 'https',
    hasAuth: Boolean(u.username || u.password),
    username: u.username ? decodeURIComponent(u.username) : null,
    password: u.password ? decodeURIComponent(u.password) : null,
  };
}

function renderProxyOutbound(spec, { core = 'singbox', tag = 'proxy', xrayFormat = 'flat' } = {}) {
  if (!spec || !spec.ok) throw new Error((spec && spec.error) || 'INVALID_PROXY');
  if (spec.protocol === 'direct') {
    return core === 'xray' ? { protocol: 'freedom', tag } : { type: 'direct', tag };
  }
  if (spec.protocol === 'block') {
    return core === 'xray' ? { protocol: 'blackhole', tag } : { type: 'block', tag };
  }
  if (spec.protocol === 'socks5') {
    if (core === 'xray') {
      const settings = xrayFormat === 'flat'
        ? { address: spec.host, port: spec.port, ...(spec.username ? { user: spec.username, pass: spec.password || '' } : {}) }
        : { servers: [{ address: spec.host, port: spec.port, ...(spec.username ? { users: [{ user: spec.username, pass: spec.password || '' }] } : {}) }] };
      return { protocol: 'socks', settings, tag };
    }
    return {
      type: 'socks',
      tag,
      server: spec.host,
      server_port: spec.port,
      ...(spec.username ? { username: spec.username, password: spec.password || '' } : {}),
    };
  }
  if (spec.protocol === 'http') {
    if (core === 'xray') {
      const settings = xrayFormat === 'flat'
        ? { address: spec.host, port: spec.port, ...(spec.username ? { user: spec.username, pass: spec.password || '' } : {}) }
        : { servers: [{ address: spec.host, port: spec.port, ...(spec.username ? { users: [{ user: spec.username, pass: spec.password || '' }] } : {}) }] };
      return {
        protocol: 'http',
        settings,
        ...(spec.tls ? { streamSettings: { security: 'tls', tlsSettings: { serverName: spec.host } } } : {}),
        tag,
      };
    }
    return {
      type: 'http',
      tag,
      server: spec.host,
      server_port: spec.port,
      ...(spec.username ? { username: spec.username, password: spec.password || '' } : {}),
      ...(spec.tls ? { tls: { enabled: true, server_name: spec.host } } : {}),
    };
  }
  throw new Error('UNSUPPORTED_PROXY_PROTOCOL');
}

module.exports = {
  MODEM_RESOURCE_PROFILES,
  getModemProfile,
  parseProxyUri,
  renderProxyOutbound,
};
