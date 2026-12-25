# MPTCP نسخهٔ ۰ در برابر نسخهٔ ۱ برای تجمیع تک‌جریان (HNET-02) — کرنل ۴٫۱۹ در برابر OpenWrt مدرن

> **دامنه:** فقط GreenPacket D5H-EA62 و ZLT X28 هدف‌اند؛ هر دستگاه/محصول دیگر فقط مرجع پژوهشی است.
> **وضعیت:** `LAB_ONLY` — هیچ تماس با سخت‌افزار، فلش، یا تغییر کرنل در این پژوهش انجام نشده است.
> **تاریخ دسترسی به منابع:** 2026-12-26. هرجا نسخه/کامیت معلوم بوده ذکر شده؛ وگرنه صریحاً `UNKNOWN` است.
> **برچسب شواهد:** `CONFIRMED` = منبع اولیه/رسمی یا کد؛ `STRONGLY_SUPPORTED` = چند منبع معتبر هم‌جهت؛ `REPORTED` = گزارش ثانویه/فروشنده/کاربر، روی سخت‌افزار ما سنجیده نشده؛ `INFERRED` = استنتاج مهندسی ما از منابع؛ `UNKNOWN` = سند کافی پیدا نشد و نباید حدس زده شود.
> **قاعدهٔ خواندن:** هر ادعای فنی در این سند یکی از پنج برچسب بالا را دارد و URL دقیق منبعش کنارش آمده است. ادعای بدون برچسب را ادعای فنی تلقی نکنید؛ تیتر و جملهٔ گذار است.

---

## ۰) حکم نهایی در یک صفحه

1. **[CONFIRMED] روی کرنل استوک ۴٫۱۹ دستگاه، MPTCP وجود ندارد و با نصب پکیج/ماژول هم اضافه نمی‌شود.** پیاده‌سازی اصلی (mainline) از کرنل ۵٫۶ آمده، فقط نسخهٔ ۱ (RFC 8684) را پشتیبانی می‌کند، و روی کرنل‌های قدیمی‌تر از ۵٫۶ ساخت سوکت `IPPROTO_MPTCP` خطای `EINVAL` می‌دهد. منبع: https://docs.kernel.org/networking/mptcp.html (دسترسی 2026-12-26).
2. **[CONFIRMED] MPTCP v0 (RFC 6824) فقط در فورک out-of-tree قدیمی بود و آن فورک امروز deprecated و آرشیوشده است.** آخرین ریلیز آن (v0.96) بر پایهٔ کرنل LTS ‏۵٫۴ است، نه ۴٫۱۹، و خود پروژه توصیه می‌کند به پیاده‌سازی upstream و کرنل دست‌کم ۶٫۱ مهاجرت شود. منابع: https://multipath-tcp.org/pmwiki.php/Main/Release96.html و https://github.com/multipath-tcp/mptcp (کامیت پیش‌فرض گزارش‌شده در نتایج جستجو: `68d3cd872201aa95c965e31b7151debbfb0bb11c`، شاخهٔ `mptcp_v0.96`؛ دسترسی 2026-12-26).
3. **[INFERRED] پس «MPTCP روی ۴٫۱۹ بدون ارتقای کرنل» در عمل یعنی یکی از این سه: (الف) هیچ MPTCPی نیست؛ (ب) بازسازی کامل کرنل فروشنده با پچ‌های out-of-tree قدیمی (یعنی عملاً کرنل جدیدِ دست‌ساز، با همهٔ ریسک درایور مودم/Wi-Fi)؛ یا (ج) تجمیع در userspace با تونل UDP/TCP چندمسیره (مدل glorytun/MLVPN) که اصلاً MPTCP نیست.** گزینهٔ (ب) برای D5H/X28 با درایورهای بستهٔ مدیاتک، پرریسک‌ترین مسیر ممکن است و در این سند توصیه نمی‌شود.
4. **[CONFIRMED] Xray-core و sing-box هیچ پیاده‌سازی MPTCP v0 یا userspace ندارند؛ فقط پرچم Go را صدا می‌زنند.** در Xray گزینهٔ `sockopt.tcpMptcp` و در sing-box گزینهٔ `tcp_multi_path` در نهایت `SetMultipathTCP(true)` در کتابخانهٔ استاندارد Go است که سوکت `IPPROTO_MPTCP` کرنل را می‌خواهد؛ مستندات Xray صریحاً کرنل لینوکس ۵٫۶ یا جدیدتر را لازم می‌دانند. منابع: https://lcuwx2016.github.io/xtls/en/config/transports/sockopt.html و https://sing-box.sagernet.org/configuration/shared/listen/ و https://tip.golang.org/src/net/dial.go?s=26078:26132 (دسترسی 2026-12-26).
5. **[CONFIRMED] روی کرنل ۴٫۱۹، فعال‌کردن `tcpMptcp`/`tcp_multi_path` بی‌صدا به TCP معمولی برمی‌گردد (fallback) و هیچ تجمیعی رخ نمی‌دهد.** رفتار fallback در مستندات Go آمده است: اگر MPTCP روی میزبان یا سرور در دسترس نباشد، اتصال به TCP برمی‌گردد. منبع: https://tip.golang.org/src/net/dial.go?s=26078:26132 (دسترسی 2026-12-26). **[INFERRED] خطر محصولی دقیقاً همین سکوت است: کاربر فکر می‌کند bonding روشن است، ولی فقط یک مسیر کار می‌کند؛ HomeNet باید وضعیت واقعی مذاکرهٔ MPTCP را probe و در UI نشان دهد، نه فقط وضعیت پرچم کانفیگ را.**
6. **[CONFIRMED] تجمیع تک‌جریان (single-flow) حتی با MPTCP v1 هم بدون نقطهٔ بازترکیب ممکن نیست.** الگوی شناخته‌شده: پروکسی روی روتر اتصال را terminate می‌کند، اتصال MPTCP چندزیرجریانه تا VPS می‌سازد، و VPS اتصال معمولی به مقصد باز می‌کند؛ OpenMPTCProuter دقیقاً به همین دلیل VPS اجباری دارد. منبع: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS (دسترسی 2026-12-26).
7. **[INFERRED] توصیهٔ معماری برای HNET-02:** روی D5H/X28 با کرنل ۴٫۱۹، تجمیع را userspace و مستقل از MPTCP طراحی کنید (تونل چندمسیرهٔ خودمان/ارزیابی glorytun-مانند) و MPTCP v1 را فقط به‌عنوان مسیر آینده، مشروط به کرنل ≥۵٫۶ (عملاً ≥۶٫۱) روی هر دو سر، در نقشهٔ راه نگه دارید. MPTCP v0 را کاملاً کنار بگذارید: پروتکل منسوخ، فورک آرشیوشده، ناسازگار با upstream.
8. **[CONFIRMED] ناسازگاری v0 و v1 واقعی است، نه اختلاف جزئی.** مستندات پروژهٔ upstream می‌گوید کرنل اصلی فقط v1 را پشتیبانی می‌کند و سرویس‌های تست v0 با آن کار نمی‌کنند چون دو نسخه با هم سازگار نیستند. منبع: https://www.mptcp.dev/faq.html (دسترسی 2026-12-26).

