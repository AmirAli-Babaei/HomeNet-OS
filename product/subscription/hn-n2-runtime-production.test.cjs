// LAB_ONLY tests: HN-N2-RUNTIME (WP03 proxy protocols, WP14 modem profiles,
// WP06 Amor-compatible 32 KiB passive traffic growth, WP12 Iran Geo Router,
// WP19 500-cycle repeated refresh/failover/restart reliability suite).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getModemProfile, parseProxyUri, renderProxyOutbound } = require('./proxy-protocols.cjs');
const { MIN_BULK_GROWTH_BYTES, PassiveTrafficMonitor, classifyExtendedState } = require('./passive-health.cjs');
const { IranGeoRouter } = require('./iran-router.cjs');
const { VpnSubscriptionManager } = require('./manager.cjs');
const { createVpnIntegrationAdapter } = require('./muse-contract.cjs');

const UUID = '77777777-8888-4999-8000-111111111111';
const PBK = 'J'.repeat(43);
const NODE_A = `vless://${UUID}@a.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=a.example.com#DE-A`;
const NODE_B = `vless://${UUID}@b.example.com:443?type=tcp&security=reality&pbk=${PBK}&sni=b.example.com#US-B`;

test('WP03 + WP14: SOCKS5, HTTP/HTTPS Proxy, Direct, Block outbounds and modem resource profiles', () => {
  const s5 = parseProxyUri('socks5://u1:p1@proxy.example.com:1080');
  assert.equal(s5.ok, true);
  assert.equal(renderProxyOutbound(s5, { core: 'xray', xrayFormat: 'flat' }).protocol, 'socks');
  assert.equal(renderProxyOutbound(s5, { core: 'singbox' }).type, 'socks');

  const hp = parseProxyUri('https://user:pw@edge.example.com:8443');
  assert.equal(hp.tls, true);
  assert.equal(renderProxyOutbound(hp, { core: 'xray', xrayFormat: 'flat' }).streamSettings.security, 'tls');
  assert.equal(renderProxyOutbound(hp, { core: 'singbox' }).tls.enabled, true);

  assert.equal(renderProxyOutbound(parseProxyUri('direct://'), { core: 'xray' }).protocol, 'freedom');
  assert.equal(renderProxyOutbound(parseProxyUri('block://'), { core: 'singbox' }).type, 'block');
  assert.equal(parseProxyUri('ftp://bad.example.com').error, 'UNSUPPORTED_SCHEME');

  assert.equal(getModemProfile('minimal').maxConcurrentTunnels, 2);
  assert.equal(getModemProfile('balanced').maxConcurrentTunnels, 4);
  assert.equal(getModemProfile('performance').targetRamMb, 256);
});

test('WP06: PassiveTrafficMonitor mirrors Amor hn_core.py 32 KiB per-connection growth invariant', () => {
  const mon = new PassiveTrafficMonitor();
  assert.equal(MIN_BULK_GROWTH_BYTES, 32_768);

  // First unanswered probe only records baseline -> returns false!
  assert.equal(mon.checkBulkGrowth('t1', { 'c1': 500_000 }), false);
  // Header-only growth (+5 KB < 32 KiB) even with huge lifetime total -> returns false!
  assert.equal(mon.checkBulkGrowth('t1', { 'c1': 505_000 }), false);
  // Real bulk data growth (+40 KiB >= 32 KiB) -> returns true (forgives late probe)!
  assert.equal(mon.checkBulkGrowth('t1', { 'c1': 545_960 }), true);
  // Active probe succeeds -> clears baseline so next outage starts clean!
  mon.recordActiveSuccess('t1');
  assert.equal(mon.checkBulkGrowth('t1', { 'c1': 900_000 }), false);

  assert.equal(classifyExtendedState({ connecting: true }), 'CONNECTING');
  assert.equal(classifyExtendedState({ errorCategory: 'tls-failed' }), 'AUTH_FAILED');
  assert.equal(classifyExtendedState({ errorCategory: 'config-invalid' }), 'CONFIG_INVALID');
  assert.equal(classifyExtendedState({ recovering: true }), 'RECOVERING');
});

