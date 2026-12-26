// LAB_ONLY / installable=false: Shared-Core Architecture (WP1), Resource Budget
// Enforcement (WP2), and Operational Subscription Refresh Scheduler (WP3).
// Reuses existing MultiTunnelManager, TunnelRuntime, SubscriptionAutomation,
// and MODEM_RESOURCE_PROFILES — zero parallel process/subscription/fetcher engines.
'use strict';

const fs = require('node:fs');
const { getModemProfile } = require('./proxy-protocols.cjs');
const { planScheduledRefreshes } = require('./policy-compiler.cjs');

function readProcessRssMb(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    const m = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+)\s+kB/m);
    return m ? Math.round((Number(m[1]) / 1024) * 100) / 100 : null;
  } catch {
    return null;
  }
}

function stableOutboundTag(profileId, prefix = 'out') {
  const clean = String(profileId || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48);
  return `${prefix}-${clean || 'node'}`;
}

// ===== WP2: Resource Budget Enforcement =====
class ResourceBudgetGuard {
  constructor({
    profileName = 'minimal',
    maxProcesses = null,
    maxOutbounds = null,
    maxRssMb = null,
    rssReader = readProcessRssMb,
  } = {}) {
    this.profile = getModemProfile(profileName);
    this.maxRssMb = Number.isFinite(maxRssMb) ? maxRssMb : this.profile.targetRamMb;
    this.maxProcesses = Number.isInteger(maxProcesses) ? maxProcesses : this.profile.maxConcurrentTunnels;
    this.maxOutbounds = Number.isInteger(maxOutbounds) ? maxOutbounds : Math.max(this.profile.maxConcurrentTunnels * 2, 4);
    this.rssReader = rssReader;
    this.lastRejection = null;
  }

  measurePidsRssMb(pids = []) {
    let total = 0;
    let measuredCount = 0;
    for (const pid of pids) {
      const mb = this.rssReader(pid);
      if (Number.isFinite(mb)) {
        total += mb;
        measuredCount++;
      }
    }
    return {
      totalRssMb: measuredCount > 0 ? Math.round(total * 100) / 100 : null,
      measuredCount,
      evidenceLabel: measuredCount > 0 ? 'LAB_MEASURED' : 'UNAVAILABLE',
    };
  }

  canAdmit({
    kind = 'outbound',
    currentProcesses = 0,
    currentOutbounds = 0,
    currentRssMb = null,
    estimatedDeltaMb = 0,
  } = {}) {
    if (kind === 'process' && currentProcesses + 1 > this.maxProcesses) {
      this.lastRejection = { code: 'RESOURCE_BUDGET_PROCESS_LIMIT', currentProcesses, maxProcesses: this.maxProcesses };
      return { ok: false, ...this.lastRejection };
    }
    if (kind === 'outbound' && currentOutbounds + 1 > this.maxOutbounds) {
      this.lastRejection = { code: 'RESOURCE_BUDGET_OUTBOUND_LIMIT', currentOutbounds, maxOutbounds: this.maxOutbounds };
      return { ok: false, ...this.lastRejection };
    }
    if (Number.isFinite(currentRssMb) && currentRssMb + estimatedDeltaMb > this.maxRssMb) {
      this.lastRejection = {
        code: 'RESOURCE_BUDGET_RSS_EXCEEDED',
        currentRssMb,
        estimatedDeltaMb,
        maxRssMb: this.maxRssMb,
      };
      return { ok: false, ...this.lastRejection };
    }
    return { ok: true };
  }

  // Suggest lowest-priority idle outbounds for reclaim (never evicts critical priority >= 1000).
  suggestEvictions(outbounds = [], neededCount = 1) {
    const candidates = outbounds
      .filter((o) => o && o.active && o.priority < 1000 && !o.inUse)
      .sort((a, b) => (a.priority - b.priority) || ((a.lastUsedAtMs || 0) - (b.lastUsedAtMs || 0)));
    return candidates.slice(0, Math.max(0, neededCount)).map((o) => o.tag);
  }

