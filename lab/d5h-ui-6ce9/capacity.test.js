"use strict";
// Run with node --permission --allow-fs-read=. capacity.test.js
// Synthetic inputs and in-memory assertions only. No fixtures to clean up.
const assert = require("node:assert/strict");
const { simulate } = require("./capacity.js");

const a = Object.freeze({rate: 80, rtt: 10, queue: 100, jitter: 5, degradation: 0, loss: 0});
const b = Object.freeze({rate: 20, rtt: 50, queue: 200, jitter: 2, degradation: 0, loss: 0});
const base = Object.freeze({a, b, flows: 5, peer: 120});
const run = changes => simulate({...base, ...changes});
const distribution = result => result.links.map(path => path.flows);
const rates = result => [result.single, result.multi, result.bound];

const plain = run({});
assert.deepEqual(rates(plain), [80, 100, null]);
assert.deepEqual(distribution(plain), [4, 1]);
assert.deepEqual(plain.links.map(p => p.queueMs), [10, 80]);
assert.deepEqual(plain.links.map(p => p.delayMs), [25, 132]);
assert.deepEqual(rates(run({flows: 1, compatible: true})), [80, 80, 100]);
assert.deepEqual(rates(run({compatible: true})), [80, 100, 100]);
assert.deepEqual(distribution(run({a: {...a, rate: 20}, flows: 1})), [1, 0]);
assert.deepEqual(distribution(run({a: {...a, rate: 20, jitter: 150}, flows: 1})), [0, 1]);

const impaired = run({a: {...a, degradation: 50, loss: 25}, compatible: true});
assert.deepEqual(rates(impaired), [30, 50, 50]);
assert.equal(impaired.links[0].queueMs, 20);
assert.equal(impaired.links[0].delayMs, 35);

const limited = run({peer: 50, compatible: true});
assert.deepEqual(rates(limited), [50, 50, 50]);
assert.deepEqual(limited.links.map(path => path.multi), [40, 10]);
assert.deepEqual(distribution(run({peer: 0})), [0, 0]);
assert.deepEqual(rates(run({peer: 0, compatible: true})), [0, 0, 0]);

for (const unavailable of [{up: false}, {rate: 0}, {loss: 100}, {degradation: 100}]) {
  const failA = run({a: unavailable, compatible: true});
  assert.deepEqual(rates(failA), [20, 20, 20]);
  assert.deepEqual(distribution(failA), [0, 5]);
  assert.deepEqual(failA.links[0], {effective: 0, queueMs: null, delayMs: null, flows: 0, multi: 0});
  assert.deepEqual(rates(run({b: unavailable})), [80, 80, null]);
  assert.deepEqual(rates(run({a: unavailable, b: unavailable, compatible: true})), [0, 0, 0]);
}
assert.deepEqual(run({}), plain);
assert.equal(simulate().bound, null);

for (const invalid of [null, [], {extra: 1}, {compatible: 1}, {flows: 0}, {flows: 1.5},
  {flows: 10001}, {peer: -1}, {peer: Infinity}, {a: null}, {a: {up: "yes"}},
  {b: {loss: 101}}, {a: {degradation: -1}}, {a: {queue: NaN}}, {b: {jitter: -1}}]) {
  assert.throws(() => simulate(invalid), /TypeError|RangeError/);
}

let cases = 0;
for (const flows of [1, 2, 16, 10000]) {
  for (const peer of [0, 25, 120, 500]) {
    for (const upA of [false, true]) {
      for (const upB of [false, true]) {
        const {single, multi, bound, links} = simulate({
          a: {up: upA}, b: {up: upB}, peer, flows, compatible: true
        });
        assert.ok(0 <= single && single <= multi && multi <= bound && bound <= peer);
        assert.equal(links[0].flows + links[1].flows, single ? flows : 0);
        assert.ok(Math.abs(links[0].multi + links[1].multi - multi) < 1e-9);
        if (flows === 1) assert.equal(single, multi);
        cases++;
      }
    }
  }
}
console.log("PASS capacity model, including", cases, "invariant cases");