test('WP12: IranGeoRouter enforces precedence, IPv4/IPv6 CIDR, atomic update, and rollback', () => {
  const router = new IranGeoRouter({
    version: 'v1',
    categories: {
      'geosite-ir': ['ir', 'example.ir'],
      'geoip-ir': ['198.51.100.0/24', '2001:db8:1::/48'],
      bank: ['bank.example.ir'],
      gov: ['gov.example.ir'],
    },
  }, {
    customBlock: ['ads.bank.example.ir'],
    customDirect: ['direct.example.com'],
    customProxy: ['proxy.example.ir'],
  });

  assert.equal(router.matchDomain('ads.bank.example.ir').action, 'block');
  assert.equal(router.matchDomain('sub.direct.example.com').action, 'direct');
  assert.equal(router.matchDomain('proxy.example.ir').action, 'proxy');
  assert.equal(router.matchDomain('portal.bank.example.ir').reason, 'bank');
  assert.equal(router.matchDomain('evilbank.example.ir').reason, 'geosite-ir');
  assert.equal(router.matchDomain('global.example.org').action, 'proxy');
  assert.equal(router.matchIp('198.51.100.42').action, 'direct');
  assert.equal(router.matchIp('2001:db8:1::9').action, 'direct');
  assert.equal(router.matchIp('203.0.113.5').action, 'proxy');

  // Corrupt update leaves active DB completely untouched!
  const bad = router.updateProfile({ version: 'bad', categories: {} });
  assert.equal(bad.ok, false);
  assert.equal(bad.keptVersion, 'v1');

  // Valid update + rollback
  const ok = router.updateProfile({
    version: 'v2',
    categories: { 'geosite-ir': ['ir'], 'geoip-ir': ['203.0.113.0/24'], bank: ['b.ir'], gov: ['g.ir'] },
  });
  assert.equal(ok.ok, true);
  assert.equal(router.matchIp('203.0.113.5').action, 'direct');
  assert.equal(router.rollback().version, 'v1');
  assert.equal(router.matchIp('198.51.100.42').action, 'direct');
});

test('WP19: 500-cycle repeated refresh, failover, state serialize/restore, and concurrent dispatch reliability', async () => {
  const mgr = new VpnSubscriptionManager({ selectionPolicy: { minDwellMs: 0, cooldownMs: 0 } });
  const adapter = createVpnIntegrationAdapter({ manager: mgr });
  mgr.importSubscription('s1', `${NODE_A}\n${NODE_B}`, { nowMs: 1000 });
  const [idA, idB] = mgr.listProfiles({ nowMs: 1000 }).map((p) => p.profileId);

  for (let i = 0; i < 500; i++) {
    const now = 10_000 + i * 1000;
    const aAlive = i % 3 !== 0;
    mgr.updateProbes({
      [idA]: aAlive ? { ok: true, latencyMs: 40, lossPct: 0, jitterMs: 2, atMs: now } : { ok: false, lossPct: 100, atMs: now },
      [idB]: { ok: true, latencyMs: 80, lossPct: 0, jitterMs: 3, atMs: now },
    }, { nowMs: now });
    const { selection } = mgr.selectNow({ nowMs: now });
    assert.ok(selection.profileId === idA || selection.profileId === idB);
    if (!aAlive) assert.equal(selection.profileId, idB);

    if (i % 50 === 0) {
      const saved = mgr.serializeState();
      assert.equal(mgr.restoreState(saved).ok, true);
      const batch = await Promise.all([
        adapter.dispatch('listProfiles', {}, { role: 'viewer', nowMs: now }),
        adapter.dispatch('getActiveSelection', {}, { role: 'viewer', nowMs: now }),
        adapter.dispatch('getDiagnostics', {}, { role: 'viewer', nowMs: now }),
      ]);
      assert.ok(batch.every((r) => r.ok));
    }
  }
  assert.ok(mgr.getFailoverStatus().recentEvents.length <= 50, 'event ring buffer must stay bounded');
});
