// LAB_ONLY: WP1 Internet Center + WP3 unified policy editor backend model.
// Pure logic only: no network, no modem access, no routing/firewall/DNS/QoS
// changes, no persistence, no apply engine. This module is a *view/editor
// model over* the existing engines — it reuses multiwan.cjs (config +
// capability gating), wan-integration.cjs (WAN provenance + failover
// cross-checks), qos.cjs (line rates / effective limits), devices.cjs
// (device/group effective policy), dns-policy.cjs (DNS validation +
// effective chain), firewall.cjs (rule validation + conflict preview),
// bonding-contract.cjs (bonding honesty) and vpn-adapter.cjs (profile
// validation/redaction). It deliberately does NOT re-implement any of them.
//
// Honesty rules:
//  * A WAN metric with no caller-injected observation is UNAVAILABLE with a
//    null value — never 0, never "healthy", never copied from another WAN.
//  * STALE observations keep their values but are labelled STALE.
//  * True bonding is UNVERIFIED: bonding-contract.cjs can never verify it
//    without live same-socket evidence, and load-balancing is not bonding.
//  * Policy states distinguish Saved (validated draft) from Applied
//    (caller-reported apply + verification), Failed and Unverified
//    (applied but not verified). Nothing here applies anything.
'use strict';

const multiwan = require('./multiwan.cjs');
const wanIntegration = require('./wan-integration.cjs');
const qos = require('./qos.cjs');
const devices = require('./devices.cjs');
const dnsPolicy = require('./dns-policy.cjs');
const firewall = require('./firewall.cjs');
const bondingContract = require('./bonding-contract.cjs');
const vpnAdapter = require('./vpn-adapter.cjs');

const UNAVAILABLE = 'UNAVAILABLE';
const UNVERIFIED = 'UNVERIFIED';
const POLICY_STATES = Object.freeze(['Saved', 'Applied', 'Failed', 'Unverified']);
const MAX_RULES = 256;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SERVICE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const collector = () => {
  const errors = []; const warnings = [];
  const push = (list) => (path, code, message) => {
    if (list.length < 100) list.push({ path, code, message });
  };
  return { errors, warnings, error: push(errors), warn: push(warnings) };
};
const metric = (value, provenance) => (value === null || value === undefined
  ? { value: null, status: UNAVAILABLE }
  : { value, status: provenance === 'LIVE' ? 'OK' : provenance || UNAVAILABLE });

/* ============================ WP1: Internet Center ============================ */

/**
 * validateFailoverSettings(settings, wans?) -> { ok, errors, warnings, value }
 * Canonical fields/ranges mirror wan-integration.cjs normalizeFailover
 * (healthCheckIntervalMs 500-300000, down/upThreshold 1-20,
 * hysteresisMs/cooldownMs 0-3600000, failback boolean; documented defaults
 * 5000/3/2/0/30000/true). When `wans` (multiwan-normalised or raw
 * {id,priority,weight,enabled,preferred}) are supplied, the settings are
 * additionally cross-checked by wan-integration's own validator so flap /
 * primary-backup contradictions come from that engine, not a copy of it.
 * `failbackEnabled` is accepted as an alias of `failback`; disagreement is
 * an error, never silently resolved.
 */
function validateFailoverSettings(settings, wans) {
  const c = collector();
  if (settings !== undefined && settings !== null && !isPlainObject(settings)) {
    c.error('failover', 'INVALID_FAILOVER', 'failover settings must be an object');
    return { ok: false, errors: c.errors, warnings: c.warnings, value: null };
  }
  const f = isPlainObject(settings) ? settings : {};
  if (f.failback !== undefined && f.failbackEnabled !== undefined
      && Boolean(f.failback) !== Boolean(f.failbackEnabled)) {
    c.error('failover.failback', 'FAILBACK_CONFLICT', 'failback and failbackEnabled disagree');
  }
  const failbackRaw = f.failback ?? f.failbackEnabled;
  if (failbackRaw !== undefined && typeof failbackRaw !== 'boolean') {
    c.error('failover.failback', 'INVALID_FAILBACK', 'failback must be a boolean');
  }
  const value = {
    healthCheckIntervalMs: f.healthCheckIntervalMs ?? 5000,
    downThreshold: f.downThreshold ?? 3,
    upThreshold: f.upThreshold ?? 2,
    hysteresisMs: f.hysteresisMs ?? 0,
    cooldownMs: f.cooldownMs ?? 30000,
    failback: failbackRaw === undefined ? true : failbackRaw === true,
  };
  const range = (field, min, max) => {
    const v = value[field];
    if (!Number.isInteger(v) || v < min || v > max) {
      c.error(`failover.${field}`, 'INVALID_FAILOVER_VALUE', `${field} must be an integer ${min}-${max}`);
    }
  };
  range('healthCheckIntervalMs', 500, 300000);
  range('downThreshold', 1, 20);
  range('upThreshold', 1, 20);
  range('hysteresisMs', 0, 3600000);
  range('cooldownMs', 0, 3600000);

  // Cross-field flap guards (same codes/severities as wan-integration.cjs).
  if (value.upThreshold < 2 && value.hysteresisMs === 0) {
    c.warn('failover', 'WEAK_HYSTERESIS', 'upThreshold 1 with no hysteresisMs lets one good probe trigger failback');
  }
  if (value.cooldownMs === 0 && value.failback) {
    c.error('failover.cooldownMs', 'FAILBACK_WITHOUT_COOLDOWN', 'failback with cooldownMs 0 risks flapping between WANs');
  }
  if (value.cooldownMs > 0 && value.cooldownMs < value.healthCheckIntervalMs) {
    c.warn('failover.cooldownMs', 'COOLDOWN_SHORTER_THAN_PROBE', 'cooldownMs is shorter than one health-check interval');
  }
  if (value.hysteresisMs > value.cooldownMs && value.cooldownMs > 0 && value.failback) {
    c.warn('failover', 'HYSTERESIS_EXCEEDS_COOLDOWN', 'hysteresisMs exceeds cooldownMs; effective failback delay is hysteresisMs');
  }

  if (Array.isArray(wans) && wans.length >= 2 && c.errors.length === 0) {
    // Delegate the member/failover coherence check to wan-integration.
    const members = wans.map((w, i) => ({
      wanId: w.id ?? w.wanId, priority: w.priority ?? i + 1,
      weight: w.weight ?? 1, enabled: w.enabled !== false,
      role: w.preferred ? 'primary' : (w.enabled === false ? 'member' : 'backup'),
    }));
    const delegated = wanIntegration.validateMultiWanConfig(
      { mode: 'active-backup', members, failover: value },
    );
    for (const e of delegated.errors) {
      if (e.path.startsWith('failover') && !c.errors.some((x) => x.code === e.code)) {
        c.error(e.path, e.code, e.message);
      }
    }
    for (const conflict of delegated.conflicts) {
      // Member-shape conflicts (weight-in-failover, primary-vs-priority)
      // describe the WAN set, not these settings, and the delegated check
      // is forced to active-backup — surface them as warnings, and drop
      // the weight note that only exists because of that forcing.
      if (conflict.code === 'WEIGHT_IGNORED_IN_FAILOVER') continue;
      if (!c.warnings.some((x) => x.code === conflict.code)) {
        c.warnings.push({ path: conflict.path, code: conflict.code, message: conflict.message });
      }
    }
  }
  const ok = c.errors.length === 0;
  return { ok, errors: c.errors, warnings: c.warnings, value: ok ? value : null };
}

