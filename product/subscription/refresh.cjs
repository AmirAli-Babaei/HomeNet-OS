// LAB_ONLY: subscription refresh planning, apply, and stateful lifecycle (WP05, WP13).
// No network here: callers pass fetchText(url)->Promise<string>; tests inject fakes.
// Safety: failed/empty/corrupt refreshes never discard last-good profiles, and
// subscription URLs (which embed credentials) are never logged or returned.
'use strict';

const { parseSubscription, dedupeNodes } = require('./parse.cjs');
const { deriveProfileId, createCanonicalProfile } = require('./profile-model.cjs');
const { guardInputSize, validateSubscriptionUrl } = require('./security-guard.cjs');

const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6h, typical panel default
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const DEFAULT_USER_AGENT = 'HomeNetOS-LAB/0.1';

function readHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return null;
  if (typeof headers.get === 'function') {
    const v = headers.get(name);
    return typeof v === 'string' ? v : null;
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && typeof v === 'string') return v;
  }
  return null;
}

// Parse standard `subscription-userinfo: upload=..; download=..; total=..; expire=..`.
// Returns normalized non-secret counters or null if absent/invalid.
function parseSubscriptionUserinfo(headerValue, nowMs = Date.now()) {
  if (typeof headerValue !== 'string' || !headerValue.trim()) return null;
  const raw = {};
  for (const part of headerValue.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const val = part.slice(eq + 1).trim();
    if (!['upload', 'download', 'total', 'expire'].includes(key)) continue;
    if (!/^\d+$/.test(val)) continue;
    const num = Number(val);
    if (!Number.isSafeInteger(num)) continue;
    raw[key] = num;
  }
  if (!Object.keys(raw).length) return null;
  const uploadBytes = raw.upload ?? 0;
  const downloadBytes = raw.download ?? 0;
  const usedBytes = uploadBytes + downloadBytes;
  const totalBytes = Object.hasOwn(raw, 'total') ? raw.total : null;
  const remainingBytes = totalBytes !== null ? Math.max(0, totalBytes - usedBytes) : null;
  const expireAtSec = Object.hasOwn(raw, 'expire') && raw.expire > 0 ? raw.expire : null;
  const expired = expireAtSec !== null && Number.isFinite(nowMs) ? expireAtSec * 1000 <= nowMs : null;
  return { uploadBytes, downloadBytes, usedBytes, totalBytes, remainingBytes, expireAtSec, expired };
}

function nextDelayMs(state, opts = {}) {
  const interval = Number.isFinite(opts.intervalMs) ? opts.intervalMs : DEFAULT_INTERVAL_MS;
  const failures = Math.max(0, Number(state && state.consecutiveFailures) || 0);
  if (!failures) return interval;
  return Math.min(MAX_BACKOFF_MS, interval / 12 * 2 ** Math.min(failures - 1, 6));
}

function isDue(state, nowMs, opts = {}) {
  if (!state || !Number.isFinite(state.lastAttemptMs)) return true;
  return nowMs - state.lastAttemptMs >= nextDelayMs(state, opts);
}

function diffNodes(oldNodes, newNodes) {
  const key = (n) => n.raw;
  const oldSet = new Set((oldNodes || []).map(key));
  const newSet = new Set((newNodes || []).map(key));
  return {
    added: (newNodes || []).filter((n) => !oldSet.has(key(n))),
    removed: (oldNodes || []).filter((n) => !newSet.has(key(n))),
    kept: (newNodes || []).filter((n) => oldSet.has(key(n))),
  };
}

function dedupe(nodes) {
  return dedupeNodes(nodes);
}

// Backwards-compatible functional refresh helper.
async function refresh(state, fetchText, opts = {}) {
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const prev = state || { nodes: [], consecutiveFailures: 0 };
  if (!opts.force && !isDue(prev, nowMs, opts)) {
    return { state: prev, changed: false, reason: 'not-due' };
  }
  let text;
  let userinfo = null;
  try {
    const res = await fetchText();
    if (res && typeof res === 'object' && typeof res.text === 'string') {
      text = res.text;
      userinfo = parseSubscriptionUserinfo(readHeader(res.headers, 'subscription-userinfo'), nowMs);
    } else {
      text = res;
    }
  } catch {
    return {
      state: { ...prev, lastAttemptMs: nowMs, consecutiveFailures: (prev.consecutiveFailures || 0) + 1 },
      changed: false,
      reason: 'fetch-failed-kept-last-good',
    };
  }
  const sized = guardInputSize(text);
  if (!sized.ok) {
    return {
      state: { ...prev, lastAttemptMs: nowMs, consecutiveFailures: (prev.consecutiveFailures || 0) + 1 },
      changed: false,
      reason: 'empty-or-invalid-kept-last-good',
      error: sized.error,
    };
  }
  const parsed = parseSubscription(text);
  const nodes = dedupeNodes(parsed.valid);
  if (!nodes.length) {
    return {
      state: { ...prev, lastAttemptMs: nowMs, consecutiveFailures: (prev.consecutiveFailures || 0) + 1 },
      changed: false,
      reason: 'empty-or-invalid-kept-last-good',
      invalidCount: parsed.invalid.length,
    };
  }
  const diff = diffNodes(prev.nodes, nodes);
  return {
    state: {
      nodes,
      lastAttemptMs: nowMs,
      lastSuccessMs: nowMs,
      consecutiveFailures: 0,
      userinfo: userinfo ?? (prev.userinfo ?? null),
    },
    changed: diff.added.length > 0 || diff.removed.length > 0,
    reason: 'refreshed',
    diff,
    invalidCount: parsed.invalid.length,
    userinfo,
  };
}

