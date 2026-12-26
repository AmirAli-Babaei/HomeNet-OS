// LAB_ONLY: WiFi + cellular schema, validation, and preview only.
// No modem/radio connection, no apply path. Hardware capability is UNKNOWN
// by default (D5H/X28 unverified here); unverified hardware is never
// reported as operational. Secrets (PSK/password) are never accepted/stored.
'use strict';

const UNKNOWN = 'UNKNOWN';
const WIFI_SCHEMA = 1;
const CELLULAR_SCHEMA = 1;
const SIGNAL_HISTORY_DEFAULT_CAPACITY = 120;
const SIGNAL_HISTORY_MAX_CAPACITY = 1000;

const WIFI_BANDS = Object.freeze(['2.4GHz', '5GHz', '6GHz']);
const CHANNEL_WIDTHS_MHZ = Object.freeze([20, 40, 80, 160, 320]);
const MAX_WIDTH_BY_BAND = Object.freeze({ '2.4GHz': 40, '5GHz': 160, '6GHz': 320 });
// Inclusive channel ranges for schema validation only; regulatory/domain
// availability on D5H/X28 is UNKNOWN and not implied by passing validation.
const CHANNEL_RANGE_BY_BAND = Object.freeze({
  '2.4GHz': Object.freeze([1, 14]),
  '5GHz': Object.freeze([36, 177]),
  '6GHz': Object.freeze([1, 233]),
});
const SECURITY_MODES = Object.freeze([
  'open', 'wpa2-psk', 'wpa3-sae', 'wpa2-wpa3-mixed',
  'wpa2-enterprise', 'wpa3-enterprise',
]);
const BAND_STEERING_MODES = Object.freeze(['off', 'prefer-5GHz', 'prefer-6GHz', 'balanced']);
const CELLULAR_MODES = Object.freeze(['4G', '5G-SA', '5G-NSA']);
const SAMPLE_SOURCES = Object.freeze(['real', 'synthetic', 'unknown']);
const SECRET_KEYS = new Set([
  'password', 'passwd', 'psk', 'wpa_psk', 'passphrase', 'secret', 'token',
  'pin', 'puk', 'imsi', 'imei', 'iccid', 'private_key', 'api_key',
]);
// Plausible reporting ranges (schema bounds, not hardware claims).
const METRIC_RANGES = Object.freeze({
  rsrpDbm: Object.freeze([-140, -44]),
  rsrqDb: Object.freeze([-20, -3]),
  sinrDb: Object.freeze([-20, 40]),
  rssiDbm: Object.freeze([-120, -30]),
});

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
function hasControl(s) { return /[\u0000-\u001f\u007f]/.test(s); }
function err(errors, field, code) { errors.push({ field, code }); }
function rejectSecrets(obj, prefix, errors) {
  if (!isPlainObject(obj)) return;
  for (const k of Object.keys(obj)) {
    if (SECRET_KEYS.has(k.toLowerCase())) err(errors, prefix ? `${prefix}.${k}` : k, 'SECRET_NOT_ALLOWED');
  }
}
function validSsid(v) {
  return typeof v === 'string' && v.length > 0 && !hasControl(v)
    && Buffer.byteLength(v, 'utf8') <= 32;
}
function validTimestamp(v) {
  return typeof v === 'string' && Number.isFinite(Date.parse(v));
}

// ---- WiFi -----------------------------------------------------------------

function defaultWifiConfig() {
  return {
    schema: WIFI_SCHEMA,
    labOnly: true,
    operational: false,
    capability: UNKNOWN, // D5H/X28 radio capability unverified in lab
    enabled: UNKNOWN,
    ssid: null,
    hidden: UNKNOWN,
    band: UNKNOWN,
    channel: UNKNOWN, // or 'auto' | integer once configured
    channelWidthMhz: UNKNOWN,
    security: UNKNOWN,
    guest: { enabled: UNKNOWN, ssid: null, clientIsolation: UNKNOWN, bandwidthLimitMbps: null },
    bandSteering: { enabled: UNKNOWN, mode: UNKNOWN },
  };
}

