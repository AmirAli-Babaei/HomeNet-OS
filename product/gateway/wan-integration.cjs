// LAB_ONLY: WAN / Multi-WAN / bonding / accounting / quota integration logic.
// Pure, deterministic, dependency-free. No network, no modem, no routing,
// no shell. Real state and real apply exist only through an injected runtime
// adapter; with no adapter (or a missing/throwing adapter method) every
// runtime result is UNAVAILABLE -- never fabricated LIVE data and never a
// fake "applied". Preview/validate/classify/export never touch an adapter.
//
// Honesty rules enforced here:
//  * Provenance is LIVE only for a fresh, timestamped observation; older or
//    untimestamped data is STALE, absent/unusable data is UNAVAILABLE.
//  * Load-balancing and active-backup are NOT bonding and are never labelled
//    as true bonding. Only MPTCP and userspace tunnel aggregation can
//    aggregate a single flow, and only when their gates pass.
//  * Kernel support is never inferred from a device model name; unknown
//    kernel support fails closed (UNKNOWN, not allowed).
//  * Accounting never double-counts (sample-id idempotency, out-of-order
//    rejection, first sample is a baseline) and handles counter resets.
//  * Corrupt quota persistence loads as UNAVAILABLE, never silently zeroed.
'use strict';

const net = require('node:net');

const PROVENANCE = Object.freeze(['LIVE', 'STALE', 'UNAVAILABLE']);
const WAN_HEALTH = Object.freeze(['HEALTHY', 'DEGRADED', 'DOWN', 'UNKNOWN']);
const WAN_TYPES = Object.freeze(['fiber', 'dsl', 'cellular', 'ethernet', 'wifi', 'other']);
const MULTIWAN_MODES = Object.freeze(['single', 'failover', 'weighted', 'load-balancing', 'active-backup']);
const BONDING_MODES = Object.freeze(['mptcp', 'userspace', 'load-balancing', 'active-backup', 'disabled']);
const DEFAULT_STALE_AFTER_MS = 30000;
const DEFAULT_CLOCK_SKEW_MS = 300000;
const MAX_WANS = 8;
const MAX_SEEN_SAMPLE_IDS = 512;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// Bonding taxonomy. `isTrueBonding` means "can aggregate one flow across
// paths". Load-balancing spreads *different* flows; active-backup uses one
// path at a time. Neither may ever be presented as bonding.
const BONDING_MODE_INFO = Object.freeze({
  mptcp: Object.freeze({
    id: 'mptcp', label: 'MPTCP aggregation', transport: 'kernel-mptcp',
    isTrueBonding: true, aggregatesSingleFlow: true,
    requiresEndpoint: true, requiresKernelFeature: 'mptcp',
    note: 'Kernel Multipath TCP subflows to an MPTCP-capable endpoint.',
  }),
  userspace: Object.freeze({
    id: 'userspace', label: 'Userspace tunnel aggregation', transport: 'userspace-tunnel',
    isTrueBonding: true, aggregatesSingleFlow: true,
    requiresEndpoint: true, requiresKernelFeature: 'tun',
    note: 'Userspace tunnel/scheduler to a cooperating endpoint; not MPTCP.',
  }),
  'load-balancing': Object.freeze({
    id: 'load-balancing', label: 'Load balancing', transport: 'policy-routing',
    isTrueBonding: false, aggregatesSingleFlow: false,
    requiresEndpoint: false, requiresKernelFeature: 'multipathRouting',
    note: 'Distributes separate flows across WANs; a single flow stays on one WAN. Not bonding.',
  }),
  'active-backup': Object.freeze({
    id: 'active-backup', label: 'Active-backup failover', transport: 'failover',
    isTrueBonding: false, aggregatesSingleFlow: false,
    requiresEndpoint: false, requiresKernelFeature: null,
    note: 'One active WAN, others standby. Not bonding.',
  }),
  disabled: Object.freeze({
    id: 'disabled', label: 'Disabled', transport: 'none',
    isTrueBonding: false, aggregatesSingleFlow: false,
    requiresEndpoint: false, requiresKernelFeature: null, note: 'No aggregation.',
  }),
});
const BONDING_ALIASES = Object.freeze({
  'true-bonding': null, bonding: null, // ambiguous claims: must name a transport
  mptcp: 'mptcp', 'kernel-mptcp': 'mptcp',
  userspace: 'userspace', 'user-space': 'userspace', tunnel: 'userspace',
  'load-balancing': 'load-balancing', loadbalancing: 'load-balancing', lb: 'load-balancing',
  weighted: 'load-balancing', balance: 'load-balancing',
  'active-backup': 'active-backup', activebackup: 'active-backup', failover: 'active-backup',
  off: 'disabled', none: 'disabled', disabled: 'disabled', single: 'disabled',
});

const isPlainObject = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const clone = (v) => JSON.parse(JSON.stringify(v));
const str = (v, max = 128) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const intOrNull = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
const boolOrNull = (v) => (typeof v === 'boolean' ? v : null);
function parseTime(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string' && v) { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  return null;
}
const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());
function collector() {
  const errors = []; const warnings = []; const conflicts = [];
  const push = (list) => (path, code, message, severity) => {
    if (list.length < 100) list.push({ path, code, message, ...(severity ? { severity } : {}) });
  };
  return { errors, warnings, conflicts, error: push(errors), warn: push(warnings),
    conflict: (path, code, message, severity = 'error') => push(conflicts)(path, code, message, severity) };
}
function resolveNow(options) {
  const n = options && options.now;
  if (typeof n === 'function') { const v = parseTime(n()); if (v !== null) return v; }
  const v = parseTime(n);
  return v !== null ? v : Date.now();
}

/* ---------------- WAN state normalization + provenance ---------------- */

function normalizeHealth(raw, linkUp) {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (['healthy', 'up', 'online', 'ok', 'connected'].includes(s)) return 'HEALTHY';
  if (['degraded', 'unstable', 'warning'].includes(s)) return 'DEGRADED';
  if (['down', 'offline', 'disconnected', 'failed'].includes(s)) return 'DOWN';
  if (linkUp === true) return 'HEALTHY';
  if (linkUp === false) return 'DOWN';
  return 'UNKNOWN';
}

/**
 * normalizeWanState(raw, {now, staleAfterMs, clockSkewMs}) -> normalized WAN
 * with `provenance` LIVE|STALE|UNAVAILABLE, `ageMs`, `warnings:[codes]`.
 * Unknown/absent fields stay null; nothing is invented.
 */
