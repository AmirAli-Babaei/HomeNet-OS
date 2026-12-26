// LAB_ONLY: pure device/group configuration model. No device I/O, no network,
// no persistence. Configured state (what the operator declared) is kept strictly
// separate from observed state (what a probe reported); missing observation is
// UNAVAILABLE, never fabricated as offline/empty.
'use strict';

const DEVICE_POLICIES = Object.freeze(['default', 'allow', 'restricted', 'block']);
const POLICY_RANK = { default: 0, allow: 1, restricted: 2, block: 3 };
const PRIORITY_MIN = 1; // 1 = highest
const PRIORITY_MAX = 10;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// Fields a group can supply and a device may override.
const INHERITABLE = ['policy', 'priority', 'downKbit', 'upKbit', 'dailyBytes', 'monthlyBytes', 'schedule', 'blocked'];

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const err = (code, path, extra = {}) => ({ code, path, ...extra });

function normalizeMac(mac) {
  if (typeof mac !== 'string') return null;
  const hex = mac.trim().toLowerCase().replace(/[:.-]/g, '');
  if (!/^[0-9a-f]{12}$/.test(hex)) return null;
  return hex.match(/../g).join(':');
}
const isValidMac = (mac) => normalizeMac(mac) !== null;

function isValidIpv4(ip) {
  if (typeof ip !== 'string') return false;
  const parts = ip.split('.');
  return parts.length === 4 && parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255);
}

function validateName(name, path, errors) {
  if (typeof name !== 'string' || !name.trim()) errors.push(err('MISSING_NAME', path));
  else if (name.trim().length > 64) errors.push(err('NAME_TOO_LONG', path));
}
function validateId(id, path, errors) {
  if (typeof id !== 'string' || !id) errors.push(err('MISSING_ID', path));
  else if (!ID_RE.test(id)) errors.push(err('INVALID_ID', path, { id }));
}
function validateNonNegativeInt(value, path, code, errors) {
  if (value === undefined || value === null) return;
  if (!Number.isInteger(value) || value < 0) errors.push(err(code, path, { value }));
}

// Schedule: [{ days:[0..6] (0=Sunday), start:'HH:MM', end:'HH:MM' }].
// start===end is invalid (ambiguous); end<start means overnight window.
function validateSchedule(schedule, path, errors) {
  if (schedule === undefined || schedule === null) return;
  if (!Array.isArray(schedule)) { errors.push(err('INVALID_SCHEDULE', path)); return; }
  schedule.forEach((win, i) => {
    const p = `${path}[${i}]`;
    if (!isPlainObject(win)) { errors.push(err('INVALID_SCHEDULE_WINDOW', p)); return; }
    if (!Array.isArray(win.days) || !win.days.length
      || win.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
      || new Set(win.days).size !== win.days.length) {
      errors.push(err('INVALID_SCHEDULE_DAYS', `${p}.days`));
    }
    for (const k of ['start', 'end']) {
      if (typeof win[k] !== 'string' || !TIME_RE.test(win[k])) errors.push(err('INVALID_SCHEDULE_TIME', `${p}.${k}`));
    }
    if (TIME_RE.test(win.start || '') && win.start === win.end) errors.push(err('EMPTY_SCHEDULE_WINDOW', p));
  });
}

function validateInheritable(obj, path, errors) {
  if (obj.policy !== undefined && obj.policy !== null && !DEVICE_POLICIES.includes(obj.policy)) {
    errors.push(err('INVALID_POLICY', `${path}.policy`, { value: obj.policy }));
  }
  if (obj.priority !== undefined && obj.priority !== null
    && (!Number.isInteger(obj.priority) || obj.priority < PRIORITY_MIN || obj.priority > PRIORITY_MAX)) {
    errors.push(err('INVALID_PRIORITY', `${path}.priority`, { value: obj.priority }));
  }
  validateNonNegativeInt(obj.downKbit, `${path}.downKbit`, 'INVALID_SPEED_LIMIT', errors);
  validateNonNegativeInt(obj.upKbit, `${path}.upKbit`, 'INVALID_SPEED_LIMIT', errors);
  validateNonNegativeInt(obj.dailyBytes, `${path}.dailyBytes`, 'INVALID_QUOTA', errors);
  validateNonNegativeInt(obj.monthlyBytes, `${path}.monthlyBytes`, 'INVALID_QUOTA', errors);
  if (obj.blocked !== undefined && typeof obj.blocked !== 'boolean') {
    errors.push(err('INVALID_BLOCKED', `${path}.blocked`));
  }
  validateSchedule(obj.schedule ?? obj.hours, `${path}.schedule`, errors);
}

