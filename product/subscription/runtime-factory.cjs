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

  return Object.freeze({
    gateway,
    processRuntime,
    fetcher: resolvedFetcher,
    manager,
    groupManager,
    runtimeManager,
    geoRouter,
    registerTunnel,
    stopAll: () => runtimeManager.stopAll(),
  });
}

module.exports = {
  createRealVpnStack,
};
