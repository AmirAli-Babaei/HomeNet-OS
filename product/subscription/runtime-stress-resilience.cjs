// LAB_ONLY: Deterministic Subscription Resilience, Automatic Selection/Failover &
// Resource-Envelope tests (HN-N2 Stress & Failure Resilience).
// Invoked from runtime-activation.test.cjs (no ci.yml edit required!).
'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const http = require('node:http');
const { createSafeSubscriptionFetcher } = require('./safe-fetcher.cjs');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { createRealVpnStack } = require('./runtime-factory.cjs');
const { createVpnRuntimeHost } = require('../gateway/vpn-runtime-host.cjs');
const { MODEM_RESOURCE_PROFILES } = require('./proxy-protocols.cjs');

const PBK = 'K'.repeat(43);
const nodeLink = (idChar, host, port, name) =>
  `vless://${idChar.repeat(8)}-${idChar.repeat(4)}-4${idChar.repeat(3)}-8${idChar.repeat(3)}-${idChar.repeat(12)}@${host}:${port}?type=tcp&security=reality&pbk=${PBK}&sni=${host}#${name}`;

const NODE_A = nodeLink('a', 'a.example.com', 443, 'Node-A');
const NODE_B = nodeLink('b', 'b.example.com', 443, 'Node-B');
const NODE_C = nodeLink('c', 'c.example.com', 443, 'Node-C');
const NODE_A_PORT_MOD = nodeLink('a', 'a.example.com', 8443, 'Node-A-Mod');