function bondingView(rawBonding, mode) {
  // bonding-contract is the authority: verifiedTrueBonding is always false
  // until live same-socket payload evidence exists, so the center can only
  // ever report UNVERIFIED here — with the reason, not a bare label.
  const detail = isPlainObject(rawBonding)
    ? bondingContract.validateBondingStatus(rawBonding)
    : null;
  const classification = detail ? detail.value.classification : 'unknown';
  return {
    status: UNVERIFIED,
    verified: false,
    classification,
    reason: mode === 'bonding' || classification === 'unverified-bonding-claim'
      ? 'TRUE_BONDING_UNVERIFIED: no live evidence of one connection carrying payload across distinct WANs'
      : 'NO_LIVE_SAME_SOCKET_EVIDENCE: true bonding has not been verified on this gateway; load-balancing/failover are not bonding',
    detail: detail ? detail.value : bondingContract.createUnknownBondingStatus(),
    warnings: detail ? detail.warnings : [],
  };
}

function qosLineRates(qosConfig, wanIds, c) {
  if (qosConfig === undefined || qosConfig === null) {
    return {
      status: UNAVAILABLE, enabled: null,
      perWan: Object.fromEntries(wanIds.map((id) => [id, { status: UNAVAILABLE, down: null, up: null }])),
    };
  }
  const v = qos.validateQosConfig(qosConfig, { wanIds });
  for (const e of v.errors) c.error(`qos.${e.path}`, e.code, `QoS: ${e.code} at ${e.path}`);
  for (const w of v.warnings) c.warn(`qos.${w.path}`, w.code, `QoS: ${w.code} at ${w.path}`);
  const perWan = {};
  for (const id of wanIds) {
    const entry = v.normalized?.wans.find((e) => e.id === id) || null;
    if (!entry) { perWan[id] = { status: UNAVAILABLE, down: null, up: null }; continue; }
    const dir = (lim) => (lim ? {
      minKbps: lim.minKbps, maxKbps: lim.maxKbps,
      min: lim.minKbps === null ? null : qos.formatRate(lim.minKbps),
      max: qos.formatRate(lim.maxKbps), // null max -> 'unlimited' (qos.cjs)
    } : null);
    perWan[id] = { status: 'OK', priority: entry.priority, down: dir(entry.down), up: dir(entry.up) };
  }
  return {
    status: v.ok ? 'OK' : 'INVALID',
    enabled: v.normalized ? v.normalized.enabled : null,
    global: v.normalized?.global || null,
    perWan,
  };
}

/**
 * buildInternetCenter(input, options?) -> internet-center model (WP1).
 * input: {
 *   multiwan: { mode, wans:[{id,name?,type:fiber|dsl|cellular|other,
 *               enabled?,priority?,weight?,preferred?}], assignments? },
 *   capabilities?,                       // multiwan capability gate
 *   wanStates?/observedWans?: [...],     // caller-injected observations only
 *   qos?: qos.cjs config, failover?: failover settings, bonding?: status
 * }
 * options: { now?, staleAfterMs?, allowLabMode? }
 * Roles: preferred/highest-priority enabled WAN is primary, other enabled
 * WANs are backup (failover order = priority asc via multiwan). Weighted
 * sharePercent is weight/totalWeight of enabled WANs; in other modes it is
 * null (weight does not split traffic there) rather than a fake split.
 */
