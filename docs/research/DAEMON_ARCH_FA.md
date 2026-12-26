# مشخصات معماری دیمن‌های HomeNet OS — سرویس‌های procd و واسط ubus

> **برچسب کلی:** `[LAB_ONLY]`
> **دامنه سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28
> **وضعیت سند:** پیش‌نویس طراحی آزمایشگاهی؛ نه فریمور نهایی، نه تأیید سازگاری سخت‌افزار، نه مجوز فلش‌کردن
> **زبان سند:** فارسی، با نام‌های فنی و شناسه‌های API به انگلیسی
> **هدف:** تعریف مرز دیمن‌ها، ترتیب راه‌اندازی با procd، قراردادهای ubus، امنیت rpcd،
> بازیابی از خطا، تسک‌های پیاده‌سازی و تست‌های پذیرش برای نمونه آزمایشگاهی HomeNet OS

---

## ۰. راهنمای برچسب‌ها

| برچسب | معنا |
|---|---|
| `[LAB_ONLY]` | فقط محیط آزمایشگاه، QEMU، برد توسعه یا دستگاه قربانیِ دارای راه بازیابی |
| `[FACT-SEARCH]` | گزاره‌ای که مستقیماً از نتیجه جست‌وجوی وبِ همین سند پشتیبانی می‌شود |
| `[DESIGN]` | تصمیم طراحی پیشنهادی HomeNet OS؛ هنوز اثبات سخت‌افزاری نشده است |
| `[ASSUMPTION]` | فرضی که باید پیش از پیاده‌سازی نهایی بررسی شود |
| `[VERIFY-HW]` | نیازمند آزمون روی D5H یا X28 واقعی با ثبت نسخه فریمور و لاگ |
| `[BLOCKER]` | مانع انتشار یا مانع فعال‌سازی روی دستگاه واقعی |
| `[NO-FLASH]` | این سند هیچ دستور فلش، آنلاک یا دورزدن قفل سازنده ارائه نمی‌کند |
| `[SECURITY]` | الزام امنیتی یا کنترل دسترسی |
| `[TEST]` | مورد آزمون قابل تکرار با معیار قبولی روشن |

قاعده: هیچ گزاره `[DESIGN]` یا `[ASSUMPTION]` نباید در رابط کاربری، README یا گزارش
انتشار به‌صورت «پشتیبانی‌شده روی D5H/X28» نمایش داده شود؛ فقط پس از `[VERIFY-HW]`
و ثبت شواهد می‌توان وضعیت را ارتقا داد.

---

## ۱. دامنه، عدم دامنه و گیت‌های ایمنی

### ۱.۱ دامنه

- `[DESIGN]` معماری دیمن برای یک دروازه multi-WAN روی OpenWrt یا userspace سازگار با OpenWrt.
- `[DESIGN]` مدیریت WANهای سلولی و اترنت، failover، سیاست مسیریابی، QoS/quota،
  سیاست VPN، DNS/firewall، پایش سلولی و داشبورد فارسی/انگلیسی.
- `[DESIGN]` جداسازی «هسته تصمیم‌گیری» از «آداپتور سخت‌افزار» تا تفاوت D5H و X28
  به کل سامانه نشت نکند.
- `[DESIGN]` همه ارتباط بین‌فرایندی محلی از ubus؛ بدون سوکت خصوصی موازی، مگر با
  توجیه مکتوب و تصویب معماری.

### ۱.۲ عدم دامنه

- `[LAB_ONLY]` این سند ساخت ایمیج قابل فلش برای D5H یا X28 را مشخص نمی‌کند.
- `[NO-FLASH]` آنلاک سیم، تغییر IMEI، دورزدن محدودیت اپراتور و استخراج کلید سازنده
  خارج از دامنه است.
- `[BLOCKER]` true bonding در سطح بسته، بدون سرور تجمیع و پروتکل مشخص، نباید
  به‌عنوان قابلیت آماده معرفی شود؛ در این سند فقط جای آن در معماری رزرو می‌شود.
- `[DESIGN]` پشتیبانی از مودم‌های دیگر هدف نیست؛ دستگاه‌های دیگر فقط مرجع پژوهشی‌اند.

### ۱.۳ تفاوت‌های شناخته‌شده X28 و پیامد معماری

- `[FACT-SEARCH]` برای ZLT X28 یک پروژه اجتماعی OpenWrt گزارش شده که userspace
  نسخه 23.05.5 را روی کرنل سازنده 4.19.205 اجرا می‌کند و خودش را پورت mainline
  OpenWrt نمی‌داند.
- `[FACT-SEARCH]` همان منبع، X28 را مبتنی بر MediaTek MT6890 با Wi-Fi MT7915 و
  سوییچ اترنت MT7531 معرفی می‌کند و از fw3/iptables-legacy نام می‌برد.
- `[FACT-SEARCH]` در آن پروژه، اتصال سلولی از راه پروتکل netifd سفارشی و backend
  ابزار مودم سازنده یکپارچه شده است.
- `[DESIGN]` نتیجه: HomeNet OS نباید وجود nftables، کرنل جدید، درایور mainline یا
  API استاندارد مودم را روی X28 فرض بگیرد؛ قابلیت‌ها باید در زمان اجرا کشف شوند.
- `[VERIFY-HW]` برای D5H-EA62 در جست‌وجوی این سند شاهد کافی برای نسخه کرنل،
  userspace، روش کنترل مودم یا راه بازیابی به دست نیامد؛ پس D5H تا ثبت شواهد
  جداگانه `[BLOCKER]` برای هر ادعای سازگاری باقی می‌ماند.

### ۱.۴ گیت خروج از آزمایشگاه

هیچ سرویسی از این سند روی دستگاه واقعی فعال نمی‌شود مگر اینکه همه موارد زیر ثبت شده باشد:

1. `[VERIFY-HW]` مدل دقیق، ریویژن برد، نسخه فریمور و هش ایمیج پایه.
2. `[VERIFY-HW]` بکاپ کامل و قابل بازیابی، به‌همراه آزمون واقعی restore.
3. `[VERIFY-HW]` دسترسی کنسول سریال یا راه بازیابی مستقل از شبکه.
4. `[TEST]` قبولی تست‌های بخش ۱۴ روی همان دستگاه، نه فقط QEMU.
5. `[SECURITY]` بازبینی ACLهای rpcd و نبود دسترسی write برای کاربر فقط‌خواندنی.
6. `[BLOCKER]` نبود حلقه respawn، نشت حافظه یا پرشدن فضای ذخیره‌سازی در soak test.

---

## ۲. اصول معماری

1. `[DESIGN]` **یک نویسنده برای هر منبع:** فقط مالک هر زیرسامانه حق تغییر آن را دارد؛
   داشبورد هرگز مستقیم UCI، iptables/nftables یا فایل سیستمی را ویرایش نمی‌کند.
2. `[DESIGN]` **وضعیت مطلوب جدا از وضعیت واقعی:** `desired` از UCI می‌آید،
   `observed` از netifd/مودم/کرنل خوانده می‌شود و اختلاف آن‌ها صریح گزارش می‌شود.
