# HomeNet OS — فهرست اصلی (Master Index) همهٔ پژوهش‌های دور ۱ تا ۱۹ و پیشنهاد اسناد Canonical

> **برچسب کلی سند: `[LAB_ONLY]` `[D5H]` `[X28]` `[MASTER-INDEX]` `[RESEARCH-20]`**
> **دامنهٔ سخت‌افزاری: فقط GreenPacket D5H-EA62 و ZLT X28.** هر دستگاه، محصول، پنل یا فریمور دیگری که در اسناد زیر نام برده شده، فقط مرجع پژوهشی است و هدف HomeNet OS نیست.
> **وضعیت: نقشهٔ اسناد آزمایشگاهی؛ نه فریمور، نه محصول، نه مجوز فلش/روت، نه ادعای سازگاری روی سخت‌افزار واقعی و نه مجوز انتشار عمومی.**
> **تاریخ تدوین: 2026-12-26 (Asia/Tehran) | مبنا: فهرست واقعی فایل‌های محلی `~/workspace/homenet-work/research/` تا `research19/` [CONFIRMED — شمارش مستقیم فایل و خط]**
> **این سند هیچ نوشتن روی GitHub انجام نداده است؛ فقط فایل محلی است و پیشنهاد ساختار canonical در آن، تصمیمِ اجراشده نیست [CONFIRMED].**

## ۰) حکم اجرایی

1. **پیکرهٔ پژوهش دورهای ۱ تا ۱۹ شامل 125 سند Markdown و 51,294 خط است [CONFIRMED — شمارش محلی].** مسئلهٔ امروز کمبود پژوهش نیست؛ پیدا کردن «حرف آخر» هر موضوع میان چند سند هم‌پوشان است.
2. **این فهرست، مرجع مسیریابی است، نه جایگزین اسناد:** برای هر سند، دور، تعداد خط، عنوان، نوع و نقش پیشنهادی (`CANONICAL-CANDIDATE` یا `REFERENCE` یا `INDEX`) ثبت شده است.
3. **قاعدهٔ حرف آخر [INFERRED — پیشنهاد این سند]:** جدیدترین سندی که «تصمیم/اسپک» می‌گیرد بر سند قدیمی‌تری که «جمع‌آوری/مقایسه» کرده مقدم است؛ سند قدیمی حذف نمی‌شود، بنر ارجاع می‌گیرد.
4. **هیچ سند پژوهشی به‌تنهایی مجوز پیاده‌سازی روی سخت‌افزار واقعی نیست [LAB_ONLY]:** هویت دقیق سیلیکون D5H، ریویژن برد X28، زنجیرهٔ بوت و ریکاوری هنوز گیت‌های باز دارند (بخش ۷).
5. **پیشنهاد canonical (بخش ۶) پیکره را به حدود ۲۸ سند حاکم + آرشیو مرجع تقلیل می‌دهد**، بدون حذف تاریخچه و بدون تغییر ادعاهای شواهدی اسناد اصلی.
6. **قیمت‌ها، نسخه‌های نرم‌افزار و وضعیت فیلترینگ/اپراتورها در اسناد بازار، عکس لحظه‌ای‌اند [CONFIRMED از تاریخ اسناد]** و در سند canonical نباید بدون «تاریخ بررسی» بمانند.

## ۱) آمار پیکره به تفکیک دور

| دور | پوشهٔ محلی | سند | خط | نقش غالب دور |
|---:|---|---:|---:|---|
| 1 | `research/` | 6 | 1,291 | شناخت اولیه: سخت‌افزار، فریمور، بازار ایران، PassWall |
| 2 | `research2/` | 7 | 3,001 | عمق فنی: سیلیکون، Multi-WAN، QoS، امنیت، sing-box/Xray |
| 3 | `research3/` | 6 | 1,084 | نمونه‌های مشابه جهانی و ایرانی |
| 4 | `research4/` | 7 | 1,718 | تصمیم لایه‌ها و بلوپرین فریمور |
| 5 | `research5/` | 7 | 1,692 | پر کردن شکاف‌ها: هویت D5H/X28، ایران، لایسنس، پروتکل |
| 6 | `research6/` | 11 | 2,425 | موضوعات عرضی: DNS، فایروال، تست، RF، توان، i18n |
| 7 | `research7/` | 4 | 1,197 | ریسک‌های سخت: بوت/ریکاوری، خرابی ایران، MPTCP |
| 8 | `research8/` | 7 | 2,445 | اسپک‌های اجرایی: AT، UX، OTA، bonding، Wi-Fi 6 |
| 9 | `research9/` | 7 | 2,163 | محصول و عملیات: قیمت، تهدید، تله‌متری، پشتیبانی، MVP |
| 10 | `research10/` | 7 | 2,638 | تجمیع، گیت‌ها، کرنل 4.19، پشتهٔ فضای کاربری، پروب |
| 11 | `research11/` | 7 | 2,591 | قراردادها: API، مدل کانفیگ، لاگ، مهاجرت، مستندات جامعه |
| 12 | `research12/` | 7 | 2,070 | تجربهٔ کاربر: ویزارد، RBAC، اعلان، زمان‌بندی، اسپیدتست |
| 13 | `research13/` | 6 | 3,961 | اسپک‌های پیاده‌سازی ۱: سلولار، DNS، OTA/بکاپ، والدین، سهمیه، kill-switch |
| 14 | `research14/` | 6 | 4,245 | اسپک‌های پیاده‌سازی ۲: دستگاه/ریموت، فایروال UI، رفتار سخت‌افزار، Wi-Fi |
| 15 | `research15/` | 6 | 4,316 | تحویل: راهنمای کاربر، تست سخت‌افزار، انتشار/بتا، شرایط، مشارکت |
| 16 | `research16/` | 6 | 3,396 | اسپک‌های عمیق: bonding، موتور مسیریابی، IPv6، فرانت‌اند، QoS/CAKE |
| 17 | `research17/` | 6 | 3,519 | زیرساخت پنهان: DHCP/LAN، لیست‌های جغرافیایی، زمان، watchdog، سایش فلش |
| 18 | `research18/` | 6 | 3,874 | عمق تجربه و حاکمیت: اتوماسیون، RBAC/نشست، اعلان، اسپیدتست، نقشه‌راه P0 |
| 19 | `research19/` | 6 | 3,668 | ساخت و انطباق: فید/ImageBuilder، بک‌پورت کرنل، GPL، SBOM/امضا، رقبا |
| **جمع** | — | **125** | **51,294** | — |

نکته‌ها:
- دور ۱ در پوشهٔ `research/` است (بدون عدد)؛ دورهای ۲ تا ۱۹ در `research2/` تا `research19/` [CONFIRMED].
- دور ۴ و دورهای ۱۳ تا ۱۹ سند ایندکس جداگانه ندارند؛ این فهرست آن خلأ را پوشش می‌دهد [CONFIRMED].
- رشد اندازه از دور ۱۳ به بعد (اسپک‌های ۴۰۰ تا ۱٬۰۰۰+ خطی) یعنی اسناد جدید «قرارداد پیاده‌سازی»اند، نه یادداشت پژوهشی؛ در تعارض، بر اسناد دورهای ۱ تا ۶ مقدم‌اند [INFERRED].

## ۲) برچسب‌ها و قرارداد خواندن

| برچسب | معنا | اثر عملی |
|---|---|---|
| `[LAB_ONLY]` | فقط آزمایشگاه | هیچ دستور فلش/انتشار/استفادهٔ تولیدی از آن درنمی‌آید |
| `[D5H]` / `[X28]` | دامنهٔ سخت‌افزاری مجاز | بیرون از این دو، فقط مرجع است |
| `[CANONICAL-CANDIDATE]` | نامزد «حرف آخر» موضوع | پیاده‌ساز اول این را می‌خواند؛ در تعارض، همین مقدم است |
| `[REFERENCE]` | مرجع تاریخی/بازار/مکمل | برای زمینه و دلیل تصمیم؛ نه قرارداد اجرا |
| `[INDEX]` | ایندکس همان دور | تاریخی؛ جای فهرست اصلی را نمی‌گیرد |
| `[CONFIRMED]` | شاهد مستقیم (فایل/شمارش/سند) | قابل اتکا در همان دامنهٔ ذکرشده |
| `[INFERRED]` | استنتاج از چند سند | تصمیم پیشنهادی، نه واقعیت اثبات‌شده |
| `[UNKNOWN]` | نامشخص/بدون شاهد کافی | نباید قطعی خوانده یا پیاده شود |

