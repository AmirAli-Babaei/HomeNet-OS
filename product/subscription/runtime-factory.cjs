// LAB_ONLY: Canonical factory wiring real MultiTunnelManager + process-adapter.cjs
// + createUnifiedVpnGateway + createSafeSubscriptionFetcher into the exact DI seams
// expected by product/gateway/vpn-runtime-host.cjs and product/gateway/core/core-host.cjs.
// Never creates a duplicate SubscriptionManager, fetcher, or persistent ledger.
'use strict';

const { VpnSubscriptionManager } = require('./manager.cjs');
const { VpnGroupManager } = require('./groups-policies.cjs');
const { MultiTunnelManager } = require('./runtime-manager.cjs');
const { IranGeoRouter } = require('./iran-router.cjs');
const { createBinaryValidator, createRealProcessSpawner, socks5PayloadCheck } = require('./process-adapter.cjs');
const { createUnifiedVpnGateway } = require('./gateway-runtime-bridge.cjs');
const { createSafeSubscriptionFetcher } = require('./safe-fetcher.cjs');
const fs = require('node:fs');
const path = require('node:path');

// A binary counts present only if executable: explicit path checked
// directly, bare name searched on PATH. Never executed here.
function binaryPresent(bin, env = process.env) {
  if (typeof bin !== 'string' || !bin.trim()) return false;
  const candidates = bin.includes('/') || bin.includes('\\')
    ? [bin]
    : String(env.PATH || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, bin));
  return candidates.some((c) => {
    try { fs.accessSync(c, fs.constants.X_OK); return fs.statSync(c).isFile(); } catch { return false; }
  });
}

/**
 * checkPrerequisites({xrayBin, singboxBin, tunnels, sources, fetcher})
 * -> {ok, status:'OK'|'UNAVAILABLE', missing:[...], binary, fetcher,
 *     registration}. Binary is required only for engines of registered
 * tunnels; fetcher only counts registered with sources or an injected
 * fetcher; registration requires at least one tunnel. Anything missing
 * is reported UNAVAILABLE, never silently treated as ready.
 */
function checkPrerequisites({
  xrayBin = process.env.XRAY_BIN || 'xray',
  singboxBin = process.env.SINGBOX_BIN || 'sing-box',
  tunnels = [],
  sources = {},
  fetcher = null,
} = {}) {
  const registered = (Array.isArray(tunnels) ? tunnels : [])
    .filter((t) => t && typeof t.id === 'string' && t.id);
  const engines = new Set(registered.map((t) => (t.engine === 'sing-box' || t.engine === 'singbox' ? 'singbox' : 'xray')));
  const binary = {
    xray: { bin: xrayBin, present: binaryPresent(xrayBin), required: engines.has('xray') },
    singbox: { bin: singboxBin, present: binaryPresent(singboxBin), required: engines.has('singbox') },
  };
  const fetcherRegistered = Boolean(fetcher)
    || (sources && typeof sources === 'object' && Object.keys(sources).length > 0);
  const missing = [];
  for (const [engine, b] of Object.entries(binary)) {
    if (b.required && !b.present) missing.push(`binary:${engine}`);
  }
  if (!fetcherRegistered) missing.push('fetcher');
  if (!registered.length) missing.push('registration');
  return {
    ok: missing.length === 0,
    status: missing.length === 0 ? 'OK' : 'UNAVAILABLE',
    missing,
    binary,
    fetcher: { registered: fetcherRegistered },
    registration: { tunnels: registered.map((t) => t.id) },
  };
}

function createRealVpnStack({
  xrayBin = process.env.XRAY_BIN || 'xray',
  singboxBin = process.env.SINGBOX_BIN || 'sing-box',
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
  selectionPolicy = {},
} = {}) {
  const manager = new VpnSubscriptionManager({ selectionPolicy });
  const groupManager = new VpnGroupManager();
  const runtimeManager = new MultiTunnelManager();
  const geoRouter = new IranGeoRouter();

  const validator = validateConfig || createBinaryValidator({ xrayBin, singboxBin });
  const spawner = spawnProcess || createRealProcessSpawner({ xrayBin, singboxBin, stopGraceMs });
  const tunnelChecks = new Map();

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

  const gateway = createUnifiedVpnGateway({
    manager,
    groupManager,
    runtimeManager,
    geoRouter,
    confirmedRamMb,
    deviceRules,
    serviceRules,
    defaultGroupId,
  });

  // Exact vpn-runtime-host.cjs seam: statusAll(), get(id), validate(cfg), verify(arg).
  const processRuntime = Object.freeze({
    statusAll: () => runtimeManager.statusAll(),
    get: (id) => runtimeManager.get(id),
    validate: async (config) => {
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

  const resolvedFetcher = fetcher
    || (Object.keys(sources || {}).length > 0 ? createSafeSubscriptionFetcher({ sources, ...fetcherOptions }) : null);

  const livePrerequisites = () => checkPrerequisites({
    xrayBin, singboxBin,
    tunnels: runtimeManager.statusAll().map((t) => ({ id: t.id, engine: t.engine })),
    sources, fetcher: resolvedFetcher,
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
    checkPrerequisites: livePrerequisites,
    prerequisites: livePrerequisites(),
    stopAll: () => runtimeManager.stopAll(),
  });
}

module.exports = {
  createRealVpnStack,
  checkPrerequisites,
  binaryPresent,
};
