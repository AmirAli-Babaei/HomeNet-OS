// LAB_ONLY: HN-N3 VPN runtime injection host.
//
// Sits between core-host.cjs (HTTP/RBAC/session) and the AGY VPN stack
// (product/subscription: gateway-runtime-bridge 1.1.0 over muse-contract
// 1.0.0, MultiTunnelManager runtime, subscription refresh fetcher).
// core-host's inline dispatchVpn() can be replaced by host.dispatch() /
// host.overview() without changing the wire contract: same op table, same
// {http, body} shape, same codes (FETCHER_REQUIRED 501, ADMIN_REQUIRED
// 403, UNKNOWN_TUNNEL/UNKNOWN_SOURCE 404, timeout/unavailable 503).
//
// Dependency injection only: this module never requires the AGY modules,
// never spawns a process, never fetches a URL, and never touches hardware.
// The three injectable seams are registered explicitly:
//   bridge  - AGY unified gateway {dispatch(op,input,ctx), contractVersion,
//             resourceProfile?}  (createUnifiedVpnGateway result)
//   runtime - process runtime, MultiTunnelManager-like {statusAll(), get?}
//             and/or vpn-integration-like {validate?, verify?}
//   fetcher - server-side subscription fetcher: fn(sourceId) or
//             {fetchText(sourceId)} / {fetch(sourceId)} -> text | {text,headers}
// A fetcher is NEVER accepted from client input: dispatch() strips
// fetchFn/headers from every input, exactly like core-host does, and only
// the registered fetcher is handed to refreshSubscription.
//
// Honesty rules (never fabricate):
//   - No bridge registered   -> dispatch UNAVAILABLE / RUNTIME_UNAVAILABLE
//     (503), overview status UNAVAILABLE with empty sections.
//   - No runtime and no bridge tunnel data -> process.provenance
//     'UNAVAILABLE'; a registered-but-empty runtime is LAB/MOCK with [].
//   - No fetcher             -> refreshSubscription 501 FETCHER_REQUIRED.
//   - Refresh failure        -> prior state preserved: the last-known-good
//     snapshot (subscriptions/profiles/selection, secret-scrubbed) is kept
//     untouched, returned as `preservedState`, and re-read from the bridge
//     to verify (`statePreserved` true/false/null = unverifiable).
//   - Four separate planes, never conflated:
//       process  = engine process state/pid (runtime statusAll)
//       config   = subscription/profile config presence + configValid
//       tunnel   = profile probe health + active selection
//       traffic  = accounting ledger + trafficVerified
//     A running process is not a healthy tunnel; a valid config is not
//     verified traffic. trafficVerified is true ONLY on explicit payload
//     proof (trafficVerified/payloadOk/payloadVerified === true).
//   - Every output, error and event is secret-scrubbed; raw bridge error
//     text is never echoed (it may embed links/UUIDs/credentials).
//   - Mutating ops share one lock: a concurrent mutation gets
//     409 OPERATION_IN_PROGRESS (core-host semantics), reads never block.
'use strict';

const REDACTED = '[redacted]';
const MAX_DEPTH = 8;
const MAX_ITEMS = 512;
const MAX_STRING = 4096;