function normalizeWanState(raw, options = {}) {
  const now = resolveNow(options);
  const staleAfterMs = Number.isFinite(options.staleAfterMs) && options.staleAfterMs >= 0
    ? options.staleAfterMs : DEFAULT_STALE_AFTER_MS;
  const skewMs = Number.isFinite(options.clockSkewMs) && options.clockSkewMs >= 0
    ? options.clockSkewMs : DEFAULT_CLOCK_SKEW_MS;
  const warnings = [];
  const base = {
    id: null, name: null, type: 'other', interfaceName: null, enabled: null,
    linkUp: null, health: 'UNKNOWN', ipv4: null, ipv6: null, gateway: null,
    dns: [], latencyMs: null, lossPercent: null,
    throughput: { downBps: null, upBps: null },
    counters: { rxBytes: null, txBytes: null },
    observedAt: null, ageMs: null, source: null,
    provenance: 'UNAVAILABLE', warnings,
  };
  if (!isPlainObject(raw)) { warnings.push('WAN_STATE_UNAVAILABLE'); return base; }
  const id = str(raw.id ?? raw.wanId, 64);
  if (!id || !ID_PATTERN.test(id)) { warnings.push('WAN_ID_INVALID'); return base; }
  base.id = id;
  base.name = str(raw.name ?? raw.label) ?? id;
  const type = typeof (raw.type ?? raw.kind) === 'string' ? (raw.type ?? raw.kind).toLowerCase() : 'other';
  base.type = WAN_TYPES.includes(type) ? type : 'other';
  if (!WAN_TYPES.includes(type)) warnings.push('WAN_TYPE_UNKNOWN');
  base.interfaceName = str(raw.interfaceName ?? raw.ifname ?? raw.interface, 64);
  base.enabled = boolOrNull(raw.enabled);
  base.source = str(raw.source, 64);

  const declaredUnavailable = raw.available === false
    || String(raw.status ?? '').toLowerCase() === 'unavailable';
  const observedAt = parseTime(raw.observedAt ?? raw.lastSeenAt ?? raw.updatedAt ?? raw.timestamp);
  base.observedAt = iso(observedAt);
  if (declaredUnavailable) {
    // Keep identity only; stale measurements must not pose as current values.
    warnings.push('WAN_DECLARED_UNAVAILABLE');
    return base;
  }

  base.linkUp = boolOrNull(raw.linkUp ?? raw.up ?? raw.connected);
  base.health = normalizeHealth(raw.health ?? raw.status, base.linkUp);
  for (const [field, val] of [['ipv4', raw.ipv4 ?? raw.ip], ['ipv6', raw.ipv6], ['gateway', raw.gateway]]) {
    const v = str(val, 64);
    if (v && net.isIP(v)) base[field] = v;
    else if (v) warnings.push(`INVALID_${field.toUpperCase()}`);
  }
  if (Array.isArray(raw.dns)) {
    base.dns = raw.dns.filter((d) => typeof d === 'string' && net.isIP(d.trim())).map((d) => d.trim()).slice(0, 4);
    if (base.dns.length !== raw.dns.length) warnings.push('INVALID_DNS_ENTRY');
  }
  base.latencyMs = numOrNull(raw.latencyMs ?? raw.rttMs);
  const loss = numOrNull(raw.lossPercent ?? raw.packetLossPercent);
  base.lossPercent = loss !== null && loss <= 100 ? loss : null;
  if (loss !== null && loss > 100) warnings.push('INVALID_LOSS_PERCENT');
  const tp = isPlainObject(raw.throughput) ? raw.throughput : {};
  base.throughput = { downBps: numOrNull(tp.downBps ?? raw.downBps), upBps: numOrNull(tp.upBps ?? raw.upBps) };
  const ct = isPlainObject(raw.counters) ? raw.counters : {};
  base.counters = {
    rxBytes: intOrNull(ct.rxBytes ?? raw.rxBytes),
    txBytes: intOrNull(ct.txBytes ?? raw.txBytes),
  };

  if (observedAt === null) {
    base.provenance = 'STALE'; // data present, freshness unproven
    warnings.push('OBSERVED_AT_MISSING');
  } else if (observedAt - now > skewMs) {
    base.provenance = 'STALE';
    base.ageMs = 0;
    warnings.push('CLOCK_SKEW_FUTURE_TIMESTAMP');
  } else {
    base.ageMs = Math.max(0, now - observedAt);
    base.provenance = base.ageMs <= staleAfterMs ? 'LIVE' : 'STALE';
    if (base.provenance === 'STALE') warnings.push('WAN_STATE_STALE');
  }
  return base;
}

function normalizeWanStates(rawList, options = {}) {
  if (!Array.isArray(rawList)) {
    return { provenance: 'UNAVAILABLE', wans: [], warnings: ['WAN_LIST_UNAVAILABLE'] };
  }
  const seen = new Set(); const wans = []; const warnings = [];
  for (const raw of rawList.slice(0, MAX_WANS)) {
    const wan = normalizeWanState(raw, options);
    if (wan.id && seen.has(wan.id)) { warnings.push(`DUPLICATE_WAN_ID:${wan.id}`); continue; }
    if (wan.id) seen.add(wan.id);
    wans.push(wan);
  }
  if (rawList.length > MAX_WANS) warnings.push('WAN_LIST_TRUNCATED');
  const provenance = wans.length === 0 ? 'UNAVAILABLE'
    : wans.every((w) => w.provenance === 'LIVE') ? 'LIVE'
      : wans.every((w) => w.provenance === 'UNAVAILABLE') ? 'UNAVAILABLE' : 'STALE';
  return { provenance, wans, warnings };
}

/* ---------------- Multi-WAN validate / conflict / preview ---------------- */