function buildInternetCenter(input, options = {}) {
  const c = collector();
  if (!isPlainObject(input)) {
    c.error('', 'INVALID_INPUT', 'internet center input must be an object');
    return { ok: false, labOnly: true, errors: c.errors, warnings: c.warnings, wans: [], bonding: bondingView(null, null) };
  }
  const mw = multiwan.validateMultiWanConfig(
    input.multiwan, input.capabilities, { allowLabMode: options.allowLabMode === true },
  );
  for (const e of mw.errors) c.error(`multiwan.${e.path}`, e.code, e.message);
  for (const w of mw.warnings) c.warn(`multiwan.${w.path}`, w.code, w.message);
  if (!mw.ok) {
    return {
      ok: false, labOnly: true, errors: c.errors, warnings: c.warnings,
      mode: null, wans: [], primaryWanId: null, backupWanIds: [],
      bonding: bondingView(input.bonding, null),
    };
  }
  const cfg = mw.value;
  const ordered = multiwan.orderedEnabledWans(cfg);
  const primaryWanId = cfg.preferredWanId;
  const backupWanIds = ordered.filter((w) => w.id !== primaryWanId).map((w) => w.id);
  const totalWeight = ordered.reduce((s, w) => s + w.weight, 0);

  const observedRaw = input.wanStates ?? input.observedWans;
  const observed = wanIntegration.normalizeWanStates(
    Array.isArray(observedRaw) ? observedRaw : undefined,
    { now: options.now, staleAfterMs: options.staleAfterMs },
  );
  const observedById = new Map(observed.wans.filter((w) => w.id).map((w) => [w.id, w]));
  for (const id of observedById.keys()) {
    if (!cfg.wans.some((w) => w.id === id)) {
      c.warn('wanStates', 'OBSERVED_UNKNOWN_WAN', `observation for unconfigured WAN ${id} is not shown as a configured WAN`);
    }
  }

  const failover = validateFailoverSettings(input.failover, cfg.wans);
  for (const e of failover.errors) c.error(e.path, e.code, e.message);
  for (const w of failover.warnings) c.warn(w.path, w.code, w.message);
  if ((cfg.mode === 'failover') && ordered.length < 2) {
    c.warn('multiwan.mode', 'FAILOVER_SINGLE_WAN', 'failover with one enabled WAN has no backup');
  }

  const lineRates = qosLineRates(input.qos, cfg.wans.map((w) => w.id), c);

  const wans = cfg.wans.map((w) => {
    const obs = observedById.get(w.id) || null;
    const provenance = obs ? obs.provenance : UNAVAILABLE;
    const usable = obs && provenance !== UNAVAILABLE ? obs : null;
    const rx = usable ? usable.counters.rxBytes : null;
    const tx = usable ? usable.counters.txBytes : null;
    return {
      id: w.id, name: w.name, type: w.type, enabled: w.enabled,
      role: !w.enabled ? 'disabled' : w.id === primaryWanId ? 'primary' : 'backup',
      priority: w.priority, weight: w.weight,
      sharePercent: cfg.mode === 'weighted' && w.enabled && totalWeight > 0
        ? Math.round((w.weight / totalWeight) * 10000) / 100 : null,
      status: !w.enabled ? 'DISABLED' : usable ? usable.health : UNAVAILABLE,
      health: metric(usable && usable.health !== 'UNKNOWN' ? usable.health : null, provenance),
      provenance,
      observedAt: usable ? usable.observedAt : null,
      speed: {
        downBps: metric(usable ? usable.throughput.downBps : null, provenance),
        upBps: metric(usable ? usable.throughput.upBps : null, provenance),
      },
      usage: {
        rxBytes: metric(rx, provenance),
        txBytes: metric(tx, provenance),
        totalBytes: metric(rx !== null && tx !== null ? rx + tx : null, provenance),
      },
      latencyMs: metric(usable ? usable.latencyMs : null, provenance),
      lossPercent: metric(usable ? usable.lossPercent : null, provenance),
      qosLineRate: lineRates.perWan[w.id],
      warnings: obs ? obs.warnings : ['WAN_STATE_UNAVAILABLE'],
    };
  });

  const bonding = bondingView(input.bonding, cfg.mode);
  for (const w of bonding.warnings) c.warn(`bonding.${w.path}`, w.code, w.message);

  return {
    ok: c.errors.length === 0,
    labOnly: true,
    errors: c.errors, warnings: c.warnings,
    mode: cfg.mode, modeSupported: cfg.modeSupported, modeLabOnly: cfg.labOnly,
    routingModes: multiwan.getRoutingModes(input.capabilities),
    primaryWanId, backupWanIds,
    failoverOrder: ordered.map((w) => w.id),
    loadBalancing: {
      mode: cfg.mode,
      isBonding: false,
      totalWeight: cfg.mode === 'weighted' ? totalWeight : null,
      members: ordered.map((w) => ({
        wanId: w.id, role: w.id === primaryWanId ? 'primary' : 'backup',
        priority: w.priority, weight: w.weight,
        sharePercent: cfg.mode === 'weighted' && totalWeight > 0
          ? Math.round((w.weight / totalWeight) * 10000) / 100 : null,
      })),
    },
    wans,
    failover: { settings: failover.value, valid: failover.ok },
    qosLineRates: lineRates,
    bonding,
    assignments: cfg.assignments,
  };
}

/* ========================= WP3: unified policy editor ========================= */

function refsFrom(context) {
  const ctx = isPlainObject(context) ? context : {};
  const devicesConfig = isPlainObject(ctx.devicesConfig) ? ctx.devicesConfig : null;
  const ids = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === 'string') : null);
  const fromConfig = (key) => (devicesConfig && Array.isArray(devicesConfig[key])
    ? devicesConfig[key].filter(isPlainObject).map((x) => x.id).filter((x) => typeof x === 'string')
    : null);
  const vpnProfiles = Array.isArray(ctx.vpnProfiles) ? ctx.vpnProfiles : null;
  return {
    raw: ctx,
    devicesConfig,
    deviceIds: ids(ctx.deviceIds) ?? fromConfig('devices'),
    groupIds: ids(ctx.groupIds) ?? fromConfig('groups'),
    wanIds: ids(ctx.wanIds),
    vpnIds: ids(ctx.vpnIds) ?? (vpnProfiles
      ? vpnProfiles.filter(isPlainObject).map((p) => p.id).filter((x) => typeof x === 'string') : null),
    vpnProfiles,
    dnsProfileIds: ids(ctx.dnsProfileIds),
    dnsConfig: isPlainObject(ctx.dnsConfig) ? ctx.dnsConfig : null,
    dnsCapabilities: isPlainObject(ctx.dnsCapabilities) ? ctx.dnsCapabilities : {},
    qosConfig: isPlainObject(ctx.qosConfig) ? ctx.qosConfig : null,
    primaryWanId: typeof ctx.primaryWanId === 'string' ? ctx.primaryWanId : null,
  };
}

function checkRef(c, path, value, known, code, label) {
  if (value === null || value === undefined) return;
  if (typeof value !== 'string' || !ID_RE.test(value)) {
    c.error(path, `INVALID_${label}`, `${label.toLowerCase()} id is invalid`);
  } else if (known && !known.includes(value)) {
    c.error(path, code, `${label.toLowerCase()} ${value} is not known`);
  }
}

/**
 * validatePolicyRule(rule, context?) -> { ok, errors, warnings, value }
 * Rule: { id, name?, enabled?, priority? (1-1000, lower wins, default 500),
 *   match: { deviceId?, groupId?, service?, protocol?, port? },
 *   action: { wanId?|'auto', vpnId?|'direct', dnsServers?|dnsProfileId?,
 *             qos?: {down,up,priority?}, firewallAction? } }
 * Flat aliases (deviceId/wanId/vpnId/... at top level) are accepted and
 * normalised into match/action; a flat/nested disagreement is an error.
 * Reference existence is only asserted for id lists the caller supplies
 * (directly or via devicesConfig/vpnProfiles) — unknown is never invented.
 */
