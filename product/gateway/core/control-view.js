// LAB_ONLY: WP2 device-management + WP6 operational-UX view helpers.
//
// Pure, zero-dependency UMD (browser panel + Node tests), following
// panel-i18n.js / usability-view.js. This module only *describes* state for
// rendering: it performs no I/O, sends nothing, and changes no config.
//
// Honesty rules (same evidence discipline as panel.js Logic):
//   - Missing observation is UNKNOWN/UNAVAILABLE, never offline/zero/healthy.
//   - A disconnected or stale panel never reports healthy/green, even if the
//     last payload said "online"/"healthy".
//   - Configured policy (what the operator declared) is kept separate from
//     runtime verification (what was actually probed), and every effective
//     value carries its source: device | group | device-rule | global-rule |
//     default | runtime | unknown.
//   - Both device shapes in the tree are supported: panel schema-2
//     ({id:number, ipv4, ipv6, group:number|null, hours:[s,e], blocked,
//     downKbit/upKbit/dailyBytes/monthlyBytes, rules[], wan{mode,enabled,
//     order,weights}, unknownDevices}) and gateway/devices.cjs
//     ({id:string, ip, mac, group:string|null, policy, schedule}).
//   - There is no group WAN/VPN rule and no per-guest policy in the backend;
//     those are reported UNAVAILABLE, never invented.
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomeNetControl = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const UNAVAILABLE = 'UNAVAILABLE';
  const UNKNOWN = 'UNKNOWN';
  const STALE_AFTER_MS = 10000; // same threshold as panel.js Logic
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const arr = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
  const has = (o, k) => isObj(o) && o[k] !== undefined && o[k] !== null;

  // --- RTL / FA labels ----------------------------------------------------
  const LRI = '\u2066'; // Left-to-Right Isolate (panel-i18n.js)
  const PDI = '\u2069'; // Pop Directional Isolate
  const isolateLtr = (v) => (v === null || v === undefined ? '' : `${LRI}${String(v)}${PDI}`);
  const faNumber = (n) => (Number.isFinite(n)
    ? new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 }).format(n) : UNKNOWN);

  const LABELS_FA = Object.freeze({
    dir: 'rtl', lang: 'fa',
    device: Object.freeze({
      name: 'نام دستگاه', group: 'گروه', ip: 'نشانی IP', ipv6: 'نشانی IPv6',
      mac: 'نشانی MAC', connection: 'وضعیت اتصال', lastSeen: 'آخرین مشاهده',
      defaultWan: 'خط پیش‌فرض', route: 'مسیر اینترنت', vpn: 'فقط از VPN',
      direct: 'مستقیم (بدون VPN)', speed: 'محدودیت سرعت',
      download: 'دانلود', upload: 'آپلود', quota: 'سهمیهٔ مصرف',
      daily: 'روزانه', monthly: 'ماهانه',
      effectivePolicy: 'سیاست مؤثر', source: 'منبع',
      unknown: 'نامشخص', unavailable: 'در دسترس نیست',
      unlimited: 'بدون محدودیت', online: 'متصل', offline: 'قطع',
      blocked: 'مسدود', guest: 'مهمان', home: 'خانه',
      unknownDevices: 'دستگاه‌های ناشناس', guestPolicy: 'سیاست مهمان',
    }),
    operational: Object.freeze({
      loading: 'در حال بارگذاری…', pending: 'در حال انجام…',
      pendingUnknown: 'نتیجه نامشخص است', error: 'خطا رخ داد',
      unavailable: 'در دسترس نیست', disconnected: 'ارتباط با سرویس قطع است',
      stale: 'داده قدیمی است', ready: 'آماده', lastUpdate: 'آخرین به‌روزرسانی',
      retry: 'تلاش دوباره', refresh: 'تازه‌سازی',
      confirm: 'تأیید می‌کنم', cancel: 'انصراف',
    }),
    source: Object.freeze({
      device: 'دستگاه', group: 'گروه', default: 'پیش‌فرض',
      'device-rule': 'قاعدهٔ دستگاه', 'global-rule': 'قاعدهٔ کلی',
      runtime: 'وضعیت زنده', config: 'تنظیمات', unknown: 'نامشخص',
    }),
    role: Object.freeze({
      admin: 'مدیر', operator: 'اپراتور', viewer: 'بیننده', unknown: 'نقش نامشخص',
    }),
  });
  const sourceFa = (s) => LABELS_FA.source[s] ?? LABELS_FA.source.unknown;

  // Free text (names, server messages) is secret-redacted before display,
  // same rules as usability-view.js / errors-fa.cjs.
  const REDACTED = '[REDACTED]';
  function redactText(value) {
    if (typeof value !== 'string') return '';
    return value
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi, (uri) => {
        const scheme = uri.slice(0, uri.indexOf('://'));
        return /^https?$/i.test(scheme) && !uri.includes('@') && !/[?&](token|key|password|secret)=/i.test(uri)
          ? uri : `${scheme}://${REDACTED}`;
      })
      .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${REDACTED}`)
      .replace(/\b(password|passwd|psk|secret|token|auth_token|api_key|private_key|cookie|session_id|uuid)\s*[:=]\s*[^\s,;]+/gi,
        `$1=${REDACTED}`)
      .slice(0, 512);
  }

  // --- identity fields: honest unknown / invalid --------------------------
  function normalizeMac(mac) {
    if (typeof mac !== 'string') return null;
    const hex = mac.trim().toLowerCase().replace(/[:.-]/g, '');
    return /^[0-9a-f]{12}$/.test(hex) ? hex.match(/../g).join(':') : null;
  }
  const isIpv4 = (v) => typeof v === 'string'
    && /^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(v)
    && v.split('.').every((x) => Number(x) <= 255);
  function isIpv6(v) {
    if (typeof v !== 'string' || !v.includes(':') || /[^0-9a-fA-F:]/.test(v)) return false;
    const halves = v.split('::');
    if (halves.length > 2) return false;
    const groups = halves.flatMap((h) => (h === '' ? [] : h.split(':')));
    if (groups.some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) return false;
    return halves.length === 2 ? groups.length <= 7 : groups.length === 8;
  }
  // state: known | unknown (absent) | invalid (present but malformed).
  // Absent is never rendered as a fabricated value.
  function fieldView(raw, valid, normalize = (x) => x) {
    if (raw === undefined || raw === null || raw === '') {
      return { state: 'unknown', value: null, display: LABELS_FA.device.unknown, displayLtr: null };
    }
    if (!valid(raw)) {
      return { state: 'invalid', value: null, display: 'نامعتبر (INVALID)', displayLtr: null };
    }
    const value = normalize(raw);
    return { state: 'known', value, display: String(value), displayLtr: isolateLtr(value) };
  }
  const nameView = (raw) => {
    const name = typeof raw === 'string' ? redactText(raw.trim()) : '';
    return name
      ? { state: 'known', value: name, display: name }
      : { state: 'unknown', value: null, display: 'دستگاه بی‌نام (UNKNOWN)' };
  };
  const zoneOf = (ipv4) => (typeof ipv4 === 'string' && ipv4.startsWith('10.200.0.') ? 'home'
    : typeof ipv4 === 'string' && ipv4.startsWith('10.200.1.') ? 'guest' : UNKNOWN);

  const findById = (list, id) => arr(list).find((x) => x.id === id)
    ?? arr(list).find((x) => x.id != null && id != null && String(x.id) === String(id)) ?? null;

  function groupView(config, device) {
    const cfg = isObj(config) ? config : {};
    const groupId = isObj(device) ? device.group ?? null : null;
    if (groupId === null) {
      return { state: 'none', id: null, name: null, display: 'بدون گروه', source: 'device', group: null };
    }
    const group = findById(cfg.groups, groupId);
    if (!group) {
      return {
        state: 'missing', id: groupId, name: null, group: null, source: UNKNOWN,
        display: `گروه ناموجود (${UNKNOWN})`,
        detailFa: 'این دستگاه به گروهی وصل است که در تنظیمات نیست؛ سقف/سیاست گروه اعمال نمی‌شود.',
      };
    }
    const name = nameView(group.name);
    return {
      state: 'known', id: group.id, name: name.value, group, source: 'config',
      display: name.display,
    };
  }

  // --- speed limits / quotas ----------------------------------------------
  // 0/null/absent = unlimited (schema-2 + devices.cjs). Effective cap is the
  // tighter of device/group; a group cap is SHARED by members. A malformed
  // value makes the effective cap UNKNOWN, never silently unlimited.
  function formatKbit(kbit) {
    if (!Number.isFinite(kbit)) return UNKNOWN;
    return kbit >= 1000 ? `${faNumber(kbit / 1000)} مگابیت/ثانیه` : `${faNumber(kbit)} کیلوبیت/ثانیه`;
  }
  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return UNKNOWN;
    const units = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت', 'ترابایت'];
    let n = bytes; let i = 0;
    while (n >= 1000 && i < units.length - 1) { n /= 1000; i += 1; }
    return `${faNumber(n)} ${units[i]}`;
  }
  const capValue = (raw) => {
    if (raw === undefined || raw === null || raw === 0) return { kind: 'unlimited', value: null };
    if (Number.isInteger(raw) && raw > 0) return { kind: 'cap', value: raw };
    return { kind: 'invalid', value: null };
  };
  function limitView(device, group, field, format) {
    const d = capValue(isObj(device) ? device[field] : undefined);
    const g = capValue(isObj(group) ? group[field] : undefined);
    const base = {
      field, deviceValue: d.value, groupValue: g.value,
      deviceState: d.kind, groupState: g.kind,
    };
    if (d.kind === 'invalid' || g.kind === 'invalid') {
      return {
        ...base, state: 'invalid', value: null, unlimited: false, shared: false,
        source: UNKNOWN, sourceFa: sourceFa(UNKNOWN),
        labelFa: `${LABELS_FA.device.unknown} (${UNKNOWN})`,
        detailFa: 'مقدار سقف در تنظیمات معتبر نیست؛ بدون محدودیت فرض نمی‌شود.',
      };
    }
    let value = null; let source = 'default';
    if (d.value !== null && g.value !== null) {
      value = Math.min(d.value, g.value);
      source = d.value <= g.value ? 'device' : 'group';
    } else if (d.value !== null) { value = d.value; source = 'device'; }
    else if (g.value !== null) { value = g.value; source = 'group'; }
    const shared = source === 'group';
    return {
      ...base, state: value === null ? 'unlimited' : 'capped', value,
      unlimited: value === null, shared, source, sourceFa: sourceFa(source),
      alsoGroup: d.value !== null && g.value !== null && d.value === g.value,
      labelFa: value === null
        ? LABELS_FA.device.unlimited
        : `${format(value)} (${shared ? 'سقف مشترک گروه' : `منبع: ${sourceFa(source)}`})`,
    };
  }
  // usage entry: status.usage.today/thisMonth['d<id>'|'g<id>'] = [up, down].
  // Missing entry is UNAVAILABLE, never zero (usability-view.js rule).
  function usageEntry(usage, period, key) {
    const v = isObj(usage) && isObj(usage[period]) ? usage[period][key] : undefined;
    if (!Array.isArray(v) || v.length < 2
      || !v.slice(0, 2).every((n) => Number.isFinite(n) && n >= 0)) return null;
    return { upBytes: v[0], downBytes: v[1], totalBytes: v[0] + v[1] };
  }
  function quotaView(limit, used) {
    if (limit.state === 'invalid') {
      return { ...limit, usedBytes: used?.totalBytes ?? null, percent: null, remainingBytes: null };
    }
    if (!used) {
      return {
        ...limit, state: UNAVAILABLE, usedBytes: null, percent: null, remainingBytes: null,
        detailFa: 'دادهٔ مصرف در دسترس نیست؛ مصرف صفر فرض نمی‌شود.',
      };
    }
    if (limit.unlimited) {
      return {
        ...limit, state: 'unlimited', usedBytes: used.totalBytes, percent: null,
        remainingBytes: null, labelFa: `${formatBytes(used.totalBytes)} از ${LABELS_FA.device.unlimited}`,
      };
    }
    const percent = Math.round((used.totalBytes / limit.value) * 1000) / 10;
    const state = used.totalBytes >= limit.value ? 'exceeded' : percent >= 80 ? 'warning' : 'ok';
    return {
      ...limit, state, usedBytes: used.totalBytes, percent,
      remainingBytes: Math.max(0, limit.value - used.totalBytes),
      labelFa: `${formatBytes(used.totalBytes)} از ${formatBytes(limit.value)} (${faNumber(percent)}٪)`,
    };
  }

  // --- freshness / last update / health (WP6 core honesty) -----------------
  const toMs = (v) => {
    if (Number.isFinite(v)) return v;
    if (v instanceof Date && Number.isFinite(v.getTime())) return v.getTime();
    if (typeof v === 'string' && Number.isFinite(Date.parse(v))) return Date.parse(v);
    return null;
  };
  const isDisconnected = (rt) => isObj(rt)
    && (rt.disconnected === true || rt.backendDown === true || rt.connected === false);
  const isStaleRuntime = (rt) => isObj(rt) && (rt.fresh === false || rt.stale === true);

  function relativeFa(ageMs) {
    const s = Math.floor(ageMs / 1000);
    if (s < 5) return 'همین حالا';
    if (s < 60) return `${faNumber(s)} ثانیه پیش`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${faNumber(m)} دقیقه پیش`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${faNumber(h)} ساعت پیش`;
    return `${faNumber(Math.floor(h / 24))} روز پیش`;
  }
  function lastUpdateView(input, now = Date.now()) {
    const src = isObj(input) ? input : { at: input };
    const at = toMs(src.at ?? src.lastOkAt ?? src.updatedAt ?? src.lastUpdateAt);
    const nowMs = toMs(now) ?? Date.now();
    const disconnected = isDisconnected(src);
    const staleAfterMs = Number.isFinite(src.staleAfterMs) && src.staleAfterMs > 0
      ? src.staleAfterMs : STALE_AFTER_MS;
    if (at === null) {
      return {
        known: false, at: null, ageMs: null, stale: true, disconnected,
        state: disconnected ? 'disconnected' : UNKNOWN,
        labelFa: `${LABELS_FA.operational.lastUpdate}: ${LABELS_FA.device.unknown}`,
        detailFa: disconnected
          ? 'ارتباط با سرویس قطع است و دادهٔ تازه‌ای نیست.'
          : 'هنوز دادهٔ موفقی از سرویس خوانده نشده است.',
      };
    }
    const clockSkew = at > nowMs;
    const ageMs = Math.max(0, nowMs - at);
    const stale = disconnected || ageMs > staleAfterMs;
    let jalali = null;
    try {
      jalali = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(new Date(at));
    } catch { jalali = null; }
    return {
      known: true, at, iso: new Date(at).toISOString(), jalali, ageMs, stale,
      disconnected, clockSkew,
      state: disconnected ? 'disconnected' : stale ? 'stale' : 'fresh',
      labelFa: `${LABELS_FA.operational.lastUpdate}: ${relativeFa(ageMs)}${stale ? ' (قدیمی)' : ''}`,
      detailFa: disconnected
        ? 'ارتباط با سرویس قطع است؛ دادهٔ زیر قدیمی است و سبز نیست.'
        : stale ? 'داده قدیمی است (STALE)؛ وضعیت فعلی تأیید نشده است.'
          : clockSkew ? 'ساعت دستگاه جلوتر از ساعت پنل است؛ سن داده صفر فرض شد.'
            : 'داده تازه است.',
    };
  }
  // Healthy/green ONLY for a fresh, connected, positively-reported state.
  function healthView(input = {}) {
    const src = isObj(input) ? input : {};
    const last = lastUpdateView(src, src.now);
    const claimed = src.healthy === true
      || ['HEALTHY', 'OK', 'VERIFIED', 'ONLINE'].includes(String(src.state ?? '').toUpperCase());
    const failed = src.healthy === false
      || ['DOWN', 'FAILED', 'UNHEALTHY', 'OFFLINE'].includes(String(src.state ?? '').toUpperCase());
    if (last.disconnected) {
      return {
        state: UNAVAILABLE, healthy: false, green: false, lastUpdate: last,
        labelFa: 'ارتباط قطع است؛ سلامت تأیید نمی‌شود (UNAVAILABLE)',
      };
    }
    if (!last.known) {
      return {
        state: UNKNOWN, healthy: false, green: false, lastUpdate: last,
        labelFa: 'سلامت نامشخص است (UNKNOWN)؛ دادهٔ موفقی از سرویس نیست',
      };
    }
    if (last.stale || isStaleRuntime(src)) {
      return {
        state: 'UNVERIFIED', healthy: false, green: false, lastUpdate: last,
        labelFa: 'داده قدیمی است؛ سلامت فعلی تأیید نشده (UNVERIFIED)',
      };
    }
    if (failed) return { state: 'FAILED', healthy: false, green: false, lastUpdate: last, labelFa: 'ناسالم/قطع است (FAILED)' };
    if (claimed) return { state: 'VERIFIED', healthy: true, green: true, lastUpdate: last, labelFa: 'سالم و با دادهٔ تازه تأیید شده (VERIFIED)' };
    return { state: UNKNOWN, healthy: false, green: false, lastUpdate: last, labelFa: 'سلامت نامشخص است (UNKNOWN)' };
  }

  // --- default WAN + per-device route (VPN vs direct) ----------------------
  const WAN_NAMES_FA = ['5G (D5H)', 'فیبر', 'DSL']; // panel.js WAN labels
  function wanName(id, runtime, config) {
    const names = isObj(runtime?.wanNames) ? runtime.wanNames : {};
    if (typeof names[id] === 'string' && names[id]) return redactText(names[id]);
    const listed = arr(config?.wan?.wans).find((w) => String(w.id) === String(id));
    if (listed && typeof listed.name === 'string' && listed.name) return redactText(listed.name);
    if (Number.isInteger(id) && WAN_NAMES_FA[id - 1]) return WAN_NAMES_FA[id - 1];
    return `WAN ${id}`;
  }
  const WAN_MODE_FA = {
    failover: 'به ترتیب اولویت', weighted: 'تقسیم بین خط‌ها',
    latency: 'کمترین تأخیر', strict: 'فقط خط اول',
  };
  function defaultWanView(config, runtime = {}) {
    const cfg = isObj(config) ? config : {};
    const rt = isObj(runtime) ? runtime : {};
    const wan = isObj(cfg.wan) ? cfg.wan : null;
    const explicitDefault = wan?.defaultWan ?? wan?.default ?? wan?.defaultId ?? cfg.defaultWan ?? null;
    if (!wan && explicitDefault === null) {
      return {
        state: UNAVAILABLE, mode: null, modeFa: LABELS_FA.device.unknown,
        configuredWan: null, currentWan: null, currentState: UNKNOWN,
        enabledWans: [], order: [], source: UNKNOWN, healthy: false, green: false,
        labelFa: `${LABELS_FA.device.defaultWan}: ${LABELS_FA.device.unavailable} (${UNAVAILABLE})`,
        detailFa: 'تنظیمات خط‌ها از سرور نیامده است؛ خط پیش‌فرض حدس زده نمی‌شود.',
      };
    }
    const listed = arr(wan?.wans);
    let order = Array.isArray(wan?.order) && wan.order.length ? wan.order.slice()
      : listed.length ? listed.map((w) => w.id)
        : Array.isArray(wan?.enabled) ? wan.enabled.map((_, i) => i + 1) : [];
    if (explicitDefault !== null && !order.includes(explicitDefault)) order = [explicitDefault, ...order];
    const enabledWans = order.filter((id) => {
      const item = listed.find((w) => String(w.id) === String(id));
      if (item) return item.enabled !== false;
      if (Array.isArray(wan?.enabled) && Number.isInteger(id)) return wan.enabled[id - 1] !== false;
      return true;
    });
    const mode = typeof wan?.mode === 'string' ? wan.mode : null;
    const configuredWan = explicitDefault ?? enabledWans[0] ?? null;
    const alive = Array.isArray(rt.aliveWans) ? rt.aliveWans
      : Array.isArray(rt.selected) ? rt.selected : null;
    const selected = rt.currentWan ?? rt.uplink
      ?? (Array.isArray(rt.selected) && rt.selected.length === 1 ? rt.selected[0] : null);
    const downgraded = isDisconnected(rt) || isStaleRuntime(rt);
    let currentWan = null; let currentState = UNKNOWN;
    if (!enabledWans.length) currentState = 'no-enabled-wan';
    else if (downgraded) currentState = UNKNOWN; // stale payload proves nothing now
    else if (selected !== null && selected !== undefined) {
      currentWan = selected; currentState = 'verified';
    } else if (alive) {
      if (mode === 'strict') {
        currentWan = alive.includes(enabledWans[0]) ? enabledWans[0] : null;
        currentState = currentWan === null ? 'no-wan' : 'verified';
      } else if (mode === 'weighted' || mode === 'latency') {
        currentState = UNKNOWN; // several lines may carry traffic; not guessed
      } else {
        currentWan = enabledWans.find((id) => alive.includes(id)) ?? null;
        currentState = currentWan === null ? 'no-wan' : 'verified';
      }
    }
    const labelFa = configuredWan === null
      ? `${LABELS_FA.device.defaultWan}: هیچ خط فعالی نیست`
      : `${LABELS_FA.device.defaultWan}: ${wanName(configuredWan, rt, cfg)}`
        + (currentState === 'verified' && currentWan !== null
          ? ` · خط فعلی: ${wanName(currentWan, rt, cfg)}`
          : currentState === 'no-wan' ? ' · هیچ خط سالمی نیست'
            : ' · خط فعلی نامشخص است (UNKNOWN)');
    return {
      state: configuredWan === null ? 'no-enabled-wan' : 'known',
      mode, modeFa: WAN_MODE_FA[mode] ?? LABELS_FA.device.unknown,
      configuredWan, configuredWanName: configuredWan === null ? null : wanName(configuredWan, rt, cfg),
      currentWan, currentWanName: currentWan === null ? null : wanName(currentWan, rt, cfg),
      currentState, enabledWans, order,
      weights: Array.isArray(wan?.weights) ? wan.weights.slice() : null,
      aliveWans: alive ? alive.slice() : null,
      source: explicitDefault !== null ? 'config' : 'default',
      healthy: currentState === 'verified', green: currentState === 'verified',
      labelFa,
      detailFa: downgraded
        ? 'ارتباط قطع/داده قدیمی است؛ خط فعلی تأیید نمی‌شود.'
        : alive === null && selected == null
          ? 'سلامت زندهٔ خط‌ها در دسترس نیست؛ فقط خط پیکربندی‌شده نشان داده می‌شود.'
          : null,
    };
  }

  // hn_render.ordered_rules: device-specific first, then port, then protocol.
  const orderedRules = (rules) => arr(rules).slice().sort((a, b) =>
    ((a.device == null) - (b.device == null))
    || ((a.port == null) - (b.port == null))
    || ((a.protocol == null) - (b.protocol == null)));

  function routeView(config, device, runtime = {}, defaultWan = null) {
    const cfg = isObj(config) ? config : {};
    const rt = isObj(runtime) ? runtime : {};
    const dw = defaultWan ?? defaultWanView(cfg, rt);
    const rules = orderedRules(cfg.rules);
    const whole = rules.find((r) => (String(r.device) === String(device?.id) || r.device == null)
      && r.port == null && r.protocol == null) ?? null;
    const serviceRules = rules.filter((r) => (String(r.device) === String(device?.id) || r.device == null)
      && (r.port != null || r.protocol != null))
      .map((r) => ({
        action: r.action ?? null, wan: r.wan ?? null,
        tunnels: Array.isArray(r.tunnels) ? r.tunnels.slice() : [],
        protocol: r.protocol ?? null, port: r.port ?? null,
        scope: r.device == null ? 'all-devices' : 'device',
      }));
    // Generic devices.cjs-style direct fields, only when no schema-2 rule.
    let action = whole?.action ?? null;
    let wan = whole?.wan ?? null;
    let tunnels = Array.isArray(whole?.tunnels) ? whole.tunnels.slice() : [];
    let source = whole ? (whole.device == null ? 'global-rule' : 'device-rule') : 'default';
    if (!whole && isObj(device)) {
      const mode = device.routeMode ?? device.route ?? null;
      if (mode === 'vpn' || device.vpn === true) {
        action = 'vpn';
        tunnels = Array.isArray(device.tunnels) ? device.tunnels.slice()
          : device.tunnelId != null ? [device.tunnelId] : device.tunnel != null ? [device.tunnel] : [];
        source = 'device';
      } else if (mode === 'direct' || mode === 'forced' || mode === 'preferred'
        || device.defaultWan != null || device.wan != null) {
        action = mode === 'preferred' ? 'preferred' : 'forced';
        wan = device.defaultWan ?? device.wan ?? null;
        source = 'device';
      }
    }
    if (!['vpn', 'forced', 'preferred'].includes(action)) {
      action = 'default'; wan = dw.configuredWan; tunnels = []; source = 'default';
    }
    const mode = action === 'vpn' ? 'vpn' : 'direct';
    const downgraded = isDisconnected(rt) || isStaleRuntime(rt);
    const alive = Array.isArray(rt.aliveWans) ? rt.aliveWans
      : Array.isArray(rt.selected) ? rt.selected : null;
    const up = Array.isArray(rt.upTunnels) ? rt.upTunnels : null;
    let state = UNKNOWN; let liveTunnel = null; let detailFa = null;
    if (downgraded) {
      detailFa = 'ارتباط قطع/داده قدیمی است؛ مسیر فعلی تأیید نمی‌شود.';
    } else if (action === 'vpn') {
      liveTunnel = up ? tunnels.find((t) => up.includes(t)) ?? null : null;
      state = !up ? UNKNOWN : liveTunnel !== null ? 'verified' : 'fail-closed';
      detailFa = !up ? 'وضعیت تونل‌ها در دسترس نیست؛ مسیر واقعی نامشخص است.'
        : liveTunnel !== null ? `ترافیک از تونل ${liveTunnel} می‌رود.`
          : 'تونل قطع است و ترافیک عمداً بسته می‌شود (Fail-Closed) تا نشت نکند.';
    } else if (action === 'default') {
      state = dw.currentState === 'verified' ? 'verified'
        : dw.currentState === 'no-wan' || dw.currentState === 'no-enabled-wan' ? 'no-wan' : UNKNOWN;
      wan = dw.currentWan ?? dw.configuredWan;
      detailFa = state === 'no-wan' ? 'هیچ خط سالمی نیست؛ اینترنت قطع است.'
        : state === UNKNOWN ? 'خط فعلی نامشخص است (UNKNOWN).' : null;
    } else if (!alive) {
      detailFa = 'سلامت زندهٔ خط‌ها در دسترس نیست؛ مسیر فعلی تأیید نشده است.';
    } else if (alive.includes(wan)) {
      state = 'verified';
    } else if (action === 'forced') {
      state = 'wan-down';
      detailFa = `قاعده «فقط از خط ${wanName(wan, rt, cfg)}» است و آن خط قطع است؛ ترافیک بسته می‌شود.`;
    } else {
      state = alive.length ? 'fallback' : 'no-wan';
      detailFa = alive.length
        ? `خط ترجیحی قطع است؛ خط سالم دیگری استفاده می‌شود.`
        : 'هیچ خط سالمی نیست؛ اینترنت قطع است.';
    }
    const labelFa = action === 'vpn'
      ? `${LABELS_FA.device.vpn}${tunnels.length ? ` (${tunnels.map((t) => `تونل ${t}`).join('، ')})` : ''}`
      : action === 'forced' ? `فقط از خط ${wanName(wan, rt, cfg)} (مستقیم)`
        : action === 'preferred' ? `ترجیحاً از خط ${wanName(wan, rt, cfg)} (مستقیم)`
          : `${LABELS_FA.device.defaultWan}: ${wan === null ? LABELS_FA.device.unknown : wanName(wan, rt, cfg)} (مستقیم)`;
    return {
      mode, action, direct: mode === 'direct', vpn: mode === 'vpn',
      wan: action === 'vpn' ? null : wan,
      wanName: action === 'vpn' || wan === null ? null : wanName(wan, rt, cfg),
      tunnels, liveTunnel, failClosed: action === 'vpn',
      source, sourceFa: sourceFa(source), state,
      verified: state === 'verified', healthy: state === 'verified',
      green: state === 'verified', labelFa, detailFa, serviceRules,
      groupRoute: UNAVAILABLE, // no group rule in the backend
    };
  }

  // --- connection (observed, never configured) ------------------------------
  function observedFor(device, runtime) {
    const rt = isObj(runtime) ? runtime : {};
    if (isObj(rt.observedById) && device?.id != null && isObj(rt.observedById[device.id])) {
      return rt.observedById[device.id];
    }
    const lists = [rt.observed, rt.connections, rt.observedDevices].filter(Array.isArray);
    const mac = normalizeMac(device?.mac);
    const ip = device?.ipv4 ?? device?.ip ?? null;
    for (const list of lists) {
      const hit = list.filter(isObj).find((o) => (o.id != null && String(o.id) === String(device?.id))
        || (mac && normalizeMac(o.mac) === mac)
        || (ip && (o.ip === ip || o.ipv4 === ip)));
      if (hit) return hit;
    }
    if (isObj(device?.observed)) return device.observed;
    if (isObj(device?.connection)) return device.connection;
    if (isObj(device) && (typeof device.online === 'boolean' || device.lastSeen != null)) {
      return { online: device.online ?? null, lastSeen: device.lastSeen ?? null };
    }
    return null;
  }
  function connectionView(device, runtime = {}) {
    const rt = isObj(runtime) ? runtime : {};
    const obs = observedFor(device, rt);
    const downgraded = isDisconnected(rt) || isStaleRuntime(rt);
    if (!obs) {
      return {
        state: UNKNOWN, online: null, verified: false, healthy: false, green: false,
        source: UNAVAILABLE, lastSeen: null, lastSeenFa: LABELS_FA.device.unknown,
        interface: null, interfaceFa: LABELS_FA.device.unknown,
        labelFa: `${LABELS_FA.device.connection}: ${LABELS_FA.device.unknown} (${UNKNOWN})`,
        detailFa: 'مشاهدهٔ زنده‌ای برای این دستگاه نیست؛ قطع فرض نمی‌شود.',
      };
    }
    const online = typeof obs.online === 'boolean' ? obs.online
      : typeof obs.connected === 'boolean' ? obs.connected : null;
    const lastSeenMs = toMs(obs.lastSeen ?? obs.lastSeenAt);
    const iface = typeof (obs.interface ?? obs.connectionType ?? obs.type) === 'string'
      ? redactText(obs.interface ?? obs.connectionType ?? obs.type) : null;
    const base = {
      source: 'runtime', lastSeen: lastSeenMs === null ? null : new Date(lastSeenMs).toISOString(),
      lastSeenFa: lastSeenMs === null ? LABELS_FA.device.unknown
        : lastUpdateView({ at: lastSeenMs }, rt.now).labelFa.replace(`${LABELS_FA.operational.lastUpdate}: `, ''),
      interface: iface, interfaceFa: iface ?? LABELS_FA.device.unknown,
    };
    if (online === null) {
      return {
        ...base, state: UNKNOWN, online: null, verified: false, healthy: false, green: false,
        labelFa: `${LABELS_FA.device.connection}: ${LABELS_FA.device.unknown} (${UNKNOWN})`,
        detailFa: 'مشاهده هست ولی وصل/قطع بودن در آن مشخص نیست.',
      };
    }
    if (online && downgraded) {
      return {
        ...base, state: UNKNOWN, online: null, lastKnownOnline: true,
        verified: false, healthy: false, green: false,
        labelFa: `${LABELS_FA.device.connection}: ${LABELS_FA.device.unknown} (${UNKNOWN})`,
        detailFa: 'آخرین داده «متصل» بود ولی ارتباط پنل قطع/داده قدیمی است؛ اتصال فعلی تأیید نمی‌شود و سبز نیست.',
      };
    }
    return {
      ...base, state: online ? 'online' : 'offline', online,
      verified: true, healthy: online, green: online,
      labelFa: `${LABELS_FA.device.connection}: ${online ? LABELS_FA.device.online : LABELS_FA.device.offline}`,
      detailFa: null,
    };
  }

  // --- effective policy + source -------------------------------------------
  const POLICY_RANK = { default: 0, allow: 1, restricted: 2, block: 3 };
  const POLICY_FA = {
    default: 'پیش‌فرض', allow: 'مجاز', restricted: 'محدود', block: 'مسدود',
  };
  function scheduleView(device, group, runtime) {
    const pick = (o) => (isObj(o) ? o.schedule ?? o.hours ?? null : null);
    const d = pick(device); const g = pick(group);
    const value = d ?? g ?? null;
    const source = d !== null ? 'device' : g !== null ? 'group' : 'default';
    let now = null;
    const hour = Number.isInteger(runtime?.hour) ? runtime.hour : null;
    if (Array.isArray(value) && value.length === 2 && hour !== null
      && value.every(Number.isInteger)) {
      const [s, e] = value;
      now = s < e ? hour >= s && hour < e : hour >= s || hour < e; // hn_config.in_hours
    }
    return {
      value: Array.isArray(value) ? value.slice() : value, source, sourceFa: sourceFa(source),
      now, // true | false | null (UNKNOWN)
      labelFa: value === null ? 'بدون محدودیت ساعت'
        : Array.isArray(value) && value.length === 2 && value.every(Number.isInteger)
          ? `ساعت مجاز ${faNumber(value[0])} تا ${faNumber(value[1])} (منبع: ${sourceFa(source)})`
          : `برنامهٔ زمانی (منبع: ${sourceFa(source)})`,
    };
  }
  function effectivePolicyView({ device, group, groupState, route, limits, quotas, runtime }) {
    const conflicts = [];
    for (const [field, limit] of Object.entries(limits)) {
      if (limit.deviceValue !== null && limit.groupValue !== null
        && limit.deviceValue > limit.groupValue) {
        conflicts.push({
          code: 'DEVICE_EXCEEDS_GROUP_CAP', field,
          detailFa: `سقف دستگاه از سقف مشترک گروه بیشتر است؛ سقف گروه اعمال می‌شود (${field}).`,
        });
      }
      if (limit.state === 'invalid') {
        conflicts.push({ code: 'INVALID_LIMIT', field, detailFa: `مقدار ${field} معتبر نیست و مؤثر آن نامشخص است.` });
      }
    }
    if (groupState === 'missing') {
      conflicts.push({ code: 'UNKNOWN_GROUP', detailFa: 'گروه دستگاه در تنظیمات نیست؛ سیاست گروه اعمال نمی‌شود.' });
    }
    const dPol = POLICY_RANK[device?.policy] !== undefined ? device.policy : 'default';
    const gPol = POLICY_RANK[group?.policy] !== undefined ? group.policy : 'default';
    const policy = POLICY_RANK[dPol] >= POLICY_RANK[gPol] ? dPol : gPol;
    const policySource = policy === dPol && dPol !== 'default' ? 'device'
      : policy === gPol && gPol !== 'default' ? 'group' : 'default';
    if (dPol !== 'default' && gPol !== 'default' && dPol !== gPol) {
      conflicts.push({
        code: 'POLICY_CONFLICT',
        detailFa: `سیاست دستگاه (${POLICY_FA[dPol]}) و گروه (${POLICY_FA[gPol]}) فرق دارد؛ محدودتر اعمال می‌شود.`,
      });
    }
    const blocked = device?.blocked === true || group?.blocked === true || policy === 'block';
    const blockedSource = device?.blocked === true ? 'device'
      : group?.blocked === true ? 'group' : policy === 'block' ? policySource : 'default';
    if (device?.blocked === false && group?.blocked === true) {
      conflicts.push({ code: 'BLOCK_CONFLICT', detailFa: 'دستگاه باز است ولی گروه آن را مسدود کرده؛ مسدودی گروه اعمال می‌شود.' });
    }
    const schedule = scheduleView(device, group, runtime);
    const quotaExceeded = Object.values(quotas).some((q) => q.state === 'exceeded');
    const quotaUnknown = Object.values(quotas).some((q) => q.state === UNAVAILABLE);
    let activeState; let summaryFa;
    if (blocked) {
      activeState = 'blocked';
      summaryFa = `دسترسی کاملاً بسته است (منبع: ${sourceFa(blockedSource)}).`;
    } else if (schedule.now === false) {
      activeState = 'outside-hours';
      summaryFa = 'خارج از ساعت مجاز است؛ ترافیک بسته می‌شود.';
    } else if (quotaExceeded) {
      activeState = 'quota-exceeded';
      summaryFa = 'سهمیه تمام شده است؛ ترافیک بسته می‌شود.';
    } else if (route.state === 'fail-closed') {
      activeState = 'vpn-down-fail-closed';
      summaryFa = 'تونل VPN قطع است و ترافیک عمداً بسته می‌شود (Fail-Closed).';
    } else if (route.state === 'wan-down' || route.state === 'no-wan') {
      activeState = route.state;
      summaryFa = route.detailFa ?? 'خط سالم نیست؛ اینترنت قطع است.';
    } else if (route.state === UNKNOWN) {
      activeState = UNKNOWN;
      summaryFa = `مسیر پیکربندی‌شده: ${route.labelFa}؛ وضعیت فعلی نامشخص است (UNKNOWN).`;
    } else {
      activeState = route.mode === 'vpn' ? 'vpn' : route.action === 'default' ? 'default-wan' : 'direct-wan';
      summaryFa = `${route.labelFa} (منبع: ${route.sourceFa}).`;
    }
    return {
      policy, policyFa: POLICY_FA[policy], policySource, policySourceFa: sourceFa(policySource),
      blocked, blockedSource, blockedSourceFa: sourceFa(blockedSource),
      schedule, route, limits, quotas, conflicts,
      quotaExceeded, quotaUnknown,
      scheduleUnknown: schedule.now === null && schedule.value !== null
        && !(Array.isArray(schedule.value) && schedule.value[0] === 0 && schedule.value[1] === 24),
      activeState, summaryFa,
      sources: {
        policy: policySource, blocked: blockedSource, schedule: schedule.source,
        route: route.source,
        downKbit: limits.downKbit.source, upKbit: limits.upKbit.source,
        dailyBytes: quotas.daily.source, monthlyBytes: quotas.monthly.source,
      },
    };
  }

  // --- unknown / guest policy ----------------------------------------------
  function unknownGuestPolicyView(config) {
    const cfg = isObj(config) ? config : {};
    const value = cfg.unknownDevices === 'allow' || cfg.unknownDevices === 'block'
      ? cfg.unknownDevices : UNKNOWN;
    const devices = arr(cfg.devices);
    const guestCount = devices.filter((d) => zoneOf(d.ipv4 ?? d.ip) === 'guest').length;
    const homeCount = devices.filter((d) => zoneOf(d.ipv4 ?? d.ip) === 'home').length;
    return {
      unknownDevices: value,
      unknownLabelFa: value === 'block' ? 'دستگاه ناشناس مسدود است'
        : value === 'allow' ? 'دستگاه ناشناس اینترنت دارد' : `سیاست دستگاه ناشناس نامشخص است (${UNKNOWN})`,
      unknownReasonFa: value === 'block'
        ? 'دستگاه ناشناس (ثبت‌نشده) اینترنت ندارد.'
        : value === 'allow'
          ? 'دستگاه ناشناس اینترنت دارد، ولی سهمیه/مسیر اختصاصی ندارد.'
          : 'سیاست دستگاه ناشناس از سرور نیامده است (UNKNOWN)؛ مجاز فرض نمی‌شود.',
      source: value === UNKNOWN ? UNKNOWN : 'config',
      guestZone: '10.200.1.0/24', homeZone: '10.200.0.0/24',
      guestPolicy: UNAVAILABLE,
      guestLabelFa: `سیاست اختصاصی مهمان در دسترس نیست (${UNAVAILABLE})`,
      guestReasonFa: 'مهمان فقط یک شبکهٔ جداگانه است؛ سهمیه، سرعت یا مسیر اختصاصی مهمان در بک‌اند وجود ندارد (UNAVAILABLE). دستگاه مهمانِ ثبت‌شده مثل بقیهٔ دستگاه‌ها مدیریت می‌شود و ثبت‌نشده تابع سیاست «دستگاه‌های ناشناس» است.',
      registeredGuestDevices: guestCount, registeredHomeDevices: homeCount,
      registeredUnknownZoneDevices: devices.length - guestCount - homeCount,
    };
  }

  // --- RBAC visibility (admin / operator / viewer) --------------------------
  // Mirrors gateway/rbac.cjs: viewer = reads only; operator = reads +
  // quota:write + backup:create; admin = all, sensitive still needs
  // confirmation/step-up. Unknown role fails closed (nothing visible).
  const ROLES = Object.freeze(['admin', 'operator', 'viewer']);
  const CONTROLS = Object.freeze([
    ['view-devices', 'مشاهدهٔ دستگاه‌ها', 'config:read', false],
    ['edit-device', 'ویرایش دستگاه', 'config:write', true],
    ['delete-device', 'حذف دستگاه', 'config:write', true],
    ['edit-group', 'ویرایش گروه', 'config:write', true],
    ['edit-route', 'ویرایش مسیر/خط پیش‌فرض', 'wan:write', true],
    ['edit-vpn', 'ویرایش VPN', 'vpn:write', true],
    ['edit-quota', 'ویرایش سهمیه', 'quota:write', false],
    ['create-backup', 'ساخت پشتیبان', 'backup:create', false],
    ['restore-backup', 'بازگردانی پشتیبان', 'backup:restore', true],
    ['manage-users', 'مدیریت کاربران', 'users:manage', true],
    ['system-reboot', 'راه‌اندازی دوبارهٔ سیستم', 'system:reboot', true],
    ['system-update', 'به‌روزرسانی سیستم', 'system:update', true],
  ].map(([id, labelFa, permission, sensitive]) => Object.freeze({ id, labelFa, permission, sensitive })));
  const READ_PERMISSIONS = Object.freeze(['config:read', 'wan:read', 'vpn:read', 'quota:read', 'monitoring:read', 'backup:read', 'audit:read', 'session:self']);
  const ROLE_PERMISSIONS = Object.freeze({
    admin: Object.freeze([...READ_PERMISSIONS, 'config:write', 'wifi:write', 'cellular:write', 'wan:write', 'vpn:write', 'quota:write', 'backup:create', 'backup:restore', 'users:manage', 'system:reboot', 'system:update']),
    operator: Object.freeze([...READ_PERMISSIONS, 'quota:write', 'backup:create']),
    viewer: READ_PERMISSIONS,
  });
  const isValidRole = (role) => ROLES.includes(role);
  function roleView(role) {
    return {
      role: isValidRole(role) ? role : UNKNOWN, known: isValidRole(role),
      labelFa: LABELS_FA.role[role] ?? LABELS_FA.role.unknown,
      readOnly: role === 'viewer', canWrite: role === 'admin' || role === 'operator',
      permissions: isValidRole(role) ? ROLE_PERMISSIONS[role].slice() : [],
      detailFa: role === 'viewer' ? 'نقش بیننده فقط مشاهده می‌کند؛ کنترل‌های ویرایش نمایش داده نمی‌شوند.'
        : role === 'admin' ? 'مدیر همهٔ کنترل‌ها را می‌بیند؛ کارهای حساس تأیید جداگانه می‌خواهند.'
          : role === 'operator' ? 'اپراتور مشاهده، سهمیه و ساخت پشتیبان را دارد؛ بقیهٔ ویرایش‌ها مدیر می‌خواهد.'
            : 'نقش از سرور نیامده/معتبر نیست؛ برای امنیت هیچ کنترلی نمایش داده نمی‌شود.',
    };
  }
  function canPerform(role, controlId, options = {}) {
    const control = CONTROLS.find((c) => c.id === controlId)
      ?? CONTROLS.find((c) => c.permission === controlId) ?? null;
    if (!isValidRole(role)) {
      return { allowed: false, visible: false, reason: 'UNKNOWN_ROLE', reasonFa: 'نقش نامشخص است؛ دسترسی داده نمی‌شود.', control };
    }
    if (!control) {
      return { allowed: false, visible: false, reason: 'UNKNOWN_CONTROL', reasonFa: 'کنترل شناخته‌شده نیست؛ دسترسی داده نمی‌شود.', control: null };
    }
    const permitted = ROLE_PERMISSIONS[role].includes(control.permission);
    if (!permitted) {
      return {
        allowed: false, visible: false, control,
        reason: control.sensitive ? 'SENSITIVE_ADMIN_ONLY' : 'ROLE_LACKS_PERMISSION',
        reasonFa: role === 'viewer'
          ? 'بیننده فقط مشاهده می‌کند؛ این کنترل نمایش داده نمی‌شود.'
          : 'این کار دسترسی مدیر می‌خواهد.',
      };
    }
    const requiresStepUp = control.sensitive;
    const allowed = !requiresStepUp || options?.stepUpVerified === true
      || options?.confirmed === true;
    return {
      allowed, visible: true, control, requiresStepUp,
      requiresConfirmation: control.sensitive,
      reason: allowed ? 'OK' : 'CONFIRMATION_REQUIRED',
      reasonFa: allowed ? null : 'کار حساس است و پیش از انجام تأیید جداگانه می‌خواهد.',
    };
  }
  function controlVisibility(role, controlIds = null) {
    const wanted = Array.isArray(controlIds) && controlIds.length
      ? CONTROLS.filter((c) => controlIds.includes(c.id)) : CONTROLS;
    return {
      ...roleView(role),
      controls: wanted.map((c) => {
        const d = canPerform(role, c.id);
        return {
          id: c.id, labelFa: c.labelFa, permission: c.permission,
          sensitive: c.sensitive, visible: d.visible,
          // Sensitive admin controls are shown enabled; the confirmation
          // gate (canPerform with confirmed/stepUp) runs before the action.
          enabled: d.visible,
          allowedNow: d.allowed,
          requiresConfirmation: c.sensitive && d.visible,
          requiresStepUp: c.sensitive && d.visible,
          reason: d.reason, reasonFa: d.reasonFa,
        };
      }),
    };
  }

  // --- device row / list -----------------------------------------------------
  function deviceRowView(config, deviceOrId, runtime = {}) {
    const cfg = isObj(config) ? config : null;
    const rt = isObj(runtime) ? runtime : {};
    if (!cfg || !Array.isArray(cfg.devices)) {
      return {
        ok: false, state: UNAVAILABLE, error: 'DEVICES_UNAVAILABLE',
        labelFa: `فهرست دستگاه‌ها در دسترس نیست (${UNAVAILABLE})`,
        detailFa: 'تنظیمات از سرور نیامده است؛ دستگاهی ساخته یا حذف‌شده فرض نمی‌شود.',
      };
    }
    const device = isObj(deviceOrId) ? deviceOrId : findById(cfg.devices, deviceOrId);
    if (!device) {
      return {
        ok: false, state: UNKNOWN, error: 'DEVICE_NOT_FOUND', deviceId: deviceOrId ?? null,
        labelFa: 'دستگاه پیدا نشد (DEVICE_NOT_FOUND)',
        detailFa: 'این دستگاه در تنظیمات فعال نیست؛ شاید هنوز اعمال نشده باشد.',
      };
    }
    const gv = groupView(cfg, device);
    const group = gv.group;
    const dw = defaultWanView(cfg, rt);
    const route = routeView(cfg, device, rt, dw);
    const limits = {
      downKbit: limitView(device, group, 'downKbit', formatKbit),
      upKbit: limitView(device, group, 'upKbit', formatKbit),
    };
    const dailyLimit = limitView(device, group, 'dailyBytes', formatBytes);
    const monthlyLimit = limitView(device, group, 'monthlyBytes', formatBytes);
    // Group usage is the shared counter; prefer it when the group cap binds.
    const pickUsage = (period, limit) => {
      const dUse = usageEntry(rt.usage, period, `d${device.id}`);
      const gUse = group ? usageEntry(rt.usage, period, `g${group.id}`) : null;
      return limit.source === 'group' && gUse ? gUse : dUse ?? gUse;
    };
    const quotas = {
      daily: quotaView(dailyLimit, pickUsage('today', dailyLimit)),
      monthly: quotaView(monthlyLimit, pickUsage('thisMonth', monthlyLimit)),
    };
    const effectivePolicy = effectivePolicyView({
      device, group, groupState: gv.state, route, limits, quotas, runtime: rt,
    });
    const ipv4 = fieldView(device.ipv4 ?? device.ip, isIpv4);
    const ipv6 = fieldView(device.ipv6, isIpv6);
    const mac = fieldView(device.mac, (v) => normalizeMac(v) !== null, normalizeMac);
    const name = nameView(device.name);
    const zone = zoneOf(ipv4.value);
    const row = {
      ok: true, id: device.id ?? null, name, group: gv,
      ip: ipv4, ipv4, ipv6, mac, zone,
      zoneFa: zone === 'guest' ? LABELS_FA.device.guest
        : zone === 'home' ? LABELS_FA.device.home : LABELS_FA.device.unknown,
      connection: connectionView(device, rt),
      defaultWan: dw, route,
      speed: limits, limits, quotas, effectivePolicy,
      blocked: effectivePolicy.blocked,
      labels: LABELS_FA.device,
      summaryFa: `${name.display} · ${gv.display} · ${route.labelFa} · ${effectivePolicy.summaryFa}`,
    };
    if (rt.role !== undefined) {
      row.actions = controlVisibility(rt.role,
        ['view-devices', 'edit-device', 'delete-device', 'edit-route', 'edit-quota']).controls;
    }
    return row;
  }
  function deviceListView(config, runtime = {}) {
    const cfg = isObj(config) ? config : null;
    const rt = isObj(runtime) ? runtime : {};
    if (!cfg || !Array.isArray(cfg.devices)) {
      return {
        ok: false, state: UNAVAILABLE, rows: [], counts: null,
        labelFa: `فهرست دستگاه‌ها در دسترس نیست (${UNAVAILABLE})`,
        detailFa: 'تنظیمات از سرور نیامده است؛ «دستگاهی نیست» ادعا نمی‌شود.',
        unknownGuest: unknownGuestPolicyView(cfg ?? {}),
        defaultWan: defaultWanView(cfg ?? {}, rt),
      };
    }
    const rows = cfg.devices.filter(isObj).map((d) => deviceRowView(cfg, d, rt));
    const count = (fn) => rows.filter(fn).length;
    return {
      ok: true, state: 'known', rows,
      counts: {
        total: rows.length,
        online: count((r) => r.connection.state === 'online'),
        offline: count((r) => r.connection.state === 'offline'),
        connectionUnknown: count((r) => r.connection.state === UNKNOWN),
        blocked: count((r) => r.blocked),
        vpn: count((r) => r.route.mode === 'vpn'),
        direct: count((r) => r.route.mode === 'direct'),
        guest: count((r) => r.zone === 'guest'),
        missingGroup: count((r) => r.group.state === 'missing'),
        noGroup: count((r) => r.group.state === 'none'),
      },
      groups: groupListView(cfg),
      unknownGuest: unknownGuestPolicyView(cfg),
      defaultWan: defaultWanView(cfg, rt),
      labels: LABELS_FA.device,
    };
  }
  function groupListView(config) {
    const cfg = isObj(config) ? config : {};
    if (!Array.isArray(cfg.groups)) return UNAVAILABLE;
    return cfg.groups.filter(isObj).map((g) => {
      const members = arr(cfg.devices).filter((d) => String(d.group) === String(g.id));
      return {
        id: g.id ?? null, name: nameView(g.name),
        memberCount: members.length,
        memberNames: members.map((d) => nameView(d.name).display),
        limits: {
          downKbit: limitView({}, g, 'downKbit', formatKbit),
          upKbit: limitView({}, g, 'upKbit', formatKbit),
          dailyBytes: limitView({}, g, 'dailyBytes', formatBytes),
          monthlyBytes: limitView({}, g, 'monthlyBytes', formatBytes),
        },
        shared: true, // group speed/quota are shared by members
        route: UNAVAILABLE, // no group WAN/VPN rule in the backend
        routeFa: `مسیر WAN/VPN گروهی در دسترس نیست (${UNAVAILABLE})؛ برای اعضا قاعدهٔ دستگاهی بسازید.`,
      };
    });
  }
  function filterDevices(rows, filter = {}) {
    const list = Array.isArray(rows) ? rows.filter((r) => r && r.ok) : [];
    const f = isObj(filter) ? filter : {};
    const q = typeof f.query === 'string' ? f.query.trim().toLowerCase() : '';
    return list.filter((r) => {
      if (q) {
        const hay = [r.name.display, r.group.display, r.ipv4.value, r.ipv6.value, r.mac.value]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (f.groupId !== undefined && String(r.group.id) !== String(f.groupId)) return false;
      if (f.connection && r.connection.state !== f.connection) return false;
      if (f.route && r.route.mode !== f.route) return false;
      if (f.zone && r.zone !== f.zone) return false;
      if (typeof f.blocked === 'boolean' && r.blocked !== f.blocked) return false;
      return true;
    });
  }

  // --- FA errors + next action ----------------------------------------------
  // code -> [messageFa, actionFa, retryable]. Raw error text is never echoed
  // (it may embed credentials); only a SCREAMING_SNAKE code is surfaced.
  const ERROR_FA = {
    NETWORK: ['ارتباط با سرویس برقرار نشد؛ هیچ تغییری تأیید نشده است.', 'اتصال به Gateway را بررسی و وضعیت را تازه کنید؛ پیش‌نویس حفظ شده است.', true],
    REQUEST_TIMEOUT_PENDING: ['پاسخ به‌موقع نرسید؛ عملیات لغو نشده و انجام‌شدنش هم تأیید نشده است (PENDING_UNKNOWN).', 'اول وضعیت سرور را دوباره بخوانید، بعد تصمیم بگیرید؛ کورکورانه تکرار نکنید.', false],
    REQUEST_TIMEOUT: ['خواندن وضعیت به‌موقع کامل نشد؛ دادهٔ قبلی قدیمی است و سبز نیست.', 'وضعیت را تازه کنید.', true],
    OPERATION_TIMEOUT: ['عملیات در مهلت مقرر تمام نشد.', 'وضعیت فعلی را بررسی کنید و بعد دوباره تلاش کنید.', true],
    AUTH_REQUIRED: ['کلید نشست درست نیست یا وارد نشده‌اید.', 'دوباره با کلید نشست وارد شوید.', false],
    UNAUTHORIZED: ['احراز هویت لازم است.', 'دوباره وارد شوید.', false],
    ADMIN_REQUIRED: ['این کار کلید مدیر می‌خواهد.', 'با نقش مدیر وارد شوید؛ نقش بیننده فقط مشاهده می‌کند.', false],
    OPERATOR_REQUIRED: ['این کار کلید مدیر یا اپراتور می‌خواهد.', 'با نقش بالاتر وارد شوید.', false],
    FORBIDDEN: ['اجازهٔ انجام این عملیات را ندارید.', 'نقش خود را بررسی کنید؛ اگر لازم است از مدیر بخواهید.', false],
    REVISION_CONFLICT: ['تنظیمات از جای دیگری تغییر کرده است.', 'صفحه را تازه کنید، تغییرها را دوباره بررسی و پیش‌نمایش بگیرید.', false],
    CONFIRM_PENDING: ['تغییر قبلی هنوز منتظر تأیید نهایی است.', 'اول تغییر قبلی را نگه دارید یا برگردانید.', false],
    VALIDATION_FAILED: ['داده‌های ارسالی معتبر نیستند؛ چیزی اعمال نشد.', 'خطاهای فرم را اصلاح و دوباره پیش‌نمایش بگیرید.', false],
    INVALID_REQUEST: ['ساختار درخواست معتبر نیست.', 'صفحه را تازه کنید و دوباره تلاش کنید.', false],
    UNKNOWN_DEVICE: ['دستگاه انتخاب‌شده در تنظیمات نیست.', 'فهرست دستگاه‌ها را تازه کنید و دوباره انتخاب کنید.', false],
    DEVICE_NOT_FOUND: ['دستگاه پیدا نشد.', 'فهرست دستگاه‌ها را تازه کنید.', false],
    UNKNOWN_GROUP: ['گروه انتخاب‌شده در تنظیمات نیست.', 'گروه دستگاه را اصلاح و دوباره اعمال کنید.', false],
    OPERATION_IN_PROGRESS: ['عملیات دیگری در حال انجام است.', 'کمی صبر کنید و دوباره تلاش کنید.', true],
    DOUBLE_SUBMIT: ['این عملیات همین حالا در حال انجام است؛ دوباره فرستاده نشد.', 'صبر کنید تا نتیجهٔ عملیات قبلی مشخص شود.', false],
    SERVICE_UNAVAILABLE: ['سرویس موقتاً در دسترس نیست.', 'کمی بعد دوباره تلاش کنید؛ موفقیت فرض نمی‌شود.', true],
    ACTIVE_CONFIG_UNAVAILABLE: ['تنظیمات فعال از روتر خوانده نشد.', 'چند ثانیه بعد دوباره تلاش کنید.', true],
    LEDGER_UNAVAILABLE: ['دفتر ثبت مصرف در دسترس نیست؛ سهمیه نامشخص است، صفر نیست.', 'کمی بعد وضعیت را تازه کنید.', true],
    BAD_RESPONSE: ['پاسخ سرویس خوانا نبود؛ موفقیت فرض نمی‌شود.', 'وضعیت سرور را دوباره بخوانید.', true],
    TOO_MANY_REQUESTS: ['درخواست‌ها زیاد بود.', 'کمی صبر کنید و دوباره تلاش کنید.', true],
    TOO_MANY_ATTEMPTS: ['تلاش زیاد بود.', 'یک دقیقه صبر کنید و دوباره تلاش کنید.', true],
    INTERNAL_ERROR: ['روتر نتوانست این کار را کامل کند.', 'چند ثانیه صبر کنید، وضعیت را دوباره ببینید و بعد دوباره امتحان کنید.', true],
  };
  const codeOf = (error) => {
    const raw = typeof error === 'string' ? error
      : isObj(error) || error instanceof Error ? error.code ?? error.error ?? error.message : null;
    return typeof raw === 'string' && /^[A-Z][A-Z0-9_]{2,63}$/.test(raw.trim())
      ? raw.trim() : UNKNOWN;
  };
  function errorView(error, options = {}) {
    const code = codeOf(error);
    const known = ERROR_FA[code];
    const serverFa = isObj(error) && typeof error.messageFa === 'string' && error.messageFa.trim()
      ? redactText(error.messageFa.trim()) : null;
    const messageFa = serverFa ?? known?.[0]
      ?? `انجام نشد؛ موفقیت اعلام نمی‌شود. کد خطا: ${isolateLtr(code)}`;
    return {
      ok: false, success: false, code,
      state: code === 'REQUEST_TIMEOUT_PENDING' ? 'pending-unknown' : 'error',
      pendingUnknown: code === 'REQUEST_TIMEOUT_PENDING',
      messageFa,
      actionFa: known?.[1] ?? 'وضعیت را تازه کنید؛ اگر تکرار شد بستهٔ تشخیصی بدون راز را دانلود کنید.',
      retryable: known ? known[2] : false,
      preserveDraft: options?.preserveDraft !== false,
      labelFa: `${LABELS_FA.operational.error}: ${messageFa}`,
    };
  }

  // --- operational state: loading/pending/error/unavailable/... ------------
  function operationalState(input = {}) {
    const src = isObj(input) ? input : {};
    const last = lastUpdateView(src, src.now);
    const err = src.error ? errorView(src.error) : null;
    const hasData = src.hasData === true || last.known;
    let state; let labelFa; let detailFa; let actionFa;
    if (last.disconnected) {
      state = 'disconnected'; labelFa = LABELS_FA.operational.disconnected;
      detailFa = 'دادهٔ نمایش‌داده‌شده قدیمی است و هیچ بخشی سبز/سالم نیست.';
      actionFa = 'ارتباط با Gateway را بررسی کنید و بعد تازه‌سازی کنید.';
    } else if (src.unavailable === true || src.dataAvailable === false) {
      state = 'unavailable'; labelFa = LABELS_FA.operational.unavailable;
      detailFa = `این بخش در دسترس نیست (${UNAVAILABLE})؛ مقدار ساخته نمی‌شود.`;
      actionFa = 'پیش‌نیاز را فراهم کنید یا کمی بعد تازه‌سازی کنید.';
    } else if (err?.pendingUnknown) {
      state = 'pending-unknown'; labelFa = LABELS_FA.operational.pendingUnknown;
      detailFa = err.messageFa; actionFa = err.actionFa;
    } else if (err) {
      state = 'error'; labelFa = LABELS_FA.operational.error;
      detailFa = err.messageFa; actionFa = err.actionFa;
    } else if (src.pending === true || src.submitting === true) {
      state = 'pending'; labelFa = LABELS_FA.operational.pending;
      detailFa = 'عملیات در حال انجام است؛ دکمه‌ها قفل‌اند تا دوبار فرستاده نشود.';
      actionFa = 'صبر کنید تا نتیجه مشخص شود.';
    } else if (src.loading === true) {
      state = 'loading'; labelFa = LABELS_FA.operational.loading;
      detailFa = hasData ? 'در حال تازه‌سازی؛ دادهٔ فعلی هنوز تأیید تازه ندارد.' : 'در حال خواندن وضعیت از سرویس…';
      actionFa = 'صبر کنید.';
    } else if (!hasData) {
      state = 'unavailable'; labelFa = LABELS_FA.operational.unavailable;
      detailFa = 'هنوز داده‌ای از سرویس خوانده نشده است؛ وضعیت نامشخص است.';
      actionFa = 'تازه‌سازی کنید.';
    } else if (last.stale || isStaleRuntime(src)) {
      state = 'stale'; labelFa = LABELS_FA.operational.stale;
      detailFa = 'وضعیت فعلی تأیید نشده است و هیچ بخشی سبز نیست.';
      actionFa = 'تازه‌سازی کنید.';
    } else {
      state = 'ready'; labelFa = LABELS_FA.operational.ready;
      detailFa = 'داده تازه است.'; actionFa = null;
    }
    const busy = state === 'loading' || state === 'pending' || state === 'pending-unknown';
    return {
      state, labelFa, detailFa, actionFa,
      healthy: state === 'ready', green: state === 'ready',
      showSpinner: busy, busy,
      canSubmit: !busy && state !== 'disconnected' && state !== 'unavailable',
      canRetry: ['error', 'disconnected', 'unavailable', 'stale', 'pending-unknown'].includes(state),
      retryLabelFa: LABELS_FA.operational.retry,
      ariaLive: state === 'error' || state === 'disconnected' || state === 'pending-unknown'
        ? 'assertive' : 'polite',
      role: state === 'error' || state === 'disconnected' ? 'alert' : 'status',
      lastUpdate: last, error: err,
    };
  }

  // --- sensitive-action confirmation -----------------------------------------
  const SENSITIVE_ACTIONS = Object.freeze({
    'delete-device': 'حذف دستگاه', 'block-device': 'مسدودکردن کامل دستگاه',
    'delete-group': 'حذف گروه', 'allow-unknown-devices': 'اجازه‌دادن به دستگاه‌های ناشناس',
    'disable-wan': 'خاموش‌کردن خط اینترنت', 'disable-tunnel': 'خاموش‌کردن تونل VPN',
    'remove-tunnel': 'برداشتن تونل از تنظیمات', 'open-port': 'بازکردن پورت (Port Forward)',
    'remove-firewall-block': 'حذف قاعدهٔ مسدودسازی فایروال',
    'change-dns': 'تغییر سرورهای DNS', 'disable-dns-enforce': 'خاموش‌کردن اجبار DNS',
    'restore-backup': 'بازگردانی پشتیبان', 'manage-users': 'مدیریت کاربران',
    'system-reboot': 'راه‌اندازی دوبارهٔ سیستم', 'system-update': 'به‌روزرسانی سیستم',
    'edit-device': 'ویرایش دستگاه', 'edit-route': 'ویرایش مسیر اینترنت',
    'edit-vpn': 'ویرایش VPN',
  });
  function confirmView(action, options = {}) {
    const opts = isObj(options) ? options : {};
    const id = typeof action === 'string' ? action : isObj(action) ? action.id ?? null : null;
    const changes = Array.isArray(opts.changes) ? opts.changes.filter((c) => typeof c === 'string' && c)
      : Array.isArray(action?.changes) ? action.changes.filter((c) => typeof c === 'string' && c) : [];
    const reasonsFa = changes.map((c) => redactText(c));
    if (id && SENSITIVE_ACTIONS[id]) reasonsFa.unshift(SENSITIVE_ACTIONS[id]);
    const sensitive = reasonsFa.length > 0 || action?.sensitive === true || opts.sensitive === true;
    const targetFa = typeof (opts.targetFa ?? action?.targetFa) === 'string'
      ? redactText(opts.targetFa ?? action.targetFa) : null;
    if (!sensitive) {
      return {
        requiresConfirmation: false, level: 'normal', action: id,
        titleFa: null, bodyFa: null, reasonsFa: [],
        confirmLabelFa: LABELS_FA.operational.confirm,
        cancelLabelFa: LABELS_FA.operational.cancel,
      };
    }
    return {
      requiresConfirmation: true, level: 'danger', action: id,
      titleFa: 'تغییر حساس — تأیید لازم است',
      bodyFa: `${reasonsFa.join('؛ ') || 'این تغییر حساس است'}${targetFa ? ` (${targetFa})` : ''}. `
        + 'پیش از اعمال، پیش‌نمایش را بررسی کنید؛ تا تأیید نکنید چیزی فرستاده نمی‌شود.',
      reasonsFa,
      confirmLabelFa: LABELS_FA.operational.confirm,
      cancelLabelFa: LABELS_FA.operational.cancel,
    };
  }

  // --- double-submit guard -----------------------------------------------------
  function createSubmitGuard() {
    const held = new Set();
    const keyOf = (k) => String(k ?? 'submit');
    const guard = {
      tryAcquire: (k) => (held.has(keyOf(k)) ? false : (held.add(keyOf(k)), true)),
      release: (k) => held.delete(keyOf(k)),
      isHeld: (k) => held.has(keyOf(k)),
      pendingKeys: () => [...held],
      clear: () => held.clear(),
      // Runs fn at most once per key concurrently; a second call is refused
      // (not queued, not sent) with a FA explanation. Always releases.
      async run(key, fn) {
        if (typeof fn !== 'function') return { ok: false, error: errorView('INVALID_REQUEST') };
        if (!guard.tryAcquire(key)) {
          return { ok: false, doubleSubmit: true, error: errorView('DOUBLE_SUBMIT') };
        }
        try {
          return { ok: true, value: await fn() };
        } catch (e) {
          return { ok: false, error: errorView(e), thrown: e };
        } finally {
          guard.release(key);
        }
      },
    };
    return Object.freeze(guard);
  }
  function submitButtonView(input = {}) {
    const src = isObj(input) ? input : {};
    const pending = src.pending === true || src.submitting === true;
    const disconnected = isDisconnected(src);
    const roleBlocked = src.role !== undefined && src.control !== undefined
      && !canPerform(src.role, src.control, src).visible;
    const disabled = pending || disconnected || roleBlocked || src.disabled === true;
    return {
      visible: !roleBlocked, disabled, pending,
      ariaBusy: pending, ariaDisabled: disabled,
      labelFa: pending ? LABELS_FA.operational.pending
        : typeof src.labelFa === 'string' ? src.labelFa : 'اعمال',
      reasonFa: pending ? 'عملیات در حال انجام است؛ دوبار فرستاده نمی‌شود.'
        : disconnected ? 'ارتباط با سرویس قطع است؛ ارسال ممکن نیست.'
          : roleBlocked ? 'نقش شما اجازهٔ این کار را ندارد.' : null,
    };
  }

  // --- combined panel state ----------------------------------------------------
  function panelStateView(config, runtime = {}) {
    const rt = isObj(runtime) ? runtime : {};
    const operational = operationalState({
      ...rt, hasData: rt.hasData ?? (isObj(config) && Array.isArray(config.devices)),
    });
    return {
      labOnly: true, dir: LABELS_FA.dir, lang: LABELS_FA.lang,
      operational,
      health: healthView({ ...rt, healthy: operational.state === 'ready' ? rt.healthy : false }),
      devices: deviceListView(config, rt),
      defaultWan: defaultWanView(isObj(config) ? config : {}, rt),
      unknownGuest: unknownGuestPolicyView(isObj(config) ? config : {}),
      controls: rt.role !== undefined ? controlVisibility(rt.role) : null,
      labels: LABELS_FA,
    };
  }

  return Object.freeze({
    UNAVAILABLE, UNKNOWN, STALE_AFTER_MS, LABELS_FA, ROLES, CONTROLS,
    isolateLtr, faNumber, redactText, normalizeMac, isIpv4, isIpv6,
    formatKbit, formatBytes, sourceFa,
    groupView, groupListView, limitView, quotaView,
    defaultWanView, routeView, connectionView,
    deviceRowView, deviceListView, filterDevices, unknownGuestPolicyView,
    lastUpdateView, healthView, operationalState, errorView, confirmView,
    createSubmitGuard, submitButtonView,
    roleView, canPerform, controlVisibility, panelStateView,
  });
}));
