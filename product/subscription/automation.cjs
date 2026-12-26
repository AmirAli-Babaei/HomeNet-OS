// LAB_ONLY: Subscription Automation (ETag/Last-Modified/304/Cancel/Retry),
// Advanced Probe Orchestrator (TCP vs Through-Tunnel/HTTP/DNS), and
// Persistent VPN State Store (Atomic write + Migration + Corrupt Recovery)
// — Phases 9, 10 & 12.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateSubscriptionUrl, safeJsonParse } = require('./security-guard.cjs');
const { toFiniteNonNeg } = require('./probe-contract.cjs');

// ===== Phase 9: Subscription Automation (Conditional HTTP, AbortSignal, Dedup Sources, Retry) =====

class SubscriptionAutomation {
  constructor(lifecycle, { maxConcurrent = 4 } = {}) {
    this.lifecycle = lifecycle;
    this.maxConcurrent = Math.max(1, Math.min(16, maxConcurrent));
    this.meta = new Map(); // sourceId -> { url, normalizedUrl, intervalMs, etag, lastModified, lastSuccessAtMs, lastFailedAtMs, failures, controller }
  }

  registerSource(sourceId, { url = null, intervalMs = 6 * 3600_000, allowHttp = false, allowPrivate = false } = {}) {
    const id = String(sourceId || '').trim();
    if (!id) return { ok: false, error: 'INVALID_SOURCE_ID' };
    let normalizedUrl = null;
    if (url !== null) {
      const checked = validateSubscriptionUrl(url, { allowHttp, allowPrivate });
      if (!checked.ok) return { ok: false, error: checked.error };
      normalizedUrl = checked.url;
      for (const [otherId, m] of this.meta.entries()) {
        if (otherId !== id && m.normalizedUrl === normalizedUrl) {
          return { ok: false, error: 'DUPLICATE_SOURCE_URL', conflictWith: otherId };
        }
      }
    }
    this.meta.set(id, {
      sourceId: id,
      url: normalizedUrl,
      normalizedUrl,
      intervalMs: Math.max(60_000, Number(intervalMs) || 6 * 3600_000),
      etag: null,
      lastModified: null,
      lastSuccessAtMs: null,
      lastFailedAtMs: null,
      failures: 0,
      controller: null,
    });
    return { ok: true, sourceId: id };
  }

  buildConditionalHeaders(sourceId) {
    const m = this.meta.get(sourceId);
    const headers = {};
    if (m?.etag) headers['If-None-Match'] = m.etag;
    if (m?.lastModified) headers['If-Modified-Since'] = m.lastModified;
    return headers;
  }

  cancel(sourceId) {
    const m = this.meta.get(sourceId);
    if (m && m.controller) {
      m.controller.abort();
      m.controller = null;
      return true;
    }
    return false;
  }

  async refreshWithRetry(sourceId, fetchWithHeaders, { maxRetries = 2, nowMs = Date.now(), activeProfileId = null } = {}) {
    const m = this.meta.get(sourceId);
    if (!m) return { ok: false, error: 'UNKNOWN_SOURCE' };
    const controller = new AbortController();
    m.controller = controller;
    const reqHeaders = this.buildConditionalHeaders(sourceId);

    try {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (controller.signal.aborted) {
          return { ok: false, sourceId, reason: 'cancelled' };
        }
        try {
          const resp = await fetchWithHeaders({ url: m.url, headers: reqHeaders, signal: controller.signal });
          if (controller.signal.aborted) return { ok: false, sourceId, reason: 'cancelled' };
          if (resp && resp.status === 304) {
            m.lastSuccessAtMs = nowMs;
            m.failures = 0;
            return { ok: true, sourceId, reason: 'not-modified-304', changed: false };
          }
          const body = typeof resp === 'string' ? resp : resp?.text;
          const headers = resp && typeof resp === 'object' ? resp.headers : null;
          const readHdr = (k) => {
            if (!headers) return null;
            if (typeof headers.get === 'function') return headers.get(k);
            const match = Object.keys(headers).find((h) => h.toLowerCase() === k.toLowerCase());
            return match ? headers[match] : null;
          };
          const imported = this.lifecycle.importFromText(sourceId, body, { headers, nowMs, activeProfileId });
          if (imported.ok) {
            m.etag = readHdr('etag') || m.etag;
            m.lastModified = readHdr('last-modified') || m.lastModified;
            m.lastSuccessAtMs = nowMs;
            m.failures = 0;
            return imported;
          }
          m.lastFailedAtMs = nowMs;
          m.failures += 1;
          return imported;
        } catch {
          if (attempt >= maxRetries) {
            m.lastFailedAtMs = nowMs;
            m.failures += 1;
            return { ok: false, sourceId, reason: 'fetch-failed-kept-last-good', keptLastGood: Boolean(this.lifecycle.subscriptions.has(sourceId)) };
          }
        }
      }
    } finally {
      if (m.controller === controller) m.controller = null;
    }
    return { ok: false, sourceId, reason: 'unknown-error' };
  }

  getSourceMeta(sourceId) {
    const m = this.meta.get(sourceId);
    if (!m) return null;
    const { controller, url, normalizedUrl, ...safe } = m;
    return { ...safe, hasUrl: Boolean(url) };
  }
}

// ===== Phase 10: Advanced Probe Engine (distinguishes TCP connect vs Through-Tunnel E2E) =====

const PROBE_TYPES = Object.freeze(['tcp', 'http', 'https', 'dns', 'tunnel', 'e2e', 'app']);

