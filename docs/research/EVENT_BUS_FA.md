# HomeNet OS — مشخصات یکپارچه‌سازی Event Bus و Hotplug

> **برچسب کلی: `[LAB_ONLY]`**
> **دامنهٔ سخت‌افزاری: فقط GreenPacket D5H-EA62 (D5H) و ZLT X28**
> **وضعیت: مشخصات پژوهشی/آزمایشگاهی؛ نه ادعای firmware آماده، نه مجوز استقرار روی دستگاه واقعی**
> **زبان سند: فارسی؛ نام رویدادها، فیلدها و شناسه‌های فنی عمداً انگلیسی می‌مانند.**

---

## ۰. برچسب‌ها و نحوهٔ خواندن سند

| برچسب | معنی |
|---|---|
| `[LAB_ONLY]` | فقط برای نمونهٔ آزمایشگاهی، QEMU/netns یا دستگاه تستِ قابل‌بازیابی؛ پیش‌فرض خاموش در هر build دیگر |
| `[مستند-عمومی]` | رفتار مستندشدهٔ یک پروژهٔ عمومی (مثلاً OpenWrt/procd/netifd)؛ به‌خودی‌خود ثابت نمی‌کند D5H/X28 همان رفتار را دارند |
| `[طرح-پیشنهادی]` | تصمیم طراحی HomeNet OS در این سند؛ هنوز پیاده‌سازی/اعتبارسنجی نشده است |
| `[نامشخص-D5H/X28]` | روی D5H یا X28 اثبات نشده؛ نباید در کد به‌صورت فرض سخت نوشته شود |
| `[شاهد-لازم]` | پیش از فعال‌کردن قابلیت، خروجی/لاگ/تست مشخصی از دستگاه یا محیط آزمایش لازم است |
| `[ایمنی]` | الزام امنیتی یا جلوگیری از آسیب/قطعی/نشت داده |
| `[تست]` | مورد آزمون قابل‌اجرا با معیار قبولی روشن |

قاعدهٔ خواندن: هر جا `[مستند-عمومی]` آمده، منبع در بخش «منابع» هست.
هر جا `[نامشخص-D5H/X28]` آمده، پیاده‌ساز حق ندارد آن را با حدس پر کند؛
باید adapter را خاموش نگه دارد یا پشت feature-flag و evidence gate بگذارد.

---

## ۱. هدف، غیرهدف و مرزها

### ۱.۱ هدف `[طرح-پیشنهادی]`

۱. یک **گذرگاه رویداد داخلی نرمال‌شده** برای HomeNet OS تعریف شود تا مصرف‌کننده‌ها
   (سیاست multi-WAN، firewall، DNS، QoS/quota، VPN policy، داشبورد و telemetry)
   مستقیماً به اسکریپت‌های hotplug، خروجی AT، یا جزئیات netifd/کرنل گره نخورند.
۲. رویدادهای خامِ چند منبع — kernel uevent، rtnetlink، procd hotplug،
   netifd iface، مودم سلولی، Wi-Fi، DHCP/DNS، تغییر config و health-check —
   به یک قالب واحد با ترتیب، deduplication و snapshot قابل‌بازیابی تبدیل شوند.
۳. رفتار در برابر flap، رویداد تکراری، رویداد خارج از ترتیب، crash مصرف‌کننده،
   پرشدن صف و reboot، از پیش مشخص و تست‌پذیر باشد؛ نه وابسته به شانس زمان‌بندی.
۴. روی هر دو هدف D5H و X28 یک قرارداد واحد داشته باشیم، حتی اگر adapter زیرین
   آن‌ها متفاوت از آب دربیاید `[نامشخص-D5H/X28]`.

### ۱.۲ غیرهدف

- این سند firmware، image، روش فلش، پارتیشن‌بندی یا recovery را مشخص نمی‌کند.
- این سند ثابت نمی‌کند روی D5H/X28 اصلاً OpenWrt، procd، netifd یا ubus وجود دارد
  `[نامشخص-D5H/X28] [شاهد-لازم]`.
- جایگزین‌کردن netifd/procd/ModemManager هدف نیست؛ هدف، لایهٔ نرمال‌سازی بالای آن‌هاست.
- تضمین تحویل رویداد به سرویس بیرونی (ابر، پیام‌رسان، webhook) در این سند نیست؛
  گذرگاه داخلی است و خروجی بیرونی، اگر روزی لازم شد، مصرف‌کنندهٔ جدا با صف خودش است.
- «true bonding» یا سیاست مسیریابی در این سند تصمیم‌گیری نمی‌شود؛ فقط رویدادهایی
  که آن سیاست مصرف می‌کند تعریف می‌شود.

### ۱.۳ مرز LAB_ONLY `[LAB_ONLY] [ایمنی]`

- همهٔ adapterها و مصرف‌کننده‌های این سند در build آزمایشگاهی با flag صریح
  `homenet.events.enabled=0` به‌صورت پیش‌فرض خاموش‌اند تا وقتی تست‌های بخش ۱۵ پاس شوند.
- هیچ اسکریپت hotplug این طرح نباید روی دستگاهی که راه بازیابیِ اثبات‌شده ندارد نصب شود.
- رویداد آزمایشیِ تزریقی (synthetic) باید `origin=synthetic` داشته باشد و هرگز
  نباید با رویداد واقعی قاطی یا در لاگ به‌عنوان واقعیت ثبت شود.
- اگر منبع رویداد روی یک مدل اثبات نشد، آن مدل فقط snapshot/polling محدود می‌گیرد
  و در UI با برچسب «محدود/آزمایشگاهی» دیده می‌شود؛ سکوتِ منبع نباید «سالم» نمایش داده شود.

---

## ۲. اصول طراحی

### ۲.۱ رویداد «اشاره» است، نه حقیقت نهایی `[طرح-پیشنهادی]`

- هر رویداد خام فقط می‌گوید «چیزی احتمالاً عوض شده؛ دوباره نگاه کن».
- وضعیت معتبر از **snapshot خوانده‌شده از منبع** می‌آید: مثلاً وضعیت netifd،
  `ip link/addr/route`، یا پرس‌وجوی مودم؛ نه از payload ناقص hotplug.
- دلیل: در hotplug رابط، متغیرهایی مثل `DEVICE` ممکن است هنگام `ifdown` حاضر نباشند
  و آدرس ممکن است هنگام `ifup` هنوز تخصیص نیافته باشد `[مستند-عمومی]`.
- نتیجه: handlerها نباید فقط با دیدن `ifup` مسیر/NAT/DNS بسازند؛ باید نسل
  (generation) فعلی را بخوانند و اگر آدرس/گیت‌وی آماده نیست، در حالت `pending` بمانند.

### ۲.۲ Snapshot + Delta، نه فقط Delta

- مشترک جدید اول snapshot کامل با `snapshot_seq` می‌گیرد، بعد deltaهای بعد از آن را.
- اگر شکاف توالی (gap) دیده شد، مشترک delta را دور می‌ریزد و resync می‌کند.
- دلیل: رویدادهای ubus اعلان‌اند، نه صف قابل‌اعتماد؛ فرایند خاموش، رویداد را از دست می‌دهد
  `[مستند-عمومی]`. همین منطق برای هر گذرگاه سبک داخلی هم اعمال می‌شود.
- پس هیچ مصرف‌کننده‌ای نباید برای درستیِ کارش به «حتماً همهٔ رویدادها را دیده‌ام» تکیه کند.

### ۲.۳ Idempotency در همهٔ لایه‌ها

