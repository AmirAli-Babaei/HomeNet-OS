// LAB_ONLY: Iran-aware Geo Split-Routing Matcher (WP12).
// Integrates with geo-profile.cjs (atomic update, SHA-256, rollback, offline DEFAULT_SEED).
// Precedence: customBlock -> customDirect -> customProxy -> bank -> gov -> geosite-ir / geoip-ir -> defaultAction.
// Zero network calls, zero external dependencies.
'use strict';

const net = require('node:net');
const { DEFAULT_SEED, validateGeoProfile } = require('./geo-profile.cjs');

function ipv4ToBigInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts.reduce((acc, p) => (acc << 8n) + BigInt(p), 0n);
}

function ipv6ToBigInt(ip) {
  const halves = ip.toLowerCase().split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const fill = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  if (fill < 0 || (halves.length === 1 && left.length !== 8)) return null;
  const groups = [...left, ...Array(fill).fill('0'), ...right];
  if (groups.length !== 8) return null;
  let res = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    res = (res << 16n) + BigInt(parseInt(g, 16));
  }
  return res;
}

function parseCidr(cidr) {
  if (typeof cidr !== 'string') return null;
  const [addr, bitsStr] = cidr.trim().split('/');
  const fam = net.isIP(addr);
  const bits = Number(bitsStr);
  if (fam === 4 && Number.isInteger(bits) && bits >= 0 && bits <= 32) {
    const val = ipv4ToBigInt(addr);
    const shift = BigInt(32 - bits);
    return { fam: 4, base: val >> shift, shift };
  }
  if (fam === 6 && Number.isInteger(bits) && bits >= 0 && bits <= 128) {
    const val = ipv6ToBigInt(addr);
    const shift = BigInt(128 - bits);
    return { fam: 6, base: val >> shift, shift };
  }
  return null;
}

function ipMatchesCidrList(ipStr, cidrs) {
  const fam = net.isIP(ipStr);
  if (!fam) return false;
  const val = fam === 4 ? ipv4ToBigInt(ipStr) : ipv6ToBigInt(ipStr);
  if (val === null) return false;
  for (const c of cidrs) {
    if (c.fam === fam && (val >> c.shift) === c.base) return true;
  }
  return false;
}

function domainMatchesList(domain, list) {
  for (const entry of list) {
    if (domain === entry || domain.endsWith(`.${entry}`)) return true;
  }
  return false;
}

class IranGeoRouter {
  constructor(profile = DEFAULT_SEED, { customBlock = [], customDirect = [], customProxy = [], defaultAction = 'proxy' } = {}) {
    const checked = validateGeoProfile(profile);
    this.profile = checked.ok ? checked.profile : validateGeoProfile(DEFAULT_SEED).profile;
    this.previous = null;
    this.usingFallbackSeed = !checked.ok;
    this.defaultAction = defaultAction === 'direct' ? 'direct' : 'proxy';
    this.customBlock = customBlock.map((d) => String(d).trim().toLowerCase()).filter(Boolean);
    this.customDirect = customDirect.map((d) => String(d).trim().toLowerCase()).filter(Boolean);
    this.customProxy = customProxy.map((d) => String(d).trim().toLowerCase()).filter(Boolean);
    this._cidrs = (this.profile.categories['geoip-ir'] || []).map(parseCidr).filter(Boolean);
  }

  // Atomic update: corrupt/incomplete geo update leaves previous active DB untouched!
  updateProfile(candidate) {
    const checked = validateGeoProfile(candidate);
    if (!checked.ok) return { ok: false, error: checked.error, keptVersion: this.profile.version };
    this.previous = this.profile;
    this.profile = checked.profile;
    this.usingFallbackSeed = false;
    this._cidrs = (this.profile.categories['geoip-ir'] || []).map(parseCidr).filter(Boolean);
    return { ok: true, version: this.profile.version, sha256: this.profile.sha256 };
  }

  rollback() {
    if (!this.previous) return { ok: false, error: 'NO_PREVIOUS_GEO' };
    this.profile = this.previous;
    this.previous = null;
    this._cidrs = (this.profile.categories['geoip-ir'] || []).map(parseCidr).filter(Boolean);
    return { ok: true, version: this.profile.version };
  }

  matchDomain(rawDomain) {
    if (typeof rawDomain !== 'string') return { action: 'block', reason: 'invalid-domain' };
    const d = rawDomain.trim().toLowerCase().replace(/\.$/, '');
    if (!d) return { action: 'block', reason: 'invalid-domain' };
    if (domainMatchesList(d, this.customBlock)) return { action: 'block', reason: 'custom-block' };
    if (domainMatchesList(d, this.customDirect)) return { action: 'direct', reason: 'custom-direct' };
    if (domainMatchesList(d, this.customProxy)) return { action: 'proxy', reason: 'custom-proxy' };
    if (domainMatchesList(d, this.profile.categories.bank)) return { action: 'direct', reason: 'bank' };
    if (domainMatchesList(d, this.profile.categories.gov)) return { action: 'direct', reason: 'gov' };
    if (domainMatchesList(d, this.profile.categories['geosite-ir'])) return { action: 'direct', reason: 'geosite-ir' };
    return { action: this.defaultAction, reason: 'default' };
  }

  matchIp(rawIp) {
    if (typeof rawIp !== 'string' || !net.isIP(rawIp.trim())) return { action: 'block', reason: 'invalid-ip' };
    const ip = rawIp.trim();
    if (ipMatchesCidrList(ip, this._cidrs)) return { action: 'direct', reason: 'geoip-ir' };
    return { action: this.defaultAction, reason: 'default' };
  }
}

module.exports = {
  parseCidr,
  IranGeoRouter,
};
