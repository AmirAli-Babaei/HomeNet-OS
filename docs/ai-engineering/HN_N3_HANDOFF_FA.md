# HN-N3 — پشتیبان معتبر (Authoritative Backup) — تحویل

> LAB_ONLY. هیچ تماس با مودم واقعی، هیچ فلش/Restore روی سخت‌افزار. شاخه: `fix/hn-n3-authoritative-backup`، مبنا main.

## ریشه مشکل (تأییدشده در سورس)
`core-host.cjs` مسیرهای `backup-export` و `backup-preview` ورودی `entries`/`currentEntries` را از مرورگر می‌گرفتند و پنل `status.config` (آخرین وضعیت شناخته‌شده تب) را می‌فرستاد. یعنی بکاپ و Diff می‌توانستند بر اساس Draft/تب قدیمی باشند، نه تنظیمات فعال Gateway.

## اصلاح
- `GET /api/config/active` (viewer+): schemaVersion، revision، digest، validation، applyStatus؛ برای viewer رازها حذف‌شده، برای admin کامل.
- `POST /api/backup-export` (admin): فقط از تنظیمات فعال Backend (`status` مهمان)؛ ارسال `entries` از کلاینت → `400 CLIENT_ENTRIES_NOT_ACCEPTED`. باندل شامل `meta.configRevision/configSchema/configDigest/source=active-configuration` و SHA-256 روی کل payload؛ رازها حذف‌شده (`containsSecrets:false`).
- `POST /api/backup-preview` (admin): Diff نسبت به تنظیمات فعال فعلی؛ `currentEntries` رد می‌شود. خروجی: added/removed/modified/unchanged با مسیر و مقدار ماسک‌شده راز، warnings، currentRevision/backupRevision، affectedSubsystems. باندل خراب → 422.
- `POST /api/backup-restore` (admin): `confirm:true` اجباری، `expectedRevision` برای Optimistic Concurrency (تعارض → `409 REVISION_CONFLICT`)، اعتبارسنجی کامل قبل از Apply، حفظ رازهای فعلی که در باندل نیستند، قفل هم‌زمانی (`409 OPERATION_IN_PROGRESS`) مشترک با apply/restore، شکست Apply → وضعیت فعال دست‌نخورده و `rolledBack:true`.
- ماژول `product/gateway/config-backup.cjs`: digest، موتور Diff (تودرتو/آرایه ترتیب‌حساس/null در برابر نبودن/ماسک راز)، اعتبارسنجی کانفیگ (schema، دستگاه تکراری، حالت WAN)، Preview و ادغام راز.
- `backup.cjs`: پشتیبانی `meta` در digest؛ باندل‌های قدیمی بدون meta همچنان معتبرند. SHA-256 فقط Integrity است، نه اثبات منبع.
- اعتبارسنجی درخواست: فیلد ناشناخته → 400، JSON خراب → 400، Content-Type اشتباه → 415، بدنه بزرگ → 413، مسیر ناشناخته → 404، بدون احراز → 401، viewer در عملیات admin → 403.
- پنل فارسی/RTL: صادرات بدون payload کلاینت، پیش‌نمایش Diff با هشدار و revisionها، دکمه Restore فقط بعد از Preview موفق و با تأیید صریح، پیام تعارض revision.

## تست‌ها
- `node --test product/gateway/config-backup.test.cjs product/gateway/backup.test.cjs`
- `node --test product/gateway/core/core-host-backup.test.cjs` (HTTP واقعی روی 127.0.0.1 با مهمان جعلی: RBAC، تعارض، دست‌کاری digest، تزریق شکست، هم‌زمانی، اعتبارسنجی درخواست)

## محدودیت‌ها / کار بعدی
- باندل بدون راز است؛ Restore رازهای فعلی را حفظ می‌کند ولی رازِ دستگاه دیگر را منتقل نمی‌کند. بکاپ رمزنگاری‌شده کامل هنوز پیاده نشده.
- امضای باندل (Ed25519) هنوز نیست؛ SHA-256 به‌تنهایی اصالت منبع را ثابت نمی‌کند.
- تست مرورگر E2E در این محیط اجرا نشد؛ تست HTTP و Unit جای آن را گرفته‌اند.
- Merge فقط با تأیید انسانی (طبق مأموریت HN-N3 و AGENTS.md).

- `GET /api/audit` (admin): لاگ حسابرسی حافظه‌ای رویدادهای backup-export/preview/restore بدون راز (حداکثر ۲۰۰ رویداد).

