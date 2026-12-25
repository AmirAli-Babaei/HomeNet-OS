// LAB_ONLY: normalized LTE/NR cellular signal model (Backlog B19).
// Missing or out-of-range measurements ALWAYS become null/'UNKNOWN', never 0!
// Inspired by obsy/modemdata & 4IceG/luci-app-3ginfo-lite (pure logic, no modem calls).
'use strict';

const VALID_MODES = new Set(['SA', 'NSA', 'LTE', 'WCDMA', 'GSM']);
const RANGES = Object.freeze({
  rsrp: [-140, -44],
  rsrq: [-43, 20],
  sinr: [-23, 50],
  rssi: [-120, 0],
});

function parseBoundedNumber(raw, min, max) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10) / 10;
}

function normalizeBandList(raw, prefix) {
  if (!Array.isArray(raw)) return [];
  const re = new RegExp(`^${prefix}\\d{1,3}$`, 'i');
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const norm = item.trim().toUpperCase();
    if (re.test(norm) && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

function qualityLabel(rsrp, sinr) {
  if (rsrp === null && sinr === null) return 'UNKNOWN';
  if (rsrp !== null && rsrp >= -85 && (sinr === null || sinr >= 15)) return 'EXCELLENT';
  if (rsrp !== null && rsrp >= -95 && (sinr === null || sinr >= 10)) return 'GOOD';
  if (rsrp !== null && rsrp >= -105 && (sinr === null || sinr >= 0)) return 'FAIR';
  if (rsrp !== null && rsrp < -105) return 'POOR';
  if (sinr !== null) return sinr >= 15 ? 'EXCELLENT' : sinr >= 10 ? 'GOOD' : sinr >= 0 ? 'FAIR' : 'POOR';
  return 'UNKNOWN';
}

// Normalize a raw read-only signal payload into an explicit, honest UI model.
function normalizeSignal(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rsrp = parseBoundedNumber(src.rsrp, ...RANGES.rsrp);
  const rsrq = parseBoundedNumber(src.rsrq, ...RANGES.rsrq);
  const sinr = parseBoundedNumber(src.sinr, ...RANGES.sinr);
  const rssi = parseBoundedNumber(src.rssi, ...RANGES.rssi);
  const modeRaw = typeof src.workMode === 'string' ? src.workMode.trim().toUpperCase() : '';
  const workMode = VALID_MODES.has(modeRaw) ? modeRaw : 'UNKNOWN';
  const lteBands = normalizeBandList(src.lteBands, 'B');
  const nrBands = normalizeBandList(src.nrBands, 'N');
  return Object.freeze({
    workMode,
    rsrp,
    rsrq,
    sinr,
    rssi,
    lteBands: Object.freeze(lteBands),
    nrBands: Object.freeze(nrBands),
    quality: qualityLabel(rsrp, sinr),
    source: typeof src.source === 'string' && src.source.trim() ? src.source.trim() : 'UNKNOWN',
  });
}

module.exports = { normalizeSignal, qualityLabel, RANGES };