function validatePolicyRule(rule, context) {
  const c = collector();
  const refs = refsFrom(context);
  if (!isPlainObject(rule)) {
    c.error('rule', 'INVALID_RULE', 'policy rule must be an object');
    return { ok: false, errors: c.errors, warnings: c.warnings, value: null };
  }
  const matchIn = isPlainObject(rule.match) ? rule.match : {};
  const actionIn = isPlainObject(rule.action) ? rule.action : {};
  if (rule.match !== undefined && !isPlainObject(rule.match)) c.error('match', 'INVALID_MATCH', 'match must be an object');
  if (rule.action !== undefined && !isPlainObject(rule.action)) c.error('action', 'INVALID_ACTION', 'action must be an object');
  const pick = (nested, flat, path) => {
    if (nested !== undefined && flat !== undefined && nested !== flat) {
      c.error(path, 'FIELD_CONFLICT', `${path} given both nested and flat with different values`);
    }
    return nested ?? flat ?? null;
  };

  const id = rule.id;
  if (typeof id !== 'string' || !ID_RE.test(id)) c.error('id', 'INVALID_ID', 'rule id is required and must be a safe identifier');
  const name = typeof rule.name === 'string' && rule.name.trim() ? rule.name.trim().slice(0, 128) : (typeof id === 'string' ? id : null);
  const enabled = rule.enabled === undefined ? true : rule.enabled;
  if (typeof enabled !== 'boolean') c.error('enabled', 'INVALID_ENABLED', 'enabled must be a boolean');
  const priority = rule.priority === undefined ? 500 : rule.priority;
  if (!Number.isInteger(priority) || priority < 1 || priority > 1000) {
    c.error('priority', 'INVALID_PRIORITY', 'priority must be an integer 1-1000 (lower wins)');
  }

  const match = {
    deviceId: pick(matchIn.deviceId, rule.deviceId, 'match.deviceId'),
    groupId: pick(matchIn.groupId, rule.groupId, 'match.groupId'),
    service: pick(matchIn.service, rule.service, 'match.service'),
    protocol: pick(matchIn.protocol, rule.protocol, 'match.protocol'),
    port: pick(matchIn.port ?? matchIn.dstPort, rule.port ?? rule.dstPort, 'match.port'),
  };
  checkRef(c, 'match.deviceId', match.deviceId, refs.deviceIds, 'UNKNOWN_DEVICE', 'DEVICE');
  checkRef(c, 'match.groupId', match.groupId, refs.groupIds, 'UNKNOWN_GROUP', 'GROUP');
  if (match.service !== null && (typeof match.service !== 'string' || !SERVICE_RE.test(match.service))) {
    c.error('match.service', 'INVALID_SERVICE', 'service must be a safe identifier');
  } else if (typeof match.service === 'string') match.service = match.service.toLowerCase();
  if (match.protocol !== null) {
    match.protocol = typeof match.protocol === 'string' ? match.protocol.toLowerCase() : match.protocol;
    if (!['tcp', 'udp', 'any'].includes(match.protocol)) {
      c.error('match.protocol', 'INVALID_PROTOCOL', 'protocol must be tcp, udp or any');
    }
  }
  if (match.port !== null && (!Number.isInteger(match.port) || match.port < 1 || match.port > 65535)) {
    c.error('match.port', 'INVALID_PORT', 'port must be an integer 1-65535');
  }
  if (match.port !== null && match.protocol !== null && match.protocol !== 'tcp' && match.protocol !== 'udp') {
    c.error('match.port', 'PORT_REQUIRES_TCP_OR_UDP', 'a port match requires protocol tcp or udp');
  }
  // A device in a known config that also names a different group is a
  // contradiction the editor must surface, not resolve silently.
  if (match.deviceId && match.groupId && refs.devicesConfig && Array.isArray(refs.devicesConfig.devices)) {
    const dev = refs.devicesConfig.devices.find((d) => isPlainObject(d) && d.id === match.deviceId);
    if (dev && dev.group && dev.group !== match.groupId) {
      c.error('match.groupId', 'DEVICE_GROUP_MISMATCH', `device ${match.deviceId} belongs to group ${dev.group}, not ${match.groupId}`);
    }
  }

  const action = {
    wanId: pick(actionIn.wanId ?? actionIn.wan, rule.wanId ?? rule.wan, 'action.wanId'),
    vpnId: pick(actionIn.vpnId ?? actionIn.vpnProfileId, rule.vpnId ?? rule.vpnProfileId, 'action.vpnId'),
    dnsProfileId: pick(actionIn.dnsProfileId, rule.dnsProfileId, 'action.dnsProfileId'),
    dnsServers: actionIn.dnsServers ?? rule.dnsServers ?? null,
    qos: actionIn.qos ?? rule.qos ?? null,
    firewallAction: pick(actionIn.firewallAction, rule.firewallAction, 'action.firewallAction'),
  };
  if (action.wanId !== null && action.wanId !== 'auto') {
    checkRef(c, 'action.wanId', action.wanId, refs.wanIds, 'UNKNOWN_WAN', 'WAN');
  }
  if (action.vpnId !== null && action.vpnId !== 'direct') {
    checkRef(c, 'action.vpnId', action.vpnId, refs.vpnIds, 'UNKNOWN_VPN', 'VPN');
    const profile = refs.vpnProfiles?.find((p) => isPlainObject(p) && p.id === action.vpnId);
    if (profile) {
      const v = vpnAdapter.validateProfile(profile);
      if (!v.ok) c.error('action.vpnId', 'INVALID_VPN_PROFILE', `VPN profile ${action.vpnId} is invalid`);
      else if (v.profile.enabled === false) c.warn('action.vpnId', 'VPN_DISABLED', `VPN profile ${action.vpnId} is disabled`);
    }
  }
  checkRef(c, 'action.dnsProfileId', action.dnsProfileId, refs.dnsProfileIds, 'UNKNOWN_DNS_PROFILE', 'DNS_PROFILE');
  if (action.dnsServers !== null) {
    if (!Array.isArray(action.dnsServers) || action.dnsServers.length === 0 || action.dnsServers.length > 8) {
      c.error('action.dnsServers', 'INVALID_DNS_SERVERS', 'dnsServers must be an array of 1-8 servers');
      action.dnsServers = null;
    } else {
      const servers = [];
      action.dnsServers.forEach((s, i) => {
        const v = dnsPolicy.validateServer(isPlainObject(s) ? s : { address: s }, refs.dnsCapabilities);
        if (!v.ok) v.errors.forEach((e) => c.error(`action.dnsServers[${i}].${e.field}`, e.code, `DNS server: ${e.code}`));
        else servers.push(v.server);
      });
      action.dnsServers = servers;
    }
  }
  if (action.dnsProfileId && action.dnsServers) {
    c.error('action.dnsServers', 'DNS_ACTION_CONFLICT', 'give dnsProfileId or dnsServers, not both');
  }
  if (action.qos !== null) {
    if (!isPlainObject(action.qos)) {
      c.error('action.qos', 'INVALID_QOS', 'action.qos must be an object {down,up,priority?}');
      action.qos = null;
    } else {
      // Reuse qos.cjs validation/normalisation via its global entry.
      const v = qos.validateQosConfig({ global: action.qos });
      for (const e of v.errors) c.error(`action.qos.${e.path.replace(/^global\.?/, '')}`, e.code, `QoS: ${e.code}`);
      action.qos = v.normalized?.global
        ? { down: v.normalized.global.down, up: v.normalized.global.up, priority: v.normalized.global.priority }
        : null;
    }
  }
  if (action.firewallAction !== null) {
    action.firewallAction = typeof action.firewallAction === 'string'
      ? action.firewallAction.toLowerCase() : action.firewallAction;
    if (!firewall.ACTIONS.includes(action.firewallAction)) {
      c.error('action.firewallAction', 'INVALID_FIREWALL_ACTION', `firewallAction must be one of ${firewall.ACTIONS.join(', ')}`);
    }
  }
  const setsSomething = [action.wanId, action.vpnId, action.dnsProfileId, action.dnsServers,
    action.qos, action.firewallAction].some((v) => v !== null && v !== undefined);
  if (!setsSomething) {
    c.error('action', 'EMPTY_ACTION', 'a policy rule must set at least one of WAN/VPN/DNS/QoS/firewall');
  }

  const ok = c.errors.length === 0;
  return {
    ok, errors: c.errors, warnings: c.warnings,
    value: ok ? { id, name, enabled: enabled === true, priority, match, action } : null,
  };
}

