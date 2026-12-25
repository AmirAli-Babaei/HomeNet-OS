// LAB_ONLY: bridge from product/subscription/ to product/gateway/core/ profile-import.
// Filters parsed subscription nodes to VLESS (the only subscription protocol accepted
// by hn_vpn.py), probes and selects the fastest healthy node with hysteresis, and builds
// a validated {id, name, text, dns} payload ready for POST /api/profile-import.
// Safety: never logs/returns node.raw or credentials inside summary objects.
'use strict';

const net = require('node:net');
const { runProbes } = require('./probe.cjs');
const { refresh } = require('./refresh.cjs');
const { selectFastest } = require('./select.cjs');

const MAX_NAME_LEN = 40;
const MIN_TUNNEL_ID = 1;
const MAX_TUNNEL_ID = 8;

// Match hn_config.name(): 1..40 printable chars; allow Persian ZWNJ (\u200c).
function sanitizeProfileName(rawName, fallbackId) {
  const fallback = `sub-vless-${fallbackId}`;
  if (typeof rawName !== 'string') return fallback;
  const cleaned = rawName.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, MAX_NAME_LEN).trim() || fallback;
}

function validateTunnelId(id) {
  if (!Number.isInteger(id) || id < MIN_TUNNEL_ID || id > MAX_TUNNEL_ID) {
    throw new RangeError('INVALID_TUNNEL_ID');
  }
  return id;
}

function validateDnsList(dns) {
  if (!Array.isArray(dns) || dns.length < 1 || dns.length > 4) {
    throw new TypeError('INVALID_DNS');
  }
  for (const addr of dns) {
    if (typeof addr !== 'string' || net.isIP(addr) !== 4) {
      throw new TypeError('INVALID_DNS');
    }
  }
  return [...dns];
}

function filterVlessNodes(nodes) {
  const vless = [];
  let skippedNonVless = 0;
  for (const n of nodes || []) {
    if (!n || !n.valid) continue;
    if (n.protocol === 'vless') vless.push(n);
    else skippedNonVless++;
  }
  return { vless, skippedNonVless };
}

function selectFastestVless(nodes, probes, opts = {}) {
  const { vless, skippedNonVless } = filterVlessNodes(nodes);
  const res = selectFastest(vless, probes, opts);
  return { ...res, skippedNonVless };
}

function buildProfileImportPayload(selection, opts = {}) {
  const id = validateTunnelId(opts.id);
  const dns = validateDnsList(opts.dns);
  if (!selection || !selection.selected || !selection.selected.node) return null;
  const node = selection.selected.node;
  if (!node.valid || node.protocol !== 'vless' || !node.raw) return null;
  return {
    id,
    name: sanitizeProfileName(node.name, id),
    text: node.raw,
    dns,
  };
}

// End-to-end LAB_ONLY pipeline: refresh -> filter VLESS -> probe -> select -> payload.
// Callers supply fetchText() and probeOnce(node) (no hidden network calls here).
async function refreshAndSelect(state, fetchText, probeOnce, opts = {}) {
  const id = validateTunnelId(opts.id);
  const dns = validateDnsList(opts.dns);
  const nowFn = typeof opts.nowMs === 'function' ? opts.nowMs : null;
  const nowMs = nowFn ? nowFn() : (Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now());
  const ref = await refresh(state, fetchText, { ...opts, nowMs });
  const { vless, skippedNonVless } = filterVlessNodes(ref.state.nodes);
  const probes = vless.length ? await runProbes(vless, probeOnce, { ...opts, nowMs: nowFn || (() => nowMs) }) : new Map();
  const sel = selectFastest(vless, probes, { ...opts, nowMs: nowFn ? nowFn() : nowMs });
  const selection = { ...sel, skippedNonVless };
  const payload = buildProfileImportPayload(selection, { id, dns });

  // Sanitized summary safe for logs/UI: zero node.raw, zero credentials, zero UUIDs.
  const summary = {
    refreshReason: ref.reason,
    changed: ref.changed,
    nodeCount: ref.state.nodes.length,
    vlessCount: vless.length,
    skippedNonVless,
    invalidCount: ref.invalidCount || 0,
    selectionReason: selection.reason,
    rankedCount: selection.ranked.length,
    selectedName: payload ? payload.name : null,
    selectedLatencyMs: selection.selected ? selection.selected.probe.latencyMs : null,
    selectedLossPct: selection.selected ? selection.selected.probe.lossPct : null,
    tunnelId: id,
  };
  return { state: ref.state, selection, payload, summary };
}

module.exports = {
  sanitizeProfileName,
  filterVlessNodes,
  selectFastestVless,
  buildProfileImportPayload,
  refreshAndSelect,
};
