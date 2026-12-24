# Phase 5E — امکان دریافت حسابداری Cellular از vnStat

**نتیجه: BLOCKED.** در build 130.4249.401.051 مودم D5H-EA62 هیچ رابط رسمی، امن و تأییدشده برای خواندن شمارنده vnStat مربوط به `ccmni` در شواهد موجود پیدا نشد. علاوه بر نبود مسیر دریافت، فعال بودن پایش `ccmni` در زمان اجرا نیز ثابت نشده است. این ارزیابی به دستگاه و build بررسی‌شده محدود است؛ وجود رابط دیگری در اجزای استخراج‌نشده UNKNOWN است.

## معماری و شواهد جدید

| موضوع | شاهد | نتیجه |
|---|---|---|
| نسخه | Syslog `system.log` خط 264 | شروع vnStat daemon 1.18 در لاگ تاریخی مشاهده شده است. |
| رابط فعال در همان رویداد | `system.log` خط 265 | پیام `Monitoring: br-lan (1000 Mbit)` ثبت شده است. در اسکن همین آرشیو پیام پایش `ccmni` پیدا نشد؛ این عدم مشاهده اثبات توقف آن در همه زمان‌ها نیست. |
| تنظیمات | Backup `etc/config/vnstat` خطوط 2–4 | یک section و دو `list interface` برای `br-lan` و `ccmni`. نام دوم در تنظیمات WAN (`etc/config/network`) استفاده شده است. |
| alias | `etc/config/vnstat` | هیچ alias یا نام نمایشی جداگانه ثبت نشده است. |
| مسیر DB | موجودی کامل 84 عضو Backup و جست‌وجوی Syslog | فایل DB یا مسیر DB مربوط به vnStat مشاهده نشد. مسیر واقعی و فرمت UNKNOWN. |
| Update / Save interval | فایل UCI vnstat | گزینه‌ای برای interval دیده نشد؛ مقدار runtime و default واقعی این build UNKNOWN. |
| Persistence | Backup و Syslog | وجود داده بعد از reboot، روش ذخیره، سیاست commit و backup DB آزموده نشده‌اند. |
| Startup integration | `etc/config/ucitrack` خطوط 62–63 | section vnstat و `option init vnstat` وجود دارد؛ این mapping تنظیماتی است، اثبات فعال بودن init service در هر boot نیست. لاگ تاریخی اجرای daemon را مستقل تأیید می‌کند. |
| collectd و RRD | `etc/config/luci_statistics` خطوط 9، 20–22، 96–98، 101، 135 | interval تنظیماتی 30 ثانیه، RRD فعال با DataDir `/tmp/rrd` و interface plugin فعال برای `br-lan`؛ netlink و iptables plugin غیرفعال پیکربندی شده‌اند. این مسیر DB **collectd** است؛ هیچ شاهدی ندارد که DB vnStat آنجا باشد یا cellular توسط collectd پایش شود. |
| reporting | frontend و فهرست Backup/Log | خروجی DB یا آمار vnStat در فایل‌های دریافت‌شده پیدا نشد. CLI یا interface reporting روی میزبان مودم بررسی نشده و استفاده از آن خارج از دامنه این مرحله است. |

شواهد خام [Backup و Syslog](../../reports/d5h/device-readonly-20261221T102108Z/D5H_BACKUP_STRUCTURE.md) با هش اولیه تطبیق داده شدند. فقط ساختار عمومی و خطوط مرتبط خوانده شد.

## دسترسی رسمی و API

در منوهای واقعی بررسی‌شده در مرحله‌های قبل، صفحه Statistics برای شمارنده WAN دیده نشد. جست‌وجوی bundleهای JavaScript هیچ reference نام vnStat، collectd یا route نمایش آمار را نشان نداد. در app.58c25a87.js offset 89815، wrapper GET `/web/v1/status/statistics` ثبت شده است و export `nc` در offset 83026 دارد. caller نمایشی مستقیم برای `nc` در bundleهای تحلیل‌شده پیدا نشد. request payload صریح دیده نمی‌شود؛ response schema، semantics و الزام احراز هویت برای این endpoint UNKNOWN است. interceptor معمولی frontend از session header استفاده می‌کند ولی شرط احراز هویت هر endpoint را اثبات نمی‌کند. فراخوانی مستقیم این مسیر، LuCI یا مسیرهای فایل انجام نشد.

