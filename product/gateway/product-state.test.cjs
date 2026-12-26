// LAB_ONLY tests: product-state — path, events, health, provenance, diagnostics.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ps = require('./product-state.cjs');

const NOW = '2026-12-26T12:00:00.000Z';
const FRESH = '2026-12-26T11:59:30.000Z';
const OLD = '2026-12-20T12:00:00.000Z';
const liveReal = { provenance: 'LIVE', environment: 'REAL', capability: 'SUPPORTED', observedAt: FRESH };

// --- Provenance: three separate axes, downgrade-only ---
test('provenance axes stay separate: MOCK/SIMULATED/SUPPORTED is not live or real', () => {
  const p = ps.normalizeProvenance(
    { provenance: 'MOCK', environment: 'SIMULATED', capability: 'SUPPORTED', observedAt: FRESH }, { now: NOW });
  assert.deepEqual([p.provenance, p.environment, p.capability], ['MOCK', 'SIMULATED', 'SUPPORTED']);
  assert.equal(p.isLive, false);
  assert.equal(p.isRealLive, false);
  assert.equal(p.label, 'MOCK · SIMULATED · SUPPORTED');
});

test('LIVE+LAB+UNVERIFIED is live lab data, not real-modem live', () => {
  const p = ps.normalizeProvenance({ provenance: 'LIVE', observedAt: FRESH }, { now: NOW });
  assert.equal(p.provenance, 'LIVE');
  assert.equal(p.environment, 'LAB'); // never defaults to REAL
  assert.equal(p.capability, 'UNVERIFIED'); // never defaults to SUPPORTED
  assert.equal(p.isLive, true);
  assert.equal(p.isRealLive, false);
});

test('LIVE+REAL fresh is the only real-live combination; stale LIVE downgrades', () => {
  assert.equal(ps.normalizeProvenance(liveReal, { now: NOW }).isRealLive, true);
  const stale = ps.normalizeProvenance({ ...liveReal, observedAt: OLD }, { now: NOW });
  assert.equal(stale.provenance, 'STALE');
  assert.equal(stale.isRealLive, false);
  assert.ok(stale.reasons.includes('LIVE_EXPIRED'));
  const noTs = ps.normalizeProvenance({ provenance: 'LIVE', environment: 'REAL' }, { now: NOW });
  assert.equal(noTs.provenance, 'STALE');
  assert.ok(noTs.reasons.includes('LIVE_WITHOUT_TIMESTAMP'));
});

test('simulated/mock/unsupported claims can never be LIVE; NOT_RUN/ERROR preserved', () => {
  assert.equal(ps.normalizeProvenance(
    { provenance: 'LIVE', environment: 'SIMULATED', observedAt: FRESH }, { now: NOW }).provenance, 'MOCK');
  assert.equal(ps.normalizeProvenance(
    { provenance: 'LIVE', environment: 'REAL', capability: 'UNSUPPORTED', observedAt: FRESH },
    { now: NOW }).provenance, 'UNAVAILABLE');
  for (const prov of ['UNAVAILABLE', 'ERROR', 'NOT_RUN', 'STALE']) {
    assert.equal(ps.normalizeProvenance({ provenance: prov, observedAt: FRESH }, { now: NOW }).provenance, prov);
  }
  const bogus = ps.normalizeProvenance({ provenance: 'FRESH!!', environment: 'MOON', capability: 'YES' }, { now: NOW });
  assert.equal(bogus.provenance, 'UNAVAILABLE');
  assert.equal(bogus.environment, 'LAB');
  assert.equal(bogus.capability, 'UNVERIFIED');
});

test('D5H historical info is labeled HISTORICAL/STALE, never LIVE, secrets stripped', () => {
  const m = ps.d5hHistoricalInfo({
    model: 'D5H-EA62', provenance: 'LIVE', environment: 'REAL', capability: 'PARTIAL',
    observedAt: FRESH, firmware: 'recorded-build', imei: '860000000000000', password: 'hunter2',
  }, { now: NOW });
  assert.equal(m.historical, true);
  assert.equal(m.isLive, false);
  assert.equal(m.isRealLive, false);
  assert.equal(m.provenance, 'STALE');
  assert.equal(m.environment, 'LAB');
  assert.equal(m.capability, 'PARTIAL');
  assert.match(m.label, /HISTORICAL — not LIVE/);
  assert.equal(m.info.firmware, 'recorded-build');
  assert.ok(!JSON.stringify(m).includes('860000000000000'));
  assert.ok(!JSON.stringify(m).includes('hunter2'));
});

