// SIMULATED / INFERRED. Pure, synchronous model for the offline lab.
(() => {
  'use strict';

  const WANS = ['fiber', 'dsl', 'cell'];
  const IP = ['v4', 'v6'];
  const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const natural = x => Number.isSafeInteger(x) && x >= 0;
  const label = x => typeof x === 'string' && x.trim().length > 0;
  const unique = xs => Array.isArray(xs) && new Set(xs).size === xs.length && !xs.includes(undefined);
  const subset = (xs, keys) => unique(xs) && xs.every(x => keys.includes(x));

  function check(valid, message) {
    if (!valid) throw new TypeError(message);
  }

  // SHA-256 compression constants. Only the leading 64 bits are used for allocation.
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  const rotate = (x, n) => (x >>> n) | (x << (32 - n));
  const encoder = new TextEncoder();

  function flowHash(key) {
    const bytes = encoder.encode('night-v1/' + key);
    const padded = new Uint8Array(64 * Math.ceil((bytes.length + 9) / 64));
    padded.set(bytes);
    padded[bytes.length] = 128;
    const data = new DataView(padded.buffer);
    data.setBigUint64(padded.length - 8, BigInt(bytes.length) * 8n);
    const state = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);
    const w = new Uint32Array(64);
    for (let offset = 0; offset < padded.length; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = data.getUint32(offset + 4 * i);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15], y = w[i - 2];
        const s0 = rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3);
        const s1 = rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
      }
      let [a, b, c, d, e, f, g, h] = state;
      for (let i = 0; i < 64; i++) {
        const ch = (e & f) ^ (~e & g);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t1 = h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ch + K[i] + w[i];
        const t2 = (rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + maj;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      const round = [a, b, c, d, e, f, g, h];
      for (let j = 0; j < 8; j++) state[j] += round[j];
    }
    return (BigInt(state[0]) << 32n) | BigInt(state[1]);
  }

  function checkWeights(keys, weights) {
    check(subset(keys, WANS) && keys.length > 0 && record(weights) &&
      Object.keys(weights).every(k => WANS.includes(k) && natural(weights[k]) && weights[k] > 0) &&
      keys.every(k => Object.hasOwn(weights, k)), 'هر مسیر باید یکتا و دارای وزن صحیح مثبت باشد.');
  }

  function weighted(keys, weights, key) {
    checkWeights(keys, weights);
    check(label(key), 'کلید جریان خالی یا نامعتبر است.');
    const total = keys.reduce((sum, wan) => sum + BigInt(weights[wan]), 0n);
    let slot = flowHash(key) % total;
    for (const wan of keys) {
      slot -= BigInt(weights[wan]);
      if (slot < 0n) return wan;
    }
  }

  function validate(d, p) {
    check(record(p) && natural(p.generation) && subset(p.allowed_tunnel, WANS) &&
      [p.force_tunnel, p.private_dns, p.block].every(x => typeof x === 'boolean') &&
      Array.isArray(p.rules) && Array.isArray(p.paths) && !p.paths.includes(undefined) &&
      p.paths.every(g => subset(g, WANS) && g.length > 0), 'ساختار سیاست یا گروه مسیر نامعتبر است.');
    checkWeights(p.paths.flat(), p.weight);
    check(record(d) && ['admin', 'probe', 'forward'].includes(d.kind) && natural(d.clock_s) &&
      label(d.key) && IP.includes(d.ip) && [d.client, d.transport, d.service].every(label) &&
      unique(d.realm) && d.realm.every(label) && subset(d.tunnel_families, IP) &&
      Number.isFinite(d.budget) && d.budget >= 0 && record(d.health) &&
      [d.local_allowed, d.ppp_ready, d.cell_permission, d.counter_ok, d.tunnel_up, d.resolver_ok]
        .every(x => typeof x === 'boolean'), 'دادهٔ جریان یا مجوزها ناقص یا نامعتبر است.');
    for (const wan of WANS) {
      const link = d.health[wan];
      check(record(link) && typeof link.up === 'boolean' && typeof link.carrier === 'boolean' &&
        subset(link.families, IP), 'وضعیت مسیر نامعتبر است.');
    }
    const prev = d.previous;
    check(prev === null || (record(prev) && WANS.includes(prev.wan) &&
      ['established', 'affinity'].includes(prev.kind) && natural(prev.until_s) &&
      typeof prev.vpn === 'boolean' && (!Object.hasOwn(prev, 'generation') || natural(prev.generation))),
      'مشخصات نشست قبلی نامعتبر است.');
    if (d.kind === 'probe') {
      check(WANS.includes(d.probe_target) && (d.reply_via === null || WANS.includes(d.reply_via)),
        'هدف یا مسیر پاسخ نامعتبر است.');
    }
  }

  // Match exact symbolic fields. A realm list runs from general to most specific.
  function chooseRule(d, rules) {
    const ids = new Set(['base', 'acl', 'local', 'probe', 'conflict']);
    const hits = [];
    for (const r of rules) {
      check(record(r) && label(r.id) && !ids.has(r.id) && natural(r.priority) && record(r.match) &&
        ['deny', 'vpn', 'direct', ...WANS].includes(r.action) &&
        Object.keys(r).every(k => ['id', 'priority', 'match', 'action'].includes(k)),
        'شناسه، عمل یا رتبهٔ قاعده نامعتبر است.');
      ids.add(r.id);
      const fields = Object.keys(r.match);
      check(fields.every(k => ['client', 'realm', 'transport', 'service'].includes(k) && label(r.match[k])),
        'شرط قاعده ناشناخته است.');
      if (fields.every(k => k === 'realm' ? d.realm.includes(r.match[k]) : d[k] === r.match[k])) {
        hits.push({ ...r, specificity: fields.length, depth: d.realm.indexOf(r.match.realm) });
      }
    }
    if (!hits.length) return { id: 'base', action: 'direct' };
    const rank = (a, b) => a.priority - b.priority || b.specificity - a.specificity || b.depth - a.depth;
    hits.sort((a, b) => rank(a, b) || (a.id < b.id ? -1 : 1));
    const block = hits.find(r => r.action === 'deny');
    if (block) return block;
    const best = hits[0];
    if (hits.some(r => !rank(best, r) && r.action !== best.action)) {
      return { id: 'conflict', action: 'conflict' };
    }
    return best;
  }

  function decide(d, p) {
    validate(d, p);
    const removed = [];
    const out = (action, reason, rule) => ({ action, reason, removed, rule, generation: p.generation });
    if (d.kind === 'admin') {
      return d.local_allowed ? out('local', 'مدیریت محلی مجاز است.', 'local')
        : out('deny', 'نقش مهمان مجوز مدیریت محلی ندارد.', 'acl');
    }
    function usable(wan) {
      const link = d.health[wan];
      return link.up && link.carrier && link.families.includes(d.ip) &&
        (wan !== 'dsl' || d.ppp_ready) &&
        (wan !== 'cell' || (d.cell_permission && d.counter_ok && d.budget > 0));
    }
    if (d.kind === 'probe') {
      return d.probe_target === d.reply_via && usable(d.probe_target)
        ? out('ok', 'پاسخ با مسیر هدف سازگار است.', 'probe')
        : out('fail', 'مسیر پاسخ یا سلامت هدف معتبر نیست.', 'probe');
    }

    const rule = chooseRule(d, p.rules);
    if (p.block || rule.action === 'deny') return out('deny', 'منع صریح عبور.', p.block ? 'acl' : rule.id);
    if (rule.action === 'conflict') return out('conflict', 'قواعد هم‌رتبه تصمیم متفاوت دارند.', rule.id);
    if (p.private_dns && !d.resolver_ok) return out('deny', 'DNS اجباری در دسترس نیست.', rule.id);
    const vpn = p.force_tunnel || rule.action === 'vpn';
    if (vpn && !d.tunnel_up) return out('deny', 'تونل اجباری قطع است.', rule.id);
    if (vpn && !d.tunnel_families.includes(d.ip)) return out('deny', 'تونل این خانوادهٔ نشانی را پوشش نمی‌دهد.', rule.id);

    const groups = p.paths.map(group => group.filter(wan => {
      if (usable(wan) && (!vpn || p.allowed_tunnel.includes(wan))) return true;
      removed.push(wan);
      return false;
    }));
    removed.sort();
    const first = groups.find(g => g.length);
    if (!first) return out('deny', 'مسیر سالم و مجازی باقی نمانده است.', rule.id);
    const available = wan => groups.some(group => group.includes(wan));
    const route = (wan, reason) => out((vpn ? 'vpn@' : '') + wan, reason, rule.id);
    const prev = d.previous;
    if (prev && d.clock_s < prev.until_s) {
      // Only legacy v1 generation 7 allowed untagged sessions. All other generations require an explicit match.
      const current = Object.hasOwn(prev, 'generation') ? prev.generation === p.generation : p.generation === 7;
      if (current && available(prev.wan) && prev.vpn === vpn) {
        return route(prev.wan, 'مسیر نشست معتبر حفظ شد.');
      }
      if (prev.kind === 'established') {
        return out('interrupt', current ? 'مسیر قبلی دیگر مجاز نیست. اتصال تازه لازم است.'
          : 'نسل سیاست تغییر کرده است. اتصال تازه لازم است.', rule.id);
      }
    }
    if (available(rule.action)) return route(rule.action, 'مسیر ترجیحی قاعده مجاز است.');
    if (first.length === 1) return route(first[0], 'اولین مسیر مجاز بر پایهٔ اولویت.');
    return route(weighted(first, p.weight, d.key), 'انتخاب وزنی میان مسیرهای مجاز هم‌اولویت.');
  }

  // Each count already excludes late responses. No clock or I/O is consulted.
  function healthSeries(responses) {
    check(Array.isArray(responses) && !responses.includes(undefined) &&
      responses.every(n => natural(n) && n <= 3), 'شمار پاسخ معتبر هر دور باید عدد صحیح صفر تا سه باشد.');
    let state = 'Up', good = 0, bad = 0;
    return responses.map((count, i) => {
      const recovering = state === 'Down' || state === 'Recovering';
      good = count >= 2 ? good + 1 : 0;
      bad = count < 2 ? bad + 1 : 0;
      const stable_s = Math.max(0, good - 1) * 2;
      if (bad) state = recovering || bad >= 3 ? 'Down' : 'Degraded';
      else state = recovering && (good < 5 || stable_s < 30) ? 'Recovering' : 'Up';
      return {
        second: 2 * i, state, usable: state === 'Up' || state === 'Degraded',
        stable_s, consecutive_good: good, consecutive_bad: bad
      };
    });
  }

  const api = Object.freeze({ decide, weighted, healthSeries });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.NetCore = api;
})();
