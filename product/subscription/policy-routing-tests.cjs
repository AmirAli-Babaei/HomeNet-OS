// LAB_ONLY: Deterministic tests for WP1–WP5 Advanced VPN Policy & Intelligent Routing.
// Invoked from runtime-activation.test.cjs (zero ci.yml edits required!).
'use strict';

const assert = require('node:assert/strict');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { VpnGroupManager } = require('./groups-policies.cjs');
const { MultiTunnelManager } = require('./runtime-manager.cjs');
const { IranGeoRouter } = require('./iran-router.cjs');
const { SubscriptionAutomation } = require('./automation.cjs');
const { createUnifiedVpnGateway } = require('./gateway-runtime-bridge.cjs');
const {
  US_EGRESS_DEFAULT_SERVICES,
  POLICY_PLANES,
  createUsEgressGroup,
  detectPolicyConflicts,
  evaluateGroupWithFailback,
  evaluateEffectivePolicy,
  compilePolicyRouting,
  applyCompiledPolicy,
  planScheduledRefreshes,
} = require('./policy-compiler.cjs');

const PBK = 'K'.repeat(43);
const node = (c, host, port, name) =>
  `vless://${c.repeat(8)}-${c.repeat(4)}-4${c.repeat(3)}-8${c.repeat(3)}-${c.repeat(12)}@${host}:${port}?type=tcp&security=reality&pbk=${PBK}&sni=${host}#${name}`;

const US_1 = node('1', 'us1.example.com', 443, 'US-Primary');
const US_2 = node('2', 'us2.example.com', 443, 'US-Backup');
const DE_1 = node('3', 'de1.example.com', 443, 'DE-Fast');

