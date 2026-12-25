// LAB_ONLY: pure fastest-node selection over probe results. No network, no hardware.
// Competitor gap #3 (auto fastest-server): rank valid subscription nodes by measured
// latency/jitter/loss, with hysteresis so a marginal winner does not cause flapping.
'use strict';

function scoreProbe(p) {
  if (!p || p.ok !== true) return null;
  const lat = Number(p.latencyMs);
  if (!Number.isFinite(lat) || lat < 0) return null;
  const jitter = Number.isFinite(Number(p.jitterMs)) ? Math.max(0, Number(p.jitterMs)) : 0;
  const loss = Number.isFinite(Number(p.lossPct)) ? Math.min(100, Math.max(0, Number(p.lossPct))) : 0;
  if (loss >= 100) return null;
  // Loss dominates: a fast-but-lossy node is worse than a slower clean one.
  return lat + jitter * 0.5 + loss * 10;
}

// nodes: parse.cjs valid nodes. probes: Map/object keyed by node.raw ->
// {ok, latencyMs, jitterMs, lossPct, atMs}. opts: {nowMs, maxAgeMs, currentRaw, hysteresisMs}
function selectFastest(nodes, probes, opts = {}) {
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const maxAgeMs = Number.isFinite(opts.maxAgeMs) ? opts.maxAgeMs : 5 * 60 * 1000;
  const hysteresisMs = Number.isFinite(opts.hysteresisMs) ? opts.hysteresisMs : 20;
  const get = (raw) => (probes instanceof Map ? probes.get(raw) : probes && probes[raw]);
  const ranked = [];
  for (const node of nodes || []) {
    if (!node || !node.valid || !node.raw) continue;
    const p = get(node.raw);
    if (!p) continue;
    if (Number.isFinite(p.atMs) && (p.atMs > nowMs || nowMs - p.atMs > maxAgeMs)) continue; // future or stale probe
    const score = scoreProbe(p);
    if (score === null) continue;
    ranked.push({ node, probe: p, score });
  }
  ranked.sort((a, b) => a.score - b.score || String(a.node.raw).localeCompare(String(b.node.raw)));
  if (!ranked.length) return { selected: null, ranked, reason: 'no-healthy-node' };
  const best = ranked[0];
  if (opts.currentRaw && opts.currentRaw !== best.node.raw) {
    const cur = ranked.find((r) => r.node.raw === opts.currentRaw);
    // Keep current unless the challenger beats it by more than the hysteresis margin.
    if (cur && best.score >= cur.score - hysteresisMs) {
      return { selected: cur, ranked, reason: 'hysteresis-keep-current' };
    }
    return { selected: best, ranked, reason: cur ? 'switch-faster' : 'current-unhealthy' };
  }
  return { selected: best, ranked, reason: opts.currentRaw ? 'current-is-fastest' : 'fastest' };
}

module.exports = { selectFastest, scoreProbe };
