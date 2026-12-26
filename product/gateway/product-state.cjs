// LAB_ONLY: pure product-state model for devices / events / health /
// provenance / modem diagnostics. No device I/O, no network, no persistence,
// no shell. Everything is derived only from caller-injected data.
//
// Three axes are kept strictly separate and never collapsed into one flag:
//   provenance  LIVE | STALE | MOCK | UNAVAILABLE | ERROR | NOT_RUN
//   environment LAB | SIMULATED | REAL
//   capability  SUPPORTED | UNSUPPORTED | PARTIAL | UNVERIFIED
// e.g. MOCK+SIMULATED+SUPPORTED is a working simulation of a supported
// feature; LIVE+LAB+UNVERIFIED is a fresh lab probe of an unverified
// capability. Neither is "real modem, live". Configured state (what the
// operator declared) is likewise never merged with observed state (what a
// probe reported): a missing observation is UNAVAILABLE/UNKNOWN, never
// fabricated as offline, healthy, or zero.
'use strict';

const PROVENANCE = Object.freeze(['LIVE', 'STALE', 'MOCK', 'UNAVAILABLE', 'ERROR', 'NOT_RUN']);
const ENVIRONMENTS = Object.freeze(['LAB', 'SIMULATED', 'REAL']);
const CAPABILITIES = Object.freeze(['SUPPORTED', 'UNSUPPORTED', 'PARTIAL', 'UNVERIFIED']);
const SEVERITIES = Object.freeze(['debug', 'info', 'notice', 'warning', 'error', 'critical']);
const SEVERITY_RANK = Object.freeze({ debug: 0, info: 1, notice: 2, warning: 3, error: 4, critical: 5 });
const PATH_STAGES = Object.freeze(['device', 'policy', 'wan', 'vpn_bonding', 'internet']);
const PATH_LABEL = 'Device → Policy → WAN → VPN/Bonding → Internet';
const HEALTH_STATES = Object.freeze(['HEALTHY', 'DEGRADED', 'DOWN', 'UNKNOWN']);
const DIAGNOSTIC_CATEGORIES = Object.freeze([
  'auth', 'firewall', 'vpn', 'bonding', 'cellular', 'wifi', 'dns', 'dhcp',
  'wan', 'config', 'system', 'unknown',
]);

const LIMITS = Object.freeze({
  eventCapacityDefault: 500,
  eventCapacityMax: 5000,
  eventListDefault: 100,
  eventListMax: 1000,
  messageMaxChars: 512,
  detailMaxChars: 2048,
  diagnosticsMaxLinesDefault: 1000,
  diagnosticsMaxLinesHard: 5000,
  lineMaxChars: 1024,
  stringMaxChars: 1000,
  maxDepth: 6,
  maxArray: 100,
  maxKeys: 100,
  defaultStaleAfterMs: 120000,
  futureSkewMs: 300000,
});

const SECRET_KEY_RE = /(pass(word|wd)?|psk|secret|token|auth|cookie|session|private|preshared|api[_-]?key|credential|imei|imsi|serial|uuid)/i;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
const clone = (v) => (v === undefined ? undefined : structuredClone(v));

function toMs(value) {
  if (value instanceof Date) { const t = value.getTime(); return Number.isFinite(t) ? t : null; }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.length <= 64) {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}
const toIso = (value) => { const ms = toMs(value); return ms === null ? null : new Date(ms).toISOString(); };

// Redact secret-looking values inside free text. Applied to every message
// that leaves this module (events, diagnostics, modem info).
function redactText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\bAuthorization\s*[:=]\s*(?:Bearer|Basic|Digest)?\s*\S+/gi, 'Authorization=[REDACTED]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\b(password|passwd|pass|psk|wpa[_-]?psk|secret|token|api[_-]?key|cookie|session[_-]?id|private[_-]?key|preshared[_-]?key)\b\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .replace(/\b(imei|imsi|serial(?:\s*(?:no|number))?)\b\s*[:=#]?\s*[A-Za-z0-9-]{6,}/gi, '$1=[REDACTED]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[REDACTED-UUID]')
    .replace(/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, (m) => `${m.slice(0, 8)}:**:**:**`)
    .replace(/([?&](?:token|key|password|secret|auth|session)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b[A-Za-z0-9+/=_-]{40,}\b/g, '[REDACTED-LONG-TOKEN]');
}

function sanitizeValue(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return redactText(value).slice(0, LIMITS.stringMaxChars);
  if (value instanceof Date) return toIso(value);
  if (typeof value !== 'object' || depth >= LIMITS.maxDepth) return null;
  if (seen.has(value)) return null;
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.slice(0, LIMITS.maxArray).map((v) => sanitizeValue(v, depth + 1, seen));
    if (!isPlainObject(value)) return null;
    const out = {};
    for (const key of Object.keys(value).slice(0, LIMITS.maxKeys)) {
      if (SECRET_KEY_RE.test(key)) continue;
      out[key] = sanitizeValue(value[key], depth + 1, seen);
    }
    return out;
  } finally { seen.delete(value); }
}