function registerPolicyRoutingTests(test) {
  test('WP1: device/group/guest/unknown/service/domain/IPv4/IPv6 CIDR precedence and conflict detection', () => {
    const mgr = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
    const grp = new VpnGroupManager();
    const geo = new IranGeoRouter(undefined, {
      customDirect: ['direct-override.example.com'],
      customProxy: ['direct-override.example.com'],
      customBlock: ['blocked.example.com'],
    });
    const imp = mgr.importSubscription('main', `${US_1}\n${US_2}`, { nowMs: 1000 });
    const [us1, us2] = imp.addedIds;
    mgr.updateProbes({
      [us1]: { ok: true, latencyMs: 40, lossPct: 0, jitterMs: 1, atMs: 1000 },
      [us2]: { ok: true, latencyMs: 60, lossPct: 0, jitterMs: 2, atMs: 1000 },
    }, { nowMs: 1000 });
    createUsEgressGroup(grp, [us1, us2]);

    const deviceRules = [
      { targetType: 'device', targetId: 'tv', action: 'direct' },
      { targetType: 'device', targetId: 'tv', service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us_egress' },
      { targetType: 'guest', targetId: 'guest', action: 'block' },
      { targetType: 'unknown', targetId: 'unknown', action: 'block' },
    ];
    const serviceRules = [
      { service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us_egress' },
      { service: 'gaming', action: 'direct' },
      { service: 'missing_grp', action: 'vpn_group', vpnGroupId: 'nope' },
    ];
    const byId = new Map(mgr.getEvaluatedCandidates({ nowMs: 1000 }).map((c) => [c.profile.profileId, c]));

    // Conflicts detected (geo direct/proxy overlap, device override precedence, missing group)
    const conf = detectPolicyConflicts({ deviceRules, serviceRules, geoRouter: geo, knownGroupIds: new Set(grp.groups.keys()) });
    assert.equal(conf.ok, false);
    assert.ok(conf.conflicts.some((c) => c.error === 'GEO_DIRECT_PROXY_CONFLICT'));
    assert.ok(conf.conflicts.some((c) => c.scope === 'precedence_override'));
    assert.ok(conf.errors.some((e) => e.error === 'MISSING_VPN_GROUP'));

    // TV general -> direct; TV gemini -> vpn_required override!
    const tvGen = evaluateEffectivePolicy({ deviceId: 'tv', service: 'general', deviceRules, serviceRules, groupManager: grp, candidatesById: byId, geoRouter: geo });
    assert.equal(tvGen.action, 'direct');
    assert.equal(tvGen.policyStatus, POLICY_PLANES.COMPUTED);
    assert.equal(tvGen.applied, false);
    assert.equal(tvGen.verified, false);

    const tvGem = evaluateEffectivePolicy({ deviceId: 'tv', service: 'gemini', deviceRules, serviceRules, groupManager: grp, candidatesById: byId, geoRouter: geo });
    assert.equal(tvGem.action, 'forward_vpn');
    assert.equal(tvGem.groupId, 'grp_us_egress');
    assert.equal(tvGem.countryVerified, false);

    // Guest & unknown -> blocked
    assert.equal(evaluateEffectivePolicy({ isGuest: true, deviceRules, serviceRules, groupManager: grp, candidatesById: byId }).action, 'block');
    assert.equal(evaluateEffectivePolicy({ isUnknown: true, deviceRules, serviceRules, groupManager: grp, candidatesById: byId }).action, 'block');

    // Iran bank domain & IPv4/IPv6 CIDR -> direct
    assert.equal(evaluateEffectivePolicy({ domain: 'portal.bank.example.ir', geoRouter: geo, groupManager: grp, candidatesById: byId }).action, 'direct');
    assert.equal(evaluateEffectivePolicy({ domain: 'blocked.example.com', geoRouter: geo, groupManager: grp, candidatesById: byId }).action, 'block');
    assert.equal(evaluateEffectivePolicy({ ip: '198.51.100.42', geoRouter: geo, groupManager: grp, candidatesById: byId, defaultGroupId: 'grp_us_egress' }).action, 'direct');
    // Non-IR IPv6 defaults to fail-closed VPN group when configured
    assert.equal(evaluateEffectivePolicy({ ip: '2001:db8::1', geoRouter: geo, groupManager: grp, candidatesById: byId, defaultGroupId: 'grp_us_egress' }).action, 'forward_vpn');
  });

  test('WP2: US Egress group, controlled failback, resource budget, and fail_closed vs explicit direct fallback', () => {
    assert.ok(US_EGRESS_DEFAULT_SERVICES.includes('gemini'));
    assert.ok(US_EGRESS_DEFAULT_SERVICES.includes('spotify'));
    assert.ok(US_EGRESS_DEFAULT_SERVICES.includes('youtube_music'));

    const mgr = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
    const grp = new VpnGroupManager();
    const imp = mgr.importSubscription('main', `${US_1}\n${US_2}\n${DE_1}`, { nowMs: 1000 });
    const [us1, us2] = imp.addedIds;
    const created = createUsEgressGroup(grp, [us1, us2]);
    assert.equal(created.ok, true);
    assert.equal(created.countryVerified, false);

    // Budget cap prevents opening new tunnel when activeTunnelCount >= maxConcurrentTunnels
    mgr.updateProbes({ [us1]: { ok: true, latencyMs: 50, lossPct: 0, jitterMs: 1, atMs: 1000 } }, { nowMs: 1000 });
    let byId = new Map(mgr.getEvaluatedCandidates({ nowMs: 1000 }).map((c) => [c.profile.profileId, c]));
    const capped = evaluateGroupWithFailback({
      groupId: 'grp_us_egress', groupManager: grp, candidatesById: byId, maxConcurrentTunnels: 2, activeTunnelCount: 2,
    });
    assert.equal(capped.ok, false);
    assert.equal(capped.reason, 'max-concurrent-tunnels-reached');
    assert.equal(capped.fallbackState, 'block_fail_closed');

    // Initial pick succeeds -> us1
    const first = evaluateGroupWithFailback({ groupId: 'grp_us_egress', groupManager: grp, candidatesById: byId, nowMs: 1000, maxConcurrentTunnels: 2, activeTunnelCount: 0 });
    assert.equal(first.selectedProfileId, us1);

    // Slight improvement within dwell window -> held on us1 (anti-flapping failback)
    mgr.updateProbes({
      [us1]: { ok: true, latencyMs: 50, lossPct: 0, jitterMs: 1, atMs: 5000 },
      [us2]: { ok: true, latencyMs: 42, lossPct: 0, jitterMs: 1, atMs: 5000 },
    }, { nowMs: 5000 });
    byId = new Map(mgr.getEvaluatedCandidates({ nowMs: 5000 }).map((c) => [c.profile.profileId, c]));
    const held = evaluateGroupWithFailback({
      groupId: 'grp_us_egress', groupManager: grp, candidatesById: byId, nowMs: 5000, lastSwitchAtMs: 1000, minDwellMs: 30_000, minImprovementPoints: 10,
    });
    assert.equal(held.selectedProfileId, us1);
    assert.equal(held.switched, false);

    // All members down -> default fail_closed blocks; explicit fail_open allows direct fallback ONLY when not vpn_required
    for (const t of [6000, 7000, 8000]) {
      mgr.updateProbes({
        [us1]: { ok: false, latencyMs: null, lossPct: 100, atMs: t },
        [us2]: { ok: false, latencyMs: null, lossPct: 100, atMs: t },
      }, { nowMs: t });
    }
    byId = new Map(mgr.getEvaluatedCandidates({ nowMs: 8000 }).map((c) => [c.profile.profileId, c]));
    const fc = evaluateEffectivePolicy({ service: 'general', groupManager: grp, candidatesById: byId, defaultGroupId: 'grp_us_egress', failPolicy: 'fail_closed' });
    assert.equal(fc.action, 'block');
    assert.equal(fc.fallbackState, 'block_fail_closed');

    const fo = evaluateEffectivePolicy({ service: 'general', groupManager: grp, candidatesById: byId, defaultGroupId: 'grp_us_egress', failPolicy: 'fail_open' });
    assert.equal(fo.action, 'direct');
    assert.equal(fo.fallbackState, 'direct_fallback_explicit');

    const reqStillBlocked = evaluateEffectivePolicy({
      service: 'gemini',
      serviceRules: [{ service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us_egress' }],
      groupManager: grp,
      candidatesById: byId,
      failPolicy: 'fail_open',
    });
    assert.equal(reqStillBlocked.action, 'block');
    assert.equal(reqStillBlocked.fallbackState, 'block_fail_closed');
  });

  test('WP3: multi-subscription scheduled refresh planning with conditional headers', () => {
    const mgr = new VpnSubscriptionManager();
    const auto = new SubscriptionAutomation(mgr.lifecycle);
    auto.registerSource('s1', { url: 'https://sub1.example.com/list', intervalMs: 60_000 });
    auto.registerSource('s2', { url: 'https://sub2.example.com/list', intervalMs: 300_000 });
    auto.meta.get('s1').etag = '"v1"';
    auto.meta.get('s1').lastSuccessAtMs = 10_000;
    auto.meta.get('s2').lastSuccessAtMs = 10_000;

    const dueAt100k = planScheduledRefreshes(auto, 100_000);
    assert.equal(dueAt100k.length, 1);
    assert.equal(dueAt100k[0].sourceId, 's1');
    assert.equal(dueAt100k[0].conditionalHeaders['If-None-Match'], '"v1"');
  });

  test('WP4 & WP5: Xray/sing-box policy compilation, COMPUTED/APPLIED/VERIFIED separation, and bridge ops', async () => {
    const mgr = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
    const grp = new VpnGroupManager();
    const rtMgr = new MultiTunnelManager();
    const geo = new IranGeoRouter();
    const imp = mgr.importSubscription('main', US_1, { nowMs: 1000 });
    const us1 = imp.addedIds[0];
    mgr.updateProbes({ [us1]: { ok: true, latencyMs: 35, lossPct: 0, jitterMs: 1, atMs: 1000 } }, { nowMs: 1000 });
    createUsEgressGroup(grp, [us1]);

    let healthOk = false;
    rtMgr.register({
      id: 't-pol', engine: 'xray', localPort: 10921,
      validateConfig: (c) => (c && c.valid ? { ok: true } : { ok: false, error: 'config-invalid' }),
      spawnProcess: async () => ({ pid: 6161, async stop() {} }),
      checkConnectivity: async () => (healthOk ? { ok: true, latencyMs: 4.2 } : { ok: false }),
    });

    const eff = evaluateEffectivePolicy({
      deviceId: 'laptop', service: 'gemini',
      serviceRules: [{ service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us_egress' }],
      groupManager: grp,
      candidatesById: new Map(mgr.getEvaluatedCandidates({ nowMs: 1000 }).map((c) => [c.profile.profileId, c])),
      geoRouter: geo,
      killSwitch: true,
      blockUdp443: true,
      blockIpv6Leak: true,
    });
    const xrComp = compilePolicyRouting(eff, { engine: 'xray', geoRouter: geo });
    const sbComp = compilePolicyRouting(eff, { engine: 'singbox', geoRouter: geo });
    assert.equal(xrComp.applied.status, POLICY_PLANES.NOT_APPLIED);
    assert.equal(xrComp.verified.status, POLICY_PLANES.UNVERIFIED);
    assert.equal(xrComp.hnN4Handoff.udp443Policy, 'block');
    assert.equal(xrComp.hnN4Handoff.needsKillSwitchNft, true);
    assert.ok(xrComp.compiledRouting.rules.some((r) => r.port === '443' && r.network === 'udp'));
    assert.ok(sbComp.compiledRouting.rules.some((r) => r.action === 'reject' && Array.isArray(r.ip_cidr) && r.ip_cidr[0] === '::/0'));

    // Validation fails -> NOT applied, NOT verified
    const failApply = await applyCompiledPolicy({
      compiled: xrComp, engineConfig: { valid: false }, runtime: rtMgr.get('t-pol'), validateConfig: (c) => ({ ok: Boolean(c.valid) }),
    });
    assert.equal(failApply.ok, false);
    assert.equal(failApply.applied.status, POLICY_PLANES.FAILED);
    assert.equal(failApply.verified.status, POLICY_PLANES.UNVERIFIED);

    // Bridge ops expose secret-free conflicts, compilePolicy, getGroupStatus, and enriched evaluatePolicy
    const gw = createUnifiedVpnGateway({
      manager: mgr, groupManager: grp, runtimeManager: rtMgr, geoRouter: geo,
      serviceRules: [{ service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us_egress' }],
      defaultGroupId: 'grp_us_egress',
    });
    const cRes = await gw.dispatch('getPolicyConflicts', {}, { role: 'viewer' });
    assert.equal(cRes.ok, true);
    assert.equal(cRes.contractVersion, '1.1.0');

    const gRes = await gw.dispatch('getGroupStatus', {}, { role: 'viewer' });
    assert.equal(gRes.ok, true);
    assert.equal(gRes.data[0].id, 'grp_us_egress');
    assert.equal(gRes.data[0].countryVerified, false);

    const pRes = await gw.dispatch('compilePolicy', { deviceId: 'laptop', service: 'gemini', engine: 'singbox', blockUdp443: true }, { role: 'viewer', nowMs: 1000 });
    assert.equal(pRes.ok, true);
    assert.equal(pRes.data.applied.status, POLICY_PLANES.NOT_APPLIED);
    assert.equal(pRes.data.verified.status, POLICY_PLANES.UNVERIFIED);
    assert.ok(!JSON.stringify(pRes.data).includes('11111111-1111'));
    assert.ok(!JSON.stringify(pRes.data).includes('vless://'));

    healthOk = true;
    const okApply = await applyCompiledPolicy({
      compiled: xrComp, engineConfig: { valid: true }, runtime: rtMgr.get('t-pol'), validateConfig: (c) => ({ ok: Boolean(c.valid) }),
    });
    assert.equal(okApply.applied.status, POLICY_PLANES.APPLIED);
    assert.equal(okApply.verified.status, POLICY_PLANES.VERIFIED);
    assert.equal(okApply.verified.trafficVerified, true);

    await rtMgr.stopAll();
  });
}

module.exports = { registerPolicyRoutingTests };
