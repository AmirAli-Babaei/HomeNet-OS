// LAB_ONLY: WP4 traffic centre + WP5 config-management helpers (backend only).
// Pure aggregation over caller-supplied data: no I/O, no device access, no
// mutation of inputs, and nothing is ever recorded here.
//
// Counting rules (the no-double-counting contract):
//  * The persistent ledger (persistent-ledger.cjs) is READ only, via an
//    instance snapshot() or a raw state object validated with its own
//    validateState(). Rebuilding the centre from the same snapshot is
//    idempotent: aggregation adds nothing, ever.
//  * Device plane: every ledger entry is claimed by at most one configured
//    device (exact id, else the core "d<id>" key for numeric ids) and the
//    grand total sums each ledger entry exactly once, including entries
//    with no configured device (reported, never dropped or guessed into a
//    group).
//  * Group rows are a VIEW over their members and WAN/VPN rows are separate
//    counter planes: the same bytes can traverse device + WAN + VPN, so
//    group/WAN/VPN usage is never added into the device grand total.
//  * Daily and monthly buckets are alternative views of the same deltas;
//    series are built from one bucket kind at a time, never summed together.
//  * Missing data is UNAVAILABLE / unknown, never zero: a configured device
//    with no ledger entry, a WAN/VPN with no accounted counter, and a
//    one-direction counter all keep null usage fields. A known device with
//    no bucket for a day genuinely recorded 0 that day (recorded:false).
//  * WAN/VPN counters must be ALREADY-ACCOUNTED usage totals (e.g.
//    wan-integration accountingRows), not raw cumulative kernel counters:
//    entries flagged cumulative/raw are refused as UNAVAILABLE rather than
//    presenting a lifetime counter as period usage.
//  * Quota: device limit and shared group limit are evaluated separately;
//    a device's effective remaining headroom is the smaller of its own
//    remaining and the group's shared remaining. Unknown usage yields
//    unknown quota with null remaining, never a fabricated allowance.
//  * Exports are whitelist-built and secret-redacted (config-backup
//    redactSecrets); CSV cells are formula-injection guarded.
//
// WP5 helpers reuse config-backup.cjs (authoritative secret-free bundles,
// compatibility, preview, preserved-secret merge, history): version
// incompatibility detection, a restore guard that refuses invalid /
// unconfirmed / revision-mismatched / pending restores and only then
// materialises the merged config, an apply-status model + pure transition
// reducer, and secret-safe config export. No helper applies anything.
'use strict';

const {
  validateState: validateLedgerState,
  bucketKeys,
  expandUsage,
  evaluateQuota: evaluateLedgerQuota,
  DEFAULT_TIMEZONE,
} = require('./persistent-ledger.cjs');
const {
  SCOPE_FIELDS,
  configDigest,
  validateGatewayConfig,
  createAuthoritativeBackup,
  extractBackupConfig,
  previewAuthoritativeBackup,
  mergePreservedSecrets,
  redactSecrets,
  checkBackupCompatibility,
  summarizeConfigHistory,
} = require('./config-backup.cjs');

const UNAVAILABLE = 'UNAVAILABLE';
const SUPPORTED_CONFIG_SCHEMA = 2; // hn_config.py / validateGatewayConfig
const SUPPORTED_BUNDLE_SCHEMA = 1; // backup.cjs BACKUP_SCHEMA
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_RE = /^\d{4}-\d{2}$/;
const MAX_DAILY_POINTS = 366;
const MAX_MONTHLY_POINTS = 36;

const isPlainObject = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const emptyUsage = () => ({ down4: 0, up4: 0, down6: 0, up6: 0 });
const idKey = (id) => (id === null || id === undefined ? null : String(id));
const hasId = (id) => (typeof id === 'string' && id.length > 0)
  || (typeof id === 'number' && Number.isFinite(id));

// Names are display strings from config/counters: redact credential-bearing
// content exactly like config-backup does, cap length, never echo raw.
function safeName(name, fallback = null) {
  if (typeof name !== 'string' || !name) return fallback;
  const redacted = redactSecrets(name);
  return typeof redacted === 'string' ? redacted.slice(0, 128) : fallback;
}

// --- usage arithmetic (overflow fails closed, never wraps) -----------------
function validBucket(u) {
  return isPlainObject(u)
    && ['down4', 'up4', 'down6', 'up6'].every((f) => isCount(u[f]));
}
function addUsage(a, b) {
  if (!a || !b) return null;
  const out = {};
  for (const f of ['down4', 'up4', 'down6', 'up6']) {
    out[f] = a[f] + b[f];
    if (!Number.isSafeInteger(out[f])) return null; // OVERFLOW
  }
  return out;
}
function sumUsages(list) {
  let acc = emptyUsage();
  for (const u of list) {
    acc = addUsage(acc, u);
    if (!acc) return null;
  }
  return acc;
}
const expanded = (u) => (u ? expandUsage(u) : null);
const nullUsage = () => ({
  down4: null, up4: null, down6: null, up6: null,
  downBytes: null, upBytes: null, ipv4Bytes: null, ipv6Bytes: null, totalBytes: null,
});

// Bucket in either ledger shape {down4,up4,down6,up6} or direction shape
// {downBytes,upBytes} / {rxBytes,txBytes}. Direction-only buckets keep the
// v4/v6 split unknown (null) instead of inventing an attribution.
function parseBucket(u) {
  if (!isPlainObject(u)) return null;
  if (validBucket(u)) return { usage: { down4: u.down4, up4: u.up4, down6: u.down6, up6: u.up6 }, splitKnown: true };
  const down = u.downBytes ?? u.downloadBytes ?? u.rxBytes ?? u.rxBytesTotal;
  const up = u.upBytes ?? u.uploadBytes ?? u.txBytes ?? u.txBytesTotal;
  if (down === undefined && up === undefined) return null;
  if ((down !== undefined && !isCount(down)) || (up !== undefined && !isCount(up))) return null;
  const downBytes = down ?? null;
  const upBytes = up ?? null;
  const totalBytes = downBytes !== null && upBytes !== null
    && Number.isSafeInteger(downBytes + upBytes) ? downBytes + upBytes : null;
  return {
    usage: null, splitKnown: false,
    view: {
      down4: null, up4: null, down6: null, up6: null,
      downBytes, upBytes, ipv4Bytes: null, ipv6Bytes: null, totalBytes,
    },
  };
}
function bucketView(parsed) {
  if (!parsed) return null;
  return parsed.splitKnown ? expandUsage(parsed.usage) : parsed.view;
}
// Sum parsed buckets; a direction-only bucket makes the v4/v6 split unknown
// for the sum, and a missing direction makes that direction/total unknown.
function sumParsed(list) {
  if (!list.length) return null;
  if (list.every((p) => p.splitKnown)) {
    const summed = sumUsages(list.map((p) => p.usage));
    return summed ? { view: expandUsage(summed), overflow: false } : { view: null, overflow: true };
  }
  const views = list.map(bucketView);
  const sumField = (f) => {
    if (views.some((v) => v[f] === null)) return null;
    const total = views.reduce((s, v) => s + v[f], 0);
    return Number.isSafeInteger(total) ? total : null;
  };
  const downBytes = sumField('downBytes');
  const upBytes = sumField('upBytes');
  return {
    overflow: false,
    view: {
      down4: null, up4: null, down6: null, up6: null, downBytes, upBytes,
      ipv4Bytes: null, ipv6Bytes: null,
      totalBytes: downBytes !== null && upBytes !== null
        && Number.isSafeInteger(downBytes + upBytes) ? downBytes + upBytes : null,
    },
  };
}

