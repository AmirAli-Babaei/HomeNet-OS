// LAB_ONLY performance benchmark: measures parse, dedupe, normalize, health update,
// selection, and outbound rendering across 10 / 100 / 1000 / 5000 / 10000 synthetic profiles.
// Run manually or in CI: node product/subscription/hn-n2-benchmark.cjs
'use strict';

const { performance } = require('node:perf_hooks');
const { parseSubscription, dedupeNodes } = require('./parse.cjs');
const { createCanonicalProfile } = require('./profile-model.cjs');
const { HealthTracker } = require('./health.cjs');
const { selectProfile } = require('./select.cjs');
const { renderXrayOutbound } = require('./config-render.cjs');

const PBK = 'F'.repeat(43);

function generateSynthetic(count) {
  const lines = [];
  for (let i = 0; i < count; i++) {
    const uuid = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    lines.push(`vless://${uuid}@n${i}.example.com:443?type=tcp&security=reality&pbk=${PBK}&sid=aa11&sni=cdn.example.com#Node-${i}`);
  }
  return lines.join('\n');
}

function measure(label, fn) {
  const t0 = performance.now();
  const out = fn();
  return { ms: Math.round((performance.now() - t0) * 100) / 100, out, label };
}

function runBench(size) {
  const text = generateSynthetic(size);
  const now = 1_000_000;
  const maxBytes = Math.max(2 * 1024 * 1024, Buffer.byteLength(text, 'utf8') + 1024);

  const parsed = measure('parse', () => parseSubscription(text, { maxBytes, maxNodes: size }));
  const unique = measure('dedupe', () => dedupeNodes(parsed.out.valid));
  const profiles = measure('normalize', () => unique.out.map((n) => createCanonicalProfile(n, { sourceId: 'bench' })));

  const tracker = new HealthTracker();
  const health = measure('health_update', () => {
    for (let i = 0; i < profiles.out.length; i++) {
      tracker.record(profiles.out[i], { ok: true, latencyMs: 30 + (i % 150), lossPct: i % 10 === 0 ? 5 : 0, jitterMs: i % 15, atMs: now }, { nowMs: now });
    }
  });

  const candidates = profiles.out.map((profile) => ({ profile, health: tracker.get(profile.profileId) }));
  const selected = measure('select', () => selectProfile(candidates, { nowMs: now }));

  const sampleRender = Math.min(unique.out.length, 100);
  const render = measure(`render_${sampleRender}`, () => {
    for (let i = 0; i < sampleRender; i++) renderXrayOutbound(unique.out[i], { tag: `n-${i}` });
  });

  return {
    size,
    parseMs: parsed.ms,
    dedupeMs: unique.ms,
    normalizeMs: profiles.ms,
    healthUpdateMs: health.ms,
    selectMs: selected.ms,
    renderSampleMs: render.ms,
    selectedOk: Boolean(selected.out.selected),
  };
}

const sizes = [10, 100, 1000, 5000, 10000];
const rows = sizes.map(runBench);
console.log(JSON.stringify({ benchmark: 'hn-n2-subscription-engine', rows }, null, 2));
