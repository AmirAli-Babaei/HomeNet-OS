// LAB_ONLY: P4 — Complete Runtime Integration Bridge unifying muse-contract.cjs,
// VpnSubscriptionManager, MultiTunnelManager, VpnGroupManager, IranGeoRouter,
// and existing product/quota/ledger.cjs (without editing Muse/Amor/Codex files!).
'use strict';

const { createVpnIntegrationAdapter } = require('./muse-contract.cjs');
const { getModemProfile } = require('./proxy-protocols.cjs');
const { resolveTrafficPolicy } = require('./groups-policies.cjs');
const { createLedger, recordSample, summarizeDevice } = require('../quota/ledger.cjs');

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
} = {}) {
  const baseAdapter = createVpnIntegrationAdapter({ manager, groupManager, runtimeManager });
  const resourceProfile = selectModemProfileByRam(confirmedRamMb);
  let ledger = createLedger(0, 210); // Tehran +03:30

  function requireAdmin(role) {
    return role === 'admin' ? null : { ok: false, code: 'ADMIN_REQUIRED', error: 'ADMIN_REQUIRED' };
  }

  return Object.freeze({
    contractVersion: '1.1.0',
    resourceProfile,

    async dispatch(op, input = {}, ctx = { role: 'viewer', nowMs: Date.now() }) {
      const role = ctx.role || 'viewer';
      const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();

      if (op === 'startTunnel') {
        const denied = requireAdmin(role); if (denied) return denied;
        const rt = runtimeManager.get(input.tunnelId);
        if (!rt) return { ok: false, code: 'UNKNOWN_TUNNEL', error: 'UNKNOWN_TUNNEL' };
        const res = await rt.start(input.config);
        return { ok: res.ok, code: res.ok ? 'OK' : res.error, data: rt.status(), ...(res.ok ? {} : { error: res.error }) };
      }
      if (op === 'stopTunnel') {
        const denied = requireAdmin(role); if (denied) return denied;
        const rt = runtimeManager.get(input.tunnelId);
        if (!rt) return { ok: false, code: 'UNKNOWN_TUNNEL', error: 'UNKNOWN_TUNNEL' };
        await rt.stop();
        return { ok: true, code: 'OK', data: rt.status() };
      }
      if (op === 'restartTunnel') {
        const denied = requireAdmin(role); if (denied) return denied;
        const rt = runtimeManager.get(input.tunnelId);
        if (!rt) return { ok: false, code: 'UNKNOWN_TUNNEL', error: 'UNKNOWN_TUNNEL' };
        const res = await rt.restart(input.config || null);
        return { ok: res.ok, code: res.ok ? 'OK' : res.error, data: rt.status(), ...(res.ok ? {} : { error: res.error }) };
      }
      if (op === 'recordTraffic') {
        const denied = requireAdmin(role); if (denied) return denied;
        const out = recordSample(ledger, input.deviceId, input.counters, { nowMs, reboot: input.reboot === true });
        ledger = out.ledger;
        return { ok: true, code: 'OK', data: summarizeDevice(ledger, input.deviceId) };
      }
      if (op === 'getTrafficAccounting') {
        return { ok: true, code: 'OK', data: summarizeDevice(ledger, input.deviceId) };
      }
      if (op === 'evaluatePolicy') {
        const byId = new Map(manager._candidates(nowMs).map((c) => [c.profile.profileId, c]));
        const domainCheck = geoRouter && input.domain ? geoRouter.matchDomain(input.domain) : null;
        if (domainCheck && domainCheck.action === 'direct') {
          return { ok: true, code: 'OK', data: { action: 'direct', reason: `geo:${domainCheck.reason}`, profileId: null } };
        }
        if (domainCheck && domainCheck.action === 'block') {
          return { ok: true, code: 'OK', data: { action: 'block', reason: `geo:${domainCheck.reason}`, profileId: null } };
        }
        const decision = resolveTrafficPolicy({
          deviceId: input.deviceId,
          deviceGroupId: input.deviceGroupId,
          isGuest: input.isGuest === true,
          isUnknown: input.isUnknown === true,
          service: input.service || 'general',
          deviceRules,
          serviceRules,
          groupManager,
          candidatesById: byId,
          defaultGroupId,
        });
        return { ok: true, code: 'OK', data: decision };
      }
      if (op === 'safeConfigUpdate') {
        const denied = requireAdmin(role); if (denied) return denied;
        const rt = runtimeManager.get(input.tunnelId);
        if (!rt) return { ok: false, code: 'UNKNOWN_TUNNEL', error: 'UNKNOWN_TUNNEL' };
        const res = await rt.start(input.config);
        return { ok: res.ok, code: res.ok ? 'OK' : res.error, data: { keptRunning: res.keptRunning, rolledBack: res.rolledBack, status: rt.status() } };
      }
      if (op === 'rollbackTunnel') {
        const denied = requireAdmin(role); if (denied) return denied;
        const rt = runtimeManager.get(input.tunnelId);
        if (!rt) return { ok: false, code: 'UNKNOWN_TUNNEL', error: 'UNKNOWN_TUNNEL' };
        const res = await rt.recover();
        return { ok: res.ok, code: res.ok ? 'OK' : res.error, data: rt.status() };
      }

      return baseAdapter.dispatch(op, input, { role, nowMs });
    },
  });
}

module.exports = {
  selectModemProfileByRam,
  createUnifiedVpnGateway,
};