---

## ۱) هم‌پوشانی با پژوهش‌های قبلی (ضدتکرار)

پیش از نوشتن، پوشه‌های `research` تا `research6` بررسی شدند. هم‌پوشانی‌های مستقیم:

| سند قبلی | چه چیزی قبلاً پوشش داده شده | این سند چه چیزی اضافه می‌کند |
|---|---|---|
| `research2/MULTIWAN_DEEP_FA.md` (§۶) | معرفی MPTCP mainline، path manager/scheduler، الگوی Shadowsocks روی MPTCP، OpenMPTCProuter، نتیجهٔ «روی ۴٫۱۹ نیست» | تفکیک دقیق v0/v1، سرنوشت فورک out-of-tree و آرشیوشدنش، تحلیل کد Xray/sing-box/Go، اندازه‌گذاری VPS، شرایط ایران |
| `research4/MULTIWAN_LAYER_FA.md` (§۳، §۲٫۴) | قید کرنل ۴٫۱۹، `EINVAL`، bool بودن `CONFIG_MPTCP`، پیشنهاد تونل UDP userspace، رد OMR به‌عنوان وابستگی | شواهد تازهٔ ۲۰۲۶ (آرشیو فورک، OpenWrt مدرن با MPTCP پیش‌فرض، رفتار Go 1.24)، جدول گزینه‌های VPS با ریسک |
| `research2/SINGBOX_XRAY_FA.md` | معماری کلی Xray/sing-box برای ایران | فقط برش MPTCP: `tcpMptcp` و `tcp_multi_path` دقیقاً چه می‌کنند و روی ۴٫۱۹ چه نمی‌کنند |
| `research/D5H_X28_FA.md` | کرنل ۴٫۱۹٫۲۰۵ برای X28، RAM واقعی ~۱ GiB (لینوکس ~۶۲۸ MiB)، نامعلوم بودن مشخصات D5H | استفاده از همان بودجهٔ حافظه به‌عنوان قید طراحی؛ ادعای تازه‌ای دربارهٔ سخت‌افزار ساخته نشده |
| `research5/PROTOCOL_FRONTIER_FA.md`، `research3/MULTIWAN_PRODUCTS_FA.md` | محصولات bonding و پروتکل‌های مرزی | تمرکز صرف روی پرسش کرنلی v0/v1 و HNET-02 |

- **[INFERRED] نتیجهٔ ضدتکرار:** این سند نباید mwan3/ECMP/QoS را دوباره توضیح دهد؛ فقط جایی به آن‌ها ارجاع می‌دهد که تصمیم MPTCP به آن‌ها گره می‌خورد.

---

## ۲) دو پروتکل، دو پیاده‌سازی، یک اسم گمراه‌کننده

### ۲٫۱ نسخهٔ ۰ (RFC 6824) و فورک out-of-tree

- **[CONFIRMED] MPTCP v0 در RFC 6824 (۲۰۱۳، وضعیت Experimental) تعریف شد و RFC 8684 آن را منسوخ (obsolete) کرده است.** منبع: https://www.mptcp.dev/faq.html (دسترسی 2026-12-26).
- **[CONFIRMED] پیاده‌سازی لینوکسی v0 یک فورک out-of-tree دانشگاهی بود که هم v0 و (از v0.96) هم v1 را پشتیبانی می‌کرد، روی عملکرد TCP معمولی اثر می‌گذاشت و نگهداری‌اش پیچیده‌تر بود.** منبع: https://www.mptcp.dev/faq.html (دسترسی 2026-12-26).
- **[CONFIRMED] آخرین ریلیز فورک، v0.96، بر پایهٔ کرنل LTS ‏۵٫۴ است؛ خود پروژه اعلام کرده ۵٫۴ آخرین کرنل پشتیبانی‌شدهٔ فورک است و برای production کرنل دست‌کم ۶٫۱ و پیاده‌سازی upstream را توصیه می‌کند.** منبع: https://multipath-tcp.org/pmwiki.php/Main/Release96.html (دسترسی 2026-12-26).
- **[CONFIRMED] مخزن فورک امروز deprecated و آرشیوشده (read-only) است و به مخزن upstream ارجاع می‌دهد.** منبع: https://github.com/multipath-tcp/mptcp (دسترسی 2026-12-26).
- **[REPORTED] پچ‌های رسمی out-of-tree فقط روی ریلیزهای minor کرنل (مثل ۵٫۴٫۰) تمیز اعمال می‌شدند و روی کرنل‌های patch-release (مثل کرنل‌های OpenWrt) بدون بازکاری دستی نمی‌نشستند؛ جامعه برای OpenWrt پچ‌های بازکاری‌شدهٔ جدا نگه می‌داشت.** منبع: https://forum.openwrt.org/t/tutorial-build-openwrt-with-multipath-tcp/84325 (دسترسی 2026-12-26).
- **[UNKNOWN] اینکه برای کرنل دقیق فروشندهٔ D5H/X28 (۴٫۱۹٫۲۰۵ با پچ‌های مدیاتک) پچ‌ست آماده و تست‌شدهٔ MPTCP v0 وجود داشته باشد، هیچ سندی پیدا نشد.** **[INFERRED] با توجه به تجربهٔ OpenWrt در بند قبل، حتی اگر پچ v0 هم‌عصر ۴٫۱۹ پیدا شود، نشاندنش روی درخت فروشنده پروژهٔ پورت کرنل است، نه «فعال‌کردن یک قابلیت».**

### ۲٫۲ نسخهٔ ۱ (RFC 8684) و mainline

