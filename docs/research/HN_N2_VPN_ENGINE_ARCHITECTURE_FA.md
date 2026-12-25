# گزارش معماری و قرارداد یکپارچه‌سازی موتور VPN و Subscription (مأموریت HN-N2)

> **وضعیت:** `LAB_ONLY` — هیچ اتصالی به مودم واقعی یا سرور VPN کاربر برقرار نشده است.  
> **شاخه:** `feat/hn-n2-subscription-selection` (مبنا: `55c2d87` / پس از `3e3f058`).  
> **مالک:** Google Antigravity (Track C / HN-N2). هیچ فایلی از حیطهٔ Codex (`MPTCP`/Bonding/QEMU) یا Muse AI (Backend/Backup/Dashboard) تغییر داده نشده است.

## ۱. یافته‌های حیاتی ممیزی Phase 1 و اصلاحات ریشه‌ای

| شناسه | یافته | شدت | ریشه و اصلاح انجام‌شده |
|---|---|---|---|
| **N2-BUG-1** | **ناسازگاری `pipeline.cjs` با خروجی واقعی `runProbes()`** (`CONFIRMED`) | بحرانی | `pipeline.cjs` خروجی `Map` را مستقیماً عدد فرض می‌کرد (`Number.isFinite(obj) === false`) و همهٔ گره‌های سالم را **مرده** علامت می‌زد. با `probe-contract.cjs` یکپارچه شد تا هم آبجکت ساختاریافته و هم عدد قدیمی پشتیبانی شوند. |
| **N2-BUG-2** | **باگ `Number(null) === 0` در `probe.cjs` و `select.cjs`** (`CONFIRMED`) | بحرانی | مقادیر `null`، `""` یا `false` به‌عنوان **پینگ ۰ میلی‌ثانیه** ثبت و برنده می‌شدند. تابع سخت‌گیرانهٔ `toFiniteNonNeg()` در `probe-contract.cjs` این خطا را به‌طور کامل حذف کرد. |
| **N2-BUG-3** | **نادیده‌گرفتن Packet Loss، Jitter و Freshness در `pipeline.cjs`** (`CONFIRMED`) | بالا | رتبه‌بندی `pipeline.cjs` به `classifyHealth()` + `scoreQuality()` متصل شد؛ اکنون سرور `70ms / 0%` به‌روشنی بر `40ms / 30%` پیروز می‌شود. |
| **N2-BUG-4** | **افتادن بی‌صدا یا عدم پشتیبانی `ws`/`grpc`/`httpupgrade`/`vmess`/`ss` در `config-render.cjs`** (`CONFIRMED`) | بالا | تمام این Transportها و پروتکل‌ها همراه با `alpn`، `xhttp.mode`، `pqv`، `hysteria2 obfs` و `tuic udp_relay_mode` پشتیبانی شدند و موارد ناسازگار صریحاً رد می‌شوند (`XHTTP_REQUIRES_XRAY`, `PQ_REALITY_REQUIRES_XRAY`, `UNSUPPORTED_TRANSPORT`). |
| **N2-BUG-5** | **نبود محدودیت حجم، سقف تعداد گره و URL-safe Base64 در `parse.cjs`** (`CONFIRMED`) | بالا | محدودیت‌های `guardInputSize` (2 MiB)، `maxNodes` (10,000)، پشتیبانی IPv6 bracket، URL-safe Base64 و ثبت مستقل خطاهای هر خط اضافه شد. |
| **N2-BUG-6** | **نبود مدل پروفایل واحد، ID پایدار و قفل هم‌زمانی Refresh** (`CONFIRMED`) | بالا | `profile-model.cjs` (همراه با آداپتور `WireGuard`/`WARP`) و کلاس `SubscriptionLifecycle` (همراه با single-flight lock، حفظ ترجیحات کاربر و LKG) ایجاد شد. |
| **N2-BUG-7** | **نبود Dwell/Cooldown/Recovery و Failover FSM** (`CONFIRMED`) | بالا | `select.cjs` با ۶ حالت انتخاب، ضد-Flap کامل و `FailoverStateMachine` (پیش‌فرض **`fail_closed`**) تکمیل شد؛ خرابی واقعی سرور فعال هرگز پشت Cooldown قفل نمی‌شود. |
| **N2-BUG-8** | **استفاده از `node.raw` در tie-break** (`CONFIRMED`) | متوسط | جایگزینی با `profileId` غیرمحرمانه (`prf_<sha256[:16]>`) یا `host:port`. |