3. `[DESIGN]` **اعمال اتمیک و قابل برگشت:** هر تغییر چندمرحله‌ای یا کامل اعمال می‌شود
   یا به نسل قبلی برمی‌گردد؛ وضعیت نیمه‌کاره نباید پایدار بماند.
4. `[DESIGN]` **idempotency:** تکرار یک درخواست با همان `request_id` نباید اثر دوم بسازد.
5. `[DESIGN]` **نسل پیکربندی:** هر اعمال موفق `generation` یکتای افزایشی می‌گیرد؛
   رویدادهای قدیمی با نسل کمتر نادیده گرفته می‌شوند.
6. `[DESIGN]` **خرابی یک آداپتور، کل دروازه را نمی‌کشد:** خطای مودم D5H یا X28 باید
   به همان WAN محدود شود و LAN و مدیریت محلی زنده بمانند.
7. `[DESIGN]` **بدون polling کور:** رویداد ubus و اشتراک اعلان، مسیر اصلی است؛
   polling فقط برای داده‌ای که رویداد ندارد و با backoff و سقف نرخ مجاز است.
8. `[DESIGN]` **کمترین امتیاز:** هر دیمن با کاربر اختصاصی، دسترسی فایل حداقلی و
   ACL ubus حداقلی اجرا می‌شود؛ root فقط با توجیه مکتوب.
9. `[DESIGN]` **قابلیت‌محوری:** وجود هر قابلیت کرنل/مودم با probe مشخص می‌شود و
   نبود آن به‌صورت `unsupported` گزارش می‌شود، نه خطای مبهم.
10. `[DESIGN]` **مشاهده‌پذیری:** لاگ ساخت‌یافته، شمارنده، وضعیت سلامت و آخرین خطا
    برای هر سرویس از ubus قابل خواندن است.

---

## ۳. نمای کلی سامانه

```text
┌────────────────────────────────────────────────────────────────────┐
│ داشبورد فارسی/انگلیسی (LuCI یا UI سبک)                              │
└──────────────────────────────┬─────────────────────────────────────┘
                               │ HTTPS + rpcd session + ACL
┌──────────────────────────────▼─────────────────────────────────────┐
│ rpcd / uhttpd-mod-ubus        [SECURITY] مرز اعتماد                │
└──────────────────────────────┬─────────────────────────────────────┘
                               │ ubus (object / method / event)
        ┌──────────────────────┼───────────────────────┐
        ▼                      ▼                       ▼
┌───────────────┐     ┌────────────────┐     ┌──────────────────┐
│ homenet-core  │     │ homenet-policy │     │ homenet-telemetry│
│ وضعیت و تراکنش│     │ مسیر/QoS/VPN   │     │ سنجه و سلامت     │
└───────┬───────┘     └───────┬────────┘     └────────┬─────────┘
        │ ubus                │ ubus                  │ ubus
┌───────▼───────┐     ┌───────▼────────┐     ┌────────▼─────────┐
│ homenet-wan   │     │ homenet-dns-fw │     │ homenet-cellular │
│ netifd/failover│    │ DNS/firewall   │     │ آداپتور D5H/X28  │
└───────────────┘     └────────────────┘     └──────────────────┘
        ▲                      ▲                       ▲
        └──────────── procd: نظارت، respawn، trigger ─┘
                               ▲
                         ubusd (کارگزار)
```

- `[FACT-SEARCH]` در OpenWrt، procd سامانه init و ناظر فرایند است و کارهای زمان
  اجرایش، از جمله شروع/توقف سرویس و reload، از راه ubus انجام می‌شود.
- `[FACT-SEARCH]` ubus کارگزار پیام محلی OpenWrt است؛ برنامه‌ها object نام‌دار با
  method ثبت می‌کنند و دیگران آن‌ها را با آرگومان شبیه JSON صدا می‌زنند.
- `[FACT-SEARCH]` برای ubus سه الگوی اصلی وجود دارد: request/response، رویداد
  broadcast و اشتراک اعلان‌های یک object.
- `[DESIGN]` HomeNet OS هر سه الگو را به‌کار می‌گیرد، اما برای هر داده فقط یکی را
  به‌عنوان مسیر رسمی انتخاب می‌کند تا رفتار قابل پیش‌بینی بماند.

---

## ۴. فهرست دیمن‌ها و مرز مسئولیت

| سرویس procd | باینری پیشنهادی | مسئولیت | نباید انجام دهد |
|---|---|---|---|
| `homenet-core` | `/usr/sbin/homenetd` | وضعیت کلی، تراکنش پیکربندی، نسل، هماهنگی | دست‌کاری مستقیم مودم |
| `homenet-wan` | `/usr/sbin/homenet-wand` | کشف WAN، سلامت لینک، failover/load-balance | تغییر قوانین firewall |
| `homenet-cellular` | `/usr/sbin/homenet-celld` | آداپتور D5H/X28، سیم، سیگنال، APN | تصمیم مسیریابی |
| `homenet-policy` | `/usr/sbin/homenet-policyd` | policy routing، QoS، quota، سیاست VPN | خواندن مستقیم رجیستر مودم |
| `homenet-dns-fw` | `/usr/sbin/homenet-dnsfwd` | اعمال DNS/firewall از مدل تأییدشده | پذیرش قانون خام از UI |
| `homenet-telemetry` | `/usr/sbin/homenet-telemetryd` | سنجه، تاریخچه کوتاه، سلامت، هشدار | نگهداری نامحدود داده روی فلش |
| `homenet-ui-bridge` | افزونه rpcd | ترجمه درخواست UI به ubus با ACL | منطق تجاری و دورزدن ACL |
| `homenet-watchdog` | `/usr/sbin/homenet-watchdog` | بررسی ضربان و بازیابی کنترل‌شده | ریبوت بی‌قید هنگام هر خطا |

### ۴.۱ چرا چند دیمن، نه یک دیمن بزرگ؟

- `[DESIGN]` جداسازی امتیاز: آداپتور مودم ممکن است به device node نیاز داشته باشد،
  اما telemetry و UI نباید همان امتیاز را بگیرند.
- `[DESIGN]` جداسازی خرابی: کرش parser پاسخ مودم نباید policy routing را از بین ببرد.
- `[DESIGN]` آزمون‌پذیری: هر دیمن با mock ubus و mock آداپتور جدا تست می‌شود.
- `[ASSUMPTION]` هزینه حافظه چند فرایند روی D5H/X28 قابل قبول است؛ باید با RSS واقعی
  سنجیده شود و اگر نبود، ادغام `telemetry` در `core` نخستین گزینه است.

### ۴.۲ قاعده مالکیت

