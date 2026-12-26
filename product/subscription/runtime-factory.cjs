// LAB_ONLY: Canonical factory wiring real MultiTunnelManager + process-adapter.cjs
// + createUnifiedVpnGateway + createSafeSubscriptionFetcher into the exact DI seams
// expected by product/gateway/vpn-runtime-host.cjs and product/gateway/core/core-host.cjs.
// Never creates a duplicate SubscriptionManager, fetcher, or persistent ledger.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { VpnGroupManager } = require('./groups-policies.cjs');
const { MultiTunnelManager } = require('./runtime-manager.cjs');
const { IranGeoRouter } = require('./iran-router.cjs');
const { createBinaryValidator, createRealProcessSpawner, socks5PayloadCheck } = require('./process-adapter.cjs');
const { createUnifiedVpnGateway, selectModemProfileByRam } = require('./gateway-runtime-bridge.cjs');
const { createSafeSubscriptionFetcher } = require('./safe-fetcher.cjs');
const { SubscriptionAutomation } = require('./automation.cjs');
const { ResourceBudgetGuard, SharedCoreManager, OperationalRefreshScheduler } = require('./shared-core.cjs');

const SUPPORTED_ENGINES = Object.freeze(['xray', 'singbox']);
const ENGINE_VERSION_ARGS = Object.freeze({ xray: ['version'], singbox: ['version'] });

// The panel's settings say 'sing-box', the runtime says 'singbox': one engine.
const engineName = (engine) => (engine === 'sing-box' ? 'singbox' : engine);

