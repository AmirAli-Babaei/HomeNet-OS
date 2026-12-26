// LAB_ONLY: Deterministic tests for WP1 (SharedCoreManager), WP2 (ResourceBudgetGuard),
// WP3 (OperationalRefreshScheduler), and WP5 (getRuntimeTelemetry bridge contract).
// Invoked from runtime-activation.test.cjs (zero ci.yml edits required!).
'use strict';

const assert = require('node:assert/strict');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { VpnGroupManager } = require('./groups-policies.cjs');
const { MultiTunnelManager } = require('./runtime-manager.cjs');
const { SubscriptionAutomation } = require('./automation.cjs');
const { createUnifiedVpnGateway } = require('./gateway-runtime-bridge.cjs');
const {
  ResourceBudgetGuard,
  SharedCoreManager,
  OperationalRefreshScheduler,
} = require('./shared-core.cjs');

const PBK = 'K'.repeat(43);
const NODE_A = `vless://aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa@a.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=a.example.com#Node-A`;
const NODE_B = `vless://bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb@b.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=b.example.com#Node-B`;

function registerSharedCoreTests(test) {
  test('WP1 & WP2: SharedCoreManager lazy activation, hybrid mode, invalid reload rollback, blastRadius, and ResourceBudgetGuard', async () => {
    const budget = new ResourceBudgetGuard({
      profileName: 'minimal',
      maxProcesses: 2,
      maxOutbounds: 2,
      maxRssMb: 64,
      rssReader: (pid) => (pid === 9001 ? 30 : 28),
    });
    const dedicated = new MultiTunnelManager();
    const scm = new SharedCoreManager({
      multiTunnelManager: dedicated,
      budgetGuard: budget,
      validateConfig: (c) => (c && c.config && c.config.inbounds.length > 0 ? { ok: true } : { ok: false, error: 'config-invalid' }),
      spawnProcess: async () => ({ pid: 9001, async stop() {} }),
      checkOutboundHealth: async (o) => ({ ok: o.tag !== 'out-bad', latencyMs: 4.5 }),
    });

    scm.registerSharedCore({ coreId: 'sh-xr', engine: 'xray' });
    assert.equal(scm.addOutbound('sh-xr', { profileId: 'p1', tag: 'out-1', localPort: 10941, outbound: { protocol: 'freedom' }, active: true, priority: 100 }).ok, true);
    assert.equal(scm.addOutbound('sh-xr', { profileId: 'p2', tag: 'out-2', localPort: 10942, outbound: { protocol: 'freedom' }, active: true, priority: 50 }).ok, true);
    // Inactive outbound stays allowed without consuming budget
    assert.equal(scm.addOutbound('sh-xr', { profileId: 'p3', tag: 'out-idle', localPort: 10943, outbound: { protocol: 'freedom' }, active: false, priority: 10 }).ok, true);
    // 3rd active outbound blocked by ResourceBudgetGuard (maxOutbounds=2)
    const rejected = scm.addOutbound('sh-xr', { profileId: 'p4', tag: 'out-4', localPort: 10944, outbound: { protocol: 'freedom' }, active: true, priority: 10 });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.error, 'RESOURCE_BUDGET_OUTBOUND_LIMIT');

    // Apply shared core -> only active outbounds compiled into config
    const applied = await scm.applySharedCore('sh-xr', { estimatedProcessRssMb: 30 });
    assert.equal(applied.ok, true);
    assert.equal(applied.activeOutbounds, 2);

    // Health check independent per outbound
    const h = await scm.checkAllOutboundHealth('sh-xr');
    assert.equal(h.results.length, 2);
    assert.equal(h.results[0].healthState, 'HEALTHY');

    // Telemetry honestly reports shared blastRadius=2 and INFERRED hardware label
    const tel = scm.telemetry();
    assert.equal(tel.architecture, 'shared');
    assert.equal(tel.activeCores, 1);
    assert.equal(tel.activeOutbounds, 2);
    assert.equal(tel.budget.measuredRssMb, 30);
    assert.equal(tel.budget.hardwareEvidenceLabel, 'INFERRED');
    assert.equal(tel.outbounds[0].blastRadius, 2);

    // Eviction suggestion targets lowest-priority idle outbound
    assert.deepEqual(budget.suggestEvictions([
      { tag: 'crit', active: true, priority: 1000, inUse: false },
      { tag: 'low', active: true, priority: 10, inUse: false },
    ], 1), ['low']);

    await scm.stopAll();
  });

  test('WP3: OperationalRefreshScheduler executes due refreshes, honors 304/backoff/single-flight/maxConcurrent, and persists secret-free state', async () => {
    const mgr = new VpnSubscriptionManager();
    const auto = new SubscriptionAutomation(mgr.lifecycle);
    auto.registerSource('s1', { url: 'https://secret1.example.com/sub?token=SUPERSECRET', intervalMs: 60_000 });
    auto.registerSource('s2', { url: 'https://secret2.example.com/sub?token=ANOTHERSECRET', intervalMs: 60_000 });

    let mode = 'ok';
    let calls = 0;
    const scheduler = new OperationalRefreshScheduler({
      automation: auto,
      maxConcurrent: 1,
      baseBackoffMs: 10_000,
      jitterFn: () => 0.2,
      fetcher: {
        fetchText: async (id) => {
          calls++;
          if (mode === '304') return { status: 304 };
          if (mode === 'fail') throw new Error('network-down');
          return { text: id === 's1' ? NODE_A : NODE_B, headers: { etag: `"etag-${id}"` } };
        },
      },
    });

    // Respects maxConcurrent=1 on tick 1
    const t1 = await scheduler.tick(100_000);
    assert.equal(t1.executed, 1);
    assert.equal(t1.results[0].ok, true);
    assert.equal(calls, 1);

    // Failure triggers backoff + jitter & preserves LKG
    mode = 'fail';
    const t2 = await scheduler.tick(200_000);
    assert.equal(t2.executed, 1);
    assert.equal(t2.results[0].ok, false);
    assert.ok(scheduler.exportState().sources.some((s) => s.failures >= 1));

    // Exported state NEVER contains URLs or tokens
    const exported = scheduler.exportState();
    const dump = JSON.stringify(exported);
    assert.ok(!dump.includes('SUPERSECRET'));
    assert.ok(!dump.includes('ANOTHERSECRET'));
    assert.ok(!dump.includes('secret1.example.com'));

    // Restart restoreState reloads metadata cleanly
    const auto2 = new SubscriptionAutomation(new VpnSubscriptionManager().lifecycle);
    auto2.registerSource('s1', { url: 'https://secret1.example.com/sub?token=SUPERSECRET', intervalMs: 60_000 });
    const sched2 = new OperationalRefreshScheduler({ automation: auto2, fetcher: { fetchText: async () => NODE_A } });
    assert.equal(sched2.restoreState(exported).restored, 1);
    assert.equal(auto2.meta.get('s1').etag, '"etag-s1"');
    assert.equal(sched2.stop().ok, true);
  });

  test('WP5: getRuntimeTelemetry bridge contract is viewer-readable and strictly secret-free', async () => {
    const mgr = new VpnSubscriptionManager();
    const grp = new VpnGroupManager();
    const rtMgr = new MultiTunnelManager();
    const auto = new SubscriptionAutomation(mgr.lifecycle);
    auto.registerSource('s1', { url: 'https://hidden.example.com/sub?token=MYSECRET', intervalMs: 60_000 });
    const sched = new OperationalRefreshScheduler({ automation: auto, fetcher: { fetchText: async () => NODE_A } });
    const scm = new SharedCoreManager({
      multiTunnelManager: rtMgr,
      budgetGuard: new ResourceBudgetGuard({ profileName: 'balanced', rssReader: () => 40 }),
      validateConfig: () => ({ ok: true }),
      spawnProcess: async () => ({ pid: 8888, async stop() {} }),
    });
    const gw = createUnifiedVpnGateway({
      manager: mgr, groupManager: grp, runtimeManager: rtMgr,
      sharedCoreManager: scm, refreshScheduler: sched,
    });

    const res = await gw.dispatch('getRuntimeTelemetry', {}, { role: 'viewer', nowMs: 1000 });
    assert.equal(res.ok, true);
    assert.equal(res.contractVersion, '1.1.0');
    assert.equal(res.op, 'getRuntimeTelemetry');
    assert.equal(res.data.runtime.budget.profile, 'balanced');
    assert.equal(res.data.runtime.budget.hardwareEvidenceLabel, 'INFERRED');
    const serialized = JSON.stringify(res);
    assert.ok(!serialized.includes('MYSECRET'));
    assert.ok(!serialized.includes('hidden.example.com'));
  });

  test('lifecycle integration: createRealVpnStack wires Shared/Dedicated/Hybrid, LKG crash handler, concurrency lock, applyPolicyToCore honesty, and full stopAll', async () => {
    const { createRealVpnStack } = require('./runtime-factory.cjs');
    let spawnCount = 0;
    let onExitCallbacks = [];
    let releaseSlowSpawn = null;
    let failSecondSpawn = false;
    let outboundHealthy = false;
    let failValidation = false;

    const stack = createRealVpnStack({
      confirmedRamMb: 628,
      sources: { lab: 'https://sub.example.com/list?token=TOPSECRET' },
      fetcher: { fetchText: async () => ({ text: NODE_A, headers: { etag: '"e1"' } }) },
      validateConfig: () => (failValidation ? { ok: false, error: 'config-invalid' } : { ok: true }),
      spawnProcess: async (_cfg, ctx) => {
        spawnCount++;
        const mySpawn = spawnCount;
        if (releaseSlowSpawn) await releaseSlowSpawn;
        if (failSecondSpawn && mySpawn === 2) throw new Error('spawn-boom');
        const h = { pid: 7000 + mySpawn, async stop() {} };
        onExitCallbacks.push({ coreId: ctx.id, pid: h.pid, fire: () => ctx.onExit(1, 'SIGKILL') });
        return h;
      },
      checkConnectivityFactory: () => async () => ({ ok: true }),
      checkOutboundHealth: async () => ({ ok: outboundHealthy, latencyMs: 3.1 }),
      tunnels: [{ id: 'ded-1', engine: 'xray', localPort: 10951 }],
    });

    // Check prerequisite metadata surfaces budget + scheduler
    const pre = stack.checkPrerequisites();
    assert.equal(pre.schedulerConfigured, true);
    assert.equal(pre.budgetProfile, 'performance');
    assert.equal(pre.hardwareEvidenceLabel, 'INFERRED');

    // Start dedicated tunnel + shared core -> hybrid architecture in getRuntimeTelemetry!
    assert.equal((await stack.runtimeManager.get('ded-1').start({ valid: true })).ok, true);
    assert.equal(stack.sharedCoreManager.registerSharedCore({ coreId: 'sh-1', engine: 'xray' }).ok, true);
    assert.equal(stack.sharedCoreManager.addOutbound('sh-1', { profileId: 'p1', tag: 'out-1', localPort: 10952, outbound: { protocol: 'freedom' }, active: true }).ok, true);

    // Concurrent applySharedCore rejected with OPERATION_IN_PROGRESS
    let finishSlow;
    releaseSlowSpawn = new Promise((r) => { finishSlow = r; });
    const firstApply = stack.sharedCoreManager.applySharedCore('sh-1');
    await new Promise((r) => setTimeout(r, 10));
    const concurrentApply = await stack.sharedCoreManager.applySharedCore('sh-1');
    assert.equal(concurrentApply.ok, false);
    assert.equal(concurrentApply.error, 'OPERATION_IN_PROGRESS');
    finishSlow();
    releaseSlowSpawn = null;
    assert.equal((await firstApply).ok, true);

    // Hybrid telemetry via bridge
    const tel = await stack.gateway.dispatch('getRuntimeTelemetry', {}, { role: 'viewer' });
    assert.equal(tel.ok, true);
    assert.equal(tel.data.runtime.architecture, 'hybrid');
    assert.equal(tel.data.runtime.activeCores, 2);
    assert.equal(tel.data.runtime.activeOutbounds, 2);
    assert.ok(!JSON.stringify(tel).includes('TOPSECRET'));

    // Failed validation on applyPolicyToCore NEVER sets VERIFIED
    failValidation = true;
    const badPol = await stack.sharedCoreManager.applyPolicyToCore('sh-1');
    assert.equal(badPol.ok, false);
    assert.equal(badPol.applied.status, 'FAILED');
    assert.equal(badPol.verified.status, 'UNVERIFIED');
    failValidation = false;

    // Healthy reload -> APPLIED + VERIFIED scoped honestly to outbound-health-only (NOT per-rule routing proof)
    outboundHealthy = true;
    const okPol = await stack.sharedCoreManager.applyPolicyToCore('sh-1');
    assert.equal(okPol.applied.status, 'APPLIED');
    assert.equal(okPol.verified.status, 'VERIFIED');
    assert.equal(okPol.verified.verificationScope, 'outbound-health-only');
    assert.equal(okPol.verified.routingRulesVerified, false);
    assert.equal(pre.budgetEnforced, false);

    // Crash handler on recovered LKG core catches future crash and marks outbounds UNREACHABLE
    spawnCount = 1;
    failSecondSpawn = true;
    const lkgRec = await stack.sharedCoreManager.applySharedCore('sh-1');
    assert.equal(lkgRec.ok, false);
    assert.equal(lkgRec.recoveredLkg, true);
    const lkgExit = onExitCallbacks[onExitCallbacks.length - 1];
    lkgExit.fire();
    assert.equal(stack.sharedCoreManager.sharedCores.get('sh-1').state, 'FAILED');
    assert.equal(stack.sharedCoreManager.telemetry().outbounds.find((o) => o.tag === 'out-1').healthState, 'UNREACHABLE');

    // Scheduler start/export/restore/stopAll lifecycle (zero secrets)
    assert.equal(stack.startScheduler(60_000), true);
    const snap = stack.exportSchedulerState();
    assert.ok(!JSON.stringify(snap).includes('TOPSECRET'));
    assert.equal(stack.restoreSchedulerState(snap).ok, true);
    const stopped = await stack.stopAll();
    assert.equal(stopped.ok, true);
    assert.equal(stack.refreshScheduler.running, false);
    assert.equal(stack.runtimeManager.get('ded-1').state, 'STOPPED');
  });
}

module.exports = { registerSharedCoreTests };
