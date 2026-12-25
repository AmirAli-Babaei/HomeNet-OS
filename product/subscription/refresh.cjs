// LAB_ONLY: subscription refresh planning + apply, with an injected fetcher.
// No network here: callers pass fetchText(url)->Promise<string>; tests inject fakes.
// Safety: a failed/empty refresh never discards the last-good node list, and
// subscription URLs (which embed credentials) are never logged or returned.
'use strict';
const { parseSubscription } = require('./parse.cjs');

const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6h, typical panel default
const MAX_BACKOFF_MS = 60 * 60 * 1000;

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
  try {
    text = await fetchText();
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
    state: { nodes, lastAttemptMs: nowMs, lastSuccessMs: nowMs, consecutiveFailures: 0 },
    changed: diff.added.length > 0 || diff.removed.length > 0,
    reason: 'refreshed', diff, invalidCount: parsed.invalid.length,
  };
}

module.exports = { refresh, isDue, nextDelayMs, diffNodes, dedupe, DEFAULT_INTERVAL_MS };