function validateGroup(group, path = 'group') {
  const errors = [];
  if (!isPlainObject(group)) return { ok: false, errors: [err('INVALID_GROUP', path)] };
  validateId(group.id, `${path}.id`, errors);
  validateName(group.name, `${path}.name`, errors);
  validateInheritable(group, path, errors);
  return { ok: errors.length === 0, errors };
}

function validateDevice(device, path = 'device', groupIds = null) {
  const errors = [];
  if (!isPlainObject(device)) return { ok: false, errors: [err('INVALID_DEVICE', path)] };
  validateId(device.id, `${path}.id`, errors);
  validateName(device.name, `${path}.name`, errors);
  if (device.mac !== undefined && device.mac !== null && !isValidMac(device.mac)) {
    errors.push(err('INVALID_MAC', `${path}.mac`));
  }
  if (device.ip !== undefined && device.ip !== null && !isValidIpv4(device.ip)) {
    errors.push(err('INVALID_IP', `${path}.ip`));
  }
  if (device.group !== undefined && device.group !== null) {
    if (typeof device.group !== 'string' || !ID_RE.test(device.group)) {
      errors.push(err('INVALID_GROUP_REF', `${path}.group`, { value: device.group }));
    } else if (groupIds && !groupIds.has(device.group)) {
      errors.push(err('UNKNOWN_GROUP', `${path}.group`, { group: device.group }));
    }
  }
  validateInheritable(device, path, errors);
  return { ok: errors.length === 0, errors };
}

function validateDevicesConfig(config) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(config)) return { ok: false, errors: [err('INVALID_CONFIG', '')], warnings };
  const devices = config.devices ?? [];
  const groups = config.groups ?? [];
  if (!Array.isArray(devices)) errors.push(err('INVALID_DEVICES', 'devices'));
  if (!Array.isArray(groups)) errors.push(err('INVALID_GROUPS', 'groups'));
  if (errors.length) return { ok: false, errors, warnings };

  const groupIds = new Set();
  const groupNames = new Map();
  groups.forEach((g, i) => {
    errors.push(...validateGroup(g, `groups[${i}]`).errors);
    if (isPlainObject(g) && typeof g.id === 'string') {
      if (groupIds.has(g.id)) errors.push(err('DUPLICATE_GROUP_ID', `groups[${i}].id`, { id: g.id }));
      groupIds.add(g.id);
    }
    if (isPlainObject(g) && typeof g.name === 'string' && g.name.trim()) {
      const key = g.name.trim().toLowerCase();
      if (groupNames.has(key)) warnings.push(err('DUPLICATE_GROUP_NAME', `groups[${i}].name`, { name: g.name }));
      groupNames.set(key, g.id);
    }
  });

  const deviceIds = new Set();
  const macs = new Map();
  const ips = new Map();
  devices.forEach((d, i) => {
    errors.push(...validateDevice(d, `devices[${i}]`, groupIds).errors);
    if (!isPlainObject(d)) return;
    if (typeof d.id === 'string') {
      if (deviceIds.has(d.id)) errors.push(err('DUPLICATE_DEVICE_ID', `devices[${i}].id`, { id: d.id }));
      deviceIds.add(d.id);
      if (groupIds.has(d.id)) warnings.push(err('ID_SHARED_WITH_GROUP', `devices[${i}].id`, { id: d.id }));
    }
    const mac = normalizeMac(d.mac);
    if (mac) {
      if (macs.has(mac)) errors.push(err('DUPLICATE_MAC', `devices[${i}].mac`, { mac, other: macs.get(mac) }));
      macs.set(mac, d.id);
    }
    if (isValidIpv4(d.ip)) {
      if (ips.has(d.ip)) errors.push(err('DUPLICATE_IP', `devices[${i}].ip`, { ip: d.ip, other: ips.get(d.ip) }));
      ips.set(d.ip, d.id);
    }
  });
  return { ok: errors.length === 0, errors, warnings };
}

