// LAB_ONLY tests: WP2 device-management + WP6 operational-UX view helpers.
// Pure view logic only; no DOM, no network, no modem.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const c = require('./core/control-view.js');

// Panel schema-2 shape (panel.js / usability-view.js).
const schema2 = () => ({
  wan: { mode: 'failover', enabled: [true, true, false], order: [2, 1, 3], weights: [1, 1, 1] },
  unknownDevices: 'block',
  groups: [
    { id: 1, name: 'خانواده', downKbit: 20000, upKbit: 0, dailyBytes: 5_000_000_000, monthlyBytes: 0 },
    { id: 2, name: 'IoT', downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0 },
  ],
  devices: [
    {
      id: 1, name: 'گوشی', ipv4: '10.200.0.10', ipv6: 'fd42:6:200::10', group: 1,
      downKbit: 50000, upKbit: 10000, dailyBytes: 0, monthlyBytes: 0,
      hours: [0, 24], blocked: false,
    },
    {
      id: 2, name: 'تلویزیون', ipv4: '10.200.1.10', ipv6: null, group: null,
      downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0,
      hours: [6, 23], blocked: false,
    },
  ],
  rules: [
    { device: null, action: 'preferred', wan: 1, tunnels: [], protocol: null, port: null },
    { device: 1, action: 'vpn', wan: null, tunnels: [1, 2], protocol: null, port: null },
    { device: 1, action: 'forced', wan: 2, tunnels: [], protocol: 'tcp', port: 443 },
  ],
  vpn: { tunnels: [{ id: 1, enabled: true, bond: false }, { id: 2, enabled: true, bond: false }] },
});
const NOW = 1_800_000_000_000;

test('UMD: loads as browser global HomeNetControl without module system', () => {
  const src = fs.readFileSync(path.join(__dirname, 'core', 'control-view.js'), 'utf8');
  const sandbox = { console, Intl, Date, Set, Map };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox);
  assert.equal(typeof sandbox.HomeNetControl.deviceRowView, 'function');
  assert.equal(sandbox.HomeNetControl.LABELS_FA.dir, 'rtl');
  assert.equal(Object.isFrozen(c), true);
});

test('RTL FA labels + LTR isolation for IP/MAC tokens', () => {
  assert.equal(c.LABELS_FA.lang, 'fa');
  assert.equal(c.LABELS_FA.device.name, 'نام دستگاه');
  assert.equal(c.LABELS_FA.device.connection, 'وضعیت اتصال');
  assert.equal(c.LABELS_FA.operational.loading, 'در حال بارگذاری…');
  assert.equal(c.isolateLtr('10.200.0.10'), '\u206610.200.0.10\u2069');
  assert.equal(c.isolateLtr(null), '');
  assert.match(c.formatKbit(20000), /مگابیت/);
  assert.match(c.formatBytes(5_000_000_000), /گیگابایت/);
  assert.equal(c.formatBytes(-1), 'UNKNOWN');
});

test('device row: name/group/IP known, MAC honest unknown (schema-2 has no MAC)', () => {
  const row = c.deviceRowView(schema2(), 1, { aliveWans: [2], upTunnels: [2] });
  assert.equal(row.ok, true);
  assert.equal(row.name.value, 'گوشی');
  assert.equal(row.group.state, 'known');
  assert.equal(row.group.name, 'خانواده');
  assert.equal(row.ipv4.value, '10.200.0.10');
  assert.equal(row.ipv4.displayLtr, '\u206610.200.0.10\u2069');
  assert.equal(row.ipv6.state, 'known');
  assert.equal(row.mac.state, 'unknown');
  assert.equal(row.mac.value, null);
  assert.equal(row.zone, 'home');
  assert.equal(row.labels.mac, 'نشانی MAC');
});

