# منابع لیست دامنه/IP برای Split Routing ایران در HomeNet OS

> **وضعیت:** `LAB_ONLY` — سند پژوهشی؛ مجوز فلش، انتشار یا ادعای آماده‌بودن محصول نیست.
> **دامنهٔ سخت‌افزار:** فقط GreenPacket D5H-EA62 و ZLT X28. هیچ سخت‌افزار دیگری هدف نیست.
> **تاریخ دسترسی به همهٔ منابع:** 2026-12-26
> **قاعدهٔ شواهد:** هر ادعای بیرونی با یکی از برچسب‌های `CONFIRMED` / `STRONGLY_SUPPORTED` / `REPORTED` / `INFERRED` / `UNKNOWN` و URL دقیق همراه است. پیشنهادهای طراحی HomeNet با `INFERRED` مشخص شده‌اند و واقعیت بیرونی محسوب نمی‌شوند.

## ۱. خلاصهٔ تصمیم

- `INFERRED` — معماری پیشنهادی سه لایه دارد: (۱) لیست دستیِ بانک/دولت/پرداخت با اولویت بالاترین و رفتار **fail-closed**، (۲) لیست عمومی دامنهٔ ایران از Chocolate4U و/یا v2fly، (۳) لیست IP ایران برای ترافیک بدون دامنه. دلیل: خطای لیست عمومی نباید ترافیک بانکی را از تونل خارجی عبور دهد.
- `REPORTED` — در یک آزمون هفتگیِ منتشرشده با تاریخ 2026-12-20، از 48 سایت بانکی 34 سایت IP آلمان را مسدود کرده بودند و از 14 سایت پرداخت/شاپرک 8 سایت مسدود بودند؛ روش آزمون فقط بارگذاری صفحه از یک IP دیتاسنتری در تهران و آلمان بوده و ورود به حساب آزموده نشده است. منبع: https://irnebula.com/en/blog/geoblock — دسترسی: 2026-12-26
- `INFERRED` — بنابراین برای بانک/دولت، «مستقیم یا مسدود» امن‌تر از «مستقیم یا پروکسی» است: اگر WAN مستقیم سالم نیست یا لیست دستی منقضی/نامعتبر است، اتصال آن دسته باید رد شود و به کاربر خطای صریح نشان داده شود، نه اینکه بی‌صدا از خروجی خارجی برود.
- `UNKNOWN` — هیچ منبعی در این پژوهش ثابت نمی‌کند که یک لیست عمومی، همهٔ زیردامنه‌های بانکی/دولتی ایران (از جمله دامنه‌های اپلیکیشن موبایل، CDN، احراز هویت و درگاه پرداخت) را کامل و به‌روز پوشش می‌دهد. منبعِ نبودِ پوشش کامل: خودِ ماهیت فهرست‌های زیر و محدودیت آزمون بالا: https://irnebula.com/en/blog/geoblock — دسترسی: 2026-12-26

## ۲. منابع دامنه

### ۲.۱ v2fly/domain-list-community

- `CONFIRMED` — این پروژه فهرست دامنه‌های مدیریت‌شده توسط جامعه برای تولید `geosite.dat` برای Project V است و خودش نسبت به مسدودسازی یا پروکسی‌کردن دامنه موضع نمی‌گیرد؛ یعنی سیاست مسیریابی را HomeNet باید تعیین کند. منبع: https://github.com/v2fly/domain-list-community — دسترسی: 2026-12-26
- `CONFIRMED` — هر فایل در پوشهٔ `data` یک زیردسته است و با قالب `geosite:filename` قابل استفاده است؛ قالب خطوط شامل `include:`، `domain:`، `full:`، `keyword:`، `regexp:` و صفت‌هایی با `@` است. منبع: https://github.com/v2fly/domain-list-community — دسترسی: 2026-12-26
- `CONFIRMED` — خروجی آمادهٔ `dlc.dat` و فایل checksum آن از نشانی‌های زیر منتشر می‌شود: https://github.com/v2fly/domain-list-community/releases/latest/download/dlc.dat و https://github.com/v2fly/domain-list-community/releases/latest/download/dlc.dat.sha256sum — دسترسی: 2026-12-26
- `CONFIRMED` — مجوز مخزن MIT است. منبع: https://github.com/v2fly/domain-list-community — دسترسی: 2026-12-26
- `STRONGLY_SUPPORTED` — دسته‌های مرتبط با ایران در این اکوسیستم با نام‌هایی مانند `category-ir` و زیرشاخه‌های آن دیده می‌شوند؛ اما نام دقیق و محتوای هر دسته باید در زمان پین‌کردن نسخه، از همان commit خوانده و در manifest ثبت شود، نه از حافظه. منبع نمونهٔ ارجاع به `category-ir`: https://git.tsanie.org/tsanie/domain-list-community/src/commit/ee687fe0a9a6909553d193f40ce47aa5a185405e — دسترسی: 2026-12-26
- `INFERRED` — کاربرد در HomeNet: منبع پایه و قابل ممیزی برای دامنه‌های عمومی ایران، به‌ویژه وقتی تیم می‌خواهد از دادهٔ خامِ متنی، خروجی خودش را بسازد و diff بگیرد. مزیت اصلی نسبت به `.dat` آماده، شفافیت خط‌به‌خط است.
- `INFERRED` — ریسک: ورودی‌های `keyword:` و `regexp:` می‌توانند بیش‌ازحد گسترده باشند (مثلاً تطابق تصادفی با دامنهٔ غیرایرانی)؛ در خط لولهٔ HomeNet باید پیش‌فرضاً حذف یا نیازمند تأیید دستی باشند.

