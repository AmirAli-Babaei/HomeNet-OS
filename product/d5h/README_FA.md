# اتصال‌دهنده D5H — Phase 5A

مقصد D5H-EA62 با build 130.4249.401.051 است. استفاده فعلی LAB_ONLY و مصنوعی است. عملیات مستقیم live در کاتالوگ بسته است تا اثر و schema واقعی مستقل ثبت شوند. اطلاعات ورود صرفاً پارامتر ورودی در زمان اجراست. Session در حافظه نگهداری و در خطای 401 یا 403 پاک می‌شود. هیچ مسیر پشتیبان یا Syslog از Adapter اجرا نمی‌شود.

برای اجرای نمونه، از ریشه پروژه:

```powershell
node --test product/d5h/adapter.test.cjs
node product/d5h/export.cjs --mock D5H_MOCK_SNAPSHOT.json
```

فایل خروجی باید جدید باشد. در پنل `product/index.html` بخش رابط‌ها و اینترنت آن را وارد کنید. برچسب D5H مصنوعی نمایش داده می‌شود. Core قرارداد قبلی را حفظ می‌کند و برداشت مصنوعی D5H را از OpenWrt/Linux تفکیک می‌کند. مسیر اعمال سیاست و موتور V4 همان مسیر قبلی است.

| قابلیت | وضعیت |
|---|---|
| Discovery و Authentication | IMPLEMENTED در mock، live UNVERIFIED |
| System Information, Network, Cellular, Signal | IMPLEMENTED در mock، schema واقعی UNVERIFIED |
| Band, Wi-Fi, LAN/DHCP, Traffic Statistics | UNVERIFIED؛ مسیر نامزد و پاسخ null تا زمان شناخت schema |
| Syslog, Backup | BLOCKED برای درخواست خودکار؛ فراداده تاریخی CONFIRMED و جدا از برداشت جاری |

## کار فریمور آفلاین

شواهد موجود در [معماری سخت‌افزار](../../reports/d5h/device-readonly-20261221T102108Z/D5H_HARDWARE_ARCHITECTURE.md) و [امکان‌سنجی OpenWrt](../../reports/d5h/device-readonly-20261221T102108Z/D5H_OPENWRT_FEASIBILITY.md) بازبینی شد. وجود preloader، boot/rootfs و sig در دو slot گزارش شده است. وضعیت slot فعال، سیاست امضا و fallback UNKNOWN است. وابستگی‌های CCCI، DPMAIF، firmware مودم، کالیبراسیون و NAND PMT مانع انتخاب target مستقل هستند. دریافت تصویر رسمی همسان، DTB/ABI و recovery اثبات‌شده پیش‌نیاز مسیر firmware است.

## اعتبارسنجی

- `node --test product/d5h/adapter.test.cjs`: 9 PASS، شامل نشست، انقضا، timeout، retry، ماسک، discovery، رد API و رقابت نشست.
- `node --test product/quota/allocation.test.cjs product/quota/verify.test.cjs`: 13 PASS.
- تست‌های Node V4 بدون browser: 46 PASS.
- اجرای export و normalize خروجی D5H: PASS. نمونه در `reports/d5h/phase5a-ui-20261221-150727/D5H_MOCK_SNAPSHOT.json`.
- آزمون مرورگر مستقل Edge آفلاین: وارد کردن snapshot و نمایش برچسب LAB ONLY و cellular بدون خطای JavaScript، PASS. runner کامل product/browser خروجی PASS و فایل export نداد؛ نتیجه آن INCONCLUSIVE است.
- بازبین مستقل: اشکالات تغییر mode، رقابت نشست و اعتبارسنجی snapshot گزارش و اصلاح شدند؛ تست رگرسیون اضافه شد.

بازگشت نرم‌افزاری با کنار گذاشتن پوشه `product/d5h` و حذف تغییرات کوچک import/script از `product/index.html`, `product/panel.js`, `product/browser.cjs` انجام می‌شود. پروژه Git نیست. قدم بعد ثبت schema واقعی و اثر endpointهای نمایشی از UI معمولی و تبدیل catalog به allowlist محدود بر اساس شواهد است.

## فیکسچرهای مصنوعی Mock (2026-12-26)

فایل `mock-fixtures.cjs` فیکسچرهای کاملاً مصنوعی و LAB_ONLY برای همهٔ ورودی‌های کاتالوگ است و `mock.cjs` از همان‌ها تغذیه می‌شود. مقادیر غیرحساس با مشاهدات فقط‌خواندنی پنل وب در `reports/d5h/webui-readonly-2026-12-25.md` هم‌خوان‌اند: اتصال هم‌زمان 5G NSA روی باند N78 و 4G روی B3/B7، چهار پروفایل Multi-APN (Class IDهای 0/1/7/8 و فقط Class 8 فعال)، Wi-Fi 6 دو بانده (5 GHz کانال 48/HT80 و 2.4 GHz کانال 11/HT20)، DHCP فعال با Lease ‏86400 ثانیه و رابط‌های مسیریابی `ccmni1` و `br-lan`.

- همهٔ ورودی‌ها `liveApproved: false` و `synthetic: true` دارند؛ فیکسچر هیچ تماس زنده‌ای را مجاز نمی‌کند و خواندن‌های با schema ناشناخته همچنان `null`/مسدود می‌مانند.
- هیچ شناسه یا راز واقعی وجود ندارد: نشانی‌ها فقط از پیشوندهای مستنداتی `192.0.2.0/24` و `198.51.100.0/24`، نام APNها `.example` و SSIDها با پیشوند `SYNTHETIC-` هستند؛ IMEI/IMSI/MSISDN/MAC/Serial/Cell ID/کلید Wi-Fi/گذرواژه ثبت نشده است.
- اعتبارسنجی: `node --test product/d5h/*.test.cjs` (شامل `mock-fixtures.test.cjs`).