// --- Effective path ---
const happyPath = () => ({
  device: { id: 'phone', name: 'Phone', configured: { blocked: false },
    observed: { online: true, at: FRESH }, provenance: liveReal },
  policy: { id: 'family', configured: { action: 'allow', wanId: 'wan1' } },
  wan: { id: 'wan1', configured: { enabled: true }, observed: { up: true, id: 'wan1', at: FRESH }, provenance: liveReal },
  vpn: { id: 'wg1', configured: { mode: 'required' }, observed: { connected: true, id: 'wg1', at: FRESH }, provenance: liveReal },
  internet: { observed: { reachable: true, at: FRESH }, provenance: liveReal },
});

test('effective path Device→Policy→WAN→VPN/Bonding→Internet, configured vs observed separate', () => {
  const r = ps.buildEffectivePath(happyPath(), { now: NOW });
  assert.equal(r.path, 'Device → Policy → WAN → VPN/Bonding → Internet');
  assert.deepEqual(r.stages.map((s) => s.stage), [...ps.PATH_STAGES]);
  assert.deepEqual(r.stages.map((s) => s.status), ['OK', 'OK', 'OK', 'OK', 'OK']);
  assert.equal(r.status, 'CONNECTED');
  assert.equal(r.reachable, true);
  assert.equal(r.firstBlocker, null);
  assert.deepEqual(r.configuredPath, { deviceId: 'phone', policyId: 'family', policyAction: 'allow', wanId: 'wan1', vpnId: 'wg1', bondingId: null });
  assert.equal(r.observedPath.wanId, 'wan1');
  assert.equal(r.observedPath.internetReachable, true);
  assert.deepEqual(r.mismatches, []);
  // configured and observed are distinct objects on each stage
  assert.notEqual(r.stages[2].configured, r.stages[2].observed);
  assert.equal(r.stages[2].provenance.provenance, 'LIVE');
});

test('missing observation is UNKNOWN/UNAVAILABLE, never fabricated offline or connected', () => {
  const input = happyPath();
  delete input.wan.observed; delete input.wan.provenance;
  delete input.internet.observed; delete input.internet.provenance;
  const r = ps.buildEffectivePath(input, { now: NOW });
  assert.equal(r.stages[2].status, 'UNKNOWN');
  assert.equal(r.stages[2].observed, null);
  assert.equal(r.stages[2].provenance.provenance, 'UNAVAILABLE');
  assert.equal(r.reachable, null);
  assert.equal(r.status, 'UNKNOWN');
});

test('policy block wins over observed internet-up; downstream marked blockedBy policy', () => {
  const input = happyPath();
  input.policy.configured.action = 'block';
  const r = ps.buildEffectivePath(input, { now: NOW });
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.reachable, false);
  assert.equal(r.firstBlocker, 'policy');
  const internet = r.stages.at(-1);
  assert.equal(internet.status, 'BLOCKED');
  assert.equal(internet.blockedBy, 'policy');
  assert.equal(internet.reportedStatus, 'OK'); // observation kept, not erased
  assert.equal(r.observedPath.internetReachable, true); // still reported as observed
});

test('configured vs observed mismatches are surfaced, configuration wins for disabled WAN', () => {
  const input = happyPath();
  input.wan.configured.enabled = false; // observed still up
  input.wan.observed.id = 'wan2'; // configured wan1
  const r = ps.buildEffectivePath(input, { now: NOW });
  assert.equal(r.stages[2].status, 'BLOCKED');
  assert.equal(r.reachable, false);
  const codes = r.mismatches.map((m) => m.code);
  assert.ok(codes.includes('WAN_CONFIGURED_DISABLED_OBSERVED_UP'));
  assert.ok(codes.includes('CONFIGURED_WAN_DIFFERS_FROM_OBSERVED'));
});