function validateWifiConfig(input) {
  const errors = [];
  if (!isPlainObject(input)) return { ok: false, errors: [{ field: '$', code: 'INVALID_OBJECT' }], value: null };
  rejectSecrets(input, '', errors);
  if (input.schema !== undefined && input.schema !== WIFI_SCHEMA) err(errors, 'schema', 'UNSUPPORTED_SCHEMA');
  if (input.operational === true) err(errors, 'operational', 'UNVERIFIED_HARDWARE_NOT_OPERATIONAL');
  if (input.capability !== undefined && input.capability !== UNKNOWN) {
    err(errors, 'capability', 'UNVERIFIED_CAPABILITY');
  }
  const v = defaultWifiConfig();
  if (input.enabled !== undefined) {
    if (input.enabled === UNKNOWN || typeof input.enabled === 'boolean') v.enabled = input.enabled;
    else err(errors, 'enabled', 'INVALID_BOOLEAN');
  }
  if (input.ssid !== undefined && input.ssid !== null) {
    if (validSsid(input.ssid)) v.ssid = input.ssid; else err(errors, 'ssid', 'INVALID_SSID');
  }
  if (v.enabled === true && !v.ssid) err(errors, 'ssid', 'SSID_REQUIRED_WHEN_ENABLED');
  if (input.hidden !== undefined) {
    if (input.hidden === UNKNOWN || typeof input.hidden === 'boolean') v.hidden = input.hidden;
    else err(errors, 'hidden', 'INVALID_BOOLEAN');
  }
  if (input.band !== undefined) {
    if (input.band === UNKNOWN || WIFI_BANDS.includes(input.band)) v.band = input.band;
    else err(errors, 'band', 'INVALID_BAND');
  }
  if (input.channel !== undefined) {
    if (input.channel === UNKNOWN || input.channel === 'auto') v.channel = input.channel;
    else if (Number.isInteger(input.channel)) {
      v.channel = input.channel;
      const range = CHANNEL_RANGE_BY_BAND[v.band];
      if (range && (input.channel < range[0] || input.channel > range[1])) {
        err(errors, 'channel', 'CHANNEL_OUT_OF_RANGE_FOR_BAND');
      } else if (!range) err(errors, 'channel', 'CHANNEL_REQUIRES_KNOWN_BAND');
    } else err(errors, 'channel', 'INVALID_CHANNEL');
  }
  if (input.channelWidthMhz !== undefined) {
    if (input.channelWidthMhz === UNKNOWN) v.channelWidthMhz = UNKNOWN;
    else if (CHANNEL_WIDTHS_MHZ.includes(input.channelWidthMhz)) {
      v.channelWidthMhz = input.channelWidthMhz;
      const max = MAX_WIDTH_BY_BAND[v.band];
      if (max && input.channelWidthMhz > max) err(errors, 'channelWidthMhz', 'WIDTH_TOO_WIDE_FOR_BAND');
      else if (!max) err(errors, 'channelWidthMhz', 'WIDTH_REQUIRES_KNOWN_BAND');
    } else err(errors, 'channelWidthMhz', 'INVALID_CHANNEL_WIDTH');
  }
  if (input.security !== undefined) {
    if (input.security === UNKNOWN || SECURITY_MODES.includes(input.security)) v.security = input.security;
    else err(errors, 'security', 'INVALID_SECURITY_MODE');
  }
  if (input.guest !== undefined) {
    if (!isPlainObject(input.guest)) err(errors, 'guest', 'INVALID_OBJECT');
    else {
      rejectSecrets(input.guest, 'guest', errors);
      const g = input.guest;
      if (g.enabled !== undefined) {
        if (g.enabled === UNKNOWN || typeof g.enabled === 'boolean') v.guest.enabled = g.enabled;
        else err(errors, 'guest.enabled', 'INVALID_BOOLEAN');
      }
      if (g.ssid !== undefined && g.ssid !== null) {
        if (validSsid(g.ssid)) v.guest.ssid = g.ssid; else err(errors, 'guest.ssid', 'INVALID_SSID');
      }
      if (v.guest.enabled === true && !v.guest.ssid) err(errors, 'guest.ssid', 'SSID_REQUIRED_WHEN_ENABLED');
      if (v.guest.ssid && v.ssid && v.guest.ssid === v.ssid) err(errors, 'guest.ssid', 'GUEST_SSID_MUST_DIFFER');
      if (g.clientIsolation !== undefined) {
        if (g.clientIsolation === UNKNOWN || typeof g.clientIsolation === 'boolean') v.guest.clientIsolation = g.clientIsolation;
        else err(errors, 'guest.clientIsolation', 'INVALID_BOOLEAN');
      }
      if (g.bandwidthLimitMbps !== undefined && g.bandwidthLimitMbps !== null) {
        if (typeof g.bandwidthLimitMbps === 'number' && Number.isFinite(g.bandwidthLimitMbps)
          && g.bandwidthLimitMbps > 0 && g.bandwidthLimitMbps <= 10000) {
          v.guest.bandwidthLimitMbps = g.bandwidthLimitMbps;
        } else err(errors, 'guest.bandwidthLimitMbps', 'INVALID_BANDWIDTH_LIMIT');
      }
    }
  }
  if (input.bandSteering !== undefined) {
    if (!isPlainObject(input.bandSteering)) err(errors, 'bandSteering', 'INVALID_OBJECT');
    else {
      const b = input.bandSteering;
      if (b.enabled !== undefined) {
        if (b.enabled === UNKNOWN || typeof b.enabled === 'boolean') v.bandSteering.enabled = b.enabled;
        else err(errors, 'bandSteering.enabled', 'INVALID_BOOLEAN');
      }
      if (b.mode !== undefined) {
        if (b.mode === UNKNOWN || BAND_STEERING_MODES.includes(b.mode)) v.bandSteering.mode = b.mode;
        else err(errors, 'bandSteering.mode', 'INVALID_BAND_STEERING_MODE');
      }
      if (v.bandSteering.enabled === true && v.bandSteering.mode === 'off') {
        err(errors, 'bandSteering.mode', 'STEERING_ENABLED_BUT_MODE_OFF');
      }
    }
  }
  return { ok: errors.length === 0, errors, value: errors.length === 0 ? v : null };
}

