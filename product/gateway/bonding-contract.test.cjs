// LAB_ONLY tests: bonding engine contract — load-balancing is not bonding.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createUnknownBondingStatus, validateBondingStatus, classifyBonding,
} = require('./bonding-contract.cjs');

const TRUE_BONDING = {
  availability: 'available',
  mode: 'true-bonding',
  members: [
    { id: 'wan-fiber', health: 'healthy', subflows: 1, throughputDownBps: 80_000_000 },
    { id: 'wan-cell', health: 'degraded', subflows: 1, throughputDownBps: 20_000_000 },
  ],
  throughput: { downBps: 100_000_000, upBps: 30_000_000 },
  health: 'degraded',
  mptcp: { capable: true, enabled: true },
  tcpFallback: { available: true, active: false },
  endpoint: { host: 'bond.example.net', port: 443, protocol: 'mptcp' },
  lastError: null,
  lastUpdated: '2026-12-26T00:00:00Z',
};

test('configured paths and aggregate subflow counts do not prove one bonded connection', () => {
  const r = validateBondingStatus(TRUE_BONDING);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.value.verifiedTrueBonding, false);
  assert.equal(r.value.classification, 'unverified-bonding-claim');
  assert.equal(r.value.subflows, 2); // summed from members
  assert.equal(r.value.activeMemberCount, 2);
  assert.equal(classifyBonding(TRUE_BONDING), 'unverified-bonding-claim');
});

test('load-balancing is distinguished and never upgraded to bonding', () => {
  const lb = { ...TRUE_BONDING, mode: 'load-balancing' };
  const r = validateBondingStatus(lb);
  assert.equal(r.ok, true);
  assert.equal(r.value.classification, 'load-balancing');
  assert.equal(r.value.verifiedTrueBonding, false);
  assert.equal(validateBondingStatus({ ...TRUE_BONDING, mode: 'weighted' }).value.mode, 'load-balancing');
});

test('unverified true-bonding claim is downgraded with a warning, not trusted', () => {
  for (const patch of [
    { mptcp: { capable: false, enabled: false } },
    { mptcp: undefined, mptcpCapable: undefined },
    { endpoint: null },
    { members: [TRUE_BONDING.members[0]] },
    { members: TRUE_BONDING.members.map((m) => ({ ...m, health: 'down' })) },
  ]) {
    const r = validateBondingStatus({ ...TRUE_BONDING, ...patch });
    assert.equal(r.value.verifiedTrueBonding, false, JSON.stringify(patch));
    assert.equal(r.value.classification, 'unverified-bonding-claim');
    assert.ok(r.warnings.some((w) => w.code === 'TRUE_BONDING_UNVERIFIED'));
  }
});

test('absent/invalid input yields UNKNOWN defaults and a safe value', () => {
  for (const bad of [null, undefined, 'bonding!', 42, []]) {
    const r = validateBondingStatus(bad);
    assert.equal(r.ok, false);
    assert.deepEqual(r.value, createUnknownBondingStatus());
    assert.equal(r.value.classification, 'unknown');
  }
  const empty = validateBondingStatus({});
  assert.equal(empty.ok, true);
  assert.equal(empty.value.availability, 'UNKNOWN');
  assert.equal(empty.value.mode, 'UNKNOWN');
  assert.equal(empty.value.mptcp.capable, 'UNKNOWN');
  assert.equal(empty.value.tcpFallback.available, 'UNKNOWN');
  assert.equal(empty.value.throughput.downBps, null); // never estimated
  assert.equal(empty.value.endpoint, null);
  assert.equal(classifyBonding({ availability: 'unavailable' }), 'unavailable');
});

test('structural violations are structured errors', () => {
  const r = validateBondingStatus({
    availability: 'maybe', mode: 'turbo', health: 'great',
    members: [{ id: 'w1', health: 'healthy', subflows: -1 }, { id: 'w1', health: 'healthy' }],
    subflows: 1.5,
    throughput: { downBps: -5 },
    endpoint: { host: 'bad host!', port: 70000, protocol: 'sctp' },
    lastError: { code: 'lower', message: 'x'.repeat(500), at: 'not-a-date' },
  });
  assert.equal(r.ok, false);
  const codes = r.errors.map((e) => e.code);
  for (const code of ['INVALID_AVAILABILITY', 'INVALID_MODE', 'INVALID_HEALTH', 'INVALID_SUBFLOWS',
    'DUPLICATE_MEMBER', 'INVALID_THROUGHPUT', 'INVALID_ENDPOINT_HOST', 'INVALID_TIMESTAMP']) {
    assert.ok(codes.includes(code), code);
  }
  assert.equal(r.value.lastError.message.length, 200); // bounded
  assert.equal(r.value.lastError.code, 'UNKNOWN');
});

test('endpoint forms, credential rejection, tcp fallback, subflow mismatch', () => {
  const str = validateBondingStatus({ endpoint: 'bond.example.net:8443' });
  assert.deepEqual(str.value.endpoint, { host: 'bond.example.net', port: 8443, protocol: 'UNKNOWN' });
  const cred = validateBondingStatus({ endpoint: 'user:pass@bond.example.net:443' });
  assert.ok(cred.errors.some((e) => e.code === 'ENDPOINT_CREDENTIALS'));
  assert.equal(cred.value.endpoint, null);

  const fb = validateBondingStatus({ tcpFallback: true });
  assert.deepEqual(fb.value.tcpFallback, { available: true, active: 'UNKNOWN' });
  const inconsistent = validateBondingStatus({ tcpFallback: { available: false, active: true } });
  assert.ok(inconsistent.errors.some((e) => e.code === 'TCP_FALLBACK_INCONSISTENT'));

  const mismatch = validateBondingStatus({ ...TRUE_BONDING, subflows: 5 });
  assert.ok(mismatch.warnings.some((w) => w.code === 'SUBFLOW_MISMATCH'));
  assert.equal(mismatch.value.subflows, 5); // engine total kept, flagged
});