// --- Immutable CRUD: every mutator returns {ok, config} with a NEW config, or
// {ok:false, error, errors?} and never mutates its input. ---
function baseConfig(config) {
  const cfg = isPlainObject(config) ? clone(config) : {};
  if (!Array.isArray(cfg.devices)) cfg.devices = [];
  if (!Array.isArray(cfg.groups)) cfg.groups = [];
  return cfg;
}
function finish(cfg) {
  const v = validateDevicesConfig(cfg);
  return v.ok ? { ok: true, config: cfg, warnings: v.warnings }
    : { ok: false, error: v.errors[0].code, errors: v.errors, warnings: v.warnings };
}

function createGroup(config, group) {
  const cfg = baseConfig(config);
  if (isPlainObject(group) && cfg.groups.some((g) => g.id === group.id)) {
    return { ok: false, error: 'DUPLICATE_GROUP_ID', errors: [err('DUPLICATE_GROUP_ID', 'group.id', { id: group.id })] };
  }
  cfg.groups.push(clone(group));
  return finish(cfg);
}
function updateGroup(config, groupId, patch) {
  const cfg = baseConfig(config);
  const idx = cfg.groups.findIndex((g) => g.id === groupId);
  if (idx < 0) return { ok: false, error: 'GROUP_NOT_FOUND', errors: [err('GROUP_NOT_FOUND', 'groupId', { id: groupId })] };
  if (!isPlainObject(patch)) return { ok: false, error: 'INVALID_PATCH' };
  if (patch.id !== undefined && patch.id !== groupId) return { ok: false, error: 'ID_IMMUTABLE' };
  cfg.groups[idx] = { ...cfg.groups[idx], ...clone(patch), id: groupId };
  return finish(cfg);
}
const renameGroup = (config, groupId, name) => updateGroup(config, groupId, { name });

// mode: 'reject' (default) refuses while members exist; 'unassign' clears
// membership; 'reassign' moves members to reassignTo (must exist, != deleted).
function deleteGroup(config, groupId, { mode = 'reject', reassignTo = null } = {}) {
  const cfg = baseConfig(config);
  if (!cfg.groups.some((g) => g.id === groupId)) return { ok: false, error: 'GROUP_NOT_FOUND' };
  const members = cfg.devices.filter((d) => d.group === groupId);
  if (members.length && mode === 'reject') {
    return { ok: false, error: 'GROUP_HAS_MEMBERS', members: members.map((d) => d.id) };
  }
  if (mode === 'reassign') {
    if (!reassignTo || reassignTo === groupId || !cfg.groups.some((g) => g.id === reassignTo)) {
      return { ok: false, error: 'INVALID_REASSIGN_TARGET', reassignTo };
    }
    cfg.devices.forEach((d) => { if (d.group === groupId) d.group = reassignTo; });
  } else if (mode === 'unassign') {
    cfg.devices.forEach((d) => { if (d.group === groupId) d.group = null; });
  } else if (mode !== 'reject') {
    return { ok: false, error: 'INVALID_DELETE_MODE', mode };
  }
  cfg.groups = cfg.groups.filter((g) => g.id !== groupId);
  return finish(cfg);
}