- **[CONFIRMED] MPTCP v1 در RFC 8684 (۲۰۲۰، Proposed Standard) تعریف شده و پیاده‌سازی upstream لینوکس از کرنل ۵٫۶ در کرنل رسمی هست، مشروط به فعال بودن در کانفیگ کرنل.** منابع: https://docs.kernel.org/networking/mptcp.html و https://www.mptcp.dev/faq.html (دسترسی 2026-12-26).
- **[CONFIRMED] استفاده opt-in است: برنامه باید صریحاً `socket(AF_INET(6), SOCK_STREAM, IPPROTO_MPTCP)` با مقدار ۲۶۲ بخواهد؛ برنامهٔ معمولی TCP روی همان کرنل، TCP معمولی می‌ماند.** منبع: https://docs.kernel.org/networking/mptcp.html (دسترسی 2026-12-26).
- **[CONFIRMED] خطاهای نبود پشتیبانی مشخص‌اند: `EINVAL` روی کرنل <۵٫۶، ‏`EPROTONOSUPPORT` اگر در کرنل ≥۵٫۶ کامپایل نشده باشد، و `ENOPROTOOPT` اگر با sysctl ‏`net.mptcp.enabled` خاموش شده باشد.** منبع: https://docs.kernel.org/networking/mptcp.html (دسترسی 2026-12-26).
- **[CONFIRMED] ساخت زیرجریان (subflow) کار Path Manager است؛ نوع درون‌کرنلی با `ip mptcp endpoint` پیکربندی می‌شود و نوع userspace با دیمن `mptcpd` کنترل می‌شود؛ صرفِ بازکردن سوکت MPTCP بدون endpoint/limit مناسب، اتصال تک‌مسیره می‌دهد.** منبع: https://docs.kernel.org/networking/mptcp.html (دسترسی 2026-12-26).
- **[STRONGLY_SUPPORTED] قابلیت‌های mainline پلکانی آمده‌اند: ۵٫۶ سوکت تک‌زیرجریانه، ۵٫۱۰ ارسال هم‌زمان روی چند زیرجریان، و نسخه‌های بعدی path manager کاربرفضا و محدودیت‌های پیش‌فرض بهتر؛ پس «≥۵٫۶» کفِ نظری است و برای bonding واقعی کرنل جدیدتر (عملاً LTS ‏۶٫۱ به بعد) لازم است.** منابع: https://www.mptcp.dev/faq.html و https://multipath-tcp.org/pmwiki.php/Main/Release96.html (دسترسی 2026-12-26).
- **[CONFIRMED] اگر طرف مقابل یا middlebox ‏MPTCP را پشتیبانی نکند/آپشنش را حذف کند، اتصال بی‌صدا به TCP تک‌مسیره برمی‌گردد؛ این fallback بخشی از طراحی پروتکل است.** منبع: https://www.ietf.org/archive/id/draft-ietf-mptcp-rfc6824bis-10.pdf (پیش‌نویس RFC 8684؛ دسترسی 2026-12-26).

### ۲٫۳ OpenWrt مدرن (مرجع، نه هدف)

- **[CONFIRMED] OpenWrt از اکتبر ۲۰۲۴ گزینهٔ `KERNEL_MPTCP` را برای تارگت‌های غیر SMALL_FLASH به‌صورت پیش‌فرض فعال می‌کند تا bonding روی OpenWrt وانیلی بدون بیلد دستی ممکن شود؛ هزینه‌اش حدود ۲۱۴ KiB افزایش اندازهٔ فشردهٔ کرنل روی لینوکس ۶٫۶ گزارش شده است.** منبع: https://github.com/openwrt/openwrt/commit/c8d5abd62b70137c70bf12e83b6d0708b980abb3 (کامیت `c8d5abd62b70137c70bf12e83b6d0708b980abb3`؛ دسترسی 2026-12-26).
- **[INFERRED] این خبر برای D5H/X28 فقط وقتی معنا دارد که کرنل مدرن روی خود دستگاه بالا بیاید؛ userspace ‏OpenWrt مدرن روی کرنل ۴٫۱۹ فروشنده (الگوی فعلی X28) از این قابلیت هیچ سهمی نمی‌برد، چون MPTCP در کرنل است نه در userspace.**
- **[REPORTED] OpenMPTCProuter هم مسیرش را عوض کرده: ریلیزهای قدیمی دو خانوادهٔ کرنل داشتند (۵٫۴ out-of-tree و ۶٫۱ upstream) و خود سازنده ۵٫۴ را legacy و نگهداری‌اش را «کابوس» خوانده و توسعه را روی upstream متمرکز کرده است.** منبع: https://github.com/Ysurac/openmptcprouter/issues/2961 (دسترسی 2026-12-26).
- **[REPORTED] ریلیزهای تازهٔ OMR فقط با کرنل‌های upstream جدید ساخته می‌شوند (در زمان دسترسی، صفحهٔ رسمی از کرنل ۶٫۱۸ و اسکریپت VPS متناظر خبر می‌داد)؛ یعنی حتی مرجع اصلی bonding ‏MPTCP هم دیگر روی v0/فورک نمی‌ایستد.** منبع: https://www.openmptcprouter.com (دسترسی 2026-12-26). **[UNKNOWN] شمارهٔ دقیق آخرین ریلیز در لحظهٔ خواندن این سند ممکن است عوض شده باشد؛ به عدد تکیه نکنید، به جهت حرکت تکیه کنید.**

### ۲٫۴ جدول مقایسهٔ فشرده

| محور | MPTCP v0 / فورک out-of-tree | MPTCP v1 / mainline |
|---|---|---|
| استاندارد | **[CONFIRMED]** RFC 6824، Experimental، منسوخ‌شده — https://www.mptcp.dev/faq.html | **[CONFIRMED]** RFC 8684، Proposed Standard — https://docs.kernel.org/networking/mptcp.html |
| کرنل | **[CONFIRMED]** فورک جدا؛ آخرین ریلیز روی ۵٫۴؛ آرشیوشده — https://multipath-tcp.org/pmwiki.php/Main/Release96.html | **[CONFIRMED]** از ۵٫۶ در کرنل رسمی، با `CONFIG_MPTCP` — https://docs.kernel.org/networking/mptcp.html |
| سازگاری متقابل | **[CONFIRMED]** با v1 سازگار نیست — https://www.mptcp.dev/faq.html | **[CONFIRMED]** فقط v1؛ v0 را نمی‌فهمد — https://www.mptcp.dev/faq.html |
| API برنامه | **[STRONGLY_SUPPORTED]** در فورک، TCP معمولی به‌صورت پیش‌فرض MPTCP می‌شد (sysctl کنترلی) و ابزارهایی مثل shadowsocks وصله‌خورده لازم بود — https://github.com/Ysurac/openmptcprouter/issues/2961 | **[CONFIRMED]** opt-in صریح با `IPPROTO_MPTCP=262` — https://docs.kernel.org/networking/mptcp.html |
| Scheduler/PM | **[REPORTED]** چند scheduler و path manager (fullmesh/redundant/BLEST و…) در فورک/OMR قدیمی — https://github.com/Ysurac/openmptcprouter/issues/2961 | **[CONFIRMED]** path manager درون‌کرنلی یا userspace (`mptcpd`)؛ scheduler پیش‌فرض کرنل — https://docs.kernel.org/networking/mptcp.html |
| وضعیت نگهداری | **[CONFIRMED]** deprecated و read-only — https://github.com/multipath-tcp/mptcp | **[CONFIRMED]** توسعهٔ فعال upstream — https://www.mptcp.dev/faq.html |
| روی D5H/X28 ‏(۴٫۱۹) | **[INFERRED]** فقط با بازسازی کرنل فروشنده؛ سند آماده‌ای نیست (`UNKNOWN`) | **[CONFIRMED]** ناموجود؛ `EINVAL` — https://docs.kernel.org/networking/mptcp.html |