function isExecutableFile(filePath) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveBinaryPath(bin) {
  if (typeof bin !== 'string' || !bin.trim()) return null;
  const trimmed = bin.trim();
  if (trimmed.includes('/') || trimmed.includes('\\')) return isExecutableFile(trimmed) ? trimmed : null;
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const d of dirs) {
    const candidate = path.join(d, trimmed);
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

function binaryAvailable(bin) {
  return resolveBinaryPath(bin) !== null;
}

function sha256EqualHex(actualHex, expectedHex) {
  if (typeof actualHex !== 'string' || typeof expectedHex !== 'string') return false;
  const a = actualHex.trim().toLowerCase();
  const b = expectedHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(a) || !/^[0-9a-f]{64}$/.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

// Verify binary presence, SHA-256 integrity, and optional version string.
// Never executes a binary whose expected SHA-256 failed or is malformed.
function verifyBinaryIntegrity(bin, engine, { expectedSha256 = null, expectedVersion = null } = {}) {
  const resolved = resolveBinaryPath(bin);
  if (!resolved) {
    return { available: false, trusted: false, sha256Verified: false, versionOk: null, reason: 'BINARY_MISSING' };
  }
  if (!expectedSha256) {
    return { available: true, trusted: false, sha256Verified: false, versionOk: null, reason: 'BINARY_HASH_UNCONFIGURED' };
  }
  let actualHash;
  try {
    actualHash = crypto.createHash('sha256').update(fs.readFileSync(resolved)).digest('hex');
  } catch {
    return { available: true, trusted: false, sha256Verified: false, versionOk: null, reason: 'BINARY_READ_FAILED' };
  }
  if (!sha256EqualHex(actualHash, expectedSha256)) {
    return { available: true, trusted: false, sha256Verified: false, versionOk: null, reason: 'BINARY_HASH_MISMATCH' };
  }
  let versionOk = true;
  if (expectedVersion) {
    try {
      const res = spawnSync(resolved, ENGINE_VERSION_ARGS[engine] || ['version'], { encoding: 'utf8', timeout: 3000 });
      const out = `${res.stdout || ''}\n${res.stderr || ''}`;
      versionOk = res.status === 0 && out.includes(String(expectedVersion));
      if (!versionOk) {
        return { available: true, trusted: false, sha256Verified: true, versionOk: false, reason: 'BINARY_VERSION_MISMATCH' };
      }
    } catch {
      return { available: true, trusted: false, sha256Verified: true, versionOk: false, reason: 'BINARY_VERSION_CHECK_FAILED' };
    }
  }
  return { available: true, trusted: true, sha256Verified: true, versionOk: expectedVersion ? versionOk : null, reason: 'OK' };
}

function createRealVpnStack({
  xrayBin = process.env.XRAY_BIN || 'xray',
  singboxBin = process.env.SINGBOX_BIN || 'sing-box',
  expectedHashes = {},
  expectedVersions = {},
  requireTrustedBinaries = true,
  confirmedRamMb = null,
  deviceRules = [],
  serviceRules = [],
  defaultGroupId = null,
  tunnels = [],
  sources = {},
  fetcher = null,
  fetcherOptions = {},
  stopGraceMs = 1500,
  startupTimeoutMs = 10_000,
  connectivityTimeoutMs = 4000,
  validateConfig = null,
  spawnProcess = null,
  checkConnectivityFactory = null,
  checkOutboundHealth = null,
  selectionPolicy = {},
  enforceBudget = false,
  budgetOptions = {},
  refreshIntervalMs = 6 * 3600_000,
  schedulerOptions = {},
} = {}) {
  const manager = new VpnSubscriptionManager({ selectionPolicy });
  const groupManager = new VpnGroupManager();
  const runtimeManager = new MultiTunnelManager();
  const geoRouter = new IranGeoRouter();

  const validator = validateConfig || createBinaryValidator({ xrayBin, singboxBin });
  const spawner = spawnProcess || createRealProcessSpawner({ xrayBin, singboxBin, stopGraceMs });
  const customHooksInjected = Boolean(validateConfig && spawnProcess);
  const tunnelChecks = new Map();

  const resourceProfile = selectModemProfileByRam(confirmedRamMb);
  const budgetGuard = new ResourceBudgetGuard({
    profileName: resourceProfile.name,
    ...budgetOptions,
  });
  const sharedCoreManager = new SharedCoreManager({
    multiTunnelManager: runtimeManager,
    budgetGuard,
    validateConfig: validator,
    spawnProcess: spawner,
    checkOutboundHealth: checkOutboundHealth || (({ localPort }) => (
      localPort ? socks5PayloadCheck({ socksPort: localPort, targetPort: 80, expectedText: '', timeoutMs: connectivityTimeoutMs }) : Promise.resolve({ ok: false, error: 'no-probe' })
    )),
  });

  function inspectEngineTrust(engine) {
    if (customHooksInjected) {
      return { available: true, trusted: true, sha256Verified: false, versionOk: null, reason: 'INJECTED_HOOKS' };
    }
    const bin = engine === 'xray' ? xrayBin : singboxBin;
    return verifyBinaryIntegrity(bin, engine, {
      expectedSha256: expectedHashes && expectedHashes[engine] || null,
      expectedVersion: expectedVersions && expectedVersions[engine] || null,
    });
  }

  function registerTunnel({
    id,
    engine = 'xray',
    localPort,
    routingId = id,
    targetHost = '127.0.0.1',
    targetPort = null,
    expectedText = null,
    checkConnectivity = null,
    resourceLimits = {},
    policy = {},
  } = {}) {
    if (typeof id !== 'string' || !id.trim()) return { ok: false, error: 'INVALID_TUNNEL_ID' };
    engine = engineName(engine);
    if (!SUPPORTED_ENGINES.includes(engine)) return { ok: false, error: 'UNSUPPORTED_ENGINE' };
    if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) return { ok: false, error: 'INVALID_PORT' };
    if (enforceBudget) {
      const counts = sharedCoreManager._counts();
      const rss = budgetGuard.measurePidsRssMb(sharedCoreManager._allPids());
      const check = budgetGuard.canAdmit({
        kind: 'process',
        currentProcesses: counts.activeProcesses,
        currentOutbounds: counts.activeOutbounds,
        currentRssMb: rss.totalRssMb,
      });
      if (!check.ok) return { ok: false, error: check.code, budget: check };
    }

    const verifyFn = checkConnectivity
      || (checkConnectivityFactory ? checkConnectivityFactory({ id, engine, localPort, targetHost, targetPort, expectedText }) : null)
      || (targetPort && expectedText
        ? () => socks5PayloadCheck({ socksPort: localPort, targetHost, targetPort, expectedText, timeoutMs: connectivityTimeoutMs })
        : () => Promise.resolve({ ok: false, error: 'no-payload-probe-configured' }));

    tunnelChecks.set(id, verifyFn);
    return runtimeManager.register({
      id,
      engine,
      localPort,
      routingId,
      resourceLimits,
      policy: { startupTimeoutMs, stopGraceMs, ...policy },
      validateConfig: validator,
      spawnProcess: spawner,
      checkConnectivity: verifyFn,
    });
  }

  for (const t of tunnels) registerTunnel(t);

  const resolvedFetcher = fetcher
    || (Object.keys(sources || {}).length > 0 ? createSafeSubscriptionFetcher({ sources, ...fetcherOptions }) : null);

  const automation = new SubscriptionAutomation(manager.lifecycle);
  if (sources && typeof sources === 'object') {
    const entries = sources instanceof Map ? sources.entries() : Object.entries(sources);
    for (const [sid, url] of entries) {
      automation.registerSource(sid, {
        url,
        intervalMs: refreshIntervalMs,
        allowHttp: Boolean(fetcherOptions.allowHttp),
        allowPrivate: Boolean(fetcherOptions.allowPrivate),
      });
    }
  }
  const refreshScheduler = resolvedFetcher
    ? new OperationalRefreshScheduler({ automation, fetcher: resolvedFetcher, ...schedulerOptions })
    : null;

  const gateway = createUnifiedVpnGateway({
    manager,
    groupManager,
    runtimeManager,
    geoRouter,
    confirmedRamMb,
    deviceRules,
    serviceRules,
    defaultGroupId,
    sharedCoreManager,
    budgetGuard,
    refreshScheduler,
  });

  function checkPrerequisites() {
    const xrayInfo = inspectEngineTrust('xray');
    const singboxInfo = inspectEngineTrust('singbox');
    const issues = [];
    if (!xrayInfo.available && !singboxInfo.available) issues.push('NO_VPN_BINARY_AVAILABLE');
    else {
      if (!xrayInfo.available) issues.push('XRAY_BINARY_MISSING');
      else if (!xrayInfo.trusted) issues.push(`XRAY_${xrayInfo.reason}`);
      if (!singboxInfo.available) issues.push('SINGBOX_BINARY_MISSING');
      else if (!singboxInfo.trusted) issues.push(`SINGBOX_${singboxInfo.reason}`);
    }
    if (!resolvedFetcher) issues.push('FETCHER_UNCONFIGURED');
    if (runtimeManager.tunnels.size === 0) issues.push('NO_TUNNEL_REGISTERED');
    const anyUsable = requireTrustedBinaries
      ? (xrayInfo.trusted || singboxInfo.trusted)
      : (xrayInfo.available || singboxInfo.available);
    const ready = anyUsable && runtimeManager.tunnels.size > 0;
    // What vpn-runtime-startup.cjs reads: only the engines of registered tunnels are needed.
    const needed = new Set(runtimeManager.statusAll().map((t) => engineName(t.engine)));
    const missing = [];
    if (needed.has('xray') && !xrayInfo.available) missing.push('binary:xray');
    if (needed.has('singbox') && !singboxInfo.available) missing.push('binary:singbox');
    if (!resolvedFetcher) missing.push('fetcher');
    if (!needed.size) missing.push('registration');
    return {
      status: ready ? 'READY' : 'UNAVAILABLE',
      missing,
      binaries: {
        xray: xrayInfo,
        singbox: singboxInfo,
      },
      requireTrustedBinaries: Boolean(requireTrustedBinaries),
      fetcherConfigured: Boolean(resolvedFetcher),
      schedulerConfigured: Boolean(refreshScheduler),
      budgetProfile: budgetGuard.profile.name,
      budgetEnforced: Boolean(enforceBudget),
      hardwareEvidenceLabel: budgetGuard.profile.evidenceLabel,
      registeredTunnels: runtimeManager.tunnels.size,
      sharedCores: sharedCoreManager.sharedCores.size,
      issues,
    };
  }

  // Exact vpn-runtime-host.cjs seam: statusAll(), get(id), validate(cfg), verify(arg).
  const processRuntime = Object.freeze({
    statusAll: () => {
      const dedicated = runtimeManager.statusAll();
      const shared = [...sharedCoreManager.sharedCores.values()].map((c) => ({
        id: c.coreId,
        engine: c.engine,
        mode: 'shared',
        state: c.state,
        pid: c.pid,
        lastError: c.lastError,
      }));
      return [...dedicated, ...shared];
    },
    get: (id) => runtimeManager.get(id),
    validate: async (config) => {
      if (!customHooksInjected && config && SUPPORTED_ENGINES.includes(config.engine)) {
        const info = inspectEngineTrust(config.engine);
        if (!info.available) return { ok: false, configValid: false, errors: ['binary-missing'] };
        if (requireTrustedBinaries && !info.trusted) {
          return { ok: false, configValid: false, errors: [info.reason.toLowerCase()] };
        }
      }
      const res = await Promise.resolve().then(() => validator(config));
      const ok = Boolean(res && res.ok === true);
      return {
        ok,
        configValid: ok,
        errors: ok ? [] : [res && res.error ? res.error : 'config-invalid'],
      };
    },
    verify: async (arg = {}) => {
      const tunnelId = arg && typeof arg === 'object' ? arg.tunnelId : arg;
      const rt = runtimeManager.get(tunnelId);
      if (!rt) return { ok: false, trafficVerified: false, configValid: null };
      const check = await rt.checkHealth();
      return {
        ok: check.ok === true,
        trafficVerified: check.ok === true,
        configValid: true,
        latencyMs: check.latencyMs ?? null,
      };
    },
  });

  return Object.freeze({
    gateway,
    processRuntime,
    fetcher: resolvedFetcher,
    manager,
    groupManager,
    runtimeManager,
    geoRouter,
    registerTunnel,
    checkPrerequisites,
    sharedCoreManager,
    budgetGuard,
    automation,
    refreshScheduler,
    startScheduler: (pollMs) => (refreshScheduler ? refreshScheduler.start(pollMs) : false),
    stopScheduler: () => (refreshScheduler ? refreshScheduler.stop() : { ok: true, inflightCount: 0 }),
    exportSchedulerState: () => (refreshScheduler ? refreshScheduler.exportState() : null),
    restoreSchedulerState: (snap) => (refreshScheduler ? refreshScheduler.restoreState(snap) : { ok: false, error: 'SCHEDULER_UNAVAILABLE' }),
    stopAll: async () => {
      const schedRes = refreshScheduler ? refreshScheduler.stop() : { ok: true };
      const sharedRes = await sharedCoreManager.stopAll();
      return {
        ok: Boolean(schedRes.ok && sharedRes.ok),
        stopped: sharedRes.stopped,
        failed: sharedRes.failed,
        schedulerStopped: Boolean(schedRes.ok),
        sharedAndDedicatedStopped: Boolean(sharedRes.ok),
      };
    },
  });
}

module.exports = {
  SUPPORTED_ENGINES,
  resolveBinaryPath,
  binaryAvailable,
  verifyBinaryIntegrity,
  createRealVpnStack,
};