- دریافت دوبارهٔ یک رویداد، اجرای دوبارهٔ handler و replay هنگام boot باید بی‌خطر باشد.
- هر handler بر اساس `(entity, generation)` کار می‌کند: اگر generation اعمال‌شده
  بزرگ‌تر یا مساوی است، کار تکراری انجام نمی‌شود.
- ساخت قاعدهٔ firewall/route باید «ensure» باشد، نه «add کور»؛ حذف هم باید
  نبودنِ قاعده را موفقیت حساب کند.

### ۲.۴ ترتیب فقط داخل یک موجودیت تضمین می‌شود

- ترتیب سراسری بین WAN1، مودم، Wi-Fi و config تضمین نمی‌شود و نباید لازم باشد.
- ترتیب داخل یک موجودیت (مثلاً `wan:cellular0`) با `entity_seq` یکنواخت حفظ می‌شود.
- رویداد دیررسیده با `entity_seq` قدیمی‌تر، وضعیت جدیدتر را عقب نمی‌برد؛
  فقط در شمارندهٔ `stale_dropped` ثبت می‌شود.

### ۲.۵ هیچ hotplugای نباید block کند `[ایمنی]`

- اسکریپت hotplug فقط اعتبارسنجی سبک، ساخت envelope و enqueue غیرمسدودکننده انجام می‌دهد.
- ممنوع در hotplug: `sleep` طولانی، ping، DNS lookup، AT command، restart سرویس،
  بازنویسی config، یا صدا زدن هم‌زمانِ مصرف‌کننده‌ها.
- سقف زمانی shim: هدف آزمایشگاهی p95 زیر ۵۰ms و timeout سخت ۲ ثانیه `[LAB_ONLY]`.
- کار سنگین در daemon مصرف‌کننده با صف، timeout و circuit-breaker خودش انجام می‌شود.

### ۲.۶ صف محدود و backpressure صریح

- هیچ صف نامحدودی وجود ندارد؛ هر lane سقف تعداد و سقف بایت دارد.
- هنگام پرشدن، رفتار از پیش معلوم است: coalesce رویدادهای هم‌موجودیت،
  حذف telemetry کم‌اولویت، و برای رویداد حیاتیِ حذف‌شده، اجبار به resync.
- از دست رفتن خاموش (silent drop) ممنوع است؛ هر حذف شمارنده و لاگ نرخ‌محدود دارد.

### ۲.۷ جداسازی «link» از «سلامت اینترنت»

- بالا بودن carrier/interface با سالم بودن اینترنت یکی نیست.
- `link.up`، `iface.up`، `addr.ready` و `health.online` چهار حقیقت جدا هستند.
- تجربهٔ mwan3 نشان می‌دهد hotplug وضعیت رابط را می‌دهد و tracking جداگانه
  (مثلاً ping) سلامت را می‌سنجد و خودش رویداد hotplug مصنوعی صادر می‌کند
  `[مستند-عمومی]`؛ در HomeNet این دو لایه عمداً جدا و با نام جدا نگه داشته می‌شوند
  تا failover به‌خاطر یک ping ناموفق، رابط را «حذف‌شده» جا نزند.

---

## ۳. معماری مرجع

```text
┌──────────────────────────── منابع خام ────────────────────────────┐
│ kernel uevent (NETLINK_KOBJECT_UEVENT)                            │
│ rtnetlink (NETLINK_ROUTE: link/addr/route)                        │
│ procd hotplug  /etc/hotplug.d/{net,iface,...}   [اگر موجود باشد]  │
│ netifd ubus    network.interface.* / network.device.* [اگر باشد]  │
│ modem adapter  AT / QMI / MBIM / vendor API     [نامشخص-D5H/X28]  │
│ hostapd/wpa    رویداد Wi-Fi                     [اگر موجود باشد]  │
│ DHCP/DNS       lease و تغییر resolver                            │
│ config store   تغییر UCI یا معادل آن                              │
│ health tracker probeهای زمان‌بندی‌شده                             │
└──────────────────────────────┬────────────────────────────────────┘
                               │ adapterهای نازک، فقط ترجمه
┌──────────────────────────────▼────────────────────────────────────┐
│ homenet-eventd  [LAB_ONLY]                                        │
│  validate → normalize → dedupe → coalesce/debounce → sequence    │
│  entity state store + snapshot + ring journal (tmpfs)             │
│  publish: ubus object (اگر هست) و/یا Unix socket محلی              │
└──────────────────────────────┬────────────────────────────────────┘
                               │ snapshot + delta، با generation
┌──────────────────────────────▼────────────────────────────────────┐
│ مصرف‌کننده‌ها (هر کدام صف و timeout جدا)                            │
│  wan-policy │ firewall │ dns │ qos/quota │ vpn-policy │ dashboard │
│  telemetry/log (کم‌اولویت، قابل‌حذف)                                │
└───────────────────────────────────────────────────────────────────┘
```

### ۳.۱ نقش هر جزء

| جزء | مسئولیت | نباید انجام دهد |
|---|---|---|
| shim hotplug | گرفتن env مجاز، ساخت رکورد خام، enqueue | تصمیم‌گیری، sleep، تغییر شبکه |
| adapter | ترجمهٔ منبع خام به رویداد نرمال + خواندن snapshot منبع | اعمال سیاست WAN |
| `homenet-eventd` | ترتیب، dedupe، debounce، نگهداری وضعیت موجودیت‌ها، انتشار | اجرای مستقیم iptables/route به‌جای مصرف‌کننده |
| مصرف‌کننده | اعمال idempotent اثر جانبی بر اساس generation | اعتماد کور به payload رویداد |
| داشبورد | نمایش snapshot و تازگی داده (`age_ms`، `stale`) | نمایش «سالم» وقتی منبع ساکت/قطع است |

### ۳.۲ چرا daemon جدا، نه فقط اسکریپت hotplug؟ `[طرح-پیشنهادی]`

- اسکریپت‌های hotplug به ترتیب نام فایل اجرا می‌شوند و هر کدام می‌تواند کند/خراب باشد؛
  ترتیب عددی پیشوندها قرارداد معماری نیست و نباید مبنای درستی قرار گیرد.
- daemon جدا امکان debounce، coalescing، snapshot، شمارنده و تست واحد می‌دهد.
- اگر روی یک مدل daemon ممکن نبود `[نامشخص-D5H/X28]`، قرارداد رویداد همین می‌ماند
  و فقط پیاده‌سازی به spool فایلی + پردازش دوره‌ای تنزل می‌کند (بخش ۹.۴).

### ۳.۳ رابطه با ubus `[مستند-عمومی]`

- در OpenWrt، ubus گذرگاه IPC سبک است؛ `ubusd` پیام‌ها را پخش می‌کند،
  اشیا (object) متد دارند، اعلان (notification) به مشترک‌ها می‌رسد و
  رویداد عمومی با `ubus send`/`ubus listen` از اعلانِ شیء با `ubus subscribe`
  جداست.
- netifd وضعیت رابط/دستگاه را روی اشیای `network.interface.*` و
  `network.device.*` عرضه می‌کند و `ifup/ifdown/ifstatus` روی همان سوارند.
- procd هم init/supervisor است هم hotplug daemon: uevent کرنل را از netlink می‌خواند،
  با قواعد `/etc/hotplug.json` تطبیق می‌دهد و اسکریپت‌های `/etc/hotplug.d/<subsystem>/`
  را صدا می‌زند؛ هر subsystem یک شیء `hotplug.<subsystem>` روی ubus هم دارد.
