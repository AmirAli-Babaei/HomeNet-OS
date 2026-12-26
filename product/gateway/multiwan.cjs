// LAB_ONLY: pure Multi-WAN configuration validation. No network, no modem
// access, no routing changes. Unsupported routing modes are capability-gated:
// they are reported disabled/lab-only and rejected unless the caller both
// declares the capability and explicitly allows lab modes.
'use strict';

const WAN_TYPES = Object.freeze(['fiber', 'dsl', 'cellular', 'other']);
const ROUTING_MODES = Object.freeze([
  'single', 'failover', 'weighted', 'per-device', 'per-service', 'sticky', 'bonding',
]);
// Modes an engine may claim by default. Everything else (per-device,
// per-service, sticky, bonding) must be declared via capabilities.
const DEFAULT_CAPABILITIES = Object.freeze({
  single: true, failover: true, weighted: true,
  'per-device': false, 'per-service': false, sticky: false, bonding: false,
});
const MAX_WANS = 8;
const MAX_ERRORS = 50;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// capabilities: { [mode]: boolean } and/or { modes: { [mode]: boolean } }.
function resolveCapabilities(capabilities) {
  const out = { ...DEFAULT_CAPABILITIES };
  if (!isPlainObject(capabilities)) return out;
  const src = isPlainObject(capabilities.modes) ? { ...capabilities, ...capabilities.modes } : capabilities;
  for (const mode of ROUTING_MODES) {
    if (typeof src[mode] === 'boolean') out[mode] = src[mode];
  }
  return out;
}

function isModeSupported(mode, capabilities) {
  return resolveCapabilities(capabilities)[mode] === true;
}

// Catalog for UI/coordinator: every mode, whether it may be selected, and
// whether selecting it would be a lab-only experiment.
function getRoutingModes(capabilities) {
  const caps = resolveCapabilities(capabilities);
  return ROUTING_MODES.map((id) => ({
    id,
    supported: caps[id],
    enabled: caps[id],
    labOnly: !caps[id],
    reason: caps[id] ? null : 'MODE_UNSUPPORTED',
  }));
}

function makeCollector() {
  const errors = [];
  const warnings = [];
  const push = (list) => (path, code, message) => {
    if (list.length < MAX_ERRORS) list.push({ path, code, message });
  };
  return { errors, warnings, error: push(errors), warn: push(warnings) };
}

function validateAssignments(input, wanById, mode, c) {
  const raw = input.assignments ?? input.rules;
  if (raw === undefined) {
    if (mode === 'per-device' || mode === 'per-service') {
      c.error('assignments', 'ASSIGNMENTS_REQUIRED', `${mode} mode requires at least one assignment`);
    }
    return [];
  }
  if (!Array.isArray(raw) || raw.length > 256) {
    c.error('assignments', 'INVALID_ASSIGNMENTS', 'assignments must be an array of at most 256 entries');
    return [];
  }
  if ((mode === 'per-device' || mode === 'per-service') && raw.length === 0) {
    c.error('assignments', 'ASSIGNMENTS_REQUIRED', `${mode} mode requires at least one assignment`);
  }
  const seen = new Set();
  const out = [];
  raw.forEach((rule, i) => {
    const path = `assignments[${i}]`;
    if (!isPlainObject(rule)) { c.error(path, 'INVALID_ASSIGNMENT', 'assignment must be an object'); return; }
    const match = isPlainObject(rule.match) ? rule.match : rule;
    const deviceId = match.deviceId ?? match.device ?? null;
    const service = match.service ?? null;
    const protocol = match.protocol ?? null;
    const port = match.port ?? null;
    if (mode === 'per-device' && (typeof deviceId !== 'string' || !deviceId)) {
      c.error(`${path}.deviceId`, 'DEVICE_REQUIRED', 'per-device assignment requires deviceId');
    }
    if (mode === 'per-service' && !service && !port) {
      c.error(path, 'SERVICE_REQUIRED', 'per-service assignment requires service or port');
    }
    if (protocol !== null && !['tcp', 'udp', 'any'].includes(protocol)) {
      c.error(`${path}.protocol`, 'INVALID_PROTOCOL', 'protocol must be tcp, udp or any');
    }
    if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
      c.error(`${path}.port`, 'INVALID_PORT', 'port must be an integer 1-65535');
    }
    const wanId = rule.wanId ?? rule.wan ?? null;
    const wan = typeof wanId === 'string' ? wanById.get(wanId) : undefined;
    if (!wan) c.error(`${path}.wanId`, 'UNKNOWN_WAN', 'assignment references an unknown WAN');
    else if (!wan.enabled) c.error(`${path}.wanId`, 'WAN_DISABLED', 'assignment references a disabled WAN');
    const key = `${deviceId ?? ''}|${service ?? ''}|${protocol ?? ''}|${port ?? ''}`;
    if (seen.has(key)) c.error(path, 'DUPLICATE_ASSIGNMENT', 'duplicate assignment match');
    seen.add(key);
    out.push({
      id: typeof rule.id === 'string' && ID_PATTERN.test(rule.id) ? rule.id : `assignment-${i + 1}`,
      deviceId: typeof deviceId === 'string' ? deviceId.slice(0, 128) : null,
      service: typeof service === 'string' ? service.slice(0, 64) : null,
      protocol, port, wanId: wan ? wan.id : null,
    });
  });
  return out;
}

