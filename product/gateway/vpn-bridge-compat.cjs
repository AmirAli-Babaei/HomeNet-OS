// LAB_ONLY: HN-N3 AGY bridge-contract compatibility layer (#144 check).
//
// Sits in front of the AGY stack WITHOUT modifying any AGY contract file:
//   product/subscription/muse-contract.cjs          CONTRACT_VERSION 1.0.0
//     15 delegated ops, envelope {ok,contractVersion:'1.0.0',op,code,data|error}
//   product/subscription/gateway-runtime-bridge.cjs BRIDGE_CONTRACT_VERSION 1.1.0
//     12 bridge-native ops, same envelope shape at '1.1.0'; every other op is
//     delegated to muse-contract and keeps '1.0.0'. One gateway therefore
//     legitimately answers with BOTH versions -- consumers must key the
//     expected version off the op, never assume a single gateway version.
//
// What this layer aligns (core-host HTTP RBAC <-> AGY RBAC <-> runtime host):
//   - Roles: core-host/rbac.cjs has admin|operator|viewer; AGY knows only
//     admin|viewer and returns AUTH_REQUIRED for anything else. operator is
//     translated to viewer BEFORE the bridge is called (read-only on VPN),
//     so AGY never sees a role it would reject, and operator can never write.
//   - Explicit invalid role (null, '', 'guest', 'root', 123, ...) ->
//     401 AUTH_REQUIRED on every known op, zero bridge calls. (The PR145
//     runtime host silently downgrades such roles to viewer; the AGY
//     contract does not. HTTP callers are authenticated before this point,
//     so this only bites direct/host-level callers -- fail closed anyway.)
//   - Omitted role (ctx absent, or no own 'role' property) -> viewer,
//     exactly like both AGY dispatch() implementations. The HTTP handler
//     below never omits: no/invalid bearer token -> 401, never viewer.
//   - Viewer (or operator) on an admin op -> 403 ADMIN_REQUIRED, stamped
//     with that op's own contract version (1.0.0 delegated, 1.1.0 native),
//     zero bridge calls. Host-generated failures in vpn-runtime-host.cjs
//     always stamp the bridge version (1.1.0); here they do not.
//   - Pre-#144 envelopes ({ok,code,data} with no contractVersion/op, and
//     unauthenticated viewer reads) are normalised: version/op/code are
//     filled from the op table, and authorisation happens here first, so a
//     legacy bridge cannot leak a read to an invalid role.
//
// Honesty rules (unavailable is never success):
//   - No bridge, bridge throw, timeout, malformed reply (non-boolean ok,
//     ok:true with a non-OK/unavailable code, ok:false with code OK,
//     mismatched op) -> ok:false, 503 RUNTIME_UNAVAILABLE (or the mapped
//     failure), never HTTP 200. Overview with no bridge is 503
//     UNAVAILABLE here; core-host's legacy overview keeps HTTP 200 with
//     ok:false/status:'UNAVAILABLE' -- callers must check ok/status, not
//     the HTTP code alone, on that route.
//   - No fetcher injected -> refreshSubscription 501 FETCHER_REQUIRED.
//     A fetcher/runtime exists ONLY via constructor injection; client
//     input fetchFn/headers are stripped, never forwarded.
//   - No runtime injected -> overview process plane provenance
//     'UNAVAILABLE', tunnels [], trafficVerified:false. A fake runtime or
//     bridge labelled isMock/mock/provenance:'MOCK' stays 'MOCK' in every
//     output; it is never relabelled LAB or LIVE.
//   - Raw bridge error text is dropped (may embed links/UUIDs); only the
//     stable code crosses. Secret-bearing keys in data are redacted.
//
// Dependency injection only: requires nothing from product/subscription,
// spawns nothing, fetches nothing, touches no hardware.
'use strict';

const http = require('node:http');
const crypto = require('node:crypto');

const BASE_CONTRACT_VERSION = '1.0.0'; // muse-contract.cjs
const BRIDGE_CONTRACT_VERSION = '1.1.0'; // gateway-runtime-bridge.cjs