- نتیجه برای HomeNet: اگر ubus روی هدف موجود بود `[شاهد-لازم]`، انتشار نرمال‌شده
  روی ubus انجام می‌شود؛ اما منطق درستی (snapshot/resync) به ubus وابسته نمی‌شود،
  چون اعلان ازدست‌رفته قابل‌بازیابی نیست.

---

## ۴. قرارداد envelope رویداد

### ۴.۱ فیلدهای اجباری `[طرح-پیشنهادی]`

| فیلد | نوع | توضیح |
|---|---|---|
| `schema` | string | ثابت: `homenet.event/1` |
| `event_id` | string | یکتای تصادفی/ترتیبی؛ برای ردیابی، نه برای ترتیب |
| `type` | string | نام رویداد از کاتالوگ بخش ۵، مثل `iface.up` |
| `entity` | string | موجودیت پایدار، مثل `wan:cellular0`، `link:eth0`، `modem:0` |
| `entity_seq` | uint64 | توالی یکنواخت داخل همان موجودیت |
| `generation` | uint64 | نسل وضعیت موجودیت؛ با هر تغییر معنادار وضعیت زیاد می‌شود |
| `boot_epoch` | string | شناسهٔ boot فعلی؛ رویداد boot قبلی معتبر نیست |
| `ts_mono_ms` | uint64 | زمان monotonic برای ترتیب/فاصله؛ مبنای اصلی |
| `ts_wall` | string/null | زمان دیواری ISO-8601 اگر ساعت معتبر است، وگرنه `null` |
| `origin` | enum | `kernel`، `procd`، `netifd`، `modem`، `wifi`، `config`، `health`، `synthetic`، `poll` |
| `confidence` | enum | `observed` (مشاهدهٔ مستقیم)، `inferred` (استنباط)، `stale` |
| `payload` | object | فقط فیلدهای مجاز همان نوع رویداد؛ بدون دادهٔ حساس |
| `caused_by` | string/null | `event_id` رویداد علت، اگر معلوم است |

### ۴.۲ قواعد envelope

- فیلد ناشناخته در payload باید توسط مصرف‌کننده نادیده گرفته شود (سازگاری رو به جلو).
- حذف/تغییر معنای فیلد اجباری یعنی `schema` جدید؛ تغییر خاموش ممنوع.
- سقف اندازهٔ envelope: ۴KiB در آزمایشگاه؛ payload بزرگ‌تر رد و شمارش می‌شود `[LAB_ONLY]`.
- هیچ‌گاه در payload: IMEI، IMSI، ICCID، MSISDN، رمز APN/Wi-Fi، توکن،
  یا IP عمومی کاملِ کاربر برای telemetry بیرونی `[ایمنی]`.
  برای همبستگی داخلی، در صورت نیاز فقط hash نمک‌دارِ کوتاه مجاز است.
- نام رابط/دستگاه از منبع خام «دادهٔ غیرقابل‌اعتماد» است: الگوی مجاز
  `^[A-Za-z0-9_.\-]{1,32}$`؛ خارج از آن، رویداد قرنطینه و لاگ می‌شود `[ایمنی]`.

### ۴.۳ نمونه

```json
{
  "schema": "homenet.event/1",
  "event_id": "01JLABEXAMPLE0000000000000",
  "type": "iface.up",
  "entity": "wan:cellular0",
  "entity_seq": 41,
  "generation": 7,
  "boot_epoch": "lab-boot-0001",
  "ts_mono_ms": 182340,
  "ts_wall": null,
  "origin": "netifd",
  "confidence": "observed",
  "caused_by": null,
  "payload": {
    "interface": "cellular0",
    "device": "wwan0",
    "proto": "unknown",
    "addr_ready": false,
    "pending": true
  }
}
```

نکته: `proto: "unknown"` و نام `wwan0` در این مثال فرضی‌اند؛ روی D5H/X28
نام واقعی رابط و پروتکل مودم `[نامشخص-D5H/X28] [شاهد-لازم]` است.

---

## ۵. کاتالوگ رویدادها

### ۵.۱ دستگاه و لینک (kernel / procd / rtnetlink)

| نوع | معنی | payload مجاز | نکته |
|---|---|---|---|
| `device.added` | دستگاه شبکه/ USB ظاهر شد | `device`, `subsystem`, `driver` | هنوز به معنی آماده‌بودن WAN نیست |
| `device.removed` | دستگاه حذف شد | `device`, `subsystem` | حذف ممکن است بدون `ifdown` تمیز بیاید |
| `link.carrier_up` | carrier برقرار شد | `device`, `speed_mbps?`, `duplex?` | از rtnetlink یا uevent |
| `link.carrier_down` | carrier قطع شد | `device` | نامزد debounce کوتاه (بخش ۷) |
| `link.admin_up` / `link.admin_down` | تغییر `IFF_UP` | `device` | با carrier یکی نیست |
| `link.mtu_changed` | تغییر MTU | `device`, `mtu` | مصرف‌کنندهٔ QoS/VPN باید ببیند |

مبنای عمومی: rtnetlink با گروه‌های `RTMGRP_LINK` و گروه‌های آدرس،
پیام‌های `RTM_NEWLINK/RTM_DELLINK` و `RTM_NEWADDR/RTM_DELADDR` می‌دهد و
`IFF_UP` (اداری) از `IFF_RUNNING`/carrier (عملیاتی) جداست `[مستند-عمومی]`.
uevent کرنل روی `NETLINK_KOBJECT_UEVENT` برای add/remove دستگاه می‌آید `[مستند-عمومی]`.

### ۵.۲ رابط منطقی و آدرس (netifd یا معادل آن)

| نوع | معنی | payload مجاز | نکته |
|---|---|---|---|
| `iface.pending` | رابط در حال بالا آمدن است | `interface`, `device?` | تایمر pending لازم است |
| `iface.up` | رابط منطقی بالا آمد | `interface`, `device?`, `proto?` | آدرس ممکن است هنوز آماده نباشد |
| `iface.down` | رابط پایین آمد | `interface` | `device` ممکن است غایب باشد |
| `iface.failed` | بالا آمدن شکست خورد | `interface`, `reason_code` | متن خام خطای vendor ذخیره نمی‌شود |
| `iface.updated` | به‌روزرسانی رابط | `interface`, `addrs_changed`, `prefixes_changed` | معادل مفهومی `ifupdate` |
| `addr.added` / `addr.removed` | آدرس IP اضافه/حذف شد | `interface`, `family`, `prefix_len` | خود آدرس فقط داخلی و حداقلی |
| `route.default_changed` | گیت‌وی پیش‌فرض عوض شد | `interface`, `family` | سیاست WAN باید generation را چک کند |
| `dns.resolver_changed` | resolverهای رابط عوض شدند | `interface`, `count` | نشانی resolver در telemetry بیرونی نمی‌رود |

مبنای عمومی: اسکریپت‌های `/etc/hotplug.d/iface/` متغیرهای `ACTION`
(از جمله `ifup`، `ifdown`، `ifup-failed`، `ifupdate`) و `INTERFACE` و در صورت
کاربرد `DEVICE` می‌گیرند `[مستند-عمومی]`. نگاشت HomeNet از همین‌ها شروع می‌شود،
اما به کامل‌بودنشان اعتماد نمی‌کند (بخش ۲.۱).

### ۵.۳ مودم سلولی و SIM `[نامشخص-D5H/X28]`