---

## ۳) روی کرنل ۴٫۱۹ بدون ارتقا دقیقاً چه چیزی اجرا می‌شود؟

### ۳٫۱ آنچه نیست

- **[CONFIRMED] سوکت MPTCP نیست:** روی کرنل <۵٫۶ خطای `EINVAL` برمی‌گردد. منبع: https://docs.kernel.org/networking/mptcp.html (دسترسی 2026-12-26).
- **[STRONGLY_SUPPORTED] ماژول قابل‌لود هم نیست:** `CONFIG_MPTCP` در mainline گزینهٔ bool است (داخل کرنل یا هیچ)، پس فایل `.ko` آماده‌ای برای «نصب روی ۴٫۱۹» وجود ندارد. منابع: https://docs.kernel.org/networking/mptcp.html و سند قبلی `research4/MULTIWAN_LAYER_FA.md` §۳ (دسترسی 2026-12-26).
- **[CONFIRMED] پرچم‌های Xray/sing-box روی ۴٫۱۹ اثر شبکه‌ای ندارند** و اتصال به TCP معمولی fallback می‌کند (جزئیات در §۴). منبع: https://tip.golang.org/src/net/dial.go?s=26078:26132 (دسترسی 2026-12-26).

### ۳٫۲ آنچه هست (و برای HNET-02 کافی نیست، ولی پایه است)

- **[INFERRED] روی ۴٫۱۹، failover و load-balance به‌ازای هر flow با policy routing ‏(fwmark + جدول جدا) و conntrack شدنی است** — این همان لایهٔ بومی طراحی‌شده در `research4/MULTIWAN_LAYER_FA.md` است و به MPTCP نیاز ندارد.
- **[INFERRED] تجمیع تک‌جریان روی ۴٫۱۹ فقط در userspace ممکن است:** یک تونل چندمسیره که بسته‌ها را روی چند WAN پخش و روی VPS بازترکیب کند (مدل glorytun-UDP/MLVPN یا طراحی خودمان). این مسیر از نظر پروتکلی MPTCP نیست، ولی از نظر محصولی همان وعدهٔ «یک دانلود = مجموع دو خط» را می‌دهد.
- **[UNKNOWN] سقف واقعی throughput/CPU تونل userspace روی SoC ‏D5H/X28 سنجیده نشده است** و تا وقتی روی سخت‌افزار/شبیه‌ساز هم‌کلاس اندازه‌گیری نشود، هیچ عددی نباید در UI یا مستند محصول بیاید.

### ۳٫۳ اگر کسی اصرار به پچ v0 روی ۴٫۱۹ داشته باشد: صورت‌حساب ریسک

1. **[CONFIRMED] کرنل ۴٫۱۹ از ۵ دسامبر ۲۰۲۴ به پایان عمر (EOL) رسیده و آخرین ریلیزش ۴٫۱۹٫۳۲۵ است؛ دیگر وصلهٔ امنیتی upstream نمی‌گیرد.** منبع: https://lwn.net/Articles/1000874/ (دسترسی 2026-12-26).
2. **[INFERRED] افزودن فورک MPTCP یعنی نگه‌داری هم‌زمان سه لایهٔ مرده:** کرنل EOL، فورک آرشیوشده، و درایورهای بستهٔ فروشنده؛ هر CVE تازه در TCP/IP عملاً بدون مسیر وصله می‌ماند، مگر با backport دستی تیم HomeNet.
3. **[REPORTED] حتی در اکوسیستم OpenWrt، نشاندن پچ out-of-tree روی کرنل patch-release نیازمند بازکاری مداوم بود و با آمدن upstream کنار گذاشته شد.** منبع: https://forum.openwrt.org/t/tutorial-build-openwrt-with-multipath-tcp/84325 (دسترسی 2026-12-26).
4. **[INFERRED] ریسک درایور:** پچ MPTCP به هستهٔ TCP دست می‌زند؛ روی درخت مدیاتک با DPMAIF/CCCI و Wi-Fi بسته، هر تعارض یعنی احتمال از دست رفتن مودم یا Wi-Fi، و بدون ریکاوری اثبات‌شده روی D5H این ریسک پذیرفتنی نیست.
5. **[REPORTED] نمونهٔ تازهٔ هزینهٔ کرنل پیر:** در اکتبر ۲۰۲۶ یک آسیب‌پذیری use-after-free در کد IPv4 TCP ‏(CVE-2026-98432) گزارش شد که اکسپلویت نمایشی‌اش به listener ‏MPTCP نیاز داشت و شاخه‌های قدیمی مثل ۴٫۱۹ و ۵٫۴ وصلهٔ upstream ندارند. منبع ثانویه: https://www.privacysafe.me/docs/security-patches/man/psf-linux-kernel-ireq-opt-check.html (دسترسی 2026-12-26). **[INFERRED] درسش برای ما دوطرفه است: هم کرنل پیر وصله نمی‌گیرد، هم روشن‌کردن بی‌حساب listener ‏MPTCP روی VPS سطح حمله را بزرگ می‌کند؛ هر دو سر باید کرنل به‌روز داشته باشند.**
6. **[INFERRED] حکم:** پچ v0 روی ۴٫۱۹ برای محصول رد است؛ فقط به‌عنوان آزمایش آزمایشگاهی روی VM ‏(`LAB_ONLY`) و برای فهم رفتار schedulerها قابل تصور است، نه روی ایمیج دستگاه.

---

## ۴) Xray-core و sing-box: `tcpMptcp` دقیقاً چه می‌کند؟

### ۴٫۱ زنجیرهٔ فراخوانی