### ۲.۲ Chocolate4U/Iran-v2ray-rules و Iran-sing-box-rules

- `CONFIRMED` — پروژهٔ Iran-v2ray-rules خود را مجموعه‌ای بهینه‌شده برای کاربران ایرانی برای v2ray/xray و کلاینت‌های سازگار معرفی می‌کند. منبع: https://github.com/chocolate4u/Iran-v2ray-rules — دسترسی: 2026-12-26
- `CONFIRMED` — در `geosite.dat` آن، همهٔ دسته‌های domain-list-community پشتیبانی می‌شوند و دستهٔ `geosite:ir` دامنه‌های ایرانی با TLD غیر `.ir` (مانند `.com` و `.net`) و قاعدهٔ bypass برای همهٔ دامنه‌های `.ir` را دارد. منبع: https://github.com/chocolate4u/Iran-v2ray-rules — دسترسی: 2026-12-26
- `CONFIRMED` — فایل‌های آمادهٔ Xray/V2Ray از شاخهٔ `release` منتشر می‌شوند، از جمله https://raw.githubusercontent.com/Chocolate4U/Iran-v2ray-rules/release/geosite.dat و https://raw.githubusercontent.com/Chocolate4U/Iran-v2ray-rules/release/geoip.dat و نسخه‌های lite: https://raw.githubusercontent.com/Chocolate4U/Iran-v2ray-rules/release/geosite-lite.dat و https://raw.githubusercontent.com/Chocolate4U/Iran-v2ray-rules/release/geoip-lite.dat — دسترسی: 2026-12-26
- `REPORTED` — طبق README، در نسخهٔ lite دامنه‌های IR هر 24 ساعت برای دامنه‌های غیرفعال بررسی می‌شوند و خود پروژه هشدار می‌دهد آزمون ممکن است خیلی دقیق نباشد و به‌روزرسانی روزانه/منظم را توصیه می‌کند. منبع: https://github.com/chocolate4u/Iran-v2ray-rules — دسترسی: 2026-12-26
- `CONFIRMED` — برای sing-box مخزن جداگانهٔ Iran-sing-box-rules وجود دارد و rule-setهای `.srs` مانند https://raw.githubusercontent.com/Chocolate4U/Iran-sing-box-rules/rule-set/geosite-ir.srs و https://raw.githubusercontent.com/Chocolate4U/Iran-sing-box-rules/rule-set/geoip-ir.srs منتشر می‌کند. منبع: https://github.com/Chocolate4U/Iran-sing-box-rules/ — دسترسی: 2026-12-26
- `CONFIRMED` — همان مخزن sing-box هشدار می‌دهد GeoIP/GeoSite و فایل‌های `.db` در sing-box نسخهٔ 1.8.0 به بعد deprecated هستند و باید از Rule-Set استفاده شود؛ `.db` فقط برای 1.7.x و پایین‌تر است. منبع: https://github.com/Chocolate4U/Iran-sing-box-rules/ — دسترسی: 2026-12-26
- `INFERRED` — کاربرد در HomeNet: سریع‌ترین مسیر آزمایشگاهی برای پوشش ایران‌محور (به‌خصوص `.ir` + دامنه‌های ایرانیِ غیر `.ir` + CDNهای داخلی)، اما به‌عنوان **ورودی نامطمئن** در نظر گرفته شود: پین نسخه، checksum، مقایسهٔ تعداد ورودی و diff با نسخهٔ قبلی پیش از فعال‌سازی الزامی است.
- `UNKNOWN` — در منابع خوانده‌شده، تضمین امضای رمزنگاری‌شدهٔ انتشارها یا SLA به‌روزرسانی برای Chocolate4U یافت نشد؛ پس اعتماد نباید بر «آخرین نسخه از شاخهٔ release» بنا شود. منبع بررسی‌شده: https://github.com/chocolate4u/Iran-v2ray-rules — دسترسی: 2026-12-26