// WP05 + WP13: Stateful Subscription Lifecycle with stable profileIds,
// preference preservation, single-flight refresh lock, partial update handling,
// and last-known-good rollback safety.
class SubscriptionLifecycle {
  constructor() {
    this.subscriptions = new Map(); // sourceId -> { sourceId, enabled, urlValid, lastAttemptMs, lastSuccessMs, consecutiveFailures, userinfo, invalidErrors, nodes: Map<id, {profile, rawNode}> }
    this.preferences = new Map(); // profileId -> { enabled, priority, group, country }
    this.inflight = new Map(); // sourceId -> Promise
  }

  importFromText(sourceId, text, { headers = null, nowMs = Date.now(), url = null, allowHttp = false, allowPrivate = false, activeProfileId = null } = {}) {
    const id = String(sourceId || '').trim();
    if (!id) return { ok: false, error: 'INVALID_SOURCE_ID' };
    if (url !== null) {
      const checkedUrl = validateSubscriptionUrl(url, { allowHttp, allowPrivate });
      if (!checkedUrl.ok) return { ok: false, error: checkedUrl.error };
    }
    const sized = guardInputSize(text);
    if (!sized.ok) return { ok: false, error: sized.error, keptLastGood: this.subscriptions.has(id) };

    const parsed = parseSubscription(text);
    const unique = dedupeNodes(parsed.valid);
    const prev = this.subscriptions.get(id);

    if (!unique.length) {
      if (prev) {
        prev.lastAttemptMs = nowMs;
        prev.consecutiveFailures += 1;
        prev.invalidErrors = parsed.invalid.map((n, idx) => ({ line: n.line ?? idx + 1, protocol: n.protocol, error: n.error || 'invalid-node' }));
      }
      return {
        ok: false,
        sourceId: id,
        reason: 'empty-or-invalid-kept-last-good',
        invalidCount: parsed.invalid.length,
        keptLastGood: Boolean(prev),
      };
    }

    const userinfo = headers
      ? parseSubscriptionUserinfo(typeof headers === 'string' ? headers : readHeader(headers, 'subscription-userinfo'), nowMs)
      : (prev ? prev.userinfo : null);

    const oldMap = prev ? prev.nodes : new Map();
    const newMap = new Map();
    const addedIds = [];
    const keptIds = [];
    const removedIds = [];

    for (const node of unique) {
      const profileId = deriveProfileId(id, node);
      const prefs = this.preferences.get(profileId) || {};
      const profile = createCanonicalProfile(node, {
        sourceId: id,
        enabled: prefs.enabled !== undefined ? prefs.enabled : true,
        priority: prefs.priority !== undefined ? prefs.priority : 100,
        group: prefs.group !== undefined ? prefs.group : 'default',
        country: prefs.country !== undefined ? prefs.country : null,
      });
      newMap.set(profileId, { profile, rawNode: node });
      if (oldMap.has(profileId)) keptIds.push(profileId);
      else addedIds.push(profileId);
    }

    for (const oldId of oldMap.keys()) {
      if (!newMap.has(oldId)) removedIds.push(oldId);
    }

    const invalidErrors = parsed.invalid.map((n, idx) => ({
      line: n.line ?? idx + 1,
      protocol: n.protocol,
      error: n.error || 'invalid-node',
    }));

    this.subscriptions.set(id, {
      sourceId: id,
      enabled: prev ? prev.enabled : true,
      lastAttemptMs: nowMs,
      lastSuccessMs: nowMs,
      consecutiveFailures: 0,
      userinfo,
      invalidErrors,
      nodes: newMap,
    });

    const activeStillPresent = activeProfileId ? newMap.has(activeProfileId) : null;
    const activeRemoved = activeProfileId ? removedIds.includes(activeProfileId) : false;
    const activeDisabled = activeProfileId && newMap.has(activeProfileId)
      ? newMap.get(activeProfileId).profile.enabled === false
      : false;

    return {
      ok: true,
      sourceId: id,
      reason: prev ? (parsed.invalid.length ? 'partial-refresh' : 'refreshed') : 'imported',
      totalParsed: parsed.nodes.length,
      validCount: parsed.valid.length,
      uniqueCount: unique.length,
      duplicateCount: parsed.valid.length - unique.length,
      invalidCount: parsed.invalid.length,
      addedIds,
      keptIds,
      removedIds,
      activeStillPresent,
      activeRemoved,
      activeDisabled,
      expired: userinfo ? userinfo.expired === true : false,
      userinfo,
    };
  }

