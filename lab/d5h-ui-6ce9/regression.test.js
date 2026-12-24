'use strict';
// From this directory, Node 24: node --permission --allow-fs-read=. regression.test.js
// Synthetic decisions only. No writes or cleanup. Report the first failing input on stderr.
// V1 prerequisite checked separately as text on 2026-12-13. From workspace root:
// Select-String -LiteralPath 'D5H_Lab_FA.html' -Pattern "p\.paths\.some\(g=>g\.length!==1\)\)return out\('deny'" -CaseSensitive
// Expected and observed one rejection guard at line 49. V1 was never loaded by this test.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const data = require('./regression-data.json');
const {decide} = require('./engine.js');

function check(id, inputs, policy, expected) {
  let actual;
  try {
    actual = decide(inputs, policy).action;
    assert.equal(actual, expected);
  } catch (error) {
    console.error(JSON.stringify({firstMismatch: id, inputs, policy, expected, actual, error: error.message}));
    throw error;
  }
  return actual;
}

const cases = Object.fromEntries(data.base.map(row => [row.id, row]));
assert.equal(data.base.length, 16);
assert.equal(data.changes.length, 16);
let changed = 0;
for (let i = 0; i < 16; i++) {
  const id = 'T' + String(i + 1).padStart(2, '0');
  const {inputs, policy, expected} = structuredClone(cases[id]);
  check(id, inputs, policy, expected);
  const mutation = data.changes[i];
  assert.equal(mutation.id, 'M-' + id);
  assert.equal(mutation.base, expected);
  const copy = structuredClone(cases[id]);
  const fields = mutation.field.split('.');
  const leaf = fields.pop();
  const parent = fields.reduce((obj, key) => obj[key], copy.inputs);
  assert.deepEqual(parent[leaf], mutation.before);
  assert.notDeepEqual(mutation.before, mutation.after);
  parent[leaf] = mutation.after;
  if (check(mutation.id, copy.inputs, copy.policy, mutation.expected) !== expected) changed++;
}
assert.equal(changed, 15);
console.log('PASS T01–T16 16/16, sensitivity 16/16, 15 decisions changed');

// Negative control changes only the proposed answer. The engine receives no answer or ID.
const control = structuredClone(cases.T01);
const answer = decide(control.inputs, control.policy).action;
assert.throws(() => assert.equal(answer, 'deny'), assert.AssertionError);
console.log('PASS negative control rejected the deliberately wrong T01 expectation deny');

const profiles = {game: 'T01', 'download-A': 'T04', 'download-B': 'T16', 'vpn-required': 'T07'};
function scenario({profile, fiber, dsl, cell, permit}) {
  const inputs = structuredClone(cases.T01.inputs);
  const policy = structuredClone(cases[profiles[profile]].policy);
  inputs.health.fiber.up = fiber;
  inputs.health.dsl.up = dsl;
  inputs.health.cell.up = cell;
  inputs.cell_permission = permit;
  return {inputs, policy};
}

const seen = new Set();
assert.equal(data.grid.length, 64);
for (const [i, row] of data.grid.entries()) {
  assert.equal(row.id, 'GRID-' + String(i + 1).padStart(3, '0'));
  seen.add(JSON.stringify([row.profile, row.fiber, row.dsl, row.cell, row.permit]));
  const {inputs, policy} = scenario(row);
  check(row.id, inputs, policy, row.expected);
}
assert.equal(seen.size, 64);
console.log('PASS GRID 64/64 unique rows');