// ---------------------------------------------------------------------------
// Provenance: three separate axes, with downgrade-only rules. A claim can be
// weakened by evidence (age, historical flag, mock origin) but never
// strengthened by this module.
// ---------------------------------------------------------------------------
function normalizeProvenance(input, options = {}) {
  const src = isPlainObject(input) ? input : {};
  const opts = isPlainObject(options) ? options : {};
  const reasons = [];

  let provenance = typeof src.provenance === 'string' ? src.provenance.toUpperCase() : null;
  if (provenance === 'HISTORICAL') provenance = 'STALE';
  if (!PROVENANCE.includes(provenance)) {
    if (provenance !== null) reasons.push('INVALID_PROVENANCE');
    provenance = src.observedAt ?? src.at ?? src.lastUpdated ? 'STALE' : 'UNAVAILABLE';
    reasons.push('PROVENANCE_NOT_CLAIMED');
  }
  let environment = typeof src.environment === 'string' ? src.environment.toUpperCase()
    : typeof src.env === 'string' ? src.env.toUpperCase() : null;
  if (!ENVIRONMENTS.includes(environment)) {
    if (environment !== null) reasons.push('INVALID_ENVIRONMENT');
    environment = 'LAB'; // safe default: never assume REAL
    reasons.push('ENVIRONMENT_DEFAULTED_LAB');
  }
  let capability = typeof src.capability === 'string' ? src.capability.toUpperCase() : null;
  if (!CAPABILITIES.includes(capability)) {
    if (capability !== null) reasons.push('INVALID_CAPABILITY');
    capability = 'UNVERIFIED'; // safe default: never assume SUPPORTED
    reasons.push('CAPABILITY_DEFAULTED_UNVERIFIED');
  }

  const observedAtMs = toMs(src.observedAt ?? src.at ?? src.lastUpdated ?? src.updatedAt);
  const nowMs = toMs(opts.now) ?? Date.now();
  const staleAfterMs = Number.isFinite(opts.staleAfterMs) && opts.staleAfterMs >= 0
    ? opts.staleAfterMs
    : Number.isFinite(src.staleAfterMs) && src.staleAfterMs >= 0 ? src.staleAfterMs : LIMITS.defaultStaleAfterMs;
  const ageMs = observedAtMs === null ? null : nowMs - observedAtMs;
  const historical = src.historical === true || src.kind === 'historical' || src.source === 'historical';

  if (historical && provenance !== 'ERROR' && provenance !== 'NOT_RUN') {
    if (provenance === 'LIVE') reasons.push('HISTORICAL_NEVER_LIVE');
    provenance = observedAtMs === null && provenance === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'STALE';
    if (environment === 'REAL') { environment = 'LAB'; reasons.push('HISTORICAL_NOT_REAL_ENV'); }
  }
  if (src.mock === true || src.synthetic === true || environment === 'SIMULATED') {
    if (provenance === 'LIVE') { provenance = 'MOCK'; reasons.push('SIMULATED_NEVER_LIVE'); }
    else if (provenance !== 'ERROR' && provenance !== 'NOT_RUN' && provenance !== 'UNAVAILABLE'
      && (src.mock === true || src.synthetic === true)) provenance = 'MOCK';
  }
  if (provenance === 'LIVE') {
    if (observedAtMs === null) { provenance = 'STALE'; reasons.push('LIVE_WITHOUT_TIMESTAMP'); }
    else if (ageMs > staleAfterMs) { provenance = 'STALE'; reasons.push('LIVE_EXPIRED'); }
    else if (ageMs < -LIMITS.futureSkewMs) { provenance = 'STALE'; reasons.push('TIMESTAMP_IN_FUTURE'); }
  }
  if (capability === 'UNSUPPORTED' && provenance === 'LIVE') {
    provenance = 'UNAVAILABLE'; reasons.push('UNSUPPORTED_CANNOT_BE_LIVE');
  }

  const isLive = provenance === 'LIVE';
  return {
    provenance,
    environment,
    capability,
    historical,
    observedAt: observedAtMs === null ? null : new Date(observedAtMs).toISOString(),
    ageMs,
    staleAfterMs,
    isLive,
    // Only LIVE + REAL may be presented as live data from a real modem.
    isRealLive: isLive && environment === 'REAL',
    label: `${historical ? 'HISTORICAL · ' : ''}${provenance} · ${environment} · ${capability}`,
    reasons,
  };
}

// D5H information recorded earlier (docs, prior session, export) is
// historical by construction here: it is labeled HISTORICAL/STALE and can
// never be upgraded to LIVE, whatever the input claims.
function d5hHistoricalInfo(info, options = {}) {
  const src = isPlainObject(info) ? info : {};
  const prov = normalizeProvenance(
    { ...src, historical: true, provenance: src.provenance, environment: 'LAB' },
    options,
  );
  const { provenance, environment, capability, observedAt, at, lastUpdated, updatedAt,
    historical, mock, synthetic, kind, source, ...rest } = src;
  return {
    model: typeof src.model === 'string' && src.model ? redactText(src.model).slice(0, 64) : 'D5H-EA62',
    historical: true,
    isLive: false,
    isRealLive: false,
    provenance: prov.provenance === 'LIVE' ? 'STALE' : prov.provenance,
    environment: 'LAB',
    capability: prov.capability,
    observedAt: prov.observedAt,
    ageMs: prov.ageMs,
    label: `HISTORICAL — not LIVE · ${prov.provenance === 'LIVE' ? 'STALE' : prov.provenance} · LAB · ${prov.capability}`,
    warnings: ['D5H_HISTORICAL_INFO_NOT_LIVE', ...prov.reasons],
    info: sanitizeValue(rest),
  };
}

