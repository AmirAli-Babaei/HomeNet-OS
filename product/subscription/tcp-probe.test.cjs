// LAB_ONLY tests: loopback only, no external network, no hardware.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { EventEmitter } = require('node:events');
const { makeTcpProbe } = require('./tcp-probe.cjs');
const { runProbes } = require('./probe.cjs');
const { selectFastest } = require('./select.cjs');

const node = (over) => ({ protocol: 'vless', host: '127.0.0.1', port: 443, raw: 'vless://secret@127.0.0.1:443#x', valid: true, ...over });

test('loopback connect succeeds with measured latency, no raw leaked', async () => {
  const server = net.createServer((s) => s.end());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const r = await makeTcpProbe()(node({ port: server.address().port }));
    assert.ok(Number.isFinite(r.latencyMs) && r.latencyMs >= 0);
    assert.ok(!JSON.stringify(r).includes('secret'));
  } finally { server.close(); }
});

test('refused port, udp protocol, missing port, invalid node fail with generic codes', async () => {
  const probe = makeTcpProbe({ timeoutMs: 1000 });
  const server = net.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const deadPort = server.address().port;
  await new Promise((r) => server.close(r));
  await assert.rejects(probe(node({ port: deadPort })), (e) => e.code === 'connect-failed' && !e.message.includes('secret'));
  await assert.rejects(probe(node({ protocol: 'hysteria2' })), (e) => e.code === 'udp-protocol');
  await assert.rejects(probe(node({ port: null })), (e) => e.code === 'no-port');
  await assert.rejects(probe(node({ valid: false })), (e) => e.code === 'invalid-node');
});

test('silent endpoint times out and socket is destroyed', async () => {
  let destroyed = false;
  const fake = () => { const s = new EventEmitter(); s.destroy = () => { destroyed = true; }; return s; };
  await assert.rejects(makeTcpProbe({ timeoutMs: 30, connect: fake })(node()), (e) => e.code === 'probe-timeout');
  assert.ok(destroyed);
});

test('end-to-end: runProbes + selectFastest picks the live loopback node', async () => {
  const server = net.createServer((s) => s.end());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const live = node({ port: server.address().port, raw: 'vless://a@127.0.0.1/live' });
    const udp = node({ protocol: 'tuic', raw: 'tuic://b@127.0.0.1/udp' });
    const probes = await runProbes([live, udp], makeTcpProbe({ timeoutMs: 1000 }), { samples: 2 });
    assert.strictEqual(probes.get(live.raw).ok, true);
    assert.strictEqual(probes.get(udp.raw).ok, false);
    assert.strictEqual(selectFastest([live, udp], probes).selected.node, live);
  } finally { server.close(); }
});