### ۲.۳ Xray-rules-dat (XTLS) به‌عنوان مرجع مقایسه

- `CONFIRMED` — Xray-rules-dat دادهٔ GeoIP/GeoSite برای Xray منتشر می‌کند؛ GeoSite آن بر پایهٔ v2fly/domain-list-community است و برای ایران نیز مجموعه‌های whitelist/blacklist دارد و داده روزانه ساعت 18:00 UTC ساخته می‌شود. منبع: https://github.com/XTLS/Xray-rules-dat — دسترسی: 2026-12-26
- `CONFIRMED` — در مستندات Xray، نسخهٔ lite پیش‌فرضِ `geoip.dat` فقط سه دستهٔ کشوری `cn`، `ir` و `ru` را دارد و برای دسته‌های بیشتر نسخهٔ full لازم است. منبع: https://raw.githubusercontent.com/XTLS/Xray-docs-next/main/docs/en/config/routing.md — دسترسی: 2026-12-26
- `INFERRED` — کاربرد در HomeNet: منبع مقایسه/راستی‌آزمایی متقابل (cross-check) برای اینکه حذف ناگهانی یک دسته در یک منبع، بی‌سروصدا وارد محصول نشود؛ نه لزوماً منبع اصلی.

## ۳. منابع IP

### ۳.۱ Chocolate4U geoip:ir

- `CONFIRMED` — دستهٔ `geoip:ir` در Iran-v2ray-rules شامل IPهای ایران از پایگاه‌های MaxMind و IP2Location، IP پیام‌رسان‌های ایرانی مانند eitaa و rubika، و IPهای CDNهای arvancloud، derakcloud، iranserver و parspack است. منبع: https://github.com/chocolate4u/Iran-v2ray-rules — دسترسی: 2026-12-26
- `INFERRED` — همین ادغام CDNها هم مزیت است (سرویس ایرانیِ پشت CDN داخلی مستقیم می‌رود) و هم ریسک (اگر بازه‌ای میان مشتری ایرانی و غیرایرانی مشترک باشد، ترافیک غیرایرانی هم مستقیم می‌رود)؛ پس برای بانک/دولت نباید فقط به `geoip:ir` تکیه کرد.

### ۳.۲ RIPEstat — country-resource-list