test('VPN required+down blocks with no fallback; optional+down degrades; none configured bypasses', () => {
  const req = happyPath();
  req.vpn.observed.connected = false;
  const r1 = ps.buildEffectivePath(req, { now: NOW });
  assert.equal(r1.stages[3].status, 'BLOCKED');
  assert.equal(r1.reachable, false);
  assert.ok(r1.mismatches.some((m) => m.code === 'VPN_REQUIRED_OBSERVED_DOWN'));

  const opt = happyPath();
  opt.vpn.configured.mode = 'on';
  opt.vpn.observed.connected = false;
  const r2 = ps.buildEffectivePath(opt, { now: NOW });
  assert.equal(r2.stages[3].status, 'DEGRADED');
  assert.equal(r2.status, 'DEGRADED');
  assert.equal(r2.reachable, true);

  const none = happyPath();
  delete none.vpn;
  const r3 = ps.buildEffectivePath(none, { now: NOW });
  assert.equal(r3.stages[3].status, 'BYPASSED');
  assert.equal(r3.status, 'CONNECTED');
});

test('bonding stage reports members and down state', () => {
  const input = happyPath();
  delete input.vpn;
  input.bonding = { id: 'bond1', configured: { enabled: true, members: ['wan1', 'wan2'] },
    observed: { up: false, at: FRESH }, provenance: liveReal };
  const r = ps.buildEffectivePath(input, { now: NOW });
  assert.equal(r.stages[3].status, 'DOWN');
  assert.deepEqual(r.stages[3].configured.bonding.members, ['wan1', 'wan2']);
  assert.equal(r.configuredPath.bondingId, 'bond1');
  assert.equal(r.reachable, false);
});

// --- Event center ---
test('event center: bounded, monotonic ids never reused, severity/source/id on every event', () => {
  const c = ps.createEventCenter({ capacity: 3, now: NOW });
  for (let i = 0; i < 5; i += 1) {
    const r = c.push({ severity: 'warning', source: 'wan', category: 'wan', type: 'wan.flap', message: `flap ${i}`, at: FRESH });
    assert.equal(r.ok, true);
    assert.match(r.event.id, /^evt-\d{6}$/);
    assert.equal(r.event.severity, 'warning');
    assert.equal(r.event.source, 'wan');
  }
  assert.equal(c.size, 3);
  assert.equal(c.dropped, 2);
  assert.deepEqual(c.list().map((e) => e.seq), [3, 4, 5]);
  c.clear();
  const after = c.push({ source: 'system', message: 'restarted' });
  assert.equal(after.event.seq, 6); // id counter survives clear
  assert.equal(after.event.severity, 'info');
  assert.equal(c.summary().bySource.system, 1);
});

test('event center rejects invalid severity/id, duplicate supplied id; filters + bounded list', () => {
  const c = ps.createEventCenter({ capacity: 10, now: NOW });
  assert.equal(c.push({ severity: 'loud', source: 'x' }).ok, false);
  assert.equal(c.push({ id: 'bad id!', source: 'x' }).ok, false);
  assert.equal(c.push({ id: 'evt-custom', severity: 'error', source: 'vpn', message: 'down' }).ok, true);
  const dup = c.push({ id: 'evt-custom', severity: 'error', source: 'vpn', message: 'again' });
  assert.equal(dup.ok, false);
  assert.equal(dup.errors[0].code, 'DUPLICATE_ID');
  c.push({ severity: 'critical', source: 'vpn', message: 'dead' });
  c.push({ severity: 'info', source: 'dns', message: 'ok' });
  assert.equal(c.list({ source: 'vpn' }).length, 2);
  assert.equal(c.list({ minSeverity: 'error' }).length, 2);
  assert.equal(c.list({ limit: 1 }).length, 1);
  assert.equal(c.list({ limit: 99999 }).length, 3); // clamped, not an error
  assert.throws(() => ps.createEventCenter({ capacity: 0 }), /INVALID_CAPACITY/);
  assert.equal(ps.createEventCenter({ capacity: 999999 }).capacity, ps.LIMITS.eventCapacityMax);
});

