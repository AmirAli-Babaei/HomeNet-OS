// LAB_ONLY: pure traffic-quota model (daily/weekly/monthly, per device/group).
// No counters are read here; callers pass counter snapshots in. A missing
// counter is UNKNOWN — it is never treated as zero usage.
'use strict';

const PERIODS = Object.freeze(['daily', 'weekly', 'monthly']);
const DIRECTIONS = Object.freeze(['download', 'upload', 'combined']);
const ACTIONS = Object.freeze(['block', 'reduce', 'notify', 'alternative']);
const SCOPES = Object.freeze(['device', 'group']);
const BYTE_UNITS = Object.freeze({
  b: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12,
  kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3, tib: 1024 ** 4,
});
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
const err = (code, path, extra = {}) => ({ code, path, ...extra });

function toBytes(value, unit = 'B') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = BYTE_UNITS[String(unit).toLowerCase()];
  return factor === undefined ? null : Math.round(value * factor);
}
function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

// Canonical quota: { id, scope, targetId, period, direction, limitBytes,
// warningPercent, action, reduceToKbps, alternativeWanId,
// reset:{ time, timezone, dayOfWeek, dayOfMonth } }
function normalizeQuota(entry) {
  if (!isPlainObject(entry)) return null;
  let limitBytes = null;
  if (typeof entry.limitBytes === 'number') limitBytes = entry.limitBytes;
  else if (isPlainObject(entry.limit)) limitBytes = toBytes(entry.limit.value, entry.limit.unit ?? 'B');
  else if (typeof entry.limit === 'number') limitBytes = entry.limit;
  const reset = isPlainObject(entry.reset) ? entry.reset : {};
  return {
    id: entry.id ?? null,
    scope: entry.scope ?? null,
    targetId: entry.targetId ?? entry.deviceId ?? entry.groupId ?? null,
    period: entry.period ?? null,
    direction: entry.direction ?? 'combined',
    limitBytes,
    warningPercent: entry.warningPercent ?? 80,
    action: entry.action ?? 'notify',
    reduceToKbps: entry.reduceToKbps ?? null,
    alternativeWanId: entry.alternativeWanId ?? null,
    reset: {
      time: reset.time ?? '00:00',
      timezone: reset.timezone ?? entry.timezone ?? 'UTC',
      dayOfWeek: reset.dayOfWeek ?? 1, // Monday
      dayOfMonth: reset.dayOfMonth ?? 1,
    },
  };
}

function validateQuota(entry, path = 'quota', refs = null) {
  const errors = [];
  if (!isPlainObject(entry)) return { ok: false, errors: [err('INVALID_QUOTA', path)], normalized: null };
  const q = normalizeQuota(entry);
  if (typeof q.id !== 'string' || !q.id) errors.push(err('MISSING_ID', `${path}.id`));
  if (!SCOPES.includes(q.scope)) errors.push(err('INVALID_SCOPE', `${path}.scope`, { value: q.scope }));
  if (typeof q.targetId !== 'string' || !q.targetId) errors.push(err('MISSING_TARGET', `${path}.targetId`));
  else if (refs && SCOPES.includes(q.scope)) {
    const known = refs[`${q.scope}Ids`];
    if (known && !new Set(known).has(q.targetId)) {
      errors.push(err('UNKNOWN_REF', `${path}.targetId`, { scope: q.scope, id: q.targetId }));
    }
  }
  if (!PERIODS.includes(q.period)) errors.push(err('INVALID_PERIOD', `${path}.period`, { value: q.period }));
  if (!DIRECTIONS.includes(q.direction)) errors.push(err('INVALID_DIRECTION', `${path}.direction`, { value: q.direction }));
  if (isPlainObject(entry.limit) && BYTE_UNITS[String(entry.limit.unit ?? 'B').toLowerCase()] === undefined) {
    errors.push(err('INVALID_UNIT', `${path}.limit.unit`, { unit: entry.limit.unit }));
  }
  if (!Number.isInteger(q.limitBytes) || q.limitBytes <= 0 || q.limitBytes > Number.MAX_SAFE_INTEGER) {
    errors.push(err('INVALID_LIMIT_BYTES', `${path}.limitBytes`, { value: q.limitBytes }));
  }
  if (typeof q.warningPercent !== 'number' || !Number.isFinite(q.warningPercent)
    || q.warningPercent <= 0 || q.warningPercent > 100) {
    errors.push(err('INVALID_WARNING_PERCENT', `${path}.warningPercent`, { value: q.warningPercent }));
  }
  if (!ACTIONS.includes(q.action)) errors.push(err('INVALID_ACTION', `${path}.action`, { value: q.action }));
  if (q.action === 'reduce' && (!Number.isFinite(q.reduceToKbps) || q.reduceToKbps <= 0)) {
    errors.push(err('MISSING_REDUCE_RATE', `${path}.reduceToKbps`));
  }
  if (q.action === 'alternative') {
    if (typeof q.alternativeWanId !== 'string' || !q.alternativeWanId) {
      errors.push(err('MISSING_ALTERNATIVE_WAN', `${path}.alternativeWanId`));
    } else if (refs?.wanIds && !new Set(refs.wanIds).has(q.alternativeWanId)) {
      errors.push(err('UNKNOWN_REF', `${path}.alternativeWanId`, { scope: 'wan', id: q.alternativeWanId }));
    }
  }
  if (!TIME_RE.test(q.reset.time)) errors.push(err('INVALID_RESET_TIME', `${path}.reset.time`, { value: q.reset.time }));
  if (!isValidTimezone(q.reset.timezone)) errors.push(err('INVALID_TIMEZONE', `${path}.reset.timezone`, { value: q.reset.timezone }));
  if (q.period === 'weekly' && (!Number.isInteger(q.reset.dayOfWeek) || q.reset.dayOfWeek < 0 || q.reset.dayOfWeek > 6)) {
    errors.push(err('INVALID_RESET_DAY_OF_WEEK', `${path}.reset.dayOfWeek`, { value: q.reset.dayOfWeek }));
  }
  if (q.period === 'monthly' && (!Number.isInteger(q.reset.dayOfMonth) || q.reset.dayOfMonth < 1 || q.reset.dayOfMonth > 31)) {
    errors.push(err('INVALID_RESET_DAY_OF_MONTH', `${path}.reset.dayOfMonth`, { value: q.reset.dayOfMonth }));
  }
  return { ok: errors.length === 0, errors, normalized: q };
}

