// LAB_ONLY tests: WP4 traffic centre + WP5 config helpers.
// Real persistent ledger on a tmp fs; all secret values are fake markers.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const TC = require('./traffic-center.cjs');
const L = require('./persistent-ledger.cjs');
const { createBackup } = require('./backup.cjs');
const { previewAuthoritativeBackup } = require('./config-backup.cjs');

const FAKE = 'FAKE_SECRET_MARKER';
const DEC25 = Date.parse('2026-12-25T08:30:00Z'); // 12:00 Asia/Tehran
const DEC26 = Date.parse('2026-12-26T08:30:00Z');
const C = (down4, up4, down6, up6) => ({ down4, up4, down6, up6 });

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-traffic-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ledger = L.createPersistentLedger({
    filePath: path.join(dir, 'ledger.json'), countInitial: true,
  });
  ledger.record('d1', C(400, 40, 100, 10), { nowMs: DEC25 }); // 550
  ledger.record('d1', C(700, 70, 200, 20), { nowMs: DEC26 }); // +440 today
  ledger.record('2', C(200, 20, 0, 0), { nowMs: DEC26 }); // 220
  ledger.record('3', C(100, 100, 0, 0), { nowMs: DEC26 }); // 200
  ledger.record('stray', C(50, 0, 0, 0), { nowMs: DEC26 }); // unconfigured 50
  const config = {
    schema: 2,
    wan: { mode: 'failover', weights: [2, 1], enabled: [true, true], order: [1, 2] },
    groups: [{ id: 10, name: `family vless://11111111-2222-3333-4444-555555555555@h:443`, dailyBytes: 700, monthlyBytes: 100000 }],
    devices: [
      { id: 1, name: `phone password=${FAKE}`, group: 10, dailyBytes: 500, monthlyBytes: 10000 },
      { id: 2, name: 'tv', group: 10, dailyBytes: 0, monthlyBytes: 200 },
      { id: 3, name: '=cmd', group: null, dailyBytes: 0, monthlyBytes: 0 },
      { id: 4, name: 'ghost', group: null, dailyBytes: 1000, monthlyBytes: 0 },
    ],
    vpn: { tunnels: [{ id: 1, enabled: true, bond: false }, { id: 2, enabled: true, bond: false }] },
    wifi: { ssid: 'Home', password: FAKE },
  };
  const wanCounters = [
    {
      id: 1, name: 'wan-one', downBytes: 5000, upBytes: 500, dailyBytes: 1100,
      daily: { '2026-12-26': { downBytes: 900, upBytes: 100 } },
      monthly: { '2026-12': { downBytes: 4500, upBytes: 500 } },
    },
    // Duplicate counter for the same WAN: must never be summed in.
    { id: 1, downBytes: 999999, upBytes: 999999 },
  ];
  const vpnCounters = [
    { id: 1, downBytes: 300, upBytes: 30 },
    { id: 2, cumulative: true, rxBytes: 123456, txBytes: 654321 },
  ];
  const input = {
    ledger, config, wanCounters, vpnCounters,
    nowMs: DEC26, dailyDays: 3, monthlyMonths: 2,
  };
  return { ledger, config, input, center: TC.buildTrafficCenter(input) };
}

test('WP4 aggregates device/group/total once, up/down + v4/v6, unseen is UNAVAILABLE', (t) => {
  const { center } = fixture(t);
  assert.equal(center.ok, true);
  assert.equal(center.dayKey, '2026-12-26');
  assert.equal(center.monthKey, '2026-12');
  assert.equal(center.timezone, 'Asia/Tehran');
  const byId = new Map(center.devices.map((d) => [String(d.id), d]));
  const phone = byId.get('1');
  assert.equal(phone.ledgerKey, 'd1'); // core d<id> key claimed for numeric id
  assert.deepEqual(
    [phone.usage.today.downBytes, phone.usage.today.upBytes, phone.usage.today.totalBytes,
      phone.usage.today.ipv4Bytes, phone.usage.today.ipv6Bytes],
    [400, 40, 440, 330, 110],
  );
  assert.equal(phone.usage.thisMonth.totalBytes, 990);
  assert.equal(phone.usage.total.totalBytes, 990);
  assert.ok(!phone.name.includes(FAKE), 'device name leaked a secret marker');

  const family = center.groups[0];
  assert.deepEqual(family.memberIds, [1, 2]);
  assert.equal(family.usage.today.totalBytes, 660); // 440 + 220, view only
  assert.equal(family.usage.thisMonth.totalBytes, 1210);

  // Grand total sums each ledger entry once: 440+220+200+50 today.
  // Group (660), WAN (5500) and VPN (330) views are NOT added on top.
  assert.equal(center.totals.usage.today.totalBytes, 910);
  assert.equal(center.totals.usage.thisMonth.totalBytes, 1460);
  assert.equal(center.totals.usage.total.totalBytes, 1460);
  assert.equal(center.totals.status, 'PARTIAL'); // ghost unseen
  assert.deepEqual(center.totals.unknownDeviceIds, [4]);
  assert.equal(center.counting.group, 'view-over-members-not-added-to-total');

  const ghost = byId.get('4');
  assert.equal(ghost.status, 'UNAVAILABLE');
  assert.equal(ghost.usage.today, null); // unknown, never zero
  const stray = byId.get('stray');
  assert.equal(stray.configured, false);
  assert.equal(stray.usage.today.totalBytes, 50); // reported, not dropped
  assert.ok(center.warnings.some((w) => w.code === 'UNCONFIGURED_DEVICE'));
  assert.deepEqual(center.ungrouped.deviceIds, [3, 4]);
});

