'use strict';
const assert = require('node:assert');
const { parseSubscription } = require('./parse.cjs');
const { selectFastest } = require('./select.cjs');
const { refresh, isDue } = require('./refresh.cjs');

const payload = [
  'vless://00000000-0000-0000-0000-000000000000@a.example.com:443#A',
  'trojan://pass@b.example.com:8443#B',
  'hysteria2://pass@c.example.com:443#C',
  'vless://00000000-0000-0000-0000-000000000000@a.example.com:443#A', // dup
].join('\n');
const { valid } = parseSubscription(payload);
const now = 1_000_000;
const probes = {
  [valid[0].raw]: { ok: true, latencyMs: 120, jitterMs: 4, lossPct: 0, atMs: now },
  [valid[1].raw]: { ok: true, latencyMs: 60, jitterMs: 2, lossPct: 0, atMs: now },
  [valid[2].raw]: { ok: true, latencyMs: 30, jitterMs: 1, lossPct: 20, atMs: now }, // lossy: 30+0.5+200
};
let r = selectFastest(valid, probes, { nowMs: now });
assert.equal(r.selected.node.name, 'B', 'clean 60ms beats lossy 30ms and 120ms');
// hysteresis: challenger only 10ms better than current A(122) -> keep A if current score close
const close = { ...probes, [valid[1].raw]: { ok: true, latencyMs: 112, jitterMs: 0, lossPct: 0, atMs: now } };
r = selectFastest(valid, close, { nowMs: now, currentRaw: valid[0].raw, hysteresisMs: 20 });
assert.equal(r.reason, 'hysteresis-keep-current');
assert.equal(r.selected.node.name, 'A');
// stale probes excluded
r = selectFastest(valid, probes, { nowMs: now + 10 * 60 * 1000, maxAgeMs: 5 * 60 * 1000 });
assert.equal(r.selected, null);
assert.equal(r.reason, 'no-healthy-node');
// future-dated probes excluded
r = selectFastest(valid, probes, { nowMs: now - 1000, maxAgeMs: 5 * 60 * 1000 });
assert.equal(r.selected, null);
assert.equal(r.reason, 'no-healthy-node');
// current dead -> switch
const dead = { ...probes, [valid[0].raw]: { ok: false, atMs: now } };
r = selectFastest(valid, dead, { nowMs: now, currentRaw: valid[0].raw });
assert.equal(r.reason, 'current-unhealthy');
assert.equal(r.selected.node.name, 'B');

(async () => {
  // refresh: success dedupes (4 lines -> 3 nodes), diff reports added
  let out = await refresh(null, async () => payload, { nowMs: now });
  assert.equal(out.reason, 'refreshed');
  assert.equal(out.state.nodes.length, 3, 'dedupe');
  assert.equal(out.diff.added.length, 3);
  // not due right after
  assert.equal(isDue(out.state, now + 1000), false);
  out = await refresh(out.state, async () => { throw new Error('must not fetch'); }, { nowMs: now + 1000 });
  assert.equal(out.reason, 'not-due');
  // fetch failure keeps last-good
  const good = out.state;
  out = await refresh(good, async () => { throw new Error('net down'); }, { nowMs: now, force: true });
  assert.equal(out.reason, 'fetch-failed-kept-last-good');
  assert.equal(out.state.nodes.length, 3);
  assert.equal(out.state.consecutiveFailures, 1);
  // empty payload keeps last-good
  out = await refresh(out.state, async () => 'garbage', { nowMs: now, force: true });
  assert.equal(out.reason, 'empty-or-invalid-kept-last-good');
  assert.equal(out.state.nodes.length, 3);
  // removal diff
  out = await refresh(good, async () => payload.split('\n')[0], { nowMs: now, force: true });
  assert.equal(out.diff.removed.length, 2);
  console.log('subscription select+refresh tests: PASS (fastest/hysteresis/stale/dead, refresh dedupe/not-due/last-good/diff)');
})().catch((e) => { console.error(e); process.exit(1); });