// quotas: array of entries. refs optional {deviceIds, groupIds, wanIds}.
function validateQuotaConfig(quotas, refs = null) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(quotas)) return { ok: false, errors: [err('INVALID_QUOTAS', 'quotas')], warnings, normalized: [] };
  const normalized = [];
  const ids = new Set();
  const tuples = new Set();
  quotas.forEach((entry, i) => {
    const v = validateQuota(entry, `quotas[${i}]`, refs);
    errors.push(...v.errors);
    if (!v.normalized) return;
    const q = v.normalized;
    if (q.id) {
      if (ids.has(q.id)) errors.push(err('DUPLICATE_QUOTA_ID', `quotas[${i}].id`, { id: q.id }));
      ids.add(q.id);
    }
    const tuple = `${q.scope}:${q.targetId}:${q.period}:${q.direction}`;
    if (tuples.has(tuple)) errors.push(err('DUPLICATE_QUOTA', `quotas[${i}]`, { tuple }));
    tuples.add(tuple);
    normalized.push(q);
  });
  return { ok: errors.length === 0, errors, warnings, normalized };
}

// --- Timezone-aware period windows (Intl only, no dependencies) ---
function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}
// Convert a wall-clock time in `timeZone` to a UTC Date (iterative offset fix;
// correct across DST except inside the skipped/repeated hour itself).
function zonedTimeToUtc({ year, month, day, hour = 0, minute = 0 }, timeZone) {
  let guess = Date.UTC(year, month - 1, day, hour, minute);
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = asUtc - Math.floor(guess / 1000) * 1000;
    const next = Date.UTC(year, month - 1, day, hour, minute) - offset;
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function addLocalDays({ year, month, day }, n) {
  const d = new Date(Date.UTC(year, month - 1, day + n));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}
function addLocalMonths({ year, month }, n, dayOfMonth) {
  const total = year * 12 + (month - 1) + n;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return { year: y, month: m, day: Math.min(dayOfMonth, daysInMonth(y, m)) };
}

function periodWindow(quota, now = new Date()) {
  const v = validateQuota(quota);
  if (!v.ok) return { ok: false, error: v.errors[0].code, errors: v.errors };
  const q = v.normalized;
  const nowDate = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(nowDate.getTime())) return { ok: false, error: 'INVALID_NOW' };
  const tz = q.reset.timezone;
  const [hour, minute] = q.reset.time.split(':').map(Number);
  const local = localParts(nowDate, tz);
  let startLocal;
  let endLocal;
  if (q.period === 'daily') {
    startLocal = { year: local.year, month: local.month, day: local.day };
    if (zonedTimeToUtc({ ...startLocal, hour, minute }, tz) > nowDate) startLocal = addLocalDays(startLocal, -1);
    endLocal = addLocalDays(startLocal, 1);
  } else if (q.period === 'weekly') {
    const dow = new Date(Date.UTC(local.year, local.month - 1, local.day)).getUTCDay();
    const back = (dow - q.reset.dayOfWeek + 7) % 7;
    startLocal = addLocalDays(local, -back);
    if (zonedTimeToUtc({ ...startLocal, hour, minute }, tz) > nowDate) startLocal = addLocalDays(startLocal, -7);
    endLocal = addLocalDays(startLocal, 7);
  } else { // monthly; dayOfMonth clamps to short months (31 -> Feb 28/29)
    startLocal = { year: local.year, month: local.month, day: Math.min(q.reset.dayOfMonth, daysInMonth(local.year, local.month)) };
    if (zonedTimeToUtc({ ...startLocal, hour, minute }, tz) > nowDate) {
      startLocal = addLocalMonths(local, -1, q.reset.dayOfMonth);
    }
    endLocal = addLocalMonths(startLocal, 1, q.reset.dayOfMonth);
  }
  const start = zonedTimeToUtc({ ...startLocal, hour, minute }, tz);
  const end = zonedTimeToUtc({ ...endLocal, hour, minute }, tz);
  return {
    ok: true, period: q.period, timezone: tz,
    start: start.toISOString(), end: end.toISOString(), nextReset: end.toISOString(),
  };
}
const nextReset = (quota, now) => {
  const w = periodWindow(quota, now);
  return w.ok ? w.nextReset : null;
};