  snapshot({ pids = [], activeProcesses = 0, activeOutbounds = 0 } = {}) {
    const rss = this.measurePidsRssMb(pids);
    const overBudget = Number.isFinite(rss.totalRssMb) && rss.totalRssMb > this.maxRssMb;
    return {
      profile: this.profile.name,
      // Hardware applicability for D5H/X28 remains INFERRED until physical measurements exist.
      hardwareEvidenceLabel: this.profile.evidenceLabel,
      maxRssMb: this.maxRssMb,
      maxProcesses: this.maxProcesses,
      maxOutbounds: this.maxOutbounds,
      measuredRssMb: rss.totalRssMb,
      rssSource: rss.evidenceLabel,
      activeProcesses,
      activeOutbounds,
      status: overBudget ? 'OVER_BUDGET' : (this.lastRejection ? 'CONSTRAINED' : 'OK'),
      lastRejection: this.lastRejection,
    };
  }
}

// ===== WP1: Shared-Core & Hybrid Runtime Coordinator =====
// Manages multiple independent outbounds inside 1 shared Xray or sing-box process,
// while allowing Dedicated processes via the existing MultiTunnelManager.
class SharedCoreManager {
  constructor({
    multiTunnelManager,
    budgetGuard = null,
    validateConfig = null,
    spawnProcess = null,
    checkOutboundHealth = null,
  } = {}) {
    this.dedicated = multiTunnelManager;
    this.budgetGuard = budgetGuard;
    this.validateConfig = validateConfig;
    this.spawnProcess = spawnProcess;
    this.checkOutboundHealthFn = checkOutboundHealth;
    this.sharedCores = new Map(); // coreId -> { coreId, engine, port, handle, pid, state, activeConfig, lkgConfig, outbounds: Map<tag, meta>, lastError, applying }
    this.policyStatus = {
      computed: 0,
      applied: 0,
      verified: 0,
      lastError: null,
      lastAppliedState: 'NOT_APPLIED',
      lastVerifiedState: 'UNVERIFIED',
      lastVerificationScope: 'none',
      routingRulesVerified: false,
    };
  }

  _bindCrashHandler(core, handle) {
    return () => {
      if (core.handle === handle) {
        core.handle = null;
        core.pid = null;
        core.state = 'FAILED';
        core.lastError = 'shared-core-crash';
        this.policyStatus.lastError = 'shared-core-crash';
        this.policyStatus.lastVerifiedState = 'UNVERIFIED';
        for (const o of core.outbounds.values()) {
          if (o.active) o.healthState = 'UNREACHABLE';
        }
      }
    };
  }

  // Build valid combined Xray or sing-box config with ONLY active/needed outbounds (lazy activation!).
  buildSharedConfig(coreId, engine, inboundPort, outboundEntries, { routingRules = null, includeDirect = true, includeBlock = true } = {}) {
    const active = outboundEntries.filter((e) => e && e.active);
    if (engine === 'xray') {
      const inbounds = active.map((e) => ({
        listen: '127.0.0.1',
        port: e.localPort,
        protocol: 'socks',
        tag: `in-${e.tag}`,
        settings: { auth: 'noauth', udp: Boolean(e.udp) },
      }));
      if (!inbounds.length && inboundPort) {
        inbounds.push({ listen: '127.0.0.1', port: inboundPort, protocol: 'socks', tag: 'in-default', settings: { auth: 'noauth', udp: false } });
      }
      const outbounds = active.map((e) => ({ ...e.outbound, tag: e.tag }));
      if (includeDirect) outbounds.push({ protocol: 'freedom', tag: 'direct' });
      if (includeBlock) outbounds.push({ protocol: 'blackhole', tag: 'block' });
      const rules = active.map((e) => ({
        type: 'field',
        inboundTag: [`in-${e.tag}`],
        outboundTag: e.tag,
      }));
      if (Array.isArray(routingRules)) rules.push(...routingRules);
      return {
        engine: 'xray',
        config: {
          log: { loglevel: 'error' },
          inbounds,
          outbounds,
          routing: { domainStrategy: 'IPIfNonMatch', rules },
        },
      };
    }
    if (engine === 'singbox') {
      const inbounds = active.map((e) => ({
        type: 'socks',
        tag: `in-${e.tag}`,
        listen: '127.0.0.1',
        listen_port: e.localPort,
      }));
      if (!inbounds.length && inboundPort) {
        inbounds.push({ type: 'socks', tag: 'in-default', listen: '127.0.0.1', listen_port: inboundPort });
      }
      const outbounds = active.map((e) => ({ ...e.outbound, tag: e.tag }));
      if (includeDirect) outbounds.push({ type: 'direct', tag: 'direct' });
      if (includeBlock) outbounds.push({ type: 'block', tag: 'block' });
      const rules = active.map((e) => ({
        inbound: [`in-${e.tag}`],
        outbound: e.tag,
      }));
      if (Array.isArray(routingRules)) rules.push(...routingRules);
      return {
        engine: 'singbox',
        config: {
          log: { level: 'error' },
          inbounds,
          outbounds,
          route: { rules, final: active[0] ? active[0].tag : (includeBlock ? 'block' : 'direct') },
        },
      };
    }
    return { error: 'UNSUPPORTED_ENGINE' };
  }