function createDevice(config, device) {
  const cfg = baseConfig(config);
  if (isPlainObject(device) && cfg.devices.some((d) => d.id === device.id)) {
    return { ok: false, error: 'DUPLICATE_DEVICE_ID', errors: [err('DUPLICATE_DEVICE_ID', 'device.id', { id: device.id })] };
  }
  cfg.devices.push(clone(device));
  return finish(cfg);
}
function updateDevice(config, deviceId, patch) {
  const cfg = baseConfig(config);
  const idx = cfg.devices.findIndex((d) => d.id === deviceId);
  if (idx < 0) return { ok: false, error: 'DEVICE_NOT_FOUND', errors: [err('DEVICE_NOT_FOUND', 'deviceId', { id: deviceId })] };
  if (!isPlainObject(patch)) return { ok: false, error: 'INVALID_PATCH' };
  if (patch.id !== undefined && patch.id !== deviceId) return { ok: false, error: 'ID_IMMUTABLE' };
  cfg.devices[idx] = { ...cfg.devices[idx], ...clone(patch), id: deviceId };
  return finish(cfg);
}
function deleteDevice(config, deviceId) {
  const cfg = baseConfig(config);
  if (!cfg.devices.some((d) => d.id === deviceId)) return { ok: false, error: 'DEVICE_NOT_FOUND' };
  cfg.devices = cfg.devices.filter((d) => d.id !== deviceId);
  return finish(cfg);
}
const renameDevice = (config, deviceId, name) => updateDevice(config, deviceId, { name });
const assignDeviceToGroup = (config, deviceId, groupId) => updateDevice(config, deviceId, { group: groupId ?? null });
const setDevicePolicy = (config, deviceId, policy) => updateDevice(config, deviceId, { policy });
const setDevicePriority = (config, deviceId, priority) => updateDevice(config, deviceId, { priority });
const setDeviceBlocked = (config, deviceId, blocked) => updateDevice(config, deviceId, { blocked });
const setDeviceSpeed = (config, deviceId, { downKbit, upKbit } = {}) => {
  const patch = {};
  if (downKbit !== undefined) patch.downKbit = downKbit;
  if (upKbit !== undefined) patch.upKbit = upKbit;
  return updateDevice(config, deviceId, patch);
};
const setDeviceQuota = (config, deviceId, { dailyBytes, monthlyBytes } = {}) => {
  const patch = {};
  if (dailyBytes !== undefined) patch.dailyBytes = dailyBytes;
  if (monthlyBytes !== undefined) patch.monthlyBytes = monthlyBytes;
  return updateDevice(config, deviceId, patch);
};
const setDeviceSchedule = (config, deviceId, schedule) => updateDevice(config, deviceId, { schedule });

// Effective policy: device override wins for priority/schedule; caps
// (speed/quota, 0 or null = unlimited) take the tighter of device/group;
// policy/blocked take the most restrictive. Every divergence that the
// operator might not expect is reported in `conflicts`, never hidden.
function resolveEffectivePolicy(config, deviceId) {
  const cfg = isPlainObject(config) ? config : {};
  const device = (cfg.devices || []).find((d) => isPlainObject(d) && d.id === deviceId);
  if (!device) return { ok: false, error: 'DEVICE_NOT_FOUND', deviceId };
  const group = device.group ? (cfg.groups || []).find((g) => isPlainObject(g) && g.id === device.group) : null;
  if (device.group && !group) return { ok: false, error: 'UNKNOWN_GROUP', group: device.group };
  const conflicts = [];
  const effective = {};
  const sources = {};
  const has = (o, k) => o && o[k] !== undefined && o[k] !== null;

  for (const field of ['downKbit', 'upKbit', 'dailyBytes', 'monthlyBytes']) {
    const dv = has(device, field) && device[field] > 0 ? device[field] : null;
    const gv = has(group, field) && group[field] > 0 ? group[field] : null;
    if (dv !== null && gv !== null) {
      effective[field] = Math.min(dv, gv);
      sources[field] = dv <= gv ? 'device' : 'group';
      if (dv > gv) conflicts.push({ code: 'DEVICE_EXCEEDS_GROUP_CAP', field, deviceValue: dv, groupValue: gv, effective: gv });
    } else {
      effective[field] = dv ?? gv; // null = unlimited
      sources[field] = dv !== null ? 'device' : gv !== null ? 'group' : 'default';
    }
  }
  for (const field of ['priority', 'schedule']) {
    const dv = field === 'schedule' ? (device.schedule ?? device.hours) : device[field];
    const gv = group ? (field === 'schedule' ? (group.schedule ?? group.hours) : group[field]) : undefined;
    if (dv !== undefined && dv !== null) { effective[field] = clone(dv); sources[field] = 'device'; }
    else if (gv !== undefined && gv !== null) { effective[field] = clone(gv); sources[field] = 'group'; }
    else { effective[field] = field === 'priority' ? 5 : null; sources[field] = 'default'; }
  }
  const dPol = device.policy ?? 'default';
  const gPol = group?.policy ?? 'default';
  effective.policy = POLICY_RANK[dPol] >= POLICY_RANK[gPol] ? dPol : gPol;
  sources.policy = effective.policy === dPol && dPol !== 'default' ? 'device'
    : effective.policy === gPol && gPol !== 'default' ? 'group' : 'default';
  if (dPol !== 'default' && gPol !== 'default' && dPol !== gPol) {
    conflicts.push({ code: 'POLICY_CONFLICT', field: 'policy', deviceValue: dPol, groupValue: gPol, effective: effective.policy });
  }
  effective.blocked = Boolean(device.blocked) || Boolean(group?.blocked) || effective.policy === 'block';
  sources.blocked = device.blocked ? 'device' : group?.blocked ? 'group' : effective.policy === 'block' ? 'policy' : 'default';
  if (device.blocked === false && group?.blocked) {
    conflicts.push({ code: 'BLOCK_CONFLICT', field: 'blocked', deviceValue: false, groupValue: true, effective: true });
  }
  return { ok: true, deviceId, groupId: device.group ?? null, effective, sources, conflicts };
}

