// LAB_ONLY: Iran geo-profile validator, seed registry, atomic updater, and rollback.
// Implements Backlog B4 (geosite/geoip/bank/gov categories, fail-closed on invalid data).
// Pure functions + injected fetcher only: zero real network calls, zero hardware access.
'use strict';

const crypto = require('node:crypto');
const net = require('node:net');

const CATEGORIES = new Set(['geosite-ir', 'geoip-ir', 'bank', 'gov']);
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const CIDR_RE = /^([0-9a-fA-F:.]+)\/(\d{1,3})$/;

// Minimal synthetic LAB_ONLY seed so the profile is always fail-closed even offline.
const DEFAULT_SEED = Object.freeze({
  version: 'seed-0',
  sha256: null,
  updatedAtMs: 0,
  categories: Object.freeze({
    'geosite-ir': Object.freeze(['ir', 'example.ir']),
    'geoip-ir': Object.freeze(['198.51.100.0/24']),
    bank: Object.freeze(['bank.example.ir']),
    gov: Object.freeze(['gov.example.ir']),
  }),
});

function isValidDomainOrTld(entry) {
  if (typeof entry !== 'string') return false;
  const s = entry.trim().toLowerCase();
  if (!s) return false;
  if (/^[a-z]{2,24}$/.test(s)) return true; // TLD entry such as "ir"
  return DOMAIN_RE.test(s);
}

function isValidCidr(entry) {
  if (typeof entry !== 'string') return false;
  const m = entry.trim().match(CIDR_RE);
  if (!m) return false;
  const fam = net.isIP(m[1]);
  const prefix = Number(m[2]);
  if (fam === 4) return prefix >= 0 && prefix <= 32;
  if (fam === 6) return prefix >= 0 && prefix <= 128;
  return false;
}

function computeDigest(payload) {
  const canonical = JSON.stringify({
    version: payload.version,
    categories: Object.fromEntries(
      [...CATEGORIES].sort().map((cat) => [cat, [...payload.categories[cat]].sort()]),
    ),
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function validateGeoProfile(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'INVALID_PROFILE' };
  }
  if (typeof raw.version !== 'string' || !raw.version.trim() || raw.version.length > 64) {
    return { ok: false, error: 'INVALID_VERSION' };
  }
  if (!raw.categories || typeof raw.categories !== 'object' || Array.isArray(raw.categories)) {
    return { ok: false, error: 'INVALID_CATEGORIES' };
  }
  const normalized = {};
  for (const cat of CATEGORIES) {
    const list = raw.categories[cat];
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, error: `MISSING_CATEGORY:${cat}` };
    }
    const cleaned = [];
    const seen = new Set();
    for (const item of list) {
      const valid = cat === 'geoip-ir' ? isValidCidr(item) : isValidDomainOrTld(item);
      if (!valid) return { ok: false, error: `INVALID_ENTRY:${cat}` };
      const norm = item.trim().toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        cleaned.push(norm);
      }
    }
    normalized[cat] = Object.freeze(cleaned);
  }
  // Reject unknown categories instead of silently ignoring unexpected rules.
  for (const key of Object.keys(raw.categories)) {
    if (!CATEGORIES.has(key)) return { ok: false, error: `UNKNOWN_CATEGORY:${key}` };
  }
  const profile = {
    version: raw.version.trim(),
    categories: Object.freeze(normalized),
  };
  const sha256 = computeDigest(profile);
  if (typeof raw.sha256 === 'string' && raw.sha256.trim() && raw.sha256.trim().toLowerCase() !== sha256) {
    return { ok: false, error: 'SHA256_MISMATCH' };
  }
  return {
    ok: true,
    profile: Object.freeze({ ...profile, sha256 }),
  };
}

function createGeoState(seed = DEFAULT_SEED) {
  const checked = validateGeoProfile(seed);
  if (!checked.ok) throw new Error(checked.error);
  return {
    current: Object.freeze({ ...checked.profile, updatedAtMs: Number(seed.updatedAtMs) || 0 }),
    previous: null,
  };
}

// Atomic update via injected fetchProfile(): invalid/incomplete/corrupt/failed updates
// leave `current` and `previous` completely unchanged (fail-closed).
async function updateGeoProfile(state, fetchProfile, opts = {}) {
  if (typeof fetchProfile !== 'function') throw new TypeError('fetchProfile must be a function');
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  let candidate;
  try {
    candidate = await fetchProfile();
  } catch {
    return { state, updated: false, reason: 'fetch-failed-kept-current' };
  }
  const checked = validateGeoProfile(candidate);
  if (!checked.ok) {
    return { state, updated: false, reason: 'invalid-kept-current', error: checked.error };
  }
  if (checked.profile.sha256 === state.current.sha256 && checked.profile.version === state.current.version) {
    return { state, updated: false, reason: 'unchanged' };
  }
  return {
    state: {
      current: Object.freeze({ ...checked.profile, updatedAtMs: nowMs }),
      previous: state.current,
    },
    updated: true,
    reason: 'updated',
  };
}

function rollbackGeoProfile(state) {
  if (!state || !state.previous) {
    return { state, rolledBack: false, reason: 'no-previous-version' };
  }
  return {
    state: {
      current: state.previous,
      previous: null,
    },
    rolledBack: true,
    reason: 'rolled-back',
  };
}

// Fail-closed classification: bank/gov always take precedence for direct-safe routing decisions.
function classifyHost(state, hostname) {
  if (typeof hostname !== 'string' || !hostname.trim()) return 'unknown';
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  const cats = state && state.current && state.current.categories;
  if (!cats) return 'unknown';
  for (const cat of ['bank', 'gov', 'geosite-ir']) {
    for (const rule of cats[cat] || []) {
      if (host === rule || host.endsWith('.' + rule)) return cat;
    }
  }
  return 'other';
}

module.exports = {
  CATEGORIES,
  DEFAULT_SEED,
  computeDigest,
  validateGeoProfile,
  createGeoState,
  updateGeoProfile,
  rollbackGeoProfile,
  classifyHost,
};
