'use strict';
// LAB_ONLY: HN-N3 startup wiring for the real VPN runtime stack.
//
// Single decision point used by BOTH normal startup entries
// (core-host.cjs require.main / start(), and lab-start.cjs via start()):
//
//   HOMENET_VPN_RUNTIME unset / '' / 'default'
//     -> mode 'default': NO stack is created. core-host keeps its
//        in-memory bridge; the process plane stays honestly
//        UNAVAILABLE and refreshSubscription stays 501 FETCHER_REQUIRED.
//   HOMENET_VPN_RUNTIME=real
//     -> mode 'real': exactly ONE createRealVpnStack()
//        (product/subscription/runtime-factory.cjs, PR #147) is created
//        and injected into the EXISTING core-host DI seams
//        (vpnGateway / vpnProcessRuntime / vpnFetcher). No parallel
//        gateway, runtime, fetcher, or ledger is created: supplying
//        vpnGateway suppresses core-host's defaultVpnGateway().
//   HOMENET_VPN_RUNTIME=unavailable|off|none|disabled
//     -> mode 'unavailable': vpnGateway:null, dispatch 503
//        RUNTIME_UNAVAILABLE, overview UNAVAILABLE (same semantics as
//        the pre-existing HOMENET_VPN_BRIDGE=unavailable).
//   anything else -> throw INVALID_HOMENET_VPN_RUNTIME. A typo must
//     fail startup loudly, never silently fall back to a fake success.
//
// Explicit programmatic DI always wins: if the caller already supplied
// any VPN seam (vpnHost/vpnGateway/vpnBridge/vpnProcessRuntime/runtime/
// vpnRuntime/vpnFetcher/subscriptionFetcher/fetcher) no stack is
// created here (mode 'injected'), so tests/embedders keep full control
// and a second runtime/fetcher can never appear beside theirs.
//
// Real-mode server-side configuration (env only, never client input,
// never logged or returned):
//   XRAY_BIN / SINGBOX_BIN          engine binaries (factory defaults)
//   HOMENET_VPN_SOURCES_JSON        {"sourceId":"https://…"} registry
//                                   handed to the safe fetcher; without
//                                   it stack.fetcher is null and refresh
//                                   honestly stays 501 FETCHER_REQUIRED.
//   HOMENET_VPN_TUNNELS_JSON        [{"id":"t1","engine":"xray",
//                                   "localPort":10881}] pre-registered
//                                   tunnels; without it startTunnel
//                                   honestly returns UNKNOWN_TUNNEL.
// Invalid JSON/shape throws a stable code WITHOUT echoing the value
// (source URLs are secrets).

const fs = require('node:fs');
const path = require('node:path');

const DI_SEAMS = [
  'vpnHost', 'vpnGateway', 'vpnBridge',
  'vpnProcessRuntime', 'runtime', 'vpnRuntime',
  'vpnFetcher', 'subscriptionFetcher', 'fetcher',
];

function parseVpnRuntimeMode(env = {}) {
  const raw = String(env.HOMENET_VPN_RUNTIME ?? '').trim().toLowerCase();
  if (raw === '' || raw === 'default') return 'default';
  if (raw === 'real') return 'real';
  if (/^(unavailable|off|none|disabled)$/.test(raw)) return 'unavailable';
  const err = new Error('INVALID_HOMENET_VPN_RUNTIME');
  err.code = 'INVALID_HOMENET_VPN_RUNTIME';
  throw err;
}

function parseJsonEnv(env, name, code) {
  const raw = env[name];
  if (raw === undefined || String(raw).trim() === '') return undefined;
  try {
    return JSON.parse(String(raw));
  } catch {
    const err = new Error(code);
    err.code = code;
    throw err;
  }
}