// MODEL_FA.md lists the flags from least to most significant bit.
function matrixInput(profile, mask) {
  const bit = n => Boolean(mask & (1 << n));
  const {inputs, policy} = scenario({profile, fiber:bit(0), dsl:bit(1), cell:bit(2), permit:bit(5)});
  inputs.ppp_ready = bit(3);
  inputs.health.dsl.carrier = bit(4);
  inputs.budget = bit(6) ? 10 : 0;
  inputs.counter_ok = bit(7);
  inputs.tunnel_up = bit(8);
  policy.private_dns = true;
  inputs.resolver_ok = bit(9);
  inputs.ip = bit(10) ? 'v6' : 'v4';
  if (!bit(11)) for (const link of Object.values(inputs.health)) link.families = ['v4'];
  if (!bit(12)) inputs.tunnel_families = ['v4'];
  return {inputs, policy};
}

// Independently evaluate the raw mask, without traversing engine policy or reading
// matrixInput's objects. Each mask below encodes all prerequisites of one path.
function reference(profile, mask) {
  const has = bits => (mask & bits) === bits;
  const v6 = has(0x400);
  if (!has(0x200) || (v6 && !has(0x800))) return 'deny'; // DNS, link family
  const fiber = has(0x01);
  const dsl = has(0x1a); // up, PPP and carrier
  const cell = has(0xe4); // up, permission, budget and counter
  switch (profile) {
    case 'vpn-required':
      if (!has(0x100) || (v6 && !has(0x1000))) return 'deny';
      return fiber ? 'vpn@fiber' : dsl ? 'vpn@dsl' : 'deny';
    case 'game': return dsl ? 'dsl' : fiber ? 'fiber' : cell ? 'cell' : 'deny';
    case 'download-A': return fiber ? 'fiber' : dsl ? 'dsl' : cell ? 'cell' : 'deny';
    case 'download-B': return fiber ? 'fiber' : cell ? 'cell' : dsl ? 'dsl' : 'deny';
    default: throw new Error('Unknown profile ' + profile);
  }
}

for (const profile of Object.keys(profiles)) {
  const counts = {fiber:0, dsl:0, cell:0, 'vpn@fiber':0, 'vpn@dsl':0, deny:0};
  for (let mask = 0; mask < 8192; mask++) {
    const {inputs, policy} = matrixInput(profile, mask);
    const result = check({profile, mask}, inputs, policy, reference(profile, mask));
    counts[result]++;
  }
  // INVARIANTS.csv contains historical totals only. No historical per-mask trace exists here.
  assert.deepEqual(counts, data.counts[profile], profile + ' historical totals');
  console.log('PASS', profile, '8192/8192, counts match', JSON.stringify(counts));
}

// V2 must admit a two-member first group. Verify every decision with Node crypto.
const {inputs: x, policy: band, expected} = data.x16;
const {inputs, policy} = structuredClone(cases.T01);
policy.paths = [['fiber', 'dsl'], ['cell']];
Object.assign(policy.weight, x.weights);
const flows = {fiber:0, dsl:0};
for (let i = 0; i < x.n; i++) {
  inputs.key = x.key_prefix + i;
  const digest = createHash('sha256').update('night-v1/' + inputs.key, 'ascii').digest();
  const target = digest.readBigUInt64BE(0) % 4n === 3n ? 'dsl' : 'fiber';
  flows[check('X16/' + i, inputs, policy, target)]++;
}
assert.deepEqual(flows, {fiber:7493, dsl:2507});
const fiberBytes = flows.fiber * x.sizes_bytes.fiber;
const dslBytes = flows.dsl * x.sizes_bytes.dsl;
assert.deepEqual([fiberBytes, dslBytes], [7493000, 22563000]);
const share = flows.fiber / x.n;
// This synthetic fixture has sizes but no durations. Throughput cannot be inferred.
assert.deepEqual([flows.fiber + flows.dsl, share >= band.low && share <= band.high,
  share !== fiberBytes / (fiberBytes + dslBytes), 'UNKNOWN'], expected);
console.log('PASS X16 10000/10000, flows', JSON.stringify(flows), 'bytes', fiberBytes, dslBytes);
console.log('SIMULATED action comparisons only, firstMismatch=null, failures=0, skipped=0, hardware=NOT RUN');