test('devices.cjs shape: MAC normalized, ip field, string group, policy', () => {
  const cfg = {
    groups: [{ id: 'family', name: 'Family', policy: 'restricted', downKbit: 20000 }],
    devices: [{ id: 'phone', name: 'Phone', mac: 'AA-BB-CC-DD-EE-01', ip: '192.168.1.10', group: 'family' }],
  };
  const row = c.deviceRowView(cfg, 'phone', {});
  assert.equal(row.mac.value, 'aa:bb:cc:dd:ee:01');
  assert.equal(row.ipv4.value, '192.168.1.10');
  assert.equal(row.group.name, 'Family');
  assert.equal(row.effectivePolicy.policy, 'restricted');
  assert.equal(row.effectivePolicy.policySource, 'group');
  assert.equal(row.limits.downKbit.value, 20000);
  assert.equal(row.limits.downKbit.source, 'group');
  assert.equal(row.route.action, 'default'); // no wan config -> honest unknown below
  assert.equal(row.defaultWan.state, 'UNAVAILABLE');
  assert.equal(row.route.state, 'UNKNOWN');
});

test('invalid/absent identity fields are invalid/unknown, never fabricated', () => {
  const cfg = schema2();
  cfg.devices[0] = { ...cfg.devices[0], name: '  ', ipv4: '999.1.1.1', ipv6: 'not::ip::x', mac: 'zz', group: 99 };
  const row = c.deviceRowView(cfg, 1, {});
  assert.equal(row.name.state, 'unknown');
  assert.equal(row.ipv4.state, 'invalid');
  assert.equal(row.ipv4.value, null);
  assert.equal(row.ipv6.state, 'invalid');
  assert.equal(row.mac.state, 'invalid');
  assert.equal(row.group.state, 'missing');
  assert.ok(row.effectivePolicy.conflicts.some((x) => x.code === 'UNKNOWN_GROUP'));
  assert.equal(c.deviceRowView(cfg, 404, {}).error, 'DEVICE_NOT_FOUND');
  assert.equal(c.deviceRowView(null, 1, {}).state, 'UNAVAILABLE');
  assert.equal(c.deviceListView(null, {}).counts, null); // not "zero devices"
});

test('connection: no observation = UNKNOWN (not offline, not healthy)', () => {
  const row = c.deviceRowView(schema2(), 1, {});
  assert.equal(row.connection.state, 'UNKNOWN');
  assert.equal(row.connection.online, null);
  assert.equal(row.connection.healthy, false);
  assert.equal(row.connection.green, false);
  assert.match(row.connection.labelFa, /نامشخص/);
});

test('connection: observed online/offline, matched by MAC/IP, lastSeen shown', () => {
  const cfg = schema2();
  const online = c.deviceRowView(cfg, 1, {
    now: NOW,
    observed: [{ id: 1, online: true, lastSeen: NOW - 30_000, interface: 'wifi' }],
  });
  assert.equal(online.connection.state, 'online');
  assert.equal(online.connection.green, true);
  assert.equal(online.connection.interface, 'wifi');
  assert.match(online.connection.lastSeenFa, /ثانیه پیش/);
  const offline = c.deviceRowView(cfg, 1, { observed: [{ ip: '10.200.0.10', online: false }] });
  assert.equal(offline.connection.state, 'offline');
  assert.equal(offline.connection.green, false);
  const vague = c.deviceRowView(cfg, 1, { observed: [{ id: 1, lastSeen: NOW }] });
  assert.equal(vague.connection.state, 'UNKNOWN');
});

test('no healthy on disconnect/stale: last "online" is downgraded, never green', () => {
  for (const rt of [{ disconnected: true }, { backendDown: true }, { connected: false }, { fresh: false }]) {
    const row = c.deviceRowView(schema2(), 1, {
      ...rt, observed: [{ id: 1, online: true, lastSeen: NOW }],
    });
    assert.equal(row.connection.state, 'UNKNOWN', JSON.stringify(rt));
    assert.equal(row.connection.healthy, false);
    assert.equal(row.connection.green, false);
    assert.equal(row.connection.lastKnownOnline, true);
  }
  const h = c.healthView({ healthy: true, state: 'HEALTHY', disconnected: true, lastOkAt: NOW, now: NOW });
  assert.equal(h.healthy, false);
  assert.equal(h.green, false);
  assert.equal(h.state, 'UNAVAILABLE');
  const stale = c.healthView({ healthy: true, lastOkAt: NOW - 60_000, now: NOW });
  assert.equal(stale.state, 'UNVERIFIED');
  assert.equal(stale.green, false);
  const fresh = c.healthView({ healthy: true, lastOkAt: NOW - 1000, now: NOW });
  assert.equal(fresh.state, 'VERIFIED');
  assert.equal(fresh.green, true);
  assert.equal(c.healthView({}).state, 'UNKNOWN');
});

