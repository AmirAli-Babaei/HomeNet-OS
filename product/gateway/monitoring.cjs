// LAB_ONLY: bounded monitoring event ring + health summary.
// Real vs synthetic events are always labeled; synthetic data never proves
// real health. Health defaults to UNKNOWN. No device I/O, secrets stripped.
'use strict';

const { stripSecrets } = require('./backup.cjs');

const UNKNOWN = 'UNKNOWN';
const MONITORING_SCHEMA = 1;
const EVENT_RING_DEFAULT_CAPACITY = 500;
const EVENT_RING_MAX_CAPACITY = 5000;
const HISTORY_CAPS = Object.freeze({
  eventRingDefault: EVENT_RING_DEFAULT_CAPACITY,
  eventRingMax: EVENT_RING_MAX_CAPACITY,
  messageMaxChars: 512,
  detailMaxChars: 2048,
  listDefaultLimit: 100,
  listMaxLimit: 1000,
});
const EVENT_CATEGORIES = Object.freeze(['wan', 'vpn', 'config', 'quota', 'service', 'auth']);
const EVENT_SEVERITIES = Object.freeze(['info', 'warning', 'error', 'critical']);
const EVENT_SOURCES = Object.freeze(['real', 'synthetic', 'unknown']);
const HEALTH_COMPONENTS = Object.freeze(['wan', 'vpn', 'wifi', 'cellular', 'quota', 'service']);
const HEALTH_STATES = Object.freeze(['healthy', 'degraded', 'down', UNKNOWN]);

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
function hasControl(s) { return /[\u0000-\u001f\u007f]/.test(s); }

function validateEvent(input) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(input)) return { ok: false, errors: [{ field: '$', code: 'INVALID_OBJECT' }], value: null };
  const v = {
    schema: MONITORING_SCHEMA,
    category: UNKNOWN, severity: 'info', source: 'unknown',
    type: UNKNOWN, message: '', at: null, details: null,
  };
  if (input.category !== undefined) {
    if (EVENT_CATEGORIES.includes(input.category)) v.category = input.category;
    else err('category', 'INVALID_CATEGORY');
  } else err('category', 'CATEGORY_REQUIRED');
  if (input.severity !== undefined) {
    if (EVENT_SEVERITIES.includes(input.severity)) v.severity = input.severity;
    else err('severity', 'INVALID_SEVERITY');
  }
  if (input.source !== undefined) {
    if (EVENT_SOURCES.includes(input.source)) v.source = input.source;
    else err('source', 'INVALID_SOURCE');
  }
  if (input.type !== undefined) {
    if (typeof input.type === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(input.type)) v.type = input.type;
    else err('type', 'INVALID_TYPE');
  }
  if (input.message !== undefined) {
    if (typeof input.message === 'string' && input.message.length <= HISTORY_CAPS.messageMaxChars
      && !hasControl(input.message)) v.message = input.message;
    else err('message', 'INVALID_MESSAGE');
  }
  if (input.at !== undefined && input.at !== null) {
    if (typeof input.at === 'string' && Number.isFinite(Date.parse(input.at))) {
      v.at = new Date(input.at).toISOString();
    } else err('at', 'INVALID_TIMESTAMP');
  }
  if (input.details !== undefined && input.details !== null) {
    if (!isPlainObject(input.details)) err('details', 'INVALID_DETAILS');
    else {
      const clean = stripSecrets(input.details);
      if (JSON.stringify(clean).length > HISTORY_CAPS.detailMaxChars) err('details', 'DETAILS_TOO_LARGE');
      else v.details = clean;
    }
  }
  return { ok: errors.length === 0, errors, value: errors.length === 0 ? v : null };
}

