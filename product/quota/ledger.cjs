// LAB_ONLY: persistent quota ledger with reboot-safe kernel counter delta reconciliation.
// Implements Backlog B9: raw kernel counters are NOT the source of truth; IPv6 counts
// equally with IPv4; soft-throttle triggers before hard cap; UTC-offset aware rollover.
'use strict';

const SCHEMA_VERSION = 1;
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);

function validateDeviceId(deviceId) {
  if (typeof deviceId !== 'string') throw new TypeError('INVALID_DEVICE_ID');
  const id = deviceId.trim();
  if (!id || FORBIDDEN_IDS.has(id)) throw new TypeError('INVALID_DEVICE_ID');
  return id;
}

function assertNonNegInt(n, name) {
  if (!Number.isSafeInteger(n) || n < 0) throw new TypeError(`INVALID_${name}`);
}

function periodKeys(nowMs, utcOffsetMinutes = 0) {
  if (!Number.isFinite(nowMs)) throw new TypeError('INVALID_TIME');
  if (!Number.isInteger(utcOffsetMinutes) || utcOffsetMinutes < -720 || utcOffsetMinutes > 840) {
    throw new RangeError('INVALID_UTC_OFFSET');
  }
  const shifted = new Date(nowMs + utcOffsetMinutes * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return { dayKey: `${y}-${m}-${d}`, monthKey: `${y}-${m}` };
}

function createLedger(nowMs = 0, utcOffsetMinutes = 0) {
  const { dayKey, monthKey } = periodKeys(nowMs, utcOffsetMinutes);
  return {
    schema: SCHEMA_VERSION,
    utcOffsetMinutes,
    dayKey,
    monthKey,
    devices: {},
    lastSeen: {},
    seenSampleIds: [], // per-device scoped "len:id:sampleId", capped
    bootIds: {},
    seenFields: {},
  };
}

function emptyUsage() {
  return { down4: 0, up4: 0, down6: 0, up6: 0 };
}

function emptyRecord() {
  return { day: emptyUsage(), month: emptyUsage() };
}

function cloneLedger(ledger) {
  return JSON.parse(JSON.stringify(ledger));
}

function rollover(ledger, nowMs) {
  const { dayKey, monthKey } = periodKeys(nowMs, ledger.utcOffsetMinutes);
  // Only advance monotonically so pre-NTP backward clock jumps never wipe usage history.
  if (monthKey > ledger.monthKey) {
    for (const rec of Object.values(ledger.devices)) {
      rec.day = emptyUsage();
      rec.month = emptyUsage();
    }
    ledger.dayKey = dayKey;
    ledger.monthKey = monthKey;
  } else if (monthKey === ledger.monthKey && dayKey > ledger.dayKey) {
    for (const rec of Object.values(ledger.devices)) {
      rec.day = emptyUsage();
    }
    ledger.dayKey = dayKey;
  }
}

// Reconcile one snapshot of raw kernel counters for a device.
// counters: { down4, up4, down6, up6 } (cumulative non-negative safe integers from kernel).
// If any counter decreased (reboot / table reload), treat the new value as post-reset delta
// so persisted usage is never lost or double-counted.
function recordSample(inputLedger, deviceId, counters, opts = {}) {
  const id = validateDeviceId(deviceId);
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const ledger = cloneLedger(inputLedger);
  // Tolerate ledgers serialized before dedupe/boot tracking existed.
  if (!Array.isArray(ledger.seenSampleIds)) ledger.seenSampleIds = [];
  if (!ledger.bootIds || typeof ledger.bootIds !== 'object') ledger.bootIds = {};
  if (!ledger.seenFields || typeof ledger.seenFields !== 'object') ledger.seenFields = {};
  // Duplicate delivery (retry/replay) must never double-count, reboot
  // flag included: same sampleId for the same device is a no-op.
  const sampleId = typeof opts.sampleId === 'string' && opts.sampleId && opts.sampleId.length <= 128
    ? opts.sampleId : null;
  const seenKey = sampleId ? `${id.length}:${id}:${sampleId}` : null;
  if (seenKey && ledger.seenSampleIds.includes(seenKey)) {
    const rec = Object.hasOwn(ledger.devices, id) ? ledger.devices[id] : emptyRecord();
    return { ledger, delta: emptyUsage(), record: rec, duplicate: true, counted: false };
  }
  rollover(ledger, nowMs);
  const bootId = typeof opts.bootId === 'string' && opts.bootId && opts.bootId.length <= 128
    ? opts.bootId : null;
  const bootChanged = Boolean(bootId && ledger.bootIds[id] && bootId !== ledger.bootIds[id]);
  const isReboot = opts.reboot === true || bootChanged;
  // countInitial defaults true (legacy direct callers count the first
  // snapshot); the bridge passes false so in-memory accounting matches the
  // persistent ledger baseline and a restart/mode-switch cannot recount
  // lifetime kernel counters already attributed elsewhere.
  const countInitial = opts.countInitial !== false;

  const rec = Object.hasOwn(ledger.devices, id) ? ledger.devices[id] : (ledger.devices[id] = emptyRecord());
  const prev = Object.hasOwn(ledger.lastSeen, id) ? ledger.lastSeen[id] : emptyUsage();
  const seen = new Set(Array.isArray(ledger.seenFields[id]) ? ledger.seenFields[id]
    : (Object.hasOwn(ledger.lastSeen, id) ? ['down4', 'up4', 'down6', 'up6'] : []));
  const nextSeen = {};
  const delta = {};

  for (const field of ['down4', 'up4', 'down6', 'up6']) {
    const present = Boolean(counters && Object.hasOwn(counters, field));
    const val = present ? counters[field] : prev[field];
    assertNonNegInt(val, field.toUpperCase());
    const firstSeen = present && !seen.has(field);
    const d = !present ? 0
      : (isReboot || val < prev[field]) ? val
      : firstSeen && !countInitial ? 0
      : (val - prev[field]);
    delta[field] = d;
    rec.day[field] += d;
    rec.month[field] += d;
    nextSeen[field] = val;
    if (present) seen.add(field);
  }
  ledger.lastSeen[id] = nextSeen;
  ledger.seenFields[id] = [...seen];
  if (bootId) ledger.bootIds[id] = bootId;
  if (seenKey) {
    ledger.seenSampleIds.push(seenKey);
    if (ledger.seenSampleIds.length > 4096) {
      ledger.seenSampleIds = ledger.seenSampleIds.slice(-4096);
    }
  }
  return { ledger, delta, record: rec, duplicate: false, counted: true, resetDetected: isReboot };
}

function summarizeDevice(ledger, deviceId) {
  const id = validateDeviceId(deviceId);
  const rec = (ledger.devices && Object.hasOwn(ledger.devices, id)) ? ledger.devices[id] : emptyRecord();
  const sum = (u) => ({
    downBytes: u.down4 + u.down6,
    upBytes: u.up4 + u.up6,
    ipv4Bytes: u.down4 + u.up4,
    ipv6Bytes: u.down6 + u.up6,
    totalBytes: u.down4 + u.up4 + u.down6 + u.up6,
  });
  return { day: sum(rec.day), month: sum(rec.month) };
}

// Compute enforcement state: 'ok' | 'soft_throttle' | 'quota_exceeded'.
function evaluateQuota(usedBytes, limitBytes, { softPct = 80, softThrottleKbit = 512 } = {}) {
  assertNonNegInt(usedBytes, 'USED_BYTES');
  assertNonNegInt(limitBytes, 'LIMIT_BYTES');
  if (!Number.isFinite(softPct) || softPct <= 0 || softPct >= 100) throw new RangeError('INVALID_SOFT_PCT');
  if (limitBytes === 0) {
    return { state: 'ok', usedBytes, limitBytes: 0, remainingBytes: null, pctUsed: 0, throttleKbit: null };
  }
  const remainingBytes = Math.max(0, limitBytes - usedBytes);
  const pctUsed = Math.min(100, (usedBytes / limitBytes) * 100);
  if (usedBytes >= limitBytes) {
    return { state: 'quota_exceeded', usedBytes, limitBytes, remainingBytes: 0, pctUsed: 100, throttleKbit: 0 };
  }
  if (pctUsed >= softPct) {
    return { state: 'soft_throttle', usedBytes, limitBytes, remainingBytes, pctUsed, throttleKbit: softThrottleKbit };
  }
  return { state: 'ok', usedBytes, limitBytes, remainingBytes, pctUsed, throttleKbit: null };
}

function serializeLedger(ledger) {
  return JSON.stringify(ledger);
}

function deserializeLedger(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || parsed.schema !== SCHEMA_VERSION) {
    throw new Error('INVALID_LEDGER');
  }
  if (!parsed.devices || typeof parsed.devices !== 'object' || Array.isArray(parsed.devices)) {
    throw new Error('INVALID_LEDGER');
  }
  if (!parsed.lastSeen || typeof parsed.lastSeen !== 'object' || Array.isArray(parsed.lastSeen)) {
    throw new Error('INVALID_LEDGER');
  }
  for (const key of Object.keys(parsed.devices).concat(Object.keys(parsed.lastSeen))) {
    if (FORBIDDEN_IDS.has(key)) throw new Error('INVALID_LEDGER');
  }
  return parsed;
}

module.exports = {
  SCHEMA_VERSION,
  periodKeys,
  createLedger,
  recordSample,
  summarizeDevice,
  evaluateQuota,
  serializeLedger,
  deserializeLedger,
};