const matchKey = (m) => [m.deviceId || '', m.groupId || '', m.service || '',
  m.protocol || '', m.port ?? ''].join('|');
const actionKey = (a) => JSON.stringify(a);
// Does match `outer` cover every subject `inner` covers? (null = any)
function matchCovers(outer, inner) {
  return ['deviceId', 'groupId', 'service', 'protocol', 'port']
    .every((k) => outer[k] === null || outer[k] === undefined || outer[k] === inner[k]
      || (k === 'protocol' && outer[k] === 'any'));
}
const matchOverlaps = (a, b) => ['deviceId', 'groupId', 'service', 'protocol', 'port']
  .every((k) => !a[k] || !b[k] || a[k] === b[k]
    || (k === 'protocol' && (a[k] === 'any' || b[k] === 'any')));

/**
 * detectPolicyConflicts(rules, context?) -> [{kind, ruleIds, winnerId, message}]
 * Kinds: DUPLICATE_RULE, SAME_PRIORITY_CONTRADICTION (overlapping, same
 * priority, different action — winner undefined), SHADOWED (earlier broader
 * rule makes a later different-action rule unreachable for its subjects),
 * REDUNDANT (same, same action), FIREWALL_* delegated to firewall.cjs
 * previewConflicts for rules carrying a firewallAction.
 * Assumes rules already normalised by validatePolicyRule (invalid entries
 * are skipped here; validatePolicySet reports them).
 */
function detectPolicyConflicts(rules, context) {
  const refs = refsFrom(context);
  const enabled = (Array.isArray(rules) ? rules : [])
    .filter((r) => isPlainObject(r) && r.enabled !== false && isPlainObject(r.match) && isPlainObject(r.action))
    .sort((a, b) => a.priority - b.priority || String(a.id).localeCompare(String(b.id)));
  const conflicts = [];
  for (let i = 0; i < enabled.length; i++) {
    for (let j = i + 1; j < enabled.length; j++) {
      const a = enabled[i]; const b = enabled[j];
      if (!matchOverlaps(a.match, b.match)) continue;
      const sameAction = actionKey(a.action) === actionKey(b.action);
      if (matchKey(a.match) === matchKey(b.match) && sameAction) {
        conflicts.push({ kind: 'DUPLICATE_RULE', ruleIds: [a.id, b.id], winnerId: a.id, message: `${b.id} duplicates ${a.id}` });
      } else if (a.priority === b.priority && !sameAction) {
        conflicts.push({ kind: 'SAME_PRIORITY_CONTRADICTION', ruleIds: [a.id, b.id], winnerId: null, message: `${a.id} and ${b.id} overlap at priority ${a.priority} with different actions` });
      } else if (matchCovers(a.match, b.match)) {
        conflicts.push({
          kind: sameAction ? 'REDUNDANT' : 'SHADOWED', ruleIds: [a.id, b.id], winnerId: a.id,
          message: sameAction ? `${b.id} is redundant under broader ${a.id}` : `${b.id} is shadowed by broader higher-priority ${a.id}`,
        });
      }
    }
  }
  const fwRules = enabled.filter((r) => r.action.firewallAction).map((r) => ({
    id: r.id, name: r.name || r.id, enabled: true, priority: r.priority,
    action: r.action.firewallAction, direction: 'forward',
    protocol: r.match.protocol || (r.match.port ? 'tcp' : 'any'),
    dstPort: r.match.port ?? null, deviceId: r.match.deviceId, groupId: r.match.groupId,
  }));
  if (fwRules.length > 1) {
    const preview = firewall.previewConflicts(fwRules, {
      deviceIds: refs.deviceIds ?? undefined, groupIds: refs.groupIds ?? undefined,
    });
    for (const fc of preview.conflicts) {
      // Exact duplicates are already reported as DUPLICATE_RULE above.
      if (fc.kind === 'DUPLICATE') continue;
      conflicts.push({
        kind: `FIREWALL_${fc.kind}`, ruleIds: fc.ruleIds, winnerId: fc.winnerId,
        message: `firewall ${fc.kind.toLowerCase()} between ${fc.ruleIds.join(' and ')}`,
      });
    }
  }
  return conflicts;
}