- **[CONFIRMED] در Xray-core گزینهٔ `sockopt.tcpMptcp` (پیش‌فرض `false`) با تنظیم `true` ‏Multipath TCP را فعال می‌کند، سمت کلاینت است، و «در حال حاضر کرنل لینوکس ۵٫۶ یا جدیدتر لازم دارد»؛ از Go 1.24 شنونده‌ها (listener) به‌صورت پیش‌فرض MPTCP هستند.** منبع: https://lcuwx2016.github.io/xtls/en/config/transports/sockopt.html (دسترسی 2026-12-26).
- **[CONFIRMED] این قابلیت در Xray با PR ‏#2520 و تکیه بر پشتیبانی MPTCP در Go 1.21 اضافه و در سپتامبر ۲۰۲۳ مرج شد (کامیت مرج گزارش‌شده: `c00e56c`)؛ در همان بحث تصریح شده که Go فقط یک کلید روشن/خاموش می‌دهد و کنترل دستی دیگری (endpoint، scheduler، تعداد زیرجریان) در کار نیست.** منبع: https://github.com/XTLS/Xray-core/pull/2520 (دسترسی 2026-12-26).
- **[CONFIRMED] در sing-box گزینهٔ `tcp_multi_path` در فیلدهای listen و dial وجود دارد، پیش‌فرضش `false` است و مستنداتش هشدار «Go 1.21 required» دارد.** منبع: https://sing-box.sagernet.org/configuration/shared/listen/ (دسترسی 2026-12-26).
- **[CONFIRMED] کد sing-box ‏(نسخهٔ v1.9.3) هنگام فعال بودن `TCPMultiPath` تابع داخلی `setMultiPathTCP` را روی dialer صدا می‌زند و اگر باینری با Go قدیمی‌تر از ۱٫۲۱ ساخته شده باشد خطای صریح می‌دهد.** منبع: https://github.com/sagernet/sing-box/blob/v1.9.3/common/dialer/default.go (دسترسی 2026-12-26).
- **[CONFIRMED] فهرست رسمی پروژهٔ MPTCP هم sing-box را از نسخهٔ ۱٫۴٫۰ با همان گزینهٔ `tcp_multi_path` و Go را از ۱٫۲۱ (و پیش‌فرض listener از ۱٫۲۴) ثبت کرده است.** منبع: https://www.mptcp.dev/apps.html (دسترسی 2026-12-26).
- **[CONFIRMED] در Go، ‏`Dialer.SetMultipathTCP(true)` و `ListenConfig.SetMultipathTCP(true)` فقط به کرنل می‌گویند سوکت MPTCP بسازد؛ اگر MPTCP روی میزبان یا سرور در دسترس نباشد، اتصال به TCP برمی‌گردد.** منبع: https://tip.golang.org/src/net/dial.go?s=26078:26132 (دسترسی 2026-12-26).
- **[CONFIRMED] راهنمای توسعه‌دهندگان MPTCP مثال Go را دقیقاً با همین دو متد نشان می‌دهد و یادآوری می‌کند روی کرنل <۵٫۶ خطای `EINVAL` برمی‌گردد.** منبع: https://www.mptcp.dev/implementation.html (دسترسی 2026-12-26).

### ۴٫۲ پاسخ صریح به پرسش سند

- **[CONFIRMED] نه Xray و نه sing-box روی کرنل ۴٫۱۹ ‏MPTCP ندارند** — نه v0، نه v1، نه پیاده‌سازی userspace؛ پرچمشان فقط درخواست سوکت کرنلی v1 است و روی ۴٫۱۹ بی‌صدا TCP معمولی می‌شود. منابع: https://lcuwx2016.github.io/xtls/en/config/transports/sockopt.html و https://tip.golang.org/src/net/dial.go?s=26078:26132 (دسترسی 2026-12-26).
- **[INFERRED] حتی روی کرنل مدرن، روشن‌کردن `tcpMptcp` به‌تنهایی تجمیع نمی‌سازد:** باید (الف) سرور/VPS هم MPTCP v1 داشته باشد، (ب) path manager روی روتر endpoint هر WAN را بشناسد و limit زیرجریان صفر نباشد، و (ج) مسیریابی هر زیرجریان واقعاً از WAN خودش بیرون برود. بدون این سه، نتیجه یک اتصال MPTCP تک‌مسیره یا fallback به TCP است.
- **[UNKNOWN] رفتار دقیق نسخهٔ جاری Xray/sing-box در لحظهٔ استقرار HomeNet (به‌ویژه پیش‌فرض‌های listener بعد از ماجرای CVE-2026-98432) باید هنگام پین‌کردن نسخه دوباره از کد همان نسخه خوانده شود**؛ گزارش‌های ثانویه از خاموش‌شدن پیش‌فرض MPTCP در بعضی ریلیزهای تازه خبر می‌دهند. منبع نمونه: https://hiddify.com/core/bugfix/v5/ (دسترسی 2026-12-26).
- **[INFERRED] قاعدهٔ محصولی:** در HomeNet هرجا `tcpMptcp`/`tcp_multi_path` در کانفیگ تولیدی می‌آید، باید با probe کرنل (`IPPROTO_MPTCP` + نسخه) گیت شود؛ روی ۴٫۱۹ اصلاً نباید در کانفیگ نوشته شود تا کاربر/پشتیبانی گمراه نشود.

---

## ۵) دروازهٔ تجمیع روی VPS: حداقل‌ها، گزینه‌ها، ریسک، توصیه

### ۵٫۱ قیدهای سخت (از مرجع OMR، قابل تعمیم به هر دروازهٔ MPTCP)

- **[CONFIRMED] VPS باید KVM یا سرور اختصاصی باشد تا کرنل خودش را بوت کند؛ روی OpenVZ/LXC/Docker ‏MPTCP کار نمی‌کند مگر هاست کرنل وصله‌خورده داشته باشد.** منبع: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS (دسترسی 2026-12-26).
- **[CONFIRMED] حداقل RAM اعلامی OMR برای VPS ‏۱۰۲۴ MiB است و نصب نیازمند ری‌بوت بعد از تعویض کرنل است.** منبع: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS (دسترسی 2026-12-26).
- **[CONFIRMED] روی VPS باید هم‌زمان کرنل MPTCP، پروکسی (shadowsocks/Xray)، تونل UDP برای ترافیک غیر TCP و فایروال اجرا شود؛ یعنی VPS یک روتر کامل است، نه یک پروکسی سبک.** منبع: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS (دسترسی 2026-12-26).
- **[INFERRED] هر بایت تجمیع‌شده دوبار از VPS رد می‌شود (ورود از WANها + خروج به مقصد)؛ پس سقف واقعی تجمیع = min(مجموع WANها، پهنای باند VPS، توان CPU رمزنگاری/تونل) و هزینهٔ ترافیک VPS باید در مدل محصول دیده شود.**
- **[REPORTED] در تجربه‌های گزارش‌شدهٔ OMR، مسیر رمزنگاری/تونل عملاً تک‌رشته‌ای به‌ازای هر تونل است و فرکانس تک‌هسته گلوگاه می‌شود؛ برای همین ۲ vCPU به بالا پیشنهاد شده تا کار سیستم‌عامل/IRQ روی همان هستهٔ رمزنگاری نیفتد.** منبع ثانویه: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md (دسترسی 2026-12-26).

### ۵٫۲ جدول گزینه‌ها