test('default WAN: configured vs current, failover/strict/weighted honesty', () => {
  const cfg = schema2(); // order [2,1,3], enabled [t,t,f]
  const dw = c.defaultWanView(cfg, { aliveWans: [1] });
  assert.equal(dw.configuredWan, 2);
  assert.equal(dw.configuredWanName, 'فیبر');
  assert.equal(dw.currentWan, 1); // failover falls to next alive enabled line
  assert.equal(dw.currentState, 'verified');
  assert.deepEqual(dw.enabledWans, [2, 1]);
  assert.match(dw.labelFa, /خط پیش‌فرض/);

  const noRuntime = c.defaultWanView(cfg, {});
  assert.equal(noRuntime.configuredWan, 2);
  assert.equal(noRuntime.currentWan, null);
  assert.equal(noRuntime.currentState, 'UNKNOWN'); // not guessed
  assert.equal(noRuntime.green, false);

  const noneAlive = c.defaultWanView(cfg, { aliveWans: [] });
  assert.equal(noneAlive.currentState, 'no-wan');

  const strict = c.defaultWanView(
    { wan: { mode: 'strict', enabled: [true, true], order: [1, 2] } },
    { aliveWans: [2] },
  );
  assert.equal(strict.currentWan, null); // strict never falls over
  assert.equal(strict.currentState, 'no-wan');

  const weighted = c.defaultWanView(
    { wan: { mode: 'weighted', enabled: [true, true], order: [1, 2], weights: [3, 1] } },
    { aliveWans: [1, 2] },
  );
  assert.equal(weighted.currentState, 'UNKNOWN'); // traffic split not guessed
  const weightedSelected = c.defaultWanView(
    { wan: { mode: 'weighted', enabled: [true, true], order: [1, 2] } },
    { selected: [2] },
  );
  assert.equal(weightedSelected.currentWan, 2);

  const disconnected = c.defaultWanView(cfg, { aliveWans: [2], disconnected: true });
  assert.equal(disconnected.currentState, 'UNKNOWN');
  assert.equal(disconnected.green, false);
  assert.equal(c.defaultWanView({}, {}).state, 'UNAVAILABLE');
  assert.equal(
    c.defaultWanView({ wan: { mode: 'failover', enabled: [false, false], order: [1, 2] } }, {}).state,
    'no-enabled-wan',
  );
});

test('route VPN vs direct: device rule beats global, fail-closed, unknown tunnels', () => {
  const cfg = schema2();
  const vpnUp = c.deviceRowView(cfg, 1, { aliveWans: [2], upTunnels: [2] });
  assert.equal(vpnUp.route.mode, 'vpn');
  assert.equal(vpnUp.route.direct, false);
  assert.equal(vpnUp.route.source, 'device-rule');
  assert.equal(vpnUp.route.liveTunnel, 2);
  assert.equal(vpnUp.route.state, 'verified');
  assert.equal(vpnUp.route.serviceRules.length, 1); // port rule listed separately
  assert.equal(vpnUp.route.groupRoute, 'UNAVAILABLE');

  const vpnDown = c.deviceRowView(cfg, 1, { aliveWans: [2], upTunnels: [] });
  assert.equal(vpnDown.route.state, 'fail-closed');
  assert.equal(vpnDown.effectivePolicy.activeState, 'vpn-down-fail-closed');
  assert.match(vpnDown.route.detailFa, /Fail-Closed/);

  const vpnUnknown = c.deviceRowView(cfg, 1, { aliveWans: [2] });
  assert.equal(vpnUnknown.route.state, 'UNKNOWN');
  assert.equal(vpnUnknown.route.green, false);
  assert.equal(vpnUnknown.effectivePolicy.activeState, 'UNKNOWN');

  // Device 2 has only the global preferred rule -> direct via WAN 1.
  const direct = c.deviceRowView(cfg, 2, { aliveWans: [2] });
  assert.equal(direct.route.mode, 'direct');
  assert.equal(direct.route.action, 'preferred');
  assert.equal(direct.route.source, 'global-rule');
  assert.equal(direct.route.state, 'fallback'); // preferred line down, other alive
  const directOk = c.deviceRowView(cfg, 2, { aliveWans: [1, 2] });
  assert.equal(directOk.route.state, 'verified');

  // No rules at all -> default WAN, source default.
  const bare = schema2(); bare.rules = [];
  const def = c.deviceRowView(bare, 2, { aliveWans: [1] });
  assert.equal(def.route.action, 'default');
  assert.equal(def.route.source, 'default');
  assert.equal(def.route.wan, 1);
  assert.equal(def.effectivePolicy.activeState, 'default-wan');
});