- `CONFIRMED` — RIPEstat پلتفرم دادهٔ باز RIPE NCC است و دادهٔ ثبت و مسیریابی را از مجموعه‌داده‌های داخلی و منابع بیرونی مانند RIRهای دیگر و IANA ارائه می‌کند. منبع: https://stat.ripe.net/docs/getting-started/what-is-ripestat — دسترسی: 2026-12-26
- `CONFIRMED` — قالب پایهٔ Data API به صورت `https://stat.ripe.net/data/<endpoint>/data.json?param1=value1` است. منبع: https://stat.ripe.net/docs/data-api/ripestat-data-api — دسترسی: 2026-12-26
- `STRONGLY_SUPPORTED` — endpoint مشخص برای ایران به شکل زیر در پروژه‌های مصرف‌کننده استفاده شده است: https://stat.ripe.net/data/country-resource-list/data.json?resource=IR&v4_format=prefix — دسترسی: 2026-12-26
- `CONFIRMED` — مستندات RIPEstat می‌گوید Data API برای مقاصد غیرتجاری است، هنگام استفاده/انتشار باید به RIPEstat ارجاع و پیوند https://stat.ripe.net/ داده شود و استفادهٔ تجاری مجاز نیست مگر طبق شرایط سرویس. منبع: https://stat.ripe.net/docs/getting-started/what-is-ripestat — دسترسی: 2026-12-26
- `CONFIRMED` — قواعد استفادهٔ Data API: سقف کلی درخواست اعلام نشده اما برای بیش از 1000 درخواست در روز ثبت‌نام خواسته شده و سقف 8 درخواست هم‌زمان از یک IP اعمال می‌شود. منبع: https://stat.ripe.net/docs/data-api/ripestat-data-api — دسترسی: 2026-12-26
- `INFERRED` — تمایز معنایی مهم: «ثبت‌شده برای ایران» با «واقعاً در ایران میزبانی/مسیریابی می‌شود» یکی نیست؛ بازهٔ ثبت‌شدهٔ ایرانی ممکن است بیرون از ایران announce شود و برعکس. پس RIPEstat برای HomeNet **سیگنال کمکی و ممیزی** است، نه حقیقت جغرافیایی و نه جایگزین لیست دامنهٔ بانکی.
- `UNKNOWN` — مجازبودنِ بسته‌بندی و بازتوزیعِ مشتقِ دادهٔ RIPEstat داخل فریم‌ور تجاری/عمومی HomeNet از منابع خوانده‌شده قطعی نیست و نیازمند بررسی حقوقی/مجوز کتبی است؛ تا آن زمان دادهٔ RIPE نباید داخل ایمیج منتشرشده commit شود. منبع شرایط: https://stat.ripe.net/docs/getting-started/what-is-ripestat — دسترسی: 2026-12-26

### ۳.۳ MaxMind / IP2Location (منابع بالادستی geoip)

- `CONFIRMED` — جدول منابع Iran-v2ray-rules، GeoLite2 از MaxMind و IP2Location LITE را با مجوز CC BY-SA 4.0 برای IP کشورها فهرست می‌کند. منبع: https://github.com/chocolate4u/Iran-v2ray-rules — دسترسی: 2026-12-26
- `REPORTED` — یک مقایسهٔ ثانویهٔ به‌روز می‌گوید GeoLite کشور/شهر سه‌شنبه و جمعه به‌روز می‌شود، EULA آن CC BY-SA 4.0 را دربر می‌گیرد، ارجاع به MaxMind لازم است و نسخه‌های قدیمی باید ظرف 30 روز حذف شوند. منبع: https://linklyhq.com/blog/free-geoip-databases — دسترسی: 2026-12-26
- `UNKNOWN` — متن کامل و جاری EULAهای MaxMind و IP2Location در این پژوهش خط‌به‌خط بررسی حقوقی نشده است؛ پیش از هر انتشار، متن رسمی همان روز باید خوانده و در پروندهٔ مجوز ثبت شود. منابع شروع: https://dev.maxmind.com/geoip/geolite2-free-geolocation-data و https://lite.ip2location.com/terms-of-use — دسترسی: 2026-12-26

## ۴. لیست دستی بانک/دولت/پرداخت — fail-closed

### ۴.۱ چرا دستی؟

