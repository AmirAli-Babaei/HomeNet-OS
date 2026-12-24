'use strict';
// Run directly under Node's permission model. The night file is JSON data only.
// node --permission --allow-fs-read=. --allow-fs-read=../../reports/d5h/20261213T044703Z-night-8bd71f/LAB_CASES.json engine.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { decide, weighted, healthSeries } = require('./engine.js');

const source = join(__dirname, '../../reports/d5h/20261213T044703Z-night-8bd71f/LAB_CASES.json');
const cases = JSON.parse(readFileSync(source, 'utf8')).cases;
const fixture = id => structuredClone(cases.find(x => x.id === id));
const session = (wan, kind = 'established') => ({ wan, kind, until_s: 60, vpn: false, generation: 7 });
const base = () => fixture('T01');
const link = (d, row, previous = null) => ({
  ...d, clock_s: row.second, previous,
  health: { ...d.health, dsl: { ...d.health.dsl, up: row.usable } }
});

test('X05 cold sync at 0 does not imply PPP readiness before 8', () => {
  const { inputs, policy, expected } = fixture('X05');
  const d = base().inputs;
  assert.deepEqual(inputs.seconds.map(clock_s => decide({
    ...d, clock_s, ppp_ready: clock_s >= inputs.ready_s
  }, policy).action), expected);
});

test('X06 two consecutive losses retain DSL', () => {
  const { inputs, policy, expected } = fixture('X06');
  const series = healthSeries(inputs.responses);
  assert.deepEqual(series.map(x => x.state), ['Up', 'Degraded', 'Degraded', 'Up', 'Up']);
  assert.deepEqual(series.map(row => decide(link(base().inputs, row), policy).action), expected);
});

test('X07 quorum, transitions and inclusive recovery time', () => {
  const { inputs, expected } = fixture('X07');
  const rows = healthSeries(inputs.responses);
  const transitions = rows.filter((x, i) => x.state !== (i ? rows[i - 1].state : inputs.initial));
  assert.deepEqual([...transitions.map(x => x.second), rows.at(-1).state], expected);
  assert.deepEqual(transitions.map(x => x.state), ['Degraded', 'Down', 'Recovering', 'Up']);
  assert.equal(rows[3].consecutive_bad, 3);
  assert.equal(rows[4].stable_s, 0);
  assert.deepEqual(rows[8], {
    second: 16, state: 'Recovering', usable: false, stable_s: 8, consecutive_good: 5, consecutive_bad: 0
  });
  assert.equal(rows.at(-1).stable_s, 30);
});

test('X08 healthy established fiber and new flow at 36 and 38', () => {
  const { inputs, policy, expected } = fixture('X08');
  const d = base().inputs;
  const result = healthSeries(inputs.responses).slice(-2).flatMap(row =>
    [session('fiber'), null].map(prev => decide(link(d, row, prev), policy).action));
  assert.deepEqual(result, expected);
});

for (const id of ['X09', 'X10', 'X12', 'X13']) {
  test(id + ' symbolic routes', () => {
    const { inputs, policy, expected } = fixture(id);
    assert.deepEqual(inputs.map(d => decide(d, policy).action), expected);
  });
}

test('X16 10,000 independent SHA-256 references, allocation and synthetic byte shares', () => {
  const { inputs: x, policy, expected } = fixture('X16');
  const { inputs: d, policy: p } = base();
  p.paths = [['fiber', 'dsl'], ['cell']];
  Object.assign(p.weight, x.weights);
  const counts = { fiber: 0, dsl: 0 };
  for (let i = 0; i < x.n; i++) {
    const key = x.key_prefix + i;
    const h = createHash('sha256').update('night-v1/' + key).digest().readBigUInt64BE();
    const actual = decide({ ...d, key }, p).action;
    assert.equal(actual, h % 4n < 3n ? 'fiber' : 'dsl', key);
    counts[actual]++;
  }
  assert.deepEqual(counts, { fiber: 7493, dsl: 2507 });
  const fiberBytes = counts.fiber * x.sizes_bytes.fiber;
  const dslBytes = counts.dsl * x.sizes_bytes.dsl;
  assert.deepEqual([fiberBytes, dslBytes], [7493000, 22563000]);
  const share = counts.fiber / x.n;
  const rate = x.duration_s > 0 ? 8 * (fiberBytes + dslBytes) / x.duration_s : 'UNKNOWN';
  assert.deepEqual([counts.dsl + counts.fiber, share >= policy.low && share <= policy.high,
    fiberBytes / (fiberBytes + dslBytes) !== share, rate], expected);
});

