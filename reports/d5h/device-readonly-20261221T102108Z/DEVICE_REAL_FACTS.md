# یافته‌های دستگاه D5H

وضعیت این نوبت LOCAL_BROWSER_UNAVAILABLE است. ابزار مرورگر محلی دوبار با خطای راه‌اندازی محیط محدود ویندوز متوقف شد. هیچ صفحه‌ای در این نوبت مشاهده نشده است. مجوز جدید مالک در AGENTS.md، PROJECT_STATE.md و OWNER_WEBUI_READ_ONLY_FA.md ثبت شد.

REPORTED تاریخی، مدل نمایشی D5H-EA62 و نرم‌افزار 130.4249.401.051 طبق گزارش F357 است. مدل دقیق دستگاه حاضر، revision برد، firmware جاری، bootloader، kernel، SoC، RAM، flash، baseband و وضعیت شبکه UNKNOWN هستند. این اعداد مشاهدهٔ زنده نیستند. سند پایه [PANEL_RESULT_FA](../20261213T092329Z-wifi-6ce9/PANEL_RESULT_FA.md) است.

در این نوبت هیچ رمز، شناسه، نشانی خصوصی، فایل backup یا درخواست به دستگاه دریافت نشد. هیچ خامی از دستگاه وجود ندارد.

## بازآزمایی ابزار دسترسی

LOCAL_BROWSER_UNAVAILABLE. دو فراخوانی ابزار کنترل مرورگر پیش از فهرست تب‌ها متوقف شدند. در تلاش دارای جزئیات، خروجی runtime عبارت `windows sandbox failed: helper_unknown_error: setup refresh had errors` و `stdout_eof` را ثبت کرد. در تلاش اول فقط خروج غیرمنتظرهٔ پردازش گزارش شد. متن لاگ قبلی این مأموریت در فایل گزارش ذخیره نشده است و برای دو تلاش پیشین تنها پیام خروج غیرمنتظره و وضعیت LOCAL_BROWSER_UNAVAILABLE ثبت شده بود.

Chrome در سیستم در حال اجرا بود، اما هویت تب و احراز نشست با ابزار موجود قابل خواندن نشد. Playwright با Edge 159.0.4402.72 و یک نمایهٔ موقت آفلاین یک صفحهٔ مصنوعی را موفق باز کرد. این آزمون اتصال یا ورود به مودم نیست. هیچ profile، cookie، رمز، token یا آدرس خصوصی خوانده نشد. هیچ درخواست HTTP به دستگاه ارسال نشد.

APIهای تاریخی همچنان از نظر اثر و احراز نشست UNKNOWN هستند. فایل bundle دریافت‌شده از مودم در مسیر فعلی پروژه پیدا نشد. DevTools و تب جاری به دلیل شکست ابزار کنترل بررسی نشدند. بررسی زنده، اطلاعات سیستم و صفحه‌ها همچنان NOT RUN هستند.

## مشاهده زنده پس از رفع مانع مرورگر

زمان مشاهده: 2026-12-21 14:21 +03:30 (ساعت محلی میزبان). مرورگر مستقل به پنل رسید و ورود عادی موفق شد. در صفحه Device Information، مدل محصول و مقدار نمایش‌داده‌شده Hardware Version هر دو D5H-EA62 و Software Version برابر 130.4249.401.051 بودند. این مقدار Hardware Version شناسه revision فیزیکی برد را ثابت نمی‌کند. uptime نمایش‌داده‌شده حدود ۳ ساعت و ۱۳ دقیقه بود. صفحه اصلی اتصال شبکه، نشانگر 4G، مقدار RSRP برابر ‎−85 dBm و SINR برابر 11 dB را نمایش داد؛ نشانگر 5G مقدار سیگنال نداشت. این مقادیر لحظه‌ای‌اند.

صفحه WLAN Status برای دو رادیوی نمایشی حالت‌های 802.11a/n/ac/ax و 802.11b/g/n/ax و امنیت WPA2-PSK را نشان داد. نرخ‌های نمایشی لینک اندازه‌گیری توان عملیاتی نیستند.

منوهای مشاهده‌شده: APN Management، DHCP Settings، Cell Selection، Lock Band، Network Selection، Route Information، Cell Scanning Information، WLAN Status، WLAN Settings، WPS، MAC FILTER، Firewall Settings، ALG، Port Forwarding، DMZ، UPnP، URL Filtering، Maintenance، DDNS، General، Ping، Update، TR069 و Iperf. صرف وجود منو تأیید عملکرد نیست. هیچ تست تشخیصی، تغییر تنظیمات، پشتیبان‌گیری، API مستقیم یا عملیات firmware انجام نشد. سطح Super Admin، مشخصات برد، بازیابی و کارکرد قابلیت‌ها همچنان نامعلوم است. مشاهده‌های پیشین مربوط به شکست ابزار تاریخی‌اند و با ورود موفق این نوبت جایگزین نشده‌اند.

## اکتشاف زنده تکمیلی

زمان میزبان: 2026-12-21 14:24 +03:30. ورود عادی در مرورگر مستقل موفق بود. در System → Maintenance عنوان‌های Syslog Download و Backup Configuration File Download و Restore Configuration File مشاهده شدند؛ هیچ فایلی دریافت یا بازیابی نشد. در System → Update صفحه Local Firmware Update با انتخاب فایل دیده شد؛ هیچ فایلی انتخاب یا نصب نشد. وجود این کنترل‌ها به معنی اثبات صحت خروجی، سازگاری یا بازیابی نیست.

در Voice Settings زیرمنوهای SIP Server و Digital Map و در Mobile Network صفحه Multi APN List با ستون‌های Class ID، VLAN ID، IP Type و LAN Access Mode مشاهده شد؛ صرف وجود ستون اثبات قابلیت عملی یا قابلیت تخصیص WAN نیست. Route Information صفحه و دکمه Refresh دارد؛ Refresh اجرا نشد.

فهرست منابع بارگذاری‌شده مرورگر شامل app.58c25a87.js، chunk-elementUI.7ee4a27d.js، chunk-libs.e8e08334.js، chunk-commons.629be065.js و چند chunk دیگر و همچنین tinymce و jtopo بود. فهرست منابع به تنهایی شاهد نام، روش یا اثر API نیست. ابزار مرورگر حاضر استخراج متن JavaScript یا ثبت درخواست‌های شبکه را ارائه نکرد؛ هیچ API مستقلی فراخوانی نشد. فهرست API تاریخی فقط ادعای تاریخی است.

CPU، RAM، Flash، kernel، baseband، Ethernet، firmware image، vendor stack، روش احراز بسته، bootloader و recovery مستقل از این مشاهده نامعلوم‌اند. زیرمنوهای تلفن و فرم انتخاب فایل صرفاً PRESENT_BUT_UNTESTED هستند. دستگاه تنها با رابط وب مشاهده شد؛ سازگاری OpenWrt یا اجرای HomeNet OS در دستگاه اثبات نشد.
