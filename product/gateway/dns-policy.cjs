// LAB_ONLY: pure DNS policy model — validation, effective-policy resolution,
// failover chain, leak status. No host changes: never writes resolv.conf,
// never queries a resolver, never starts DoH/DoT. DoH/DoT are capability-
// gated: a config using them is invalid unless the caller asserts the
// target actually supports them (capability is UNKNOWN by default).
'use strict';

const net = require('node:net');

const PROTOCOLS = Object.freeze(['plain', 'doh', 'dot']);
const SCOPES = Object.freeze(['default', 'custom', 'perDevice', 'perGroup', 'perWan', 'perVpn']);
const LEAK_STATUSES = Object.freeze(['UNKNOWN', 'NO_LEAK_OBSERVED', 'LEAK_OBSERVED']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HOSTNAME_RE = /^(?=.{1,253}$)(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.(?!-)[A-Za-z0-9-]{1,63}(?<!-))+$/;

function isPlainObject(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }
function clone(v) { return v === undefined ? undefined : structuredClone(v); }
function isHostname(v) { return typeof v === 'string' && HOSTNAME_RE.test(v); }

/**
 * One upstream server: { address, protocol?, port?, hostname? }
 *  - plain: address must be an IPv4/IPv6 literal (port default 53)
 *  - dot:   address IP literal + hostname for TLS SNI/cert (port default 853)
 *  - doh:   address must be an https:// URL with a hostname (no credentials,
 *           no fragment); hostname field, if present, must match the URL host
 */
function validateServer(server, capabilities = {}) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(server)) return { ok: false, errors: [{ field: 'server', code: 'NOT_OBJECT' }] };
  const protocol = server.protocol === undefined ? 'plain' : String(server.protocol).toLowerCase();
  if (!PROTOCOLS.includes(protocol)) err('protocol', 'INVALID_PROTOCOL');
  if (protocol === 'doh' && capabilities.doh !== true) err('protocol', 'DOH_NOT_SUPPORTED');
  if (protocol === 'dot' && capabilities.dot !== true) err('protocol', 'DOT_NOT_SUPPORTED');

  let port = server.port;
  if (protocol === 'doh') {
    let url = null;
    try { url = new URL(String(server.address)); } catch { /* handled below */ }
    if (!url || url.protocol !== 'https:') err('address', 'DOH_REQUIRES_HTTPS_URL');
    else {
      if (url.username || url.password) err('address', 'URL_CREDENTIALS_FORBIDDEN');
      if (url.hash) err('address', 'URL_FRAGMENT_FORBIDDEN');
      if (!isHostname(url.hostname) && !net.isIP(url.hostname)) err('address', 'INVALID_URL_HOST');
      if (server.hostname !== undefined && server.hostname !== url.hostname) err('hostname', 'HOSTNAME_MISMATCH');
      if (port !== undefined && String(port) !== (url.port || '443')) err('port', 'PORT_MISMATCH');
      port = url.port ? Number(url.port) : 443;
    }
  } else if (PROTOCOLS.includes(protocol)) {
    if (!net.isIP(String(server.address || ''))) err('address', 'INVALID_IP');
    if (protocol === 'dot') {
      if (!isHostname(server.hostname)) err('hostname', 'DOT_REQUIRES_HOSTNAME');
      port = port === undefined ? 853 : port;
    } else {
      if (server.hostname !== undefined && !isHostname(server.hostname)) err('hostname', 'INVALID_HOSTNAME');
      port = port === undefined ? 53 : port;
    }
  }
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) err('port', 'INVALID_PORT');
  if (errors.length) return { ok: false, errors };
  const out = { address: String(server.address), protocol, port };
  if (server.hostname !== undefined) out.hostname = server.hostname;
  else if (protocol === 'doh') out.hostname = new URL(out.address).hostname;
  return { ok: true, errors: [], server: out };
}

function serverKey(s) { return `${s.protocol}://${s.address}:${s.port}`.toLowerCase(); }

