# بک‌لاگ یکپارچهٔ پیاده‌سازی HomeNet OS — تجمیع پژوهش‌ها

- تاریخ: 2026-12-26 — `INFERRED`: این سند نقشهٔ اجراست، نه گزارش پیشرفت محصول.
- دامنهٔ سخت‌افزاری فقط **GreenPacket D5H (D5H-EA62)** و **ZLT X28** است — `CONFIRMED` طبق `docs/SCOPE_FA.md`.
- قانون **LAB_ONLY** برقرار است: هیچ فلش، تغییر تنظیمات، ریبوت، SSH یا exploit روی مودم واقعی — `CONFIRMED` طبق `docs/SCOPE_FA.md` و `AGENTS.md`.
- مبنا: ۴۹ فایل `docs/knowledge-base/research/` به‌علاوهٔ `docs/knowledge-base/COMPETITOR_FEATURES_FA.md` در main تا PR #53 — `CONFIRMED` از فهرست GitHub در 2026-12-26 (main=`3de980b`).
- پیشنهادهای تکراری دورهای ۱ تا ۶ و اسناد لایه‌ای در یک ردیف ادغام شده‌اند؛ سند مبدأ در ستون «منبع» آمده است — `INFERRED` (داوری تجمیع‌کننده).
- سه سند `IPV6_TRANSITION_FA.md` (#47)، `REMOTE_MANAGEMENT_OBSERVABILITY_FA.md` (#45) و `TIME_SYNC_NTP_FA.md` (#53) هنگام تجمیع به‌علت محدودیت نرخ GitHub (HTTP 429) دوباره خوانده نشدند؛ ردیف‌های مربوط به آن‌ها از عنوان PR و ایندکس‌ها آمده و باید پیش از شروع کار با متن سند تطبیق داده شوند — `UNKNOWN`.

## قرارداد برچسب شواهد

| برچسب | معنا |
|---|---|
| `CONFIRMED` | مستقیم در کد/تست/CI ریپو یا سند مرجع پروژه دیده شده است |
| `STRONGLY_SUPPORTED` | چند منبع معتبر مستقل هم‌جهت‌اند |
| `REPORTED` | ادعای فروشنده/جامعه/منبع ثانویه؛ راستی‌آزمایی نشده |
| `INFERRED` | استنتاج مهندسی یا داوری اولویت‌بندی ما |
| `UNKNOWN` | هنوز established نشده؛ نباید در UI یا وعدهٔ محصول بیاید |

> هشدار: «انجام‌شده در کد» یعنی روی main با تست آفلاین/CI؛ به معنای کارکرد روی D5H/X28 واقعی نیست — `CONFIRMED` (همهٔ ماژول‌های اشتراک با سربرگ LAB_ONLY هستند).

---

## (الف) انجام‌شده در کد — تأییدشده با CI/QEMU/تست آفلاین

| # | مورد | شاهد | برچسب |
|---|---|---|---|
| A1 | پارسر اشتراک v2ray محتوامحور `product/subscription/parse.cjs` + تست | PR #35 روی main | `CONFIRMED` |
| A2 | انتخاب سریع‌ترین نود + برنامه‌ریز refresh (`select.cjs`، `refresh.cjs`) + تست | PR #37 | `CONFIRMED` |
| A3 | اجراکنندهٔ probe با تابع تزریقی (`probe.cjs`) + تست | PR #40 | `CONFIRMED` |
| A4 | probe واقعی TCP-connect (`tcp-probe.cjs`) + تست loopback | PR #42 | `CONFIRMED` |
| A5 | پل LAB_ONLY اشتراک به profile-import هسته (`core-bridge.cjs`) + تست بین‌زبانی با `hn_vpn.parse_vless` | PR #52 | `CONFIRMED` |
| A6 | اعتبارسنجی endpointهای vmess، رد probe آینده، اجرای سوئیت‌ها در CI، ساعت مشترک refresh/probe/select | PR #51 و کامیت `35bb7ec` | `CONFIRMED` |
| A7 | بستن نشت DNS در VPN سراسری + محدودکردن DNS_OUT مستقیم + بستن egress link-local | PR #16 و #17 | `CONFIRMED` |
| A8 | اعتبارسنجی پاسخ DNS probe، الزام NOERROR، پاسخ root query در packet lab | PR #28، #33، #50 | `CONFIRMED` |
| A9 | تست دسترس‌ناپذیری مستقیم پورت‌های DNS تونل | PR #32 | `CONFIRMED` |
| A10 | اعمال سیاست دستگاه روی port-forward | PR #30 | `CONFIRMED` |
| A11 | هستهٔ گیت‌وی تراکنشی (VPN/QoS/firewall/DNS/پنل) `product/gateway/core/hn_*.py` | PR #7 و #12 | `CONFIRMED` |
| A12 | بک‌اند iptables/ipset برای کرنل 4.19 (`hn_xtables.py`) | PR #8 | `CONFIRMED` |
| A13 | چک سینتکس nftables و xtables-legacy در CI (`check_nft_syntax.py`، `check_xtables_syntax.py`) | PR #23 و #24 | `CONFIRMED` |
| A14 | rollback تمیز، deadline پروب، ری‌استارت xray | PR #19 | `CONFIRMED` |
| A15 | رد جفت WAN ناسازگار OpenWrt + پوشش هر دو پروفایل هدف در تست | PR #18 | `CONFIRMED` |
| A16 | رد منبع ناشناختهٔ قواعد legacy | PR #14 | `CONFIRMED` |
| A17 | رجیستر شواهد D5H + گیت‌های ریکاوری + validator و اجرای آن در CI | PR #11 و #15 | `CONFIRMED` |
| A18 | کاتالوگ endpointهای فقط‌خواندنی WebUI مشاهده‌شدهٔ D5H + سخت‌سازی اعتبارسنجی ورودی | PR #27، #29، #31 | `CONFIRMED` |
| A19 | hygiene ریپو: اسکن مسیرهای Unicode و محتوای staged (`scripts/check_repo_hygiene.py`) | PR #25 و #26 | `CONFIRMED` |
| A20 | CI و hygiene و clean-clone kit check (HNET-06) | PR #9 | `CONFIRMED` |
| A21 | حاکمیت مستقل از ایجنت | PR #10 | `CONFIRMED` |
| A22 | سند محدودهٔ فقط D5H+X28 و سند UX قفل باند/سلول کاربرمحور | PR #43 و #46 | `CONFIRMED` |

---

## (ب) قابل پیاده‌سازی آفلاین همین هفته — بدون سخت‌افزار، بدون شبکهٔ واقعی

اولویت: P0 = همین هفته اول، P1 = همین هفته دوم، P2 = اگر ظرفیت ماند. همهٔ ردیف‌ها LAB_ONLY و با دادهٔ مصنوعی/ماک هستند — `INFERRED`.

| # | اولویت | کار (دوپلیکیت‌زدایی‌شده) | فایل هدف | معیار پذیرش | تست | منبع | برچسب |
|---|---|---|---|---|---|---|---|
| B1 | P0 | مدل دادهٔ یکپارچهٔ Policy: Device→Egress (WAN/VPN/direct/block) × QoS با رفتار خرابی صریح | `product/gateway/core/hn_config.py` | هر دستگاه دقیقاً یک egress و یک رفتار خرابی دارد؛ کانفیگ ناقص fail-closed رد می‌شود | تست واحد جدید در `product/gateway/core/tests/` | SIMILAR3_INDEX، FIRMWARE_BLUEPRINT | `INFERRED` |
| B2 | P0 | مدل نرمال نود مستقل از هسته + probe قابلیت از نسخهٔ هسته (sing-box/Xray) به‌صورت تابع خالص روی خروجی ضبط‌شده | `product/subscription/` (ماژول جدید) | نود XHTTP فقط به Xray و Hysteria2/TUIC فقط به sing-box نسبت داده می‌شود؛ قابلیت نامعلوم = رد، نه حدس | تست واحد با fixture نسخه‌ها | RESEARCH_INDEX، SINGBOX_XRAY، PROTOCOL_FRONTIER | `STRONGLY_SUPPORTED` |
| B3 | P0 | renderer کانفیگ sing-box و Xray از مدل نرمال + golden file | `product/gateway/core/hn_vpn.py` یا ماژول جدید | خروجی برای fixture ثابت بایت‌به‌بایت پایدار است؛ راز در لاگ/خطا چاپ نمی‌شود | golden test؛ `sing-box check`/`xray -test` فقط اگر باینری در CI موجود بود | RESEARCH2_INDEX، VPN_PROXY_LAYER | `INFERRED` |
| B4 | P0 | پروفایل منبع geo ایران: اعتبارسنجی دسته‌ها (geosite/geoip/بانک/دولت)، seed داخلی، به‌روزرسانی اتمیک و rollback با fetcher تزریقی | `product/subscription/` یا `product/gateway/core/` | دستهٔ نامعتبر یا دانلود ناقص، نسخهٔ قبلی را دست‌نخورده نگه می‌دارد؛ لیست بانک/دولت fail-closed | تست واحد با fetcher جعلی و fixture خراب | IRAN_SPLIT_PROTOCOLS، IRAN_CELLULAR، RESEARCH5_INDEX | `STRONGLY_SUPPORTED` |
| B5 | P0 | هدرهای `subscription-userinfo` (حجم/انقضا) و رفتار UA در refresh؛ URL اشتراک = credential و هرگز لاگ نشود | `product/subscription/refresh.cjs` | هدر خوانده و نرمال می‌شود؛ URL در هیچ خروجی/خطایی نیست | تست واحد + grep روی خروجی تست | IRAN_SPLIT_PROTOCOLS، RESEARCH_INDEX | `STRONGLY_SUPPORTED` |
| B6 | P0 | گسترش پارسر به ss/trojan/hysteria2/tuic و dedupe نودها | `product/subscription/parse.cjs` | هر فرمت fixture معتبر پارس و fixture خراب رد می‌شود؛ تکراری‌ها یکی می‌شوند | تست واحد per-format | COMPETITOR_FEATURES، PROTOCOL_FRONTIER | `INFERRED` |
| B7 | P0 | جدول تصمیم مسیریابی REALITY آگاه از نسخه + fallback خودکار به Xray (شکست MLKEM) به‌صورت منطق خالص | `product/subscription/` | ترکیب نسخهٔ ناسازگار هرگز به sing-box نمی‌رود | تست ماتریس نسخه‌ها | RESEARCH5_INDEX، PROTOCOL_FRONTIER | `REPORTED` |
| B8 | P0 | منطق health چندWAN: k-از-n، hysteresis، anti-flap، تفکیک «لینک وصل» از «اینترنت دارد» (تابع خالص روی نمونهٔ ضبط‌شده) | `product/gateway/core/hn_health.py` | flap کوتاه failover نمی‌سازد؛ قطعی پایدار دقیقاً یک بار سوییچ می‌کند | تست واحد با سری زمانی مصنوعی | MULTIWAN_DEEP، SIMILAR3_INDEX، COMPETITOR_FEATURES | `INFERRED` |
| B9 | P1 | دفتر سهمیهٔ ماندگار (ledger) با throttle نرم و بازیابی بعد از ریبوت؛ شمارندهٔ خام کرنل منبع حقیقت نیست | `product/quota/` | ریبوت شبیه‌سازی‌شده مصرف را گم یا دوبار حساب نمی‌کند؛ IPv6 هم‌سنگ IPv4 | تست واحد ledger | QOS_QUOTA_PARENTAL، QOS_PARENTAL_LAYER | `INFERRED` |
| B10 | P1 | مدل زمان‌بندی والدین: گروه فرزند، خواب، مکث، قرنطینهٔ دستگاه جدید، تقویم هفتگی | `product/gateway/core/hn_config.py` + پنل | بازهٔ ممنوع در مدل به block صریح تبدیل می‌شود؛ «زمان اپ» برچسب برآوردی دارد | تست واحد مدل + تست رندر پنل | PARENTAL_DEEP، COMPETITOR_FEATURES | `INFERRED` |
| B11 | P1 | مدل سیاست مهمان/IoT: SSID/VLAN جدا، client isolation، قرنطینهٔ ناشناس (بدون وابستگی به MAC) | `product/gateway/core/hn_render.py` | رندر مهمان هیچ مسیر به LAN اصلی ندارد؛ MAC تصادفی سیاست را نمی‌شکند | تست رندر + assert نبود قاعدهٔ forward به LAN | GUEST_CAPTIVE_PORTAL، CAPTIVE_PORTAL_GUEST، RESEARCH6_INDEX | `STRONGLY_SUPPORTED` |
| B12 | P1 | مدل سیاست DNS سه‌کلاسه (ایران مستقیم/تونل/block) + تشخیص پاسخ فیلترینگ/rebinding در منطق خالص | `product/gateway/core/hn_render.py`، `hn_probe.py` | پاسخ مسموم/rebinding به‌عنوان سالم قبول نمی‌شود (ادامهٔ A8) | تست واحد با پاسخ‌های ضبط‌شده | DNS_DEEP، SECURITY_PRIVACY | `STRONGLY_SUPPORTED` |
| B13 | P1 | مدل سیاستی واحد فایروال + capability probe و رندر xtables (پیش‌فرض انکار WAN) | `product/gateway/core/hn_xtables.py` | یک مدل، خروجی پایدار؛ قابلیت ناموجود = خطای صریح، نه قاعدهٔ نصفه | تست رندر + `check_xtables_syntax.py` | FIREWALL_IDS، RESEARCH6_INDEX | `INFERRED` |
| B14 | P1 | مدل تنظیم قفل باند/سلول کاربرمحور: Auto پیش‌فرض، چک‌باکس per-SIM، پریست اختیاری B3+B7، اعمال تراکنشی با rollback (فقط مدل و UI، بدون تماس با مودم) | `product/gateway/core/panel.js` + مدل کانفیگ | هیچ ترکیب باندی هاردکد نیست؛ بازگشت به Auto یک کلیک است؛ ترکیب ناممکن قابل اعمال نشان داده نمی‌شود | تست مدل + تست پنل | BAND_LOCK_UX | `CONFIRMED` (الزام محصول) |
| B15 | P1 | بکاپ نسخه‌دار: خروجی بدون راز + قالب رمزنگاری‌شده (age)، بازیابی با پیش‌نمایش و ضد path-traversal | ماژول جدید زیر `product/gateway/` | بکاپ بدون راز هیچ credential ندارد؛ مسیر مخرب در restore رد می‌شود | تست واحد + تست نشت راز | BACKUP_MIGRATION، UI_UPDATE_SECURITY | `INFERRED` |
| B16 | P1 | نسخه‌بندی کانفیگ: `schema_version` + migration شماره‌دار + ویزارد first-run اتمیک (رمز مدیر اجباری، WAN بسته تا تکمیل) در سطح مدل | `product/gateway/core/hn_config.py`، پنل | کانفیگ قدیمی یا مهاجرت می‌شود یا با خطای روشن رد؛ حالت نیمه‌کاره ذخیره نمی‌شود | تست migration با fixture نسخه‌های قبلی | UI_UPDATE_SECURITY، FIRMWARE_BLUEPRINT | `INFERRED` |
| B17 | P1 | i18n/دسترسی‌پذیری پنل: RTL معماری، جلالی با `Intl`، ایزوله‌سازی bidi برای IP/URL/SSID، ارقام فارسی/لاتین | `product/gateway/core/panel.js`، `panel.css` | IP و SSID در متن فارسی به‌هم نمی‌ریزند؛ تاریخ جلالی درست رندر می‌شود | تست رندر/اسنپ‌شات | ACCESSIBILITY_I18N | `STRONGLY_SUPPORTED` |
| B18 | P1 | اسکلت رکورد سلامت و گزارش تست با برچسب شواهد و گیت‌های انتشار hard-fail | `scripts/` یا `product/gateway/evidence.js` | گزارش بدون برچسب شواهد یا با گیت ردشده «سبز» نمی‌شود | تست واحد validator | TESTING_QA، RESEARCH6_INDEX | `INFERRED` |
| B19 | P2 | مدل دادهٔ سیگنال نرمال LTE/NR (RSRP/RSRQ/SINR) و داشبورد فقط‌خواندنی LAB_ONLY با دادهٔ ماک | `product/d5h/` | مقادیر نامعتبر/گمشده به‌صورت UNKNOWN نشان داده می‌شوند، نه صفر | تست واحد نرمال‌سازی | CELLULAR_LAYER، ANTENNA_RF | `INFERRED` |
| B20 | P2 | مانیفست آپدیت امضاشده Ed25519 + ضد rollback (`security_version`) در سطح قالب و verifier آفلاین | ماژول جدید + `scripts/` | مانیفست دست‌کاری‌شده یا قدیمی‌تر رد می‌شود | تست واحد با کلید تست | SECURITY_PRIVACY، UI_UPDATE_SECURITY | `STRONGLY_SUPPORTED` |
| B21 | P2 | SBOM و چک‌لیست تعهدات لایسنس هر ریلیز؛ تصمیم GPL-3.0/Apache-2.0 و CLA/DCO به‌صورت سند تصمیم | `docs/knowledge-base/` | هر جزء (sing-box GPL، Xray MPL و…) ردیف لایسنس و سورس متناظر دارد | بررسی دستی + hygiene | LICENSING_COMMERCIAL، RESEARCH5_INDEX | `STRONGLY_SUPPORTED` |
| B22 | P2 | مدل سیاست IPv6 سه‌حالت مجاز و مدل همگام‌سازی زمان NTP/NTS (فقط مدل/کانفیگ؛ تطبیق با متن #47 و #53 پیش از شروع) | `product/gateway/core/hn_config.py` | حالت چهارم IPv6 قابل ذخیره نیست؛ ساعت نامعتبر رفتار fail-closed دارد | تست واحد مدل | IPV6_TRANSITION، TIME_SYNC_NTP | `UNKNOWN` |
| B23 | P2 | شمای observability محلی (متریک/لاگ ساخت‌یافته، بدون ابر و بدون ارسال بیرونی؛ تطبیق با متن #45 پیش از شروع) | `product/gateway/` | هیچ فیلد راز/PII در شمای خروجی نیست | تست شمای خروجی | REMOTE_MANAGEMENT_OBSERVABILITY | `UNKNOWN` |
| B24 | P2 | قرارداد هندلرهای netifd/وای‌فای با ماک و ماشین حالت A/B و kmod-provides آفلاین | `product/gateway/core/hn_openwrt.py` | گذار حالت نامعتبر رد می‌شود؛ mark-good فقط بعد از سلامت | تست واحد ماشین حالت | RESEARCH5_INDEX، MEDIATEK_SILICON | `INFERRED` |

---

## (پ) نیازمند آزمایشگاه QEMU/Linux (netns/VM) — نه سخت‌افزار واقعی

| # | کار | چرا QEMU | معیار خروج | منبع | برچسب |
|---|---|---|---|---|---|
| C1 | تست نشت kill-switch دو لایه: forward policy drop + جدول اختصاصی با blackhole fallback؛ سقوط جدول خالی PBR به main | نشت فقط در دیتاپلین دیده می‌شود | در flap تونل هیچ بسته‌ای بیرون تونل نمی‌رود | SECURITY_PRIVACY، RESEARCH2_INDEX | `STRONGLY_SUPPORTED` |
| C2 | ماتریس failover/load-balance: probe سنجاق‌شده به همان WAN، flush گزینشی conntrack فقط WAN مرده، گارد `ct mark == 0` | رفتار conntrack/مارکینگ | سوییچ بدون نشت و بدون قطع فلوهای سالم | MULTIWAN_DEEP، MULTIWAN_LAYER، TESTING_QA | `STRONGLY_SUPPORTED` |
| C3 | رهگیری شفاف TPROXY پیش‌فرض، Redirect fallback، TUN سازگاری روی کرنل آزمایشگاهی | وابسته به ماژول کرنل | هر سه مسیر با ترافیک مصنوعی و بدون نشت DNS | VPN_PROXY_LAYER، SINGBOX_XRAY | `INFERRED` |
| C4 | split ایران دو لایه IP+دامنه با fwmark در netns | تعامل DNS و مسیریابی | دامنهٔ ایرانی مستقیم، بقیه از تونل، هم‌زمان | IRAN_SPLIT_PROTOCOLS، DNS_DEEP | `INFERRED` |
| C5 | نشت IPv6 و rebinding و بستن راه‌های فرار DNS | دیتاپلین | IPv6 یا از تونل می‌رود یا بسته است؛ حالت نشت وجود ندارد | SECURITY_PRIVACY، DNS_DEEP | `STRONGLY_SUPPORTED` |
| C6 | جداسازی مهمان/IoT و کپتیو پورتال سبک xtables + ووچر محلی + CAPPORT (RFC 8908/8910) | VLAN/zone واقعی در VM | مهمان به LAN و به هم نمی‌رسد؛ پورتال فقط مهمان را می‌گیرد | GUEST_CAPTIVE_PORTAL، CAPTIVE_PORTAL_GUEST | `STRONGLY_SUPPORTED` |
| C7 | CAKE/SQM و HTB+fq_codel و IFB ingress و هزینهٔ CPU در VM | qdisc واقعی | اندازه‌گیری قبل/بعد با پروتکل بنچمارک؛ بدون عدد تبلیغاتی | QOS_PARENTAL_LAYER، PERFORMANCE_TUNING | `INFERRED` |
| C8 | bonding اختیاری با Hub کاربر از تونل UDP userspace (نامزد glorytun)؛ بدون Hub وعده‌ای نیست | نیازمند دو سر تونل | بازترکیب در Hub اثبات شود؛ قطع یک WAN فلو را نمی‌کشد | MULTIWAN_LAYER، SIMILAR_PRODUCTS | `REPORTED` |
| C9 | آپدیت A/B شبیه‌سازی‌شده، rollback، قطع برق وسط نوشتن overlay | چرخهٔ بوت/فایل‌سیستم | دستگاه مجازی همیشه به ایمیج سالم برمی‌گردد | UI_UPDATE_SECURITY، POWER_UPS، TESTING_QA | `INFERRED` |
| C10 | soak test و regression suite و ماتریس failover خودکار در CI/QEMU | زمان و تکرار | گزارش تست با برچسب شواهد (B18) سبز شود | TESTING_QA | `INFERRED` |
| C11 | بنچمارک منابع sing-box/Xray روی ARM ضعیف شبیه‌سازی‌شده (بودجهٔ RAM/فلش) | سقف منابع | عدد اندازه‌گیری‌شده، نه برآورد سند | SINGBOX_XRAY، FIRMWARE_BLUEPRINT | `UNKNOWN` |
| C12 | feed اختصاصی OpenWrt + ایمیج ImageBuilder آزمایشی (بدون فورک درخت) | ساخت ایمیج | ایمیج بازتولیدپذیر با مانیفست | FIRMWARES_OS، RESEARCH_INDEX | `INFERRED` |

> موفقیت QEMU اثبات سازگاری سخت‌افزاری نیست — `CONFIRMED` طبق `AGENTS.md`.

---

## (ت) نیازمند شواهد سخت‌افزاری D5H/X28 — تا آن موقع LAB_ONLY و بدون وعده

| # | پرسش/کار | روش مجاز فعلی | منبع | برچسب |
|---|---|---|---|---|
| D1 | هویت قطعی D5H-EA62: T750 در برابر ادعای Snapdragon X55 برای EA62-1؛ عکس PCB/teardown و FCC ID مخصوص D5H پیدا نشد | فقط بازرسی فقط‌خواندنی مجاز و اسناد عمومی | D5H_IDENTITY، RESEARCH5_INDEX | `STRONGLY_SUPPORTED` (T750) / `UNKNOWN` (PCB) |
| D2 | RAM/فلش واقعی هر دو دستگاه و کانفیگ کرنل vendor و ماژول‌ها (nftables، TPROXY، CAKE، IFB، nft quota) | probe فقط‌خواندنی ثبت‌شده | RESEARCH6_INDEX، FIRMWARE_BLUEPRINT | `UNKNOWN` |
| D3 | پسوند MT7531 (AE/BE/DE) و توپولوژی سوییچ؛ DTS بدون آن نوشته نمی‌شود | شواهد داخلی/اسناد | MEDIATEK_SILICON | `UNKNOWN` |
| D4 | رادیو MT7915/mt76 و mac80211 بودن، سقف واقعی Wi-Fi | شواهد داخلی/اسناد | MEDIATEK_SILICON، WIFI_MESH_LAYER | `REPORTED` |
| D5 | مسیر شتاب NAT وندور PPE/HNAT و تعارضش با SQM/quota/IDS و آستانهٔ bind | اندازه‌گیری روی هر دستگاه جدا | PERFORMANCE_TUNING، RESEARCH6_INDEX | `REPORTED` |
| D6 | کانال AT بومی T750، قفل باند/سلول واقعی، CA comboها، APN و رفتار اپراتورهای ایران (B3+B7 ستون LTE) | فقط‌خواندنی؛ تغییر تنظیم ممنوع تا گیت ریکاوری | CELLULAR_LAYER، IRAN_CELLULAR، BAND_LOCK_UX | `REPORTED` |
| D7 | پورت آنتن خارجی هر دو دستگاه (شواهد متناقض) و آستانه‌های سیگنال میدانی | بازرسی فیزیکی | ANTENNA_RF | `UNKNOWN` |
| D8 | بوت‌لودر، پارتیشن، A/B واقعی، Secure Boot، ریکاوری و ضد brick؛ الگوی X28 (userspace روی کرنل vendor 4.19) به D5H تعمیم داده نمی‌شود | اسناد عمومی و رجیستر شواهد (A17) | X28_DWR_DEEP، MEDIATEK_SILICON، D5H_X28 | `REPORTED` (X28) / `UNKNOWN` (D5H) |
| D9 | حرارت و throttling و توان واقعی آداپتور/USB و سایزینگ UPS (شرط 12V/≥2A و ≥38Wh محاسباتی است) | اندازه‌گیری مجاز فقط‌خواندنی | POWER_UPS، PERFORMANCE_TUNING | `INFERRED` |
| D10 | کارایی واقعی پروتکل‌ها (REALITY/XHTTP/Hysteria2/TUIC) روی اپراتورهای ایران و روی CPU هدف؛ تا داده نباشد عدد سرعت در UI نمی‌آید | تست میدانی مجاز در چارچوب LAB_ONLY | PROTOCOL_FRONTIER، RESEARCH_INDEX | `UNKNOWN` |
| D11 | eSIM/eUICC و SMS/USSD روی مودم داخلی T750 | شواهد سخت‌افزاری | CELLULAR_LAYER | `UNKNOWN` |
| D12 | شناسنامهٔ ریویژن D5H/X28 به‌صورت fail-closed (تلهٔ ریویژن در مرجع‌ها) | رجیستر شواهد | IRAN_HARDWARE، RESEARCH5_INDEX | `INFERRED` |

---

## (ث) خارج از محدوده — طبق `docs/SCOPE_FA.md` (فقط D5H و X28)

| # | مورد خارج از محدوده | دلیل | برچسب |
|---|---|---|---|
| E1 | پشتیبانی/فریمور/تست برای هر مدل دیگر: WRTPro و دستگاه‌هایش، GL.iNet، Peplink، MikroTik، DWR-2000M، Google WiFi، D-Link، x86/مینی‌پی‌سی و بردها | فقط مرجع پژوهشی‌اند، نه هدف | `CONFIRMED` |
| E2 | ZLT X28 Pro به‌عنوان هدف جدا | محدوده فقط D5H و X28 است؛ شواهد X28 هم به D5H تعمیم داده نمی‌شود | `CONFIRMED` |
| E3 | کپی کد اختصاصی رقیب یا پنل بستهٔ فروشنده | فقط الگوبرداری از قابلیت؛ کامپوننت متن‌باز به‌صورت aggregation | `CONFIRMED` |
| E4 | قفل لایسنس per-device و مدل فروش قفل‌شده به دستگاه | تمایز پروژه و ریسک نقض GPLv3 با sing-box | `STRONGLY_SUPPORTED` |
| E5 | فرستادن اشتراک کاربر به مبدل عمومی subscription | پارسر ۱۰۰٪ محلی؛ URL اشتراک credential است | `CONFIRMED` |
| E6 | وعدهٔ bonding بدون نقطهٔ بازترکیب/Hub و MPTCP روی کرنل 4.19 هدف | فیزیک مسئله و سقف کرنل | `STRONGLY_SUPPORTED` |
| E7 | ادعاهای بازاریابی رقیب (سرعت، دما، «اینترنت ۱۰۰٪ آزاد») به‌عنوان واقعیت محصول | بدون اندازه‌گیری مستقل ثبت نمی‌شوند | `REPORTED` |
| E8 | Suricata/Snort و DPI سنگین به‌عنوان پیش‌فرض روی کلاس T750 | بودجهٔ CPU/RAM نامعلوم؛ حداکثر افزونهٔ خاموش فاز آخر | `INFERRED` |
| E9 | mesh چندنودی و batman-adv به‌عنوان محصول اصلی تک‌مودم | محصول یک مودم D5H/X28 است؛ backhaul سیمی پیش‌فرضِ مرجع است | `INFERRED` |
| E10 | مدیریت ابری/ریموت وابسته به سرور شرکت و جمع‌آوری تله‌متری کاربر | observability محلی؛ حریم خصوصی | `INFERRED` |
| E11 | هر تماس نوشتاری با سخت‌افزار واقعی (فلش/روت/SSH/AT/تغییر تنظیم) پیش از گیت‌های ریکاوری HNET-05 | LAB_ONLY | `CONFIRMED` |

---

## ترتیب اجرای پیشنهادی هفته

1. B1 تا B8 (P0) — `INFERRED`: ستون فقرات Policy و اشتراک و health؛ بقیه روی این‌ها سوار می‌شوند.
2. هم‌زمان در آزمایشگاه: C1 و C2 و C5 — `INFERRED`: نشت و failover گیت اعتماد محصول‌اند.
3. B9 تا B18 (P1) و C6 و C7 — `INFERRED`.
4. هیچ ردیف (ت) بدون شواهد جدید شروع نمی‌شود و هیچ ردیف (ث) شروع نمی‌شود — `CONFIRMED` طبق محدوده و LAB_ONLY.