- `REPORTED` — نمونه‌های مسدودشده از IP خارجی در آزمون 2026-12-20 شامل `my.gov.ir`، `shaparak.ir` و `ib.bsi.ir` بوده‌اند، در حالی که `ebanking.mellat.ir` از آلمان هم باز شده است؛ یعنی رفتار یکدست نیست و نمی‌توان از یک بانک به همه تعمیم داد. منبع: https://irnebula.com/en/blog/geoblock — دسترسی: 2026-12-26
- `REPORTED` — فهرست‌های عمومی «سایت‌های ضروری» نمونه‌هایی مانند `my.gov.ir` برای پنجرهٔ ملی خدمات دولت، `cbi.ir` برای بانک مرکزی و `bmi.ir` برای بانک ملی را ذکر می‌کنند؛ این‌ها فقط نقطهٔ شروع‌اند و مرجع رسمی محسوب نمی‌شوند. منبع: https://ana.ir/fa/news/979776/%D9%84%DB%8C%D8%B3%D8%AA-%D8%B3%D8%A7%DB%8C%D8%AA%E2%80%8C%D9%87%D8%A7%DB%8C-%D8%B6%D8%B1%D9%88%D8%B1%DB%8C-%D8%A7%DB%8C%D8%B1%D8%A7%D9%86-%D8%A8%D8%B1%D8%A7%DB%8C-%D8%AF%D8%B3%D8%AA%D8%B1%D8%B3%DB%8C-%D8%AF%D8%B1-%D8%B2%D9%85%D8%A7%D9%86-%D9%85%D8%AD%D8%AF%D9%88%D8%AF%DB%8C%D8%AA-%D8%A7%DB%8C%D9%86%D8%AA%D8%B1%D9%86%D8%AA — دسترسی: 2026-12-26
- `INFERRED` — هر ورودی لیست دستی باید این فیلدها را داشته باشد: دامنهٔ دقیق یا suffix، مالک/سرویس، URL رسمیِ اثبات (صفحهٔ رسمی بانک/دولت که به آن دامنه پیوند می‌دهد)، تاریخ بررسی، بررسی‌کننده، و رفتار (`direct-only`). ورودی بدون اثبات رسمی وارد لیست نمی‌شود.
- `INFERRED` — suffix پهن مانند `.ir` یا `.gov.ir` به‌تنهایی برای لایهٔ بانکی کافی نیست، چون هم بیش‌ازحد گسترده است و هم دامنهٔ بانکیِ غیر `.ir` را نمی‌گیرد؛ لایهٔ دستی باید دامنه‌محور و مشخص باشد و قاعدهٔ عمومی `.ir` فقط در لایهٔ عمومی بیاید.

### ۴.۲ رفتار fail-closed (پیشنهاد طراحی)

- `INFERRED` — ترتیب اولویت قواعد: ۱) مسدودسازی‌های امنیتی صریح، ۲) لیست دستی بانک/دولت/پرداخت ← فقط `direct` و در نبود direct سالم ← `block`، ۳) دامنهٔ عمومی ایران ← `direct`، ۴) IP ایران ← `direct`، ۵) پیش‌فرض کاربر (تونل یا مستقیم) برای بقیه.
- `INFERRED` — «direct سالم» یعنی دست‌کم یک WAN مستقیم که health-check آن (DNS + اتصال TCP به مقصد آزمایشی تعریف‌شده) در بازهٔ تازگی مشخص موفق بوده باشد؛ صرفِ up بودن لینک کافی نیست.
- `INFERRED` — اگر لیست دستی از سن مجاز (پیشنهاد آزمایشگاهی: 30 روز بدون بازبینی) گذشت یا امضا/checksum آن نامعتبر بود، دستهٔ بانکی باید `block` شود و هشدار داشبورد نشان داده شود؛ ادامهٔ کار با لیست کهنه یا سقوط به پروکسی هر دو ممنوع‌اند.
- `INFERRED` — تغییر مسیر بانکی به‌علت failover میان دو WAN مستقیم مجاز است، اما تغییر از مستقیم به تونل خارجی برای این دسته هرگز خودکار نیست و نیازمند اقدام صریح کاربر با هشدار است.
- `UNKNOWN` — رفتار واقعی اپلیکیشن‌های بانکی موبایل (پین‌کردن گواهی، دامنه‌های API جداگانه، تشخیص VPN) روی D5H-EA62 و X28 آزموده نشده است؛ هیچ ادعایی دربارهٔ کارکردن آن‌ها در این سند نیست.

## ۵. قالب‌ها: sing-box و Xray

### ۵.۱ sing-box rule-set

- `CONFIRMED` — در sing-box، rule-set می‌تواند `local` یا `remote` باشد، قالب فایل `source` یا `binary` است و اگر پسوند مسیر/URL برابر `json` یا `srs` باشد قالب قابل حذف است. منبع: https://sing-box.sagernet.org/configuration/rule-set/ — دسترسی: 2026-12-26
- `CONFIRMED` — برای rule-set راه‌دور، `update_interval` فاصلهٔ به‌روزرسانی است و اگر خالی باشد `1d` استفاده می‌شود. منبع: https://sing-box.sagernet.org/configuration/rule-set/ — دسترسی: 2026-12-26
- `STRONGLY_SUPPORTED` — قالب source یک سند JSON با `version` و `rules` است و شرط‌های داخل یک rule با AND ترکیب می‌شوند؛ پس دامنه و IP باید در دو rule جدا بیایند، وگرنه فقط وقتی هر دو برقرارند تطابق رخ می‌دهد. منبع: https://alexander2k.github.io/netroute-site/guides/singbox.html — دسترسی: 2026-12-26
- `INFERRED` — نمونهٔ حداقلیِ تولیدی HomeNet (مقادیر نمونه‌اند، نه لیست نهایی):