function stackOptionsFromEnv(env) {
  const opts = {};
  if (typeof env.XRAY_BIN === 'string' && env.XRAY_BIN.trim()) opts.xrayBin = env.XRAY_BIN.trim();
  if (typeof env.SINGBOX_BIN === 'string' && env.SINGBOX_BIN.trim()) opts.singboxBin = env.SINGBOX_BIN.trim();

  const sources = parseJsonEnv(env, 'HOMENET_VPN_SOURCES_JSON', 'INVALID_HOMENET_VPN_SOURCES');
  if (sources !== undefined) {
    const ok = sources && typeof sources === 'object' && !Array.isArray(sources)
      && Object.entries(sources).every(([id, url]) =>
        /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) && typeof url === 'string' && url.trim());
    if (!ok) {
      const err = new Error('INVALID_HOMENET_VPN_SOURCES');
      err.code = 'INVALID_HOMENET_VPN_SOURCES';
      throw err;
    }
    opts.sources = sources;
  }

  const tunnels = parseJsonEnv(env, 'HOMENET_VPN_TUNNELS_JSON', 'INVALID_HOMENET_VPN_TUNNELS');
  if (tunnels !== undefined) {
    // Whitelist fields only: no config/secret material via env tunnels.
    const ok = Array.isArray(tunnels) && tunnels.every((t) =>
      t && typeof t === 'object' && !Array.isArray(t)
      && Object.keys(t).every((k) => ['id', 'engine', 'localPort', 'routingId'].includes(k))
      && typeof t.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(t.id)
      && (t.engine === undefined || t.engine === 'xray' || t.engine === 'sing-box')
      && Number.isInteger(t.localPort) && t.localPort >= 1024 && t.localPort <= 65535
      && (t.routingId === undefined || (typeof t.routingId === 'string' && t.routingId.trim())));
    if (!ok) {
      const err = new Error('INVALID_HOMENET_VPN_TUNNELS');
      err.code = 'INVALID_HOMENET_VPN_TUNNELS';
      throw err;
    }
    opts.tunnels = tunnels;
  }
  // Operational real mode ALWAYS enforces the resource budget
  // (AGY #153 enforceBudget). Limits are configurable; no D5H/X28
  // capacity is assumed: confirmedRamMb stays null unless the
  // operator measured it, and budgetOptions only carries explicit
  // numeric overrides (profile stays evidence-labelled INFERRED).
  opts.enforceBudget = true;
  const budget = parseJsonEnv(env, 'HOMENET_VPN_BUDGET_JSON', 'INVALID_HOMENET_VPN_BUDGET');
  if (budget !== undefined) {
    const allowed = ['maxProcesses','maxOutbounds','maxRssMb','maxSharedCores','maxDedicatedProcesses'];
    const ok = budget && typeof budget === 'object' && !Array.isArray(budget)
      && Object.entries(budget).every(([k, v]) => allowed.includes(k)
        && Number.isFinite(v) && v > 0 && v <= 100000);
    if (!ok) { const e = new Error('INVALID_HOMENET_VPN_BUDGET'); e.code = 'INVALID_HOMENET_VPN_BUDGET'; throw e; }
    opts.budgetOptions = budget;
  }
  if (env.HOMENET_VPN_CONFIRMED_RAM_MB !== undefined && String(env.HOMENET_VPN_CONFIRMED_RAM_MB).trim() !== '') {
    const ram = Number(env.HOMENET_VPN_CONFIRMED_RAM_MB);
    if (!Number.isFinite(ram) || ram <= 0 || ram > 1048576) {
      const e = new Error('INVALID_HOMENET_VPN_CONFIRMED_RAM_MB'); e.code = 'INVALID_HOMENET_VPN_CONFIRMED_RAM_MB'; throw e;
    }
    opts.confirmedRamMb = ram;
  }
  if (env.HOMENET_VPN_REFRESH_INTERVAL_MS !== undefined && String(env.HOMENET_VPN_REFRESH_INTERVAL_MS).trim() !== '') {
    const ms = Number(env.HOMENET_VPN_REFRESH_INTERVAL_MS);
    if (!Number.isInteger(ms) || ms < 60000 || ms > 7 * 24 * 3600_000) {
      const e = new Error('INVALID_HOMENET_VPN_REFRESH_INTERVAL_MS'); e.code = 'INVALID_HOMENET_VPN_REFRESH_INTERVAL_MS'; throw e;
    }
    opts.refreshIntervalMs = ms;
  }
  return opts;
}