function previewWifiConfig(input, current) {
  const next = validateWifiConfig(input);
  if (!next.ok) return { ok: false, labOnly: true, willApply: false, errors: next.errors, warnings: [] };
  const cur = current === undefined ? defaultWifiConfig() : validateWifiConfig(current);
  const warnings = ['CAPABILITY_UNKNOWN', 'LAB_ONLY_NO_APPLY'];
  if (next.value.security === 'open') warnings.push('OPEN_NETWORK_NO_ENCRYPTION');
  if (next.value.security === UNKNOWN) warnings.push('SECURITY_UNKNOWN');
  const changedFields = [];
  if (cur.ok) {
    for (const k of ['enabled', 'ssid', 'hidden', 'band', 'channel', 'channelWidthMhz', 'security']) {
      if (JSON.stringify(cur.value[k]) !== JSON.stringify(next.value[k])) changedFields.push(k);
    }
    if (JSON.stringify(cur.value.guest) !== JSON.stringify(next.value.guest)) changedFields.push('guest');
    if (JSON.stringify(cur.value.bandSteering) !== JSON.stringify(next.value.bandSteering)) changedFields.push('bandSteering');
  } else warnings.push('CURRENT_CONFIG_INVALID');
  return {
    ok: true, labOnly: true, willApply: false, operational: false,
    capability: UNKNOWN, config: next.value, changedFields, warnings,
  };
}

// ---- Cellular ---------------------------------------------------------------

function defaultCellularStatus() {
  return {
    schema: CELLULAR_SCHEMA,
    labOnly: true,
    operational: false,
    hardwareVerified: false,
    capability: UNKNOWN,
    mode: UNKNOWN, // '4G' | '5G-SA' | '5G-NSA' once reported by a real source
    rsrpDbm: null, rsrqDb: null, sinrDb: null, rssiDbm: null,
    band: UNKNOWN, operator: UNKNOWN, cellId: null,
    source: 'unknown', sampledAt: null,
    signalQuality: UNKNOWN,
  };
}

