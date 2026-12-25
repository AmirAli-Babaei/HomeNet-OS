// LAB_ONLY: subscription refresh planning + apply, with an injected fetcher.
// No network here: callers pass fetchText(url)->Promise<string>; tests inject fakes.
// Safety: a failed/empty refresh never discards the last-good node list, and
// subscription URLs (which embed credentials) are never logged or returned.
'use strict';
const { parseSubscription } = require('./parse.cjs');

const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6h, typical panel default
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const DEFAULT_USER_AGENT = 'HomeNetOS-LAB/0.1';

function readHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return null;
  if (typeof headers.get === 'function') {
    const v = headers.get(name);
    return typeof v === 'string' ? v : null;
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && typeof v === 'string') return v;
  }
  return null;
}

// Parse standard `subscription-userinfo: upload=..; download=..; total=..; expire=..`.
// Returns normalized non-secret counters or null if absent/invalid.
function parseSubscriptionUserinfo(headerValue, nowMs = Date.now()) {
  if (typeof headerValue !== 'string' || !headerValue.trim()) return null;
  const raw = {};
  for (const part of headerValue.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const val = part.slice(eq + 1).trim();
    if (!['upload', 'download', 'total', 'expire'].includes(key)) continue;
    if (!/^\d+$/.test(val)) continue;
    const num = Number(val);
    if (!Number.isSafeInteger(num)) continue;
    raw[key] = num;
  }
  if (!Object.keys(raw).length) return null;
  const uploadBytes = raw.upload ?? 0;
  const downloadBytes = raw.download ?? 0;
  const usedBytes = uploadBytes + downloadBytes;
  const totalBytes = Object.hasOwn(raw, 'total') ? raw.total : null;
  const remainingBytes = totalBytes !== null ? Math.max(0, totalBytes - usedBytes) : null;
  const expireAtSec = Object.hasOwn(raw, 'expire') && raw.expire > 0 ? raw.expire : null;
  const expired = expireAtSec !== null && Number.isFinite(nowMs) ? expireAtSec * 1000 <= nowMs : null;
  return { uploadBytes, downloadBytes, usedBytes, totalBytes, remainingBytes, expireAtSec, expired };
}

function nextDelayMs(state, opts = {}) {
  const interval = Number.isFinite(opts.intervalMs) ? opts.intervalMs : DEFAULT_INTERVAL_MS;
  const failures = Math.max(0, Number(state && state.consecutiveFailures) || 0);
  if (!failures) return interval;
  return Math.min(MAX_BACKOFF_MS, interval / 12 * 2 ** Math.min(failures - 1, 6)); // 30m,1h cap...
}

function isDue(state, nowMs, opts = {}) {
  if (!state || !Number.isFinite(state.lastAttemptMs)) return true;
  return nowMs - state.lastAttemptMs >= nextDelayMs(state, opts);
}

function diffNodes(oldNodes, newNodes) {
  const key = (n) => n.raw;
  const oldSet = new Set((oldNodes || []).map(key));
  const newSet = new Set((newNodes || []).map(key));
  return {
    added: (newNodes || []).filter((n) => !oldSet.has(key(n))),
    removed: (oldNodes || []).filter((n) => !newSet.has(key(n))),
    kept: (newNodes || []).filter((n) => oldSet.has(key(n))),
  };
}

function dedupe(nodes) {
  const seen = new Set(); const out = [];
  for (const n of nodes || []) { if (!seen.has(n.raw)) { seen.add(n.raw); out.push(n); } }
  return out;
}

// state: {nodes, lastAttemptMs, lastSuccessMs, consecutiveFailures}
async function refresh(state, fetchText, opts = {}) {
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const prev = state || { nodes: [], consecutiveFailures: 0 };
  if (!opts.force && !isDue(prev, nowMs, opts)) {
    return { state: prev, changed: false, reason: 'not-due' };
  }
  let text;
  let userinfo = null;
  try {
    const res = await fetchText();
    if (res && typeof res === 'object' && typeof res.text === 'string') {
      text = res.text;
      userinfo = parseSubscriptionUserinfo(readHeader(res.headers, 'subscription-userinfo'), nowMs);
    } else {
      text = res;
    }
  } catch {
    return { state: { ...prev, lastAttemptMs: nowMs, consecutiveFailures: (prev.consecutiveFailures || 0) + 1 },
             changed: false, reason: 'fetch-failed-kept-last-good' };
  }
  const parsed = parseSubscription(text);
  const nodes = dedupe(parsed.valid);
  if (!nodes.length) {
    return { state: { ...prev, lastAttemptMs: nowMs, consecutiveFailures: (prev.consecutiveFailures || 0) + 1 },
             changed: false, reason: 'empty-or-invalid-kept-last-good', invalidCount: parsed.invalid.length };
  }
  const diff = diffNodes(prev.nodes, nodes);
  return {
    state: {
      nodes,
      lastAttemptMs: nowMs,
      lastSuccessMs: nowMs,
      consecutiveFailures: 0,
      userinfo: userinfo ?? (prev.userinfo ?? null),
    },
    changed: diff.added.length > 0 || diff.removed.length > 0,
    reason: 'refreshed', diff, invalidCount: parsed.invalid.length,
    userinfo,
  };
}

module.exports = { refresh, isDue, nextDelayMs, diffNodes, dedupe, parseSubscriptionUserinfo, DEFAULT_INTERVAL_MS, DEFAULT_USER_AGENT };
