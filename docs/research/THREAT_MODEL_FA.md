# مدل تهدید HomeNet OS — فریمور و پنل مدیریت

> **وضعیت:** `LAB_ONLY` — این سند فقط برای طراحی و آزمون آزمایشگاهی است و مجوز تماس با سخت‌افزار واقعی، فلش‌کردن، یا انتشار محصول نیست.
> **دامنهٔ سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28 هدف‌اند؛ هر دستگاه دیگر (از جمله ZLT X300 که در این سند فقط مثال مرجع است) هدف نیست.
> **تاریخ دسترسی به همهٔ منابع:** 2026-12-26
> **قاعدهٔ شواهد:** هر ادعای فنی با یکی از برچسب‌های `CONFIRMED` / `STRONGLY_SUPPORTED` / `REPORTED` / `INFERRED` / `UNKNOWN` و URL دقیق منبع و تاریخ دسترسی آمده است. توصیهٔ طراحی برای HomeNet OS ذاتاً `INFERRED` است، حتی اگر مبنای آن استاندارد معتبر باشد، چون روی این دو دستگاه در آزمایشگاه اثبات نشده است.

## ۱. تعریف برچسب‌ها

| برچسب | معنا در این سند |
|---|---|
| `CONFIRMED` | منبع اولیه/رسمی همان ادعا را صریح می‌گوید. |
| `STRONGLY_SUPPORTED` | چند منبع معتبر یا یک استاندارد/راهنمای رسمی از آن پشتیبانی می‌کند، ولی روی D5H/X28 اندازه‌گیری نشده است. |
| `REPORTED` | یک منبع ثانویه/فروشگاهی/خبری گزارش کرده و راستی‌آزمایی مستقل نشده است. |
| `INFERRED` | نتیجه‌گیری یا توصیهٔ این سند بر پایهٔ منابع؛ باید در آزمایشگاه آزموده شود. |
| `UNKNOWN` | برای D5H/X28 یا HomeNet OS دادهٔ قابل اتکا در منابع بررسی‌شده پیدا نشد؛ نباید حدس زده شود. |

## ۲. روش

- `CONFIRMED` — مدل‌سازی تهدید تحلیل ساخت‌یافته‌ای است که تهدیدهای امنیتی را در مرحلهٔ طراحی و پیش از نوشتن کد شناسایی می‌کند. منبع: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)
- `CONFIRMED` — STRIDE تهدیدها را در شش دستهٔ Spoofing، Tampering، Repudiation، Information Disclosure، Denial of Service و Elevation of Privilege طبقه‌بندی می‌کند. منبع: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)
- `INFERRED` — در این سند STRIDE روی هر سطح حمله اعمال می‌شود و در کنار آن OWASP IoT Top 10 و ETSI EN 303 645 برای کامل‌کردن چک‌لیست دستگاه مصرفی به کار می‌روند؛ ترکیب این سه چارچوب برای HomeNet OS انتخاب طراحی این سند است، نه ادعای یک استاندارد واحد. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `CONFIRMED` — OWASP IoT Top 10 2018 شامل رمزهای ضعیف/هاردکد، سرویس‌های شبکهٔ ناامن، رابط‌های اکوسیستم ناامن، نبود مکانیزم به‌روزرسانی امن، مؤلفه‌های قدیمی، حفاظت ناکافی از حریم خصوصی، انتقال/ذخیرهٔ ناامن، نبود مدیریت دستگاه، تنظیمات پیش‌فرض ناامن و نبود سخت‌سازی فیزیکی است. منبع: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — ETSI EN 303 645 در بند ۵ سیزده گروه الزام دارد: از «نبود رمز پیش‌فرض همگانی» (5.1) تا «اعتبارسنجی دادهٔ ورودی» (5.13). منبع: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)

## ۳. سیستم مورد مدل‌سازی و فرض‌ها

### ۳.۱ سخت‌افزار هدف

- `REPORTED` — برای GreenPacket D5H-EA62 یک فروشنده چیپست MediaTek MTK T750، Wi-Fi 6، LTE Cat 19 و سرعت اعلامی 5G تا 4.6 Gbps را گزارش کرده است. منبع: https://5gstore.pk/product/greenpacket-d5h-ea62-4g-5g-indoor-sim-router/ (دسترسی: 2026-12-26)
- `REPORTED` — فروشندهٔ دیگری برای D5H-EA62 پورت‌های 1×WAN و 3×Gigabit LAN و 1×RJ11 و WPA3 و TR-069/SNMP را گزارش کرده است. منبع: https://techcore.pk/products/greenpacket-d5h-ea62-5g-router-rugged-outdoor-wi-fi-6 (دسترسی: 2026-12-26)
- `UNKNOWN` — مشخصات دقیق واریانت D5H-EA62 موردنظر پروژه (چیپست قطعی، حافظه، پارتیشن‌بندی، بوت‌لودر، وجود Secure Boot، کلیدهای کارخانه، رابط دیباگ) از منابع فروشگاهی متناقض قابل اثبات نیست و باید فقط با سند رسمی/بررسی آزمایشگاهی مجاز تعیین شود. مبنای احتیاط: https://5gstore.pk/product/greenpacket-d5h-ea62-4g-5g-indoor-sim-router/ (دسترسی: 2026-12-26)
- `REPORTED` — برای ZLT X28 چیپست MediaTek T750 و Wi-Fi MT7915+MT7975 و حافظهٔ 8Gb ROM و 8Gb RAM و درگاه 1×GE W/LAN و 3×GE LAN گزارش شده است. منبع: https://9to5shop.com/products/zlt-x28-5g-cpe-wifi-6-ax1800-sim-card-wireless-router-gigabit (دسترسی: 2026-12-26)
- `REPORTED` — دفترچهٔ بازنشرشدهٔ ZLT X28 درگاه 2.5Gbps WAN/LAN، سه درگاه GE LAN، RJ11، اسلات SIM، eSIM داخلی و USB Type-C را فهرست می‌کند. منبع: https://manuals.plus/ae/1005007935030454 (دسترسی: 2026-12-26)
- `UNKNOWN` — وضعیت Secure Boot، قفل دیباگ، کلید امضای کارخانه و امکان بازیابی امن در X28 از منابع بالا اثبات نمی‌شود. مبنا: https://manuals.plus/ae/1005007935030454 (دسترسی: 2026-12-26)
- `INFERRED` — تا وقتی موارد `UNKNOWN` بالا بسته نشده‌اند، هیچ کنترل امنیتی وابسته به سخت‌افزار (Secure Boot، anti-rollback سخت‌افزاری، ذخیرهٔ کلید در عنصر امن) نباید «موجود» فرض شود؛ طراحی باید حالت نبود آن‌ها را هم تحمل کند. مبنا: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)

### ۳.۲ اجزای نرم‌افزاری فرض‌شده