```json
{
  "version": 1,
  "rules": [
    { "domain_suffix": ["example-bank.ir", "my.gov.ir"] },
    { "ip_cidr": ["192.0.2.0/24", "2001:db8::/32"] }
  ]
}
```

- `INFERRED` — خروجی باینری `.srs` برای دستگاه کم‌حافظه مناسب‌تر است، اما فایل source JSON باید همیشه کنار آن نگه داشته شود تا diff و ممیزی ممکن بماند؛ `.srs` بدون source منتشر نمی‌شود.

### ۵.۲ Xray geosite/geoip

- `CONFIRMED` — در Xray، فهرست دامنهٔ ازپیش‌تعریف‌شده با قالب `geosite:<category>` و فهرست IP با قالب `geoip:<category>` در قواعد مسیریابی استفاده می‌شود و فایل خارجی با قالب `ext:<file>:<tag>` بارگذاری می‌شود. منبع: https://raw.githubusercontent.com/XTLS/Xray-docs-next/main/docs/en/config/routing.md — دسترسی: 2026-12-26
- `CONFIRMED` — وقتی چند صفت در یک RuleObject هم‌زمان مشخص شوند، همه باید هم‌زمان برقرار باشند تا قاعده اثر کند؛ این همان دامِ AND است. منبع: https://raw.githubusercontent.com/XTLS/Xray-docs-next/main/docs/en/config/routing.md — دسترسی: 2026-12-26
- `INFERRED` — نمونهٔ حداقلیِ قواعد (ترتیب مهم است؛ نخستین تطابق برنده است):

```json
{
  "routing": {
    "domainStrategy": "IPIfNonMatch",
    "rules": [
      { "type": "field", "domain": ["ext:homenet-bank.dat:bank-gov"], "outboundTag": "direct" },
      { "type": "field", "domain": ["geosite:ir"], "outboundTag": "direct" },
      { "type": "field", "ip": ["geoip:ir"], "outboundTag": "direct" },
      { "type": "field", "network": "tcp,udp", "outboundTag": "proxy" }
    ]
  }
}
```

- `UNKNOWN` — اینکه کدام هسته (sing-box یا Xray) روی D5H-EA62 و X28 با حافظه/فلش واقعی پایدار می‌ماند، در این پژوهش سنجیده نشده و نباید از روی قالب فایل نتیجه‌گیری شود.

## ۶. خط لولهٔ نگهداری (maintenance pipeline) — پیشنهاد

- `INFERRED` — گام ۱، دریافت پین‌شده: هر منبع با commit/tag مشخص و URL دقیق در `sources.lock` ثبت شود؛ دریافت از `latest` یا شاخهٔ شناور در build ممنوع باشد.
- `INFERRED` — گام ۲، یکپارچگی: checksum (SHA-256) هر فایل با مقدار ثبت‌شده مقایسه شود؛ ناهماهنگی یعنی توقف انتشار، نه هشدار صرف. وجود checksum رسمی برای `dlc.dat` در منبع v2fly تأیید شده است: https://github.com/v2fly/domain-list-community — دسترسی: 2026-12-26
- `INFERRED` — گام ۳، نرمال‌سازی: lowercase، حذف نقطهٔ انتهایی، تبدیل IDNA به punycode، حذف تکراری و زیردامنهٔ تحت پوشش suffix موجود، رد IP خصوصی/رزرو‌شده از لیست عمومی، و تجمیع CIDR بدون گسترش بازه.
- `INFERRED` — گام ۴، دروازهٔ کیفیت: اگر تعداد ورودی نسبت به نسخهٔ قبل بیش از آستانهٔ تعریف‌شده (پیشنهاد آزمایشگاهی: ۵٪) کم/زیاد شد، یا دستهٔ بانکی حتی یک ورودی از دست داد، انتشار خودکار متوقف و بازبینی انسانی لازم شود.
- `INFERRED` — گام ۵، آزمون: تست واحد برای تطابق دامنه/IP، تست منفی (دامنهٔ غیرایرانی نباید مستقیم شود)، و تست fail-closed (قطع direct ⇒ بانک block، نه proxy) روی هر دو هدف D5H-EA62 و X28 در آزمایشگاه.
- `INFERRED` — گام ۶، انتشار اتمیک روی دستگاه: دانلود در فایل موقت، اعتبارسنجی، سپس rename اتمیک و نگه‌داشتن نسخهٔ قبلی برای rollback؛ به‌روزرسانی نیمه‌کاره هرگز فعال نشود.
- `INFERRED` — گام ۷، ثبت منشأ: هر خروجی یک manifest داشته باشد: منبع، URL، commit/tag، checksum، زمان ساخت، تعداد ورودی هر دسته و مجوزها؛ داشبورد سن لیست و منبع آن را به کاربر نشان دهد.

