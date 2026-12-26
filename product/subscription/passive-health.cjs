// LAB_ONLY: Passive Traffic Growth Health Monitor aligned with Amor's hn_core.py (PR #125/#128) (WP06).
// Exact invariant from Core.receiving():
//   - Measure *growth* per connection between two unanswered probes, NEVER the lifetime total.
//   - Clear the saved snapshot immediately when an active probe answers.
//   - Forgive a late/unanswered probe ONLY if at least one connection grew by >= 32 KiB (32768 B):
//     handshakes and headers from a dead upstream server are smaller than 32 KiB.
'use strict';

const MIN_BULK_GROWTH_BYTES = 32_768; // matches product/gateway/core/hn_core.py

const EXTENDED_HEALTH_STATES = Object.freeze([
  'UNKNOWN',
  'CONNECTING',
  'HEALTHY',
  'DEGRADED',
  'UNREACHABLE',
  'AUTH_FAILED',
  'CONFIG_INVALID',
  'STALE',
  'RECOVERING',
]);

class PassiveTrafficMonitor {
  constructor({ minGrowthBytes = MIN_BULK_GROWTH_BYTES } = {}) {
    this.minGrowthBytes = minGrowthBytes;
    this.snapshots = new Map(); // tunnelId -> Map<connKey, bytesReceived>
  }

  // Called when an active probe succeeds: clears baseline so next outage starts fresh.
  recordActiveSuccess(tunnelId) {
    this.snapshots.delete(tunnelId);
  }

  // Called when an active probe timed out / missed: returns true ONLY if at least one
  // connection grew by >= 32 KiB since the previous unanswered probe.
  checkBulkGrowth(tunnelId, connBytesEntries) {
    const now = new Map();
    if (connBytesEntries instanceof Map) {
      for (const [k, v] of connBytesEntries.entries()) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) now.set(String(k), v);
      }
    } else if (connBytesEntries && typeof connBytesEntries === 'object') {
      for (const [k, v] of Object.entries(connBytesEntries)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) now.set(k, v);
      }
    }
    const before = this.snapshots.get(tunnelId);
    this.snapshots.set(tunnelId, now);
    if (!before) return false;
    for (const [connKey, bytes] of now.entries()) {
      const prev = before.get(connKey) ?? 0;
      if (bytes - prev >= this.minGrowthBytes) return true;
    }
    return false;
  }

  reset(tunnelId) {
    this.snapshots.delete(tunnelId);
  }
}

function classifyExtendedState({ errorCategory = null, baseState = 'UNKNOWN', connecting = false, recovering = false } = {}) {
  if (connecting) return 'CONNECTING';
  if (errorCategory === 'config-invalid') return 'CONFIG_INVALID';
  if (errorCategory === 'auth-failed' || errorCategory === 'tls-failed') return 'AUTH_FAILED';
  if (recovering) return 'RECOVERING';
  return EXTENDED_HEALTH_STATES.includes(baseState) ? baseState : 'UNKNOWN';
}

module.exports = {
  MIN_BULK_GROWTH_BYTES,
  EXTENDED_HEALTH_STATES,
  PassiveTrafficMonitor,
  classifyExtendedState,
};