// ---------------------------------------------------------------------------
// Device effective path: Device → Policy → WAN → VPN/Bonding → Internet.
// Configured and observed are reported side by side per stage; the
// effective verdict uses observed evidence where it exists and says
// UNKNOWN where it does not. A policy/config block wins over an observed
// "internet up" (that observation is not this device's path).
// ---------------------------------------------------------------------------
function splitConfiguredObserved(node) {
  if (!isPlainObject(node)) return { configured: null, observed: null, node: null };
  const configured = isPlainObject(node.configured) ? node.configured : null;
  const observed = isPlainObject(node.observed) ? node.observed : null;
  return { configured, observed, node };
}
function stageProvenance(node, observed, opts) {
  const claim = isPlainObject(node?.provenance) ? node.provenance
    : isPlainObject(observed?.provenance) ? observed.provenance
    : isPlainObject(node) && (node.provenance || node.environment || node.capability) ? node
    : observed ? { provenance: 'STALE' } : { provenance: 'UNAVAILABLE' };
  return normalizeProvenance(
    { ...claim, observedAt: claim.observedAt ?? observed?.at ?? observed?.observedAt ?? node?.observedAt },
    opts,
  );
}
const boolOrNull = (v) => (typeof v === 'boolean' ? v : null);
function upState(observed) {
  if (!isPlainObject(observed)) return null;
  for (const k of ['up', 'online', 'connected', 'reachable', 'active']) {
    if (typeof observed[k] === 'boolean') return observed[k];
  }
  if (typeof observed.state === 'string') {
    const s = observed.state.toLowerCase();
    if (['up', 'online', 'connected', 'reachable', 'active', 'healthy'].includes(s)) return true;
    if (['down', 'offline', 'disconnected', 'unreachable', 'inactive'].includes(s)) return false;
  }
  return null;
}

