# مشخصات ذخیره‌ساز وضعیت و طرحواره SQLite در HomeNet OS

## ۰. شناسنامه سند

- **نام سند:** `STATE_STORE_FA.md`
- **موضوع:** State Store و SQLite Schema Spec
- **پروژه:** HomeNet OS
- **دامنه سخت‌افزاری:** فقط GreenPacket D5H-EA62 با نام کوتاه `D5H` و ZLT X28 با نام کوتاه `X28`
- **وضعیت:** `LAB_ONLY`
- **زبان:** فارسی، با شناسه‌های فنی انگلیسی
- **نوع سند:** مشخصات طراحی و آزمون؛ نه کد اجرایی و نه ادعای آماده‌بودن محصول
- **ممنوعیت:** هیچ نتیجه‌ای از این سند نباید بدون آزمون روی سخت‌افزار واقعی، ادعای پشتیبانی تولیدی از D5H یا X28 تلقی شود.
- **ممنوعیت دوم:** دستگاه‌های دیگر فقط مرجع پژوهشی‌اند و هدف پیاده‌سازی این مشخصات نیستند.

### برچسب‌های شواهد و تصمیم

در سراسر سند از برچسب‌های زیر استفاده می‌شود:

- `[LAB_ONLY]`: فقط برای محیط آزمایشگاهی و نمونه اولیه معتبر است.
- `[DECISION]`: تصمیم طراحی این سند؛ هنوز روی سخت‌افزار اثبات نشده است.
- `[SOURCE]`: ادعا یا الگو از منبع بیرونی آمده و نشانی آن در بخش منابع ثبت شده است.
- `[UNKNOWN-D5H]`: درباره D5H هنوز داده معتبر کافی نداریم.
- `[UNKNOWN-X28]`: درباره X28 هنوز داده معتبر کافی نداریم.
- `[MEASURE]`: باید با اندازه‌گیری روی دستگاه یا تصویر آزمایشی تعیین شود.
- `[MUST]`: الزام قطعی برای پیاده‌سازی سازگار با این مشخصات.
- `[MUST_NOT]`: رفتار ممنوع.
- `[SHOULD]`: توصیه قوی، مگر دلیل مستند خلاف آن وجود داشته باشد.
- `[TEST]`: مورد آزمون قابل اجرا یا قابل شبیه‌سازی.
- `[SECURITY]`: الزام امنیتی.
- `[RECOVERY]`: الزام بازیابی پس از خرابی، قطع برق یا ارتقا.

---

## ۱. هدف

`[DECISION]` HomeNet OS به یک ذخیره‌ساز وضعیت پایدار، قابل حسابرسی و قابل بازیابی نیاز دارد تا میان این چهار دسته داده تمایز روشن بگذارد:

1. **پیکربندی مطلوب** یا Desired State؛ چیزی که کاربر یا سیاست سیستم خواسته است.
2. **وضعیت مشاهده‌شده** یا Observed State؛ چیزی که عامل دستگاه از رابط‌ها، مودم و سرویس‌ها دیده است.
3. **وضعیت اجرایی گذرا** یا Runtime State؛ داده‌ای که پس از راه‌اندازی مجدد می‌تواند از نو ساخته شود.
4. **رویداد و حسابرسی** یا Event/Audit؛ سابقه تغییرها، خطاها و تصمیم‌های مهم.

هدف این سند تعریف موارد زیر است:

- فایل‌های پایگاه داده و محل نگهداری آن‌ها؛
- جداول، ستون‌ها، کلیدها، قیدها و نمایه‌ها؛
- قواعد تراکنش، هم‌زمانی و نویسنده واحد؛
- تنظیمات `PRAGMA`؛
- مهاجرت طرحواره و نسخه‌بندی؛
- پشتیبان‌گیری، بازیابی و ارتقا؛
- نگهداری، حذف داده قدیمی و سقف حجم؛
- حفاظت از داده حساس؛
- وظایف پیاده‌سازی؛
- آزمون‌های پذیرش، خرابی و قطع برق.

این سند عمداً موارد زیر را تعیین نمی‌کند:

- نشانی دقیق پارتیشن‌های D5H یا X28؛
- نوع فایل‌سیستم نهایی روی هر دستگاه؛
- روش فلش‌کردن یا بازگردانی کارخانه‌ای؛
- API نهایی داشبورد؛
- قالب نهایی بسته فریم‌ور؛
- رمزنگاری دیسک یا Secure Element، چون وجود و قابلیت آن‌ها `[UNKNOWN-D5H]` و `[UNKNOWN-X28]` است.

---

## ۲. اصول طراحی

### ۲.۱ تفکیک داده پایدار و گذرا

- `[MUST]` پیکربندی مطلوب، بازبینی پیکربندی، سهمیه و سابقه حسابرسی در پایگاه داده پایدار ذخیره شوند.
- `[MUST]` نمونه‌های پرتکرار سلامت، تأخیر و سیگنال سلولی در پایگاه داده جدا نگهداری شوند تا خرابی یا پرشدن آن‌ها پیکربندی اصلی را تهدید نکند.
- `[MUST_NOT]` وضعیت لحظه‌ای مانند PID، سوکت، قفل حافظه، جدول مسیریابی کرنل یا شمارنده خام رابط، منبع حقیقت پایدار تلقی شود.
- `[SHOULD]` داده گذرا در حافظه یا `tmpfs` باشد و پس از بوت از مشاهده واقعی بازسازی شود.

### ۲.۲ نویسنده واحد

- `[DECISION]` فقط سرویس مرکزی `homenet-state` حق نوشتن مستقیم در پایگاه داده پایدار را دارد.
- `[MUST]` داشبورد، CLI و عامل‌های شبکه از API داخلی یا صف فرمان استفاده کنند، نه اتصال نوشتنی مستقیم به SQLite.
- `[MUST]` خواننده‌های تشخیصی می‌توانند اتصال فقط‌خواندنی داشته باشند.
- دلیل: WAL چند خواننده و یک نویسنده هم‌زمان را پشتیبانی می‌کند، اما نویسنده‌های متعدد همچنان قفل، `SQLITE_BUSY` و تعارض منطقی ایجاد می‌کنند. `[SOURCE]`

### ۲.۳ منبع حقیقت یگانه برای پیکربندی

- `[MUST]` برای هر موجودیت پیکربندی فقط یک رکورد فعال وجود داشته باشد.
- `[MUST]` هر تغییر پیکربندی یک `config_revision` تازه بسازد.
- `[MUST]` اعمال پیکربندی با شماره بازبینی مشخص انجام شود تا تغییر هم‌زمان گم نشود.
- `[MUST_NOT]` فایل‌های پراکنده JSON، UCI و SQLite هم‌زمان منبع حقیقت یک تنظیم باشند.
- `[DECISION]` اگر در نمونه آزمایشگاهی از UCI استفاده شود، UCI فقط خروجی اعمال‌شده یا لایه سازگاری است؛ منبع حقیقت HomeNet OS همان State Store است.
- `[UNKNOWN-D5H]` وجود UCI سالم و قابل اتکا روی تصویر نهایی D5H اثبات نشده است.
- `[UNKNOWN-X28]` وجود UCI سالم و قابل اتکا روی تصویر نهایی X28 اثبات نشده است.

### ۲.۴ کمینه‌سازی نوشتن روی فلش

- `[MUST]` نمونه‌برداری پرتکرار نباید در پایگاه داده پیکربندی نوشته شود.
- `[MUST]` شمارنده مصرف با تجمیع دوره‌ای نوشته شود، نه به ازای هر بسته یا هر ثانیه بدون نیاز.
- `[SHOULD]` بازه پیش‌فرض تجمیع شمارنده در آزمایشگاه ۶۰ ثانیه باشد و `[MEASURE]` روی هر دو دستگاه از نظر فرسایش و دقت بررسی شود.
- `[MUST_NOT]` برای جبران نامشخص‌بودن فلش، `synchronous=OFF` در پایگاه داده پایدار استفاده شود.
- `[SOURCE]` در WAL، حالت `synchronous=NORMAL` ممکن است آخرین تراکنش‌های پس از آخرین همگام‌سازی را در قطع برق از دست بدهد، هرچند پایگاه داده سازگار می‌ماند؛ `FULL` دوام بیشتری می‌دهد و `OFF` می‌تواند به خرابی منجر شود.

### ۲.۵ زمان قابل اعتماد نیست

- `[MUST]` هر رویداد هم زمان دیواری و هم زمان یکنواختِ مدت روشن‌بودن دستگاه را، در صورت دسترسی، ثبت کند.
- `[MUST]` ترتیب منطقی رویدادها بر پایه شناسه افزایشی و `boot_id` باشد، نه فقط ساعت دیواری.
- `[MUST]` اگر ساعت دستگاه قبل از همگام‌سازی NTP نامعتبر است، پرچم `clock_trusted=0` ثبت شود.
- `[MUST_NOT]` حذف داده قدیمی فقط بر پایه ساعت نامطمئن انجام شود؛ سقف تعداد رکورد و حجم نیز لازم است.

### ۲.۶ رازها بیرون از State Store عمومی

- `[SECURITY]` گذرواژه، کلید خصوصی، توکن API، PIN سیم‌کارت و راز VPN نباید به‌صورت متن ساده در جداول عمومی ذخیره شوند.
- `[DECISION]` در طرحواره فقط ارجاع راز مانند `secret_ref` نگهداری می‌شود.
- `[UNKNOWN-D5H]` سازوکار امن نگهداری راز روی D5H مشخص نیست.
- `[UNKNOWN-X28]` سازوکار امن نگهداری راز روی X28 مشخص نیست.
- `[MUST_NOT]` تا تعیین سازوکار امن، در آزمایشگاه نیز راز واقعی کاربر وارد پایگاه داده نشود؛ فقط راز آزمایشی ساختگی مجاز است.

