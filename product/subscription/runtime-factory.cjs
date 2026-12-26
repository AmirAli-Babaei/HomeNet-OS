// LAB_ONLY: Canonical factory wiring real MultiTunnelManager + process-adapter.cjs
// + createUnifiedVpnGateway + createSafeSubscriptionFetcher into the exact DI seams
// expected by product/gateway/vpn-runtime-host.cjs and product/gateway/core/core-host.cjs.
// Never creates a duplicate SubscriptionManager, fetcher, or persistent ledger.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { VpnGroupManager } = require('./groups-policies.cjs');
const { MultiTunnelManager } = require('./runtime-manager.cjs');
const { IranGeoRouter } = require('./iran-router.cjs');
const { createBinaryValidator, createRealProcessSpawner, socks5PayloadCheck } = require('./process-adapter.cjs');
const { createUnifiedVpnGateway } = require('./gateway-runtime-bridge.cjs');
const { createSafeSubscriptionFetcher } = require('./safe-fetcher.cjs');

const SUPPORTED_ENGINES = Object.freeze(['xray', 'singbox']);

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

function binaryAvailable(bin) {
  if (typeof bin !== 'string' || !bin.trim()) return false;
  const trimmed = bin.trim();
  if (trimmed.includes('/') || trimmed.includes('\\')) return isExecutableFile(trimmed);
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const d of dirs) {
    if (isExecutableFile(path.join(d, trimmed))) return true;
  }
  return false;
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
  const customHooksInjected = Boolean(validateConfig && spawnProcess);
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
    if (typeof id !== 'string' || !id.trim()) return { ok: false, error: 'INVALID_TUNNEL_ID' };
    if (!SUPPORTED_ENGINES.includes(engine)) return { ok: false, error: 'UNSUPPORTED_ENGINE' };
    if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) return { ok: false, error: 'INVALID_PORT' };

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

  const resolvedFetcher = fetcher
    || (Object.keys(sources || {}).length > 0 ? createSafeSubscriptionFetcher({ sources, ...fetcherOptions }) : null);

  function checkPrerequisites() {
    const xrayOk = customHooksInjected || binaryAvailable(xrayBin);
    const singboxOk = customHooksInjected || binaryAvailable(singboxBin);
    const issues = [];
    if (!xrayOk && !singboxOk) issues.push('NO_VPN_BINARY_AVAILABLE');
    else {
      if (!xrayOk) issues.push('XRAY_BINARY_MISSING');
      if (!singboxOk) issues.push('SINGBOX_BINARY_MISSING');
    }
    if (!resolvedFetcher) issues.push('FETCHER_UNCONFIGURED');
    if (runtimeManager.tunnels.size === 0) issues.push('NO_TUNNEL_REGISTERED');
    const ready = (xrayOk || singboxOk) && runtimeManager.tunnels.size > 0;
    return {
      status: ready ? 'READY' : 'UNAVAILABLE',
      binaries: {
        xray: { available: xrayOk },
        singbox: { available: singboxOk },
      },
      fetcherConfigured: Boolean(resolvedFetcher),
      registeredTunnels: runtimeManager.tunnels.size,
      issues,
    };
  }

  // Exact vpn-runtime-host.cjs seam: statusAll(), get(id), validate(cfg), verify(arg).
  const processRuntime = Object.freeze({
    statusAll: () => runtimeManager.statusAll(),
    get: (id) => runtimeManager.get(id),
    validate: async (config) => {
      if (!customHooksInjected && config && SUPPORTED_ENGINES.includes(config.engine)) {
        const avail = config.engine === 'xray' ? binaryAvailable(xrayBin) : binaryAvailable(singboxBin);
        if (!avail) return { ok: false, configValid: false, errors: ['binary-missing'] };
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
    stopAll: () => runtimeManager.stopAll(),
  });
}

module.exports = {
  SUPPORTED_ENGINES,
  binaryAvailable,
  createRealVpnStack,
};