function validateCellularSample(input) {
  const errors = [];
  if (!isPlainObject(input)) return { ok: false, errors: [{ field: '$', code: 'INVALID_OBJECT' }], value: null };
  rejectSecrets(input, '', errors);
  if (input.schema !== undefined && input.schema !== CELLULAR_SCHEMA) err(errors, 'schema', 'UNSUPPORTED_SCHEMA');
  const v = defaultCellularStatus();
  if (input.hardwareVerified !== undefined) {
    if (typeof input.hardwareVerified === 'boolean') v.hardwareVerified = input.hardwareVerified;
    else err(errors, 'hardwareVerified', 'INVALID_BOOLEAN');
  }
  // Core invariant: unverified hardware is never operational, and this
  // lab module never marks anything operational at all.
  if (input.operational === true) err(errors, 'operational', 'UNVERIFIED_HARDWARE_NOT_OPERATIONAL');
  if (input.capability !== undefined && input.capability !== UNKNOWN) err(errors, 'capability', 'UNVERIFIED_CAPABILITY');
  if (input.mode !== undefined) {
    if (input.mode === UNKNOWN || CELLULAR_MODES.includes(input.mode)) v.mode = input.mode;
    else err(errors, 'mode', 'INVALID_CELLULAR_MODE');
  }
  for (const [field, [lo, hi]] of Object.entries(METRIC_RANGES)) {
    if (input[field] !== undefined && input[field] !== null) {
      if (typeof input[field] === 'number' && Number.isFinite(input[field])
        && input[field] >= lo && input[field] <= hi) v[field] = input[field];
      else err(errors, field, 'METRIC_OUT_OF_RANGE');
    }
  }
  if (input.band !== undefined) {
    // e.g. B3, B20, n78, n28; or UNKNOWN.
    if (input.band === UNKNOWN || (typeof input.band === 'string' && /^[Bn]\d{1,3}$/.test(input.band))) v.band = input.band;
    else err(errors, 'band', 'INVALID_CELLULAR_BAND');
  }
  if (input.operator !== undefined) {
    if (input.operator === UNKNOWN
      || (typeof input.operator === 'string' && input.operator.length >= 1
        && input.operator.length <= 64 && !hasControl(input.operator))) v.operator = input.operator;
    else err(errors, 'operator', 'INVALID_OPERATOR');
  }
  if (input.cellId !== undefined && input.cellId !== null) {
    if (typeof input.cellId === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(input.cellId)) v.cellId = input.cellId;
    else if (Number.isInteger(input.cellId) && input.cellId >= 0) v.cellId = String(input.cellId);
    else err(errors, 'cellId', 'INVALID_CELL_ID');
  }
  if (input.source !== undefined) {
    if (SAMPLE_SOURCES.includes(input.source)) v.source = input.source;
    else err(errors, 'source', 'INVALID_SOURCE');
  }
  if (input.sampledAt !== undefined && input.sampledAt !== null) {
    if (validTimestamp(input.sampledAt)) v.sampledAt = new Date(input.sampledAt).toISOString();
    else err(errors, 'sampledAt', 'INVALID_TIMESTAMP');
  }
  if (errors.length === 0) v.signalQuality = classifySignal(v);
  return { ok: errors.length === 0, errors, value: errors.length === 0 ? v : null };
}

// Quality label from RSRP (primary) degraded by very poor SINR. UNKNOWN
// when no RSRP; a synthetic sample still only describes that sample.
function classifySignal(sample) {
  if (!isPlainObject(sample) || typeof sample.rsrpDbm !== 'number' || !Number.isFinite(sample.rsrpDbm)) return UNKNOWN;
  let rank; // 3 excellent .. 0 poor
  if (sample.rsrpDbm >= -80) rank = 3;
  else if (sample.rsrpDbm >= -90) rank = 2;
  else if (sample.rsrpDbm >= -100) rank = 1;
  else rank = 0;
  if (typeof sample.sinrDb === 'number' && sample.sinrDb < 0 && rank > 0) rank -= 1;
  return ['poor', 'fair', 'good', 'excellent'][rank];
}