---

## ۳. معماری فایل‌ها

### ۳.۱ دو پایگاه داده

`[DECISION]` دو فایل SQLite جدا تعریف می‌شود:

| فایل | نقش | دوام موردنیاز | نرخ نوشتن |
|---|---|---:|---:|
| `state.db` | پیکربندی، سیاست، سهمیه، حسابرسی، وضعیت پایدار | زیاد | کم تا متوسط |
| `telemetry.db` | نمونه سلامت، سیگنال، تأخیر، رویداد پرتکرار | کم تا متوسط | متوسط تا زیاد |

دلایل جداسازی:

- پشتیبان `state.db` کوچک و معنادار می‌ماند.
- حذف و چرخش telemetry به پیکربندی آسیب نمی‌زند.
- تنظیم دوام دو فایل می‌تواند متفاوت باشد.
- خرابی telemetry نباید مانع بوت و اعمال پیکربندی شود.
- حجم‌سنجی و سقف‌گذاری هرکدام مستقل است.

### ۳.۲ مسیرهای آزمایشگاهی

`[LAB_ONLY]` مسیر منطقی پیشنهادی:

```text
/var/lib/homenet/state.db
/var/lib/homenet/state.db-wal
/var/lib/homenet/state.db-shm
/var/lib/homenet/telemetry.db
/var/lib/homenet/telemetry.db-wal
/var/lib/homenet/telemetry.db-shm
/var/lib/homenet/backups/
```

- `[MUST]` مسیر واقعی از پیکربندی سرویس خوانده شود و در کد ثابت فرض نشود.
- `[MEASURE]` روی D5H و X28 باید مشخص شود کدام مسیر روی ذخیره‌سازی پایدار، overlay یا RAM قرار می‌گیرد.
- `[MUST_NOT]` صرف وجود مسیر `/var/lib` به معنای پایداربودن آن روی هیچ‌یک از دو دستگاه فرض شود.
- `[SOURCE]` در الگوی OpenWrt، ریشه خواندنی و overlay نوشتنی از هم جدا هستند و ارتقا فقط فایل‌های فهرست‌شده برای نگهداری را حفظ می‌کند؛ بنابراین محل State Store باید صریحاً در سیاست پشتیبان و ارتقا ثبت شود.
- `[MUST]` اگر از overlay استفاده می‌شود، فایل‌های پایگاه داده و سیاست نگهداری آن‌ها در فهرست پشتیبان/ارتقا تعریف شوند.
- `[MUST_NOT]` فایل `-wal` هنگام کپی دستی نادیده گرفته شود؛ کپی فقط `state.db` در حالت WAL می‌تواند تراکنش‌های commitشده را از دست بدهد. `[SOURCE]`

### ۳.۳ مالکیت و مجوز

- `[SECURITY]` پوشه داده: مالک کاربر سرویس، مجوز `0700`.
- `[SECURITY]` فایل‌های `state.db` و پشتیبان: مجوز `0600`.
- `[SECURITY]` فایل‌های telemetry نیز پیش‌فرض `0600` باشند، چون ممکن است الگوی مصرف و حضور کاربر را آشکار کنند.
- `[MUST]` سرویس پس از ساخت فایل، مجوز را بررسی و در صورت امکان اصلاح کند.
- `[MUST_NOT]` پایگاه داده از طریق وب‌سرور به‌صورت فایل ایستا منتشر شود.

### ۳.۴ سقف حجم آزمایشگاهی

`[LAB_ONLY]` مقادیر آغازین، قابل تغییر پس از اندازه‌گیری:

| مورد | سقف آغازین |
|---|---:|
| `state.db` | ۳۲ MiB |
| WAL مربوط به state | ۴ MiB |
| `telemetry.db` | ۶۴ MiB |
| WAL مربوط به telemetry | ۸ MiB |
| مجموع پشتیبان‌های محلی | ۳۲ MiB |
| یک رکورد JSON | ۶۴ KiB |
| متن خطای ذخیره‌شده | ۴ KiB |

- `[MUST]` رسیدن به سقف telemetry باعث حذف قدیمی‌ترین داده غیرحیاتی شود، نه توقف سرویس اصلی.
- `[MUST]` رسیدن `state.db` به سقف، هشدار بحرانی و جلوگیری از رشد حسابرسی غیرضروری ایجاد کند؛ اما نباید بی‌صدا پیکربندی حذف شود.
- `[MEASURE]` سقف نهایی باید بر اساس فضای واقعی D5H و X28، نه حدس، تعیین شود.

---

## ۴. تنظیمات اتصال SQLite

### ۴.۱ اتصال `state.db`

`[DECISION]` توالی آغازین هر اتصال نوشتنی:

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
PRAGMA wal_autocheckpoint = 256;
PRAGMA journal_size_limit = 4194304;
PRAGMA application_id = 1213224258;
```

توضیح‌ها:

- `journal_mode=WAL` در سربرگ فایل پایدار می‌شود و خواننده و نویسنده را کمتر مسدود می‌کند. `[SOURCE]`
- `synchronous=FULL` برای پیکربندی و حسابرسی انتخاب شده است، چون نرخ نوشتن آن کم فرض می‌شود. `[DECISION]`
- `foreign_keys=ON` تنظیم هر اتصال است و باید در هر اتصال فعال شود. `[SOURCE]`
- `busy_timeout` فقط انتظار محدود می‌دهد و جای نویسنده واحد را نمی‌گیرد.
- `wal_autocheckpoint=256` با صفحه ۴KiB تقریباً آستانه ۱MiB می‌سازد؛ مقدار واقعی به اندازه صفحه وابسته است. `[MEASURE]`
- `application_id` باید پیش از انتشار آزمایشگاهی در رجیستری داخلی پروژه ثبت و از برخورد با برنامه دیگر بررسی شود.
- `[MUST]` نتیجه `journal_mode` خوانده و اگر `wal` نبود، خطای راه‌اندازی ثبت شود؛ ادامه خاموش ممنوع است.
- `[MUST]` نسخه SQLite با `sqlite_version()` در گزارش تشخیصی ثبت شود.

### ۴.۲ اتصال `telemetry.db`

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 2000;
PRAGMA temp_store = MEMORY;
PRAGMA wal_autocheckpoint = 512;
PRAGMA journal_size_limit = 8388608;
```

- `[DECISION]` از دست‌رفتن چند نمونه آخر telemetry در قطع برق پذیرفتنی است.
- `[MUST_NOT]` هیچ داده لازم برای تصمیم سهمیه یا صورتحساب فقط در telemetry نگهداری شود.
- `[MUST]` اگر telemetry خراب شد، سرویس باید بتواند آن را قرنطینه و فایل تازه بسازد، بدون حذف `state.db`.

### ۴.۳ اندازه صفحه و کدگذاری

- `[DECISION]` کدگذاری متن `UTF-8` است.
- `[SHOULD]` اندازه صفحه پیش‌فرض SQLite حفظ شود، مگر اندازه‌گیری خلاف آن را نشان دهد.
- `[MUST_NOT]` `page_size` روی پایگاه داده موجود بدون بازسازی و آزمون مهاجرت تغییر کند.
- `[MUST]` پشتیبانی از `STRICT` و JSON داخلی SQLite بر اساس نسخه واقعی کتابخانه روی D5H و X28 بررسی شود؛ تا آن زمان طرحواره نباید به آن‌ها وابسته باشد. `[MEASURE]`
- `[MUST]` ستون JSON به‌صورت `TEXT` با اعتبارسنجی برنامه‌ای ذخیره شود تا سازگاری نسخه‌ها بیشتر شود.

### ۴.۴ checkpoint

- `[SOURCE]` checkpoint صفحات WAL را به فایل اصلی برمی‌گرداند و با commit یکی نیست.
- `[MUST]` هنگام خاموشی کنترل‌شده، پس از توقف نویسنده‌ها `PRAGMA wal_checkpoint(TRUNCATE)` اجرا و نتیجه آن ثبت شود.
- `[SHOULD]` در کار عادی checkpoint خودکار کافی باشد.
- `[MUST]` پیش از پشتیبان فایلی خام، یا از Online Backup API استفاده شود یا checkpoint کامل و توقف نویسنده انجام گیرد.
- `[MUST_NOT]` فایل `-shm` به‌عنوان پشتیبان مستقل کپی یا بازگردانده شود.
- `[TEST]` خواننده طولانی نباید باعث رشد نامحدود WAL شود؛ سقف و هشدار لازم است.

---

## ۵. قراردادهای عمومی طرحواره

### ۵.۱ نام‌گذاری

- نام جدول و ستون: `snake_case` انگلیسی.
- کلید اصلی موجودیت پیکربندی: `TEXT` با UUID یا شناسه پایدار ساخته‌شده توسط سرویس.
- کلید رویداد افزایشی: `INTEGER PRIMARY KEY`.
- زمان دیواری: `INTEGER` به‌صورت Unix epoch milliseconds با پسوند `_ms`.
- مدت یکنواخت: `INTEGER` میلی‌ثانیه با پسوند `_mono_ms`.
- مقدار بولی: `INTEGER` با قید `CHECK (x IN (0,1))`.
- شمارنده بایت: `INTEGER` نامنفی.
- JSON: `TEXT` با پسوند `_json`.
- وضعیت‌های شمارشی: `TEXT` با قید `CHECK`.
- `[MUST_NOT]` برای پول، سهمیه یا بایت از `REAL` استفاده شود.
- `[MUST]` همه ستون‌های حساس به بازه، قید `CHECK` داشته باشند.

