// LAB_ONLY: subscription node probe runner with an injected probe function.
// No network here: callers pass probeOnce(node) -> Promise<{latencyMs}> (e.g. a
// TCP connect or an HTTP-through-proxy check in the lab); tests inject fakes.
// Safety: node.raw embeds credentials, so it is used only as a Map key and is
// never logged, returned in errors, or embedded in result objects.
// Feeds select.cjs: results are {ok, latencyMs, jitterMs, lossPct, atMs}.
'use strict';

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
    timer = setTimeout(() => reject(new Error('probe-timeout')), timeoutMs);
    if (timer.unref) timer.unref();
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function probeNode(node, probeOnce, opts) {
  const latencies = [];
  let failures = 0;
  for (let i = 0; i < opts.samples; i++) {
    try {
      const r = await withTimeout(Promise.resolve().then(() => probeOnce(node)), opts.timeoutMs);
      const lat = Number(r && r.latencyMs);
      if (!Number.isFinite(lat) || lat < 0) failures++;
      else latencies.push(lat);
    } catch {
      failures++; // timeout or probe error: counts as loss, never rethrown with node data
    }
  }
  const atMs = opts.nowMs();
  if (!latencies.length) {
    return { ok: false, latencyMs: null, jitterMs: null, lossPct: 100, atMs, samples: opts.samples, failures };
  }
  return {
    ok: true,
    latencyMs: median(latencies),
    jitterMs: jitter(latencies),
    lossPct: (failures / opts.samples) * 100,
    atMs,
    samples: opts.samples,
    failures,
  };
}

// nodes: parse.cjs valid nodes. Returns Map node.raw -> probe result for
// selectFastest(). Invalid/duplicate nodes are skipped (first wins).
async function runProbes(nodes, probeOnce, opts = {}) {
  if (typeof probeOnce !== 'function') throw new TypeError('probeOnce must be a function');
  const norm = {
    concurrency: Math.max(1, Math.min(64, Math.floor(opts.concurrency) || DEFAULT_CONCURRENCY)),
    timeoutMs: Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS,
    samples: Math.max(1, Math.min(10, Math.floor(opts.samples) || DEFAULT_SAMPLES)),
    nowMs: typeof opts.nowMs === 'function' ? opts.nowMs : () => Date.now(),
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