/** validatePolicySet(rules, context?) -> { ok, errors, warnings, conflicts, value } */
function validatePolicySet(rules, context) {
  const c = collector();
  if (!Array.isArray(rules)) {
    c.error('rules', 'INVALID_RULES', 'policy rules must be an array');
    return { ok: false, errors: c.errors, warnings: c.warnings, conflicts: [], value: null };
  }
  if (rules.length > MAX_RULES) c.error('rules', 'TOO_MANY_RULES', `at most ${MAX_RULES} policy rules`);
  const refs = refsFrom(context);
  if (refs.devicesConfig) {
    const v = devices.validateDevicesConfig(refs.devicesConfig);
    for (const e of v.errors) c.error(`devicesConfig.${e.path}`, e.code, `devices: ${e.code} at ${e.path}`);
  }
  if (refs.dnsConfig) {
    const v = dnsPolicy.validateDnsConfig(refs.dnsConfig, {
      capabilities: refs.dnsCapabilities, deviceIds: refs.deviceIds ?? undefined,
      groupIds: refs.groupIds ?? undefined, wanIds: refs.wanIds ?? undefined,
      vpnIds: refs.vpnIds ?? undefined,
    });
    for (const e of v.errors) c.error(`dnsConfig.${e.field}`, e.code, `DNS: ${e.code} at ${e.field}`);
  }
  if (refs.qosConfig) {
    const v = qos.validateQosConfig(refs.qosConfig, {
      wanIds: refs.wanIds ?? undefined, deviceIds: refs.deviceIds ?? undefined,
      groupIds: refs.groupIds ?? undefined,
    });
    for (const e of v.errors) c.error(`qosConfig.${e.path}`, e.code, `QoS: ${e.code} at ${e.path}`);
  }
  const seen = new Set();
  const value = [];
  rules.slice(0, MAX_RULES).forEach((rule, i) => {
    const v = validatePolicyRule(rule, context);
    for (const e of v.errors) c.error(`rules[${i}].${e.path}`, e.code, e.message);
    for (const w of v.warnings) c.warn(`rules[${i}].${w.path}`, w.code, w.message);
    if (!v.ok) return;
    if (seen.has(v.value.id)) {
      c.error(`rules[${i}].id`, 'DUPLICATE_RULE_ID', `duplicate rule id ${v.value.id}`);
      return;
    }
    seen.add(v.value.id);
    value.push(v.value);
  });
  value.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const conflicts = detectPolicyConflicts(value, context);
  for (const conflict of conflicts) {
    if (conflict.kind === 'SAME_PRIORITY_CONTRADICTION' || conflict.kind === 'FIREWALL_CONFLICT') {
      c.error('rules', conflict.kind, conflict.message);
    } else c.warn('rules', conflict.kind, conflict.message);
  }
  const ok = c.errors.length === 0;
  return { ok, errors: c.errors, warnings: c.warnings, conflicts, value: ok ? value : null };
}

function diffRules(current, next) {
  const cur = new Map(current.map((r) => [r.id, r]));
  const nxt = new Map(next.map((r) => [r.id, r]));
  const added = next.filter((r) => !cur.has(r.id)).map((r) => r.id);
  const removed = current.filter((r) => !nxt.has(r.id)).map((r) => r.id);
  const changed = []; const unchanged = [];
  for (const r of next) {
    const before = cur.get(r.id);
    if (!before) continue;
    if (JSON.stringify(before) === JSON.stringify(r)) { unchanged.push(r.id); continue; }
    const fields = ['name', 'enabled', 'priority', 'match', 'action']
      .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(r[k]));
    changed.push({ id: r.id, fields, before: clone(before), after: clone(r) });
  }
  return { added, removed, changed, unchanged };
}

/**
 * buildRollbackPlan(currentRules, nextRules) -> pure plan to restore
 * `currentRules` after `nextRules` was (caller-reported) applied. Steps are
 * data for a future applier; nothing is executed here. `restore` is the
 * full prior snapshot so rollback never depends on diff reconstruction.
 */
function buildRollbackPlan(currentRules, nextRules) {
  const current = Array.isArray(currentRules) ? clone(currentRules) : [];
  const next = Array.isArray(nextRules) ? clone(nextRules) : [];
  const diff = diffRules(current, next);
  const steps = [];
  let order = 1;
  for (const id of diff.added) steps.push({ order: order++, action: 'remove-rule', ruleId: id });
  for (const ch of diff.changed) steps.push({ order: order++, action: 'restore-rule', ruleId: ch.id, rule: clone(ch.before) });
  for (const id of diff.removed) {
    steps.push({ order: order++, action: 're-add-rule', ruleId: id, rule: clone(current.find((r) => r.id === id)) });
  }
  steps.push({ order: order++, action: 'verify-effective-policy', ruleId: null });
  return {
    applied: false, dryRun: true, steps, restore: current,
    verify: 're-resolve effective policy and compare with the pre-change snapshot',
    stateOnFailure: 'Failed',
  };
}

/**
 * previewPolicyChange(currentRules, nextRules, context?) -> dry-run preview:
 * validation of the next set, conflicts, diff vs current, rollback plan.
 * Never applies: { applied:false, dryRun:true }.
 */
function previewPolicyChange(currentRules, nextRules, context) {
  const current = validatePolicySet(currentRules ?? [], context);
  const next = validatePolicySet(nextRules ?? [], context);
  const errors = [
    ...current.errors.map((e) => ({ ...e, path: `current.${e.path}` })),
    ...next.errors.map((e) => ({ ...e, path: `next.${e.path}` })),
  ];
  const ok = current.ok && next.ok;
  return {
    ok, applied: false, dryRun: true, errors,
    warnings: [...current.warnings, ...next.warnings],
    conflicts: next.conflicts,
    diff: ok ? diffRules(current.value, next.value) : null,
    rollbackPlan: ok ? buildRollbackPlan(current.value, next.value) : null,
    value: next.value,
  };
}

function subjectMatches(match, subject) {
  if (match.deviceId && match.deviceId !== subject.deviceId) return false;
  if (match.groupId && match.groupId !== subject.groupId) return false;
  if (match.service && match.service !== (subject.service || '').toLowerCase()) return false;
  if (match.protocol && match.protocol !== 'any' && match.protocol !== subject.protocol) return false;
  if (match.port !== null && match.port !== undefined && match.port !== subject.port) return false;
  return true;
}

/**
 * resolveEffectivePolicyFor(rules, subject, context?) -> effective policy
 * for {deviceId?, groupId?, service?, protocol?, port?} with a reason per
 * field. Matched enabled rules are taken priority-asc; the first rule that
 * sets a field wins that field (later rules may still fill unset fields).
 * Device/group caps, DNS chain and QoS limits are delegated to
 * devices.cjs / dns-policy.cjs / qos.cjs and merged, with their conflicts
 * surfaced. A field no rule/context sets stays null (UNAVAILABLE), except
 * WAN which falls back only to an explicitly supplied primaryWanId.
 */