function normalizeMembers(input, c) {
  const raw = input.members ?? input.wans ?? input.interfaces;
  if (!Array.isArray(raw) || raw.length === 0) {
    c.error('members', 'MEMBERS_REQUIRED', 'members must be a non-empty array');
    return [];
  }
  if (raw.length > MAX_WANS) c.error('members', 'TOO_MANY_MEMBERS', `at most ${MAX_WANS} WAN members`);
  const seen = new Set();
  return raw.slice(0, MAX_WANS).map((m, i) => {
    const path = `members[${i}]`;
    if (!isPlainObject(m)) { c.error(path, 'INVALID_MEMBER', 'member must be an object'); return null; }
    const wanId = str(m.wanId ?? m.id, 64);
    if (!wanId || !ID_PATTERN.test(wanId)) c.error(`${path}.wanId`, 'INVALID_WAN_ID', 'wanId is required');
    else if (seen.has(wanId)) c.conflict(`${path}.wanId`, 'DUPLICATE_WAN', `WAN ${wanId} appears more than once`);
    else seen.add(wanId);
    const priority = m.priority === undefined ? i + 1 : m.priority;
    if (!Number.isInteger(priority) || priority < 1 || priority > 100) {
      c.error(`${path}.priority`, 'INVALID_PRIORITY', 'priority must be an integer 1-100 (lower wins)');
    }
    const weight = m.weight === undefined ? 1 : m.weight;
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || weight > 1000) {
      c.error(`${path}.weight`, 'INVALID_WEIGHT', 'weight must be a number 0-1000');
    }
    const role = m.role === undefined ? null : String(m.role).toLowerCase();
    if (role !== null && !['primary', 'backup', 'member'].includes(role)) {
      c.error(`${path}.role`, 'INVALID_ROLE', 'role must be primary, backup or member');
    }
    return {
      wanId, priority: Number.isInteger(priority) ? priority : null,
      weight: typeof weight === 'number' && Number.isFinite(weight) ? weight : null,
      enabled: m.enabled === undefined ? true : m.enabled === true,
      role,
    };
  }).filter(Boolean);
}

function normalizeFailover(input, c) {
  const f = isPlainObject(input.failover) ? input.failover : {};
  const out = {
    healthCheckIntervalMs: f.healthCheckIntervalMs ?? 5000,
    downThreshold: f.downThreshold ?? 3,       // consecutive failures -> down
    upThreshold: f.upThreshold ?? 2,           // consecutive successes -> up (hysteresis)
    hysteresisMs: f.hysteresisMs ?? 0,         // min time in a state before switching
    cooldownMs: f.cooldownMs ?? 30000,         // min time between switches / before failback
    failback: f.failback === undefined ? true : f.failback === true,
  };
  const range = (field, min, max, int = true) => {
    const v = out[field];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) {
      c.error(`failover.${field}`, 'INVALID_FAILOVER_VALUE', `${field} must be ${int ? 'an integer ' : ''}${min}-${max}`);
    }
  };
  range('healthCheckIntervalMs', 500, 300000);
  range('downThreshold', 1, 20); range('upThreshold', 1, 20);
  range('hysteresisMs', 0, 3600000); range('cooldownMs', 0, 3600000);
  return out;
}

/**
 * validateMultiWanConfig(input, {knownWanIds}) ->
 *   {ok, errors, warnings, conflicts, value|null}
 * Conflicts are cross-field contradictions (duplicate priority in failover,
 * primary/backup vs priority, weight where it cannot apply, flap-prone
 * hysteresis/cooldown, unknown/disabled WAN references, ...).
 */
function validateMultiWanConfig(input, options = {}) {
  const c = collector();
  if (!isPlainObject(input)) {
    return { ok: false, errors: [{ path: '', code: 'INVALID_CONFIG', message: 'config must be an object' }],
      warnings: [], conflicts: [], value: null };
  }
  let mode = typeof input.mode === 'string' ? input.mode.trim().toLowerCase() : '';
  if (mode === 'weighted') mode = 'weighted';
  if (['bonding', 'mptcp', 'userspace', 'true-bonding'].includes(mode)) {
    c.conflict('mode', 'BONDING_IS_NOT_MULTIWAN_MODE',
      'bonding is configured via the bonding config, not as a multi-WAN mode');
    mode = '';
  } else if (!MULTIWAN_MODES.includes(mode)) {
    c.error('mode', 'INVALID_MODE', `mode must be one of ${MULTIWAN_MODES.join(', ')}`);
  }
  const members = normalizeMembers(input, c);
  const failover = normalizeFailover(input, c);
  const enabled = members.filter((m) => m.enabled);
  const known = Array.isArray(options.knownWanIds) ? new Set(options.knownWanIds) : null;
  const knownStates = Array.isArray(options.wanStates)
    ? new Map(options.wanStates.map((w) => [w.id, w])) : null;

  members.forEach((m, i) => {
    if (known && m.wanId && !known.has(m.wanId)) {
      c.conflict(`members[${i}].wanId`, 'UNKNOWN_WAN', `WAN ${m.wanId} is not a known WAN`);
    }
    const st = knownStates && knownStates.get(m.wanId);
    if (st && st.enabled === false && m.enabled) {
      c.conflict(`members[${i}].wanId`, 'WAN_DISABLED', `WAN ${m.wanId} is disabled in WAN state`);
    }
  });

  if (mode === 'single' && enabled.length > 1) {
    c.conflict('members', 'SINGLE_WITH_MULTIPLE_ENABLED', 'single mode allows exactly one enabled WAN');
  }
  if (['failover', 'weighted', 'load-balancing', 'active-backup'].includes(mode) && enabled.length < 2) {
    c.conflict('members', 'NEEDS_TWO_ENABLED_WANS', `${mode} mode needs at least two enabled WANs`);
  }
  if (['failover', 'active-backup', 'single'].includes(mode)) {
    const byPriority = new Map();
    for (const m of enabled) {
      if (m.priority === null) continue;
      if (byPriority.has(m.priority)) {
        c.conflict('members', 'DUPLICATE_PRIORITY',
          `priority ${m.priority} is shared by ${byPriority.get(m.priority)} and ${m.wanId}; failover order would be ambiguous`);
      } else byPriority.set(m.priority, m.wanId);
    }
    if (enabled.some((m) => m.weight !== null && m.weight !== 1)) {
      c.conflict('members', 'WEIGHT_IGNORED_IN_FAILOVER',
        'weight has no effect in failover/active-backup/single mode', 'warning');
    }
  }
  if (['weighted', 'load-balancing'].includes(mode)) {
    if (enabled.some((m) => m.weight === 0)) {
      c.conflict('members', 'ZERO_WEIGHT_MEMBER', 'an enabled WAN with weight 0 receives no traffic', 'warning');
    }
    if (enabled.length > 0 && enabled.every((m) => !m.weight)) {
      c.conflict('members', 'ALL_WEIGHTS_ZERO', 'weighted mode needs at least one positive weight');
    }
  }
  const primaries = enabled.filter((m) => m.role === 'primary');
  if (primaries.length > 1) c.conflict('members', 'MULTIPLE_PRIMARY', 'more than one member is marked primary');
  if (primaries.length === 1 && enabled.length > 1) {
    const best = Math.min(...enabled.map((m) => m.priority ?? Infinity));
    if (primaries[0].priority !== best) {
      c.conflict('members', 'PRIMARY_NOT_HIGHEST_PRIORITY',
        `primary ${primaries[0].wanId} does not hold the lowest priority number`);
    }
  }
  if (enabled.some((m) => m.role === 'backup')
      && enabled.every((m) => m.role === 'backup')) {
    c.conflict('members', 'ALL_BACKUP_NO_PRIMARY', 'every enabled member is backup; nothing is primary');
  }
  // Hysteresis / cooldown coherence (flap guards).
  if (failover.upThreshold < 2 && failover.hysteresisMs === 0) {
    c.conflict('failover', 'WEAK_HYSTERESIS',
      'upThreshold 1 with no hysteresisMs lets one good probe trigger failback', 'warning');
  }
  if (failover.cooldownMs === 0 && failover.failback) {
    c.conflict('failover.cooldownMs', 'FAILBACK_WITHOUT_COOLDOWN',
      'failback with cooldownMs 0 risks flapping between WANs');
  }
  if (failover.cooldownMs > 0 && failover.cooldownMs < failover.healthCheckIntervalMs) {
    c.conflict('failover.cooldownMs', 'COOLDOWN_SHORTER_THAN_PROBE',
      'cooldownMs is shorter than one health-check interval', 'warning');
  }
  if (failover.hysteresisMs > 0 && failover.cooldownMs > 0
      && failover.hysteresisMs > failover.cooldownMs && failover.failback) {
    c.conflict('failover', 'HYSTERESIS_EXCEEDS_COOLDOWN',
      'hysteresisMs exceeds cooldownMs; effective failback delay is hysteresisMs', 'warning');
  }

  const hasErrorConflict = c.conflicts.some((x) => x.severity !== 'warning');
  const ok = c.errors.length === 0 && !hasErrorConflict;
  const ordered = [...enabled].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999)
    || String(a.wanId).localeCompare(String(b.wanId)));
  return {
    ok, errors: c.errors, warnings: c.warnings, conflicts: c.conflicts,
    value: ok ? {
      mode, members, enabledWanIds: enabled.map((m) => m.wanId),
      failoverOrder: ordered.map((m) => m.wanId), failover,
      isBonding: false, // multi-WAN routing is never bonding
    } : null,
  };
}