  _allPids() {
    const pids = [];
    for (const c of this.sharedCores.values()) if (c.pid) pids.push(c.pid);
    if (this.dedicated) {
      for (const t of this.dedicated.statusAll()) if (t.pid) pids.push(t.pid);
    }
    return pids;
  }

  _counts() {
    let sharedOutbounds = 0;
    for (const c of this.sharedCores.values()) {
      for (const o of c.outbounds.values()) if (o.active) sharedOutbounds++;
    }
    const dedicatedCount = this.dedicated ? this.dedicated.statusAll().filter((t) => t.pid !== null).length : 0;
    const sharedProcCount = [...this.sharedCores.values()].filter((c) => c.pid !== null).length;
    return {
      activeProcesses: sharedProcCount + dedicatedCount,
      activeOutbounds: sharedOutbounds + dedicatedCount,
      sharedCoreCount: sharedProcCount,
      dedicatedCount,
    };
  }

  registerSharedCore({ coreId, engine = 'xray', defaultPort = null } = {}) {
    if (!coreId || !['xray', 'singbox'].includes(engine)) return { ok: false, error: 'INVALID_CORE_SPEC' };
    if (this.sharedCores.has(coreId)) return { ok: false, error: 'DUPLICATE_CORE_ID' };
    this.sharedCores.set(coreId, {
      coreId,
      engine,
      defaultPort,
      handle: null,
      pid: null,
      state: 'STOPPED',
      activeConfig: null,
      lkgConfig: null,
      outbounds: new Map(),
      lastError: null,
      applying: false,
    });
    return { ok: true, coreId };
  }

  addOutbound(coreId, { profileId, tag = null, localPort, outbound, active = true, priority = 100, udp = false, inUse = false, mode = 'shared' } = {}) {
    const core = this.sharedCores.get(coreId);
    if (!core) return { ok: false, error: 'UNKNOWN_CORE' };
    const finalTag = tag || stableOutboundTag(profileId, core.engine === 'xray' ? 'xr' : 'sb');
    if (active && this.budgetGuard) {
      const counts = this._counts();
      const rss = this.budgetGuard.measurePidsRssMb(this._allPids());
      const check = this.budgetGuard.canAdmit({
        kind: 'outbound',
        currentProcesses: counts.activeProcesses,
        currentOutbounds: counts.activeOutbounds,
        currentRssMb: rss.totalRssMb,
        estimatedDeltaMb: 1,
      });
      if (!check.ok) return { ok: false, error: check.code, budget: check };
    }
    core.outbounds.set(finalTag, {
      tag: finalTag,
      profileId,
      localPort,
      outbound,
      active: Boolean(active),
      priority,
      udp: Boolean(udp),
      inUse: Boolean(inUse),
      mode,
      healthState: active ? 'UNKNOWN' : 'DISABLED',
      lastUsedAtMs: Date.now(),
    });
    return { ok: true, tag: finalTag };
  }