test('UTF-8, block padding boundaries and sums exceeding Number safe integer range', () => {
  const m = Number.MAX_SAFE_INTEGER;
  const weights = { fiber: m, dsl: m - 1, cell: m - 2 };
  const keys = Object.keys(weights);
  const n = BigInt(m);
  for (const key of ['نمونه', ...Array.from({ length: 135 }, (_, i) => 'x'.repeat(i + 1))]) {
    const digest = createHash('sha256').update('night-v1/' + key).digest().readBigUInt64BE();
    const slot = digest % (3n * n - 3n);
    assert.equal(weighted(keys, weights, key), slot < n ? 'fiber' : slot < 2n * n - 1n ? 'dsl' : 'cell');
  }
});

test('weights never promote lower priority paths. Carrier and failed members filter immediately', () => {
  const { inputs: d, policy: p } = fixture('T04');
  p.weight.dsl = 1000;
  for (let i = 0; i < 1000; i++) assert.equal(decide({ ...d, key: String(i) }, p).action, 'fiber');
  d.health.fiber.carrier = false;
  assert.equal(decide(d, p).action, 'dsl');
  p.paths = [['fiber', 'dsl'], ['cell']];
  assert.equal(decide(d, p).action, 'dsl');
  d.health.fiber.carrier = true;
  d.health.dsl.up = false;
  d.health.cell.up = true;
  const result = decide(d, p);
  assert.equal(result.action, 'fiber');
  assert.equal(result.rule, 'base');
  assert.ok(result.reason.length > 0);
  assert.deepEqual(result.removed, ['cell', 'dsl']);
});

test('sticky flow, exclusive expiry, generation change, lost path and fresh retry', () => {
  const { inputs: d, policy: p } = fixture('T04');
  const previous = session('dsl', 'affinity');
  previous.until_s = 10;
  const route = clock_s => decide({ ...d, clock_s, previous }, p).action;
  assert.deepEqual([route(9), route(10)], ['dsl', 'fiber']);
  p.generation++;
  assert.equal(route(9), 'fiber');
  previous.kind = 'established';
  assert.equal(route(9), 'interrupt');
  previous.generation = p.generation;
  assert.equal(route(9), 'dsl');
  d.health.dsl.up = false;
  assert.equal(route(9), 'interrupt');
  assert.equal(decide(d, p).action, 'fiber');
  d.health.fiber.up = false;
  assert.equal(route(9), 'deny');
});

test('T13 untagged sessions and affinity apply only to legacy generation 7', () => {
  const { inputs: d, policy: p } = fixture('T13');
  assert.equal(Object.hasOwn(d.previous, 'generation'), false);
  assert.equal(p.generation, 7);
  assert.equal(decide(d, p).action, 'fiber');
  for (const generation of [6, 8]) {
    const policy = { ...p, generation };
    assert.equal(decide(d, policy).action, 'interrupt');
    const affinity = { ...d.previous, kind: 'affinity' };
    assert.equal(decide({ ...d, previous: affinity }, policy).action, 'dsl');
    const tagged = { ...d.previous, generation };
    assert.equal(decide({ ...d, previous: tagged }, policy).action, 'fiber');
  }
});

test('weight change within a group preserves a current session but rejects stale generation', () => {
  const { inputs: d, policy: p } = base();
  p.paths = [['fiber', 'dsl'], ['cell']];
  const first = decide(d, p);
  const other = first.action === 'dsl' ? 'fiber' : 'dsl';
  d.previous = session(other);
  p.weight[first.action] = 10000;
  assert.equal(decide(d, p).action, other);
  p.generation++;
  const result = decide(d, p);
  assert.equal(result.action, 'interrupt');
  assert.equal(result.generation, 8);
});

test('mandatory DNS and tunnel are checked before established sessions', () => {
  const { inputs: d, policy: p } = fixture('T13');
  d.resolver_ok = false;
  assert.equal(decide(d, p).action, 'fiber');
  p.private_dns = true;
  assert.equal(decide(d, p).action, 'deny');
  d.resolver_ok = true;
  p.force_tunnel = true;
  assert.equal(decide(d, p).action, 'interrupt');
  d.previous.vpn = true;
  assert.equal(decide(d, p).action, 'vpn@fiber');
  d.tunnel_up = false;
  assert.equal(decide(d, p).action, 'deny');
  d.tunnel_up = true;
  d.ip = 'v6';
  d.tunnel_families = ['v4'];
  for (const generation of [7, 8]) {
    assert.equal(decide(d, { ...p, generation }).action, 'deny');
  }
});

test('revoked cost permission interrupts cellular session', () => {
  const { inputs: d, policy: p } = fixture('T16');
  d.previous = session('cell');
  d.health.fiber.up = true;
  assert.equal(decide(d, p).action, 'cell');
  d.cell_permission = false;
  assert.equal(decide(d, p).action, 'interrupt');
});

