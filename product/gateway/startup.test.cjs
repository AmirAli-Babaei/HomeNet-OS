'use strict';
// LAB_ONLY tests for startup reconciliation / release gate. Pure simulation:
// no process execution, no network, no modem, no host changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  VERSION, defaultDesiredState, checkCapabilities, reconcileStartup,
  assessRestart, buildStartupPlan, validatePlanCommands,
  buildVersionManifest, evaluateReleaseChecklist, simulateStartupE2E, main,
} = require('./startup.cjs');

const svc = (id, desired, extra = {}) => ({ id, desired, ...extra });
const item = (report, id) => report.items.find((i) => i.id === id);

test('reconcile: in-sync, drift start/stop, and active only from actual', () => {
  const r = reconcileStartup({
    desired: [svc('a', 'active'), svc('b', 'active'), svc('c', 'inactive'), svc('d', 'inactive')],
    actual: { a: 'active', b: 'inactive', c: 'active', d: 'inactive' },
  });
  assert.equal(r.ok, true);
  assert.equal(item(r, 'a').status, 'IN_SYNC'); assert.equal(item(r, 'a').active, true);
  // Desired-active but actual-inactive: DRIFT + start, NEVER active.
  assert.equal(item(r, 'b').status, 'DRIFT'); assert.equal(item(r, 'b').action, 'start');
  assert.equal(item(r, 'b').active, false);
  assert.equal(item(r, 'c').action, 'stop'); assert.equal(item(r, 'c').active, true);
  assert.equal(item(r, 'd').status, 'IN_SYNC'); assert.equal(item(r, 'd').active, false);
  assert.equal(r.summary.active, 2); // only a and c are actually active
  assert.equal(r.converged, false);
  assert.equal(r.applied, false); assert.equal(r.hostNetworkChange, false);
});

test('reconcile: failed -> restart drift; unknown/unavailable/missing never active', () => {
  const r = reconcileStartup({
    desired: [svc('a', 'active'), svc('b', 'active'), svc('c', 'active'), svc('d', 'active')],
    actual: [{ id: 'a', state: 'failed' }, { id: 'b', state: 'unknown' }, { id: 'c', state: 'unavailable' }],
    // d missing entirely
  });
  assert.equal(item(r, 'a').action, 'restart'); assert.equal(item(r, 'a').active, false);
  assert.equal(item(r, 'b').status, 'UNKNOWN'); assert.equal(item(r, 'b').action, 'investigate');
  assert.equal(item(r, 'c').status, 'UNAVAILABLE');
  assert.equal(item(r, 'd').status, 'UNKNOWN'); assert.equal(item(r, 'd').actual, 'unknown');
  assert.equal(r.summary.active, 0);
  assert.equal(r.converged, false);
});

test('capability check: only explicit true unblocks; false/UNKNOWN/missing block', () => {
  const desired = [svc('wan', 'active', { requires: ['multiwan-engine'] })];
  for (const capabilities of [{}, { 'multiwan-engine': false }, { 'multiwan-engine': 'UNKNOWN' }, { 'multiwan-engine': 'yes' }]) {
    const r = reconcileStartup({ desired, actual: { wan: 'inactive' }, capabilities });
    assert.equal(item(r, 'wan').status, 'BLOCKED', JSON.stringify(capabilities));
    assert.equal(item(r, 'wan').action, 'none');
    assert.deepEqual(item(r, 'wan').blockedBy, ['multiwan-engine']);
    assert.equal(checkCapabilities(desired, capabilities).ok, false);
  }
  const ok = reconcileStartup({ desired, actual: { wan: 'inactive' }, capabilities: { 'multiwan-engine': true } });
  assert.equal(item(ok, 'wan').action, 'start');
  assert.equal(checkCapabilities(desired, { 'multiwan-engine': true }).ok, true);
  // A blocked-but-already-active service is still reported honestly active,
  // and a desired-inactive service needs no capability.
  const idle = reconcileStartup({ desired: [svc('wan', 'inactive', { requires: ['x'] })], actual: { wan: 'inactive' } });
  assert.equal(item(idle, 'wan').status, 'IN_SYNC');
});

test('dependencies: order, blocked dependency, cycle and bad input are errors', () => {
  const desired = [
    svc('panel', 'active', { dependsOn: ['core'], priority: 1 }),
    svc('core', 'active', { requires: ['engine'], priority: 2 }),
  ];
  const blocked = reconcileStartup({ desired, actual: { core: 'inactive', panel: 'inactive' }, capabilities: {} });
  assert.deepEqual(blocked.items.map((i) => i.id), ['core', 'panel']); // dependency first
  assert.equal(item(blocked, 'core').status, 'BLOCKED');
  assert.equal(item(blocked, 'panel').status, 'BLOCKED'); // dependency not ready
  const ready = reconcileStartup({ desired, actual: { core: 'inactive', panel: 'inactive' }, capabilities: { engine: true } });
  assert.equal(item(ready, 'core').action, 'start');
  assert.equal(item(ready, 'panel').action, 'start'); // dep planned to start

  const cycle = reconcileStartup({
    desired: [svc('a', 'active', { dependsOn: ['b'] }), svc('b', 'active', { dependsOn: ['a'] })],
    actual: {},
  });
  assert.equal(cycle.ok, false);
  assert.ok(cycle.errors.some((e) => e.code === 'DEPENDENCY_CYCLE'));

  const bad = reconcileStartup({
    desired: [svc('a', 'active'), svc('a', 'active'), svc('b', 'running'), svc('c', 'active', { dependsOn: ['ghost'] })],
    actual: { a: 'running' },
  });
  assert.equal(bad.ok, false);
  for (const code of ['DUPLICATE_SERVICE', 'INVALID_DESIRED_STATE', 'UNKNOWN_DEPENDENCY', 'INVALID_ACTUAL_STATE']) {
    assert.ok(bad.errors.some((e) => e.code === code), code);
  }
});

