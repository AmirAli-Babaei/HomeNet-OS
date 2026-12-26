// LAB_ONLY: pure firewall rule model — validation, in-memory CRUD, conflict
// preview. No host changes: this module never executes commands, opens
// sockets, or touches nftables/iptables/firewalld. Applying rules to a real
// device is a separate, capability-gated step that does not exist here.
'use strict';

const net = require('node:net');

const ACTIONS = Object.freeze(['allow', 'deny', 'drop', 'reject']);
const PROTOCOLS = Object.freeze(['tcp', 'udp', 'icmp', 'icmpv6', 'any']);
const DIRECTIONS = Object.freeze(['in', 'out', 'forward']);
const IP_VERSIONS = Object.freeze([4, 6, 'any']);
const LOG_LEVELS = Object.freeze(['none', 'info', 'warning', 'alert']);
const PRIORITY_MIN = 1;
const PRIORITY_MAX = 65535;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const IFACE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,15}$/;

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}
function clone(v) { return v === undefined ? undefined : structuredClone(v); }

/** Parse "ip" or "ip/prefix". Returns {ip, version, prefix} or null. */
function parseCidr(value) {
  if (typeof value !== 'string' || !value || value !== value.trim()) return null;
  if (value === 'any' || value === '*') return { ip: 'any', version: 'any', prefix: null };
  const slash = value.lastIndexOf('/');
  const ip = slash === -1 ? value : value.slice(0, slash);
  const version = net.isIP(ip);
  if (!version) return null;
  if (slash === -1) return { ip, version, prefix: version === 4 ? 32 : 128 };
  const prefixText = value.slice(slash + 1);
  if (!/^\d+$/.test(prefixText)) return null;
  const prefix = Number(prefixText);
  const max = version === 4 ? 32 : 128;
  if (prefix < 0 || prefix > max) return null;
  return { ip, version, prefix };
}