- `INFERRED` — اجزای مدل‌شده عبارت‌اند از: هستهٔ گیت‌وی (مسیریابی/NAT/فایروال/DNS/QoS/چند WAN)، عامل کنترل مودم سلولی، پنل وب فارسی/انگلیسی، API پنل، سرویس اشتراک/لایسنس، واردکنندهٔ اشتراک VPN، به‌روزرسانی فریمور، لاگ/تله‌متری، و زنجیرهٔ ساخت/انتشار. این فهرست فرض طراحی این سند است و باید با معماری واقعی تطبیق داده شود. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `UNKNOWN` — اینکه در پیاده‌سازی فعلی HomeNet OS کدام‌یک از این اجزا واقعاً وجود دارند، با چه امتیاز (privilege) اجرا می‌شوند و چه پورت‌هایی باز می‌کنند، در این پژوهش بررسی نشده و نباید از این سند نتیجه گرفته شود. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)

### ۳.۳ مرزهای اعتماد

- `INFERRED` — مرزهای اعتماد حداقلی: (الف) اینترنت/WAN ↔ گیت‌وی، (ب) شبکهٔ سلولی/اپراتور ↔ مودم، (ج) LAN/Wi-Fi ↔ پنل و سرویس‌های محلی، (د) مرورگر کاربر ↔ پنل، (هـ) دستگاه ↔ سرور اشتراک/به‌روزرسانی، (و) مخزن کد/CI ↔ ایمیج فریمور، (ز) دسترسی فیزیکی ↔ دستگاه. مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — سرویس شبکهٔ غیرضروری، به‌ویژه اگر رو به اینترنت باشد، می‌تواند محرمانگی/یکپارچگی/دسترس‌پذیری را نقض یا کنترل از راه دور غیرمجاز ممکن کند. منبع: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — قاعدهٔ پیش‌فرض: هیچ سرویس مدیریتی روی WAN یا سلولی شنود نکند، مگر با تصمیم صریح، احراز هویت قوی و آزمون اختصاصی. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)

## ۴. دارایی‌ها (Assets)

| # | دارایی | چرا مهم است | برچسب و منبع |
|---|---|---|---|
| A1 | اعتبارنامهٔ مدیر پنل و نشست‌ها | تصرف پنل یعنی کنترل شبکه | `STRONGLY_SUPPORTED` — رمز ضعیف/هاردکد در OWASP I1 آمده است: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| A2 | کلید خصوصی امضای فریمور و کلید عمومی روی دستگاه | جعل ایمیج یعنی تصرف پایدار | `STRONGLY_SUPPORTED` — نبود اعتبارسنجی فریمور در OWASP I4 آمده است: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| A3 | پیکربندی شبکه (WAN/LAN/DNS/VPN/فایروال/QoS) | تغییر آن ترافیک را منحرف یا قطع می‌کند | `INFERRED` — مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26) |
| A4 | کلیدهای VPN و دادهٔ اشتراک VPN | افشا یعنی جعل هویت در تونل/سرقت اشتراک | `STRONGLY_SUPPORTED` — در WireGuard کلید خصوصی هرگز نباید دستگاه را ترک کند: https://meshtransit.net/blog/how-wireguard-works (دسترسی: 2026-12-26) |
| A5 | توکن/لایسنس اشتراک HomeNet OS و وضعیت پرداخت/حق استفاده | جعل یا دورزدن یعنی استفادهٔ غیرمجاز و اختلاف مالی | `INFERRED` — مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| A6 | هویت سلولی: SIM/eSIM، IMSI/SUPI، IMEI، APN | ردیابی، جعل اشتراک، قطع سرویس | `STRONGLY_SUPPORTED` — در 5G شناسهٔ دائمی SUPI نباید آشکار روی هوا برود و SUCI جای آن را می‌گیرد: https://www.5g6gacademy.com/learn/fake-base-station-5g (دسترسی: 2026-12-26) |
| A7 | رمز Wi-Fi و کلیدهای WPA | ورود به LAN و حمله به پنل از داخل | `CONFIRMED` — CISA تغییر رمز Wi-Fi و استفاده از WPA3 Personal یا WPA2 AES را توصیه می‌کند: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26) |
| A8 | دادهٔ کاربران LAN: DNS query، مقصدها، حجم مصرف، لاگ‌ها | حریم خصوصی و پروفایل‌سازی | `CONFIRMED` — حفاظت ناکافی از حریم خصوصی OWASP I6 است: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| A9 | دسترس‌پذیری اینترنت خانه/سازمان | قطع یا کندی، اختلال در کار و ایمنی | `INFERRED` — مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26) |
| A10 | یکپارچگی زنجیرهٔ ساخت (کد، وابستگی‌ها، CI، ایمیج) | آلودگی ساخت به همهٔ دستگاه‌ها می‌رسد | `STRONGLY_SUPPORTED` — SBOM می‌گوید چه مؤلفه‌هایی داخل اثر است و provenance می‌گوید چگونه ساخته شده است: https://fmtechub.com/articles/sbom-slsa-software-supply-chain (دسترسی: 2026-12-26) |
| A11 | اعتبارنامهٔ مدیریت از راه دور اپراتور (TR-069/ACS و مانند آن) | کانال مدیریت اپراتور می‌تواند پیکربندی/فریمور بفرستد | `REPORTED` — ACS در TR-069 می‌تواند فریمور و پیکربندی را بدون دخالت کاربر بفرستد: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26) |
| A12 | زمان سیستم (NTP) | زمان غلط، اعتبارسنجی گواهی/توکن/لایسنس را خراب می‌کند | `INFERRED` — مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |

## ۵. بازیگران تهدید (Actors)

