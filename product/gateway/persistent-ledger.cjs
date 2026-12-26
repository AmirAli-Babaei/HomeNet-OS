// LAB_ONLY: persistent per-device traffic accounting ledger (HN-N3).
// Replaces the in-memory ledger core-host.cjs currently reports as
// "resetsOnRestart": usage, last-seen kernel counters and daily/monthly
// buckets survive process restart in one JSON file on disk.
//
// Counter model (same shape as product/quota/ledger.cjs recordTraffic):
//   counters = { down4, up4, down6, up6 }  cumulative kernel byte counters.
// Only the DELTA against the persisted last-seen counter is ever added, so
// re-recording the same snapshot (retry, restart, replay) adds exactly 0 --
// no double counting. The first snapshot seen for a field is a BASELINE
// (delta 0, wan-integration applyCounterSample semantics) unless the caller
// passes countInitial:true, because a counter first observed mid-life holds
// traffic from before accounting started, possibly from another day/month.
//
// Counter reset detection, per field:
//   * value < lastSeen            -> reset (reboot / table reload): the new
//                                    value itself is the post-reset delta.
//   * reboot:true or bootId change-> every field is post-reset: delta=value.
//   * counterBits:32 and lastSeen in the top half of the 32-bit range and
//     value < lastSeen            -> wrap: delta = (2^32-lastSeen)+value.
// A missing field is UNKNOWN, never zero: it keeps its last-seen value and
// contributes no delta (quota.cjs rule). Out-of-order samples (nowMs before
// the device's last sample) and duplicate sampleIds are rejected uncounted.
//
// Buckets: daily "YYYY-MM-DD" and monthly "YYYY-MM" keys in Asia/Tehran by
// default (Intl, so historical/future offset rules apply, not a fixed
// +03:30). Retention is bounded: daily buckets older than retentionDays and
// monthly buckets older than retentionMonths (relative to the newest sample
// / load time) are pruned; device count and remembered sampleIds are capped.
//
// Durability: every accepted record is persisted synchronously before it is
// reported (autosave; disable only for batching + explicit save()).
//   write <file>.tmp-<pid>-<seq>-<rand> -> fsync -> rename current file to
//   <file>.bak (previous good generation) -> rename tmp over <file> ->
//   fsync directory. A crash therefore leaves either the old main, the new
//   main, or main missing with .bak present -- never a torn main.
// Load: valid main wins; corrupt/missing main recovers from .bak and repairs
// main from it (without rotating the corrupt file over the good .bak); both
// corrupt starts empty but flagged degraded -- usage is never silently
// presented as a healthy zero. If persisting a record fails, the in-memory
// change is rolled back, so memory and disk never diverge and a retry
// cannot double-count.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_VERSION = 1;
const FIELDS = Object.freeze(['down4', 'up4', 'down6', 'up6']);
const ALIASES = Object.freeze({
  down4: ['down4', 'download4'], up4: ['up4', 'upload4'],
  down6: ['down6', 'download6'], up6: ['up6', 'upload6'],
});
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const DEFAULT_TIMEZONE = 'Asia/Tehran';
const DEFAULT_RETENTION_DAYS = 90;
const DEFAULT_RETENTION_MONTHS = 13;
const DEFAULT_MAX_DEVICES = 256;
const DEFAULT_MAX_SEEN_SAMPLE_IDS = 1024;
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_RE = /^\d{4}-\d{2}$/;

const isPlainObject = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const emptyUsage = () => ({ down4: 0, up4: 0, down6: 0, up6: 0 });
const clone = (v) => JSON.parse(JSON.stringify(v));

function validDeviceId(deviceId) {
  if (typeof deviceId !== 'string') return null;
  const id = deviceId.trim();
  if (!id || id.length > 64 || FORBIDDEN_IDS.has(id) || /[\u0000-\u001f\u007f]/.test(id)) return null;
  return id;
}

function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