## ۷. تناوب به‌روزرسانی پیشنهادی

- `REPORTED` — مبنای تجربی تناوب: نسخهٔ lite پروژهٔ Chocolate4U هر 24 ساعت بازبینی دامنهٔ غیرفعال دارد و به‌روزرسانی روزانه/منظم توصیه شده است. منبع: https://github.com/chocolate4u/Iran-v2ray-rules — دسترسی: 2026-12-26
- `CONFIRMED` — مبنای دیگر: Xray-rules-dat داده را روزانه ساعت 18:00 UTC می‌سازد. منبع: https://github.com/XTLS/Xray-rules-dat — دسترسی: 2026-12-26
- `CONFIRMED` — پیش‌فرض `update_interval` برای rule-set راه‌دور sing-box برابر `1d` است. منبع: https://sing-box.sagernet.org/configuration/rule-set/ — دسترسی: 2026-12-26
- `INFERRED` — پیشنهاد HomeNet: بررسی خودکار روزانه در CI/سرور ساخت، اما فعال‌سازی روی دستگاه فقط پس از گذر دروازهٔ کیفیت؛ لیست دستی بانک/دولت بازبینی انسانی ماهانه و بازبینی فوری هنگام گزارش خرابی؛ RIPEstat حداکثر روزانه و فقط برای ممیزی، با رعایت سقف هم‌زمانی. منبع سقف RIPEstat: https://stat.ripe.net/docs/data-api/ripestat-data-api — دسترسی: 2026-12-26
- `INFERRED` — روی دستگاهِ بدون اینترنت پایدار، لیست عمومی کهنه (مثلاً تا 14 روز) قابل تحمل است، اما لیست بانکی کهنه‌تر از سقف تعریف‌شده باید fail-closed شود؛ این عدم تقارن عمدی است.

## ۸. مجوزها — ماتریس خلاصه

| منبع | برچسب | مجوز/شرط | URL | دسترسی |
|---|---|---|---|---|
| v2fly/domain-list-community | `CONFIRMED` | MIT | https://github.com/v2fly/domain-list-community | 2026-12-26 |
| Chocolate4U/Iran-v2ray-rules | `CONFIRMED` | GPLv3 برای خود پروژه، به‌جز منابع بالادستی که مجوز خودشان را دارند | https://github.com/chocolate4u/Iran-v2ray-rules | 2026-12-26 |
| Chocolate4U/Iran-sing-box-rules | `REPORTED` | GPL-3.0 | https://github.com/Chocolate4U/Iran-sing-box-rules/ | 2026-12-26 |
| MaxMind GeoLite2 (بالادستی) | `CONFIRMED` | CC BY-SA 4.0 طبق جدول منابع Chocolate4U؛ EULA جداگانه هم مطرح است | https://github.com/chocolate4u/Iran-v2ray-rules | 2026-12-26 |
| IP2Location LITE (بالادستی) | `CONFIRMED` | CC BY-SA 4.0 طبق جدول منابع Chocolate4U | https://github.com/chocolate4u/Iran-v2ray-rules | 2026-12-26 |
| RIPEstat | `CONFIRMED` | غیرتجاری، ارجاع و پیوند الزامی؛ تجاری نیازمند شرایط/مجوز | https://stat.ripe.net/docs/getting-started/what-is-ripestat | 2026-12-26 |