function buildEffectivePath(input = {}, options = {}) {
  const src = isPlainObject(input) ? input : {};
  const opts = { now: options.now ?? src.now, staleAfterMs: options.staleAfterMs ?? src.staleAfterMs };
  const mismatches = [];
  const mismatch = (code, stage, detail) => mismatches.push({ code, stage, detail });

  const device = splitConfiguredObserved(src.device);
  const policy = splitConfiguredObserved(src.policy);
  const wan = splitConfiguredObserved(src.wan);
  const vpn = splitConfiguredObserved(src.vpn);
  const bonding = splitConfiguredObserved(src.bonding);
  const internet = splitConfiguredObserved(src.internet);

  const idOf = (part) => (typeof part.node?.id === 'string' ? part.node.id : null);
  const nameOf = (part) => (typeof part.node?.name === 'string' ? redactText(part.node.name).slice(0, 128) : null);

  // --- Device ---
  const deviceBlockedCfg = boolOrNull(device.configured?.blocked) ?? boolOrNull(device.node?.blocked);
  const deviceUp = upState(device.observed);
  let deviceStatus = 'UNKNOWN';
  if (!device.node) deviceStatus = 'UNAVAILABLE';
  else if (deviceBlockedCfg === true) deviceStatus = 'BLOCKED';
  else if (deviceUp === true) deviceStatus = 'OK';
  else if (deviceUp === false) deviceStatus = 'DOWN';
  if (deviceBlockedCfg === false && deviceUp === false) {
    mismatch('DEVICE_CONFIGURED_ENABLED_OBSERVED_OFFLINE', 'device', 'device is configured enabled but observed offline');
  }

  // --- Policy ---
  const policyAction = (policy.configured?.action ?? policy.node?.action ?? policy.node?.policy ?? null);
  const action = typeof policyAction === 'string' ? policyAction.toLowerCase() : null;
  const policyBlocks = action === 'block' || action === 'blocked' || action === 'deny';
  let policyStatus = 'UNKNOWN';
  if (!policy.node) policyStatus = 'NOT_CONFIGURED';
  else if (policyBlocks) policyStatus = 'BLOCKED';
  else if (action) policyStatus = 'OK';
  const configuredWanId = policy.configured?.wanId ?? policy.node?.wanId ?? wan.configured?.id ?? idOf(wan);
  const observedWanId = wan.observed?.id ?? wan.observed?.wanId ?? null;
  if (configuredWanId && observedWanId && configuredWanId !== observedWanId) {
    mismatch('CONFIGURED_WAN_DIFFERS_FROM_OBSERVED', 'wan',
      `configured WAN ${configuredWanId} but observed traffic on ${observedWanId}`);
  }

  // --- WAN ---
  const wanEnabledCfg = boolOrNull(wan.configured?.enabled) ?? boolOrNull(wan.node?.enabled);
  const wanUp = upState(wan.observed);
  let wanStatus = 'UNKNOWN';
  if (!wan.node) wanStatus = 'UNAVAILABLE';
  else if (wanEnabledCfg === false) wanStatus = 'BLOCKED';
  else if (wanUp === true) wanStatus = 'OK';
  else if (wanUp === false) wanStatus = 'DOWN';
  if (wanEnabledCfg === false && wanUp === true) {
    mismatch('WAN_CONFIGURED_DISABLED_OBSERVED_UP', 'wan', 'WAN is configured disabled but observed up; configuration wins');
  }
  if (wanEnabledCfg === true && wanUp === false) {
    mismatch('WAN_CONFIGURED_ENABLED_OBSERVED_DOWN', 'wan', 'WAN is configured enabled but observed down');
  }

  // --- VPN / Bonding (one stage, both sub-parts reported) ---
  const vpnModeRaw = vpn.configured?.mode ?? vpn.node?.mode ?? null;
  const vpnMode = typeof vpnModeRaw === 'string' ? vpnModeRaw.toLowerCase()
    : vpn.node ? 'on' : 'off';
  const vpnRequired = vpnMode === 'required' || vpn.configured?.required === true || vpn.node?.required === true;
  const vpnWanted = vpnRequired || vpnMode === 'on' || vpnMode === 'enabled';
  const vpnUp = upState(vpn.observed);
  const bondingWanted = Boolean(bonding.node)
    && (boolOrNull(bonding.configured?.enabled) ?? boolOrNull(bonding.node?.enabled) ?? true);
  const bondingUp = upState(bonding.observed);
  const bondingMembers = Array.isArray(bonding.configured?.members) ? bonding.configured.members
    : Array.isArray(bonding.node?.members) ? bonding.node.members : null;

  let tunnelStatus;
  const tunnelReasons = [];
  if (!vpnWanted && !bondingWanted) {
    tunnelStatus = 'BYPASSED'; // direct path is a valid configuration, not a failure
    tunnelReasons.push('NO_VPN_OR_BONDING_CONFIGURED');
  } else if (vpnWanted && vpnUp === false && vpnRequired) {
    tunnelStatus = 'BLOCKED';
    tunnelReasons.push('VPN_REQUIRED_BUT_DOWN_NO_FALLBACK');
    mismatch('VPN_REQUIRED_OBSERVED_DOWN', 'vpn_bonding', 'VPN is required but observed down; traffic must not fall back to direct');
  } else if (bondingWanted && bondingUp === false && !vpnWanted) {
    tunnelStatus = 'DOWN';
    tunnelReasons.push('BONDING_OBSERVED_DOWN');
  } else if ((vpnWanted && vpnUp === null) || (bondingWanted && bondingUp === null)) {
    tunnelStatus = 'UNKNOWN';
    tunnelReasons.push('VPN_OR_BONDING_NOT_OBSERVED');
  } else if (vpnWanted && vpnUp === false) {
    tunnelStatus = 'DEGRADED';
    tunnelReasons.push('VPN_OPTIONAL_DOWN_FALLBACK_DIRECT');
    mismatch('VPN_OPTIONAL_OBSERVED_DOWN', 'vpn_bonding', 'optional VPN observed down; effective path falls back to direct WAN');
  } else {
    tunnelStatus = 'OK';
  }
  const tunnelConfiguredId = vpnWanted ? idOf(vpn) : bondingWanted ? idOf(bonding) : null;
  const tunnelObservedId = vpn.observed?.id ?? bonding.observed?.id ?? null;
  if (tunnelConfiguredId && tunnelObservedId && tunnelConfiguredId !== tunnelObservedId) {
    mismatch('CONFIGURED_TUNNEL_DIFFERS_FROM_OBSERVED', 'vpn_bonding',
      `configured ${tunnelConfiguredId} but observed ${tunnelObservedId}`);
  }

  // --- Internet ---
  const internetUp = upState(internet.observed);
  let internetStatus = 'UNKNOWN';
  if (internetUp === true) internetStatus = 'OK';
  else if (internetUp === false) internetStatus = 'DOWN';
  else if (!internet.node && !internet.observed) internetStatus = 'UNAVAILABLE';

  const stages = [
    { stage: 'device', label: 'Device', id: idOf(device), name: nameOf(device), status: deviceStatus,
      configured: sanitizeValue(device.configured ?? (device.node ? { blocked: deviceBlockedCfg } : null)),
      observed: sanitizeValue(device.observed), provenance: stageProvenance(device.node, device.observed, opts) },
    { stage: 'policy', label: 'Policy', id: idOf(policy), name: nameOf(policy), status: policyStatus,
      configured: sanitizeValue(policy.configured ?? (action ? { action } : null)),
      observed: sanitizeValue(policy.observed), provenance: stageProvenance(policy.node, policy.observed, opts) },
    { stage: 'wan', label: 'WAN', id: idOf(wan), name: nameOf(wan), status: wanStatus,
      configured: sanitizeValue(wan.configured ?? (wan.node ? { enabled: wanEnabledCfg } : null)),
      observed: sanitizeValue(wan.observed), provenance: stageProvenance(wan.node, wan.observed, opts) },
    { stage: 'vpn_bonding', label: 'VPN/Bonding', id: tunnelConfiguredId, name: nameOf(vpn) ?? nameOf(bonding),
      status: tunnelStatus, reasons: tunnelReasons,
      configured: sanitizeValue({
        vpn: vpnWanted ? { id: idOf(vpn), mode: vpnMode, required: vpnRequired } : null,
        bonding: bondingWanted ? { id: idOf(bonding), members: bondingMembers } : null,
      }),
      observed: sanitizeValue({ vpn: vpn.observed, bonding: bonding.observed }),
      provenance: stageProvenance(vpn.node ?? bonding.node, vpn.observed ?? bonding.observed, opts) },
    { stage: 'internet', label: 'Internet', id: idOf(internet), name: nameOf(internet), status: internetStatus,
      configured: sanitizeValue(internet.configured),
      observed: sanitizeValue(internet.observed), provenance: stageProvenance(internet.node, internet.observed, opts) },
  ];

  // First hard blocker in path order wins; downstream stages are then
  // reported as blocked by it, whatever their own observation says.
  const hardBlock = stages.find((s) => ['BLOCKED', 'DOWN', 'UNAVAILABLE'].includes(s.status)
    && !(s.stage === 'policy' && s.status === 'UNAVAILABLE'));
  let reachable = null;
  let status = 'UNKNOWN';
  if (hardBlock) {
    const idx = stages.indexOf(hardBlock);
    for (let i = idx + 1; i < stages.length; i += 1) {
      stages[i] = { ...stages[i], status: 'BLOCKED', blockedBy: hardBlock.stage,
        reportedStatus: stages[i].status };
    }
    reachable = false;
    status = hardBlock.status === 'BLOCKED' ? 'BLOCKED' : 'DOWN';
  } else if (stages.some((s) => s.status === 'UNKNOWN')) {
    reachable = null; // cannot claim connectivity without observation
    status = 'UNKNOWN';
  } else if (stages.some((s) => s.status === 'DEGRADED')) {
    reachable = internetStatus === 'OK' ? true : null;
    status = 'DEGRADED';
  } else {
    reachable = true;
    status = 'CONNECTED';
  }

  return {
    path: PATH_LABEL,
    stages,
    status,
    reachable,
    firstBlocker: hardBlock ? hardBlock.stage : null,
    configuredPath: {
      deviceId: idOf(device), policyId: idOf(policy), policyAction: action,
      wanId: configuredWanId ?? null, vpnId: vpnWanted ? idOf(vpn) : null,
      bondingId: bondingWanted ? idOf(bonding) : null,
    },
    observedPath: {
      deviceOnline: deviceUp, wanId: observedWanId ?? (wanUp === null ? null : idOf(wan)),
      wanUp, vpnUp: vpnWanted ? vpnUp : null, bondingUp: bondingWanted ? bondingUp : null,
      internetReachable: internetUp,
    },
    mismatches,
  };
}

