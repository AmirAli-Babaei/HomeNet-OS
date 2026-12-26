// LAB_ONLY: VPN adapter *contract* only. This module defines the interface
// the gateway UI/policy layer may use (profiles, subscriptions, health,
// selection, refresh, groups) plus a deterministic in-memory fake for tests.
// It contains NO subscription/VPN engine: no parsing of share links, no
// probing, no tunnel setup, no network I/O. The real engine (separate PR)
// plugs in behind this contract; every value crossing it is secret-redacted.
'use strict';

const SELECTION_MODES = Object.freeze(['manual', 'auto']);
const HEALTH_STATUSES = Object.freeze(['unknown', 'healthy', 'degraded', 'down']);
const REQUIRED_METHODS = Object.freeze([
  'listProfiles', 'getProfile', 'listGroups', 'listSubscriptions',
  'refreshSubscription', 'getHealth', 'getSelection', 'selectProfile',
  'autoSelect',
]);
const SECRET_KEYS = new Set([
  'password', 'passwd', 'pass', 'psk', 'secret', 'token', 'auth_token',
  'authorization', 'cookie', 'privatekey', 'private_key', 'presharedkey',
  'preshared_key', 'uuid', 'publickey', 'public_key', 'shortid', 'short_id',
  'apikey', 'api_key', 'url', 'subscriptionurl', 'subscription_url', 'raw',
  'text', 'link', 'credential', 'credentials',
]);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const REDACTED = '[redacted]';

function isPlainObject(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }
function clone(v) { return v === undefined ? undefined : structuredClone(v); }

/** Deep-redact secret-bearing keys. Returns a fresh value; input untouched. */
function redactSecrets(value) {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = SECRET_KEYS.has(key.toLowerCase()) ? REDACTED : redactSecrets(value[key]);
    }
    return out;
  }
  if (typeof value === 'string') {
    // Defence in depth: strip credentials embedded in any URL-ish string.
    return value.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, `$1${REDACTED}@`);
  }
  return value;
}

/** Public (redacted, normalized) view of a profile. Never carries secrets. */
function publicProfile(profile) {
  if (!isPlainObject(profile)) return null;
  const health = normalizeHealth(profile.health);
  return redactSecrets({
    id: profile.id,
    name: typeof profile.name === 'string' ? profile.name : '',
    protocol: typeof profile.protocol === 'string' ? profile.protocol.toLowerCase() : 'unknown',
    server: typeof profile.server === 'string' ? profile.server : null,
    port: Number.isInteger(profile.port) ? profile.port : null,
    groupId: profile.groupId || null,
    subscriptionId: profile.subscriptionId || null,
    enabled: profile.enabled !== false,
    health,
  });
}

function publicSubscription(sub) {
  if (!isPlainObject(sub)) return null;
  return redactSecrets({
    id: sub.id,
    name: typeof sub.name === 'string' ? sub.name : '',
    // Only the host is ever exposed; path/query of a subscription URL are
    // credentials in practice and stay inside the engine.
    host: typeof sub.host === 'string' ? sub.host : hostOf(sub.url),
    profileCount: Number.isInteger(sub.profileCount) ? sub.profileCount : 0,
    lastRefreshAt: sub.lastRefreshAt || null,
    lastRefreshOk: typeof sub.lastRefreshOk === 'boolean' ? sub.lastRefreshOk : null,
    autoRefresh: sub.autoRefresh === true,
    refreshIntervalSec: Number.isInteger(sub.refreshIntervalSec) ? sub.refreshIntervalSec : null,
  });
}
function hostOf(url) {
  try { return new URL(String(url)).hostname || null; } catch { return null; }
}

/**
 * Normalize a health sample. Missing/invalid measurements stay null and the
 * status stays 'unknown' — never fabricate latency/loss/probe freshness.
 */