| منبع | مالک یگانه | خوانندگان |
|---|---|---|
| UCI `homenet` | `homenet-core` | همه، فقط خواندنی |
| وضعیت WAN و انتخاب مسیر پیش‌فرض | `homenet-wan` | core، policy، UI |
| وضعیت سیم/سیگنال/APN | `homenet-cellular` | core، wan، telemetry، UI |
| جدول‌های policy routing و markها | `homenet-policy` | core، telemetry |
| قوانین DNS/firewall تولیدشده | `homenet-dns-fw` | core |
| سنجه و هشدار | `homenet-telemetry` | core، UI |
| session و ACL | `rpcd` | UI bridge |

---

## ۵. سرویس‌های procd

### ۵.۱ قرارداد مشترک اسکریپت init

- `[FACT-SEARCH]` اسکریپت procd با `#!/bin/sh /etc/rc.common` و `USE_PROCD=1`
  مشخص می‌شود و سرویس باید در foreground بماند.
- `[FACT-SEARCH]` تعریف سرویس با `procd_open_instance`،
  `procd_set_param command ...` و `procd_close_instance` ساخته می‌شود.
- `[FACT-SEARCH]` پارامترهایی مانند `respawn`، `env`، `file`، `netdev`،
  `stdout`، `stderr`، `user` و `pidfile` در API پوسته procd وجود دارند.
- `[FACT-SEARCH]` ترتیب بوت از شماره‌های `S` در `/etc/rc.d/` می‌آید و solver
  وابستگی به سبک unit file وجود ندارد؛ پس ترتیب و آماده‌بودن باید صریح طراحی شود.
- `[DESIGN]` هیچ دیمنی خودش را daemonize نمی‌کند، double-fork نمی‌کند و pidfile
  دستی نمی‌سازد؛ procd مالک چرخه حیات است.
- `[DESIGN]` stdout/stderr به logd می‌رود؛ نوشتن لاگ چرخان روی فلش ممنوع است.

نمونه اسکلت، فقط برای آزمایشگاه:

```sh
#!/bin/sh /etc/rc.common
# [LAB_ONLY] homenet-core
START=82
STOP=12
USE_PROCD=1
PROG=/usr/sbin/homenetd

start_service() {
    procd_open_instance core
    procd_set_param command "$PROG" --foreground --config homenet
    procd_set_param respawn 3600 5 5
    procd_set_param stdout 1
    procd_set_param stderr 1
    procd_set_param user homenet
    procd_set_param file /etc/config/homenet
    procd_set_param limits core="0" nofile="1024 4096"
    procd_close_instance
}

service_triggers() {
    procd_add_reload_trigger homenet
}
```

- `[ASSUMPTION]` نام کاربر `homenet` و حدود `limits` باید با image واقعی و
  نسخه procd تطبیق داده شود؛ کپی کورکورانه ممنوع است.
- `[VERIFY-HW]` اگر jail/seccomp در build هدف فعال است، دسترسی ubus و deviceها
  باید جداگانه اعلام و تست شود؛ فعال‌سازی حدسی jail می‌تواند سرویس را بی‌صدا بشکند.

### ۵.۲ ترتیب شروع و توقف پیشنهادی

| START | سرویس | دلیل ترتیب | آماده‌بودن با چه چیزی سنجیده می‌شود؟ |
|---:|---|---|---|
| 80 | `homenet-cellular` | کشف مودم پیش از تصمیم WAN | ثبت object `homenet.cellular` |
| 81 | `homenet-wan` | خواندن netifd و ساخت مدل WAN | ثبت `homenet.wan` |
| 82 | `homenet-core` | بارگذاری نسل و هماهنگی | پاسخ `homenet.system health` |
| 83 | `homenet-policy` | اعمال مسیر/QoS پس از مدل WAN | ثبت `homenet.policy` |
| 84 | `homenet-dns-fw` | اعمال DNS/firewall پس از سیاست | ثبت `homenet.dns` و `homenet.firewall` |
| 85 | `homenet-telemetry` | سنجه پس از تثبیت وضعیت | ثبت `homenet.telemetry` |
| 86 | `homenet-watchdog` | نظارت فقط پس از بالا آمدن بقیه | نخستین ضربان موفق |
| — | `rpcd` موجود سیستم | مرز UI؛ ترتیبش دست HomeNet نیست | object `session` |

- `[DESIGN]` شماره START به‌تنهایی «آماده‌بودن» نیست؛ هر مصرف‌کننده باید با
  `ubus wait_for` یا اشتراک رویداد، نبود object را تحمل و با backoff دوباره تلاش کند.
- `[DESIGN]` STOP معکوس START است تا watchdog پیش از توقف عمدی بقیه خاموش شود و
  توقف برنامه‌ریزی‌شده را خرابی تلقی نکند.
- `[BLOCKER]` اگر در فریمور سازنده X28 یا D5H ترتیب سرویس‌های شبکه متفاوت است،
  این جدول باید بر اساس لاگ بوت واقعی بازنویسی شود، نه حدس.

### ۵.۳ سیاست respawn و ضد حلقه کرش

| سرویس | respawn پیشنهادی | رفتار پس از سقف تلاش |
|---|---|---|
| core | `3600 5 5` | ماندن در وضعیت degraded و هشدار UI |
| wan | `3600 5 8` | حفظ آخرین مسیر سالم؛ عدم حذف مسیر پیش‌فرض |
| cellular | `3600 10 5` | علامت‌گذاری WAN سلولی به‌عنوان `adapter_down` |
| policy | `3600 5 5` | حفظ قوانین موجود؛ اعمال جدید متوقف |
| dns-fw | `3600 5 5` | حفظ آخرین قوانین سالم؛ fail-closed فقط طبق سیاست |
| telemetry | `3600 15 3` | از دست رفتن سنجه مجاز؛ اثر روی ترافیک ممنوع |
| watchdog | `3600 5 3` | هشدار؛ ریبوت خودکار ممنوع در LAB |

- `[FACT-SEARCH]` procd نمونه‌های سرویس را با آستانه، فاصله و سقف تلاش قابل تنظیم
  respawn می‌کند و خروجی آن‌ها را می‌گیرد.
- `[DESIGN]` کرش تکراری باید `crash_loop` در `homenet.system health` بسازد و
  داشبورد علت آخرین خروج را نشان دهد.
- `[DESIGN]` ریبوت خودکار در `[LAB_ONLY]` پیش‌فرض خاموش است؛ فعال‌سازی آن نیازمند
  سند جدا، شمارنده پایدار و سقف ریبوت در بازه زمانی است.

### ۵.۴ reload، trigger و سیگنال

- `[FACT-SEARCH]` سرویس می‌تواند روی تغییر پیکربندی یا رویداد ubus trigger بگیرد و
  procd با مقایسه تعریف ثبت‌شده تصمیم می‌گیرد restart لازم است یا نه.
- `[DESIGN]` تغییر UCI `homenet` فقط `reload` نرم می‌سازد: دیمن پیکربندی جدید را
  اعتبارسنجی می‌کند و اگر نامعتبر بود، نسل قبلی را نگه می‌دارد.