function createEventRing(options = {}) {
  const opts = isPlainObject(options) ? options : {};
  let capacity = opts.capacity === undefined ? EVENT_RING_DEFAULT_CAPACITY : opts.capacity;
  if (!Number.isInteger(capacity) || capacity < 1) throw new TypeError('INVALID_CAPACITY');
  capacity = Math.min(capacity, EVENT_RING_MAX_CAPACITY);
  const items = [];
  let dropped = 0;
  let nextSeq = 1;
  const counts = () => {
    const byCategory = {}; const bySeverity = {}; const bySource = { real: 0, synthetic: 0, unknown: 0 };
    for (const e of items) {
      byCategory[e.category] = (byCategory[e.category] || 0) + 1;
      bySeverity[e.severity] = (bySeverity[e.severity] || 0) + 1;
      bySource[e.source] = (bySource[e.source] || 0) + 1;
    }
    return { byCategory, bySeverity, bySource };
  };
  return {
    capacity,
    get size() { return items.length; },
    get dropped() { return dropped; },
    push(event) {
      const r = validateEvent(event);
      if (!r.ok) return { ok: false, errors: r.errors };
      const stored = { seq: nextSeq, ...r.value };
      nextSeq += 1;
      items.push(stored);
      while (items.length > capacity) { items.shift(); dropped += 1; }
      return { ok: true, event: { ...stored }, size: items.length, dropped };
    },
    list(filter = {}) {
      const f = isPlainObject(filter) ? filter : {};
      let limit = f.limit === undefined ? HISTORY_CAPS.listDefaultLimit : f.limit;
      if (!Number.isInteger(limit) || limit < 0) limit = 0;
      limit = Math.min(limit, HISTORY_CAPS.listMaxLimit);
      const out = items.filter((e) =>
        (f.category === undefined || e.category === f.category)
        && (f.severity === undefined || e.severity === f.severity)
        && (f.source === undefined || e.source === f.source)
        && (f.sinceSeq === undefined || e.seq > f.sinceSeq));
      return out.slice(Math.max(0, out.length - limit)).map((e) => ({ ...e }));
    },
    latest() { return items.length ? { ...items[items.length - 1] } : null; },
    clear() { items.length = 0; dropped = 0; }, // seq keeps increasing
    summary() {
      const c = counts();
      return {
        labOnly: true, schema: MONITORING_SCHEMA, capacity,
        size: items.length, dropped, nextSeq,
        ...c,
        lastEventAt: items.length ? items[items.length - 1].at : null,
        hasRealEvents: c.bySource.real > 0,
        syntheticOnly: items.length > 0 && c.bySource.real === 0,
      };
    },
  };
}

// components: optional {wan:'healthy'|..., } asserted by a caller; anything
// missing/invalid stays UNKNOWN. Synthetic-only evidence cannot lift the
// overall state out of UNKNOWN.
function healthSummary(input = {}) {
  const opts = isPlainObject(input) ? input : {};
  const components = {};
  for (const name of HEALTH_COMPONENTS) {
    const raw = isPlainObject(opts.components) ? opts.components[name] : undefined;
    components[name] = HEALTH_STATES.includes(raw) ? raw : UNKNOWN;
  }
  let ringSummary = null;
  if (opts.ring && typeof opts.ring.summary === 'function') ringSummary = opts.ring.summary();
  else if (Array.isArray(opts.events)) {
    const ring = createEventRing({ capacity: EVENT_RING_MAX_CAPACITY });
    for (const e of opts.events.slice(-EVENT_RING_MAX_CAPACITY)) ring.push(e);
    ringSummary = ring.summary();
  }
  const warnings = ['LAB_ONLY'];
  const states = Object.values(components);
  let overall = UNKNOWN;
  if (states.includes('down')) overall = 'down';
  else if (states.includes('degraded')) overall = 'degraded';
  else if (states.every((s) => s === 'healthy')) overall = 'healthy';
  if (ringSummary && ringSummary.syntheticOnly) {
    warnings.push('SYNTHETIC_EVENTS_DO_NOT_PROVE_REAL_HEALTH');
    if (!opts.components) overall = UNKNOWN;
  }
  if (!ringSummary || !ringSummary.hasRealEvents) warnings.push('NO_REAL_EVENTS');
  if (states.includes(UNKNOWN)) warnings.push('SOME_COMPONENTS_UNKNOWN');
  return {
    labOnly: true, schema: MONITORING_SCHEMA, overall, components,
    events: ringSummary, warnings,
  };
}

module.exports = {
  UNKNOWN, MONITORING_SCHEMA, HISTORY_CAPS,
  EVENT_RING_DEFAULT_CAPACITY, EVENT_RING_MAX_CAPACITY,
  EVENT_CATEGORIES, EVENT_SEVERITIES, EVENT_SOURCES,
  HEALTH_COMPONENTS, HEALTH_STATES,
  validateEvent, createEventRing, healthSummary,
};