### ۵.۲ ستون‌های مشترک

موجودیت‌های پیکربندی دست‌کم این ستون‌ها را دارند:

```sql
id TEXT PRIMARY KEY,
created_at_ms INTEGER NOT NULL,
updated_at_ms INTEGER NOT NULL,
row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1),
deleted_at_ms INTEGER
```

- حذف نرم برای موجودیت ارجاع‌شده مجاز است.
- `[MUST]` هر به‌روزرسانی `row_version` را یک واحد افزایش دهد.
- `[MUST]` به‌روزرسانی مشروط به `row_version` قبلی باشد تا تعارض هم‌زمان آشکار شود.
- `[MUST_NOT]` شناسه موجودیت پس از حذف دوباره برای موجودیت دیگری استفاده شود.

### ۵.۳ یکپارچگی ارجاعی

- `[MUST]` کلید خارجی برای رابطه‌های واقعی تعریف شود.
- `[MUST]` حذف والدِ دارای فرزند فعال یا ممنوع باشد یا رفتار `ON DELETE` آن صریحاً مستند شود.
- `[SHOULD]` برای سابقه تاریخی، `ON DELETE RESTRICT` انتخاب شود.
- `[MUST]` پس از مهاجرت، `PRAGMA foreign_key_check` هیچ ردیفی برنگرداند.
- `[MUST]` پس از مهاجرت، `PRAGMA integrity_check` فقط `ok` برگرداند. `[SOURCE]`

---

## ۶. طرحواره `state.db`

### ۶.۱ جدول `meta`

نگهداری کلید/مقدارهای کوچک و نسخه‌های منطقی:

```sql
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value_text TEXT,
  value_int INTEGER,
  updated_at_ms INTEGER NOT NULL,
  CHECK ((value_text IS NULL) <> (value_int IS NULL))
);
```

کلیدهای مجاز آغازین:

- `schema_name`
- `installation_id`
- `device_model` با مقدار `D5H` یا `X28` یا `LAB_SIM`
- `created_by_version`
- `last_boot_id`
- `last_clean_shutdown`
- `config_revision`
- `telemetry_schema_revision`
- `backup_policy_version`

قواعد:

- `[MUST]` `installation_id` یک بار ساخته و در پشتیبان حفظ شود.
- `[MUST_NOT]` شماره سریال، IMEI، IMSI یا MAC کامل بدون نیاز مشخص در `meta` ذخیره شود.
- `[SECURITY]` شناسه‌های سخت‌افزاری در گزارش عمومی باید پوشانده شوند.

### ۶.۲ جدول `schema_migration`

```sql
CREATE TABLE schema_migration (
  version INTEGER PRIMARY KEY CHECK (version >= 1),
  name TEXT NOT NULL UNIQUE,
  checksum_sha256 TEXT NOT NULL,
  applied_at_ms INTEGER NOT NULL,
  app_version TEXT NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0)
);
```

- `[DECISION]` منبع اصلی نسخه طرحواره `PRAGMA user_version` است.
- `[SOURCE]` `user_version` عدد صحیح اختصاص‌یافته به برنامه در سربرگ فایل است و SQLite معنای آن را تفسیر نمی‌کند.
- جدول مهاجرت فقط تاریخچه و checksum می‌دهد و نباید با `user_version` ناسازگار شود.
- `[MUST]` هر مهاجرت و افزایش `user_version` در یک تراکنش انجام شوند. `[SOURCE]`

### ۶.۳ جدول `device_profile`

```sql
CREATE TABLE device_profile (
  id TEXT PRIMARY KEY,
  model TEXT NOT NULL CHECK (model IN ('D5H','X28','LAB_SIM')),
  display_name TEXT NOT NULL,
  hardware_revision TEXT,
  firmware_version TEXT,
  capability_json TEXT NOT NULL DEFAULT '{}',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1)
);
```

- `[MUST]` در هر نصب فقط یک پروفایل فعال وجود داشته باشد.
- `[MUST_NOT]` قابلیت اثبات‌نشده D5H یا X28 در `capability_json` به‌صورت قطعی ثبت شود.
- هر قابلیت باید وضعیت `unknown`، `measured`، `supported` یا `unsupported` و منبع شواهد داشته باشد.
- نمونه ساختار منطقی قابلیت: نام، وضعیت، روش سنجش، زمان سنجش و نسخه فریم‌ور.

### ۶.۴ جدول `wan_link`

تعریف منطقی هر مسیر WAN، مستقل از نام لحظه‌ای رابط کرنل:

```sql
CREATE TABLE wan_link (
  id TEXT PRIMARY KEY,
  device_profile_id TEXT NOT NULL REFERENCES device_profile(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('cellular','ethernet','wifi_client','usb_tether','lab_virtual')),
  display_name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  priority INTEGER NOT NULL DEFAULT 100 CHECK (priority BETWEEN 1 AND 1000),
  weight INTEGER NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 100),
  interface_hint TEXT,
  modem_slot TEXT,
  apn TEXT,
  secret_ref TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1),
  deleted_at_ms INTEGER,
  UNIQUE (device_profile_id, display_name)
);
```

قواعد:

- `[MUST]` `interface_hint` فقط راهنما است و هویت پایدار لینک نیست.
- `[MUST]` تغییر نام رابط پس از بوت نباید رکورد تازه یا گم‌شدن سهمیه بسازد.
- `[MUST_NOT]` PIN یا گذرواژه APN در `config_json` قرار گیرد؛ فقط `secret_ref` مجاز است.
- `[UNKNOWN-D5H]` تعداد مسیرهای هم‌زمان و معنای slot در D5H نیازمند سنجش است.
- `[UNKNOWN-X28]` تعداد مسیرهای هم‌زمان و معنای slot در X28 نیازمند سنجش است.

### ۶.۵ جدول `wan_observed_state`

آخرین وضعیت مشاهده‌شده هر لینک؛ فقط یک ردیف برای هر لینک:

```sql
CREATE TABLE wan_observed_state (
  wan_link_id TEXT PRIMARY KEY REFERENCES wan_link(id) ON DELETE CASCADE,
  boot_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('unknown','down','probing','up','degraded','disabled','error')),
  interface_name TEXT,
  ipv4_address TEXT,
  ipv6_prefix TEXT,
  gateway TEXT,
  dns_json TEXT NOT NULL DEFAULT '[]',
  latency_ms INTEGER CHECK (latency_ms IS NULL OR latency_ms >= 0),
  loss_ppm INTEGER CHECK (loss_ppm IS NULL OR loss_ppm BETWEEN 0 AND 1000000),
  observed_at_ms INTEGER NOT NULL,
  observed_mono_ms INTEGER NOT NULL CHECK (observed_mono_ms >= 0),
  clock_trusted INTEGER NOT NULL CHECK (clock_trusted IN (0,1)),
  detail_json TEXT NOT NULL DEFAULT '{}'
);
```

- `[MUST]` پس از بوت تازه، وضعیت قبلی با `boot_id` متفاوت نباید «فعلی» نمایش داده شود.
- `[SHOULD]` ابتدای بوت همه لینک‌ها `unknown` شوند تا مشاهده تازه برسد.
- `[MUST_NOT]` نشانی IP عمومی کاربر در گزارش خطای عمومی بدون پوشاندن منتشر شود.

### ۶.۶ جدول `policy_rule`

```sql
CREATE TABLE policy_rule (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 100000),
  match_json TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('allow','deny','route','mark','limit')),
  target_wan_link_id TEXT REFERENCES wan_link(id) ON DELETE RESTRICT,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1),
  deleted_at_ms INTEGER,
  CHECK (action <> 'route' OR target_wan_link_id IS NOT NULL)
);
```

- `[MUST]` `match_json` پیش از ذخیره با طرحواره نسخه‌دار اعتبارسنجی شود.
- `[MUST]` اولویت تکراری یا با قاعده قطعی حل شود یا رد شود؛ رفتار نامشخص ممنوع است.
- `[MUST_NOT]` عبارت خام shell یا دستور اجرایی در سیاست ذخیره شود.

### ۶.۷ جدول `quota_bucket`

```sql
CREATE TABLE quota_bucket (
  id TEXT PRIMARY KEY,
  wan_link_id TEXT NOT NULL REFERENCES wan_link(id) ON DELETE RESTRICT,
  period_kind TEXT NOT NULL CHECK (period_kind IN ('daily','weekly','monthly','custom')),
  period_start_ms INTEGER NOT NULL,
  period_end_ms INTEGER NOT NULL,
  limit_bytes INTEGER CHECK (limit_bytes IS NULL OR limit_bytes >= 0),
  warning_percent INTEGER NOT NULL DEFAULT 80 CHECK (warning_percent BETWEEN 1 AND 100),
  hard_stop INTEGER NOT NULL DEFAULT 0 CHECK (hard_stop IN (0,1)),
  timezone_name TEXT NOT NULL DEFAULT 'Asia/Tehran',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1),
  CHECK (period_end_ms > period_start_ms),
  UNIQUE (wan_link_id, period_kind, period_start_ms)
);
```