- `[DESIGN]` `SIGHUP` یعنی «بازخوانی پیکربندی» و هرگز نباید سوکت ubus را ببندد یا
  وضعیت WAN را صفر کند.
- `[DESIGN]` تغییر netdev فقط برای سرویسی trigger می‌شود که واقعاً به ifindex آن
  وابسته است؛ trigger سراسری برای همه دیمن‌ها ممنوع است.
- `[TEST]` reload با پیکربندی خراب نباید هیچ دیمنی را بکشد و نباید generation را
  جلو ببرد.

### ۵.۵ منابع و محدودیت‌ها

- `[DESIGN]` برای هر دیمن سقف RSS، تعداد fd و نرخ لاگ در سند پیاده‌سازی ثبت می‌شود.
- `[DESIGN]` صف رویداد محدود است؛ هنگام پرشدن، رویداد telemetry قدیمی حذف می‌شود،
  اما رویداد تغییر وضعیت WAN هرگز بی‌صدا حذف نمی‌شود.
- `[DESIGN]` تاریخچه telemetry در RAM و حلقه‌ای است؛ نوشتن دوره‌ای روی فلش فقط با
  بودجه wear مشخص و رضایت صریح کاربر.
- `[VERIFY-HW]` بودجه واقعی RAM/flash روی D5H و X28 باید از دستگاه خوانده شود؛
  اعداد این سند عمداً خالی مانده‌اند تا حدس به‌صورت واقعیت منتشر نشود.

---

## ۶. قرارداد عمومی ubus

### ۶.۱ نام‌گذاری objectها

```text
homenet.system
homenet.config
homenet.wan
homenet.wan.<wan_id>
homenet.cellular
homenet.cellular.<modem_id>
homenet.policy
homenet.qos
homenet.vpn
homenet.dns
homenet.firewall
homenet.telemetry
homenet.health
```

- `[DESIGN]` `wan_id` و `modem_id` شناسه پایدار منطقی‌اند، مانند `wan_cell_1`؛
  نام اینترفیس کرنل، ifindex و مسیر device فقط ویژگی‌اند و کلید اصلی نیستند.
- `[DESIGN]` نام object پس از ثبت در یک نسخه API تغییر نمی‌کند؛ حذف یا تغییر معنا
  نیازمند افزایش `api_version` است.
- `[FACT-SEARCH]` policy هر method نام و نوع آرگومان‌ها را اعلام می‌کند، اما این
  policy به‌تنهایی schema کامل نیست و اعتبارسنجی دامنه و روابط بین فیلدها با خود
  سرویس است.

### ۶.۲ قالب پاسخ و خطا

هر method نوشتنی پاسخ زیر را برمی‌گرداند:

```json
{
  "ok": true,
  "request_id": "01JLABEXAMPLE",
  "generation": 42,
  "state": "applied",
  "warnings": []
}
```

هر خطا قالب ثابت دارد:

```json
{
  "ok": false,
  "request_id": "01JLABEXAMPLE",
  "error": {
    "code": "invalid_argument",
    "message_fa": "مقدار APN معتبر نیست.",
    "message_en": "Invalid APN value.",
    "field": "apn",
    "retryable": false
  }
}
```

کدهای خطای مجاز: `invalid_argument`، `not_found`، `conflict`، `unsupported`،
`adapter_down`، `timeout`، `permission_denied`، `internal` و `degraded`.

- `[DESIGN]` پیام خطا نباید مسیر فایل حساس، توکن، PIN سیم، رمز VPN یا پاسخ خام
  مودم حاوی شناسه دستگاه را برگرداند.
- `[SECURITY]` شناسه‌هایی مانند IMEI/IMSI/ICCID در API پیش‌فرض ماسک می‌شوند و
  نمایش کامل آن‌ها فقط با ACL مدیر و ثبت audit مجاز است.

### ۶.۳ قواعد فراخوانی

- `[DESIGN]` method خواندنی بدون اثر جانبی است و می‌تواند بارها صدا زده شود.
- `[DESIGN]` method نوشتنی `request_id` می‌گیرد و نتیجه تکراری همان درخواست را
  از حافظه کوتاه‌مدت برمی‌گرداند.
- `[DESIGN]` عملیات طولانی `job_id` برمی‌گرداند و پیشرفت با اعلان object اعلام
  می‌شود؛ نگه‌داشتن فراخوانی ubus تا پایان عملیات مودم ممنوع است.
- `[DESIGN]` timeout پیش‌فرض فراخوانی داخلی ۲ ثانیه و برای probe مودم ۱۰ ثانیه است؛
  هر timeout در پاسخ و لاگ با نام object/method ثبت می‌شود.
- `[DESIGN]` هیچ دیمنی در handler یک method، method دیگری را به‌صورت هم‌زمان و
  زنجیره‌ای صدا نمی‌زند اگر خطر deadlock یا حلقه وجود دارد؛ کار به صف داخلی می‌رود.

---

## ۷. فهرست objectها و methodها

### ۷.۱ `homenet.system`

| Method | نوع | ورودی | خروجی |
|---|---|---|---|
| `info` | read | — | مدل منطقی، `api_version`، برچسب `LAB_ONLY` |
| `health` | read | — | وضعیت هر دیمن، crash loop، آخرین خطا |
| `capabilities` | read | — | قابلیت‌های probeشده و `unsupported`ها |
| `generation` | read | — | نسل فعلی و زمان اعمال |
| `restart_service` | admin | `service`, `request_id` | نتیجه و `job_id` |
| `support_bundle` | admin | `redact: true` | شناسه بسته پشتیبانی بدون راز |

### ۷.۲ `homenet.config`

| Method | نوع | شرح |
|---|---|---|
| `get` | read | خواندن مدل پیکربندی بدون رازها |
| `validate` | read | اعتبارسنجی پیش‌نویس بدون اعمال |
| `apply` | write | تراکنش اعمال با `base_generation` و `request_id` |
| `rollback` | admin | برگشت به نسل سالم قبلی |
| `diff` | read | تفاوت نسل فعلی و پیش‌نویس، بدون نمایش راز |

- `[DESIGN]` اگر `base_generation` با نسل فعلی نخواند، پاسخ `conflict` است؛
  بازنویسی بی‌صدای تغییر هم‌زمان ممنوع است.
- `[DESIGN]` رازها در `get` و `diff` هرگز برگردانده نمی‌شوند؛ فقط `is_set: true/false`.

### ۷.۳ `homenet.wan` و `homenet.wan.<wan_id>`

| Method | نوع | شرح |
|---|---|---|
| `list` | read | فهرست WANها، نقش، اولویت، وضعیت |
| `status` | read | لینک، IP، gateway، DNS، کیفیت، آخرین تغییر |
| `probe` | write | اجرای سنجش سلامت محدود و نرخ‌محدود |
| `set_admin_state` | write | فعال/غیرفعال‌کردن منطقی WAN |
| `set_priority` | write | تغییر اولویت failover در تراکنش |
| `failover` | admin | جابه‌جایی دستی با دلیل و زمان بازگشت خودکار |
| `stats` | read | بایت، بسته، خطا و بازه اندازه‌گیری |

