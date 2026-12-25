// LAB_ONLY tests: Backlog B4 Iran geo-profile validation, atomic update, rollback, classifyHost.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SEED,
  computeDigest,
  validateGeoProfile,
  createGeoState,
  updateGeoProfile,
  rollbackGeoProfile,
  classifyHost,
} = require('./geo-profile.cjs');

const makeProfile = (version, over = {}) => {
  const { categories: catOver, ...rest } = over;
  return {
    version,
    categories: {
      'geosite-ir': ['ir', 'cdn.example.ir'],
      'geoip-ir': ['198.51.100.0/24', '2001:db8:1::/48'],
      bank: ['bank.example.ir'],
      gov: ['gov.example.ir'],
      ...(catOver || {}),
    },
    ...rest,
  };
};

test('seed profile validates and bank/gov classification takes precedence', () => {
  const state = createGeoState(DEFAULT_SEED);
  assert.equal(state.current.version, 'seed-0');
  assert.equal(classifyHost(state, 'portal.bank.example.ir'), 'bank');
  assert.equal(classifyHost(state, 'service.gov.example.ir'), 'gov');
  assert.equal(classifyHost(state, 'news.example.ir'), 'geosite-ir');
  assert.equal(classifyHost(state, 'site.example.com'), 'other');
  assert.equal(classifyHost(state, ''), 'unknown');
});

test('validateGeoProfile rejects missing, unknown, malformed entries and bad sha256', () => {
  assert.equal(validateGeoProfile(null).ok, false);
  assert.equal(validateGeoProfile(makeProfile('')).error, 'INVALID_VERSION');
  assert.equal(validateGeoProfile(makeProfile('v1', { categories: { bank: [] } })).error, 'MISSING_CATEGORY:bank');
  assert.equal(validateGeoProfile(makeProfile('v1', { categories: { extra: ['a.ir'] } })).error, 'UNKNOWN_CATEGORY:extra');
  assert.equal(validateGeoProfile(makeProfile('v1', { categories: { 'geoip-ir': ['999.0.0.1/24'] } })).error, 'INVALID_ENTRY:geoip-ir');
  assert.equal(validateGeoProfile(makeProfile('v1', { categories: { 'geoip-ir': ['198.51.100.0/33'] } })).error, 'INVALID_ENTRY:geoip-ir');
  assert.equal(validateGeoProfile(makeProfile('v1', { categories: { bank: ['bad domain!'] } })).error, 'INVALID_ENTRY:bank');
  assert.equal(validateGeoProfile(makeProfile('v1', { sha256: 'deadbeef' })).error, 'SHA256_MISMATCH');

  const valid = makeProfile('v1');
  valid.sha256 = computeDigest(valid);
  assert.equal(validateGeoProfile(valid).ok, true);
});

test('updateGeoProfile is atomic on failure/corruption and supports rollback', async () => {
  const s0 = createGeoState(DEFAULT_SEED);

  // Fetch failure leaves state untouched.
  const failed = await updateGeoProfile(s0, async () => { throw new Error('offline'); }, { nowMs: 100 });
  assert.equal(failed.updated, false);
  assert.equal(failed.reason, 'fetch-failed-kept-current');
  assert.equal(failed.state.current.version, 'seed-0');

  // Corrupt payload (missing gov) leaves state untouched.
  const bad = await updateGeoProfile(s0, async () => makeProfile('v2', { categories: { gov: [] } }), { nowMs: 200 });
  assert.equal(bad.updated, false);
  assert.equal(bad.reason, 'invalid-kept-current');
  assert.equal(bad.error, 'MISSING_CATEGORY:gov');
  assert.equal(bad.state.current.version, 'seed-0');

  // Valid update swaps atomically and stores previous.
  const v2 = makeProfile('v2', { categories: { bank: ['newbank.example.ir'] } });
  const up = await updateGeoProfile(s0, async () => v2, { nowMs: 300 });
  assert.equal(up.updated, true);
  assert.equal(up.reason, 'updated');
  assert.equal(up.state.current.version, 'v2');
  assert.equal(up.state.previous.version, 'seed-0');
  assert.equal(classifyHost(up.state, 'newbank.example.ir'), 'bank');

  // Identical repeat is a no-op.
  const same = await updateGeoProfile(up.state, async () => v2, { nowMs: 400 });
  assert.equal(same.updated, false);
  assert.equal(same.reason, 'unchanged');

  // Rollback restores previous version cleanly.
  const rb = rollbackGeoProfile(up.state);
  assert.equal(rb.rolledBack, true);
  assert.equal(rb.state.current.version, 'seed-0');
  assert.equal(rb.state.previous, null);
  assert.equal(rollbackGeoProfile(rb.state).rolledBack, false);
});