- `[MUST]` منطقه زمانی دوره صریح باشد و از ساعت دستگاه حدس زده نشود.
- `[MUST]` تغییر ساعت یا NTP نباید دوره گذشته را بازنویسی کند.
- `[SHOULD]` دوره سفارشی نیز مرز شروع و پایان قطعی داشته باشد.

### ۶.۸ جدول `usage_counter`

```sql
CREATE TABLE usage_counter (
  quota_bucket_id TEXT NOT NULL REFERENCES quota_bucket(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('rx','tx')),
  bytes_total INTEGER NOT NULL DEFAULT 0 CHECK (bytes_total >= 0),
  last_raw_counter INTEGER CHECK (last_raw_counter IS NULL OR last_raw_counter >= 0),
  last_boot_id TEXT,
  last_sample_mono_ms INTEGER CHECK (last_sample_mono_ms IS NULL OR last_sample_mono_ms >= 0),
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (quota_bucket_id, direction)
);
```

قواعد شمارنده:

- `[MUST]` کاهش شمارنده خام به معنای مصرف منفی نیست؛ باید reset، سرریز یا تعویض رابط تشخیص داده شود.
- `[MUST]` اگر `boot_id` عوض شده و شمارنده خام از نو شروع شده، مبنای تازه ثبت شود.
- `[MUST]` افزایش مصرف و به‌روزرسانی مبنای خام در یک تراکنش انجام شود.
- `[MUST_NOT]` با هر نمونه، ردیف تاریخی تازه در `state.db` ساخته شود.
- `[TEST]` سرریز ۳۲بیتی و ۶۴بیتی، reset رابط و قطع برق میان دو تجمیع باید شبیه‌سازی شود.

### ۶.۹ جدول `config_revision`

```sql
CREATE TABLE config_revision (
  revision INTEGER PRIMARY KEY CHECK (revision >= 1),
  parent_revision INTEGER REFERENCES config_revision(revision) ON DELETE RESTRICT,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  snapshot_sha256 TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  clock_trusted INTEGER NOT NULL CHECK (clock_trusted IN (0,1))
);
```

- `[DECISION]` snapshot کامل پیکربندی برای آزمایشگاه ساده‌تر و قابل بازیابی‌تر از diff پیچیده است.
- `[MUST]` snapshot نباید راز متن ساده داشته باشد.
- `[MUST]` checksum روی نمایش canonical همان snapshot محاسبه شود.
- `[SHOULD]` فقط تعداد محدودی بازبینی، مثلاً ۵۰ بازبینی آخر، نگه داشته شود؛ بازبینی فعال و بازبینی پشتیبان نباید حذف شوند.
- `[MEASURE]` اندازه snapshot واقعی روی پیکربندی کامل D5H و X28 سنجیده شود.

### ۶.۱۰ جدول `apply_job`

```sql
CREATE TABLE apply_job (
  id TEXT PRIMARY KEY,
  config_revision INTEGER NOT NULL REFERENCES config_revision(revision) ON DELETE RESTRICT,
  state TEXT NOT NULL CHECK (state IN ('queued','validating','applying','verifying','succeeded','failed','rolled_back','cancelled')),
  requested_by TEXT NOT NULL,
  requested_at_ms INTEGER NOT NULL,
  started_at_ms INTEGER,
  finished_at_ms INTEGER,
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  error_code TEXT,
  error_detail TEXT,
  CHECK (finished_at_ms IS NULL OR started_at_ms IS NULL OR finished_at_ms >= started_at_ms)
);
```

- `[MUST]` در هر لحظه حداکثر یک job در حالت‌های `validating`، `applying` یا `verifying` باشد؛ این قید در لایه سرویس و در صورت امکان با نمایه یکتای جزئی اجرا شود.
- `[MUST]` پس از قطع برق در میانه اعمال، job نیمه‌کاره هنگام بوت `failed` یا نیازمند بررسی علامت بخورد، نه `succeeded`.
- `[MUST]` بازگشت به بازبینی قبلی یک job تازه بسازد و سابقه را پاک نکند.

### ۶.۱۱ جدول `audit_log`

```sql
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  boot_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  config_revision INTEGER REFERENCES config_revision(revision) ON DELETE SET NULL,
  result TEXT NOT NULL CHECK (result IN ('success','denied','failed')),
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at_ms INTEGER NOT NULL,
  created_mono_ms INTEGER NOT NULL CHECK (created_mono_ms >= 0),
  clock_trusted INTEGER NOT NULL CHECK (clock_trusted IN (0,1))
);
```

- `[SECURITY]` ورود موفق/ناموفق، تغییر سیاست، تغییر سهمیه، پشتیبان و بازیابی باید حسابرسی شوند.
- `[MUST_NOT]` گذرواژه، توکن، PIN یا کلید در `detail_json` ثبت شود.
- `[SHOULD]` حسابرسی حداقل ۹۰ روز یا ۲۰٬۰۰۰ رکورد، هرکدام زودتر به سقف حجم برسد، نگه داشته شود؛ مقدار نهایی `[MEASURE]` است.

### ۶.۱۲ جدول `event_log`

```sql
CREATE TABLE event_log (
  id INTEGER PRIMARY KEY,
  boot_id TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('debug','info','warning','error','critical')),
  category TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  message_key TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at_ms INTEGER NOT NULL,
  created_mono_ms INTEGER NOT NULL CHECK (created_mono_ms >= 0),
  clock_trusted INTEGER NOT NULL CHECK (clock_trusted IN (0,1))
);
```

- `[MUST]` متن نمایشی فارسی از `message_key` ساخته شود و متن خام خطای سیستم فقط در جزئیات محدود ذخیره شود.
- `[MUST_NOT]` رویداد debug پرتکرار در `state.db` انباشته شود.
- `[SHOULD]` رویدادهای عملیاتی مهم در state و نمونه‌های پرتکرار در telemetry باشند.

### ۶.۱۳ جدول `backup_manifest`

```sql
CREATE TABLE backup_manifest (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('manual','automatic','pre_migration','pre_upgrade','export')),
  file_name TEXT NOT NULL UNIQUE,
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  config_revision INTEGER,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  sha256 TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  verified_at_ms INTEGER,
  state TEXT NOT NULL CHECK (state IN ('creating','ready','verified','failed','deleted'))
);
```

- `[MUST]` پشتیبان فقط پس از بررسی checksum و `integrity_check` روی کپی، `verified` شود.
- `[MUST_NOT]` مسیر مطلق یا نام فایل حاوی `../` از ورودی کاربر پذیرفته شود.
- `[SECURITY]` خروجی پشتیبان باید هشدار روشن داشته باشد که شامل پیکربندی شبکه و داده حساس عملیاتی است.

### ۶.۱۴ جدول `service_state`

```sql
CREATE TABLE service_state (
  service_name TEXT PRIMARY KEY,
  desired_state TEXT NOT NULL CHECK (desired_state IN ('enabled','disabled')),
  observed_state TEXT NOT NULL CHECK (observed_state IN ('unknown','stopped','starting','running','degraded','failed')),
  boot_id TEXT,
  last_change_at_ms INTEGER NOT NULL,
  last_error_code TEXT,
  detail_json TEXT NOT NULL DEFAULT '{}'
);
```

- نمونه سرویس‌ها: `dns`، `dhcp`، `firewall`، `vpn`، `qos` و `cellular_monitor`.
- `[MUST]` وضعیت مطلوب و مشاهده‌شده جدا بمانند.
- `[MUST_NOT]` `running` بودن فرایند به‌تنهایی نشانه سلامت عملکردی سرویس تلقی شود.

---

## ۷. طرحواره `telemetry.db`

### ۷.۱ جدول `health_sample`

```sql
CREATE TABLE health_sample (
  id INTEGER PRIMARY KEY,
  boot_id TEXT NOT NULL,
  wan_link_id TEXT NOT NULL,
  sampled_at_ms INTEGER NOT NULL,
  sampled_mono_ms INTEGER NOT NULL CHECK (sampled_mono_ms >= 0),
  state TEXT NOT NULL,
  latency_ms INTEGER CHECK (latency_ms IS NULL OR latency_ms >= 0),
  jitter_ms INTEGER CHECK (jitter_ms IS NULL OR jitter_ms >= 0),
  loss_ppm INTEGER CHECK (loss_ppm IS NULL OR loss_ppm BETWEEN 0 AND 1000000),
  rx_bytes_raw INTEGER CHECK (rx_bytes_raw IS NULL OR rx_bytes_raw >= 0),
  tx_bytes_raw INTEGER CHECK (tx_bytes_raw IS NULL OR tx_bytes_raw >= 0),
  detail_json TEXT NOT NULL DEFAULT '{}'
);
```

- `[DECISION]` در telemetry کلید خارجی به `state.db` وجود ندارد، چون فایل‌ها جدا هستند؛ `wan_link_id` ارجاع منطقی است.
- `[MUST]` حذف لینک نباید نیازمند بازکردن هم‌زمان هر دو فایل برای سازگاری حیاتی باشد.

### ۷.۲ جدول `cellular_sample`

```sql
CREATE TABLE cellular_sample (
  id INTEGER PRIMARY KEY,
  boot_id TEXT NOT NULL,
  wan_link_id TEXT NOT NULL,
  sampled_at_ms INTEGER NOT NULL,
  sampled_mono_ms INTEGER NOT NULL CHECK (sampled_mono_ms >= 0),
  technology TEXT,
  band TEXT,
  rsrp_dbm INTEGER,
  rsrq_db INTEGER,
  sinr_db INTEGER,
  cell_id_hash TEXT,
  registration_state TEXT,
  detail_json TEXT NOT NULL DEFAULT '{}'
);
```