## Stretch (ادامه HN-N3)
- `GET /api/config/history` (viewer+): تاریخچه نسخه‌ها + آخرین نسخه مطمئن (LKG)؛ هنگام pending، LKG نسخه قبلی تاریخچه است؛ محتوای کانفیگ قدیمی اگر مهمان بدهد فقط redacted، وگرنه `UNAVAILABLE` (ساخته نمی‌شود).
- `POST /api/backup-compatibility` (admin): بررسی سازگاری بدون تغییر وضعیت — integrity SHA-256، schema بسته/کانفیگ، اعتبارسنجی، digest متا، هشدار revision قدیمی/نبود راز؛ بسته رمزنگاری‌شده ناسازگار اعلام می‌شود.
- `GET /api/diagnostics/export` (admin): بسته تشخیصی بدون راز (revision/digest/تاریخچه/خلاصه دستگاه/audit/کانفیگ redacted)؛ `containsSecrets:false`.
- `GET /api/devices` (viewer+): فهرست دستگاه و خلاصه سیاست فقط از کانفیگ فعال؛ وضعیت زنده `UNAVAILABLE` (Mock به‌جای واقعی نیست).
- `redactSecrets`: ماسک کلیدهای راز + لینک‌های vless/vmess/trojan/ss/hysteria2/tuic + UUID + Bearer در هر جای ساختار.
- پنل: نمایش LKG، نتیجه سازگاری در پیش‌نمایش، دکمه بسته تشخیصی، همگام‌سازی چندتبی (BroadcastChannel + focus/visibility؛ پیش‌نویس کثیف هرگز بی‌صدا بازنویسی نمی‌شود و پرچم قدیمی می‌خورد).
- تست: `node --test product/gateway/core/core-host-stretch.test.cjs` (۵ تست)؛ مجموع چهار فایل تست ۳۴ پاس.

## HN-N3B (2026-12-26)
- بازبینی مستقل: نشت راز در بکاپ/Diff/status بیننده، بکاپ «رمزنگاری‌شده» plaintext، meta دروغین، race بین mutationها، rollback تأییدنشده، توکن خالی — همه اصلاح و تست رگرسیون اضافه شد. بکاپ بدون راز صریحاً shareable/configuration-only و fullRecovery:false است.
- ماژول‌های جدید: overview, multiwan, bonding-contract, devices, qos, quota, firewall, dns-policy, vpn-adapter, wifi-cellular, monitoring, rbac, lab-start (+ تست هرکدام).
- API جدید core-host: GET /api/overview|bonding|vpn/overview|monitoring/events|capabilities، POST /api/validate/{multiwan,devices,qos,quota,firewall,dns,wifi} (operator+، هرگز apply نمی‌کند)، نقش operator اضافه شد.
- پنل: Transaction UX کامل (draft/validate/preview/confirm/apply/verify/rollback/LKG)، UNKNOWN/UNAVAILABLE صادقانه، RTL/aria.
- تست: `node --test product/gateway/*.test.cjs product/gateway/core/*.test.cjs` → 132 pass / 0 fail. Browser E2E اجرا نشد (PARTIAL). مهمان QEMU در این درخت نیست؛ lab-start --check صادقانه exit 2 می‌دهد.
- LAB_ONLY؛ merge فقط با تأیید انسانی.

## HN-N3B stretch (2026-12-26)
- ماژول `product/gateway/product.cjs`: جست‌وجوی سراسری روی کانفیگ فعالِ راز-حذف‌شده (تاخوردگی فارسی/عربی، سقف نتیجه، فیلد راز هرگز)، ۹ قالب QoS/DNS/فایروال/سیاست دستگاه با اعتبارسنجی واقعی ماژول‌های موجود (فقط پیش‌نمایش، `applied:false`)، رجیستری قابلیت صادقانه (سخت‌افزار UNKNOWN)، ویزارد راه‌اندازی (پاسخ ← پیش‌نویس معتبر، هرگز apply نمی‌کند)، راهنمای آفلاین/بازیابی، pagination با سقف pageSize=200.
- API: `GET /api/search|templates|capabilities/registry|wizard|help` (viewer+)، `POST /api/templates/preview|wizard/validate` (operator+)، pagination روی `/api/devices` و `/api/monitoring/events`، مسیریابی query-string.
- پنل: تب «راه‌اندازی و قالب‌ها» (جست‌وجو، ویزارد، قالب‌ها، رجیستری) و تب «راهنما و بازیابی» آفلاین؛ دسترسی‌پذیری: skip-link، noscript، `prefers-reduced-motion`، برچسب/فوکوس نتایج، موبایل.
- Smoke آفلاین: `node product/gateway/smoke.cjs` (۱۴ بررسی HTTP روی 127.0.0.1 با مهمان جعلی، بدون مودم/QEMU).
- تست: `node --test product/gateway/*.test.cjs product/gateway/core/*.test.cjs` → 140 pass / 0 fail. Browser E2E اجرا نشد (PARTIAL).
- LAB_ONLY؛ Draft PR #120؛ merge فقط با تأیید انسانی.