  async applySharedCore(coreId, { routingRules = null, estimatedProcessRssMb = 35 } = {}) {
    const core = this.sharedCores.get(coreId);
    if (!core) return { ok: false, error: 'UNKNOWN_CORE' };
    if (core.applying) return { ok: false, error: 'OPERATION_IN_PROGRESS' };
    core.applying = true;

    try {
      const needNewProcess = core.pid === null;
      if (needNewProcess && this.budgetGuard) {
        const counts = this._counts();
        const rss = this.budgetGuard.measurePidsRssMb(this._allPids());
        const check = this.budgetGuard.canAdmit({
          kind: 'process',
          currentProcesses: counts.activeProcesses,
          currentOutbounds: counts.activeOutbounds,
          currentRssMb: rss.totalRssMb,
          estimatedDeltaMb: estimatedProcessRssMb,
        });
        if (!check.ok) {
          core.lastError = check.code;
          this.policyStatus.lastError = check.code;
          this.policyStatus.lastAppliedState = 'FAILED';
          this.policyStatus.lastVerifiedState = 'UNVERIFIED';
          return { ok: false, error: check.code, budget: check, keptRunning: core.pid !== null };
        }
      }

      const built = this.buildSharedConfig(coreId, core.engine, core.defaultPort, [...core.outbounds.values()], { routingRules });
      if (built.error) {
        this.policyStatus.lastAppliedState = 'FAILED';
        this.policyStatus.lastVerifiedState = 'UNVERIFIED';
        return { ok: false, error: built.error };
      }

      // Validate BEFORE stopping/replacing running shared core (safe rollback guarantee!).
      const val = await Promise.resolve().then(() => this.validateConfig(built));
      if (!val || val.ok !== true) {
        const errCode = (val && val.error) || 'config-invalid';
        core.lastError = errCode;
        this.policyStatus.lastError = errCode;
        this.policyStatus.lastAppliedState = 'FAILED';
        this.policyStatus.lastVerifiedState = 'UNVERIFIED';
        return { ok: false, error: errCode, keptRunning: core.pid !== null, rolledBack: Boolean(core.lkgConfig) };
      }

      const prevHandle = core.handle;
      if (prevHandle) {
        try { await prevHandle.stop(); } catch {}
        core.handle = null;
        core.pid = null;
      }

      let handle;
      try {
        const holder = { ref: null };
        handle = await this.spawnProcess(built, {
          id: coreId,
          engine: core.engine,
          onExit: () => { if (holder.ref) this._bindCrashHandler(core, holder.ref)(); },
        });
        holder.ref = handle;
      } catch (err) {
        core.lastError = (err && err.code) || 'spawn-failed';
        core.state = 'FAILED';
        this.policyStatus.lastError = core.lastError;
        this.policyStatus.lastAppliedState = 'FAILED';
        this.policyStatus.lastVerifiedState = 'UNVERIFIED';
        for (const o of core.outbounds.values()) if (o.active) o.healthState = 'UNREACHABLE';
        // Attempt single LKG recovery with full crash handler bound.
        if (core.lkgConfig) {
          try {
            const recHolder = { ref: null };
            const recHandle = await this.spawnProcess(core.lkgConfig, {
              id: coreId,
              engine: core.engine,
              onExit: () => { if (recHolder.ref) this._bindCrashHandler(core, recHolder.ref)(); },
            });
            recHolder.ref = recHandle;
            core.handle = recHandle;
            core.pid = recHandle.pid ?? null;
            core.activeConfig = core.lkgConfig;
            core.state = 'CONNECTED';
            for (const o of core.outbounds.values()) if (o.active) o.healthState = 'UNKNOWN';
            return { ok: false, error: core.lastError, recoveredLkg: true, pid: core.pid };
          } catch {}
        }
        return { ok: false, error: core.lastError, recoveredLkg: false };
      }

      core.handle = handle;
      core.pid = handle.pid ?? null;
      core.activeConfig = built;
      core.lkgConfig = built;
      core.state = 'CONNECTED';
      core.lastError = null;
      for (const o of core.outbounds.values()) if (o.active) o.healthState = 'UNKNOWN';
      this.policyStatus.applied += 1;
      this.policyStatus.lastAppliedState = 'APPLIED';
      this.policyStatus.lastVerifiedState = 'UNVERIFIED';
      return { ok: true, coreId, pid: core.pid, activeOutbounds: [...core.outbounds.values()].filter((o) => o.active).length };
    } finally {
      core.applying = false;
    }
  }