test('forced WAN down blocks; preferred falls back (route honesty)', () => {
  const cfg = schema2();
  cfg.rules = [{ device: 2, action: 'forced', wan: 1, tunnels: [], protocol: null, port: null }];
  const row = c.deviceRowView(cfg, 2, { aliveWans: [2] });
  assert.equal(row.route.state, 'wan-down');
  assert.equal(row.effectivePolicy.activeState, 'wan-down');
  assert.match(row.route.detailFa, /ترافیک بسته می‌شود/);
});

test('speed limits: tighter of device/group wins, source + shared + conflict', () => {
  const row = c.deviceRowView(schema2(), 1, {});
  // device 50000 vs group 20000 -> group cap, shared
  assert.equal(row.limits.downKbit.value, 20000);
  assert.equal(row.limits.downKbit.source, 'group');
  assert.equal(row.limits.downKbit.shared, true);
  assert.match(row.limits.downKbit.labelFa, /مشترک گروه/);
  // device-only cap
  assert.equal(row.limits.upKbit.value, 10000);
  assert.equal(row.limits.upKbit.source, 'device');
  assert.ok(row.effectivePolicy.conflicts.some((x) => x.code === 'DEVICE_EXCEEDS_GROUP_CAP'));
  assert.equal(row.effectivePolicy.sources.downKbit, 'group');

  const free = c.deviceRowView(schema2(), 2, {});
  assert.equal(free.limits.downKbit.unlimited, true);
  assert.equal(free.limits.downKbit.source, 'default');
  assert.equal(free.limits.downKbit.labelFa, 'بدون محدودیت');

  const bad = schema2(); bad.devices[0].downKbit = -5;
  const badRow = c.deviceRowView(bad, 1, {});
  assert.equal(badRow.limits.downKbit.state, 'invalid');
  assert.equal(badRow.limits.downKbit.unlimited, false); // never silently unlimited
  assert.equal(badRow.limits.downKbit.source, 'UNKNOWN');
});

test('quotas: usage percent/remaining/exceeded; missing usage is UNAVAILABLE not zero', () => {
  const cfg = schema2(); // group daily cap 5e9 shared
  const noUsage = c.deviceRowView(cfg, 1, {});
  assert.equal(noUsage.quotas.daily.state, 'UNAVAILABLE');
  assert.equal(noUsage.quotas.daily.usedBytes, null);
  assert.equal(noUsage.effectivePolicy.quotaUnknown, true);

  const usage = {
    today: { d1: [500_000_000, 4_000_000_000], g1: [500_000_000, 4_000_000_000] },
    thisMonth: { d1: [1, 2] },
  };
  const row = c.deviceRowView(cfg, 1, { usage, upTunnels: [1], aliveWans: [2] });
  assert.equal(row.quotas.daily.usedBytes, 4_500_000_000);
  assert.equal(row.quotas.daily.percent, 90);
  assert.equal(row.quotas.daily.state, 'warning');
  assert.equal(row.quotas.daily.remainingBytes, 500_000_000);
  assert.equal(row.quotas.daily.source, 'group');
  assert.equal(row.quotas.monthly.state, 'unlimited');
  assert.equal(row.quotas.monthly.usedBytes, 3);

  const over = c.deviceRowView(cfg, 1, {
    usage: { today: { g1: [0, 6_000_000_000] }, thisMonth: {} },
    upTunnels: [1], aliveWans: [2],
  });
  assert.equal(over.quotas.daily.state, 'exceeded');
  assert.equal(over.effectivePolicy.activeState, 'quota-exceeded');
});