وضعیت‌های مجاز WAN: `unknown`، `down`، `probing`، `up`، `degraded`،
`standby`، `disabled` و `adapter_down`.

### ۷.۴ `homenet.cellular` و `homenet.cellular.<modem_id>`

| Method | نوع | شرح |
|---|---|---|
| `list` | read | مودم‌های کشف‌شده و آداپتور متناظر |
| `status` | read | ثبت شبکه، فناوری، باند، سیگنال، سیم |
| `signal` | read | RSRP/RSRQ/SINR یا `unsupported` برای هر سنجه |
| `sim_status` | read | حاضر/غایب/قفل، بدون افشای PIN |
| `set_apn` | write | تغییر APN از راه تراکنش پیکربندی |
| `set_band_lock` | admin | فقط اگر probe پشتیبانی را ثابت کرده باشد |
| `reconnect` | write | قطع/وصل کنترل‌شده داده سلولی |
| `adapter_info` | read | نام آداپتور، نسخه، قابلیت‌ها و محدودیت‌ها |

- `[BLOCKER]` `set_band_lock`، انتخاب سلول و هر فرمان اختصاصی سازنده تا وقتی روی
  D5H یا X28 واقعی با راه بازیابی تست نشده، در UI غیرفعال و در API `unsupported` است.
- `[DESIGN]` آداپتور D5H و X28 یک واسط داخلی یکسان پیاده می‌کنند؛ تفاوت فرمان‌ها
  داخل آداپتور می‌ماند و به UI نشت نمی‌کند.

### ۷.۵ `homenet.policy`، `homenet.qos` و `homenet.vpn`

| Object | Methodهای اصلی |
|---|---|
| `homenet.policy` | `list_rules`، `validate_rule`، `apply`، `explain` |
| `homenet.qos` | `status`، `set_profile`، `quota_status`، `reset_quota` |
| `homenet.vpn` | `list_tunnels`، `status`، `set_policy`، `restart_tunnel` |

- `[DESIGN]` `explain` برای یک جریان نمونه می‌گوید کدام قانون، کدام WAN و چرا
  انتخاب شده است؛ این method ابزار اصلی عیب‌یابی سیاست است.
- `[SECURITY]` قانون خام iptables/nftables از UI پذیرفته نمی‌شود؛ UI فقط مدل
  سطح‌بالا می‌فرستد و تولید قانون با `homenet-policy` یا `homenet-dns-fw` است.
- `[FACT-SEARCH]` چون در گزارش X28 از fw3/iptables-legacy نام برده شده، لایه
  تولید قانون باید backend را probe کند و نبود nftables را عادی بداند.

### ۷.۶ `homenet.dns` و `homenet.firewall`

| Object | Methodهای اصلی |
|---|---|
| `homenet.dns` | `status`، `set_upstreams`، `set_split_rules`، `flush_cache` |
| `homenet.firewall` | `status`، `validate`، `apply`، `last_good_generation` |

- `[DESIGN]` اعمال firewall دو مرحله‌ای است: ساخت مجموعه نامزد، اعتبارسنجی،
  اعمال، آزمون اتصال مدیریت، و در صورت شکست برگشت خودکار به نسل سالم.
- `[BLOCKER]` قانونی که دسترسی مدیریت محلی را قطع کند نباید بدون تأیید دوم و
  تایمر برگشت خودکار اعمال شود.

### ۷.۷ `homenet.telemetry` و `homenet.health`

| Method | نوع | شرح |
|---|---|---|
| `snapshot` | read | تصویر لحظه‌ای سنجه‌ها |
| `history` | read | تاریخچه حلقه‌ای با بازه و وضوح محدود |
| `alerts` | read | هشدارهای فعال و رفع‌شده اخیر |
| `ack_alert` | write | تأیید هشدار توسط کاربر مجاز |
| `heartbeat` | internal | ضربان دیمن‌ها؛ برای UI عمومی نیست |

---

## ۸. رویدادها و اشتراک اعلان

### ۸.۱ انتخاب الگو

- `[DESIGN]` تغییر وضعیت یک object مشخص با اعلان همان object منتشر می‌شود تا
  مشترک فقط همان را بگیرد؛ نمونه: تغییر وضعیت `homenet.wan.wan_cell_1`.
- `[DESIGN]` رویداد broadcast فقط برای رخداد سراسری کم‌تکرار است؛ نمونه:
  `homenet.config.applied` و `homenet.system.degraded`.
- `[FACT-SEARCH]` در ubus، `ubus listen` برای رویداد broadcast و
  `ubus subscribe` برای اعلان‌های یک object به‌کار می‌رود و این دو یکی نیستند.
- `[DESIGN]` هر رویداد `generation`، `timestamp`، `source` و `sequence` دارد تا
  مصرف‌کننده رویداد تکراری یا خارج از ترتیب را تشخیص دهد.

### ۸.۲ فهرست رویدادها

| رویداد/اعلان | منتشرکننده | مصرف‌کننده اصلی |
|---|---|---|
| `wan.state_changed` | `homenet-wan` | core، policy، UI |
| `wan.quality_changed` | `homenet-wan` | policy، telemetry |
| `cellular.signal_changed` | `homenet-cellular` | telemetry، UI |
| `cellular.sim_changed` | `homenet-cellular` | core، wan، UI |
| `config.applied` | `homenet-core` | همه دیمن‌ها |
| `config.rejected` | `homenet-core` | UI، telemetry |
| `policy.applied` | `homenet-policy` | core، telemetry |
| `firewall.rolled_back` | `homenet-dns-fw` | core، UI |
| `health.degraded` | `homenet-watchdog` | core، UI |
| `job.progress` | مالک job | UI |

### ۸.۳ قواعد انتشار

- `[DESIGN]` سیگنال سلولی حداکثر یک اعلان در ۵ ثانیه می‌سازد، مگر تغییر وضعیت
  ثبت شبکه یا سیم که فوری است.
- `[DESIGN]` رویداد نباید راز، PIN، توکن یا شناسه کامل دستگاه داشته باشد.
- `[DESIGN]` از دست رفتن رویداد نباید سامانه را خراب کند؛ هر مصرف‌کننده پس از
  اتصال دوباره، وضعیت کامل را با method خواندنی همگام می‌کند.
- `[TEST]` قطع و وصل ubusd در آزمایشگاه باید به ثبت دوباره objectها و همگام‌سازی
  وضعیت منجر شود، بدون ریبوت و بدون اعمال دوباره پیکربندی.

---

## ۹. مدل پیکربندی UCI و تراکنش اعمال

### ۹.۱ ساختار پیشنهادی `/etc/config/homenet`

```text
config system 'main'
    option lab_only '1'
    option api_version '1'

config wan 'wan_cell_1'
    option type 'cellular'
    option modem 'modem_1'
    option priority '10'
    option enabled '1'

config modem 'modem_1'
    option adapter 'auto'
    option apn 'internet'

config policy 'default'
    option mode 'failover'
    option sticky '1'
```