function usageBytes(direction, counter) {
  if (!isPlainObject(counter)) return null;
  const need = direction === 'download' ? ['downloadBytes']
    : direction === 'upload' ? ['uploadBytes'] : ['downloadBytes', 'uploadBytes'];
  let total = 0;
  for (const k of need) {
    const v = counter[k];
    if (v === undefined || v === null) return null; // missing != 0
    if (!Number.isInteger(v) || v < 0 || v > Number.MAX_SAFE_INTEGER) return undefined; // invalid
    total += v;
    if (total > Number.MAX_SAFE_INTEGER) return undefined; // overflow
  }
  return total;
}

// counter: { downloadBytes, uploadBytes, periodStart? } | null
function evaluateQuota(quota, counter, now = new Date()) {
  const v = validateQuota(quota);
  if (!v.ok) return { ok: false, error: v.errors[0].code, errors: v.errors };
  const q = v.normalized;
  const window = periodWindow(q, now);
  if (!window.ok) return window;
  const base = {
    ok: true, quotaId: q.id, scope: q.scope, targetId: q.targetId,
    period: q.period, direction: q.direction, limitBytes: q.limitBytes,
    window: { start: window.start, end: window.end }, nextReset: window.nextReset,
  };
  const unknown = (reason) => ({
    ...base, status: 'unknown', reason, usedBytes: null,
    remainingBytes: null, overByBytes: null, usagePercent: null, action: null,
  });
  if (counter === null || counter === undefined) return unknown('MISSING_COUNTER');
  if (!isPlainObject(counter)) return { ok: false, error: 'INVALID_COUNTER' };
  if (counter.periodStart !== undefined && counter.periodStart !== null) {
    const ps = new Date(counter.periodStart);
    if (Number.isNaN(ps.getTime())) return { ok: false, error: 'INVALID_COUNTER_PERIOD_START' };
    if (ps < new Date(window.start)) return { ...unknown('STALE_COUNTER'), resetDue: true };
    if (ps > new Date(now instanceof Date ? now : new Date(now))) return { ok: false, error: 'COUNTER_FROM_FUTURE' };
  }
  const used = usageBytes(q.direction, counter);
  if (used === null) return unknown('MISSING_COUNTER_FIELD');
  if (used === undefined) return { ok: false, error: 'INVALID_COUNTER_VALUE' };
  const remainingBytes = Math.max(0, q.limitBytes - used);
  const overByBytes = Math.max(0, used - q.limitBytes);
  const usagePercent = Math.round((used / q.limitBytes) * 10000) / 100;
  const status = used >= q.limitBytes ? 'exceeded'
    : usagePercent >= q.warningPercent ? 'warning' : 'ok';
  return {
    ...base, status, usedBytes: used, remainingBytes, overByBytes, usagePercent,
    action: status === 'exceeded'
      ? { type: q.action, reduceToKbps: q.action === 'reduce' ? q.reduceToKbps : null, alternativeWanId: q.action === 'alternative' ? q.alternativeWanId : null }
      : null,
  };
}

const remainingBytes = (quota, counter, now) => evaluateQuota(quota, counter, now).remainingBytes ?? null;

module.exports = {
  PERIODS, DIRECTIONS, ACTIONS, SCOPES, BYTE_UNITS,
  toBytes, isValidTimezone, normalizeQuota, validateQuota, validateQuotaConfig,
  periodWindow, nextReset, evaluateQuota, remainingBytes,
};
