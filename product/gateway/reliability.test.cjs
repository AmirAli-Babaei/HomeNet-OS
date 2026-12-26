// LAB_ONLY tests: rate limiter, timeout, history ring, lock, unavailable.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('./reliability.cjs');

// The timers of withTimeout() keep no process alive; a server does. Without this Node 22 ends the run while one is pending.
const alive = setInterval(() => {}, 1000);
test.after(() => clearInterval(alive));

test('token bucket: burst, exhaustion, refill, retryAfterMs, per-key', () => {
  let t = 1_000_000;
  const rl = m.createRateLimiter({ capacity: 3, refillPerSecond: 1, now: () => t });
  assert.equal(rl.tryAcquire('a').allowed, true);
  assert.equal(rl.tryAcquire('a').allowed, true);
  const third = rl.tryAcquire('a');
  assert.equal(third.allowed, true);
  assert.equal(third.remaining, 0);
  const denied = rl.tryAcquire('a');
  assert.equal(denied.allowed, false);
  assert.equal(denied.retryAfterMs, 1000);
  // Other keys have their own bucket; check() does not consume.
  assert.equal(rl.check('b').allowed, true);
  assert.equal(rl.remaining('b'), 3);
  // Half a token after 500ms: still denied, retry hint halves.
  t += 500;
  assert.equal(rl.tryAcquire('a').retryAfterMs, 500);
  // One full token after 1000ms total; refill caps at capacity.
  t += 500;
  assert.equal(rl.tryAcquire('a').allowed, true);
  t += 60_000;
  assert.equal(rl.remaining('a'), 3);
  // Cost > capacity can never pass; reset restores.
  assert.equal(rl.tryAcquire('a', 4).allowed, false);
  rl.reset('a');
  assert.equal(rl.remaining('a'), 3);
  assert.throws(() => m.createRateLimiter({ capacity: 0 }), RangeError);
  assert.throws(() => rl.tryAcquire('a', 0), RangeError);
});

test('token bucket: key table is bounded under key spraying', () => {
  const rl = m.createRateLimiter({ capacity: 1, refillPerSecond: 1, maxKeys: 5 });
  for (let i = 0; i < 50; i += 1) rl.tryAcquire(`k${i}`);
  assert.ok(rl.keyCount() <= 5);
});

test('withTimeout: resolves fast work, rejects slow work with 503 code', async () => {
  assert.equal(await m.withTimeout(Promise.resolve(42), 1000), 42);
  assert.equal(await m.withTimeout(() => Promise.resolve('ok'), 1000), 'ok');
  assert.equal(await m.withTimeout('plain-value', 1000), 'plain-value');
  await assert.rejects(
    m.withTimeout(new Promise(() => {}), 20),
    (err) => err.code === 'OPERATION_TIMEOUT' && err.httpStatus === 503
      && err.retryable === true && /[\u0600-\u06FF]/.test(err.messageFa),
  );
  // Original rejection / sync throw propagate unchanged.
  await assert.rejects(m.withTimeout(Promise.reject(new Error('boom')), 1000), /boom/);
  await assert.rejects(m.withTimeout(() => { throw new Error('sync'); }, 1000), /sync/);
  assert.throws(() => m.withTimeout(Promise.resolve(), 0), RangeError);
});

test('history ring: bounded, oldest overwritten, order preserved', () => {
  const h = m.createHistory(3);
  assert.equal(h.latest(), undefined);
  h.push('a'); h.push('b'); h.push('c');
  assert.deepEqual(h.toArray(), ['a', 'b', 'c']);
  assert.equal(h.droppedCount(), 0);
  h.push('d'); h.push('e');
  assert.deepEqual(h.toArray(), ['c', 'd', 'e']);
  assert.equal(h.latest(), 'e');
  assert.equal(h.size(), 3);
  assert.equal(h.droppedCount(), 2);
  const copy = h.toArray();
  copy.push('mutant');
  assert.deepEqual(h.toArray(), ['c', 'd', 'e']); // copy is detached
  h.clear();
  assert.deepEqual(h.toArray(), []);
  assert.equal(h.droppedCount(), 0);
  assert.throws(() => m.createHistory(0), RangeError);
  assert.throws(() => m.createHistory(10001), RangeError);
});

test('lock: mutual exclusion, FIFO, finally-release on throw/reject', async () => {
  const lock = m.createLock();
  const order = [];
  const job = (name, delay, fail) => lock.runExclusive(async () => {
    order.push(`start:${name}`);
    await new Promise((r) => setTimeout(r, delay));
    order.push(`end:${name}`);
    if (fail) throw new Error(name);
    return name;
  });
  const results = await Promise.allSettled([job('a', 15), job('b', 1, true), job('c', 1)]);
  assert.deepEqual(order, ['start:a', 'end:a', 'start:b', 'end:b', 'start:c', 'end:c']);
  assert.equal(results[0].value, 'a');
  assert.equal(results[1].status, 'rejected');
  assert.equal(results[2].value, 'c'); // lock survived b's throw
  assert.equal(lock.isLocked(), false);
  assert.equal(lock.pendingCount(), 0);

  // Manual acquire: idempotent release, second release is a no-op.
  const release = await lock.acquire();
  assert.equal(lock.isLocked(), true);
  release(); release();
  assert.equal(lock.isLocked(), false);
  assert.equal(await lock.runExclusive(async () => 'again'), 'again');
});

test('lock/semaphore: bounded queue rejects overflow, semaphore caps concurrency', async () => {
  const lock = m.createLock({ maxQueue: 1 });
  const release = await lock.acquire();
  const queued = lock.acquire();
  await assert.rejects(lock.acquire(), (err) => err.code === 'OPERATION_IN_PROGRESS');
  release();
  (await queued)();
  assert.equal(lock.isLocked(), false);

  const sem = m.createSemaphore(2);
  let active = 0;
  let peak = 0;
  const run = () => sem.run(async () => {
    active += 1; peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 10));
    active -= 1;
  });
  await Promise.all([run(), run(), run(), run(), run()]);
  assert.equal(peak, 2);
  assert.equal(sem.activeCount(), 0);
  // Throwing body still releases its slot.
  await assert.rejects(sem.run(async () => { throw new Error('x'); }), /x/);
  assert.equal(sem.activeCount(), 0);
  assert.throws(() => m.createSemaphore(0), RangeError);
});

test('unavailable(): structured, Persian, retryable, secret-free', () => {
  const a = m.unavailable();
  assert.equal(a.ok, false);
  assert.equal(a.available, false);
  assert.equal(a.state, 'UNAVAILABLE');
  assert.equal(a.code, 'SERVICE_UNAVAILABLE');
  assert.equal(a.httpStatus, 503);
  assert.equal(a.retryable, true);
  assert.match(a.messageFa, /[\u0600-\u06FF]/);

  const b = m.unavailable('ACTIVE_CONFIG_UNAVAILABLE', { password: 'x', revision: 2 });
  assert.equal(b.code, 'ACTIVE_CONFIG_UNAVAILABLE');
  assert.deepEqual(b.details, { revision: 2 });
  assert.ok(!JSON.stringify(b).includes('"x"'));

  // Unknown code still yields a retryable unavailable, never a raw echo.
  const c = m.unavailable('GUEST_DOWN password=hunter2');
  assert.equal(c.available, false);
  assert.equal(c.retryable, true);
  assert.ok(!JSON.stringify(c).includes('hunter2'));
});
