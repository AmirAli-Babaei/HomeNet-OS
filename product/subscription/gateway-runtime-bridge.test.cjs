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

  await gw.dispatch('recordTraffic', { deviceId: 'dev1', counters: { down4: 1000, up4: 200, down6: 500, up6: 100 } }, { role: 'admin', nowMs: 1000 });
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