| نوع | معنی | payload مجاز | نکته |
|---|---|---|---|
| `modem.appeared` / `modem.disappeared` | مودم شناسایی/گم شد | `modem`, `transport` | transport می‌تواند `usb`/`internal`/`unknown` باشد |
| `modem.state_changed` | تغییر وضعیت کلی مودم | `from`, `to`, `reason_code` | الگوی عمومی ModemManager: سیگنال تغییر وضعیت با old/new/reason `[مستند-عمومی]` |
| `sim.inserted` / `sim.removed` / `sim.locked` | رویداد SIM | `slot` | بدون ICCID/IMSI `[ایمنی]` |
| `cell.registered` / `cell.deregistered` | ثبت روی شبکه | `rat` (مثل LTE/NR/unknown) | نام اپراتور فقط نمایش محلی |
| `bearer.up` / `bearer.down` | نشست داده برقرار/قطع | `bearer`, `ip_family` | بدون APN credential |
| `modem.signal_bucket_changed` | تغییر معنادار کیفیت سیگنال | `bucket` (مثل `poor/fair/good`) | نه هر نمونهٔ خام؛ ضد flood |
| `modem.reset_detected` | ریست/ری‌انومریشن مودم | `modem` | باید generation موجودیت را جلو ببرد |

- روی D5H/X28 معلوم نیست مودم داخلی است یا USB، پروتکل کنترل AT است یا QMI/MBIM
  یا API اختصاصی vendor، و اصلاً رویداد SIM/ثبت شبکه در دسترس هست یا نه
  `[نامشخص-D5H/X28] [شاهد-لازم]`.
- پس adapter مودم پشت interface انتزاعی می‌نشیند و هر رویدادی که منبعش اثبات نشده،
  تولید نمی‌شود؛ جعل رویداد از روی حدس (مثلاً از روی ping) ممنوع است.
- الگوی مرجع عمومی برای شکل رویدادها ModemManager است: وضعیت مودم، bearerها و
  سیگنال‌ها با سیگنال D-Bus اعلام می‌شوند `[مستند-عمومی]`؛ این فقط الگوی نام‌گذاری
  و معناست، نه ادعای وجود ModemManager روی هدف.

### ۵.۴ Wi-Fi، DHCP و مشتری‌ها

| نوع | معنی | payload مجاز | نکته |
|---|---|---|---|
| `wifi.radio_up` / `wifi.radio_down` | رادیو بالا/پایین | `radio` | جدا از وضعیت SSID |
| `wifi.sta_connected` / `wifi.sta_disconnected` | اتصال/قطع ایستگاه | `radio`, `sta_hash` | MAC خام در لاگ/telemetry نمی‌رود `[ایمنی]` |
| `dhcp.lease_acquired` / `dhcp.lease_expired` | اجارهٔ DHCP | `interface`, `family` | برای WAN و LAN با entity جدا |
| `neigh.reachability_changed` | تغییر دسترس‌پذیری همسایه | `interface`, `state` | اختیاری؛ پیش‌فرض خاموش به‌خاطر flood |

### ۵.۵ سلامت، سیاست و سیستم

| نوع | معنی | payload مجاز | نکته |
|---|---|---|---|
| `health.probe_failed` / `health.probe_ok` | نتیجهٔ یک probe | `wan`, `probe_kind` | خام؛ مستقیم failover نمی‌کند |
| `health.online` / `health.offline` | جمع‌بندی سلامت با hysteresis | `wan`, `since_ms` | ورودی سیاست WAN |
| `wan.selected` / `wan.deselected` | انتخاب/حذف از مسیر فعال | `wan`, `policy` | خروجی سیاست، برای بقیهٔ مصرف‌کننده‌ها |
| `config.changed` | تغییر پیکربندی مرتبط | `section`, `keys_changed` | بدون مقدار حساس |
| `config.applied` / `config.apply_failed` | اعمال پیکربندی تمام شد/شکست خورد | `section`, `generation` | داشبورد باید این را نشان دهد |
| `service.started` / `service.crashed` / `service.restarted` | چرخهٔ حیات سرویس HomeNet | `service`, `restarts` | crash loop باید دیده شود |
| `system.boot_completed` | پایان boot و coldplug | `boot_epoch` | مرز replay |
| `system.time_synced` | ساعت معتبر شد | — | `ts_wall` از این به بعد معتبر است |
| `events.gap_detected` | شکاف توالی/حذف رویداد حیاتی | `lane`, `dropped` | مصرف‌کننده را مجبور به resync می‌کند |
| `events.resync_completed` | snapshot تازه اعمال شد | `snapshot_seq` | پایان وضعیت نامطمئن |

### ۵.۶ قواعد نام‌گذاری

- قالب: `<حوزه>.<فعل_گذشته یا وضعیت>` با حروف کوچک و نقطه؛ بدون نام vendor در نام رویداد.
- رویداد جدید اول در این کاتالوگ با payload مجاز و تست اضافه می‌شود، بعد در کد.
- رویداد منسوخ حذف نمی‌شود؛ `deprecated` علامت می‌خورد و دست‌کم یک نسخهٔ schema می‌ماند.

---

## ۶. مدل وضعیت موجودیت WAN

### ۶.۱ وضعیت‌ها `[طرح-پیشنهادی]`

```text
absent → present → link_up → iface_pending → addr_ready → health_online
   ↑         │          │            │             │             │
   └─────────┴──────────┴────────────┴─────────────┴─────────────┘
              هر قطع/حذف/شکست: برگشت به وضعیت متناسب + generation++
```

| وضعیت | شرط ورود | خروجی مجاز برای سیاست WAN |
|---|---|---|
| `absent` | دستگاه/مودم نیست | حذف از نامزدها |
| `present` | دستگاه دیده شد، carrier معلوم نیست | فقط نمایش |
| `link_up` | carrier برقرار | شروع iface؛ هنوز ترافیک نه |
| `iface_pending` | رابط در حال مذاکره (DHCP/PPPoE/bearer) | تایمر و retry محدود |
| `addr_ready` | آدرس و گیت‌وی معتبر خوانده شد | نامزد failover/load-balance |
| `health_online` | probeها با hysteresis سالم‌اند | انتخاب‌پذیر به‌عنوان مسیر فعال |
| `degraded` | آدرس هست ولی سلامت/کیفیت بد است | تنزل اولویت، نه حذف ناگهانی |
| `failed` | شکست تکراری/تایم‌اوت pending | backoff و اعلام به UI |

### ۶.۲ قواعد گذار

- گذار فقط با شاهد انجام می‌شود: مثلاً `addr_ready` بدون خواندن آدرس از snapshot ممنوع.
- هر گذار معنادار `generation` را زیاد می‌کند؛ رویداد تکراریِ همان وضعیت نه.
- `health_offline` به‌تنهایی موجودیت را `absent` نمی‌کند؛ رابط و آدرس سر جایشان می‌مانند.
- حذف دستگاه (`device.removed`) از هر وضعیتی مستقیم به `absent` می‌رود و
  مصرف‌کننده‌ها باید اثرهای generation قبلی را جمع کنند.
- تایمر `iface_pending`: در آزمایشگاه ۳۰ ثانیه پیش‌فرض، با backoff نمایی سقف‌دار
  برای تلاش مجدد؛ مقدار نهایی `[شاهد-لازم]` از رفتار واقعی D5H/X28 می‌آید.

---

## ۷. Debounce، coalescing و ضد-flap

### ۷.۱ جدول پیش‌فرض آزمایشگاهی `[LAB_ONLY]`