function detectMultiWanConflicts(input, options = {}) {
  return validateMultiWanConfig(input, options).conflicts;
}

/**
 * previewMultiWan(input, wanStates, {now, allowStale}) -> dry-run result.
 * Never applies anything: {applied:false, dryRun:true, ...}. STALE WANs are
 * ineligible unless allowStale; UNAVAILABLE/DOWN/disabled are always out.
 */
function previewMultiWan(input, wanStates, options = {}) {
  const states = Array.isArray(wanStates) ? wanStates : [];
  const byId = new Map(states.map((w) => [w.id, w]));
  // Config validity only; per-WAN state problems become exclusions below.
  const v = validateMultiWanConfig(input);
  const base = { applied: false, dryRun: true, ok: v.ok, errors: v.errors,
    conflicts: v.conflicts, warnings: v.warnings, mode: v.value ? v.value.mode : null,
    selectedWanId: null, shares: [], excluded: [], status: 'UNAVAILABLE', reason: null };
  if (!v.ok) { base.reason = 'INVALID_CONFIG'; return base; }
  const eligible = []; const excluded = [];
  for (const m of v.value.members) {
    const st = byId.get(m.wanId);
    let reason = null;
    if (!m.enabled) reason = 'MEMBER_DISABLED';
    else if (!st) reason = 'WAN_STATE_UNAVAILABLE';
    else if (st.provenance === 'UNAVAILABLE') reason = 'WAN_STATE_UNAVAILABLE';
    else if (st.provenance === 'STALE' && !options.allowStale) reason = 'WAN_STATE_STALE';
    else if (st.enabled === false) reason = 'WAN_DISABLED';
    else if (st.health === 'DOWN' || st.linkUp === false) reason = 'WAN_DOWN';
    else if (st.health === 'UNKNOWN') reason = 'WAN_HEALTH_UNKNOWN';
    if (reason) excluded.push({ wanId: m.wanId, reason });
    else eligible.push({ member: m, state: st });
  }
  base.excluded = excluded;
  if (eligible.length === 0) { base.reason = 'NO_ELIGIBLE_WAN'; return base; }
  const ordered = [...eligible].sort((a, b) => a.member.priority - b.member.priority
    || String(a.member.wanId).localeCompare(String(b.member.wanId)));
  base.status = 'READY';
  base.failoverOrder = ordered.map((e) => e.member.wanId);
  if (['weighted', 'load-balancing'].includes(v.value.mode)) {
    const total = eligible.reduce((s, e) => s + e.member.weight, 0);
    base.shares = ordered.map((e) => ({
      wanId: e.member.wanId, weight: e.member.weight,
      sharePercent: total > 0 ? Math.round((e.member.weight / total) * 10000) / 100 : 0,
      provenance: e.state.provenance,
    })).filter((s) => s.weight > 0);
    base.selectedWanId = base.shares.length ? base.shares[0].wanId : null;
    if (!base.shares.length) { base.status = 'UNAVAILABLE'; base.reason = 'ALL_WEIGHTS_ZERO'; }
  } else {
    base.selectedWanId = ordered[0].member.wanId;
    base.shares = [{ wanId: base.selectedWanId, weight: ordered[0].member.weight,
      sharePercent: 100, provenance: ordered[0].state.provenance }];
  }
  base.degraded = ordered[0].state.health === 'DEGRADED' || eligible.length < v.value.enabledWanIds.length;
  return base;
}

/* ---------------- Bonding distinction + kernel gate ---------------- */

function parseKernelVersion(v) {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}
const versionAtLeast = (v, maj, min) => v && (v[0] > maj || (v[0] === maj && v[1] >= min));

/**
 * kernelSupportGate(mode, kernel) -> {allowed, status, feature, reasons}
 * kernel: {version:'5.10.1', features:{mptcp, tun, multipathRouting, bonding}}
 * Feature values: true / false / anything else = unknown. Unknown fails
 * closed. A device/model field is deliberately ignored: model names prove
 * nothing about a running kernel. MPTCP needs feature true, or (when the
 * feature is unknown) an upstream kernel >= 5.6 -- and even then only as
 * "version-plausible", reported with a reason; explicit false always blocks.
 */