## ۲. ماتریس پشتیبانی پروتکل‌ها و Transportها

| پروتکل / Transport | Parser (`parse.cjs`) | Xray Outbound | sing-box Outbound | وضعیت ایمنی |
|---|---|---|---|---|
| VLESS + TCP/RAW (TLS / REALITY) | ✅ | ✅ | ✅ (با چک نسخه B7) | `ENCRYPTION_REQUIRED`, بدون `allowInsecure` |
| VLESS + XHTTP (`auto`, `packet-up`, `stream-up`, `stream-one`) | ✅ | ✅ | ❌ (`XHTTP_REQUIRES_XRAY`) | Fail-Closed |
| VLESS + PQ REALITY (`pqv`) | ✅ | ✅ (`mldsa65Verify`) | ❌ (`PQ_REALITY_REQUIRES_XRAY`) | Fail-Closed + Redacted |
| VLESS / Trojan + WS / gRPC / HTTPUpgrade | ✅ | ✅ | ✅ | حفظ کامل `path`/`host`/`serviceName`/`alpn` |
| VMess + TLS (TCP/WS/gRPC/HTTPUpgrade) | ✅ | ✅ | ✅ | رد غیررمزنگاری |
| Shadowsocks (SIP002 & Legacy) | ✅ | ✅ | ✅ | رد فاقد رمز |
| Hysteria2 (`obfs`, `alpn`) / TUIC (`udp_relay_mode`) | ✅ | ❌ (`UNSUPPORTED_XRAY_PROTOCOL`) | ✅ | رد پروب TCP گمراه‌کننده (`udp-protocol`) |
| WireGuard / Cloudflare WARP | ✅ (`profile-model.cjs`) | آداپتور مستقل | آداپتور مستقل | رد Hooks، الزام `0.0.0.0/0`، کلید ۳۲ بایتی |

## ۳. قرارداد یکپارچه‌سازی برای Backend و Dashboard (WP15 — بدون Secret)

کلاس `VpnSubscriptionManager` در [`product/subscription/manager.cjs`](../../product/subscription/manager.cjs) این متدهای پایدار را ارائه می‌دهد:
- `listProfiles({ group, country, onlyEnabled, nowMs })` → آرایهٔ `toPublicProfile` (فاقد `raw`، `uuid`، `password`، `pbk`، `sid`)
- `getHealthSummary(nowMs)` → `{ total, counts: { HEALTHY, DEGRADED, UNREACHABLE, UNKNOWN, STALE, DISABLED, INVALID }, lastProbeAtMs }`
- `getCurrentSelection()` → `{ profileId, state, egressAction, reason, switched, lastProbeAtMs, engine, qualityScore, scoreBreakdown }`
- `getAvailableCandidates({ nowMs })`
- `getRefreshStatus()` → `{ sources[], lastRefreshResult }`
- `getValidationErrors()` → خطاهای مستقل هر خط بدون دادهٔ محرمانه
- `getSelectionPolicy()` / `setSelectionPolicy(patch)` / `exportPolicy()` / `importPolicy(json)`
- `setManualOverride(profileIdOrNull, { nowMs })`
- `setProfilePreference(profileId, { enabled, priority, group, country })`
- `getFailoverStatus()` → `{ state, activeProfileId, lastSwitchAtMs, lastReason, switchCount, failPolicy, recentEvents }`
- `getExplainability()` → ترکیب تصمیم، سیاست، FSM و خلاصهٔ سلامت
- `serializeState()` / `restoreState(json)` → ذخیره و بازیابی اتمی تنظیمات غیرمحرمانه (رد schema نامعتبر بدون تخریب وضعیت فعلی)

## ۴. روش بازگشت (Rollback)
تمام تغییرات HN-N2 صرفاً روی شاخهٔ ایزولهٔ `feat/hn-n2-subscription-selection` قرار دارند. برای Rollback کامل بدون تأثیر روی `main`: بستن Draft PR یا `git revert` کمیت‌های این شاخه. هیچ تغییر پایداری روی دیتابیس، مودم یا سرویس عملیاتی ایجاد نشده است.