// muse-contract OPERATION_RBAC (15 delegated ops @1.0.0).
const BASE_OPS = Object.freeze({
  listSubscriptions: 'viewer', addSubscription: 'admin',
  refreshSubscription: 'admin', removeSubscription: 'admin',
  listProfiles: 'viewer', listVpnGroups: 'viewer',
  getProfileHealth: 'viewer', getActiveSelection: 'viewer',
  getSelectionReason: 'viewer', getRuntimeStatus: 'viewer',
  selectProfile: 'admin', setAutomaticPolicy: 'admin',
  setManualOverride: 'admin', listAvailableCandidates: 'viewer',
  getDiagnostics: 'viewer',
});
// gateway-runtime-bridge BRIDGE_NATIVE_RBAC (12 native ops @1.1.0).
const NATIVE_OPS = Object.freeze({
  startTunnel: 'admin', stopTunnel: 'admin', restartTunnel: 'admin',
  safeConfigUpdate: 'admin', rollbackTunnel: 'admin',
  recordTraffic: 'admin', getTrafficAccounting: 'viewer',
  evaluatePolicy: 'viewer',
  getPolicyConflicts: 'viewer', compilePolicy: 'viewer',
  getGroupStatus: 'viewer', getRuntimeTelemetry: 'viewer',
});
const VPN_OPS = Object.freeze({ ...BASE_OPS, ...NATIVE_OPS });

const versionForOp = (op) => (Object.hasOwn(NATIVE_OPS, op)
  ? BRIDGE_CONTRACT_VERSION : BASE_CONTRACT_VERSION);

// Stable code -> HTTP status. Unknown SCREAMING_SNAKE codes keep their code
// at 409; free-form error text is never a code (see mapCode).
const CODE_HTTP = Object.freeze({
  OK: 200, AUTH_REQUIRED: 401, ADMIN_REQUIRED: 403, UNKNOWN_OPERATION: 404,
  UNKNOWN_TUNNEL: 404, UNKNOWN_SOURCE: 404, INVALID_REQUEST: 400,
  SOURCE_ID_REQUIRED: 400, FETCHER_REQUIRED: 501, RUNTIME_UNAVAILABLE: 503,
  OPERATION_TIMEOUT: 503, OPERATION_IN_PROGRESS: 409, REFRESH_FAILED: 409,
  FETCH_FAILED: 502, IMPORT_FAILED: 422, CONFIG_INVALID: 422,
  LEDGER_UNAVAILABLE: 503, TRAFFIC_NOT_VERIFIED: 409,
});
const REASON_TO_CODE = Object.freeze({
  'fetch-failed-kept-last-good': 'FETCH_FAILED',
  'empty-or-invalid-kept-last-good': 'REFRESH_FAILED',
  'refresh-already-in-flight': 'OPERATION_IN_PROGRESS',
  'config-invalid': 'CONFIG_INVALID',
});
function mapCode(raw) {
  let code = typeof raw === 'string' ? REASON_TO_CODE[raw] || raw : null;
  if (!code || !/^[A-Z][A-Z0-9_]{0,63}$/.test(code)) code = 'RUNTIME_UNAVAILABLE';
  return { code, http: CODE_HTTP[code] ?? 409 };
}

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isMock = (x) => Boolean(x) && (x.isMock === true || x.mock === true || x.provenance === 'MOCK');

