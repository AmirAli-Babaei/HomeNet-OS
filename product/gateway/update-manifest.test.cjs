// LAB_ONLY tests: Backlog B20 Ed25519 signed update manifest & anti-rollback verifier.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { signManifest, verifyManifest } = require('./update-manifest.cjs');

const pair = crypto.generateKeyPairSync('ed25519');
const otherPair = crypto.generateKeyPairSync('ed25519');
const ARTIFACT = Buffer.from('SYNTHETIC-LAB-UPDATE-PAYLOAD');
const ARTIFACT_SHA = crypto.createHash('sha256').update(ARTIFACT).digest('hex');

const baseBody = (over = {}) => ({
  schema: 1,
  target: 'zlt-x28',
  version: '0.2.0-lab',
  securityVersion: 5,
  artifactSha256: ARTIFACT_SHA,
  artifactBytes: ARTIFACT.length,
  createdAt: '2026-12-26T00:00:00Z',
  ...over,
});

test('accepts valid Ed25519 signature, matching target, and artifact digest', () => {
  const m = signManifest(baseBody(), pair.privateKey);
  const res = verifyManifest(m, pair.publicKey, {
    expectedTarget: 'zlt-x28',
    currentSecurityVersion: 5,
    artifactBuffer: ARTIFACT,
  });
  assert.deepEqual(res, { ok: true, target: 'zlt-x28', version: '0.2.0-lab', securityVersion: 5 });
});

test('rejects tampering, wrong key, rollback, cross-target image, and bad artifact', () => {
  const m = signManifest(baseBody(), pair.privateKey);

  // Wrong public key
  assert.deepEqual(
    verifyManifest(m, otherPair.publicKey, { expectedTarget: 'zlt-x28', currentSecurityVersion: 5 }),
    { ok: false, error: 'BAD_SIGNATURE' },
  );

  // Tampered version after signing
  assert.deepEqual(
    verifyManifest({ ...m, version: '9.9.9' }, pair.publicKey, { expectedTarget: 'zlt-x28', currentSecurityVersion: 5 }),
    { ok: false, error: 'BAD_SIGNATURE' },
  );

  // Anti-rollback refusal
  assert.deepEqual(
    verifyManifest(m, pair.publicKey, { expectedTarget: 'zlt-x28', currentSecurityVersion: 6 }),
    { ok: false, error: 'ROLLBACK_REFUSED' },
  );

  // Cross-device image refusal (D5H vs X28)
  assert.deepEqual(
    verifyManifest(m, pair.publicKey, { expectedTarget: 'd5h-ea62', currentSecurityVersion: 1 }),
    { ok: false, error: 'TARGET_MISMATCH' },
  );

  // Tampered artifact bytes
  assert.deepEqual(
    verifyManifest(m, pair.publicKey, { expectedTarget: 'zlt-x28', currentSecurityVersion: 5, artifactBuffer: Buffer.from('X'.repeat(ARTIFACT.length)) }),
    { ok: false, error: 'ARTIFACT_SHA256_MISMATCH' },
  );

  // Unsupported target refused during signing
  assert.throws(() => signManifest(baseBody({ target: 'other-router' }), pair.privateKey), /INVALID_TARGET/);

  // Non-canonical base64 signature rejected even if Buffer.from would strip whitespace/junk
  assert.deepEqual(
    verifyManifest({ ...m, signatureEd25519: m.signatureEd25519 + '!' }, pair.publicKey, { expectedTarget: 'zlt-x28', currentSecurityVersion: 5 }),
    { ok: false, error: 'INVALID_SIGNATURE' },
  );
  assert.deepEqual(
    verifyManifest({ ...m, signatureEd25519: '   ' }, pair.publicKey, { expectedTarget: 'zlt-x28', currentSecurityVersion: 5 }),
    { ok: false, error: 'MISSING_SIGNATURE' },
  );
});
