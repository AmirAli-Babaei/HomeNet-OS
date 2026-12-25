# تجمیع و نقشهٔ پیکرهٔ پژوهش HomeNet OS — دورهای ۱ تا ۹

> **تاریخ:** 2026-12-26 | **دامنه:** فقط GreenPacket D5H-EA62 و ZLT X28؛ هر دستگاه/محصول دیگر فقط مرجع پژوهشی است، نه هدف.
> **وضعیت:** `LAB_ONLY` — این سند فقط نقشهٔ اسناد است؛ هیچ ادعای سخت‌افزاری جدید، هیچ دستور فلش/روت و هیچ نوشتن روی GitHub در آن نیست.
> **روش [CONFIRMED — فهرست محلی 2026-12-26]:** فهرست واقعی `~/workspace/homenet-work/research*/` + تیترهای (`grep '^#'`) هر سند + مقایسهٔ هش فایل‌های محلی با پوشه‌های `research*-push` (نسخهٔ آمادهٔ ارسال به ریپو) + اسناد جانبی محلی (`competitor/`, `backlog-push/`, `bandlock-push/`, `audit-push/`, `src/docs/`, `mainfull/repo/docs/`). وضعیت PRهای تا ۷۹ از زمینهٔ داده‌شده است، نه از بررسی زندهٔ GitHub در این دور `[INFERRED]`.

## ۰) حکم اجرایی

1. **پیکره بزرگ‌تر از آن است که یک نفر/ایجنت بدون نقشه بخواند** `[CONFIRMED]`: ۶۲ سند پژوهشی، ۱۷٬۰۱۶ خط، در ۹ دور (دور۱: ۶ سند/۱٬۲۹۱ خط؛ دور۲: ۷/۳٬۰۰۱؛ دور۳: ۶/۱٬۰۸۴؛ دور۴: ۷/۱٬۷۱۸؛ دور۵: ۷/۱٬۶۹۲؛ دور۶: ۱۱/۲٬۴۲۵؛ دور۷: ۴/۱٬۱۹۷؛ دور۸: ۷/۲٬۴۴۵؛ دور۹: ۷/۲٬۱۶۳). میانگین هر سند غیرایندکس ≈۳۱۰ خط؛ بزرگ‌ترین: `PANEL_UX_SPEC_FA.md` با ۶۴۲ خط.
2. **مسئلهٔ اصلی کمبود پژوهش نیست؛ تکرار تصمیم در چند جا و نبود «یک منبع حقیقت» به‌ازای هر موضوع است** `[INFERRED]`: دست‌کم ۱۸ جفت/خوشهٔ هم‌پوشان شناسایی شد (بخش ۳). کدر امروز برای DNS به ۴ سند، برای والدین به ۳ سند و برای bonding به ۵ سند می‌رسد و معلوم نیست کدام حرف آخر است.
3. **شکاف ساختاری محل نگهداری** `[CONFIRMED]`: دورهای ۱–۶ در پوشه‌های push زیر `docs/knowledge-base/research/` و دورهای ۷–۹ زیر `docs/research/` قرار گرفته‌اند. یعنی ریپو دو خانهٔ پژوهش دارد؛ بدون تصمیم تجمیع، ایندکس واحد ممکن نیست.
4. **کپی محلی و push یکسان‌اند** `[CONFIRMED — مقایسهٔ MD5]`: هر ۶۲ سند در پوشهٔ push متناظر بایت‌به‌بایت یکسان است؛ تنها فایل اضافه در push دور۷، `docs/knowledge-base/21_OPEN_QUESTIONS.md` (نسخهٔ به‌روزشده با بخش دور۷، ۴۶ خط در `mainfull`) است. پس تجمیع را می‌شود روی همین فایل‌ها انجام داد، بدون نگرانی از واگرایی محلی/ریپو در این لحظه.
5. **برچسب شواهد همه‌جا هست، `LAB_ONLY` نه** `[CONFIRMED — grep]`: هر ۶۲ سند واژهٔ برچسب/تأییدشده دارند، ولی فقط ۳۱ سند رشتهٔ literal ‏`LAB_ONLY` را دارند؛ ۳۱ سندِ عمدتاً دورهای ۱–۶ آن را ندارند (فهرست در بخش ۴٫۴). خواننده‌ای که فقط یک سند قدیمی را باز کند، مرز آزمایشگاهی را نمی‌بیند.
6. **ایندکس‌های دور، ایندکس پیکره نیستند** `[CONFIRMED]`: ۸ سند ایندکس/خلاصه (دور۴ ایندکس ندارد؛ به‌جایش `FIRMWARE_BLUEPRINT_FA.md` نقش خلاصه دارد) جمعاً ۲۶۲ خط‌اند و هرکدام فقط دور خود را پوشش می‌دهند؛ هیچ‌کدام وضعیت «منسوخ/جایگزین‌شده» اسناد دورهای قبل را ثبت نمی‌کند. همین سند باید آن نقش را بگیرد تا وقتی ایندکس واحد در ریپو ساخته شود.

## ۱) نقشهٔ پیکره بر اساس موضوع

