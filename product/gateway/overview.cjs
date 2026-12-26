// LAB_ONLY: pure gateway overview builder. No network, no modem access.
// Builds an overview ONLY from caller-injected sources. Absent sources are
// reported UNAVAILABLE, sources returning nothing are UNKNOWN, and no value
// is ever fabricated, defaulted from a mock, or inferred from another section.
'use strict';

const UNKNOWN = 'UNKNOWN';
const UNAVAILABLE = 'UNAVAILABLE';

// Known sections, in display order. Extra injected sections are appended
// (sorted) so a coordinator can add a source without changing this module.
const OVERVIEW_SECTIONS = Object.freeze([
  'system', 'multiwan', 'bonding', 'devices', 'traffic',
  'vpn', 'dns', 'firewall', 'cellular',
]);

const SECRET_KEYS = new Set([
  'password', 'passwd', 'pass', 'psk', 'wpa_psk', 'secret', 'token',
  'auth_token', 'authorization', 'cookie', 'session_id', 'privatekey',
  'private_key', 'presharedkey', 'preshared_key', 'uuid', 'publickey',
  'public_key', 'shortid', 'short_id', 'apikey', 'api_key',
]);

const LIMITS = Object.freeze({
  maxErrors: 20, hardMaxErrors: 100, maxErrorMessage: 200,
  maxDepth: 6, maxArray: 100, maxKeys: 100, maxString: 1000,
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function toIso(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'number' && Number.isFinite(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof value === 'string' && value.length <= 64) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

// Deep-copy injected data with hard bounds: secrets removed, cycles and
// non-finite numbers neutralised, oversized structures truncated (flagged
// by the caller-visible value itself, never silently invented).
function sanitize(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : UNKNOWN;
  if (typeof value === 'string') {
    return value.length > LIMITS.maxString ? value.slice(0, LIMITS.maxString) : value;
  }
  if (value instanceof Date) return toIso(value) ?? UNKNOWN;
  if (typeof value !== 'object') return UNKNOWN; // function/symbol/bigint/undefined
  if (depth >= LIMITS.maxDepth) return UNKNOWN;
  if (seen.has(value)) return UNKNOWN;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.slice(0, LIMITS.maxArray).map((v) => sanitize(v, depth + 1, seen));
    }
    if (!isPlainObject(value)) return UNKNOWN;
    const out = {};
    for (const key of Object.keys(value).slice(0, LIMITS.maxKeys)) {
      if (SECRET_KEYS.has(key.toLowerCase())) continue;
      out[key] = sanitize(value[key], depth + 1, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function boundedError(section, err) {
  const rawCode = err && typeof err.code === 'string' ? err.code : 'SOURCE_ERROR';
  const code = /^[A-Z0-9_]{1,64}$/.test(rawCode) ? rawCode : 'SOURCE_ERROR';
  const rawMessage = err && typeof err.message === 'string' ? err.message : String(err ?? UNKNOWN);
  return {
    section,
    code,
    message: rawMessage.replace(/\s+/g, ' ').slice(0, LIMITS.maxErrorMessage),
  };
}

// A source is either a value, a (possibly async) zero-arg function returning
// a value, or an envelope { data, lastUpdated } carrying its own timestamp.
function unwrap(raw) {
  if (isPlainObject(raw) && Object.hasOwn(raw, 'data') &&
      (Object.hasOwn(raw, 'lastUpdated') || Object.hasOwn(raw, 'updatedAt'))) {
    return { data: raw.data, lastUpdated: toIso(raw.lastUpdated ?? raw.updatedAt) };
  }
  return { data: raw, lastUpdated: null };
}

/**
 * buildOverview(sources, options?) -> Promise<overview>
 * sources: { [section]: value | (() => value|Promise<value>) }
 * options: { now?: Date|number|string, maxErrors?: number, sections?: string[] }
 * Result: { status, lastUpdated, sections: {name:{status,data,lastUpdated,error?}},
 *           errors: [{section,code,message}] (bounded), summary: {...counts} }
 * Section status: OK | UNAVAILABLE (no source injected) |
 *                 UNKNOWN (source returned null/undefined) | ERROR (source threw)
 * Overall status: OK (all OK) | PARTIAL (some OK) | UNAVAILABLE (none OK).
 */
async function buildOverview(sources = {}, options = {}) {
  if (!isPlainObject(sources)) throw new TypeError('INVALID_SOURCES');
  if (!isPlainObject(options)) throw new TypeError('INVALID_OPTIONS');
  const nowIso = toIso(options.now) ?? new Date().toISOString();
  const maxErrors = Math.min(
    LIMITS.hardMaxErrors,
    Math.max(0, Number.isInteger(options.maxErrors) ? options.maxErrors : LIMITS.maxErrors),
  );
  const requested = Array.isArray(options.sections) && options.sections.length
    ? [...new Set(options.sections.filter((s) => typeof s === 'string' && s))]
    : [...OVERVIEW_SECTIONS, ...Object.keys(sources).filter((s) => !OVERVIEW_SECTIONS.includes(s)).sort()];

  const sections = {};
  const errors = [];
  const summary = { total: requested.length, ok: 0, unavailable: 0, unknown: 0, error: 0 };

  for (const name of requested) {
    if (!Object.hasOwn(sources, name) || sources[name] === undefined) {
      sections[name] = { status: UNAVAILABLE, data: null, lastUpdated: null };
      summary.unavailable += 1;
      continue;
    }
    try {
      const raw = typeof sources[name] === 'function' ? await sources[name]() : sources[name];
      const { data, lastUpdated } = unwrap(raw);
      if (data === null || data === undefined) {
        sections[name] = { status: UNKNOWN, data: null, lastUpdated };
        summary.unknown += 1;
      } else {
        sections[name] = { status: 'OK', data: sanitize(data), lastUpdated: lastUpdated ?? nowIso };
        summary.ok += 1;
      }
    } catch (err) {
      const error = boundedError(name, err);
      sections[name] = { status: 'ERROR', data: null, lastUpdated: null, error };
      summary.error += 1;
      if (errors.length < maxErrors) errors.push(error);
    }
  }

  return {
    status: summary.ok === summary.total && summary.total > 0 ? 'OK'
      : summary.ok > 0 ? 'PARTIAL' : UNAVAILABLE,
    lastUpdated: nowIso,
    sections,
    errors,
    errorsTruncated: summary.error > errors.length,
    summary,
  };
}

module.exports = { UNKNOWN, UNAVAILABLE, OVERVIEW_SECTIONS, LIMITS, buildOverview, sanitizeOverviewData: sanitize };