test('effective policy: blocked sources, schedule, summary + sources map', () => {
  const cfg = schema2();
  cfg.devices[1].blocked = true;
  const blocked = c.deviceRowView(cfg, 2, { aliveWans: [1] });
  assert.equal(blocked.effectivePolicy.blocked, true);
  assert.equal(blocked.effectivePolicy.blockedSource, 'device');
  assert.equal(blocked.effectivePolicy.activeState, 'blocked');
  assert.match(blocked.effectivePolicy.summaryFa, /بسته است/);

  const outside = c.deviceRowView(schema2(), 2, { aliveWans: [1], hour: 2 });
  assert.equal(outside.effectivePolicy.schedule.now, false);
  assert.equal(outside.effectivePolicy.activeState, 'outside-hours');
  const inside = c.deviceRowView(schema2(), 2, { aliveWans: [1], hour: 12 });
  assert.equal(inside.effectivePolicy.schedule.now, true);
  const noHour = c.deviceRowView(schema2(), 2, { aliveWans: [1] });
  assert.equal(noHour.effectivePolicy.schedule.now, null);
  assert.equal(noHour.effectivePolicy.scheduleUnknown, true);

  // group blocked overrides device unblocked, with conflict reported
  const g = {
    groups: [{ id: 'iot', name: 'IoT', blocked: true }],
    devices: [{ id: 'cam', name: 'Cam', group: 'iot', blocked: false }],
  };
  const cam = c.deviceRowView(g, 'cam', {});
  assert.equal(cam.effectivePolicy.blocked, true);
  assert.equal(cam.effectivePolicy.blockedSource, 'group');
  assert.ok(cam.effectivePolicy.conflicts.some((x) => x.code === 'BLOCK_CONFLICT'));
});

test('unknown/guest policy: allow/block/unknown + guest UNAVAILABLE + counts', () => {
  const block = c.unknownGuestPolicyView(schema2());
  assert.equal(block.unknownDevices, 'block');
  assert.equal(block.guestPolicy, 'UNAVAILABLE');
  assert.equal(block.guestZone, '10.200.1.0/24');
  assert.equal(block.registeredGuestDevices, 1);
  assert.equal(block.registeredHomeDevices, 1);
  assert.match(block.guestReasonFa, /UNAVAILABLE/);

  const allow = c.unknownGuestPolicyView({ unknownDevices: 'allow', devices: [] });
  assert.equal(allow.unknownDevices, 'allow');
  assert.match(allow.unknownReasonFa, /سهمیه\/مسیر اختصاصی ندارد/);

  const missing = c.unknownGuestPolicyView({});
  assert.equal(missing.unknownDevices, 'UNKNOWN');
  assert.equal(missing.source, 'UNKNOWN');
  assert.match(missing.unknownReasonFa, /مجاز فرض نمی‌شود/);
});

test('device list counts, group list (shared caps, no group route), filter', () => {
  const list = c.deviceListView(schema2(), {
    observed: [{ id: 1, online: true }, { id: 2, online: false }],
    aliveWans: [2], upTunnels: [1],
  });
  assert.equal(list.ok, true);
  assert.deepEqual(list.counts, {
    total: 2, online: 1, offline: 1, connectionUnknown: 0, blocked: 0,
    vpn: 1, direct: 1, guest: 1, missingGroup: 0, noGroup: 1,
  });
  const fam = list.groups.find((g) => g.id === 1);
  assert.equal(fam.memberCount, 1);
  assert.equal(fam.shared, true);
  assert.equal(fam.route, 'UNAVAILABLE');
  assert.equal(fam.limits.downKbit.value, 20000);

  assert.equal(c.filterDevices(list.rows, { query: 'گوشی' }).length, 1);
  assert.equal(c.filterDevices(list.rows, { query: '10.200.1' }).length, 1);
  assert.equal(c.filterDevices(list.rows, { route: 'vpn' })[0].id, 1);
  assert.equal(c.filterDevices(list.rows, { connection: 'offline' })[0].id, 2);
  assert.equal(c.filterDevices(list.rows, { zone: 'guest' })[0].id, 2);
  assert.equal(c.filterDevices(null, {}).length, 0);
});