// --- calendar keys -----------------------------------------------------------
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
function seriesKeys(endKey, kind, count) {
  const shift = kind === 'daily' ? shiftDayKey : shiftMonthKey;
  return Array.from({ length: count }, (_, i) => shift(endKey, i - (count - 1)));
}

// --- quota -------------------------------------------------------------------
// limit 0/null/undefined = unlimited (schema-2 convention). usedBytes null =
// unknown usage: quota stays unknown with null remaining.
function quotaFor(usedBytes, limitRaw, { period, basis, warningPercent, criticalPercent }) {
  const base = { period, basis, warningPercent, criticalPercent };
  if (limitRaw === null || limitRaw === undefined || limitRaw === 0) {
    return {
      ...base, status: 'unlimited', level: 'unlimited', nearLimit: false,
      usedBytes: usedBytes ?? null, limitBytes: null, remainingBytes: null,
      overByBytes: null, usagePercent: null,
    };
  }
  if (!isCount(limitRaw) || limitRaw <= 0) {
    return {
      ...base, status: 'unknown', level: 'unknown', reason: 'INVALID_LIMIT',
      nearLimit: false, usedBytes: usedBytes ?? null, limitBytes: null,
      remainingBytes: null, overByBytes: null, usagePercent: null,
    };
  }
  if (usedBytes === null || usedBytes === undefined || !isCount(usedBytes)) {
    return {
      ...base, status: 'unknown', level: 'unknown', reason: 'USAGE_UNAVAILABLE',
      nearLimit: false, usedBytes: null, limitBytes: limitRaw,
      remainingBytes: null, overByBytes: null, usagePercent: null,
    };
  }
  const ev = evaluateLedgerQuota(usedBytes, limitRaw, { warningPercent });
  const level = ev.status === 'exceeded' ? 'exceeded'
    : ev.usagePercent >= criticalPercent ? 'critical'
      : ev.status === 'warning' ? 'near-limit' : 'ok';
  return {
    ...base, status: ev.status, level,
    nearLimit: ev.status === 'warning', // at/over warning, not yet exceeded
    usedBytes: ev.usedBytes, limitBytes: ev.limitBytes,
    remainingBytes: ev.remainingBytes, overByBytes: ev.overByBytes ?? 0,
    usagePercent: ev.usagePercent,
  };
}

// Effective headroom across applicable quotas (own + shared group). An
// unknown applicable quota makes the effective remaining unknown too: the
// known figure is only an upper bound, reported as such, never as remaining.
function effectiveQuota(candidates, period) {
  const applicable = candidates.filter((q) => q && q.status !== 'unlimited');
  if (!applicable.length) {
    return {
      period, basis: 'effective', status: 'unlimited', level: 'unlimited',
      nearLimit: false, limitingBasis: null, limitBytes: null,
      usedBytes: candidates[0]?.usedBytes ?? null,
      remainingBytes: null, overByBytes: null, usagePercent: null,
    };
  }
  const unknown = applicable.filter((q) => q.status === 'unknown');
  const known = applicable.filter((q) => q.status !== 'unknown');
  const limiting = known.length
    ? known.reduce((a, b) => (b.remainingBytes < a.remainingBytes ? b : a)) : null;
  if (unknown.length) {
    return {
      period, basis: 'effective', status: 'unknown', level: 'unknown',
      reason: 'USAGE_UNAVAILABLE', nearLimit: false,
      limitingBasis: limiting?.basis ?? null,
      limitBytes: limiting?.limitBytes ?? null,
      usedBytes: candidates[0]?.usedBytes ?? null,
      remainingBytes: null,
      remainingUpperBoundBytes: limiting?.remainingBytes ?? null,
      overByBytes: null, usagePercent: null,
      unknownBases: unknown.map((q) => q.basis),
    };
  }
  return {
    period, basis: 'effective', status: limiting.status, level: limiting.level,
    nearLimit: limiting.nearLimit, limitingBasis: limiting.basis,
    limitBytes: limiting.limitBytes, usedBytes: candidates[0]?.usedBytes ?? null,
    remainingBytes: limiting.remainingBytes, overByBytes: limiting.overByBytes,
    usagePercent: limiting.usagePercent,
  };
}

// --- input resolution ----------------------------------------------------------
function resolveLedger(input, warnings) {
  const raw = input.ledger ?? input.ledgerState ?? input.persistentLedger ?? null;
  if (raw === null || raw === undefined) {
    return { state: null, source: UNAVAILABLE, degraded: false, errors: ['LEDGER_UNAVAILABLE'] };
  }
  let state = null;
  let degraded = false;
  let source = 'state';
  if (isPlainObject(raw) || (raw && typeof raw === 'object')) {
    if (typeof raw.snapshot === 'function') {
      try { state = raw.snapshot(); } catch { state = null; }
      degraded = raw.degraded === true;
      source = raw.loadInfo?.source ? `ledger:${raw.loadInfo.source}` : 'ledger';
    } else if (isPlainObject(raw.state)) {
      state = raw.state; source = 'state';
    } else {
      state = raw;
    }
  }
  const validation = validateLedgerState(state);
  if (!validation.ok) {
    return { state: null, source: UNAVAILABLE, degraded: true, errors: validation.errors };
  }
  if (degraded) warnings.push({ code: 'LEDGER_DEGRADED', scope: 'ledger' });
  return { state: validation.value, source, degraded, errors: [] };
}

function dedupeById(rows, scope, warnings) {
  const seen = new Map();
  for (const row of rows) {
    if (!isPlainObject(row) || !hasId(row.id)) {
      warnings.push({ code: `INVALID_${scope.toUpperCase()}_ENTRY`, scope });
      continue;
    }
    const key = idKey(row.id);
    if (seen.has(key)) {
      // A duplicated config/counter entry must not double-count usage.
      warnings.push({ code: `DUPLICATE_${scope.toUpperCase()}_ID`, scope, id: row.id });
      continue;
    }
    seen.set(key, row);
  }
  return seen;
}

// Series over a set of ledger entries (already claimed exactly once).
function ledgerSeries(entries, kind, keys, { partial = false } = {}) {
  return keys.map((key) => {
    const present = entries.filter((e) => e && Object.hasOwn(e[kind], key));
    const summed = sumUsages(present.map((e) => e[kind][key]));
    return {
      key,
      ...(summed ? expandUsage(summed) : nullUsage()),
      recorded: present.length > 0,
      knownDevices: entries.length,
      recordedDevices: present.length,
      partial,
      ...(summed ? {} : { error: 'OVERFLOW' }),
    };
  });
}
function ledgerPeriod(entries, kind, key, { partial = false } = {}) {
  if (!entries.length) return null;
  const present = entries.filter((e) => Object.hasOwn(e[kind], key));
  const summed = sumUsages(present.map((e) => e[kind][key]));
  if (!summed) return { key, ...nullUsage(), recorded: present.length > 0, partial, error: 'OVERFLOW' };
  return { key, ...expandUsage(summed), recorded: present.length > 0, partial };
}

