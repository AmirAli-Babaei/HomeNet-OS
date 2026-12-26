// LAB_ONLY: VPN Runtime Manager & Multi-Tunnel Engine (Phases 4 & 5).
// Manages tunnel lifecycle (STOPPED -> STARTING -> CONNECTING -> CONNECTED -> DEGRADED ->
// FAILED -> RECONNECTING -> STOPPING -> UNKNOWN) using an injectable process adapter.
// Safety guarantees:
//   - Invalid config never stops a healthy running tunnel (LKG + rollback).
//   - Crash loops are bounded by exponential backoff & maxRestartCount.
//   - CONNECTED requires an actual passing connectivity check, never just PID alive.
//   - Cleanup kills only handles owned by that tunnel instance.
//   - MultiTunnelManager prevents port & identifier collisions across simultaneous tunnels.
'use strict';

const RUNTIME_STATES = Object.freeze({
  STOPPED: 'STOPPED',
  STARTING: 'STARTING',
  CONNECTING: 'CONNECTING',
  CONNECTED: 'CONNECTED',
  DEGRADED: 'DEGRADED',
  FAILED: 'FAILED',
  RECONNECTING: 'RECONNECTING',
  STOPPING: 'STOPPING',
  UNKNOWN: 'UNKNOWN',
});

const DEFAULT_RUNTIME_POLICY = Object.freeze({
  startupTimeoutMs: 10_000,
  baseBackoffMs: 1_000,
  maxBackoffMs: 60_000,
  maxRestartsInWindow: 5,
  restartWindowMs: 5 * 60_000,
  stopGraceMs: 3_000,
});

function classifyRuntimeError(err) {
  const raw = String((err && (err.code || err.message)) || 'unknown').toLowerCase();
  if (raw.includes('timeout')) return 'startup-timeout';
  if (raw.includes('config') || raw.includes('invalid') || raw.includes('schema')) return 'config-invalid';
  if (raw.includes('eaddrinuse') || raw.includes('port')) return 'port-collision';
  if (raw.includes('enoent') || raw.includes('missing')) return 'binary-missing';
  if (raw.includes('eacces') || raw.includes('eperm')) return 'permission-denied';
  if (raw.includes('crash') || raw.includes('exit') || raw.includes('signal')) return 'process-crash';
  if (raw.includes('connect') || raw.includes('probe') || raw.includes('handshake')) return 'connectivity-failed';
  return 'runtime-error';
}

class TunnelRuntime {
  constructor({
    id,
    engine = 'xray',
    localPort,
    routingId,
    validateConfig,
    spawnProcess,
    checkConnectivity,
    resourceLimits = {},
    policy = {},
    clock = () => Date.now(),
  } = {}) {
    if (!id || typeof id !== 'string') throw new Error('INVALID_TUNNEL_ID');
    if (typeof validateConfig !== 'function') throw new TypeError('validateConfig must be a function');
    if (typeof spawnProcess !== 'function') throw new TypeError('spawnProcess must be a function');
    if (typeof checkConnectivity !== 'function') throw new TypeError('checkConnectivity must be a function');

    this.id = id;
    this.engine = engine;
    this.localPort = localPort ?? null;
    this.routingId = routingId ?? id;
    this.resourceLimits = { maxMemoryMb: resourceLimits.maxMemoryMb ?? 128, maxFds: resourceLimits.maxFds ?? 1024 };
    this.policy = { ...DEFAULT_RUNTIME_POLICY, ...policy };
    this.validateConfig = validateConfig;
    this.spawnProcess = spawnProcess;
    this.checkConnectivity = checkConnectivity;
    this.clock = clock;

    this.state = RUNTIME_STATES.STOPPED;
    this.pid = null;
    this.proc = null;
    this.activeConfig = null;
    this.lastKnownGoodConfig = null;
    this.lastError = null;
    this.lastConnectedAtMs = null;
    this.restartTimestamps = [];
    this.consecutiveFailures = 0;
    this.events = [];
  }

