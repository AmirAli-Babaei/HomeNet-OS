// LAB_ONLY: consume the Codex MPTCP observer contract
// (product/gateway/core/hn_mptcp_observer.py: observe_socket) for bonding
// display. The observer proves at most that one socket has subflows whose
// local addresses resolve to WAN ids; it explicitly does NOT prove payload
// travelled on each path (reason NO_PER_PATH_PAYLOAD_PROOF). Display status
// therefore stays UNVERIFIED and verifiedTrueBonding stays false until a
// per-path payload observer exists -- even if a payload claims VERIFIED.
// Raw addresses, ports, cookies, fds and exception text never pass through:
// only validated WAN ids, counts, booleans and a reason code survive.
'use strict';

const { validateBondingStatus, createUnknownBondingStatus } = require('./bonding-contract.cjs');

const WAN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const IP_LIKE = /^(\d{1,3}\.){3}\d{1,3}$|:/; // an IP is not a WAN label
const REASONS = new Set([
  'SOCKET_UNAVAILABLE', 'INVALID_PROTOCOL_STATE', 'TCP_FALLBACK',
  'SOCKET_CHANGED', 'WAN_MAPPING_UNAVAILABLE',
  'NO_PER_PATH_PAYLOAD_PROOF', 'SUBFLOW_EVIDENCE_UNAVAILABLE',
  'OBSERVER_UNAVAILABLE', 'OBSERVER_INVALID',
]);
const MAX_PATHS = 32;

function sanitizeObserver(raw) {
  const base = {
    status: 'UNVERIFIED', // fail closed: no payload proof mechanism exists yet
    mptcp: null, subflowCount: null, paths: [],
    reason: 'OBSERVER_UNAVAILABLE', payloadProven: false,
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const reason = typeof raw.reason === 'string' && REASONS.has(raw.reason)
    ? raw.reason : 'OBSERVER_INVALID';
  const paths = [];
  if (Array.isArray(raw.paths)) {
    for (const p of raw.paths.slice(0, MAX_PATHS)) {
      const wanId = p && typeof p === 'object' ? p.wanId : null;
      if (typeof wanId === 'string' && WAN_ID.test(wanId) && !IP_LIKE.test(wanId)) {
        paths.push({ wanId });
      }
    }
  }
  return {
    status: 'UNVERIFIED',
    mptcp: typeof raw.mptcp === 'boolean' ? raw.mptcp : null,
    subflowCount: Number.isInteger(raw.subflowCount) && raw.subflowCount >= 0
      ? Math.min(raw.subflowCount, MAX_PATHS) : null,
    paths,
    reason,
    payloadProven: false,
  };
}

/**
 * bondingDisplay({ engineStatus, observer }) -> bonding-contract value plus
 * `observer` (sanitized) and `display: { label:'UNVERIFIED', ... }`.
 * An observer with >=2 distinct WAN paths still does not verify bonding:
 * subflow existence is not per-path payload evidence.
 */
function bondingDisplay(input = {}) {
  const observer = sanitizeObserver(input.observer ?? null);
  const validated = input.engineStatus == null
    ? { ok: true, errors: [], warnings: [], value: createUnknownBondingStatus() }
    : validateBondingStatus(input.engineStatus);
  const value = { ...validated.value };
  // Observer facts may fill unknowns, never upgrade a claim.
  if (value.mptcp.capable === 'UNKNOWN' && observer.mptcp !== null) {
    value.mptcp = { ...value.mptcp, capable: observer.mptcp };
  }
  if (value.subflows === null && observer.subflowCount !== null) {
    value.subflows = observer.subflowCount;
  }
  if (value.members.length === 0 && observer.paths.length) {
    value.members = [...new Set(observer.paths.map((p) => p.wanId))]
      .map((id) => ({ id, wanId: id, health: 'UNKNOWN', active: false, subflows: null, throughputDownBps: null, throughputUpBps: null }));
  }
  value.verifiedTrueBonding = false;
  if (value.classification === 'true-bonding') value.classification = 'unverified-bonding-claim';
  const distinctWans = new Set(observer.paths.map((p) => p.wanId)).size;
  return {
    ...value,
    observer,
    display: {
      label: 'UNVERIFIED',
      verifiedTrueBonding: false,
      distinctObservedWans: distinctWans,
      reason: observer.reason,
      noteFa: 'ترکیب واقعی خط‌ها تأیید نشده است (UNVERIFIED)؛ مشاهدهٔ زیرجریان‌ها عبور داده از هر خط را ثابت نمی‌کند.',
    },
    warnings: validated.warnings,
  };
}

module.exports = { sanitizeObserver, bondingDisplay, OBSERVER_REASONS: [...REASONS] };
