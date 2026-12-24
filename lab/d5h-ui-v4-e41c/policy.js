// LAB_ONLY / INFERRED. Synthetic samples only. No timers, probes or system calls.
(() => {
  'use strict';
  const core = typeof module === 'undefined' ? globalThis.NetCore : require('./legacy.js');
  const samples = typeof module === 'undefined' ? globalThis.Samples : require('./sample.js');
  const N = typeof module === 'undefined' ? globalThis.Numeric : require('./contract.js');
  const aliases = { FIBER: 'fiber', DSL: 'dsl', CELLULAR: 'cell' };
  const wans = Object.keys(aliases);
  const schema = {
    state: 'links devices groups tunnels cellAllowed counterOK clockOK hour minute second day month now generation runtimeVersion',
    link: 'enabled carrier internet gateway ppp dns tunnel v4 v6 down up util rtt jitter loss cost quota quotaLimit quotaCarry priority weight stable lastOK recovery good bad observed recovering maxAge',
    device: 'id name group mode allowed preferred backup vpn vpnGroup down up daily monthly dailyLimit monthlyLimit dailyCarry monthlyCarry start end priority local internet cell dns ipv6 minDown minUp burstSeconds burstDown burstUp rateDown rateUp',
    tunnel: 'id group allowed up dns v4 v6', group: 'allowed vpn cell shared down up',
    request: 'device ip app destination flow previous incumbent', previous: 'wan tunnel generation'
  };
  const fields = Object.fromEntries(Object.entries(schema).map(([k, names]) => [k, new Set(names.split(' '))]));
  const plain = (obj, key) => {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    return desc.enumerable && Object.hasOwn(desc, 'value') && desc.value !== undefined;
  };
  const record = (x, shape) => x !== null && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype &&
    Reflect.ownKeys(x).every(k => typeof k === 'string' && (!shape || fields[shape].has(k)) && plain(x, k));
  const label = x => typeof x === 'string' && x.trim().length > 0;
  const identifier = x => label(x) && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(x) && !(x in Object.prototype);
  const natural = n => Number.isSafeInteger(n) && n >= 0;
  const amount = n => N.amount(n);
  const budget = n => N.amount(n, N.QUOTA);
  const carry = (obj,key) => obj[key+'Carry'] === undefined ||
    (Number.isFinite(obj[key+'Carry']) && Math.abs(obj[key+'Carry']) <= obj[key]*Number.EPSILON);
  const flags = (...values) => values.every(x => typeof x === 'boolean');
  const list = a => Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype &&
    Reflect.ownKeys(a).length === a.length + 1 &&
    Reflect.ownKeys(a).every((k, i) => k === 'length' || (k === String(i) && plain(a, k)));
  const allowed = a => list(a) && a.every(x => wans.includes(x)) && new Set(a).size === a.length;
  const check = (condition, reason) => { if (!condition) throw new TypeError(reason); };

  function validateLink(l) {
    check(record(l, 'link') && flags(l.enabled, l.carrier, l.gateway, l.ppp, l.dns, l.tunnel, l.v4, l.v6) &&
      (flags(l.internet) || l.internet === null) && [l.down, l.up, l.util, l.rtt, l.jitter, l.loss,
        l.cost, l.recovery].every(amount) && budget(l.quota) && carry(l,"quota") && budget(l.quotaLimit) && natural(l.stable) && l.util <= 100 && l.loss <= 100 &&
      N.integer(l.priority) && N.integer(l.weight) && l.weight > 0 && (natural(l.lastOK) || l.lastOK === null) &&
      ['good', 'bad', 'observed', 'maxAge'].every(k => !Object.hasOwn(l, k) || natural(l[k])) &&
      (!Object.hasOwn(l, 'recovering') || flags(l.recovering)), 'دادهٔ مسیر نامعتبر است.');
  }

  function status(l, now) {
    validateLink(l);
    if (now !== undefined) check(natural(now), 'زمان نامعتبر است.');
    if (!l.enabled) return 'DISABLED';
    if (l.quota === 0) return 'QUOTA_EXHAUSTED';
    if (!l.carrier) return 'DOWN';
    if (!l.ppp) return 'CONNECTING';
    if (!l.gateway || l.internet === false || l.loss === 100 || l.bad >= 3) return 'DOWN';
    if (l.internet === null || l.lastOK === null || (now !== undefined && l.lastOK > now) ||
      (l.maxAge !== undefined && (now === undefined || now - l.lastOK > l.maxAge))) return 'UNKNOWN';
    if (l.recovering || l.stable < l.recovery) return 'RECOVERING';
    if (l.bad || !l.dns || l.loss >= 2 || l.rtt >= 150 || l.jitter >= 30 || l.util === 100) return 'DEGRADED';
    return 'HEALTHY';
  }

  // One independent observation per round. Recovery starts at the first positive round.
  function advance(l, successCount, now) {
    validateLink(l);
    check(natural(successCount) && successCount <= 3 && natural(now) &&
      (l.observed === undefined || now > l.observed), 'شمار پاسخ‌ها یا زمان نمونه نامعتبر است.');
    const next = { ...l, observed: now };
    const ready = l.enabled && l.carrier && l.ppp && l.gateway && l.quota > 0 && l.loss < 100;
    const recovering = l.internet !== true || l.recovering || l.stable < l.recovery;
    if (!ready || successCount < 2) {
      next.good = 0;
      next.bad = (l.bad || 0) + 1;
      if (!ready || recovering || next.bad >= 3) {
        Object.assign(next, { internet: false, recovering: true, stable: 0 });
      }
    } else {
      const good = (l.good || 0) + 1;
      const elapsed = now - (l.observed ?? now);
      const stable = recovering && good === 1 ? 0 : l.stable + elapsed;
      Object.assign(next, { internet: true, lastOK: now, stable, good, bad: 0,
        recovering: !!recovering && (good < 5 || stable < l.recovery) });
    }
    return next;
  }

  const exits = ['AUTO', 'DIRECT', 'REQUIRED', 'PREFERRED', 'GROUP'];
  const requiresVpn = x => !['AUTO', 'DIRECT', 'PREFERRED'].includes(x);
  const directOnly = (d, g) => [d.vpn, g.vpn].includes('DIRECT');
  const required = (d, g) => [d.vpn, g.vpn].some(requiresVpn);
  const groupRequired = (d, g) => [d.vpn, g.vpn].some(v => v === 'GROUP' || v === 'REQUIRED');
  function conflict(d, g, tunnels) {
    const pinned = [d.vpn, g.vpn].filter(x => !exits.includes(x));
    return (directOnly(d, g) && required(d, g)) || new Set(pinned).size > 1 ||
      (groupRequired(d, g) && !tunnels.some(t => t.group === d.vpnGroup &&
        (!pinned.length || t.id === pinned[0])));
  }

  function validate(s) {
    check(record(s, 'state') && record(s.links) && allowed(Object.keys(s.links)) &&
      list(s.devices) && s.devices.length && s.devices.length <= N.DEVICES && record(s.groups) && list(s.tunnels) &&
      flags(s.cellAllowed, s.counterOK, s.clockOK) && natural(s.generation) &&
      natural(s.now) && N.integer(s.hour,23) && N.integer(s.minute,59) && N.integer(s.second,59) &&
      N.integer(s.day,30) && s.day > 0 && natural(s.month) && s.month > 0 && natural(s.runtimeVersion), 'ساختار وضعیت آزمایش نامعتبر است.');
    for (const id of wans) validateLink(s.links[id]);
    const vpnTypes = new Set(exits);
    for (const t of s.tunnels) {
      check(record(t, 'tunnel') && identifier(t.id) && !vpnTypes.has(t.id) && identifier(t.group) &&
        allowed(t.allowed) && flags(t.up, t.dns, t.v4, t.v6), 'اطلاعات تونل نامعتبر است.');
      vpnTypes.add(t.id);
    }
    for (const [id, g] of Object.entries(s.groups)) {
      check(identifier(id) && record(g, 'group') && allowed(g.allowed) && flags(g.cell) && vpnTypes.has(g.vpn) &&
        (g.shared === undefined || flags(g.shared)) && ['down', 'up'].every(k => g[k] === undefined || amount(g[k])),
        'اطلاعات گروه نامعتبر است.');
    }
    const ids = new Set();
    for (const d of s.devices) {
      check(record(d, 'device') && identifier(d.id) && label(d.name) && !ids.has(d.id) && identifier(d.group) && Object.hasOwn(s.groups, d.group) &&
        samples.modes.includes(d.mode) && allowed(d.allowed) && wans.includes(d.preferred) &&
        wans.includes(d.backup) && vpnTypes.has(d.vpn) && identifier(d.vpnGroup) &&
        [d.down, d.up].every(amount) && [d.daily, d.monthly, d.dailyLimit, d.monthlyLimit].every(budget) && carry(d,'daily') && carry(d,'monthly') && natural(d.start) && d.start < 24 &&
        natural(d.end) && d.end <= 24 && N.integer(d.priority) && flags(d.local, d.internet, d.cell, d.ipv6) &&
        (d.burstSeconds === undefined || natural(d.burstSeconds) && d.burstSeconds <= 3600) &&
        ['minDown', 'minUp', 'burstDown', 'burstUp', 'rateDown', 'rateUp']
          .every(k => d[k] === undefined || amount(d[k])) &&
        ['REQUIRED', 'AUTO'].includes(d.dns), 'سیاست دستگاه نامعتبر است.');
      for (const suffix of ['Down', 'Up']) {
        const cap = d[suffix.toLowerCase()];
        const rate = d['rate' + suffix] ?? cap;
        const burst = d['burst' + suffix] ?? cap;
        check((d['min' + suffix] ?? 0) <= rate && rate <= burst && burst <= cap,
          'حداقل نرخ، نرخ عادی و سقف سرعت سازگار نیستند.');
      }
      ids.add(d.id);
    }
  }

  // A proposal edits configuration. An observation can only update telemetry.
  // Both are conditional on the same pair of snapshot versions.
  const linkConfig = ['enabled','down','up','cost','weight','priority','recovery','maxAge','quotaLimit'];
  const linkLive = ['carrier','internet','gateway','ppp','dns','tunnel','v4','v6','util','rtt','jitter',
    'loss','stable','lastOK','good','bad','observed','recovering'];
  const deviceConfig = ['name','group','mode','allowed','preferred','backup','vpn','vpnGroup','down','up',
    'dailyLimit','monthlyLimit','start','end','priority','local','internet','cell','dns','ipv6',
    'minDown','minUp','burstDown','burstUp','rateDown','rateUp'];
  function project(target, source, keys) {
    for (const k of keys) {
      if (Object.hasOwn(source,k)) target[k] = structuredClone(source[k]);
      else delete target[k];
    }
  }
  function restrict(obj,key) {
    if (obj[key] > obj[key+'Limit']) {
      obj[key] = obj[key+'Limit'];
      delete obj[key+'Carry'];
    }
  }
  function change(state, draft, observation) {
    try {
      validate(state);
      validate(draft);
      const stale = 'پیش‌نویس قدیمی یا دادهٔ زندهٔ تغییریافته است.';
      check(state.generation === draft.generation && state.runtimeVersion === draft.runtimeVersion &&
        state.now === draft.now && state.day === draft.day && state.month === draft.month, stale);
      const next = structuredClone(state);
      if (observation) {
        project(next,draft,['hour','minute','second','clockOK','counterOK']);
        next.runtimeVersion++;
      } else {
        check(['hour','minute','second','clockOK','counterOK'].every(k => state[k] === draft[k]), stale);
        project(next,draft,['groups','cellAllowed']);
        next.generation++;
      }
      check(draft.devices.length === next.devices.length && draft.tunnels.length === next.tunnels.length, stale);
      for (const d of next.devices) {
        const input = draft.devices.find(x => x.id === d.id);
        check(input && input.daily === d.daily && input.monthly === d.monthly &&
          input.burstSeconds === d.burstSeconds, stale);
        if (!observation) {
          project(d,input,deviceConfig);
          restrict(d,'daily');
          restrict(d,'monthly');
        }
      }
      for (const id of wans) {
        const link = next.links[id], input = draft.links[id];
        check(input.quota === link.quota, stale);
        project(link,input,observation ? linkLive : linkConfig);
        if (!observation) restrict(link,'quota');
      }
      for (const t of next.tunnels) {
        const input = draft.tunnels.find(x => x.id === t.id);
        check(input, stale);
        project(t,input,observation ? ['up','dns','v4','v6'] : ['group','allowed']);
      }
      validate(next);
      check(!next.devices.some(d => conflict(d,next.groups[d.group],next.tunnels)),
        'الزام خروج مستقیم یا تونل دستگاه با گروه سازگار نیست.');
      return {ok:true,state:next,reason:'پیشنهاد در مدل پذیرفته شد.',applied:false};
    } catch (e) {
      return {ok:false,state,reason:e instanceof TypeError ? e.message : 'پیشنهاد نامعتبر است.',applied:false};
    }
  }
  const propose = (state,candidate) => change(state,candidate,false);
  const observe = (state,measurement) => change(state,measurement,true);

  function request(input) {
    check(record(input, 'request') && label(input.device) &&
      (input.incumbent === undefined || wans.includes(input.incumbent)), 'درخواست نامعتبر است.');
    const r = { ip: 'v4', app: 'default', destination: 'internet', flow: 'case-1', previous: null, ...input };
    const p = r.previous;
    check(['v4', 'v6'].includes(r.ip) && ['game', 'download', 'unknown', 'default'].includes(r.app) &&
      ['internet', 'printer', 'admin', 'private', 'blocked'].includes(r.destination) && label(r.flow) &&
      (p === null || (record(p, 'previous') && wans.includes(p.wan) && (p.tunnel === null || label(p.tunnel)) &&
        natural(p.generation))), 'خانوادهٔ نشانی، مقصد، جریان یا نشست نامعتبر است.');
    return r;
  }

  const reason = {
    SINGLE: 'مسیر واحد دستگاه', STRICT: 'تنها مسیر مجاز دستگاه', PREFERRED: 'ترتیب مسیر اصلی و جانشین مجاز',
    PRIORITY: 'اولویت عددی مسیر', EQUAL: 'توزیع برابر جریان‌ها', WEIGHTED: 'توزیع بر اساس وزن جریان‌ها',
    DYNAMIC: 'وزن بر اساس ظرفیت آزاد دریافت', LATENCY: 'کمترین تأخیر', LOSS: 'کمترین اتلاف',
    COST: 'کمترین هزینه برای هر گیگابایت', UTILIZATION: 'کمترین درصد استفاده',
    GAMING: 'امتیاز بازی بر اساس تأخیر، نوسان و اتلاف', DOWNLOAD: 'بیشترین ظرفیت آزاد دریافت',
    STREAMING: 'ظرفیت آزاد با در نظر گرفتن نوسان و اتلاف', EMERGENCY: 'استفاده از سلولی فقط هنگام قطع مسیرهای ثابت'
  };
  const free = l => l.down * (1 - l.util / 100);
  const scores = {
    LATENCY: l => l.rtt, LOSS: l => l.loss, COST: l => l.cost, UTILIZATION: l => l.util,
    GAMING: l => l.rtt + 3 * l.jitter + 20 * l.loss, DOWNLOAD: l => -free(l),
    STREAMING: l => -free(l) / (1 + l.jitter / 20 + l.loss)
  };
  function choose(mode, options, device, flow) {
    const priority = (a, b) => a.link.priority - b.link.priority;
    if (['EQUAL', 'WEIGHTED', 'DYNAMIC'].includes(mode)) {
      const top = Math.min(...options.map(o => o.link.priority));
      const tier = options.filter(o => o.link.priority === top);
      const weights = {};
      for (const o of tier) {
        const dynamic = Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.round(100 * free(o.link))));
        weights[aliases[o.wan]] = mode === 'EQUAL' ? 1 : mode === 'WEIGHTED' ? o.link.weight : dynamic;
      }
      const chosen = core.weighted(Object.keys(weights), weights, flow);
      return tier.find(o => aliases[o.wan] === chosen);
    }
    if (mode === 'PREFERRED') return options.find(o => o.wan === device.preferred) || options[0];
    if (mode === 'EMERGENCY') {
      const fixed = options.filter(o => o.wan !== 'CELLULAR');
      if (fixed.length) return fixed.sort(priority)[0];
    }
    const score = scores[mode];
    return options.sort((a, b) => (score && score(a.link) - score(b.link)) || priority(a, b))[0];
  }

  function exclusions(s, d, g, wan, ip) {
    const l = s.links[wan], reasons = [];
    if (!d.allowed.includes(wan)) reasons.push('بیرون از فهرست مجاز دستگاه');
    if (!g.allowed.includes(wan)) reasons.push('بیرون از فهرست مجاز گروه شبکه');
    if (['SINGLE', 'STRICT'].includes(d.mode) && wan !== d.preferred) reasons.push('قید تک‌مسیر');
    if (d.mode === 'PREFERRED' && ![d.preferred, d.backup].includes(wan)) reasons.push('جانشین غیرمجاز');
    if (wan === 'CELLULAR') {
      if (!s.cellAllowed || !d.cell || !g.cell) reasons.push('مجوز هزینهٔ سلولی کامل نیست');
      if (!s.counterOK) reasons.push('شمارندهٔ سلولی نامعتبر');
    }
    if (!l.enabled) reasons.push('مسیر غیرفعال');
    if (!l.carrier) reasons.push('حامل قطع');
    if (!l.gateway) reasons.push('دروازه در دسترس نیست');
    if (!l.ppp) reasons.push('نشست PPP آماده نیست');
    if (l.internet === false) reasons.push('اتصال اینترنت قطع');
    const state = status(l, s.now);
    if (state === 'UNKNOWN') reasons.push('سلامت اینترنت نامعلوم یا نمونه نامعتبر است');
    if (state === 'RECOVERING') reasons.push('در انتظار پایداری مسیر');
    if (l.loss === 100 || l.bad >= 3) reasons.push('اتلاف کامل یا شکست آزمون سلامت');
    if (!l.quota) reasons.push('پایان سهمیهٔ مسیر');
    if (!l.down || !l.up) reasons.push('ظرفیت مسیر صفر است');
    if (!l[ip]) reasons.push('خانوادهٔ IP روی این مسیر فعال نیست');
    return reasons;
  }

  // Select eligible tunnel profiles first. Only PREFERRED explicitly authorizes direct fallback.
  function exitsFor(s, d, g, destination) {
    const hard = required(d, g) || destination === 'private';
    const soft = !directOnly(d, g) && [d.vpn, g.vpn].includes('PREFERRED');
    const pinned = [d.vpn, g.vpn].find(v => !exits.includes(v));
    const grouped = groupRequired(d, g);
    const tunnels = s.tunnels.filter(t => (!pinned || t.id === pinned) &&
      ((pinned && !grouped) || t.group === d.vpnGroup));
    return { hard, soft, tunnels: hard || soft ? tunnels : [] };
  }
  function tunnelErrors(t, wan, link, ip) {
    const errors = [];
    if (!t.allowed.includes(wan)) errors.push('مسیر پایهٔ تونل مجاز نیست');
    if (!link.tunnel) errors.push('دسترسی مسیر به تونل قطع است');
    if (!t.up) errors.push('تونل قطع است');
    if (!t.dns) errors.push('DNS تونل قطع است');
    if (!t[ip]) errors.push('پوشش خانوادهٔ IP در تونل وجود ندارد');
    return errors.map(e => t.id + ' • ' + e);
  }

  function decide(s, input) {
    validate(s);
    const r = request(input);
    const d = s.devices.find(x => x.id === r.device);
    const previous = r.previous;
    const result = {
      decision: 'DENY', wan: null, tunnel: null, policy: d?.mode ?? 'QUARANTINE', dns: 'BLOCKED',
      down: 0, up: 0, fallback: 'ندارد', session: previous ? 'INTERRUPTED' : 'NONE',
      rejected: [], generation: s.generation, applied: false
    };
    const deny = why => ({ ...result, reason: why, rejected: wans.map(wan => ({ wan, reasons: [why] })) });
    if (!d) return deny('هویت ناشناس است. دسترسی تا احراز هویت بسته است.');
    const g = s.groups[d.group];
    if (r.ip === 'v6' && !d.ipv6) return deny('IPv6 برای دستگاه مجاز نیست.');
    if (r.destination === 'admin' || r.destination === 'blocked') return deny('دسترسی به این مقصد ممنوع است.');
    if (r.destination === 'printer') {
      if (!d.local) return deny('دسترسی به چاپگر محلی ممنوع است.');
      return { ...result, decision: 'LOCAL', dns: 'LOCAL', session: 'NONE',
        reason: 'فقط چاپگر محلی مجاز است. هیچ مسیر اینترنتی مصرف نمی‌شود.' };
    }
    if (!d.internet) return deny('دسترسی اینترنت برای دستگاه غیرفعال است.');
    if (conflict(d, g, s.tunnels)) return deny('سیاست تونل گروه و دستگاه در تعارض است.');
    if (r.destination === 'private' && directOnly(d, g)) return deny('مقصد خصوصی به تونل نیاز دارد.');
    if (!s.clockOK) return deny('زمان نامعتبر است. سهمیهٔ جدیدی اعطا نشد.');
    const active = d.start <= d.end ? s.hour >= d.start && s.hour < d.end
      : s.hour >= d.start || s.hour < d.end;
    if (!active) return deny('خارج از بازهٔ زمانی مجاز دستگاه');
    if (!d.daily || !d.monthly) return deny('سهمیهٔ روزانه یا ماهانه تمام شده است.');
    const down = Math.min(d.down, g.down ?? d.down);
    const up = Math.min(d.up, g.up ?? d.up);
    if (!down || !up) return deny('سقف سرعت دستگاه یا گروه صفر است.');

    const { hard, soft, tunnels } = exitsFor(s, d, g, r.destination);
    const paths = [];
    for (const wan of wans) {
      const link = s.links[wan];
      const reasons = exclusions(s, d, g, wan, r.ip);
      if (!reasons.length) {
        const failures = [], choices = [];
        for (const t of tunnels) {
          const errors = tunnelErrors(t, wan, link, r.ip);
          if (errors.length) failures.push(...errors);
          else choices.push({ wan, link, tunnel: t.id, dns: t.id });
        }
        if (!hard && (link.dns || d.dns === 'AUTO')) {
          choices.push({ wan, link, tunnel: null, dns: link.dns ? wan : 'BLOCKED' });
        }
        if (!choices.length) {
          if (!hard) reasons.push('DNS اجباری مسیر قطع است');
          if (hard && !tunnels.length) reasons.push('تونل مجاز یافت نشد');
          reasons.push(...failures);
        } else if (link.util === 100) {
          // A full link can keep its own established traffic but cannot accept a new flow.
          const retained = previous && previous.generation === s.generation && previous.wan === wan &&
            choices.find(o => o.tunnel === previous.tunnel);
          if (retained) paths.push(retained);
          else reasons.push('ظرفیت آزاد برای جریان تازه وجود ندارد');
        } else paths.push(...choices);
      }
      if (reasons.length) result.rejected.push({ wan, reasons });
    }
    if (!paths.length) return { ...result, reason: 'هیچ مسیر سالم و مجازی باقی نمانده است.' };

    // A previous decision is a hint only. Recheck all current constraints before pinning it.
    const sticky = previous && previous.generation === s.generation &&
      paths.find(p => p.wan === previous.wan && p.tunnel === previous.tunnel);
    const first = tunnels.find(t => paths.some(p => p.tunnel === t.id));
    const options = paths.filter(p => p.tunnel === (first?.id ?? null));
    const mode = ['SINGLE', 'STRICT', 'PREFERRED', 'EMERGENCY'].includes(d.mode) ? d.mode :
      r.app === 'game' ? 'GAMING' : r.app === 'download' ? 'DOWNLOAD' : d.mode;
    const ranked = sticky || choose(mode, options, d, r.flow);
    const incumbent = options.find(o => o.wan === r.incumbent);
    const hold = !sticky && incumbent && ranked !== incumbent && ['GAMING', 'LATENCY'].includes(mode) &&
      scores[mode](incumbent.link) <= scores[mode](ranked.link) + 5;
    const selected = hold ? incumbent : ranked;
    const { wan, tunnel, link, dns } = selected;
    const fallback = [];
    if (d.mode === 'PREFERRED' && wan !== d.preferred) fallback.push('جانشین مجاز مسیر اصلی');
    if (soft && !tunnel) fallback.push('خروج مستقیم با مجوز سیاست ترجیحی');
    if (tunnel && tunnel !== tunnels[0]?.id) fallback.push('تونل جایگزین مجاز');
    if (dns === 'BLOCKED') fallback.push('فقط IP، بدون DNS');
    const why = [sticky ? 'نشست سالم و مجاز حفظ شد' : reason[mode]];
    if (hold) why.push('اختلاف امتیاز حداکثر ۵ است. مسیر قبلی ترجیح داده شد');
    if (previous && !sticky) why.push('اتصال تازه لازم است');
    if (r.app === 'unknown') why.push('برنامه نامعلوم است و حدس زده نشد');
    why.push(tunnel ? 'تونل ' + tunnel : 'خروج مستقیم');
    return { ...result, decision: 'ALLOW', wan, tunnel, dns, policy: mode,
      session: sticky ? 'STICKY' : previous ? 'RECONNECT' : 'NEW',
      reason: why.join(' • '), fallback: fallback.join(' • ') || result.fallback,
      down: Math.min(down, link.down), up: Math.min(up, link.up) };
  }

  const api = Object.freeze({ decide, status, advance, propose, observe, validate });
  if (typeof module === 'undefined') globalThis.Policy = api;
  else module.exports = api;
})();
