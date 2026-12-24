# Phase 5B — اتصال وضعیت واقعی D5H

تاریخ 2026-12-21. سه برداشت کوتاه از WebUI عادی، آخرین برداشت با محدودیت ۳۰ درخواست GET نمایشی و یک ورود عادی انجام شد. ابزار Playwright محلی با Edge مستقل. درخواست‌های خارج از مقصد، عملیات خارج از فهرست مجاز، POST غیر از ورود و مسیرهای دارای پارامتر ناشناخته مسدود شدند. هیچ replay مستقیم API انجام نشد. در پاسخ‌های ثبت‌شده فقط فیلدهای عمومی مجاز حفظ شده‌اند. هیچ Cookie، token، رمز، شناسه مشترک، MAC، SSID یا آدرس خصوصی در fixture ذخیره نشده است. در دو برداشت اول محدودیت روش/بودجه هنوز در route اجرا نشده بود؛ پس از بازبینی مستقل اصلاح و برداشت R3 با محدودیت جدید موفق شد.

## شاهد پاسخ واقعی

| GET path | پاسخ پالایش‌شده | شاهد کد / رفتار |
|---|---|---|
| `/web/v1/setting/deviceinfo` | `code=200`, `data` شامل ProductModel, HardwareVersion, SoftwareVersion, RunningTime | app.58c25a87.js@90143؛ chunk-5a2721de.bed84ce4.js@19161؛ صفحه Device Information |
| `/web/v1/dashboard/internetinfo` | `code=200`, Status, WorkMode, RSRP, RSRQ, SINR (رشته) | app.58c25a87.js@88816؛ chunk-f58b2bf8.f51bf7c0.js@31486؛ Home |
| `/web/v1/startup/radiocellsinfo` | `code=200`, Items؛ WorkMode، RSRP، RSRQ، RSSI، SINR (رشته، گاهی دارای واحد یا خط تیره) | chunk-f58b2bf8.f51bf7c0.js@7525 و تابع getRadioCellsInfo؛ Home |
| `/web/v1/setting/wifi/wlanapstatus` | `code=200`, WifiApInfo؛ Mode، Channel، ChannelBandwidth، TxPower، Security | app.58c25a87.js@93907؛ chunk-5a2721de.bed84ce4.js@79802؛ WLAN Status |

هر چهار درخواست HTTP 200 بودند، بدون payload صریح و پارامتر query. نشست عادی قبل از برداشت برقرار شد؛ الزام سمت سرور به اعتبارنامه برای تک‌تک درخواست‌ها با درخواست بدون احراز هویت آزمایش نشد. این مشاهده نمایش معمولی را مستند می‌کند؛ شمارنده یا اثر داخلی سمت سرور UNKNOWN است. مسیر دانلود، export، سایر APIها و direct replay در Adapter همچنان غیرفعال‌اند.  Wirelessinfo به صورت مستقل در این نمونه ثبت نشد؛ وضعیت Cellular از internetinfo و radiocellsinfo استخراج می‌شود. Wi-Fi rate در فیلتر حفظ نشد و عملیاتی نیست. Band، DHCP، LAN، traffic و قابلیت اعمال سیاست UNAVAILABLE هستند.

نمونه R3 در 12:17:35 UTC (زمان آغاز مجموعه): LTE Connected، RSRP -75 dBm، RSRQ -11 dB، SINR 9 dB، RSSI -64، 5G بدون اندازه‌گیری. رادیوهای Wi-Fi با کانال 48/11، HT80/HT20 و WPA2-PSK. اعداد لحظه‌ای‌اند. فایل مدارک: [capture](../../reports/d5h/device-readonly-20261221T102108Z/PHASE5B_CAPTURE_R3.json) و [snapshot](../../reports/d5h/device-readonly-20261221T102108Z/PHASE5B_SNAPSHOT_R3.json).

## کاربرد

Adapter از طریق `D5HAdapter.fromWebUICapture(capture)` داده واقعی را به Snapshot مشترک تبدیل می‌کند. `capture.cjs` یک برداشت مستقل کوتاه ایجاد می‌کند؛ نیازمند Playwright نصب‌شده و ورودی رمز از stdin امن است. هیچ رمز در workspace ذخیره نمی‌شود. `node product/d5h/export.cjs --capture <capture.json> <new-snapshot.json>` تبدیل آفلاین را انجام می‌دهد. در داشبورد موجود فایل Snapshot را وارد کنید. LIVE نشان‌دهنده برداشت زیر دو دقیقه است؛ STALE بالای دو دقیقه، MOCK داده مصنوعی، UNAVAILABLE بدون داده، ERROR ورودی نامعتبر. فایل واردشده امضای رمزنگاری‌شده ندارد و داشبورد اتصال مستمر نیست. گذشت زمان وضعیت را به‌روزرسانی می‌کند.

## تست و بازبینی

- ۲۷ تست Adapter، Live و quota، PASS (شامل schema واقعی، timeout و retry قبلی، انقضای نشست، قطعی، ورودی نامعتبر، بودجه مسیر و جداسازی داده).
- ۴۶ تست V4 بدون مرورگر، PASS.
- آزمون مرورگر آفلاین با Snapshot R3: LIVE، ERROR و MOCK مشاهده شدند و خطای JavaScript گزارش نشد. نمونه قدیمی در آزمون قبلی STALE نشان داد.
- بازبین مستقل محدودیت route، حجم پاسخ و تعبیر وضعیت LIVE را بررسی کرد. اصلاحات انجام شدند و برداشت R3 و تست‌ها موفق بودند. اندازه واقعی پاسخ پس از دریافت محدود شده است؛ محدودیت حافظه قبل از دریافت برای سرور فاقد Content-Length اثبات نشده است.

تغییرات: `product/d5h/capture.cjs`, `live.cjs`, `live.test.cjs` جدید، Adapter و catalog و export و snapshot توسعه یافتند و `product/panel.js` و `index.html` به نمایش وضعیت متصل شدند. موتور سیاست و قراردادهای قبلی محفوظ‌اند. هیچ عملیات تنظیم، reboot، firmware یا shell انجام نشد. مرحله بعد ثبت schema ترافیک و LAN از صفحات نمایشی تأییدشده و طراحی refresh بر اساس درخواست مالک و بدون اجرای دائمی است.