function kernelSupportGate(mode, kernel) {
  const info = BONDING_MODE_INFO[mode];
  if (!info) return { allowed: false, status: 'UNSUPPORTED', feature: null, reasons: ['UNKNOWN_BONDING_MODE'] };
  const feature = info.requiresKernelFeature;
  if (!feature) return { allowed: true, status: 'SUPPORTED', feature: null, reasons: [] };
  const k = isPlainObject(kernel) ? kernel : {};
  const features = isPlainObject(k.features) ? k.features : k;
  const declared = features[feature];
  if (declared === true) return { allowed: true, status: 'SUPPORTED', feature, reasons: [] };
  if (declared === false) {
    return { allowed: false, status: 'UNSUPPORTED', feature, reasons: [`KERNEL_FEATURE_DISABLED:${feature}`] };
  }
  const version = parseKernelVersion(k.version ?? k.kernelVersion);
  if (feature === 'mptcp' && version) {
    return versionAtLeast(version, 5, 6)
      ? { allowed: true, status: 'SUPPORTED', feature, reasons: ['MPTCP_INFERRED_FROM_KERNEL_VERSION>=5.6'] }
      : { allowed: false, status: 'UNSUPPORTED', feature, reasons: ['KERNEL_TOO_OLD_FOR_MPTCP:<5.6'] };
  }
  return { allowed: false, status: 'UNKNOWN', feature, reasons: [`KERNEL_SUPPORT_UNKNOWN:${feature}`] };
}

function normalizeBondingMode(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  if (key in BONDING_ALIASES) return BONDING_ALIASES[key]; // null = ambiguous claim
  return BONDING_MODES.includes(key) ? key : null;
}

/**
 * classifyBondingMode(mode) -> descriptor. The label for load-balancing /
 * active-backup never claims bonding; `isTrueBonding` is false for them.
 */
function classifyBondingMode(rawMode) {
  const mode = normalizeBondingMode(rawMode);
  if (!mode) {
    return { mode: null, label: 'Unknown', isTrueBonding: false, aggregatesSingleFlow: false,
      ambiguous: true, note: 'Name a transport: mptcp, userspace, load-balancing or active-backup.' };
  }
  return { mode, ...BONDING_MODE_INFO[mode], ambiguous: false };
}

/**
 * validateBondingConfig(input, {kernel}) ->
 * {ok, errors, warnings, conflicts, value|null}
 * value.effectiveLabel only says aggregation when the gate passes; a blocked
 * MPTCP/userspace config is not relabelled as working bonding.
 */
function validateBondingConfig(input, options = {}) {
  const c = collector();
  if (!isPlainObject(input)) {
    return { ok: false, errors: [{ path: '', code: 'INVALID_CONFIG', message: 'config must be an object' }],
      warnings: [], conflicts: [], value: null };
  }
  const rawMode = input.mode ?? input.type;
  const mode = normalizeBondingMode(rawMode);
  if (!mode) {
    c.error('mode', 'AMBIGUOUS_OR_UNKNOWN_BONDING_MODE',
      'mode must name a transport: mptcp, userspace, load-balancing, active-backup or disabled ("bonding" alone is ambiguous)');
  }
  const info = mode ? BONDING_MODE_INFO[mode] : null;
  if (input.claimTrueBonding === true && info && !info.isTrueBonding) {
    c.conflict('mode', 'LOAD_BALANCING_IS_NOT_BONDING',
      `${info.label} does not aggregate a single flow and must not be labelled true bonding`);
  }
  const membersRaw = input.members ?? input.wanIds ?? [];
  const memberIds = Array.isArray(membersRaw)
    ? membersRaw.map((m) => (isPlainObject(m) ? str(m.wanId ?? m.id, 64) : str(m, 64))).filter(Boolean)
    : [];
  if (mode && mode !== 'disabled') {
    if (memberIds.length < 2) c.error('members', 'NEEDS_TWO_MEMBERS', `${mode} needs at least two WAN members`);
    if (new Set(memberIds).size !== memberIds.length) c.conflict('members', 'DUPLICATE_MEMBER', 'duplicate bonding member');
    if (memberIds.some((id) => !ID_PATTERN.test(id))) c.error('members', 'INVALID_WAN_ID', 'member ids must be valid WAN ids');
  }
  let endpoint = null;
  if (info && info.requiresEndpoint) {
    const ep = isPlainObject(input.endpoint) ? input.endpoint : null;
    const host = ep ? str(ep.host, 253) : str(input.endpoint, 253);
    const port = ep ? ep.port : input.endpointPort;
    if (!host) c.error('endpoint.host', 'ENDPOINT_REQUIRED', `${mode} aggregation requires a cooperating endpoint`);
    else if (!net.isIP(host) && !/^[A-Za-z0-9.-]+$/.test(host)) c.error('endpoint.host', 'INVALID_ENDPOINT_HOST', 'endpoint host is invalid');
    if (port !== undefined && port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
      c.error('endpoint.port', 'INVALID_ENDPOINT_PORT', 'endpoint port must be 1-65535');
    }
    endpoint = host ? { host, port: Number.isInteger(port) ? port : null } : null;
  }
  const gate = mode ? kernelSupportGate(mode, options.kernel ?? input.kernel)
    : { allowed: false, status: 'UNKNOWN', feature: null, reasons: ['UNKNOWN_BONDING_MODE'] };
  if (mode && mode !== 'disabled' && !gate.allowed) {
    c.conflict('kernel', gate.status === 'UNKNOWN' ? 'KERNEL_SUPPORT_UNKNOWN' : 'KERNEL_UNSUPPORTED',
      `kernel gate blocks ${mode}: ${gate.reasons.join(', ')}`);
  }
  const ok = c.errors.length === 0 && !c.conflicts.some((x) => x.severity !== 'warning');
  return {
    ok, errors: c.errors, warnings: c.warnings, conflicts: c.conflicts,
    value: ok ? {
      mode, label: info.label, effectiveLabel: info.label,
      isTrueBonding: info.isTrueBonding, aggregatesSingleFlow: info.aggregatesSingleFlow,
      transport: info.transport, members: memberIds, endpoint, kernelGate: gate, note: info.note,
    } : null,
    classification: classifyBondingMode(rawMode), kernelGate: gate,
  };
}

/* ---------------- Accounting: reset / double-count guard / export ---------------- */