| منبع | پنجره | رفتار |
|---|---|---|
| carrier up/down | ۳۰۰ms | فقط وضعیت پایدار آخر منتشر می‌شود؛ شمارندهٔ flap ثبت می‌شود |
| `iface.updated` پیاپی | ۵۰۰ms | coalesce به یک رویداد با پرچم‌های تجمیعی |
| تغییر سیگنال مودم | فقط تغییر bucket | نمونهٔ خام منتشر نمی‌شود |
| probe سلامت | ۳ شکست/۲ موفقیت پیاپی | hysteresis برای `health.offline/online` |
| config.changed پیاپی | ۱s | یک اعمال تجمیعی، نه restartهای پیاپی |
| sta connect/disconnect | ۲s به‌ازای هر sta | ضد flood داشبورد |

### ۷.۲ قواعد

- debounce نباید قطع واقعی را پنهان کند: اگر carrier بیش از پنجره پایین ماند،
  `link.carrier_down` حتماً منتشر می‌شود و زمان شروع قطعی در payload می‌آید.
- flap-storm (مثلاً بیش از ۲۰ گذار در ۶۰ ثانیه روی یک موجودیت) موجودیت را
  `degraded` و انتشار را نرخ‌محدود می‌کند، ولی snapshot همیشه وضعیت لحظه‌ای را دارد.
- مقادیر جدول «پیش‌فرض آزمایش» هستند، نه حقیقت سخت‌افزار؛ تنظیم نهایی به
  اندازه‌گیری روی D5H/X28 نیاز دارد `[شاهد-لازم]`.
- مصرف‌کنندهٔ حیاتی (failover) می‌تواند lane سریعِ بدون debounce داشته باشد،
  اما فقط برای `device.removed` و `iface.down`؛ بقیه از مسیر عادی می‌روند.

---

## ۸. یکپارچه‌سازی hotplug

### ۸.۱ shim نازک `[طرح-پیشنهادی]`

مسیرهای نامزد، فقط اگر روی هدف وجودشان اثبات شد `[شاهد-لازم]`:

```text
/etc/hotplug.d/iface/50-homenet-events
/etc/hotplug.d/net/50-homenet-events
```

رفتار shim:

۱. فقط envهای allowlist را می‌خواند: `ACTION`، `INTERFACE`، `DEVICE`،
   `IFUPDATE_ADDRESSES`، `IFUPDATE_PREFIXES` (و در net: `DEVPATH`، `SUBSYSTEM`).
۲. مقادیر را با الگوی مجاز بخش ۴.۲ اعتبارسنجی می‌کند؛ هر چیز دیگر دور ریخته می‌شود.
۳. رکورد خام را با `origin=procd` روی Unix socket محلی یا spool tmpfs می‌نویسد.
۴. اگر daemon در دسترس نبود، رکورد در spool محدود می‌ماند و shim با کد ۰ خارج می‌شود؛
   hotplug نباید به‌خاطر HomeNet گیر کند یا خطای زنجیره‌ای بسازد.
۵. هیچ `eval`، هیچ ساخت فرمان از env و هیچ خواندن فایل بر اساس env انجام نمی‌شود `[ایمنی]`.

### ۸.۲ چرا allowlist حیاتی است `[ایمنی] [مستند-عمومی]`

- در procd، شیءهای `hotplug.*` روی ubus اسکریپت‌های hotplug را با env گرفته‌شده
  از درخواست اجرا می‌کنند و سابقهٔ آسیب‌پذیریِ عبور env خطرناک (مثل `LD_*`/`PATH`)
  و اصلاح آن به «فقط متغیرهای شناخته‌شده» وجود دارد.
- درس برای HomeNet: env ورودی همیشه غیرقابل‌اعتماد است؛ allowlist، اعتبارسنجی
  و ندادن دسترسی ubus به فرایندهای کم‌امتیاز برای صدا زدن `hotplug.*`.
- shim ما هرگز نباید خودش از روی env، اسکریپت دیگری را با همان env صدا بزند.

### ۸.۳ coldplug و boot

- هنگام boot، دستگاه‌های موجود ممکن است uevent تازه ندهند؛ procd برای coldplug
  ابزار replay مثل `udevtrigger` دارد `[مستند-عمومی]`.
- HomeNet به replay وابسته نمی‌شود: daemon هنگام شروع، snapshot کامل از همهٔ
  منابع می‌خواند، `boot_epoch` تازه می‌سازد و بعد به delta گوش می‌دهد.
- رویدادهای spool مانده از boot قبلی دور ریخته و فقط شمارش می‌شوند.
- ترتیب شروع پیشنهادی: `eventd` زود (قبل از مصرف‌کننده‌ها)، مصرف‌کننده‌ها با
  `ubus wait_for` یا معادل آن منتظر snapshot اول می‌مانند، نه sleep ثابت.

### ۸.۴ دام‌های شناخته‌شدهٔ hotplug رابط `[مستند-عمومی]`

| دام | پیامد اگر نادیده گرفته شود | دفاع این طرح |
|---|---|---|
| `DEVICE` هنگام `ifdown` غایب است | حذف قاعده/مسیر انجام نمی‌شود | نگاشت interface→device از snapshot قبلی |
| آدرس هنگام `ifup` آماده نیست | مسیر بدون گیت‌وی ساخته می‌شود | وضعیت `iface_pending` تا `addr_ready` |
| `ifupdate` بدون `ifup` می‌آید | آدرس جدید دیده نمی‌شود | `iface.updated` مستقل و coalesce |
| رویداد برای bridge می‌آید نه پورت فیزیکی | قطع یک پورت LAN دیده نمی‌شود | در صورت نیاز، اعلان دستگاه netifd/rtnetlink جدا |
| اسکریپت hotplug کند، زنجیره را کند می‌کند | boot/failover دیر می‌شود | shim نازک + سقف زمانی بخش ۲.۵ |
| اجرای هم‌زمان دو hotplug برای یک رابط | وضعیت وارونه اعمال می‌شود | `entity_seq` + قفل به‌ازای موجودیت در daemon |

---

## ۹. انتشار، اشتراک و بازیابی

### ۹.۱ پروتکل مشترک `[طرح-پیشنهادی]`

۱. مشترک وصل می‌شود و `snapshot` می‌خواهد؛ پاسخ شامل وضعیت همهٔ موجودیت‌ها،
   `generation` هر کدام و `snapshot_seq` است.
۲. مشترک deltaهای با توالی بزرگ‌تر از `snapshot_seq` را اعمال می‌کند.
۳. gap، `events.gap_detected`، قطع اتصال یا `boot_epoch` تازه یعنی resync کامل.
۴. مشترک کند، بقیه را کند نمی‌کند: صف جدا، و اگر از سقف گذشت، قطع و resync اجباری.

### ۹.۲ نگاشت روی ubus (اگر موجود باشد) `[مستند-عمومی] [شاهد-لازم]`

| نیاز | نگاشت نامزد |
|---|---|
| snapshot | متد `homenet.events snapshot` |
| اعلان تغییر | notification روی شیء `homenet.events` (`ubus subscribe`) |
| رویداد عمومی سبک | `ubus send homenet.event` فقط برای اطلاع، نه مبنای درستی |
| انتظار آماده‌شدن | `ubus wait_for homenet.events` در init مصرف‌کننده |
| عیب‌یابی | `ubus listen` / `ubus monitor` در آزمایشگاه، نه در مسیر تولید |

- تفاوت `listen` (رویداد عمومی) و `subscribe` (اعلان شیء) باید در کد و تست روشن باشد.
- دسترسی از راه rpcd/HTTP فقط با ACL خواندنیِ حداقلی برای داشبورد؛
  متد نوشتنی روی گذرگاه رویداد وجود ندارد `[ایمنی]`. در مدل rpcd، ACLها در
  `/usr/share/rpcd/acl.d/` تعریف و read/write جدا داده می‌شوند `[مستند-عمومی]`.
