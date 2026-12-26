// LAB_ONLY: P4 — Complete Runtime Integration Bridge unifying muse-contract.cjs,
// VpnSubscriptionManager, MultiTunnelManager, VpnGroupManager, IranGeoRouter,
// and existing product/quota/ledger.cjs (without editing Muse/Amor/Codex files!).
'use strict';

const { createVpnIntegrationAdapter } = require('./muse-contract.cjs');
const { getModemProfile } = require('./proxy-protocols.cjs');
const { resolveTrafficPolicy } = require('./groups-policies.cjs');
const {
  detectPolicyConflicts,
  evaluateEffectivePolicy,
  compilePolicyRouting,
} = require('./policy-compiler.cjs');
const { createLedger, recordSample, summarizeDevice } = require('../quota/ledger.cjs');

const BRIDGE_CONTRACT_VERSION = '1.1.0';

const BRIDGE_NATIVE_RBAC = Object.freeze({
  startTunnel: 'admin',
  stopTunnel: 'admin',
  restartTunnel: 'admin',
  safeConfigUpdate: 'admin',
  rollbackTunnel: 'admin',
  recordTraffic: 'admin',
  getTrafficAccounting: 'viewer',
  evaluatePolicy: 'viewer',
  getPolicyConflicts: 'viewer',
  compilePolicy: 'viewer',
  getGroupStatus: 'viewer',
  getRuntimeTelemetry: 'viewer',
});

const ACCOUNTING_CONTRACT = Object.freeze({
  persistence: 'in_memory',
  authoritative: false,
  note: 'In-memory lab ledger only; Backend persistence is owned by Muse (HN-N3).',
});

function bridgeOk(op, data) {
  return { ok: true, contractVersion: BRIDGE_CONTRACT_VERSION, op, code: 'OK', data };
}

function bridgeFail(op, code, detail = null) {
  return { ok: false, contractVersion: BRIDGE_CONTRACT_VERSION, op, code, error: detail || code };
}

// Auto-select modem resource envelope based ONLY on confirmed RAM (defaults conservatively to minimal!).
function selectModemProfileByRam(confirmedRamMb) {
  if (!Number.isFinite(confirmedRamMb) || confirmedRamMb < 256) return getModemProfile('minimal');
  if (confirmedRamMb < 512) return getModemProfile('balanced');
  return getModemProfile('performance');
}

