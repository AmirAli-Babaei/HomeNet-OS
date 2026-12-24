# Phase 5D — حسابداری ترافیک WAN واقعی D5H

**نتیجه: BLOCKED برای حسابداری و نرخ واقعی WAN؛ بررسی منبع و اعتبارسنجی زنده انجام شد.** مدل D5H-EA62، نرم‌افزار 130.4249.401.051. هیچ منبع شمارنده قابل‌خواندن و قابل انتساب به WAN از مسیرهای تأییدشده پیدا نشد. بنابراین نرخ، میانگین، peak، مجموع نشست، روزانه و ماهانه تولید نشدند.

## شاهد دستگاه

از مرورگر مستقل در نشست معمولی، پنج بار صفحه Home و My device بازخوانی شد. هیچ API مستقیم replay نشد. در هر برداشت مدل و build بررسی شدند؛ همه ۵ نمونه تأیید هدف و HTTP 200 / code 200 برای سه مسیر داشتند. زمان شروع برداشت‌ها به UTC 14:54:30.164، 14:54:42.487، 14:54:54.164، 14:55:05.831 و 14:55:17.517 بود. اجرا حدود 1.6 تا 2.3 ثانیه و فاصله شروع حدود 11.7 تا 12.3 ثانیه بود. timestamp یکنواخت monotonic هر پاسخ در [شاهد پالایش‌شده](../../reports/d5h/PHASE5D_WAN_SCHEMA.json) ثبت شد. رکورد فقط نام و نوع فیلد دارد؛ مقادیر خصوصی و محتویات احراز هویت حفظ نشده‌اند. SHA256 فایل 861758D9800B22C858D1CD5F287A27422C0A5BDA5C46DAC8435106DC77C223D0 است.

| مسیر | شاهد کد / پاسخ | نتیجه |
|---|---|---|
| GET `/web/v1/dashboard/waninfo` | app.58c25a87.js@88912 و chunk-f58b2bf8.f51bf7c0.js@33827، نمایش My device؛ ConnectMethod, ConnectMode, ConnectionUptime, IpAddress, MacAddress, SubnetMask, Gateway, DnsServer | ۵ پاسخ موفق، بدون RX/TX bytes/packets و بدون ifname. مقدار واقعی ConnectionUptime ثبت نشده است؛ فقط نوع رشته تأیید شد. |
| GET `/web/v1/dashboard/internetinfo` | app.58c25a87.js@88824، Home؛ Status, Operator, WorkMode, Band, CellId, ECellId, RSRP, RSRQ, SINR | ۵ پاسخ موفق، بدون شمارنده. |
| GET `/web/v1/setting/deviceinfo` | app.58c25a87.js@90143؛ اطلاعات مدل و build | ۵ پاسخ موفق، بدون شمارنده WAN. |
| GET `/web/v1/dashboard/laninfo` | app.58c25a87.js@89081، export db@82749؛ caller نمایشی تأیید نشد | در ۵ برداشت مشاهده نشد. |
| GET `/web/v1/status/statistics` | app.58c25a87.js@89815، export nc@83026؛ هیچ reference مستقیم `["nc"]` یا `.nc` در chunkهای تحلیل‌شده پیدا نشد | UNKNOWN: schema، scope و اثر؛ فراخوانی نشد. |

## شواهد آفلاین Vendor

- `etc/config/network` در Backup: LAN با `eth0 eth1` و WAN با `ccmni` پیکربندی شده‌اند. این یک نام‌گذاری تاریخی/تنظیماتی است؛ تطبیق لحظه‌ای Linux interface و WAN از طریق WebUI تأیید نشده است.
- `etc/config/vnstat` دارای `list interface br-lan` و `list interface ccmni` است. در `system.log` خط 264، شروع vnStat daemon 1.18 ثبت شده است. شواهد قوی وجود سرویس حسابداری و امکان تفکیک منطقی دو اینترفیس در Vendor Firmware است. دیتابیس vnStat یا RRD در موجودی آرشیو Backup پیدا نشد؛ `collectd` و `luci_statistics` فایل تنظیمات دارند. API یا export رسمی برای دیتابیس اثبات نشده است. موقعیت فیزیکی فایل‌ها، ظرفیت شمارنده، reset و rollover ناشناخته‌اند.
- هش آرشیوهای Backup و Syslog با مرجع قبلی تطبیق دارد. هیچ فایل اجرایی، دستور vendor یا shell دستگاه اجرا نشد.

## محدودیت اندازه‌گیری و تصمیم

حجم ترافیک کلاینت Windows نماینده کل WAN نیست و با NAT، چند کلاینت، ترافیک LAN، retransmission، overhead و offload تفاوت دارد. بدون دو شمارنده واقعی هم‌بازه، مقایسه مستقل و محاسبه خطا ممکن نیست. نرخ monotonic، session/daily/monthly، rollover و reset واقعی متوقف می‌مانند. تست‌های generic counter فاز قبلی همچنان صرفاً آزمایشگاهی‌اند؛ موتور یا جایگزین مصنوعی برای این مرحله اضافه نشد. داشبورد وضعیت UNAVAILABLE را برای نرخ و مصرف صریح نشان می‌دهد.

کوتاه‌ترین مسیر فنی: دریافت مستند رسمی API یا امکان رسمی export فقط‌خواندنی آمار vnStat/collectd برای `ccmni` با اثبات scope و reset/width. مسیر جایگزین کنترلر خارجی در مسیر واقعی بسته‌ها با interface مشخص و شمارنده قابل سنجش است. اجرای آن به معماری شبکه و محدوده مجاز جداگانه نیاز دارد.

## تست و بازبینی

- ۲۰۱ آزمون Node غیرمرورگری PASS، شامل ۳ تست جدید روی پاسخ واقعی و ۱۶ مورد device.test.js قدیمی با working directory صحیح.
- ۱۴ آزمون Python آفلاین و Mock loopback PASS.
- سه runner تاریخی مرورگر Edge نسخه را چاپ کردند و exit=1، بدون PASS؛ INCONCLUSIVE. آزمون مرورگر مستقل داشبورد loopback و برچسب‌های UNAVAILABLE و وضعیت تاریخچه موفق شد.
- چهار suite Python شامل اجرای واقعی شبکه Linux مهمان در این مأموریت خواندنی میزبان اجرا نشدند. هیچ تستی با ادعای throughput واقعی وجود ندارد.
- بازبینی مستقل سه تست جدید را تأیید کرد؛ فیلتر نام کلیدهای پویا و درخواست منابع ایستا برای برداشت‌های بعدی محدودتر شد. برداشت پنج‌گانه قبل از این سخت‌گیری اضافه انجام شد؛ تست آفلاین فیلتر اصلاح‌شده PASS است.

فایل‌های جدید: `wan-discovery.cjs`, `wan-discovery.test.cjs`, `PHASE5D_FA.md` و شاهد JSON. فایل‌های نمایش تغییر یافته: `product/index.html`, `product/d5h/monitor-ui.js`. وضعیت سایر Adapter و موتور policy حفظ شد.