### ۱٫۱) سخت‌افزار و هویت (فقط D5H + X28)
`D5H_X28_FA` (د۱) → `MEDIATEK_SILICON_FA` (د۲) → `CELLULAR_MODEM_PROJECTS_FA` (د۳، مرجع خارجی) → `D5H_IDENTITY_FA` + `X28_DWR_DEEP_FA` + `IRAN_HARDWARE_FA` (د۵) → `ANTENNA_RF_FA` + `PERFORMANCE_TUNING_FA` + `POWER_UPS_FA` (د۶) → `D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA` (د۷).
**حرف آخر:** هویت D5H = `D5H_IDENTITY_FA`؛ هویت X28 = `X28_DWR_DEEP_FA`؛ بوت/ریکاوری = سند دور۷. بقیه مرجع‌اند. نکتهٔ حیاتی `[CONFIRMED از تیتر/هشدار سندها]`: هویت دقیق سیلیکون D5H هنوز قطعی نیست (`MEDIATEK_SILICON_FA` با «هشدار مهم دربارهٔ هویت D5H-EA62» شروع می‌شود و `X28_DWR_DEEP_FA` ادعاهای متناقض T750 در برابر Snapdragon X55 را ثبت کرده)؛ پس هر سندی که بر فرض T750/MT6890 بنا شده (`PERFORMANCE_TUNING_FA`, `CELLULAR_AT_COMMANDS_FA`, `WIFI6_MT7915_FA`) **مشروط** است، نه قطعی.

### ۱٫۲) سلولی و AT
`CELLULAR_LAYER_FA` (د۴، تصمیم لایه) + `IRAN_CELLULAR_FA` (د۵، اپراتور/فیلترینگ) + `CELLULAR_AT_COMMANDS_FA` (د۸، مرجع AT) + سند جانبی `BAND_LOCK_UX_FA` (۴۵ خط، بیرون از دورها).
**حرف آخر:** تصمیم معماری = لایهٔ دور۴؛ جزئیات دستور = دور۸ (مشروط به هویت مودم)؛ قفل باند = سند جانبی، که باید وارد ایندکس شود چون الان یتیم است.

### ۱٫۳) Multi-WAN و bonding
`MULTIWAN_DEEP_FA` (د۲، مفهوم) + `MULTIWAN_PRODUCTS_FA` (د۳، محصول خارجی) + `MULTIWAN_LAYER_FA` (د۴، تصمیم) + `MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA` (د۷) + `USERSPACE_BONDING_VPS_FA` (د۸).
**حرف آخر:** تعریف‌ها و نام‌گذاری صادقانه = دور۲؛ تصمیم اجرایی = دور۴ + دور۸ (userspace)؛ MPTCP = دور۷ با حکم صریح «v0 منسوخ، کنار گذاشته شود» `[CONFIRMED]`.

### ۱٫۴) VPN/Proxy و پروتکل و اشتراک
`OPENWRT_PASSWALL_FA` + `IRAN_SPLIT_PROTOCOLS_FA` (د۱) + `SINGBOX_XRAY_FA` (د۲) + `OPENWRT_PANELS_FA` (د۳) + `VPN_PROXY_LAYER_FA` (د۴) + `PROTOCOL_FRONTIER_FA` (د۵).
**حرف آخر:** تصمیم لایه = دور۴؛ واقعیت پروتکل ۲۰۲۶ = دور۵ (که صریحاً ماتریس‌های قدیمی‌تر را منسوخ اعلام می‌کند، بخش ۴٫۱).

### ۱٫۵) Split routing و DNS و ایران
`IRAN_SPLIT_PROTOCOLS_FA` (د۱) + `IRAN_ECOSYSTEM_FA` (د۲) + `IRAN_PANELS_FA` (د۳) + `IRAN_CELLULAR_FA` (د۵) + `DNS_DEEP_FA` (د۶) + `IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA` (د۷) + `SPLIT_ROUTING_LISTS_FA` (د۸).
**حرف آخر:** لیست‌ها = دور۸؛ طراحی DNS = دور۶؛ حالت خرابی واقعی = دور۷. سه سند ایرانِ دور۱–۳ مرجع بازارند و قیمت‌هایشان لحظه‌ای است.

### ۱٫۶) QoS / سهمیه / والدین / مهمان
`QOS_QUOTA_PARENTAL_FA` (د۲، ۵۶۷ خط) + `QOS_PARENTAL_LAYER_FA` (د۴) + `PARENTAL_DEEP_FA` + `CAPTIVE_PORTAL_GUEST_FA` (د۶) + پیش‌نویس جانبی `backlog/GUEST_CAPTIVE_PORTAL_FA.md` (۱۶۲ خط).
**حرف آخر:** تصمیم لایه = دور۴؛ مدل والدین = دور۶؛ مهمان/کپتیو = دور۶ (پیش‌نویس backlog تکراری است، بخش ۳).

### ۱٫۷) Wi-Fi
`WIFI_MESH_LAYER_FA` (د۴) + `WIFI6_MT7915_FA` (د۸). **حرف آخر:** دور۸ برای رادیو/کانال/DFS/WPA3 (مشروط به MT7915)؛ دور۴ فقط برای رومینگ/مش به‌عنوان مرجع.

### ۱٫۸) امنیت، حریم، تهدید، فایروال
`SECURITY_PRIVACY_FA` (د۲) + `UI_UPDATE_SECURITY_FA` (د۴) + `FIREWALL_IDS_FA` (د۶) + `THREAT_MODEL_FA` + `TELEMETRY_PRIVACY_FA` (د۹) + سند جانبی `audit-push/reports/security/AUDIT_2026-12-26_FA.md` (۱۱۲ خط).
**حرف آخر:** تهدید = دور۹؛ تله‌متری = دور۹؛ فایروال = دور۶؛ دور۲ مرجع اصول. ممیزی جانبی باید به ایندکس وصل شود.

### ۱٫۹) پنل، UX، i18n
`UI_UPDATE_SECURITY_FA` (د۴) + `ACCESSIBILITY_I18N_FA` (د۶) + `PANEL_UX_SPEC_FA` (د۸، ۶۴۲ خط).
**حرف آخر:** مشخصات صفحه/جریان = دور۸؛ RTL/دسترسی‌پذیری = دور۶؛ بخش UI دور۴ منسوخ جزئی است.