// Atomic scheduler-state persistence (same tmp+fsync+rename+.bak
// pattern as persistent-ledger). State is AGY's secret-free
// exportState() snapshot; never URLs/credentials.
function persistSchedulerState(statePath, snapshot) {
  if (!statePath || !snapshot) return false;
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const tmp = `${statePath}.tmp-${process.pid}`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, JSON.stringify(snapshot)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  try { if (fs.existsSync(statePath)) fs.copyFileSync(statePath, `${statePath}.bak`); } catch {}
  fs.renameSync(tmp, statePath);
  try { const d = fs.openSync(path.dirname(statePath), 'r'); try { fs.fsyncSync(d); } finally { fs.closeSync(d); } } catch {}
  return true;
}
function loadSchedulerState(statePath) {
  if (!statePath) return null;
  for (const candidate of [statePath, `${statePath}.bak`]) {
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (parsed && parsed.schema === 1 && Array.isArray(parsed.sources)) return parsed;
    } catch {}
  }
  return null;
}

/**
 * -> {mode, options, stack|null, stop()}
 * `options` is merged over core-host serve() options by the caller.
 * `stop()` stops the real stack's tunnels (no-op in other modes) and
 * is safe to call more than once. createStack is injectable for tests;
 * by default the PR #147 factory is required lazily, so default-mode
 * startup never loads (or needs) the real-runtime modules.
 */