function resolveEffectivePolicyFor(rules, subject = {}, context) {
  const refs = refsFrom(context);
  const set = validatePolicySet(rules ?? [], context);
  if (!set.ok) {
    return { ok: false, errors: set.errors, warnings: set.warnings, conflicts: set.conflicts, effective: null, reasons: [] };
  }
  const subj = isPlainObject(subject) ? subject : {};
  // Fill groupId from the device config when the caller only named a device.
  let groupId = subj.groupId ?? null;
  if (!groupId && subj.deviceId && refs.devicesConfig && Array.isArray(refs.devicesConfig.devices)) {
    const dev = refs.devicesConfig.devices.find((d) => isPlainObject(d) && d.id === subj.deviceId);
    if (dev?.group) groupId = dev.group;
  }
  const effectiveSubject = { ...subj, groupId };
  const matched = set.value.filter((r) => r.enabled && subjectMatches(r.match, effectiveSubject));

  const effective = {
    wanId: null, vpnId: null, dnsProfileId: null, dnsServers: null,
    qos: null, firewallAction: null,
  };
  const sources = {}; const reasons = [];
  for (const field of Object.keys(effective)) {
    const winner = matched.find((r) => r.action[field] !== null && r.action[field] !== undefined);
    if (winner) {
      effective[field] = clone(winner.action[field]);
      sources[field] = winner.id;
      reasons.push({
        field, ruleId: winner.id,
        reason: `rule ${winner.id} (priority ${winner.priority}) is the highest-priority matched rule setting ${field}`,
      });
    } else {
      sources[field] = null;
      reasons.push({ field, ruleId: null, reason: `no matched rule sets ${field}` });
    }
  }
  if (effective.wanId === 'auto' || effective.wanId === null) {
    if (refs.primaryWanId) {
      reasons.push({
        field: 'wanId', ruleId: sources.wanId,
        reason: effective.wanId === 'auto'
          ? `rule asked for auto WAN; primary WAN ${refs.primaryWanId} selected`
          : `no matched rule sets wanId; primary WAN ${refs.primaryWanId} selected`,
      });
      effective.wanId = refs.primaryWanId;
      if (!sources.wanId) sources.wanId = 'primary';
    } else if (effective.wanId === 'auto') {
      effective.wanId = null;
      reasons.push({ field: 'wanId', ruleId: sources.wanId, reason: 'auto WAN requested but no primary WAN is known: UNAVAILABLE' });
    }
  }

  const conflicts = [...set.conflicts];
  let devicePolicy = null;
  if (subj.deviceId && refs.devicesConfig) {
    devicePolicy = devices.resolveEffectivePolicy(refs.devicesConfig, subj.deviceId);
    if (devicePolicy.ok) {
      for (const cf of devicePolicy.conflicts) conflicts.push({ kind: cf.code, ruleIds: [], winnerId: null, message: `device/group ${cf.field} conflict`, detail: cf });
      if (devicePolicy.effective.blocked && effective.firewallAction === 'allow') {
        conflicts.push({ kind: 'BLOCKED_DEVICE_ALLOWED', ruleIds: [sources.firewallAction].filter(Boolean), winnerId: null, message: 'device/group policy blocks this device but a policy rule allows it' });
      }
    }
  }

  let dns = null;
  if (effective.dnsServers) {
    dns = { source: 'policy-rule', chain: effective.dnsServers.map((s) => ({ scope: 'policy-rule', ...s })) };
  } else if (refs.dnsConfig) {
    const resolved = dnsPolicy.resolveEffectiveDns(refs.dnsConfig, {
      deviceId: subj.deviceId ?? null, groupId,
      wanId: effective.wanId, vpnId: effective.vpnId === 'direct' ? null : effective.vpnId,
    });
    dns = resolved.ok
      ? { source: resolved.sourceScope, chain: resolved.chain, blocking: resolved.blocking }
      : { source: null, chain: [], errors: resolved.errors };
    if (resolved.ok && resolved.chain.length) {
      reasons.push({ field: 'dnsServers', ruleId: null, reason: `DNS chain from dns-policy scope ${resolved.sourceScope}` });
    }
  }

  let qosEffective = null;
  if (refs.qosConfig || effective.qos) {
    const base = refs.qosConfig
      ? qos.effectiveLimit(refs.qosConfig, { deviceId: subj.deviceId ?? null, groupId, wanId: effective.wanId },
        { wanIds: refs.wanIds ?? undefined, deviceIds: refs.deviceIds ?? undefined, groupIds: refs.groupIds ?? undefined })
      : { ok: true, enabled: true, down: { minKbps: null, maxKbps: null }, up: { minKbps: null, maxKbps: null }, sources: {}, conflicts: [], priority: null };
    qosEffective = clone(base);
    if (effective.qos && qosEffective.down) {
      // Rule cap tightens (never loosens) the engine's effective limit.
      for (const dir of ['down', 'up']) {
        const ruleLim = effective.qos[dir];
        if (!ruleLim) continue;
        if (ruleLim.maxKbps !== null && (qosEffective[dir].maxKbps === null || ruleLim.maxKbps < qosEffective[dir].maxKbps)) {
          qosEffective[dir].maxKbps = ruleLim.maxKbps;
          qosEffective.sources[dir] = { ...(qosEffective.sources[dir] || {}), max: `policy-rule:${sources.qos}` };
        }
        if (ruleLim.minKbps !== null && (qosEffective[dir].minKbps === null || ruleLim.minKbps > qosEffective[dir].minKbps)) {
          qosEffective[dir].minKbps = ruleLim.minKbps;
          qosEffective.sources[dir] = { ...(qosEffective.sources[dir] || {}), min: `policy-rule:${sources.qos}` };
        }
        if (qosEffective[dir].minKbps !== null && qosEffective[dir].maxKbps !== null
            && qosEffective[dir].minKbps > qosEffective[dir].maxKbps) {
          qosEffective.ok = false;
          conflicts.push({ kind: 'QOS_INFEASIBLE_LIMIT', ruleIds: [sources.qos].filter(Boolean), winnerId: null, message: `QoS ${dir} guarantee exceeds cap after policy rule`, detail: { direction: dir, ...qosEffective[dir] } });
        }
      }
      if (effective.qos.priority !== null && effective.qos.priority !== undefined) {
        qosEffective.priority = effective.qos.priority;
        qosEffective.prioritySource = `policy-rule:${sources.qos}`;
      }
    }
  }

  return {
    ok: true, errors: [], warnings: set.warnings, conflicts,
    subject: effectiveSubject,
    matchedRuleIds: matched.map((r) => r.id),
    effective, sources, reasons, devicePolicy, dns, qosEffective,
  };
}