### ۱٫۱۰) آپدیت، بکاپ، تست
`UI_UPDATE_SECURITY_FA` (د۴) + `BACKUP_MIGRATION_FA` + `TESTING_QA_FA` (د۶) + `UPDATE_OTA_DESIGN_FA` (د۸، ۵۱۷ خط).
**حرف آخر:** OTA = دور۸؛ بکاپ/تست = دور۶.

### ۱٫۱۱) کسب‌وکار، لایسنس، عملیات
`SIMILAR_PRODUCTS_FA` (د۱) + `GLOBAL_VPN_ROUTERS_FA` (د۳) + `LICENSING_COMMERCIAL_FA` (د۵) + `PRICING_BUSINESS_FA` + `SUPPLY_CHAIN_SBOM_FA` + `SUPPORT_OPERATIONS_FA` + `ROADMAP_MVP_FA` (د۹) + اسناد جانبی `COMPETITOR_FEATURES_FA` (۷۵ خط) و `IMPLEMENTATION_BACKLOG_FA` (۱۴۹ خط).
**حرف آخر:** قیمت/مدل = دور۹؛ اولویت اجرا = `ROADMAP_MVP_FA` روی بک‌لاگ یکپارچه؛ لایسنس = دور۵ + SBOM دور۹.

### ۱٫۱۲) فریمور/OS و نقشهٔ کل
`FIRMWARES_OS_FA` (د۱) + `FIRMWARE_BLUEPRINT_FA` (د۴، فقط ۷۷ خط).
**حرف آخر:** هیچ‌کدام به‌روز نیستند نسبت به دورهای ۵–۹ `[INFERRED]`؛ بلوپرین باید بازنویسی شود (بخش ۶).

## ۲) اسناد بیرون از دورها (یتیم‌های ایندکس)

| سند | خط | محل محلی | وضعیت |
|---|---:|---|---|
| `IMPLEMENTATION_BACKLOG_FA.md` | 149 | `backlog-push/docs/knowledge-base/` | بک‌لاگ یکپارچه؛ مبنای `ROADMAP_MVP_FA` — باید در ایندکس اصلی باشد |
| `COMPETITOR_FEATURES_FA.md` | 75 | `competitor/docs/knowledge-base/` | قابلیت رقیب؛ هم‌پوشان با دور۱/۳/۹ |
| `BAND_LOCK_UX_FA.md` | 45 | `bandlock-push/docs/knowledge-base/research/` | قفل باند/سلول؛ تنها سند این موضوع |
| `SCOPE_FA.md` | 12 | `bandlock-push/docs/` (+ نسخه در `scope/push/docs/`) | تعریف دامنه فقط D5H+X28 — سند حاکم، نه پژوهش |
| `AUDIT_2026-12-26_FA.md` | 112 | `audit-push/reports/security/` | ممیزی امنیتی؛ مرجع وضعیت، نه پژوهش |
| `GUEST_CAPTIVE_PORTAL_FA.md` | 162 | `backlog/` | پیش‌نویس؛ تکراری با دور۶ |
| `21_OPEN_QUESTIONS.md` | 31→46 | `src/docs/knowledge-base/` → نسخهٔ دور۷ در push | پرسش‌های باز؛ نسخهٔ جدیدتر در push دور۷ است |
| اسناد دستگاه D5H (`DEVICE_PROFILE`, `RECOVERY_GATES_FA` ۱۱۰ خط، `18_EVIDENCE_LEDGER`, `20_RISK_REGISTER`, `07_D5H_EA62_ETISALAT_PROFILE`) | — | `src/docs/` | دانش‌پایهٔ ریپو، نه دور پژوهشی؛ مرجع شواهد |

`[CONFIRMED]` در `src/docs/knowledge-base/` فقط ۴ فایل (07/18/20/21) و در `mainfull/repo/docs/` فقط اسناد دور۷ + `21` دیده می‌شود؛ یعنی کپی محلی ریپو ناقص/قدیمی است و از روی آن نمی‌شود وضعیت واقعی `docs/research` و `docs/knowledge-base` در main (تا PR ۷۹) را قطعی گفت `[UNKNOWN — نیازمند بررسی زندهٔ ریپو توسط ایجنت اصلی]`.

## ۳) جفت‌ها/خوشه‌های تکراری و هم‌پوشان — پیشنهاد canonical

قاعدهٔ پیشنهادی `[INFERRED]`: canonical = جدیدترین سندی که «تصمیم» می‌گیرد، نه قدیمی‌ترین سندی که «جمع‌آوری» کرده. سند قدیمی حذف نمی‌شود؛ بالای آن بنر «مرجع تاریخی؛ حرف آخر: X» می‌نشیند.