/**
 * validateMultiWanConfig(input, capabilities?, options?) ->
 *   { ok, errors: [{path,code,message}], warnings: [...], value: normalized|null }
 * input: { mode|routingMode, preferredWanId?, stickyTtlSec?,
 *          wans: [{id, name?, type, enabled?, priority?, weight?, preferred?}],
 *          assignments?: [{id?, deviceId?, service?, protocol?, port?, wanId}] }
 * options: { allowLabMode?: boolean } — accept an unsupported mode as a
 *          lab-only experiment (value.labOnly=true, warning MODE_LAB_ONLY)
 *          instead of rejecting it. Never silently enables it for production.
 * Defaults (documented, deterministic): enabled=true, priority=index+1,
 * weight=1, preferred=false, name=id.
 */
function validateMultiWanConfig(input, capabilities, options = {}) {
  const c = makeCollector();
  if (!isPlainObject(input)) {
    c.error('', 'INVALID_CONFIG', 'config must be an object');
    return { ok: false, errors: c.errors, warnings: c.warnings, value: null };
  }
  const caps = resolveCapabilities(capabilities);
  const mode = input.mode ?? input.routingMode ?? null;
  let labOnly = false;
  if (!ROUTING_MODES.includes(mode)) {
    c.error('mode', 'INVALID_MODE', `mode must be one of ${ROUTING_MODES.join(', ')}`);
  } else if (!caps[mode]) {
    if (isPlainObject(options) && options.allowLabMode === true) {
      labOnly = true;
      c.warn('mode', 'MODE_LAB_ONLY', `${mode} is not supported by the declared capabilities; lab-only`);
    } else {
      c.error('mode', 'MODE_UNSUPPORTED', `${mode} is not supported by the declared capabilities`);
    }
  }

  const rawWans = input.wans;
  if (!Array.isArray(rawWans) || rawWans.length === 0) {
    c.error('wans', 'WANS_REQUIRED', 'at least one WAN is required');
    return { ok: false, errors: c.errors, warnings: c.warnings, value: null };
  }
  if (rawWans.length > MAX_WANS) {
    c.error('wans', 'TOO_MANY_WANS', `at most ${MAX_WANS} WANs are supported`);
  }

  const wans = [];
  const wanById = new Map();
  const enabledPriorities = new Map();
  rawWans.slice(0, MAX_WANS).forEach((raw, i) => {
    const path = `wans[${i}]`;
    if (!isPlainObject(raw)) { c.error(path, 'INVALID_WAN', 'WAN must be an object'); return; }
    const id = raw.id;
    const idValid = typeof id === 'string' && ID_PATTERN.test(id);
    if (!idValid) {
      c.error(`${path}.id`, 'INVALID_WAN_ID', 'id must match [A-Za-z0-9][A-Za-z0-9._-]{0,63}');
    } else if (wanById.has(id)) {
      c.error(`${path}.id`, 'DUPLICATE_WAN_ID', `duplicate WAN id ${id}`);
    }
    const type = raw.type ?? raw.kind ?? null;
    if (!WAN_TYPES.includes(type)) {
      c.error(`${path}.type`, 'INVALID_WAN_TYPE', `type must be one of ${WAN_TYPES.join(', ')}`);
    }
    const enabled = raw.enabled === undefined ? true : raw.enabled;
    if (typeof enabled !== 'boolean') c.error(`${path}.enabled`, 'INVALID_ENABLED', 'enabled must be a boolean');
    const priority = raw.priority === undefined ? i + 1 : raw.priority;
    if (!Number.isInteger(priority) || priority < 1 || priority > 100) {
      c.error(`${path}.priority`, 'INVALID_PRIORITY', 'priority must be an integer 1-100');
    } else if (enabled === true) {
      if (enabledPriorities.has(priority)) {
        c.error(`${path}.priority`, 'DUPLICATE_PRIORITY', 'enabled WANs must have unique priorities');
      } else enabledPriorities.set(priority, id);
    }
    const weight = raw.weight === undefined ? 1 : raw.weight;
    if (!Number.isInteger(weight) || weight < 0 || weight > 100 ||
        (enabled === true && weight === 0)) {
      c.error(`${path}.weight`, 'INVALID_WEIGHT', 'weight must be an integer 1-100 for an enabled WAN (0 only when disabled)');
    }
    const preferred = raw.preferred === undefined ? false : raw.preferred;
    if (typeof preferred !== 'boolean') c.error(`${path}.preferred`, 'INVALID_PREFERRED', 'preferred must be a boolean');
    const wan = {
      id,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 64) : id,
      type: WAN_TYPES.includes(type) ? type : 'other',
      enabled: enabled === true,
      priority: Number.isInteger(priority) ? priority : i + 1,
      weight: Number.isInteger(weight) ? weight : 1,
      preferred: preferred === true,
    };
    if (idValid && !wanById.has(id)) {
      wans.push(wan);
      wanById.set(id, wan);
    }
  });

  const enabledWans = wans.filter((w) => w.enabled);
  if (wans.length && enabledWans.length === 0) {
    c.error('wans', 'NO_ENABLED_WAN', 'at least one WAN must be enabled');
  }

  // Preferred WAN: per-WAN flag and/or preferredWanId; they must agree.
  const flagged = wans.filter((w) => w.preferred);
  if (flagged.length > 1) c.error('wans', 'MULTIPLE_PREFERRED', 'at most one WAN may be preferred');
  let preferredWanId = flagged.length === 1 ? flagged[0].id : null;
  if (input.preferredWanId !== undefined && input.preferredWanId !== null) {
    const target = wanById.get(input.preferredWanId);
    if (!target) c.error('preferredWanId', 'UNKNOWN_WAN', 'preferredWanId references an unknown WAN');
    else {
      if (preferredWanId && preferredWanId !== target.id) {
        c.error('preferredWanId', 'PREFERRED_CONFLICT', 'preferredWanId conflicts with the preferred WAN flag');
      }
      preferredWanId = target.id;
      target.preferred = true;
    }
  }
  if (preferredWanId && !wanById.get(preferredWanId).enabled) {
    c.error('preferredWanId', 'PREFERRED_DISABLED', 'the preferred WAN must be enabled');
  }

  if (mode === 'failover' && enabledWans.length === 1) {
    c.warn('mode', 'FAILOVER_SINGLE_WAN', 'failover with one enabled WAN has no fallback');
  }
  if (['weighted', 'bonding'].includes(mode) && enabledWans.length < 2) {
    c.error('mode', 'MODE_NEEDS_TWO_WANS', `${mode} requires at least two enabled WANs`);
  }

  let stickyTtlSec = null;
  if (input.stickyTtlSec !== undefined && input.stickyTtlSec !== null) {
    if (!Number.isInteger(input.stickyTtlSec) || input.stickyTtlSec < 60 || input.stickyTtlSec > 86400) {
      c.error('stickyTtlSec', 'INVALID_STICKY_TTL', 'stickyTtlSec must be an integer 60-86400');
    } else stickyTtlSec = input.stickyTtlSec;
  }
  if (mode === 'sticky' && stickyTtlSec === null && input.stickyTtlSec === undefined) {
    stickyTtlSec = 3600; // documented default, only for sticky mode
  }

  const assignments = validateAssignments(input, wanById, mode, c);
  const ok = c.errors.length === 0;
  return {
    ok,
    errors: c.errors,
    warnings: c.warnings,
    value: ok ? {
      mode,
      labOnly,
      modeSupported: caps[mode] === true,
      wans,
      enabledWanIds: enabledWans.map((w) => w.id),
      preferredWanId: preferredWanId ??
        (enabledWans.length ? [...enabledWans].sort((a, b) => a.priority - b.priority)[0].id : null),
      stickyTtlSec,
      assignments,
    } : null,
  };
}

// Enabled WANs in failover order (priority asc, id as stable tie-break).
function orderedEnabledWans(value) {
  if (!isPlainObject(value) || !Array.isArray(value.wans)) return [];
  return value.wans.filter((w) => w && w.enabled)
    .sort((a, b) => (a.priority - b.priority) || String(a.id).localeCompare(String(b.id)));
}

module.exports = {
  WAN_TYPES, ROUTING_MODES, DEFAULT_CAPABILITIES, MAX_WANS,
  resolveCapabilities, isModeSupported, getRoutingModes,
  validateMultiWanConfig, normalizeMultiWanConfig: validateMultiWanConfig,
  orderedEnabledWans,
};
