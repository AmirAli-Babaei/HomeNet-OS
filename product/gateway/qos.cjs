// LAB_ONLY: pure QoS limit model (global / WAN / device / group). No tc, no
// device I/O. Canonical unit is Kbps (decimal: 1 Mbps = 1000 Kbps, matching
// link-rate convention). 0 / null max means unlimited; min is a guarantee.
'use strict';

const UNITS = Object.freeze({ bps: 0.001, kbps: 1, kbit: 1, kb: 1, mbps: 1000, mbit: 1000, mb: 1000, gbps: 1e6, gbit: 1e6, gb: 1e6 });
const SCOPES = Object.freeze(['global', 'wan', 'device', 'group']);
const PRIORITY_MIN = 1;
const PRIORITY_MAX = 10;

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
const err = (code, path, extra = {}) => ({ code, path, ...extra });

function toKbps(value, unit = 'kbps') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = UNITS[String(unit).toLowerCase()];
  if (factor === undefined) return null;
  return value * factor;
}
function fromKbps(kbps, unit = 'kbps') {
  if (typeof kbps !== 'number' || !Number.isFinite(kbps)) return null;
  const factor = UNITS[String(unit).toLowerCase()];
  if (factor === undefined) return null;
  return kbps / factor;
}
// Accepts "10Mbps", "512 kbps", "1.5Gbps", bare number = Kbps.
function parseRate(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (typeof input !== 'string') return null;
  const m = input.trim().match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?$/);
  if (!m) return null;
  return toKbps(Number(m[1]), m[2] || 'kbps');
}
function formatRate(kbps) {
  if (kbps === null || kbps === undefined) return 'unlimited';
  if (typeof kbps !== 'number' || !Number.isFinite(kbps) || kbps < 0) return null;
  if (kbps === 0) return 'unlimited';
  if (kbps >= 1e6) return `${trimNum(kbps / 1e6)} Gbps`;
  if (kbps >= 1000) return `${trimNum(kbps / 1000)} Mbps`;
  return `${trimNum(kbps)} Kbps`;
}
const trimNum = (n) => String(Math.round(n * 1000) / 1000);

// A limit may be: number (Kbps max), "10Mbps", {value,unit},
// {minKbps,maxKbps}, {min,max} where min/max are any of the scalar forms.
function normalizeLimit(limit) {
  if (limit === undefined || limit === null) return { minKbps: null, maxKbps: null };
  if (typeof limit === 'number' || typeof limit === 'string') {
    const kbps = parseRate(limit);
    return kbps === null ? null : { minKbps: null, maxKbps: kbps === 0 ? null : kbps };
  }
  if (!isPlainObject(limit)) return null;
  if ('value' in limit) {
    const kbps = toKbps(limit.value, limit.unit ?? 'kbps');
    return kbps === null ? null : { minKbps: null, maxKbps: kbps === 0 ? null : kbps };
  }
  const scalar = (v) => {
    if (v === undefined || v === null) return null;
    if (isPlainObject(v)) return toKbps(v.value, v.unit ?? 'kbps');
    return parseRate(v);
  };
  const min = 'minKbps' in limit ? scalar(limit.minKbps) : scalar(limit.min);
  const max = 'maxKbps' in limit ? scalar(limit.maxKbps) : scalar(limit.max);
  if (('minKbps' in limit || 'min' in limit) && limit.minKbps !== null && limit.min !== null && min === null) return null;
  if (('maxKbps' in limit || 'max' in limit) && limit.maxKbps !== null && limit.max !== null && max === null) return null;
  return { minKbps: min === 0 ? null : min, maxKbps: max === 0 ? null : max };
}

