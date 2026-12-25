// LAB_ONLY: Ed25519 signed update manifest & anti-rollback verifier (Backlog B20).
// Pure offline cryptographic verification using Node.js built-in `node:crypto` (zero deps).
// Never fetches or flashes firmware. Enforces strict target isolation (d5h-ea62 vs zlt-x28).
'use strict';

const crypto = require('node:crypto');

const MANIFEST_SCHEMA = 1;
const ALLOWED_TARGETS = new Set(['d5h-ea62', 'zlt-x28']);

function canonicalManifestBody(manifest) {
  return JSON.stringify({
    schema: manifest.schema,
    target: manifest.target,
    version: manifest.version,
    securityVersion: manifest.securityVersion,
    artifactSha256: manifest.artifactSha256,
    artifactBytes: manifest.artifactBytes,
    createdAt: manifest.createdAt,
  });
}

function validateManifestFields(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return 'INVALID_MANIFEST';
  if (m.schema !== MANIFEST_SCHEMA) return 'UNSUPPORTED_SCHEMA';
  if (!ALLOWED_TARGETS.has(m.target)) return 'INVALID_TARGET';
  if (typeof m.version !== 'string' || !m.version.trim() || m.version.length > 64) return 'INVALID_VERSION';
  if (!Number.isSafeInteger(m.securityVersion) || m.securityVersion < 1) return 'INVALID_SECURITY_VERSION';
  if (typeof m.artifactSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(m.artifactSha256)) return 'INVALID_SHA256';
  if (!Number.isSafeInteger(m.artifactBytes) || m.artifactBytes < 1) return 'INVALID_SIZE';
  if (typeof m.createdAt !== 'string' || !m.createdAt.trim()) return 'INVALID_TIMESTAMP';
  return null;
}

// Sign a manifest body using an Ed25519 private KeyObject/PEM (for lab tests & release tool).
function signManifest(body, privateKey) {
  const err = validateManifestFields(body);
  if (err) throw new Error(err);
  const canonical = canonicalManifestBody(body);
  const sig = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey).toString('base64');
  return Object.freeze({
    schema: body.schema,
    target: body.target,
    version: body.version,
    securityVersion: body.securityVersion,
    artifactSha256: body.artifactSha256.toLowerCase(),
    artifactBytes: body.artifactBytes,
    createdAt: body.createdAt,
    signatureEd25519: sig,
  });
}

// Verify manifest signature, target lock, anti-rollback securityVersion, and optional artifact bytes.
function verifyManifest(manifest, publicKey, { expectedTarget, currentSecurityVersion = 0, artifactBuffer = null } = {}) {
  const err = validateManifestFields(manifest);
  if (err) return { ok: false, error: err };
  if (!ALLOWED_TARGETS.has(expectedTarget)) return { ok: false, error: 'INVALID_EXPECTED_TARGET' };
  if (manifest.target !== expectedTarget) return { ok: false, error: 'TARGET_MISMATCH' };
  if (!Number.isSafeInteger(currentSecurityVersion) || currentSecurityVersion < 0) {
    return { ok: false, error: 'INVALID_CURRENT_SECURITY_VERSION' };
  }
  if (manifest.securityVersion < currentSecurityVersion) return { ok: false, error: 'ROLLBACK_REFUSED' };
  if (typeof manifest.signatureEd25519 !== 'string' || !manifest.signatureEd25519.trim()) {
    return { ok: false, error: 'MISSING_SIGNATURE' };
  }
  if (!/^[A-Za-z0-9+/]{86}==$/.test(manifest.signatureEd25519)) {
    return { ok: false, error: 'INVALID_SIGNATURE' };
  }
  const sigBytes = Buffer.from(manifest.signatureEd25519, 'base64');
  if (sigBytes.length !== 64) return { ok: false, error: 'INVALID_SIGNATURE' };
  let validSig = false;
  try {
    validSig = crypto.verify(null, Buffer.from(canonicalManifestBody(manifest), 'utf8'), publicKey, sigBytes);
  } catch {
    return { ok: false, error: 'INVALID_SIGNATURE' };
  }
  if (!validSig) return { ok: false, error: 'BAD_SIGNATURE' };

  if (artifactBuffer !== null) {
    const buf = Buffer.isBuffer(artifactBuffer) ? artifactBuffer : Buffer.from(artifactBuffer);
    if (buf.length !== manifest.artifactBytes) return { ok: false, error: 'ARTIFACT_SIZE_MISMATCH' };
    const digest = crypto.createHash('sha256').update(buf).digest('hex');
    if (digest !== manifest.artifactSha256.toLowerCase()) return { ok: false, error: 'ARTIFACT_SHA256_MISMATCH' };
  }
  return {
    ok: true,
    target: manifest.target,
    version: manifest.version,
    securityVersion: manifest.securityVersion,
  };
}

module.exports = {
  MANIFEST_SCHEMA,
  ALLOWED_TARGETS,
  canonicalManifestBody,
  signManifest,
  verifyManifest,
};