function createUnifiedVpnGateway({
  manager,
  groupManager,
  runtimeManager,
  geoRouter = null,
  confirmedRamMb = null,
  deviceRules = [],
  serviceRules = [],
  defaultGroupId = null,
  sharedCoreManager = null,
  budgetGuard = null,
  refreshScheduler = null,
} = {}) {
  const baseAdapter = createVpnIntegrationAdapter({ manager, groupManager, runtimeManager });
  const resourceProfile = selectModemProfileByRam(confirmedRamMb);
  const rbac = Object.freeze({ ...baseAdapter.rbac, ...BRIDGE_NATIVE_RBAC });
  let ledger = createLedger(0, 210); // Tehran +03:30

  function authorizeNative(op, role) {
    const needed = BRIDGE_NATIVE_RBAC[op];
    if (role !== 'admin' && role !== 'viewer') return bridgeFail(op, 'AUTH_REQUIRED');
    if (needed === 'admin' && role !== 'admin') return bridgeFail(op, 'ADMIN_REQUIRED');
    return null;
  }

  return Object.freeze({
    contractVersion: BRIDGE_CONTRACT_VERSION,
    baseContractVersion: baseAdapter.contractVersion,
    rbac,
    accounting: ACCOUNTING_CONTRACT,
    resourceProfile,

    async dispatch(op, input = {}, ctx = {}) {
      const safeCtx = ctx && typeof ctx === 'object' ? ctx : {};
      const role = Object.prototype.hasOwnProperty.call(safeCtx, 'role') ? safeCtx.role : 'viewer';
      const nowMs = Number.isFinite(safeCtx.nowMs) ? safeCtx.nowMs : Date.now();
      const safeInput = input && typeof input === 'object' ? input : {};

      if (!Object.prototype.hasOwnProperty.call(BRIDGE_NATIVE_RBAC, op)) {
        return baseAdapter.dispatch(op, safeInput, { role, nowMs });
      }

      const denied = authorizeNative(op, role);
      if (denied) return denied;

      try {
        if (op === 'startTunnel') {
          const rt = runtimeManager.get(safeInput.tunnelId);
          if (!rt) return bridgeFail(op, 'UNKNOWN_TUNNEL');
          const res = await rt.start(safeInput.config);
          return res.ok ? bridgeOk(op, rt.status()) : { ...bridgeFail(op, res.error), data: rt.status() };
        }
        if (op === 'stopTunnel') {
          const rt = runtimeManager.get(safeInput.tunnelId);
          if (!rt) return bridgeFail(op, 'UNKNOWN_TUNNEL');
          await rt.stop();
          return bridgeOk(op, rt.status());
        }
        if (op === 'restartTunnel') {
          const rt = runtimeManager.get(safeInput.tunnelId);
          if (!rt) return bridgeFail(op, 'UNKNOWN_TUNNEL');
          const res = await rt.restart(safeInput.config || null);
          return res.ok ? bridgeOk(op, rt.status()) : { ...bridgeFail(op, res.error), data: rt.status() };
        }
        if (op === 'recordTraffic') {
          const out = recordSample(ledger, safeInput.deviceId, safeInput.counters, {
            nowMs, reboot: safeInput.reboot === true, countInitial: false,
            bootId: typeof safeInput.bootId === 'string' ? safeInput.bootId : undefined,
            sampleId: typeof safeInput.sampleId === 'string' ? safeInput.sampleId : undefined,
          });
          ledger = out.ledger;
          return bridgeOk(op, { ...summarizeDevice(ledger, safeInput.deviceId),
            delta: out.delta, duplicate: out.duplicate === true,
            resetDetected: out.resetDetected === true,
            persistence: 'in_memory', authoritative: false, resetsOnRestart: true });
        }
        if (op === 'getTrafficAccounting') {
          return bridgeOk(op, { ...summarizeDevice(ledger, safeInput.deviceId), persistence: 'in_memory', authoritative: false });
        }
        if (op === 'evaluatePolicy') {
          const evaluated = manager.getEvaluatedCandidates({ nowMs });
          const byId = new Map(evaluated.map((c) => [c.profile.profileId, c]));
          const decision = evaluateEffectivePolicy({
            deviceId: safeInput.deviceId,
            deviceGroupId: safeInput.deviceGroupId,
            isGuest: safeInput.isGuest === true,
            isUnknown: safeInput.isUnknown === true,
            service: safeInput.service || 'general',
            domain: safeInput.domain || null,
            ip: safeInput.ip || null,
            geoRouter,
            deviceRules,
            serviceRules,
            groupManager,
            candidatesById: byId,
            defaultGroupId,
            killSwitch: safeInput.killSwitch !== false,
            blockUdp443: safeInput.blockUdp443 === true,
            blockIpv6Leak: safeInput.blockIpv6Leak !== false,
            failPolicy: safeInput.failPolicy === 'fail_open' ? 'fail_open' : 'fail_closed',
          });
          return bridgeOk(op, decision);
        }
        if (op === 'getPolicyConflicts') {
          const knownGroupIds = groupManager ? new Set(groupManager.groups.keys()) : new Set();
          return bridgeOk(op, detectPolicyConflicts({ deviceRules, serviceRules, geoRouter, knownGroupIds }));
        }
        if (op === 'getGroupStatus') {
          const groups = groupManager ? groupManager.listGroups() : [];
          return bridgeOk(op, groups.map((g) => ({
            ...g,
            countryVerified: false,
            fallbackState: g.manualOverrideId ? 'manual_override' : (g.activeProfileId ? 'active' : 'unavailable'),
          })));
        }
        if (op === 'compilePolicy') {
          const evaluated = manager.getEvaluatedCandidates({ nowMs });
          const byId = new Map(evaluated.map((c) => [c.profile.profileId, c]));
          const eff = evaluateEffectivePolicy({
            deviceId: safeInput.deviceId,
            deviceGroupId: safeInput.deviceGroupId,
            isGuest: safeInput.isGuest === true,
            isUnknown: safeInput.isUnknown === true,
            service: safeInput.service || 'general',
            domain: safeInput.domain || null,
            ip: safeInput.ip || null,
            geoRouter,
            deviceRules,
            serviceRules,
            groupManager,
            candidatesById: byId,
            defaultGroupId,
            killSwitch: safeInput.killSwitch !== false,
            blockUdp443: safeInput.blockUdp443 === true,
            blockIpv6Leak: safeInput.blockIpv6Leak !== false,
            failPolicy: safeInput.failPolicy === 'fail_open' ? 'fail_open' : 'fail_closed',
          });
          const compiled = compilePolicyRouting(eff, {
            engine: safeInput.engine || 'xray',
            geoRouter,
          });
          return compiled.ok ? bridgeOk(op, compiled) : bridgeFail(op, compiled.error);
        }
        if (op === 'getRuntimeTelemetry') {
          const runtime = sharedCoreManager
            ? sharedCoreManager.telemetry()
            : {
              activeCores: runtimeManager ? runtimeManager.statusAll().filter((t) => t.pid !== null).length : 0,
              activeOutbounds: runtimeManager ? runtimeManager.statusAll().filter((t) => t.pid !== null).length : 0,
              architecture: 'dedicated',
              budget: budgetGuard ? budgetGuard.snapshot({
                pids: runtimeManager ? runtimeManager.statusAll().map((t) => t.pid).filter(Boolean) : [],
                activeProcesses: runtimeManager ? runtimeManager.statusAll().filter((t) => t.pid !== null).length : 0,
                activeOutbounds: runtimeManager ? runtimeManager.statusAll().filter((t) => t.pid !== null).length : 0,
              }) : null,
              outbounds: runtimeManager ? runtimeManager.statusAll().map((t) => ({
                tag: t.id, engine: t.engine, mode: 'dedicated', active: t.pid !== null, healthState: t.state, blastRadius: 1,
              })) : [],
              policyStatus: null,
              lastError: null,
            };
          const refresh = refreshScheduler ? refreshScheduler.status() : null;
          return bridgeOk(op, { runtime, refresh });
        }
        if (op === 'safeConfigUpdate') {
          const rt = runtimeManager.get(safeInput.tunnelId);
          if (!rt) return bridgeFail(op, 'UNKNOWN_TUNNEL');
          const res = await rt.start(safeInput.config);
          const payload = { keptRunning: res.keptRunning, rolledBack: res.rolledBack, status: rt.status() };
          return res.ok ? bridgeOk(op, payload) : { ...bridgeFail(op, res.error), data: payload };
        }
        if (op === 'rollbackTunnel') {
          const rt = runtimeManager.get(safeInput.tunnelId);
          if (!rt) return bridgeFail(op, 'UNKNOWN_TUNNEL');
          const res = await rt.recover();
          return res.ok ? bridgeOk(op, rt.status()) : { ...bridgeFail(op, res.error), data: rt.status() };
        }
      } catch (err) {
        return bridgeFail(op, (err && err.message) || 'INTERNAL_ERROR');
      }
      return bridgeFail(op, 'UNKNOWN_OPERATION');
    },
  });
}

module.exports = {
  BRIDGE_CONTRACT_VERSION,
  BRIDGE_NATIVE_RBAC,
  ACCOUNTING_CONTRACT,
  selectModemProfileByRam,
  createUnifiedVpnGateway,
};
