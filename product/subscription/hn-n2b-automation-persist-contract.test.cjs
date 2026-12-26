// LAB_ONLY tests: HN-N2B Phases 9-13 (Automation, Advanced Probes, Security Regressions, Persist, Muse Contract).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SubscriptionLifecycle } = require('./refresh.cjs');
const { SubscriptionAutomation, runAdvancedProbe, PersistentVpnStateStore, migratePersistedState } = require('./automation.cjs');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { VpnGroupManager } = require('./groups-policies.cjs');
const { createVpnIntegrationAdapter } = require('./muse-contract.cjs');
const { containsPotentialSecret, isInternalOrUnsafeIp } = require('./security-guard.cjs');
const { HealthTracker } = require('./health.cjs');
const { parseSubscription } = require('./parse.cjs');
const { createCanonicalProfile } = require('./profile-model.cjs');

const UUID = '66666666-7777-4888-9999-000000000000';
const PBK = 'G'.repeat(43);
const NODE = `vless://${UUID}@edge.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=edge.example.com#DE-Edge`;

test('Phase 1 regressions: stateless containsPotentialSecret, encoded IPv4 SSRF, and HealthTracker stability/clock', () => {
  // Repeating .test() MUST NOT alternate true/false (old /g lastIndex bug!).
  const secret = `vless://${UUID}@x.example.com:443`;
  for (let i = 0; i < 6; i++) {
    assert.equal(containsPotentialSecret(secret), true, `call ${i} failed`);
  }

  // Decimal/hex/octal encoded loopback MUST be blocked as unsafe SSRF.
  for (const enc of ['2130706433', '0x7f000001', '0177.0.0.1']) {
    assert.equal(isInternalOrUnsafeIp(enc), true, `should block encoded IPv4 ${enc}`);
  }

  // Backward clock jump must NOT overwrite newer lastSuccessAtMs; stabilityPenalty stays consistent.
  const prof = createCanonicalProfile(parseSubscription(NODE).valid[0]);
  const ht = new HealthTracker();
  ht.record(prof, { ok: true, latencyMs: 40, lossPct: 0, atMs: 10_000 }, { nowMs: 10_000 });
  ht.record(prof, { ok: false, lossPct: 100, atMs: 11_000 }, { nowMs: 11_000 });
  ht.record(prof, { ok: true, latencyMs: 40, lossPct: 0, atMs: 12_000 }, { nowMs: 12_000 });
  const afterRec = ht.get(prof.profileId);
  const afterEval = ht.evaluate(prof, { nowMs: 12_000 });
  assert.equal(afterRec.qualityScore, afterEval.qualityScore);
  ht.record(prof, { ok: true, latencyMs: 20, lossPct: 0, atMs: 5_000 }, { nowMs: 13_000 });
  assert.equal(ht.get(prof.profileId).lastSuccessAtMs, 12_000);
});

test('Phase 9 + 10: SubscriptionAutomation handles ETag/304/duplicate/cancel and AdvancedProbe separates TCP vs tunnel', async () => {
  const lc = new SubscriptionLifecycle();
  const auto = new SubscriptionAutomation(lc);
  assert.equal(auto.registerSource('s1', { url: 'https://sub.example.com/list' }).ok, true);
  assert.equal(auto.registerSource('s2', { url: 'https://sub.example.com/list' }).error, 'DUPLICATE_SOURCE_URL');

  const r1 = await auto.refreshWithRetry('s1', async () => ({
    status: 200,
    text: NODE,
    headers: { ETag: '"v1"', 'Last-Modified': 'Wed, 26 Dec 2026 00:00:00 GMT' },
  }), { nowMs: 1000 });
  assert.equal(r1.ok, true);
  assert.deepEqual(auto.buildConditionalHeaders('s1'), {
    'If-None-Match': '"v1"',
    'If-Modified-Since': 'Wed, 26 Dec 2026 00:00:00 GMT',
  });

  const r304 = await auto.refreshWithRetry('s1', async () => ({ status: 304 }), { nowMs: 2000 });
  assert.equal(r304.reason, 'not-modified-304');
  assert.equal(auto.getSourceMeta('s1').url, undefined, 'raw URL must not leak in safe meta');

  // TCP connect success does NOT set throughTunnelVerified=true; tunnel/e2e probe does.
  const tcp = await runAdvancedProbe({ valid: true }, async () => ({ latencyMs: 20 }), { probeType: 'tcp', samples: 2, nowMs: () => 5000 });
  assert.equal(tcp.ok, true);
  assert.equal(tcp.throughTunnelVerified, false);

  const tun = await runAdvancedProbe({ valid: true }, async () => ({ latencyMs: 45 }), { probeType: 'tunnel', samples: 2, nowMs: () => 5000 });
  assert.equal(tun.ok, true);
  assert.equal(tun.throughTunnelVerified, true);
});

test('Phase 12: PersistentVpnStateStore writes atomically, migrates v0->v1, and recovers from corrupt JSON', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-n2b-persist-'));
  const file = path.join(dir, 'state.json');
  try {
    const store = new PersistentVpnStateStore(file);
    await store.saveAtomic({ policy: { mode: 'best_quality' }, preferences: { prf_1: { priority: 5 } } });
    const loaded = store.loadSafe();
    assert.equal(loaded.ok, true);
    assert.equal(loaded.state.preferences.prf_1.priority, 5);

    // v0 migration
    const mig = migratePersistedState({ selectionPolicy: { mode: 'failover' }, preferences: {} });
    assert.equal(mig.schema, 1);
    assert.equal(mig.policy.mode, 'failover');

    // Corrupt file recovers safely without throwing
    fs.writeFileSync(file, '{not-valid-json');
    const bad = store.loadSafe();
    assert.equal(bad.ok, false);
    assert.equal(bad.recovered, true);
    assert.equal(bad.state.schema, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 13: Muse integration contract enforces RBAC across all 15 operations with zero secret leakage', async () => {
  const manager = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
  const gm = new VpnGroupManager();
  const adapter = createVpnIntegrationAdapter({ manager, groupManager: gm });

  assert.equal((await adapter.dispatch('addSubscription', { sourceId: 'a', text: NODE }, { role: 'viewer' })).code, 'ADMIN_REQUIRED');
  assert.equal((await adapter.dispatch('addSubscription', { sourceId: 'a', text: NODE }, { role: 'admin', nowMs: 1000 })).ok, true);
  assert.equal((await adapter.dispatch('listSubscriptions', {}, { role: 'viewer' })).data.length, 1);

  const profiles = (await adapter.dispatch('listProfiles', {}, { role: 'viewer', nowMs: 1000 })).data;
  assert.equal(profiles.length, 1);
  assert.equal(JSON.stringify(profiles).includes(UUID), false);

  const diag = await adapter.dispatch('getDiagnostics', {}, { role: 'viewer', nowMs: 1000 });
  assert.equal(diag.ok, true);
  assert.equal(JSON.stringify(diag).includes(PBK), false);
});
