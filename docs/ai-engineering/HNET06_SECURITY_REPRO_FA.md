# HNET-06 — گزارش امنیت، تکرارپذیری و CI تیمی

تاریخ: 2026-12-25 | شاخه: `feat/hnet-06-ci-security-repro` | مرتبط با Issue #6 (Milestone 1)

## هدف و محدوده

اجرای بخش غیرمخرب و بدون تداخل از **Issue #6** روی `main` (`de44a06`) بدون دست‌کاری فایل‌های در حال توسعه در PR #7 (`feat/hnet-01-gateway-core`) و PR #8 (`feat/hnet-05-kernel419-backend`). وضعیت کلی پروژه همچنان `LAB_ONLY` است.

## تغییرات انجام‌شده

1. **GitHub Actions CI (`.github/workflows/ci.yml`):**
   - اجرای خودکار بررسی‌های Python (`verify_kit.py`، `lab_preflight.py`، `check_repo_hygiene.py` و unit testها) و Node.js 22 روی `push` به `main` و تمام PRها با مجوز حداقل (`contents: read`).
   - پشتیبانی خودکار از تست‌های `product/gateway/core/tests` و `host.test.cjs` به‌محض ادغام PR #7 و PR #8.
   - تا پیش از ادغام PR #7 (`4f5e7f2`)، نبود لاگ‌های خصوصی C24 برای `product/quota/verify.test.cjs` با `::warning::` صریح اعلام می‌شود و به‌محض ورود skip guard یا وجود لاگ محلی، به بررسی سخت‌گیرانه تبدیل خواهد شد.
2. **اصلاح `scripts/verify_kit.py` برای کلون تمیز و مستقل از Agent:**
   - پیش از این، روی کلون تازه با خطای `Missing: .codex\config.toml` شکست می‌خورد زیرا `.codex/` در `.gitignore` قرار دارد.
   - اکنون `.codex/` در صورت نبود اختیاری است و در صورت وجود، با دقت اعتبارسنجی می‌شود. frontmatter با هر دو پایان‌خط LF و CRLF پذیرفته می‌شود.
3. **به‌روزرسانی `scripts/lab_preflight.py`:**
   - افزودن بررسی اطلاعاتی `gh`، `python3`، `node`، `npm`، `iptables`، `ipset` و `nft` در کنار ابزارهای قبلی (مستقل از یک Agent خاص).
4. **ابزار آفلاین `scripts/check_repo_hygiene.py` و manifest `docs/ai-engineering/THIRD_PARTY_ARTIFACTS.json`:**
   - اسکن الگوهای کلید خصوصی، توکن GitHub/AWS/OpenAI، JWT و فیلدهای `imei`/`serial`/`password` روی فایل‌های متنی Track شده بدون چاپ مقدار حساس.
   - تطبیق SHA-256 و حجم دقیق چهار فایل باینری/آرشیو Track شده.
   - گزارش هشدارآمیز (بدون حذف یا تغییر) فایل‌های Track شده‌ای که با الگوهای `.gitignore` هم‌خوانی دارند.
5. **تست‌های واحد `tests/test_hnet06_tools.py`:**
   - پوشش رفتارهای `verify_kit.py` و `check_repo_hygiene.py` با داده‌های مصنوعی پویا.

## یافته‌های ممیزی امنیتی و تکرارپذیری

- **اسکن الگوهای حساس روی `main`:** هیچ کلید خصوصی، توکن یا IMEI واقعی پیدا نشد. پنج تطبیق `SerialNumber` در `reports/d5h/PHASE5D_WAN_SCHEMA.json` فقط تعریف نوع داده `"string"` در schema هستند (مثل خط 41).
- **فایل‌های Track شده با تطبیق `.gitignore` (نیازمند تصمیم انسانی):**
  - ۱۲ فایل JSON زیر `reports/d5h/phase5c-live-*` با وجود قانون `reports/d5h/*live*/` در `.gitignore` همچنان Track هستند. هیچ فایلی بدون تأیید انسانی حذف یا untrack نشد.
