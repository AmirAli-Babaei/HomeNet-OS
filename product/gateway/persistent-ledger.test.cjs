// LAB_ONLY tests: persistent ledger on a real fs tmp dir (no mocks).
// Fixed instants only; Asia/Tehran is UTC+03:30 for these dates, so local
// midnight == 20:30:00Z of the previous UTC day.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const L = require('./persistent-ledger.cjs');

const T = (iso) => Date.parse(iso);
const NOON_TEHRAN = T('2026-12-26T08:30:00Z'); // 2026-12-26 12:00 +03:30
function tmpLedger(t, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const filePath = path.join(dir, 'state', 'ledger.json'); // nested: must be created
  return { dir, filePath, ledger: L.createPersistentLedger({ filePath, ...opts }) };
}
const C = (down4, up4, down6, up6) => ({ down4, up4, down6, up6 });

test('baseline then delta only: repeat snapshot and restart add exactly 0 (no double count)', (t) => {
  const { filePath, ledger } = tmpLedger(t);
  assert.equal(ledger.loadInfo.source, 'empty');
  // First sighting mid-life: baseline, lifetime counter NOT dumped into today.
  let r = ledger.record('phone', C(1000, 200, 500, 100), { nowMs: NOON_TEHRAN });
  assert.equal(r.ok, true);
  assert.equal(r.delta.totalBytes, 0);
  assert.ok(r.events.includes('BASELINE'));
  r = ledger.record('phone', C(1600, 260, 900, 140), { nowMs: NOON_TEHRAN + 60_000 });
  assert.deepEqual(
    [r.delta.down4, r.delta.up4, r.delta.down6, r.delta.up6, r.delta.totalBytes],
    [600, 60, 400, 40, 1100],
  );
  // Exact replay: zero.
  r = ledger.record('phone', C(1600, 260, 900, 140), { nowMs: NOON_TEHRAN + 120_000 });
  assert.equal(r.delta.totalBytes, 0);
  // Restart recovery on real fs: new instance, same counters -> still zero.
  const restarted = L.createPersistentLedger({ filePath });
  assert.equal(restarted.loadInfo.source, 'main');
  assert.equal(restarted.summarize('phone', { nowMs: NOON_TEHRAN }).day.totalBytes, 1100);
  r = restarted.record('phone', C(1600, 260, 900, 140), { nowMs: NOON_TEHRAN + 180_000 });
  assert.equal(r.delta.totalBytes, 0);
  r = restarted.record('phone', C(1700, 260, 900, 140), { nowMs: NOON_TEHRAN + 240_000 });
  assert.equal(r.delta.totalBytes, 100);
  assert.equal(restarted.summarize('phone', { nowMs: NOON_TEHRAN }).total.totalBytes, 1200);
});

test('countInitial opt-in counts first snapshot once (quota/ledger compat)', (t) => {
  const { ledger } = tmpLedger(t, { countInitial: true });
  const r = ledger.record('dev1', C(1000, 200, 500, 100), { nowMs: 1000 });
  assert.equal(r.delta.totalBytes, 1800);
  assert.equal(ledger.getTrafficAccounting('dev1', { nowMs: 1000 }).day.totalBytes, 1800);
  assert.equal(ledger.record('dev1', C(1000, 200, 500, 100), { nowMs: 2000 }).delta.totalBytes, 0);
});

test('per-device up/down v4/v6 separation', (t) => {
  const { ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(100, 10, 50, 5), { nowMs: NOON_TEHRAN });
  ledger.record('tv', C(900, 90, 0, 0), { nowMs: NOON_TEHRAN });
  const phone = ledger.summarize('phone', { nowMs: NOON_TEHRAN }).day;
  assert.deepEqual(
    [phone.downBytes, phone.upBytes, phone.ipv4Bytes, phone.ipv6Bytes, phone.totalBytes],
    [150, 15, 110, 55, 165],
  );
  assert.equal(ledger.summarize('tv', { nowMs: NOON_TEHRAN }).day.totalBytes, 990);
  assert.deepEqual(ledger.listDevices(), ['phone', 'tv']);
  assert.equal(ledger.summarize('ghost', { nowMs: NOON_TEHRAN }).known, false);
});