// ---------------------------------------------------------------------------
// Event center: bounded ring, monotonic ids (never reused, even after
// eviction or clear), every event carries id + severity + source.
// ---------------------------------------------------------------------------
function normalizeSeverity(value) {
  if (typeof value !== 'string') return null;
  const s = value.toLowerCase();
  if (s === 'warn') return 'warning';
  if (s === 'err') return 'error';
  if (s === 'crit' || s === 'fatal' || s === 'alert' || s === 'emerg') return 'critical';
  return SEVERITIES.includes(s) ? s : null;
}

function validateEvent(input, options = {}) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(input)) return { ok: false, errors: [{ field: '$', code: 'INVALID_OBJECT' }], value: null };
  const severity = input.severity === undefined ? 'info' : normalizeSeverity(input.severity);
  if (!severity) err('severity', 'INVALID_SEVERITY');
  let source = 'unknown';
  if (input.source !== undefined) {
    if (typeof input.source === 'string' && input.source.trim()
      && input.source.trim().length <= 64 && !/[\u0000-\u001f\u007f]/.test(input.source)) {
      source = redactText(input.source.trim());
    } else err('source', 'INVALID_SOURCE');
  }
  let id = null;
  if (input.id !== undefined && input.id !== null) {
    if (typeof input.id === 'string' && ID_RE.test(input.id)) id = input.id;
    else err('id', 'INVALID_ID');
  }
  let category = 'unknown';
  if (input.category !== undefined) {
    if (typeof input.category === 'string' && /^[a-z][a-z0-9_-]{0,31}$/i.test(input.category)) {
      category = input.category.toLowerCase();
    } else err('category', 'INVALID_CATEGORY');
  }
  let type = 'UNKNOWN';
  if (input.type !== undefined) {
    if (typeof input.type === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(input.type)) type = input.type;
    else err('type', 'INVALID_TYPE');
  }
  let message = '';
  let messageTruncated = false;
  if (input.message !== undefined) {
    if (typeof input.message !== 'string') err('message', 'INVALID_MESSAGE');
    else {
      message = redactText(input.message);
      if (message.length > LIMITS.messageMaxChars) {
        message = message.slice(0, LIMITS.messageMaxChars);
        messageTruncated = true;
      }
    }
  }
  let at = null;
  if (input.at !== undefined && input.at !== null) {
    at = toIso(input.at);
    if (!at) err('at', 'INVALID_TIMESTAMP');
  }
  let details = null;
  if (input.details !== undefined && input.details !== null) {
    if (!isPlainObject(input.details)) err('details', 'INVALID_DETAILS');
    else {
      details = sanitizeValue(input.details);
      if (JSON.stringify(details).length > LIMITS.detailMaxChars) err('details', 'DETAILS_TOO_LARGE');
    }
  }
  if (errors.length) return { ok: false, errors, value: null };
  return {
    ok: true,
    errors,
    value: {
      id, severity, source, category, type, message, messageTruncated, at, details,
      provenance: normalizeProvenance(
        isPlainObject(input.provenance) ? { ...input.provenance, observedAt: input.provenance.observedAt ?? at }
          : { provenance: input.provenance, environment: input.environment, capability: input.capability, observedAt: at },
        options,
      ),
    },
  };
}