// --- Secret scrub (data plane only; error text is dropped entirely) -------
const SECRET_KEYS = new Set([
  'password', 'passwd', 'psk', 'secret', 'token', 'authorization', 'cookie',
  'privatekey', 'private_key', 'presharedkey', 'uuid', 'publickey',
  'public_key', 'shortid', 'apikey', 'api_key', 'url', 'subscriptionurl',
  'raw', 'link', 'credential', 'credentials', 'config', 'headers', 'fetchfn',
]);
function scrub(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') {
    return value
      .replace(/\b(vless|vmess|trojan|ss|hysteria2|hy2|tuic|wireguard|wg|socks5?|openvpn):\/\/[^\s'"]+/gi, '$1://[redacted]')
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[redacted]');
  }
  if (Array.isArray(value)) {
    return depth > 8 ? '[redacted]' : value.slice(0, 512).map((v) => scrub(v, depth + 1, seen));
  }
  if (isObj(value)) {
    if (depth > 8 || seen.has(value)) return '[redacted]';
    seen.add(value);
    const out = {};
    for (const k of Object.keys(value).slice(0, 512)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = SECRET_KEYS.has(k.toLowerCase()) ? '[redacted]' : scrub(value[k], depth + 1, seen);
    }
    return out;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean' || value === null) return value;
  return undefined;
}

// Role resolution. Returns {role:'admin'|'viewer'} or {error:'AUTH_REQUIRED'}.
// Omitted -> viewer (AGY semantics); operator -> viewer (core-host RBAC);
// explicit anything-else -> AUTH_REQUIRED (AGY semantics, fail closed).
function resolveRole(ctx) {
  if (!isObj(ctx) || !Object.hasOwn(ctx, 'role')) return { role: 'viewer' };
  if (ctx.role === 'admin' || ctx.role === 'viewer') return { role: ctx.role };
  if (ctx.role === 'operator') return { role: 'viewer', mappedFrom: 'operator' };
  return { error: 'AUTH_REQUIRED' };
}

function fetcherFn(f) {
  if (typeof f === 'function') return f;
  if (isObj(f) && typeof f.fetchText === 'function') return f.fetchText.bind(f);
  if (isObj(f) && typeof f.fetch === 'function') return f.fetch.bind(f);
  return null;
}

function createVpnBridgeCompat(options = {}) {
  const opts = isObj(options) ? options : {};
  const bridge = isObj(opts.bridge) && typeof opts.bridge.dispatch === 'function' ? opts.bridge : null;
  const runtime = isObj(opts.runtime)
    && (typeof opts.runtime.statusAll === 'function' || typeof opts.runtime.get === 'function')
    ? opts.runtime : null;
  const fetcher = fetcherFn(opts.fetcher ?? null);
  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : 10000;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();

  const provenance = () => (isMock(bridge) || isMock(runtime) ? 'MOCK' : 'LAB');

  function fail(op, rawCode, extra = {}) {
    const { code, http: status } = mapCode(rawCode);
    return {
      http: status,
      body: {
        ok: false,
        status: code === 'RUNTIME_UNAVAILABLE' || code === 'OPERATION_TIMEOUT'
          ? 'UNAVAILABLE' : 'FAILED',
        error: code, code, op: typeof op === 'string' ? op : null,
        contractVersion: versionForOp(op),
        baseContractVersion: BASE_CONTRACT_VERSION,
        bridgeContractVersion: BRIDGE_CONTRACT_VERSION,
        provenance: bridge ? provenance() : 'UNAVAILABLE',
        ...extra,
      },
    };
  }

  // Normalise one bridge reply to the AGY envelope for this op, or return
  // null when the reply is unconfirmed/malformed (caller -> UNAVAILABLE).
  function normalise(op, r) {
    if (!isObj(r) || typeof r.ok !== 'boolean') return null;
    if (r.op !== undefined && r.op !== op) return null;
    const expected = versionForOp(op);
    // Both versions are handled by op, but a reply stamped with the OTHER
    // known version is a contract breach, not something to silently relabel.
    if (r.contractVersion !== undefined
      && r.contractVersion !== expected
      && (r.contractVersion === BASE_CONTRACT_VERSION
        || r.contractVersion === BRIDGE_CONTRACT_VERSION)) return null;
    const { code } = mapCode(typeof r.code === 'string' ? r.code
      : (r.ok ? 'OK' : r.error));
    // Unavailable/failed can never be dressed as success, and vice versa.
    if (r.ok && code !== 'OK') return null;
    if (!r.ok && code === 'OK') return null;
    if (r.ok && (r.status === 'UNAVAILABLE'
      || (isObj(r.data) && r.data.status === 'UNAVAILABLE'
        && r.data.provenance === 'UNAVAILABLE'))) return null;
    const body = {
      ok: r.ok, code, op,
      contractVersion: expected,
      baseContractVersion: BASE_CONTRACT_VERSION,
      bridgeContractVersion: BRIDGE_CONTRACT_VERSION,
      provenance: provenance(),
    };
    if (r.data !== undefined) body.data = scrub(r.data);
    if (!r.ok) { body.error = code; body.status = 'FAILED'; }
    return { http: r.ok ? 200 : mapCode(code).http, body };
  }

  async function callBridge(op, input, role, nowMs) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const e = new Error('OPERATION_TIMEOUT'); e.code = 'OPERATION_TIMEOUT'; reject(e);
      }, timeoutMs);
    });
    try {
      return await Promise.race([
        Promise.resolve().then(() => bridge.dispatch(op, input, { role, nowMs: Number.isFinite(nowMs) ? nowMs : now() })),
        timeout,
      ]);
    } finally { clearTimeout(timer); }
  }

  async function dispatch(op, input = {}, ctx = {}) {
    if (typeof op !== 'string' || !Object.hasOwn(VPN_OPS, op)) {
      return fail(op, 'UNKNOWN_OPERATION');
    }
    const resolved = resolveRole(ctx);
    if (resolved.error) return fail(op, 'AUTH_REQUIRED');
    const { role } = resolved;
    if (VPN_OPS[op] === 'admin' && role !== 'admin') return fail(op, 'ADMIN_REQUIRED');
    if (!isObj(input)) return fail(op, 'INVALID_REQUEST');
    if (!bridge) return fail(op, 'RUNTIME_UNAVAILABLE');
    if (op === 'refreshSubscription') {
      if (!fetcher) return fail(op, 'FETCHER_REQUIRED', { supported: false });
      if (typeof input.sourceId !== 'string' || !input.sourceId.trim()) {
        return fail(op, 'SOURCE_ID_REQUIRED');
      }
    }
    // Client-supplied fetchFn/headers never cross; only the injected
    // server-side fetcher is handed to refreshSubscription.
    const clean = { ...input };
    delete clean.fetchFn; delete clean.headers;
    if (op === 'refreshSubscription') {
      const { sourceId } = clean;
      clean.fetchFn = () => fetcher(sourceId);
    }
    let reply;
    try {
      reply = await callBridge(op, clean, role, isObj(ctx) ? ctx.nowMs : undefined);
    } catch (e) {
      return fail(op, e && e.code === 'OPERATION_TIMEOUT'
        ? 'OPERATION_TIMEOUT' : 'RUNTIME_UNAVAILABLE');
    }
    return normalise(op, reply) || fail(op, 'RUNTIME_UNAVAILABLE');
  }

  function registration() {
    return {
      bridge: bridge
        ? {
          registered: true, mock: isMock(bridge),
          contractVersion: typeof bridge.contractVersion === 'string' ? bridge.contractVersion : null,
          baseContractVersion: typeof bridge.baseContractVersion === 'string'
            ? bridge.baseContractVersion : BASE_CONTRACT_VERSION,
        }
        : { registered: false, mock: false, contractVersion: null, baseContractVersion: null },
      runtime: { registered: Boolean(runtime), mock: isMock(runtime) },
      fetcher: { registered: Boolean(fetcher) },
      refreshSupported: Boolean(bridge && fetcher),
    };
  }

  async function overview(ctx = {}) {
    const resolved = resolveRole(ctx);
    if (resolved.error) {
      const r = fail('vpn-overview', 'AUTH_REQUIRED');
      r.body.contractVersion = BRIDGE_CONTRACT_VERSION;
      return r;
    }
    const reg = registration();
    const supportedOps = Object.entries(VPN_OPS).map(([name, role]) => ({
      op: name, role, contractVersion: versionForOp(name),
      supported: name !== 'refreshSubscription' || reg.refreshSupported,
    }));
    // Process plane: injected runtime only. No runtime -> UNAVAILABLE,
    // never an invented empty-but-healthy process list.
    let tunnels = null;
    if (runtime && typeof runtime.statusAll === 'function') {
      try {
        const all = runtime.statusAll();
        if (Array.isArray(all)) tunnels = all;
      } catch { tunnels = null; }
    }
    const process = {
      provenance: tunnels === null ? 'UNAVAILABLE' : (isMock(runtime) ? 'MOCK' : 'LAB'),
      registered: Boolean(runtime),
      tunnels: (tunnels || []).map((t) => (isObj(t) ? {
        id: t.id ?? null, engine: t.engine ?? null, state: t.state ?? 'UNKNOWN',
        pid: Number.isInteger(t.pid) ? t.pid : null,
      } : { id: null, engine: null, state: 'UNKNOWN', pid: null })),
      anyRunning: (tunnels || []).some((t) => isObj(t) && t.state === 'RUNNING'),
      tunnelHealthy: null, trafficVerified: false,
    };
    if (!bridge) {
      return {
        http: 503,
        body: {
          ok: false, status: 'UNAVAILABLE', provenance: 'UNAVAILABLE',
          error: 'RUNTIME_UNAVAILABLE', code: 'RUNTIME_UNAVAILABLE',
          contractVersion: BRIDGE_CONTRACT_VERSION,
          baseContractVersion: BASE_CONTRACT_VERSION,
          bridgeContractVersion: BRIDGE_CONTRACT_VERSION,
          supportedOps, registration: reg, process,
          profiles: [], trafficVerified: false,
        },
      };
    }
    const profilesReply = await dispatch('listProfiles', {}, { role: resolved.role });
    if (!profilesReply.body.ok) {
      // Bridge present but its reads fail: unavailable, not partial success.
      return {
        http: 503,
        body: {
          ok: false, status: 'UNAVAILABLE', provenance: 'UNAVAILABLE',
          error: profilesReply.body.code, code: profilesReply.body.code,
          contractVersion: BRIDGE_CONTRACT_VERSION,
          baseContractVersion: BASE_CONTRACT_VERSION,
          bridgeContractVersion: BRIDGE_CONTRACT_VERSION,
          supportedOps, registration: reg, process,
          profiles: [], trafficVerified: false,
        },
      };
    }
    const profiles = Array.isArray(profilesReply.body.data) ? profilesReply.body.data : [];
    return {
      http: 200,
      body: {
        ok: true,
        // PARTIAL while the process plane is unavailable; OK needs both
        // config data and a registered process plane. Traffic is never
        // claimed verified from process/config state.
        status: tunnels !== null && profiles.length ? 'OK' : 'PARTIAL',
        provenance: provenance(),
        contractVersion: BRIDGE_CONTRACT_VERSION,
        baseContractVersion: BASE_CONTRACT_VERSION,
        bridgeContractVersion: BRIDGE_CONTRACT_VERSION,
        supportedOps, registration: reg, process, profiles,
        trafficVerified: false,
      },
    };
  }

  return Object.freeze({
    dispatch, overview, registration,
    contract: Object.freeze({
      baseContractVersion: BASE_CONTRACT_VERSION,
      bridgeContractVersion: BRIDGE_CONTRACT_VERSION,
      baseOps: BASE_OPS, nativeOps: NATIVE_OPS, ops: VPN_OPS,
    }),
  });
}