| # | بازیگر | توان فرضی | برچسب و منبع |
|---|---|---|---|
| T1 | اسکنر/بات‌نت اینترنتی | اسکن انبوه پورت و رمز پیش‌فرض | `STRONGLY_SUPPORTED` — رمزهای هاردکد/قابل حدس OWASP I1 است: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| T2 | مهاجم LAN/Wi-Fi (مهمان، دستگاه آلودهٔ خانه، همسایه) | دسترسی محلی به پنل و سرویس‌ها | `INFERRED` — مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26) |
| T3 | وب‌سایت مخرب در مرورگر کاربر | CSRF و DNS rebinding علیه پنل محلی | `STRONGLY_SUPPORTED` — DNS rebinding مرورگر بازدیدکننده را راه ورود به شبکهٔ خودش می‌کند: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26) |
| T4 | مهاجم رادیویی نزدیک (Wi-Fi/سلولی) | Evil Twin، downgrade، ایستگاه پایهٔ جعلی | `STRONGLY_SUPPORTED` — Dragonblood شامل downgrade در حالت transition و نشت کانال جانبی SAE بود: https://wardrive.net/guides/wifi-vulnerabilities-history/ (دسترسی: 2026-12-26) |
| T5 | اپراتور/ACS مخرب یا به‌خطرافتاده، یا جاعل ACS | ارسال پیکربندی/فریمور از کانال مدیریت | `REPORTED` — CWMP بدون TLS/احراز هویت به MITM یا ACS جعلی اجازهٔ جعل اپراتور می‌دهد: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26) |
| T6 | کاربر مجاز بدخواه/کم‌امتیاز (اشتراک، مهمان، فرزند، کارمند) | دورزدن سهمیه/فیلتر، ارتقای امتیاز در پنل | `INFERRED` — مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26) |
| T7 | مهاجم زنجیرهٔ تأمین (وابستگی، CI، حساب توسعه‌دهنده، سرور به‌روزرسانی) | ایمیج آلودهٔ امضاشده یا وابستگی مخرب | `STRONGLY_SUPPORTED` — در CVE-2024-54143 تزریق فرمان در Imagebuilder می‌توانست ایمیج مخرب امضاشده با کلید مشروع بسازد: https://www.csa.gov.sg/alerts-and-advisories/alerts/al-2024-144/ (دسترسی: 2026-12-26) |
| T8 | مهاجم فیزیکی (دسترسی کوتاه به دستگاه/برچسب/پورت‌ها) | ریست کارخانه، خواندن برچسب، دیباگ، تعویض SIM | `CONFIRMED` — نبود سخت‌سازی فیزیکی OWASP I10 است: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| T9 | ارائه‌دهندهٔ اشتراک VPN مخرب/به‌خطرافتاده | پیکربندی/سرور مخرب، لاگ‌برداری، SSRF از لینک اشتراک | `INFERRED` — مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| T10 | خودیِ پروژه (توسعه‌دهنده/نگهدارندهٔ به‌خطرافتاده) | PR/انتشار مخرب، نشت کلید امضا | `INFERRED` — مبنا: https://softwsp.com/guides/slsa-supply-chain-levels/ (دسترسی: 2026-12-26) |


## ۶. سطوح حمله و تهدیدها

> در هر زیربخش: تهدید ← اثر ← کنترل پیشنهادی. کنترل‌ها `INFERRED`‌اند مگر خلافش گفته شود و باید در آزمایشگاه با آزمون منفی (تلاش حملهٔ کنترل‌شده روی نمونهٔ آزمایشگاهی/شبیه‌ساز) اثبات شوند، نه روی شبکهٔ واقعی.

### ۶.۱ WAN / اینترنت

- `STRONGLY_SUPPORTED` — تهدید: شنود سرویس مدیریتی روی WAN (پنل، SSH، Telnet، SNMP، TR-069) و بهره‌برداری انبوه؛ OWASP I2 سرویس غیرضروری رو به اینترنت را خطر اصلی می‌داند. منبع: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `CONFIRMED` — کنترل مبنا: CISA غیرفعال‌کردن مدیریت از راه دور، WPS و UPnP را توصیه می‌کند. منبع: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `INFERRED` — کنترل HomeNet OS: فایروال پیش‌فرضِ deny برای ورودی WAN (IPv4 و IPv6 هر دو)، نبود port-forward پیش‌فرض، و تست خودکار «از WAN هیچ پورت مدیریتی باز نیست» در CI/آزمایشگاه. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: IPv6 بدون NAT سطح حملهٔ تازه‌ای به LAN می‌دهد؛ فرض «پشت NAT امنیم» برای IPv6 باطل است و باید فایروال stateful پیش‌فرض برای IPv6 هم اعمال شود. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: UPnP/PCP/NAT-PMP به دستگاه آلودهٔ LAN اجازه می‌دهد خودش پورت WAN باز کند؛ پیش‌فرض باید خاموش باشد و فعال‌سازی نیازمند هشدار و ثبت در لاگ باشد. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: سیل SYN/UDP، اسکن و بهره‌برداری از پشتهٔ شبکه باعث DoS یا مصرف سهمیهٔ سلولی می‌شود؛ کنترل: rate-limit، سقف اتصال هم‌زمان، و اولویت‌دادن به ترافیک مدیریتی محلی. مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: جعل DNS/DHCP در WAN یا پاسخ DNS آلوده، پنل/به‌روزرسانی/اشتراک را به سرور جعلی می‌برد؛ کنترل: DNS over TLS/HTTPS اختیاری با اعتبارسنجی گواهی، و هرگز اعتماد به DNS برای احراز هویت سرور به‌روزرسانی/اشتراک (فقط TLS با pinning یا CA معتبر). مبنا: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- `UNKNOWN` — اینکه WAN سیمی D5H/X28 در واریانت هدف دقیقاً چه نرخ/قابلیتی دارد و آیا پورت WAN/LAN مشترک است، برای طراحی فایروال باید در آزمایشگاه مشخص شود. مبنا: https://manuals.plus/ae/1005007935030454 (دسترسی: 2026-12-26)

### ۶.۲ LAN و Wi-Fi

- `CONFIRMED` — CISA تغییر نام کاربری/رمز روتر، تغییر SSID پیش‌فرض، رمز Wi-Fi قوی و WPA3 Personal یا WPA2 AES را حداقل لازم می‌داند. منبع: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — تهدید: KRACK با بازپخش پیام handshake کلید را دوباره نصب و شمارنده‌ها را صفر می‌کرد؛ وصلهٔ کلاینت/روتر راه‌حل بود. منبع: https://wardrive.net/guides/wifi-vulnerabilities-history/ (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — تهدید: Dragonblood در پیاده‌سازی‌های اولیهٔ WPA3 شامل نشت کانال جانبی SAE و downgrade در حالت transition بود. منبع: https://wardrive.net/guides/wifi-vulnerabilities-history/ (دسترسی: 2026-12-26)
- `INFERRED` — کنترل: WPA3-SAE پیش‌فرض، حالت transition فقط با هشدار صریح، WPS-PIN خاموش، رمز Wi-Fi جدا از رمز مدیر، و SSID بدون نام مدل/خانواده. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: دستگاه آلودهٔ LAN (دوربین/تلویزیون/مهمان) به پنل حمله، ARP/DHCP spoofing و اسکن داخلی می‌کند؛ کنترل: شبکهٔ مهمان/IoT جدا با client isolation، ممنوعیت دسترسی مهمان به پنل، و DHCP snooping/ARP inspection در حد توان سخت‌افزار. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: Evil Twin و deauth کاربر را به AP جعلی و صفحهٔ جعلی پنل می‌کشاند؛ کنترل: PMF (802.11w) در حد پشتیبانی، HTTPS پنل با هشدار گواهی قابل فهم، و آموزش کاربر که رمز مدیر را فقط در نشانی شناخته‌شده وارد کند. مبنا: https://wardrive.net/guides/wifi-vulnerabilities-history/ (دسترسی: 2026-12-26)
- `UNKNOWN` — پشتیبانی واقعی درایور Wi-Fi D5H/X28 از WPA3-SAE، PMF و حالت‌های transition در منابع فروشگاهی اثبات نشده است. مبنا: https://9to5shop.com/products/zlt-x28-5g-cpe-wifi-6-ax1800-sim-card-wireless-router-gigabit (دسترسی: 2026-12-26)