function validateLimit(limit, path, errors) {
  if (limit === undefined || limit === null) return null;
  // Reject negatives / bad units before normalization hides them.
  const rawValues = [];
  const collect = (v) => {
    if (typeof v === 'number') rawValues.push({ value: v, unit: 'kbps' });
    else if (typeof v === 'string') rawValues.push({ text: v });
    else if (isPlainObject(v) && 'value' in v) rawValues.push({ value: v.value, unit: v.unit ?? 'kbps' });
  };
  if (isPlainObject(limit) && !('value' in limit)) {
    collect(limit.minKbps ?? limit.min); collect(limit.maxKbps ?? limit.max);
  } else collect(limit);
  for (const raw of rawValues) {
    if (raw.text !== undefined) {
      if (parseRate(raw.text) === null) errors.push(err('INVALID_RATE', path, { value: raw.text }));
      else if (raw.text.trim().startsWith('-')) errors.push(err('NEGATIVE_RATE', path, { value: raw.text }));
    } else {
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) errors.push(err('INVALID_RATE', path, { value: raw.value ?? null }));
      else if (raw.value < 0) errors.push(err('NEGATIVE_RATE', path, { value: raw.value }));
      else if (UNITS[String(raw.unit).toLowerCase()] === undefined) errors.push(err('INVALID_UNIT', path, { unit: raw.unit }));
    }
  }
  const norm = normalizeLimit(limit);
  if (norm === null) { if (!errors.some((e) => e.path === path)) errors.push(err('INVALID_LIMIT', path)); return null; }
  if (norm.minKbps !== null && norm.maxKbps !== null && norm.minKbps > norm.maxKbps) {
    errors.push(err('MIN_EXCEEDS_MAX', path, { minKbps: norm.minKbps, maxKbps: norm.maxKbps }));
  }
  return norm;
}

function validateEntry(entry, scope, path, errors, warnings, refs) {
  if (!isPlainObject(entry)) { errors.push(err('INVALID_QOS_ENTRY', path)); return null; }
  if (scope !== 'global') {
    if (typeof entry.id !== 'string' || !entry.id) errors.push(err('MISSING_REF_ID', `${path}.id`));
    else if (refs) {
      const known = refs[`${scope}Ids`] ?? refs[`${scope}s`];
      if (known && !new Set(known).has(entry.id)) {
        errors.push(err('UNKNOWN_REF', `${path}.id`, { scope, id: entry.id }));
      }
    }
  }
  if (entry.priority !== undefined && entry.priority !== null
    && (!Number.isInteger(entry.priority) || entry.priority < PRIORITY_MIN || entry.priority > PRIORITY_MAX)) {
    errors.push(err('INVALID_PRIORITY', `${path}.priority`, { value: entry.priority }));
  }
  const down = validateLimit(entry.down ?? entry.download, `${path}.down`, errors);
  const up = validateLimit(entry.up ?? entry.upload, `${path}.up`, errors);
  if (!down && !up && entry.priority === undefined) warnings.push(err('EMPTY_QOS_ENTRY', path));
  return { scope, id: scope === 'global' ? null : entry.id ?? null, priority: entry.priority ?? null, down, up };
}