// --- HTTP seam mirroring core-host routes ----------------------------------
// POST /api/vpn/dispatch {op,input}   GET /api/vpn/overview
// Bearer tokens map to core-host roles admin|operator|viewer. Missing or
// unknown token -> 401 AUTH_REQUIRED (never a viewer default at HTTP).
function roleForToken(header, tokens) {
  const value = /^Bearer (\S+)$/.exec(header ?? '')?.[1] ?? '';
  if (!value || !isObj(tokens)) return null;
  let found = null;
  for (const [name, token] of Object.entries(tokens)) {
    if (typeof token !== 'string' || token.length < 8) continue;
    const a = crypto.createHash('sha256').update(value).digest();
    const b = crypto.createHash('sha256').update(token).digest();
    if (crypto.timingSafeEqual(a, b)) found = name;
  }
  return ['admin', 'operator', 'viewer'].includes(found) ? found : null;
}

function createVpnBridgeHttpHandler({ compat, tokens } = {}) {
  if (!compat || typeof compat.dispatch !== 'function') {
    throw new TypeError('compat is required');
  }
  return async function handler(req, res) {
    const reply = (status, body) => {
      const text = JSON.stringify(body);
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(text);
    };
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const route = `${req.method} ${url.pathname}`;
    if (route !== 'POST /api/vpn/dispatch' && route !== 'GET /api/vpn/overview') {
      return reply(404, { ok: false, error: 'UNKNOWN_OPERATION', code: 'UNKNOWN_OPERATION' });
    }
    const who = roleForToken(req.headers.authorization, tokens);
    if (!who) return reply(401, { ok: false, error: 'AUTH_REQUIRED', code: 'AUTH_REQUIRED' });
    if (route === 'GET /api/vpn/overview') {
      const r = await compat.overview({ role: who });
      return reply(r.http, { ...r.body, role: who });
    }
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 262144) return reply(400, { ok: false, error: 'INVALID_REQUEST', code: 'INVALID_REQUEST', role: who });
    }
    let input;
    try { input = JSON.parse(raw || '{}'); } catch {
      return reply(400, { ok: false, error: 'INVALID_REQUEST', code: 'INVALID_REQUEST', role: who });
    }
    if (!isObj(input) || typeof input.op !== 'string' || !input.op
      || (input.input !== undefined && !isObj(input.input))) {
      return reply(400, { ok: false, error: 'INVALID_REQUEST', code: 'INVALID_REQUEST', role: who });
    }
    const r = await compat.dispatch(input.op, input.input ?? {}, { role: who });
    return reply(r.http, { ...r.body, role: who });
  };
}

// Convenience for isolated tests / lab embedding. Caller owns close().
function createVpnBridgeHttpServer(options = {}) {
  return http.createServer(createVpnBridgeHttpHandler(options));
}

module.exports = {
  BASE_CONTRACT_VERSION, BRIDGE_CONTRACT_VERSION,
  BASE_OPS, NATIVE_OPS, VPN_OPS, versionForOp, resolveRole, mapCode,
  createVpnBridgeCompat, createVpnBridgeHttpHandler, createVpnBridgeHttpServer,
};