test('operational states: loading/pending/error/unavailable/disconnected/stale/ready', () => {
  const loading = c.operationalState({ loading: true });
  assert.equal(loading.state, 'loading');
  assert.equal(loading.showSpinner, true);
  assert.equal(loading.canSubmit, false);
  assert.equal(loading.green, false);

  const pending = c.operationalState({ pending: true, hasData: true, lastOkAt: NOW, now: NOW });
  assert.equal(pending.state, 'pending');
  assert.equal(pending.canSubmit, false);
  assert.match(pending.detailFa, /دوبار فرستاده نشود/);

  const err = c.operationalState({ error: 'REVISION_CONFLICT', hasData: true, lastOkAt: NOW, now: NOW });
  assert.equal(err.state, 'error');
  assert.equal(err.role, 'alert');
  assert.match(err.actionFa, /تازه کنید/);

  const unavail = c.operationalState({ unavailable: true });
  assert.equal(unavail.state, 'unavailable');
  assert.equal(unavail.canSubmit, false);
  assert.equal(unavail.canRetry, true);

  // Disconnected beats a fresh-looking payload and an error: never healthy.
  const down = c.operationalState({
    disconnected: true, error: 'NETWORK', hasData: true, lastOkAt: NOW, now: NOW,
  });
  assert.equal(down.state, 'disconnected');
  assert.equal(down.healthy, false);
  assert.equal(down.green, false);
  assert.equal(down.canSubmit, false);

  const stale = c.operationalState({ hasData: true, lastOkAt: NOW - 60_000, now: NOW });
  assert.equal(stale.state, 'stale');
  assert.equal(stale.green, false);

  const ready = c.operationalState({ hasData: true, lastOkAt: NOW - 1000, now: NOW });
  assert.equal(ready.state, 'ready');
  assert.equal(ready.healthy, true);
  assert.equal(ready.canSubmit, true);

  const nothing = c.operationalState({});
  assert.equal(nothing.state, 'unavailable'); // no data != ready/healthy
  assert.equal(nothing.green, false);

  const pendingUnknown = c.operationalState({ error: 'REQUEST_TIMEOUT_PENDING', hasData: true });
  assert.equal(pendingUnknown.state, 'pending-unknown');
  assert.equal(pendingUnknown.canSubmit, false);
});

test('last update: relative FA, Jalali, stale/disconnected/unknown/clock-skew', () => {
  const fresh = c.lastUpdateView({ lastOkAt: NOW - 30_000, staleAfterMs: 60_000 }, NOW);
  assert.equal(fresh.state, 'fresh');
  assert.match(fresh.labelFa, /آخرین به‌روزرسانی: .*ثانیه پیش/);
  assert.ok(fresh.jalali);
  assert.equal(fresh.iso, new Date(NOW - 30_000).toISOString());

  const stale = c.lastUpdateView({ lastOkAt: NOW - 5 * 60_000 }, NOW);
  assert.equal(stale.state, 'stale');
  assert.match(stale.labelFa, /دقیقه پیش \(قدیمی\)/);

  const down = c.lastUpdateView({ lastOkAt: NOW - 1000, disconnected: true }, NOW);
  assert.equal(down.state, 'disconnected');
  assert.equal(down.stale, true);

  const unknown = c.lastUpdateView({}, NOW);
  assert.equal(unknown.known, false);
  assert.match(unknown.labelFa, /نامشخص/);

  const skew = c.lastUpdateView({ lastOkAt: NOW + 60_000 }, NOW);
  assert.equal(skew.clockSkew, true);
  assert.equal(skew.ageMs, 0);
});