- `[MUST]` واحد هر مقدار در نام ستون یا مستندات API روشن باشد.
- `[MUST_NOT]` مقدار ناموجود با صفر جعل شود؛ `NULL` درست است.
- `[SECURITY]` شناسه سلول خام می‌تواند مکان تقریبی را آشکار کند؛ در خروجی عمومی hash یا حذف شود.
- `[UNKNOWN-D5H]` دسترسی پایدار به RSRP/RSRQ/SINR در D5H اثبات نشده است.
- `[UNKNOWN-X28]` دسترسی پایدار به RSRP/RSRQ/SINR در X28 اثبات نشده است.

### ۷.۳ جدول `telemetry_rollup_hourly`

```sql
CREATE TABLE telemetry_rollup_hourly (
  wan_link_id TEXT NOT NULL,
  hour_start_ms INTEGER NOT NULL,
  sample_count INTEGER NOT NULL CHECK (sample_count >= 0),
  latency_avg_ms INTEGER,
  latency_p95_ms INTEGER,
  loss_avg_ppm INTEGER,
  rx_bytes INTEGER NOT NULL DEFAULT 0 CHECK (rx_bytes >= 0),
  tx_bytes INTEGER NOT NULL DEFAULT 0 CHECK (tx_bytes >= 0),
  PRIMARY KEY (wan_link_id, hour_start_ms)
);
```

- `[SHOULD]` داده خام کوتاه‌مدت و تجمیع ساعتی بلندمدت‌تر نگه داشته شود.
- `[MUST]` تجمیع نباید جای شمارنده رسمی سهمیه در `state.db` را بگیرد.

### ۷.۴ نمایه‌های telemetry

```sql
CREATE INDEX idx_health_link_time
  ON health_sample(wan_link_id, sampled_at_ms DESC);
CREATE INDEX idx_cellular_link_time
  ON cellular_sample(wan_link_id, sampled_at_ms DESC);
CREATE INDEX idx_health_boot_mono
  ON health_sample(boot_id, sampled_mono_ms);
```

- `[MUST]` هر نمایه با پرس‌وجوی واقعی توجیه شود؛ نمایه اضافی هزینه نوشتن و حجم دارد.
- `[TEST]` با `EXPLAIN QUERY PLAN` بررسی شود پرس‌وجوی داشبورد اسکن کامل جدول انجام نمی‌دهد.

---

## ۸. نمایه‌های `state.db`

```sql
CREATE INDEX idx_wan_link_enabled_priority
  ON wan_link(enabled, priority)
  WHERE deleted_at_ms IS NULL;

CREATE INDEX idx_policy_enabled_priority
  ON policy_rule(enabled, priority)
  WHERE deleted_at_ms IS NULL;

CREATE INDEX idx_audit_created
  ON audit_log(created_at_ms DESC);

CREATE INDEX idx_audit_entity
  ON audit_log(entity_type, entity_id, created_at_ms DESC);

CREATE INDEX idx_event_created
  ON event_log(created_at_ms DESC);

CREATE INDEX idx_event_category_created
  ON event_log(category, created_at_ms DESC);

CREATE INDEX idx_apply_job_state_created
  ON apply_job(state, requested_at_ms);

CREATE INDEX idx_quota_link_period
  ON quota_bucket(wan_link_id, period_start_ms, period_end_ms);
```

- `[MUST]` نمایه جزئی فقط اگر نسخه SQLite هدف آن را پشتیبانی کند استفاده شود؛ در غیر این صورت نمایه عادی جایگزین شود. `[MEASURE]`
- `[MUST_NOT]` روی ستون JSON بدون پرس‌وجوی اثبات‌شده نمایه ساخته شود.

---

## ۹. قواعد تراکنش و هم‌زمانی

### ۹.۱ آغاز تراکنش نوشتنی

- `[MUST]` تغییر چندجدولی با `BEGIN IMMEDIATE` آغاز شود تا قفل نوشتن زود گرفته شود.
- `[SOURCE]` الگوی مهاجرت امن نیز گرفتن زودهنگام رزرو نوشتن و اجرای تغییر و نسخه در یک تراکنش را توصیه می‌کند.
- `[MUST]` خواندن، اعتبارسنجی، نوشتن، حسابرسی و افزایش بازبینیِ یک تغییر پیکربندی در یک تراکنش باشند.
- `[MUST]` در خطا `ROLLBACK` کامل انجام شود؛ commit جزئی ممنوع است.
- `[MUST_NOT]` داخل تراکنش عملیات شبکه، اجرای shell، خواب طولانی یا انتظار کاربر انجام شود.

### ۹.۲ کنترل هم‌زمانی خوش‌بینانه

الگوی به‌روزرسانی:

```sql
UPDATE wan_link
SET display_name = ?, row_version = row_version + 1, updated_at_ms = ?
WHERE id = ? AND row_version = ? AND deleted_at_ms IS NULL;
```

- اگر تعداد ردیف تغییرکرده صفر بود، پاسخ تعارض `409` یا خطای داخلی معادل برگردد.
- `[MUST_NOT]` تعارض با بازنویسی خاموش حل شود.
- `[MUST]` داشبورد پس از تعارض، نسخه تازه را بخواند و تفاوت را به کاربر نشان دهد.

### ۹.۳ صف فرمان

- `[DECISION]` همه فرمان‌های نوشتنی از صف درون‌حافظه‌ای نویسنده واحد عبور می‌کنند.
- `[MUST]` صف سقف داشته باشد و در سرریز، خطای روشن `busy` برگرداند.
- `[SHOULD]` فرمان‌های خواندنی از اتصال فقط‌خواندنی جدا پاسخ داده شوند.
- `[MUST]` اولویت فرمان توقف اضطراری و بازگشت پیکربندی از نمونه‌برداری telemetry بیشتر باشد.

### ۹.۴ `SQLITE_BUSY`

- `[MUST]` خطای busy با backoff محدود و jitter دوباره تلاش شود.
- `[MUST_NOT]` حلقه بی‌نهایت retry وجود داشته باشد.
- `[MUST]` پس از سقف تلاش، رویداد هشدار با مدت انتظار ثبت شود.
- `[TEST]` خواننده طولانی، نویسنده دومِ ممنوع و checkpoint هم‌زمان شبیه‌سازی شوند.

---

## ۱۰. مهاجرت طرحواره

### ۱۰.۱ نسخه‌بندی

- نسخه آغازین آزمایشگاهی: `user_version = 1`.
- `[MUST]` مهاجرت‌ها فایل یا واحدهای تغییرناپذیر و مرتب باشند: `0001`، `0002` و مانند آن.
- `[MUST_NOT]` مهاجرت منتشرشده ویرایش شود؛ اصلاح فقط با مهاجرت تازه انجام می‌شود.
- `[MUST]` checksum هر مهاجرت در `schema_migration` ثبت شود.
- `[MUST]` اگر `user_version` از نسخه پشتیبانی‌شده برنامه بزرگ‌تر بود، سرویس در حالت فقط‌خواندنی تشخیصی یا توقف امن قرار گیرد و داده را downgrade نکند.

### ۱۰.۲ روند هر مهاجرت

1. خواندن `user_version` و نسخه SQLite؛
2. بررسی فضای آزاد؛
3. ساخت پشتیبان `pre_migration` با Online Backup API؛
4. بررسی پشتیبان؛
5. آغاز `BEGIN IMMEDIATE`؛
6. اجرای دقیقاً یک گام مهاجرت؛
7. ثبت `schema_migration`؛
8. تنظیم `PRAGMA user_version = N` در همان تراکنش؛
9. اجرای `foreign_key_check` پیش از commit در صورت تغییر ساختاری؛
10. `COMMIT`؛
11. اجرای `integrity_check` پس از پایان همه گام‌ها؛
12. ثبت رویداد و حسابرسی.

`[SOURCE]` تغییر `foreign_keys` داخل تراکنش اثر ندارد؛ در بازسازی جدول باید پیش از تراکنش خاموش و پس از commit روشن شود و پیش از commit بررسی کلید خارجی انجام گیرد.

### ۱۰.۳ بازسازی جدول

برای تغییر نوع ستون، قید یا کلید خارجی:

1. تعریف نمایه‌ها، triggerها و viewهای وابسته ذخیره شود؛
2. `foreign_keys=OFF` بیرون تراکنش تنظیم شود؛
3. تراکنش نوشتنی آغاز شود؛
4. جدول تازه با نام موقت ساخته شود؛
5. ستون‌ها صریح و با تبدیل مستند کپی شوند؛
6. جدول قدیمی حذف و جدول تازه rename شود؛
7. نمایه و trigger بازسازی شوند؛
8. `foreign_key_check` اجرا شود؛
9. در صورت خطا rollback شود؛
10. پس از commit، `foreign_keys=ON` بازگردد.

- `[MUST_NOT]` جدول `sqlite_schema` مستقیم ویرایش شود.
- `[MUST]` مهاجرت از هر نسخه منتشرشده قبلی آزمایشگاهی آزمون شود، نه فقط نسخه بلافاصله قبل.

### ۱۰.۴ داده اولیه

- `[MUST]` ساخت پایگاه داده تازه و مهاجرت پایگاه داده قدیمی در پایان به طرحواره یکسان برسند.
- `[MUST]` داده اولیه D5H و X28 فقط بر اساس قابلیت اندازه‌گیری‌شده متفاوت باشد.
- `[MUST_NOT]` نام رابط یا قابلیت یک دستگاه به دستگاه دیگر تعمیم داده شود.

