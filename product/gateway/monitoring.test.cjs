// LAB_ONLY tests: bounded event ring, real/synthetic labels, health UNKNOWN.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('./monitoring.cjs');

test('validateEvent accepts all categories, labels source, strips secrets', () => {
  for (const category of m.EVENT_CATEGORIES) {
    const r = m.validateEvent({ category, severity: 'warning', source: 'synthetic', type: 'wan.down', message: 'x' });
    assert.equal(r.ok, true, category);
    assert.equal(r.value.source, 'synthetic');
  }
  const r = m.validateEvent({
    category: 'auth', source: 'real', at: '2026-12-26T00:00:00Z',
    details: { user: 'op1', password: 'FAKE_PW_MARKER', nested: { token: 'FAKE_TOK_MARKER', ok: 1 } },
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.details, { user: 'op1', nested: { ok: 1 } });
  assert.ok(!JSON.stringify(r).includes('FAKE_'));
  for (const [input, code] of [
    [{}, 'CATEGORY_REQUIRED'],
    [{ category: 'dns' }, 'INVALID_CATEGORY'],
    [{ category: 'wan', severity: 'fatal' }, 'INVALID_SEVERITY'],
    [{ category: 'wan', source: 'guessed' }, 'INVALID_SOURCE'],
    [{ category: 'wan', message: 'x'.repeat(513) }, 'INVALID_MESSAGE'],
    [{ category: 'wan', at: 'not-a-date' }, 'INVALID_TIMESTAMP'],
    [{ category: 'wan', details: { blob: 'x'.repeat(3000) } }, 'DETAILS_TOO_LARGE'],
  ]) {
    const bad = m.validateEvent(input);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => e.code === code), code);
  }
  // Default source is unknown, never silently "real".
  assert.equal(m.validateEvent({ category: 'wan' }).value.source, 'unknown');
});

test('event ring is bounded with seq, dropped count, filters, caps', () => {
  const ring = m.createEventRing({ capacity: 3 });
  for (let i = 0; i < 5; i += 1) {
    const r = ring.push({
      category: i % 2 ? 'vpn' : 'wan', severity: 'info',
      source: i === 4 ? 'real' : 'synthetic', type: `e.${i}`,
    });
    assert.equal(r.ok, true);
  }
  assert.equal(ring.size, 3);
  assert.equal(ring.dropped, 2);
  assert.equal(ring.latest().seq, 5);
  assert.deepEqual(ring.list({ category: 'wan' }).map((e) => e.seq), [3, 5]);
  assert.deepEqual(ring.list({ source: 'real' }).map((e) => e.seq), [5]);
  assert.deepEqual(ring.list({ sinceSeq: 4 }).map((e) => e.seq), [5]);
  assert.equal(ring.list({ limit: 99999 }).length, 3); // capped, no error
  assert.equal(ring.push({ category: 'nope' }).ok, false);
  const s = ring.summary();
  assert.equal(s.bySource.real, 1);
  assert.equal(s.hasRealEvents, true);
  assert.equal(s.syntheticOnly, false);
  assert.throws(() => m.createEventRing({ capacity: 0 }), /INVALID_CAPACITY/);
  assert.equal(m.createEventRing({ capacity: 999999 }).capacity, m.EVENT_RING_MAX_CAPACITY);
  ring.clear();
  assert.equal(ring.size, 0);
  assert.equal(ring.push({ category: 'config', source: 'synthetic' }).event.seq, 6); // seq monotonic
});

test('health summary defaults UNKNOWN; synthetic never proves real health', () => {
  const empty = m.healthSummary();
  assert.equal(empty.overall, 'UNKNOWN');
  for (const c of m.HEALTH_COMPONENTS) assert.equal(empty.components[c], 'UNKNOWN');
  assert.ok(empty.warnings.includes('NO_REAL_EVENTS'));

  const ring = m.createEventRing({ capacity: 10 });
  ring.push({ category: 'wan', source: 'synthetic', severity: 'info', type: 'wan.up' });
  const syn = m.healthSummary({ ring });
  assert.equal(syn.overall, 'UNKNOWN');
  assert.equal(syn.events.syntheticOnly, true);
  assert.ok(syn.warnings.includes('SYNTHETIC_EVENTS_DO_NOT_PROVE_REAL_HEALTH'));

  const allHealthy = Object.fromEntries(m.HEALTH_COMPONENTS.map((c) => [c, 'healthy']));
  assert.equal(m.healthSummary({ components: allHealthy }).overall, 'healthy');
  assert.equal(m.healthSummary({ components: { ...allHealthy, vpn: 'degraded' } }).overall, 'degraded');
  assert.equal(m.healthSummary({ components: { ...allHealthy, wan: 'down', vpn: 'degraded' } }).overall, 'down');
  // Invalid component state falls back to UNKNOWN, not healthy.
  const weird = m.healthSummary({ components: { wan: 'great' } });
  assert.equal(weird.components.wan, 'UNKNOWN');
  assert.equal(weird.overall, 'UNKNOWN');

  const fromEvents = m.healthSummary({
    events: [{ category: 'quota', source: 'real', severity: 'warning', type: 'quota.near' }],
  });
  assert.equal(fromEvents.events.byCategory.quota, 1);
  assert.equal(fromEvents.events.hasRealEvents, true);
  assert.equal(fromEvents.overall, 'UNKNOWN'); // components still unknown
});