test('FA errors: message + action + retryable; raw/secret text never echoed', () => {
  const net = c.errorView('NETWORK');
  assert.equal(net.success, false);
  assert.match(net.messageFa, /ارتباط با سرویس/);
  assert.ok(net.actionFa.length > 0);
  assert.equal(net.retryable, true);
  assert.equal(net.preserveDraft, true);

  const admin = c.errorView({ code: 'ADMIN_REQUIRED' });
  assert.equal(admin.retryable, false);
  assert.match(admin.actionFa, /بیننده/);

  const timeout = c.errorView(new Error('REQUEST_TIMEOUT_PENDING'));
  assert.equal(timeout.pendingUnknown, true);
  assert.equal(timeout.state, 'pending-unknown');

  const secret = c.errorView(new Error('boom token=supersecret vless://uuid@host'));
  assert.equal(secret.code, 'UNKNOWN');
  assert.ok(!secret.messageFa.includes('supersecret'));
  assert.ok(!secret.messageFa.includes('vless'));
  assert.ok(secret.actionFa.length > 0);

  const serverFa = c.errorView({ code: 'WHATEVER_CODE', messageFa: 'خطا password=hunter2 رخ داد' });
  assert.ok(!serverFa.messageFa.includes('hunter2'));
  assert.match(serverFa.messageFa, /REDACTED/);
});

test('confirm sensitive: known actions + change list require confirmation', () => {
  for (const id of ['delete-device', 'block-device', 'allow-unknown-devices',
    'disable-wan', 'open-port', 'restore-backup', 'system-reboot']) {
    const v = c.confirmView(id);
    assert.equal(v.requiresConfirmation, true, id);
    assert.equal(v.level, 'danger');
    assert.equal(v.confirmLabelFa, 'تأیید می‌کنم');
    assert.equal(v.cancelLabelFa, 'انصراف');
    assert.match(v.bodyFa, /تأیید نکنید چیزی فرستاده نمی‌شود/);
  }
  const changes = c.confirmView('apply', { changes: ['بازکردن پورت 443 روی خط 1'] });
  assert.equal(changes.requiresConfirmation, true);
  assert.match(changes.bodyFa, /بازکردن پورت/);
  const normal = c.confirmView('refresh');
  assert.equal(normal.requiresConfirmation, false);
  assert.equal(normal.level, 'normal');
});

test('double-submit guard: second concurrent run refused, releases on error', async () => {
  const guard = c.createSubmitGuard();
  let calls = 0;
  let release;
  const first = guard.run('apply', async () => {
    calls += 1;
    await new Promise((r) => { release = r; });
    return 'done';
  });
  const second = await guard.run('apply', async () => { calls += 1; return 'again'; });
  assert.equal(second.ok, false);
  assert.equal(second.doubleSubmit, true);
  assert.match(second.error.messageFa, /دوباره فرستاده نشد/);
  assert.equal(guard.isHeld('apply'), true);
  release();
  assert.deepEqual(await first, { ok: true, value: 'done' });
  assert.equal(calls, 1);
  assert.equal(guard.isHeld('apply'), false);

  const failed = await guard.run('apply', async () => { throw new Error('NETWORK'); });
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, 'NETWORK');
  assert.equal(guard.isHeld('apply'), false); // released after failure too
  const retry = await guard.run('apply', async () => 'ok');
  assert.equal(retry.ok, true);

  // Independent keys do not block each other.
  assert.equal(guard.tryAcquire('a'), true);
  assert.equal(guard.tryAcquire('a'), false);
  assert.equal(guard.tryAcquire('b'), true);
  guard.clear();
  assert.deepEqual(guard.pendingKeys(), []);
});

test('submit button view: pending/disconnected/viewer disabled with FA reason', () => {
  const pending = c.submitButtonView({ pending: true, labelFa: 'اعمال' });
  assert.equal(pending.disabled, true);
  assert.equal(pending.ariaBusy, true);
  assert.match(pending.labelFa, /در حال انجام/);
  const down = c.submitButtonView({ disconnected: true });
  assert.equal(down.disabled, true);
  assert.match(down.reasonFa, /قطع است/);
  const viewer = c.submitButtonView({ role: 'viewer', control: 'edit-device' });
  assert.equal(viewer.visible, false);
  assert.equal(viewer.disabled, true);
  const admin = c.submitButtonView({ role: 'admin', control: 'view-devices' });
  assert.equal(admin.visible, true);
  assert.equal(admin.disabled, false);
});