قواعد خواندن:
1. اول برچسب و وضعیت بالای سند، بعد متن؛ سند بدون `LAB_ONLY` صریح (عمدتاً دورهای قدیمی) هم تابع همین فهرست و دامنهٔ D5H+X28 است.
2. ادعای مشروط به سیلیکون (T750/MT6890/MT7915) تا اثبات هویت سخت‌افزار، فرضیه است، نه مشخصات قطعی [UNKNOWN].
3. هر عدد قیمت/نسخه/سهم بازار بدون تاریخ، کهنه فرض شود.
4. در تعارض دو سند، ترتیب تقدم: اسپک جدیدتر ← سند تصمیم لایه (دور ۴) ← پژوهش عمیق (دور ۲/۵/۶) ← مرجع بازار (دور ۱/۳).

## ۳) فهرست کامل اسناد دورهای ۱ تا ۱۹

### ۳.1) دور 1 — `research/` (6 سند، 1,291 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `D5H_X28_FA.md` | 172 | تحقیق عمومی: GreenPacket D5H-EA62 و ZLT X28 / X28 Pro برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `FIRMWARES_OS_FA.md` | 149 | سیستم‌عامل‌ها و فرم‌ورهای روتر/مودم — پژوهش برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `IRAN_SPLIT_PROTOCOLS_FA.md` | 480 | بازار ایران برای HomeNet OS: مسیریابی تفکیکی، پروتکل‌های ضدفیلتر، اشتراک و DNS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `OPENWRT_PASSWALL_FA.md` | 191 | اکوسیستم OpenWrt برای HomeNet OS — PassWall و ابزارهای مرتبط | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `RESEARCH_INDEX_FA.md` | 40 | ایندکس پژوهش HomeNet OS | ایندکس | `[INDEX]` تاریخیِ دور |
| `SIMILAR_PRODUCTS_FA.md` | 259 | محصولات و پنل‌های مشابه HomeNet OS — پژوهش بازار و فنی | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |

### ۳.2) دور 2 — `research2/` (7 سند، 3,001 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `IRAN_ECOSYSTEM_FA.md` | 593 | اکوسیستم پنل‌های مودم/روتر ایران — پژوهش عمیق برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `MEDIATEK_SILICON_FA.md` | 620 | بررسی عمیق سیلیکون MediaTek برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `MULTIWAN_DEEP_FA.md` | 335 | پژوهش عمیق Multi-WAN برای HomeNet OS | اسپک/راهنما | `[REFERENCE]` مرجع تاریخی/بازار |
| `QOS_QUOTA_PARENTAL_FA.md` | 567 | QoS، سهمیه (Quota) و کنترل والدین در HomeNet OS — بررسی عمیق | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `RESEARCH2_INDEX_FA.md` | 39 | تحقیق دور دوم HomeNet OS — ایندکس و جمع‌بندی راهبردی | ایندکس | `[INDEX]` تاریخیِ دور |
| `SECURITY_PRIVACY_FA.md` | 375 | امنیت و حریم خصوصی HomeNet OS — پژوهش عمیق | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `SINGBOX_XRAY_FA.md` | 472 | sing-box در برابر Xray — بررسی عمیق برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |

### ۳.3) دور 3 — `research3/` (6 سند، 1,084 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `CELLULAR_MODEM_PROJECTS_FA.md` | 187 | پروژه‌های فریم‌ور سفارشی مودم‌های سلولاری — گزارش پژوهشی برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `GLOBAL_VPN_ROUTERS_FA.md` | 178 | روترهای VPN جهانیِ سفر/خانه — تحقیق عمیق برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `IRAN_PANELS_FA.md` | 266 | پنل‌های VPN مودم/روتر در بازار ایران — پژوهش رقابتی برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `MULTIWAN_PRODUCTS_FA.md` | 218 | پژوهش عمیق محصولات Multi-WAN و Bonding | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `OPENWRT_PANELS_FA.md` | 201 | پنل‌های پروکسی OpenWrt — بررسی جامع برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `SIMILAR3_INDEX_FA.md` | 34 | تحقیق دور سوم: نمونه‌های مشابه — ایندکس | ایندکس | `[INDEX]` تاریخیِ دور |

### ۳.4) دور 4 — `research4/` (7 سند، 1,718 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `CELLULAR_LAYER_FA.md` | 326 | لایه مدیریت مودم سلولار HomeNet OS — ترکیب، انتخاب‌ها و برنامه پیاده‌سازی | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `FIRMWARE_BLUEPRINT_FA.md` | 77 | نقشه ترکیب فریمور نهایی HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `MULTIWAN_LAYER_FA.md` | 149 | لایه Multi-WAN در HomeNet OS — Load Balance / Failover / Bonding | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `QOS_PARENTAL_LAYER_FA.md` | 323 | لایهٔ QoS / سهمیه / کنترل والدین / DPI در HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `UI_UPDATE_SECURITY_FA.md` | 231 | ترکیب نهایی UI / به‌روزرسانی / امنیت HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `VPN_PROXY_LAYER_FA.md` | 422 | لایهٔ VPN/Proxy در HomeNet OS — ترکیب‌بندی نهایی (LAB_ONLY) | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `WIFI_MESH_LAYER_FA.md` | 190 | لایهٔ Wi-Fi / رومینگ / مش HomeNet OS — پژوهش و ترکیب پیشنهادی | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |

### ۳.5) دور 5 — `research5/` (7 سند، 1,692 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `D5H_IDENTITY_FA.md` | 371 | شکار هویت GreenPacket D5H-EA62 — تحقیق دور ۵، موضوع ۱ | پژوهش | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `IRAN_CELLULAR_FA.md` | 276 | ایران: اپراتورهای موبایل، فیلترینگ شبکه و لیست‌های تفکیک ترافیک — پژوهش دور ۵، موضوع ۳ | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `IRAN_HARDWARE_FA.md` | 132 | بازار سخت‌افزار ایران — فقط به‌عنوان مرجع برای D5H و X28 | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `LICENSING_COMMERCIAL_FA.md` | 396 | HomeNet OS — لایسنس، انطباق GPL و مدل تجاری | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `PROTOCOL_FRONTIER_FA.md` | 342 | مرز پروتکل‌های پروکسی ۲۰۲۶ — پژوهش دور ۵، موضوع ۴ | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `RESEARCH5_INDEX_FA.md` | 35 | ایندکس تحقیق دور پنجم — شکاف‌های پوشش‌نداده | ایندکس | `[INDEX]` تاریخیِ دور |
| `X28_DWR_DEEP_FA.md` | 140 | عمیق‌کاوی ZLT X28 و D-Link DWR-2000M — درس برای HomeNet OS | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.6) دور 6 — `research6/` (11 سند، 2,425 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `ACCESSIBILITY_I18N_FA.md` | 323 | دسترسی‌پذیری و بین‌المللی‌سازی فارسی (ACCESSIBILITY_I18N_FA) | پژوهش | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `ANTENNA_RF_FA.md` | 191 | آنتن و RF در HomeNet OS — D5H و X28 (ANTENNA_RF_FA) | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `BACKUP_MIGRATION_FA.md` | 261 | پشتیبان‌گیری، بازیابی و مهاجرت کانفیگ — HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `CAPTIVE_PORTAL_GUEST_FA.md` | 175 | کپتیو پورتال و شبکه مهمان در HomeNet OS — تحقیق R&D | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `DNS_DEEP_FA.md` | 257 | DNS عمیق برای HomeNet OS — DoH/DoT/DoQ، فیلتر تبلیغات، Split DNS ایران/VPN | اسپک/راهنما | `[REFERENCE]` مرجع تاریخی/بازار |
| `FIREWALL_IDS_FA.md` | 250 | فایروال و IDS در HomeNet OS — nftables در برابر iptables-legacy روی کرنل 4.19 | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `PARENTAL_DEEP_FA.md` | 210 | کنترل والدین عمیق — HomeNet OS (فقط D5H-EA62 و ZLT X28) | اسپک/راهنما | `[REFERENCE]` مرجع تاریخی/بازار |
| `PERFORMANCE_TUNING_FA.md` | 193 | تنظیم کارایی (Performance Tuning) روی T750/MT6890 — برای HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `POWER_UPS_FA.md` | 195 | توان، آداپتور و UPS برای HomeNet OS — D5H و X28 | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |
| `RESEARCH6_INDEX_FA.md` | 43 | ایندکس تحقیق دور ششم HomeNet OS | ایندکس | `[INDEX]` تاریخیِ دور |
| `TESTING_QA_FA.md` | 327 | تست و QA سخت‌افزاری فریمور مودم — HomeNet OS | پژوهش | `[REFERENCE]` مرجع تاریخی/بازار |

### ۳.7) دور 7 — `research7/` (4 سند، 1,197 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA.md` | 550 | زنجیرهٔ بوت و ریکاوری امن D5H-EA62 و ZLT X28 — پژوهش دور ۷، سند ۲ | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA.md` | 363 | حالت‌های خرابی واقعی سه‌خطه در ایران: IPv6 / CGNAT / MTU / DNS — برای HNET-03 و HNET-04 | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA.md` | 251 | MPTCP نسخهٔ ۰ در برابر نسخهٔ ۱ برای تجمیع تک‌جریان (HNET-02) — کرنل ۴٫۱۹ در برابر OpenWrt مدرن | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `RD_ROUND7_SUMMARY_FA.md` | 33 | خلاصهٔ مدیریتی R&D دور هفتم — HomeNet OS | ایندکس | `[INDEX]` تاریخیِ دور |

### ۳.8) دور 8 — `research8/` (7 سند، 2,445 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `CELLULAR_AT_COMMANDS_FA.md` | 489 | مرجع پژوهشی دستورهای AT سلولی MediaTek T750 / MT6890 — HomeNet OS | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `PANEL_UX_SPEC_FA.md` | 642 | مشخصات UX پنل فارسی HomeNet OS — صفحات و جریان‌ها | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `RD_ROUND8_INDEX_FA.md` | 20 | ایندکس تحقیق دور هشتم R&D — HomeNet OS | ایندکس | `[INDEX]` تاریخیِ دور |
| `SPLIT_ROUTING_LISTS_FA.md` | 174 | منابع لیست دامنه/IP برای Split Routing ایران در HomeNet OS | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `UPDATE_OTA_DESIGN_FA.md` | 517 | طراحی OTA امضاشده HomeNet OS — مدل کرنل فروشنده + فضای کاربری جایگزین | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `USERSPACE_BONDING_VPS_FA.md` | 297 | پیوند در فضای کاربر و VPS برای HomeNet OS — glorytun / MLVPN / udp2raw / WireGuard در برابر MPTCP | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `WIFI6_MT7915_FA.md` | 306 | MT7915 و Wi-Fi 6 در HomeNet OS — کانال، DFS ایران، WPA3/OWE، چند SSID و usteer | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |

### ۳.9) دور 9 — `research9/` (7 سند، 2,163 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `PRICING_BUSINESS_FA.md` | 391 | قیمت‌گذاری و مدل کسب‌وکار HomeNet OS — در برابر لایسنس ۵ میلیون تومانی WRTPro | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `RD_ROUND9_INDEX_FA.md` | 18 | R&D دور نهم — ایندکس | ایندکس | `[INDEX]` تاریخیِ دور |
| `ROADMAP_MVP_FA.md` | 220 | نقشهٔ راه MVP — HomeNet OS (برش از بک‌لاگ یکپارچه) | اسپک/راهنما | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `SUPPLY_CHAIN_SBOM_FA.md` | 236 | زنجیرهٔ تأمین، SBOM، امضا و انطباق مجوزها — HomeNet OS | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `SUPPORT_OPERATIONS_FA.md` | 599 | عملیات پشتیبانی، عیب‌یابی، گارانتی و RMA برای HomeNet OS | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `TELEMETRY_PRIVACY_FA.md` | 417 | حریم خصوصی تله‌متری و عیب‌یابی HomeNet OS — طراحی Opt-in و Local-first | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `THREAT_MODEL_FA.md` | 282 | مدل تهدید HomeNet OS — فریمور و پنل مدیریت | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.10) دور 10 — `research10/` (7 سند، 2,638 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `DOCS_CONSOLIDATION_FA.md` | 236 | تجمیع و نقشهٔ پیکرهٔ پژوهش HomeNet OS — دورهای ۱ تا ۹ | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `FAILOVER_ALGORITHMS_FA.md` | 406 | الگوریتم‌های Failover و Load-Balancing در HomeNet OS | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `GATE_RECONCILIATION_FA.md` | 650 | آشتی گیت‌ها: GATE-01..09 رجیستر HNET-05 در برابر G1..G9 پیشنهادی دور ۷ — پژوهش دور ۱۰ | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `HARDWARE_PROBE_PLAN_FA.md` | 386 | طرح پروب سخت‌افزاری فقط‌خواندنی — HomeNet OS | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `KERNEL419_LIMITS_FA.md` | 284 | محدودیت‌ها و قابلیت‌های کرنل 4.19 برای HomeNet OS | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `RD_ROUND10_INDEX_FA.md` | 27 | ایندکس تحقیق دور دهم R&D — HomeNet OS | ایندکس | `[INDEX]` تاریخیِ دور |
| `USERSPACE_STACK_FA.md` | 649 | طراحی پشتهٔ فضای کاربری OpenWrt روی کرنل وندور — HomeNet OS | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.11) دور 11 — `research11/` (7 سند، 2,591 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `API_SPEC_FA.md` | 636 | مشخصات API بک‌اند پنل HomeNet OS | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `COMMUNITY_DOCS_FA.md` | 444 | ساختار سایت مستندات و جامعهٔ HomeNet OS — معماری اطلاعات، دوزبانه فارسی/انگلیسی، مشارکت، پشتیبانی و حاکمیت | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `CONFIG_MODEL_FA.md` | 526 | مدل یکپارچهٔ سیاست و پیکربندی HomeNet OS — مشخصات اسکیما (پیشنهاد LAB) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `LOGGING_DIAGNOSTICS_FA.md` | 455 | لاگینگ و عیب‌یابی (Logging & Diagnostics) در HomeNet OS | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `MIGRATION_WRTPRO_FA.md` | 309 | راهنمای پژوهشی مهاجرت کاربر از WRTPro / فریمور کارخانه به HomeNet OS — فقط D5H و X28 | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `RD_ROUND11_INDEX_FA.md` | 16 | دور یازدهم R&D — ایندکس | ایندکس | `[INDEX]` تاریخیِ دور |
| `REZE_PR11_REVIEW_FA.md` | 205 | بررسی پسینی Reze از PR #11 — رجیستر شواهد D5H و گیت‌های بازیابی | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |

### ۳.12) دور 12 — `research12/` (7 سند، 2,070 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `ACCESS_CONTROL_RBAC_FA.md` | 399 | کنترل دسترسی و RBAC پنل HomeNet OS — سند پژوهشی شواهدمحور | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `DEVICE_ONBOARDING_FA.md` | 270 | ورود و شناسایی دستگاه‌های LAN در HomeNet OS | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `FIRST_RUN_WIZARD_FA.md` | 301 | ویزارد راه‌اندازی اول HomeNet OS — سند پژوهشی فارسی (شواهد‌محور) | اسپک/راهنما | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `NOTIFICATIONS_ALERTS_FA.md` | 392 | اعلان‌ها و هشدارهای HomeNet OS — طراحی شواهدمحور | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `RD_ROUND12_INDEX_FA.md` | 14 | دور دوازدهم تحقیق شبانه HomeNet OS | ایندکس | `[INDEX]` تاریخیِ دور |
| `SCHEDULING_AUTOMATION_FA.md` | 385 | زمان‌بندی و خودکارسازی HomeNet OS — سند پژوهشی شاهد‌محور | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |
| `SPEEDTEST_DIAGNOSTICS_FA.md` | 309 | تست سرعت و عیب‌یابی داخلی HomeNet OS — فقط D5H و X28 — LAB_ONLY | پژوهش/طراحی | `[REFERENCE]` مرجع؛ زیرمجموعهٔ اسپک جدیدتر |

### ۳.13) دور 13 — `research13/` (6 سند، 3,961 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `CELLULAR_SIM_SPEC_FA.md` | 505 | مشخصات سلولار و SIM/APN — HomeNet OS (فقط D5H و X28) | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `DNS_SPLIT_SPEC_FA.md` | 581 | مشخصات پیاده‌سازی DNS Split-Routing در HomeNet OS | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `OTA_BACKUP_SPEC_FA.md` | 854 | HomeNet OS — مشخصات OTA، پشتیبان/بازیابی و بازنشانی کارخانه‌ای | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `PARENTAL_GUEST_SPEC_FA.md` | 633 | HomeNet OS — مشخصات کنترل والدین، شبکهٔ مهمان و Captive Portal | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `QUOTA_TRAFFIC_SPEC_FA.md` | 557 | مشخصات سهمیه و آمار ترافیک HomeNet OS — D5H + X28 | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `VPN_KILLSWITCH_SPEC_FA.md` | 831 | مشخصات پیاده‌سازی VPN Kill-Switch برای HomeNet OS | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.14) دور 14 — `research14/` (6 سند، 4,245 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `DEVICE_REMOTE_SPEC_FA.md` | 845 | HomeNet OS — مشخصات موجودی دستگاه و دسترسی از راه دور | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `FIREWALL_UI_SPEC_FA.md` | 436 | مشخصات رابط کاربری فایروال و Port Forwarding — HomeNet OS | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `HARDWARE_BEHAVIOR_SPEC_FA.md` | 757 | مشخصات رفتار سخت‌افزاری HomeNet OS — LED، دکمه، توان و حرارت | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `INSTALL_TROUBLESHOOT_FAQ_FA.md` | 973 | راهنمای نصب، جای‌گذاری آنتن و عیب‌یابی HomeNet OS | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `MULTIWAN_SUBSCRIPTION_UI_FA.md` | 656 | HomeNet OS — مشخصات رابط کاربری چند-WAN و سلامت اشتراک/نود | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `WIFI_MANAGEMENT_SPEC_FA.md` | 578 | مشخصات مدیریت Wi-Fi در HomeNet OS — فقط آزمایشگاهی (LAB_ONLY) | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.15) دور 15 — `research15/` (6 سند، 4,316 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `DEVELOPER_CONTRIBUTION_FA.md` | 708 | راهنمای توسعه‌دهنده و مشارکت HomeNet OS | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `LANDING_PRICING_COMPARISON_FA.md` | 442 | HomeNet OS — متن صفحهٔ فرود، قیمت‌گذاری و مقایسه با WRTPro (فارسی) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `RELEASE_BETA_FIELD_FA.md` | 988 | HomeNet OS — چک‌لیست انتشار، برنامه بتا و طرح آزمایش میدانی | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `SECURITY_PRIVACY_TERMS_FA.md` | 470 | HomeNet OS — سیاست افشای امنیتی، حریم خصوصی و شرایط استفاده (پیش‌نویس فارسی) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `TEST_MATRIX_HW_PLAN_FA.md` | 763 | HomeNet OS — ماتریس تست و طرح تست سخت‌افزار D5H + X28 | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `USER_MANUAL_FA.md` | 945 | راهنمای کاربری HomeNet OS — پیش‌نویس فارسی | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.16) دور 16 — `research16/` (6 سند، 3,396 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `BONDING_USERSPACE_SPEC_FA.md` | 461 | HomeNet OS — اسپک عمیق باندینگ یوزراسپیس (Glorytun / MLVPN / سایزینگ VPS ایران) | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `ENGINE_ROUTER_SPEC_FA.md` | 476 | مشخصات موتور مسیریابی دوهسته‌ای HomeNet OS — sing-box + Xray | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `IPV6_FULL_SPEC_FA.md` | 619 | HomeNet OS — اسپک کامل IPv6 (فارسی) | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `PANEL_FRONTEND_FA.md` | 518 | مشخصات معماری فرانت‌اند پنل HomeNet OS — فارسی / انگلیسی، RTL، دسترس‌پذیری و آفلاین | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `QOS_CAKE_SPEC_FA.md` | 655 | مشخصات QoS / CAKE / SQM در HomeNet OS — فقط آزمایشگاه (LAB_ONLY) | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `SUPPORT_RUNBOOK_FA.md` | 667 | HomeNet OS — ران‌بوک پشتیبانی، چک‌لیست مهاجرت و FAQ فارسی | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.17) دور 17 — `research17/` (6 سند، 3,519 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `ADBLOCK_DNS_GOVERNANCE_FA.md` | 594 | HomeNet OS — مشخصات مسدودسازی تبلیغ/ردیاب و حاکمیت فهرست‌های DNS امن | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `DHCP_LAN_SPEC_FA.md` | 771 | مشخصات DHCP و آدرس‌دهی LAN در HomeNet OS | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `GEO_LISTS_PIPELINE_FA.md` | 672 | HomeNet OS — مشخصات پایپ‌لاین لیست‌های تقسیم جغرافیایی (Geo Split Lists) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `STORAGE_WEAR_FA.md` | 379 | HomeNet OS — مشخصات عمیق سایش ذخیره‌سازی/فلش و نگهداری لاگ (Storage / Flash Wear + Logging Retention) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `TIME_SYNC_DEEP_FA.md` | 519 | HomeNet OS — اسپک عمیق همگام‌سازی زمان: NTP / NTS / بوت بدون RTC | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `WATCHDOG_HEALTH_FA.md` | 584 | HomeNet OS — مشخصات Watchdog / Self-Healing و Health Checks | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.18) دور 18 — `research18/` (6 سند، 3,874 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `AUTOMATION_RULES_FA.md` | 1,056 | HomeNet OS — اسپک موتور قوانین زمان‌بندی و خودکارسازی (Scheduling / Automation Rules Engine) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `FIRST_RUN_DEEP_FA.md` | 371 | HomeNet OS — مشخصات عمیق تجربه کاربری ویزارد اولین اجرا (First-Run Wizard) | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `NOTIFICATIONS_DEEP_FA.md` | 459 | HomeNet OS — مشخصات عمیق اعلان‌ها و هشدارها (Notifications / Alerts Deep Spec) | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `RBAC_SESSIONS_FA.md` | 881 | HomeNet OS — اسپک عمیق RBAC، کاربران و نشست‌ها (فارسی) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `ROADMAP_P0_ISSUES_FA.md` | 549 | نقشه‌راه اصلی HomeNet OS و پیش‌نویس ایشوهای P0 — آمادهٔ ثبت | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `SPEEDTEST_DIAG_DEEP_FA.md` | 558 | HomeNet OS — مشخصات عمیق اسپیدتست و تشخیص شبکه (Speedtest / Diagnostics Deep Spec) | اسپک/راهنما | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

### ۳.19) دور 19 — `research19/` (6 سند، 3,668 خط)

| فایل | خط | عنوان | نوع | نقش پیشنهادی |
|---|---:|---|---|---|
| `BUILD_FEED_SPEC_FA.md` | 663 | مشخصات سیستم ساخت HomeNet OS: فید OpenWrt و ImageBuilder | اسپک | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `COMPETITOR_UPDATE_FA.md` | 692 | HomeNet OS — به‌روزرسانی عمیق رقبا ۲۰۲۶ | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `GPL_COMPLIANCE_FA.md` | 569 | HomeNet OS — مشخصات انطباق GPL و مجوزها (LAB_ONLY) | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `KERNEL419_BACKPORT_FA.md` | 460 | HomeNet OS — ممیزی بک‌پورت کرنل ۴.۱۹: nftables، CAKE و WireGuard فضای کاربر | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `PERFORMANCE_RPS_FA.md` | 590 | HomeNet OS — برنامهٔ تنظیم عملکرد، RPS و Offload | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |
| `REPRO_SBOM_SIGNING_FA.md` | 694 | HomeNet OS — مشخصات بیلد تکرارپذیر، SBOM و پایپ‌لاین امضا | پژوهش/طراحی | `[CANONICAL-CANDIDATE]` حرف آخرِ فعلی موضوع |

## ۴) نقشهٔ موضوعی — «حرف آخر» هر موضوع کجاست؟

| # | موضوع | حرف آخر فعلی (canonical candidate) | اسناد پشتیبان/مرجع |
|---:|---|---|---|
| 1 | هویت و سخت‌افزار D5H | `D5H_IDENTITY_FA` (د۵) | `D5H_X28_FA` د۱، `MEDIATEK_SILICON_FA` د۲، `ANTENNA_RF_FA`/`POWER_UPS_FA` د۶، `HARDWARE_BEHAVIOR_SPEC_FA` د۱۴ |
| 2 | هویت و سخت‌افزار X28 | `X28_DWR_DEEP_FA` (د۵) | `D5H_X28_FA` د۱، `IRAN_HARDWARE_FA` د۵ (مرجع بازار)، `HARDWARE_BEHAVIOR_SPEC_FA` د۱۴ |
| 3 | بوت، ریکاوری و گیت‌های ایمنی | `D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA` (د۷) + `GATE_RECONCILIATION_FA` (د۱۰) | `HARDWARE_PROBE_PLAN_FA` د۱۰، `TEST_MATRIX_HW_PLAN_FA` د۱۵ |
| 4 | سلولار، SIM/APN و AT | `CELLULAR_SIM_SPEC_FA` (د۱۳) + `CELLULAR_AT_COMMANDS_FA` (د۸) | `CELLULAR_LAYER_FA` د۴، `IRAN_CELLULAR_FA` د۵، `CELLULAR_MODEM_PROJECTS_FA` د۳ |
| 5 | Multi-WAN: failover/load-balance | `FAILOVER_ALGORITHMS_FA` (د۱۰) + `MULTIWAN_SUBSCRIPTION_UI_FA` (د۱۴) | `MULTIWAN_DEEP_FA` د۲، `MULTIWAN_LAYER_FA` د۴، `MULTIWAN_PRODUCTS_FA` د۳ |
| 6 | Bonding واقعی | `BONDING_USERSPACE_SPEC_FA` (د۱۶) | `USERSPACE_BONDING_VPS_FA` د۸، `MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA` د۷ (حکم: MPTCP v0 کنار گذاشته شود) |
| 7 | VPN/Proxy و موتور مسیریابی | `ENGINE_ROUTER_SPEC_FA` (د۱۶) + `VPN_KILLSWITCH_SPEC_FA` (د۱۳) | `VPN_PROXY_LAYER_FA` د۴، `SINGBOX_XRAY_FA` د۲، `PROTOCOL_FRONTIER_FA` د۵، `OPENWRT_PASSWALL_FA` د۱ |
| 8 | Split routing و لیست‌های ایران/جغرافیا | `GEO_LISTS_PIPELINE_FA` (د۱۷) + `DNS_SPLIT_SPEC_FA` (د۱۳) | `SPLIT_ROUTING_LISTS_FA` د۸، `IRAN_SPLIT_PROTOCOLS_FA` د۱، `IRAN_CELLULAR_FA` د۵ |
| 9 | DNS، ضدتبلیغ و حاکمیت فهرست‌ها | `DNS_SPLIT_SPEC_FA` (د۱۳) + `ADBLOCK_DNS_GOVERNANCE_FA` (د۱۷) | `DNS_DEEP_FA` د۶، `IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA` د۷ |
| 10 | IPv6 و خرابی‌های شبکهٔ ایران | `IPV6_FULL_SPEC_FA` (د۱۶) | `IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA` د۷، `IRAN_ECOSYSTEM_FA` د۲ |
| 11 | LAN/DHCP و شناسایی دستگاه | `DHCP_LAN_SPEC_FA` (د۱۷) + `DEVICE_ONBOARDING_FA` (د۱۲) | `DEVICE_REMOTE_SPEC_FA` د۱۴ |
| 12 | Wi-Fi و رومینگ/مش | `WIFI_MANAGEMENT_SPEC_FA` (د۱۴) | `WIFI6_MT7915_FA` د۸ (مشروط به چیپ)، `WIFI_MESH_LAYER_FA` د۴ |
| 13 | QoS/CAKE، سهمیه و آمار ترافیک | `QOS_CAKE_SPEC_FA` (د۱۶) + `QUOTA_TRAFFIC_SPEC_FA` (د۱۳) | `QOS_PARENTAL_LAYER_FA` د۴، `QOS_QUOTA_PARENTAL_FA` د۲ |
| 14 | کنترل والدین، مهمان و captive portal | `PARENTAL_GUEST_SPEC_FA` (د۱۳) | `PARENTAL_DEEP_FA` + `CAPTIVE_PORTAL_GUEST_FA` د۶، `QOS_QUOTA_PARENTAL_FA` د۲ |
| 15 | فایروال و port forwarding | `FIREWALL_UI_SPEC_FA` (د۱۴) | `FIREWALL_IDS_FA` د۶ (nftables در برابر iptables-legacy روی کرنل 4.19) |
| 16 | امنیت، تهدید، حریم و تله‌متری | `THREAT_MODEL_FA` + `TELEMETRY_PRIVACY_FA` (د۹) + `SECURITY_PRIVACY_TERMS_FA` (د۱۵) | `SECURITY_PRIVACY_FA` د۲، `UI_UPDATE_SECURITY_FA` د۴ |
| 17 | OTA، بکاپ، بازنشانی و مهاجرت | `OTA_BACKUP_SPEC_FA` (د۱۳) + `MIGRATION_WRTPRO_FA` (د۱۱) | `UPDATE_OTA_DESIGN_FA` د۸، `BACKUP_MIGRATION_FA` د۶ |
| 18 | پنل: UX، فرانت‌اند، i18n/دسترسی‌پذیری | `PANEL_UX_SPEC_FA` (د۸) + `PANEL_FRONTEND_FA` (د۱۶) + `ACCESSIBILITY_I18N_FA` (د۶) | `UI_UPDATE_SECURITY_FA` د۴، `FIRST_RUN_DEEP_FA` د۱۸، `FIRST_RUN_WIZARD_FA` د۱۲ |
| 19 | API، مدل کانفیگ و قرارداد بک‌اند | `API_SPEC_FA` + `CONFIG_MODEL_FA` (د۱۱) | `LOGGING_DIAGNOSTICS_FA` د۱۱، `USERSPACE_STACK_FA` د۱۰ |
| 20 | RBAC، کاربران و نشست‌ها | `RBAC_SESSIONS_FA` (د۱۸) | `ACCESS_CONTROL_RBAC_FA` د۱۲ |
| 21 | اعلان، اتوماسیون و زمان‌بندی | `AUTOMATION_RULES_FA` + `NOTIFICATIONS_DEEP_FA` (د۱۸) | `SCHEDULING_AUTOMATION_FA` + `NOTIFICATIONS_ALERTS_FA` د۱۲ |
| 22 | اسپیدتست و عیب‌یابی | `SPEEDTEST_DIAG_DEEP_FA` (د۱۸) + `LOGGING_DIAGNOSTICS_FA` (د۱۱) | `SPEEDTEST_DIAGNOSTICS_FA` د۱۲، `SUPPORT_RUNBOOK_FA` د۱۶ |
| 23 | کرنل 4.19 و پشتهٔ فضای کاربری | `KERNEL419_LIMITS_FA` (د۱۰) + `KERNEL419_BACKPORT_FA` (د۱۹) + `USERSPACE_STACK_FA` (د۱۰) | `FIRMWARE_BLUEPRINT_FA` د۴، `FIRMWARES_OS_FA` د۱ |
| 24 | ساخت، فید، SBOM، امضا و GPL | `BUILD_FEED_SPEC_FA` + `REPRO_SBOM_SIGNING_FA` + `GPL_COMPLIANCE_FA` (د۱۹) | `SUPPLY_CHAIN_SBOM_FA` د۹، `LICENSING_COMMERCIAL_FA` د۵ |
| 25 | کارایی، RPS/offload، watchdog و سایش فلش | `PERFORMANCE_RPS_FA` (د۱۹) + `WATCHDOG_HEALTH_FA` + `STORAGE_WEAR_FA` (د۱۷) | `PERFORMANCE_TUNING_FA` د۶، `TIME_SYNC_DEEP_FA` د۱۷ |
| 26 | تست، انتشار، بتا و میدان | `TEST_MATRIX_HW_PLAN_FA` + `RELEASE_BETA_FIELD_FA` (د۱۵) | `TESTING_QA_FA` د۶ |
| 27 | کاربر نهایی: راهنما، نصب، پشتیبانی | `USER_MANUAL_FA` + `INSTALL_TROUBLESHOOT_FAQ_FA` (د۱۵/۱۴) + `SUPPORT_RUNBOOK_FA` (د۱۶) | `SUPPORT_OPERATIONS_FA` د۹ |
| 28 | بازار، رقبا، قیمت و کسب‌وکار | `COMPETITOR_UPDATE_FA` (د۱۹) + `LANDING_PRICING_COMPARISON_FA` (د۱۵) | `PRICING_BUSINESS_FA` د۹، `IRAN_PANELS_FA`/`GLOBAL_VPN_ROUTERS_FA` د۳، `SIMILAR_PRODUCTS_FA` د۱ |
| 29 | نقشه‌راه و اولویت اجرا | `ROADMAP_P0_ISSUES_FA` (د۱۸) | `ROADMAP_MVP_FA` د۹، `DOCS_CONSOLIDATION_FA` د۱۰ |
| 30 | جامعه، مستندات و مشارکت | `COMMUNITY_DOCS_FA` (د۱۱) + `DEVELOPER_CONTRIBUTION_FA` (د۱۵) | ایندکس‌های دورها |

## ۵) هم‌پوشانی‌ها و ادعاهای کهنه/منسوخ — هشدار خواننده

1. **MPTCP v0 منسوخ است** و حکم دور ۷ کنار گذاشتن کامل آن است؛ هر اشارهٔ مثبت قدیمی در اسناد Multi-WAN نباید مبنای پیاده‌سازی شود [CONFIRMED از سند دور ۷].
2. **دلیل سایدکار Xray عوض شده است:** ماتریس‌های قدیمی پروتکل (دورهای ۱ تا ۴) را `PROTOCOL_FRONTIER_FA` (د۵) و سپس `ENGINE_ROUTER_SPEC_FA` (د۱۶) اصلاح کرده‌اند؛ حرف آخر د۱۶ است.
3. **هویت سیلیکون D5H قطعی نیست [UNKNOWN]:** اسناد مشروط به T750/MT6890/MT7915 (`PERFORMANCE_TUNING_FA`، `CELLULAR_AT_COMMANDS_FA`، `WIFI6_MT7915_FA`، `PERFORMANCE_RPS_FA`) تا پروب سخت‌افزاری، فرضیه‌اند.
4. **X28 یک برد واحد نیست [CONFIRMED از اسناد]:** ریویژن‌های برد و تفاوت X28/X28 Pro در منابع متناقض است؛ هر ادعا بدون ریویژن برد ناقص است.
5. **قیمت‌ها و لنگر WRTPro** (از جمله عدد ۵ میلیون تومان در اسناد قدیمی‌تر) عکس لحظه‌ای‌اند؛ `COMPETITOR_UPDATE_FA` (د۱۹) و `LANDING_PRICING_COMPARISON_FA` (د۱۵) جدیدترین لنگرند و آن‌ها هم تاریخ انقضای ضمنی دارند.
6. **نسخه‌های OpenWrt/پروتکل‌ها** (opkg در برابر apk و نسخه‌های sing-box/Xray) فاسدشدنی‌اند؛ در canonical فقط با «نسخهٔ بررسی‌شده + تاریخ» بمانند.
7. **جفت‌های عمیق/اسپک** (مثل `NOTIFICATIONS_ALERTS_FA` د۱۲ در برابر `NOTIFICATIONS_DEEP_FA` د۱۸، و `SPEEDTEST_DIAGNOSTICS_FA` د۱۲ در برابر `SPEEDTEST_DIAG_DEEP_FA` د۱۸): نسخهٔ د۱۸ حرف آخر است، د۱۲ مرجع.
8. **`FIRMWARE_BLUEPRINT_FA` (د۴، ۷۷ خط) نسبت به دورهای ۵ تا ۱۹ کهنه است [INFERRED]** و باید از روی اسپک‌های canonical بازنویسی شود، نه اینکه مبنای تصمیم بماند.

## ۶) پیشنهاد اسناد Canonical (ساختار هدف)

> این بخش **پیشنهاد** است [INFERRED]؛ هیچ فایلی جابه‌جا، حذف یا روی GitHub نوشته نشده است. اجرا نیازمند تصمیم جداگانهٔ مالک پروژه است.

### ۶.۱) اصول تجمیع

1. **یک موضوع، یک سند حاکم:** هر موضوع بخش ۴ دقیقاً یک canonical دارد؛ بقیه با بنر «مرجع تاریخی؛ حرف آخر: …» به آن ارجاع می‌دهند.
2. **حذف ممنوع، آرشیو مجاز:** اسناد مرجع در `docs/research/archive/round-XX/` می‌مانند تا دلیل تصمیم‌ها و شواهد تاریخی گم نشود.
3. **برچسب اجباری در سربرگ هر سند canonical:** `[LAB_ONLY]`، دامنهٔ `[D5H]`/`[X28]`، تاریخ آخرین بازبینی، مالک سند، و وضعیت (`DRAFT`/`CANONICAL`/`SUPERSEDED`).
4. **شواهد از تصمیم جدا شود:** ادعای `[CONFIRMED]` منبع داشته باشد؛ تصمیم `[INFERRED]` دلیل و گزینهٔ ردشده داشته باشد؛ `[UNKNOWN]` به پرسش باز لینک شود.
5. **عدد بدون تاریخ ممنوع:** قیمت، نسخه، سهم بازار و وضعیت اپراتور فقط با تاریخ بررسی وارد canonical می‌شود.
6. **نام‌گذاری ثابت:** `docs/canonical/NN_TOPIC_FA.md` با شمارهٔ موضوعی پایدار؛ تغییر نام فقط با ریدایرکت در همین فهرست.

### ۶.۲) درخت پیشنهادی اسناد حاکم

```text
docs/
  MASTER_INDEX_FA.md            ← همین سند (نقشهٔ کل)
  canonical/
    00_SCOPE_AND_GATES_FA.md               ← GATE_RECONCILIATION_FA + سند بوت/ریکاوری د۷
    01_HARDWARE_D5H_FA.md                  ← D5H_IDENTITY_FA + HARDWARE_BEHAVIOR_SPEC_FA
    02_HARDWARE_X28_FA.md                  ← X28_DWR_DEEP_FA + HARDWARE_BEHAVIOR_SPEC_FA
    03_BOOT_RECOVERY_FA.md                 ← D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA
    04_CELLULAR_SIM_AT_FA.md               ← CELLULAR_SIM_SPEC_FA + CELLULAR_AT_COMMANDS_FA
    05_KERNEL_USERSPACE_FA.md              ← KERNEL419_LIMITS_FA + KERNEL419_BACKPORT_FA + USERSPACE_STACK_FA
    06_BUILD_RELEASE_FA.md                 ← BUILD_FEED_SPEC_FA + REPRO_SBOM_SIGNING_FA + RELEASE_BETA_FIELD_FA
    07_MULTIWAN_BONDING_FA.md              ← FAILOVER_ALGORITHMS_FA + BONDING_USERSPACE_SPEC_FA
    08_VPN_PROXY_ENGINE_FA.md              ← ENGINE_ROUTER_SPEC_FA + VPN_KILLSWITCH_SPEC_FA
    09_DNS_SPLIT_GEO_FA.md                 ← DNS_SPLIT_SPEC_FA + GEO_LISTS_PIPELINE_FA + ADBLOCK_DNS_GOVERNANCE_FA
    10_IPV6_LAN_DHCP_FA.md                 ← IPV6_FULL_SPEC_FA + DHCP_LAN_SPEC_FA + DEVICE_ONBOARDING_FA
    11_WIFI_FA.md                          ← WIFI_MANAGEMENT_SPEC_FA (+ WIFI6_MT7915_FA مشروط)
    12_QOS_QUOTA_FA.md                     ← QOS_CAKE_SPEC_FA + QUOTA_TRAFFIC_SPEC_FA
    13_PARENTAL_GUEST_FA.md                ← PARENTAL_GUEST_SPEC_FA
    14_FIREWALL_FA.md                      ← FIREWALL_UI_SPEC_FA + FIREWALL_IDS_FA
    15_SECURITY_PRIVACY_FA.md              ← THREAT_MODEL_FA + TELEMETRY_PRIVACY_FA + SECURITY_PRIVACY_TERMS_FA
    16_OTA_BACKUP_MIGRATION_FA.md          ← OTA_BACKUP_SPEC_FA + MIGRATION_WRTPRO_FA
    17_PANEL_UX_FRONTEND_FA.md             ← PANEL_UX_SPEC_FA + PANEL_FRONTEND_FA + ACCESSIBILITY_I18N_FA + FIRST_RUN_DEEP_FA
    18_API_CONFIG_RBAC_FA.md               ← API_SPEC_FA + CONFIG_MODEL_FA + RBAC_SESSIONS_FA
    19_AUTOMATION_NOTIFICATIONS_FA.md      ← AUTOMATION_RULES_FA + NOTIFICATIONS_DEEP_FA
    20_DIAGNOSTICS_SUPPORT_FA.md           ← SPEEDTEST_DIAG_DEEP_FA + LOGGING_DIAGNOSTICS_FA + SUPPORT_RUNBOOK_FA
    21_RELIABILITY_FA.md                   ← WATCHDOG_HEALTH_FA + TIME_SYNC_DEEP_FA + STORAGE_WEAR_FA + PERFORMANCE_RPS_FA
    22_TEST_QA_FA.md                       ← TEST_MATRIX_HW_PLAN_FA + HARDWARE_PROBE_PLAN_FA
    23_USER_DOCS_FA.md                     ← USER_MANUAL_FA + INSTALL_TROUBLESHOOT_FAQ_FA
    24_BUSINESS_COMPETITORS_FA.md          ← COMPETITOR_UPDATE_FA + LANDING_PRICING_COMPARISON_FA
    25_LICENSING_GPL_FA.md                 ← GPL_COMPLIANCE_FA + LICENSING_COMMERCIAL_FA
    26_ROADMAP_FA.md                       ← ROADMAP_P0_ISSUES_FA + ROADMAP_MVP_FA
    27_COMMUNITY_CONTRIBUTION_FA.md        ← COMMUNITY_DOCS_FA + DEVELOPER_CONTRIBUTION_FA
  research/archive/round-01..19/  ← اسناد مرجع و ایندکس‌های تاریخی (بدون حذف)
```

### ۶.۳) جدول نگاشت canonical پیشنهادی

| سند حاکم پیشنهادی | موضوع | منابع اصلی (حرف آخر فعلی) |
|---|---|---|
| `00_SCOPE_AND_GATES_FA.md` | دامنه فقط D5H+X28، گیت‌های ایمنی | GATE_RECONCILIATION_FA + سند بوت/ریکاوری د۷ |
| `01_HARDWARE_D5H_FA.md` | هویت و رفتار D5H-EA62 | D5H_IDENTITY_FA + HARDWARE_BEHAVIOR_SPEC_FA |
| `02_HARDWARE_X28_FA.md` | هویت و رفتار ZLT X28 و ریویژن‌ها | X28_DWR_DEEP_FA + HARDWARE_BEHAVIOR_SPEC_FA |
| `03_BOOT_RECOVERY_FA.md` | زنجیرهٔ بوت و ریکاوری امن | D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA |
| `04_CELLULAR_SIM_AT_FA.md` | سلولار، SIM/APN، دستورهای AT | CELLULAR_SIM_SPEC_FA + CELLULAR_AT_COMMANDS_FA |
| `05_KERNEL_USERSPACE_FA.md` | کرنل 4.19، بک‌پورت، پشتهٔ فضای کاربری | KERNEL419_LIMITS_FA + KERNEL419_BACKPORT_FA + USERSPACE_STACK_FA |
| `06_BUILD_RELEASE_FA.md` | فید، ImageBuilder، SBOM، امضا، انتشار | BUILD_FEED_SPEC_FA + REPRO_SBOM_SIGNING_FA + RELEASE_BETA_FIELD_FA |
| `07_MULTIWAN_BONDING_FA.md` | failover، load-balance، bonding فضای کاربر | FAILOVER_ALGORITHMS_FA + BONDING_USERSPACE_SPEC_FA |
| `08_VPN_PROXY_ENGINE_FA.md` | موتور sing-box+Xray و kill-switch | ENGINE_ROUTER_SPEC_FA + VPN_KILLSWITCH_SPEC_FA |
| `09_DNS_SPLIT_GEO_FA.md` | DNS split، لیست‌های جغرافیایی، ضدتبلیغ | DNS_SPLIT_SPEC_FA + GEO_LISTS_PIPELINE_FA + ADBLOCK_DNS_GOVERNANCE_FA |
| `10_IPV6_LAN_DHCP_FA.md` | IPv6، LAN/DHCP، شناسایی دستگاه | IPV6_FULL_SPEC_FA + DHCP_LAN_SPEC_FA + DEVICE_ONBOARDING_FA |
| `11_WIFI_FA.md` | مدیریت Wi-Fi، کانال/DFS، WPA3، چند SSID | WIFI_MANAGEMENT_SPEC_FA (+ WIFI6_MT7915_FA مشروط) |
| `12_QOS_QUOTA_FA.md` | QoS/CAKE/SQM، سهمیه و آمار | QOS_CAKE_SPEC_FA + QUOTA_TRAFFIC_SPEC_FA |
| `13_PARENTAL_GUEST_FA.md` | والدین، مهمان، captive portal | PARENTAL_GUEST_SPEC_FA |
| `14_FIREWALL_FA.md` | فایروال و port forwarding | FIREWALL_UI_SPEC_FA + FIREWALL_IDS_FA |
| `15_SECURITY_PRIVACY_FA.md` | مدل تهدید، تله‌متری، شرایط و افشا | THREAT_MODEL_FA + TELEMETRY_PRIVACY_FA + SECURITY_PRIVACY_TERMS_FA |
| `16_OTA_BACKUP_MIGRATION_FA.md` | OTA امضاشده، بکاپ/بازیابی، مهاجرت از WRTPro | OTA_BACKUP_SPEC_FA + MIGRATION_WRTPRO_FA |
| `17_PANEL_UX_FRONTEND_FA.md` | UX پنل، فرانت‌اند RTL، دسترسی‌پذیری، ویزارد | PANEL_UX_SPEC_FA + PANEL_FRONTEND_FA + ACCESSIBILITY_I18N_FA + FIRST_RUN_DEEP_FA |
| `18_API_CONFIG_RBAC_FA.md` | API، مدل کانفیگ، RBAC و نشست‌ها | API_SPEC_FA + CONFIG_MODEL_FA + RBAC_SESSIONS_FA |
| `19_AUTOMATION_NOTIFICATIONS_FA.md` | قوانین اتوماسیون و اعلان‌ها | AUTOMATION_RULES_FA + NOTIFICATIONS_DEEP_FA |
| `20_DIAGNOSTICS_SUPPORT_FA.md` | اسپیدتست، لاگ، ران‌بوک پشتیبانی | SPEEDTEST_DIAG_DEEP_FA + LOGGING_DIAGNOSTICS_FA + SUPPORT_RUNBOOK_FA |
| `21_RELIABILITY_FA.md` | watchdog، زمان، سایش فلش، کارایی/RPS | WATCHDOG_HEALTH_FA + TIME_SYNC_DEEP_FA + STORAGE_WEAR_FA + PERFORMANCE_RPS_FA |
| `22_TEST_QA_FA.md` | ماتریس تست و طرح تست سخت‌افزار | TEST_MATRIX_HW_PLAN_FA + HARDWARE_PROBE_PLAN_FA |
| `23_USER_DOCS_FA.md` | راهنمای کاربر، نصب و عیب‌یابی | USER_MANUAL_FA + INSTALL_TROUBLESHOOT_FAQ_FA |
| `24_BUSINESS_COMPETITORS_FA.md` | قیمت، رقبا، صفحهٔ فرود | COMPETITOR_UPDATE_FA + LANDING_PRICING_COMPARISON_FA |
| `25_LICENSING_GPL_FA.md` | انطباق GPL و مجوزها | GPL_COMPLIANCE_FA + LICENSING_COMMERCIAL_FA |
| `26_ROADMAP_FA.md` | نقشه‌راه و ایشوهای P0 | ROADMAP_P0_ISSUES_FA + ROADMAP_MVP_FA |
| `27_COMMUNITY_CONTRIBUTION_FA.md` | مستندات جامعه و مشارکت توسعه‌دهنده | COMMUNITY_DOCS_FA + DEVELOPER_CONTRIBUTION_FA |

### ۶.۴) قالب سربرگ اجباری سند canonical

```markdown
# عنوان سند
> برچسب: [LAB_ONLY] [D5H] [X28] [CANONICAL]
> وضعیت: CANONICAL | آخرین بازبینی: YYYY-MM-DD | مالک: <نام/نقش>
> منابع: <اسناد پژوهشی مبنا با دور> | جایگزین‌شده‌ها: <اسناد SUPERSEDED>
> دامنه: فقط D5H-EA62 و ZLT X28؛ بقیه مرجع پژوهشی است.
```

### ۶.۵) قالب بنر سند مرجع/جایگزین‌شده

```markdown
> ⚠️ مرجع تاریخی [REFERENCE] — حرف آخر این موضوع: docs/canonical/NN_TOPIC_FA.md
> این سند حذف نشده تا شواهد و دلیل تصمیم‌ها بماند؛ برای پیاده‌سازی به سند حاکم مراجعه کنید.
```

### ۶.۶) مراحل مهاجرت پیشنهادی (بدون اجرا در این دور)

| مرحله | کار | خروجی قابل بررسی |
|---:|---|---|
| ۱ | تصویب همین فهرست به‌عنوان نقشهٔ موقت | تصمیم مالک پروژه ثبت شود |
| ۲ | افزودن بنر ارجاع به اسناد `[REFERENCE]` و برچسب `LAB_ONLY` به اسناد قدیمی فاقد آن | هیچ سندی بدون وضعیت نماند |
| ۳ | ساخت ۲۸ سند canonical از منابع بخش ۶.۳، با حفظ برچسب شواهد | هر ادعای canonical به سند منبع لینک داشته باشد |
| ۴ | انتقال اسناد دورها به آرشیو `round-XX` و به‌روزرسانی لینک‌های داخلی | صفر لینک شکسته در بررسی خودکار |
| ۵ | بازنویسی بلوپرین فریمور از روی canonicalها | `FIRMWARE_BLUEPRINT_FA` جدید با تاریخ و مالک |
| ۶ | بازبینی دوره‌ای قیمت/نسخه/اپراتور و بستن `[UNKNOWN]`های سخت‌افزاری با پروب | تاریخ بازبینی هر سند canonical تازه بماند |

## ۷) شکاف‌ها و پرسش‌های باز که فهرست حل نمی‌کند

1. **هویت قطعی سیلیکون و چیپ Wi-Fi D5H [UNKNOWN]** — تا پروب فقط‌خواندنی (`HARDWARE_PROBE_PLAN_FA`) انجام نشود، اسناد مشروط به T750/MT7915 قطعی نمی‌شوند.
2. **ریویژن دقیق برد X28 هدف [UNKNOWN]** — بدون آن، ادعاهای آنتن/پورت/توان یکدست نیست.
3. **زنجیرهٔ بوت و مسیر ریکاوری اثبات‌شده روی سخت‌افزار واقعی [UNKNOWN]** — گیت‌های دور ۷/۱۰ هنوز شرط لازم هر قدم بعدی‌اند.
4. **وضعیت واقعی اسناد در ریپو** در این دور بررسی نشده است (بدون GitHub)؛ این فهرست فقط پیکرهٔ محلی دورهای ۱ تا ۱۹ را پوشش می‌دهد [CONFIRMED — دامنهٔ همین سند].
5. **اسناد جانبی بیرون از دورها** (بک‌لاگ یکپارچه، قفل باند، ممیزی امنیتی، اسناد شواهد D5H) در شمارش ۱۲۵ سند نیستند و باید در تجمیع نهایی به فهرست وصل شوند [INFERRED از `DOCS_CONSOLIDATION_FA`].
6. **تصمیم تجاری نهایی** (قیمت، مدل لایسنس، کانال فروش) با وجود اسناد دور ۹/۱۵/۱۹ هنوز تصمیم مالک پروژه است، نه نتیجهٔ پژوهش.

## ۸) ترتیب خواندن پیشنهادی بر اساس نقش

| نقش | مسیر خواندن |
|---|---|
| تازه‌وارد/مالک پروژه | همین فهرست ← `ROADMAP_P0_ISSUES_FA` ← `DOCS_CONSOLIDATION_FA` ← `GATE_RECONCILIATION_FA` |
| پیاده‌ساز بک‌اند/هسته | `CONFIG_MODEL_FA` ← `API_SPEC_FA` ← `USERSPACE_STACK_FA` ← اسپک موضوعی بخش ۴ |
| پیاده‌ساز پنل | `PANEL_UX_SPEC_FA` ← `PANEL_FRONTEND_FA` ← `ACCESSIBILITY_I18N_FA` ← `FIRST_RUN_DEEP_FA` |
| سخت‌افزار/فریمور | `D5H_IDENTITY_FA` + `X28_DWR_DEEP_FA` ← سند بوت/ریکاوری د۷ ← `HARDWARE_PROBE_PLAN_FA` ← `KERNEL419_*` |
| امنیت/حریم | `THREAT_MODEL_FA` ← `RBAC_SESSIONS_FA` ← `TELEMETRY_PRIVACY_FA` ← `SECURITY_PRIVACY_TERMS_FA` |
| پشتیبانی/کاربر | `USER_MANUAL_FA` ← `INSTALL_TROUBLESHOOT_FAQ_FA` ← `SUPPORT_RUNBOOK_FA` |
| کسب‌وکار/بازار | `COMPETITOR_UPDATE_FA` ← `LANDING_PRICING_COMPARISON_FA` ← `GPL_COMPLIANCE_FA` |

## ۹) چک‌لیست پذیرش تجمیع آینده

- [ ] هر ۱۲۵ سند دورهای ۱ تا ۱۹ دقیقاً یک نقش دارد: `CANONICAL-CANDIDATE`، `REFERENCE` یا `INDEX`.
- [ ] هر موضوع بخش ۴ دقیقاً یک سند حاکم در ساختار بخش ۶ دارد.
- [ ] هیچ سند canonical ادعای سخت‌افزاری قطعیِ بدون شاهد یا عدد قیمت/نسخهٔ بدون تاریخ ندارد.
- [ ] همهٔ اسناد برچسب `[LAB_ONLY]` و دامنهٔ فقط D5H+X28 را در سربرگ دارند.
- [ ] اسناد جایگزین‌شده بنر ارجاع به سند حاکم دارند و حذف نشده‌اند.
- [ ] لینک‌های داخلی پس از هر جابه‌جایی با بررسی خودکار صفر شکسته‌اند.
- [ ] پرسش‌های `[UNKNOWN]` بخش ۷ یا بسته شده‌اند یا به ایشوی مشخص لینک دارند.

---

> **جمع‌بندی [LAB_ONLY]:** پیکرهٔ دورهای ۱ تا ۱۹ (125 سند، 51,294 خط) با این فهرست قابل مسیریابی شد؛ حرف آخر هر موضوع در بخش ۴ مشخص است و ساختار canonical پیشنهادی در بخش ۶ آمادهٔ تصمیم مالک پروژه است. هیچ تغییری روی GitHub یا فایل‌های پژوهشی اعمال نشده است.
