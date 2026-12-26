// HN-N3 persistent panel additions — snippet for product/gateway/core/panel.js
// (wire-push integration tab). LAB_ONLY, FA/RTL, no fake live data.
//
// INTEGRATION (inside panel.js's IIFE, after `productState` is declared and
// before `views`): paste this whole factory, then instantiate once:
//
//   const persistentPanel = createPersistentPanel({
//     h, table, empty, api, act, admin, say, errors, fmtDate, size, i18n,
//     getStatus: () => status, isBusy: () => busy, draw: () => draw(),
//   });
//
// Then replace the body of the existing `integration` view with:
//
//   integration: ['یکپارچه‌سازی VPN و شبکه', () =>
//     persistentPanel.cards(productState.persistent ??= {})],
//
// That replaces (does not duplicate) the current read-only vpnCard / wanCard /
// evCard. No panel.html / panel.css change is required: only existing classes
// (.card .row .dim .ok .bad .unknown .primary .danger .scroll) plus native
// <meter> are used. No new endpoint is invented; see INTEGRATION_NOTES_FA.md
// for the exact route/op contract and what the backend still owes.
//
// Honesty rules enforced here:
//  - Missing data is UNAVAILABLE/UNKNOWN, never 0, never "healthy", never LIVE.
//  - LIVE is shown only when the server itself reports provenance:'LIVE',
//    and always next to the environment label (LAB today).
//  - A mutating action is announced as done only after re-reading server
//    state and verifying the expected effect; otherwise VERIFY_FAILED.
//  - Subscription auto-refresh stays disabled while the server reports it
//    unsupported (supportedOps / FETCHER_REQUIRED); manual paste-import in
//    the VPN tab remains the working path. Nothing is fetched by the panel.
'use strict';