function registerStressResilienceTests(test) {
  test('resilience: mid-refresh socket drop, slow server, and truncated body preserve last-known-good state', async () => {
    const mgr = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
    const initial = mgr.importSubscription('main', `${NODE_A}\n${NODE_B}`, { nowMs: 1000 });
    assert.equal(initial.validCount, 2);
    const idA = initial.addedIds[0];
    mgr.updateProbes({ [idA]: { ok: true, latencyMs: 30, lossPct: 0, jitterMs: 1, atMs: 1000 } }, { nowMs: 1000 });
    const selBefore = mgr.selectNow({ nowMs: 1000 }).selection;
    assert.equal(selBefore.profileId, idA);

    let mode = 'drop';
    const rawSrv = net.createServer((sock) => {
      sock.once('data', () => {
        if (mode === 'drop') {
          sock.write('HTTP/1.1 200 OK\r\nContent-Length: 500\r\nContent-Type: text/plain\r\n\r\n' + NODE_C.slice(0, 20));
          sock.destroy();
        } else if (mode === 'slow') {
          setTimeout(() => { try { sock.end(); } catch {} }, 400);
        } else {
          sock.write('HTTP/1.1 200 OK\r\nContent-Length: 1000\r\nContent-Type: text/plain\r\n\r\npartial');
          sock.end();
        }
      });
    });
    await new Promise((r) => rawSrv.listen(0, '127.0.0.1', r));
    try {
      const fetcher = createSafeSubscriptionFetcher({
        sources: { main: `http://127.0.0.1:${rawSrv.address().port}/sub` },
        allowHttp: true,
        allowPrivate: true,
        timeoutMs: 80,
      });

      for (const nextMode of ['drop', 'slow', 'truncated']) {
        mode = nextMode;
        const res = await mgr.refreshSubscription('main', () => fetcher.fetchText('main'), { nowMs: 2000 });
        assert.equal(res.ok, false, `expected failure on ${nextMode}`);
        assert.equal(mgr.listProfiles({ nowMs: 2000 }).length, 2, `LKG lost on ${nextMode}`);
        assert.equal(mgr.getCurrentSelection().profileId, idA);
      }
    } finally {
      await new Promise((r) => rawSrv.close(r));
    }
  });

  test('resilience: active profile removal fails over cleanly; endpoint modification updates without crashing; concurrent refresh+mutation locked', async () => {
    const mgr = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0, failureThreshold: 1 } });
    const imp = mgr.importSubscription('main', `${NODE_A}\n${NODE_B}`, { nowMs: 1000 });
    const idA = imp.addedIds[0];
    const idB = imp.addedIds[1];
    mgr.setProfilePreference(idA, { priority: 10 });
    mgr.updateProbes({
      [idA]: { ok: true, latencyMs: 20, lossPct: 0, jitterMs: 1, atMs: 1000 },
      [idB]: { ok: true, latencyMs: 50, lossPct: 0, jitterMs: 1, atMs: 1000 },
    }, { nowMs: 1000 });
    assert.equal(mgr.selectNow({ nowMs: 1000 }).selection.profileId, idA);

    // Modify active profile endpoint/port via refresh -> active source still valid
    const mod = await mgr.refreshSubscription('main', async () => `${NODE_A_PORT_MOD}\n${NODE_B}`, { nowMs: 2000 });
    assert.equal(mod.ok, true);
    const profilesAfterMod = mgr.listProfiles({ nowMs: 2000 });
    assert.equal(profilesAfterMod.length, 2);
    assert.ok(profilesAfterMod.some((p) => p.port === 8443));

    // Remove active profile completely -> selection fails over cleanly to NODE_B
    const rem = await mgr.refreshSubscription('main', async () => NODE_B, { nowMs: 3000 });
    assert.equal(rem.ok, true);
    const selAfterRem = mgr.selectNow({ nowMs: 3000 }).selection;
    assert.equal(selAfterRem.profileId, idB);

    // Interleaved concurrent health updates + selection always produce valid enabled selection
    const races = await Promise.all([
      Promise.resolve().then(() => mgr.updateProbes({ [idB]: { ok: true, latencyMs: 45, lossPct: 0, jitterMs: 2, atMs: 3500 } }, { nowMs: 3500 })),
      Promise.resolve().then(() => mgr.selectNow({ nowMs: 3500 })),
      Promise.resolve().then(() => mgr.updateProbes({ [idB]: { ok: true, latencyMs: 55, lossPct: 1, jitterMs: 3, atMs: 3600 } }, { nowMs: 3600 })),
      Promise.resolve().then(() => mgr.selectNow({ nowMs: 3600 })),
    ]);
    assert.equal(races[1].selection.profileId, idB);
    assert.equal(races[3].selection.profileId, idB);

    // Concurrent refreshSubscription + startTunnel on vpn-runtime-host -> 409 OPERATION_IN_PROGRESS
    let releaseFetch;
    let markFetchStarted;
    const fetchStarted = new Promise((r) => { markFetchStarted = r; });
    const stack = createRealVpnStack({
      validateConfig: () => ({ ok: true }),
      spawnProcess: async () => ({ pid: 9001, async stop() {} }),
      checkConnectivityFactory: () => async () => ({ ok: true }),
      tunnels: [{ id: 't-conc', engine: 'xray', localPort: 10911 }],
    });
    stack.manager.importSubscription('main', NODE_A, { nowMs: 1000 });
    const host = createVpnRuntimeHost({
      bridge: stack.gateway,
      runtime: stack.processRuntime,
      fetcher: () => new Promise((res) => {
        markFetchStarted();
        releaseFetch = () => res(NODE_B);
      }),
    });
    const refP = host.dispatch('refreshSubscription', { sourceId: 'main' }, { role: 'admin' });
    await fetchStarted;
    const startDuringRef = await host.dispatch('startTunnel', { tunnelId: 't-conc', config: { valid: true } }, { role: 'admin' });
    assert.equal(startDuringRef.http, 409);
    assert.equal(startDuringRef.body.code, 'OPERATION_IN_PROGRESS');
    releaseFetch();
    assert.equal((await refP).http, 200);
    await stack.stopAll();
  });

  test('selection & failover: anti-flapping, all-down fail-closed, recovery, and manual override precedence', () => {
    const mgr = new VpnSubscriptionManager({
      selectionPolicy: {
        mode: 'best_quality',
        minImprovementPoints: 8,
        minDwellMs: 30_000,
        cooldownMs: 30_000,
        failureThreshold: 2,
        recoveryThreshold: 1,
        failPolicy: 'fail_closed',
      },
    });
    const imp = mgr.importSubscription('main', `${NODE_A}\n${NODE_B}`, { nowMs: 1000 });
    const [idA, idB] = imp.addedIds;

    // Initial selection picks A
    mgr.updateProbes({
      [idA]: { ok: true, latencyMs: 45, lossPct: 0, jitterMs: 1, atMs: 1000 },
      [idB]: { ok: true, latencyMs: 46, lossPct: 0, jitterMs: 1, atMs: 1000 },
    }, { nowMs: 1000 });
    assert.equal(mgr.selectNow({ nowMs: 1000 }).selection.profileId, idA);

    // 20 rapid alternating small-margin samples -> zero flapping!
    let switches = 0;
    for (let i = 1; i <= 20; i++) {
      const t = 1000 + i * 1000;
      const aLat = i % 2 === 0 ? 45 : 48;
      const bLat = i % 2 === 0 ? 48 : 42;
      mgr.updateProbes({
        [idA]: { ok: true, latencyMs: aLat, lossPct: 0, jitterMs: 1, atMs: t },
        [idB]: { ok: true, latencyMs: bLat, lossPct: 0, jitterMs: 1, atMs: t },
      }, { nowMs: t });
      const sel = mgr.selectNow({ nowMs: t }).selection;
      if (sel.switched) switches++;
      assert.equal(sel.profileId, idA, `flapped on round ${i}`);
    }
    assert.equal(switches, 0);

    // Manual override beats strictly better automatic candidate
    mgr.updateProbes({
      [idA]: { ok: true, latencyMs: 25, lossPct: 0, jitterMs: 1, atMs: 40_000 },
      [idB]: { ok: true, latencyMs: 120, lossPct: 0, jitterMs: 4, atMs: 40_000 },
    }, { nowMs: 40_000 });
    const manual = mgr.setManualOverride(idB, { nowMs: 40_000 });
    assert.equal(manual.profileId, idB);
    assert.match(String(manual.reason), /manual/i);

    // Clear manual override -> returns cleanly to better profile A
    const autoBack = mgr.setManualOverride(null, { nowMs: 80_000 });
    assert.equal(autoBack.profileId, idA);

    // Both profiles fail repeatedly -> NO_CANDIDATE + block_fail_closed (zero direct WAN leak)
    for (const t of [81_000, 82_000, 83_000]) {
      mgr.updateProbes({
        [idA]: { ok: false, latencyMs: null, lossPct: 100, atMs: t },
        [idB]: { ok: false, latencyMs: null, lossPct: 100, atMs: t },
      }, { nowMs: t });
      mgr.selectNow({ nowMs: t });
    }
    const downSel = mgr.getCurrentSelection();
    assert.equal(downSel.profileId, null);
    assert.equal(downSel.egressAction, 'block_fail_closed');

    // One healthy profile returns -> automatic recovery picks B with healthy state
    mgr.updateProbes({
      [idB]: { ok: true, latencyMs: 60, lossPct: 0, jitterMs: 2, atMs: 85_000 },
    }, { nowMs: 85_000 });
    const recSel = mgr.selectNow({ nowMs: 85_000 }).selection;
    assert.equal(recSel.profileId, idB);
    assert.equal(recSel.egressAction, 'forward_vpn');
    assert.ok(recSel.reason && recSel.reason.length > 0);
  });

  test('resource envelopes: minimal, balanced, and performance stay explicitly INFERRED (not D5H hardware claims)', () => {
    assert.deepEqual(Object.keys(MODEM_RESOURCE_PROFILES).sort(), ['balanced', 'minimal', 'performance']);
    for (const p of Object.values(MODEM_RESOURCE_PROFILES)) {
      assert.equal(p.evidenceLabel, 'INFERRED');
      assert.ok(p.maxConcurrentTunnels >= 2 && p.targetRamMb >= 64);
    }
    assert.ok(MODEM_RESOURCE_PROFILES.minimal.targetRamMb < MODEM_RESOURCE_PROFILES.balanced.targetRamMb);
    assert.ok(MODEM_RESOURCE_PROFILES.balanced.targetRamMb < MODEM_RESOURCE_PROFILES.performance.targetRamMb);
  });
}

module.exports = { registerStressResilienceTests };
