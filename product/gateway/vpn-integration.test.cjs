'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createVpnIntegration, queryProfiles, redactSecrets, PROTOCOLS } = require('./vpn-integration.cjs');
const now = () => '2026-12-26T00:00:00.000Z';
const SECRET = 's3cr3t-value-xyz';

test('absent runtime: every op UNAVAILABLE, never fake success', async () => {
  const a = createVpnIntegration({ now });
  for (const op of ['discover', 'capabilities', 'state', 'validate', 'apply', 'verify', 'rollback', 'health', 'metrics']) {
    const r = await a[op]({});
    assert.equal(r.ok, false, op); assert.equal(r.status, 'UNAVAILABLE', op);
  }
  assert.equal((await a.apply({})).applied, false);
  assert.equal((await a.verify({})).trafficVerified, false);
  assert.equal((await a.health({})).health.status, 'unknown');
  assert.equal((await a.metrics({})).metrics, null);
  assert.deepEqual((await a.capabilities()).protocols, []);
});

test('partial runtime + binary-missing + unconfirmed are not success', async () => {
  const a = createVpnIntegration({ now, runtime: {
    validate: () => undefined,
    apply: () => { throw Object.assign(new Error('binary-missing'), { code: 'binary-missing' }); },
    verify: () => ({ ok: true }), // process-alive only: NOT traffic proof
  }});
  assert.equal((await a.discover()).status, 'UNAVAILABLE');
  assert.equal((await a.discover()).partial, true);
  assert.equal((await a.validate({})).status, 'UNCONFIRMED');
  assert.equal((await a.apply({})).status, 'UNAVAILABLE');
  const v = await a.verify({});
  assert.equal(v.ok, false); assert.equal(v.trafficVerified, false);
  assert.equal((await a.rollback({})).status, 'UNAVAILABLE');
});

test('config-valid != traffic-verified; explicit payload proof verifies', async () => {
  const a = createVpnIntegration({ now, runtime: {
    discover: () => ({ available: true }),
    capabilities: () => ({ engine: 'xray', protocols: ['vless', 'ss', 'bogus', 'VLESS'], features: { token: SECRET } }),
    validateConfig: () => ({ ok: true }),
    apply: () => ({ ok: true, password: SECRET }),
    verifyTraffic: () => ({ payloadOk: true, latencyMs: 42, configValid: true }),
    rollback: () => ({ ok: true }),
    getState: () => ({ state: 'running', activeProfileId: 'p1', uuid: SECRET }),
    getHealth: () => ({ status: 'healthy', latencyMs: 42, lossPct: 0, lastProbeAt: now() }),
    getMetrics: () => ({ rxBytes: 100, txBytes: -5, latencyMs: 42 }),
  }});
  assert.equal((await a.discover()).available, true);
  const cap = await a.capabilities();
  assert.deepEqual(cap.protocols, ['vless', 'shadowsocks']);
  const val = await a.validate({});
  assert.equal(val.configValid, true); assert.equal(val.trafficVerified, false);
  const app = await a.apply({});
  assert.equal(app.applied, true); assert.equal(app.trafficVerified, false);
  const ver = await a.verify({});
  assert.equal(ver.trafficVerified, true); assert.equal(ver.latencyMs, 42);
  assert.equal((await a.rollback({})).rolledBack, true);
  assert.equal((await a.health({})).health.status, 'healthy');
  assert.equal((await a.metrics({})).metrics.txBytes, null);
  for (const r of [cap, app, await a.state()]) assert.ok(!JSON.stringify(r).includes(SECRET));
});

test('claimed healthy with no measurement stays unknown; errors redacted', async () => {
  const a = createVpnIntegration({ now, runtime: {
    health: () => ({ status: 'healthy' }),
    apply: () => { throw new Error(`auth failed password=${SECRET} vless://${SECRET}@h:443`); },
  }});
  assert.equal((await a.health({})).health.status, 'unknown');
  const r = await a.apply({});
  assert.equal(r.status, 'FAILED'); assert.ok(!JSON.stringify(r).includes(SECRET));
});

test('redaction: keys, share links, bearer, url creds', () => {
  const out = JSON.stringify(redactSecrets({
    raw: `vless://${SECRET}@h:443#x`, nested: { uuid: SECRET },
    note: `Bearer ${SECRET} https://user:${SECRET}@host/sub?token=${SECRET}`,
  }));
  assert.ok(!out.includes(SECRET), out);
});

test('protocol list canonical, aliases resolve', () => {
  const ids = PROTOCOLS.map((p) => p.id);
  for (const id of ['vless', 'vmess', 'trojan', 'shadowsocks', 'hysteria2', 'tuic', 'wireguard', 'socks5']) {
    assert.ok(ids.includes(id), id);
  }
});

function makeProfiles(n) {
  const protos = ['vless', 'ss', 'trojan', 'hysteria2'];
  const health = ['healthy', 'degraded', 'down', 'unknown'];
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, name: `Node ${String(i).padStart(5, '0')}${i % 97 === 0 ? ' Tehran' : ''}`,
    protocol: protos[i % 4], host: `h${i}.example`, port: 443,
    raw: `vless://${SECRET}@h${i}:443`, uuid: SECRET,
    favorite: i % 10 < 2,
    health: health[Math.floor(i / 4) % 4] === 'unknown' ? { status: 'unknown' }
      : { status: health[Math.floor(i / 4) % 4], latencyMs: (i * 37) % 900, lossPct: i % 50, lastProbeAt: now() },
  }));
}

test('10,000 profiles: search/filter protocol+health/sort/favorite/paginate', () => {
  const profiles = makeProfiles(10000);
  const t0 = performance.now();
  const page1 = queryProfiles(profiles, { page: 1, pageSize: 50, sort: 'latency' });
  assert.equal(page1.total, 10000); assert.equal(page1.items.length, 50);
  assert.equal(page1.totalPages, 200); assert.equal(page1.hasNext, true);
  assert.ok(page1.items[0].latencyMs <= page1.items[49].latencyMs);
  assert.equal(page1.facets.protocols.shadowsocks, 2500); // ss canonicalised
  assert.equal(page1.facets.health.unknown, 2500);
  assert.ok(!JSON.stringify(page1).includes(SECRET));

  const filtered = queryProfiles(profiles, {
    protocols: ['ss'], health: ['healthy'], favoritesOnly: true, sort: 'name', pageSize: 500,
  });
  assert.ok(filtered.items.every((p) => p.protocol === 'shadowsocks'
    && p.health.status === 'healthy' && p.favorite));
  assert.ok(filtered.total > 0 && filtered.total < 10000);

  const searched = queryProfiles(profiles, { search: 'tehran', pageSize: 500 });
  assert.ok(searched.items.every((p) => p.name.includes('Tehran')));
  assert.equal(searched.total, profiles.filter((p) => p.name.includes('Tehran')).length);

  const favIds = queryProfiles(profiles, { favoriteIds: ['p1', 'p2'], favoritesOnly: true, pageSize: 500 });
  assert.ok(favIds.items.some((p) => p.id === 'p1'));

  const last = queryProfiles(profiles, { page: 99999, pageSize: 50 });
  assert.equal(last.page, 200); assert.equal(last.hasNext, false);
  const desc = queryProfiles(profiles, { sort: 'latency', direction: 'desc', page: 200, pageSize: 50 });
  assert.ok(desc.items.every((p) => p.latencyMs === null), 'unknown latency last even desc');
  assert.ok(performance.now() - t0 < 2000, 'list logic must stay fast at 10k');
  assert.equal(profiles[0].uuid, SECRET, 'input untouched');
});