function createPersistentPanel(deps) {
  const { h, table, empty, api, act, admin, say, fmtDate, size, i18n } = deps;
  const getStatus = deps.getStatus ?? (() => null);
  const isBusy = deps.isBusy ?? (() => false);
  const draw = deps.draw ?? (() => {});
  const confirmFn = deps.confirm ?? ((t) => globalThis.confirm(t));
  const faNum = (v) => (i18n?.toPersianDigits ? i18n.toPersianDigits(v) : String(v));
  const ltr = (v) => h('bdi', { dir: 'ltr' }, String(v));

  // Error codes the panel.js `errors` map does not cover (or covers with a
  // different meaning: dispatch UNKNOWN_TUNNEL = no runtime registered, not
  // the config-rule meaning in panel.js). Attached as e.messageFa, which
  // act() already prefers over its own map.
  const errorFa = {
    FETCHER_REQUIRED: 'به‌روزرسانی خودکار اشتراک از سرور پشتیبانی نمی‌شود (UNAVAILABLE)؛ متن اشتراک را دستی در بخش VPN وارد کنید. چیزی تازه‌سازی نشد.',
    UNKNOWN_TUNNEL: 'برای این تونل فرایند اجرایی ثبت نشده است (UNAVAILABLE)؛ شروع/توقف انجام نشد و فرایندی ساخته نمی‌شود.',
    UNKNOWN_SOURCE: 'منبع اشتراک انتخاب‌شده پیدا نشد؛ فهرست را تازه‌سازی کنید.',
    OPERATION_TIMEOUT: 'سرویس VPN به‌موقع پاسخ نداد؛ انجام‌شدن عملیات تأیید نشده است. وضعیت را تازه‌سازی و بررسی کنید.',
    RUNTIME_UNAVAILABLE: 'موتور تونل در دسترس نیست (UNAVAILABLE)؛ عملیات انجام نشد.',
    TOO_MANY_REQUESTS: 'درخواست‌ها زیاد بود؛ کمی صبر کنید و دوباره تلاش کنید.',
    REFRESH_FAILED: 'تازه‌سازی اشتراک ناموفق بود؛ پروفایل‌های قبلی دست نخورده‌اند.',
    VERIFY_FAILED: 'عملیات فرستاده شد ولی اثرش در وضعیت سرور تأیید نشد؛ موفقیت اعلام نمی‌شود.',
  };
  const translate = (e) => {
    if (e && !e.messageFa && errorFa[e.message]) e.messageFa = errorFa[e.message];
    return e;
  };

  const dispatch = async (op, input) => {
    try {
      const r = await api('vpn/dispatch', { op, input });
      if (r && r.ok === false) throw Object.assign(Error(r.code ?? r.error ?? 'BAD_RESPONSE'), { messageFa: r.messageFa ?? null });
      return r;
    } catch (e) { throw translate(e); }
  };

  // Per-section load: one failing endpoint must not blank the others
  // (the current integration tab loads sequentially all-or-nothing).
  // state: caller-owned plain object, e.g. productState.persistent.
  async function load(state) {
    if (state.loading) return state;
    state.loading = true;
    const jobs = {
      vpn: () => api('vpn/overview'),
      wan: () => api('wan'),
      bonding: () => api('bonding'),
      health: () => api('health'),
      modem: () => api('modem'),
      events: () => api('events?pageSize=20'),
    };
    const settled = await Promise.allSettled(Object.values(jobs).map((f) => f()));
    state.errors = {};
    Object.keys(jobs).forEach((k, i) => {
      if (settled[i].status === 'fulfilled') state[k] = settled[i].value;
      else { state[k] = null; state.errors[k] = settled[i].reason?.message ?? 'BAD_RESPONSE'; }
    });
    state.loading = false;
    state.loaded = true;
    state.loadedAt = new Date().toISOString();
    return state;
  }

  const sectionState = (state, key, label) => {
    if (state[key]) return null;
    if (state.loading || !state.loaded) return empty('در حال بارگذاری ' + label + '…');
    return h('p', { class: 'unknown', role: 'status' },
      label + ' در دسترس نیست (UNAVAILABLE'
      + (state.errors?.[key] ? ' · ' + state.errors[key] : '')
      + ')؛ مقداری ساخته نمی‌شود.');
  };
  const unknown = () => h('span', { class: 'unknown' }, 'نامشخص (UNKNOWN)');
  const provFa = (p) => ({
    LIVE: 'زنده (LIVE)', STALE: 'قدیمی/آزمایشگاهی (STALE)',
    UNAVAILABLE: 'در دسترس نیست (UNAVAILABLE)', LAB: 'آزمایشگاهی (LAB)',
  }[p] ?? 'نامشخص (UNKNOWN)');
  const dateOrUnknown = (v) => (v == null || v === '' ? unknown() : fmtDate(v));
  const msOrUnknown = (v) => (Number.isFinite(v) && v > 0 ? fmtDate(v) : unknown());
  const bytesOrUnknown = (v) => (Number.isFinite(v) && v >= 0 ? size(v) : unknown());
  const supported = (state, op) =>
    state.vpn?.supportedOps?.find((o) => o.op === op)?.supported;

  // Run a mutation through panel.js act() (busy lock + FA error surface),
  // then re-read state and verify before any success message.
  async function mutate(state, fn, verify, doneText) {
    const ok = await act(async () => {
      await fn();
      await load(state);
      if (verify && !verify(state)) throw translate(Error('VERIFY_FAILED'));
      return null; // never let act() treat a dispatch envelope as config
    }, doneText);
    draw();
    return ok;
  }

  /* ---------------- subscription refresh ---------------- */
  function subscriptionCard(state) {
    const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'اشتراک‌ها و تازه‌سازی'), body);
    const blocked = sectionState(state, 'vpn', 'دادهٔ اشتراک‌ها');
    if (blocked) return card(blocked);
    const subs = Array.isArray(state.vpn.subscriptions) ? state.vpn.subscriptions : null;
    const refreshSupported = supported(state, 'refreshSubscription');
    const rows = (subs ?? []).map((s) => [
      ltr(s.sourceId ?? '؟'),
      s.enabled === false ? 'غیرفعال' : 'فعال',
      Number.isFinite(s.nodeCount) ? faNum(s.nodeCount) : unknown(),
      msOrUnknown(s.lastSuccessMs),
      msOrUnknown(s.lastAttemptMs),
      Number.isFinite(s.consecutiveFailures) && s.consecutiveFailures > 0
        ? h('span', { class: 'bad' }, faNum(s.consecutiveFailures) + ' خطای پیاپی')
        : faNum(0),
      s.expired ? h('span', { class: 'bad' }, 'منقضی') : '—',
      admin()
        ? h('button', {
            type: 'button', disabled: isBusy() || state.loading || refreshSupported === false,
            'aria-label': 'تازه‌سازی اشتراک ' + (s.sourceId ?? ''),
            title: refreshSupported === false ? errorFa.FETCHER_REQUIRED : '',
            onclick: async () => {
              if (!confirmFn('اشتراک «' + s.sourceId + '» از سرور تازه‌سازی شود؟ پروفایل‌ها ممکن است عوض شوند.')) return;
              const before = s.lastSuccessMs ?? null;
              await mutate(state,
                () => dispatch('refreshSubscription', { sourceId: s.sourceId }),
                (st) => {
                  const now = st.vpn?.subscriptions?.find((x) => x.sourceId === s.sourceId);
                  return !!now && Number.isFinite(now.lastSuccessMs) && now.lastSuccessMs !== before;
                },
                'اشتراک تازه‌سازی و در وضعیت سرور تأیید شد.');
            },
          }, 'تازه‌سازی')
        : '',
    ]);
    return card([
      subs === null
        ? h('p', { class: 'unknown' }, 'فهرست اشتراک‌ها از سرور نیامده است (UNAVAILABLE).')
        : subs.length
          ? table(['منبع', 'وضعیت', 'گره‌ها', 'آخرین موفقیت', 'آخرین تلاش', 'خطاها', 'انقضا', ''], rows)
          : empty('اشتراکی ثبت نشده است؛ متن اشتراک را در بخش VPN دستی وارد کنید.'),
      refreshSupported === false
        ? h('p', { class: 'dim' }, 'به‌روزرسانی خودکار از سرور پشتیبانی نمی‌شود (UNAVAILABLE)؛ دکمه‌ها غیرفعال‌اند و متن را باید دستی در بخش VPN وارد کنید. پنل هیچ آدرسی را خودش واکشی نمی‌کند.')
        : refreshSupported === undefined
          ? h('p', { class: 'dim' }, 'پشتیبانی سرور از تازه‌سازی خودکار نامشخص است (UNKNOWN)؛ اگر سرور رد کند، خطا نمایش داده می‌شود و موفقیت اعلام نمی‌شود.')
          : null,
      state.vpn.ledger
        ? h('p', { class: 'dim' }, state.vpn.ledger.persistence === 'in-memory'
            ? 'دفتر مصرف فقط در حافظه است و با ری‌استارت پاک می‌شود؛ پایدار (persistent) نیست.'
            : 'ماندگاری دفتر مصرف: ' + (state.vpn.ledger.persistence ?? 'نامشخص (UNKNOWN)'))
        : null,
    ]);
  }

  /* ---------------- profile select ---------------- */
  function profileCard(state) {
    const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'انتخاب پروفایل تونل'), body);
    const blocked = sectionState(state, 'vpn', 'دادهٔ پروفایل‌ها');
    if (blocked) return card(blocked);
    const v = state.vpn;
    const profiles = Array.isArray(v.profiles) ? v.profiles : null;
    const active = v.tunnelHealth?.activeSelection ?? null;
    const activeId = active?.profileId ?? null;
    const chosen = state.selectedProfileId ?? activeId;
    const healthFa = (p) => {
      const s = String(p.health?.status ?? p.healthState ?? '').toUpperCase();
      if (!s || s === 'UNKNOWN') return unknown();
      const cls = s === 'HEALTHY' ? 'ok' : (s === 'DOWN' || s === 'FAILED' || s === 'UNHEALTHY') ? 'bad' : 'unknown';
      return h('span', { class: cls }, s);
    };
    const rows = (profiles ?? []).slice(0, 50).map((p) => {
      const id = p.profileId ?? p.id ?? null;
      return [
        h('input', {
          type: 'radio', name: 'persistent-profile', disabled: !admin() || p.enabled === false || id == null,
          checked: id != null && id === chosen,
          'aria-label': 'انتخاب پروفایل ' + (p.displayName ?? p.name ?? id ?? ''),
          onchange: () => { state.selectedProfileId = id; draw(); },
        }),
        (p.displayName ?? p.name ?? id ?? '؟') + (id != null && id === activeId ? ' · فعال فعلی' : ''),
        ltr(p.protocol ?? '؟'),
        p.server ? ltr(p.server + (p.port ? ':' + p.port : '')) : unknown(),
        healthFa(p),
        p.enabled === false ? 'غیرفعال' : 'فعال',
      ];
    });
    const busyNow = isBusy() || state.loading;
    return card([
      h('p', { class: 'dim' },
        'انتخاب فعال: ' + (activeId ? '' : 'هیچ‌کدام/نامشخص (UNKNOWN)'),
        activeId ? ltr(activeId) : null,
        v.tunnelHealth?.selectionReason?.reason
          ? ' · دلیل: ' + v.tunnelHealth.selectionReason.reason : '',
        ' · سلامت پروفایل از پروب است؛ عبور واقعی ترافیک تأیید نشده است.'),
      profiles === null
        ? h('p', { class: 'unknown' }, 'فهرست پروفایل‌ها از سرور نیامده است (UNAVAILABLE).')
        : profiles.length
          ? table(['انتخاب', 'پروفایل', 'پروتکل', 'سرور', 'سلامت پروب', 'وضعیت'], rows)
          : empty('پروفایلی وارد نشده است.'),
      profiles && profiles.length > 50
        ? h('p', { class: 'dim' }, 'فقط ۵۰ پروفایل اول نمایش داده می‌شود (از ' + faNum(profiles.length) + ').') : null,
      admin() && profiles?.length
        ? h('div', { class: 'row' },
            // Manual pick = setManualOverride. selectProfile takes no
            // profileId in the contract; it re-runs automatic selection.
            h('button', {
              type: 'button', class: 'primary', disabled: busyNow || chosen == null || chosen === activeId,
              onclick: async () => {
                if (!confirmFn('پروفایل انتخاب‌شده به‌صورت دستی فعال شود؟ انتخاب خودکار تا لغو دستی کنار می‌رود.')) return;
                await mutate(state,
                  () => dispatch('setManualOverride', { profileId: chosen }),
                  (st) => st.vpn?.tunnelHealth?.activeSelection?.profileId === chosen,
                  'پروفایل دستی فعال و در وضعیت سرور تأیید شد.');
              },
            }, 'فعال‌کردن دستی انتخاب‌شده'),
            h('button', {
              type: 'button', disabled: busyNow,
              onclick: async () => {
                await mutate(state,
                  async () => {
                    await dispatch('setManualOverride', { profileId: null });
                    await dispatch('selectProfile', {});
                  },
                  (st) => !!st.vpn?.tunnelHealth?.activeSelection?.profileId,
                  'انتخاب خودکار انجام و پروفایل فعال در وضعیت سرور تأیید شد.');
                state.selectedProfileId = null; draw();
              },
            }, 'بازگشت به انتخاب خودکار'))
        : admin() ? null : h('p', { class: 'dim' }, 'انتخاب پروفایل فقط برای مدیر است.'),
    ]);
  }

  /* ---------------- tunnel start / stop / restart ---------------- */
  function tunnelCard(state) {
    const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'فرایند تونل‌ها (شروع/توقف/ری‌استارت)'), body);
    const blocked = sectionState(state, 'vpn', 'دادهٔ فرایند تونل‌ها');
    if (blocked) return card(blocked);
    const tunnels = state.vpn.processHealth?.tunnels;
    if (!Array.isArray(tunnels) || !tunnels.length) {
      return card([
        h('p', { class: 'unknown' }, 'هیچ فرایند تونلی ثبت نشده است (UNAVAILABLE)؛ دکمه‌ای ساخته نمی‌شود و شروع تونل از این پنل ممکن نیست.'),
        h('p', { class: 'dim' }, 'تونل‌های بخش VPN فقط تنظیمات‌اند و به‌معنای فرایند در حال اجرا نیستند.'),
      ]);
    }
    const transitional = ['STARTING', 'CONNECTING', 'STOPPING', 'RECONNECTING'];
    const running = ['CONNECTED', 'DEGRADED'];
    const stateFa = (s) => ({
      CONNECTED: 'متصل', DEGRADED: 'متصل با افت کیفیت', STOPPED: 'متوقف',
      FAILED: 'ناموفق', STARTING: 'در حال شروع', CONNECTING: 'در حال اتصال',
      STOPPING: 'در حال توقف', RECONNECTING: 'در حال اتصال دوباره',
    }[s] ?? null);
    const action = (t, op, label, cls) => h('button', {
      type: 'button', class: cls ?? '', 'aria-label': label + ' تونل ' + t.id,
      disabled: isBusy() || state.loading || transitional.includes(t.state)
        || (op === 'startTunnel' && running.includes(t.state))
        || (op !== 'startTunnel' && !running.includes(t.state)),
      onclick: async () => {
        if (op !== 'startTunnel' && !confirmFn(label + ' تونل «' + t.id + '» انجام شود؟ اتصال فعلی قطع می‌شود.')) return;
        await mutate(state,
          () => dispatch(op, { tunnelId: t.id }),
          (st) => {
            const now = st.vpn?.processHealth?.tunnels?.find((x) => x.id === t.id);
            if (!now) return false;
            return op === 'stopTunnel'
              ? now.state === 'STOPPED'
              : running.includes(now.state) || transitional.includes(now.state);
          },
          label + ' تونل انجام و وضعیت تازه از سرور خوانده شد؛ سلامت ترافیک جداگانه سنجیده می‌شود.');
      },
    }, label);
    return card([
      h('p', { class: 'dim' }, 'منشأ دادهٔ فرایند: ' + provFa(state.vpn.processHealth.provenance)
        + ' · وضعیت فرایند، سلامت عبور ترافیک را ثابت نمی‌کند.'),
      table(['تونل', 'موتور', 'وضعیت فرایند', 'آخرین خطا', 'عملیات'],
        tunnels.map((t) => [
          ltr(t.id), ltr(t.engine ?? '؟'),
          stateFa(t.state)
            ? h('span', { class: running.includes(t.state) ? 'ok' : t.state === 'FAILED' ? 'bad' : 'unknown' },
                stateFa(t.state) + ' (' + t.state + ')')
            : unknown(),
          t.lastError ? ltr(t.lastError) : '—',
          admin()
            ? h('div', { class: 'row' },
                action(t, 'startTunnel', 'شروع'),
                action(t, 'stopTunnel', 'توقف', 'danger'),
                action(t, 'restartTunnel', 'ری‌استارت'))
            : 'فقط مدیر',
        ])),
    ]);
  }

  /* ---------------- quota / usage per device ---------------- */
  // Source: GET /api/status -> config.devices[] {dailyBytes, monthlyBytes}
  // (0 = unlimited) and usage.today/thisMonth['d'+id] = [upBytes, downBytes]
  // (same shape the status tab reads). A missing usage entry is UNKNOWN,
  // never rendered as zero — unlike the status tab's [0,0] default.
  function quotaCard(state) {
    const status = getStatus();
    const devices = status?.config?.devices;
    const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'سهمیه و مصرف هر دستگاه'), body);
    if (!Array.isArray(devices)) {
      return card(h('p', { class: 'unknown' }, 'فهرست دستگاه‌ها از سرور نیامده است (UNAVAILABLE)؛ مصرفی ساخته نمی‌شود.'));
    }
    if (!devices.length) return card(empty('برای دیدن سهمیه، اول در بخش «دستگاه‌ها» دستگاه اضافه کنید.'));
    const usageOf = (period, id) => {
      const v = status.usage?.[period]?.['d' + id];
      return Array.isArray(v) && v.length >= 2 && v.every((n) => Number.isFinite(n) && n >= 0)
        ? { up: v[0], down: v[1], total: v[0] + v[1] } : null;
    };
    const cell = (used, limit, label) => {
      if (!used) return unknown();
      if (!Number.isFinite(limit) || limit <= 0) {
        return h('span', {}, size(used.total), ' · بدون سقف');
      }
      const pct = Math.min(999, Math.round((used.total / limit) * 100));
      const cls = used.total >= limit ? 'bad' : pct >= 80 ? 'unknown' : 'ok';
      const word = used.total >= limit ? 'سهمیه تمام شده' : pct >= 80 ? 'نزدیک سقف' : 'در محدوده';
      return h('span', {},
        size(used.total), ' از ', size(limit), ' (', faNum(pct), '٪) ',
        h('meter', {
          min: '0', max: String(limit), value: String(Math.min(used.total, limit)),
          dir: 'ltr', 'aria-label': label + ': ' + pct + ' درصد سهمیه مصرف شده',
        }),
        ' ', h('span', { class: cls }, word),
        used.total < limit ? ' · باقی‌مانده: ' : '', used.total < limit ? size(limit - used.total) : '');
    };
    return card([
      status.usage
        ? null
        : h('p', { class: 'unknown' }, 'دادهٔ مصرف از سرور نیامده است (UNAVAILABLE)؛ صفر فرض نمی‌شود.'),
      table(['دستگاه', 'امروز (دانلود/آپلود)', 'سهمیهٔ روزانه', 'این ماه (دانلود/آپلود)', 'سهمیهٔ ماهانه'],
        devices.map((d) => {
          const day = usageOf('today', d.id);
          const month = usageOf('thisMonth', d.id);
          const pair = (u) => (u ? h('span', {}, size(u.down), ' / ', size(u.up)) : unknown());
          return [d.name ?? ('دستگاه ' + d.id), pair(day),
            cell(day, d.dailyBytes, 'سهمیهٔ روزانهٔ ' + (d.name ?? d.id)), pair(month),
            cell(month, d.monthlyBytes, 'سهمیهٔ ماهانهٔ ' + (d.name ?? d.id))];
        })),
      h('p', { class: 'dim' }, 'صفر در تنظیمات یعنی بدون سقف. سهمیهٔ گروه بین اعضا مشترک است و اینجا دوباره شمرده نمی‌شود. ویرایش سقف‌ها در بخش «دستگاه‌ها» و از مسیر تراکنش تنظیمات است.'),
    ]);
  }

  /* ---------------- WAN / bonding / health / modem ---------------- */
  function wanBondingCard(state) {
    const body = [];
    const wanBlocked = sectionState(state, 'wan', 'دادهٔ خط‌های اینترنت (WAN)');
    if (wanBlocked) body.push(wanBlocked);
    else {
      const w = state.wan;
      const wans = Array.isArray(w.wans) ? w.wans : [];
      body.push(h('p', {},
        'منشأ دادهٔ WAN: ', h('span', { class: w.provenance === 'LIVE' ? 'ok' : 'unknown' }, provFa(w.provenance)),
        ' · محیط: ' + (w.environment ?? 'LAB')
        + (w.provenance === 'LIVE' && (w.environment ?? 'LAB') === 'LAB'
          ? ' — این LIVE آزمایشگاهی است، نه مودم واقعی.' : '')));
      body.push(wans.length
        ? table(['خط', 'سلامت', 'تأخیر', 'دریافت', 'ارسال', 'منشأ', 'مشاهده'],
            wans.map((x) => [
              x.name ?? ltr(x.id ?? '؟'),
              !x.health || x.health === 'UNKNOWN' ? unknown()
                : h('span', { class: x.health === 'HEALTHY' ? 'ok' : x.health === 'DOWN' ? 'bad' : 'unknown' }, x.health),
              Number.isFinite(x.latencyMs) ? ltr(x.latencyMs.toFixed(1) + ' ms') : unknown(),
              bytesOrUnknown(x.rxBytes), bytesOrUnknown(x.txBytes),
              provFa(x.provenance), dateOrUnknown(x.observedAt),
            ]))
        : h('p', { class: 'unknown' }, 'دادهٔ WAN در دسترس نیست (UNAVAILABLE)؛ خطی ساخته نمی‌شود.'));
      if (Array.isArray(w.warnings) && w.warnings.length) {
        body.push(h('p', { class: 'dim' }, 'هشدارهای WAN: ', ltr(w.warnings.join('، '))));
      }
    }

    const bondBlocked = sectionState(state, 'bonding', 'دادهٔ ترکیب خط‌ها (Bonding)');
    if (bondBlocked) body.push(bondBlocked);
    else {
      // GET /api/bonding returns the bonding-contract value directly:
      // {availability, mode, health, mptcp, kernel, kernelProvenance, modes}
      // — there is no `.status` field (the old tab read one and always
      // showed «نامشخص»).
      const b = state.bonding;
      const avail = b.availability ?? 'UNKNOWN';
      body.push(h('h3', {}, 'ترکیب خط‌ها (Bonding)'));
      body.push(avail === 'unavailable'
        ? h('p', { class: 'unknown' }, 'Bonding در دسترس نیست (UNAVAILABLE)؛ ترکیب سرعتی ادعا نمی‌شود.')
        : h('p', {},
            'دسترسی: ' + (avail === 'available' ? 'موجود' : avail === 'lab-only' ? 'فقط آزمایشگاهی (LAB)' : 'نامشخص (UNKNOWN)'),
            ' · روش: ', b.mode && b.mode !== 'UNKNOWN' ? ltr(b.mode) : unknown(),
            ' · سلامت: ' + (b.health && b.health !== 'UNKNOWN' ? b.health : 'نامشخص (UNKNOWN)'),
            ' · MPTCP: ' + (b.mptcp?.capable === true ? 'پشتیبانی می‌شود'
              : b.mptcp?.capable === false ? 'پشتیبانی نمی‌شود' : 'نامشخص (UNKNOWN)'),
            b.verifiedTrueBonding ? ' · ترکیب واقعی تأیید شده است.' : ' · ترکیب واقعی تأیید نشده است.'));
      // Observer contract (hn_mptcp_observer): subflow paths never prove
      // per-path payload, so the label stays UNVERIFIED.
      body.push(h('p', { class: 'unknown' },
        'مشاهده‌گر MPTCP: ', ltr(b.observer?.status ?? 'UNVERIFIED'),
        b.observer?.reason ? ' · ' + '' : '', b.observer?.reason ? ltr(b.observer.reason) : '',
        Array.isArray(b.observer?.paths) && b.observer.paths.length
          ? ' · مسیرها: ' + b.observer.paths.map((x) => x.wanId).join('، ') : '',
        ' — عبور داده از هر خط ثابت نشده است.'));
      body.push(h('p', { class: 'dim' },
        'کرنل: ', b.kernel?.version ? ltr(b.kernel.version) : unknown(),
        ' · منشأ کرنل: ' + provFa(b.kernelProvenance),
        Array.isArray(b.modes) && b.modes.length ? ' · روش‌های شناخته‌شده: ' : '',
        Array.isArray(b.modes) && b.modes.length ? ltr(b.modes.join('، ')) : ''));
    }

    const healthBlocked = sectionState(state, 'health', 'سلامت کلی');
    body.push(healthBlocked ?? h('p', {},
      'سلامت کلی: ' + (state.health.overall ?? 'UNKNOWN')
      + ' (سالم‌بودن فرایند، سلامت شبکه را ثابت نمی‌کند) · محیط آزمایشگاهی (LAB_ONLY).'));

    const modemBlocked = sectionState(state, 'modem', 'دادهٔ مودم');
    if (modemBlocked) body.push(modemBlocked);
    else {
      const m = state.modem;
      body.push(h('p', { class: 'dim' },
        'مودم D5H-EA62: داده تاریخی است و LIVE نیست · ZLT X28: '
        + (m.x28?.provenance === 'UNAVAILABLE' || !m.x28
          ? 'در دسترس نیست (UNAVAILABLE)' : provFa(m.x28.provenance))
        + (m.note ? ' · ' + m.note : '')));
    }
    return h('div', { class: 'card' }, h('h2', {}, 'خط‌ها، Bonding، سلامت و مودم'), body);
  }

  /* ---------------- events ---------------- */
  function eventsCard(state) {
    const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'رویدادها'), body);
    const blocked = sectionState(state, 'events', 'رویدادها');
    if (blocked) return card(blocked);
    const events = Array.isArray(state.events.events) ? state.events.events : null;
    if (events === null) return card(h('p', { class: 'unknown' }, 'فهرست رویدادها از سرور نیامده است (UNAVAILABLE).'));
    if (!events.length) return card(empty('رویدادی ثبت نشده است.'));
    const sevCls = (s) => (s === 'error' ? 'bad' : s === 'warning' ? 'unknown' : 'dim');
    return card([
      state.events.summary
        ? h('p', { class: 'dim' }, 'خلاصه: ', ltr(JSON.stringify(state.events.summary))) : null,
      table(['زمان', 'دسته', 'شدت', 'پیام'],
        events.slice().reverse().map((e) => [
          dateOrUnknown(e.at), e.category ?? unknown(),
          h('span', { class: sevCls(e.severity) }, e.severity ?? 'info'),
          h('bdi', {}, e.message ?? e.event ?? '؟'),
        ])),
    ]);
  }

  function cards(state) {
    if (!state.loaded && !state.loading) {
      // Fire-and-forget first load; do not hijack panel.js `busy`
      // (that would block status polling and act()).
      load(state).then(draw).catch(() => draw());
    }
    return [
      h('div', { class: 'row', 'aria-live': 'polite' },
        h('button', {
          type: 'button', disabled: state.loading || isBusy(),
          onclick: async () => { await load(state); draw(); say('وضعیت یکپارچه‌سازی از سرور تازه خوانده شد.'); },
        }, state.loading ? 'در حال بارگذاری…' : 'تازه‌سازی همه'),
        state.loadedAt
          ? h('span', { class: 'dim' }, 'آخرین خواندن از سرور: ' + fmtDate(state.loadedAt)
              + ' — دادهٔ زندهٔ مودم نیست (LAB).')
          : h('span', { class: 'dim' }, 'هنوز از سرور خوانده نشده است.')),
      subscriptionCard(state),
      profileCard(state),
      tunnelCard(state),
      quotaCard(state),
      wanBondingCard(state),
      eventsCard(state),
    ];
  }

  return { cards, load, dispatch };
}

if (typeof module === 'object' && module.exports) module.exports = { createPersistentPanel };