// Op -> required role. Mirror of core-host VPN_OPS
// (muse-contract OPERATION_RBAC + gateway-runtime-bridge BRIDGE_RBAC).
const VPN_OPS = Object.freeze({
  listSubscriptions: 'viewer', addSubscription: 'admin',
  refreshSubscription: 'admin', removeSubscription: 'admin',
  listProfiles: 'viewer', listVpnGroups: 'viewer',
  getProfileHealth: 'viewer', getActiveSelection: 'viewer',
  getSelectionReason: 'viewer', getRuntimeStatus: 'viewer',
  selectProfile: 'admin', setAutomaticPolicy: 'admin',
  setManualOverride: 'admin', listAvailableCandidates: 'viewer',
  getDiagnostics: 'viewer',
  startTunnel: 'admin', stopTunnel: 'admin', restartTunnel: 'admin',
  safeConfigUpdate: 'admin', rollbackTunnel: 'admin',
  recordTraffic: 'admin', getTrafficAccounting: 'viewer',
  evaluatePolicy: 'viewer',
  getPolicyConflicts: 'viewer', compilePolicy: 'viewer',
  getGroupStatus: 'viewer', getRuntimeTelemetry: 'viewer',
});
const READ_OPS = Object.freeze(Object.keys(VPN_OPS).filter((o) => VPN_OPS[o] === 'viewer'));
// Admin ops mutate subscription/runtime/ledger state -> single lock.
// (evaluatePolicy is viewer/read-only and stays lock-free.)
const MUTATING_OPS = Object.freeze(new Set(Object.keys(VPN_OPS).filter((o) => VPN_OPS[o] === 'admin')));

// FA error mapping: code -> [http, retryable, messageFa].
// retryable = retrying the SAME request unchanged may succeed later.
const VPN_ERRORS_FA = Object.freeze(Object.fromEntries([
  ['ADMIN_REQUIRED', 403, false, 'برای این عملیات دسترسی مدیر لازم است.'],
  ['AUTH_REQUIRED', 401, false, 'احراز هویت لازم است؛ وارد شوید.'],
  ['UNKNOWN_OPERATION', 404, false, 'عملیات درخواستی شناخته‌شده نیست.'],
  ['UNKNOWN_TUNNEL', 404, false, 'تونل درخواستی یافت نشد؛ فرآیندی برای آن ثبت نشده است.'],
  ['UNKNOWN_SOURCE', 404, false, 'منبع اشتراک درخواستی یافت نشد.'],
  ['FETCHER_REQUIRED', 501, false, 'به‌روزرسانی خودکار از سرور انجام نمی‌شود؛ متن اشتراک را دستی وارد کنید.'],
  ['RUNTIME_UNAVAILABLE', 503, true, 'اجرای VPN در دسترس نیست؛ کمی بعد دوباره تلاش کنید.'],
  ['OPERATION_TIMEOUT', 503, true, 'عملیات در مهلت مقرر تمام نشد؛ کمی بعد دوباره تلاش کنید.'],
  ['OPERATION_IN_PROGRESS', 409, true, 'عملیات دیگری در حال انجام است؛ کمی بعد دوباره تلاش کنید.'],
  ['REFRESH_FAILED', 409, true, 'به‌روزرسانی اشتراک ناموفق بود؛ وضعیت قبلی حفظ شد.'],
  ['FETCH_FAILED', 502, true, 'دریافت اشتراک از سرور ناموفق بود؛ وضعیت قبلی حفظ شد.'],
  ['IMPORT_FAILED', 422, false, 'واردکردن اشتراک ناموفق بود؛ متن اشتراک را بررسی کنید.'],
  ['INVALID_REQUEST', 400, false, 'درخواست نامعتبر است.'],
  ['SOURCE_ID_REQUIRED', 400, false, 'شناسهٔ منبع اشتراک (sourceId) لازم است.'],
  ['CONFIG_INVALID', 422, false, 'پیکربندی معتبر نیست و اعمال نشد.'],
  ['TRAFFIC_NOT_VERIFIED', 409, true, 'عبور واقعی ترافیک تأیید نشده است.'],
].map(([code, http, retryable, messageFa]) => [code, Object.freeze({ code, http, retryable, messageFa })])));