---

## ۱۱. پشتیبان‌گیری و بازیابی

### ۱۱.۱ ساخت پشتیبان

- `[MUST]` روش اصلی Online Backup API یا فرمان معادل SQLite باشد، نه کپی ساده فایل در حال نوشتن.
- `[SOURCE]` پیش از مهاجرت مخرب یا یک‌طرفه، پشتیبان آگاه از پایگاه داده یا کپی در وضعیت ساکن لازم است.
- `[MUST]` نام فایل شامل زمان، نسخه طرحواره و بخش کوتاهی از checksum باشد، اما اطلاعات شخصی نداشته باشد.
- `[MUST]` پس از ساخت، اندازه و SHA-256 محاسبه شود.
- `[MUST]` کپی پشتیبان با اتصال فقط‌خواندنی باز و `integrity_check` و `foreign_key_check` روی آن اجرا شود.
- `[SHOULD]` دست‌کم سه پشتیبان آماده نگه داشته شود: پیش از مهاجرت، روزانه و دستیِ قفل‌شده توسط کاربر.

### ۱۱.۲ بازیابی

روند امن:

1. اعتبارسنجی قالب، اندازه، checksum و نسخه طرحواره؛
2. ساخت پشتیبان از وضعیت فعلی؛
3. توقف نویسنده و job فعال؛
4. checkpoint فایل فعلی؛
5. جایگزینی اتمی فایل در همان فایل‌سیستم با rename؛
6. حذف یا قرنطینه WAL/SHM قدیمیِ ناسازگار طبق روند آزمون‌شده؛
7. بازکردن اتصال تازه و اجرای PRAGMAها؛
8. اجرای مهاجرت لازم؛
9. بررسی یکپارچگی؛
10. علامت‌گذاری وضعیت مشاهده‌شده به‌عنوان `unknown`؛
11. ساخت بازبینی و حسابرسی بازیابی؛
12. اعمال کنترل‌شده پیکربندی.

- `[MUST_NOT]` بازیابی روی فایل فعالِ باز انجام شود.
- `[MUST_NOT]` پشتیبان D5H بدون تبدیل و هشدار روی X28 یا برعکس اعمال شود.
- `[MUST]` اگر مدل دستگاه پشتیبان با دستگاه فعلی ناسازگار است، بازیابی پیش‌فرض رد شود.
- `[LAB_ONLY]` انتقال میان D5H و X28 فقط برای پژوهش و با حذف شناسه‌های وابسته به سخت‌افزار مجاز است.

### ۱۱.۳ ارتقای سیستم

- `[SOURCE]` در الگوی sysupgrade، فقط فایل‌های مشخص‌شده حفظ می‌شوند و بقیه فایل‌سیستم می‌تواند از دست برود.
- `[MUST]` مسیر State Store در فهرست نگهداری ارتقا ثبت و با آزمون ارتقای واقعی بررسی شود.
- `[MUST]` پیش از ارتقا پشتیبان قابل دانلود ساخته شود.
- `[MUST]` پس از ارتقا، نسخه طرحواره و یکپارچگی پیش از اعمال سیاست بررسی شود.
- `[UNKNOWN-D5H]` رفتار ارتقا و overlay در D5H نیازمند اثبات است.
- `[UNKNOWN-X28]` رفتار ارتقا و overlay در X28 نیازمند اثبات است.

---

## ۱۲. نگهداری و پاک‌سازی

### ۱۲.۱ سیاست آغازین

| داده | نگهداری خام آغازین |
|---|---:|
| `health_sample` | ۷ روز |
| `cellular_sample` | ۷ روز |
| تجمیع ساعتی | ۱۸۰ روز |
| `event_log` عادی | ۳۰ روز |
| `audit_log` | ۹۰ روز |
| `config_revision` | ۵۰ بازبینی آخر |
| `apply_job` | ۹۰ روز |
| پشتیبان خودکار | ۷ نسخه |

- همه مقادیر `[LAB_ONLY]` و `[MEASURE]` هستند.
- `[MUST]` پاک‌سازی دسته‌ای و محدود انجام شود تا قفل نوشتن طولانی نشود.
- `[SHOULD]` هر دسته حداکثر ۱۰۰۰ ردیف حذف کند و میان دسته‌ها به نویسنده اصلی فرصت دهد.
- `[MUST]` پاک‌سازی بر اساس هم زمان و هم سقف تعداد/حجم انجام شود.

### ۱۲.۲ `VACUUM` و `ANALYZE`

- `[MUST_NOT]` `VACUUM` کامل در مسیر عادی و پرتکرار اجرا شود.
- `[SHOULD]` `PRAGMA optimize` در بازه نگهداری کنترل‌شده اجرا شود.
- `[MUST]` پیش از `VACUUM` فضای آزاد دست‌کم دو برابر اندازه پایگاه داده بررسی شود، مگر روش دیگری آزمون شده باشد.
- `[TEST]` `VACUUM` روی کپی پرحجم و در فضای محدود شبیه‌سازی شود.
- `[MUST]` اگر auto-vacuum انتخاب می‌شود، اثر آن بر مهاجرت و حجم از ابتدا آزمون شود؛ تغییر بعدی آن ساده فرض نشود.

### ۱۲.۳ پرشدن دیسک

- `[MUST]` سرویس پیش از نوشتن‌های بزرگ فضای آزاد را بررسی کند.
- `[MUST]` در کمبود فضا، telemetry و رویداد debug نخست متوقف یا حذف شوند.
- `[MUST]` تغییر پیکربندی در نبود فضای کافی با خطای روشن رد شود و نیمه‌کاره اعمال نشود.
- `[MUST]` هشدار پرشدن overlay در داشبورد و `event_log` ثبت شود، اگر هنوز امکان نوشتن هست.
- `[TEST]` فایل‌سیستم پر، فقط‌خواندنی و ناپدیدشدن مسیر داده شبیه‌سازی شود.

---

## ۱۳. امنیت و حریم خصوصی

- `[SECURITY]` همه پرس‌وجوها پارامتری باشند؛ ساخت SQL با ورودی کاربر ممنوع است.
- `[SECURITY]` نام جدول و ستون از فهرست مجاز داخلی بیاید، نه ورودی آزاد.
- `[SECURITY]` خروجی تشخیصی باید IP عمومی، MAC، IMEI، IMSI، شماره تلفن، نام شبکه خصوصی و شناسه سلول را بپوشاند.
- `[SECURITY]` پشتیبان دانلودشده باید با هشدار حساسیت و در صورت امکان رمزگذاری با گذرواژه کاربر همراه شود؛ الگوریتم نهایی در سند جدا تعیین می‌شود.
- `[MUST_NOT]` کلید رمزگذاری پشتیبان داخل همان پشتیبان ذخیره شود.
- `[MUST]` دسترسی خواندنی تشخیصی نیز احراز هویت و حسابرسی داشته باشد.
- `[MUST]` حذف کارخانه‌ای باید `state.db`، telemetry، پشتیبان محلی و رازهای ارجاع‌شده را طبق سیاست روشن حذف کند.
- `[UNKNOWN-D5H]` حذف امن روی فلش D5H و رفتار wear-leveling آن مشخص نیست؛ ادعای پاک‌سازی فیزیکی قطعی ممنوع است.
- `[UNKNOWN-X28]` حذف امن روی فلش X28 و رفتار wear-leveling آن مشخص نیست؛ ادعای پاک‌سازی فیزیکی قطعی ممنوع است.

---

## ۱۴. مشاهده‌پذیری

سرویس باید این سنجه‌ها را بدون افشای داده حساس ارائه کند:

- نسخه SQLite؛
- `user_version` هر دو پایگاه داده؛
- اندازه فایل اصلی و WAL؛
- زمان آخرین checkpoint موفق؛
- تعداد و مدت `SQLITE_BUSY`؛
- مدت تراکنش نوشتنی؛
- تعداد ردیف جداول اصلی؛
- زمان آخرین پشتیبان verified؛
- نتیجه آخرین `integrity_check`؛
- فضای آزاد مسیر داده؛
- شمار خطای مهاجرت و بازیابی.

- `[MUST]` سنجه‌ها خودشان باعث نوشتن پرتکرار در `state.db` نشوند.
- `[SHOULD]` گزارش سلامت با برچسب مدل `D5H`، `X28` یا `LAB_SIM` همراه باشد.
- `[MUST_NOT]` گزارش آزمایشگاهی بدون برچسب مدل به‌عنوان نتیجه هر دو دستگاه تعمیم داده شود.

---

## ۱۵. رفتار هنگام خرابی

### ۱۵.۱ خرابی `state.db`

1. توقف نوشتن و اعمال سیاست تازه؛
2. حفظ فایل خراب برای تشخیص، بدون بازنویسی؛
3. تلاش برای خواندن فقط‌خواندنی و استخراج امن؛
4. انتخاب تازه‌ترین پشتیبان verified؛
5. بازیابی روی مسیر موقت و بررسی؛
6. جایگزینی کنترل‌شده؛
7. ثبت رویداد بحرانی؛
8. نمایش هشدار روشن به کاربر.

- `[MUST_NOT]` فایل خراب بی‌صدا حذف و پایگاه داده خالی جایگزین شود.
- `[MUST]` اگر هیچ پشتیبان سالمی نیست، دستگاه در حالت امن حداقلی و قابل دسترسی برای تعمیر بماند؛ تعریف شبکه امن در سند شبکه تعیین می‌شود.

