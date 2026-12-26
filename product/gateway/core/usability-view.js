// LAB_ONLY: honest device-policy + diagnostics view model (HN-N3 usability B).
//
// Pure, zero-dependency, UMD (browser panel + Node tests), same pattern as
// panel-i18n.js. It mirrors the authoritative schema-2 backend semantics in
// hn_config.py / hn_render.py and invents nothing:
//   - devices: group (int|null), hours [start,end), blocked, down/upKbit,
//     daily/monthlyBytes (0 = unlimited). Groups carry ONLY name + limits;
//     group speed/quota are SHARED by members (tc class / quota counter g<id>).
//   - rules: {device|null(all), action forced|preferred|vpn, wan, tunnels[],
//     protocol, port}. There is NO group rule in the backend: group WAN/VPN
//     is UNAVAILABLE; expandGroupRule() only materialises per-member device
//     rules and says so (new members are not covered automatically).
//   - unknownDevices: 'allow'|'block'. Guest is a network zone
//     (10.200.1.0/24), not a policy object: no per-guest quota/route exists.
//   - usage: status.usage.today/thisMonth['d<id>'|'g<id>'] = [up, down].
//     A missing entry is UNAVAILABLE, never zero.
//   - runtime facts (alive WANs, up tunnels, hour, usage) are caller-supplied;
//     when absent the active state is UNAVAILABLE/UNKNOWN, not guessed.
// Diagnostics: every event/finding gets category
// config|runtime|network|prereq|unknown plus causeFa + actionFa, and all
// free text is secret-redacted (token/password/subscription URL never shown).
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomeNetUsability = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const UNAVAILABLE = 'UNAVAILABLE';
  const UNKNOWN = 'UNKNOWN';
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const arr = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
  const posInt = (v) => (Number.isInteger(v) && v > 0 ? v : null);

  // --- secret safety (same rules as gateway/errors-fa.cjs redactString) ---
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

  // --- usage -------------------------------------------------------------
  // usage: status.usage ({today:{d1:[up,down],g1:[...]}, thisMonth:{...}})
  function usageEntry(usage, period, key) {
    const v = isObj(usage) && isObj(usage[period]) ? usage[period][key] : undefined;
    if (!Array.isArray(v) || v.length < 2
      || !v.slice(0, 2).every((n) => Number.isFinite(n) && n >= 0)) return null;
    return { upBytes: v[0], downBytes: v[1], totalBytes: v[0] + v[1] };
  }
  function quotaCell(used, limitBytes) {
    const limit = posInt(limitBytes);
    if (!used) return { state: UNAVAILABLE, usedBytes: null, limitBytes: limit, percent: null, remainingBytes: null };
    if (!limit) return { state: 'unlimited', usedBytes: used.totalBytes, limitBytes: null, percent: null, remainingBytes: null };
    const percent = Math.round((used.totalBytes / limit) * 1000) / 10;
    return {
      state: used.totalBytes >= limit ? 'exceeded' : percent >= 80 ? 'warning' : 'ok',
      usedBytes: used.totalBytes, limitBytes: limit, percent,
      remainingBytes: Math.max(0, limit - used.totalBytes),
    };
  }
  // Daily/monthly usage for every device AND group (shared counters).
  function usageView(config, usage) {
    const cfg = isObj(config) ? config : {};
    const row = (kind, r) => {
      const key = kind + r.id;
      const day = usageEntry(usage, 'today', key);
      const month = usageEntry(usage, 'thisMonth', key);
      return {
        kind, id: r.id ?? null, name: typeof r.name === 'string' ? redactText(r.name) : null,
        today: day, thisMonth: month,
        daily: quotaCell(day, r.dailyBytes), monthly: quotaCell(month, r.monthlyBytes),
      };
    };
    return {
      source: isObj(usage) ? 'status.usage' : UNAVAILABLE,
      devices: arr(cfg.devices).map((d) => row('d', d)),
      groups: arr(cfg.groups).map((g) => row('g', g)),
    };
  }

  // --- effective device policy -------------------------------------------
  const inHours = (hours, hour) => {
    if (!Array.isArray(hours) || hours.length !== 2 || !Number.isInteger(hour)) return null;
    const [s, e] = hours;
    if (!Number.isInteger(s) || !Number.isInteger(e)) return null;
    return s < e ? hour >= s && hour < e : hour >= s || hour < e; // hn_config.in_hours
  };
  // hn_render.ordered_rules: device-specific first, then port, then protocol.
  const orderedRules = (rules) => arr(rules).slice().sort((a, b) =>
    ((a.device == null) - (b.device == null))
    || ((a.port == null) - (b.port == null))
    || ((a.protocol == null) - (b.protocol == null)));
  const capOf = (device, group, field) => {
    const d = posInt(device[field]); const g = group ? posInt(group[field]) : null;
    if (d && g) return { value: Math.min(d, g), source: d <= g ? 'device' : 'group', deviceValue: d, groupValue: g, shared: d > g };
    if (d) return { value: d, source: 'device', deviceValue: d, groupValue: null, shared: false };
    if (g) return { value: g, source: 'group', deviceValue: null, groupValue: g, shared: true };
    return { value: null, source: 'default', deviceValue: null, groupValue: null, shared: false }; // null = unlimited
  };
  const zoneOf = (ipv4) => (typeof ipv4 === 'string' && ipv4.startsWith('10.200.0.') ? 'home'
    : typeof ipv4 === 'string' && ipv4.startsWith('10.200.1.') ? 'guest' : UNKNOWN);

  // runtime: {aliveWans:[ids]|null, upTunnels:[ids]|null, hour:int|null, usage}
  // Any null runtime fact downgrades only the claim that needs it.
  function effectiveDevicePolicy(config, deviceId, runtime = {}) {
    const cfg = isObj(config) ? config : {};
    const device = arr(cfg.devices).find((d) => d.id === deviceId);
    if (!device) return { ok: false, error: 'DEVICE_NOT_FOUND', deviceId: deviceId ?? null };
    const group = device.group != null
      ? arr(cfg.groups).find((g) => g.id === device.group) ?? null : null;
    const rt = isObj(runtime) ? runtime : {};
    const alive = Array.isArray(rt.aliveWans) ? rt.aliveWans : null;
    const up = Array.isArray(rt.upTunnels) ? rt.upTunnels : null;
    const hour = Number.isInteger(rt.hour) ? rt.hour : null;
    const usage = usageView(cfg, rt.usage);
    const dUse = usage.devices.find((r) => r.id === device.id);
    const gUse = group ? usage.groups.find((r) => r.id === group.id) : null;

    const rules = orderedRules(cfg.rules);
    const whole = rules.find((r) => (r.device === device.id || r.device == null)
      && r.port == null && r.protocol == null) ?? null;
    const serviceRules = rules.filter((r) => (r.device === device.id || r.device == null)
      && (r.port != null || r.protocol != null))
      .map((r) => ({ action: r.action, wan: r.wan ?? null, tunnels: Array.isArray(r.tunnels) ? r.tunnels.slice() : [], protocol: r.protocol ?? null, port: r.port ?? null, scope: r.device == null ? 'all-devices' : 'device' }));

    const scheduleNow = inHours(device.hours, hour);
    const quotaExceeded = [dUse?.daily, dUse?.monthly, gUse?.daily, gUse?.monthly]
      .some((c) => c && c.state === 'exceeded');
    const quotaKnown = [dUse?.daily, dUse?.monthly, gUse?.daily, gUse?.monthly]
      .every((c) => !c || c.state !== UNAVAILABLE);

    // Active state, in hn_render admission order: blocked -> schedule ->
    // quota -> route rule (vpn fail-closed / forced / preferred) -> default.
    let active;
    if (device.blocked) {
      active = { state: 'blocked', source: 'device', reasonFa: 'دسترسی این دستگاه کاملاً بسته است (blocked).', actionFa: 'برای باز کردن، در بخش دستگاه‌ها تیک «دسترسی کاملاً بسته» را بردارید و اعمال کنید.' };
    } else if (scheduleNow === false) {
      active = { state: 'outside-hours', source: 'device', reasonFa: `خارج از ساعت مجاز دستگاه است (${device.hours[0]} تا ${device.hours[1]}).`, actionFa: 'صبر کنید تا ساعت مجاز برسد یا ساعت مجاز را در بخش دستگاه‌ها تغییر دهید.' };
    } else if (quotaExceeded) {
      const which = dUse.daily.state === 'exceeded' || dUse.monthly.state === 'exceeded' ? 'سهمیهٔ خود دستگاه' : 'سهمیهٔ مشترک گروه';
      active = { state: 'quota-exceeded', source: which.includes('گروه') ? 'group' : 'device', reasonFa: `${which} تمام شده است؛ ترافیک بسته می‌شود.`, actionFa: 'سهمیه را در بخش دستگاه‌ها بیشتر کنید یا تا ریست دوره صبر کنید.' };
    } else if (whole && whole.action === 'vpn') {
      const tunnels = Array.isArray(whole.tunnels) ? whole.tunnels : [];
      const live = up ? tunnels.find((t) => up.includes(t)) ?? null : null;
      active = !up
        ? { state: UNKNOWN, source: whole.device == null ? 'global-rule' : 'device-rule', reasonFa: 'قاعدهٔ VPN فعال است ولی وضعیت تونل‌ها در دسترس نیست (UNAVAILABLE)؛ مسیر واقعی نامشخص است.', actionFa: 'وضعیت تونل‌ها را تازه‌سازی کنید.' }
        : live != null
          ? { state: 'vpn', tunnel: live, source: whole.device == null ? 'global-rule' : 'device-rule', reasonFa: `همهٔ ترافیک از تونل ${live} می‌رود (قاعدهٔ VPN).`, actionFa: 'برای تغییر مسیر، قاعده را در بخش مسیرها ویرایش کنید.' }
          : { state: 'vpn-down-fail-closed', source: whole.device == null ? 'global-rule' : 'device-rule', reasonFa: 'تونل‌های قاعدهٔ VPN قطع‌اند و ترافیک عمداً بسته می‌شود (Fail-Closed) تا نشت نکند.', actionFa: 'تونل را در بخش VPN بررسی/فعال کنید؛ تا وصل نشود اینترنت این دستگاه بسته می‌ماند.' };
    } else if (whole && (whole.action === 'forced' || whole.action === 'preferred')) {
      const wanAlive = alive ? alive.includes(whole.wan) : null;
      active = whole.action === 'forced' && wanAlive === false
        ? { state: 'forced-wan-down', wan: whole.wan, source: whole.device == null ? 'global-rule' : 'device-rule', reasonFa: `قاعده «فقط از خط ${whole.wan}» است و آن خط قطع است؛ ترافیک بسته می‌شود.`, actionFa: 'خط را بررسی کنید یا قاعده را به «ترجیحاً» تغییر دهید تا خط پشتیبان استفاده شود.' }
        : { state: whole.action === 'forced' ? 'forced-wan' : 'preferred-wan', wan: whole.wan, source: whole.device == null ? 'global-rule' : 'device-rule', reasonFa: whole.action === 'forced' ? `ترافیک فقط از خط ${whole.wan} می‌رود.` : `ترافیک ترجیحاً از خط ${whole.wan} می‌رود${wanAlive === false ? '؛ آن خط قطع است پس خط سالم دیگری استفاده می‌شود' : ''}.`, actionFa: 'برای تغییر، قاعده را در بخش مسیرها ویرایش کنید.' };
    } else {
      active = alive && !alive.length
        ? { state: 'no-wan', source: 'default', reasonFa: 'هیچ خط سالمی نیست؛ اینترنت قطع است.', actionFa: 'خط‌های اینترنت و مودم را بررسی کنید.' }
        : { state: 'default-wan', source: 'default', reasonFa: 'قاعدهٔ اختصاصی ندارد؛ از روش پیش‌فرض خط‌ها استفاده می‌کند.', actionFa: 'برای مسیر اختصاصی، در بخش مسیرها قاعده اضافه کنید.' };
    }
    if (scheduleNow === null && !device.blocked && Array.isArray(device.hours)
      && !(device.hours[0] === 0 && device.hours[1] === 24)) {
      active = { ...active, scheduleUnknown: true };
    }
    if (!quotaKnown && active.state !== 'blocked') active = { ...active, quotaUnknown: true };

    return {
      ok: true, deviceId: device.id, name: redactText(device.name ?? ''),
      groupId: device.group ?? null, groupName: group ? redactText(group.name ?? '') : null,
      groupMissing: device.group != null && !group,
      zone: zoneOf(device.ipv4),
      blocked: !!device.blocked,
      hours: Array.isArray(device.hours) ? device.hours.slice() : null,
      scheduleNow, // true|false|null(UNKNOWN)
      limits: {
        downKbit: capOf(device, group, 'downKbit'), upKbit: capOf(device, group, 'upKbit'),
        dailyBytes: capOf(device, group, 'dailyBytes'), monthlyBytes: capOf(device, group, 'monthlyBytes'),
      },
      usage: { device: dUse ?? null, group: gUse },
      route: whole
        ? { action: whole.action, wan: whole.wan ?? null, tunnels: Array.isArray(whole.tunnels) ? whole.tunnels.slice() : [], scope: whole.device == null ? 'all-devices' : 'device' }
        : { action: 'default', wan: null, tunnels: [], scope: 'default' },
      serviceRules,
      groupRoute: UNAVAILABLE, // no group rule in schema-2 backend
      active,
      runtimeKnown: { aliveWans: !!alive, upTunnels: !!up, hour: hour != null, usage: isObj(rt.usage) },
    };
  }

  function unknownGuestPolicy(config) {
    const cfg = isObj(config) ? config : {};
    return {
      unknownDevices: cfg.unknownDevices === 'allow' || cfg.unknownDevices === 'block'
        ? cfg.unknownDevices : UNKNOWN,
      unknownReasonFa: cfg.unknownDevices === 'block'
        ? 'دستگاه ناشناس (ثبت‌نشده) اینترنت ندارد.'
        : cfg.unknownDevices === 'allow'
          ? 'دستگاه ناشناس اینترنت دارد، ولی سهمیه/مسیر اختصاصی ندارد.'
          : 'سیاست دستگاه ناشناس از سرور نیامده است (UNKNOWN).',
      guestZone: '10.200.1.0/24',
      guestPolicy: UNAVAILABLE,
      guestReasonFa: 'مهمان فقط یک شبکهٔ جداگانه است؛ سهمیه، سرعت یا مسیر اختصاصی مهمان در بک‌اند وجود ندارد (UNAVAILABLE). دستگاه مهمانِ ثبت‌شده مثل بقیهٔ دستگاه‌ها مدیریت می‌شود و ثبت‌نشده تابع سیاست «دستگاه‌های ناشناس» است.',
    };
  }

  // Materialise a route for a group's CURRENT members as device rules.
  // Honest limits: not a group rule, new members uncovered, 100-rule cap,
  // members with an existing whole-traffic device rule are skipped (listed).
  function expandGroupRule(config, groupId, template) {
    const cfg = isObj(config) ? config : {};
    const t = isObj(template) ? template : {};
    if (!arr(cfg.groups).some((g) => g.id === groupId)) return { ok: false, error: 'UNKNOWN_GROUP' };
    if (!['forced', 'preferred', 'vpn'].includes(t.action)) return { ok: false, error: 'INVALID_RULE' };
    if (t.action === 'vpn' && !(Array.isArray(t.tunnels) && t.tunnels.length)) return { ok: false, error: 'INVALID_RULE' };
    if (t.action !== 'vpn' && !posInt(t.wan)) return { ok: false, error: 'INVALID_RULE' };
    const members = arr(cfg.devices).filter((d) => d.group === groupId);
    const existing = new Set(arr(cfg.rules)
      .filter((r) => r.device != null && r.port == null && r.protocol == null).map((r) => r.device));
    const skipped = members.filter((d) => existing.has(d.id)).map((d) => d.id);
    const targets = members.filter((d) => !existing.has(d.id));
    if (arr(cfg.rules).length + targets.length > 100) {
      return { ok: false, error: 'RULE_LIMIT', limit: 100, needed: targets.length, current: arr(cfg.rules).length, skipped };
    }
    return {
      ok: true, groupRoute: UNAVAILABLE, materialised: 'per-device-rules',
      warningFa: 'قاعدهٔ گروهی در بک‌اند نیست؛ برای اعضای فعلی قاعدهٔ دستگاهی ساخته می‌شود و عضو جدید خودکار پوشش نمی‌گیرد.',
      rules: targets.map((d) => ({
        device: d.id, action: t.action,
        wan: t.action === 'vpn' ? null : t.wan,
        tunnels: t.action === 'vpn' ? t.tunnels.slice() : [],
        protocol: null, port: null,
      })),
      skipped,
    };
  }

  // --- diagnostics / event center ----------------------------------------
  // category: config (operator config) | runtime (process/apply) |
  // network (WAN/VPN/DNS reachability) | prereq (missing prerequisite) |
  // unknown. cause+action always present; message always redacted.
  const DIAG_CATEGORIES = Object.freeze(['config', 'runtime', 'network', 'prereq', 'unknown']);
  const CATEGORY_FA = { config: 'تنظیمات', runtime: 'اجرا', network: 'شبکه', prereq: 'پیش‌نیاز', unknown: 'نامشخص' };
  // [match regex on category+type+message, category, causeFa, actionFa]
  const EVENT_RULES = [
    [/CONFIG_ROLLBACK|rollback/i, 'runtime', 'تغییر تنظیمات تأیید نشد و به نسخهٔ قبلی برگشت.', 'نسخهٔ فعلی را در تاریخچه ببینید؛ اگر تغییر را می‌خواهید دوباره اعمال و به‌موقع تأیید کنید.'],
    [/AWAITING_CONFIRMATION|pending/i, 'runtime', 'تنظیمات جدید موقتاً فعال است و منتظر تأیید نهایی است.', 'اگر اینترنت سالم است «نگه‌داشتن تغییرات» را بزنید، وگرنه بازگشت خودکار انجام می‌شود.'],
    [/CONFIG_COMMITTED|config.*(applied|committed)|apply/i, 'config', 'تنظیمات جدید اعمال و ثبت شد.', 'کاری لازم نیست؛ برای برگشت از تاریخچه استفاده کنید.'],
    [/MIGRATED|schema/i, 'config', 'قالب تنظیمات به نسخهٔ جدید تبدیل شد.', 'تنظیمات را یک بار بازبینی و اعمال کنید.'],
    [/PROFILE_(IMPORTED|REMOVED)|subscription/i, 'config', 'پروفایل/اشتراک VPN تغییر کرد.', 'در بخش VPN فعال بودن تونل و قاعده‌های مسیر را بررسی کنید.'],
    [/TUNNEL_RESTARTED|tunnel.*(down|restart|unhealthy)|vpn/i, 'network', 'تونل VPN ناسالم شد یا دوباره راه افتاد.', 'وضعیت تونل و خط اینترنت را بررسی کنید؛ دستگاه‌های VPN-only تا وصل‌شدن تونل بسته می‌مانند (Fail-Closed).'],
    [/DNS_RESTARTED|dns/i, 'network', 'سرویس DNS دوباره راه افتاد یا پاسخ نمی‌دهد.', 'سرورهای DNS در بخش فایروال و DNS و سلامت خط را بررسی کنید.'],
    [/PATHS|wan|uplink|no_wan|forced_wan_down/i, 'network', 'وضعیت خط‌های اینترنت تغییر کرد.', 'خط قطع را بررسی کنید؛ قاعدهٔ «فقط از خط» روی خط قطع، اینترنت آن دستگاه را می‌بندد.'],
    [/quota|accounting|ledger/i, 'runtime', 'ثبت مصرف/سهمیه مشکل دارد یا سهمیه تمام شده است.', 'مصرف روزانه/ماهانهٔ دستگاه و گروه را ببینید؛ دفتر مصرف در دسترس نباشد سهمیه UNKNOWN است، صفر نیست.'],
    [/auth|unauthorized|forbidden|operator_required|admin_required/i, 'prereq', 'دسترسی لازم برای این کار وجود ندارد.', 'با کلید مدیر/اپراتور وارد شوید.'],
    [/unavailable|not.*configured|missing|required|prereq|unsupported|bond/i, 'prereq', 'پیش‌نیاز این قابلیت فراهم نیست یا در دسترس نیست (UNAVAILABLE).', 'پیش‌نیاز را فراهم کنید (مثلاً اول تونل اضافه کنید)؛ مقدار ساخته نمی‌شود.'],
    [/invalid|validation|conflict|revision/i, 'config', 'تنظیمات یا درخواست معتبر نیست یا نسخه تعارض دارد.', 'صفحه را تازه کنید، خطا را اصلاح و دوباره پیش‌نمایش بگیرید.'],
    [/install_failed|service_ready|restart|process|guest.*(timeout|protocol)|serial/i, 'runtime', 'سرویس Gateway راه افتاد، دوباره شروع شد یا خطای اجرایی داد.', 'چند ثانیه صبر و وضعیت را تازه کنید؛ اگر تکرار شد بستهٔ تشخیصی بدون راز را دانلود کنید.'],
  ];
  function classifyEvent(event) {
    const e = isObj(event) ? event : {};
    const rawCategory = typeof e.category === 'string' ? e.category.toLowerCase() : '';
    const type = typeof e.type === 'string' ? e.type : (typeof e.event === 'string' ? e.event : '');
    const message = redactText(typeof e.message === 'string' ? e.message : type);
    const hay = `${rawCategory} ${type} ${message}`;
    let category = DIAG_CATEGORIES.includes(rawCategory) ? rawCategory : null;
    let causeFa = null; let actionFa = null;
    for (const [re, cat, cause, action] of EVENT_RULES) {
      if (re.test(hay)) { category = category ?? cat; causeFa = cause; actionFa = action; break; }
    }
    if (!category) {
      category = { wan: 'network', vpn: 'network', config: 'config', quota: 'runtime', service: 'runtime', auth: 'prereq' }[rawCategory] ?? 'unknown';
    }
    return {
      at: typeof e.at === 'string' ? e.at : null,
      severity: ['info', 'warning', 'error', 'critical'].includes(e.severity) ? e.severity : 'info',
      category, categoryFa: CATEGORY_FA[category],
      type: redactText(type) || UNKNOWN,
      message: message || UNKNOWN,
      causeFa: causeFa ?? 'علت دقیق از این رویداد مشخص نیست (UNKNOWN).',
      actionFa: actionFa ?? 'وضعیت را تازه کنید و رویدادهای قبل/بعد را ببینید؛ اگر ادامه داشت بستهٔ تشخیصی بدون راز را دانلود کنید.',
    };
  }

  // Findings derived ONLY from supplied facts; missing fact => UNAVAILABLE
  // finding, never a fabricated OK. input: {config, aliveWans, upTunnels,
  // usage, events, hour}
  function diagnosticsSummary(input = {}) {
    const src = isObj(input) ? input : {};
    const cfg = isObj(src.config) ? src.config : null;
    const findings = [];
    const add = (category, severity, causeFa, actionFa) =>
      findings.push({ category, categoryFa: CATEGORY_FA[category], severity, causeFa, actionFa });
    if (!cfg) {
      add('prereq', 'warning', 'تنظیمات فعال از سرور نیامده است (UNAVAILABLE)؛ تشخیص تنظیمات ممکن نیست.', 'ارتباط با سرویس را بررسی و صفحه را تازه کنید.');
    } else {
      const wan = isObj(cfg.wan) ? cfg.wan : {};
      if (Array.isArray(wan.enabled) && !wan.enabled.some(Boolean)) {
        add('config', 'error', 'همهٔ خط‌های اینترنت در تنظیمات خاموش‌اند.', 'در بخش مسیرها دست‌کم یک خط را فعال و اعمال کنید.');
      }
      const tunnels = arr(cfg.vpn?.tunnels);
      const vpnRules = arr(cfg.rules).filter((r) => r.action === 'vpn');
      if (vpnRules.length && !tunnels.length) {
        add('prereq', 'error', 'قاعدهٔ VPN هست ولی هیچ تونلی در تنظیمات نیست.', 'در بخش VPN تونل اضافه و فعال کنید یا قاعده را عوض کنید.');
      }
      const disabledUsed = vpnRules.flatMap((r) => (Array.isArray(r.tunnels) ? r.tunnels : []))
        .filter((id) => { const t = tunnels.find((x) => x.id === id); return t && !t.enabled; });
      if (disabledUsed.length) {
        add('config', 'warning', `قاعدهٔ VPN به تونل خاموش اشاره می‌کند (${[...new Set(disabledUsed)].join('، ')}).`, 'تونل را فعال کنید یا قاعده را به تونل فعال وصل کنید.');
      }
      if (cfg.unknownDevices === 'allow') {
        add('config', 'info', 'دستگاه‌های ناشناس اجازهٔ اینترنت دارند و سهمیه/مسیر اختصاصی ندارند.', 'اگر نمی‌خواهید، در بخش دستگاه‌ها آن را «مسدود» کنید.');
      }
      const orphan = arr(cfg.devices).filter((d) => d.group != null
        && !arr(cfg.groups).some((g) => g.id === d.group));
      if (orphan.length) {
        add('config', 'error', `${orphan.length} دستگاه به گروه ناموجود وصل است.`, 'گروه دستگاه را در بخش دستگاه‌ها اصلاح و اعمال کنید.');
      }
    }
    if (!Array.isArray(src.aliveWans)) {
      add('network', 'warning', 'سلامت خط‌ها در دسترس نیست (UNAVAILABLE)؛ وصل بودن اینترنت ادعا نمی‌شود.', 'وضعیت را تازه کنید.');
    } else if (!src.aliveWans.length) {
      add('network', 'error', 'هیچ خط سالمی نیست.', 'مودم/فیبر/DSL و کابل‌ها را بررسی کنید.');
    }
    if (cfg && arr(cfg.rules).some((r) => r.action === 'vpn') && !Array.isArray(src.upTunnels)) {
      add('network', 'warning', 'وضعیت تونل‌ها در دسترس نیست (UNAVAILABLE)؛ مسیر دستگاه‌های VPN نامشخص است.', 'وضعیت تونل‌ها را تازه کنید.');
    }
    if (!isObj(src.usage)) {
      add('runtime', 'warning', 'دادهٔ مصرف در دسترس نیست (UNAVAILABLE)؛ سهمیه‌ها UNKNOWN‌اند، صفر نیستند.', 'چند لحظه بعد وضعیت را تازه کنید.');
    }
    const events = Array.isArray(src.events) ? src.events.map(classifyEvent) : null;
    if (!events) {
      add('runtime', 'warning', 'فهرست رویدادها در دسترس نیست (UNAVAILABLE).', 'مرکز رویداد را تازه‌سازی کنید.');
    }
    const byCategory = {}; const bySeverity = {};
    for (const e of events ?? []) {
      byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
      bySeverity[e.severity] = (bySeverity[e.severity] ?? 0) + 1;
    }
    return {
      labOnly: true, secretSafe: true,
      findings, events: events ?? UNAVAILABLE,
      eventCounts: events ? { total: events.length, byCategory, bySeverity } : UNAVAILABLE,
    };
  }

  return Object.freeze({
    UNAVAILABLE, UNKNOWN, DIAG_CATEGORIES, CATEGORY_FA,
    redactText, usageView, effectiveDevicePolicy, unknownGuestPolicy, capOf, orderedRules,
    expandGroupRule, classifyEvent, diagnosticsSummary,
  });
}));