  // Apply compiled policy routing and ONLY mark VERIFIED when real outbound health check passes.
  async applyPolicyToCore(coreId, { routingRules = null, estimatedProcessRssMb = 35 } = {}) {
    this.policyStatus.computed += 1;
    const applied = await this.applySharedCore(coreId, { routingRules, estimatedProcessRssMb });
    if (!applied.ok) {
      return {
        ok: false,
        error: applied.error,
        recoveredLkg: Boolean(applied.recoveredLkg),
        applied: { status: 'FAILED' },
        verified: { status: 'UNVERIFIED', trafficVerified: false },
      };
    }
    const health = await this.checkAllOutboundHealth(coreId);
    const allOk = Boolean(health.ok && health.results && health.results.length > 0 && health.results.every((r) => r.ok));
    // Generic outbound health checks prove reachability ONLY — never full per-rule policy routing!
    this.policyStatus.lastVerifiedState = allOk ? 'VERIFIED' : 'UNVERIFIED';
    this.policyStatus.lastVerificationScope = allOk ? 'outbound-health-only' : 'none';
    this.policyStatus.routingRulesVerified = false;
    return {
      ok: true,
      applied: { status: 'APPLIED', pid: applied.pid, activeOutbounds: applied.activeOutbounds },
      verified: {
        status: this.policyStatus.lastVerifiedState,
        trafficVerified: allOk,
        verificationScope: this.policyStatus.lastVerificationScope,
        routingRulesVerified: false,
        outbounds: health.results || [],
      },
    };
  }

  async checkAllOutboundHealth(coreId) {
    const core = this.sharedCores.get(coreId);
    if (!core || !this.checkOutboundHealthFn) return { ok: false, error: 'UNAVAILABLE' };
    const results = [];
    for (const o of core.outbounds.values()) {
      if (!o.active) continue;
      if (!core.pid) {
        o.healthState = 'UNREACHABLE';
        results.push({ tag: o.tag, ok: false, healthState: 'UNREACHABLE' });
        continue;
      }
      const res = await this.checkOutboundHealthFn(o, core);
      o.healthState = res && res.ok ? 'HEALTHY' : 'UNREACHABLE';
      if (res && res.ok) this.policyStatus.verified += 1;
      results.push({ tag: o.tag, ok: Boolean(res && res.ok), healthState: o.healthState, latencyMs: res ? (res.latencyMs ?? null) : null });
    }
    return { ok: true, results };
  }

  async stopAll() {
    const tasks = [];
    const failed = [];
    let stopped = 0;
    for (const core of this.sharedCores.values()) {
      if (core.handle) {
        const h = core.handle;
        core.handle = null;
        core.pid = null;
        core.state = 'STOPPED';
        tasks.push(
          Promise.resolve()
            .then(() => h.stop())
            .then(() => { stopped += 1; })
            .catch(() => { failed.push(core.coreId); }),
        );
      } else {
        core.state = 'STOPPED';
      }
    }
    let dedicatedRes = { ok: true, stopped: 0, failed: [] };
    if (this.dedicated) {
      tasks.push(
        Promise.resolve()
          .then(() => this.dedicated.stopAll())
          .then((res) => { dedicatedRes = res || dedicatedRes; })
          .catch(() => { dedicatedRes = { ok: false, stopped: 0, failed: ['dedicated'] }; }),
      );
    }
    await Promise.allSettled(tasks);
    const allFailed = [...failed, ...(Array.isArray(dedicatedRes.failed) ? dedicatedRes.failed : [])];
    const totalStopped = stopped + (Number.isInteger(dedicatedRes.stopped) ? dedicatedRes.stopped : 0);
    return {
      ok: allFailed.length === 0 && dedicatedRes.ok !== false,
      stopped: totalStopped,
      failed: allFailed,
    };
  }

