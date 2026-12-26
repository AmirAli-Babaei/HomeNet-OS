// LAB_ONLY: VPN/subscription integration layer (cluster C).
// Wraps an *injected* runtime (AGY contracts in product/subscription:
// manager, muse-contract, process-adapter, passive-health, pipeline,
// health, select — consumed as injected objects, never rewritten here).
// No engine, no network, no process spawning, no hardware access in this
// module. Core honesty rules:
//   - Runtime/method absent  -> status 'UNAVAILABLE', ok:false. Never a
//     fabricated success, health sample, or metric.
//   - Runtime returns nothing/unconfirmed -> 'UNCONFIRMED', ok:false.
//   - configValid (validate) is NOT trafficVerified (verify): a config the
//     core accepts says nothing about payload actually flowing.
//   - Everything returned is secret-redacted.
'use strict';

const REDACTED = '[redacted]';
const STATUSES = Object.freeze(['OK', 'UNAVAILABLE', 'UNCONFIRMED', 'INVALID', 'FAILED']);
const HEALTH_STATUSES = Object.freeze(['healthy', 'degraded', 'down', 'unknown']);

// Known protocols (parse.cjs set + proxy-protocols + common VPN). Listing a
// protocol here claims nothing about runtime support; capabilities() reports
// only what the injected runtime declares.
const PROTOCOLS = Object.freeze([
  { id: 'vless', label: 'VLESS', aliases: [], category: 'proxy' },
  { id: 'vmess', label: 'VMess', aliases: [], category: 'proxy' },
  { id: 'trojan', label: 'Trojan', aliases: [], category: 'proxy' },
  { id: 'shadowsocks', label: 'Shadowsocks', aliases: ['ss'], category: 'proxy' },
  { id: 'hysteria2', label: 'Hysteria2', aliases: ['hy2', 'hysteria'], category: 'proxy' },
  { id: 'tuic', label: 'TUIC', aliases: [], category: 'proxy' },
  { id: 'wireguard', label: 'WireGuard', aliases: ['wg'], category: 'vpn' },
  { id: 'openvpn', label: 'OpenVPN', aliases: ['ovpn'], category: 'vpn' },
  { id: 'socks5', label: 'SOCKS5', aliases: ['socks'], category: 'proxy' },
  { id: 'http', label: 'HTTP proxy', aliases: ['https'], category: 'proxy' },
  { id: 'direct', label: 'Direct', aliases: [], category: 'outbound' },
  { id: 'block', label: 'Block', aliases: [], category: 'outbound' },
].map(Object.freeze));
const PROTOCOL_ALIAS = new Map();
for (const p of PROTOCOLS) { PROTOCOL_ALIAS.set(p.id, p.id); for (const a of p.aliases) PROTOCOL_ALIAS.set(a, p.id); }
function normalizeProtocol(v) {
  if (typeof v !== 'string') return null;
  return PROTOCOL_ALIAS.get(v.trim().toLowerCase()) || null;
}