| گزینه | CPU | RAM | دیسک/فلش | شبکه | مناسب برای | ریسک اصلی |
|---|---|---|---|---|---|---|
| الف) حداقل آزمایشگاهی | **[INFERRED]** ۱ vCPU | **[CONFIRMED]** ۱ GiB کف اعلامی OMR — https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS | **[INFERRED]** ۱۰ GiB | **[INFERRED]** ≥۱۲۰٪ مجموع WAN هدف | اثبات مفهومی `LAB_ONLY`، یک خانه، تجمیع ≤۱۰۰ Mb/s | **[INFERRED]** تک‌هسته زیر بار رمزنگاری خفه می‌شود؛ swap و OOM زیر موج اتصال |
| ب) توصیهٔ پیش‌فرض HomeNet | **[INFERRED]** ۲ vCPU با فرکانس تک‌هستهٔ بالا | **[INFERRED]** ۲–۴ GiB | **[INFERRED]** ۲۰ GiB | **[INFERRED]** پورت ۱ Gb/s با ترافیک ماهانهٔ کافی | یک خانوار، دو WAN ‏(5G+ثابت)، تجمیع چندصد Mb/s | **[INFERRED]** هزینهٔ ترافیک و تأخیر مسیر تا VPS؛ نقطهٔ شکست واحد |
| ج) سنگین/چندخانوار | **[INFERRED]** ۴+ vCPU | **[INFERRED]** ۴–۸ GiB | **[INFERRED]** ۴۰ GiB+ | **[INFERRED]** ۱–۲ Gb/s تضمینی | چند روتر/کاربر، تجمیع نزدیک گیگابیت | **[INFERRED]** هزینه، پیچیدگی بهره‌برداری، سطح حملهٔ بزرگ‌تر |
| د) کانتینری ارزان (OpenVZ/LXC) | — | — | — | — | **[CONFIRMED]** برای MPTCP نامناسب — https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS | **[CONFIRMED]** کرنل مهمان را نمی‌توان عوض کرد؛ MPTCP بالا نمی‌آید |

- **[UNKNOWN] اعداد دقیق CPU/RAM به‌ازای هر Mb/s برای پشتهٔ نهایی HomeNet (تونل userspace خودمان در برابر shadowsocks/Xray روی MPTCP) سنجیده نشده‌اند**؛ جدول بالا اندازه‌گذاری مهندسی بر پایهٔ کف اعلامی OMR و گزارش‌های ثانویه است و باید با بنچمارک آزمایشگاهی جایگزین شود.
- **[INFERRED] فلش روی خود D5H/X28 برای MPTCP موضوعیت ندارد** چون روی ۴٫۱۹ چیزی نصب نمی‌شود؛ اگر روزی کرنل مدرن بیاید، هزینهٔ فلش خود MPTCP کوچک است (حدود ۲۱۴ KiB فشرده روی ۶٫۶ طبق کامیت OpenWrt) و هزینهٔ اصلی مال `mptcpd`/iproute2 کامل و پروکسی است. منبع: https://github.com/openwrt/openwrt/commit/c8d5abd62b70137c70bf12e83b6d0708b980abb3 (دسترسی 2026-12-26).
- **[INFERRED] RAM روی دستگاه قید واقعی‌تر است:** روی X28 فقط ~۶۲۸ MiB برای لینوکس می‌ماند (سند قبلی `research/D5H_X28_FA.md`)؛ هر دیمن اضافه (path manager کاربرفضا، پروکسی، تونل) باید با همین سقف بودجه‌بندی شود.

### ۵٫۳ توصیهٔ بهره‌برداری VPS

1. **[INFERRED] کرنل VPS را LTS مدرن و به‌روز نگه دارید و MPTCP را فقط روی پورت/سرویس لازم روشن کنید؛** listener ‏MPTCP عمومی روی کرنل وصله‌نشده سطح حمله است (درس CVE-2026-98432 در §۳٫۳).
2. **[INFERRED] مرگ VPS نباید اینترنت خانه را بکشد:** روتر باید با health-check، خودکار به حالت بومی failover/load-balance برگردد و این برگشت در تست پذیرش HNET-02 باشد.
3. **[INFERRED] محل VPS را با اندازه‌گیری انتخاب کنید، نه نقشه:** RTT و loss از هر دو WAN تا VPS نامزد، قبل از فعال‌سازی، در UI نشان داده شود؛ VPS دور، تجمیع را به تأخیر و نوسان تبدیل می‌کند.
4. **[UNKNOWN] دسترسی پایدار و قانونی کاربر ایرانی به VPS خارجی مناسب (پرداخت، تحریم ارائه‌دهنده، مسدودشدن IP) در این سند سنجیده نشده** و تصمیم محصول جداگانه می‌خواهد؛ از نظر فنی فقط می‌گوییم بدون VPS، تجمیع تک‌جریان نیست.

---

## ۶) شرایط ایران: NAT/CGNAT، ‏5G NSA، فیلترینگ UDP، تغییر IP

### ۶٫۱ NAT و CGNAT

- **[CONFIRMED] طراحی MPTCP برای عبور از NAT است:** آدرس‌ها با Address ID ارجاع داده می‌شوند تا تغییر آدرس مبدأ توسط NAT اتصال را نشکند، و پیام ADD_ADDR برای وقتی است که یک طرف پشت NAT است و نمی‌توان به او اتصال ورودی ساخت. منبع: https://www.ietf.org/archive/id/draft-ietf-mptcp-rfc6824bis-10.pdf (دسترسی 2026-12-26).
- **[INFERRED] برای HomeNet جهت درست همیشه «روتر آغازگر» است:** هر زیرجریان را روتر از داخل CGNAT به‌سمت VPS باز می‌کند (MP_JOIN خروجی)؛ اعلام آدرس خصوصی/CGNAT روتر به VPS با ADD_ADDR بی‌فایده است چون VPS نمی‌تواند به آن آدرس برگردد.
- **[INFERRED] CGNAT به‌خودی‌خود مانع تجمیع نیست، ولی سه هزینه دارد:** (الف) پورت مبدأ هر زیرجریان را اپراتور انتخاب می‌کند و ممکن است زیر بار، نگاشت‌ها زود منقضی شوند؛ (ب) اگر هر دو WAN از یک اپراتور/یک خروجی CGNAT باشند، «دو مسیر» ممکن است در عمل یک گلوگاه مشترک داشته باشند؛ (ج) تشخیص اینکه زیرجریان‌ها واقعاً از مسیرهای مستقل می‌روند باید با اندازه‌گیری (RTT/loss جدا) ثابت شود، نه با شمردن اینترفیس‌ها.
- **[UNKNOWN] رفتار دقیق CGNAT اپراتورهای ایران (timeout نگاشت TCP/UDP، تخصیص پورت، اشتراک خروجی بین سیم‌کارت‌ها) برای این سند اندازه‌گیری نشده است** و نباید از تجربهٔ کشورهای دیگر تعمیم داده شود.

### ۶٫۲ ‏5G NSA و ناهمگونی مسیرها