function normalizeHealth(health) {
  const h = isPlainObject(health) ? health : {};
  const latencyMs = typeof h.latencyMs === 'number' && Number.isFinite(h.latencyMs) && h.latencyMs >= 0
    ? h.latencyMs : null;
  const lossPct = typeof h.lossPct === 'number' && Number.isFinite(h.lossPct) && h.lossPct >= 0 && h.lossPct <= 100
    ? h.lossPct : null;
  const lastProbeAt = typeof h.lastProbeAt === 'string' && !Number.isNaN(Date.parse(h.lastProbeAt))
    ? h.lastProbeAt : null;
  let status = HEALTH_STATUSES.includes(h.status) ? h.status : 'unknown';
  if (status === 'unknown' && latencyMs !== null && lossPct !== null) {
    status = lossPct >= 100 ? 'down' : (lossPct >= 20 || latencyMs >= 500 ? 'degraded' : 'healthy');
  }
  if (latencyMs === null && lossPct === null && lastProbeAt === null) status = 'unknown';
  return {
    status, latencyMs, lossPct, lastProbeAt,
    selectionReason: typeof h.selectionReason === 'string' ? h.selectionReason : null,
  };
}

function validateProfile(profile) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(profile)) return { ok: false, errors: [{ field: 'profile', code: 'NOT_OBJECT' }] };
  if (typeof profile.id !== 'string' || !ID_RE.test(profile.id)) err('id', 'INVALID_ID');
  if (typeof profile.name !== 'string' || !profile.name.trim() || profile.name.length > 128) err('name', 'INVALID_NAME');
  if (profile.port !== undefined && profile.port !== null
      && (!Number.isInteger(profile.port) || profile.port < 1 || profile.port > 65535)) err('port', 'INVALID_PORT');
  for (const field of ['groupId', 'subscriptionId']) {
    if (profile[field] !== undefined && profile[field] !== null
        && (typeof profile[field] !== 'string' || !ID_RE.test(profile[field]))) err(field, 'INVALID_REFERENCE');
  }
  if (profile.health !== undefined && !isPlainObject(profile.health)) err('health', 'NOT_OBJECT');
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], profile: publicProfile(profile) };
}

function validateSubscription(sub) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(sub)) return { ok: false, errors: [{ field: 'subscription', code: 'NOT_OBJECT' }] };
  if (typeof sub.id !== 'string' || !ID_RE.test(sub.id)) err('id', 'INVALID_ID');
  if (typeof sub.name !== 'string' || !sub.name.trim() || sub.name.length > 128) err('name', 'INVALID_NAME');
  if (sub.refreshIntervalSec !== undefined && sub.refreshIntervalSec !== null
      && (!Number.isInteger(sub.refreshIntervalSec) || sub.refreshIntervalSec < 300)) {
    err('refreshIntervalSec', 'INVALID_REFRESH_INTERVAL');
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], subscription: publicSubscription(sub) };
}

/** Check an object implements the adapter contract (shape only, no calls). */
function validateAdapter(adapter) {
  const missing = REQUIRED_METHODS.filter((m) => !adapter || typeof adapter[m] !== 'function');
  return { ok: missing.length === 0, missing, methods: [...REQUIRED_METHODS] };
}

/**
 * Pure selection policy over public profiles.
 * manual: honour manualId if it exists+enabled, else no selection (never
 *         silently substitute another profile for an explicit choice).
 * auto:   enabled profiles in group (if given), prefer healthy > degraded >
 *         unknown > down, then lowest loss, then lowest latency, then id.
 *         Profiles with no probe data rank below measured ones within a
 *         status tier. Returns selectionReason for UI/audit display.
 */
function selectBest(profiles, { mode = 'auto', manualId = null, groupId = null } = {}) {
  if (!SELECTION_MODES.includes(mode)) {
    return { ok: false, errors: [{ field: 'mode', code: 'INVALID_MODE' }], selectedId: null, selectionReason: null };
  }
  const list = (Array.isArray(profiles) ? profiles : [])
    .map(publicProfile).filter(Boolean);
  if (mode === 'manual') {
    const chosen = list.find((p) => p.id === manualId);
    if (!chosen) return { ok: false, errors: [{ field: 'manualId', code: 'NOT_FOUND' }], selectedId: null, selectionReason: null };
    if (!chosen.enabled) return { ok: false, errors: [{ field: 'manualId', code: 'DISABLED' }], selectedId: null, selectionReason: null };
    return { ok: true, errors: [], selectedId: chosen.id, mode, selectionReason: 'manual-selection' };
  }
  const rank = { healthy: 0, degraded: 1, unknown: 2, down: 3 };
  const candidates = list.filter((p) => p.enabled && (groupId === null || p.groupId === groupId));
  if (!candidates.length) {
    return { ok: false, errors: [{ field: 'groupId', code: 'NO_CANDIDATES' }], selectedId: null, selectionReason: null };
  }
  const key = (p) => [
    rank[p.health.status],
    p.health.lossPct === null ? 101 : p.health.lossPct,
    p.health.latencyMs === null ? Number.MAX_SAFE_INTEGER : p.health.latencyMs,
  ];
  candidates.sort((a, b) => {
    const ka = key(a); const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return a.id.localeCompare(b.id);
  });
  const best = candidates[0];
  const reason = best.health.status === 'unknown'
    ? 'auto:no-probe-data-first-candidate'
    : `auto:${best.health.status} loss=${best.health.lossPct}% latency=${best.health.latencyMs}ms`;
  return { ok: true, errors: [], selectedId: best.id, mode, selectionReason: reason };
}