function createAccountingLedger() {
  return { version: 1, subjects: {}, seenSampleIds: [] };
}
function subjectKey(sample) {
  return `${sample.subjectId}|${sample.wanId ?? ''}`;
}
function counterDelta(prev, curr, { bootChanged, counterBits }) {
  if (curr >= prev) return { delta: curr - prev, event: null };
  // Counter went backwards.
  if (counterBits === 32 || counterBits === 64) {
    const modulus = 2 ** counterBits;
    // Plausible wrap only when previous was in the top half of the range.
    if (prev > modulus / 2) return { delta: (modulus - prev) + curr, event: 'COUNTER_WRAP' };
  }
  if (bootChanged) return { delta: curr, event: 'COUNTER_RESET' }; // restarted from ~0
  // Same boot, no wrap: ambiguous (reset without boot id, or corrupt sample).
  // Count nothing rather than double-counting; caller rebases.
  return { delta: 0, event: 'COUNTER_DECREASE_SAME_BOOT' };
}

/**
 * applyCounterSample(ledger, sample) -> {ledger:newLedger, counted, delta,
 * events:[codes]}. Pure: input ledger is not mutated.
 * sample: {sampleId, subjectId, wanId?, rxBytes, txBytes, observedAt,
 *          bootId?, counterBits? 32|64, countInitial?}
 */
function applyCounterSample(ledger, sample) {
  const next = isPlainObject(ledger) && isPlainObject(ledger.subjects)
    ? clone(ledger) : createAccountingLedger();
  if (!Array.isArray(next.seenSampleIds)) next.seenSampleIds = [];
  const reject = (code) => ({ ledger: next, counted: false, delta: { rxBytes: 0, txBytes: 0 }, events: [code] });
  if (!isPlainObject(sample)) return reject('INVALID_SAMPLE');
  const subjectId = str(sample.subjectId ?? sample.deviceId, 64);
  const sampleId = str(sample.sampleId ?? sample.id, 128);
  const rx = intOrNull(sample.rxBytes); const tx = intOrNull(sample.txBytes);
  const observedAt = parseTime(sample.observedAt ?? sample.timestamp);
  if (!subjectId || rx === null || tx === null || observedAt === null) return reject('INVALID_SAMPLE');
  if (sampleId && next.seenSampleIds.includes(sampleId)) return reject('DUPLICATE_SAMPLE');
  const wanId = str(sample.wanId, 64);
  const key = subjectKey({ subjectId, wanId });
  const prev = next.subjects[key] ?? null;
  if (prev && observedAt <= prev.lastObservedAtMs) return reject('OUT_OF_ORDER_SAMPLE');

  const events = [];
  let deltaRx = 0; let deltaTx = 0; let resets = prev ? prev.resets : 0;
  if (!prev) {
    events.push('BASELINE');
    if (sample.countInitial === true) { deltaRx = rx; deltaTx = tx; events.push('INITIAL_COUNTED'); }
  } else {
    const bootChanged = Boolean(sample.bootId && prev.bootId && sample.bootId !== prev.bootId);
    const opts = { bootChanged, counterBits: sample.counterBits };
    const dr = counterDelta(prev.lastCounter.rxBytes, rx, opts);
    const dt = counterDelta(prev.lastCounter.txBytes, tx, opts);
    deltaRx = dr.delta; deltaTx = dt.delta;
    for (const e of [dr.event, dt.event]) if (e && !events.includes(e)) events.push(e);
    if (events.includes('COUNTER_RESET')) resets += 1;
  }
  next.subjects[key] = {
    subjectId, wanId,
    rxBytesTotal: (prev ? prev.rxBytesTotal : 0) + deltaRx,
    txBytesTotal: (prev ? prev.txBytesTotal : 0) + deltaTx,
    samples: (prev ? prev.samples : 0) + 1,
    resets,
    bootId: str(sample.bootId, 128) ?? (prev ? prev.bootId : null),
    lastCounter: { rxBytes: rx, txBytes: tx },
    lastObservedAtMs: observedAt,
    lastObservedAt: iso(observedAt),
  };
  if (sampleId) {
    next.seenSampleIds.push(sampleId);
    if (next.seenSampleIds.length > MAX_SEEN_SAMPLE_IDS) {
      next.seenSampleIds = next.seenSampleIds.slice(-MAX_SEEN_SAMPLE_IDS);
    }
  }
  return { ledger: next, counted: true, delta: { rxBytes: deltaRx, txBytes: deltaTx }, events };
}

function accountingRows(ledger) {
  const subjects = isPlainObject(ledger) && isPlainObject(ledger.subjects) ? ledger.subjects : {};
  return Object.values(subjects)
    .filter(isPlainObject)
    .map((s) => ({
      subjectId: s.subjectId ?? null, wanId: s.wanId ?? null,
      rxBytes: intOrNull(s.rxBytesTotal) ?? 0, txBytes: intOrNull(s.txBytesTotal) ?? 0,
      totalBytes: (intOrNull(s.rxBytesTotal) ?? 0) + (intOrNull(s.txBytesTotal) ?? 0),
      samples: intOrNull(s.samples) ?? 0, resets: intOrNull(s.resets) ?? 0,
      lastObservedAt: s.lastObservedAt ?? null,
    }))
    .sort((a, b) => String(a.subjectId).localeCompare(String(b.subjectId))
      || String(a.wanId).localeCompare(String(b.wanId)));
}
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula-injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function exportAccountingCSV(ledger) {
  const header = 'subjectId,wanId,rxBytes,txBytes,totalBytes,samples,resets,lastObservedAt';
  const lines = accountingRows(ledger).map((r) => [r.subjectId, r.wanId, r.rxBytes, r.txBytes,
    r.totalBytes, r.samples, r.resets, r.lastObservedAt].map(csvCell).join(','));
  return [header, ...lines].join('\n') + '\n';
}
function exportAccountingJSON(ledger, options = {}) {
  const rows = accountingRows(ledger);
  return JSON.stringify({
    version: 1, generatedAt: iso(resolveNow(options)), rows,
    totals: {
      rxBytes: rows.reduce((s, r) => s + r.rxBytes, 0),
      txBytes: rows.reduce((s, r) => s + r.txBytes, 0),
      totalBytes: rows.reduce((s, r) => s + r.totalBytes, 0),
    },
  }, null, 2) + '\n';
}
function exportAccounting(ledger, format = 'json', options = {}) {
  if (format === 'csv') return exportAccountingCSV(ledger);
  if (format === 'json') return exportAccountingJSON(ledger, options);
  throw new RangeError(`unsupported accounting export format: ${format}`);
}

/* ---------------- Quota persistence shape + warning thresholds ---------------- */

const DEFAULT_WARNING_THRESHOLDS = Object.freeze([50, 80, 95]);
const QUOTA_PERIODS = Object.freeze(['daily', 'weekly', 'monthly', 'custom']);