- **[UNKNOWN] اینکه روی شبکهٔ مشخص کاربر، 5G به‌صورت NSA با لنگر LTE کار می‌کند و کیفیتش چقدر نوسان دارد، دادهٔ میدانی در این پژوهش نیست.**
- **[INFERRED] پیامد مهندسی ناهمگونی (یک WAN سریع/کم‌تأخیر، دیگری کند/پرنوسان) برای هر تجمیع — MPTCP یا userspace — یکسان است:** scheduler اگر کورکورانه پخش کند، بسته‌های مسیر کند دیر می‌رسند و reorder/head-of-line blocking کل جریان را کندتر از بهترین مسیر تنها می‌کند؛ پس سقف تأخیر مسیر (latency cutoff)، وزن‌دهی بر اساس RTT/loss زنده و حالت «فقط پشتیبان» برای لینک خیلی کند، جزء طراحی HNET-02 است نه بهینه‌سازی بعدی.
- **[INFERRED] روی NSA، قطع‌ووصل لایهٔ رادیویی و جابه‌جایی سلول، زیرجریان/تونل روی آن WAN را موقتاً می‌کشد؛ طراحی باید مرگ موقت یک مسیر وسط جریان را حالت عادی بداند (reinjection/ارسال مجدد روی مسیر سالم) و آن را در تست آزمایشگاهی با قطع مصنوعی لینک ثابت کند.**

### ۶٫۳ فیلترینگ UDP و آپشن TCP

- **[STRONGLY_SUPPORTED] در ایران فیلترینگ و اختلال UDP (از جمله QUIC و VPNهای UDP) به‌صورت اندازه‌گیری‌شده گزارش شده است**؛ مطالعهٔ IRBlock اختلال ترافیک مبتنی بر UDP را در مقیاس بزرگ ثبت کرده و گزارش‌های دورهٔ اختلال ژوئن ۲۰۲۵ از مسدودسازی گستردهٔ UDP خبر می‌دهند. منابع: https://pulse.internetsociety.org/en/blog/2025/12/now-theres-a-way-to-measure-quic-targeting-by-middleboxes/ و https://arxiv.org/html/2507.14183v1 (دسترسی 2026-12-26).
- **[INFERRED] نتیجه برای HNET-02 دو لبه دارد:** تونل تجمیع UDPمحور (glorytun-UDP/MLVPN) ممکن است روی بعضی مسیرها/زمان‌ها خفه شود و به fallback ‏TCP نیاز دارد؛ و برعکس، MPTCP چون روی TCP سوار است از فیلتر UDP رد می‌شود ولی به سلامت آپشن TCP ‏(Kind 30) وابسته است.
- **[CONFIRMED] حذف آپشن MPTCP توسط middlebox در اینترنت پدیدهٔ شناخته‌شده‌ای است و نتیجه‌اش fallback بی‌صدا به TCP تک‌مسیره است، نه قطع اتصال.** منبع: https://www.ietf.org/archive/id/draft-ietf-mptcp-rfc6824bis-10.pdf (دسترسی 2026-12-26).
- **[UNKNOWN] اینکه middleboxهای مسیر ایران→VPS آپشن MPTCP ‏(MP_CAPABLE/MP_JOIN) را حذف یا دستکاری می‌کنند یا نه، هیچ اندازه‌گیری عمومی پیدا نشد.** **[INFERRED] این مهم‌ترین مجهول میدانی مسیر MPTCP v1 آینده است و فقط با تست کنترل‌شده از داخل شبکهٔ واقعی (خارج از دامنهٔ `LAB_ONLY` این سند) جواب می‌گیرد؛ تا آن روز، وعدهٔ تجمیع MPTCP برای کاربر ایرانی نباید قطعی بیان شود.**
- **[INFERRED] طراحی مقاوم:** هر دو ترانسپورت (UDP چندمسیره و TCP) را به‌عنوان گزینهٔ قابل‌تعویض خودکار نگه دارید و انتخاب را بر اساس اندازه‌گیری زندهٔ هر WAN انجام دهید، نه تنظیم ثابت کارخانه.

### ۶٫۴ تغییر IP وسط جریان

- **[CONFIRMED] در MPTCP مرگ یک زیرجریان یا تغییر آدرس یک مسیر، اتصال منطقی را نمی‌کشد؛ داده روی زیرجریان‌های باقی‌مانده reinject می‌شود و آدرس‌ها با REMOVE_ADDR/ADD_ADDR مدیریت می‌شوند.** منبع: https://www.ietf.org/archive/id/draft-ietf-mptcp-rfc6824bis-10.pdf (دسترسی 2026-12-26).
- **[INFERRED] در طراحی userspace روی ۴٫۱۹ هم همین قرارداد باید ساخته شود:** هویت جریان به تونل/VPS گره بخورد، نه به IP ‏WAN؛ تغییر IP سیم‌کارت فقط یک مسیر تونل را عوض کند و session کاربر (که IP خروجی VPS را می‌بیند) زنده بماند.
- **[INFERRED] بدون VPS، تغییر IP ‏WAN یعنی مرگ sessionهای روی آن WAN** (مقصد، مبدأ تازه را نمی‌شناسد)؛ این تفاوت باید در متن فارسی UI صادقانه گفته شود: «بدون سرور تجمیع، هنگام قطع یک خط، دانلود/تماس روی آن خط قطع می‌شود.»
- **[UNKNOWN] فرکانس واقعی تغییر IP روی اپراتورهای ایران (چرخش CGNAT، ری‌استارت مودم، جابه‌جایی سلول) سنجیده نشده است**؛ طراحی نباید به عدد حدسی تکیه کند و باید هر دو حالت (تغییر نادر/مکرر) را تحمل کند.

---

## ۷) نقشهٔ تصمیم HNET-02

| مسیر | روی ۴٫۱۹ امروز | پیش‌نیاز | حکم |
|---|---|---|---|
| الف) MPTCP v0 با پچ فورک | **[INFERRED]** فقط با بازسازی کرنل فروشنده | سورس کرنل + پورت پچ + ریکاوری اثبات‌شده | **[INFERRED] رد برای محصول** (§۳٫۳) |
| ب) MPTCP v1 ‏mainline | **[CONFIRMED]** ناموجود (`EINVAL`) — https://docs.kernel.org/networking/mptcp.html | کرنل ≥۶٫۱ روی روتر و VPS + path manager + پروکسی | **[INFERRED] مسیر آینده، مشروط به کرنل مدرن روی دستگاه** |
| ج) `tcpMptcp` در Xray/sing-box روی ۴٫۱۹ | **[CONFIRMED]** fallback بی‌صدا به TCP — https://tip.golang.org/src/net/dial.go?s=26078:26132 | — | **[INFERRED] در کانفیگ ۴٫۱۹ نوشته نشود؛ گیت probe** |
| د) تونل چندمسیرهٔ userspace + VPS | **[INFERRED]** شدنی بدون تغییر کرنل | طراحی/ارزیابی تونل، VPS ‏KVM، fallback ‏TCP برای فیلتر UDP | **[INFERRED] مسیر اصلی HNET-02 روی سخت‌افزار فعلی** |
| ه) بدون VPS (فقط failover/balance) | **[INFERRED]** شدنی و پایهٔ همیشه‌روشن | لایهٔ بومی multi-WAN | **[INFERRED] پیش‌فرض محصول؛ تجمیع تک‌جریان وعده داده نشود** |