test('WP4 aggregation is idempotent and read-only (no double counting)', (t) => {
  const { ledger, input, center } = fixture(t);
  const seqBefore = ledger.seq;
  const snapshotBefore = JSON.stringify(ledger.snapshot());
  const again = TC.buildTrafficCenter(input);
  assert.deepEqual(again.totals, center.totals);
  assert.deepEqual(again.devices, center.devices);
  assert.equal(ledger.seq, seqBefore);
  assert.equal(JSON.stringify(ledger.snapshot()), snapshotBefore);
  // Raw state object input aggregates identically to the live instance.
  const fromState = TC.buildTrafficCenter({ ...input, ledger: ledger.snapshot() });
  assert.deepEqual(fromState.totals.usage, center.totals.usage);
});

test('WP4 daily/monthly chart series are zero-filled views, never summed together', (t) => {
  const { center } = fixture(t);
  assert.deepEqual(center.series.daily.map((p) => [p.key, p.totalBytes, p.recorded]), [
    ['2026-12-24', 0, false],
    ['2026-12-25', 550, true],
    ['2026-12-26', 910, true],
  ]);
  assert.deepEqual(center.series.monthly.map((p) => [p.key, p.totalBytes]), [
    ['2026-11', 0], ['2026-12', 1460],
  ]);
  const phone = center.devices.find((d) => d.id === 1);
  assert.deepEqual(phone.series.daily.map((p) => p.downBytes), [0, 500, 400]);
  assert.deepEqual(phone.series.daily.map((p) => p.upBytes), [0, 50, 40]);
  assert.equal(center.groups[0].series.daily[2].totalBytes, 660);
  assert.equal(center.devices.find((d) => d.id === 4).series.daily, null);
});

test('WP4 quota remaining, near-limit warnings, shared-group effective headroom', (t) => {
  const { center } = fixture(t);
  const phone = center.devices.find((d) => d.id === 1);
  assert.equal(phone.quota.daily.status, 'warning'); // 440/500 = 88%
  assert.equal(phone.quota.daily.nearLimit, true);
  assert.equal(phone.quota.daily.remainingBytes, 60);
  assert.equal(phone.quota.daily.usagePercent, 88);
  // Group shared: 660/700, remaining 40 binds tighter than the device cap.
  assert.equal(center.groups[0].quota.daily.remainingBytes, 40);
  assert.equal(phone.quota.effectiveDaily.remainingBytes, 40);
  assert.equal(phone.quota.effectiveDaily.limitingBasis, 'group');
  assert.equal(phone.quota.effectiveDaily.nearLimit, true);

  const tv = center.devices.find((d) => d.id === 2);
  assert.equal(tv.quota.monthly.status, 'exceeded'); // 220 > 200
  assert.equal(tv.quota.monthly.remainingBytes, 0);
  assert.equal(tv.quota.monthly.overByBytes, 20);
  assert.equal(tv.quota.daily.status, 'unlimited');

  const ghost = center.devices.find((d) => d.id === 4);
  assert.equal(ghost.quota.daily.status, 'unknown');
  assert.equal(ghost.quota.daily.remainingBytes, null); // not a fabricated allowance

  const scopes = center.quotaWarnings.map((w) => `${w.scope}:${w.id}:${w.period}:${w.status}`);
  assert.ok(scopes.includes('device:1:daily:warning'));
  assert.ok(scopes.includes('group:10:daily:warning'));
  assert.ok(scopes.includes('device:2:monthly:exceeded'));
  assert.ok(scopes.includes('wan:1:daily:warning'));
});