### ۱۵.۲ خرابی `telemetry.db`

- `[MUST]` فایل خراب قرنطینه و فایل تازه ساخته شود.
- `[MUST]` خرابی telemetry مانع بوت، مسیریابی یا اعمال پیکربندی نشود.
- `[SHOULD]` علت خرابی و اندازه فایل قرنطینه‌شده ثبت شود.
- `[MUST]` فایل قرنطینه سقف حجم و زمان نگهداری داشته باشد.

### ۱۵.۳ قطع برق

- `[MUST]` تراکنش پیکربندی یا کامل دیده شود یا اصلاً دیده نشود.
- `[MUST]` job اعمالِ نیمه‌کاره پس از بوت وضعیت ناموفق/نامشخص بگیرد.
- `[MUST]` شمارنده سهمیه عقب‌رفت نکند.
- `[SHOULD]` از دست‌رفتن نمونه‌های آخر telemetry پذیرفته و در گزارش مشخص شود.
- `[TEST]` قطع برق در نقاط مختلف نوشتن، checkpoint، مهاجرت و بازیابی شبیه‌سازی شود.

### ۱۵.۴ ساعت نادرست

- `[MUST]` رویداد با `clock_trusted=0` ثبت شود.
- `[MUST]` پس از اصلاح ساعت، رکوردهای قدیمی بازنویسی نشوند.
- `[SHOULD]` رویداد اصلاح ساعت با مقدار قبل و بعد، بدون داده حساس، ثبت شود.
- `[MUST_NOT]` سهمیه ماهانه فقط به دلیل پرش ساعت دوباره صفر شود، مگر عبور واقعی از مرز دوره با سیاست مستند اثبات شود.

---

## ۱۶. وظایف پیاده‌سازی

### وظیفه T-01: اسکلت State Store

- ساخت ماژول بازکردن اتصال و اعمال PRAGMAها؛
- بررسی نسخه SQLite و نتیجه WAL؛
- ساخت پوشه و مجوزها؛
- خطای روشن برای مسیر ناموجود یا فقط‌خواندنی.
- خروجی: سرویس در `LAB_SIM` پایگاه داده تازه می‌سازد.

### وظیفه T-02: طرحواره نسخه ۱

- پیاده‌سازی همه جداول `state.db`؛
- پیاده‌سازی نمایه‌ها؛
- داده اولیه حداقلی؛
- ثبت `user_version=1`.
- خروجی: فایل SQL یا مهاجرت `0001` تغییرناپذیر.

### وظیفه T-03: نویسنده واحد و صف فرمان

- صف محدود فرمان نوشتنی؛
- اتصال فقط‌خواندنی جدا؛
- timeout و backoff؛
- سنجه busy و مدت تراکنش.
- خروجی: هیچ ماژول دیگری اتصال نوشتنی مستقیم ندارد.

### وظیفه T-04: بازبینی پیکربندی

- ساخت snapshot canonical؛
- checksum؛
- کنترل `row_version`؛
- حسابرسی هم‌تراکنش.
- خروجی: تعارض هم‌زمان بدون گم‌شدن تغییر آشکار می‌شود.

### وظیفه T-05: اعمال و بازگشت

- چرخه `apply_job`؛
- علامت‌گذاری job نیمه‌کاره پس از بوت؛
- rollback به بازبینی قبلی؛
- جلوگیری از دو job فعال.
- خروجی: سابقه کامل اعمال و بازگشت حفظ می‌شود.

### وظیفه T-06: شمارنده سهمیه

- تجمیع دوره‌ای؛
- مدیریت reset و سرریز شمارنده خام؛
- اتمیک‌بودن افزایش مصرف و مبنا؛
- مرز دوره و منطقه زمانی.
- خروجی: آزمون واحد برای reset، سرریز و تغییر boot.

### وظیفه T-07: telemetry و چرخش

- ساخت `telemetry.db`؛
- نمونه سلامت و سلولی؛
- تجمیع ساعتی؛
- حذف دسته‌ای و سقف حجم؛
- قرنطینه فایل خراب.
- خروجی: پرشدن telemetry سرویس اصلی را متوقف نمی‌کند.

### وظیفه T-08: مهاجرت

- اجراکننده مرتب مهاجرت؛
- پشتیبان پیش از مهاجرت؛
- checksum و `schema_migration`؛
- رد نسخه آینده؛
- بازسازی جدول طبق روند امن.
- خروجی: ارتقا از همه نسخه‌های آزمایشگاهی قبلی آزمون می‌شود.

### وظیفه T-09: پشتیبان و بازیابی

- Online Backup؛
- manifest و checksum؛
- بررسی یکپارچگی کپی؛
- رد مدل ناسازگار؛
- جایگزینی اتمی.
- خروجی: بازیابی روی `LAB_SIM` بدون از دست‌رفتن پیکربندی انجام می‌شود.

### وظیفه T-10: سنجش D5H

- تعیین مسیر پایدار و فضای آزاد؛
- نسخه SQLite و قابلیت‌های آن؛
- زمان checkpoint و تراکنش؛
- رفتار قطع برق؛
- رفتار ارتقا و نگهداری فایل.
- خروجی: گزارش برچسب‌دار `[MEASURE]` مخصوص D5H، بدون تعمیم به X28.

### وظیفه T-11: سنجش X28

- همان سنجش‌های T-10 به‌صورت مستقل؛
- ثبت تفاوت مسیر، فضا، نسخه و رفتار بوت؛
- خروجی: گزارش برچسب‌دار `[MEASURE]` مخصوص X28، بدون تعمیم به D5H.

### وظیفه T-12: گزارش تشخیصی امن

- سنجه‌های بخش ۱۴؛
- پوشاندن شناسه‌ها؛
- برچسب مدل و `LAB_ONLY`؛
- خروجی قابل دانلود بدون راز.
- خروجی: گزارش برای اشکال‌زدایی کافی و برای انتشار عمومی امن است.

---

## ۱۷. آزمون‌ها

### ۱۷.۱ آزمون ساخت و طرحواره

- `[TEST] S-01` ساخت پایگاه داده تازه و بررسی همه جدول‌ها.
- `[TEST] S-02` بررسی `user_version=1`.
- `[TEST] S-03` بررسی `foreign_keys=ON` در هر اتصال.
- `[TEST] S-04` رد مدل دستگاه غیر از `D5H`، `X28` و `LAB_SIM`.
- `[TEST] S-05` رد وزن و اولویت خارج از بازه.
- `[TEST] S-06` رد سیاست `route` بدون لینک مقصد.
- `[TEST] S-07` رد سهمیه با پایان قبل از شروع.
- `[TEST] S-08` رد مصرف منفی.
- `[TEST] S-09` رد JSON نامعتبر در لایه برنامه.
- `[TEST] S-10` بررسی یکتایی نام لینک و سیاست.

### ۱۷.۲ آزمون تراکنش و هم‌زمانی

- `[TEST] C-01` خطا در میانه تغییر چندجدولی و rollback کامل.
- `[TEST] C-02` دو به‌روزرسانی هم‌زمان با یک `row_version`؛ فقط یکی موفق شود.
- `[TEST] C-03` خواننده هم‌زمان با نویسنده در WAL.
- `[TEST] C-04` نویسنده دوم مستقیم و مشاهده busy محدود.
- `[TEST] C-05` پرشدن صف فرمان و خطای روشن.
- `[TEST] C-06` خواننده طولانی و هشدار رشد WAL.
- `[TEST] C-07` checkpoint هنگام خواندن و نوشتن.
- `[TEST] C-08` بستن پاک همه اتصال‌ها و حذف طبیعی WAL/SHM.

### ۱۷.۳ آزمون قطع برق و خرابی

- `[TEST] F-01` قطع فرایند پیش از commit؛ تغییر دیده نشود.
- `[TEST] F-02` قطع فرایند پس از commit؛ تغییر دیده شود.
- `[TEST] F-03` قطع برق شبیه‌سازی‌شده هنگام checkpoint.
- `[TEST] F-04` قطع برق هنگام مهاجرت؛ نسخه و طرحواره سازگار بمانند.
- `[TEST] F-05` قطع برق هنگام اعمال پیکربندی؛ job موفق جعلی ساخته نشود.
- `[TEST] F-06` خراب‌کردن کپی telemetry و ادامه کار سرویس اصلی.
- `[TEST] F-07` خراب‌کردن کپی state و بازیابی از پشتیبان verified.
- `[TEST] F-08` حذف WAL در کپی آزمایشی و اثبات اینکه روند پشتیبان رسمی چنین خطایی ندارد.
- `[TEST] F-09` فایل‌سیستم پر هنگام تغییر پیکربندی.
- `[TEST] F-10` مسیر داده فقط‌خواندنی هنگام بوت.

### ۱۷.۴ آزمون شمارنده و سهمیه

- `[TEST] Q-01` افزایش عادی RX و TX.
- `[TEST] Q-02` reset شمارنده خام بدون boot تازه.
- `[TEST] Q-03` boot تازه و شروع شمارنده از صفر.
- `[TEST] Q-04` سرریز شمارنده ۳۲بیتی.
- `[TEST] Q-05` سرریز شمارنده ۶۴بیتی در شبیه‌سازی.
- `[TEST] Q-06` عبور از مرز دوره با منطقه زمانی `Asia/Tehran`.
- `[TEST] Q-07` پرش ساعت به جلو و عقب.
- `[TEST] Q-08` رسیدن به آستانه هشدار و توقف سخت.
- `[TEST] Q-09` قطع برق میان نمونه‌برداری و تجمیع.
- `[TEST] Q-10` تغییر نام رابط بدون ساخت لینک تازه.