  telemetry() {
    const counts = this._counts();
    const architecture = counts.sharedCoreCount > 0 && counts.dedicatedCount > 0
      ? 'hybrid'
      : (counts.sharedCoreCount > 0 ? 'shared' : 'dedicated');
    const outbounds = [];
    for (const c of this.sharedCores.values()) {
      const activeCount = [...c.outbounds.values()].filter((o) => o.active).length;
      for (const o of c.outbounds.values()) {
        outbounds.push({
          tag: o.tag,
          profileId: o.profileId,
          coreId: c.coreId,
          engine: c.engine,
          mode: 'shared',
          active: o.active,
          healthState: o.healthState,
          blastRadius: activeCount, // HONEST risk: 1 shared core crash kills all activeCount outbounds
        });
      }
    }
    if (this.dedicated) {
      for (const t of this.dedicated.statusAll()) {
        outbounds.push({
          tag: t.id,
          profileId: null,
          coreId: t.id,
          engine: t.engine,
          mode: 'dedicated',
          active: t.pid !== null,
          healthState: t.state,
          blastRadius: 1,
        });
      }
    }
    return {
      activeCores: counts.activeProcesses,
      activeOutbounds: counts.activeOutbounds,
      architecture,
      sharedCoreCount: counts.sharedCoreCount,
      dedicatedCoreCount: counts.dedicatedCount,
      budget: this.budgetGuard ? this.budgetGuard.snapshot({
        pids: this._allPids(),
        activeProcesses: counts.activeProcesses,
        activeOutbounds: counts.activeOutbounds,
      }) : null,
      outbounds,
      policyStatus: { ...this.policyStatus },
      lastError: this.policyStatus.lastError,
    };
  }
}

// ===== WP3: Operational Subscription Refresh Scheduler =====
// Drives existing SubscriptionAutomation + planScheduledRefreshes + injected safe-fetcher!
class OperationalRefreshScheduler {
  constructor({
    automation,
    fetcher,
    maxConcurrent = 2,
    baseBackoffMs = 30_000,
    maxBackoffMs = 3_600_000,
    jitterFn = () => 0.1,
    clock = () => Date.now(),
  } = {}) {
    this.automation = automation;
    this.fetcher = fetcher;
    this.maxConcurrent = Math.max(1, Math.min(8, maxConcurrent));
    this.baseBackoffMs = baseBackoffMs;
    this.maxBackoffMs = maxBackoffMs;
    this.jitterFn = jitterFn;
    this.clock = clock;
    this.inflight = new Set();
    this.nextDue = new Map(); // sourceId -> epochMs
    this.timer = null;
    this.lastRefreshAtMs = null;
    this.running = false;
  }

  _computeNextDue(sourceId, failures, intervalMs, nowMs) {
    if (!failures) return nowMs + intervalMs;
    const raw = Math.min(this.maxBackoffMs, this.baseBackoffMs * (2 ** Math.min(failures - 1, 6)));
    const jitter = Math.max(0, Math.min(0.5, Number(this.jitterFn()) || 0));
    return nowMs + Math.round(raw * (1 + jitter));
  }