test('WP4 WAN/VPN planes: accounted only, raw refused, missing UNAVAILABLE, dup ignored', (t) => {
  const { center } = fixture(t);
  const [wan1, wan2] = center.wan.rows;
  assert.equal(wan1.status, 'OK');
  assert.equal(wan1.usage.total.totalBytes, 5500); // duplicate 999999 not summed
  assert.equal(wan1.usage.today.totalBytes, 1000);
  assert.equal(wan1.quota.daily.remainingBytes, 100);
  assert.equal(wan1.series.daily[2].totalBytes, 1000);
  assert.ok(center.warnings.some((w) => w.code === 'DUPLICATE_WAN_COUNTER'));
  assert.equal(wan2.status, 'UNAVAILABLE');
  assert.equal(wan2.usage.total, null);
  assert.equal(center.wan.status, 'PARTIAL');
  assert.equal(center.wan.total.totalBytes, 5500);

  const [vpn1, vpn2] = center.vpn.rows;
  assert.equal(vpn1.usage.total.totalBytes, 330);
  assert.equal(vpn1.usage.today, null); // no buckets: period usage unknown
  assert.equal(vpn1.seriesStatus, 'UNAVAILABLE');
  assert.equal(vpn2.status, 'UNAVAILABLE');
  assert.equal(vpn2.reason, 'RAW_COUNTER_NOT_ACCOUNTED');
  assert.equal(vpn2.usage.total, null);

  // One-direction counter: other direction/total stay unknown, not zero.
  const partial = TC.buildTrafficCenter({
    config: { schema: 2, wan: { order: [1] }, devices: [], groups: [] },
    wanCounters: [{ id: 1, rxBytes: 700 }],
    nowMs: DEC26,
  });
  assert.equal(partial.wan.rows[0].status, 'PARTIAL');
  assert.equal(partial.wan.rows[0].usage.total.downBytes, 700);
  assert.equal(partial.wan.rows[0].usage.total.upBytes, null);
  assert.equal(partial.wan.rows[0].usage.total.totalBytes, null);
  assert.equal(partial.status, 'UNAVAILABLE'); // no ledger at all
  assert.equal(partial.totals.usage.today, null);
});