/** bucketKeys(nowMs, timezone) -> { dayKey:'YYYY-MM-DD', monthKey:'YYYY-MM' } in that zone. */
function bucketKeys(nowMs, timezone = DEFAULT_TIMEZONE) {
  if (!Number.isFinite(nowMs)) throw new TypeError('INVALID_TIME');
  if (!isValidTimezone(timezone)) throw new TypeError('INVALID_TIMEZONE');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const get = (t) => parts.find((p) => p.type === t).value;
  const year = get('year').padStart(4, '0');
  return { dayKey: `${year}-${get('month')}-${get('day')}`, monthKey: `${year}-${get('month')}` };
}

// Shift a day/month key by n units (pure calendar math on the key itself).
function shiftDayKey(dayKey, n) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  const p = (v) => String(v).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
}
function shiftMonthKey(monthKey, n) {
  const [y, m] = monthKey.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/**
 * counterDelta(prev, curr, {reset, counterBits}) -> {delta, event|null}
 * prev === null means "never observed": baseline (delta 0) unless reset
 * semantics say the value is all post-reset traffic.
 */
function counterDelta(prev, curr, { reset = false, counterBits = null } = {}) {
  if (reset) return { delta: curr, event: prev === null ? 'BASELINE' : 'COUNTER_RESET' };
  if (prev === null) return { delta: 0, event: 'BASELINE' };
  if (curr >= prev) return { delta: curr - prev, event: null };
  if (counterBits === 32 && prev > 2 ** 31) {
    return { delta: (2 ** 32 - prev) + curr, event: 'COUNTER_WRAP' };
  }
  return { delta: curr, event: 'COUNTER_RESET' }; // went backwards: restarted near 0
}

function expandUsage(u) {
  const base = { down4: u.down4, up4: u.up4, down6: u.down6, up6: u.up6 };
  return {
    ...base,
    downBytes: base.down4 + base.down6,
    upBytes: base.up4 + base.up6,
    ipv4Bytes: base.down4 + base.up4,
    ipv6Bytes: base.down6 + base.up6,
    totalBytes: base.down4 + base.up4 + base.down6 + base.up6,
  };
}

/** Pure quota status for a used/limit pair. limit 0/null = no quota. */
function evaluateQuota(usedBytes, limitBytes, { warningPercent = 80 } = {}) {
  if (!isCount(usedBytes)) return { status: 'unknown', reason: 'INVALID_USED_BYTES', usedBytes: null, limitBytes: limitBytes ?? null, remainingBytes: null, usagePercent: null };
  if (limitBytes === null || limitBytes === undefined || limitBytes === 0) {
    return { status: 'ok', reason: 'NO_QUOTA', usedBytes, limitBytes: limitBytes ?? null, remainingBytes: null, usagePercent: null };
  }
  if (!isCount(limitBytes) || limitBytes <= 0
    || typeof warningPercent !== 'number' || !(warningPercent > 0) || warningPercent > 100) {
    return { status: 'unknown', reason: 'INVALID_QUOTA', usedBytes, limitBytes, remainingBytes: null, usagePercent: null };
  }
  const usagePercent = Math.round((usedBytes / limitBytes) * 10000) / 100;
  const status = usedBytes >= limitBytes ? 'exceeded'
    : usagePercent >= warningPercent ? 'warning' : 'ok';
  return {
    status, usedBytes, limitBytes,
    remainingBytes: Math.max(0, limitBytes - usedBytes),
    overByBytes: Math.max(0, usedBytes - limitBytes),
    usagePercent, warningPercent,
  };
}

// --- persisted state shape + validation -----------------------------------
// { schema:1, timezone, seq, createdAtMs, updatedAtMs, seenSampleIds:[],
//   devices: { id: { lastCounters:{down4|null,...}, lastSeenAtMs, bootId,
//     resets, samples, total:usage, daily:{dayKey:usage},
//     monthly:{monthKey:usage} } } }
function createEmptyState(timezone = DEFAULT_TIMEZONE, nowMs = 0) {
  return {
    schema: SCHEMA_VERSION, timezone, seq: 0,
    createdAtMs: nowMs, updatedAtMs: nowMs, seenSampleIds: [], devices: {},
  };
}

function validUsage(u) {
  return isPlainObject(u) && FIELDS.every((f) => isCount(u[f]))
    && Object.keys(u).every((k) => FIELDS.includes(k));
}

/** validateState(raw) -> {ok, errors:[code...], value|null}. Strict: any
 *  tampered/corrupt field invalidates the whole file (caller falls to .bak)
 *  rather than silently zeroing part of the accounting. */
function validateState(raw) {
  const errors = [];
  let doc = raw;
  if (typeof raw === 'string') {
    try { doc = JSON.parse(raw); } catch { return { ok: false, errors: ['INVALID_JSON'], value: null }; }
  }
  if (!isPlainObject(doc)) return { ok: false, errors: ['INVALID_STATE'], value: null };
  if (doc.schema !== SCHEMA_VERSION) errors.push('UNSUPPORTED_SCHEMA');
  if (!isValidTimezone(doc.timezone)) errors.push('INVALID_TIMEZONE');
  if (!isCount(doc.seq) || !isCount(doc.createdAtMs) || !isCount(doc.updatedAtMs)) errors.push('INVALID_METADATA');
  if (!Array.isArray(doc.seenSampleIds)
    || doc.seenSampleIds.some((s) => typeof s !== 'string' || !s || s.length > 256)) {
    errors.push('INVALID_SEEN_SAMPLE_IDS');
  }
  if (!isPlainObject(doc.devices)) {
    errors.push('INVALID_DEVICES');
  } else {
    for (const [id, dev] of Object.entries(doc.devices)) {
      if (!validDeviceId(id) || !isPlainObject(dev)) { errors.push(`INVALID_DEVICE:${id}`); continue; }
      if (!isPlainObject(dev.lastCounters)
        || !FIELDS.every((f) => dev.lastCounters[f] === null || isCount(dev.lastCounters[f]))) {
        errors.push(`INVALID_LAST_COUNTERS:${id}`);
      }
      if (!(dev.lastSeenAtMs === null || isCount(dev.lastSeenAtMs))) errors.push(`INVALID_LAST_SEEN:${id}`);
      if (!(dev.bootId === null || (typeof dev.bootId === 'string' && dev.bootId.length <= 128))) errors.push(`INVALID_BOOT_ID:${id}`);
      if (!isCount(dev.resets) || !isCount(dev.samples)) errors.push(`INVALID_COUNTERS_META:${id}`);
      if (!validUsage(dev.total)) errors.push(`INVALID_TOTAL:${id}`);
      for (const [kind, re] of [['daily', DAY_KEY_RE], ['monthly', MONTH_KEY_RE]]) {
        if (!isPlainObject(dev[kind])) { errors.push(`INVALID_${kind.toUpperCase()}:${id}`); continue; }
        for (const [key, u] of Object.entries(dev[kind])) {
          if (!re.test(key) || !validUsage(u)) errors.push(`INVALID_BUCKET:${id}:${kind}:${key}`);
        }
      }
    }
  }
  return errors.length ? { ok: false, errors, value: null } : { ok: true, errors: [], value: doc };
}

// --- the ledger -------------------------------------------------------------
/**
 * createPersistentLedger({ filePath, timezone='Asia/Tehran',
 *   retentionDays=90, retentionMonths=13, maxDevices=256,
 *   maxSeenSampleIds=1024, autosave=true, countInitial=false, now })
 * Loads (or recovers) immediately; inspect .loadInfo / .degraded.
 */
function createPersistentLedger(options = {}) {
  const filePath = options.filePath ?? options.path
    ?? (options.dir ? path.join(options.dir, 'persistent-ledger.json') : null);
  if (typeof filePath !== 'string' || !filePath) throw new TypeError('FILE_PATH_REQUIRED');
  const timezone = options.timezone ?? DEFAULT_TIMEZONE;
  if (!isValidTimezone(timezone)) throw new TypeError('INVALID_TIMEZONE');
  const retentionDays = options.retentionDays ?? DEFAULT_RETENTION_DAYS;
  const retentionMonths = options.retentionMonths ?? DEFAULT_RETENTION_MONTHS;
  const maxDevices = options.maxDevices ?? DEFAULT_MAX_DEVICES;
  const maxSeenSampleIds = options.maxSeenSampleIds ?? DEFAULT_MAX_SEEN_SAMPLE_IDS;
  for (const [name, v] of [['retentionDays', retentionDays], ['retentionMonths', retentionMonths],
    ['maxDevices', maxDevices], ['maxSeenSampleIds', maxSeenSampleIds]]) {
    if (!Number.isSafeInteger(v) || v < 1) throw new TypeError(`INVALID_${name.toUpperCase()}`);
  }
  const autosave = options.autosave !== false;
  const defaultCountInitial = options.countInitial === true;
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();
  const bakPath = `${filePath}.bak`;

  let state = createEmptyState(timezone, nowFn());
  let loadInfo = { source: 'empty', degraded: false, errors: [] };
  let mainKnownCorrupt = false;

  const resolveNow = (opts = {}) => {
    const n = opts.nowMs ?? opts.now ?? nowFn();
    const ms = n instanceof Date ? n.getTime() : (typeof n === 'string' ? Date.parse(n) : n);
    return Number.isFinite(ms) && ms >= 0 ? Math.floor(ms) : null;
  };

  function readCandidate(p) {
    let text;
    try {
      const st = fs.statSync(p);
      if (st.size > MAX_FILE_BYTES) return { status: 'corrupt', errors: ['FILE_TOO_LARGE'] };
      text = fs.readFileSync(p, 'utf8');
    } catch (e) {
      return e && e.code === 'ENOENT' ? { status: 'missing' } : { status: 'corrupt', errors: [`READ_FAILED:${e.code ?? 'UNKNOWN'}`] };
    }
    const v = validateState(text);
    return v.ok ? { status: 'ok', value: v.value } : { status: 'corrupt', errors: v.errors };
  }

  function prune(nowMs) {
    const { dayKey, monthKey } = bucketKeys(nowMs, timezone);
    const minDay = shiftDayKey(dayKey, -(retentionDays - 1));
    const minMonth = shiftMonthKey(monthKey, -(retentionMonths - 1));
    let pruned = 0;
    for (const dev of Object.values(state.devices)) {
      for (const k of Object.keys(dev.daily)) if (k < minDay) { delete dev.daily[k]; pruned++; }
      for (const k of Object.keys(dev.monthly)) if (k < minMonth) { delete dev.monthly[k]; pruned++; }
    }
    return pruned;
  }

  function fsyncDir(dir) {
    try {
      const fd = fs.openSync(dir, 'r');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    } catch { /* some filesystems/platforms cannot fsync dirs; rename still atomic */ }
  }

  // Atomic commit of `state`. rotateBak=false when main is known-corrupt so
  // the good .bak is never overwritten by garbage.
  function persist({ rotateBak = !mainKnownCorrupt, keepDegraded = false } = {}) {
    const dir = path.dirname(path.resolve(filePath));
    fs.mkdirSync(dir, { recursive: true });
    const text = `${JSON.stringify(state, null, 2)}\n`;
    const tmp = `${filePath}.tmp-${process.pid}-${state.seq}-${crypto.randomBytes(4).toString('hex')}`;
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    try {
      if (rotateBak && fs.existsSync(filePath)) fs.renameSync(filePath, bakPath);
      fs.renameSync(tmp, filePath);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch { /* already moved/gone */ }
      throw e;
    }
    fsyncDir(dir);
    mainKnownCorrupt = false;
    // First-ever commit has no previous generation: mirror it to .bak so a
    // later corrupt main still recovers instead of starting from zero.
    if (!fs.existsSync(bakPath)) {
      const bakTmp = `${bakPath}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
      fs.copyFileSync(filePath, bakTmp);
      fs.renameSync(bakTmp, bakPath);
      fsyncDir(dir);
    }
    if (!keepDegraded && loadInfo.degraded && readCandidate(bakPath).status === 'ok') {
      loadInfo = { ...loadInfo, degraded: false, recovered: true };
    }
    return { ok: true, seq: state.seq, bytes: Buffer.byteLength(text), filePath, bakPath };
  }

  function load() {
    const main = readCandidate(filePath);
    if (main.status === 'ok') {
      state = main.value;
      mainKnownCorrupt = false;
      loadInfo = { source: 'main', degraded: false, errors: [] };
    } else {
      const bak = readCandidate(bakPath);
      if (bak.status === 'ok') {
        state = bak.value;
        mainKnownCorrupt = main.status === 'corrupt';
        loadInfo = {
          source: 'bak', degraded: true,
          errors: main.status === 'corrupt' ? main.errors : ['MAIN_MISSING'],
          recoveredSeq: state.seq,
        };
        // Repair main from the recovered generation; never rotate the
        // corrupt/missing main over the good .bak. Repair failure is not
        // fatal: in-memory state is good and the next save rewrites main.
        try { persist({ rotateBak: false, keepDegraded: true }); loadInfo.repairedMain = true; }
        catch { loadInfo.repairedMain = false; }
      } else if (main.status === 'missing' && bak.status === 'missing') {
        state = createEmptyState(timezone, nowFn());
        mainKnownCorrupt = false;
        loadInfo = { source: 'empty', degraded: false, errors: [] };
      } else {
        state = createEmptyState(timezone, nowFn());
        mainKnownCorrupt = main.status === 'corrupt';
        loadInfo = {
          source: 'corrupt-empty', degraded: true,
          errors: [...(main.errors ?? []), ...(bak.errors ?? [])],
        };
      }
    }
    // A state file written under another zone keeps its buckets; new samples
    // bucket in the configured zone. Surface the mismatch, don't rewrite.
    if (state.timezone !== timezone) loadInfo.timezoneMismatch = state.timezone;
    return { ok: !loadInfo.degraded, ...clone(loadInfo), seq: state.seq, devices: Object.keys(state.devices).length };
  }

  function summarize(deviceId, opts = {}) {
    const id = validDeviceId(deviceId);
    if (!id) return { ok: false, code: 'INVALID_DEVICE_ID', deviceId: deviceId ?? null };
    const nowMs = resolveNow(opts);
    if (nowMs === null) return { ok: false, code: 'INVALID_TIME', deviceId: id };
    const { dayKey, monthKey } = bucketKeys(nowMs, timezone);
    const dev = Object.hasOwn(state.devices, id) ? state.devices[id] : null;
    const day = expandUsage(dev?.daily[dayKey] ?? emptyUsage());
    const month = expandUsage(dev?.monthly[monthKey] ?? emptyUsage());
    return {
      ok: true, deviceId: id, known: dev !== null, timezone,
      dayKey, monthKey,
      day, month, // compat shape with quota/ledger summarizeDevice
      daily: { key: dayKey, ...day },
      monthly: { key: monthKey, ...month },
      total: expandUsage(dev?.total ?? emptyUsage()),
      lastCounters: dev ? { ...dev.lastCounters } : { down4: null, up4: null, down6: null, up6: null },
      lastSeenAtMs: dev?.lastSeenAtMs ?? null,
      bootId: dev?.bootId ?? null,
      resets: dev?.resets ?? 0,
      samples: dev?.samples ?? 0,
      degraded: loadInfo.degraded,
    };
  }

  /**
   * record(deviceId, counters, {nowMs, reboot, bootId, sampleId,
   *   countInitial, counterBits}) -> {ok, counted, delta, resetDetected,
   *   events, summary} ; rejection: {ok:false, code, counted:false}.
   */
  function record(deviceId, counters, opts = {}) {
    const id = validDeviceId(deviceId);
    if (!id) return { ok: false, code: 'INVALID_DEVICE_ID', counted: false };
    if (!isPlainObject(counters)) return { ok: false, code: 'INVALID_COUNTERS', counted: false };
    const nowMs = resolveNow(opts);
    if (nowMs === null) return { ok: false, code: 'INVALID_TIME', counted: false };
    const sampleId = opts.sampleId ?? opts.id ?? null;
    if (sampleId !== null && (typeof sampleId !== 'string' || !sampleId || sampleId.length > 128)) {
      return { ok: false, code: 'INVALID_SAMPLE_ID', counted: false };
    }
    const seenKey = sampleId ? `${id.length}:${id}:${sampleId}` : null; // scoped per device
    if (seenKey && state.seenSampleIds.includes(seenKey)) {
      return { ok: true, code: 'DUPLICATE_SAMPLE', counted: false, duplicate: true, delta: emptyUsage(), events: ['DUPLICATE_SAMPLE'], summary: summarize(id, { nowMs }) };
    }
    const incoming = {};
    let anyField = false;
    for (const f of FIELDS) {
      const key = ALIASES[f].find((k) => Object.hasOwn(counters, k) && counters[k] !== undefined && counters[k] !== null);
      if (key === undefined) { incoming[f] = null; continue; }
      if (!isCount(counters[key])) return { ok: false, code: `INVALID_COUNTER:${f}`, counted: false };
      incoming[f] = counters[key];
      anyField = true;
    }
    if (!anyField) return { ok: false, code: 'INVALID_COUNTERS', counted: false };

    const existing = Object.hasOwn(state.devices, id) ? state.devices[id] : null;
    if (!existing && Object.keys(state.devices).length >= maxDevices) {
      return { ok: false, code: 'DEVICE_LIMIT', counted: false, maxDevices };
    }
    if (existing && existing.lastSeenAtMs !== null && nowMs < existing.lastSeenAtMs) {
      return { ok: false, code: 'OUT_OF_ORDER_SAMPLE', counted: false, lastSeenAtMs: existing.lastSeenAtMs };
    }

    const bootId = typeof opts.bootId === 'string' && opts.bootId.length <= 128 ? opts.bootId : null;
    const bootChanged = Boolean(bootId && existing?.bootId && bootId !== existing.bootId);
    const forcedReset = opts.reboot === true || bootChanged;
    const countInitial = opts.countInitial ?? defaultCountInitial;

    // Snapshot for rollback if persisting fails (memory must match disk).
    const snapshot = clone(state);
    const dev = existing ?? {
      lastCounters: { down4: null, up4: null, down6: null, up6: null },
      lastSeenAtMs: null, bootId: null, resets: 0, samples: 0,
      total: emptyUsage(), daily: {}, monthly: {},
    };
    if (!existing) state.devices[id] = dev;

    const { dayKey, monthKey } = bucketKeys(nowMs, timezone);
    const dayBucket = dev.daily[dayKey] ?? (dev.daily[dayKey] = emptyUsage());
    const monthBucket = dev.monthly[monthKey] ?? (dev.monthly[monthKey] = emptyUsage());
    const delta = emptyUsage();
    const events = [];
    let resetDetected = false;
    for (const f of FIELDS) {
      if (incoming[f] === null) continue; // unknown field: keep last-seen, no delta
      const prev = dev.lastCounters[f];
      const reset = forcedReset || (prev === null && countInitial);
      const d = counterDelta(prev, incoming[f], { reset, counterBits: opts.counterBits ?? null });
      if (d.event === 'COUNTER_RESET' && prev !== null) resetDetected = true;
      if (d.event && !events.includes(d.event)) events.push(d.event);
      if (countInitial && prev === null && !forcedReset && !events.includes('INITIAL_COUNTED')) events.push('INITIAL_COUNTED');
      delta[f] = d.delta;
      for (const bucket of [dev.total, dayBucket, monthBucket]) {
        bucket[f] += d.delta;
        if (!Number.isSafeInteger(bucket[f])) {
          state = snapshot;
          return { ok: false, code: 'OVERFLOW', counted: false };
        }
      }
      dev.lastCounters[f] = incoming[f];
    }
    if (forcedReset && existing) resetDetected = true;
    if (resetDetected) dev.resets += 1;
    dev.samples += 1;
    dev.lastSeenAtMs = nowMs;
    if (bootId) dev.bootId = bootId;
    if (seenKey) {
      state.seenSampleIds.push(seenKey);
      if (state.seenSampleIds.length > maxSeenSampleIds) {
        state.seenSampleIds = state.seenSampleIds.slice(-maxSeenSampleIds);
      }
    }
    prune(nowMs);
    state.seq += 1;
    state.updatedAtMs = nowMs;

    let persisted = null;
    if (autosave) {
      try { persisted = persist(); } catch (e) {
        state = snapshot; // roll back: retrying this sample cannot double-count
        return { ok: false, code: 'PERSIST_FAILED', counted: false, error: e.code ?? 'UNKNOWN' };
      }
    }
    return {
      ok: true, counted: true, deviceId: id, dayKey, monthKey,
      delta: expandUsage(delta), resetDetected, events,
      seq: state.seq, persisted: persisted !== null,
      summary: summarize(id, { nowMs }),
    };
  }

  /** quotaStatus(deviceId, {period:'daily'|'monthly', limitBytes,
   *  warningPercent, direction:'combined'|'download'|'upload', nowMs}) */
  function quotaStatus(deviceId, quota = {}) {
    const id = validDeviceId(deviceId);
    if (!id) return { ok: false, status: 'unknown', code: 'INVALID_DEVICE_ID' };
    const period = quota.period ?? 'monthly';
    if (!['daily', 'monthly'].includes(period)) return { ok: false, status: 'unknown', code: 'INVALID_PERIOD', period };
    const direction = quota.direction ?? 'combined';
    if (!['combined', 'download', 'upload'].includes(direction)) return { ok: false, status: 'unknown', code: 'INVALID_DIRECTION', direction };
    const nowMs = resolveNow(quota);
    if (nowMs === null) return { ok: false, status: 'unknown', code: 'INVALID_TIME' };
    const { dayKey, monthKey } = bucketKeys(nowMs, timezone);
    const key = period === 'daily' ? dayKey : monthKey;
    const dev = Object.hasOwn(state.devices, id) ? state.devices[id] : null;
    const base = { deviceId: id, period, direction, bucketKey: key, timezone, degraded: loadInfo.degraded };
    if (!dev) {
      // Missing counter is UNKNOWN, never zero usage (quota.cjs rule).
      return { ...base, ok: false, status: 'unknown', reason: 'UNKNOWN_DEVICE', usedBytes: null, remainingBytes: null, usagePercent: null, limitBytes: quota.limitBytes ?? null };
    }
    const usage = expandUsage(dev[period][key] ?? emptyUsage());
    const usedBytes = direction === 'download' ? usage.downBytes
      : direction === 'upload' ? usage.upBytes : usage.totalBytes;
    const ev = evaluateQuota(usedBytes, quota.limitBytes ?? null, { warningPercent: quota.warningPercent ?? 80 });
    return { ...base, ok: ev.status !== 'unknown', usage, ...ev };
  }

  function save() {
    try { return persist(); } catch (e) { return { ok: false, code: 'PERSIST_FAILED', error: e.code ?? 'UNKNOWN' }; }
  }

  load();

  return Object.freeze({
    filePath, bakPath, timezone,
    get loadInfo() { return clone(loadInfo); },
    get degraded() { return loadInfo.degraded; },
    get seq() { return state.seq; },
    load, reload: load, save, flush: save,
    record, recordTraffic: record, recordSample: record,
    summarize, getDevice: summarize, getTrafficAccounting: summarize,
    quotaStatus, evaluateQuota: quotaStatus,
    listDevices: () => Object.keys(state.devices).sort(),
    snapshot: () => clone(state),
    prune: (opts = {}) => {
      const nowMs = resolveNow(opts);
      return nowMs === null ? { ok: false, code: 'INVALID_TIME' } : { ok: true, prunedBuckets: prune(nowMs) };
    },
  });
}

module.exports = {
  SCHEMA_VERSION, FIELDS, DEFAULT_TIMEZONE,
  DEFAULT_RETENTION_DAYS, DEFAULT_RETENTION_MONTHS, DEFAULT_MAX_DEVICES,
  bucketKeys, periodKeys: bucketKeys, counterDelta, expandUsage,
  evaluateQuota, createEmptyState, validateState, createPersistentLedger,
};
