// LAB_ONLY: backend reliability primitives for the HomeNet OS gateway.
//
// Pure in-process helpers only: no I/O, no timers left running after use
// (withTimeout clears/unrefs its timer), no device access. Everything is
// bounded: rate-limiter keys, history size, and lock queues cannot grow
// without limit. Clocks are injectable (`now`) so tests are deterministic.
'use strict';

const { formatError } = require('./errors-fa.cjs');

const RELIABILITY_SCHEMA = 1;
const DEFAULT_MAX_KEYS = 1024;
const DEFAULT_HISTORY_CAPACITY = 100;
const MAX_HISTORY_CAPACITY = 10000;
const MAX_LOCK_QUEUE = 1024;

function requirePositiveFinite(name, value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number`);
  }
  return value;
}
function requirePositiveInt(name, value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
  return value;
}
function clockOf(options) {
  const now = options && typeof options.now === 'function' ? options.now : Date.now;
  return () => {
    const t = now();
    return typeof t === 'number' && Number.isFinite(t) ? t : Date.now();
  };
}

// ---------------------------------------------------------------------------
// Token-bucket rate limiter (per key, e.g. per client/operation).
// Bucket starts full; `refillPerSecond` tokens accrue continuously up to
// `capacity`. tryAcquire() is the only mutating read; check() peeks.
// Key table is bounded (oldest key evicted) so key-spraying cannot OOM.
// ---------------------------------------------------------------------------
function createRateLimiter(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const capacity = requirePositiveFinite('capacity', opts.capacity ?? 10);
  const refillPerSecond = requirePositiveFinite(
    'refillPerSecond', opts.refillPerSecond ?? capacity,
  );
  const maxKeys = requirePositiveInt('maxKeys', opts.maxKeys ?? DEFAULT_MAX_KEYS);
  const now = clockOf(opts);
  const buckets = new Map(); // key -> {tokens, updatedAt}; insertion-ordered

  function bucketFor(key) {
    const k = typeof key === 'string' && key ? key : 'default';
    let bucket = buckets.get(k);
    if (!bucket) {
      if (buckets.size >= maxKeys) buckets.delete(buckets.keys().next().value);
      bucket = { tokens: capacity, updatedAt: now() };
      buckets.set(k, bucket);
    } else {
      // Refresh recency so active keys survive eviction.
      buckets.delete(k);
      buckets.set(k, bucket);
    }
    const t = now();
    const elapsedMs = Math.max(0, t - bucket.updatedAt);
    if (elapsedMs > 0) {
      bucket.tokens = Math.min(capacity, bucket.tokens + (elapsedMs / 1000) * refillPerSecond);
      bucket.updatedAt = t;
    }
    return bucket;
  }

  function snapshot(bucket, cost, allowed) {
    const deficit = Math.max(0, cost - bucket.tokens);
    return {
      allowed,
      remaining: Math.floor(bucket.tokens),
      capacity,
      retryAfterMs: allowed ? 0 : Math.ceil((deficit / refillPerSecond) * 1000),
    };
  }

  return Object.freeze({
    capacity,
    refillPerSecond,
    // Consume `cost` tokens if available.
    tryAcquire(key = 'default', cost = 1) {
      requirePositiveFinite('cost', cost);
      if (cost > capacity) return snapshot(bucketFor(key), cost, false);
      const bucket = bucketFor(key);
      if (bucket.tokens < cost) return snapshot(bucket, cost, false);
      bucket.tokens -= cost;
      return snapshot(bucket, cost, true);
    },
    // Peek without consuming.
    check(key = 'default', cost = 1) {
      requirePositiveFinite('cost', cost);
      const bucket = bucketFor(key);
      return snapshot(bucket, cost, bucket.tokens >= cost && cost <= capacity);
    },
    remaining(key = 'default') { return Math.floor(bucketFor(key).tokens); },
    reset(key) {
      if (key === undefined) buckets.clear();
      else buckets.delete(typeof key === 'string' && key ? key : 'default');
    },
    keyCount() { return buckets.size; },
  });
}

// ---------------------------------------------------------------------------
// withTimeout(work, ms[, options]): race a promise (or thunk returning one)
// against a deadline. Rejects with code OPERATION_TIMEOUT (503, retryable,
// via errors-fa) unless options.code overrides. NOTE: the underlying work
// is not cancelled — it may still finish later; callers must tolerate that.
// The timer is always cleared and unref'd so it never keeps Node alive.
// ---------------------------------------------------------------------------
function withTimeout(work, timeoutMs, options = {}) {
  requirePositiveFinite('timeoutMs', timeoutMs);
  const opts = options && typeof options === 'object' ? options : {};
  const code = typeof opts.code === 'string' && opts.code ? opts.code : 'OPERATION_TIMEOUT';
  let promise;
  try {
    promise = Promise.resolve(typeof work === 'function' ? work() : work);
  } catch (err) {
    return Promise.reject(err);
  }
  let timer = null;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const formatted = formatError(code);
      const err = new Error(formatted.code);
      err.name = 'HomeNetError';
      err.code = formatted.code;
      err.httpStatus = formatted.httpStatus;
      err.status = formatted.httpStatus;
      err.retryable = formatted.retryable;
      err.messageFa = formatted.messageFa;
      err.timeoutMs = timeoutMs;
      reject(err);
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------------------
// Bounded history ring: fixed capacity, oldest entries overwritten.
// toArray() returns oldest -> newest (a copy; mutating it is harmless).
// ---------------------------------------------------------------------------
function createHistory(capacity = DEFAULT_HISTORY_CAPACITY) {
  requirePositiveInt('capacity', capacity);
  if (capacity > MAX_HISTORY_CAPACITY) {
    throw new RangeError(`capacity must be <= ${MAX_HISTORY_CAPACITY}`);
  }
  const ring = new Array(capacity);
  let head = 0; // next write slot
  let size = 0;
  let dropped = 0;
  return Object.freeze({
    capacity,
    push(item) {
      if (size === capacity) dropped += 1;
      ring[head] = item;
      head = (head + 1) % capacity;
      size = Math.min(size + 1, capacity);
      return size;
    },
    toArray() {
      const out = new Array(size);
      const start = (head - size + capacity) % capacity;
      for (let i = 0; i < size; i += 1) out[i] = ring[(start + i) % capacity];
      return out;
    },
    latest() { return size ? ring[(head - 1 + capacity) % capacity] : undefined; },
    size() { return size; },
    droppedCount() { return dropped; },
    clear() { ring.fill(undefined); head = 0; size = 0; dropped = 0; },
  });
}

// ---------------------------------------------------------------------------
// FIFO mutex. runExclusive(fn) ALWAYS releases in a finally, so a throwing
// or rejecting fn can never wedge the lock. Queue is bounded; overflow
// rejects immediately with OPERATION_IN_PROGRESS instead of piling up.
// acquire() resolves to an idempotent release() for manual control.
// ---------------------------------------------------------------------------
function createLock(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const maxQueue = requirePositiveInt('maxQueue', opts.maxQueue ?? MAX_LOCK_QUEUE);
  let locked = false;
  const queue = []; // FIFO of resolve functions

  function releaseOnce() {
    const next = queue.shift();
    if (next) next(); // hand ownership straight to the next waiter
    else locked = false;
  }

  function acquire() {
    if (!locked) {
      locked = true;
      let released = false;
      return Promise.resolve(() => {
        if (!released) { released = true; releaseOnce(); }
      });
    }
    if (queue.length >= maxQueue) {
      const err = new Error('OPERATION_IN_PROGRESS');
      err.code = 'OPERATION_IN_PROGRESS';
      err.httpStatus = 409;
      err.retryable = true;
      return Promise.reject(err);
    }
    return new Promise((resolve) => {
      queue.push(() => {
        let released = false;
        resolve(() => {
          if (!released) { released = true; releaseOnce(); }
        });
      });
    });
  }

  async function runExclusive(fn) {
    if (typeof fn !== 'function') throw new TypeError('fn must be a function');
    const release = await acquire();
    try {
      return await fn();
    } finally {
      release();
    }
  }

  return Object.freeze({
    acquire,
    runExclusive,
    isLocked: () => locked,
    pendingCount: () => queue.length,
  });
}

// ---------------------------------------------------------------------------
// Counting semaphore: at most `limit` concurrent run() bodies; the slot is
// released in a finally. Same bounded-queue / overflow contract as the lock.
// ---------------------------------------------------------------------------
function createSemaphore(limit, options = {}) {
  requirePositiveInt('limit', limit);
  const opts = options && typeof options === 'object' ? options : {};
  const maxQueue = requirePositiveInt('maxQueue', opts.maxQueue ?? MAX_LOCK_QUEUE);
  let active = 0;
  const queue = [];

  function releaseOnce() {
    const next = queue.shift();
    if (next) next(); // slot transfers; `active` unchanged
    else active -= 1;
  }

  function acquire() {
    if (active < limit) {
      active += 1;
      let released = false;
      return Promise.resolve(() => {
        if (!released) { released = true; releaseOnce(); }
      });
    }
    if (queue.length >= maxQueue) {
      const err = new Error('OPERATION_IN_PROGRESS');
      err.code = 'OPERATION_IN_PROGRESS';
      err.httpStatus = 409;
      err.retryable = true;
      return Promise.reject(err);
    }
    return new Promise((resolve) => {
      queue.push(() => {
        let released = false;
        resolve(() => {
          if (!released) { released = true; releaseOnce(); }
        });
      });
    });
  }

  async function run(fn) {
    if (typeof fn !== 'function') throw new TypeError('fn must be a function');
    const release = await acquire();
    try {
      return await fn();
    } finally {
      release();
    }
  }

  return Object.freeze({
    limit,
    acquire,
    run,
    activeCount: () => active,
    pendingCount: () => queue.length,
  });
}

// ---------------------------------------------------------------------------
// Structured "unavailable" result for degraded paths (guest down, config
// unreadable, ...). Wire-safe: built through formatError(), so the Persian
// message/status/retryable come from the registry and details are sanitised.
// Defaults to SERVICE_UNAVAILABLE (503, retryable).
// ---------------------------------------------------------------------------
function unavailable(code = 'SERVICE_UNAVAILABLE', details) {
  const formatted = formatError(
    typeof code === 'string' && code ? code : 'SERVICE_UNAVAILABLE',
    details === undefined ? {} : { details },
  );
  return {
    ...formatted,
    available: false,
    state: 'UNAVAILABLE',
    // An "unavailable" result is by definition transient unless the
    // registry says the specific code is a hard failure.
    retryable: formatted.code === 'INTERNAL_ERROR' ? true : formatted.retryable,
  };
}

module.exports = {
  RELIABILITY_SCHEMA,
  createRateLimiter,
  withTimeout,
  createHistory,
  createLock,
  createSemaphore,
  unavailable,
};
