// LAB_ONLY: Unified probe result contract & normalization (WP06).
// Fixes the Number(null) === 0 / Number('') === 0 / Number(false) === 0 bug!
// Accepts both structured probe objects and legacy plain numeric latencies.
// Never embeds raw subscription links or credentials.
'use strict';

const ALLOWED_ERROR_CATEGORIES = new Set([
  'timeout',
  'udp-protocol',
  'connect-failed',
  'invalid-latency',
  'invalid-probe-record',
  'dns-failed',
  'tls-failed',
  'probe-error',
]);

// Strict finite non-negative number parser: rejects null, undefined, '', boolean, objects, NaN, Infinity, <0.
function toFiniteNonNeg(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

function toTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  return null;
}

function sanitizeErrorCategory(raw) {
  if (typeof raw !== 'string') return null;
  const norm = raw.trim().toLowerCase();
  return ALLOWED_ERROR_CATEGORIES.has(norm) ? norm : 'probe-error';
}

// Normalize any probe record (structured object, legacy numeric latency, null, undefined, garbage)
// into the canonical contract:
// { ok, latencyMs, lossPct, jitterMs, atMs, samples, failures, probeType, errorCategory, legacy }
function normalizeProbeResult(input, { fallbackAtMs = null } = {}) {
  const defaultAt = toTimestamp(fallbackAtMs);

  // Legacy numeric latency support (e.g., `45` -> { ok: true, latencyMs: 45, lossPct: 0, ... }).
  if (typeof input === 'number') {
    const lat = toFiniteNonNeg(input);
    if (lat === null) {
      return {
        ok: false,
        latencyMs: null,
        lossPct: 100,
        jitterMs: null,
        atMs: defaultAt,
        samples: 1,
        failures: 1,
        probeType: 'legacy-numeric',
        errorCategory: 'invalid-latency',
        legacy: true,
      };
    }
    return {
      ok: true,
      latencyMs: lat,
      lossPct: 0,
      jitterMs: 0,
      atMs: defaultAt,
      samples: 1,
      failures: 0,
      probeType: 'legacy-numeric',
      errorCategory: null,
      legacy: true,
    };
  }

  // Null, undefined, booleans, strings, arrays are invalid/missing probe results.
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }

  const atMs = toTimestamp(input.atMs ?? input.timestampMs ?? input.timestamp) ?? defaultAt;
  const probeType = typeof input.probeType === 'string' && /^[a-z0-9_-]{1,24}$/i.test(input.probeType.trim())
    ? input.probeType.trim().toLowerCase()
    : 'custom';
  const rawSamples = toFiniteNonNeg(input.samples);
  const samples = rawSamples !== null && Number.isInteger(rawSamples) && rawSamples >= 1 ? rawSamples : 1;
  const rawFailures = toFiniteNonNeg(input.failures);
  const failures = rawFailures !== null && Number.isInteger(rawFailures) ? Math.min(samples, rawFailures) : null;

  if (input.ok === false) {
    return {
      ok: false,
      latencyMs: null,
      lossPct: 100,
      jitterMs: null,
      atMs,
      samples,
      failures: failures ?? samples,
      probeType,
      errorCategory: sanitizeErrorCategory(input.errorCategory ?? input.error) || 'probe-error',
      legacy: false,
    };
  }

  if (input.ok !== true) {
    // Unknown shape or ok is missing/non-boolean: refuse to treat as healthy.
    return {
      ok: false,
      latencyMs: null,
      lossPct: 100,
      jitterMs: null,
      atMs,
      samples,
      failures: samples,
      probeType,
      errorCategory: 'invalid-probe-record',
      legacy: false,
    };
  }

  const latencyMs = toFiniteNonNeg(input.latencyMs);
  if (latencyMs === null) {
    return {
      ok: false,
      latencyMs: null,
      lossPct: 100,
      jitterMs: null,
      atMs,
      samples,
      failures: samples,
      probeType,
      errorCategory: 'invalid-latency',
      legacy: false,
    };
  }

  const rawLoss = toFiniteNonNeg(input.lossPct ?? input.packetLossPct);
  const lossPct = rawLoss === null ? 0 : Math.min(100, rawLoss);
  const rawJitter = toFiniteNonNeg(input.jitterMs);
  const jitterMs = rawJitter === null ? 0 : rawJitter;
  const ok = lossPct < 100;

  return {
    ok,
    latencyMs: ok ? latencyMs : null,
    lossPct,
    jitterMs: ok ? jitterMs : null,
    atMs,
    samples,
    failures: failures ?? (ok ? Math.round((lossPct / 100) * samples) : samples),
    probeType,
    errorCategory: ok ? null : 'probe-error',
    legacy: false,
  };
}

module.exports = {
  ALLOWED_ERROR_CATEGORIES,
  toFiniteNonNeg,
  toTimestamp,
  sanitizeErrorCategory,
  normalizeProbeResult,
};