// --- WAN / VPN counter planes --------------------------------------------------
function counterEntries(raw) {
  if (Array.isArray(raw)) return raw;
  if (isPlainObject(raw)) {
    return Object.entries(raw).map(([id, v]) => (isPlainObject(v) ? { id, ...v } : v));
  }
  return [];
}
function counterId(entry, scope) {
  if (!isPlainObject(entry)) return null;
  const id = entry.id ?? entry[`${scope}Id`] ?? entry.tunnelId ?? entry.profileId ?? null;
  return hasId(id) ? id : null;
}
function parseCounterBuckets(map, kind, scope, id, warnings) {
  if (map === undefined || map === null) return null;
  if (!isPlainObject(map)) {
    warnings.push({ code: 'INVALID_COUNTER_BUCKETS', scope, id, kind });
    return null;
  }
  const re = kind === 'daily' ? DAY_KEY_RE : MONTH_KEY_RE;
  const out = new Map();
  for (const [key, value] of Object.entries(map)) {
    const parsed = re.test(key) ? parseBucket(value) : null;
    if (!parsed) {
      warnings.push({ code: 'INVALID_COUNTER_BUCKET', scope, id, kind, key });
      continue;
    }
    out.set(key, parsed);
  }
  return out;
}

function counterRow({ scope, id, name, configured, entry, dayKey, monthKey, dailyKeys, monthlyKeys, quotaOpts, warnings }) {
  const base = {
    scope, id, name: safeName(name, `${scope}-${id}`), configured,
    source: UNAVAILABLE, status: UNAVAILABLE, reason: 'NO_COUNTER',
    usage: { today: null, thisMonth: null, total: null },
    quota: null, series: { daily: null, monthly: null }, seriesStatus: UNAVAILABLE,
    observedAt: null,
  };
  if (!entry) return base;
  base.observedAt = typeof entry.observedAt === 'string' ? entry.observedAt
    : typeof entry.lastObservedAt === 'string' ? entry.lastObservedAt : null;
  if (entry.cumulative === true || entry.kind === 'raw-counter'
    || entry.counterKind === 'cumulative' || entry.rawCounter === true) {
    // A raw lifetime counter is not accounted usage; refusing it is what
    // keeps a reboot/replay from being presented (or summed) as traffic.
    return { ...base, reason: 'RAW_COUNTER_NOT_ACCOUNTED' };
  }
  const daily = parseCounterBuckets(entry.daily, 'daily', scope, id, warnings);
  const monthly = parseCounterBuckets(entry.monthly, 'monthly', scope, id, warnings);

  let totalParsed = parseBucket(entry.total ?? entry.usage?.total ?? entry.accounted)
    ?? parseBucket(entry);
  // entry.counters is the wan-integration raw-counter shape; only an
  // explicitly accounted entry may use it as usage.
  if (!totalParsed && entry.accounted === true) totalParsed = parseBucket(entry.counters);
  let totalSource = totalParsed ? 'accounted-total' : null;
  if (!totalParsed && monthly && monthly.size) {
    const summed = sumParsed([...monthly.values()]);
    if (summed.view) {
      totalParsed = { splitKnown: false, view: summed.view };
      totalSource = 'sum-of-monthly-buckets'; // retained window, not lifetime
    }
  }
  if (!totalParsed && !daily && !monthly) return base;

  const periodView = (buckets, key) => {
    if (!buckets) return null;
    const parsed = buckets.get(key);
    if (!parsed) {
      return {
        key, down4: 0, up4: 0, down6: 0, up6: 0, downBytes: 0, upBytes: 0,
        ipv4Bytes: 0, ipv6Bytes: 0, totalBytes: 0, recorded: false,
      };
    }
    return { key, ...bucketView(parsed), recorded: true };
  };
  const seriesFor = (buckets, keys) => (buckets ? keys.map((key) => periodView(buckets, key)) : null);
  const today = periodView(daily, dayKey);
  const thisMonth = periodView(monthly, monthKey);
  const total = totalParsed ? { ...bucketView(totalParsed), source: totalSource } : null;
  const partial = !total || total.totalBytes === null
    || (daily !== null && today?.totalBytes === null)
    || (monthly !== null && thisMonth?.totalBytes === null);
  return {
    ...base,
    source: 'accounted-counter',
    status: partial ? 'PARTIAL' : 'OK',
    reason: null,
    usage: { today, thisMonth, total },
    quota: {
      daily: quotaFor(today?.totalBytes ?? null, entry.dailyBytes, { period: 'daily', basis: scope, ...quotaOpts }),
      monthly: quotaFor(thisMonth?.totalBytes ?? null, entry.monthlyBytes, { period: 'monthly', basis: scope, ...quotaOpts }),
    },
    series: { daily: seriesFor(daily, dailyKeys), monthly: seriesFor(monthly, monthlyKeys) },
    seriesStatus: daily || monthly ? (daily && monthly ? 'OK' : 'PARTIAL') : UNAVAILABLE,
  };
}

function counterPlane({ scope, configuredIds, rawCounters, names, ...rest }) {
  const warnings = rest.warnings;
  const byId = new Map();
  for (const entry of counterEntries(rawCounters)) {
    const id = counterId(entry, scope);
    if (id === null) {
      warnings.push({ code: `INVALID_${scope.toUpperCase()}_COUNTER`, scope });
      continue;
    }
    if (byId.has(idKey(id))) {
      warnings.push({ code: `DUPLICATE_${scope.toUpperCase()}_COUNTER`, scope, id });
      continue; // first counter wins; duplicates never sum
    }
    byId.set(idKey(id), entry);
  }
  const ids = [];
  const seen = new Set();
  for (const id of [...configuredIds, ...[...byId.values()].map((e) => counterId(e, scope))]) {
    if (seen.has(idKey(id))) continue;
    seen.add(idKey(id));
    ids.push(id);
  }
  const rows = ids.map((id) => {
    const entry = byId.get(idKey(id)) ?? null;
    return counterRow({
      scope, id, configured: configuredIds.some((c) => idKey(c) === idKey(id)),
      name: entry?.name ?? names?.get(idKey(id)) ?? null, entry, ...rest,
    });
  });
  const known = rows.filter((r) => r.usage.total);
  const summed = known.length
    ? sumParsed(known.map((r) => ({ splitKnown: false, view: r.usage.total }))) : null;
  return {
    status: !rows.length || !known.length ? UNAVAILABLE
      : known.length === rows.length && rows.every((r) => r.status === 'OK') ? 'OK' : 'PARTIAL',
    // Plane total is a view over this plane only; it is NOT added to the
    // device grand total (same bytes, different vantage point).
    total: summed?.view ?? null,
    knownCount: known.length,
    count: rows.length,
    rows,
  };
}

// --- WP4: traffic centre ---------------------------------------------------------
/**
 * buildTrafficCenter({ ledger, config, wanCounters, vpnCounters, nowMs,
 *   timezone, dailyDays=14, monthlyMonths=12, warningPercent=80,
 *   criticalPercent=95 })
 * ledger: persistent-ledger instance or raw validated state (read only).
 * config: schema-2 config (devices/groups/wan/vpn.tunnels) for membership,
 *   names and quota limits; may be omitted (ledger entries still reported).
 * wanCounters/vpnCounters: array or id-map of ACCOUNTED usage totals
 *   {id, name?, downBytes/upBytes | rxBytes/txBytes | total:{down4,...},
 *    daily?/monthly? bucket maps, dailyBytes?/monthlyBytes? quota limits}.
 */