- **آرشیوهای بزرگ/شخص‌ثالث در Git (نیازمند تصمیم انسانی و بررسی مجوز):**
  - `lab/gateway-qemu/phase6b/Xray-linux-64.zip` (~15.1 MB) — SHA-256 تأییدشده با `deploy6b.cjs`؛ مجوز بازنشر در manifest به صورت `UNKNOWN` ثبت شد.
  - `lab/openwrt-25.12.6-status/openwrt-x86-64.img.gz` (~13.6 MB) — SHA-256 تأییدشده با `SHA256SUMS.txt`؛ URL دقیق انتشار و مجوز بازنشر `UNKNOWN`.
  - `lab/gateway-qemu/phase6b/wireguard-tools_1.0.20210914-3_amd64.deb` (~85 KB) — SHA-256 تأییدشده با `deploy6b.cjs`.
  - `HomeNet_D5H_Research_03.zip` (~77 KB) — آرشیو تکراری کنار پوشه `D5H_Research_03/`.
- **تست‌های قدیمی اجرا‌نشده (هم‌راستا با گزارش PR #7):**
  - در محیط ویندوز فعلی `node` نصب نیست، بنابراین تست‌های Node به صورت محلی `UNVERIFIED` هستند و روی GitHub Actions Ubuntu اجرا می‌شوند.
  - `lab/d5h-4b-4b-20261216T234041Z-probe/test_c19.py` نیازمند `os.setns` (Linux-only) است.
  - `lab/hn-86647c48f197/qa/test_{a05,c19,c24}.py` در اجرای مستقیم روی ویندوز با `ModuleNotFoundError` متوقف می‌شوند.

## محدودیت‌ها و تصمیم‌های باقی‌مانده برای مالک

- بدون تأیید انسانی هیچ فایلی untrack، حذف یا به Git LFS / Releases منتقل نشده است.
- اسکن محلی نسخهٔ کاری فایل‌های متنی track‌شده و محتوای stage‌شدهٔ تغییرات را جداگانه بررسی می‌کند. فایل‌های untracked، قالب‌های پشتیبانی‌نشده و فایل‌های بزرگ‌تر از ۲ مگابایت اسکن نمی‌شوند. نتیجهٔ بدون یافته تضمین نبود اطلاعات حساس نیست و بازبینی تغییرات پیش از commit همچنان لازم است.
- پس از ادغام PR #7 (که `.gitattributes` را به LF تبدیل می‌کند)، ممکن است بازآزمایی CI روی PR #7 و PR #8 پس از rebase لازم باشد.
- مجوز دقیق و منشأ رسمی `openwrt-x86-64.img.gz` و وضعیت بازنشر بسته‌های `Xray`/`wireguard-tools` باید توسط مالک تکمیل شود.
- بازبینی مستقل (انسانی یا Agent دیگر) پیش از ادغام الزامی است.

## بازگشت (Rollback)

تمام تغییرات در این شاخه مستقل هستند و با revert کردن commit(های) شاخه `feat/hnet-06-ci-security-repro` به طور کامل قابل بازگشت‌اند.

## چک‌لیست تصمیم مالک — فایل‌های live و فایل‌های بزرگ Git (2026-12-26)

> این بخش فقط فهرست نام/حجم است؛ محتوای فایل‌های live در این بررسی دانلود/خوانده نشد و **هیچ فایلی حذف یا untrack نشده است**. تصمیم نهایی با مالک (AmirAli) است؛ تا آن زمان وضعیت `PENDING_HUMAN_DECISION` می‌ماند.

### الف) ۱۲ فایل JSON زیر `reports/d5h/phase5c-live-*` (با وجود قانون `reports/d5h/*live*/` در `.gitignore` همچنان Track هستند)

| فایل | حجم (بایت) | تصمیم مالک |
|---|---:|---|
| `reports/d5h/phase5c-live-20261221/HISTORY.json` | 902 | - [ ] نگه‌داری Track / - [ ] untrack / - [ ] نسخهٔ پاک‌سازی‌شده (sanitized) جایگزین شود |
| `reports/d5h/phase5c-live-final-20261221/CAPTURE-2026-12-21T12-34-00-026Z.json` | 2008 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-final-20261221/HISTORY.json` | 485 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-final-r2-20261221/CAPTURE-2026-12-21T12-35-25-740Z.json` | 2006 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-final-r2-20261221/HISTORY.json` | 484 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-r2-20261221/CAPTURE-2026-12-21T12-27-38-698Z.json` | 1731 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-r2-20261221/HISTORY.json` | 445 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-r3-20261221/CAPTURE-2026-12-21T12-28-50-666Z.json` | 1731 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-r3-20261221/CAPTURE-2026-12-21T12-29-03-212Z.json` | 1729 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-r3-20261221/DHCP_CAPTURE.json` | 1743 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-r3-20261221/DHCP_SNAPSHOT.json` | 1070 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |
| `reports/d5h/phase5c-live-r3-20261221/HISTORY.json` | 639 | - [ ] نگه‌داری / - [ ] untrack / - [ ] sanitized |

- [ ] مالک تأیید می‌کند محتوای این ۱۲ فایل از نظر دادهٔ حساس (IP/MAC/سریال/اعتبارنامه) بازبینی شده است — در این بررسی محتوایی خوانده نشد.
- [ ] اگر untrack انتخاب شد: فقط با PR جدا و تأیید صریح مالک؛ تاریخچهٔ Git پاک‌سازی (history rewrite) تصمیم جداگانه‌ای است و پیش‌فرض انجام نمی‌شود.

### ب) فایل‌های بزرگ/باینری Track شده در Git

| فایل | حجم (بایت) | مجوز/منشأ (رسمی، 2026-12-26) | تصمیم مالک |
|---|---:|---|---|
| `lab/gateway-qemu/phase6b/Xray-linux-64.zip` | 15100223 | MPL-2.0 — مخزن رسمی XTLS/Xray-core؛ فایل‌های دادهٔ داخل zip (مثل geoip/geosite در صورت وجود) ممکن است مجوز جدا داشته باشند: `UNKNOWN` | - [ ] نگه‌داری در Git / - [ ] انتقال به GitHub Releases یا LFS / - [ ] حذف از Git و دانلود در زمان build با SHA پین‌شده |
| `lab/openwrt-25.12.6-status/openwrt-x86-64.img.gz` | 13619564 | GPL-2.0 برای محیط build اوپن‌دبلیوآرتی (openwrt.org/license)؛ اجزای شخص‌ثالث داخل ایمیج مجوزهای متنوع دارند و notice آن‌ها اینجا نیست: `UNKNOWN`. منشأ تأیید شد: SHA-256 با ایندکس رسمی downloads.openwrt.org نسخهٔ 25.12.6 هدف x86/64 فایل generic-ext4-combined مطابقت دارد | - [ ] نگه‌داری / - [ ] Releases یا LFS / - [ ] دانلود رسمی در زمان نیاز با SHA پین‌شده |
| `lab/gateway-qemu/phase6b/wireguard-tools_1.0.20210914-3_amd64.deb` | 84924 | GPL-2.0 (GPLv2) — مخزن رسمی wireguard-tools (لینک‌شده از wireguard.com)؛ بستهٔ منبع Debian trixie نسخهٔ 1.0.20210914-3. جزئیات copyright بسته‌بندی Debian جدا بایگانی نشده: `UNKNOWN` | - [ ] نگه‌داری / - [ ] دانلود از Debian در زمان نیاز |
| `HomeNet_D5H_Research_03.zip` | 77275 | داخلی (INTERNAL) — تکراری کنار پوشهٔ `D5H_Research_03/` | - [ ] نگه‌داری / - [ ] حذف تکراری پس از تأیید برابری محتوا |

- [ ] پیش از هر بازنشر عمومی: notice/متن مجوز MPL-2.0 و GPL-2.0 و اجزای `UNKNOWN` بالا تکمیل شود.
- [ ] جزئیات کامل در `docs/ai-engineering/THIRD_PARTY_ARTIFACTS.json` ثبت شده است.