test('disabled desired: never started, stopped if somehow active', () => {
  const r = reconcileStartup({
    desired: [svc('hw', 'disabled', { requires: ['hardware'] }), svc('hw2', 'disabled')],
    actual: { hw: 'inactive', hw2: 'active' },
  });
  assert.equal(item(r, 'hw').status, 'DISABLED'); assert.equal(item(r, 'hw').action, 'none');
  assert.equal(item(r, 'hw2').action, 'stop');
});

test('assessRestart: inactive/failed/unknown after restart is NEVER claimed active', () => {
  const good = assessRestart({ id: 'a', before: 'failed', after: 'active' });
  assert.equal(good.active, true); assert.equal(good.claim, 'active');
  assert.equal(good.status, 'ACTIVE_VERIFIED');
  for (const after of ['inactive', 'failed', 'unknown', 'unavailable', undefined, 'ACTIVE-ish']) {
    const r = assessRestart({ id: 'a', before: 'active', after });
    assert.equal(r.active, false, String(after));
    assert.equal(r.claim, 'not-active', String(after));
    assert.notEqual(r.status, 'ACTIVE_VERIFIED');
  }
  assert.equal(assessRestart({ id: 'a', after: 'inactive' }).status, 'RESTART_NOT_ACTIVE');
});

test('unified startup plan: ordered phases, dry-run, no host network change', () => {
  const plan = buildStartupPlan({
    desired: [
      svc('panel', 'active', { dependsOn: ['core'], priority: 1 }),
      svc('core', 'active', { priority: 2 }),
      svc('wan', 'active', { requires: ['multiwan-engine'], priority: 3 }),
      svc('mystery', 'active', { priority: 4 }),
    ],
    actual: { core: 'failed', panel: 'inactive', wan: 'inactive' }, // mystery unknown
    capabilities: {},
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.applied, false); assert.equal(plan.hostNetworkChange, false);
  assert.ok(plan.steps.every((s) => s.executes === false && s.dryRun === true && s.mutatesHostNetwork === false));
  assert.deepEqual(plan.steps.map((s) => s.order), plan.steps.map((_, i) => i + 1));
  const ids = plan.steps.map((s) => s.id);
  assert.equal(ids[0], 'capability-check');
  assert.ok(ids.indexOf('restart:core') < ids.indexOf('start:panel'), 'dependency before dependent');
  assert.ok(!ids.some((i) => i.endsWith(':wan')), 'blocked service gets no apply step');
  assert.ok(ids.includes('investigate:mystery'));
  assert.equal(ids[ids.length - 1], 'startup-report');
  assert.equal(plan.validation.ok, true);
});

test('validatePlanCommands rejects host-mutating commands', () => {
  for (const command of ['ip route add default dev eth0', 'iptables -A FORWARD -j DROP',
    'nft add rule inet filter forward drop', 'systemctl restart networking',
    'netsh interface ip set address x static 1.2.3.4', 'reboot', 'echo hi; ip link set eth0 down']) {
    const v = validatePlanCommands([{ id: 'x', command, mutatesHostNetwork: false }]);
    assert.equal(v.ok, false, command);
  }
  assert.equal(validatePlanCommands([{ id: 'x', command: 'node product/gateway/lab-start.cjs --check' }]).ok, true);
  assert.equal(validatePlanCommands([{ id: 'x', command: 'lab-guest service start core', mutatesHostNetwork: true }]).ok, false);
});

test('version manifest: v0.1.0-alpha candidate, installable forced false', () => {
  const m = buildVersionManifest();
  assert.equal(m.version, '0.1.0-alpha'); assert.equal(VERSION, '0.1.0-alpha');
  assert.equal(m.candidate, true); assert.equal(m.installable, false);
  assert.equal(m.labOnly, true); assert.deepEqual(m.artifacts, []);
  assert.deepEqual(m.targets, ['GreenPacket D5H-EA62', 'ZLT X28']);
  assert.equal(m.hardware['D5H-EA62'], 'UNKNOWN'); assert.equal(m.hardware['ZLT X28'], 'UNKNOWN');
  assert.ok(m.knownLimitations.includes('not-installable'));
  // A caller trying to flip the flag is overridden, and it is disclosed.
  const flipped = buildVersionManifest({ installable: true, version: '9.9.9' });
  assert.equal(flipped.installable, false); assert.equal(flipped.installableOverridden, true);
  assert.equal(flipped.version, '0.1.0-alpha');
});

test('release checklist: pending by default; complete evidence still not installable', () => {
  const fresh = evaluateReleaseChecklist();
  assert.equal(fresh.readyForInstall, false);
  assert.equal(fresh.checklistComplete, false);
  assert.ok(fresh.blockers.includes('hardware-d5h'));
  assert.ok(fresh.blockers.includes('manifest-not-installable'));
  const all = Object.fromEntries(fresh.items.map((i) => [i.id, true]));
  const done = evaluateReleaseChecklist(all);
  assert.equal(done.checklistComplete, true);
  assert.equal(done.readyForInstall, false); // manifest gate still closed
  assert.deepEqual(done.blockers, ['manifest-not-installable']);
  // Truthy-but-not-true evidence does not count.
  assert.equal(evaluateReleaseChecklist({ 'tests-green': 'yes' }).items
    .find((i) => i.id === 'tests-green').status, 'pending');
});

test('default desired state: hardware service disabled, engines capability-gated', () => {
  const r = reconcileStartup({ actual: {} }); // defaults, nothing observed
  assert.equal(item(r, 'wifi-cellular').status, 'DISABLED');
  assert.equal(r.summary.active, 0); // nothing observed => nothing claimed active
  assert.equal(r.converged, false);
  assert.ok(defaultDesiredState().every((s) => s.id && s.desired));
});

test('E2E simulation: honest convergence only on verified post-state', () => {
  const desired = [svc('core', 'active'), svc('panel', 'active', { dependsOn: ['core'] }),
    svc('wan', 'active', { requires: ['multiwan-engine'] })];
  const good = simulateStartupE2E({
    desired,
    actualBefore: { core: 'failed', panel: 'inactive', wan: 'inactive' },
    actualAfter: { core: 'active', panel: 'active', wan: 'inactive' },
    capabilities: {}, // wan stays blocked, so NOT converged overall
  });
  assert.equal(good.simulated, true); assert.equal(good.applied, false);
  assert.deepEqual(good.activeServices.sort(), ['core', 'panel']);
  assert.equal(good.converged, false); // wan blocked: no false convergence
  assert.ok(good.restarts.every((x) => x.active)); // core+panel verified
  assert.equal(good.manifest.installable, false);
  assert.equal(good.checklist.readyForInstall, false);

  // Restart that leaves the service inactive: reported not-active end to end.
  const bad = simulateStartupE2E({
    desired: [svc('core', 'active')],
    actualBefore: { core: 'failed' },
    actualAfter: { core: 'inactive' },
  });
  assert.equal(bad.restarts[0].status, 'RESTART_NOT_ACTIVE');
  assert.equal(bad.restarts[0].active, false);
  assert.deepEqual(bad.activeServices, []);
  assert.equal(bad.converged, false);

  const converged = simulateStartupE2E({
    desired: [svc('core', 'active')],
    actualBefore: { core: 'inactive' },
    actualAfter: { core: 'active' },
  });
  assert.equal(converged.converged, true);
  assert.deepEqual(converged.activeServices, ['core']);
});

test('input secrets are never echoed in reports', () => {
  const r = reconcileStartup({
    desired: [{ id: 'a', desired: 'active', password: 'FAKE_SECRET', token: 'FAKE_TOKEN' }],
    actual: { a: 'active' },
  });
  const text = JSON.stringify(r) + JSON.stringify(buildStartupPlan({ desired: [svc('a', 'active')] }));
  assert.ok(!text.includes('FAKE_SECRET') && !text.includes('FAKE_TOKEN'));
});

test('module source executes nothing: no child_process / network imports', () => {
  const src = fs.readFileSync(path.join(__dirname, 'startup.cjs'), 'utf8');
  for (const banned of ["require('node:child_process')", "require('node:net')",
    "require('node:http')", "require('node:dgram')", 'execSync', '.spawn(']) {
    assert.ok(!src.includes(banned), banned);
  }
  assert.ok(!/require\(/.test(src), 'module has no requires at all');
});

test('CLI: manifest/checklist/plan print JSON, bad option exits 2', () => {
  const out = [];
  assert.equal(main(['--manifest'], { log: (s) => out.push(s), error: () => {} }), 0);
  assert.equal(JSON.parse(out[0]).installable, false);
  out.length = 0;
  assert.equal(main(['--checklist'], { log: (s) => out.push(s), error: () => {} }), 0);
  assert.equal(JSON.parse(out[0]).readyForInstall, false);
  out.length = 0;
  assert.equal(main([], { log: (s) => out.push(s), error: () => {} }), 0);
  const plan = JSON.parse(out[0]);
  assert.equal(plan.hostNetworkChange, false);
  assert.equal(plan.reconciliation.summary.active, 0); // unknown actual, honest
  const err = [];
  assert.equal(main(['--install'], { log: () => {}, error: (s) => err.push(s) }), 2);
  assert.ok(err.join('\n').includes('Usage:'));
});