function buildTrafficCenter(input = {}) {
  if (!isPlainObject(input)) return { ok: false, error: 'INVALID_INPUT', status: UNAVAILABLE };
  const dailyDays = input.dailyDays ?? 14;
  const monthlyMonths = input.monthlyMonths ?? 12;
  const warningPercent = input.warningPercent ?? 80;
  const criticalPercent = input.criticalPercent ?? 95;
  for (const [field, value, max] of [['dailyDays', dailyDays, MAX_DAILY_POINTS],
    ['monthlyMonths', monthlyMonths, MAX_MONTHLY_POINTS]]) {
    if (!Number.isSafeInteger(value) || value < 1 || value > max) {
      return { ok: false, error: 'INVALID_OPTION', field, status: UNAVAILABLE };
    }
  }
  if (!(warningPercent > 0 && warningPercent <= 100)
    || !(criticalPercent >= warningPercent && criticalPercent <= 100)) {
    return { ok: false, error: 'INVALID_OPTION', field: 'warningPercent', status: UNAVAILABLE };
  }
  const nowRaw = input.nowMs ?? input.now ?? Date.now();
  const nowMs = nowRaw instanceof Date ? nowRaw.getTime()
    : typeof nowRaw === 'string' ? Date.parse(nowRaw) : nowRaw;
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    return { ok: false, error: 'INVALID_TIME', status: UNAVAILABLE };
  }

  const warnings = [];
  const ledger = resolveLedger(input, warnings);
  if (!ledger.state && ledger.errors[0] !== 'LEDGER_UNAVAILABLE') {
    return {
      ok: false, error: 'INVALID_LEDGER_STATE', errors: ledger.errors,
      status: UNAVAILABLE, degraded: true,
    };
  }
  const timezone = ledger.state?.timezone ?? input.timezone ?? DEFAULT_TIMEZONE;
  if (ledger.state && input.timezone && input.timezone !== ledger.state.timezone) {
    // Buckets were keyed in the ledger zone; relabelling them would shift days.
    warnings.push({ code: 'TIMEZONE_MISMATCH', scope: 'ledger', timezone: ledger.state.timezone });
  }
  let dayKey; let monthKey;
  try {
    ({ dayKey, monthKey } = bucketKeys(nowMs, timezone));
  } catch {
    return { ok: false, error: 'INVALID_TIMEZONE', status: UNAVAILABLE };
  }
  const dailyKeys = seriesKeys(dayKey, 'daily', dailyDays);
  const monthlyKeys = seriesKeys(monthKey, 'monthly', monthlyMonths);
  const quotaOpts = { warningPercent, criticalPercent };

  const config = isPlainObject(input.config) ? input.config : {};
  const configDevices = dedupeById(Array.isArray(config.devices) ? config.devices : [], 'device', warnings);
  const configGroups = dedupeById(Array.isArray(config.groups) ? config.groups : [], 'group', warnings);
  const ledgerDevices = ledger.state?.devices ?? {};

  // Claim each ledger entry once: exact id first, then core "d<id>".
  const claimed = new Map(); // ledgerKey -> config device id
  const entryFor = new Map(); // config device key -> {ledgerKey, entry}
  for (const device of configDevices.values()) {
    const candidates = [idKey(device.id)];
    if (typeof device.id === 'number') candidates.push(`d${device.id}`);
    for (const key of candidates) {
      if (!Object.hasOwn(ledgerDevices, key)) continue;
      if (claimed.has(key)) {
        warnings.push({ code: 'LEDGER_ENTRY_ALREADY_CLAIMED', scope: 'device', id: device.id, ledgerKey: key });
        continue;
      }
      claimed.set(key, device.id);
      entryFor.set(idKey(device.id), { ledgerKey: key, entry: ledgerDevices[key] });
      break;
    }
  }

  const groupMembers = new Map(); // group key -> config devices
  for (const device of configDevices.values()) {
    if (device.group === null || device.group === undefined) continue;
    const key = idKey(device.group);
    if (!groupMembers.has(key)) groupMembers.set(key, []);
    groupMembers.get(key).push(device);
    if (!configGroups.has(key)) {
      warnings.push({ code: 'UNKNOWN_GROUP', scope: 'device', id: device.id, groupId: device.group });
    }
  }

  // Group aggregates first: device effective quota needs shared remaining.
  const groupRows = [];
  const groupByKey = new Map();
  for (const group of configGroups.values()) {
    const members = groupMembers.get(idKey(group.id)) ?? [];
    const known = members.filter((d) => entryFor.has(idKey(d.id)));
    const entries = known.map((d) => entryFor.get(idKey(d.id)).entry);
    const partial = known.length < members.length;
    const usage = !members.length
      ? {
        today: { key: dayKey, ...expandUsage(emptyUsage()), recorded: false },
        thisMonth: { key: monthKey, ...expandUsage(emptyUsage()), recorded: false },
        total: expandUsage(emptyUsage()),
      }
      : !known.length ? { today: null, thisMonth: null, total: null }
        : {
          today: ledgerPeriod(entries, 'daily', dayKey, { partial }),
          thisMonth: ledgerPeriod(entries, 'monthly', monthKey, { partial }),
          total: expanded(sumUsages(entries.map((e) => e.total))),
        };
    const row = {
      scope: 'group', id: group.id, name: safeName(group.name, `group-${group.id}`),
      status: !members.length || !partial ? 'OK' : known.length ? 'PARTIAL' : UNAVAILABLE,
      source: ledger.state ? 'persistent-ledger' : UNAVAILABLE,
      memberIds: members.map((d) => d.id),
      knownMemberIds: known.map((d) => d.id),
      unknownMemberIds: members.filter((d) => !entryFor.has(idKey(d.id))).map((d) => d.id),
      usage,
      quota: {
        daily: quotaFor(usage.today?.totalBytes ?? null, group.dailyBytes, { period: 'daily', basis: 'group', ...quotaOpts }),
        monthly: quotaFor(usage.thisMonth?.totalBytes ?? null, group.monthlyBytes, { period: 'monthly', basis: 'group', ...quotaOpts }),
      },
      series: known.length || !members.length
        ? {
          daily: ledgerSeries(entries, 'daily', dailyKeys, { partial }),
          monthly: ledgerSeries(entries, 'monthly', monthlyKeys, { partial }),
        }
        : { daily: null, monthly: null },
    };
    groupRows.push(row);
    groupByKey.set(idKey(group.id), row);
  }

  const deviceRow = (device, found) => {
    const group = device?.group !== null && device?.group !== undefined
      ? groupByKey.get(idKey(device.group)) ?? null : null;
    const groupConfig = device?.group !== null && device?.group !== undefined
      ? configGroups.get(idKey(device.group)) ?? null : null;
    const usage = found
      ? {
        today: ledgerPeriod([found.entry], 'daily', dayKey),
        thisMonth: ledgerPeriod([found.entry], 'monthly', monthKey),
        total: expanded(found.entry.total),
      }
      : { today: null, thisMonth: null, total: null };
    const ownDaily = quotaFor(usage.today?.totalBytes ?? null, device?.dailyBytes, { period: 'daily', basis: 'device', ...quotaOpts });
    const ownMonthly = quotaFor(usage.thisMonth?.totalBytes ?? null, device?.monthlyBytes, { period: 'monthly', basis: 'device', ...quotaOpts });
    // Shared group quota as seen by this device: group usage vs group limit.
    const sharedDaily = groupConfig
      ? quotaFor(group?.usage.today?.totalBytes ?? null, groupConfig.dailyBytes, { period: 'daily', basis: 'group', ...quotaOpts })
      : null;
    const sharedMonthly = groupConfig
      ? quotaFor(group?.usage.thisMonth?.totalBytes ?? null, groupConfig.monthlyBytes, { period: 'monthly', basis: 'group', ...quotaOpts })
      : null;
    return {
      scope: 'device',
      id: device ? device.id : found.ledgerKey,
      name: safeName(device?.name, device ? `device-${device.id}` : found.ledgerKey),
      configured: Boolean(device),
      groupId: device?.group ?? null,
      groupName: group?.name ?? null,
      status: found ? 'OK' : UNAVAILABLE,
      source: found ? 'persistent-ledger' : UNAVAILABLE,
      reason: found ? null : 'NO_LEDGER_ENTRY',
      ledgerKey: found?.ledgerKey ?? null,
      lastSeenAtMs: found?.entry.lastSeenAtMs ?? null,
      samples: found?.entry.samples ?? null,
      resets: found?.entry.resets ?? null,
      usage,
      quota: {
        daily: ownDaily, monthly: ownMonthly,
        groupDaily: sharedDaily, groupMonthly: sharedMonthly,
        effectiveDaily: effectiveQuota([ownDaily, sharedDaily].filter(Boolean), 'daily'),
        effectiveMonthly: effectiveQuota([ownMonthly, sharedMonthly].filter(Boolean), 'monthly'),
      },
      series: found
        ? {
          daily: ledgerSeries([found.entry], 'daily', dailyKeys),
          monthly: ledgerSeries([found.entry], 'monthly', monthlyKeys),
        }
        : { daily: null, monthly: null },
    };
  };

  const deviceRows = [...configDevices.values()]
    .map((device) => deviceRow(device, entryFor.get(idKey(device.id)) ?? null));
  const unconfigured = Object.entries(ledgerDevices)
    .filter(([key]) => !claimed.has(key))
    .map(([key, entry]) => {
      warnings.push({ code: 'UNCONFIGURED_DEVICE', scope: 'device', id: key });
      return deviceRow(null, { ledgerKey: key, entry });
    });
  const allDeviceRows = [...deviceRows, ...unconfigured];

  // Grand total: each ledger entry exactly once (configured + unconfigured).
  const allEntries = Object.values(ledgerDevices);
  const unknownConfigured = deviceRows.filter((r) => r.status === UNAVAILABLE);
  const totalsPartial = unknownConfigured.length > 0;
  const totals = ledger.state
    ? {
      status: totalsPartial ? 'PARTIAL' : 'OK',
      source: 'persistent-ledger',
      partial: totalsPartial,
      unknownDeviceIds: unknownConfigured.map((r) => r.id),
      usage: {
        today: allEntries.length
          ? ledgerPeriod(allEntries, 'daily', dayKey, { partial: totalsPartial })
          : { key: dayKey, ...expandUsage(emptyUsage()), recorded: false, partial: totalsPartial },
        thisMonth: allEntries.length
          ? ledgerPeriod(allEntries, 'monthly', monthKey, { partial: totalsPartial })
          : { key: monthKey, ...expandUsage(emptyUsage()), recorded: false, partial: totalsPartial },
        total: expanded(sumUsages(allEntries.map((e) => e.total))),
      },
      series: {
        daily: ledgerSeries(allEntries, 'daily', dailyKeys, { partial: totalsPartial }),
        monthly: ledgerSeries(allEntries, 'monthly', monthlyKeys, { partial: totalsPartial }),
      },
    }
    : {
      status: UNAVAILABLE, source: UNAVAILABLE, partial: false,
      unknownDeviceIds: unknownConfigured.map((r) => r.id),
      usage: { today: null, thisMonth: null, total: null },
      series: { daily: null, monthly: null },
    };

  const ungroupedDevices = deviceRows.filter((r) => r.groupId === null || r.groupId === undefined);
  const ungroupedEntries = ungroupedDevices
    .filter((r) => r.ledgerKey)
    .map((r) => ledgerDevices[r.ledgerKey]);
  const ungrouped = {
    deviceIds: ungroupedDevices.map((r) => r.id),
    usage: ungroupedEntries.length
      ? {
        today: ledgerPeriod(ungroupedEntries, 'daily', dayKey),
        thisMonth: ledgerPeriod(ungroupedEntries, 'monthly', monthKey),
        total: expanded(sumUsages(ungroupedEntries.map((e) => e.total))),
      }
      : { today: null, thisMonth: null, total: null },
  };

  // Configured WAN/VPN identities; counters are a separate plane (above).
  const wanIds = Array.isArray(config.wans)
    ? config.wans.filter(isPlainObject).map((w) => w.id).filter(hasId)
    : Array.isArray(config.wan?.order) ? config.wan.order.filter(hasId)
      : Array.isArray(config.wan?.weights) ? config.wan.weights.map((_, i) => i + 1) : [];
  const wanNames = new Map((Array.isArray(config.wans) ? config.wans : [])
    .filter(isPlainObject).map((w) => [idKey(w.id), w.name]));
  const tunnels = Array.isArray(config.vpn?.tunnels) ? config.vpn.tunnels : [];
  const vpnIds = tunnels.filter(isPlainObject).map((t) => t.id).filter(hasId);
  const planeOpts = { dayKey, monthKey, dailyKeys, monthlyKeys, quotaOpts, warnings };
  const wan = counterPlane({
    scope: 'wan', configuredIds: wanIds, names: wanNames,
    rawCounters: input.wanCounters ?? input.wans ?? null, ...planeOpts,
  });
  const vpn = counterPlane({
    scope: 'vpn', configuredIds: vpnIds, names: null,
    rawCounters: input.vpnCounters ?? input.vpnTunnels ?? input.tunnels ?? null, ...planeOpts,
  });

  const quotaWarnings = [];
  const collectQuota = (scope, id, name, quota) => {
    for (const period of ['daily', 'monthly']) {
      const q = quota?.[period];
      if (q && (q.status === 'warning' || q.status === 'exceeded')) {
        quotaWarnings.push({
          scope, id, name, period, status: q.status, level: q.level,
          nearLimit: q.nearLimit, usedBytes: q.usedBytes, limitBytes: q.limitBytes,
          remainingBytes: q.remainingBytes, usagePercent: q.usagePercent,
        });
      }
    }
  };
  for (const r of allDeviceRows) collectQuota('device', r.id, r.name, r.quota);
  for (const r of groupRows) collectQuota('group', r.id, r.name, r.quota);
  for (const r of wan.rows) collectQuota('wan', r.id, r.name, r.quota);
  for (const r of vpn.rows) collectQuota('vpn', r.id, r.name, r.quota);

  const status = !ledger.state ? UNAVAILABLE
    : ledger.degraded ? 'DEGRADED'
      : totalsPartial || wan.status === 'PARTIAL' || vpn.status === 'PARTIAL' ? 'PARTIAL' : 'OK';

  return {
    ok: true,
    kind: 'traffic-center',
    version: 1,
    status,
    generatedAt: new Date(nowMs).toISOString(),
    timezone, dayKey, monthKey,
    ledger: {
      source: ledger.source, degraded: ledger.degraded,
      seq: ledger.state?.seq ?? null,
      devices: allEntries.length,
      updatedAtMs: ledger.state?.updatedAtMs ?? null,
    },
    counting: {
      deviceTotal: 'each-ledger-entry-once',
      group: 'view-over-members-not-added-to-total',
      wan: 'separate-plane-not-added-to-device-total',
      vpn: 'separate-plane-not-added-to-device-total',
      dailyMonthly: 'alternative-views-never-summed',
    },
    totals,
    devices: allDeviceRows,
    groups: groupRows,
    ungrouped,
    wan, vpn,
    series: totals.series,
    quotaWarnings,
    warnings,
  };
}