  async tick(nowMs = this.clock()) {
    const dueCandidates = planScheduledRefreshes(this.automation, nowMs)
      .filter((d) => !this.inflight.has(d.sourceId) && (this.nextDue.get(d.sourceId) ?? 0) <= nowMs);
    const batch = dueCandidates.slice(0, Math.max(0, this.maxConcurrent - this.inflight.size));
    if (!batch.length) return { executed: 0, results: [] };

    const results = await Promise.all(batch.map(async (item) => {
      this.inflight.add(item.sourceId);
      try {
        const res = await this.automation.refreshWithRetry(
          item.sourceId,
          () => this.fetcher.fetchText(item.sourceId),
          { maxRetries: 1, nowMs },
        );
        const meta = this.automation.meta.get(item.sourceId);
        this.nextDue.set(item.sourceId, this._computeNextDue(item.sourceId, meta ? meta.failures : 0, item.intervalMs, nowMs));
        this.lastRefreshAtMs = nowMs;
        return { sourceId: item.sourceId, ok: Boolean(res && res.ok), reason: res ? (res.reason || res.error || null) : null };
      } catch {
        const meta = this.automation.meta.get(item.sourceId);
        this.nextDue.set(item.sourceId, this._computeNextDue(item.sourceId, (meta ? meta.failures : 0) + 1, item.intervalMs, nowMs));
        return { sourceId: item.sourceId, ok: false, reason: 'fetch-failed-kept-last-good' };
      } finally {
        this.inflight.delete(item.sourceId);
      }
    }));
    return { executed: results.length, results };
  }

  start(pollIntervalMs = 60_000) {
    if (this.timer) return false;
    this.running = true;
    this.timer = setInterval(() => { this.tick().catch(() => {}); }, Math.max(50, pollIntervalMs));
    if (this.timer.unref) this.timer.unref();
    return true;
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    return { ok: true, inflightCount: this.inflight.size };
  }

  // Secret-free persistence snapshot (NO URLs, NO credentials!).
  exportState() {
    const sources = [];
    for (const [id, m] of this.automation.meta.entries()) {
      sources.push({
        sourceId: id,
        intervalMs: m.intervalMs,
        etag: m.etag,
        lastModified: m.lastModified,
        lastSuccessAtMs: m.lastSuccessAtMs,
        lastFailedAtMs: m.lastFailedAtMs,
        failures: m.failures,
        nextDueAtMs: this.nextDue.get(id) ?? null,
      });
    }
    return { schema: 1, lastRefreshAtMs: this.lastRefreshAtMs, sources };
  }

  restoreState(snapshot) {
    if (!snapshot || snapshot.schema !== 1 || !Array.isArray(snapshot.sources)) {
      return { ok: false, error: 'INVALID_SCHEDULER_STATE' };
    }
    this.lastRefreshAtMs = Number.isFinite(snapshot.lastRefreshAtMs) ? snapshot.lastRefreshAtMs : null;
    let restored = 0;
    for (const s of snapshot.sources) {
      const m = this.automation.meta.get(s.sourceId);
      if (!m) continue;
      m.etag = s.etag || null;
      m.lastModified = s.lastModified || null;
      m.lastSuccessAtMs = Number.isFinite(s.lastSuccessAtMs) ? s.lastSuccessAtMs : null;
      m.lastFailedAtMs = Number.isFinite(s.lastFailedAtMs) ? s.lastFailedAtMs : null;
      m.failures = Number.isInteger(s.failures) && s.failures >= 0 ? s.failures : 0;
      if (Number.isFinite(s.nextDueAtMs)) this.nextDue.set(s.sourceId, s.nextDueAtMs);
      restored++;
    }
    return { ok: true, restored };
  }

  status() {
    let nextRefreshAtMs = null;
    for (const t of this.nextDue.values()) {
      if (nextRefreshAtMs === null || t < nextRefreshAtMs) nextRefreshAtMs = t;
    }
    return {
      running: this.running,
      inflightCount: this.inflight.size,
      maxConcurrent: this.maxConcurrent,
      lastRefreshAtMs: this.lastRefreshAtMs,
      nextRefreshAtMs,
      sources: this.exportState().sources,
    };
  }
}

module.exports = {
  readProcessRssMb,
  stableOutboundTag,
  ResourceBudgetGuard,
  SharedCoreManager,
  OperationalRefreshScheduler,
};