// AGY lifecycle/manager reason strings -> stable host codes.
const REASON_TO_CODE = Object.freeze({
  'fetch-failed-kept-last-good': 'FETCH_FAILED',
  'empty-or-invalid-kept-last-good': 'REFRESH_FAILED',
  'refresh-already-in-flight': 'OPERATION_IN_PROGRESS',
  'config-invalid': 'CONFIG_INVALID',
  'port-collision': 'PORT_COLLISION',
  'binary-missing': 'BINARY_MISSING',
  'process-crash': 'PROCESS_CRASH',
  'startup-timeout': 'OPERATION_TIMEOUT',
  'connectivity-failed': 'CONNECTIVITY_FAILED',
  'max-restart-rate-exceeded': 'RESTART_RATE_LIMITED',
  'no-lkg-config': 'NO_LKG_CONFIG',
});

function faFor(code) {
  return VPN_ERRORS_FA[code] || null;
}
// Normalise any bridge/host code to a wire-safe FA-mapped shape. Unknown
// SCREAMING_SNAKE codes keep their code with a generic FA message; raw
// free-form error text is dropped, never echoed.
function mapError(rawCode, fallbackHttp = 409) {
  let code = typeof rawCode === 'string' ? REASON_TO_CODE[rawCode] || rawCode : null;
  if (!code || !/^[A-Z][A-Z0-9_]{0,63}$/.test(code)) code = 'RUNTIME_UNAVAILABLE';
  const known = faFor(code);
  return {
    code,
    http: known ? known.http : fallbackHttp,
    retryable: known ? known.retryable : false,
    messageFa: known ? known.messageFa : 'عملیات VPN ناموفق بود.',
  };
}