### تست‌های پذیرش پیشنهادی (آزمایشگاهی، `LAB_ONLY`)

1. **[INFERRED] تست صداقت پرچم:** روی کرنل ۴٫۱۹، فعال‌کردن `tcpMptcp` نباید در UI وضعیت «تجمیع فعال» بسازد؛ probe باید `EINVAL`/fallback را گزارش کند.
2. **[INFERRED] تست تک‌جریان:** یک دانلود تکی از مجموع دو لینک مصنوعی منهای سربار اندازه‌گیری‌شده استفاده کند؛ عدد واقعی با سربار در سند ثبت شود، نه ادعای نظری.
3. **[INFERRED] تست مرگ مسیر:** کشتن یک WAN وسط دانلود، session را نکشد و زمان بازیابی اندازه‌گیری شود.
4. **[INFERRED] تست ناهمگونی:** با تأخیر مصنوعی نامتقارن (مثلاً ۲۰ms در برابر ۲۰۰ms) تجمیع از بهترین مسیر تنها کندتر نشود؛ وگرنه latency cutoff اصلاح شود.
5. **[INFERRED] تست مرگ VPS:** قطع دروازه، روتر را خودکار به حالت بومی برگرداند و اینترنت خانه قطع نشود.
6. **[INFERRED] تست فیلتر UDP:** با مسدودسازی مصنوعی UDP، تونل به ترانسپورت TCP برگردد و کاربر وضعیت واقعی را در UI ببیند.

---

## ۸) محدودیت‌های این پژوهش

- **[UNKNOWN] هیچ اندازه‌گیری روی D5H/X28، شبکهٔ اپراتور ایران، یا VPS واقعی انجام نشده است** (`LAB_ONLY`)؛ همهٔ اعداد عملکردی یا از مرجع‌اند یا `INFERRED` و باید با بنچمارک جایگزین شوند.
- **[UNKNOWN] مشخصات دقیق D5H-EA62 ‏(RAM/فلش/کرنل) هنوز سند عمومی ندارد** (سند قبلی `research/D5H_X28_FA.md`)؛ هر نتیجه‌ای که به بودجهٔ حافظه تکیه دارد برای D5H مشروط است.
- **[REPORTED] بخشی از شواهد ۲۰۲۶ (ریلیزهای OMR، CVE-2026-98432، پیش‌فرض‌های Go) از منابع ثانویه/صفحهٔ رسمی پروژه‌هاست و ممکن است تا زمان استقرار عوض شود**؛ هنگام پین‌کردن نسخهٔ هر جزء، کد همان نسخه مرجع نهایی است.
- **[INFERRED] این سند دربارهٔ قانونی/تجاری بودن VPS خارجی برای کاربر ایرانی حکم نمی‌دهد**؛ فقط قید فنی «بدون نقطهٔ بازترکیب، تجمیع تک‌جریان نیست» را ثابت می‌کند.

---

## ۹) منابع (همه با دسترسی 2026-12-26)

### اولیه و رسمی
- مستندات کرنل لینوکس، MPTCP: https://docs.kernel.org/networking/mptcp.html
- پرسش‌های متداول MPTCP upstream: https://www.mptcp.dev/faq.html
- راهنمای پیاده‌سازی برای توسعه‌دهندگان: https://www.mptcp.dev/implementation.html
- فهرست برنامه‌های پشتیبان MPTCP: https://www.mptcp.dev/apps.html
- ریلیز v0.96 فورک out-of-tree: https://multipath-tcp.org/pmwiki.php/Main/Release96.html
- مخزن آرشیوشدهٔ فورک: https://github.com/multipath-tcp/mptcp
- پیش‌نویس RFC 8684 ‏(rfc6824bis-10): https://www.ietf.org/archive/id/draft-ietf-mptcp-rfc6824bis-10.pdf
- کد Go، ‏`src/net/dial.go`: https://tip.golang.org/src/net/dial.go?s=26078:26132
- PR افزودن MPTCP به Xray-core ‏(#2520، مرج `c00e56c`): https://github.com/XTLS/Xray-core/pull/2520
- مستندات Sockopt ‏Xray: https://lcuwx2016.github.io/xtls/en/config/transports/sockopt.html
- مستندات sing-box، فیلدهای listen: https://sing-box.sagernet.org/configuration/shared/listen/
- کد sing-box v1.9.3، ‏`common/dialer/default.go`: https://github.com/sagernet/sing-box/blob/v1.9.3/common/dialer/default.go
- کامیت OpenWrt فعال‌سازی MPTCP ‏(`c8d5abd62b70137c70bf12e83b6d0708b980abb3`): https://github.com/openwrt/openwrt/commit/c8d5abd62b70137c70bf12e83b6d0708b980abb3
- ویکی OpenMPTCProuter، نصب VPS: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS
- سایت OpenMPTCProuter: https://www.openmptcprouter.com
- پایان عمر کرنل ۴٫۱۹ ‏(LWN): https://lwn.net/Articles/1000874/

### ثانویه و گزارشی
- بحث OMR دربارهٔ legacy شدن کرنل ۵٫۴: https://github.com/Ysurac/openmptcprouter/issues/2961
- آموزش ساخت OpenWrt با MPTCP و محدودیت پچ‌ها: https://forum.openwrt.org/t/tutorial-build-openwrt-with-multipath-tcp/84325
- اندازه‌گذاری VPS و تک‌رشته‌ای بودن تونل (ثانویه): https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md
- اندازه‌گیری فیلترینگ QUIC/UDP در ایران (IRBlock): https://pulse.internetsociety.org/en/blog/2025/12/now-theres-a-way-to-measure-quic-targeting-by-middleboxes/
- تحلیل اختلال اینترنت ایران ۲۰۲۵: https://arxiv.org/html/2507.14183v1
- گزارش ثانویهٔ CVE-2026-98432 و listener ‏MPTCP: https://www.privacysafe.me/docs/security-patches/man/psf-linux-kernel-ireq-opt-check.html
- گزارش ثانویهٔ پیش‌فرض MPTCP در Go/sing-box: https://hiddify.com/core/bugfix/v5/

### اسناد داخلی قبلی (هم‌پوشانی در §۱)
- `research2/MULTIWAN_DEEP_FA.md`، `research4/MULTIWAN_LAYER_FA.md`، `research2/SINGBOX_XRAY_FA.md`، `research/D5H_X28_FA.md`