- `INFERRED` — پیامد عملی: اگر HomeNet روزی منتشر شود، ترکیب GPLv3 و CC BY-SA و دادهٔ غیرتجاری RIPE می‌تواند تعهدهای ناسازگار بسازد؛ امن‌ترین مسیر آزمایشگاهی این است که دادهٔ RIPE داخل ایمیج نیاید، ارجاع‌های MaxMind/IP2Location در NOTICE بیاید و دربارهٔ GPLv3 پیش از انتشار تصمیم حقوقی صریح گرفته شود.
- `UNKNOWN` — این سند مشاورهٔ حقوقی نیست و سازگاری نهایی مجوزها برای توزیع فریم‌ور D5H-EA62/X28 بررسی نشده است.

## ۹. کارهای برنامه‌نویس (Coder tasks) با معیار پذیرش

- `INFERRED` — **T1: `sources.lock` و manifest.** پذیرش: هر منبع با URL دقیق، commit/tag پین‌شده، SHA-256، مجوز و تاریخ دسترسی ثبت شده؛ build با منبع شناور (`latest`/شاخه) خطا می‌دهد.
- `INFERRED` — **T2: مبدل دامنه به sing-box source + Xray dat.** پذیرش: برای ورودی نمونه، خروجی sing-box دامنه و IP را در دو rule جدا دارد، خروجی Xray دستهٔ `bank-gov` جدا از `geosite:ir` دارد و تست تطابق مثبت/منفی هر دو سبز است.
- `INFERRED` — **T3: نرمال‌ساز و دروازهٔ کیفیت.** پذیرش: ورودی تکراری/uppercase/IDNA درست نرمال می‌شود؛ `keyword:`/`regexp:` بدون تأیید رد می‌شود؛ افت بیش از ۵٪ یا حذف هر ورودی بانکی انتشار را متوقف می‌کند و گزارش diff تولید می‌شود.
- `INFERRED` — **T4: لیست دستی بانک/دولت با اثبات رسمی.** پذیرش: هر ورودی فیلدهای بخش ۴.۱ را دارد؛ ورودی بدون URL رسمی در CI رد می‌شود؛ سن لیست در داشبورد دیده می‌شود.
- `INFERRED` — **T5: رفتار fail-closed.** پذیرش: در تست آزمایشگاهی روی D5H-EA62 و X28، با قطع WAN مستقیم، دامنهٔ بانکی block و خطا نمایش داده می‌شود و هیچ بسته‌ای از تونل خارجی نمی‌رود (با capture قابل اثبات)؛ با بازگشت direct، دسترسی خودکار برمی‌گردد.
- `INFERRED` — **T6: به‌روزرسانی اتمیک و rollback.** پذیرش: قطع برق/شبکه وسط به‌روزرسانی، دستگاه را با لیست قبلی سالم بالا می‌آورد؛ checksum خراب هرگز فعال نمی‌شود؛ rollback دستی از داشبورد کار می‌کند.
- `INFERRED` — **T7: ممیزی RIPEstat (فقط گزارش).** پذیرش: گزارش روزانه اختلاف `geoip:ir` با country-resource-list ایران را نشان می‌دهد، هیچ دادهٔ RIPE داخل ایمیج commit نمی‌شود و ارجاع RIPEstat در گزارش هست. مبنای endpoint: https://stat.ripe.net/data/country-resource-list/data.json?resource=IR&v4_format=prefix — دسترسی: 2026-12-26
- `INFERRED` — **T8: پروندهٔ مجوز.** پذیرش: فایل NOTICE شامل MIT، GPLv3، ارجاع MaxMind/IP2Location و شرط RIPEstat است و پرسش حقوقیِ توزیع پیش از هر انتشار عمومی به‌صورت issue باز ثبت شده است.

## ۱۰. ناشناخته‌ها و گام بعدی

- `UNKNOWN` — پوشش واقعی دامنه‌های اپ بانکی، درگاه‌های پرداخت و سامانه‌های دولتی در لیست‌های عمومی، بدون آزمون میدانی با حساب واقعی قابل ادعا نیست و در این سند ادعا نشده است.
- `UNKNOWN` — اندازهٔ نهایی لیست‌ها و مصرف حافظهٔ sing-box/Xray روی D5H-EA62 و X28 اندازه‌گیری نشده است؛ انتخاب هسته باید با بنچمارک آزمایشگاهی انجام شود.
- `INFERRED` — گام بعدی پیشنهادی: اجرای T1 تا T3 به‌صورت آفلاین روی دادهٔ پین‌شده، سپس T5 در آزمایشگاه؛ هیچ‌کدام نیازمند نوشتن در GitHub یا فلش دستگاه واقعی نیستند.