- تزریق رویداد از بیرون daemon ممنوع است؛ `ubus send` توسط فرایند دیگر نباید
  وضعیت موجودیت را عوض کند. رویداد معتبر فقط از adapterهای داخل daemon می‌آید.

### ۹.۳ journal و ماندگاری

- journal حلقوی در tmpfs: پیش‌فرض آزمایشگاهی ۱۰۰۰ رویداد یا ۲MiB، هر کدام زودتر پر شد.
- journal برای عیب‌یابی و replay داخل همان boot است، نه پایگاه دادهٔ دائمی؛
  روی فلش دستگاه چیزی به‌ازای هر رویداد نوشته نمی‌شود (فرسایش و کندی) `[ایمنی]`.
- بعد از crash daemon: snapshot تازه از منابع خوانده می‌شود؛ journal قبلی فقط
  برای گزارش «چه چیزی از دست رفت» خوانده می‌شود و دوباره اعمال نمی‌شود.

### ۹.۴ تنزل بدون daemon/ubus `[نامشخص-D5H/X28]`

اگر روی یک مدل نه ubus بود نه امکان daemon پایدار:

- shimها رکورد را در spool tmpfs با نام ترتیبی می‌نویسند (سقف تعداد و اندازه).
- پردازشگر دوره‌ای (مثلاً هر ۲ ثانیه) spool را می‌خواند، همان قواعد
  dedupe/generation را اعمال و snapshot فایلی منتشر می‌کند.
- این حالت در UI «polling محدود» علامت می‌خورد و ادعای failover سریع ندارد.
- قرارداد envelope و کاتالوگ رویداد عوض نمی‌شود؛ فقط تأخیر و تضمین تحویل ضعیف‌تر است.

---

## ۱۰. قرارداد مصرف‌کننده‌ها

### ۱۰.۱ الزامات هر مصرف‌کننده `[طرح-پیشنهادی]`

- صف و timeout جدا؛ handler بیش از سقف (پیش‌فرض آزمایش: ۵ ثانیه) طول کشید،
  لغو/قرنطینه و رویداد به dead-letter داخلی می‌رود، نه اینکه گذرگاه بایستد.
- اعمال بر اساس `generation`: قدیمی‌تر از اعمال‌شده یعنی نادیده‌گرفتن بی‌صدا + شمارنده.
- اثر جانبی باید قابل‌تکرار و قابل‌جمع‌کردن باشد: برای هر generation معلوم است
  چه قاعده/مسیری ساخته شده تا در `down/removed` دقیقاً همان جمع شود.
- مصرف‌کننده هنگام شروع، وضعیت خودش را با snapshot آشتی می‌دهد (reconcile)؛
  فرض «از صفر شروع می‌کنم» بعد از crash غلط است.
- خطای یک مصرف‌کننده (مثلاً firewall) نباید DNS یا داشبورد را از کار بیندازد.

### ۱۰.۲ نگاشت مصرف‌کننده‌ها

| مصرف‌کننده | رویدادهای ورودی | اثر مجاز |
|---|---|---|
| wan-policy | `addr_ready` از وضعیت، `health.online/offline`، `device.removed` | انتخاب مسیر، انتشار `wan.selected` |
| firewall | `iface.up/down`، `addr.added/removed`، `wan.selected` | ensure/remove قاعدهٔ zone و NAT |
| dns | `dns.resolver_changed`، `wan.selected` | بازسازی resolver با coalesce |
| qos/quota | `link.mtu_changed`، `wan.selected`، `health.*` | اعمال پروفایل روی رابط درست |
| vpn-policy | `wan.selected`، `addr.added/removed` | bind/rebind تونل، بدون نشت مسیر |
| dashboard | همه، فقط خواندنی | نمایش + `age_ms` و پرچم `stale` |
| telemetry | همه، کم‌اولویت | شمارنده و خلاصه؛ قابل‌حذف زیر فشار |

### ۱۰.۳ درس mwan3 برای مصرف‌کنندهٔ WAN `[مستند-عمومی]`

- الگوی mwan3: hotplug هنگام بالا آمدن رابط، جدول مسیریابی و قواعد mark را
  می‌سازد و هنگام پایین آمدن جمع می‌کند؛ tracking جداگانه سلامت را می‌سنجد.
- HomeNet همین جداسازی را نگه می‌دارد، اما ساخت/حذف را idempotent و
  generation‌محور می‌کند تا اجرای دوبارهٔ hotplug قاعدهٔ تکراری نسازد.
- conntrack جریان‌های قدیمی بعد از failover موضوع سیاست WAN است، نه گذرگاه؛
  گذرگاه فقط `wan.deselected` را با generation درست و به‌موقع می‌رساند.

---

## ۱۱. امنیت و حریم خصوصی

### ۱۱.۱ سطح حمله `[ایمنی]`

| تهدید | دفاع |
|---|---|
| env مخرب در hotplug (`LD_*`، `PATH`، نام رابط عجیب) | allowlist + اعتبارسنجی الگو + بدون `eval` (بخش ۸) |
| تزریق رویداد جعلی از فرایند کم‌امتیاز | فقط adapter داخلی؛ ACL حداقلی؛ نادیده‌گرفتن `ubus send` بیرونی |
| flood رویداد (flap، sta، سیگنال) | debounce/coalesce، سقف صف، نرخ‌محدود لاگ |
| نشت شناسهٔ مودم/SIM/MAC/IP | payload حداقلی، hash برای همبستگی، ممنوعیت در telemetry |
| خواندن snapshot توسط کاربر غیرمجاز | ACL خواندنی جدا از نوشتنی در rpcd؛ بدون متد نوشتنی |
| spool/journal قابل‌دستکاری | مالکیت root/کاربر سرویس، مجوز 0600، tmpfs، سقف اندازه |
| رویداد boot قبلی بعد از reboot | `boot_epoch` و دورریختن spool قدیمی |

### ۱۱.۲ لاگ

- لاگ ساخت‌یافته با `event_id`، `type`، `entity`، `generation` و نتیجهٔ handler.
- متن خام خروجی AT/vendor و payload کامل در لاگ عادی نمی‌آید؛ فقط در حالت
  عیب‌یابی آزمایشگاهی با سقف حجم و حذف شناسه‌ها `[LAB_ONLY]`.
- لاگ تکراری نرخ‌محدود است: اولین رخداد + شمارندهٔ تجمیعی در بازه.

---

## ۱۲. مشاهده‌پذیری

### ۱۲.۱ شمارنده‌های حداقلی

```text
homenet_events_received_total{origin,type}
homenet_events_published_total{type}
homenet_events_deduped_total{type}
homenet_events_coalesced_total{entity}
homenet_events_stale_dropped_total{entity}
homenet_events_queue_dropped_total{lane}
homenet_events_resync_total{consumer,reason}
homenet_consumer_handler_ms{consumer}        # هیستوگرام/خلاصه
homenet_consumer_dead_letter_total{consumer}
homenet_entity_flaps_total{entity}
homenet_snapshot_age_ms{entity}
```

### ۱۲.۲ پرسش‌هایی که داشبورد/عیب‌یابی باید جواب دهد

- آخرین رویداد هر موجودیت کی بود و از چه منبعی؟ (`origin`، `age_ms`)
- وضعیت فعلی از مشاهده است یا استنباط یا کهنه؟ (`confidence`)
- کدام مصرف‌کننده عقب است یا dead-letter دارد؟
- آیا از آخرین boot، gap یا resync رخ داده؟ چند بار؟
- flap کدام رابط از آستانه گذشته؟