function normalizeThresholds(raw, c, path) {
  if (raw === undefined || raw === null) return [...DEFAULT_WARNING_THRESHOLDS];
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 10) {
    c.error(path, 'INVALID_WARNING_THRESHOLDS', 'warningThresholds must be an array of 1-10 percents');
    return [...DEFAULT_WARNING_THRESHOLDS];
  }
  const out = [];
  for (const t of raw) {
    if (typeof t !== 'number' || !Number.isFinite(t) || t <= 0 || t >= 100) {
      c.error(path, 'INVALID_WARNING_THRESHOLD', 'each warning threshold must be a percent >0 and <100');
    } else out.push(t);
  }
  const sorted = [...new Set(out)].sort((a, b) => a - b);
  if (sorted.length !== raw.length || sorted.some((v, i) => v !== raw[i])) {
    c.warn(path, 'WARNING_THRESHOLDS_NORMALIZED', 'warning thresholds were sorted and de-duplicated');
  }
  return sorted.length ? sorted : [...DEFAULT_WARNING_THRESHOLDS];
}

/**
 * Persisted quota shape (version 1):
 * {version:1, quotas:[{id, subjectId, wanId, limitBytes, usedBytes, period,
 *   periodStart, resetAt, warningThresholds:[50,80,95], action, updatedAt}]}
 * validateQuotaPersistence(raw) -> {ok, errors, warnings, value|null,
 *   provenance} -- corrupt input is UNAVAILABLE with value null; usage is
 *   never silently reset to zero.
 */
function validateQuotaPersistence(raw) {
  const c = collector();
  const fail = () => ({ ok: false, errors: c.errors, warnings: c.warnings, value: null, provenance: 'UNAVAILABLE' });
  let doc = raw;
  if (typeof raw === 'string') {
    try { doc = JSON.parse(raw); } catch { c.error('', 'QUOTA_PERSISTENCE_CORRUPT', 'persisted quota JSON does not parse'); return fail(); }
  }
  if (!isPlainObject(doc)) { c.error('', 'QUOTA_PERSISTENCE_INVALID', 'persisted quota must be an object'); return fail(); }
  if (doc.version !== 1) c.error('version', 'UNSUPPORTED_QUOTA_VERSION', 'quota persistence version must be 1');
  if (!Array.isArray(doc.quotas)) { c.error('quotas', 'QUOTAS_REQUIRED', 'quotas must be an array'); return fail(); }
  const seen = new Set(); const quotas = [];
  doc.quotas.forEach((q, i) => {
    const path = `quotas[${i}]`;
    if (!isPlainObject(q)) { c.error(path, 'INVALID_QUOTA', 'quota must be an object'); return; }
    const id = str(q.id, 64); const subjectId = str(q.subjectId ?? q.deviceId ?? q.targetId, 64);
    if (!id || !ID_PATTERN.test(id)) c.error(`${path}.id`, 'INVALID_QUOTA_ID', 'quota id is required');
    else if (seen.has(id)) c.error(`${path}.id`, 'DUPLICATE_QUOTA_ID', `duplicate quota id ${id}`);
    else seen.add(id);
    if (!subjectId) c.error(`${path}.subjectId`, 'SUBJECT_REQUIRED', 'subjectId is required');
    const limitBytes = intOrNull(q.limitBytes);
    const usedBytes = intOrNull(q.usedBytes);
    if (limitBytes === null || limitBytes <= 0) c.error(`${path}.limitBytes`, 'INVALID_LIMIT', 'limitBytes must be a positive integer');
    if (usedBytes === null) c.error(`${path}.usedBytes`, 'INVALID_USED', 'usedBytes must be a non-negative integer');
    const period = typeof q.period === 'string' ? q.period.toLowerCase() : 'monthly';
    if (!QUOTA_PERIODS.includes(period)) c.error(`${path}.period`, 'INVALID_PERIOD', `period must be one of ${QUOTA_PERIODS.join(', ')}`);
    const periodStart = parseTime(q.periodStart); const resetAt = parseTime(q.resetAt ?? q.periodEnd);
    if (resetAt === null) c.error(`${path}.resetAt`, 'RESET_AT_REQUIRED', 'resetAt timestamp is required');
    if (periodStart !== null && resetAt !== null && resetAt <= periodStart) {
      c.error(`${path}.resetAt`, 'RESET_BEFORE_PERIOD_START', 'resetAt must be after periodStart');
    }
    const action = typeof q.action === 'string' ? q.action.toLowerCase() : 'notify';
    if (!['notify', 'block', 'reduce'].includes(action)) c.error(`${path}.action`, 'INVALID_ACTION', 'action must be notify, block or reduce');
    quotas.push({
      id, subjectId, wanId: str(q.wanId, 64),
      limitBytes, usedBytes, // usedBytes may exceed limit: that is EXCEEDED, not corrupt
      period, periodStart: iso(periodStart), resetAt: iso(resetAt),
      warningThresholds: normalizeThresholds(q.warningThresholds, c, `${path}.warningThresholds`),
      action, updatedAt: iso(parseTime(q.updatedAt)),
    });
  });
  if (c.errors.length) return fail();
  // Shape-valid persisted data is not a live observation.
  return { ok: true, errors: [], warnings: c.warnings, value: { version: 1, quotas }, provenance: 'STALE' };
}
const serializeQuotaPersistence = (value) => {
  const v = validateQuotaPersistence(value);
  if (!v.ok) throw new TypeError(`cannot serialize invalid quota persistence: ${v.errors.map((e) => e.code).join(',')}`);
  return JSON.stringify(v.value, null, 2) + '\n';
};
const deserializeQuotaPersistence = (text) => validateQuotaPersistence(text);

