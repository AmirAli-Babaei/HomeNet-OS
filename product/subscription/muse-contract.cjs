// LAB_ONLY: Stable, secret-free Integration Contract Adapter for Muse AI's Backend & Dashboard (Phase 13).
// Defines explicit RBAC ('viewer' vs 'admin'), response envelopes, error codes, and all 15 operations
// without editing any files owned by Muse AI.
'use strict';

const CONTRACT_VERSION = '1.0.0';

const OPERATION_RBAC = Object.freeze({
  listSubscriptions: 'viewer',
  addSubscription: 'admin',
  refreshSubscription: 'admin',
  removeSubscription: 'admin',
  listProfiles: 'viewer',
  listVpnGroups: 'viewer',
  getProfileHealth: 'viewer',
  getActiveSelection: 'viewer',
  getSelectionReason: 'viewer',
  getRuntimeStatus: 'viewer',
  selectProfile: 'admin',
  setAutomaticPolicy: 'admin',
  setManualOverride: 'admin',
  listAvailableCandidates: 'viewer',
  getDiagnostics: 'viewer',
});

function ok(op, data) {
  return { ok: true, contractVersion: CONTRACT_VERSION, op, code: 'OK', data };
}

function fail(op, code, detail = null) {
  return { ok: false, contractVersion: CONTRACT_VERSION, op, code, error: detail || code };
}

function createVpnIntegrationAdapter({ manager, groupManager = null, runtimeManager = null } = {}) {
  if (!manager) throw new TypeError('manager is required');

  function authorize(op, role) {
    const needed = OPERATION_RBAC[op];
    if (!needed) return fail(op, 'UNKNOWN_OPERATION');
    if (role !== 'admin' && role !== 'viewer') return fail(op, 'AUTH_REQUIRED');
    if (needed === 'admin' && role !== 'admin') return fail(op, 'ADMIN_REQUIRED');
    return null;
  }

  return Object.freeze({
    contractVersion: CONTRACT_VERSION,
    rbac: OPERATION_RBAC,

    async dispatch(op, input = {}, ctx = {}) {
      const safeCtx = ctx && typeof ctx === 'object' ? ctx : {};
      const role = Object.prototype.hasOwnProperty.call(safeCtx, 'role') ? safeCtx.role : 'viewer';
      const nowMs = Number.isFinite(safeCtx.nowMs) ? safeCtx.nowMs : Date.now();
      const denied = authorize(op, role);
      if (denied) return denied;

      try {
        switch (op) {
          case 'listSubscriptions':
            return ok(op, manager.getRefreshStatus().sources);
          case 'addSubscription': {
            const res = manager.importSubscription(input.sourceId, input.text, { headers: input.headers || null, url: input.url || null, nowMs });
            return res.ok ? ok(op, res) : fail(op, res.error || res.reason || 'IMPORT_FAILED');
          }
          case 'refreshSubscription': {
            if (typeof input.fetchFn !== 'function') return fail(op, 'FETCHER_REQUIRED');
            const res = await manager.refreshSubscription(input.sourceId, input.fetchFn, { nowMs });
            return res.ok ? ok(op, res) : fail(op, res.error || res.reason || 'REFRESH_FAILED');
          }
          case 'removeSubscription': {
            const removed = manager.lifecycle.removeSource(input.sourceId);
            return removed ? ok(op, { sourceId: input.sourceId, removed: true }) : fail(op, 'UNKNOWN_SOURCE');
          }
          case 'listProfiles':
            return ok(op, manager.listProfiles({ group: input.group, country: input.country, onlyEnabled: input.onlyEnabled, nowMs }));
          case 'listVpnGroups':
            return ok(op, groupManager ? groupManager.listGroups() : []);
          case 'getProfileHealth':
            return ok(op, input.profileId ? (manager.health.get(input.profileId) || null) : manager.getHealthSummary(nowMs));
          case 'getActiveSelection':
            return ok(op, manager.getCurrentSelection());
          case 'getSelectionReason': {
            const cur = manager.getCurrentSelection();
            return ok(op, cur ? { profileId: cur.profileId, reason: cur.reason, scoreBreakdown: cur.scoreBreakdown } : null);
          }
          case 'getRuntimeStatus':
            return ok(op, runtimeManager ? runtimeManager.statusAll() : []);
          case 'selectProfile': {
            const res = manager.selectNow({ nowMs, scoringProfile: input.scoringProfile || 'default', prefer: input.prefer || 'singbox' });
            return ok(op, res.selection);
          }
          case 'setAutomaticPolicy':
            return ok(op, manager.setSelectionPolicy(input.policy || {}));
          case 'setManualOverride':
            return ok(op, manager.setManualOverride(input.profileId || null, { nowMs }));
          case 'listAvailableCandidates':
            return ok(op, manager.getAvailableCandidates({ nowMs }));
          case 'getDiagnostics':
            return ok(op, {
              explainability: manager.getExplainability(),
              validationErrors: manager.getValidationErrors(),
              runtimeCount: runtimeManager ? runtimeManager.tunnels.size : 0,
              groupCount: groupManager ? groupManager.groups.size : 0,
            });
          default:
            return fail(op, 'UNKNOWN_OPERATION');
        }
      } catch (err) {
        return fail(op, err.message || 'INTERNAL_ERROR');
      }
    },
  });
}

module.exports = {
  CONTRACT_VERSION,
  OPERATION_RBAC,
  createVpnIntegrationAdapter,
};