### ۶.۳ سلولی (مودم، SIM/eSIM، اپراتور)

- `STRONGLY_SUPPORTED` — در LTE شناسهٔ IMSI پیش از فعال‌شدن امنیت NAS در Attach Request فرستاده می‌شود، ولی در 5G SA به‌جای SUPI آشکار، SUCI رمز‌شده فرستاده می‌شود. منبع: https://www.5g6gacademy.com/learn/fake-base-station-5g (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — SUCI فقط وقتی کار می‌کند که اپراتور کلید عمومی شبکهٔ خانگی را روی USIM provision کرده باشد؛ با null scheme بخش MSIN خوانا می‌ماند. منبع: https://www.5g6gacademy.com/learn/fake-base-station-5g (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — SUCI در NSA با هستهٔ 4G یا با downgrade به نسل قدیمی‌تر کمکی نمی‌کند. منبع: https://safeguard.sh/resources/blog/imsi-catchers-explained-how-cell-site-simulators-work-what-5g-changes-and-how-detection-works (دسترسی: 2026-12-26)
- `INFERRED` — کنترل: نمایش شفاف حالت واقعی اتصال (SA/NSA/LTE/نسل پایین‌تر) در پنل، هشدار downgrade غیرعادی، و گزینهٔ قفل باند/نسل فقط با هشدار قطع سرویس؛ هرگز ادعای «ضد IMSI-catcher» بدون اثبات آزمایشگاهی. مبنا: https://safeguard.sh/resources/blog/imsi-catchers-explained-how-cell-site-simulators-work-what-5g-changes-and-how-detection-works (دسترسی: 2026-12-26)
- `REPORTED` — مثال مرجع (نه هدف): در ZLT X300/X300A تزریق فرمان در کلاینت TR-069/CWMP از مسیر ایستگاه پایهٔ LTE جعلی و جعل ACS گزارش شده است؛ این یافته به X28 قابل تعمیم نیست و فقط نشان می‌دهد کانال مدیریت سلولی مرز اعتماد است. منبع: https://cyberitsec.org/vulnerabilities/tozed-zlt-x300-5g-router-tr069-command-injection (دسترسی: 2026-12-26)
- `INFERRED` — کنترل: هر ورودی از مودم/اپراتور (نام شبکه، پیامک، پارامتر ACS، پاسخ AT/QMI/MBIM) دادهٔ نامعتبر فرض شود: اعتبارسنجی سخت‌گیرانه، هرگز اجرای shell با رشتهٔ ورودی، و اجرای عامل مودم با کمترین امتیاز. مبنا: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: پیامک/USSD جعلی یا لینک در پیامک کاربر/پنل را فریب می‌دهد؛ کنترل: نمایش پیامک فقط به‌صورت متن خنثی (بدون HTML/لینک فعال)، و ممنوعیت اجرای خودکار دستور از پیامک. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: سرقت/تعویض SIM، قفل PIN ضعیف و سوءاستفاده از سهمیه؛ کنترل: پشتیبانی PIN سیم‌کارت بدون ذخیرهٔ آشکار، هشدار تعویض SIM/IMEI، و سقف مصرف با قطع امن. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `UNKNOWN` — رابط دقیق کنترل مودم در D5H/X28 (AT/QMI/MBIM/مالکیتی)، امتیاز اجرای آن و وجود TR-069 فعال در واریانت هدف مشخص نیست. مبنا: https://techcore.pk/products/greenpacket-d5h-ea62-5g-router-rugged-outdoor-wi-fi-6 (دسترسی: 2026-12-26)

### ۶.۴ پنل مدیریت و API

- `STRONGLY_SUPPORTED` — کنترل دسترسی شکسته رتبهٔ اول OWASP Top 10 است و مجوز باید سمت سرور برای هر درخواست بررسی شود. منبع: https://www.calibertek.com/articles/broken-access-control-csrf-and-session-management (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — CSRF مرورگر قربانی را وادار می‌کند درخواست تغییردهندهٔ وضعیت را با کوکی‌های خودش بفرستد؛ دفاع‌ها توکن CSRF، SameSite و بررسی Origin/Sec-Fetch-Site‌اند و GET نباید وضعیت را تغییر دهد. منبع: https://www.calibertek.com/articles/broken-access-control-csrf-and-session-management (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — در XSS اسکریپت مهاجم با نشست کاربر اجرا می‌شود؛ دفاع اصلی کدگذاری خروجی متناسب با بافت و CSP است و HttpOnly به‌تنهایی کافی نیست. منبع: https://jp-blogs.vercel.app/cheatsheets/series/security (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — شناسهٔ نشست باید با CSPRNG و دست‌کم ۱۲۸ بیت آنتروپی ساخته، هنگام تغییر امتیاز بازتولید، و کوکی آن Secure و HttpOnly و SameSite باشد. منبع: https://www.monmyip.io/en/guides/web-application-security-checklist (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — رمز عبور باید با KDF کند و نمک‌دار مانند Argon2id ذخیره شود، نه متن آشکار یا هش سریع بدون نمک. منبع: https://www.monmyip.io/en/guides/web-application-security-checklist (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — DNS rebinding با تغییر پاسخ نام مهاجم به آدرس خصوصی، اسکریپت صفحه را به روتر محلی می‌رساند؛ دفاع دستگاه بررسی Host header و الزام ورود حتی در شبکهٔ محلی است. منبع: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — dnsmasq با گزینهٔ stop-dns-rebind پاسخ‌های بالادستی در بازه‌های خصوصی را رد و ثبت می‌کند. منبع: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- `INFERRED` — کنترل‌های پنل HomeNet OS: فقط LAN (و ترجیحاً فقط شبکهٔ اصلی، نه مهمان)، HTTPS با گواهی محلی قابل بررسی یا دست‌کم هشدار روشن دربارهٔ HTTP، ورود اجباری از نخستین راه‌اندازی، رمز یکتا/اجبار تغییر رمز پیش‌فرض، rate-limit و قفل تدریجی ورود، توکن CSRF برای همهٔ عملیات تغییردهنده، CSP سخت‌گیرانه، نبود CORS باز، بررسی Host/Origin، و timeout نشست. مبنا: https://www.calibertek.com/articles/broken-access-control-csrf-and-session-management (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: تزریق فرمان از فیلدهای پنل (نام میزبان، APN، DNS، قانون فایروال، نام SSID، مسیر VPN) به shell؛ کنترل: API ساخت‌یافته بدون shell، allowlist برای هر فیلد، و آزمون fuzz/تزریق برای هر ورودی. مبنا: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: بارگذاری فایل پیکربندی/فریمور/گواهی آلوده (path traversal، فایل عظیم، فرمت مخرب)؛ کنترل: سقف حجم، اعتبارسنجی فرمت و امضا پیش از اعمال، و اعمال اتمیک با بازگشت به پیکربندی سالم. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: نقش‌های پنل (مدیر/مشاهده‌گر/مهمان) اگر فقط در UI پنهان شوند دور زده می‌شوند؛ کنترل: مجوز سمت سرور برای هر endpoint و آزمون منفی با توکن نقش پایین‌تر. مبنا: https://www.calibertek.com/articles/broken-access-control-csrf-and-session-management (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: نشت اطلاعات در API/خطا/لاگ (نسخه، سریال، IMEI، کلیدها) انگشت‌نگاری و حملهٔ بعدی را آسان می‌کند؛ کنترل: پاسخ حداقلی، خطای عمومی با شناسهٔ داخلی، و ماسک‌کردن رازها در لاگ. مبنا: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26)