const SECRET_KEYS = new Set([
  'password', 'passwd', 'pass', 'psk', 'secret', 'token', 'auth_token', 'accesstoken',
  'authorization', 'cookie', 'privatekey', 'private_key', 'presharedkey', 'preshared_key',
  'uuid', 'publickey', 'public_key', 'shortid', 'short_id', 'apikey', 'api_key',
  'url', 'subscriptionurl', 'subscription_url', 'raw', 'link', 'credential', 'credentials',
  'config', 'private', 'key', 'auth', 'username', 'user',
]);
function redactString(s) {
  return s
    // share links / any scheme://userinfo@ or scheme://opaque-secret
    .replace(/\b(vless|vmess|trojan|ss|hysteria2|hy2|tuic|wireguard|wg|socks5?|openvpn):\/\/[^\s'"]+/gi, `$1://${REDACTED}`)
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, `$1${REDACTED}@`)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`)
    .replace(/\b(password|passwd|secret|token|api[_-]?key|uuid|private[_-]?key)\s*[:=]\s*[^\s,;]+/gi, `$1=${REDACTED}`);
}
function redactSecrets(value, seen = new WeakSet()) {
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, seen));
  if (value && typeof value === 'object') {
    if (seen.has(value)) return REDACTED;
    seen.add(value);
    const out = {};
    for (const k of Object.keys(value)) {
      out[k] = SECRET_KEYS.has(k.toLowerCase()) ? REDACTED : redactSecrets(value[k], seen);
    }
    return out;
  }
  return value;
}

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const numOrNull = (v, min = -Infinity, max = Infinity) =>
  (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);

function normalizeHealth(h) {
  const src = isObj(h) ? h : {};
  const latencyMs = numOrNull(src.latencyMs, 0);
  const lossPct = numOrNull(src.lossPct, 0, 100);
  const lastProbeAt = typeof src.lastProbeAt === 'string' && !Number.isNaN(Date.parse(src.lastProbeAt))
    ? src.lastProbeAt : null;
  let status = HEALTH_STATUSES.includes(String(src.status || '').toLowerCase())
    ? String(src.status).toLowerCase() : 'unknown';
  // No measurement at all => unknown, whatever was claimed.
  if (latencyMs === null && lossPct === null && lastProbeAt === null) status = 'unknown';
  return { status, latencyMs, lossPct, lastProbeAt };
}

/** Public, redacted profile view. Secrets/raw links never cross. */
function publicProfile(p, favoriteIds) {
  if (!isObj(p)) return null;
  const id = p.id != null ? String(p.id) : null;
  const health = normalizeHealth(p.health || p);
  return redactSecrets({
    id,
    name: typeof (p.name ?? p.remark) === 'string' ? (p.name ?? p.remark) : '',
    protocol: normalizeProtocol(p.protocol) || (typeof p.protocol === 'string' ? p.protocol.toLowerCase() : 'unknown'),
    host: typeof (p.host ?? p.server) === 'string' ? (p.host ?? p.server) : null,
    port: Number.isInteger(p.port) && p.port >= 1 && p.port <= 65535 ? p.port : null,
    subscriptionId: p.subscriptionId != null ? String(p.subscriptionId) : null,
    groupId: p.groupId != null ? String(p.groupId) : null,
    enabled: p.enabled !== false && p.valid !== false,
    favorite: p.favorite === true || (favoriteIds ? favoriteIds.has(id) : false),
    health,
    latencyMs: health.latencyMs,
  });
}

/**
 * Subscription profile list logic, sized for 10,000 profiles: single-pass
 * filter + facet counts, one sort, then slice. Pure; input untouched.
 * opts: {search, protocols[], health[]/healthStatuses[], favoritesOnly,
 *        favoriteIds, subscriptionId, sort, direction, page, pageSize}
 * sort: 'name'|'latency'|'health'|'protocol'|'favorite' (default name);
 * unknown latency always sorts last regardless of direction.
 */
function queryProfiles(profiles, opts = {}) {
  const list = Array.isArray(profiles) ? profiles : [];
  const favoriteIds = opts.favoriteIds instanceof Set ? opts.favoriteIds
    : new Set((opts.favoriteIds || []).map(String));
  const search = typeof opts.search === 'string' ? opts.search.trim().toLowerCase() : '';
  const wantProto = new Set((opts.protocols || []).map(normalizeProtocol).filter(Boolean));
  const wantHealth = new Set((opts.health || opts.healthStatuses || [])
    .map((s) => String(s).toLowerCase()).filter((s) => HEALTH_STATUSES.includes(s)));
  const pageSize = Math.min(500, Math.max(1, Number.isInteger(opts.pageSize) ? opts.pageSize : 50));
  const dir = opts.direction === 'desc' ? -1 : 1;
  const sort = ['name', 'latency', 'health', 'protocol', 'favorite'].includes(opts.sort) ? opts.sort : 'name';

  const facets = { protocols: {}, health: { healthy: 0, degraded: 0, down: 0, unknown: 0 } };
  const matched = [];
  for (const raw of list) {
    const p = publicProfile(raw, favoriteIds);
    if (!p) continue;
    facets.protocols[p.protocol] = (facets.protocols[p.protocol] || 0) + 1;
    facets.health[p.health.status] += 1;
    if (wantProto.size && !wantProto.has(p.protocol)) continue;
    if (wantHealth.size && !wantHealth.has(p.health.status)) continue;
    if (opts.favoritesOnly && !p.favorite) continue;
    if (opts.subscriptionId != null && p.subscriptionId !== String(opts.subscriptionId)) continue;
    if (search && !(`${p.name} ${p.host || ''} ${p.protocol}`.toLowerCase().includes(search))) continue;
    matched.push(p);
  }
  const healthRank = { healthy: 0, degraded: 1, unknown: 2, down: 3 };
  matched.sort((a, b) => {
    let c = 0;
    if (sort === 'latency') {
      if (a.latencyMs === null && b.latencyMs === null) c = 0;
      else if (a.latencyMs === null) return 1; // nulls last, both directions
      else if (b.latencyMs === null) return -1;
      else c = (a.latencyMs - b.latencyMs) * dir;
    } else if (sort === 'health') c = (healthRank[a.health.status] - healthRank[b.health.status]) * dir;
    else if (sort === 'protocol') c = a.protocol.localeCompare(b.protocol) * dir;
    else if (sort === 'favorite') c = (Number(b.favorite) - Number(a.favorite)) * dir;
    else c = a.name.localeCompare(b.name) * dir;
    return c || String(a.id).localeCompare(String(b.id)) || a.name.localeCompare(b.name);
  });
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number.isInteger(opts.page) ? opts.page : 1));
  return {
    items: matched.slice((page - 1) * pageSize, page * pageSize),
    total, page, pageSize, totalPages,
    hasPrev: page > 1, hasNext: page < totalPages,
    facets,
  };
}

// Runtime method aliases: AGY contracts may name these either way.
const RUNTIME_METHODS = Object.freeze({
  discover: ['discover', 'discoverRuntime', 'probeRuntime'],
  capabilities: ['capabilities', 'getCapabilities'],
  state: ['state', 'getState', 'status', 'getStatus'],
  validate: ['validate', 'validateConfig'],
  apply: ['apply', 'applyConfig', 'start'],
  verify: ['verify', 'verifyTraffic', 'probeTraffic'],
  rollback: ['rollback', 'revert'],
  health: ['health', 'getHealth'],
  metrics: ['metrics', 'getMetrics'],
});
const OPS = Object.freeze(Object.keys(RUNTIME_METHODS));

function createVpnIntegration({ runtime = null, contracts = null, now = () => new Date().toISOString() } = {}) {
  // contracts: optional injected AGY modules, exposed read-only for wiring;
  // this layer never mutates or rewrites them.
  const find = (op) => {
    if (!runtime || typeof runtime !== 'object') return null;
    for (const name of RUNTIME_METHODS[op]) {
      if (typeof runtime[name] === 'function') return runtime[name].bind(runtime);
    }
    return null;
  };
  const unavailable = (op, extra = {}) => ({
    ok: false, status: 'UNAVAILABLE', op, at: now(),
    error: 'runtime-unavailable', ...extra,
  });
  const failed = (op, err, extra = {}) => {
    const code = err && (err.code || err.message);
    if (code === 'ENOENT' || code === 'binary-missing' || code === 'runtime-unavailable') {
      return unavailable(op, extra);
    }
    return { ok: false, status: 'FAILED', op, at: now(), error: redactString(String(code || 'runtime-error')), ...extra };
  };
  // Call runtime; classify absent / unconfirmed / explicit result.
  async function call(op, arg) {
    const fn = find(op);
    if (!fn) return { kind: 'unavailable' };
    try {
      const result = await fn(arg);
      if (result === undefined || result === null) return { kind: 'unconfirmed' };
      return { kind: 'result', result };
    } catch (err) { return { kind: 'error', err }; }
  }
  const explicitOk = (r) => isObj(r) ? (r.ok === true || r.applied === true || r.success === true) : r === true;
  const explicitFail = (r) => isObj(r) && (r.ok === false || r.success === false);

  const adapter = {
    protocols: () => PROTOCOLS.map((p) => ({ ...p, aliases: [...p.aliases] })),
    contracts: () => (contracts ? Object.keys(contracts) : []),
    queryProfiles,
    publicProfile,
    redactSecrets,

    async discover() {
      const ops = Object.fromEntries(OPS.map((op) => [op, Boolean(find(op))]));
      const r = await call('discover');
      if (r.kind === 'unavailable') {
        // No discover method: report shape honestly; presence of other
        // methods alone does not prove a working runtime.
        const any = Object.values(ops).some(Boolean);
        return { ok: false, status: 'UNAVAILABLE', op: 'discover', at: now(),
          available: false, methods: ops, partial: any, error: 'runtime-unavailable' };
      }
      if (r.kind === 'error') return { ...failed('discover', r.err), available: false, methods: ops };
      if (r.kind === 'unconfirmed') return { ok: false, status: 'UNCONFIRMED', op: 'discover', at: now(), available: false, methods: ops };
      const available = explicitOk(r.result) || (isObj(r.result) && r.result.available === true);
      return { ok: available, status: available ? 'OK' : 'UNAVAILABLE', op: 'discover', at: now(),
        available, methods: ops, detail: redactSecrets(isObj(r.result) ? r.result : { value: r.result }) };
    },

    async capabilities() {
      const r = await call('capabilities');
      if (r.kind === 'unavailable') return unavailable('capabilities', { protocols: [], features: {} });
      if (r.kind === 'error') return failed('capabilities', r.err, { protocols: [], features: {} });
      if (r.kind === 'unconfirmed' || explicitFail(r.result)) {
        return { ok: false, status: r.kind === 'unconfirmed' ? 'UNCONFIRMED' : 'FAILED', op: 'capabilities', at: now(), protocols: [], features: {} };
      }
      const src = isObj(r.result) ? r.result : {};
      const declared = Array.isArray(src.protocols) ? src.protocols : [];
      return { ok: true, status: 'OK', op: 'capabilities', at: now(),
        // Only runtime-declared protocols, canonicalised; unknown dropped.
        protocols: [...new Set(declared.map(normalizeProtocol).filter(Boolean))],
        features: redactSecrets(isObj(src.features) ? src.features : {}),
        engine: typeof src.engine === 'string' ? src.engine : null,
        version: typeof src.version === 'string' ? src.version : null };
    },

    async state() {
      const r = await call('state');
      if (r.kind === 'unavailable') return unavailable('state', { state: 'unknown', activeProfileId: null });
      if (r.kind === 'error') return failed('state', r.err, { state: 'unknown', activeProfileId: null });
      if (r.kind === 'unconfirmed') return { ok: false, status: 'UNCONFIRMED', op: 'state', at: now(), state: 'unknown', activeProfileId: null };
      const src = isObj(r.result) ? r.result : {};
      return { ok: !explicitFail(r.result), status: explicitFail(r.result) ? 'FAILED' : 'OK', op: 'state', at: now(),
        state: typeof src.state === 'string' ? src.state : (typeof src.status === 'string' ? src.status : 'unknown'),
        activeProfileId: src.activeProfileId != null ? String(src.activeProfileId) : null,
        detail: redactSecrets(src) };
    },

    /** Config validity ONLY. Never implies traffic flows. */
    async validate(config) {
      const r = await call('validate', config);
      const base = { configValid: false, trafficVerified: false };
      if (r.kind === 'unavailable') return unavailable('validate', base);
      if (r.kind === 'error') return failed('validate', r.err, base);
      if (r.kind === 'unconfirmed') return { ok: false, status: 'UNCONFIRMED', op: 'validate', at: now(), ...base };
      const valid = explicitOk(r.result) || (isObj(r.result) && r.result.configValid === true);
      return { ok: valid, status: valid ? 'OK' : 'INVALID', op: 'validate', at: now(),
        configValid: valid, trafficVerified: false,
        errors: redactSecrets(isObj(r.result) && Array.isArray(r.result.errors) ? r.result.errors : []) };
    },

    async apply(config) {
      const r = await call('apply', config);
      if (r.kind === 'unavailable') return unavailable('apply', { applied: false, trafficVerified: false });
      if (r.kind === 'error') return failed('apply', r.err, { applied: false, trafficVerified: false });
      if (r.kind === 'unconfirmed' || !explicitOk(r.result)) {
        return { ok: false, status: r.kind === 'unconfirmed' ? 'UNCONFIRMED' : 'FAILED', op: 'apply', at: now(),
          applied: false, trafficVerified: false,
          error: redactSecrets(isObj(r.result) ? (r.result.error || null) : null) };
      }
      // Even a confirmed apply does not verify traffic; verify() does.
      return { ok: true, status: 'OK', op: 'apply', at: now(), applied: true, trafficVerified: false,
        detail: redactSecrets(r.result) };
    },

    /** Traffic verification ONLY (payload proof from runtime). */
    async verify(arg) {
      const r = await call('verify', arg);
      const base = { trafficVerified: false, configValid: null };
      if (r.kind === 'unavailable') return unavailable('verify', base);
      if (r.kind === 'error') return failed('verify', r.err, base);
      if (r.kind === 'unconfirmed') return { ok: false, status: 'UNCONFIRMED', op: 'verify', at: now(), ...base };
      const src = isObj(r.result) ? r.result : {};
      // Require explicit payload/traffic proof; bare ok from a probe that
      // only checked process-alive is not traffic verification.
      const verified = src.trafficVerified === true || src.payloadOk === true || src.payloadVerified === true;
      return { ok: verified, status: verified ? 'OK' : 'FAILED', op: 'verify', at: now(),
        trafficVerified: verified,
        configValid: typeof src.configValid === 'boolean' ? src.configValid : null,
        latencyMs: numOrNull(src.latencyMs, 0),
        error: verified ? null : redactSecrets(src.error || 'traffic-not-verified') };
    },

    async rollback(arg) {
      const r = await call('rollback', arg);
      if (r.kind === 'unavailable') return unavailable('rollback', { rolledBack: false });
      if (r.kind === 'error') return failed('rollback', r.err, { rolledBack: false });
      if (r.kind === 'unconfirmed' || !explicitOk(r.result)) {
        return { ok: false, status: r.kind === 'unconfirmed' ? 'UNCONFIRMED' : 'FAILED', op: 'rollback', at: now(), rolledBack: false };
      }
      return { ok: true, status: 'OK', op: 'rollback', at: now(), rolledBack: true, detail: redactSecrets(r.result) };
    },

    async health(arg) {
      const r = await call('health', arg);
      const unknown = { health: normalizeHealth(null) };
      if (r.kind === 'unavailable') return unavailable('health', unknown);
      if (r.kind === 'error') return failed('health', r.err, unknown);
      if (r.kind === 'unconfirmed') return { ok: false, status: 'UNCONFIRMED', op: 'health', at: now(), ...unknown };
      const src = isObj(r.result) ? (isObj(r.result.health) ? r.result.health : r.result) : {};
      return { ok: !explicitFail(r.result), status: explicitFail(r.result) ? 'FAILED' : 'OK',
        op: 'health', at: now(), health: normalizeHealth(src) };
    },

    async metrics(arg) {
      const r = await call('metrics', arg);
      if (r.kind === 'unavailable') return unavailable('metrics', { metrics: null });
      if (r.kind === 'error') return failed('metrics', r.err, { metrics: null });
      if (r.kind === 'unconfirmed') return { ok: false, status: 'UNCONFIRMED', op: 'metrics', at: now(), metrics: null };
      const src = isObj(r.result) ? (isObj(r.result.metrics) ? r.result.metrics : r.result) : {};
      const metrics = {};
      for (const k of ['rxBytes', 'txBytes', 'activeConnections', 'uptimeSec', 'latencyMs', 'lossPct']) {
        metrics[k] = numOrNull(src[k], 0, k === 'lossPct' ? 100 : Infinity);
      }
      return { ok: !explicitFail(r.result), status: explicitFail(r.result) ? 'FAILED' : 'OK',
        op: 'metrics', at: now(), metrics };
    },
  };
  return Object.freeze(adapter);
}

module.exports = {
  createVpnIntegration, queryProfiles, publicProfile, normalizeHealth,
  normalizeProtocol, redactSecrets, PROTOCOLS, HEALTH_STATUSES, STATUSES, OPS, REDACTED,
};