- `[DESIGN]` مقدار `lab_only '1'` در این مرحله اجباری است و UI باید برچسب
  آزمایشگاهی را همیشه نشان دهد.
- `[SECURITY]` رازها در فایل UCI عمومی ذخیره نمی‌شوند؛ جای آن‌ها ذخیره‌گاه راز
  سیستم با مجوز فایل حداقلی است و UCI فقط ارجاع نگه می‌دارد.
- `[DESIGN]` نام بخش UCI همان شناسه پایدار منطقی است تا ارجاع‌ها با تغییر نام
  اینترفیس کرنل نشکنند.

### ۹.۲ مراحل تراکنش

1. دریافت پیش‌نویس و `base_generation`.
2. اعتبارسنجی نحوی و معنایی، شامل ارجاع WAN/modem/policy.
3. ساخت برنامه اعمال مرتب‌شده برای هر دیمن مالک.
4. گرفتن snapshot از نسل سالم فعلی.
5. اعمال مرحله‌ای با timeout و ثبت پیشرفت job.
6. آزمون سلامت پس از اعمال: مدیریت محلی، مسیر پیش‌فرض و DNS.
7. در موفقیت: افزایش `generation` و انتشار `config.applied`.
8. در شکست: برگشت به snapshot، انتشار `config.rejected` و گزارش مرحله شکست.

- `[DESIGN]` هیچ مرحله‌ای نباید برای موفقیت به اینترنت وابسته باشد؛ آزمون سلامت
  محلی از آزمون دسترسی اینترنت جداست.
- `[TEST]` قطع برق شبیه‌سازی‌شده وسط تراکنش در QEMU نباید پیکربندی نیمه‌کاره
  بسازد؛ بوت بعدی یا نسل قبلی است یا نسل جدید کامل.

---

## ۱۰. آداپتورهای D5H و X28

### ۱۰.۱ واسط داخلی آداپتور

```text
probe()            -> capabilities, adapter_version, limitations
status()           -> registration, technology, band, sim_state
signal()           -> rsrp, rsrq, sinr | unsupported per field
set_apn(apn)       -> applied | unsupported | adapter_down
reconnect()        -> job_id
shutdown()         -> clean stop, no modem reset by default
```

- `[DESIGN]` هر فیلد ناموجود `null` همراه با دلیل `unsupported` است؛ صفر جعلی
  برای سیگنال یا باند ممنوع است.
- `[DESIGN]` پاسخ خام مودم فقط در لاگ debug آزمایشگاهی و پس از پاک‌سازی شناسه‌ها
  دیده می‌شود.
- `[BLOCKER]` فرمان بازنشانی کارخانه، تغییر حالت USB، تغییر IMEI و فرمان‌های
  نامستند سازنده در آداپتور مجاز نیستند.

### ۱۰.۲ X28

- `[FACT-SEARCH]` پروژه اجتماعی X28 از userspace OpenWrt 23.05.5 روی کرنل
  سازنده 4.19.205 و پروتکل netifd سفارشی با backend ابزار مودم سازنده گزارش داده است.
- `[DESIGN]` آداپتور X28 باید پشت همان واسط داخلی پنهان شود و وابستگی به ابزار
  سازنده را به‌عنوان `limitation` اعلام کند.
- `[VERIFY-HW]` نسخه دقیق ابزار مودم، رفتار هنگام نبود سیم، رفتار APN اشتباه و
  اثر restart سرویس روی ثبت شبکه باید روی دستگاه واقعی ثبت شود.
- `[BLOCKER]` از گزارش یک پروژه اجتماعی نمی‌توان سازگاری HomeNet OS با همه
  ریویژن‌های X28 را نتیجه گرفت.

### ۱۰.۳ D5H-EA62

- `[ASSUMPTION]` D5H نیز ممکن است userspace مبتنی بر OpenWrt یا کرنل سازنده داشته
  باشد، اما در این سند اثبات نشده است.
- `[BLOCKER]` تا وقتی مدل دقیق، نسخه فریمور، راه دسترسی مجاز، راه بازیابی و روش
  کنترل مودم با شواهد ثبت نشده، آداپتور D5H فقط mock و اسکلت است.
- `[DESIGN]` اسکلت D5H همه methodها را با `unsupported` یا `adapter_down`
  پاسخ می‌دهد تا UI و تست‌ها بدون سخت‌افزار توسعه یابند.
- `[VERIFY-HW]` نخستین کار D5H «جمع‌آوری شواهد فقط‌خواندنی» است، نه نصب سرویس.

---

## ۱۱. امنیت و ACL در rpcd

### ۱۱.۱ نقش‌ها

| نقش | خواندن وضعیت | تغییر پیکربندی | عملیات حساس |
|---|---:|---:|---:|
| `viewer` | بله | خیر | خیر |
| `operator` | بله | محدود | خیر |
| `admin` | بله | بله | بله، با audit |
| `internal` | فقط objectهای لازم | فقط methodهای لازم | خیر |

- `[FACT-SEARCH]` در OpenWrt، rpcd دسترسی RPC و کنترل دسترسی را فراهم می‌کند و
  ACL آن مشخص می‌کند کدام UCI، methodهای ubus، فایل‌ها و اسکریپت‌ها برای یک
  دامنه مجوز مجاز است.
- `[FACT-SEARCH]` اشتراک رویداد در ACL با method ویژه `:subscribe` روی object
  مشخص می‌شود؛ پس دسترسی خواندن method الزاماً به معنای دسترسی اشتراک نیست.
- `[SECURITY]` ACL پیش‌فرض `deny` است و هر method نوشتنی باید جداگانه در ACL
  نقش مربوط بیاید.
- `[SECURITY]` `viewer` به `support_bundle`، `restart_service`،
  `set_band_lock`، `rollback` و نمایش شناسه کامل دستگاه دسترسی ندارد.
- `[SECURITY]` هر عملیات admin با کاربر، زمان، `request_id` و نتیجه در audit
  ثبت می‌شود؛ مقدار راز در audit نمی‌آید.

### ۱۱.۲ نمونه اسکلت ACL

```json
{
  "homenet-viewer": {
    "description": "HomeNet OS read-only viewer [LAB_ONLY]",
    "read": {
      "ubus": {
        "homenet.system": ["info", "health", "capabilities"],
        "homenet.wan": ["list", "status"],
        "homenet.cellular": ["list", "status", "signal"],
        "homenet.telemetry": [":subscribe", "snapshot", "alerts"]
      }
    }
  }
}
```

- `[ASSUMPTION]` قالب دقیق ACL باید با نسخه rpcd روی image هدف تطبیق و با تست
  منفی بررسی شود؛ نمونه بالا مجوز نهایی نیست.
- `[TEST]` کاربر viewer باید برای هر method نوشتنی پاسخ `permission_denied`
  بگیرد، حتی اگر نام method را دستی صدا بزند.

### ۱۱.۳ مرز UI