  _event(event, detail = '') {
    this.events.push({ atMs: this.clock(), state: this.state, event, detail });
    if (this.events.length > 50) this.events.shift();
  }

  _canRestart(nowMs) {
    this.restartTimestamps = this.restartTimestamps.filter((t) => nowMs - t <= this.policy.restartWindowMs);
    return this.restartTimestamps.length < this.policy.maxRestartsInWindow;
  }

  nextBackoffMs() {
    const exp = Math.max(0, Math.min(8, this.consecutiveFailures));
    return Math.min(this.policy.maxBackoffMs, this.policy.baseBackoffMs * (2 ** exp));
  }

  async start(config) {
    const validation = await Promise.resolve().then(() => this.validateConfig(config));
    if (!validation || validation.ok !== true) {
      const errCode = (validation && validation.error) || 'config-invalid';
      this.lastError = errCode;
      // CRITICAL: Invalid new config must NEVER stop a healthy running tunnel!
      this._event('VALIDATION_FAILED_KEPT_STATE', errCode);
      return { ok: false, error: errCode, keptRunning: this.state === RUNTIME_STATES.CONNECTED || this.state === RUNTIME_STATES.DEGRADED };
    }

    const prevConfig = this.activeConfig;
    const prevProc = this.proc;
    const prevState = this.state;

    this.state = RUNTIME_STATES.STARTING;
    this._event('STARTING', this.engine);

    let handle;
    try {
      handle = await Promise.resolve().then(() => this.spawnProcess(config, {
        id: this.id,
        engine: this.engine,
        localPort: this.localPort,
        routingId: this.routingId,
        resourceLimits: this.resourceLimits,
        onExit: (code, signal) => this._handleUnexpectedExit(handle, code, signal),
      }));
      if (!handle || typeof handle.stop !== 'function') {
        throw new Error('INVALID_PROCESS_HANDLE');
      }
    } catch (err) {
      this.lastError = classifyRuntimeError(err);
      this.consecutiveFailures += 1;
      this.state = prevProc && (prevState === RUNTIME_STATES.CONNECTED || prevState === RUNTIME_STATES.DEGRADED)
        ? prevState
        : RUNTIME_STATES.FAILED;
      this._event('SPAWN_FAILED', this.lastError);
      return { ok: false, error: this.lastError, state: this.state };
    }

    this.state = RUNTIME_STATES.CONNECTING;
    let probeOk = false;
    let startupTimer = null;
    try {
      const check = await Promise.race([
        Promise.resolve().then(() => this.checkConnectivity(handle, config)),
        new Promise((_, reject) => {
          startupTimer = setTimeout(() => reject(new Error('startup-timeout')), this.policy.startupTimeoutMs);
        }),
      ]);
      probeOk = Boolean(check && check.ok === true);
    } catch (err) {
      this.lastError = classifyRuntimeError(err);
      probeOk = false;
    } finally {
      if (startupTimer !== null) clearTimeout(startupTimer);
    }

    if (!probeOk) {
      // Clean up ONLY the failed candidate handle; rollback to LKG if a prior tunnel existed.
      try { await Promise.resolve().then(() => handle.stop()); } catch {}
      this.consecutiveFailures += 1;
      this.lastError = this.lastError || 'connectivity-failed';
      if (prevProc && prevConfig) {
        this.proc = prevProc;
        this.pid = prevProc.pid ?? null;
        this.activeConfig = prevConfig;
        // Preserve prior state honestly; never promote DEGRADED to CONNECTED on rollback.
        this.state = prevState === RUNTIME_STATES.DEGRADED ? RUNTIME_STATES.DEGRADED : RUNTIME_STATES.CONNECTED;
        this._event('ROLLBACK_TO_LKG', this.lastError);
        return { ok: false, error: this.lastError, rolledBack: true, state: this.state };
      }
      this.proc = null;
      this.pid = null;
      this.state = RUNTIME_STATES.FAILED;
      this._event('CONNECT_FAILED', this.lastError);
      return { ok: false, error: this.lastError, state: this.state };
    }

    // Stop previous owned handle only AFTER the new tunnel has passed connectivity verification.
    if (prevProc && prevProc !== handle) {
      try { await Promise.resolve().then(() => prevProc.stop()); } catch {}
    }

    this.proc = handle;
    this.pid = handle.pid ?? null;
    this.activeConfig = config;
    this.lastKnownGoodConfig = config;
    this.consecutiveFailures = 0;
    this.lastError = null;
    this.lastConnectedAtMs = this.clock();
    this.state = RUNTIME_STATES.CONNECTED;
    this._event('CONNECTED', `pid:${this.pid ?? 'na'}`);
    return { ok: true, state: this.state, pid: this.pid };
  }