| # | خوشهٔ هم‌پوشان | canonical پیشنهادی | نقش بقیه |
|---|---|---|---|
| 1 | `D5H_X28_FA` + `MEDIATEK_SILICON_FA` + `D5H_IDENTITY_FA` + `X28_DWR_DEEP_FA` | `D5H_IDENTITY_FA` (D5H) و `X28_DWR_DEEP_FA` (X28) | دور۱/۲ = مرجع تاریخی؛ ادعای T750 قطعی در دور۱ منسوخ جزئی |
| 2 | `IRAN_SPLIT_PROTOCOLS_FA` + `SINGBOX_XRAY_FA` + `VPN_PROXY_LAYER_FA` + `PROTOCOL_FRONTIER_FA` | تصمیم: `VPN_PROXY_LAYER_FA`؛ واقعیت پروتکل: `PROTOCOL_FRONTIER_FA` | دور۱/۲ = مرجع؛ ماتریس XHTTP قدیمی منسوخ |
| 3 | `OPENWRT_PASSWALL_FA` + `OPENWRT_PANELS_FA` + `IRAN_PANELS_FA` + `IRAN_ECOSYSTEM_FA` | هیچ‌کدام تصمیم نهایی نیستند؛ خلاصهٔ تصمیم در `VPN_PROXY_LAYER_FA` | هر چهار = مرجع بازار/اکوسیستم؛ قیمت‌ها لحظه‌ای |
| 4 | `SIMILAR_PRODUCTS_FA` + `GLOBAL_VPN_ROUTERS_FA` + `MULTIWAN_PRODUCTS_FA` + `CELLULAR_MODEM_PROJECTS_FA` + `COMPETITOR_FEATURES_FA` | `PRICING_BUSINESS_FA` برای لنگر رقیب + `COMPETITOR_FEATURES_FA` برای چک‌لیست قابلیت | دور۱/۳ = مرجع خارجی؛ هیچ‌کدام هدف سخت‌افزاری نیست |
| 5 | `MULTIWAN_DEEP_FA` + `MULTIWAN_LAYER_FA` + `MPTCP_..._FA` + `USERSPACE_BONDING_VPS_FA` | `MULTIWAN_LAYER_FA` + `USERSPACE_BONDING_VPS_FA` | دور۲ = تعریف/مفهوم؛ دور۷ = حکم MPTCP |
| 6 | `QOS_QUOTA_PARENTAL_FA` + `QOS_PARENTAL_LAYER_FA` + `PARENTAL_DEEP_FA` | `QOS_PARENTAL_LAYER_FA` (تصمیم) + `PARENTAL_DEEP_FA` (مدل والدین) | دور۲ (۵۶۷ خط) = مرجع عمیق، نه تصمیم |
| 7 | `SECURITY_PRIVACY_FA` + `UI_UPDATE_SECURITY_FA` + `THREAT_MODEL_FA` + `TELEMETRY_PRIVACY_FA` + `FIREWALL_IDS_FA` | `THREAT_MODEL_FA` + `TELEMETRY_PRIVACY_FA` + `FIREWALL_IDS_FA` | دور۲ = اصول؛ بخش امنیت دور۴ منسوخ جزئی |
| 8 | `UI_UPDATE_SECURITY_FA` + `PANEL_UX_SPEC_FA` + `ACCESSIBILITY_I18N_FA` | `PANEL_UX_SPEC_FA` + `ACCESSIBILITY_I18N_FA` | بخش UI دور۴ منسوخ جزئی |
| 9 | `UI_UPDATE_SECURITY_FA` + `UPDATE_OTA_DESIGN_FA` + `BACKUP_MIGRATION_FA` | `UPDATE_OTA_DESIGN_FA` + `BACKUP_MIGRATION_FA` | بخش آپدیت دور۴ منسوخ جزئی |
| 10 | `WIFI_MESH_LAYER_FA` + `WIFI6_MT7915_FA` | `WIFI6_MT7915_FA` (مشروط) | دور۴ = فقط رومینگ/مش |
| 11 | `CELLULAR_LAYER_FA` + `CELLULAR_AT_COMMANDS_FA` + `BAND_LOCK_UX_FA` + `IRAN_CELLULAR_FA` | `CELLULAR_LAYER_FA` + `CELLULAR_AT_COMMANDS_FA` | باندلاک و ایران‌سلولی = مکمل، باید لینک شوند |
| 12 | `DNS_DEEP_FA` + `IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA` + بخش DNS در `IRAN_SPLIT_PROTOCOLS_FA` | `DNS_DEEP_FA` (طراحی) + سند دور۷ (خرابی) | بخش DNS دور۱ مرجع |
| 13 | `SPLIT_ROUTING_LISTS_FA` + بخش لیست‌های `IRAN_SPLIT_PROTOCOLS_FA`/`IRAN_CELLULAR_FA` | `SPLIT_ROUTING_LISTS_FA` | بقیه مرجع |
| 14 | `CAPTIVE_PORTAL_GUEST_FA` + `backlog/GUEST_CAPTIVE_PORTAL_FA.md` | `CAPTIVE_PORTAL_GUEST_FA` (دور۶) | پیش‌نویس backlog = تکراری، آرشیو شود |
| 15 | `LICENSING_COMMERCIAL_FA` + `SUPPLY_CHAIN_SBOM_FA` + `PRICING_BUSINESS_FA` | هر سه canonicalِ زیرموضوع خود؛ لینک متقابل لازم | هم‌پوشانی GPL/تجاری باید با ارجاع حل شود نه تکرار |
| 16 | `FIRMWARES_OS_FA` + `FIRMWARE_BLUEPRINT_FA` | بلوپرین بازنویسی‌شده (بخش ۶) | دور۱ = مرجع مقایسهٔ OS |
| 17 | `IMPLEMENTATION_BACKLOG_FA` + `ROADMAP_MVP_FA` + تسک‌های انتهای هر سند پژوهشی | `ROADMAP_MVP_FA` (اولویت) روی بک‌لاگ (فهرست) | تسک‌های پراکندهٔ انتهای ۶۲ سند = منبع، نه برنامه |
| 18 | ۸ ایندکس دور + این سند | ایندکس واحد آینده (بخش ۶) | ایندکس‌های دور = تاریخی |

## ۴) ادعاهای کهنه/منسوخ/متناقض

