// LAB_ONLY tests: pure device/group model.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const d = require('./devices.cjs');

const base = () => ({
  groups: [
    { id: 'family', name: 'Family', policy: 'restricted', priority: 4, downKbit: 20000, dailyBytes: 5e9, schedule: [{ days: [0, 1, 2, 3, 4, 5, 6], start: '06:00', end: '23:00' }] },
    { id: 'iot', name: 'IoT', blocked: false },
  ],
  devices: [
    { id: 'phone', name: 'Phone', mac: 'AA-BB-CC-DD-EE-01', ip: '192.168.1.10', group: 'family' },
    { id: 'tv', name: 'TV', group: 'iot', downKbit: 5000 },
    { id: 'laptop', name: 'Laptop' },
  ],
});
const codes = (r) => (r.errors || []).map((e) => e.code);

test('valid config passes; mac/ip normalization', () => {
  assert.equal(d.validateDevicesConfig(base()).ok, true);
  assert.equal(d.normalizeMac('AA-BB-CC-DD-EE-01'), 'aa:bb:cc:dd:ee:01');
  assert.equal(d.normalizeMac('aabb.ccdd.ee01'), 'aa:bb:cc:dd:ee:01');
  assert.equal(d.normalizeMac('zz:bb:cc:dd:ee:01'), null);
  assert.equal(d.isValidIpv4('192.168.1.256'), false);
  assert.equal(d.isValidIpv4('192.168.01.1'), false);
});

test('duplicate/missing/invalid ids, refs, mac, ip rejected', () => {
  const cfg = base();
  cfg.devices.push({ id: 'phone', name: 'Dup' }, { name: 'NoId' }, { id: 'bad id!', name: 'X' },
    { id: 'ghost', name: 'G', group: 'nope' }, { id: 'm2', name: 'M', mac: 'aa:bb:cc:dd:ee:01', ip: '192.168.1.10' });
  cfg.groups.push({ id: 'family', name: 'Dup group' });
  const r = d.validateDevicesConfig(cfg);
  assert.equal(r.ok, false);
  for (const c of ['DUPLICATE_DEVICE_ID', 'MISSING_ID', 'INVALID_ID', 'UNKNOWN_GROUP', 'DUPLICATE_MAC', 'DUPLICATE_IP', 'DUPLICATE_GROUP_ID']) {
    assert.ok(codes(r).includes(c), c);
  }
});

test('field validation: rename/policy/priority/speed/quota/schedule/block', () => {
  const cfg = base();
  assert.equal(d.renameDevice(cfg, 'phone', '  ').error, 'MISSING_NAME');
  assert.equal(d.renameDevice(cfg, 'phone', 'My Phone').ok, true);
  assert.equal(d.renameGroup(cfg, 'family', '').error, 'MISSING_NAME');
  assert.equal(d.setDevicePolicy(cfg, 'phone', 'sometimes').error, 'INVALID_POLICY');
  assert.equal(d.setDevicePriority(cfg, 'phone', 0).error, 'INVALID_PRIORITY');
  assert.equal(d.setDevicePriority(cfg, 'phone', 11).error, 'INVALID_PRIORITY');
  assert.equal(d.setDevicePriority(cfg, 'phone', 2.5).error, 'INVALID_PRIORITY');
  assert.equal(d.setDeviceSpeed(cfg, 'phone', { downKbit: -1 }).error, 'INVALID_SPEED_LIMIT');
  assert.equal(d.setDeviceQuota(cfg, 'phone', { dailyBytes: -5 }).error, 'INVALID_QUOTA');
  assert.equal(d.setDeviceBlocked(cfg, 'phone', 'yes').error, 'INVALID_BLOCKED');
  assert.equal(d.setDeviceSchedule(cfg, 'phone', [{ days: [7], start: '06:00', end: '07:00' }]).error, 'INVALID_SCHEDULE_DAYS');
  assert.equal(d.setDeviceSchedule(cfg, 'phone', [{ days: [1, 1], start: '06:00', end: '07:00' }]).error, 'INVALID_SCHEDULE_DAYS');
  assert.equal(d.setDeviceSchedule(cfg, 'phone', [{ days: [1], start: '25:00', end: '07:00' }]).error, 'INVALID_SCHEDULE_TIME');
  assert.equal(d.setDeviceSchedule(cfg, 'phone', [{ days: [1], start: '07:00', end: '07:00' }]).error, 'EMPTY_SCHEDULE_WINDOW');
  // overnight window is legal
  assert.equal(d.setDeviceSchedule(cfg, 'phone', [{ days: [5], start: '22:00', end: '02:00' }]).ok, true);
});

test('group CRUD: create/update/delete-with-members modes, immutability', () => {
  const cfg = base();
  const snapshot = structuredClone(cfg);
  assert.equal(d.createGroup(cfg, { id: 'family', name: 'Again' }).error, 'DUPLICATE_GROUP_ID');
  assert.equal(d.createGroup(cfg, { id: 'kids', name: 'Kids' }).ok, true);
  assert.equal(d.updateGroup(cfg, 'missing', { name: 'X' }).error, 'GROUP_NOT_FOUND');
  assert.equal(d.updateGroup(cfg, 'family', { id: 'other' }).error, 'ID_IMMUTABLE');
  const del = d.deleteGroup(cfg, 'family');
  assert.equal(del.ok, false);
  assert.equal(del.error, 'GROUP_HAS_MEMBERS');
  assert.deepEqual(del.members, ['phone']);
  const un = d.deleteGroup(cfg, 'family', { mode: 'unassign' });
  assert.equal(un.ok, true);
  assert.equal(un.config.devices.find((x) => x.id === 'phone').group, null);
  assert.equal(d.deleteGroup(cfg, 'family', { mode: 'reassign', reassignTo: 'family' }).error, 'INVALID_REASSIGN_TARGET');
  assert.equal(d.deleteGroup(cfg, 'family', { mode: 'reassign', reassignTo: 'nope' }).error, 'INVALID_REASSIGN_TARGET');
  const re = d.deleteGroup(cfg, 'family', { mode: 'reassign', reassignTo: 'iot' });
  assert.equal(re.config.devices.find((x) => x.id === 'phone').group, 'iot');
  assert.equal(d.deleteGroup(cfg, 'iot', { mode: 'bogus' }).error, 'INVALID_DELETE_MODE');
  assert.deepEqual(cfg, snapshot); // input never mutated
});

