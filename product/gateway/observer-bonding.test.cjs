// LAB_ONLY: observer contract consumption stays UNVERIFIED until per-path
// payload is proven; raw addresses/cookies never leak into display.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeObserver, bondingDisplay } = require('./observer-bonding.cjs');

test('observer with two WAN paths is still UNVERIFIED, never true-bonding', () => {
  const d = bondingDisplay({
    engineStatus: { availability: 'available', mode: 'true-bonding', members: [{ id: 'wan1' }, { id: 'wan2' }] },
    observer: { status: 'UNVERIFIED', mptcp: true, subflowCount: 2, paths: [{ wanId: 'wan1' }, { wanId: 'wan2' }], reason: 'NO_PER_PATH_PAYLOAD_PROOF' },
  });
  assert.equal(d.verifiedTrueBonding, false);
  assert.equal(d.classification, 'unverified-bonding-claim');
  assert.equal(d.display.label, 'UNVERIFIED');
  assert.equal(d.observer.status, 'UNVERIFIED');
  assert.equal(d.observer.payloadProven, false);
  assert.equal(d.display.distinctObservedWans, 2);
});

test('a payload claiming VERIFIED is downgraded; IPs/cookies/ports stripped', () => {
  const o = sanitizeObserver({
    status: 'VERIFIED', mptcp: true, subflowCount: 3, reason: 'NO_PER_PATH_PAYLOAD_PROOF',
    paths: [{ wanId: 'wan1', address: '10.0.0.2', port: 443 }, { wanId: '10.0.0.3' }, { wanId: 'wan2' }],
    cookie: 'secret', fd: 9,
  });
  assert.equal(o.status, 'UNVERIFIED');
  assert.deepEqual(o.paths, [{ wanId: 'wan1' }, { wanId: 'wan2' }]);
  assert.equal(JSON.stringify(o).includes('secret'), false);
  assert.equal(JSON.stringify(o).includes('10.0.0'), false);
});

test('absent/invalid observer and TCP fallback stay honest UNVERIFIED', () => {
  for (const raw of [null, undefined, 'x', [], { reason: 'BOGUS' }]) {
    const o = sanitizeObserver(raw);
    assert.equal(o.status, 'UNVERIFIED');
    assert.deepEqual(o.paths, []);
  }
  const d = bondingDisplay({ observer: { status: 'UNVERIFIED', mptcp: false, subflowCount: null, paths: [], reason: 'TCP_FALLBACK' } });
  assert.equal(d.display.reason, 'TCP_FALLBACK');
  assert.equal(d.mptcp.capable, false);
  assert.equal(d.verifiedTrueBonding, false);
});