test('WP4 invalid ledger fails closed; bad options rejected', (t) => {
  const { config } = fixture(t);
  const bad = TC.buildTrafficCenter({
    ledger: { schema: 99, devices: {} }, config, nowMs: DEC26,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'INVALID_LEDGER_STATE');
  assert.equal(TC.buildTrafficCenter({ config, nowMs: DEC26, dailyDays: 0 }).error, 'INVALID_OPTION');
  assert.equal(TC.buildTrafficCenter({ config, nowMs: 'nope' }).error, 'INVALID_TIME');
  // Overflow across devices fails closed instead of wrapping.
  const huge = L.createEmptyState('Asia/Tehran', DEC26);
  const entry = () => ({
    lastCounters: C(0, 0, 0, 0), lastSeenAtMs: DEC26, bootId: null, resets: 0, samples: 1,
    total: C(Number.MAX_SAFE_INTEGER, 0, 0, 0), daily: {}, monthly: {},
  });
  huge.devices = { a: entry(), b: entry() };
  const overflow = TC.buildTrafficCenter({ ledger: huge, nowMs: DEC26 });
  assert.equal(overflow.totals.usage.total, null);
});

test('WP4 CSV/JSON export is secret-free and formula-guarded', (t) => {
  const { center } = fixture(t);
  const json = TC.exportTrafficJSON(center);
  const parsed = JSON.parse(json);
  assert.equal(parsed.containsSecrets, false);
  assert.equal(parsed.totals.usage.today.totalBytes, 910);
  assert.ok(!json.includes(FAKE) && !json.includes('vless://'), 'JSON export leaked a secret');

  const csv = TC.exportTrafficCSV(center);
  assert.ok(!csv.includes(FAKE) && !csv.includes('vless://'), 'CSV export leaked a secret');
  const lines = csv.trimEnd().split('\n');
  assert.match(lines[0], /^scope,id,name,group_id,status,day_key,/);
  const total = lines.find((l) => l.startsWith('total,all-devices,'));
  assert.ok(total.includes(',910,'), total);
  const ghost = lines.find((l) => l.startsWith('device,4,'));
  assert.ok(ghost.includes('UNAVAILABLE'), ghost);
  assert.ok(lines.some((l) => l.includes("'=cmd")), 'formula injection not guarded');

  const seriesCsv = TC.exportTrafficCSV(center, { view: 'series' });
  assert.ok(seriesCsv.includes('total,all-devices,All devices,,daily,2026-12-26,'));
  assert.ok(seriesCsv.includes('group,10,'));
  assert.equal(TC.exportTraffic(center, 'json'), json);
  assert.throws(() => TC.exportTraffic(center, 'xml'), /unsupported/);
});

// --- WP5 ---------------------------------------------------------------------
function validConfig(overrides = {}) {
  return {
    schema: 2,
    wan: { mode: 'failover', weights: [2, 1] },
    devices: [{ id: 1, name: 'phone', group: null, dailyBytes: 0, monthlyBytes: 0 }],
    groups: [],
    wifi: { ssid: 'Home', password: FAKE },
    vpn: { tunnels: [{ id: 1, enabled: true, bond: false }], note: 'vless://11111111-2222-3333-4444-555555555555@h:443' },
    ...overrides,
  };
}

test('WP5 secret-safe export: verified bundle, no secrets, pending refused', () => {
  const config = validConfig();
  const out = TC.exportConfigSecretSafe({
    config, revision: 5, createdAt: '2026-12-26T00:00:00.000Z', target: 'lab',
  });
  assert.equal(out.ok, true);
  assert.equal(out.containsSecrets, false);
  assert.equal(out.secretsIncluded, false);
  assert.equal(out.fullRecovery, false);
  assert.equal(out.recoveryScope, 'configuration-only');
  assert.ok(!JSON.stringify(out.bundle).includes(FAKE));
  assert.ok(!JSON.stringify(out.bundle).includes('vless://'));
  assert.equal(previewAuthoritativeBackup(out.bundle, { config, revision: 5 }).ok, true);
  assert.equal(TC.exportConfigSecretSafe({ config, revision: 5, pending: true }).error, 'CONFIRM_PENDING');
  assert.equal(TC.exportConfigSecretSafe({ config: validConfig({ schema: 3 }), revision: 5 }).ok, false);
  assert.equal(TC.exportConfigSecretSafe({ config, revision: -1 }).ok, false);
});

test('WP5 version incompatibility: newer/migration/meta/target detected', () => {
  const config = validConfig();
  const bundle = TC.exportConfigSecretSafe({ config, revision: 5 }).bundle;
  assert.equal(TC.detectVersionIncompatibility(bundle, { config, revision: 5 }).compatible, true);

  const newer = TC.detectVersionIncompatibility(validConfig({ schema: 3 }), { config, revision: 5 });
  assert.equal(newer.compatible, false);
  assert.equal(newer.incompatibilities[0].code, 'CONFIG_SCHEMA_NEWER_THAN_SUPPORTED');
  const older = TC.detectVersionIncompatibility(validConfig({ schema: 1 }), { config, revision: 5 });
  assert.equal(older.incompatibilities[0].code, 'CONFIG_SCHEMA_MIGRATION_REQUIRED');

  const futureBundle = { ...structuredClone(bundle), schema: 99 };
  const fb = TC.detectVersionIncompatibility(futureBundle, { config, revision: 5 });
  assert.ok(fb.incompatibilities.some((i) => i.code === 'BUNDLE_SCHEMA_NEWER_THAN_SUPPORTED'));
  const wrongTarget = TC.detectVersionIncompatibility(bundle, { config, revision: 5, target: 'other' });
  assert.ok(wrongTarget.incompatibilities.some((i) => i.code === 'TARGET_MISMATCH'));
  const olderRev = TC.detectVersionIncompatibility(bundle, { config, revision: 9 });
  assert.equal(olderRev.compatible, true); // revision age warns, not a version block
  assert.deepEqual(olderRev.warnings, ['BACKUP_REVISION_OLDER']);
});

test('WP5 restore guard allows only valid+confirmed+revision-matched, preserves secrets', () => {
  const active = validConfig();
  const restored = validConfig({ wifi: { ssid: 'NewHome', password: FAKE } });
  const bundle = TC.exportConfigSecretSafe({ config: restored, revision: 5 }).bundle;
  const guard = TC.guardRestore(bundle, {
    config: active, revision: 5, expectedRevision: 5, confirm: true,
  });
  assert.equal(guard.allowed, true, JSON.stringify(guard.errors));
  assert.equal(guard.applyStatus, 'not-applied');
  assert.equal(guard.restoredConfig.wifi.ssid, 'NewHome');
  assert.equal(guard.restoredConfig.wifi.password, FAKE); // preserved from active
  assert.equal(guard.secretsIncluded, false);
});

test('WP5 restore guard prevents invalid restores', () => {
  const active = validConfig();
  const bundle = TC.exportConfigSecretSafe({ config: validConfig(), revision: 5 }).bundle;
  const base = { config: active, revision: 5, expectedRevision: 5, confirm: true };
  const refused = (b, opts, code) => {
    const g = TC.guardRestore(b, opts);
    assert.equal(g.allowed, false, code);
    assert.equal(g.restoredConfig, null, code);
    assert.ok(g.errors.includes(code), `${code} in ${JSON.stringify(g.errors)}`);
  };
  refused(bundle, { ...base, confirm: false }, 'CONFIRM_REQUIRED');
  refused(bundle, { config: active, revision: 5, confirm: true }, 'EXPECTED_REVISION_REQUIRED');
  refused(bundle, { ...base, expectedRevision: 4 }, 'REVISION_CONFLICT');
  refused(bundle, { ...base, pending: true }, 'CONFIRM_PENDING_ACTIVE');
  refused(bundle, { ...base, revision: 9, expectedRevision: 9 }, 'BACKUP_REVISION_OLDER_NOT_ACKNOWLEDGED');
  assert.equal(TC.guardRestore(bundle, {
    ...base, revision: 9, expectedRevision: 9, acknowledgeOlderRevision: true,
  }).allowed, true);

  const tampered = structuredClone(bundle);
  tampered.files['config.json'].wifi.ssid = 'Evil';
  refused(tampered, base, 'SHA256_MISMATCH');

  const schema3 = createBackup({ 'config.json': validConfig({ schema: 3 }) }, { target: 'lab' });
  refused(schema3, base, 'CONFIG_SCHEMA_NEWER_THAN_SUPPORTED');
  refused(null, base, 'INVALID_BUNDLE');
  refused(bundle, { revision: 5, expectedRevision: 5, confirm: true }, 'ACTIVE_CONFIG_UNAVAILABLE');
});

test('WP5 apply-status model and pure transitions', () => {
  const applied = TC.modelApplyStatus({
    revision: 7, pending: false, history: [{ revision: 6 }, { revision: 7 }],
  }, { nowMs: DEC26 });
  assert.equal(applied.status, 'applied');
  assert.equal(applied.canApply, true);
  assert.equal(applied.canRestore, true);
  assert.deepEqual(applied.lastKnownGood, { revision: 7, basis: 'current-confirmed' });

  const pending = TC.modelApplyStatus({
    revision: 8, pending: true, pendingSeconds: 60,
    history: [{ revision: 7 }, { revision: 8 }],
  }, { nowMs: DEC26 });
  assert.equal(pending.status, 'pending');
  assert.equal(pending.canApply, false);
  assert.equal(pending.canConfirm, true);
  assert.equal(pending.canRevert, true);
  assert.equal(pending.lastKnownGood.revision, 7); // never the pending revision
  assert.equal(pending.confirmDeadlineAt, new Date(DEC26 + 60_000).toISOString());

  assert.equal(TC.modelApplyStatus(null).status, 'unknown');
  assert.equal(TC.modelApplyStatus({}).canRestore, false);

  let s = TC.transitionApplyStatus('applied', 'apply', { revision: 7, confirmSeconds: 60 });
  assert.deepEqual([s.ok, s.status, s.revision], [true, 'pending', 8]);
  s = TC.transitionApplyStatus(s, 'confirm');
  assert.deepEqual([s.ok, s.status, s.revision], [true, 'applied', 8]);
  const reverted = TC.transitionApplyStatus('pending', 'timeout', { revision: 8 });
  assert.equal(reverted.status, 'reverted');
  assert.equal(TC.transitionApplyStatus('applied', 'apply', { revision: 7 }).status, 'applied');
  const invalid = TC.transitionApplyStatus('applied', 'confirm', { revision: 7 });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error, 'INVALID_TRANSITION');
  assert.equal(invalid.status, 'applied'); // unchanged
  assert.equal(TC.transitionApplyStatus('pending', 'apply', {}).ok, false);
});

test('WP5 config-management view ties status, compatibility and guard together', () => {
  const config = validConfig();
  const bundle = TC.exportConfigSecretSafe({ config, revision: 5 }).bundle;
  const view = TC.buildConfigManagementView({
    config, status: { revision: 5, pending: false, history: [{ revision: 5 }] },
    bundle, restore: { expectedRevision: 5, confirm: true },
  });
  assert.equal(view.applyStatus.status, 'applied');
  assert.equal(view.exportable, true);
  assert.equal(view.compatibility.compatible, true);
  assert.equal(view.version.compatible, true);
  assert.equal(view.restoreGuard.allowed, true);
  assert.ok(!JSON.stringify(view.preview).includes(FAKE));
});
