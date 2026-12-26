// LAB_ONLY: pure contract validator for a bonding engine's status output
// (e.g. a Codex-built engine). No network, no modem access. The contract's
// job is honesty: load-balancing across WANs is NOT true bonding, and a
// true-bonding claim is only verified with MPTCP capability, >=2 active
// members/subflows, and a bonding endpoint. Everything absent is UNKNOWN.
'use strict';

const UNKNOWN = 'UNKNOWN';
const AVAILABILITY = Object.freeze(['available', 'unavailable', 'lab-only', UNKNOWN]);
const BONDING_MODES = Object.freeze(['true-bonding', 'load-balancing', 'single-path', 'disabled', UNKNOWN]);
const HEALTH_STATES = Object.freeze(['healthy', 'degraded', 'down', UNKNOWN]);
const MAX_MEMBERS = 8;
const MAX_ERRORS = 50;
const MAX_MESSAGE = 200;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
// Documented aliases an engine may emit; normalised, never invented.
const MODE_ALIASES = Object.freeze({
  bonding: 'true-bonding', mptcp: 'true-bonding', 'true_bonding': 'true-bonding',
  'load_balancing': 'load-balancing', loadbalancing: 'load-balancing', weighted: 'load-balancing',
  single: 'single-path', off: 'disabled', none: 'disabled',
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function boolOrUnknown(value) {
  return typeof value === 'boolean' ? value : UNKNOWN;
}

function nonNegIntOrNull(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

function createUnknownBondingStatus() {
  return {
    availability: UNKNOWN,
    mode: UNKNOWN,
    classification: 'unknown',
    verifiedTrueBonding: false,
    members: [],
    activeMemberCount: 0,
    subflows: null,
    throughput: { downBps: null, upBps: null },
    health: UNKNOWN,
    mptcp: { capable: UNKNOWN, enabled: UNKNOWN },
    tcpFallback: { available: UNKNOWN, active: UNKNOWN },
    endpoint: null,
    lastError: null,
    lastUpdated: null,
  };
}

function normalizeEndpoint(raw, c) {
  if (raw === undefined || raw === null) return null;
  let host; let port; let protocol;
  if (typeof raw === 'string') {
    // host:port only; credentials in an endpoint string are a contract breach.
    if (raw.includes('@') || raw.includes('://')) {
      c.error('endpoint', 'ENDPOINT_CREDENTIALS', 'endpoint must not embed credentials or a URL scheme');
      return null;
    }
    const m = /^([A-Za-z0-9.-]{1,253}):(\d{1,5})$/.exec(raw.trim());
    if (!m) { c.error('endpoint', 'INVALID_ENDPOINT', 'endpoint string must be host:port'); return null; }
    host = m[1]; port = Number(m[2]); protocol = UNKNOWN;
  } else if (isPlainObject(raw)) {
    host = raw.host ?? raw.hostname ?? null;
    port = raw.port ?? null;
    protocol = raw.protocol ?? UNKNOWN;
    if (typeof host !== 'string' || !/^[A-Za-z0-9.-]{1,253}$/.test(host)) {
      c.error('endpoint.host', 'INVALID_ENDPOINT_HOST', 'endpoint.host must be a hostname or IP literal');
      return null;
    }
    if (!['tcp', 'udp', 'mptcp', UNKNOWN].includes(protocol)) {
      c.error('endpoint.protocol', 'INVALID_ENDPOINT_PROTOCOL', 'endpoint.protocol must be tcp, udp, mptcp or UNKNOWN');
      protocol = UNKNOWN;
    }
  } else {
    c.error('endpoint', 'INVALID_ENDPOINT', 'endpoint must be an object, host:port string, or null');
    return null;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    c.error('endpoint.port', 'INVALID_ENDPOINT_PORT', 'endpoint.port must be an integer 1-65535');
    return null;
  }
  return { host, port, protocol };
}

function normalizeLastError(raw, c) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string') {
    return raw ? { code: UNKNOWN, message: raw.replace(/\s+/g, ' ').slice(0, MAX_MESSAGE), at: null } : null;
  }
  if (!isPlainObject(raw)) {
    c.error('lastError', 'INVALID_LAST_ERROR', 'lastError must be an object, string, or null');
    return null;
  }
  const code = typeof raw.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(raw.code) ? raw.code : UNKNOWN;
  const message = typeof raw.message === 'string'
    ? raw.message.replace(/\s+/g, ' ').slice(0, MAX_MESSAGE) : '';
  let at = null;
  if (raw.at !== undefined && raw.at !== null) {
    const d = new Date(raw.at);
    if (Number.isNaN(d.getTime())) c.error('lastError.at', 'INVALID_TIMESTAMP', 'lastError.at must be a valid timestamp');
    else at = d.toISOString();
  }
  return { code, message, at };
}

/**
 * validateBondingStatus(input) ->
 *   { ok, errors: [{path,code,message}], warnings: [...], value }
 * value is ALWAYS a safe normalised status (UNKNOWN defaults) so the UI can
 * render it even when ok=false. Structural violations are errors; an
 * unverified true-bonding claim is a warning plus classification downgrade.
 * Accepted engine output:
 *   { availability, mode, members: [{id|wanId, health|state, subflows,
 *     throughputDownBps?, throughputUpBps?}], subflows?: number,
 *     throughput?: {downBps, upBps} | throughputDownBps/throughputUpBps,
 *     health, mptcp?: {capable|supported, enabled} | mptcpCapable: boolean,
 *     tcpFallback?: {available, active} | boolean,
 *     endpoint?: {host, port, protocol?} | "host:port" | null,
 *     lastError?: {code, message, at?} | string | null, lastUpdated? }
 */
function validateBondingStatus(input) {
  const errors = [];
  const warnings = [];
  const c = {
    error: (path, code, message) => { if (errors.length < MAX_ERRORS) errors.push({ path, code, message }); },
    warn: (path, code, message) => { if (warnings.length < MAX_ERRORS) warnings.push({ path, code, message }); },
  };
  const value = createUnknownBondingStatus();

  if (!isPlainObject(input)) {
    c.error('', 'INVALID_BONDING_STATUS', 'bonding status must be an object');
    return { ok: false, errors, warnings, value };
  }

  if (input.availability !== undefined) {
    if (AVAILABILITY.includes(input.availability)) value.availability = input.availability;
    else c.error('availability', 'INVALID_AVAILABILITY', `availability must be one of ${AVAILABILITY.join(', ')}`);
  }

  if (input.mode !== undefined) {
    const mode = MODE_ALIASES[input.mode] ?? input.mode;
    if (BONDING_MODES.includes(mode)) value.mode = mode;
    else c.error('mode', 'INVALID_MODE', `mode must be one of ${BONDING_MODES.join(', ')}`);
  }

  if (input.health !== undefined) {
    if (HEALTH_STATES.includes(input.health)) value.health = input.health;
    else c.error('health', 'INVALID_HEALTH', `health must be one of ${HEALTH_STATES.join(', ')}`);
  }

  // Members
  if (input.members !== undefined) {
    if (!Array.isArray(input.members) || input.members.length > MAX_MEMBERS) {
      c.error('members', 'INVALID_MEMBERS', `members must be an array of at most ${MAX_MEMBERS} entries`);
    } else {
      const seen = new Set();
      input.members.forEach((raw, i) => {
        const path = `members[${i}]`;
        if (!isPlainObject(raw)) { c.error(path, 'INVALID_MEMBER', 'member must be an object'); return; }
        const id = raw.id ?? raw.wanId ?? null;
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
          c.error(`${path}.id`, 'INVALID_MEMBER_ID', 'member id/wanId is required and must be a safe identifier');
          return;
        }
        if (seen.has(id)) { c.error(`${path}.id`, 'DUPLICATE_MEMBER', `duplicate member ${id}`); return; }
        seen.add(id);
        const health = raw.health ?? raw.state ?? UNKNOWN;
        if (!HEALTH_STATES.includes(health)) {
          c.error(`${path}.health`, 'INVALID_HEALTH', `member health must be one of ${HEALTH_STATES.join(', ')}`);
        }
        const subflows = raw.subflows === undefined ? null : nonNegIntOrNull(raw.subflows);
        if (raw.subflows !== undefined && subflows === null) {
          c.error(`${path}.subflows`, 'INVALID_SUBFLOWS', 'member subflows must be a non-negative integer');
        }
        const down = raw.throughputDownBps ?? raw.downBps ?? null;
        const up = raw.throughputUpBps ?? raw.upBps ?? null;
        for (const [field, v] of [['throughputDownBps', down], ['throughputUpBps', up]]) {
          if (v !== null && !(typeof v === 'number' && Number.isFinite(v) && v >= 0)) {
            c.error(`${path}.${field}`, 'INVALID_THROUGHPUT', 'throughput must be a non-negative finite number');
          }
        }
        value.members.push({
          id,
          wanId: typeof raw.wanId === 'string' ? raw.wanId : id,
          health: HEALTH_STATES.includes(health) ? health : UNKNOWN,
          active: health === 'healthy' || health === 'degraded',
          subflows,
          throughputDownBps: typeof down === 'number' && Number.isFinite(down) && down >= 0 ? down : null,
          throughputUpBps: typeof up === 'number' && Number.isFinite(up) && up >= 0 ? up : null,
        });
      });
    }
  }
  value.activeMemberCount = value.members.filter((m) => m.active).length;

  // Subflows: explicit total wins; otherwise sum known member subflows.
  if (input.subflows !== undefined && input.subflows !== null) {
    const total = nonNegIntOrNull(input.subflows);
    if (total === null) c.error('subflows', 'INVALID_SUBFLOWS', 'subflows must be a non-negative integer');
    else {
      value.subflows = total;
      const memberSum = value.members.reduce((s, m) => s + (m.subflows ?? 0), 0);
      if (value.members.length && value.members.every((m) => m.subflows !== null) && memberSum !== total) {
        c.warn('subflows', 'SUBFLOW_MISMATCH', `member subflows sum to ${memberSum}, total reports ${total}`);
      }
    }
  } else if (value.members.length && value.members.every((m) => m.subflows !== null)) {
    value.subflows = value.members.reduce((s, m) => s + m.subflows, 0);
  }

  // Throughput (bits/sec). Absent stays null — never estimated.
  const tp = isPlainObject(input.throughput) ? input.throughput : {};
  const downBps = tp.downBps ?? input.throughputDownBps ?? null;
  const upBps = tp.upBps ?? input.throughputUpBps ?? null;
  for (const [field, v] of [['throughput.downBps', downBps], ['throughput.upBps', upBps]]) {
    if (v !== null && !(typeof v === 'number' && Number.isFinite(v) && v >= 0)) {
      c.error(field, 'INVALID_THROUGHPUT', 'throughput must be a non-negative finite number (bps)');
    }
  }
  value.throughput = {
    downBps: typeof downBps === 'number' && Number.isFinite(downBps) && downBps >= 0 ? downBps : null,
    upBps: typeof upBps === 'number' && Number.isFinite(upBps) && upBps >= 0 ? upBps : null,
  };

  // MPTCP capability
  if (isPlainObject(input.mptcp)) {
    value.mptcp = {
      capable: boolOrUnknown(input.mptcp.capable ?? input.mptcp.supported),
      enabled: boolOrUnknown(input.mptcp.enabled),
    };
  } else if (input.mptcpCapable !== undefined || input.mptcpEnabled !== undefined) {
    value.mptcp = { capable: boolOrUnknown(input.mptcpCapable), enabled: boolOrUnknown(input.mptcpEnabled) };
  } else if (input.mptcp !== undefined) {
    c.error('mptcp', 'INVALID_MPTCP', 'mptcp must be an object {capable, enabled}');
  }

  // TCP fallback (plain TCP when MPTCP is unavailable)
  if (typeof input.tcpFallback === 'boolean') {
    value.tcpFallback = { available: input.tcpFallback, active: UNKNOWN };
  } else if (isPlainObject(input.tcpFallback)) {
    value.tcpFallback = {
      available: boolOrUnknown(input.tcpFallback.available),
      active: boolOrUnknown(input.tcpFallback.active),
    };
  } else if (input.tcpFallback !== undefined) {
    c.error('tcpFallback', 'INVALID_TCP_FALLBACK', 'tcpFallback must be a boolean or {available, active}');
  }
  if (value.tcpFallback.active === true && value.tcpFallback.available === false) {
    c.error('tcpFallback', 'TCP_FALLBACK_INCONSISTENT', 'tcpFallback cannot be active while unavailable');
  }

  value.endpoint = normalizeEndpoint(input.endpoint, c);
  value.lastError = normalizeLastError(input.lastError, c);

  if (input.lastUpdated !== undefined && input.lastUpdated !== null) {
    const d = new Date(input.lastUpdated);
    if (Number.isNaN(d.getTime())) c.error('lastUpdated', 'INVALID_TIMESTAMP', 'lastUpdated must be a valid timestamp');
    else value.lastUpdated = d.toISOString();
  }

  if (value.availability === 'available' && value.members.length === 0 && value.mode !== 'disabled') {
    c.warn('members', 'NO_MEMBERS', 'bonding reports available but lists no members');
  }

  // Classification: the honesty gate. True bonding is verified only with
  // MPTCP capability + >=2 active members + >=2 subflows + an endpoint.
  value.verifiedTrueBonding = value.mode === 'true-bonding' &&
    value.mptcp.capable === true && value.activeMemberCount >= 2 &&
    (value.subflows ?? 0) >= 2 && value.endpoint !== null;
  if (value.mode === 'true-bonding' && !value.verifiedTrueBonding) {
    c.warn('mode', 'TRUE_BONDING_UNVERIFIED',
      'true-bonding claimed without MPTCP capability, >=2 active members/subflows and an endpoint; not verified');
  }
  value.classification =
    value.availability === 'unavailable' ? 'unavailable'
    : value.verifiedTrueBonding ? 'true-bonding'
    : value.mode === 'load-balancing' ? 'load-balancing'
    : value.mode === 'true-bonding' ? 'unverified-bonding-claim'
    : value.mode === 'single-path' ? 'single-path'
    : value.mode === 'disabled' ? 'disabled'
    : 'unknown';

  return { ok: errors.length === 0, errors, warnings, value };
}

// Convenience: classification of a raw engine payload without full detail.
function classifyBonding(input) {
  return validateBondingStatus(input).value.classification;
}

module.exports = {
  UNKNOWN, AVAILABILITY, BONDING_MODES, HEALTH_STATES, MAX_MEMBERS,
  createUnknownBondingStatus, validateBondingStatus,
  normalizeBondingStatus: validateBondingStatus, classifyBonding,
};