test('counter reset: decrease, reboot flag, bootId change, 32-bit wrap', (t) => {
  const { ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('a', C(5000, 500, 0, 0), { nowMs: NOON_TEHRAN, bootId: 'boot-1' });
  // down4 went backwards (reboot/table reload): post-reset value is the delta.
  let r = ledger.record('a', C(300, 700, 0, 0), { nowMs: NOON_TEHRAN + 1000, bootId: 'boot-1' });
  assert.equal(r.resetDetected, true);
  assert.equal(r.delta.down4, 300);
  assert.equal(r.delta.up4, 200); // unaffected field keeps normal delta
  assert.equal(r.summary.resets, 1);
  // Explicit reboot: every field counts from zero even if value grew.
  r = ledger.record('a', C(1000, 100, 0, 0), { nowMs: NOON_TEHRAN + 2000, reboot: true });
  assert.equal(r.delta.totalBytes, 1100);
  assert.equal(r.summary.resets, 2);
  // bootId change alone implies reset.
  ledger.record('a', C(2000, 200, 0, 0), { nowMs: NOON_TEHRAN + 3000, bootId: 'boot-2' });
  r = ledger.record('a', C(2500, 250, 0, 0), { nowMs: NOON_TEHRAN + 4000, bootId: 'boot-3' });
  assert.equal(r.resetDetected, true);
  assert.equal(r.delta.totalBytes, 2750);
  // 32-bit wrap near the top of the range is a wrap, not a reset.
  ledger.record('w', C(2 ** 32 - 100, 0, 0, 0), { nowMs: NOON_TEHRAN });
  r = ledger.record('w', C(50, 0, 0, 0), { nowMs: NOON_TEHRAN + 1000, counterBits: 32 });
  assert.equal(r.delta.down4, 150);
  assert.ok(r.events.includes('COUNTER_WRAP'));
  assert.equal(r.resetDetected, false);
});

test('partial counters: missing field is unknown, not zero; invalid/out-of-order/duplicate rejected', (t) => {
  const { filePath, ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(100, 10, 50, 5), { nowMs: NOON_TEHRAN, sampleId: 's1' });
  const before = fs.readFileSync(filePath, 'utf8');
  // Duplicate sampleId: counted=false, file untouched.
  let r = ledger.record('phone', C(999, 999, 999, 999), { nowMs: NOON_TEHRAN + 1000, sampleId: 's1' });
  assert.equal(r.counted, false);
  assert.equal(r.code, 'DUPLICATE_SAMPLE');
  // Out of order + invalid values: rejected, file untouched.
  assert.equal(ledger.record('phone', C(200, 20, 60, 6), { nowMs: NOON_TEHRAN - 1 }).code, 'OUT_OF_ORDER_SAMPLE');
  assert.equal(ledger.record('phone', C(-1, 0, 0, 0), { nowMs: NOON_TEHRAN + 1 }).ok, false);
  assert.equal(ledger.record('phone', { down4: 1.5 }, { nowMs: NOON_TEHRAN + 1 }).ok, false);
  assert.equal(ledger.record('__proto__', C(1, 1, 1, 1), { nowMs: NOON_TEHRAN + 1 }).code, 'INVALID_DEVICE_ID');
  assert.equal(ledger.record('phone', {}, { nowMs: NOON_TEHRAN + 1 }).code, 'INVALID_COUNTERS');
  assert.equal(fs.readFileSync(filePath, 'utf8'), before);
  // Same sampleId on a different device is a different sample.
  assert.equal(ledger.record('tv', C(5, 0, 0, 0), { nowMs: NOON_TEHRAN, sampleId: 's1' }).counted, true);
  // Only down4 reported: other fields keep last-seen, contribute nothing,
  // and a later full sample deltas from the kept values (no phantom reset).
  r = ledger.record('phone', { down4: 150 }, { nowMs: NOON_TEHRAN + 2000 });
  assert.equal(r.delta.totalBytes, 50);
  r = ledger.record('phone', C(150, 30, 50, 5), { nowMs: NOON_TEHRAN + 3000 });
  assert.equal(r.delta.totalBytes, 20); // up4 10->30 only
  assert.equal(r.resetDetected, false);
});

test('daily/monthly buckets roll over at Asia/Tehran midnight, not UTC', (t) => {
  assert.deepEqual(L.bucketKeys(T('2026-12-26T20:29:59Z')), { dayKey: '2026-12-26', monthKey: '2026-12' });
  assert.deepEqual(L.bucketKeys(T('2026-12-26T20:30:00Z')), { dayKey: '2026-12-27', monthKey: '2026-12' });
  assert.deepEqual(L.bucketKeys(T('2026-12-31T20:30:00Z')), { dayKey: '2027-01-01', monthKey: '2027-01' });

  const { ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(100, 0, 0, 0), { nowMs: T('2026-12-26T20:29:00Z') }); // Dec 26 local
  ledger.record('phone', C(250, 0, 0, 0), { nowMs: T('2026-12-26T20:31:00Z') }); // Dec 27 local
  let s = ledger.summarize('phone', { nowMs: T('2026-12-26T20:31:00Z') });
  assert.equal(s.dayKey, '2026-12-27');
  assert.equal(s.day.totalBytes, 150); // only today's delta
  assert.equal(s.month.totalBytes, 250); // month accumulates both days
  assert.equal(ledger.snapshot().devices.phone.daily['2026-12-26'].down4, 100);
  // Month boundary: January bucket starts fresh, December retained.
  ledger.record('phone', C(400, 0, 0, 0), { nowMs: T('2026-12-31T20:31:00Z') }); // Jan 1 local
  s = ledger.summarize('phone', { nowMs: T('2026-12-31T20:31:00Z') });
  assert.equal(s.monthKey, '2027-01');
  assert.equal(s.month.totalBytes, 150);
  assert.equal(s.total.totalBytes, 400);
});

test('quota status: ok/warning/exceeded by period+direction; unknown device is unknown, not zero', (t) => {
  const { ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(700, 100, 100, 0), { nowMs: NOON_TEHRAN }); // down 800, up 100, total 900
  const q = (extra) => ledger.quotaStatus('phone', { nowMs: NOON_TEHRAN, ...extra });
  assert.equal(q({ period: 'daily', limitBytes: 2000 }).status, 'ok');
  let r = q({ period: 'monthly', limitBytes: 1000 }); // 90%
  assert.equal(r.status, 'warning');
  assert.equal(r.usedBytes, 900);
  assert.equal(r.remainingBytes, 100);
  assert.equal(r.usagePercent, 90);
  r = q({ period: 'daily', limitBytes: 900 });
  assert.equal(r.status, 'exceeded');
  assert.equal(r.remainingBytes, 0);
  assert.equal(q({ period: 'daily', limitBytes: 1000, direction: 'download' }).usedBytes, 800);
  assert.equal(q({ period: 'daily', limitBytes: 1000, direction: 'upload' }).status, 'ok');
  assert.equal(q({ period: 'daily', limitBytes: 0 }).reason, 'NO_QUOTA');
  r = ledger.quotaStatus('ghost', { period: 'daily', limitBytes: 1000, nowMs: NOON_TEHRAN });
  assert.equal(r.status, 'unknown');
  assert.equal(r.usedBytes, null);
  assert.equal(ledger.quotaStatus('phone', { period: 'weekly', limitBytes: 1, nowMs: NOON_TEHRAN }).ok, false);
});

test('bounded retention: old daily/monthly buckets pruned, totals and last counters kept', (t) => {
  const { ledger } = tmpLedger(t, { countInitial: true, retentionDays: 3, retentionMonths: 2 });
  ledger.record('phone', C(100, 0, 0, 0), { nowMs: T('2026-10-15T08:30:00Z') });
  ledger.record('phone', C(200, 0, 0, 0), { nowMs: T('2026-12-24T08:30:00Z') });
  ledger.record('phone', C(300, 0, 0, 0), { nowMs: T('2026-12-26T08:30:00Z') });
  const dev = ledger.snapshot().devices.phone;
  assert.deepEqual(Object.keys(dev.daily).sort(), ['2026-12-24', '2026-12-26']); // Oct + >3d gone
  assert.deepEqual(Object.keys(dev.monthly).sort(), ['2026-12']); // Oct beyond 2 months
  assert.equal(dev.total.down4, 300); // lifetime total survives pruning
  assert.equal(dev.lastCounters.down4, 300); // delta base survives pruning
  // Device cap fails closed instead of evicting accounting.
  const { ledger: capped } = tmpLedger(t, { maxDevices: 1 });
  capped.record('one', C(1, 0, 0, 0), { nowMs: NOON_TEHRAN });
  assert.equal(capped.record('two', C(1, 0, 0, 0), { nowMs: NOON_TEHRAN }).code, 'DEVICE_LIMIT');
});

test('atomic write: valid main + previous-generation .bak, no tmp left behind', (t) => {
  const { filePath, ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(100, 0, 0, 0), { nowMs: NOON_TEHRAN });
  assert.equal(fs.existsSync(`${filePath}.bak`), true); // mirrored on first commit
  ledger.record('phone', C(250, 0, 0, 0), { nowMs: NOON_TEHRAN + 1000 });
  const main = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const bak = JSON.parse(fs.readFileSync(`${filePath}.bak`, 'utf8'));
  assert.equal(main.seq, 2);
  assert.equal(bak.seq, 1); // previous good generation
  assert.equal(L.validateState(main).ok, true);
  const leftovers = fs.readdirSync(path.dirname(filePath)).filter((f) => f.includes('.tmp-'));
  assert.deepEqual(leftovers, []);
});

test('corrupt main recovers from .bak, repairs main, and keeps counting without double count', (t) => {
  const { filePath, ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(100, 0, 0, 0), { nowMs: NOON_TEHRAN }); // seq1 -> bak after next
  ledger.record('phone', C(250, 0, 0, 0), { nowMs: NOON_TEHRAN + 1000 }); // seq2 main, seq1 bak
  fs.writeFileSync(filePath, '{"schema":1,"devices":{corrupt');
  const recovered = L.createPersistentLedger({ filePath });
  assert.equal(recovered.loadInfo.source, 'bak');
  assert.equal(recovered.degraded, true);
  assert.equal(recovered.seq, 1); // previous generation, honestly reported
  assert.equal(recovered.summarize('phone', { nowMs: NOON_TEHRAN }).total.totalBytes, 100);
  // Main repaired from bak; bak itself not overwritten by the corrupt file.
  assert.equal(JSON.parse(fs.readFileSync(filePath, 'utf8')).seq, 1);
  assert.equal(JSON.parse(fs.readFileSync(`${filePath}.bak`, 'utf8')).seq, 1);
  // Replay of the lost seq2 sample deltas from the recovered base exactly once.
  const r = recovered.record('phone', C(250, 0, 0, 0), { nowMs: NOON_TEHRAN + 1000 });
  assert.equal(r.delta.totalBytes, 150);
  assert.equal(recovered.summarize('phone', { nowMs: NOON_TEHRAN }).total.totalBytes, 250);
  assert.equal(recovered.degraded, false); // healthy commit after recovery clears the flag
  // Tampered-but-parseable main (negative usage) also falls back to .bak.
  const tampered = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  tampered.devices.phone.total.down4 = -5;
  fs.writeFileSync(filePath, JSON.stringify(tampered));
  const again = L.createPersistentLedger({ filePath });
  assert.equal(again.loadInfo.source, 'bak');
  assert.equal(again.summarize('phone', { nowMs: NOON_TEHRAN }).total.totalBytes, 100);
});

test('missing main with .bak present (crash between renames) recovers; both corrupt = degraded empty', (t) => {
  const { filePath, ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(100, 0, 0, 0), { nowMs: NOON_TEHRAN });
  fs.unlinkSync(filePath);
  const recovered = L.createPersistentLedger({ filePath });
  assert.equal(recovered.loadInfo.source, 'bak');
  assert.equal(recovered.summarize('phone', { nowMs: NOON_TEHRAN }).total.totalBytes, 100);

  fs.writeFileSync(filePath, 'garbage');
  fs.writeFileSync(`${filePath}.bak`, 'also garbage');
  const degraded = L.createPersistentLedger({ filePath });
  assert.equal(degraded.loadInfo.source, 'corrupt-empty');
  assert.equal(degraded.degraded, true);
  assert.equal(degraded.quotaStatus('phone', { limitBytes: 1000, nowMs: NOON_TEHRAN }).status, 'unknown');
  // Next accepted record rewrites main but must not rotate garbage over .bak.
  const r = degraded.record('phone', C(10, 0, 0, 0), { nowMs: NOON_TEHRAN });
  assert.equal(r.ok, true);
  assert.equal(JSON.parse(fs.readFileSync(filePath, 'utf8')).seq, 1);
  assert.equal(fs.readFileSync(`${filePath}.bak`, 'utf8'), 'also garbage');
});

test('persist failure rolls back in-memory state (retry cannot double-count)', (t) => {
  const { dir, filePath, ledger } = tmpLedger(t, { countInitial: true });
  ledger.record('phone', C(100, 0, 0, 0), { nowMs: NOON_TEHRAN });
  // Sabotage the state dir: replace it with a regular file so mkdir fails.
  fs.rmSync(path.dirname(filePath), { recursive: true, force: true });
  fs.writeFileSync(path.dirname(filePath), 'not a dir');
  const r = ledger.record('phone', C(250, 0, 0, 0), { nowMs: NOON_TEHRAN + 1000 });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PERSIST_FAILED');
  assert.equal(ledger.summarize('phone', { nowMs: NOON_TEHRAN }).total.totalBytes, 100);
  assert.equal(ledger.seq, 1);
  fs.rmSync(path.join(dir, 'state'), { force: true });
  const retry = ledger.record('phone', C(250, 0, 0, 0), { nowMs: NOON_TEHRAN + 1000 });
  assert.equal(retry.delta.totalBytes, 150); // counted once, on the successful retry
});

test('validateState / evaluateQuota pure helpers', () => {
  assert.equal(L.validateState(L.createEmptyState()).ok, true);
  assert.equal(L.validateState('not json').ok, false);
  assert.equal(L.validateState({ schema: 99 }).ok, false);
  assert.equal(L.evaluateQuota(50, 100).status, 'ok');
  assert.equal(L.evaluateQuota(80, 100).status, 'warning');
  assert.equal(L.evaluateQuota(100, 100).status, 'exceeded');
  assert.equal(L.evaluateQuota(-1, 100).status, 'unknown');
  assert.throws(() => L.createPersistentLedger({}), /FILE_PATH_REQUIRED/);
  assert.throws(() => L.bucketKeys(0, 'Mars/Olympus'), /INVALID_TIMEZONE/);
});