### ۶.۵ اشتراک (لایسنس HomeNet OS و اشتراک VPN)

- `INFERRED` — دو معنای «اشتراک» جدا مدل می‌شوند: (الف) حق استفاده/لایسنس HomeNet OS و (ب) لینک/فایل اشتراک VPN که کاربر وارد می‌کند؛ قاطی‌کردن این دو در طراحی، مرز اعتماد را گم می‌کند. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — تهدید لایسنس: جعل توکن، دست‌کاری تاریخ/ساعت دستگاه برای تمدید، کپی توکن بین دستگاه‌ها، و دورزدن بررسی سمت کلاینت؛ کنترل: توکن امضاشدهٔ سمت سرور با انقضا و شناسهٔ دستگاه، بررسی امضا روی دستگاه، و پذیرش صادقانهٔ اینکه بررسی صرفاً محلی در برابر مالک دستگاه قابل دورزدن است. مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)
- `INFERRED` — تهدید لایسنس: قطع سرور اشتراک نباید اینترنت کاربر را گروگان بگیرد؛ کنترل: دورهٔ مهلت (grace) شفاف، حالت تنزل‌یافتهٔ امن، و هرگز قطع فایروال/مسیریابی پایه به‌خاطر انقضای اشتراک. مبنا: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)
- `INFERRED` — تهدید حریم خصوصی اشتراک: ارسال سریال/IMEI/موقعیت/الگوی مصرف بیش از نیاز؛ کنترل: کمینه‌سازی داده، شناسهٔ مستعار چرخشی، و اعلام شفاف در پنل که چه چیزی، کی و به کجا فرستاده می‌شود. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — تهدید اشتراک VPN: لینک اشتراک مخرب دستگاه را وادار به fetch از آدرس داخلی (SSRF)، بارگذاری پیکربندی عظیم/مخرب، یا اتصال به سرور مهاجم می‌کند؛ کنترل: فقط HTTPS، ممنوعیت آدرس خصوصی/loopback برای fetch اشتراک مگر استثنای صریح کاربر، سقف حجم/زمان، و نمایش مقصدها پیش از اعمال. مبنا: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — در WireGuard هویت peer کلید عمومی آن است و AllowedIPs هم مسیریابی و هم کنترل دسترسی است؛ پیکربندی اشتباه AllowedIPs می‌تواند ترافیک را به peer نادرست بفرستد. منبع: https://meshtransit.net/blog/how-wireguard-works (دسترسی: 2026-12-26)
- `INFERRED` — کنترل VPN: کلید خصوصی روی دستگاه ساخته و هرگز صادر/لاگ نشود، kill-switch اختیاری با رفتار شفاف هنگام قطع تونل، و هشدار روشن وقتی ترافیک بیرون تونل می‌رود (leak). مبنا: https://meshtransit.net/blog/how-wireguard-works (دسترسی: 2026-12-26)
- `UNKNOWN` — مدل تجاری/فنی اشتراک HomeNet OS (سرور، پرداخت، آفلاین/آنلاین، چنددستگاهی) در این پژوهش مشخص نشده و تهدیدهای مالی/حقوقی آن بیرون از این سند است. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)

### ۶.۶ به‌روزرسانی فریمور

- `CONFIRMED` — OWASP I4 نبود اعتبارسنجی فریمور روی دستگاه، تحویل ناامن، نبود anti-rollback و نبود اطلاع‌رسانی تغییرات امنیتی را ذیل «نبود مکانیزم به‌روزرسانی امن» می‌آورد. منبع: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — NIST SP 800-193 تاب‌آوری فریمور را بر سه اصل حفاظت، تشخیص و بازیابی با ریشه‌های اعتماد متناظر بنا می‌کند. منبع: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — در چارچوب SUIT دستگاه برای پذیرش به‌روزرسانی باید امضای پوشش‌دهندهٔ manifest را بررسی کند و manifest شامل شمارهٔ ترتیبی یکنواخت (monotonic) و digest بار است. منبع: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- `REPORTED` — در OpenWrt اعتبارسنجی ایمیج با fwtool و بررسی امضا با usign و کلیدهای عمومی روی دستگاه انجام می‌شود، هرچند force می‌تواند برخی ردها را دور بزند. منبع: https://deepwiki.com/ansuel/openwrt/6.3-firmware-upgrade-(sysupgrade)-framework (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — درس CVE-2024-54143 این است که حتی امضای معتبر کافی نیست اگر مسیر ساخت/کش ایمیج آلوده شود؛ سرور ساخت هم سطح حمله است. منبع: https://www.csa.gov.sg/alerts-and-advisories/alerts/al-2024-144/ (دسترسی: 2026-12-26)
- `INFERRED` — کنترل‌های به‌روزرسانی: ایمیج امضاشده با کلید آفلاین/محافظت‌شده، بررسی امضا و مدل دستگاه و نسخه پیش از نوشتن، anti-rollback با شمارندهٔ یکنواخت، تحویل فقط از HTTPS با اعتبارسنجی گواهی، دو اسلات/بازیابی در صورت امکان سخت‌افزاری، و گزارش شفاف نسخه و تغییرات امنیتی به کاربر. مبنا: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: قطع برق/حذف وسط نوشتن فلش دستگاه را brick می‌کند؛ کنترل: نوشتن اتمیک، بررسی سلامت پس از بوت، و بازگشت خودکار به ایمیج سالم قبلی در صورت شکست. مبنا: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: حفظ پیکربندی هنگام ارتقا، تنظیم ناامن یا راز قدیمی را به نسخهٔ تازه می‌آورد؛ کنترل: مهاجرت پیکربندی با اعتبارسنجی مجدد و حذف رازهای منسوخ. مبنا: https://deepwiki.com/ansuel/openwrt/6.3-firmware-upgrade-(sysupgrade)-framework (دسترسی: 2026-12-26)
- `UNKNOWN` — وجود دو اسلات، پارتیشن بازیابی و شمارندهٔ anti-rollback سخت‌افزاری در D5H/X28 اثبات نشده است؛ طراحی نباید بر آن‌ها تکیه کند تا در آزمایشگاه ثابت شوند. مبنا: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)

### ۶.۷ زنجیرهٔ تأمین و ساخت

