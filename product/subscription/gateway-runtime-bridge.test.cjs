// LAB_ONLY tests: P3 (auto resource profile selection) & P4 (Unified VPN Gateway Bridge).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { VpnGroupManager } = require('./groups-policies.cjs');
const { MultiTunnelManager } = require('./runtime-manager.cjs');
const { IranGeoRouter } = require('./iran-router.cjs');
const { selectModemProfileByRam, createUnifiedVpnGateway } = require('./gateway-runtime-bridge.cjs');

const UUID = '88888888-9999-4000-8000-222222222222';
const PBK = 'K'.repeat(43);
const NODE = `vless://${UUID}@edge.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=edge.example.com#US-Main`;

test('P3: selectModemProfileByRam picks conservative minimal envelope when RAM is unverified', () => {
  assert.equal(selectModemProfileByRam(null).name, 'minimal');
  assert.equal(selectModemProfileByRam(192).name, 'minimal');
  assert.equal(selectModemProfileByRam(384).name, 'balanced');
  assert.equal(selectModemProfileByRam(628).name, 'performance');
});

test('P4: unified gateway bridge connects muse-contract, runtime, geo, groups, and quota ledger', async () => {
  const manager = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
  const groupManager = new VpnGroupManager();
  const runtimeManager = new MultiTunnelManager();
  const geoRouter = new IranGeoRouter();

  const imp = manager.importSubscription('main', NODE, { nowMs: 1000 });
  const pid = imp.addedIds[0];
  manager.updateProbes({ [pid]: { ok: true, latencyMs: 50, lossPct: 0, jitterMs: 2, atMs: 1000 } }, { nowMs: 1000 });
  groupManager.createGroup({ id: 'grp_us', mode: 'best_quality', memberIds: [pid] });

  runtimeManager.register({
    id: 't1', engine: 'xray', localPort: 10850, routingId: 'r1',
    validateConfig: (c) => (c && c.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
    spawnProcess: async () => ({ pid: 4242, async stop() {} }),
    checkConnectivity: async () => ({ ok: true }),
  });

  const gw = createUnifiedVpnGateway({
    manager, groupManager, runtimeManager, geoRouter,
    confirmedRamMb: 628,
    serviceRules: [{ service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us' }],
    defaultGroupId: 'grp_us',
  });
  assert.equal(gw.resourceProfile.name, 'performance');

  // Viewer blocked on runtime mutations
  assert.equal((await gw.dispatch('startTunnel', { tunnelId: 't1', config: { valid: true } }, { role: 'viewer' })).code, 'ADMIN_REQUIRED');
  // Admin starts, safe update rejects bad config while keeping tunnel alive, records traffic, evaluates policy
  assert.equal((await gw.dispatch('startTunnel', { tunnelId: 't1', config: { valid: true } }, { role: 'admin', nowMs: 1000 })).ok, true);
  const badUpd = await gw.dispatch('safeConfigUpdate', { tunnelId: 't1', config: { valid: false } }, { role: 'admin', nowMs: 1000 });
  assert.equal(badUpd.ok, false);
  assert.equal(badUpd.data.keptRunning, true);

  // First snapshot is a baseline (lifetime counters must not count as today);
  // the delta to the second snapshot is what accounting records.
  await gw.dispatch('recordTraffic', { deviceId: 'dev1', counters: { down4: 1000, up4: 200, down6: 500, up6: 100 }, sampleId: 'p4-1' }, { role: 'admin', nowMs: 1000 });
  await gw.dispatch('recordTraffic', { deviceId: 'dev1', counters: { down4: 2000, up4: 400, down6: 1000, up6: 200 }, sampleId: 'p4-2' }, { role: 'admin', nowMs: 1000 });
  const acct = await gw.dispatch('getTrafficAccounting', { deviceId: 'dev1' }, { role: 'viewer', nowMs: 1000 });
  assert.equal(acct.data.day.totalBytes, 1800);

  const ir = await gw.dispatch('evaluatePolicy', { deviceId: 'dev1', domain: 'portal.bank.example.ir' }, { role: 'viewer', nowMs: 1000 });
  assert.equal(ir.data.action, 'direct');

  const gem = await gw.dispatch('evaluatePolicy', { deviceId: 'dev1', service: 'gemini', domain: 'api.example.org' }, { role: 'viewer', nowMs: 1000 });
  assert.equal(gem.data.action, 'forward_vpn');
  assert.equal(gem.data.profileId, pid);

  // Stop cleanly
  assert.equal((await gw.dispatch('stopTunnel', { tunnelId: 't1' }, { role: 'admin', nowMs: 1000 })).data.state, 'STOPPED');
});

test('HN-N2 contract: unified envelope, RBAC/invalid-role blocking, public candidates API, and explicit in-memory accounting', async () => {
  const manager = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
  const groupManager = new VpnGroupManager();
  const runtimeManager = new MultiTunnelManager();
  const geoRouter = new IranGeoRouter();

  const imp = manager.importSubscription('main', NODE, { nowMs: 1000 });
  const pid = imp.addedIds[0];
  manager.updateProbes({ [pid]: { ok: true, latencyMs: 42, lossPct: 0, jitterMs: 1, atMs: 1000 } }, { nowMs: 1000 });
  groupManager.createGroup({ id: 'grp_us', mode: 'best_quality', memberIds: [pid] });

  let spawns = 0;
  runtimeManager.register({
    id: 't1', engine: 'xray', localPort: 10851, routingId: 'r1',
    validateConfig: (c) => (c && c.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
    spawnProcess: async () => { spawns += 1; return { pid: 5000 + spawns, async stop() {} }; },
    checkConnectivity: async () => ({ ok: true }),
  });

  const gw = createUnifiedVpnGateway({
    manager, groupManager, runtimeManager, geoRouter,
    serviceRules: [{ service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us' }],
    defaultGroupId: 'grp_us',
  });

  // Explicit version & accounting persistence metadata
  assert.equal(gw.contractVersion, '1.1.0');
  assert.equal(gw.baseContractVersion, '1.0.0');
  assert.equal(gw.accounting.persistence, 'in_memory');
  assert.equal(gw.accounting.authoritative, false);

  // Public getEvaluatedCandidates() must not expose rawNode/secrets
  const pub = manager.getEvaluatedCandidates({ nowMs: 1000 });
  assert.equal(pub.length, 1);
  assert.equal('rawNode' in pub[0], false);
  assert.equal('unknownParams' in pub[0].profile, false);
  assert.equal(pub[0].profile.profileId, pid);

  // Missing ctx / omitted role defaults to viewer: viewer ops succeed, admin ops fail with ADMIN_REQUIRED and no mutation
  const noCtxEval = await gw.dispatch('evaluatePolicy', { deviceId: 'dev1', service: 'gemini', domain: 'api.example.org' });
  assert.equal(noCtxEval.ok, true);
  assert.equal(noCtxEval.contractVersion, '1.1.0');
  assert.equal(noCtxEval.op, 'evaluatePolicy');
  const noCtxStart = await gw.dispatch('startTunnel', { tunnelId: 't1', config: { valid: true } });
  assert.equal(noCtxStart.ok, false);
  assert.equal(noCtxStart.contractVersion, '1.1.0');
  assert.equal(noCtxStart.op, 'startTunnel');
  assert.equal(noCtxStart.code, 'ADMIN_REQUIRED');

  // Null ctx handled safely without throwing
  const nullCtxAcct = await gw.dispatch('getTrafficAccounting', { deviceId: 'dev1' }, null);
  assert.equal(nullCtxAcct.ok, true);
  assert.equal(nullCtxAcct.data.persistence, 'in_memory');
  assert.equal(nullCtxAcct.data.authoritative, false);

  // Explicit invalid roles must return AUTH_REQUIRED on ALL operations (native & delegated) with zero mutations
  for (const badRole of [null, '', 'guest', 'root', 123]) {
    const rStart = await gw.dispatch('startTunnel', { tunnelId: 't1', config: { valid: true } }, { role: badRole });
    assert.equal(rStart.code, 'AUTH_REQUIRED');
    assert.equal(rStart.contractVersion, '1.1.0');
    assert.equal(rStart.op, 'startTunnel');

    const rRec = await gw.dispatch('recordTraffic', { deviceId: 'dev1', counters: { down4: 500, up4: 0, down6: 0, up6: 0 } }, { role: badRole });
    assert.equal(rRec.code, 'AUTH_REQUIRED');

    const rEval = await gw.dispatch('evaluatePolicy', { deviceId: 'dev1' }, { role: badRole });
    assert.equal(rEval.code, 'AUTH_REQUIRED');

    const rSub = await gw.dispatch('addSubscription', { sourceId: 'bad', text: NODE }, { role: badRole });
    assert.equal(rSub.code, 'AUTH_REQUIRED');
    assert.equal(rSub.contractVersion, '1.0.0');
    assert.equal(rSub.op, 'addSubscription');

    const rList = await gw.dispatch('listProfiles', {}, { role: badRole });
    assert.equal(rList.code, 'AUTH_REQUIRED');
    assert.equal(rList.contractVersion, '1.0.0');
  }
  assert.equal(spawns, 0);
  assert.equal((await gw.dispatch('getTrafficAccounting', { deviceId: 'dev1' }, { role: 'viewer' })).data.day.totalBytes, 0);
  assert.equal((await gw.dispatch('listSubscriptions', {}, { role: 'viewer' })).data.length, 1);

  // Viewer blocked on every mutating bridge-native op with ADMIN_REQUIRED
  for (const mutOp of ['startTunnel', 'stopTunnel', 'restartTunnel', 'safeConfigUpdate', 'rollbackTunnel', 'recordTraffic']) {
    const denied = await gw.dispatch(mutOp, { tunnelId: 't1', deviceId: 'dev1', config: { valid: true } }, { role: 'viewer' });
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'ADMIN_REQUIRED');
    assert.equal(denied.contractVersion, '1.1.0');
    assert.equal(denied.op, mutOp);
  }
  assert.equal(spawns, 0);

  // Legacy delegated ops preserve contractVersion 1.0.0 and op envelope
  const legacyList = await gw.dispatch('listProfiles', {}, { role: 'viewer', nowMs: 1000 });
  assert.equal(legacyList.ok, true);
  assert.equal(legacyList.contractVersion, '1.0.0');
  assert.equal(legacyList.op, 'listProfiles');

  const unk = await gw.dispatch('doesNotExist', {}, { role: 'admin' });
  assert.equal(unk.ok, false);
  assert.equal(unk.contractVersion, '1.0.0');
  assert.equal(unk.op, 'doesNotExist');
  assert.equal(unk.code, 'UNKNOWN_OPERATION');

  // Verify bridge calls public getEvaluatedCandidates(), never private _candidates() directly
  const origPub = manager.getEvaluatedCandidates.bind(manager);
  let publicCalls = 0;
  manager.getEvaluatedCandidates = (...args) => { publicCalls += 1; return origPub(...args); };
  const origPriv = manager._candidates.bind(manager);
  let privCalledDirectlyFromBridge = false;
  manager._candidates = (...args) => {
    const immediateCaller = (new Error().stack || '').split('\n')[2] || '';
    if (immediateCaller.includes('gateway-runtime-bridge.cjs')) privCalledDirectlyFromBridge = true;
    return origPriv(...args);
  };
  const pol = await gw.dispatch('evaluatePolicy', { deviceId: 'dev1', service: 'gemini', domain: 'api.example.org' }, { role: 'viewer', nowMs: 1000 });
  assert.equal(pol.ok, true);
  assert.equal(publicCalls, 1);
  assert.equal(privCalledDirectlyFromBridge, false);

  // recordTraffic returns explicit in-memory markers alongside totals
  await gw.dispatch('recordTraffic', { deviceId: 'dev1', counters: { down4: 0, up4: 0, down6: 0, up6: 0 }, sampleId: 'n2-base' }, { role: 'admin', nowMs: 1000 });
  const rec = await gw.dispatch('recordTraffic', { deviceId: 'dev1', counters: { down4: 100, up4: 50, down6: 0, up6: 0 }, sampleId: 'n2-1' }, { role: 'admin', nowMs: 1000 });
  assert.equal(rec.ok, true);
  assert.equal(rec.contractVersion, '1.1.0');
  assert.equal(rec.op, 'recordTraffic');
  assert.equal(rec.data.persistence, 'in_memory');
  assert.equal(rec.data.authoritative, false);
  assert.equal(rec.data.day.totalBytes, 150);
});