// qos: { enabled?, global:{down,up,priority?}, wans:[{id,...}],
//        devices:[{id,...}], groups:[{id,...}] }
// refs (optional): { wanIds, deviceIds, groupIds } — when supplied, unknown
// references are errors; when omitted, reference existence is not asserted.
function validateQosConfig(qos, refs = null) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(qos)) return { ok: false, errors: [err('INVALID_QOS', '')], warnings, normalized: null };
  if (qos.enabled !== undefined && typeof qos.enabled !== 'boolean') errors.push(err('INVALID_ENABLED', 'enabled'));
  const normalized = { enabled: qos.enabled !== false, global: null, wans: [], devices: [], groups: [] };
  if (qos.global !== undefined && qos.global !== null) {
    normalized.global = validateEntry(qos.global, 'global', 'global', errors, warnings, refs);
  }
  for (const [key, scope] of [['wans', 'wan'], ['devices', 'device'], ['groups', 'group']]) {
    const list = qos[key] ?? [];
    if (!Array.isArray(list)) { errors.push(err('INVALID_QOS_LIST', key)); continue; }
    const seen = new Set();
    const priorities = new Map();
    list.forEach((entry, i) => {
      const norm = validateEntry(entry, scope, `${key}[${i}]`, errors, warnings, refs);
      if (!norm) return;
      if (norm.id) {
        if (seen.has(norm.id)) errors.push(err('DUPLICATE_QOS_ENTRY', `${key}[${i}].id`, { scope, id: norm.id }));
        seen.add(norm.id);
      }
      if (norm.priority !== null) {
        if (priorities.has(norm.priority)) {
          warnings.push(err('DUPLICATE_PRIORITY', `${key}[${i}].priority`, { scope, priority: norm.priority, other: priorities.get(norm.priority) }));
        } else priorities.set(norm.priority, norm.id);
      }
      normalized[key].push(norm);
    });
  }
  // A device/group guarantee above the global cap can never be honoured.
  if (normalized.global) {
    for (const key of ['wans', 'devices', 'groups']) {
      for (const e of normalized[key]) {
        for (const dir of ['down', 'up']) {
          const gMax = normalized.global[dir]?.maxKbps;
          const eMin = e[dir]?.minKbps;
          if (gMax != null && eMin != null && eMin > gMax) {
            errors.push(err('MIN_EXCEEDS_GLOBAL_MAX', `${key}.${e.id}.${dir}`, { minKbps: eMin, globalMaxKbps: gMax }));
          }
        }
      }
    }
  }
  return { ok: errors.length === 0, errors, warnings, normalized };
}

const normalizeQos = (qos, refs = null) => validateQosConfig(qos, refs).normalized;

// Effective limit for one flow: max = tightest applicable cap,
// min = largest applicable guarantee; infeasible if min > max.
function effectiveLimit(qos, { deviceId = null, groupId = null, wanId = null } = {}, refs = null) {
  const { ok, errors, normalized } = validateQosConfig(qos, refs);
  if (!ok) return { ok: false, error: errors[0].code, errors };
  if (!normalized.enabled) return { ok: true, enabled: false, down: { minKbps: null, maxKbps: null }, up: { minKbps: null, maxKbps: null }, sources: {}, conflicts: [] };
  const applicable = [];
  if (normalized.global) applicable.push(normalized.global);
  const pick = (list, id) => { const hit = id && list.find((e) => e.id === id); if (hit) applicable.push(hit); return hit || null; };
  const wan = pick(normalized.wans, wanId);
  const group = pick(normalized.groups, groupId);
  const device = pick(normalized.devices, deviceId);
  const result = { ok: true, enabled: true, sources: {}, conflicts: [] };
  for (const dir of ['down', 'up']) {
    let min = null; let max = null; let minSrc = null; let maxSrc = null;
    for (const e of applicable) {
      const lim = e[dir];
      if (!lim) continue;
      const label = e.scope === 'global' ? 'global' : `${e.scope}:${e.id}`;
      if (lim.minKbps !== null && (min === null || lim.minKbps > min)) { min = lim.minKbps; minSrc = label; }
      if (lim.maxKbps !== null && (max === null || lim.maxKbps < max)) { max = lim.maxKbps; maxSrc = label; }
    }
    result[dir] = { minKbps: min, maxKbps: max };
    result.sources[dir] = { min: minSrc, max: maxSrc };
    if (min !== null && max !== null && min > max) {
      result.conflicts.push({ code: 'INFEASIBLE_LIMIT', direction: dir, minKbps: min, maxKbps: max, minSource: minSrc, maxSource: maxSrc });
    }
  }
  // Most specific priority wins: device > group > wan > global.
  const prio = [device, group, wan, normalized.global].find((e) => e && e.priority !== null);
  result.priority = prio ? prio.priority : null;
  result.prioritySource = prio ? (prio.scope === 'global' ? 'global' : `${prio.scope}:${prio.id}`) : null;
  if (result.conflicts.length) result.ok = false;
  return result;
}

module.exports = {
  UNITS, SCOPES, PRIORITY_MIN, PRIORITY_MAX,
  toKbps, fromKbps, parseRate, formatRate,
  normalizeLimit, validateQosConfig, normalizeQos, effectiveLimit,
};