function validateServerList(list, field, capabilities, errors) {
  if (!Array.isArray(list) || !list.length) {
    errors.push({ field, code: 'SERVERS_REQUIRED' });
    return null;
  }
  if (list.length > 8) errors.push({ field, code: 'TOO_MANY_SERVERS' });
  const out = []; const seen = new Set();
  list.forEach((server, i) => {
    const v = validateServer(server, capabilities);
    if (!v.ok) { v.errors.forEach((e) => errors.push({ field: `${field}[${i}].${e.field}`, code: e.code })); return; }
    const key = serverKey(v.server);
    if (seen.has(key)) errors.push({ field: `${field}[${i}]`, code: 'DUPLICATE_SERVER' });
    seen.add(key);
    out.push(v.server);
  });
  return out;
}

function validateDomainList(list, field, errors) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) { errors.push({ field, code: 'NOT_ARRAY' }); return []; }
  const out = []; const seen = new Set();
  list.forEach((domain, i) => {
    const d = typeof domain === 'string' ? domain.trim().toLowerCase().replace(/\.$/, '') : '';
    if (!isHostname(d)) { errors.push({ field: `${field}[${i}]`, code: 'INVALID_DOMAIN' }); return; }
    if (seen.has(d)) errors.push({ field: `${field}[${i}]`, code: 'DUPLICATE_DOMAIN' });
    seen.add(d); out.push(d);
  });
  return out;
}

/**
 * Validate + normalize a full DNS config. Pure.
 * Shape:
 *   { default: {servers:[...]}, custom?: {servers:[...]}|null,
 *     perDevice/perGroup/perWan/perVpn: { <id>: {servers:[...]} },
 *     failover: {enabled, order?: scope names, maxAttempts?},
 *     localRules: [{hostname, ip}],           // static local answers
 *     blocking: {enabled, categories:[], allowlist:[], denylist:[]} }
 * ctx: { capabilities:{doh,dot}, deviceIds, groupIds, wanIds, vpnIds }
 * Reference lists, when provided, must contain every scoped id.
 */