/** evaluateQuota(quota, {now}) -> status OK|WARNING|EXCEEDED|RESET_DUE|UNAVAILABLE */
function evaluateQuota(quota, options = {}) {
  const now = resolveNow(options);
  const unavailable = { status: 'UNAVAILABLE', percentUsed: null, remainingBytes: null,
    crossedThresholds: [], highestCrossedThreshold: null, nextThreshold: null, provenance: 'UNAVAILABLE' };
  if (!isPlainObject(quota)) return unavailable;
  const limit = intOrNull(quota.limitBytes); const used = intOrNull(quota.usedBytes);
  if (!limit || used === null) return unavailable;
  const c = collector();
  const thresholds = normalizeThresholds(quota.warningThresholds, c, 'warningThresholds');
  if (c.errors.length) return unavailable;
  const percentUsed = Math.round((used / limit) * 10000) / 100;
  const crossed = thresholds.filter((t) => percentUsed >= t);
  const resetAt = parseTime(quota.resetAt);
  let status = 'OK';
  if (resetAt !== null && now >= resetAt) status = 'RESET_DUE'; // never auto-zero here
  else if (used >= limit) status = 'EXCEEDED';
  else if (crossed.length) status = 'WARNING';
  return {
    status, percentUsed, usedBytes: used, limitBytes: limit,
    remainingBytes: Math.max(0, limit - used),
    crossedThresholds: crossed,
    highestCrossedThreshold: crossed.length ? crossed[crossed.length - 1] : null,
    nextThreshold: thresholds.find((t) => percentUsed < t) ?? null,
    warningThresholds: thresholds, resetAt: iso(resetAt),
    provenance: PROVENANCE.includes(quota.provenance) ? quota.provenance : 'STALE',
  };
}

/* ---------------- Injected runtime adapter (UNAVAILABLE by default) ---------------- */

const unavailable = (code, extra = {}) => ({
  ok: false, status: 'UNAVAILABLE', provenance: 'UNAVAILABLE', applied: false, code, ...extra,
});

/**
 * createWanIntegration({adapter, now, staleAfterMs})
 * Adapter contract (all optional, sync or async):
 *   getWanStates() -> raw WAN array | {wans:[...]}
 *   getKernelSupport() -> {version, features:{...}}
 *   applyMultiWan(value) / applyBonding(value) -> {ok:true,...}
 * Missing adapter/method or a throwing adapter => UNAVAILABLE, applied:false.
 * Validation/kernel-gate failures never reach the adapter.
 */
function createWanIntegration(options = {}) {
  const adapter = isPlainObject(options.adapter) || (options.adapter && typeof options.adapter === 'object')
    ? options.adapter : null;
  const nowOpt = () => ({ now: resolveNow(options), staleAfterMs: options.staleAfterMs });

  async function callAdapter(method, ...args) {
    if (!adapter || typeof adapter[method] !== 'function') {
      return { ok: false, code: 'RUNTIME_ADAPTER_UNAVAILABLE' };
    }
    try { return { ok: true, value: await adapter[method](...args) }; }
    catch { return { ok: false, code: 'RUNTIME_ADAPTER_ERROR' }; } // message not leaked
  }

  return {
    hasRuntimeAdapter: Boolean(adapter),
    normalizeWanState: (raw) => normalizeWanState(raw, nowOpt()),
    validateMultiWanConfig, previewMultiWan, validateBondingConfig,
    classifyBondingMode, kernelSupportGate,
    applyCounterSample, exportAccounting, validateQuotaPersistence, evaluateQuota,

    async getWanStates() {
      const r = await callAdapter('getWanStates');
      if (!r.ok) return { ...unavailable(r.code), wans: [], warnings: [r.code] };
      const list = Array.isArray(r.value) ? r.value
        : isPlainObject(r.value) && Array.isArray(r.value.wans) ? r.value.wans : null;
      if (!list) return { ...unavailable('RUNTIME_ADAPTER_BAD_RESPONSE'), wans: [], warnings: ['RUNTIME_ADAPTER_BAD_RESPONSE'] };
      const normalized = normalizeWanStates(list, nowOpt());
      return { ok: normalized.provenance !== 'UNAVAILABLE', status: normalized.provenance, ...normalized };
    },

    async getKernelSupport() {
      const r = await callAdapter('getKernelSupport');
      if (!r.ok || !isPlainObject(r.value)) {
        return { ...unavailable(r.ok ? 'RUNTIME_ADAPTER_BAD_RESPONSE' : r.code), kernel: null };
      }
      return { ok: true, status: 'LIVE', provenance: 'LIVE', kernel: r.value };
    },

    async applyMultiWan(config) {
      const v = validateMultiWanConfig(config);
      if (!v.ok) return { ok: false, status: 'INVALID', applied: false, code: 'INVALID_CONFIG',
        errors: v.errors, conflicts: v.conflicts };
      const r = await callAdapter('applyMultiWan', v.value);
      if (!r.ok) return unavailable(r.code, { value: v.value });
      if (!isPlainObject(r.value) || r.value.ok !== true) {
        return unavailable('RUNTIME_ADAPTER_BAD_RESPONSE', { value: v.value });
      }
      return { ok: true, status: 'APPLIED', provenance: 'LIVE', applied: true, value: v.value, adapterResult: r.value };
    },

    async applyBonding(config, kernelOverride) {
      let kernel = kernelOverride ?? (isPlainObject(config) ? config.kernel : undefined);
      if (kernel === undefined) {
        const ks = await this.getKernelSupport();
        kernel = ks.kernel ?? undefined; // unknown kernel -> gate fails closed
      }
      const v = validateBondingConfig(config, { kernel });
      if (!v.ok) return { ok: false, status: 'INVALID', applied: false, code: 'INVALID_CONFIG',
        errors: v.errors, conflicts: v.conflicts, kernelGate: v.kernelGate, classification: v.classification };
      if (v.value.mode === 'disabled') {
        return { ok: true, status: 'DISABLED', provenance: 'UNAVAILABLE', applied: false, value: v.value };
      }
      const r = await callAdapter('applyBonding', v.value);
      if (!r.ok) return unavailable(r.code, { value: v.value });
      if (!isPlainObject(r.value) || r.value.ok !== true) {
        return unavailable('RUNTIME_ADAPTER_BAD_RESPONSE', { value: v.value });
      }
      return { ok: true, status: 'APPLIED', provenance: 'LIVE', applied: true, value: v.value, adapterResult: r.value };
    },
  };
}

module.exports = {
  PROVENANCE, WAN_HEALTH, WAN_TYPES, MULTIWAN_MODES, BONDING_MODES, BONDING_MODE_INFO,
  DEFAULT_STALE_AFTER_MS, DEFAULT_WARNING_THRESHOLDS, QUOTA_PERIODS, MAX_WANS,
  normalizeWanState, normalizeWanStates,
  validateMultiWanConfig, detectMultiWanConflicts, previewMultiWan,
  normalizeBondingMode, classifyBondingMode, validateBondingConfig, kernelSupportGate,
  createAccountingLedger, applyCounterSample, accountingRows,
  exportAccounting, exportAccountingCSV, exportAccountingJSON,
  validateQuotaPersistence, serializeQuotaPersistence, deserializeQuotaPersistence, evaluateQuota,
  createWanIntegration,
};
