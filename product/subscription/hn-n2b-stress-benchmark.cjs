// LAB_ONLY Phase 14 Stress Benchmark:
// Measures 10,000 synthetic profiles across repeated runs (Median & P95):
//   - Full parsing, dedupe, canonical normalization & validation
//   - Health tracker update (all 10,000 profiles)
//   - Repeated selection (20 cycles)
//   - Multi-group & per-service/per-device policy evaluation
//   - Memory usage (RSS & heapUsed MB) & Event Loop delay
//   - Explicit note: outbound rendering is benchmarked separately on 100 samples (not extrapolated).
'use strict';

const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const { parseSubscription, dedupeNodes } = require('./parse.cjs');
const { createCanonicalProfile } = require('./profile-model.cjs');
const { HealthTracker } = require('./health.cjs');
const { selectProfile } = require('./select.cjs');
const { VpnGroupManager, resolveTrafficPolicy } = require('./groups-policies.cjs');
const { renderXrayOutbound } = require('./config-render.cjs');

const PBK = 'H'.repeat(43);

function generateProfiles(count) {
  const lines = [];
  for (let i = 0; i < count; i++) {
    const uuid = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    const cc = i % 2 === 0 ? 'DE' : 'US';
    lines.push(`vless://${uuid}@n${i}.example.com:443?type=tcp&security=reality&pbk=${PBK}&sid=aa11&sni=cdn.example.com#${cc}-Node-${i}`);
  }
  return lines.join('\n');
}

function stats(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  const p95 = s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
  return { medianMs: Math.round(median * 100) / 100, p95Ms: Math.round(p95 * 100) / 100 };
}

function runOnce(size, text, maxBytes) {
  const now = 1_000_000;
  let t0 = performance.now();
  const parsed = parseSubscription(text, { maxBytes, maxNodes: size });
  const parseMs = performance.now() - t0;

  t0 = performance.now();
  const unique = dedupeNodes(parsed.valid);
  const dedupeMs = performance.now() - t0;

  t0 = performance.now();
  const profiles = unique.map((n) => createCanonicalProfile(n, { sourceId: 'stress' }));
  const normalizeMs = performance.now() - t0;

  t0 = performance.now();
  const ht = new HealthTracker();
  for (let i = 0; i < profiles.length; i++) {
    ht.record(profiles[i], { ok: true, latencyMs: 25 + (i % 180), lossPct: i % 15 === 0 ? 12 : 0, jitterMs: i % 20, atMs: now }, { nowMs: now });
  }
  const healthMs = performance.now() - t0;

  const candidates = profiles.map((p) => ({ profile: p, health: ht.get(p.profileId) }));
  const byId = new Map(candidates.map((c) => [c.profile.profileId, c]));

  t0 = performance.now();
  for (let r = 0; r < 20; r++) selectProfile(candidates, { nowMs: now });
  const select20xMs = performance.now() - t0;

  const gm = new VpnGroupManager();
  gm.createGroup({ id: 'grp_all', mode: 'best_quality', memberIds: profiles.slice(0, 1000).map((p) => p.profileId) });
  gm.createGroup({ id: 'grp_us', mode: 'preferred_region', preferredRegion: 'US', memberIds: profiles.slice(0, 1000).map((p) => p.profileId) });
  const serviceRules = [{ service: 'gemini', action: 'vpn_required', vpnGroupId: 'grp_us' }];

  t0 = performance.now();
  for (let i = 0; i < 200; i++) {
    resolveTrafficPolicy({ deviceId: `dev_${i}`, service: i % 2 === 0 ? 'gemini' : 'general', serviceRules, groupManager: gm, candidatesById: byId, defaultGroupId: 'grp_all' });
  }
  const policy200xMs = performance.now() - t0;

  t0 = performance.now();
  const renderCount = Math.min(unique.length, 100);
  for (let i = 0; i < renderCount; i++) renderXrayOutbound(unique[i], { tag: `n-${i}` });
  const render100Ms = performance.now() - t0;

  return { parseMs, dedupeMs, normalizeMs, healthMs, select20xMs, policy200xMs, render100Ms };
}

function main() {
  const eld = monitorEventLoopDelay({ resolution: 10 });
  eld.enable();

  const size = 10_000;
  const text = generateProfiles(size);
  const maxBytes = Buffer.byteLength(text, 'utf8') + 1024;
  const runs = [];
  for (let i = 0; i < 3; i++) runs.push(runOnce(size, text, maxBytes));

  eld.disable();
  const mem = process.memoryUsage();
  const report = {
    benchmark: 'hn-n2b-stress-10k',
    profileCount: size,
    iterations: runs.length,
    parse: stats(runs.map((r) => r.parseMs)),
    dedupe: stats(runs.map((r) => r.dedupeMs)),
    normalize: stats(runs.map((r) => r.normalizeMs)),
    healthUpdate10k: stats(runs.map((r) => r.healthMs)),
    select20Rounds: stats(runs.map((r) => r.select20xMs)),
    policy200Evals: stats(runs.map((r) => r.policy200xMs)),
    renderSample100: stats(runs.map((r) => r.render100Ms)),
    memoryMb: {
      rss: Math.round((mem.rss / 1048576) * 10) / 10,
      heapUsed: Math.round((mem.heapUsed / 1048576) * 10) / 10,
    },
    eventLoopMaxMs: Math.round((eld.max / 1e6) * 100) / 100,
    note: 'renderSample100 measures 100 outbounds only, not all 10,000 profiles.',
  };
  console.log(JSON.stringify(report, null, 2));
}

main();