/* ------------------------- Saved/Applied/Failed/Unverified ------------------------- */

// event -> next state, per current state. `save` always lands in Saved
// (a validated draft exists; it is not applied). Applied requires a
// caller-reported apply AND verification; apply without verification is
// Unverified, never Applied.
const TRANSITIONS = Object.freeze({
  Saved: Object.freeze({ save: 'Saved', 'apply-verified': 'Applied', 'apply-unverified': 'Unverified', 'apply-failed': 'Failed' }),
  Applied: Object.freeze({ save: 'Saved', 'apply-verified': 'Applied', 'apply-unverified': 'Unverified', 'apply-failed': 'Failed' }),
  Failed: Object.freeze({ save: 'Saved', 'apply-verified': 'Applied', 'apply-unverified': 'Unverified', 'apply-failed': 'Failed' }),
  Unverified: Object.freeze({ save: 'Saved', 'verify-ok': 'Applied', 'verify-failed': 'Failed', 'apply-failed': 'Failed' }),
});

function transitionPolicyState(current, event) {
  if (!POLICY_STATES.includes(current)) {
    return { ok: false, error: 'INVALID_STATE', state: current ?? null, reason: `state must be one of ${POLICY_STATES.join(', ')}` };
  }
  const next = TRANSITIONS[current][event];
  if (!next) {
    return { ok: false, error: 'INVALID_TRANSITION', state: current, reason: `event ${event} is not allowed from ${current}` };
  }
  return { ok: true, state: next, previousState: current, event };
}

/** classifyApplyResult({saved, applied, verified, error}) -> {state, reason} */
function classifyApplyResult(result = {}) {
  const r = isPlainObject(result) ? result : {};
  if (r.error || r.ok === false) return { state: 'Failed', reason: `apply failed: ${r.error || 'reported failure'}` };
  if (r.applied === true && r.verified === true) return { state: 'Applied', reason: 'applied and verified by caller-reported evidence' };
  if (r.applied === true) return { state: 'Unverified', reason: 'applied but no verification evidence supplied' };
  if (r.saved === true) return { state: 'Saved', reason: 'validated and saved; not applied' };
  return { state: 'Failed', reason: 'nothing was saved or applied' };
}

/**
 * createPolicyEditor(initialRules, context?) — in-memory editor state.
 * Draft edits are previewed/validated; save() snapshots a validated draft
 * as Saved; recordApplyResult() only *records* a caller-reported outcome
 * (this module has no applier, so it can never fake Applied); rollback()
 * restores the last Applied/Saved snapshot as the draft and returns the
 * rollback plan for a future applier.
 */
function createPolicyEditor(initialRules = [], context) {
  const initial = validatePolicySet(initialRules, context);
  if (!initial.ok) {
    const e = new Error('INVALID_INITIAL_RULES'); e.errors = initial.errors; throw e;
  }
  let draft = clone(initial.value);
  let saved = clone(initial.value);
  let appliedSnapshot = null;
  let state = 'Saved';
  let lastError = null;
  return Object.freeze({
    getState: () => ({
      state, lastError, draft: clone(draft), saved: clone(saved),
      applied: appliedSnapshot ? clone(appliedSnapshot) : null,
      dirty: JSON.stringify(draft) !== JSON.stringify(saved),
    }),
    setDraft(rules) {
      const preview = previewPolicyChange(saved, rules, context);
      if (preview.ok) draft = clone(preview.value);
      return preview;
    },
    preview: (rules) => previewPolicyChange(saved, rules ?? draft, context),
    save() {
      const v = validatePolicySet(draft, context);
      if (!v.ok) { state = 'Failed'; lastError = v.errors[0]?.code || 'VALIDATION_FAILED'; return { ok: false, state, errors: v.errors }; }
      saved = clone(v.value); draft = clone(v.value);
      state = transitionPolicyState(state, 'save').state;
      lastError = null;
      return { ok: true, state, rules: clone(saved), conflicts: v.conflicts, warnings: v.warnings };
    },
    recordApplyResult(result = {}) {
      const classified = classifyApplyResult({ saved: true, ...result });
      const event = classified.state === 'Applied' ? 'apply-verified'
        : classified.state === 'Unverified' ? 'apply-unverified'
        : classified.state === 'Failed' ? 'apply-failed' : 'save';
      const t = transitionPolicyState(state, event);
      if (!t.ok) return { ok: false, state, error: t.error, reason: t.reason };
      state = t.state;
      lastError = state === 'Failed' ? (result.error || 'APPLY_FAILED') : null;
      if (state === 'Applied' || state === 'Unverified') appliedSnapshot = clone(saved);
      return { ok: state !== 'Failed', state, reason: classified.reason };
    },
    recordVerification(okVerified) {
      const t = transitionPolicyState(state, okVerified ? 'verify-ok' : 'verify-failed');
      if (!t.ok) return { ok: false, state, error: t.error, reason: t.reason };
      state = t.state;
      lastError = state === 'Failed' ? 'VERIFICATION_FAILED' : null;
      return { ok: state === 'Applied', state };
    },
    rollbackPlan: () => buildRollbackPlan(appliedSnapshot ?? saved, draft),
    rollback() {
      const target = appliedSnapshot ?? saved;
      const plan = buildRollbackPlan(target, draft);
      draft = clone(target); saved = clone(target);
      state = 'Saved'; lastError = null;
      return { ok: true, state, rules: clone(draft), rollbackPlan: plan };
    },
    resolve: (subject) => resolveEffectivePolicyFor(draft, subject, context),
  });
}

module.exports = {
  UNAVAILABLE, UNVERIFIED, POLICY_STATES, MAX_RULES,
  buildInternetCenter, validateFailoverSettings,
  validatePolicyRule, validatePolicySet, detectPolicyConflicts,
  previewPolicyChange, buildRollbackPlan, resolveEffectivePolicyFor,
  transitionPolicyState, classifyApplyResult, createPolicyEditor,
};