function validateDnsConfig(config, ctx = {}) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(config)) return { ok: false, errors: [{ field: 'config', code: 'NOT_OBJECT' }] };
  const capabilities = isPlainObject(ctx.capabilities) ? ctx.capabilities : {};
  const out = { perDevice: {}, perGroup: {}, perWan: {}, perVpn: {}, localRules: [] };

  if (!isPlainObject(config.default)) err('default', 'DEFAULT_REQUIRED');
  else out.default = { servers: validateServerList(config.default.servers, 'default.servers', capabilities, errors) };

  out.custom = null;
  if (config.custom !== undefined && config.custom !== null) {
    if (!isPlainObject(config.custom)) err('custom', 'NOT_OBJECT');
    else out.custom = { servers: validateServerList(config.custom.servers, 'custom.servers', capabilities, errors) };
  }

  const refLists = { perDevice: ctx.deviceIds, perGroup: ctx.groupIds, perWan: ctx.wanIds, perVpn: ctx.vpnIds };
  for (const scope of ['perDevice', 'perGroup', 'perWan', 'perVpn']) {
    const map = config[scope] === undefined ? {} : config[scope];
    if (!isPlainObject(map)) { err(scope, 'NOT_OBJECT'); continue; }
    for (const id of Object.keys(map).sort()) {
      if (!ID_RE.test(id)) { err(`${scope}.${id}`, 'INVALID_ID'); continue; }
      if (Array.isArray(refLists[scope]) && !refLists[scope].includes(id)) {
        err(`${scope}.${id}`, 'UNKNOWN_REFERENCE'); continue;
      }
      if (!isPlainObject(map[id])) { err(`${scope}.${id}`, 'NOT_OBJECT'); continue; }
      out[scope][id] = { servers: validateServerList(map[id].servers, `${scope}.${id}.servers`, capabilities, errors) };
    }
  }

  // Local static rules: hostname -> IP. Same hostname twice = conflict
  // (even with the same IP: ambiguous ownership), never silently merged.
  const local = config.localRules === undefined ? [] : config.localRules;
  if (!Array.isArray(local)) err('localRules', 'NOT_ARRAY');
  else {
    const seen = new Map();
    local.forEach((rule, i) => {
      if (!isPlainObject(rule)) { err(`localRules[${i}]`, 'NOT_OBJECT'); return; }
      const hostname = typeof rule.hostname === 'string' ? rule.hostname.trim().toLowerCase().replace(/\.$/, '') : '';
      if (!isHostname(hostname)) err(`localRules[${i}].hostname`, 'INVALID_HOSTNAME');
      if (!net.isIP(String(rule.ip || ''))) err(`localRules[${i}].ip`, 'INVALID_IP');
      if (hostname && seen.has(hostname)) {
        err(`localRules[${i}].hostname`, seen.get(hostname) === rule.ip ? 'DUPLICATE_LOCAL_RULE' : 'CONFLICTING_LOCAL_RULE');
      }
      if (hostname) seen.set(hostname, rule.ip);
      out.localRules.push({ hostname, ip: String(rule.ip || '') });
    });
  }

  const blocking = config.blocking === undefined ? {} : config.blocking;
  if (!isPlainObject(blocking)) err('blocking', 'NOT_OBJECT');
  const allowlist = validateDomainList(blocking.allowlist, 'blocking.allowlist', errors);
  const denylist = validateDomainList(blocking.denylist, 'blocking.denylist', errors);
  for (const d of denylist) {
    if (allowlist.includes(d)) err('blocking', 'ALLOW_DENY_CONFLICT');
  }
  const categories = blocking.categories === undefined ? [] : blocking.categories;
  if (!Array.isArray(categories) || categories.some((c) => typeof c !== 'string' || !ID_RE.test(c))) {
    err('blocking.categories', 'INVALID_CATEGORIES');
  } else if (new Set(categories).size !== categories.length) {
    err('blocking.categories', 'DUPLICATE_CATEGORY');
  }
  out.blocking = {
    enabled: blocking.enabled === undefined ? false : blocking.enabled,
    categories: Array.isArray(categories) ? [...categories] : [],
    allowlist, denylist,
  };
  if (typeof out.blocking.enabled !== 'boolean') err('blocking.enabled', 'INVALID_ENABLED');
  // A locally-answered name must not also be denylisted: contradictory intent.
  for (const rule of out.localRules) {
    if (denylist.includes(rule.hostname)) err('localRules', 'LOCAL_RULE_DENYLISTED');
  }

  const failover = config.failover === undefined ? {} : config.failover;
  if (!isPlainObject(failover)) err('failover', 'NOT_OBJECT');
  const order = failover.order === undefined
    ? ['perDevice', 'perGroup', 'perVpn', 'perWan', 'custom', 'default']
    : failover.order;
  if (!Array.isArray(order) || !order.length
      || order.some((s) => !SCOPES.includes(s))
      || new Set(order).size !== order.length) {
    err('failover.order', 'INVALID_FAILOVER_ORDER');
  } else if (!order.includes('default')) {
    err('failover.order', 'FAILOVER_MUST_END_AT_DEFAULT');
  }
  const maxAttempts = failover.maxAttempts === undefined ? 3 : failover.maxAttempts;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 16) err('failover.maxAttempts', 'INVALID_MAX_ATTEMPTS');
  out.failover = {
    enabled: failover.enabled === undefined ? true : failover.enabled,
    order: Array.isArray(order) ? [...order] : [],
    maxAttempts,
  };
  if (typeof out.failover.enabled !== 'boolean') err('failover.enabled', 'INVALID_ENABLED');

  return errors.length ? { ok: false, errors } : { ok: true, errors: [], config: out };
}

/**
 * Pure validate-then-apply. On failure the prior config is returned
 * untouched (same reference, never mutated); on success a fresh normalized
 * config is returned and neither input is mutated.
 */
function applyDnsConfig(current, next, ctx = {}) {
  const v = validateDnsConfig(next, ctx);
  if (!v.ok) return { ok: false, errors: v.errors, config: current, changed: false };
  return { ok: true, errors: [], config: v.config, changed: JSON.stringify(current) !== JSON.stringify(v.config) };
}