test('event messages/details are sanitized and provenance attached', () => {
  const c = ps.createEventCenter({ now: NOW });
  const r = c.push({
    severity: 'error', source: 'auth', message: 'login failed password=hunter2 token=abc123',
    details: { user: 'admin', api_key: 'SECRETKEY', nested: { psk: 'wifipass' } },
    provenance: { provenance: 'MOCK', environment: 'SIMULATED', capability: 'SUPPORTED' }, at: FRESH,
  });
  assert.equal(r.ok, true);
  const json = JSON.stringify(r.event);
  for (const secret of ['hunter2', 'abc123', 'SECRETKEY', 'wifipass']) assert.ok(!json.includes(secret), secret);
  assert.equal(r.event.provenance.provenance, 'MOCK');
  assert.equal(r.event.provenance.environment, 'SIMULATED');
});

// --- System health: process != network ---
test('process healthy alone does not prove network health', () => {
  const h = ps.systemHealth({
    process: { status: 'healthy', uptimeSec: 3600, provenance: liveReal },
  }, { now: NOW });
  assert.equal(h.process.status, 'HEALTHY');
  assert.equal(h.network.status, 'UNKNOWN');
  assert.equal(h.overall, 'UNKNOWN');
  assert.equal(h.realHealthy, false);
  assert.ok(h.warnings.includes('PROCESS_HEALTHY_DOES_NOT_PROVE_NETWORK_HEALTH'));
});

test('network healthy does not resurrect a dead process; both live-real healthy is realHealthy', () => {
  const dead = ps.systemHealth({
    process: { status: 'down', provenance: liveReal },
    network: { status: 'healthy', provenance: liveReal },
  }, { now: NOW });
  assert.equal(dead.overall, 'DOWN');
  assert.ok(dead.warnings.includes('NETWORK_HEALTHY_DOES_NOT_PROVE_PROCESS_HEALTH'));

  const both = ps.systemHealth({
    process: { status: 'healthy', provenance: liveReal },
    network: { wan: { status: 'healthy', provenance: liveReal },
      internet: { status: 'healthy', provenance: liveReal },
      dns: { status: 'healthy', provenance: liveReal } },
  }, { now: NOW });
  assert.equal(both.network.status, 'HEALTHY');
  assert.equal(both.overall, 'HEALTHY');
  assert.equal(both.realHealthy, true);
});

test('network derivation: internet down = DOWN, dns down alone = DEGRADED, stale claim = UNKNOWN', () => {
  const down = ps.systemHealth({ process: { status: 'healthy', provenance: liveReal },
    network: { wan: { status: 'healthy', provenance: liveReal },
      internet: { status: 'down', provenance: liveReal } } }, { now: NOW });
  assert.equal(down.network.status, 'DOWN');
  assert.equal(down.overall, 'DOWN');

  const degraded = ps.systemHealth({ process: { status: 'healthy', provenance: liveReal },
    network: { internet: { status: 'healthy', provenance: liveReal },
      dns: { status: 'down', provenance: liveReal } } }, { now: NOW });
  assert.equal(degraded.network.status, 'DEGRADED');
  assert.equal(degraded.overall, 'DEGRADED');

  const stale = ps.systemHealth({
    process: { status: 'healthy', provenance: { ...liveReal, observedAt: OLD } },
    network: { status: 'healthy', provenance: { ...liveReal, observedAt: OLD } },
  }, { now: NOW });
  assert.equal(stale.process.reportedStatus, 'HEALTHY');
  assert.equal(stale.process.status, 'UNKNOWN'); // stale evidence cannot claim current health
  assert.equal(stale.overall, 'UNKNOWN');
  assert.equal(stale.realHealthy, false);
});

test('mock health is labeled and never realHealthy', () => {
  const mock = { provenance: 'MOCK', environment: 'SIMULATED', capability: 'SUPPORTED', observedAt: FRESH };
  const h = ps.systemHealth({
    process: { status: 'healthy', provenance: mock },
    network: { status: 'healthy', provenance: mock },
  }, { now: NOW });
  assert.equal(h.overall, 'HEALTHY'); // within the simulation
  assert.equal(h.realHealthy, false);
  assert.ok(h.warnings.includes('MOCK_HEALTH_IS_NOT_REAL_HEALTH'));
});