/**
 * Deterministic fake adapter for contract tests / UI development.
 * Seed data may contain secrets (as a real engine's store would); nothing
 * returned by any method may contain them. Refresh is simulated: it only
 * stamps lastRefreshAt from the injected clock and reports counts.
 */
function createFakeAdapter(seed = {}, { now = () => '1970-01-01T00:00:00.000Z' } = {}) {
  const profiles = new Map();
  const subscriptions = new Map();
  const groups = new Map();
  for (const g of seed.groups || []) groups.set(g.id, { id: g.id, name: g.name || g.id });
  for (const s of seed.subscriptions || []) subscriptions.set(s.id, clone(s));
  for (const p of seed.profiles || []) {
    const v = validateProfile(p);
    if (!v.ok) { const e = new Error('INVALID_PROFILE'); e.errors = v.errors; throw e; }
    profiles.set(p.id, clone(p));
  }
  let selection = { mode: 'auto', selectedId: null, selectionReason: null, groupId: null };

  const adapter = {
    listProfiles: ({ groupId = null, subscriptionId = null } = {}) => [...profiles.values()]
      .filter((p) => (groupId === null || p.groupId === groupId)
        && (subscriptionId === null || p.subscriptionId === subscriptionId))
      .map(publicProfile),
    getProfile: (id) => (profiles.has(id) ? publicProfile(profiles.get(id)) : null),
    listGroups: () => [...groups.values()].map((g) => ({
      ...clone(g),
      profileCount: [...profiles.values()].filter((p) => p.groupId === g.id).length,
    })),
    listSubscriptions: () => [...subscriptions.values()].map((s) => publicSubscription({
      ...s,
      profileCount: [...profiles.values()].filter((p) => p.subscriptionId === s.id).length,
    })),
    refreshSubscription(id) {
      if (!subscriptions.has(id)) return { ok: false, errors: [{ field: 'id', code: 'NOT_FOUND' }] };
      const sub = subscriptions.get(id);
      sub.lastRefreshAt = now();
      sub.lastRefreshOk = true;
      return {
        ok: true, errors: [], simulated: true,
        subscription: publicSubscription({
          ...sub,
          profileCount: [...profiles.values()].filter((p) => p.subscriptionId === id).length,
        }),
      };
    },
    getHealth: (id) => (profiles.has(id) ? normalizeHealth(profiles.get(id).health) : null),
    getSelection: () => clone(selection),
    selectProfile(id) {
      const result = selectBest([...profiles.values()], { mode: 'manual', manualId: id });
      if (!result.ok) return result; // prior selection untouched on failure
      selection = { mode: 'manual', selectedId: result.selectedId, selectionReason: result.selectionReason, groupId: null };
      return { ...result, selection: clone(selection) };
    },
    autoSelect({ groupId = null } = {}) {
      const result = selectBest([...profiles.values()], { mode: 'auto', groupId });
      if (!result.ok) return result;
      selection = { mode: 'auto', selectedId: result.selectedId, selectionReason: result.selectionReason, groupId };
      return { ...result, selection: clone(selection) };
    },
  };
  return Object.freeze(adapter);
}

module.exports = {
  SELECTION_MODES, HEALTH_STATUSES, REQUIRED_METHODS, REDACTED,
  redactSecrets, publicProfile, publicSubscription, normalizeHealth,
  validateProfile, validateSubscription, validateAdapter,
  selectBest, createFakeAdapter,
};