/**
 * Effective upstream chain for a context {deviceId, groupId, wanId, vpnId}.
 * Precedence follows failover.order (default: device > group > VPN > WAN >
 * custom > default). With failover disabled only the first matching scope
 * is returned; enabled returns every matching scope in order, de-duplicated
 * by server, capped at maxAttempts servers. Assumes a validated config.
 */
function resolveEffectiveDns(config, subject = {}) {
  const v = validateDnsConfig(config, { capabilities: { doh: true, dot: true } });
  if (!v.ok) return { ok: false, errors: v.errors, chain: [] };
  const c = v.config;
  const scoped = {
    perDevice: subject.deviceId && c.perDevice[subject.deviceId],
    perGroup: subject.groupId && c.perGroup[subject.groupId],
    perWan: subject.wanId && c.perWan[subject.wanId],
    perVpn: subject.vpnId && c.perVpn[subject.vpnId],
    custom: c.custom, default: c.default,
  };
  const chain = []; const seen = new Set();
  for (const scope of c.failover.order) {
    const entry = scoped[scope];
    if (!entry || !entry.servers) continue;
    for (const server of entry.servers) {
      const key = serverKey(server);
      if (seen.has(key)) continue;
      seen.add(key);
      chain.push({ scope, ...clone(server) });
      if (chain.length >= c.failover.maxAttempts) break;
    }
    if (!c.failover.enabled || chain.length >= c.failover.maxAttempts) break;
  }
  return {
    ok: true, errors: [], chain,
    sourceScope: chain.length ? chain[0].scope : null,
    localRules: clone(c.localRules),
    blocking: clone(c.blocking),
  };
}

/** Is `domain` blocked? Allowlist wins; denylist matches subdomains too. */
function isBlocked(config, domain) {
  const d = typeof domain === 'string' ? domain.trim().toLowerCase().replace(/\.$/, '') : '';
  if (!isHostname(d) || !isPlainObject(config) || !isPlainObject(config.blocking)) return false;
  const matches = (list) => (list || []).some((x) => d === x || d.endsWith(`.${x}`));
  if (matches(config.blocking.allowlist)) return false;
  if (matches(config.blocking.denylist)) return true;
  return false; // category lists are data, not evaluated without a list source
}

/**
 * Leak status is UNKNOWN unless the caller supplies probe evidence.
 * probe: { observedResolvers: string[], expectedResolvers: string[], at }
 * A config alone can never prove "no leak" — that needs a live observation,
 * which this LAB_ONLY module does not perform.
 */
function leakStatus(config, probe) {
  if (!isPlainObject(probe) || !Array.isArray(probe.observedResolvers)
      || !Array.isArray(probe.expectedResolvers) || !probe.observedResolvers.length) {
    return { status: 'UNKNOWN', reason: 'NO_PROBE_EVIDENCE', observed: [], unexpected: [] };
  }
  const expected = new Set(probe.expectedResolvers.map((x) => String(x).toLowerCase()));
  const observed = probe.observedResolvers.map((x) => String(x));
  const unexpected = observed.filter((x) => !expected.has(x.toLowerCase()));
  return {
    status: unexpected.length ? 'LEAK_OBSERVED' : 'NO_LEAK_OBSERVED',
    reason: unexpected.length ? 'UNEXPECTED_RESOLVER_OBSERVED' : 'ALL_OBSERVED_RESOLVERS_EXPECTED',
    observed, unexpected, at: probe.at || null,
  };
}

function defaultDnsConfig() {
  return {
    default: { servers: [{ address: '1.1.1.1' }, { address: '9.9.9.9' }] },
    custom: null, perDevice: {}, perGroup: {}, perWan: {}, perVpn: {},
    localRules: [], blocking: { enabled: false, categories: [], allowlist: [], denylist: [] },
    failover: { enabled: true, maxAttempts: 3 },
  };
}

module.exports = {
  PROTOCOLS, SCOPES, LEAK_STATUSES,
  isHostname, validateServer, validateDnsConfig, applyDnsConfig,
  resolveEffectiveDns, isBlocked, leakStatus, defaultDnsConfig,
};