function ipToBigInt(ip, version) {
  if (version === 4) {
    return ip.split('.').reduce((acc, o) => (acc << 8n) | BigInt(o), 0n);
  }
  // Expand IPv6 (handles :: and embedded IPv4 tail).
  let text = ip.toLowerCase();
  if (text.includes('.')) {
    const idx = text.lastIndexOf(':');
    const v4 = ipToBigInt(text.slice(idx + 1), 4);
    text = `${text.slice(0, idx + 1)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;
  }
  const [head, tail] = text.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const missing = 8 - headParts.length - tailParts.length;
  const parts = tail === undefined
    ? headParts
    : [...headParts, ...Array(missing).fill('0'), ...tailParts];
  return parts.reduce((acc, p) => (acc << 16n) | BigInt(parseInt(p || '0', 16)), 0n);
}

/** Inclusive [lo, hi] BigInt range for a parsed CIDR, or null for 'any'. */
function cidrRange(parsed) {
  if (!parsed || parsed.version === 'any') return null;
  const bits = parsed.version === 4 ? 32n : 128n;
  const hostBits = bits - BigInt(parsed.prefix);
  const base = ipToBigInt(parsed.ip, parsed.version);
  const lo = hostBits === 0n ? base : (base >> hostBits) << hostBits;
  const hi = hostBits === 0n ? base : lo | ((1n << hostBits) - 1n);
  return { version: parsed.version, lo, hi };
}

function cidrContains(outer, inner) {
  if (!outer || outer.version === 'any') return true;
  if (!inner || inner.version === 'any' || outer.version !== inner.version) return false;
  const a = cidrRange(outer); const b = cidrRange(inner);
  return a.lo <= b.lo && b.hi <= a.hi;
}
function cidrOverlaps(a, b) {
  if (!a || a.version === 'any' || !b || b.version === 'any') return true;
  if (a.version !== b.version) return false;
  const ra = cidrRange(a); const rb = cidrRange(b);
  return ra.lo <= rb.hi && rb.lo <= ra.hi;
}

/** Port spec: number | "443" | "8000-8010" | array of those. -> [{lo,hi}]|null */
function parsePorts(value) {
  if (value === undefined || value === null || value === 'any' || value === '*') return null; // any
  const items = Array.isArray(value) ? value : [value];
  if (!items.length || items.length > 32) return undefined; // invalid
  const ranges = [];
  for (const item of items) {
    const text = String(item).trim();
    const m = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(text);
    if (!m) return undefined;
    const lo = Number(m[1]); const hi = m[2] === undefined ? lo : Number(m[2]);
    if (lo < 1 || hi > 65535 || lo > hi) return undefined;
    ranges.push({ lo, hi });
  }
  return ranges.sort((a, b) => a.lo - b.lo);
}
function portsOverlap(a, b) {
  if (!a || !b) return true;
  return a.some((x) => b.some((y) => x.lo <= y.hi && y.lo <= x.hi));
}
function portsContain(outer, inner) {
  if (!outer) return true;
  if (!inner) return false;
  return inner.every((y) => outer.some((x) => x.lo <= y.lo && y.hi <= x.hi));
}

/**
 * Validate + normalize one rule. Pure: never mutates `rule`.
 * ctx: { interfaces?: string[], deviceIds?: string[], groupIds?: string[] }
 * When a ctx list is provided, references must exist in it.
 * Returns { ok, errors: [{field, code}], rule?: normalizedClone }
 */
function validateRule(rule, ctx = {}) {
  const errors = [];
  const err = (field, code) => errors.push({ field, code });
  if (!isPlainObject(rule)) return { ok: false, errors: [{ field: 'rule', code: 'NOT_OBJECT' }] };

  const out = {
    id: rule.id,
    name: typeof rule.name === 'string' ? rule.name.trim() : '',
    enabled: rule.enabled === undefined ? true : rule.enabled,
    priority: rule.priority === undefined ? 1000 : rule.priority,
    action: typeof rule.action === 'string' ? rule.action.toLowerCase() : rule.action,
    direction: rule.direction === undefined ? 'forward' : String(rule.direction).toLowerCase(),
    protocol: rule.protocol === undefined ? 'any' : String(rule.protocol).toLowerCase(),
    ipVersion: rule.ipVersion === undefined ? 'any' : rule.ipVersion,
    src: rule.src === undefined ? 'any' : rule.src,
    dst: rule.dst === undefined ? 'any' : rule.dst,
    srcPort: rule.srcPort === undefined ? null : rule.srcPort,
    dstPort: rule.dstPort === undefined ? null : rule.dstPort,
    interface: rule.interface === undefined ? null : rule.interface,
    deviceId: rule.deviceId === undefined ? null : rule.deviceId,
    groupId: rule.groupId === undefined ? null : rule.groupId,
    logging: rule.logging === undefined ? false : rule.logging,
    logLevel: rule.logLevel === undefined ? (rule.logging ? 'info' : 'none') : String(rule.logLevel).toLowerCase(),
  };

  if (typeof out.id !== 'string' || !ID_RE.test(out.id)) err('id', 'INVALID_ID');
  if (!out.name || out.name.length > 128) err('name', 'INVALID_NAME');
  if (typeof out.enabled !== 'boolean') err('enabled', 'INVALID_ENABLED');
  if (!Number.isInteger(out.priority) || out.priority < PRIORITY_MIN || out.priority > PRIORITY_MAX) {
    err('priority', 'INVALID_PRIORITY');
  }
  if (!ACTIONS.includes(out.action)) err('action', 'INVALID_ACTION');
  if (!DIRECTIONS.includes(out.direction)) err('direction', 'INVALID_DIRECTION');
  if (!PROTOCOLS.includes(out.protocol)) err('protocol', 'INVALID_PROTOCOL');
  if (!IP_VERSIONS.includes(out.ipVersion)) err('ipVersion', 'INVALID_IP_VERSION');
  if (out.protocol === 'icmp' && out.ipVersion === 6) err('protocol', 'ICMP_REQUIRES_IPV4');
  if (out.protocol === 'icmpv6' && out.ipVersion === 4) err('protocol', 'ICMPV6_REQUIRES_IPV6');

  const src = parseCidr(out.src); const dst = parseCidr(out.dst);
  if (!src) err('src', 'INVALID_SRC');
  if (!dst) err('dst', 'INVALID_DST');
  for (const [field, parsed] of [['src', src], ['dst', dst]]) {
    if (parsed && parsed.version !== 'any' && out.ipVersion !== 'any' && parsed.version !== out.ipVersion) {
      err(field, 'IP_VERSION_MISMATCH');
    }
  }
  if (src && dst && src.version !== 'any' && dst.version !== 'any' && src.version !== dst.version) {
    err('dst', 'SRC_DST_VERSION_MISMATCH');
  }

  const portful = out.protocol === 'tcp' || out.protocol === 'udp';
  for (const field of ['srcPort', 'dstPort']) {
    if (out[field] !== null && !portful) err(field, 'PORTS_REQUIRE_TCP_OR_UDP');
    else if (parsePorts(out[field]) === undefined) err(field, 'INVALID_PORT');
  }

  if (out.interface !== null) {
    if (typeof out.interface !== 'string' || !IFACE_RE.test(out.interface)) err('interface', 'INVALID_INTERFACE');
    else if (Array.isArray(ctx.interfaces) && !ctx.interfaces.includes(out.interface)) err('interface', 'UNKNOWN_INTERFACE');
  }
  for (const [field, list, code] of [
    ['deviceId', ctx.deviceIds, 'UNKNOWN_DEVICE'],
    ['groupId', ctx.groupIds, 'UNKNOWN_GROUP'],
  ]) {
    if (out[field] !== null) {
      if (typeof out[field] !== 'string' || !ID_RE.test(out[field])) err(field, `INVALID_${field === 'deviceId' ? 'DEVICE' : 'GROUP'}`);
      else if (Array.isArray(list) && !list.includes(out[field])) err(field, code);
    }
  }
  if (typeof out.logging !== 'boolean') err('logging', 'INVALID_LOGGING');
  if (!LOG_LEVELS.includes(out.logLevel)) err('logLevel', 'INVALID_LOG_LEVEL');
  if (out.logging === false && out.logLevel !== 'none' && rule.logLevel !== undefined) err('logLevel', 'LOG_LEVEL_WITHOUT_LOGGING');
  if (out.logging === true && out.logLevel === 'none') err('logLevel', 'LOGGING_REQUIRES_LEVEL');

  return errors.length ? { ok: false, errors } : { ok: true, errors: [], rule: out };
}

function sameScope(a, b) {
  return a.direction === b.direction
    && (a.protocol === 'any' || b.protocol === 'any' || a.protocol === b.protocol)
    && (a.interface === null || b.interface === null || a.interface === b.interface)
    && (a.deviceId === null || b.deviceId === null || a.deviceId === b.deviceId)
    && (a.groupId === null || b.groupId === null || a.groupId === b.groupId);
}
function matchOverlaps(a, b) {
  return sameScope(a, b)
    && cidrOverlaps(parseCidr(a.src), parseCidr(b.src))
    && cidrOverlaps(parseCidr(a.dst), parseCidr(b.dst))
    && portsOverlap(parsePorts(a.srcPort), parsePorts(b.srcPort))
    && portsOverlap(parsePorts(a.dstPort), parsePorts(b.dstPort));
}
function matchContains(outer, inner) {
  return sameScope(outer, inner)
    && (outer.protocol === 'any' || outer.protocol === inner.protocol)
    && (outer.interface === null || outer.interface === inner.interface)
    && (outer.deviceId === null || outer.deviceId === inner.deviceId)
    && (outer.groupId === null || outer.groupId === inner.groupId)
    && cidrContains(parseCidr(outer.src), parseCidr(inner.src))
    && cidrContains(parseCidr(outer.dst), parseCidr(inner.dst))
    && portsContain(parsePorts(outer.srcPort), parsePorts(inner.srcPort))
    && portsContain(parsePorts(outer.dstPort), parsePorts(inner.dstPort));
}

/**
 * Preview conflicts among enabled rules (lower priority number wins).
 * Kinds: DUPLICATE (identical match+action), CONFLICT (same priority,
 * overlapping, different action — order undefined), SHADOWED (a later rule
 * fully covered by an earlier different-action rule, so it never fires),
 * REDUNDANT (fully covered by an earlier same-action rule).
 * Pure; assumes rules already validated (invalid entries are reported).
 */
function previewConflicts(rules, ctx = {}) {
  if (!Array.isArray(rules)) return { ok: false, errors: [{ field: 'rules', code: 'NOT_ARRAY' }], conflicts: [] };
  const normalized = []; const errors = [];
  rules.forEach((r, i) => {
    const v = validateRule(r, ctx);
    if (v.ok) normalized.push(v.rule);
    else errors.push({ index: i, id: r && r.id, errors: v.errors });
  });
  const enabled = normalized.filter((r) => r.enabled)
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const conflicts = [];
  for (let i = 0; i < enabled.length; i++) {
    for (let j = i + 1; j < enabled.length; j++) {
      const a = enabled[i]; const b = enabled[j];
      if (!matchOverlaps(a, b)) continue;
      const identical = matchContains(a, b) && matchContains(b, a);
      if (identical && a.action === b.action) {
        conflicts.push({ kind: 'DUPLICATE', ruleIds: [a.id, b.id], winnerId: a.id });
      } else if (a.priority === b.priority && a.action !== b.action) {
        conflicts.push({ kind: 'CONFLICT', ruleIds: [a.id, b.id], winnerId: null });
      } else if (matchContains(a, b)) {
        conflicts.push({
          kind: a.action === b.action ? 'REDUNDANT' : 'SHADOWED',
          ruleIds: [a.id, b.id], winnerId: a.id,
        });
      }
    }
  }
  return { ok: errors.length === 0, errors, conflicts };
}

/** Convenience factories (still just data; validate before storing). */
function udp443Rule({ id = 'block-udp-443', action = 'drop', priority = 100, deviceId = null, groupId = null, logging = false } = {}) {
  // Common QUIC-control rule: block/allow UDP/443 globally or per device/group.
  return {
    id, name: `${action === 'allow' ? 'Allow' : 'Block'} UDP 443 (QUIC)`,
    enabled: true, priority, action, direction: 'forward', protocol: 'udp',
    ipVersion: 'any', src: 'any', dst: 'any', srcPort: null, dstPort: 443,
    interface: null, deviceId, groupId, logging,
    logLevel: logging ? 'info' : 'none',
  };
}
function deviceRule({ id, name, deviceId, action = 'deny', priority = 500, protocol = 'any', dstPort = null, logging = false }) {
  return {
    id, name: name || `Device ${deviceId} ${action}`, enabled: true, priority,
    action, direction: 'forward', protocol, ipVersion: 'any', src: 'any',
    dst: 'any', srcPort: null, dstPort, interface: null,
    deviceId, groupId: null, logging, logLevel: logging ? 'info' : 'none',
  };
}
function groupRule({ id, name, groupId, action = 'deny', priority = 600, protocol = 'any', dstPort = null, logging = false }) {
  return { ...deviceRule({ id, name: name || `Group ${groupId} ${action}`, deviceId: null, action, priority, protocol, dstPort, logging }), groupId };
}

/**
 * In-memory CRUD store. Validate-then-apply: a failed add/update/remove
 * leaves the store exactly as it was. All reads return clones.
 */
function createFirewall(initialRules = [], ctx = {}) {
  if (!Array.isArray(initialRules)) throw new TypeError('INVALID_RULES');
  const byId = new Map();
  for (const rule of initialRules) {
    const v = validateRule(rule, ctx);
    if (!v.ok) { const e = new Error('INVALID_RULE'); e.errors = v.errors; throw e; }
    if (byId.has(v.rule.id)) throw new Error('DUPLICATE_ID');
    byId.set(v.rule.id, v.rule);
  }
  const sorted = () => [...byId.values()]
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  return Object.freeze({
    list: () => clone(sorted()),
    get: (id) => (byId.has(id) ? clone(byId.get(id)) : null),
    add(rule) {
      const v = validateRule(rule, ctx);
      if (!v.ok) return { ok: false, errors: v.errors };
      if (byId.has(v.rule.id)) return { ok: false, errors: [{ field: 'id', code: 'DUPLICATE_ID' }] };
      byId.set(v.rule.id, v.rule);
      return { ok: true, rule: clone(v.rule) };
    },
    update(id, patch) {
      if (!byId.has(id)) return { ok: false, errors: [{ field: 'id', code: 'NOT_FOUND' }] };
      if (!isPlainObject(patch)) return { ok: false, errors: [{ field: 'patch', code: 'NOT_OBJECT' }] };
      if (patch.id !== undefined && patch.id !== id) return { ok: false, errors: [{ field: 'id', code: 'ID_IMMUTABLE' }] };
      const v = validateRule({ ...byId.get(id), ...patch, id }, ctx);
      if (!v.ok) return { ok: false, errors: v.errors }; // prior rule untouched
      byId.set(id, v.rule);
      return { ok: true, rule: clone(v.rule) };
    },
    remove(id) {
      if (!byId.has(id)) return { ok: false, errors: [{ field: 'id', code: 'NOT_FOUND' }] };
      byId.delete(id);
      return { ok: true, id };
    },
    previewConflicts: (extraRule) => previewConflicts(
      extraRule ? [...sorted(), extraRule] : sorted(), ctx,
    ),
  });
}

module.exports = {
  ACTIONS, PROTOCOLS, DIRECTIONS, IP_VERSIONS, LOG_LEVELS,
  PRIORITY_MIN, PRIORITY_MAX,
  parseCidr, parsePorts, validateRule, previewConflicts,
  udp443Rule, deviceRule, groupRule, createFirewall,
};