- `STRONGLY_SUPPORTED` — SBOM فهرست مؤلفه‌ها، نسخه‌ها و تأمین‌کننده‌هاست و SLSA با provenance امضاشده نشان می‌دهد اثر چگونه و از چه منبعی ساخته شده است؛ این دو مکمل‌اند نه جایگزین. منبع: https://fmtechub.com/articles/sbom-slsa-software-supply-chain (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — در SLSA سطح Build L1 یعنی provenance وجود دارد، L2 یعنی سکوی ساخت میزبانی‌شده آن را امضا می‌کند و L3 یعنی سکوی ساخت سخت‌سازی‌شده مانع تأثیر متقابل ساخت‌ها و جعل provenance می‌شود. منبع: https://softwsp.com/guides/slsa-supply-chain-levels/ (دسترسی: 2026-12-26)
- `CONFIRMED` — OWASP I5 استفاده از مؤلفهٔ منسوخ/ناامن و مؤلفهٔ شخص ثالث از زنجیرهٔ تأمین به‌خطرافتاده را خطر می‌داند. منبع: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — کنترل‌ها: قفل نسخه و هش وابستگی‌ها، SBOM برای هر انتشار، اسکن CVE در CI، provenance امضاشده، بازبینی دو نفره برای انتشار/کلید امضا، حساب‌های توسعه‌دهنده با MFA، و ممنوعیت راز در مخزن. مبنا: https://softwsp.com/guides/slsa-supply-chain-levels/ (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: باینری/درایور مالکیتی مودم و Wi-Fi بدون منبع، وصله‌ناپذیر و غیرقابل ممیزی است؛ کنترل: جداسازی امتیاز، مستندسازی نسخه و منشأ هر باینری، و برنامهٔ جایگزینی/مهار در صورت CVE. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `UNKNOWN` — منشأ و وضعیت وصلهٔ باینری‌های مالکیتی D5H/X28 و تعهد فروشنده به به‌روزرسانی امنیتی مشخص نیست. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)

### ۶.۸ فیزیکی، بازیابی و چرخهٔ عمر

- `CONFIRMED` — OWASP I10 نبود سخت‌سازی فیزیکی را عاملی می‌داند که به مهاجم اطلاعات حساس برای حملهٔ بعدی یا کنترل محلی می‌دهد. منبع: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — ETSI EN 303 645 در 5.11 آسان‌کردن حذف دادهٔ کاربر و در 5.4 ذخیرهٔ امن پارامترهای حساس را می‌خواهد. منبع: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: دکمهٔ ریست/برچسب رمز/WPS فیزیکی در دسترس مهمان یا مهاجم کوتاه‌مدت است؛ کنترل: ریست نیازمند نگه‌داشتن طولانی و هشدار، رمز برچسب یکتا و اجبار تغییر، و پاک‌سازی رازها هنگام ریست کارخانه. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `INFERRED` — تهدید: فروش/واگذاری دستگاه بدون پاک‌سازی، راز و دادهٔ مالک قبلی را منتقل می‌کند؛ کنترل: «حذف امن» مستندشده شامل کلید VPN، اشتراک، لاگ و پیکربندی، با تأیید در پنل. مبنا: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)
- `UNKNOWN` — وضعیت پورت‌های دیباگ (UART/JTAG/USB) و قفل آن‌ها در واریانت‌های هدف D5H/X28 مشخص نیست و در این سند هیچ روش دسترسی فیزیکی تجویز نمی‌شود. مبنا: https://manuals.plus/ae/1005007935030454 (دسترسی: 2026-12-26)


## ۷. ماتریس STRIDE

| دسته | نمونه در HomeNet OS | کنترل کلیدی | برچسب و منبع |
|---|---|---|---|
| Spoofing | جعل مدیر، ACS جعلی، AP جعلی، سرور اشتراک جعلی | احراز هویت قوی، TLS با اعتبارسنجی، رمز یکتا | `STRONGLY_SUPPORTED` — STRIDE جعل هویت را نقض احراز هویت می‌داند: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26) |
| Tampering | دست‌کاری فریمور/پیکربندی/DNS/توکن اشتراک | امضا، digest، anti-rollback، اعتبارسنجی ورودی | `STRONGLY_SUPPORTED` — نبود اعتبارسنجی فریمور OWASP I4 است: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| Repudiation | انکار تغییر تنظیم/مصرف/خرید اشتراک | لاگ ممیزی زمان‌دار و دست‌کاری‌ناپذیر در حد توان | `INFERRED` — مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26) |
| Information Disclosure | نشت کلید VPN، DNS query، IMEI، لاگ | کمینه‌سازی، رمزنگاری در انتقال/ذخیره، ماسک راز | `CONFIRMED` — انتقال/ذخیرهٔ ناامن OWASP I7 است: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26) |
| Denial of Service | سیل WAN، deauth، اشباع DHCP، مصرف سهمیه | rate-limit، جداسازی شبکه، سقف مصرف، بازیابی خودکار | `INFERRED` — مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26) |
| Elevation of Privilege | کاربر کم‌امتیاز یا ورودی پنل به root می‌رسد | مجوز سمت سرور، کمترین امتیاز، نبود shell با ورودی کاربر | `STRONGLY_SUPPORTED` — تزریق فرمان CWMP نمونهٔ مرجع ارتقای امتیاز است: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26) |

## ۸. اولویت‌بندی ریسک (کیفی، آزمایشگاهی)

- `INFERRED` — اولویت ۱ (پیش از هر انتشار آزمایشگاهی گسترده): پنل رو به WAN، رمز پیش‌فرض، تزریق فرمان از ورودی پنل/مودم/ACS، فریمور بدون امضا، و کلید امضای در دسترس CI/مخزن؛ چون اثرشان تصرف کامل و انبوه است. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — اولویت ۲: CSRF/DNS rebinding علیه پنل، SSRF از اشتراک VPN، نشت کلید VPN/لاگ، UPnP و IPv6 بدون فایروال. مبنا: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- `INFERRED` — اولویت ۳: downgrade سلولی/Wi-Fi، ردیابی شناسه، DoS و مصرف سهمیه، و انکارپذیری لاگ. مبنا: https://safeguard.sh/resources/blog/imsi-catchers-explained-how-cell-site-simulators-work-what-5g-changes-and-how-detection-works (دسترسی: 2026-12-26)
- `UNKNOWN` — امتیاز عددی ریسک (احتمال × اثر) بدون دادهٔ استقرار واقعی و آزمون آزمایشگاهی معتبر نیست و در این سند عدد ساختگی داده نمی‌شود. مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)

## ۹. ریسک‌های باقی‌مانده (Residual Risks)