function createEventCenter(options = {}) {
  const opts = isPlainObject(options) ? options : {};
  let capacity = opts.capacity === undefined ? LIMITS.eventCapacityDefault : opts.capacity;
  if (!Number.isInteger(capacity) || capacity < 1) throw new TypeError('INVALID_CAPACITY');
  capacity = Math.min(capacity, LIMITS.eventCapacityMax);
  const items = [];
  const retainedIds = new Set();
  let dropped = 0;
  let nextSeq = 1;

  const counts = () => {
    const bySeverity = {}; const bySource = {}; const byCategory = {};
    for (const e of items) {
      bySeverity[e.severity] = (bySeverity[e.severity] || 0) + 1;
      bySource[e.source] = (bySource[e.source] || 0) + 1;
      byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    }
    return { bySeverity, bySource, byCategory };
  };

  return {
    capacity,
    get size() { return items.length; },
    get dropped() { return dropped; },
    push(event) {
      const r = validateEvent(event, opts);
      if (!r.ok) return { ok: false, errors: r.errors };
      const seq = nextSeq;
      const id = r.value.id ?? `evt-${String(seq).padStart(6, '0')}`;
      if (retainedIds.has(id)) return { ok: false, errors: [{ field: 'id', code: 'DUPLICATE_ID' }] };
      nextSeq += 1;
      const stored = { ...r.value, id, seq };
      items.push(stored);
      retainedIds.add(id);
      while (items.length > capacity) {
        retainedIds.delete(items.shift().id);
        dropped += 1;
      }
      return { ok: true, event: clone(stored), size: items.length, dropped };
    },
    list(filter = {}) {
      const f = isPlainObject(filter) ? filter : {};
      let limit = f.limit === undefined ? LIMITS.eventListDefault : f.limit;
      if (!Number.isInteger(limit) || limit < 0) limit = 0;
      limit = Math.min(limit, LIMITS.eventListMax);
      const minRank = f.minSeverity === undefined ? null : SEVERITY_RANK[normalizeSeverity(f.minSeverity)];
      const out = items.filter((e) =>
        (f.severity === undefined || e.severity === normalizeSeverity(f.severity))
        && (minRank === null || minRank === undefined || SEVERITY_RANK[e.severity] >= minRank)
        && (f.source === undefined || e.source === f.source)
        && (f.category === undefined || e.category === f.category)
        && (f.sinceSeq === undefined || e.seq > f.sinceSeq));
      return out.slice(Math.max(0, out.length - limit)).map((e) => clone(e));
    },
    latest() { return items.length ? clone(items[items.length - 1]) : null; },
    clear() { items.length = 0; retainedIds.clear(); dropped = 0; }, // seq/id counter keeps increasing
    summary() {
      return {
        labOnly: true, capacity, size: items.length, dropped, nextSeq,
        ...counts(),
        lastEventAt: items.length ? items[items.length - 1].at : null,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// System health: process health and network health are different claims.
// A running panel process proves nothing about WAN/DNS/internet, and a
// healthy network observation does not resurrect a dead process.
// ---------------------------------------------------------------------------
function normalizeHealthState(value) {
  if (typeof value === 'boolean') return value ? 'HEALTHY' : 'DOWN';
  if (typeof value !== 'string') return 'UNKNOWN';
  const s = value.toLowerCase();
  if (['healthy', 'up', 'online', 'ok', 'running', 'reachable', 'connected'].includes(s)) return 'HEALTHY';
  if (['degraded', 'partial', 'warning'].includes(s)) return 'DEGRADED';
  if (['down', 'offline', 'stopped', 'dead', 'unreachable', 'disconnected', 'error'].includes(s)) return 'DOWN';
  return 'UNKNOWN';
}

function healthSection(node, opts) {
  const src = isPlainObject(node) ? node : {};
  const reported = normalizeHealthState(src.status ?? src.state ?? src.running ?? src.up ?? src.reachable);
  const prov = normalizeProvenance(
    isPlainObject(src.provenance) ? src.provenance
      : { provenance: src.provenance, environment: src.environment, capability: src.capability,
          observedAt: src.observedAt ?? src.at },
    opts,
  );
  // Stale/unavailable/error/not-run evidence cannot support a current
  // health claim; the reported value is kept, the effective one is UNKNOWN.
  const unusable = ['STALE', 'UNAVAILABLE', 'ERROR', 'NOT_RUN'].includes(prov.provenance);
  return {
    reportedStatus: reported,
    status: unusable && reported !== 'UNKNOWN' ? 'UNKNOWN' : reported,
    provenance: prov,
    ...(unusable && reported !== 'UNKNOWN' ? { downgradedReason: `PROVENANCE_${prov.provenance}` } : {}),
  };
}

function systemHealth(input = {}, options = {}) {
  const src = isPlainObject(input) ? input : {};
  const opts = { now: options.now ?? src.now, staleAfterMs: options.staleAfterMs ?? src.staleAfterMs };
  const warnings = [];

  const processSection = healthSection(src.process, opts);
  if (isPlainObject(src.process) && Number.isFinite(src.process.uptimeSec)) {
    processSection.uptimeSec = src.process.uptimeSec;
  }

  const netSrc = isPlainObject(src.network) ? src.network : {};
  const components = {};
  for (const name of ['wan', 'internet', 'dns', 'vpn']) {
    if (netSrc[name] !== undefined) {
      components[name] = healthSection(isPlainObject(netSrc[name]) ? netSrc[name] : { status: netSrc[name] }, opts);
    }
  }
  let networkReported = normalizeHealthState(netSrc.status ?? netSrc.state);
  if (networkReported === 'UNKNOWN' && Object.keys(components).length) {
    const states = Object.values(components).map((c) => c.status);
    // internet/wan down is network-down; dns/vpn down alone is degraded.
    if (components.internet?.status === 'DOWN' || components.wan?.status === 'DOWN') networkReported = 'DOWN';
    else if (states.includes('DOWN') || states.includes('DEGRADED')) networkReported = 'DEGRADED';
    else if (states.every((s) => s === 'HEALTHY')) networkReported = 'HEALTHY';
  }
  const networkSection = {
    ...healthSection({ ...netSrc, status: networkReported }, opts),
    components,
  };
  // Component-derived status already applied provenance per component; only
  // downgrade for the network-level claim itself when explicitly given.
  if (netSrc.status === undefined && netSrc.state === undefined) {
    networkSection.status = networkReported;
    delete networkSection.downgradedReason;
  }

  const p = processSection.status;
  const n = networkSection.status;
  let overall = 'UNKNOWN';
  if (p === 'DOWN' || n === 'DOWN') overall = 'DOWN';
  else if (p === 'HEALTHY' && n === 'HEALTHY') overall = 'HEALTHY';
  else if (p === 'DEGRADED' || n === 'DEGRADED') overall = 'DEGRADED';
  else overall = 'UNKNOWN';

  if (p === 'HEALTHY' && n !== 'HEALTHY') warnings.push('PROCESS_HEALTHY_DOES_NOT_PROVE_NETWORK_HEALTH');
  if (n === 'HEALTHY' && p !== 'HEALTHY') warnings.push('NETWORK_HEALTHY_DOES_NOT_PROVE_PROCESS_HEALTH');
  if (processSection.provenance.provenance === 'MOCK' || networkSection.provenance.provenance === 'MOCK'
    || Object.values(components).some((c) => c.provenance.provenance === 'MOCK')) {
    warnings.push('MOCK_HEALTH_IS_NOT_REAL_HEALTH');
  }

  return {
    overall,
    // Real health requires both sections healthy on real, live evidence.
    realHealthy: overall === 'HEALTHY'
      && processSection.provenance.isRealLive
      && (networkSection.provenance.isRealLive
        || (Object.keys(components).length > 0
          && Object.values(components).every((c) => c.provenance.isRealLive))),
    process: processSection,
    network: networkSection,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Diagnostics: categorize + sanitize syslog lines. Raw lines are never
// returned (they may carry secrets); unknown lines are kept as 'unknown',
// not dropped.
// ---------------------------------------------------------------------------
const DIAGNOSTIC_RULES = Object.freeze([
  ['auth', /\b(auth|login|logon|password|credential|permission denied|unauthorized|forbidden|ssh|pam_|sudo)\b/i],
  ['firewall', /\b(firewall|iptables|nftables|nft|conntrack|DROP|REJECT|blocked by|port.?forward|nat)\b/i],
  ['vpn', /\b(vpn|wireguard|openvpn|ipsec|ikev2|wg\d*|tun\d*|handshake)\b/i],
  ['bonding', /\b(bonding|bond\d*|multipath|mptcp|aggregation|failover)\b/i],
  ['cellular', /\b(cellular|lte|5g|nr|modem|sim|imei|rsrp|rsrq|sinr|at\+|qmi|mbim|d5h|x28|band|cell)\b/i],
  ['wifi', /\b(wifi|wi-fi|wlan|hostapd|wpa|ssid|802\.11|radio|channel)\b/i],
  ['dns', /\b(dns|named|resolver|nxdomain|servfail|doh|dot)\b/i],
  // dnsmasq serves both DNS and DHCP, so the process name alone must not
  // decide the category; the message keywords do.
  ['dhcp', /\b(dhcp|dhcpd|dhcpc|lease)\b/i],
  ['wan', /\b(wan|pppoe|ppp|uplink|gateway|default route|link (up|down)|eth\d|carrier)\b/i],
  ['config', /\b(config|configuration|settings|uci|profile|backup|restore|firmware|upgrade)\b/i],
  ['system', /\b(kernel|systemd|init|process|service|daemon|oom|memory|cpu|disk|reboot|boot|watchdog|crash|segfault)\b/i],
]);
const SYSLOG_SEVERITY = Object.freeze(
  ['critical', 'critical', 'critical', 'error', 'warning', 'notice', 'info', 'debug'],
);

function inferSeverity(text, prioritySeverity) {
  if (prioritySeverity) return prioritySeverity;
  if (/\b(emerg|alert|crit|fatal|panic|segfault|oom|killed)\b/i.test(text)) return 'critical';
  if (/\b(error|err|fail(ed|ure)?|down|unreachable|timeout|timed out|refused|denied|invalid)\b/i.test(text)) return 'error';
  if (/\b(warn(ing)?|degraded|retry|retries|unstable|flapping|slow)\b/i.test(text)) return 'warning';
  if (/\b(recovered|restored|connected|link up|started|ready|notice)\b/i.test(text)) return 'notice';
  return 'info';
}

function categorizeSyslogLine(line, lineNo = null) {
  const raw = typeof line === 'string' ? line.slice(0, LIMITS.lineMaxChars) : '';
  let rest = raw.trim();
  let prioritySeverity = null;
  const pri = rest.match(/^<(\d{1,3})>\s*/);
  if (pri) {
    const value = Number(pri[1]);
    if (value <= 191) prioritySeverity = SYSLOG_SEVERITY[value % 8];
    rest = rest.slice(pri[0].length);
  }
  let at = null;
  let host = null;
  let processName = null;
  let pid = null;

  const iso = rest.match(/^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\s+(.*)$/);
  const rfc3164 = rest.match(/^([A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+(\S+)\s+(.*)$/);
  if (iso) { at = toIso(iso[1].replace(' ', 'T')); rest = iso[2]; }
  else if (rfc3164) { host = redactText(rfc3164[2]).slice(0, 64); rest = rfc3164[3]; }
  const proc = rest.match(/^([A-Za-z0-9._/-]{1,64})(?:\[(\d{1,7})\])?:\s*(.*)$/);
  if (proc && (host || iso || pri)) {
    processName = proc[1];
    pid = proc[2] ? Number(proc[2]) : null;
    rest = proc[3];
  }
  const message = redactText(rest).slice(0, LIMITS.messageMaxChars);
  // Score by match count (process name weighted) rather than first-match:
  // an incidental identifier (e.g. an IMEI mentioned in a wifi line) must
  // not outvote the line's actual subject. Ties keep rule order above.
  let category = 'unknown';
  let bestScore = 0;
  for (const [name, re] of DIAGNOSTIC_RULES) {
    const global = new RegExp(re.source, 'gi');
    const score = (message.match(global) || []).length
      + (processName && re.test(processName) ? 3 : 0);
    if (score > bestScore) { bestScore = score; category = name; }
  }
  return {
    lineNo,
    at,
    host,
    process: processName,
    pid,
    category,
    severity: inferSeverity(message, prioritySeverity),
    message,
    truncated: typeof line === 'string' && line.length > LIMITS.lineMaxChars,
  };
}

function parseDiagnostics(input, options = {}) {
  const opts = isPlainObject(options) ? options : {};
  const lines = typeof input === 'string' ? input.split(/\r?\n/)
    : Array.isArray(input) ? input : [];
  let maxLines = opts.maxLines === undefined ? LIMITS.diagnosticsMaxLinesDefault : opts.maxLines;
  if (!Number.isInteger(maxLines) || maxLines < 0) maxLines = 0;
  maxLines = Math.min(maxLines, LIMITS.diagnosticsMaxLinesHard);
  const nonEmpty = lines.filter((l) => typeof l === 'string' && l.trim());
  const kept = nonEmpty.slice(0, maxLines);
  const entries = kept.map((l, i) => ({ id: `diag-${String(i + 1).padStart(6, '0')}`, ...categorizeSyslogLine(l, i + 1) }));
  const byCategory = {}; const bySeverity = {};
  for (const e of entries) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    bySeverity[e.severity] = (bySeverity[e.severity] || 0) + 1;
  }
  return {
    entries,
    summary: {
      totalLines: nonEmpty.length,
      parsed: entries.length,
      dropped: nonEmpty.length - entries.length,
      truncated: nonEmpty.length > entries.length,
      byCategory,
      bySeverity,
    },
    provenance: normalizeProvenance(
      isPlainObject(opts.provenance) ? opts.provenance
        : { provenance: opts.provenance, environment: opts.environment, capability: opts.capability, observedAt: opts.observedAt },
      opts,
    ),
  };
}

// ---------------------------------------------------------------------------
// Aggregator: one product-state snapshot. Missing sections stay
// UNAVAILABLE/NOT_RUN; nothing is filled in from another section.
// ---------------------------------------------------------------------------
function buildProductState(input = {}, options = {}) {
  const src = isPlainObject(input) ? input : {};
  const opts = { now: options.now ?? src.now, staleAfterMs: options.staleAfterMs ?? src.staleAfterMs };
  const generatedAt = toIso(opts.now) ?? new Date().toISOString();

  const deviceInputs = Array.isArray(src.devices) ? src.devices.slice(0, LIMITS.maxArray) : [];
  const devices = deviceInputs.map((d) => buildEffectivePath(
    isPlainObject(d) && d.device ? d : { device: d, policy: src.policy, wan: src.wan, vpn: src.vpn, bonding: src.bonding, internet: src.internet },
    opts,
  ));

  let events;
  if (src.eventCenter && typeof src.eventCenter.summary === 'function') {
    events = { summary: src.eventCenter.summary(), latest: src.eventCenter.list({ limit: 20 }) };
  } else if (Array.isArray(src.events)) {
    const center = createEventCenter({ capacity: LIMITS.eventCapacityMax, ...opts });
    let rejected = 0;
    for (const e of src.events.slice(-LIMITS.eventCapacityMax)) {
      if (!center.push(e).ok) rejected += 1;
    }
    events = { summary: { ...center.summary(), rejected }, latest: center.list({ limit: 20 }) };
  } else {
    events = { summary: null, latest: [], provenance: normalizeProvenance({ provenance: 'NOT_RUN' }, opts) };
  }

  const health = systemHealth(src.health ?? {}, opts);
  const modem = src.modem || src.d5h
    ? d5hHistoricalInfo(src.modem ?? src.d5h, opts)
    : { model: 'D5H-EA62', historical: true, isLive: false, provenance: 'UNAVAILABLE',
        environment: 'LAB', capability: 'UNVERIFIED', label: 'HISTORICAL — not LIVE · UNAVAILABLE · LAB · UNVERIFIED',
        warnings: ['D5H_HISTORICAL_INFO_NOT_LIVE'], info: null };
  const diagnostics = src.diagnostics !== undefined
    ? parseDiagnostics(src.diagnostics, { ...opts, ...(isPlainObject(src.diagnosticsOptions) ? src.diagnosticsOptions : {}) })
    : { entries: [], summary: null, provenance: normalizeProvenance({ provenance: 'NOT_RUN' }, opts) };

  const provenanceCounts = {};
  const tally = (p) => { if (p) provenanceCounts[p] = (provenanceCounts[p] || 0) + 1; };
  for (const d of devices) for (const s of d.stages) tally(s.provenance.provenance);
  tally(health.process.provenance.provenance);
  tally(health.network.provenance.provenance);
  tally(modem.provenance);

  return {
    labOnly: true,
    generatedAt,
    path: PATH_LABEL,
    devices,
    events,
    health,
    modem,
    diagnostics: { summary: diagnostics.summary, entries: diagnostics.entries, provenance: diagnostics.provenance },
    provenanceCounts,
  };
}

module.exports = {
  PROVENANCE, ENVIRONMENTS, CAPABILITIES, SEVERITIES, SEVERITY_RANK,
  PATH_STAGES, PATH_LABEL, HEALTH_STATES, DIAGNOSTIC_CATEGORIES, DIAGNOSTIC_RULES, LIMITS,
  normalizeProvenance, d5hHistoricalInfo,
  buildEffectivePath,
  normalizeSeverity, validateEvent, createEventCenter,
  normalizeHealthState, systemHealth,
  categorizeSyslogLine, parseDiagnostics,
  buildProductState,
  redactText, sanitizeValue,
};