const rule = (id, action, match = {}, priority = 10) => ({ id, action, match, priority });
test('explicit deny wins. Equal-ranked conflicts and identical actions are order independent', () => {
  const { inputs: d, policy: p } = base();
  const a = rule('alternative', 'fiber');
  const b = rule('other', 'dsl');
  const c = rule('other', 'fiber');
  for (const rules of [[a, b], [b, a]]) assert.equal(decide(d, { ...p, rules }).action, 'conflict');
  for (const rules of [[a, c], [c, a]]) assert.equal(decide(d, { ...p, rules }).rule, 'alternative');
  d.previous = session('fiber');
  p.rules = [a, b, rule('stop', 'deny', { client: 'groupA' }, 99)];
  assert.equal(decide(d, p).action, 'deny');
  assert.equal(decide(d, { ...p, block: true, rules: [] }).action, 'deny');
});

test('numeric rank, specificity, symbolic realm depth, client, transport and service', () => {
  const { inputs: d, policy: p } = fixture('T04');
  const run = changes => decide({ ...d, ...changes }, p).action;
  p.rules = [rule('group', 'dsl', { client: 'groupA' })];
  assert.deepEqual([run({}), run({ client: 'groupB' })], ['dsl', 'fiber']);
  p.rules = [rule('outer', 'fiber', { realm: 'general' }), rule('inner', 'dsl', { realm: 'inner' })];
  assert.deepEqual([run({ realm: ['general', 'inner'] }), run({})], ['dsl', 'fiber']);
  p.rules = [rule('default', 'fiber'), rule('specific', 'dsl', { transport: 'udp', service: 'svcA' })];
  assert.deepEqual([run({}), run({ transport: 'tcp' }), run({ service: 'svcB' })], ['dsl', 'fiber', 'fiber']);
  p.rules[1].priority = 20;
  assert.equal(run({}), 'fiber');
});

test('group VPN policy and global tunnel requirement override direct preference', () => {
  const { inputs: d, policy: p } = fixture('T04');
  p.rules = [rule('protected', 'vpn', { client: 'groupA' })];
  d.tunnel_up = false;
  assert.equal(decide(d, p).action, 'deny');
  assert.equal(decide({ ...d, client: 'groupB' }, p).action, 'fiber');
  p.force_tunnel = true;
  p.rules = [rule('prefer', 'dsl')];
  assert.equal(decide(d, p).action, 'deny');
  d.tunnel_up = true;
  assert.equal(decide(d, p).action, 'vpn@dsl');
  p.allowed_tunnel = [];
  assert.equal(decide(d, p).action, 'deny');
});

test('failed recovery resets stability even after five successes', () => {
  const rows = healthSeries([3, 0, 0, 0, 1, ...Array(16).fill(2)]);
  assert.deepEqual(rows.slice(3).filter(r => r.usable).map(r => r.second), [40]);
  const reset = healthSeries([3, 0, 0, 0, 2, 2, 2, 2, 2, 1, 3]);
  assert.equal(reset.at(-2).state, 'Down');
  assert.equal(reset.at(-1).stable_s, 0);
  assert.equal(reset.at(-1).usable, false);
});

test('malformed paths, weights, flags, session, rule, clock, and response counts fail closed', () => {
  const { inputs: d, policy: p } = base();
  for (const w of [0, -1, 0.1, '1', null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const weight = { ...p.weight, dsl: w };
    assert.throws(() => decide(d, { ...p, weight }), TypeError);
    assert.throws(() => weighted(['fiber', 'dsl'], weight, d.key), TypeError);
  }
  for (const paths of [[], [[]], [['fiber'], ['fiber']], [['other']], [['dsl', 'dsl']], 'dsl']) {
    assert.throws(() => decide(d, { ...p, paths }), TypeError);
  }
  const bad = rule('duplicate', 'fiber');
  for (const patch of [
    { weight: {} }, { force_tunnel: 1 }, { generation: -1 }, { rules: [bad, bad] },
    { rules: [rule('bad', 'allow')] }, { rules: [rule('bad', 'deny', { typo: 'oops' })] }
  ]) assert.throws(() => decide(d, { ...p, ...patch }), TypeError);
  for (const patch of [
    { key: '' }, { clock_s: -1 }, { cell_permission: 'false' }, { ip: 'v5' }, { budget: NaN },
    { previous: { ...session('fiber'), generation: null } }, { health: {} }
  ]) assert.throws(() => decide({ ...d, ...patch }, p), TypeError);
  for (const badSeries of [[4], [1.5], [-1], ['2'], new Array(2), null]) {
    assert.throws(() => healthSeries(badSeries), TypeError);
  }
});