- `INFERRED` — حتی با همهٔ کنترل‌های بالا، باینری مالکیتی مودم/Wi-Fi وصله‌ناپذیر می‌تواند آسیب‌پذیری ناشناخته داشته باشد؛ مهار آن فقط با جداسازی امتیاز و به‌روزرسانی ممکن است، نه حذف کامل. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `INFERRED` — مالک فیزیکی دستگاه در نهایت می‌تواند بررسی لایسنس محلی و بسیاری از قفل‌های نرم‌افزاری را دور بزند؛ مدل اشتراک نباید بر «قفل‌ناپذیری روی دستگاه کاربر» بنا شود. مبنا: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — حریم خصوصی سلولی به provision اپراتور و نسل واقعی اتصال وابسته است و HomeNet OS به‌تنهایی SUCI را تضمین نمی‌کند. منبع: https://www.5g6gacademy.com/learn/fake-base-station-5g (دسترسی: 2026-12-26)
- `INFERRED` — کاربر ممکن است رمز ضعیف، transition Wi-Fi، UPnP یا مدیریت از راه دور را آگاهانه فعال کند؛ محصول فقط می‌تواند پیش‌فرض امن، هشدار روشن و بازگشت آسان بدهد. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `INFERRED` — به‌خطرافتادن کلید امضای فریمور یا حساب انتشار، حتی با SBOM/provenance، انتشار مخرب امضاشده ممکن می‌کند؛ چرخش کلید و ابطال باید از پیش طراحی شده باشد. مبنا: https://www.csa.gov.sg/alerts-and-advisories/alerts/al-2024-144/ (دسترسی: 2026-12-26)
- `UNKNOWN` — تا وقتی Secure Boot، بازیابی و دیباگ D5H/X28 در آزمایشگاه مشخص نشده‌اند، ریسک پایداری بدافزار پس از ریست/فلش قابل قضاوت نیست. مبنا: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- `INFERRED` — این سند تهدیدهای حقوقی/تنظیمی (مجوز اپراتوری، حریم خصوصی، پرداخت) و ایمنی RF را پوشش نمی‌دهد و برای انتشار واقعی بررسی جداگانه لازم است. مبنا: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)

## ۱۰. وظایف برنامه‌نویس (Coder Tasks) و معیار پذیرش

> همهٔ وظایف زیر `INFERRED` و `LAB_ONLY`‌اند: روی شبیه‌ساز/نمونهٔ آزمایشگاهی و با دادهٔ مصنوعی اجرا شوند؛ هیچ وظیفه‌ای تماس با شبکهٔ اپراتور واقعی یا دستگاه کاربر را مجاز نمی‌کند. مبنا: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)

### T-01 بستن سطح WAN
- `INFERRED` — وظیفه: فایروال پیش‌فرض deny ورودی WAN برای IPv4/IPv6، خاموشی پیش‌فرض UPnP/WPS/مدیریت از راه دور، و فهرست پورت‌های شنود در مستند انتشار. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- معیار پذیرش: آزمون خودکار از سمت WAN شبیه‌سازی‌شده نشان دهد هیچ پورت مدیریتی باز نیست و فعال‌کردن UPnP نیازمند اقدام صریح مدیر و ثبت لاگ است.

### T-02 احراز هویت و نشست پنل
- `INFERRED` — وظیفه: اجبار ساخت رمز یکتای مدیر در راه‌اندازی نخست، ذخیره با Argon2id، rate-limit ورود، نشست CSPRNG با timeout و ابطال سمت سرور، کوکی Secure/HttpOnly/SameSite. مبنا: https://www.monmyip.io/en/guides/web-application-security-checklist (دسترسی: 2026-12-26)
- معیار پذیرش: آزمون منفی برای رمز پیش‌فرض، brute-force، session fixation، استفاده از نشست پس از خروج و کوکی بدون پرچم‌های لازم، همگی رد شوند.

### T-03 ضد CSRF / XSS / DNS rebinding
- `INFERRED` — وظیفه: توکن CSRF برای همهٔ عملیات تغییردهنده، بررسی Host/Origin، CSP سخت‌گیرانه، کدگذاری خروجی، نبود CORS باز، و فعال‌سازی stop-dns-rebind یا معادل آن. مبنا: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- معیار پذیرش: درخواست cross-site بدون توکن، درخواست با Host جعلی، و payload ذخیره‌شده در نام دستگاه/SSID هیچ‌کدام اثر یا اجرا نداشته باشند.

### T-04 اعتبارسنجی ورودی و حذف shell از مسیر داده
- `INFERRED` — وظیفه: برای هر فیلد پنل/API/مودم/ACS/اشتراک allowlist و سقف طول/حجم تعریف و اجرای فرمان فقط با argv ساخت‌یافته و بدون shell انجام شود. مبنا: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26)
- معیار پذیرش: مجموعهٔ آزمون تزریق (shell، path traversal، فایل عظیم، نوع دادهٔ غلط) برای هر endpoint رد شود و عامل مودم با کاربر کم‌امتیاز اجرا شود.

### T-05 جداسازی شبکه‌ها
- `INFERRED` — وظیفه: شبکهٔ اصلی/مهمان/IoT جدا، ممنوعیت دسترسی مهمان به پنل، client isolation مهمان، و رمز Wi-Fi جدا از رمز مدیر با WPA3-SAE پیش‌فرض. مبنا: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- معیار پذیرش: کلاینت مهمان به پنل و کلاینت اصلی نرسد، ولی اینترنت داشته باشد؛ حالت transition فقط با هشدار فعال شود.

### T-06 اشتراک لایسنس امن و مهربان با کاربر
- `INFERRED` — وظیفه: توکن اشتراک امضاشده با انقضا و پیوند دستگاه، بررسی امضا روی دستگاه، grace شفاف، و تنزل امن بدون قطع مسیریابی/فایروال پایه هنگام انقضا یا قطع سرور. مبنا: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)
- معیار پذیرش: توکن دست‌کاری‌شده/منقضی/دستگاه دیگر رد شود؛ با قطع سرور اشتراک در آزمایشگاه، اینترنت پایه و پنل محلی همچنان کار کنند و وضعیت به کاربر روشن نمایش داده شود.

### T-07 واردکنندهٔ اشتراک VPN ضد SSRF
- `INFERRED` — وظیفه: fetch اشتراک فقط HTTPS، رد آدرس خصوصی/loopback/link-local پس از حل DNS و در هر redirect، سقف حجم/زمان، و پیش‌نمایش مقصدها پیش از اعمال. مبنا: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- معیار پذیرش: لینک اشتراک pointing به 127.0.0.1 یا LAN یا redirect به آن‌ها رد شود و کلید خصوصی VPN در لاگ/صادرات دیده نشود.

### T-08 به‌روزرسانی امضاشده و بازیابی
- `INFERRED` — وظیفه: بررسی امضا، مدل دستگاه، digest و شمارهٔ نسخهٔ یکنواخت پیش از نوشتن؛ رد downgrade؛ اعمال اتمیک و بازگشت به ایمیج سالم پس از شکست بوت. مبنا: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- معیار پذیرش: ایمیج دست‌کاری‌شده، مدل دیگر و نسخهٔ قدیمی‌تر رد شوند؛ قطع شبیه‌سازی‌شده وسط ارتقا دستگاه آزمایشگاهی را به حالت سالم برگرداند یا brick نکند.