پنج برداشت قبلی [Phase 5D](PHASE5D_FA.md) از WAN و Internet status HTTP 200 بودند و فاقد RX/TX byte/packet هستند. داده‌های آن‌ها schema-only‌اند و برای محاسبه نرخ کافی نیستند. مسیر رسمی Backup Configuration تنظیمات و مسیر Syslog لاگ‌ها را ارائه کردند؛ هر دو فایل موجود فاقد DB خواندنی vnStat هستند. دانلود دوباره بدون نشانه تغییر یا خروجی مستقل انجام نشد. هیچ نمونه counter جدید، مقایسه مستقل، تست رشد یا persistence واقعی DB انجام نشده است، چون منبع واجد شرایط وجود ندارد.

## مسیر جایگزین محصول

| مسیر | نتیجه |
|---|---|
| WebUI آمار مودم | BLOCKED تا ارائه مستند رسمی یا مشاهده UI خواندنی معتبر برای `ccmni` همراه schema و semantics. |
| export رسمی | Backup و Syslog قبلی برای تنظیمات و تشخیص مفیدند؛ export DB یا totals موجود اثبات نشده است. از سازنده می‌توان فقط مستند یا قابلیت رسمی گزارش آمار را درخواست کرد. |
| Gateway مستقل HomeNet OS | مسیر پیشنهادی برای حسابداری عملیاتی. یک gateway Linux/OpenWrt با سه رابط مستقل برای D5H، Fiber و DSL، و LAN/Wi-Fi تحت مدیریت خود gateway. ترافیک دستگاه‌های مدیریت‌شده از gateway عبور کند. Counterها در مرز WAN مستقل نمونه‌برداری شوند؛ شمارنده‌های netdev و nftables برای کنترل و انتساب، و تاریخچه محلی با source/ifindex/boot epoch و timestamp monotonic ذخیره شود. عدم عبور از gateway، مثل دستگاهی که مستقیم به D5H وصل است، در حسابداری پوشش داده نمی‌شود. مصرف در مرز Ethernet به دلیل overhead، retransmission و ترافیک داخلی مودم ممکن است با صورت‌حساب اپراتور فرق کند. برای سنجش سهمیه اپراتوری، counter رسمی مودم یا اپراتور هنوز لازم است. |

پیشنهاد طراحی: کنترلر دوره‌ای D5H برای وضعیت و سیگنال حفظ شود، و gateway مستقل منبع جداگانه `gateway-wan` برای اندازه‌گیری ترافیک داشته باشد. شمارنده‌های netdev و nftables به‌صورت مستقل ثبت شوند تا یک بسته دو بار محاسبه نشود. افزون بر ifindex و boot epoch، lifecycle/generation رابط ذخیره شود تا استفاده مجدد از ifindex در همان boot به پیوستگی کاذب منجر نشود. Policy engine و QoS موجود روی dataplane همان gateway قابل توسعه‌اند. داده‌ها از `D5H Cellular Modem` و `LAN` و `gateway WAN` جدا برچسب بخورند. این مسیر نیازمند انتخاب تجهیزات و توپولوژی مجاز در مأموریتی جداگانه است و در 5E هیچ اتصال یا تنظیم عملی شبکه ایجاد نشده است.

## تست‌ها و دامنه

تست جدید `vnstat-access.test.cjs` چهار مورد را پوشش می‌دهد: رد مسیرهای تأییدنشده پیش از transport، reset/rollover و داده نامعتبر یا غایب در کمک‌تابع عمومی، عدم تولید نرخ در تغییر interface یا timestamp تکراری، عدم انتقال counter تأییدنشده به History و بازیابی/رد فایل محلی خراب. تست اخیر persistence متعلق به HomeNet OS است؛ پایداری DB vnStat را اثبات نمی‌کند. این آزمون‌ها هیچ داده مصنوعی را به‌عنوان ترافیک واقعی نمایش نمی‌دهند.

۲۰۵ تست Node غیرمرورگری (۱۸۹ + ۱۶ تست legacy با working directory صحیح) و ۱۴ تست Python آفلاین و Mock loopback موفق بودند. چهار suite اجرای شبکه واقعی Linux مهمان خارج از محدوده این مأموریت بودند. سه runner تاریخی مرورگر Edge نسخه را چاپ کردند و exit=1، بدون نشانگر PASS؛ INCONCLUSIVE. اصلاح تکمیلی آزمون delayed update نشان می‌دهد برداشت قدیمی STALE است و داده ترافیک همچنان null می‌ماند. بازبین مستقل نتیجه BLOCKED و چهار آزمون جدید را تأیید کرد و تفکیک counters و lifecycle رابط به پیشنهاد معماری اضافه شد. هیچ تغییر در منطق Adapter یا داشبورد و هیچ عملیات روی مودم انجام نشد.