- `[SECURITY]` داشبورد فقط از HTTPS و session rpcd به ubus می‌رسد؛ دسترسی مستقیم
  مرورگر به سوکت ubus وجود ندارد.
- `[SECURITY]` UI هیچ توکن ubus خام نگه نمی‌دارد و هیچ رازی را در local storage
  ذخیره نمی‌کند.
- `[DESIGN]` متن فارسی و انگلیسی خطاها از کاتالوگ پیام می‌آید؛ کد خطا ثابت و
  مستقل از زبان است.

---

## ۱۲. سلامت، لاگ و عیب‌یابی

### ۱۲.۱ وضعیت سلامت هر دیمن

```json
{
  "service": "homenet-wan",
  "state": "running",
  "pid": 1234,
  "uptime_s": 3600,
  "restarts": 0,
  "last_error": null,
  "generation": 42
}
```

- `[DESIGN]` وضعیت‌های سلامت: `starting`، `running`، `degraded`،
  `crash_loop`، `stopped` و `unknown`.
- `[DESIGN]` watchdog ضربان را از ubus می‌خواند و نبود ضربان را نخست هشدار و
  سپس restart کنترل‌شده همان سرویس می‌کند؛ ریبوت دستگاه آخرین گزینه و در LAB خاموش است.
- `[DESIGN]` لاگ هر دیمن پیشوند ثابت، سطح، `request_id` و `generation` دارد تا
  یک تراکنش در چند دیمن قابل دنبال‌کردن باشد.

### ۱۲.۲ دستورهای عیب‌یابی آزمایشگاهی

```sh
ubus list | grep '^homenet\.'
ubus -v list homenet.wan
ubus call homenet.system health
ubus call homenet.wan list
ubus subscribe homenet.wan.wan_cell_1
ubus listen homenet.config.applied
logread -e homenet
```

- `[FACT-SEARCH]` CLI ابزار ubus برای دیدن objectها، صدا زدن method، شنیدن
  رویداد و اشتراک اعلان به‌کار می‌رود و برای عیب‌یابی مناسب است.
- `[SECURITY]` خروجی `ubus monitor` ممکن است داده حساس داشته باشد؛ در بسته
  پشتیبانی پیش‌فرض قرار نمی‌گیرد.

---

## ۱۳. تسک‌های پیاده‌سازی

| شناسه | تسک | خروجی | وابستگی |
|---|---|---|---|
| `T-01` | تعریف schema قرارداد ubus و کدهای خطا | فایل schema و تست قرارداد | — |
| `T-02` | اسکلت `homenet-core` با health/generation | دیمن foreground و object سیستمی | T-01 |
| `T-03` | اسکریپت‌های procd هر هفت سرویس | init script و ترتیب START/STOP | T-02 |
| `T-04` | mock آداپتور D5H و X28 | پاسخ قطعی برای تست UI/core | T-01 |
| `T-05` | `homenet-cellular` با واسط آداپتور | list/status/signal/sim_status | T-04 |
| `T-06` | `homenet-wan` و مدل وضعیت WAN | list/status/probe/failover دستی | T-05 |
| `T-07` | تراکنش پیکربندی و rollback | apply/validate/diff/rollback | T-02 |
| `T-08` | `homenet-policy` و `explain` | قانون سطح‌بالا و توضیح انتخاب مسیر | T-06, T-07 |
| `T-09` | QoS/quota با probe backend | status و profile بدون ادعای سخت‌افزاری | T-08 |
| `T-10` | DNS/firewall دو مرحله‌ای | اعمال و برگشت خودکار | T-07 |
| `T-11` | telemetry حلقه‌ای و هشدار | snapshot/history/alerts | T-06 |
| `T-12` | ACLهای rpcd برای سه نقش | فایل ACL و تست منفی | T-01 |
| `T-13` | watchdog و crash-loop | health degraded و restart کنترل‌شده | T-03 |
| `T-14` | داشبورد فارسی/انگلیسی روی API | نمایش وضعیت و برچسب LAB_ONLY | T-12 |
| `T-15` | جمع‌آوری شواهد فقط‌خواندنی D5H | گزارش مدل/فریمور/بازیابی | گیت ایمنی |
| `T-16` | تطبیق آداپتور X28 با دستگاه واقعی | گزارش VERIFY-HW | گیت ایمنی |
| `T-17` | soak test و سنجش منابع | RSS/fd/لاگ/restart در بازه مشخص | T-03 تا T-13 |
| `T-18` | بازبینی امنیتی و حریم شناسه‌ها | گزارش ACL/audit/redaction | T-12 |

قاعده انجام تسک: تسک وقتی تمام است که کد، تست خودکار، لاگ نمونه و به‌روزرسانی
همین سند یا سند پیوندخورده هم‌زمان تحویل شود؛ «روی دستگاه من کار کرد» به‌تنهایی
معیار اتمام نیست.

---

## ۱۴. تست‌های پذیرش

### ۱۴.۱ تست قرارداد ubus

| شناسه | سناریو | معیار قبولی |
|---|---|---|
| `TC-01` | `ubus list` پس از بوت QEMU | همه objectهای بخش ۶.۱ حاضرند |
| `TC-02` | method با آرگومان غلط | `invalid_argument` و بدون اثر جانبی |
| `TC-03` | تکرار `request_id` نوشتنی | همان نتیجه، بدون اعمال دوم |
| `TC-04` | `base_generation` قدیمی | پاسخ `conflict` |
| `TC-05` | فیلد پشتیبانی‌نشده مودم | `null` + `unsupported`، نه صفر |
| `TC-06` | خطای داخلی شبیه‌سازی‌شده | قالب خطای ثابت و بدون افشای راز |

### ۱۴.۲ تست procd و بازیابی

| شناسه | سناریو | معیار قبولی |
|---|---|---|
| `TC-07` | kill یک دیمن | respawn طبق سیاست و ثبت restart |
| `TC-08` | کرش تکراری | ورود به `crash_loop` و هشدار UI |
| `TC-09` | reload با UCI خراب | نسل قبلی سالم می‌ماند |
| `TC-10` | توقف عمدی سرویس | watchdog آن را خرابی گزارش نمی‌کند |
| `TC-11` | قطع موقت ubusd در LAB | ثبت دوباره object و همگام‌سازی وضعیت |
| `TC-12` | بوت سرد QEMU | ترتیب شروع و آماده‌بودن بدون sleep ثابت |

### ۱۴.۳ تست WAN و سلولی با mock

| شناسه | سناریو | معیار قبولی |
|---|---|---|
| `TC-13` | افت کیفیت WAN اصلی | failover طبق سیاست و رویداد درست |
| `TC-14` | برگشت WAN اصلی | بازگشت فقط پس از پایداری و hysteresis |
| `TC-15` | نبود سیم در mock | `sim_changed` و WAN در وضعیت روشن |
| `TC-16` | APN نامعتبر | رد در validate، بدون قطع اتصال فعلی |
| `TC-17` | timeout آداپتور | `adapter_down` محدود به همان WAN |
| `TC-18` | سیگنال پرنوسان | سقف نرخ اعلان رعایت می‌شود |