### T-09 زنجیرهٔ تأمین
- `INFERRED` — وظیفه: قفل وابستگی با هش، SBOM هر انتشار، اسکن CVE در CI، provenance امضاشده، MFA حساب‌ها و بازبینی دو نفرهٔ انتشار. مبنا: https://softwsp.com/guides/slsa-supply-chain-levels/ (دسترسی: 2026-12-26)
- معیار پذیرش: انتشار بدون SBOM/provenance یا با وابستگی بدون هش در CI متوقف شود و کلید امضا در مخزن/لاگ CI وجود نداشته باشد.

### T-10 لاگ، حریم خصوصی و حذف داده
- `INFERRED` — وظیفه: لاگ ممیزی رویدادهای امنیتی بدون راز، کمینه‌سازی تله‌متری، اعلام شفاف ارسال داده، و حذف امن پیکربندی/کلید/اشتراک/لاگ هنگام واگذاری. مبنا: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)
- معیار پذیرش: جست‌وجوی رازهای مصنوعی در لاگ/پشتیبان نتیجه ندهد و پس از حذف امن، ورود با اعتبارنامهٔ قبلی و اتصال VPN قبلی ممکن نباشد.

### T-11 شفافیت سلولی بدون ادعای گزاف
- `INFERRED` — وظیفه: نمایش حالت واقعی SA/NSA/LTE و هشدار downgrade، نمایش امن پیامک به‌صورت متن خنثی، و نبود هر ادعای ضد شنود/ضد IMSI-catcher در UI و مستندات. مبنا: https://safeguard.sh/resources/blog/imsi-catchers-explained-how-cell-site-simulators-work-what-5g-changes-and-how-detection-works (دسترسی: 2026-12-26)
- معیار پذیرش: در شبیه‌ساز، تغییر نسل اتصال در پنل دیده و ثبت شود و پیامک حاوی HTML/لینک به‌صورت غیرفعال نمایش داده شود.

### T-12 بستن ناشناخته‌های سخت‌افزاری (فقط آزمایشگاه مجاز)
- `UNKNOWN` — وظیفه: تعیین مستند و قابل بازتولیدِ واریانت دقیق D5H-EA62 و X28، بوت‌لودر، Secure Boot، اسلات/بازیابی، دیباگ و رابط مودم؛ تا پیش از آن هیچ کنترل وابسته به این‌ها «انجام‌شده» اعلام نشود. مبنا: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- معیار پذیرش: برای هر مورد `UNKNOWN` این سند یا سند/شاهد آزمایشگاهی با تاریخ و روش ثبت شود یا مورد همچنان صریحاً `UNKNOWN` بماند و طراحی بدون آن امن باشد.

## ۱۱. منابع

- `CONFIRMED` — OWASP Internet of Things Project و IoT Top 10 2018: https://owasp.org/projects/internet-of-things?tab=seek-and-understand (دسترسی: 2026-12-26)
- `CONFIRMED` — Microsoft، مدل‌سازی تهدید و STRIDE: https://learn.microsoft.com/en-gb/training/modules/design-solutions-secure-applications/4-evaluate-application-threats-threat-modeling (دسترسی: 2026-12-26)
- `CONFIRMED` — CISA، امن‌سازی Wi-Fi خانه: https://www.cisa.gov/audiences/high-risk-communities/projectupskill/module5 (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — خلاصهٔ ETSI EN 303 645: https://softwsp.com/guides/etsi-en-303-645-consumer-iot-security/ (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — NIST SP 800-193 و SUIT در خلاصهٔ به‌روزرسانی امن فریمور: https://iriscoral.com/en/insights/secure-firmware-updates (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — هشدار CVE-2024-54143 در OpenWrt Attended SysUpgrade: https://www.csa.gov.sg/alerts-and-advisories/alerts/al-2024-144/ (دسترسی: 2026-12-26)
- `REPORTED` — چارچوب sysupgrade در OpenWrt: https://deepwiki.com/ansuel/openwrt/6.3-firmware-upgrade-(sysupgrade)-framework (دسترسی: 2026-12-26)
- `REPORTED` — مشخصات فروشگاهی D5H-EA62: https://5gstore.pk/product/greenpacket-d5h-ea62-4g-5g-indoor-sim-router/ (دسترسی: 2026-12-26)
- `REPORTED` — مشخصات فروشگاهی D5H-EA62 (منبع دوم): https://techcore.pk/products/greenpacket-d5h-ea62-5g-router-rugged-outdoor-wi-fi-6 (دسترسی: 2026-12-26)
- `REPORTED` — مشخصات فروشگاهی ZLT X28: https://9to5shop.com/products/zlt-x28-5g-cpe-wifi-6-ax1800-sim-card-wireless-router-gigabit (دسترسی: 2026-12-26)
- `REPORTED` — دفترچهٔ بازنشرشدهٔ ZLT X28: https://manuals.plus/ae/1005007935030454 (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — DNS rebinding و دفاع‌ها: https://dnspanopticon.com/support/dns-rebinding-attacks/ (دسترسی: 2026-12-26)
- `REPORTED` — سطح حملهٔ TR-069/CWMP پورت 7547: https://www.pentestpad.com/port-exploit/port-7547-cwmp-tr-069-cpe-wan-management-protocol (دسترسی: 2026-12-26)
- `REPORTED` — مثال مرجع ZLT X300 (نه هدف) و تزریق فرمان TR-069: https://cyberitsec.org/vulnerabilities/tozed-zlt-x300-5g-router-tr069-command-injection (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — KRACK/Dragonblood/FragAttacks: https://wardrive.net/guides/wifi-vulnerabilities-history/ (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — SUCI و IMSI catcher در 5G: https://www.5g6gacademy.com/learn/fake-base-station-5g (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — محدودیت‌های SUCI و downgrade: https://safeguard.sh/resources/blog/imsi-catchers-explained-how-cell-site-simulators-work-what-5g-changes-and-how-detection-works (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — WireGuard، کلیدها و AllowedIPs: https://meshtransit.net/blog/how-wireguard-works (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — SLSA و سطوح Build: https://softwsp.com/guides/slsa-supply-chain-levels/ (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — SBOM و SLSA: https://fmtechub.com/articles/sbom-slsa-software-supply-chain (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — کنترل دسترسی، CSRF و نشست: https://www.calibertek.com/articles/broken-access-control-csrf-and-session-management (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — چک‌لیست ASVS/WSTG برای احراز هویت و نشست: https://www.monmyip.io/en/guides/web-application-security-checklist (دسترسی: 2026-12-26)
- `STRONGLY_SUPPORTED` — XSS و CSP: https://jp-blogs.vercel.app/cheatsheets/series/security (دسترسی: 2026-12-26)

---
*پایان سند — `LAB_ONLY`، فقط D5H-EA62 و ZLT X28 هدف‌اند و بقیه مرجع‌اند.*
