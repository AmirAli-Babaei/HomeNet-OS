// LAB_ONLY tests: fake probe functions only, no network.
'use strict';
const assert = require('node:assert');
const { runProbes, median, jitter } = require('./probe.cjs');
const { selectFastest } = require('./select.cjs');

const node = (raw) => ({ valid: true, raw });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  assert.strictEqual(median([30, 10, 20]), 20);
  assert.strictEqual(median([10, 20]), 15);
  assert.strictEqual(jitter([100, 130, 110]), 25);
  assert.strictEqual(jitter([100]), 0);

  // Median/jitter/loss aggregation over samples.
  const seq = { a: [100, 130, 110], b: [50, null, 70] };
  const res = await runProbes([node('a'), node('b'), node('a'), { valid: false, raw: 'x' }],
    async (n) => {
      const v = seq[n.raw].shift();
      if (v === null) throw new Error('boom with secret a');
      return { latencyMs: v };
    }, { samples: 3, nowMs: () => 1000 });
  assert.strictEqual(res.size, 2); // duplicate + invalid skipped
  assert.deepStrictEqual(
    (({ ok, latencyMs, jitterMs, lossPct, atMs }) => ({ ok, latencyMs, jitterMs, lossPct, atMs }))(res.get('a')),
    { ok: true, latencyMs: 110, jitterMs: 25, lossPct: 0, atMs: 1000 });
  assert.ok(Math.abs(res.get('b').lossPct - 100 / 3) < 1e-9);
  assert.strictEqual(res.get('b').latencyMs, 60);

  // All-fail node: ok=false, loss=100, no raw leaked into the result.
  const dead = await runProbes([node('secret-raw')], async () => { throw new Error('nope'); }, { samples: 2 });
  assert.strictEqual(dead.get('secret-raw').ok, false);
  assert.strictEqual(dead.get('secret-raw').lossPct, 100);
  assert.ok(!JSON.stringify(dead.get('secret-raw')).includes('secret-raw'));

  // Timeout counts as loss and does not hang the runner.
  const t0 = Date.now();
  const slow = await runProbes([node('s')], () => sleep(500).then(() => ({ latencyMs: 1 })),
    { samples: 1, timeoutMs: 30 });
  assert.strictEqual(slow.get('s').ok, false);
  assert.ok(Date.now() - t0 < 400, 'timeout must cut the probe');

  // Concurrency cap is respected.
  let inflight = 0; let peak = 0;
  const many = Array.from({ length: 10 }, (_, i) => node('n' + i));
  await runProbes(many, async () => {
    inflight++; peak = Math.max(peak, inflight);
    await sleep(10); inflight--;
    return { latencyMs: 10 };
  }, { samples: 1, concurrency: 3 });
  assert.strictEqual(peak, 3);

  // Integration: runner output feeds selectFastest directly.
  const nodes = [node('fast'), node('slow')];
  const probes = await runProbes(nodes,
    async (n) => ({ latencyMs: n.raw === 'fast' ? 40 : 200 }), { samples: 2, nowMs: () => 5000 });
  const sel = selectFastest(nodes, probes, { nowMs: 5000 });
  assert.strictEqual(sel.selected.node.raw, 'fast');

  console.log('subscription probe tests: PASS (median/jitter/loss, timeout, concurrency cap, no-raw-leak, select integration)');
})().catch((e) => { console.error(e); process.exit(1); });