---

## ۱۳. پیکربندی نامزد `[LAB_ONLY] [طرح-پیشنهادی]`

قالب زیر مفهومی است؛ اگر UCI روی هدف بود به UCI نگاشت می‌شود، وگرنه معادل محلی:

```text
config events 'main'
    option enabled '0'                  # پیش‌فرض خاموش
    option journal_max_events '1000'
    option journal_max_bytes '2097152'
    option carrier_debounce_ms '300'
    option iface_update_coalesce_ms '500'
    option pending_timeout_s '30'
    option consumer_timeout_s '5'
    option publish_ubus '0'             # فقط بعد از اثبات ubus روی هدف
    option synthetic_injection '0'      # فقط آزمایشگاه
```

قواعد: تغییر config خودش رویداد `config.changed` می‌سازد؛ اعمال آن coalesce
می‌شود؛ مقدار خارج از بازه رد می‌شود و config قبلی سالم می‌ماند؛
روشن‌کردن `synthetic_injection` در build غیرآزمایشگاهی ممنوع است `[ایمنی]`.

---

## ۱۴. وظایف پیاده‌سازی (Tasks)

| شناسه | وظیفه | خروجی/معیار پذیرش |
|---|---|---|
| `EVT-T01` | تعریف schema و validator envelope | تست رد payload بزرگ/فیلد حساس/نام نامعتبر |
| `EVT-T02` | entity store + generation + snapshot | تست گذارهای بخش ۶ و رویداد کهنه |
| `EVT-T03` | dedupe و coalesce/debounce | تست flap و `iface.updated` پیاپی |
| `EVT-T04` | صف‌های lane‌دار با سقف و شمارندهٔ حذف | تست flood بدون رشد حافظهٔ نامحدود |
| `EVT-T05` | shim hotplug iface/net با allowlist | تست env مخرب و نبود `DEVICE` |
| `EVT-T06` | adapter rtnetlink (link/addr) | تست با veth/dummy در netns |
| `EVT-T07` | adapter netifd/ubus (مشروط به شاهد هدف) | تست subscribe + snapshot + resync |
| `EVT-T08` | adapter مودم انتزاعی + fake modem | تست bearer/SIM/state بدون سخت‌افزار |
| `EVT-T09` | health tracker جدا از link | تست hysteresis و عدم حذف رابط |
| `EVT-T10` | پروتکل مشترک snapshot+delta و gap | تست قطع/وصل و مشترک کند |
| `EVT-T11` | مصرف‌کنندهٔ نمونهٔ wan-policy idempotent | اجرای دوباره = بدون قاعدهٔ تکراری |
| `EVT-T12` | journal حلقوی tmpfs و بازیابی crash | kill daemon و reconcile بعد از شروع |
| `EVT-T13` | ACL خواندنی داشبورد و بستن تزریق بیرونی | تست رد فرایند کم‌امتیاز |
| `EVT-T14` | شمارنده‌ها و نمای عیب‌یابی | پاسخ به پرسش‌های بخش ۱۲.۲ |
| `EVT-T15` | حالت تنزل spool/polling | همان قرارداد، تأخیر اعلام‌شده در UI |
| `EVT-T16` | جمع‌آوری شواهد D5H (بخش ۱۶) | گزارش شاهد، بدون تغییر دستگاه |
| `EVT-T17` | جمع‌آوری شواهد X28 (بخش ۱۶) | گزارش شاهد، بدون تغییر دستگاه |
| `EVT-T18` | فعال‌سازی مشروط هر adapter بر اساس شاهد | flag جدا برای هر منبع و هر مدل |

ترتیب پیشنهادی: T01 تا T06 و T08 تا T12 در محیط آزمایش (بدون سخت‌افزار هدف)،
بعد T16/T17، و فقط بعد از آن T07/T18 روی دستگاه تست.

---

## ۱۵. آزمون‌ها (Tests)

### ۱۵.۱ واحد و قرارداد `[تست]`

| شناسه | سناریو | قبولی |
|---|---|---|
| `EVT-UT01` | envelope با فیلد حساس (IMEI) | رد و شمارش؛ انتشار نمی‌شود |
| `EVT-UT02` | نام رابط با کاراکتر تزریق فرمان | قرنطینه؛ هیچ فرمانی اجرا نمی‌شود |
| `EVT-UT03` | رویداد تکراری دقیق | یک انتشار، `deduped++` |
| `EVT-UT04` | رویداد خارج از ترتیب با seq قدیمی | وضعیت عقب نمی‌رود، `stale_dropped++` |
| `EVT-UT05` | گذار `present→addr_ready` بدون آدرس | رد گذار؛ ماندن در pending |
| `EVT-UT06` | payload بزرگ‌تر از سقف | رد بدون crash |
| `EVT-UT07` | `boot_epoch` متفاوت | رویداد دور ریخته می‌شود |

### ۱۵.۲ یکپارچه‌سازی در netns/QEMU `[تست] [LAB_ONLY]`

| شناسه | سناریو | قبولی |
|---|---|---|
| `EVT-IT01` | ساخت/حذف veth و تغییر carrier | `device/link` درست و به ترتیب موجودیت |
| `EVT-IT02` | افزودن/حذف آدرس و default route | `addr/route` و generation جلو می‌رود |
| `EVT-IT03` | flap carrier: ۵۰ گذار در ۱۰ ثانیه | انتشار محدود، `degraded`، snapshot درست |
| `EVT-IT04` | `ifup` بدون آدرس، بعد آدرس دیررس | pending تا addr_ready؛ مسیر زود ساخته نمی‌شود |
| `EVT-IT05` | `ifdown` بدون `DEVICE` | جمع‌کردن اثر با نگاشت snapshot قبلی |
| `EVT-IT06` | kill مصرف‌کننده وسط handler | بقیه ادامه می‌دهند؛ بعد از برگشت reconcile |
| `EVT-IT07` | kill و restart daemon | snapshot تازه؛ رویداد قدیمی دوباره اعمال نمی‌شود |
| `EVT-IT08` | مشترک کند و پرشدن صفش | قطع و resync اجباری؛ بقیه بی‌تأثیر |
| `EVT-IT09` | flood رویداد telemetry | lane حیاتی سالم؛ حذف‌ها شمرده می‌شوند |
| `EVT-IT10` | از دست رفتن رویداد netlink (فشار/ENOBUFS شبیه‌سازی‌شده) | تشخیص gap و snapshot‌گیری مجدد |
| `EVT-IT11` | fake modem: ثبت، bearer up/down، حذف SIM | رویدادهای بخش ۵.۳ بدون شناسهٔ حساس |
| `EVT-IT12` | health: شکست‌های پراکنده و پیاپی | فقط شکست پیاپیِ آستانه‌دار offline می‌کند |
| `EVT-IT13` | config.changed پیاپی | یک اعمال تجمیعی؛ config خراب رد می‌شود |
| `EVT-IT14` | تزریق رویداد از فرایند کم‌امتیاز | رد؛ وضعیت موجودیت عوض نمی‌شود |

نکتهٔ عمومی: سوکت netlink زیر فشار می‌تواند رویداد از دست بدهد (ENOBUFS)؛
پس «گوش‌دادن به netlink» به‌تنهایی کافی نیست و snapshot دوره‌ای/هنگام gap لازم است.

### ۱۵.۳ روی دستگاه تست D5H/X28 `[تست] [LAB_ONLY] [شاهد-لازم]`

فقط روی دستگاه تست با راه بازیابی اثبات‌شده، و هر مورد جدا برای D5H و X28:

| شناسه | سناریو | قبولی |
|---|---|---|
| `EVT-HW01` | boot سرد و ثبت همهٔ منابع واقعی | فهرست منابع موجود/غایب با لاگ |
| `EVT-HW02` | قطع/وصل کابل یا لینک WAN | رویداد درست، بدون restart دستی |
| `EVT-HW03` | قطع/برگشت پوشش/دادهٔ سلولی در شرایط کنترل‌شده | تمایز link/health در لاگ و UI |
| `EVT-HW04` | reboot وسط pending | برگشت به snapshot سازگار، بدون قاعدهٔ یتیم |
| `EVT-HW05` | ۲۴ ساعت soak با flap کنترل‌شده | بدون نشت حافظه/صف، شمارنده‌ها سازگار |

تا وقتی `EVT-HW*` برای یک مدل پاس نشده، آن مدل «پشتیبانی‌شده» اعلام نمی‌شود.

---

## ۱۶. شواهد لازم از D5H و X28 `[شاهد-لازم]`

برای هر مدل جدا، پیش از فعال‌کردن هر adapter:

- [ ] سیستم‌عامل و init واقعی چیست؟ procd/ubus/netifd هست یا نه؟ نسخه‌ها؟
- [ ] آیا `/etc/hotplug.d/iface` و `/etc/hotplug.d/net` وجود دارند و واقعاً صدا زده می‌شوند؟
- [ ] نام و نوع رابط‌های WAN/LAN/Wi-Fi و نگاشت آن‌ها به پورت/مودم چیست؟
- [ ] مودم داخلی است یا USB؟ transport و پروتکل کنترل (AT/QMI/MBIM/vendor) چیست؟
- [ ] رویداد SIM، ثبت شبکه و bearer از چه راهی قابل‌مشاهده است؟ نمونهٔ لاگ بی‌شناسه؟
- [ ] هنگام قطع لینک/داده دقیقاً چه رویدادهایی و با چه ترتیبی می‌آیند؟ (ضبط زمان‌دار)
- [ ] آیا `DEVICE` هنگام down حاضر است؟ آدرس نسبت به `ifup` کی آماده می‌شود؟
- [ ] محدودیت CPU/RAM/tmpfs و امکان اجرای daemon پایدار چقدر است؟
- [ ] راه بازیابی بعد از نصب shim/daemon خراب چیست و آیا آزموده شده؟

هر پاسخ باید با خروجی/لاگ تاریخ‌دار و نام مدل ثبت شود؛ پاسخ یک مدل به مدل دیگر
تعمیم داده نمی‌شود `[نامشخص-D5H/X28]`.

---

## ۱۷. حالت‌های شکست و رفتار مورد انتظار

| شکست | رفتار |
|---|---|
| daemon رویداد crash کرد | مصرف‌کننده‌ها آخرین snapshot را با پرچم `stale` نگه می‌دارند؛ بعد از restart resync |
| منبع مودم ساکت شد | موجودیت `stale` می‌شود، نه `online`؛ هشدار در UI |
| دو منبع متناقض (netifd up، rtnetlink down) | وضعیت `degraded` + snapshot‌گیری؛ برنده با حدس انتخاب نمی‌شود |
| ساعت سیستم عقب/جلو پرید | ترتیب با monotonic می‌ماند؛ `ts_wall` تا sync بعدی نامعتبر |
| صف حیاتی پر شد | `events.gap_detected` و resync؛ حذف خاموش ممنوع |
| handler مصرف‌کننده همیشه خطا می‌دهد | circuit-breaker و dead-letter؛ بقیهٔ مصرف‌کننده‌ها سالم |
| config جدید خراب است | config قبلی می‌ماند و `config.apply_failed` منتشر می‌شود |

---

## ۱۸. معیار خروج از LAB_ONLY

این طرح از آزمایشگاه بیرون نمی‌رود مگر همهٔ این‌ها برقرار باشد:

۱. تست‌های `EVT-UT*` و `EVT-IT*` در CI/محیط آزمایش سبز باشند.
۲. برای مدل مقصد، چک‌لیست بخش ۱۶ کامل و `EVT-HW*` پاس شده باشد.
۳. راه بازیابی دستگاه بعد از خرابی daemon/shim عملاً آزموده شده باشد.
۴. ACLها و نبودِ مسیر تزریق رویداد از فرایند کم‌امتیاز بازبینی شده باشد.
۵. داشبورد در همهٔ حالت‌ها تازگی/کهنگی داده را صادقانه نشان دهد.

تا آن زمان، برچسب سند و هر پیاده‌سازی‌اش `[LAB_ONLY]` می‌ماند.

---

## ۱۹. منابع

منابع عمومی برای رفتارهای `[مستند-عمومی]`؛ هیچ‌کدام رفتار D5H/X28 را ثابت نمی‌کنند:

- procd — init، supervisor و hotplug daemon در OpenWrt؛ خواندن uevent از netlink،
  قواعد `/etc/hotplug.json`، اسکریپت‌های `/etc/hotplug.d/<subsystem>/` و
  شیء `hotplug.<subsystem>`:
  https://lxr.openwrt.org/source/procd/README.md
- متغیرهای hotplug رابط (`ACTION`، `INTERFACE`، `DEVICE`) و مقادیر `ACTION`:
  https://forum.openwrt.org/t/hotplug-question/167426
- ubus در عمل — تفاوت `listen`/`send` با `subscribe`، و اینکه رویداد اعلان است
  نه صف قابل‌اعتماد:
  https://embedai.com.cn/en/posts/openwrt-ubus-cli
- netifd — اشیای `network.interface.*`/`network.device.*` و رابطهٔ UCI و hotplug:
  https://embedai.com.cn/en/posts/openwrt-netifd
- ردیابی پورت‌ها با اعلان netifd روی ubus، فراتر از hotplug رابط:
  https://forum.openwrt.org/t/if-someone-was-intrested-how-to-track-individual-ports-go-down-and-up-here-are-my-findings/218423
- mwan3 — hotplug‌محور بودن ساخت/حذف مسیر و جدا بودن tracking سلامت:
  https://oldwiki.archive.openwrt.org/doc/howto/mwan3
- rtnetlink — پیام‌های link/addr/route و گروه‌های اشتراک:
  https://man.archlinux.org/man/rtnetlink.7.en.txt
- uevent کرنل روی `NETLINK_KOBJECT_UEVENT` برای اتصال/قطع USB و محدودیت sysfs:
  https://linuxvox.com/blog/linux-usb-connect-disconnect-event/
- دریافت رویداد کرنل با netlink و حالت از دست رفتن رویداد زیر فشار (ENOBUFS):
  https://junorionblog.co.kr/en/receiving-kernel-events-in-real-time-with-python-netlink-sockets/
- ModemManager — الگوی عمومی وضعیت مودم، bearer و سیگنال تغییر وضعیت:
  https://www.freedesktop.org/software/ModemManager/doc/latest/ModemManager/gdbus-org.freedesktop.ModemManager1.Modem.html
- rpcd — ACLهای خواندنی/نوشتنی جدا در `/usr/share/rpcd/acl.d/`:
  https://dev.iopsys.eu/fork/rpcd/-/tree/docs
- مشتری ubus و مفاهیم publish/subscribe/notify:
  https://docs.rs/async-ubus/latest/async_ubus/

> یادآوری پایانی: این سند فقط برای D5H و X28 و فقط در آزمایشگاه است `[LAB_ONLY]`.
> هر ادعای «روی دستگاه کار می‌کند» نیازمند شاهد بخش ۱۶ و تست بخش ۱۵.۳ است.
