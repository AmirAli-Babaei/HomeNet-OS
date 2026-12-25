// LAB_ONLY: subscription node probe runner with an injected probe function (WP06).
// No network here: callers pass probeOnce(node) -> Promise<{latencyMs}> (e.g. a
// TCP connect or an HTTP-through-proxy check in the lab); tests inject fakes.
// Safety: node.raw embeds credentials, so it is used only as a Map key and is
// never logged, returned in errors, or embedded in result objects.
// Uses strict probe-contract.cjs numeric parsing so null/''/false/NaN never become 0ms!
'use strict';

const { toFiniteNonNeg, sanitizeErrorCategory } = require('./probe-contract.cjs');

const DEFAULT_CONCURRENCY = 8;
const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_SAMPLES = 3;

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Mean absolute successive difference: simple, robust jitter for few samples.
function jitter(xs) {
  if (xs.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < xs.length; i++) sum += Math.abs(xs[i] - xs[i - 1]);
  return sum / (xs.length - 1);
}

async function withTimeout(promise, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    const err = new Error('timeout');
    err.code = 'timeout';
    timer = setTimeout(() => reject(err), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function classifyError(err) {
  const code = err && typeof err.code === 'string' ? err.code.toLowerCase() : '';
  const msg = err && typeof err.message === 'string' ? err.message.toLowerCase() : '';
  if (code === 'timeout' || code === 'probe-timeout' || msg.includes('timeout')) return 'timeout';
  if (code === 'udp-protocol') return 'udp-protocol';
  if (code === 'connect-failed') return 'connect-failed';
  if (code === 'dns-failed') return 'dns-failed';
  if (code === 'tls-failed') return 'tls-failed';
  return sanitizeErrorCategory(code) || 'probe-error';
}

async function probeNode(node, probeOnce, opts) {
  const latencies = [];
  let failures = 0;
  let lastErrorCategory = null;
  for (let i = 0; i < opts.samples; i++) {
    try {
      const r = await withTimeout(Promise.resolve().then(() => probeOnce(node)), opts.timeoutMs);
      const lat = r && typeof r === 'object' ? toFiniteNonNeg(r.latencyMs) : null;
      if (lat === null) {
        failures++;
        lastErrorCategory = 'invalid-latency';
      } else {
        latencies.push(lat);
      }
    } catch (err) {
      failures++; // timeout or probe error: counts as loss, never rethrown with node data
      lastErrorCategory = classifyError(err);
    }
  }
  const atMs = opts.nowMs();
  if (!latencies.length) {
    return {
      ok: false,
      latencyMs: null,
      jitterMs: null,
      lossPct: 100,
      atMs,
      samples: opts.samples,
      failures,
      probeType: opts.probeType,
      errorCategory: lastErrorCategory || 'probe-error',
    };
  }
  return {
    ok: true,
    latencyMs: median(latencies),
    jitterMs: jitter(latencies),
    lossPct: (failures / opts.samples) * 100,
    atMs,
    samples: opts.samples,
    failures,
    probeType: opts.probeType,
    errorCategory: failures > 0 ? lastErrorCategory : null,
  };
}

// nodes: parse.cjs valid nodes. Returns Map node.raw -> probe result for
// selectFastest() / health.cjs / pipeline.cjs. Invalid/duplicate nodes are skipped (first wins).
async function runProbes(nodes, probeOnce, opts = {}) {
  if (typeof probeOnce !== 'function') throw new TypeError('probeOnce must be a function');
  const norm = {
    concurrency: Math.max(1, Math.min(64, Math.floor(opts.concurrency) || DEFAULT_CONCURRENCY)),
    timeoutMs: Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS,
    samples: Math.max(1, Math.min(10, Math.floor(opts.samples) || DEFAULT_SAMPLES)),
    nowMs: typeof opts.nowMs === 'function' ? opts.nowMs : () => Date.now(),
    probeType: typeof opts.probeType === 'string' && /^[a-z0-9_-]{1,24}$/i.test(opts.probeType.trim())
      ? opts.probeType.trim().toLowerCase()
      : 'custom',
  };
  const queue = [];
  const seen = new Set();
  for (const node of nodes || []) {
    if (!node || !node.valid || !node.raw || seen.has(node.raw)) continue;
    seen.add(node.raw);
    queue.push(node);
  }
  const results = new Map();
  let idx = 0;
  async function worker() {
    while (idx < queue.length) {
      const node = queue[idx++];
      results.set(node.raw, await probeNode(node, probeOnce, norm));
    }
  }
  await Promise.all(Array.from({ length: Math.min(norm.concurrency, queue.length) }, worker));
  return results;
}

module.exports = { runProbes, median, jitter };