### ۱۴.۴ تست سیاست، DNS و firewall

| شناسه | سناریو | معیار قبولی |
|---|---|---|
| `TC-19` | قانون policy معتبر | `explain` همان WAN انتخاب‌شده را توضیح می‌دهد |
| `TC-20` | قانون متناقض | رد در validate با field مشخص |
| `TC-21` | اعمال firewall خراب | برگشت خودکار به نسل سالم |
| `TC-22` | قانون قطع‌کننده مدیریت | نیازمند تأیید دوم و تایمر برگشت |
| `TC-23` | نبود nftables در mock X28 | probe، backend جایگزین یا `unsupported` روشن |
| `TC-24` | quota تمام‌شده | رفتار دقیقاً طبق سیاست ثبت‌شده، نه حدس UI |

### ۱۴.۵ تست امنیت

| شناسه | سناریو | معیار قبولی |
|---|---|---|
| `TC-25` | viewer صدا زدن method نوشتنی | `permission_denied` |
| `TC-26` | viewer اشتراک بدون ACL | رد اشتراک |
| `TC-27` | خواندن config توسط operator | رازها فقط `is_set` |
| `TC-28` | بسته پشتیبانی | بدون PIN، رمز، توکن و شناسه کامل |
| `TC-29` | عملیات admin | audit کامل بدون مقدار راز |
| `TC-30` | ورودی تزریقی در APN/نام قانون | رد اعتبارسنجی، بدون اجرای فرمان |

### ۱۴.۶ تست سخت‌افزاری، فقط پس از گیت ایمنی

| شناسه | دستگاه | سناریو | معیار قبولی |
|---|---|---|---|
| `TC-HW-01` | X28 | بوت و ثبت objectها | لاگ بوت و health سالم |
| `TC-HW-02` | X28 | نبود/حضور سیم | وضعیت درست بدون ریبوت |
| `TC-HW-03` | X28 | restart سرویس سلولی | ثبت شبکه و مسیر بازیابی می‌شود |
| `TC-HW-04` | D5H | شواهد فقط‌خواندنی | مدل/فریمور/بازیابی ثبت‌شده |
| `TC-HW-05` | D5H | mock تا آداپتور واقعی | فقط پس از TC-HW-04 و تصویب جدا |
| `TC-HW-06` | هر دو | soak test | بدون crash loop، نشت fd یا پرشدن فلش |

---

## ۱۵. تصمیم‌های باز و ریسک‌ها

1. `[ASSUMPTION]` زبان پیاده‌سازی دیمن‌ها: C با libubox/ubus سبک‌تر است، اما
   سرعت توسعه و ایمنی حافظه باید با مهارت تیم و اندازه باینری سنجیده شود.
2. `[ASSUMPTION]` استفاده از LuCI در برابر UI سبک مستقل؛ معیار تصمیم اندازه،
   ACL آماده، فارسی‌سازی و هزینه نگهداری است.
3. `[BLOCKER]` روش رسمی و امن کنترل مودم D5H هنوز در این سند ثابت نشده است.
4. `[VERIFY-HW]` رفتار ابزار مودم X28 هنگام خطا، timeout و restart ناشناخته است.
5. `[DESIGN]` bonding واقعی نیازمند طراحی پروتکل و سرور تجمیع جداست و در این
   سند فقط مرز `homenet.policy` برای آن رزرو شده است.
6. `[SECURITY]` ذخیره‌گاه راز روی image هدف باید مشخص شود؛ ذخیره رمز VPN در UCI
   عمومی پذیرفته نیست.
7. `[VERIFY-HW]` بودجه RAM/flash و وجود jail/seccomp روی هر دو دستگاه باید
   اندازه‌گیری شود.
8. `[DESIGN]` مهاجرت پیکربندی بین نسخه‌های API نیازمند `config_version` و تست
   ارتقا/بازگشت است.

---

## ۱۶. منابع جست‌وجوشده

برچسب منبع: `[FACT-SEARCH]` برای گزاره‌های procd، ubus، rpcd و وضعیت گزارش‌شده
X28 در متن، از نتایج زیر استفاده شده است. هیچ URLی ساخته یا حدس زده نشده است.

1. procd — init، نظارت سرویس، respawn، trigger و کنترل از راه ubus:
   https://lxr.openwrt.org/source/procd/README.md
2. اسکریپت init با procd — foreground، `USE_PROCD=1` و پارامترهای instance:
   https://oldwiki.archive.openwrt.org/inbox/procd-init-scripts?rev=1516400459&
3. راهنمای ubus — object/method، رویداد و اشتراک اعلان:
   https://gabrielaleks.com/blog/ubus-a-guide-to-openwrts-micro-bus/
4. CLI ابزار ubus — `list`، `call`، `listen`، `subscribe` و `monitor`:
   https://embedai.com.cn/en/posts/openwrt-ubus-cli
5. مدل داده ubus — blobmsg و محدودیت policy به‌عنوان schema:
   https://embedai.com.cn/en/posts/openwrt-ubus-data-model
6. ACL در rpcd — مجوز UCI/ubus و method ویژه `:subscribe`:
   https://deepwiki.com/tano-systems/luci-app-tn-swupdate/4.2-access-control-(acl)
7. گزارش پروژه اجتماعی ZLT X28 — userspace 23.05.5، کرنل سازنده 4.19.205،
   MT6890 و netifd سفارشی:
   https://forum.openwrt.org/t/zlt-x28-5g-cpe-mt6890-custom-openwrt-23-05-running-as-my-daily-router-heading-for-a-stable-release-need-advice-on-publishing-and-the-wiki-page/254974/1
8. شرح فنی همان مسیر X28 و محدودیت «یک دستگاه، یک سیم، یک اپراتور» در نسخه گزارش‌شده:
   https://alinaderiparizi.com/blog/embedded/network/openwrt/2026/11/03/zlt-x28-openwrt.html

---

## ۱۷. جمع‌بندی تصمیم

- `[DESIGN]` معماری پیشنهادی: هفت سرویس اصلی زیر procd، یک مرز امنیتی rpcd،
  قرارداد واحد ubus و آداپتور جدا برای D5H و X28.
- `[LAB_ONLY]` تا پیش از شواهد سخت‌افزاری و قبولی تست‌های بخش ۱۴، این معماری
  فقط برای QEMU، mock و دستگاه آزمایشگاهی دارای بازیابی است.
- `[BLOCKER]` مهم‌ترین مانع فعلی D5H نبود شواهد کافی و مهم‌ترین ریسک X28
  وابستگی به کرنل و ابزار مودم سازنده است.
- `[DESIGN]` گام بعدی درست، پیاده‌سازی T-01 تا T-04 و تست قرارداد است؛ شروع از
  فلش‌کردن یا فرمان اختصاصی مودم، ترتیب مهندسی را وارونه می‌کند.