### ۱۷.۵ آزمون مهاجرت

- `[TEST] M-01` مهاجرت از نسخه صفر به نسخه جاری.
- `[TEST] M-02` اجرای دوباره مهاجرت روی نسخه جاری بدون تغییر.
- `[TEST] M-03` checksum ناسازگار و توقف امن.
- `[TEST] M-04` `user_version` آینده و رد downgrade.
- `[TEST] M-05` افزودن ستون با مقدار پیش‌فرض.
- `[TEST] M-06` بازسازی جدول دارای کلید خارجی.
- `[TEST] M-07` خطای عمدی در مهاجرت و rollback نسخه.
- `[TEST] M-08` پشتیبان پیش از مهاجرت و بررسی آن.
- `[TEST] M-09` مهاجرت پایگاه داده پرحجم در فضای محدود.
- `[TEST] M-10` یکسان‌بودن طرحواره نصب تازه و نصب مهاجرت‌کرده.

### ۱۷.۶ آزمون پشتیبان و بازیابی

- `[TEST] B-01` پشتیبان هنگام نوشتن فعال با Online Backup.
- `[TEST] B-02` checksum اشتباه و رد بازیابی.
- `[TEST] B-03` پشتیبان مدل D5H روی X28 و رد پیش‌فرض.
- `[TEST] B-04` پشتیبان مدل X28 روی D5H و رد پیش‌فرض.
- `[TEST] B-05` بازیابی و `unknown` شدن وضعیت مشاهده‌شده.
- `[TEST] B-06` بازیابی با job فعال و رد یا توقف کنترل‌شده آن.
- `[TEST] B-07` نام فایل دارای مسیر traversal و رد آن.
- `[TEST] B-08` پشتیبان بدون راز متن ساده.
- `[TEST] B-09` چرخش پشتیبان خودکار و حفظ نسخه دستی قفل‌شده.
- `[TEST] B-10` بازیابی پس از ارتقای طرحواره.

### ۱۷.۷ آزمون امنیت و حریم خصوصی

- `[TEST] SEC-01` تلاش SQL injection در نام لینک و سیاست.
- `[TEST] SEC-02` مجوز `0600` فایل‌ها و `0700` پوشه.
- `[TEST] SEC-03` نبود گذرواژه و توکن در audit و snapshot.
- `[TEST] SEC-04` پوشاندن IMEI، IMSI، MAC و IP عمومی در گزارش.
- `[TEST] SEC-05` رد `secret_ref` نامعتبر یا مسیر فایل دلخواه.
- `[TEST] SEC-06` دسترسی خواندنی بدون احراز هویت و رد آن.
- `[TEST] SEC-07` حذف کارخانه‌ای و نبود فایل‌های داده محلی قابل مشاهده.
- `[TEST] SEC-08` دانلود پشتیبان همراه هشدار حساسیت.

### ۱۷.۸ آزمون سخت‌افزاری جداگانه

برای هرکدام از D5H و X28، جدا و با گزارش مستقل:

- `[TEST] HW-01` تعیین مسیر پایدار و اثبات ماندگاری پس از reboot.
- `[TEST] HW-02` اندازه‌گیری فضای آزاد و سرعت نوشتن.
- `[TEST] HW-03` نسخه SQLite و پشتیبانی WAL.
- `[TEST] HW-04` قطع برق واقعی کنترل‌شده در آزمایشگاه.
- `[TEST] HW-05` ارتقای سیستم و ماندگاری State Store.
- `[TEST] HW-06` پرشدن overlay و رفتار سرویس.
- `[TEST] HW-07` زمان بوت تا آماده‌شدن State Store.
- `[TEST] HW-08` دما و پایداری هنگام نوشتن telemetry.
- `[TEST] HW-09` بازیابی پشتیبان روی همان مدل.
- `[TEST] HW-10` حذف کارخانه‌ای و بررسی فایل‌های باقی‌مانده.

`[MUST_NOT]` قبولی HW روی D5H به معنای قبولی X28 نیست و برعکس.

---

## ۱۸. معیار پذیرش آزمایشگاهی

این مشخصات وقتی برای نمونه آزمایشگاهی پذیرفته است که:

1. همه آزمون‌های S، C، F، Q، M، B و SEC در `LAB_SIM` قبول شوند؛
2. هیچ راز واقعی در پایگاه داده یا پشتیبان آزمایشی نباشد؛
3. خرابی telemetry مانع کار اصلی نشود؛
4. تعارض هم‌زمان بدون گم‌شدن تغییر آشکار شود؛
5. مهاجرت و بازیابی روی کپی داده واقعی‌نما موفق باشد؛
6. سقف حجم و پاک‌سازی در عمل دیده شود؛
7. گزارش D5H و X28 جدا و برچسب‌دار باشد؛
8. موارد `[UNKNOWN-D5H]` و `[UNKNOWN-X28]` یا اندازه‌گیری شده باشند یا همچنان صریحاً نامشخص بمانند؛
9. هیچ ادعای تولیدی، فلش امن یا پشتیبانی قطعی سخت‌افزار از این سند استخراج نشود.

---

## ۱۹. پرسش‌های باز

- مسیر پایدار واقعی روی D5H کجاست؟ `[UNKNOWN-D5H]`
- مسیر پایدار واقعی روی X28 کجاست؟ `[UNKNOWN-X28]`
- حجم و نوع ذخیره‌سازی قابل نوشتن هر دستگاه چقدر است؟ `[MEASURE]`
- نسخه SQLite و گزینه‌های کامپایل آن روی هر تصویر چیست؟ `[MEASURE]`
- آیا WAL روی فایل‌سیستم هدف هر دستگاه رفتار پایدار دارد؟ `[MEASURE]`
- سازوکار نگهداری راز روی هر دستگاه چیست؟ `[UNKNOWN-D5H]` `[UNKNOWN-X28]`
- ارتقای سیستم دقیقاً کدام فایل‌ها را حفظ می‌کند؟ `[MEASURE]`
- شمارنده رابط و مودم با چه پهنای بیتی و رفتار reset عرضه می‌شود؟ `[MEASURE]`
- داده سلولی با چه دقت و نرخ نمونه‌برداری در دسترس است؟ `[MEASURE]`
- حذف کارخانه‌ای در هر دستگاه چه چیزی را واقعاً پاک می‌کند؟ `[MEASURE]`

---

## ۲۰. منابع

نشانی‌های زیر دقیقاً از نتایج جست‌وجوی همین کار ثبت شده‌اند و برای الگوهای WAL، مهاجرت و نگهداری پیکربندی در ارتقا استفاده شده‌اند:

1. `[SOURCE]` WAL، checkpoint و synchronous:
   https://dpkdb.com/article/sqlite-wal-mode-how-it-works-checkpoints-and-tuning
2. `[SOURCE]` سازوکار WAL و فایل‌های `-wal` و `-shm`:
   https://slicker.me/sqlite/How%20WAL%20mode%20works.html
3. `[SOURCE]` تنظیم WAL و checkpoint دستی:
   https://oneuptime.com/blog/post/2026-03-02-how-to-set-up-sqlite-with-wal-mode-on-ubuntu/view
4. `[SOURCE]` نسخه‌بندی و مهاجرت SQLite با `user_version`:
   https://oneuptime.com/blog/post/2026-09-08-version-migrate-embedded-sqlite-schema/view
5. `[SOURCE]` مهاجرت، بازسازی جدول و بررسی کلید خارجی:
   https://howtocodepage.com/learn/sqlite/sqlite-migrations-versioning/
6. `[SOURCE]` مهاجرت‌های SQLite و محدودیت‌های `ALTER TABLE`:
   https://www.tutorials.in/tutorials/sqlite-migrations/
7. `[SOURCE]` overlay، sysupgrade و نگهداری پیکربندی:
   https://sudosecurity.org/learn/openwrt-router-hacking/opkg-storage-and-upgrade-hygiene
8. `[SOURCE]` پشتیبان UCI و sysupgrade:
   https://forum.openwrt.org/t/whats-the-easiest-way-to-uci-backup-restore-config/207151/5
9. `[SOURCE]` مرجع قدیمی sysupgrade و فایل‌های حفظ‌شده:
   https://oldwiki.archive.openwrt.org/doc/techref/sysupgrade

> یادداشت: منابع بالا مرجع طراحی‌اند، نه شواهد قابلیت D5H یا X28. قابلیت هر دستگاه فقط با آزمون جداگانه روی همان دستگاه اثبات می‌شود.

---

## ۲۱. جمع‌بندی تصمیم

- `[DECISION]` دو پایگاه داده جدا: `state.db` پایدار و `telemetry.db` قابل چرخش.
- `[DECISION]` نویسنده واحد و خواننده فقط‌خواندنی.
- `[DECISION]` WAL برای هر دو، با `synchronous=FULL` برای state و `NORMAL` برای telemetry.
- `[DECISION]` `user_version` منبع نسخه طرحواره و جدول مهاجرت برای تاریخچه و checksum.
- `[DECISION]` snapshot کامل و checksum برای بازبینی پیکربندی آزمایشگاهی.
- `[DECISION]` راز فقط با `secret_ref` و بیرون از جداول عمومی.
- `[LAB_ONLY]` همه سقف‌ها، مسیرها و سیاست‌های نگهداری تا سنجش جداگانه D5H و X28 موقت‌اند.