// --- Diagnostics ---
test('syslog lines are categorized with severity, host/process/pid parsed', () => {
  const lines = [
    'Dec 26 11:59:01 gateway wg-quick[412]: vpn handshake failed for peer',
    '<134>Dec 26 11:59:02 gateway dnsmasq[99]: DHCP lease renewed for host',
    '2026-12-26T11:59:03Z gateway hostapd: wlan0 wifi station disconnected',
    'Dec 26 11:59:04 gateway kernel: eth0 link down carrier lost',
    'Dec 26 11:59:05 gateway sshd[7]: password authentication failed for user',
    'Dec 26 11:59:06 gateway modem: LTE rsrp degraded, cell reselection',
    'something entirely unclassifiable happened',
  ];
  const d = ps.parseDiagnostics(lines);
  assert.deepEqual(d.entries.map((e) => e.category),
    ['vpn', 'dhcp', 'wifi', 'wan', 'auth', 'cellular', 'unknown']);
  assert.equal(d.entries[0].host, 'gateway');
  assert.equal(d.entries[0].process, 'wg-quick');
  assert.equal(d.entries[0].pid, 412);
  assert.equal(d.entries[0].severity, 'error');
  assert.equal(d.entries[1].severity, 'info'); // <134> = facility 16, severity 6
  assert.equal(d.entries[2].at, '2026-12-26T11:59:03.000Z');
  assert.equal(d.summary.parsed, 7);
  assert.equal(d.summary.byCategory.unknown, 1); // unknown kept, not dropped
  assert.match(d.entries[0].id, /^diag-\d{6}$/);
});

test('diagnostics are sanitized: no raw line, secrets/MAC/IMEI/UUID redacted, bounded', () => {
  const secretLine = 'Dec 26 11:59:01 gw hostapd[1]: wifi psk=SuperSecret99 mac aa:bb:cc:dd:ee:ff '
    + 'imei=860000000000000 id 123e4567-e89b-12d3-a456-426614174000 Authorization: Bearer abcdefghij';
  const d = ps.parseDiagnostics([secretLine, ...Array.from({ length: 20 }, (_, i) => `dns query ${i}`)],
    { maxLines: 5 });
  const json = JSON.stringify(d);
  for (const secret of ['SuperSecret99', 'aa:bb:cc:dd:ee:ff', '860000000000000',
    '123e4567-e89b-12d3-a456-426614174000', 'abcdefghij']) {
    assert.ok(!json.includes(secret), secret);
  }
  assert.equal(d.entries[0].category, 'wifi');
  assert.equal(d.summary.totalLines, 21);
  assert.equal(d.summary.parsed, 5);
  assert.equal(d.summary.dropped, 16);
  assert.equal(d.summary.truncated, true);
  assert.equal(ps.parseDiagnostics('dns ok\n\nwan link up\n').summary.parsed, 2);
});

// --- Aggregator ---
test('buildProductState ties sections together without fabricating missing ones', () => {
  const state = ps.buildProductState({
    devices: [happyPath()],
    events: [{ severity: 'warning', source: 'wan', message: 'flap', at: FRESH },
      { severity: 'bogus', source: 'wan' }],
    health: { process: { status: 'healthy', provenance: liveReal } },
    modem: { model: 'D5H-EA62', firmware: 'recorded', observedAt: OLD },
    diagnostics: ['Dec 26 11:59:01 gw dnsmasq: dns servfail upstream'],
  }, { now: NOW });
  assert.equal(state.labOnly, true);
  assert.equal(state.generatedAt, NOW);
  assert.equal(state.devices[0].status, 'CONNECTED');
  assert.equal(state.events.summary.size, 1);
  assert.equal(state.events.summary.rejected, 1);
  assert.equal(state.health.overall, 'UNKNOWN'); // process only
  assert.equal(state.modem.historical, true);
  assert.equal(state.modem.isLive, false);
  assert.equal(state.diagnostics.entries[0].category, 'dns');
  assert.ok(state.provenanceCounts.LIVE >= 1);
  assert.ok(state.provenanceCounts.STALE >= 1); // historical modem

  const empty = ps.buildProductState({}, { now: NOW });
  assert.deepEqual(empty.devices, []);
  assert.equal(empty.events.summary, null);
  assert.equal(empty.events.provenance.provenance, 'NOT_RUN');
  assert.equal(empty.diagnostics.provenance.provenance, 'NOT_RUN');
  assert.equal(empty.modem.provenance, 'UNAVAILABLE');
  assert.equal(empty.modem.isLive, false);
  assert.equal(empty.health.overall, 'UNKNOWN');
});