async function runAdvancedProbe(node, probeFn, {
  probeType = 'tunnel',
  samples = 3,
  timeoutMs = 3000,
  retries = 0,
  signal = null,
  nowMs = () => Date.now(),
} = {}) {
  const kind = PROBE_TYPES.includes(probeType) ? probeType : 'tunnel';
  const count = Math.max(1, Math.min(10, Math.floor(samples) || 1));
  const latencies = [];
  let failures = 0;
  let lastError = null;

  for (let i = 0; i < count; i++) {
    if (signal && signal.aborted) {
      return { ok: false, probeType: kind, latencyMs: null, lossPct: 100, jitterMs: null, errorCategory: 'cancelled', atMs: nowMs(), samples: count, failures: count - latencies.length, throughTunnelVerified: false };
    }
    let ok = false;
    for (let a = 0; a <= retries && !ok; a++) {
      let timer;
      try {
        const res = await Promise.race([
          Promise.resolve().then(() => probeFn(node, { probeType: kind, signal })),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), timeoutMs);
          }),
        ]);
        const lat = res && typeof res === 'object' ? toFiniteNonNeg(res.latencyMs) : null;
        if (lat !== null) {
          latencies.push(lat);
          ok = true;
        } else {
          lastError = 'invalid-latency';
        }
      } catch (err) {
        lastError = (err && err.code) || 'probe-error';
      } finally {
        clearTimeout(timer);
      }
    }
    if (!ok) failures++;
  }

  const ts = nowMs();
  const isTunnelCheck = kind === 'tunnel' || kind === 'e2e' || kind === 'http' || kind === 'https' || kind === 'app';
  if (!latencies.length) {
    return {
      ok: false,
      probeType: kind,
      latencyMs: null,
      avgLatencyMs: null,
      jitterMs: null,
      lossPct: 100,
      atMs: ts,
      samples: count,
      failures,
      errorCategory: lastError || 'probe-error',
      // Crucial distinction: TCP success NEVER proves real tunnel payload transfer.
      throughTunnelVerified: false,
    };
  }
  const sorted = [...latencies].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  let jit = 0;
  for (let i = 1; i < latencies.length; i++) jit += Math.abs(latencies[i] - latencies[i - 1]);
  if (latencies.length > 1) jit /= (latencies.length - 1);

  return {
    ok: true,
    probeType: kind,
    latencyMs: Math.round(median * 100) / 100,
    avgLatencyMs: Math.round(avg * 100) / 100,
    jitterMs: Math.round(jit * 100) / 100,
    lossPct: Math.round(((failures / count) * 100) * 100) / 100,
    atMs: ts,
    samples: count,
    failures,
    errorCategory: failures > 0 ? lastError : null,
    throughTunnelVerified: isTunnelCheck,
  };
}

// ===== Phase 12: Persistent VPN State Store (Atomic Write + Migration + Corrupt Recovery) =====

const PERSIST_SCHEMA_VERSION = 1;

function migratePersistedState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('INVALID_STATE_OBJECT');
  }
  const ver = raw.schema ?? 0;
  if (!Number.isInteger(ver) || ver < 0 || ver > PERSIST_SCHEMA_VERSION) {
    throw new Error('UNSUPPORTED_STATE_SCHEMA');
  }
  if (ver === 0) {
    // Migration v0 -> v1: lift legacy keys cleanly without dropping user preferences.
    return {
      schema: 1,
      policy: raw.selectionPolicy || raw.policy || {},
      preferences: raw.preferences && typeof raw.preferences === 'object' ? raw.preferences : {},
      groups: Array.isArray(raw.groups) ? raw.groups : [],
      lastGoodSelection: raw.lastGoodSelection || null,
      healthHistory: raw.healthHistory && typeof raw.healthHistory === 'object' ? raw.healthHistory : {},
    };
  }
  return {
    schema: 1,
    policy: raw.policy && typeof raw.policy === 'object' ? raw.policy : {},
    preferences: raw.preferences && typeof raw.preferences === 'object' ? raw.preferences : {},
    groups: Array.isArray(raw.groups) ? raw.groups : [],
    lastGoodSelection: raw.lastGoodSelection || null,
    healthHistory: raw.healthHistory && typeof raw.healthHistory === 'object' ? raw.healthHistory : {},
  };
}

class PersistentVpnStateStore {
  constructor(filePath) {
    if (!filePath || typeof filePath !== 'string') throw new TypeError('INVALID_FILE_PATH');
    this.filePath = filePath;
    this._writeQueue = Promise.resolve();
  }

  saveAtomic(stateObj) {
    const task = this._writeQueue.then(() => {
      const migrated = migratePersistedState({ ...stateObj, schema: PERSIST_SCHEMA_VERSION });
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.filePath}.${crypto.randomUUID()}.tmp`;
      const payload = JSON.stringify(migrated, null, 2) + '\n';
      const fd = fs.openSync(tmp, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, payload, 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      try {
        fs.renameSync(tmp, this.filePath);
      } catch (err) {
        try { fs.unlinkSync(tmp); } catch {}
        throw err;
      }
      return { ok: true, bytes: Buffer.byteLength(payload, 'utf8') };
    });
    this._writeQueue = task.catch(() => {});
    return task;
  }

  loadSafe() {
    if (!fs.existsSync(this.filePath)) {
      return { ok: true, recovered: false, state: migratePersistedState({ schema: 1 }) };
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = safeJsonParse(raw);
      if (!parsed.ok) return { ok: false, recovered: true, error: parsed.error, state: migratePersistedState({ schema: 1 }) };
      return { ok: true, recovered: false, state: migratePersistedState(parsed.value) };
    } catch (err) {
      return { ok: false, recovered: true, error: err.message, state: migratePersistedState({ schema: 1 }) };
    }
  }
}

module.exports = {
  SubscriptionAutomation,
  PROBE_TYPES,
  runAdvancedProbe,
  PERSIST_SCHEMA_VERSION,
  migratePersistedState,
  PersistentVpnStateStore,
};