function previewCellularStatus(input) {
  const r = validateCellularSample(input === undefined ? {} : input);
  if (!r.ok) return { ok: false, labOnly: true, willApply: false, operational: false, errors: r.errors, warnings: [] };
  const warnings = ['CAPABILITY_UNKNOWN', 'LAB_ONLY_NO_MODEM_CONNECTION'];
  if (r.value.source === 'synthetic') warnings.push('SYNTHETIC_SAMPLE_NOT_REAL_SIGNAL');
  if (r.value.source === 'unknown') warnings.push('SOURCE_UNKNOWN');
  if (!r.value.hardwareVerified) warnings.push('HARDWARE_UNVERIFIED');
  return {
    ok: true, labOnly: true, willApply: false, operational: false,
    status: r.value, warnings,
  };
}

function createSignalHistory(options = {}) {
  const opts = isPlainObject(options) ? options : {};
  let capacity = opts.capacity === undefined ? SIGNAL_HISTORY_DEFAULT_CAPACITY : opts.capacity;
  if (!Number.isInteger(capacity) || capacity < 1) throw new TypeError('INVALID_CAPACITY');
  capacity = Math.min(capacity, SIGNAL_HISTORY_MAX_CAPACITY);
  const items = [];
  let dropped = 0;
  return {
    capacity,
    get size() { return items.length; },
    get dropped() { return dropped; },
    add(sample) {
      const r = validateCellularSample(sample);
      if (!r.ok) return { ok: false, errors: r.errors };
      items.push(r.value);
      while (items.length > capacity) { items.shift(); dropped += 1; }
      return { ok: true, size: items.length, dropped };
    },
    list(limit) {
      const n = limit === undefined ? items.length
        : Math.max(0, Math.min(Number.isInteger(limit) ? limit : 0, items.length));
      return items.slice(items.length - n).map((x) => ({ ...x }));
    },
    latest() { return items.length ? { ...items[items.length - 1] } : null; },
    clear() { items.length = 0; dropped = 0; },
    summary() {
      const stats = (field) => {
        const vals = items.map((x) => x[field]).filter((x) => typeof x === 'number');
        if (!vals.length) return null;
        return {
          count: vals.length,
          min: Math.min(...vals),
          max: Math.max(...vals),
          avg: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100,
        };
      };
      const bySource = { real: 0, synthetic: 0, unknown: 0 };
      const byMode = {};
      for (const x of items) {
        bySource[x.source] = (bySource[x.source] || 0) + 1;
        byMode[x.mode] = (byMode[x.mode] || 0) + 1;
      }
      return {
        labOnly: true, operational: false, capacity, size: items.length, dropped,
        bySource, byMode,
        rsrpDbm: stats('rsrpDbm'), rsrqDb: stats('rsrqDb'),
        sinrDb: stats('sinrDb'), rssiDbm: stats('rssiDbm'),
        latestQuality: items.length ? items[items.length - 1].signalQuality : UNKNOWN,
      };
    },
  };
}

module.exports = {
  UNKNOWN, WIFI_SCHEMA, CELLULAR_SCHEMA,
  SIGNAL_HISTORY_DEFAULT_CAPACITY, SIGNAL_HISTORY_MAX_CAPACITY,
  WIFI_BANDS, CHANNEL_WIDTHS_MHZ, MAX_WIDTH_BY_BAND, CHANNEL_RANGE_BY_BAND,
  SECURITY_MODES, BAND_STEERING_MODES, CELLULAR_MODES, SAMPLE_SOURCES,
  METRIC_RANGES,
  defaultWifiConfig, validateWifiConfig, previewWifiConfig,
  defaultCellularStatus, validateCellularSample, classifySignal,
  previewCellularStatus, createSignalHistory,
};