// Configured vs observed. observed === null/undefined means "no probe data":
// liveStatus UNAVAILABLE and nothing is classified offline. Unknown observed
// devices are reported, never auto-added to configuration.
function classifyDevices(config, observed) {
  const configured = (isPlainObject(config) && Array.isArray(config.devices) ? config.devices : [])
    .filter(isPlainObject);
  if (observed === null || observed === undefined) {
    return {
      liveStatus: 'UNAVAILABLE',
      matched: [], configuredNotObserved: [], observedNotConfigured: [],
      configured: configured.map((d) => ({ id: d.id, status: 'configured-observation-unavailable' })),
    };
  }
  if (!Array.isArray(observed)) return { ok: false, error: 'INVALID_OBSERVED' };
  const seen = new Set();
  const matched = [];
  const observedNotConfigured = [];
  for (const obs of observed.filter(isPlainObject)) {
    const mac = normalizeMac(obs.mac);
    const hit = configured.find((d) => (obs.id && d.id === obs.id)
      || (mac && normalizeMac(d.mac) === mac)
      || (obs.ip && d.ip === obs.ip));
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id);
      matched.push({ id: hit.id, status: 'matched', online: obs.online ?? null, lastSeen: obs.lastSeen ?? null });
    } else if (!hit) {
      observedNotConfigured.push({ id: obs.id ?? null, mac, ip: obs.ip ?? null, status: 'observed-not-configured', online: obs.online ?? null, lastSeen: obs.lastSeen ?? null });
    }
  }
  return {
    liveStatus: 'OBSERVED',
    matched,
    configuredNotObserved: configured.filter((d) => !seen.has(d.id))
      .map((d) => ({ id: d.id, status: 'configured-not-observed' })),
    observedNotConfigured,
  };
}

// Optimistic-concurrency guard shared by device/group mutations.
function checkRevision(expectedRevision, currentRevision) {
  for (const [name, v] of [['expectedRevision', expectedRevision], ['currentRevision', currentRevision]]) {
    if (!Number.isInteger(v) || v < 0) return { ok: false, error: 'INVALID_REVISION', field: name, value: v ?? null };
  }
  if (expectedRevision !== currentRevision) {
    return { ok: false, error: 'REVISION_CONFLICT', expectedRevision, currentRevision };
  }
  return { ok: true, revision: currentRevision };
}
function applyWithRevision(config, expectedRevision, currentRevision, mutator) {
  const guard = checkRevision(expectedRevision, currentRevision);
  if (!guard.ok) return guard;
  if (typeof mutator !== 'function') return { ok: false, error: 'INVALID_MUTATOR' };
  const result = mutator(clone(config));
  if (!result || result.ok !== true) return result ?? { ok: false, error: 'MUTATION_FAILED' };
  return { ...result, revision: currentRevision + 1, previousRevision: currentRevision };
}

module.exports = {
  DEVICE_POLICIES, PRIORITY_MIN, PRIORITY_MAX, INHERITABLE,
  normalizeMac, isValidMac, isValidIpv4,
  validateGroup, validateDevice, validateDevicesConfig, validateSchedule,
  createGroup, updateGroup, renameGroup, deleteGroup,
  createDevice, updateDevice, deleteDevice, renameDevice,
  assignDeviceToGroup, setDevicePolicy, setDevicePriority, setDeviceBlocked,
  setDeviceSpeed, setDeviceQuota, setDeviceSchedule,
  resolveEffectivePolicy, classifyDevices, checkRevision, applyWithRevision,
};