test('device CRUD + assign validation', () => {
  const cfg = base();
  assert.equal(d.createDevice(cfg, { id: 'phone', name: 'Dup' }).error, 'DUPLICATE_DEVICE_ID');
  assert.equal(d.assignDeviceToGroup(cfg, 'laptop', 'nope').error, 'UNKNOWN_GROUP');
  assert.equal(d.assignDeviceToGroup(cfg, 'missing', 'iot').error, 'DEVICE_NOT_FOUND');
  const a = d.assignDeviceToGroup(cfg, 'laptop', 'iot');
  assert.equal(a.config.devices.find((x) => x.id === 'laptop').group, 'iot');
  assert.equal(d.assignDeviceToGroup(a.config, 'laptop', null).config.devices.find((x) => x.id === 'laptop').group, null);
  assert.equal(d.deleteDevice(cfg, 'tv').ok, true);
  assert.equal(d.deleteDevice(cfg, 'tv').config.devices.length, 2);
});

test('inheritance, device override, caps and conflicts', () => {
  const cfg = base();
  const phone = d.resolveEffectivePolicy(cfg, 'phone');
  assert.equal(phone.effective.policy, 'restricted'); // from group
  assert.equal(phone.sources.policy, 'group');
  assert.equal(phone.effective.downKbit, 20000);
  assert.equal(phone.effective.priority, 4);
  assert.equal(phone.effective.schedule[0].start, '06:00');
  assert.equal(phone.effective.upKbit, null); // unlimited
  assert.deepEqual(phone.conflicts, []);

  const over = d.updateDevice(cfg, 'phone', { priority: 1, downKbit: 50000, policy: 'allow' }).config;
  const eff = d.resolveEffectivePolicy(over, 'phone');
  assert.equal(eff.effective.priority, 1); // device override wins
  assert.equal(eff.effective.downKbit, 20000); // group cap still binds
  assert.equal(eff.effective.policy, 'restricted'); // most restrictive wins
  assert.ok(eff.conflicts.some((c) => c.code === 'DEVICE_EXCEEDS_GROUP_CAP' && c.field === 'downKbit'));
  assert.ok(eff.conflicts.some((c) => c.code === 'POLICY_CONFLICT'));

  const blocked = d.updateGroup(cfg, 'iot', { blocked: true }).config;
  const tv = d.resolveEffectivePolicy(blocked, 'tv');
  assert.equal(tv.effective.blocked, true);
  const unblock = d.updateDevice(blocked, 'tv', { blocked: false }).config;
  const tv2 = d.resolveEffectivePolicy(unblock, 'tv');
  assert.equal(tv2.effective.blocked, true);
  assert.ok(tv2.conflicts.some((c) => c.code === 'BLOCK_CONFLICT'));
  assert.equal(d.resolveEffectivePolicy(cfg, 'missing').error, 'DEVICE_NOT_FOUND');
  const laptop = d.resolveEffectivePolicy(cfg, 'laptop');
  assert.equal(laptop.effective.priority, 5);
  assert.equal(laptop.sources.priority, 'default');
});

test('configured vs observed distinction; missing observation != offline', () => {
  const cfg = base();
  const none = d.classifyDevices(cfg, null);
  assert.equal(none.liveStatus, 'UNAVAILABLE');
  assert.deepEqual(none.configuredNotObserved, []);
  assert.ok(none.configured.every((x) => x.status === 'configured-observation-unavailable'));
  const r = d.classifyDevices(cfg, [
    { mac: 'aa:bb:cc:dd:ee:01', online: true, lastSeen: '2026-12-26T00:00:00Z' },
    { mac: '11:22:33:44:55:66', ip: '192.168.1.99', online: true },
  ]);
  assert.equal(r.liveStatus, 'OBSERVED');
  assert.deepEqual(r.matched.map((x) => x.id), ['phone']);
  assert.deepEqual(r.configuredNotObserved.map((x) => x.id), ['tv', 'laptop']);
  assert.equal(r.observedNotConfigured.length, 1);
  assert.equal(r.observedNotConfigured[0].status, 'observed-not-configured');
  assert.equal(cfg.devices.length, 3); // unknown never auto-added
});

test('revision-check helper + applyWithRevision', () => {
  assert.deepEqual(d.checkRevision(3, 3), { ok: true, revision: 3 });
  assert.deepEqual(d.checkRevision(2, 3), { ok: false, error: 'REVISION_CONFLICT', expectedRevision: 2, currentRevision: 3 });
  assert.equal(d.checkRevision(-1, 3).error, 'INVALID_REVISION');
  assert.equal(d.checkRevision(1.5, 3).error, 'INVALID_REVISION');
  const cfg = base();
  const ok = d.applyWithRevision(cfg, 7, 7, (c) => d.renameDevice(c, 'tv', 'Living TV'));
  assert.equal(ok.ok, true);
  assert.equal(ok.revision, 8);
  const stale = d.applyWithRevision(cfg, 6, 7, (c) => d.renameDevice(c, 'tv', 'X'));
  assert.equal(stale.error, 'REVISION_CONFLICT');
});