### ۴٫۱) منسوخِ صریح (خود پیکره اعلام کرده) `[CONFIRMED]`
- «XHTTP انحصاری Xray است» — `PROTOCOL_FRONTIER_FA` صریحاً ماتریس‌های قدیمی‌تر را منسوخ اعلام می‌کند؛ دلیل سایدکار Xray عوض شده (شکست سازگاری REALITY پساکوانتومی، نه XHTTP). هر سندی دور۱–۴ که دلیل قدیمی را تکرار می‌کند نیازمند بنر اصلاح است.
- MPTCP v0 — RFC 6824 منسوخ‌شده با RFC 8684؛ حکم دور۷: کاملاً کنار گذاشته شود. هر اشارهٔ مثبت قدیمی به v0 در اسناد multi-WAN باید خط بخورد.
- geoip/geosite ‏`.db` در sing-box — از 1.8 با `.srs` جایگزین و منسوخ شده (`VPN_PROXY_LAYER_FA`).

### ۴٫۲) کهنه به‌علت گذر زمان (قیمت/نسخه/بازار) `[CONFIRMED از تاریخ اسناد]`
- همهٔ قیمت‌های تومان (X28، X28 Pro، لایسنس ۵ میلیون تومانی WRTPro در دور۱) عکس لحظه‌ای 2026-12-25/26‌اند؛ `PRICING_BUSINESS_FA` لنگر جدیدتر است ولی آن هم تاریخ انقضای ضمنی دارد. قاعده: هیچ عدد قیمتی بدون تاریخ در سند canonical نماند.
- انتخاب OpenWrt ‏24.10/opkg در برابر 25.12/apk در دور۱ و ارجاع‌های نسخه‌ای پروتکل‌ها (sing-box/Xray/mihomo) ذاتاً فاسدشدنی‌اند؛ باید «نسخهٔ بررسی‌شده + تاریخ» داشته باشند، نه حکم دائمی.
- وضعیت فیلترینگ/اپراتورها در اسناد ایران دور۱–۵؛ سند دور۷ (failure modes) جدیدتر است و بر آن‌ها مقدم است.

### ۴٫۳) متناقض/نامشخص که نباید قطعی خوانده شود `[CONFIRMED از خود اسناد]`
- هویت سیلیکون D5H: T750/MT6890 در برابر ادعای Snapdragon X55؛ چیپ Wi-Fi، فلش، UART، USB تشخیصی D5H: «هیچ منبع عمومی معتبر» (دور۱). نتیجه: اسناد مشروط به T750/MT7915 (کارایی، AT، Wi-Fi6) تا اثبات هویت، فرضیه‌اند.
- تفاوت X28 و X28 Pro (AX1800/AX3000، آنتن، 2.5G) در منابع فروشنده متناقض است و «X28 یک برد واحد نیست» (بردهای `TZ7.823.432` / `432A` / `805A`). هر ادعای یکدست دربارهٔ X28 بدون ریویژن برد، ناقص است.
- پورت آنتن خارجی D5H/X28: «شواهد متناقض» (تیتر دور۶). آداپتور: 12V/2A در برابر عکس مدل MYX-1203000UK ‏`[نامشخص]`.
- نقشهٔ عددی پارتیشن X28 در منابع خوانده‌شدهٔ دور۵ دیده نشد (TODO صریح برای کدرها)؛ سند ریکاوری دور۷ مرجع جدیدتر است ولی گیت‌هایش هنوز با رجیستر شواهد PR #11 تطبیق نهایی نشده‌اند (طبق `21_OPEN_QUESTIONS` به‌روزشده).

### ۴٫۴) ناسازگاری قالب/قرارداد `[CONFIRMED — grep]`
- `LAB_ONLY` literal فقط در ۳۱ از ۶۲ سند؛ غایب در بیشتر دور۱–۶ (از جمله `D5H_X28_FA`, `SINGBOX_XRAY_FA`, `MULTIWAN_DEEP_FA`, `DNS_DEEP_FA`, `FIREWALL_IDS_FA`, `PARENTAL_DEEP_FA`). ریسک: نقل‌قول تک‌سند بدون مرز آزمایشگاهی.
- قرارداد برچسب در طول دورها عوض شده: فارسی «تأییدشده/ادعا/استنتاج» (دور۱–۶) در برابر انگلیسی `CONFIRMED/INFERRED/UNKNOWN` (دور۷–۹). هر دو معتبرند ولی ایندکس واحد باید نگاشت آن‌ها را اعلام کند.
- دور۴ ایندکس ندارد؛ دور۷ «خلاصه» دارد نه ایندکس؛ نام‌گذاری ایندکس‌ها یکدست نیست (`RESEARCH_INDEX`, `SIMILAR3_INDEX`, `RD_ROUND8_INDEX`...).

## ۵) شکاف‌های باقی‌مانده

### ۵٫۱) فقط با سخت‌افزار واقعی بسته می‌شود `[CONFIRMED از 21_OPEN_QUESTIONS دور۷]`
نقشهٔ پارتیشن/لاگ بوت/وضعیت امنیتی D5H؛ اسلات فعال و وضعیت امنیتی X28 مالک؛ بکاپ هم‌واحد G5 با manifest هش‌دار؛ حذف آپشن MPTCP توسط middlebox ایران، MTU واقعی 5G، استقرار IPv6 اپراتورها. تا آن موقع همه `UNKNOWN` می‌مانند و `LAB_ONLY` برقرار است.