function resolveVpnRuntimeOptions({ env = process.env, existingOptions = {}, createStack } = {}) {
  const mode = parseVpnRuntimeMode(env);
  const injected = DI_SEAMS.some((k) => Object.hasOwn(existingOptions, k));
  if (injected) return { mode: 'injected', requestedMode: mode, options: {}, stack: null, stop: async () => {} };
  if (mode === 'default') return { mode, options: {}, stack: null, stop: async () => {} };
  if (mode === 'unavailable') {
    return { mode, options: { vpnGateway: null }, stack: null, stop: async () => {} };
  }
  const factory = createStack
    ?? require('../subscription/runtime-factory.cjs').createRealVpnStack;
  const stack = factory(stackOptionsFromEnv(env));
  if (!stack || typeof stack !== 'object' || !stack.gateway || !stack.processRuntime) {
    const err = new Error('VPN_RUNTIME_STACK_INVALID');
    err.code = 'VPN_RUNTIME_STACK_INVALID';
    throw err;
  }
  // Registered tunnel whose engine binary is missing: the real stack
  // cannot run it, so report UNAVAILABLE (bridge removed) instead of
  // claiming mode 'real'. Fetcher/registration gaps stay per-op honest
  // (501 FETCHER_REQUIRED / UNKNOWN_TUNNEL) inside real mode.
  const prerequisites = typeof stack.checkPrerequisites === 'function'
    ? stack.checkPrerequisites() : null;
  // AGY #153 checkPrerequisites() returns {issues:[...],budgetEnforced}
  // (no `missing` array): reading prerequisites.missing.some() would
  // throw on the real stack. Accept both shapes; only a total binary
  // absence (NO_VPN_BINARY_AVAILABLE) or a legacy per-tunnel
  // 'binary:' entry means UNAVAILABLE — one engine missing while the
  // other is usable stays per-op honest inside real mode.
  const prereqMissing = Array.isArray(prerequisites?.missing) ? prerequisites.missing : [];
  const prereqIssues = Array.isArray(prerequisites?.issues) ? prerequisites.issues : [];
  if (prerequisites && (prereqMissing.some((m) => String(m).startsWith('binary:'))
    || prereqIssues.includes('NO_VPN_BINARY_AVAILABLE'))) {
    return {
      mode: 'unavailable', requestedMode: mode, reason: 'BINARY_MISSING',
      prerequisites, options: { vpnGateway: null }, stack,
      stop: async () => { if (typeof stack.stopAll === 'function') await stack.stopAll(); },
    };
  }
  // AGY lifecycle alignment: the factory creates the refresh
  // scheduler but does not start it; without this it is dead
  // (refresh.running stays false) while shutdown stopAll() stops
  // it. Start only in real mode after prerequisites pass (no-op/
  // false when no fetcher/sources); stop() below stops scheduler +
  // shared + dedicated via stack.stopAll().
  const schedulerStatePath = typeof env.HOMENET_VPN_SCHEDULER_STATE_PATH === 'string'
    && env.HOMENET_VPN_SCHEDULER_STATE_PATH.trim()
    ? env.HOMENET_VPN_SCHEDULER_STATE_PATH.trim() : null;
  let schedulerRestored = null;
  if (schedulerStatePath && typeof stack.restoreSchedulerState === 'function') {
    const snapshot = loadSchedulerState(schedulerStatePath);
    if (snapshot) {
      // Restored nextDueAtMs prevents a duplicate refresh burst
      // after restart; scheduler tick() honours nextDue.
      try { schedulerRestored = stack.restoreSchedulerState(snapshot); } catch { schedulerRestored = { ok: false }; }
    }
  }
  if (typeof stack.startScheduler === 'function') {
    try { stack.startScheduler(); } catch (e) {
      try { Promise.resolve(stack.stopAll?.()).catch(() => {}); } catch {}
      throw e;
    }
  }
  let persistTimer = null;
  const persistNow = () => {
    if (!schedulerStatePath || typeof stack.exportSchedulerState !== 'function') return false;
    try { return persistSchedulerState(schedulerStatePath, stack.exportSchedulerState()); }
    catch { return false; }
  };
  if (schedulerStatePath && typeof stack.exportSchedulerState === 'function') {
    const everyMs = Number(env.HOMENET_VPN_SCHEDULER_PERSIST_MS) >= 1000
      ? Number(env.HOMENET_VPN_SCHEDULER_PERSIST_MS) : 60_000;
    persistTimer = setInterval(persistNow, everyMs);
    if (persistTimer.unref) persistTimer.unref();
  }
  let stopPromise = null;
  return {
    mode,
    prerequisites,
    // The one and only gateway/runtime/fetcher. vpnFetcher may be null
    // (no sources configured): refresh then stays 501, honestly.
    // Deliberately NOT vpnRuntime: core-host's vpnAdapter seam would
    // register the same runtime a second time.
    options: {
      vpnGateway: stack.gateway,
      vpnProcessRuntime: stack.processRuntime,
      vpnFetcher: stack.fetcher ?? null,
    },
    stack,
    // Concurrent callers share (and await) the same stopAll; a failed
    // stopAll is not latched, so shutdown can be retried.
    schedulerRestored,
    stop: () => {
      if (!stopPromise) {
        stopPromise = (async () => {
          const failures = [];
          if (persistTimer) { clearInterval(persistTimer); persistTimer = null; }
          // Stop scheduler first (AGY stopAll also does), persist
          // final state, then await full stopAll. Partial failure
          // is reported explicitly, never as clean shutdown.
          try { if (typeof stack.stopScheduler === 'function') stack.stopScheduler(); }
          catch (e) { failures.push({ stage: 'stopScheduler', error: String(e?.code || e?.message || e) }); }
          if (schedulerStatePath && !persistNow()) {
            failures.push({ stage: 'persistSchedulerState', error: 'PERSIST_FAILED' });
          }
          let stopResult = null;
          try {
            if (typeof stack.stopAll === 'function') stopResult = await stack.stopAll();
          } catch (e) { failures.push({ stage: 'stopAll', error: String(e?.code || e?.message || e) }); }
          if (stopResult && stopResult.ok === false) {
            failures.push({ stage: 'stopAll', error: 'PARTIAL_STOP', failed: stopResult.failed ?? null });
          }
          const report = { ok: failures.length === 0, failures, stopResult };
          if (!report.ok) {
            const err = new Error('VPN_SHUTDOWN_PARTIAL_FAILURE');
            err.code = 'VPN_SHUTDOWN_PARTIAL_FAILURE';
            err.report = report;
            throw err;
          }
          return report;
        })().catch((e) => { stopPromise = null; throw e; });
      }
      return stopPromise;
    },
  };
}

module.exports = { parseVpnRuntimeMode, stackOptionsFromEnv, resolveVpnRuntimeOptions, persistSchedulerState, loadSchedulerState, DI_SEAMS };
