// LAB_ONLY tests: HN-N2B Phases 4-8 (Runtime Manager, Multi-Tunnel, VPN Groups, Service & Device Policies).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RUNTIME_STATES, TunnelRuntime, MultiTunnelManager } = require('./runtime-manager.cjs');
const { VpnGroupManager, validateRoutingPolicies, resolveTrafficPolicy } = require('./groups-policies.cjs');
const { HEALTH_STATES } = require('./health.cjs');

function fakeProc(pid) {
  return { pid, stopped: false, async stop() { this.stopped = true; } };
}

test('Phase 4: TunnelRuntime keeps healthy LKG running on invalid config, bounds restarts, and requires connectivity probe', async () => {
  let nextPid = 100;
  let connectOk = true;
  const exitCbs = new Map();
  let now = 1000;
  const rt = new TunnelRuntime({
    id: 'tun-a',
    engine: 'xray',
    localPort: 10810,
    clock: () => now,
    policy: { maxRestartsInWindow: 2, restartWindowMs: 60_000, baseBackoffMs: 1000 },
    validateConfig: (cfg) => (cfg && cfg.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
    spawnProcess: async (_cfg, ctx) => {
      const pid = nextPid++;
      exitCbs.set(pid, ctx.onExit);
      return fakeProc(pid);
    },
    checkConnectivity: async () => ({ ok: connectOk, latencyMs: 35 }),
  });

  // Start good config -> CONNECTED only after connectivity probe passes
  const r1 = await rt.start({ valid: true, ver: 1 });
  assert.equal(r1.ok, true);
  assert.equal(rt.state, RUNTIME_STATES.CONNECTED);
  const firstPid = rt.pid;

  // Invalid new config MUST NOT stop running tunnel
  const bad = await rt.start({ valid: false });
  assert.equal(bad.ok, false);
  assert.equal(bad.keptRunning, true);
  assert.equal(rt.state, RUNTIME_STATES.CONNECTED);
  assert.equal(rt.pid, firstPid);

  // Failed connectivity check on candidate rolls back to LKG
  connectOk = false;
  const rb = await rt.start({ valid: true, ver: 2 });
  assert.equal(rb.ok, false);
  assert.equal(rb.rolledBack, true);
  assert.equal(rt.activeConfig.ver, 1);

  // Unexpected crash of ACTIVE handle triggers bounded recovery with maxRestartsInWindow=2
  exitCbs.get(rt.pid)(rt.proc, 1, 'SIGSEGV');
  assert.equal(rt.state, RUNTIME_STATES.FAILED);
  assert.equal((await rt.recover()).ok, false);
  assert.equal((await rt.recover()).ok, false);
  const capped = await rt.recover();
  assert.equal(capped.error, 'max-restart-rate-exceeded');

  connectOk = true;
  await rt.stop();
  assert.equal(rt.state, RUNTIME_STATES.STOPPED);
});

test('Phase 5: MultiTunnelManager prevents port/routingId collisions and isolates Tunnel A crash from B', async () => {
  const mgr = new MultiTunnelManager();
  const make = (id, port, routingId) => ({
    id, localPort: port, routingId,
    validateConfig: () => ({ ok: true }),
    spawnProcess: async (_c, ctx) => ({ pid: port, onExit: ctx.onExit, async stop() {} }),
    checkConnectivity: async () => ({ ok: true }),
  });

  assert.equal(mgr.register(make('a', 10820, 'rt_a')).ok, true);
  assert.equal(mgr.register(make('b', 10820, 'rt_b')).error, 'PORT_COLLISION');
  assert.equal(mgr.register(make('c', 10821, 'rt_a')).error, 'ROUTING_ID_COLLISION');
  assert.equal(mgr.register(make('b', 10821, 'rt_b')).ok, true);

  await mgr.get('a').start({});
  await mgr.get('b').start({});
  mgr.get('a').proc.onExit(mgr.get('a').proc, 2, 'SIGKILL');
  assert.equal(mgr.get('a').state, RUNTIME_STATES.FAILED);
  assert.equal(mgr.get('b').state, RUNTIME_STATES.CONNECTED);
  await mgr.stopAll();
});

test('Phases 6-8: VPN Groups (shared profiles, 10 modes), Service & Device routing contracts (fail-closed)', () => {
  const gm = new VpnGroupManager();
  const mk = (id, lat, loss, score, country, priority = 100, state = HEALTH_STATES.HEALTHY) => ({
    profile: { profileId: id, enabled: true, validationStatus: 'VALID', country, priority },
    health: { state, qualityScore: score, lastProbe: { ok: true, latencyMs: lat, lossPct: loss } },
  });
  const pool = new Map([
    ['p_us', mk('p_us', 120, 0, 82, 'US', 20)],
    ['p_de', mk('p_de', 55, 0, 92, 'DE', 10)],
    ['p_fast_lossy', mk('p_fast_lossy', 30, 25, 45, 'NL', 50, HEALTH_STATES.DEGRADED)],
  ]);

  // Same profiles safely shared across multiple independent groups!
  assert.equal(gm.createFromTemplate('ai_us', 'ai_us', ['p_us', 'p_de']).ok, true);
  assert.equal(gm.createGroup({ id: 'rr_grp', mode: 'round_robin', memberIds: ['p_us', 'p_de'] }).ok, true);
  assert.equal(gm.createGroup({ id: 'loss_grp', mode: 'lowest_packet_loss', memberIds: ['p_us', 'p_fast_lossy'] }).ok, true);
  assert.equal(gm.createGroup({ id: 'dead_grp', mode: 'best_quality', memberIds: ['missing'] }).ok, true);

  assert.equal(gm.selectForGroup('ai_us', pool).selectedProfileId, 'p_us');
  assert.equal(gm.selectForGroup('loss_grp', pool).selectedProfileId, 'p_us');
  const rr1 = gm.selectForGroup('rr_grp', pool).selectedProfileId;
  const rr2 = gm.selectForGroup('rr_grp', pool).selectedProfileId;
  assert.notEqual(rr1, rr2);

  // Validation detects conflicts & missing groups
  const badPol = validateRoutingPolicies({
    serviceRules: [
      { service: 'gemini', action: 'vpn_required', vpnGroupId: 'no_such_group' },
      { service: 'gemini', action: 'direct' },
    ],
    knownGroupIds: new Set(['ai_us']),
  });
  assert.equal(badPol.ok, false);
  assert.equal(badPol.conflicts.length, 1);
  assert.equal(badPol.errors[0].error, 'MISSING_VPN_GROUP');

  // Combined Device + Service + Group resolver (Gemini->US, Gaming->Direct, Unknown->Fail-Closed)
  const serviceRules = [
    { service: 'gemini', action: 'vpn_required', vpnGroupId: 'ai_us' },
    { service: 'gaming', action: 'direct' },
  ];
  const deviceRules = [
    { targetType: 'device', targetId: 'dev_kids', action: 'block' },
    { targetType: 'unknown', targetId: 'unknown', action: 'vpn_required', vpnGroupId: 'dead_grp' },
  ];

  const rGem = resolveTrafficPolicy({ deviceId: 'dev_pc', service: 'gemini', deviceRules, serviceRules, groupManager: gm, candidatesById: pool });
  assert.equal(rGem.action, 'forward_vpn');
  assert.equal(rGem.profileId, 'p_us');
  assert.equal(rGem.leakGuards.killSwitch, true);

  const rGame = resolveTrafficPolicy({ deviceId: 'dev_pc', service: 'gaming', deviceRules, serviceRules, groupManager: gm, candidatesById: pool });
  assert.equal(rGame.action, 'direct');

  const rKids = resolveTrafficPolicy({ deviceId: 'dev_kids', service: 'gemini', deviceRules, serviceRules, groupManager: gm, candidatesById: pool });
  assert.equal(rKids.action, 'block');

  // No healthy member in dead_grp -> MUST fail-closed (block), NEVER leak direct!
  const rUnk = resolveTrafficPolicy({ isUnknown: true, service: 'general', deviceRules, serviceRules, groupManager: gm, candidatesById: pool });
  assert.equal(rUnk.action, 'block');
  assert.match(rUnk.reason, /vpn-fail-closed/);
});