  // Concurrent-safe single-flight refresh using an injected fetcher.
  async refreshSource(sourceId, fetchFn, opts = {}) {
    const id = String(sourceId || '').trim();
    if (this.inflight.has(id)) {
      return { ok: false, sourceId: id, reason: 'refresh-already-in-flight' };
    }
    const work = (async () => {
      try {
        const res = await fetchFn();
        if (res && typeof res === 'object' && typeof res.text === 'string') {
          return this.importFromText(id, res.text, { ...opts, headers: res.headers });
        }
        return this.importFromText(id, res, opts);
      } catch {
        const prev = this.subscriptions.get(id);
        if (prev) {
          prev.lastAttemptMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
          prev.consecutiveFailures += 1;
        }
        return {
          ok: false,
          sourceId: id,
          reason: 'fetch-failed-kept-last-good',
          keptLastGood: Boolean(prev),
        };
      } finally {
        this.inflight.delete(id);
      }
    })();
    this.inflight.set(id, work);
    return work;
  }

  setPreference(profileId, patch = {}) {
    const prev = this.preferences.get(profileId) || {};
    const next = { ...prev };
    if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
    if (Number.isFinite(patch.priority)) next.priority = patch.priority;
    if (typeof patch.group === 'string' && patch.group.trim()) next.group = patch.group.trim().slice(0, 32);
    if (patch.country === null || (typeof patch.country === 'string' && /^[A-Z]{2}$/i.test(patch.country.trim()))) {
      next.country = patch.country === null ? null : patch.country.trim().toUpperCase();
    }
    this.preferences.set(profileId, next);
    for (const sub of this.subscriptions.values()) {
      const entry = sub.nodes.get(profileId);
      if (entry) {
        if (next.enabled !== undefined) entry.profile.enabled = next.enabled;
        if (next.priority !== undefined) entry.profile.priority = next.priority;
        if (next.group !== undefined) entry.profile.group = next.group;
        if (next.country !== undefined) entry.profile.country = next.country;
      }
    }
    return next;
  }

  disableProfile(profileId) {
    return this.setPreference(profileId, { enabled: false });
  }

  enableProfile(profileId) {
    return this.setPreference(profileId, { enabled: true });
  }

  removeSource(sourceId) {
    return this.subscriptions.delete(String(sourceId || '').trim());
  }

  allEntries() {
    const out = [];
    for (const sub of this.subscriptions.values()) {
      if (!sub.enabled) continue;
      for (const entry of sub.nodes.values()) out.push(entry);
    }
    return out;
  }

  getEntry(profileId) {
    for (const sub of this.subscriptions.values()) {
      if (sub.nodes.has(profileId)) return sub.nodes.get(profileId);
    }
    return null;
  }

  validationErrors() {
    const out = [];
    for (const sub of this.subscriptions.values()) {
      for (const err of sub.invalidErrors) out.push({ sourceId: sub.sourceId, ...err });
    }
    return out;
  }

  status() {
    const sources = [];
    for (const sub of this.subscriptions.values()) {
      sources.push({
        sourceId: sub.sourceId,
        enabled: sub.enabled,
        nodeCount: sub.nodes.size,
        lastAttemptMs: sub.lastAttemptMs,
        lastSuccessMs: sub.lastSuccessMs,
        consecutiveFailures: sub.consecutiveFailures,
        invalidCount: sub.invalidErrors.length,
        userinfo: sub.userinfo,
        expired: sub.userinfo ? sub.userinfo.expired === true : false,
      });
    }
    return sources;
  }
}

module.exports = {
  refresh,
  isDue,
  nextDelayMs,
  diffNodes,
  dedupe,
  parseSubscriptionUserinfo,
  SubscriptionLifecycle,
  DEFAULT_INTERVAL_MS,
  DEFAULT_USER_AGENT,
};