// --- Secret scrub ---------------------------------------------------------
const SECRET_KEYS = new Set([
  'password', 'passwd', 'pass', 'psk', 'secret', 'token', 'auth_token', 'accesstoken',
  'authorization', 'cookie', 'privatekey', 'private_key', 'presharedkey', 'preshared_key',
  'uuid', 'publickey', 'public_key', 'shortid', 'short_id', 'apikey', 'api_key',
  'url', 'subscriptionurl', 'subscription_url', 'raw', 'link', 'credential', 'credentials',
  'config', 'private', 'key', 'auth', 'username', 'user', 'headers', 'fetchfn', 'text',
]);
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
function scrubString(s) {
  return s
    .replace(/\b(vless|vmess|trojan|ss|hysteria2|hy2|tuic|wireguard|wg|socks5?|openvpn):\/\/[^\s'"]+/gi, `$1://${REDACTED}`)
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, `$1${REDACTED}@`)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`)
    .replace(/\b(password|passwd|psk|secret|token|api[_-]?key|uuid|private[_-]?key)\s*[:=]\s*[^\s,;]+/gi, `$1=${REDACTED}`)
    .replace(UUID_RE, REDACTED);
}
function scrubSecrets(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') {
    const out = scrubString(value);
    return out.length > MAX_STRING ? `${out.slice(0, MAX_STRING)}…` : out;
  }
  if (Array.isArray(value)) {
    if (depth > MAX_DEPTH) return REDACTED;
    return value.slice(0, MAX_ITEMS).map((v) => scrubSecrets(v, depth + 1, seen));
  }
  if (value && typeof value === 'object') {
    if (depth > MAX_DEPTH || seen.has(value)) return REDACTED;
    seen.add(value);
    const out = {};
    for (const k of Object.keys(value).slice(0, MAX_ITEMS)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = SECRET_KEYS.has(k.toLowerCase()) ? REDACTED : scrubSecrets(value[k], depth + 1, seen);
    }
    return out;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean' || value === null) return value;
  return undefined; // functions/symbols/bigints never cross
}

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function withTimeout(work, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error('OPERATION_TIMEOUT'); e.code = 'OPERATION_TIMEOUT'; reject(e);
    }, ms);
  });
  return Promise.race([Promise.resolve().then(work), timeout])
    .finally(() => clearTimeout(timer));
}

// --- DI shape validation --------------------------------------------------
function validBridge(b) { return isObj(b) && typeof b.dispatch === 'function'; }
function validRuntime(r) {
  return isObj(r) && (typeof r.statusAll === 'function' || typeof r.validate === 'function'
    || typeof r.verify === 'function' || typeof r.get === 'function');
}
function fetcherFn(f) {
  if (typeof f === 'function') return f;
  if (isObj(f) && typeof f.fetchText === 'function') return f.fetchText.bind(f);
  if (isObj(f) && typeof f.fetch === 'function') return f.fetch.bind(f);
  return null;
}
const isMock = (x) => Boolean(x) && (x.isMock === true || x.mock === true || x.provenance === 'MOCK');

function createVpnRuntimeHost(options = {}) {
  const opts = isObj(options) ? options : {};
  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : 10000;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;

  let bridge = null;
  let runtime = null;
  let fetcher = null;
  let mutationBusy = false;
  let timedOutMutationPending = false;
  // Last-known-good, secret-scrubbed. Updated ONLY by successful reads /
  // successful refresh; a failed refresh must leave this byte-identical.
  let lastKnownGood = null;

  const emit = (severity, op, code) => {
    if (!onEvent) return;
    try { onEvent({ category: 'vpn', severity, op, code }); } catch { /* listener never breaks dispatch */ }
  };
  const contractVersion = () => (bridge && typeof bridge.contractVersion === 'string'
    ? bridge.contractVersion : null);

  function registerBridge(b) {
    if (!validBridge(b)) return { ok: false, code: 'INVALID_REQUEST', ...pickFa('INVALID_REQUEST') };
    bridge = b;
    return { ok: true, registered: registration() };
  }
  function registerRuntime(r) {
    if (!validRuntime(r)) return { ok: false, code: 'INVALID_REQUEST', ...pickFa('INVALID_REQUEST') };
    runtime = r;
    return { ok: true, registered: registration() };
  }
  function registerFetcher(f) {
    const fn = fetcherFn(f);
    if (!fn) return { ok: false, code: 'INVALID_REQUEST', ...pickFa('INVALID_REQUEST') };
    fetcher = fn;
    return { ok: true, registered: registration() };
  }
  function pickFa(code) {
    const m = mapError(code);
    return { http: m.http, retryable: m.retryable, messageFa: m.messageFa };
  }
  function registration() {
    return {
      bridge: bridge ? { registered: true, contractVersion: contractVersion(), mock: isMock(bridge) } : { registered: false, contractVersion: null, mock: false },
      runtime: runtime ? { registered: true, mock: isMock(runtime) } : { registered: false, mock: false },
      fetcher: { registered: Boolean(fetcher) },
      // Honest capability summary: refresh is supported only with a fetcher.
      refreshSupported: Boolean(bridge && fetcher),
    };
  }
  if (opts.bridge !== undefined && opts.bridge !== null) registerBridge(opts.bridge);
  if (opts.runtime !== undefined && opts.runtime !== null) registerRuntime(opts.runtime);
  if (opts.fetcher !== undefined && opts.fetcher !== null) registerFetcher(opts.fetcher);

  function fail(http, code, op, extra = {}) {
    const m = mapError(code, http);
    emit(http >= 500 ? 'error' : 'warning', op, m.code);
    return {
      http: m.http,
      body: {
        ok: false, status: m.code === 'RUNTIME_UNAVAILABLE' ? 'UNAVAILABLE' : 'FAILED',
        error: m.code, code: m.code, op, contractVersion: contractVersion(),
        messageFa: m.messageFa, retryable: m.retryable, ...extra,
      },
    };
  }

  // Raw bridge call (already authorised). Throws on timeout/bridge throw.
  async function callBridge(op, input, role, { onTimeoutHold = false } = {}) {
    const bridgePromise = Promise.resolve().then(() => bridge.dispatch(op, input, { role, nowMs: now() }));
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const e = new Error('OPERATION_TIMEOUT'); e.code = 'OPERATION_TIMEOUT'; reject(e);
      }, timeoutMs);
    });
    try {
      return await Promise.race([bridgePromise, timeout]);
    } catch (err) {
      if (onTimeoutHold && err && err.code === 'OPERATION_TIMEOUT') {
        timedOutMutationPending = true;
        // Keep the mutation lock held until the underlying bridge promise settles
        // so a second mutation cannot overlap a hidden timed-out operation.
        bridgePromise.then(() => {}, () => {}).finally(() => {
          timedOutMutationPending = false;
          mutationBusy = false;
        });
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // Snapshot of config/tunnel plane for refresh preservation. Best-effort:
  // any sub-read failure yields null for that part, never a fabrication.
  async function snapshotState(role) {
    if (!bridge) return null;
    const read = async (op) => {
      try {
        const r = await callBridge(op, {}, role);
        return r && r.ok ? scrubSecrets(r.data ?? null) : null;
      } catch { return null; }
    };
    const [subscriptions, profiles, activeSelection] = await Promise.all([
      read('listSubscriptions'), read('listProfiles'), read('getActiveSelection'),
    ]);
    if (subscriptions === null && profiles === null && activeSelection === null) return null;
    return { subscriptions, profiles, activeSelection, atMs: now() };
  }
  const snapshotSummary = (s) => (s ? {
    subscriptionCount: Array.isArray(s.subscriptions) ? s.subscriptions.length : null,
    profileCount: Array.isArray(s.profiles) ? s.profiles.length : null,
    activeProfileId: isObj(s.activeSelection)
      ? (s.activeSelection.profileId ?? s.activeSelection.id ?? null) : null,
    atMs: s.atMs ?? null,
  } : null);

  function normalizeRole(ctx) {
    if (!ctx || typeof ctx !== 'object') return null;
    if (ctx.role === 'admin') return 'admin';
    if (ctx.role === 'operator' || ctx.role === 'viewer') return 'viewer';
    return null;
  }

  async function dispatch(op, input = {}, ctx = {}) {
    const role = normalizeRole(ctx);
    if (!role) return fail(401, 'AUTH_REQUIRED', typeof op === 'string' ? op : null);
    const needed = VPN_OPS[op];
    if (!needed) return fail(404, 'UNKNOWN_OPERATION', typeof op === 'string' ? op : null);
    if (needed === 'admin' && role !== 'admin') return fail(403, 'ADMIN_REQUIRED', op);
    if (!isObj(input)) return fail(400, 'INVALID_REQUEST', op);
    if (!bridge) return fail(503, 'RUNTIME_UNAVAILABLE', op, { provenance: 'UNAVAILABLE' });
    if (op === 'refreshSubscription') {
      if (!fetcher) return fail(501, 'FETCHER_REQUIRED', op, { supported: false });
      if (typeof input.sourceId !== 'string' || !input.sourceId.trim()) {
        return fail(400, 'SOURCE_ID_REQUIRED', op);
      }
    }

    const mutating = MUTATING_OPS.has(op);
    if (mutating) {
      if (mutationBusy) return fail(409, 'OPERATION_IN_PROGRESS', op);
      mutationBusy = true; // check-and-set synchronous: no await between
    }
    try {
      // Client-supplied fetchFn/headers are never forwarded (SSRF/secret
      // seam); only the registered server-side fetcher is injected.
      const clean = { ...input };
      delete clean.fetchFn; delete clean.headers;
      let prior = null;
      if (op === 'refreshSubscription') {
        prior = await snapshotState(role) || lastKnownGood;
        const sourceId = clean.sourceId;
        clean.fetchFn = () => fetcher(sourceId);
      }
      let r;
      try {
        r = await callBridge(op, clean, role, { onTimeoutHold: mutating });
      } catch (e) {
        const code = e && e.code === 'OPERATION_TIMEOUT' ? 'OPERATION_TIMEOUT' : 'RUNTIME_UNAVAILABLE';
        if (op === 'refreshSubscription') return await refreshFailure(op, code, prior, role);
        return fail(503, code, op);
      }
      if (!isObj(r) || typeof r.ok !== 'boolean') {
        // Unconfirmed bridge reply: never present as success.
        if (op === 'refreshSubscription') return await refreshFailure(op, 'REFRESH_FAILED', prior, role);
        return fail(503, 'RUNTIME_UNAVAILABLE', op);
      }
      const body = { contractVersion: contractVersion(), op, ...r };
      if (body.data !== undefined) body.data = scrubSecrets(body.data);
      if (body.error !== undefined && !body.ok) {
        // Keep only the stable code; drop raw detail (may embed secrets).
        const m = mapError(typeof r.code === 'string' ? r.code : r.error);
        body.code = m.code; body.error = m.code;
        body.messageFa = m.messageFa; body.retryable = m.retryable;
        if (op === 'refreshSubscription') {
          return await refreshFailure(op, m.code, prior, role, m.http);
        }
        emit('warning', op, m.code);
        return { http: m.http, body };
      }
      if (op === 'refreshSubscription' && body.ok) {
        const after = await snapshotState(role);
        if (after) lastKnownGood = after;
        body.preservedState = snapshotSummary(prior);
        body.statePreserved = null; // success: state legitimately changed
      }
      return { http: body.ok ? 200 : mapError(body.code).http, body };
    } finally {
      if (mutating && !timedOutMutationPending) mutationBusy = false;
    }
  }

  // Refresh failed: lastKnownGood untouched, prior state reported, and the
  // bridge is re-read to verify preservation (null = could not verify).
  async function refreshFailure(op, code, prior, role, http) {
    const after = await snapshotState(role);
    // Compare identity-bearing state only: a failed refresh legitimately
    // bumps attempt/failure counters and health timestamps in the AGY
    // lifecycle, which must not read as "state not preserved".
    const ids = (list, keys) => (Array.isArray(list)
      ? list.map((x) => (isObj(x) ? keys.map((k) => x[k] ?? null).join(':') : String(x))).sort()
      : null);
    const comparable = (s) => (s ? JSON.stringify({
      subscriptions: ids(s.subscriptions, ['sourceId', 'id', 'nodeCount']),
      profiles: ids(s.profiles, ['profileId', 'id']),
      activeProfileId: isObj(s.activeSelection)
        ? (s.activeSelection.profileId ?? s.activeSelection.id ?? null) : null,
    }) : null);
    const statePreserved = prior && after ? comparable(prior) === comparable(after) : null;
    const m = mapError(code, http || 409);
    emit('warning', op, m.code);
    return {
      http: m.http,
      body: {
        ok: false, status: 'FAILED', error: m.code, code: m.code, op,
        contractVersion: contractVersion(), messageFa: m.messageFa,
        retryable: m.retryable, statePreserved,
        preservedState: snapshotSummary(prior || lastKnownGood),
      },
    };
  }

  // Process plane only: engine process state, never tunnel/traffic health.
  function processPlane(bridgeTunnels) {
    let tunnels = null;
    let provenance = 'UNAVAILABLE';
    if (runtime && typeof runtime.statusAll === 'function') {
      try {
        const all = runtime.statusAll();
        // Registered-but-empty: no tunnel process exists, so the process
        // plane is UNAVAILABLE (registration flag still reports true).
        if (Array.isArray(all)) {
          tunnels = all;
          provenance = all.length ? (isMock(runtime) ? 'MOCK' : 'LAB') : 'UNAVAILABLE';
        }
      } catch { tunnels = null; }
    }
    if (tunnels === null && Array.isArray(bridgeTunnels)) {
      tunnels = bridgeTunnels;
      provenance = tunnels.length ? (isMock(bridge) ? 'MOCK' : 'LAB') : 'UNAVAILABLE';
    }
    const list = (tunnels || []).map((t) => (isObj(t) ? {
      id: t.id ?? null, engine: t.engine ?? null, state: t.state ?? 'UNKNOWN',
      pid: Number.isInteger(t.pid) ? t.pid : null,
      lastError: typeof t.lastError === 'string' ? scrubString(t.lastError) : null,
    } : { id: null, engine: null, state: 'UNKNOWN', pid: null, lastError: null }));
    return {
      provenance, registered: Boolean(runtime),
      tunnels: list,
      anyRunning: list.some((t) => t.state === 'RUNNING' || t.state === 'CONNECTED' || t.state === 'DEGRADED'),
      // Explicit non-claims: process state proves neither of these.
      tunnelHealthy: null, trafficVerified: false,
    };
  }

  async function overview(ctx = {}) {
    const role = normalizeRole(ctx);
    if (!role) return fail(401, 'AUTH_REQUIRED', 'overview');
    const reg = registration();
    const supportedOps = Object.entries(VPN_OPS).map(([name, r]) => ({
      op: name, role: r, supported: name !== 'refreshSubscription' || reg.refreshSupported,
    }));
    if (!bridge) {
      return {
        http: 200,
        body: {
          ok: false, status: 'UNAVAILABLE', provenance: 'UNAVAILABLE',
          contractVersion: null, resourceProfile: null, supportedOps,
          registration: reg,
          process: processPlane(null),
          config: { provenance: 'UNAVAILABLE', subscriptions: [], profiles: [], groups: [], configValid: null },
          tunnel: { provenance: 'UNAVAILABLE', health: null, activeSelection: null, selectionReason: null, trafficVerified: false },
          traffic: { provenance: 'UNAVAILABLE', accounting: null, trafficVerified: false, ledger: { persistence: 'in-memory', resetsOnRestart: true } },
          diagnostics: null,
        },
      };
    }
    const read = async (op, input = {}) => {
      const r = await dispatch(op, input, { role });
      return r.body && r.body.ok ? (r.body.data ?? null) : null;
    };
    const [subscriptions, profiles, groups, health, selection, reason, runtimeData, diagnostics] =
      await Promise.all([
        read('listSubscriptions'), read('listProfiles'), read('listVpnGroups'),
        read('getProfileHealth'), read('getActiveSelection'), read('getSelectionReason'),
        read('getRuntimeStatus'), read('getDiagnostics'),
      ]);
    // Successful overview refreshes last-known-good (config/tunnel plane).
    if (subscriptions !== null || profiles !== null) {
      lastKnownGood = { subscriptions, profiles, activeSelection: selection, atMs: now() };
    }
    const process = processPlane(Array.isArray(runtimeData) ? runtimeData : null);
    // Traffic proof only from an explicit payload-verification field.
    const trafficVerified = Boolean(
      (isObj(health) && (health.trafficVerified === true || health.payloadOk === true))
      || (isObj(selection) && selection.trafficVerified === true));
    const hasData = (Array.isArray(profiles) && profiles.length > 0) || process.tunnels.length > 0;
    return {
      http: 200,
      body: {
        ok: true, status: hasData ? 'OK' : 'PARTIAL',
        provenance: isMock(bridge) || isMock(runtime) ? 'MOCK' : 'LAB',
        contractVersion: contractVersion(),
        resourceProfile: scrubSecrets(bridge.resourceProfile ?? null),
        supportedOps, registration: reg,
        process,
        config: {
          provenance: 'LAB',
          subscriptions: Array.isArray(subscriptions) ? subscriptions : [],
          profiles: Array.isArray(profiles) ? profiles : [],
          groups: Array.isArray(groups) ? groups : [],
          // Presence of profiles is not a validated engine config.
          configValid: null, trafficVerified: false,
        },
        tunnel: {
          provenance: health === null && selection === null ? 'UNAVAILABLE' : 'LAB',
          health, activeSelection: selection, selectionReason: reason,
          trafficVerified,
          note: 'سلامت پروفایل از پروب است؛ عبور واقعی ترافیک تأیید نشده است.',
        },
        traffic: {
          provenance: 'UNAVAILABLE', accounting: null, trafficVerified,
          ledger: { persistence: 'in-memory', resetsOnRestart: true },
          note: 'دفتر حسابداری فقط در حافظه است و با ری‌استارت پاک می‌شود.',
        },
        diagnostics,
      },
    };
  }

  // Config plane only (runtime.validate): configValid never implies traffic.
  async function validateConfig(config) {
    if (!runtime || typeof runtime.validate !== 'function') {
      return { ok: false, status: 'UNAVAILABLE', code: 'RUNTIME_UNAVAILABLE', ...pickFa('RUNTIME_UNAVAILABLE'), configValid: false, trafficVerified: false };
    }
    try {
      const r = await withTimeout(() => runtime.validate(config), timeoutMs);
      const valid = r === true || (isObj(r) && (r.ok === true || r.configValid === true));
      return {
        ok: valid, status: valid ? 'OK' : 'INVALID',
        code: valid ? 'OK' : 'CONFIG_INVALID',
        ...(valid ? {} : pickFa('CONFIG_INVALID')),
        configValid: valid, trafficVerified: false,
        errors: scrubSecrets(isObj(r) && Array.isArray(r.errors) ? r.errors : []),
      };
    } catch (e) {
      const code = e && e.code === 'OPERATION_TIMEOUT' ? 'OPERATION_TIMEOUT' : 'RUNTIME_UNAVAILABLE';
      return { ok: false, status: 'UNAVAILABLE', code, ...pickFa(code), configValid: false, trafficVerified: false };
    }
  }

  // Traffic plane only (runtime.verify): bare ok / process-alive is NOT
  // traffic verification; explicit payload proof is required.
  async function verifyTraffic(arg) {
    if (!runtime || typeof runtime.verify !== 'function') {
      return { ok: false, status: 'UNAVAILABLE', code: 'RUNTIME_UNAVAILABLE', ...pickFa('RUNTIME_UNAVAILABLE'), trafficVerified: false, configValid: null };
    }
    try {
      const r = await withTimeout(() => runtime.verify(arg), timeoutMs);
      const src = isObj(r) ? r : {};
      const verified = src.trafficVerified === true || src.payloadOk === true || src.payloadVerified === true;
      return {
        ok: verified, status: verified ? 'OK' : 'FAILED',
        code: verified ? 'OK' : 'TRAFFIC_NOT_VERIFIED',
        ...(verified ? {} : pickFa('TRAFFIC_NOT_VERIFIED')),
        trafficVerified: verified,
        configValid: typeof src.configValid === 'boolean' ? src.configValid : null,
        latencyMs: Number.isFinite(src.latencyMs) && src.latencyMs >= 0 ? src.latencyMs : null,
      };
    } catch (e) {
      const code = e && e.code === 'OPERATION_TIMEOUT' ? 'OPERATION_TIMEOUT' : 'RUNTIME_UNAVAILABLE';
      return { ok: false, status: 'UNAVAILABLE', code, ...pickFa(code), trafficVerified: false, configValid: null };
    }
  }

  return Object.freeze({
    dispatch, overview, validateConfig, verifyTraffic,
    registerBridge, registerRuntime, registerFetcher, registration,
    supportedOps: () => Object.entries(VPN_OPS).map(([op, role]) => ({
      op, role, supported: op !== 'refreshSubscription' || registration().refreshSupported,
    })),
    lastKnownGood: () => clone(lastKnownGood),
    isBusy: () => mutationBusy,
  });
}

module.exports = {
  createVpnRuntimeHost, VPN_OPS, READ_OPS, MUTATING_OPS,
  VPN_ERRORS_FA, mapError, scrubSecrets, scrubString, REDACTED,
};