  _handleUnexpectedExit(handle, code, signal) {
    // Ignore exits from old replaced handles or intentional stops.
    if (handle !== this.proc || this.state === RUNTIME_STATES.STOPPING || this.state === RUNTIME_STATES.STOPPED) return;
    this.proc = null;
    this.pid = null;
    this.consecutiveFailures += 1;
    this.lastError = 'process-crash';
    this.state = RUNTIME_STATES.FAILED;
    this._event('CRASHED', `code:${code ?? 'na'} sig:${signal ?? 'na'}`);
  }

  async checkHealth() {
    if (!this.proc) {
      if (this.state === RUNTIME_STATES.CONNECTED || this.state === RUNTIME_STATES.DEGRADED) {
        this.state = RUNTIME_STATES.FAILED;
        this._event('PROCESS_MISSING');
      }
      return { ok: false, state: this.state };
    }
    try {
      const res = await Promise.resolve().then(() => this.checkConnectivity(this.proc, this.activeConfig));
      if (res && res.ok === true) {
        this.state = res.degraded ? RUNTIME_STATES.DEGRADED : RUNTIME_STATES.CONNECTED;
        if (!res.degraded) this.lastConnectedAtMs = this.clock();
        return { ok: true, state: this.state, latencyMs: res.latencyMs ?? null };
      }
    } catch (err) {
      this.lastError = classifyRuntimeError(err);
    }
    this.state = RUNTIME_STATES.DEGRADED;
    this._event('HEALTH_DEGRADED', this.lastError || 'connectivity-failed');
    return { ok: false, state: this.state, error: this.lastError || 'connectivity-failed' };
  }

  async recover() {
    const nowMs = this.clock();
    if (!this.lastKnownGoodConfig) {
      this.state = RUNTIME_STATES.FAILED;
      this.lastError = 'no-lkg-config';
      return { ok: false, error: 'no-lkg-config', state: this.state };
    }
    if (!this._canRestart(nowMs)) {
      this.state = RUNTIME_STATES.FAILED;
      this.lastError = 'max-restart-rate-exceeded';
      this._event('RESTART_RATE_LIMITED');
      return { ok: false, error: 'max-restart-rate-exceeded', state: this.state, backoffMs: this.nextBackoffMs() };
    }
    this.restartTimestamps.push(nowMs);
    this.state = RUNTIME_STATES.RECONNECTING;
    const backoffMs = this.nextBackoffMs();
    this._event('RECONNECTING', `backoff:${backoffMs}ms`);
    const res = await this.start(this.lastKnownGoodConfig);
    return { ...res, backoffMs };
  }