### ۵٫۲) نرم‌افزاری/اسنادی، بدون سخت‌افزار `[INFERRED]`
1. ایندکس واحد پیکره + تصمیم خانهٔ واحد (`docs/research/` در برابر `docs/knowledge-base/research/`) + بنر منسوخ روی اسناد مرجع.
2. بازنویسی `FIRMWARE_BLUEPRINT_FA` (۷۷ خط) با تصمیم‌های دور۵–۹؛ الان نقشهٔ کل از جزئیات عقب است.
3. تطبیق گیت‌های G1–G9 سند ریکاوری دور۷ با رجیستر شواهد/گیت‌های ریپو (PR #11) و رفع دو نام‌گذاری متعارضی که `ROADMAP_MVP_FA` هشدار می‌دهد.
4. تصمیم‌های مالک در `21_OPEN_QUESTIONS`: شرط تجمیع تک‌جریان برای نسخهٔ اول (ADR-B01)، سیاست هزینهٔ 5G هنگام قطع فیبر، حفظ پنل کارخانه، مالکیت/مجوز X28.
5. موضوع‌هایی که سند مستقل ندارند و فقط پراکنده آمده‌اند: IPv6 transition و NTP/time-sync و remote-management/observability (در `backlog/` فقط فایل JSON آن‌ها دیده شد، نه سند فارسی نهایی) `[CONFIRMED — فهرست محلی]`؛ همچنین مهاجرت کانفیگ بین D5H و X28 به‌صورت ماتریس سازگاری، و سیاست به‌روزرسانی لیست‌های split به‌صورت عملیاتی (مالک، تناوب، امضا).
6. هیچ سند «واژه‌نامهٔ واحد» نیست؛ تعریف failover/load-balance/bonding در دور۲ آمده ولی در اسناد بعدی دوباره تعریف شده است.

### ۵٫۳) شکاف شواهدی
- برای D5H هیچ پروژهٔ عمومی روت/ریکاوری نیست (دور۱) و هویتش هنوز شکار نشده؛ پیکره دربارهٔ X28 بسیار غنی‌تر از D5H است و این عدم‌توازن باید در هر جمع‌بندی صریح باشد، وگرنه خواننده شواهد X28 را به D5H تعمیم می‌دهد `[INFERRED]`.
- اعداد کارایی/سرعت تقریباً همه از وب‌اند؛ خود پیکره (دور۴ QoS) هشدار می‌دهد هیچ عددی از وب وارد مشخصات محصول نشود. بنچمارک خودی هنوز شکاف است.

## ۶) ایندکس اصلی (master index)

محل = مسیر در پوشهٔ push متناظر (نسخهٔ آمادهٔ ریپو)؛ فایل محلی هم‌نام در `research*/` بایت‌به‌بایت یکسان است `[CONFIRMED]`.

| دور | سند | موضوع | خط | محل | وضعیت |
|---|---|---|---:|---|---|
| ۱ | `D5H_X28_FA.md` | هویت سخت‌افزار | 172 | `docs/knowledge-base/research/` | مرجع اولیه؛ منسوخ جزئی |
| ۱ | `FIRMWARES_OS_FA.md` | فریمور/OS | 149 | `docs/knowledge-base/research/` | مرجع |
| ۱ | `IRAN_SPLIT_PROTOCOLS_FA.md` | ایران/split/پروتکل | 480 | `docs/knowledge-base/research/` | مرجع؛ منسوخ جزئی |
| ۱ | `OPENWRT_PASSWALL_FA.md` | OpenWrt/پنل پروکسی | 191 | `docs/knowledge-base/research/` | مرجع |
| ۱ | `RESEARCH_INDEX_FA.md` | ایندکس دور۱ | 40 | `docs/knowledge-base/research/` | ایندکس تاریخی |
| ۱ | `SIMILAR_PRODUCTS_FA.md` | رقبا/محصولات مشابه | 259 | `docs/knowledge-base/research/` | مرجع |
| 2 | `IRAN_ECOSYSTEM_FA.md` | اکوسیستم ایران | 593 | `docs/knowledge-base/research/` | مرجع عمیق |
| 2 | `MEDIATEK_SILICON_FA.md` | سیلیکون MediaTek | 620 | `docs/knowledge-base/research/` | مرجع؛ هشدار هویت |
| 2 | `MULTIWAN_DEEP_FA.md` | Multi-WAN | 335 | `docs/knowledge-base/research/` | مرجع مفهومی |
| 2 | `QOS_QUOTA_PARENTAL_FA.md` | QoS/سهمیه/والدین | 567 | `docs/knowledge-base/research/` | مرجع عمیق |
| 2 | `RESEARCH2_INDEX_FA.md` | ایندکس دور۲ | 39 | `docs/knowledge-base/research/` | ایندکس تاریخی |
| 2 | `SECURITY_PRIVACY_FA.md` | امنیت/حریم | 375 | `docs/knowledge-base/research/` | مرجع |
| 2 | `SINGBOX_XRAY_FA.md` | هسته پروکسی | 472 | `docs/knowledge-base/research/` | مرجع؛ منسوخ جزئی |
| 3 | `CELLULAR_MODEM_PROJECTS_FA.md` | پروژه مودم سلولی | 187 | `docs/knowledge-base/research/` | مرجع خارجی |
| 3 | `GLOBAL_VPN_ROUTERS_FA.md` | روتر VPN جهانی | 178 | `docs/knowledge-base/research/` | مرجع خارجی |
| 3 | `IRAN_PANELS_FA.md` | پنل ایران | 266 | `docs/knowledge-base/research/` | مرجع بازار؛ قیمت لحظه‌ای |
| 3 | `MULTIWAN_PRODUCTS_FA.md` | محصولات Multi-WAN | 218 | `docs/knowledge-base/research/` | مرجع خارجی |
| 3 | `OPENWRT_PANELS_FA.md` | پنل OpenWrt | 201 | `docs/knowledge-base/research/` | مرجع |
| 3 | `SIMILAR3_INDEX_FA.md` | ایندکس دور۳ | 34 | `docs/knowledge-base/research/` | ایندکس تاریخی |
| 4 | `CELLULAR_LAYER_FA.md` | لایه سلولی | 326 | `docs/knowledge-base/research/` | canonical تصمیم لایه |
| 4 | `FIRMWARE_BLUEPRINT_FA.md` | نقشه فریمور | 77 | `docs/knowledge-base/research/` | canonical خلاصه؛ نیازمند به‌روزرسانی |
| 4 | `MULTIWAN_LAYER_FA.md` | لایه Multi-WAN | 149 | `docs/knowledge-base/research/` | canonical تصمیم لایه |
| 4 | `QOS_PARENTAL_LAYER_FA.md` | لایه QoS/والدین | 323 | `docs/knowledge-base/research/` | canonical تصمیم لایه |
| 4 | `UI_UPDATE_SECURITY_FA.md` | UI/آپدیت/امنیت | 231 | `docs/knowledge-base/research/` | مرجع؛ منسوخ جزئی |
| 4 | `VPN_PROXY_LAYER_FA.md` | لایه VPN/Proxy | 422 | `docs/knowledge-base/research/` | canonical تصمیم لایه |
| 4 | `WIFI_MESH_LAYER_FA.md` | Wi-Fi/مش | 190 | `docs/knowledge-base/research/` | مرجع؛ منسوخ جزئی |
| 5 | `D5H_IDENTITY_FA.md` | هویت D5H | 371 | `docs/knowledge-base/research/` | canonical هویت D5H |
| 5 | `IRAN_CELLULAR_FA.md` | سلولی ایران | 276 | `docs/knowledge-base/research/` | مرجع |
| 5 | `IRAN_HARDWARE_FA.md` | بازار سخت‌افزار ایران | 132 | `docs/knowledge-base/research/` | مرجع؛ دامنه اصلاح‌شده |
| 5 | `LICENSING_COMMERCIAL_FA.md` | لایسنس/تجاری | 396 | `docs/knowledge-base/research/` | مرجع |
| 5 | `PROTOCOL_FRONTIER_FA.md` | مرز پروتکل ۲۰۲۶ | 342 | `docs/knowledge-base/research/` | canonical پروتکل |
| 5 | `RESEARCH5_INDEX_FA.md` | ایندکس دور۵ | 35 | `docs/knowledge-base/research/` | ایندکس تاریخی |
| 5 | `X28_DWR_DEEP_FA.md` | X28/DWR | 140 | `docs/knowledge-base/research/` | canonical X28 (DWR فقط مرجع) |
| 6 | `ACCESSIBILITY_I18N_FA.md` | دسترسی‌پذیری/i18n | 323 | `docs/knowledge-base/research/` | canonical |
| 6 | `ANTENNA_RF_FA.md` | آنتن/RF | 191 | `docs/knowledge-base/research/` | مرجع؛ شواهد متناقض |
| 6 | `BACKUP_MIGRATION_FA.md` | بکاپ/مهاجرت | 261 | `docs/knowledge-base/research/` | canonical |
| 6 | `CAPTIVE_PORTAL_GUEST_FA.md` | مهمان/کپتیو | 175 | `docs/knowledge-base/research/` | canonical |
| 6 | `DNS_DEEP_FA.md` | DNS عمیق | 257 | `docs/knowledge-base/research/` | canonical DNS |
| 6 | `FIREWALL_IDS_FA.md` | فایروال/IDS | 250 | `docs/knowledge-base/research/` | canonical |
| 6 | `PARENTAL_DEEP_FA.md` | والدین عمیق | 210 | `docs/knowledge-base/research/` | canonical والدین |
| 6 | `PERFORMANCE_TUNING_FA.md` | کارایی T750 | 193 | `docs/knowledge-base/research/` | مرجع مشروط به هویت |
| 6 | `POWER_UPS_FA.md` | توان/UPS | 195 | `docs/knowledge-base/research/` | مرجع؛ نامشخص |
| 6 | `RESEARCH6_INDEX_FA.md` | ایندکس دور۶ | 43 | `docs/knowledge-base/research/` | ایندکس تاریخی |
| 6 | `TESTING_QA_FA.md` | تست/QA | 327 | `docs/knowledge-base/research/` | canonical |
| 7 | `D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA.md` | بوت/ریکاوری | 550 | `docs/research/` | canonical ریکاوری |
| 7 | `IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA.md` | خرابی ISP/IPv6/DNS | 363 | `docs/research/` | canonical failure-mode |
| 7 | `MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA.md` | MPTCP | 251 | `docs/research/` | canonical MPTCP |
| 7 | `RD_ROUND7_SUMMARY_FA.md` | خلاصه دور۷ | 33 | `docs/research/` | ایندکس تاریخی |
| 8 | `CELLULAR_AT_COMMANDS_FA.md` | دستور AT | 489 | `docs/research/` | canonical AT (مشروط) |
| 8 | `PANEL_UX_SPEC_FA.md` | مشخصات UX پنل | 642 | `docs/research/` | canonical UX |
| 8 | `RD_ROUND8_INDEX_FA.md` | ایندکس دور۸ | 20 | `docs/research/` | ایندکس تاریخی |
| 8 | `SPLIT_ROUTING_LISTS_FA.md` | لیست split | 174 | `docs/research/` | canonical لیست‌ها |
| 8 | `UPDATE_OTA_DESIGN_FA.md` | OTA امضاشده | 517 | `docs/research/` | canonical OTA |
| 8 | `USERSPACE_BONDING_VPS_FA.md` | bonding فضای کاربر/VPS | 297 | `docs/research/` | canonical bonding اجرایی |
| 8 | `WIFI6_MT7915_FA.md` | Wi-Fi6/MT7915 | 306 | `docs/research/` | canonical Wi-Fi (مشروط) |
| 9 | `PRICING_BUSINESS_FA.md` | قیمت/کسب‌وکار | 391 | `docs/research/` | canonical قیمت؛ لحظه‌ای |
| 9 | `RD_ROUND9_INDEX_FA.md` | ایندکس دور۹ | 18 | `docs/research/` | ایندکس تاریخی |
| 9 | `ROADMAP_MVP_FA.md` | نقشه راه MVP | 220 | `docs/research/` | canonical اولویت |
| 9 | `SUPPLY_CHAIN_SBOM_FA.md` | SBOM/زنجیره تأمین | 236 | `docs/research/` | canonical |
| 9 | `SUPPORT_OPERATIONS_FA.md` | پشتیبانی/RMA | 599 | `docs/research/` | canonical |
| 9 | `TELEMETRY_PRIVACY_FA.md` | تله‌متری/حریم | 417 | `docs/research/` | canonical |
| 9 | `THREAT_MODEL_FA.md` | مدل تهدید | 282 | `docs/research/` | canonical |
## ۷) برنامهٔ تجمیع برای کدرها/اسناد (بدون حذف، بدون بازنویسی محتوا در گام اول)

**گام ۰ — انجماد و اعلام (نیم‌روز، فقط اسناد):**
1. این سند به‌عنوان نقشهٔ موقت پیکره لینک شود؛ تصمیم خانهٔ واحد پژوهش گرفته شود: پیشنهاد `[INFERRED]` ‏`docs/research/` برای همه، با redirect/لینک از `docs/knowledge-base/research/` (چون دور۷–۹ و ارجاع‌های `21_OPEN_QUESTIONS` همین حالا آنجا هستند).
2. قرارداد برچسب واحد اعلام شود: `CONFIRMED=تأییدشده`، `CLAIMED=ادعا`، `INFERRED=استنتاج`، `UNKNOWN=نامشخص`؛ اسناد قدیمی بازنویسی نشوند، فقط نگاشت در ایندکس بیاید.

**گام ۱ — بنرگذاری (مکانیکی، قابل اسکریپت):**
3. بالای هر سند «مرجع/منسوخ جزئی» در جدول بخش ۶ یک بنر سه‌خطی: وضعیت، canonical موضوع، تاریخ. بالای ۳۱ سند بدون `LAB_ONLY` همان بنر با ذکر `LAB_ONLY` و دامنهٔ فقط D5H+X28.
4. اسناد یتیم (`IMPLEMENTATION_BACKLOG_FA`, `COMPETITOR_FEATURES_FA`, `BAND_LOCK_UX_FA`, ممیزی امنیتی) وارد ایندکس واحد شوند؛ پیش‌نویس تکراری `backlog/GUEST_CAPTIVE_PORTAL_FA.md` آرشیو و از ایندکس حذف شود.

**گام ۲ — یک منبع حقیقت به‌ازای هر موضوع:**
5. برای هر خوشهٔ بخش ۳، canonical لینک متقابل به اسناد مرجع بگیرد و اسناد مرجع فقط به canonical ارجاع دهند؛ تصمیم تکراری در سند مرجع با «تصمیم نهایی در X» جایگزین شود (نه حذف یافته‌ها).
6. `FIRMWARE_BLUEPRINT_FA` بازنویسی شود: یک صفحهٔ لایه‌ها با لینک به canonical هر لایه (دور۴ + دور۶–۹)؛ این تنها بازنویسی محتوایی گام اول است.

**گام ۳ — بهداشت مستمر:**
7. هر سند جدید: سربرگ اجباری (تاریخ، دامنهٔ D5H+X28، `LAB_ONLY`، برچسب‌ها، «جایگزین/مکمل کدام سند») و ثبت در ایندکس واحد در همان PR؛ ایندکس دور جدید ساخته نشود.
8. قیمت/نسخه/وضعیت فیلترینگ: هر عدد با تاریخ بررسی؛ بازبینی دوره‌ای فقط برای اسناد canonical بازار/پروتکل.
9. گیت خروج از `LAB_ONLY` فقط از مسیر `ROADMAP_MVP_FA` بخش ۵ و گیت‌های ریکاوری؛ هیچ سند پژوهشی به‌تنهایی آن را باز نمی‌کند.

**معیار پذیرش تجمیع:** کدر جدید با خواندن ایندکس واحد + حداکثر یک canonical به‌ازای هر موضوع به تصمیم برسد؛ هیچ موضوعی دو «حرف آخر» نداشته باشد؛ هر سند قدیمی در سه خط اول وضعیتش را بگوید؛ جستجوی `LAB_ONLY` در پیکره ۶۲/۶۲ شود.

## ۸) منابع این نقشه

فهرست و تیتر و شمار خط و هش فایل‌های محلی زیر در 2026-12-26 بررسی شد `[CONFIRMED]`: `research/` تا `research9/` (۶۲ سند، ۱۷٬۰۱۶ خط)، پوشه‌های `research*-push/` (یکسان با محلی + `21_OPEN_QUESTIONS.md` اضافه در دور۷)، `competitor/`, `backlog-push/`, `bandlock-push/`, `audit-push/`, `backlog/`, `src/docs/`, `mainfull/repo/docs/`. وضعیت زندهٔ ریپو و PRهای تا ۷۹ در این دور بررسی نشد `[UNKNOWN]` و باید توسط ایجنت اصلی با ریپو تطبیق داده شود.