// --- WP4: secret-free export -----------------------------------------------------
const csvCell = (value) => {
  let s = value === null || value === undefined ? '' : String(value);
  s = redactSecrets(s);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula-injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLine = (cells) => cells.map(csvCell).join(',');

function asCenter(input, options) {
  if (isPlainObject(input) && input.kind === 'traffic-center') return input;
  return buildTrafficCenter({ ...(isPlainObject(input) ? input : {}), ...(options ?? {}) });
}

/** exportTrafficJSON(centerOrInput, options?) -> secret-free JSON string. */
function exportTrafficJSON(input, options = {}) {
  const center = asCenter(input, options);
  if (!center.ok) return `${JSON.stringify({ ok: false, error: center.error, status: UNAVAILABLE }, null, 2)}\n`;
  // Whitelist envelope + defence-in-depth redaction of the whole payload.
  return `${JSON.stringify(redactSecrets({
    kind: 'traffic-center-export', version: 1,
    containsSecrets: false, secretsIncluded: false, shareable: true,
    generatedAt: center.generatedAt, timezone: center.timezone,
    dayKey: center.dayKey, monthKey: center.monthKey, status: center.status,
    counting: center.counting, totals: center.totals,
    devices: center.devices, groups: center.groups, ungrouped: center.ungrouped,
    wan: center.wan, vpn: center.vpn,
    quotaWarnings: center.quotaWarnings, warnings: center.warnings,
  }), null, 2)}\n`;
}

/**
 * exportTrafficCSV(centerOrInput, {view:'summary'|'series', ...buildOptions})
 * summary: one row per device/group/WAN/VPN (+ device-plane total row).
 * series: long-format daily+monthly chart points per entity (filter by
 * scope/bucket_kind; scopes are views/planes, do not sum across scopes).
 */
function exportTrafficCSV(input, options = {}) {
  const view = options.view ?? 'summary';
  if (!['summary', 'series'].includes(view)) throw new RangeError(`unsupported traffic export view: ${view}`);
  const center = asCenter(input, options);
  if (!center.ok) return 'scope,id,name,status\n';
  const entities = [
    ...center.devices, ...center.groups, ...center.wan.rows, ...center.vpn.rows,
  ];
  if (view === 'series') {
    const lines = [csvLine(['scope', 'id', 'name', 'group_id', 'bucket_kind', 'bucket',
      'down_bytes', 'up_bytes', 'total_bytes', 'down4', 'up4', 'down6', 'up6', 'recorded'])];
    const pushSeries = (scope, id, name, groupId, series) => {
      for (const kind of ['daily', 'monthly']) {
        for (const point of series?.[kind] ?? []) {
          lines.push(csvLine([scope, id, name, groupId ?? '', kind, point.key,
            point.downBytes, point.upBytes, point.totalBytes,
            point.down4, point.up4, point.down6, point.up6, point.recorded]));
        }
      }
    };
    pushSeries('total', 'all-devices', 'All devices', '', center.totals.series);
    for (const e of entities) pushSeries(e.scope, e.id, e.name, e.groupId, e.series);
    return `${lines.join('\n')}\n`;
  }
  const lines = [csvLine(['scope', 'id', 'name', 'group_id', 'status', 'day_key',
    'day_down_bytes', 'day_up_bytes', 'day_total_bytes', 'month_key',
    'month_down_bytes', 'month_up_bytes', 'month_total_bytes',
    'total_down_bytes', 'total_up_bytes', 'total_bytes',
    'quota_daily_status', 'quota_daily_remaining_bytes', 'quota_daily_usage_percent',
    'quota_monthly_status', 'quota_monthly_remaining_bytes', 'quota_monthly_usage_percent'])];
  const summaryRow = (scope, id, name, groupId, status, usage, quota) => csvLine([
    scope, id, name, groupId ?? '', status, center.dayKey,
    usage?.today?.downBytes, usage?.today?.upBytes, usage?.today?.totalBytes, center.monthKey,
    usage?.thisMonth?.downBytes, usage?.thisMonth?.upBytes, usage?.thisMonth?.totalBytes,
    usage?.total?.downBytes, usage?.total?.upBytes, usage?.total?.totalBytes,
    quota?.daily?.status, quota?.daily?.remainingBytes, quota?.daily?.usagePercent,
    quota?.monthly?.status, quota?.monthly?.remainingBytes, quota?.monthly?.usagePercent,
  ]);
  lines.push(summaryRow('total', 'all-devices', 'All devices', '', center.totals.status, center.totals.usage, null));
  for (const e of entities) {
    lines.push(summaryRow(e.scope, e.id, e.name, e.groupId, e.status, e.usage, e.quota));
  }
  return `${lines.join('\n')}\n`;
}

function exportTraffic(input, format = 'json', options = {}) {
  if (format === 'json') return exportTrafficJSON(input, options);
  if (format === 'csv') return exportTrafficCSV(input, options);
  throw new RangeError(`unsupported traffic export format: ${format}`);
}

// --- WP5: config management --------------------------------------------------------
function bundleConfigOf(bundleOrConfig) {
  if (!isPlainObject(bundleOrConfig)) return { bundle: null, config: null };
  if (isPlainObject(bundleOrConfig.files)) {
    return { bundle: bundleOrConfig, config: extractBackupConfig(bundleOrConfig) };
  }
  return { bundle: null, config: bundleOrConfig };
}

/**
 * detectVersionIncompatibility(bundleOrConfig, {config, revision, target,
 *   supportedConfigSchema=2, supportedBundleSchema=1})
 * Incompatibilities block restore; revision age is a warning, not a version
 * incompatibility. A newer schema is never silently downgraded.
 */
function detectVersionIncompatibility(bundleOrConfig, options = {}) {
  const supportedConfigSchema = options.supportedConfigSchema ?? SUPPORTED_CONFIG_SCHEMA;
  const supportedBundleSchema = options.supportedBundleSchema ?? SUPPORTED_BUNDLE_SCHEMA;
  const { bundle, config: candidate } = bundleConfigOf(bundleOrConfig);
  const current = isPlainObject(options.config) ? options.config : null;
  const incompatibilities = [];
  const warnings = [];
  const add = (code, field, found, supported) => incompatibilities.push({
    code, field, found: found ?? null, supported, severity: 'blocking',
  });

  if (!bundle && !isPlainObject(candidate)) add('INVALID_BUNDLE_OR_CONFIG', 'bundle', null, 'bundle|config');
  if (bundle) {
    if (bundle.schema !== supportedBundleSchema) {
      add(bundle.schema > supportedBundleSchema
        ? 'BUNDLE_SCHEMA_NEWER_THAN_SUPPORTED' : 'UNSUPPORTED_BUNDLE_SCHEMA',
      'bundle.schema', bundle.schema, supportedBundleSchema);
    }
    if (bundle.encrypted) add('ENCRYPTED_BUNDLE_UNSUPPORTED', 'bundle.encrypted', true, false);
    const meta = isPlainObject(bundle.meta) ? bundle.meta : null;
    if (meta && Object.hasOwn(meta, 'configSchema')
      && isPlainObject(candidate) && meta.configSchema !== candidate.schema) {
      add('META_SCHEMA_MISMATCH', 'meta.configSchema', meta.configSchema, candidate.schema);
    }
    if (options.target !== undefined && bundle.target !== undefined
      && bundle.target !== options.target) {
      add('TARGET_MISMATCH', 'bundle.target', bundle.target, options.target);
    }
  }
  if (isPlainObject(candidate) && candidate.schema !== supportedConfigSchema) {
    if (typeof candidate.schema === 'number' && candidate.schema > supportedConfigSchema) {
      add('CONFIG_SCHEMA_NEWER_THAN_SUPPORTED', 'config.schema', candidate.schema, supportedConfigSchema);
    } else if (typeof candidate.schema === 'number' && candidate.schema < supportedConfigSchema) {
      add('CONFIG_SCHEMA_MIGRATION_REQUIRED', 'config.schema', candidate.schema, supportedConfigSchema);
    } else {
      add('UNSUPPORTED_CONFIG_SCHEMA', 'config.schema', candidate.schema, supportedConfigSchema);
    }
  }
  if (!isPlainObject(candidate) && (bundle || isPlainObject(bundleOrConfig))) {
    add('MISSING_CONFIG', 'config', null, `schema-${supportedConfigSchema}`);
  }
  const backupRevision = isPlainObject(bundle?.meta)
    && Number.isInteger(bundle.meta.configRevision) ? bundle.meta.configRevision : null;
  const currentRevision = Number.isInteger(options.revision) ? options.revision : null;
  if (backupRevision !== null && currentRevision !== null) {
    if (backupRevision < currentRevision) warnings.push('BACKUP_REVISION_OLDER');
    if (backupRevision > currentRevision) warnings.push('BACKUP_REVISION_NEWER');
  } else if (bundle && backupRevision === null) {
    warnings.push('NO_REVISION_METADATA');
  }
  return {
    compatible: incompatibilities.length === 0,
    incompatibilities, warnings,
    versions: {
      bundleSchema: bundle?.schema ?? null,
      configSchema: isPlainObject(candidate) ? candidate.schema ?? null : null,
      currentConfigSchema: current?.schema ?? null,
      supportedConfigSchema, supportedBundleSchema,
      backupRevision, currentRevision,
    },
  };
}

/**
 * guardRestore(bundle, {config, revision, expectedRevision, confirm,
 *   pending, acknowledgeOlderRevision, acknowledgeNewerRevision, target})
 * Invalid-restore prevention: `allowed` only when integrity, compatibility,
 * version, gateway-config validation, explicit confirm, optimistic revision
 * and no pending-confirmation all pass. Only then is `restoredConfig`
 * materialised (secrets preserved from active by config-backup merge);
 * nothing is applied by this helper.
 */
function guardRestore(bundle, options = {}) {
  const config = isPlainObject(options.config) ? options.config : null;
  const revision = Number.isInteger(options.revision) ? options.revision : null;
  const errors = [];
  const version = detectVersionIncompatibility(bundle, {
    config, revision, target: options.target,
  });
  const preview = previewAuthoritativeBackup(bundle, { config, revision });
  const compatibility = checkBackupCompatibility(bundle, { config, revision });
  for (const item of version.incompatibilities) {
    if (!errors.includes(item.code)) errors.push(item.code);
  }
  for (const code of preview.errors ?? []) if (!errors.includes(code)) errors.push(code);
  if (!compatibility.compatible) {
    for (const code of compatibility.errors) {
      const mapped = `INCOMPATIBLE:${code}`;
      if (!errors.includes(mapped)) errors.push(mapped);
    }
  }
  if (!config) errors.push('ACTIVE_CONFIG_UNAVAILABLE');
  if (revision === null) errors.push('CURRENT_REVISION_UNAVAILABLE');
  if (options.pending === true || options.currentPending === true) errors.push('CONFIRM_PENDING_ACTIVE');
  if (options.confirm !== true) errors.push('CONFIRM_REQUIRED');
  if (options.expectedRevision === undefined || options.expectedRevision === null) {
    errors.push('EXPECTED_REVISION_REQUIRED');
  } else if (!Number.isInteger(options.expectedRevision) || options.expectedRevision !== revision) {
    errors.push('REVISION_CONFLICT');
  }
  const warnings = [...new Set([...(preview.warnings ?? []), ...version.warnings])];
  if (warnings.includes('BACKUP_REVISION_OLDER') && options.acknowledgeOlderRevision !== true) {
    errors.push('BACKUP_REVISION_OLDER_NOT_ACKNOWLEDGED');
  }
  if (warnings.includes('BACKUP_REVISION_NEWER') && options.acknowledgeNewerRevision !== true) {
    errors.push('BACKUP_REVISION_NEWER_NOT_ACKNOWLEDGED');
  }

  let restoredConfig = null;
  if (!errors.length) {
    restoredConfig = mergePreservedSecrets(config, extractBackupConfig(bundle));
    const validation = validateGatewayConfig(restoredConfig);
    if (!validation.ok) {
      for (const code of validation.errors) errors.push(code);
      restoredConfig = null;
    }
  }
  const allowed = errors.length === 0;
  return {
    ok: allowed, allowed,
    applyStatus: 'not-applied', // guard only; caller performs the apply
    errors, warnings,
    requiresConfirm: true,
    currentRevision: revision,
    backupRevision: preview.backupRevision ?? version.versions.backupRevision,
    version, preview, compatibility,
    affectedSubsystems: preview.affectedSubsystems ?? [],
    restoredConfig: allowed ? restoredConfig : null,
    restoredDigest: allowed ? configDigest(restoredConfig) : null,
    secretsPreservedFromActive: allowed,
    ...SCOPE_FIELDS,
  };
}

// Apply-status model. Vocabulary aligns with core-host/config-backup
// ('pending' while awaiting confirmation, else 'applied'), extended with
// explicit unknown/reverted/failed so a UI never has to guess.
const APPLY_STATUSES = Object.freeze(['unknown', 'applied', 'pending', 'reverted', 'failed']);
const APPLY_TRANSITIONS = Object.freeze({
  unknown: Object.freeze({ apply: null, fail: 'failed' }), // apply resolved by confirmSeconds
  applied: Object.freeze({ apply: null, fail: 'failed' }),
  pending: Object.freeze({ confirm: 'applied', revert: 'reverted', timeout: 'reverted', fail: 'failed' }),
  reverted: Object.freeze({ apply: null, acknowledge: 'applied' }),
  failed: Object.freeze({ apply: null, acknowledge: 'applied' }),
});

function modelApplyStatus(statusResult, options = {}) {
  const history = summarizeConfigHistory(isPlainObject(statusResult) ? statusResult : {});
  const known = Number.isInteger(statusResult?.revision);
  const pendingSeconds = Number.isFinite(statusResult?.pendingSeconds)
    && statusResult.pendingSeconds >= 0 ? statusResult.pendingSeconds : null;
  const pending = known && (Boolean(statusResult?.pending) || pendingSeconds !== null);
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : null;
  const status = !known ? 'unknown' : pending ? 'pending' : 'applied';
  return {
    status,
    revision: known ? statusResult.revision : null,
    pending,
    pendingSeconds: pending ? pendingSeconds : null,
    confirmDeadlineAt: pending && pendingSeconds !== null && nowMs !== null
      ? new Date(nowMs + pendingSeconds * 1000).toISOString() : null,
    lastKnownGood: history.lastKnownGood,
    history: history.entries,
    canApply: status === 'applied',
    canRestore: status === 'applied',
    canExportAuthoritative: status === 'applied',
    canConfirm: status === 'pending',
    canRevert: status === 'pending',
    warnings: status === 'unknown' ? ['APPLY_STATUS_UNAVAILABLE']
      : status === 'pending' ? ['CONFIRM_PENDING'] : [],
  };
}

/** Pure reducer: transitionApplyStatus(current, event, {revision, confirmSeconds}) */
function transitionApplyStatus(current, event, options = {}) {
  const from = typeof current === 'string' ? current : current?.status;
  const baseRevision = Number.isInteger(options.revision) ? options.revision
    : Number.isInteger(current?.revision) ? current.revision : null;
  if (!APPLY_STATUSES.includes(from) || typeof event !== 'string'
    || !Object.hasOwn(APPLY_TRANSITIONS[from], event)) {
    return {
      ok: false, error: 'INVALID_TRANSITION', status: APPLY_STATUSES.includes(from) ? from : 'unknown',
      revision: baseRevision, event: typeof event === 'string' ? event : null,
    };
  }
  let status = APPLY_TRANSITIONS[from][event];
  if (event === 'apply') {
    const confirmSeconds = options.confirmSeconds ?? 0;
    if (!Number.isInteger(confirmSeconds) || confirmSeconds < 0 || confirmSeconds > 3600) {
      return { ok: false, error: 'INVALID_CONFIRM_SECONDS', status: from, revision: baseRevision, event };
    }
    status = confirmSeconds > 0 ? 'pending' : 'applied';
  }
  const revision = event === 'apply' && baseRevision !== null ? baseRevision + 1 : baseRevision;
  return {
    ok: true, status, previousStatus: from, event, revision,
    pending: status === 'pending',
    pendingSeconds: status === 'pending' ? options.confirmSeconds : null,
    canApply: status === 'applied', canRestore: status === 'applied',
    canExportAuthoritative: status === 'applied',
    canConfirm: status === 'pending', canRevert: status === 'pending',
    ...(event === 'fail' ? { error: /^[A-Z][A-Z0-9_]*$/.test(options.error ?? '') ? options.error : 'APPLY_FAILED' } : {}),
  };
}

/**
 * exportConfigSecretSafe({config, revision, createdAt, target, pending})
 * Authoritative shareable bundle via config-backup, self-verified with its
 * preview + compatibility checks before being handed out. A pending
 * (unconfirmed) config is refused: it may still auto-revert.
 */
function exportConfigSecretSafe(options = {}) {
  const config = isPlainObject(options.config) ? options.config : null;
  if (!config) return { ok: false, error: 'ACTIVE_CONFIG_UNAVAILABLE', ...SCOPE_FIELDS };
  if (options.pending === true) return { ok: false, error: 'CONFIRM_PENDING', ...SCOPE_FIELDS };
  const validation = validateGatewayConfig(config);
  if (!validation.ok) {
    return { ok: false, error: 'INVALID_ACTIVE_CONFIG', errors: validation.errors, ...SCOPE_FIELDS };
  }
  let bundle;
  try {
    bundle = createAuthoritativeBackup({
      config,
      revision: options.revision,
      createdAt: options.createdAt,
      target: options.target,
    });
  } catch (err) {
    const raw = typeof err?.message === 'string' ? err.message : '';
    const error = /^[A-Z][A-Z0-9_]*(:[A-Z0-9_,]+)?$/.test(raw) ? raw.split(':')[0] : 'EXPORT_FAILED';
    return { ok: false, error, ...SCOPE_FIELDS };
  }
  const preview = previewAuthoritativeBackup(bundle, { config, revision: options.revision });
  const compatibility = checkBackupCompatibility(bundle, { config, revision: options.revision });
  if (!preview.ok || !compatibility.compatible) {
    return {
      ok: false, error: 'EXPORT_VERIFICATION_FAILED',
      errors: [...(preview.errors ?? []), ...compatibility.errors], ...SCOPE_FIELDS,
    };
  }
  return {
    ok: true, bundle,
    revision: options.revision,
    digest: configDigest(config),
    validation,
    containsSecrets: false,
    ...SCOPE_FIELDS,
  };
}

/** One-call WP5 view model: apply status + history + optional bundle checks. */
function buildConfigManagementView(options = {}) {
  const statusResult = isPlainObject(options.status) ? options.status
    : { revision: options.revision, pending: options.pending, pendingSeconds: options.pendingSeconds, history: options.history };
  const applyStatus = modelApplyStatus(statusResult, { nowMs: options.nowMs });
  const config = isPlainObject(options.config) ? options.config : null;
  const view = {
    ok: true,
    kind: 'config-management',
    applyStatus,
    validation: config ? validateGatewayConfig(config) : null,
    digest: config ? configDigest(config) : null,
    exportable: applyStatus.canExportAuthoritative && Boolean(config),
    version: null, compatibility: null, preview: null, restoreGuard: null,
  };
  if (options.bundle !== undefined) {
    view.version = detectVersionIncompatibility(options.bundle, {
      config, revision: applyStatus.revision, target: options.target,
    });
    view.compatibility = checkBackupCompatibility(options.bundle, {
      config, revision: applyStatus.revision,
    });
    view.preview = previewAuthoritativeBackup(options.bundle, {
      config, revision: applyStatus.revision,
    });
    if (options.restore !== undefined) {
      view.restoreGuard = guardRestore(options.bundle, {
        config, revision: applyStatus.revision, pending: applyStatus.pending,
        ...(isPlainObject(options.restore) ? options.restore : {}),
      });
    }
  }
  return view;
}

module.exports = {
  UNAVAILABLE,
  SUPPORTED_CONFIG_SCHEMA,
  SUPPORTED_BUNDLE_SCHEMA,
  APPLY_STATUSES,
  // WP4
  buildTrafficCenter,
  aggregateTraffic: buildTrafficCenter,
  exportTraffic,
  exportTrafficCSV,
  exportTrafficJSON,
  quotaFor,
  // WP5
  detectVersionIncompatibility,
  guardRestore,
  validateRestoreCandidate: guardRestore,
  modelApplyStatus,
  transitionApplyStatus,
  exportConfigSecretSafe,
  buildConfigManagementView,
};