  async restart(newConfig = null, { stopFirst = false } = {}) {
    const target = newConfig ?? this.activeConfig ?? this.lastKnownGoodConfig;
    if (!target) return { ok: false, error: 'no-config' };
    if (!stopFirst) return this.start(target);
    // Validate BEFORE stopping so an invalid config never kills a healthy tunnel.
    const validation = await Promise.resolve().then(() => this.validateConfig(target));
    if (!validation || validation.ok !== true) {
      const errCode = (validation && validation.error) || 'config-invalid';
      this.lastError = errCode;
      this._event('VALIDATION_FAILED_KEPT_STATE', errCode);
      return { ok: false, error: errCode, keptRunning: this.state === RUNTIME_STATES.CONNECTED || this.state === RUNTIME_STATES.DEGRADED };
    }
    const prevLkg = this.lastKnownGoodConfig;
    if (this.proc) await this.stop();
    const res = await this.start(target);
    if (res.ok) return res;
    // Candidate failed after stop: attempt one automatic LKG recovery so we never stay silently down.
    if (prevLkg && prevLkg !== target) {
      const lkgRes = await this.start(prevLkg);
      if (lkgRes.ok) {
        return { ok: false, error: res.error, recoveredLkg: true, state: this.state, pid: this.pid };
      }
      this.state = RUNTIME_STATES.FAILED;
      this.proc = null;
      this.pid = null;
      return { ok: false, error: res.error, recoveredLkg: false, lkgError: lkgRes.error, state: this.state };
    }
    this.state = RUNTIME_STATES.FAILED;
    this.proc = null;
    this.pid = null;
    return { ok: false, error: res.error, recoveredLkg: false, state: this.state };
  }

  async stop() {
    if (!this.proc) {
      this.state = RUNTIME_STATES.STOPPED;
      this.pid = null;
      return { ok: true, state: this.state };
    }
    this.state = RUNTIME_STATES.STOPPING;
    const owned = this.proc;
    this.proc = null;
    this.pid = null;
    try {
      await Promise.resolve().then(() => owned.stop());
    } finally {
      this.state = RUNTIME_STATES.STOPPED;
      this._event('STOPPED');
    }
    return { ok: true, state: this.state };
  }

  status() {
    return {
      id: this.id,
      engine: this.engine,
      state: this.state,
      pid: this.pid,
      localPort: this.localPort,
      routingId: this.routingId,
      hasLkg: Boolean(this.lastKnownGoodConfig),
      consecutiveFailures: this.consecutiveFailures,
      lastConnectedAtMs: this.lastConnectedAtMs,
      lastError: this.lastError,
      recentEvents: this.events.slice(-10),
    };
  }
}

// Phase 5: Independent simultaneous VPN tunnels with strict port & routingId collision guards.
class MultiTunnelManager {
  constructor() {
    this.tunnels = new Map();
  }

  register(opts) {
    const id = String(opts && opts.id || '').trim();
    if (!id) return { ok: false, error: 'INVALID_TUNNEL_ID' };
    if (this.tunnels.has(id)) return { ok: false, error: 'DUPLICATE_TUNNEL_ID' };
    const port = opts.localPort;
    const routingId = opts.routingId ?? id;

    for (const existing of this.tunnels.values()) {
      if (port !== undefined && port !== null && existing.localPort === port) {
        return { ok: false, error: 'PORT_COLLISION', conflictWith: existing.id };
      }
      if (existing.routingId === routingId) {
        return { ok: false, error: 'ROUTING_ID_COLLISION', conflictWith: existing.id };
      }
    }
    const rt = new TunnelRuntime(opts);
    this.tunnels.set(id, rt);
    return { ok: true, tunnel: rt };
  }

  get(id) {
    return this.tunnels.get(id) || null;
  }

  async remove(id) {
    const rt = this.tunnels.get(id);
    if (!rt) return { ok: false, error: 'UNKNOWN_TUNNEL' };
    await rt.stop();
    this.tunnels.delete(id);
    return { ok: true };
  }

  async stopAll() {
    const ids = [...this.tunnels.keys()];
    const settled = await Promise.allSettled(ids.map((id) => this.tunnels.get(id).stop()));
    const failed = [];
    settled.forEach((r, idx) => {
      if (r.status === 'rejected') failed.push(ids[idx]);
    });
    return { ok: failed.length === 0, stopped: ids.length - failed.length, failed };
  }

  statusAll() {
    return [...this.tunnels.values()].map((rt) => rt.status());
  }
}

module.exports = {
  RUNTIME_STATES,
  DEFAULT_RUNTIME_POLICY,
  classifyRuntimeError,
  TunnelRuntime,
  MultiTunnelManager,
};