test('RBAC visibility: admin sees all, viewer read-only, operator limited, unknown none', () => {
  const admin = c.controlVisibility('admin');
  assert.equal(admin.labelFa, 'مدیر');
  assert.ok(admin.controls.every((x) => x.visible));
  const del = admin.controls.find((x) => x.id === 'delete-device');
  assert.equal(del.sensitive, true);
  assert.equal(del.requiresConfirmation, true);
  assert.equal(del.allowedNow, false); // until confirmed/step-up
  assert.equal(c.canPerform('admin', 'delete-device', { confirmed: true }).allowed, true);
  assert.equal(c.canPerform('admin', 'view-devices').allowed, true);

  const viewer = c.controlVisibility('viewer');
  assert.equal(viewer.readOnly, true);
  const visible = viewer.controls.filter((x) => x.visible).map((x) => x.id);
  assert.deepEqual(visible, ['view-devices']);
  for (const id of ['edit-device', 'delete-device', 'edit-route', 'edit-vpn', 'restore-backup']) {
    const ctl = viewer.controls.find((x) => x.id === id);
    assert.equal(ctl.visible, false, id);
    assert.match(ctl.reasonFa, /بیننده فقط مشاهده/);
    assert.equal(c.canPerform('viewer', id, { confirmed: true }).allowed, false);
  }

  const operator = c.controlVisibility('operator');
  const opVisible = operator.controls.filter((x) => x.visible).map((x) => x.id);
  assert.deepEqual(opVisible.sort(), ['create-backup', 'edit-quota', 'view-devices']);

  const unknown = c.controlVisibility('superuser');
  assert.equal(unknown.known, false);
  assert.ok(unknown.controls.every((x) => !x.visible && !x.enabled));
  assert.equal(c.canPerform(null, 'view-devices').reason, 'UNKNOWN_ROLE');
  assert.equal(c.canPerform('admin', 'nope').reason, 'UNKNOWN_CONTROL');

  // Row-level actions follow the same visibility.
  const row = c.deviceRowView(schema2(), 1, { role: 'viewer' });
  assert.deepEqual(row.actions.filter((a) => a.visible).map((a) => a.id), ['view-devices']);
});

test('panelStateView combines operational + devices + WAN + guest + controls', () => {
  const panel = c.panelStateView(schema2(), {
    role: 'admin', aliveWans: [2], upTunnels: [1],
    lastOkAt: NOW - 1000, now: NOW, healthy: true,
    observed: [{ id: 1, online: true }],
  });
  assert.equal(panel.labOnly, true);
  assert.equal(panel.dir, 'rtl');
  assert.equal(panel.operational.state, 'ready');
  assert.equal(panel.devices.counts.total, 2);
  assert.equal(panel.defaultWan.configuredWan, 2);
  assert.equal(panel.unknownGuest.unknownDevices, 'block');
  assert.ok(panel.controls.controls.every((x) => x.visible));

  const down = c.panelStateView(schema2(), {
    role: 'viewer', disconnected: true, lastOkAt: NOW - 1000, now: NOW,
    healthy: true, observed: [{ id: 1, online: true }],
  });
  assert.equal(down.operational.state, 'disconnected');
  assert.equal(down.health.green, false);
  assert.equal(down.devices.rows[0].connection.green, false);
  assert.equal(down.defaultWan.green, false);
});

test('inputs are never mutated', () => {
  const cfg = schema2();
  const snapshot = structuredClone(cfg);
  const rt = { aliveWans: [2], upTunnels: [1], observed: [{ id: 1, online: true }] };
  const rtSnapshot = structuredClone(rt);
  c.panelStateView(cfg, { ...rt, role: 'admin' });
  c.deviceListView(cfg, rt);
  assert.deepEqual(cfg, snapshot);
  assert.deepEqual(rt, rtSnapshot);
});
