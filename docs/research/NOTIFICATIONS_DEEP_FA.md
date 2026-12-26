# HomeNet OS — مشخصات عمیق اعلان‌ها و هشدارها (Notifications / Alerts Deep Spec)

> **وضعیت:** `LAB_ONLY` — فقط آزمایشگاه، فقط شبیه‌سازی و تست روی میز کار
> **سخت‌افزار هدف:** فقط GreenPacket D5H-EA62 (در این سند: **D5H**) و ZLT X28 (در این سند: **X28**)
> **خارج از محدوده:** هر مودم، روتر یا برد دیگر؛ آن‌ها فقط مرجع پژوهشی‌اند، نه هدف پیاده‌سازی
> **زبان سند:** فارسی، با شناسه‌های فنی انگلیسی
> **قاعدهٔ برچسب‌گذاری:** هر ادعای بیرونی با یکی از `[VERIFIED]`، `[INFERENCE]`، `[UNKNOWN]`، `[LAB_ONLY]` مشخص شده است
> **ممنوعیت:** هیچ فلش، هیچ تغییر فریمور واقعی، هیچ ارسال پیامک/پیام واقعی به کاربر نهایی در این فاز مجاز نیست؛ همهٔ کانال‌ها با mock/fake تست می‌شوند

---

## ۱. هدف و مسئله

- کاربر خانگی وقتی WAN قطع می‌شود، سیم‌کارت تمام می‌شود، یا failover رخ می‌دهد، دیر متوجه می‌شود.
- اگر هر نوسان سیگنال یک پیام بسازد، کاربر اعلان‌ها را خاموش می‌کند؛ یعنی alert fatigue.
- هدف این سند: یک موتور اعلان واحد که رویدادهای D5H و X28 را می‌گیرد،
  تکراری‌ها را حذف می‌کند (dedup)، مرتبط‌ها را گروه می‌کند (grouping)،
  در ساعات سکوت (quiet hours) مزاحم نمی‌شود، و از چند کانال با اولویت مشخص می‌فرستد.
- این سند قرارداد بین تولیدکننده‌های رویداد (WAN monitor، modem monitor، quota، VPN، firewall)
  و مصرف‌کننده‌ها (داشبورد، LED، Telegram، webhook، ایمیل، ntfy/Gotify) است.
- هیچ تولیدکننده‌ای حق ندارد مستقیم Telegram یا SMTP صدا بزند؛ همه از صف مرکزی عبور می‌کنند.

### ۱.۱ اصول طراحی

1. **یک رویداد، یک حقیقت:** رویداد اول در journal محلی ثبت می‌شود، بعد ارسال می‌شود.
2. **At-least-once + idempotency:** ارسال ممکن است تکرار شود؛ گیرنده با `event_id` تکراری را دور می‌اندازد. `[VERIFIED]` الگوی رایج webhook همین است: at-least-once با idempotency سمت گیرنده.
3. **سکوت هم یک سیگنال است:** اگر موتور اعلان خودش بمیرد، داشبورد باید «آخرین heartbeat» را نشان دهد.
4. **بحرانی از سکوت عبور می‌کند، اطلاع‌رسانی نه:** quiet hours فقط severity پایین را نگه می‌دارد.
5. **بدون اینترنت هم کار می‌کند:** LED، داشبورد محلی و journal همیشه در دسترس‌اند؛ کانال‌های اینترنتی صف می‌شوند.
6. **حریم خصوصی پیش‌فرض:** متن اعلان نباید شمارهٔ سیم‌کارت کامل، IP عمومی کامل، یا محتوای SMS را لو بدهد.
7. **قابل تست بدون سخت‌افزار:** همهٔ منطق dedup/quiet/group با ساعت تزریقی (fake clock) تست می‌شود.

---

## ۲. منابع و برچسب‌ها

| موضوع | برچسب | منبع |
|---|---|---|
| Alertmanager: dedup، grouping، routing، silence، inhibition | `[VERIFIED]` | https://uptimerobot.com/knowledge-hub/on-call/prometheus-alertmanager/ |
| `group_wait=30s`، `group_interval=5m`، `repeat_interval=4h` پیش‌فرض Alertmanager | `[VERIFIED]` | https://openobserve.ai/blog/prometheus-alertmanager/ |
| inhibition: خاموش‌کردن symptom وقتی cause فعال است، با `equal` | `[VERIFIED]` | https://mohamedaminehlali.cloud/article/alertmanager-reduce-alert-fatigue-grouping-inhibition |
| `for` و `keep_firing_for` برای ضد flap | `[VERIFIED]` | https://engineer-ready.yigitcanyontem.com/question/devops-medior-prometheus-alerting-alertmanager-routing |
| hotplug iface در OpenWrt و رویدادهای ubus/netifd | `[VERIFIED]` | https://forum.openwrt.org/t/if-someone-was-intrested-how-to-track-individual-ports-go-down-and-up-here-are-my-findings/218423 |
| معماری netifd/ubus/hotplug و firewall4 | `[VERIFIED]` | https://www.devstack.it.com/article/carrier-gateway-openwrt-netifd-architecture |
| Telegram: حدود ۱ پیام/ثانیه در یک چت، ۲۰/دقیقه در گروه، ۳۰/ثانیه کلی، خطای 429 با `retry_after` | `[VERIFIED]` | https://hotbots.online/guides/telegram-bot-rate-limits/ |
| Telegram: سقف متن 4096 کاراکتر | `[VERIFIED]` | https://www.conferbot.com/limits/telegram |
| ntfy topic-محور، اولویت ۱ تا ۵، اپ Android/iOS؛ Gotify token-محور، اولویت ۰ تا ۱۰ | `[VERIFIED]` | https://projects.halit.org/claude-code-vps/blog/ntfy-vs-gotify |
| مقایسهٔ ntfy/Gotify و مدل ارسال | `[VERIFIED]` | https://selfhostatlas.com/compare/gotify-vs-ntfy |
| ModemManager Signal: polling با `Setup()` یا آستانه با `SetupThresholds()` از نسخهٔ 1.20 | `[VERIFIED]` | https://www.freedesktop.org/software/ModemManager/doc/latest/ModemManager/gdbus-org.freedesktop.ModemManager1.Modem.Signal.html |
| webhook: HMAC-SHA256، backoff نمایی با jitter، dead letter | `[VERIFIED]` | https://codelit.io/blog/api-webhooks-delivery-guarantee |
| webhook: امضا با timestamp، ضد replay، مقایسهٔ constant-time | `[VERIFIED]` | https://pyzit.com/blog/designing-production-grade-webhooks-idempotency-signatures-and-retries |
| LED در OpenWrt از `/sys/class/leds/*/trigger` و `brightness` | `[VERIFIED]` | https://forum.openwrt.org/t/solved-night-led-timer-for-wifi-router-for-openwrt/181868 |
| لایه‌های LED/UCI/sysfs در OpenWrt | `[VERIFIED]` | https://instagit.com/openwrt/openwrt/configuring-leds-gpio-control-openwrt-devices/ |
| وجود LED قابل کنترل و نام دقیق آن روی D5H/X28 | `[UNKNOWN]` | تا evidence register سخت‌افزار کامل نشود، هیچ نامی فرض نمی‌شود |
| دسترسی SMS از مسیر AT/ModemManager روی D5H/X28 | `[UNKNOWN]` | در LAB فقط mock؛ روی دستگاه واقعی نیازمند مدرک جداگانه |
| نگاشت severity ما به اولویت ntfy/Gotify/Telegram | `[INFERENCE]` | تصمیم طراحی این سند، نه واقعیت بیرونی |
| مقادیر پیش‌فرض quiet hours و repeat برای خانه | `[INFERENCE]` | از الگوی Alertmanager الهام گرفته، برای خانه تنظیم شده |

> نکته: URLها عیناً از نتایج `browser.search` همین جلسه کپی شده‌اند؛ هیچ URL ساخته نشده است.

---

## ۳. واژگان و مدل رویداد

### ۳.۱ Severity

| severity | معنی | مثال | رفتار پیش‌فرض |
|---|---|---|---|
| `critical` | اینترنت قطع یا امنیت در خطر | هر دو WAN پایین، SIM قفل | فوری، عبور از quiet hours، تکرار محدود |
| `warning` | افت کیفیت یا نزدیک‌شدن به حد | سیگنال ضعیف پایدار، ۸۰٪ سهمیه | گروه‌بندی، در quiet hours نگه‌داری |
| `info` | تغییر وضعیت عادی | failover موفق، برگشت WAN | خلاصه، بدون صدا در شب |
| `debug` | فقط آزمایشگاه | probe خام، مقدار RSSI | هرگز به کانال بیرونی نمی‌رود |

### ۳.۲ ساختار رویداد (Event)

```json
{
  "event_id": "evt_01J...ULID",
  "schema": "homenet.alert.v1",
  "device": "d5h",
  "source": "wan-monitor",
  "code": "WAN_DOWN",
  "severity": "critical",
  "state": "firing",
  "labels": {"wan": "wan1", "sim_slot": "1", "operator": "redacted"},
  "title_fa": "اینترنت سیم‌کارت ۱ قطع شد",
  "body_fa": "از ساعت ۲۳:۱۴ پاسخی از درگاه نیست؛ ترافیک روی WAN دوم است.",
  "first_seen": "2026-12-26T00:00:00+03:30",
  "last_seen": "2026-12-26T00:00:00+03:30",
  "count": 1,
  "dedup_key": "d5h:WAN_DOWN:wan1",
  "group_key": "d5h:wan",
  "runbook": "wan-down"
}
```

- `event_id`: ULID/UUIDv7 یکتا؛ کلید idempotency در همهٔ کانال‌ها.
- `device`: فقط `d5h` یا `x28`؛ مقدار دیگر در اعتبارسنجی رد می‌شود. `[LAB_ONLY]`
- `state`: یکی از `firing`، `resolved`، `acknowledged`، `silenced`، `expired`.
- `labels`: فقط کلیدهای مجاز (allowlist)؛ هر label ناشناخته حذف و در لاگ ثبت می‌شود.
- متن فارسی در تولیدکننده ساخته نمی‌شود؛ قالب (template) مرکزی از روی `code` و `labels` می‌سازد تا ترجمه یکدست بماند.
- ساعت همیشه با timezone ذخیره می‌شود؛ نمایش پیش‌فرض `Asia/Tehran` است مگر کاربر عوض کند.

### ۳.۳ کاتالوگ کدهای رویداد (نسخهٔ اول)

| code | severity پیش‌فرض | تولیدکننده |
|---|---|---|
| `WAN_DOWN` / `WAN_UP` | critical / info | wan-monitor |
| `ALL_WAN_DOWN` | critical | wan-monitor |
| `FAILOVER_SWITCH` / `FAILBACK` | info | gateway-core |
| `MODEM_NO_SIM` / `SIM_PIN_LOCKED` / `SIM_PUK` | critical | modem-monitor |
| `MODEM_NOT_REGISTERED` | warning→critical بعد از آستانه | modem-monitor |
| `SIGNAL_WEAK` / `SIGNAL_RECOVERED` | warning / info | modem-monitor |
| `QUOTA_80` / `QUOTA_95` / `QUOTA_EXHAUSTED` | warning / warning / critical | quota |
| `VPN_DOWN` / `VPN_UP` | warning / info | vpn-monitor |
| `DNS_FAILURE` | warning | dns-monitor |
| `TEMP_HIGH` | warning→critical | system-monitor |
| `STORAGE_LOW` | warning | system-monitor |
| `LOGIN_FAILED_BURST` | warning | auth |
| `CONFIG_CHANGED` | info | config |
| `UPDATE_AVAILABLE` | info | updater |
| `NOTIFY_CHANNEL_FAILED` | warning | notify-engine (خودارجاع، با سقف سخت) |
| `HEARTBEAT_MISSING` | critical | watchdog بیرونی/داشبورد |

- افزودن code جدید نیازمند: قالب فارسی+انگلیسی، severity، dedup_key، تست، و مدخل runbook است.
- `NOTIFY_CHANNEL_FAILED` هرگز از همان کانال خراب ارسال نمی‌شود؛ فقط داشبورد + کانال سالم دیگر.

---

## ۴. معماری

```text
[wan/modem/quota/vpn/dns/auth monitors]
            |  ubus event / local socket / in-process call  [LAB: fake producers]
            v
   +------------------- notify-engine -------------------+
   | validate -> normalize -> dedup -> inhibition ->     |
   | grouping -> quiet-hours -> routing -> outbox queue  |
   +------------------------------------------------------+
            |              |               |            |
        dashboard/LED   Telegram        webhook     ntfy/Gotify/email
        (محلی، همیشه)   (mock در LAB)   (mock)      (mock)
```

- در OpenWrt واقعی، رویداد رابط از hotplug `/etc/hotplug.d/iface/` و ubus/netifd می‌آید. `[VERIFIED]`
- در LAB، تولیدکنندهٔ جعلی همان قرارداد JSON را روی سوکت محلی می‌فرستد؛ هیچ وابستگی به netifd واقعی نیست. `[LAB_ONLY]`
- موتور اعلان یک پروسهٔ جدا با صف پایدار (SQLite یا فایل append-only) است؛ کرش آن نباید gateway را بکشد.
- داشبورد از journal می‌خواند، نه از صف ارسال؛ پس حتی اگر Telegram قطع باشد، تاریخچه دیده می‌شود.

### ۴.۱ صف خروجی (Outbox)

- هر ارسال یک ردیف outbox دارد: `event_id, channel, attempt, next_try_at, status, last_error`.
- وضعیت‌ها: `queued, sending, sent, retry, dead, suppressed_quiet, suppressed_dedup`.
- بعد از ری‌استارت، ردیف‌های `sending` قدیمی‌تر از ۶۰ ثانیه به `retry` برمی‌گردند (کرش وسط ارسال).
- سقف صف: ۱۰۰۰ ردیف؛ در سرریز، اول `info` قدیمی حذف می‌شود، هرگز `critical` بی‌صدا حذف نمی‌شود و شمارندهٔ `dropped` در داشبورد دیده می‌شود.
- نگهداری journal: پیش‌فرض ۳۰ روز یا ۱۰٬۰۰۰ رویداد، هرکدام زودتر رسید؛ پاک‌سازی شبانه.

---

## ۵. Dedup — حذف تکراری

### ۵.۱ کلید dedup

- `dedup_key = device + ":" + code + ":" + labelهای هویتی`؛ مثلاً `x28:SIGNAL_WEAK:sim1`.
- label هویتی یعنی چیزی که «همان مشکل» را تعریف می‌کند (wan، sim_slot)؛ مقدار متغیر (RSSI، IP) هرگز در کلید نیست.
- گروه‌بندی با label پرکاردینالیته (مثل هر کلاینت LAN) ممنوع است؛ این دقیقاً خطای شناخته‌شدهٔ Alertmanager است. `[VERIFIED]`

### ۵.۲ پنجره‌ها و رفتار

| پارامتر | پیش‌فرض | توضیح |
|---|---|---|
| `dedup_window` | ۱۵ دقیقه | رویداد هم‌کلید در این پنجره، پیام جدید نمی‌سازد؛ `count++` و `last_seen` به‌روز می‌شود |
| `flap_guard_for` | ۶۰ ثانیه | شرط باید این‌قدر پیوسته برقرار باشد تا firing شود (معادل `for`) `[VERIFIED]` |
| `keep_firing_for` | ۱۲۰ ثانیه | بعد از رفع شرط، این‌قدر صبر تا resolved اعلام شود (ضد flap) `[VERIFIED]` |
| `repeat_interval_critical` | ۶۰ دقیقه | اگر critical هنوز firing است، یادآوری |
| `repeat_interval_warning` | ۱۲ ساعت | یادآوری warning پایدار |
| `max_repeats` | ۵ | بعد از آن فقط داشبورد؛ جلوگیری از اسپم بی‌نهایت |

- اگر severity در پنجرهٔ dedup بالا رفت (warning→critical)، پیام جدید فوری مجاز است؛ dedup نباید تشدید را خفه کند.
- `resolved` فقط اگر قبلاً `firing` آن به همان کانال رفته باشد ارسال می‌شود؛ resolved یتیم ممنوع.
- پیام تکراریِ سرکوب‌شده در journal با `suppressed_dedup` و شمارنده دیده می‌شود؛ سکوت نباید نامرئی باشد.

### ۵.۳ Inhibition — خفه‌کردن علامت وقتی علت معلوم است

- الگو از Alertmanager: وقتی cause فعال است، symptomهای هم‌دامنه ساکت می‌شوند. `[VERIFIED]`
- قواعد نسخهٔ اول:
  - `ALL_WAN_DOWN` ⇒ سرکوب `DNS_FAILURE`، `VPN_DOWN`، `SIGNAL_WEAK` همان دستگاه.
  - `MODEM_NO_SIM` ⇒ سرکوب `MODEM_NOT_REGISTERED` و `SIGNAL_WEAK` همان اسلات.
  - `QUOTA_EXHAUSTED` ⇒ سرکوب `WAN_DOWN` همان WAN اگر علت سهمیه ثبت شده باشد.
- هر قاعده باید دامنهٔ برابر داشته باشد (معادل `equal: [device, sim_slot]`)؛ بدون دامنه، خرابی D5H نباید هشدار X28 را خفه کند. `[VERIFIED]` دامنهٔ برابر نکتهٔ کلیدی inhibition است.
- رویداد سرکوب‌شده حذف نمی‌شود؛ با برچسب `inhibited_by=<event_id>` در داشبورد دیده می‌شود.

### ۵.۴ Grouping — گروه‌بندی

- `group_key` پیش‌فرض: `device + دامنه` مثل `d5h:wan`، `x28:modem`.
- `group_wait`: critical = ۱۰ ثانیه، warning = ۶۰ ثانیه، info = ۵ دقیقه. `[INFERENCE]` تنظیم خانگیِ الگوی 30s/5m/4h.
- در پنجرهٔ group_wait، رویدادهای هم‌گروه یک پیام خلاصه می‌شوند: «۳ مشکل در D5H: ...».
- `group_interval`: تغییر گروه حداکثر هر ۵ دقیقه یک پیام تازه می‌سازد، مگر critical جدید وارد شود.
- سقف اقلام در یک پیام: ۱۰؛ بقیه با «و N مورد دیگر در داشبورد» خلاصه می‌شود.

---

## ۶. Quiet Hours — ساعات سکوت

### ۶.۱ مدل

- بازه‌های هفتگی به‌ازای هر کاربر/کانال: مثلاً هر شب ۲۳:۰۰ تا ۰۷:۰۰ `Asia/Tehran`.
- بازه می‌تواند از نیمه‌شب عبور کند؛ محاسبه با ساعت محلی کاربر است، نه UTC خام.
- تغییر ساعت تابستانی/زمستانی ایران و هر timezone دیگر باید با کتابخانهٔ tz درست محاسبه شود، نه offset ثابت.
- سه سطح رفتار:
  - `critical`: ارسال فوری (مگر کاربر صریحاً «حتی بحرانی هم نه» را روشن کرده باشد؛ آن گزینه هشدار قرمز دارد).
  - `warning`: نگه‌داری تا پایان سکوت، سپس یک خلاصهٔ واحد.
  - `info`: فقط داشبورد؛ در خلاصهٔ صبحگاهی می‌آید اگر فعال باشد.
- LED و داشبورد محلی تابع quiet hours نیستند، ولی LED می‌تواند در شب کم‌نور شود (بخش ۷.۶).

### ۶.۲ خلاصهٔ پایان سکوت (Digest)

- در پایان بازه، یک پیام digest: تعداد، بدترین severity، فهرست کوتاه، لینک داشبورد محلی.
- اگر در طول سکوت مشکل حل شده باشد، در digest با برچسب «رفع‌شده در شب» می‌آید، نه به‌صورت هشدار تازه.
- اگر digest خودش به‌خاطر قطعی اینترنت نرود، در صف می‌ماند و با برچسب «با تأخیر» ارسال می‌شود؛ تاریخ رویداد اصلی حفظ می‌شود.

### ۶.۳ Silence دستی و نگهداری (Maintenance)

- کاربر می‌تواند برای یک دستگاه/کد/کانال، silence زمان‌دار بسازد: ۳۰ دقیقه، ۲ ساعت، تا فردا صبح.
- silence همیشه سقف دارد (حداکثر ۷ روز) و در داشبورد با شمارش معکوس دیده می‌شود؛ silence ابدی ممنوع.
- حالت نگهداری (مثلاً تعویض سیم‌کارت) = silence همهٔ warning/info همان دستگاه + ثبت علت متنی.
- هر silence در journal ثبت می‌شود: چه کسی، کی، تا کی، چرا. `[INFERENCE]` معادل silence در Alertmanager. `[VERIFIED]`

### ۶.۴ استثناها

- اولین `ALL_WAN_DOWN` شبانه همیشه می‌رود؛ تکرارهایش تابع `repeat_interval` است، نه هر دقیقه.
- `LOGIN_FAILED_BURST` و `SIM_PUK` امنیتی‌اند و از سکوت عبور می‌کنند.
- کاربر می‌تواند برای هر code استثنا تعریف کند، ولی UI باید پیامد را به فارسی ساده توضیح دهد.

---

## ۷. کانال‌ها (Channels)

### ۷.۰ قواعد مشترک همهٔ کانال‌ها

- هر کانال: `enabled, min_severity, quiet_policy, rate_limit, max_attempts, timeout`.
- ارسال ناموفق: backoff نمایی با jitter؛ سقف تلاش ۸، پنجرهٔ حداکثر ۲۴ ساعت، سپس `dead`. `[VERIFIED]` الگوی webhook.
- خطای 4xx دائمی (توکن غلط، چت ناموجود) retry نمی‌شود؛ کانال `degraded` می‌شود و در داشبورد هشدار می‌گیرد.
- خطای 429: احترام به `Retry-After`/`retry_after` سرور، نه backoff حدسی.
- هیچ secretی در لاگ، journal یا متن پیام چاپ نمی‌شود؛ فقط اثر انگشت کوتاه (۴ کاراکتر آخر) برای عیب‌یابی.
- دکمهٔ «ارسال تست» در داشبورد یک رویداد `info` با کد `TEST_NOTIFICATION` می‌سازد و نتیجهٔ هر کانال را جدا نشان می‌دهد.

### ۷.۱ داشبورد محلی (همیشه روشن)

- فهرست رویدادها با فیلتر دستگاه/severity/وضعیت، جست‌وجو، و دکمهٔ acknowledge.
- بنر بالای داشبورد فقط برای critical فعال؛ warning در کارت وضعیت می‌نشیند.
- اعلان مرورگر (Web Notification) فقط با اجازهٔ کاربر و فقط وقتی داشبورد باز است؛ وابستگی به سرویس ابری ندارد. `[LAB_ONLY]`
- متن فارسی راست‌به‌چپ، اعداد و ساعت محلی، نام دستگاه به‌صورت «D5H» یا «X28» بدون افشای سریال کامل.

### ۷.۲ Telegram

- فقط با Bot Token و Chat ID که کاربر خودش وارد می‌کند؛ هیچ بات پیش‌فرض HomeNet وجود ندارد.
- سقف‌ها: حدود ۱ پیام/ثانیه در یک چت، ۲۰/دقیقه در گروه، ۳۰/ثانیه کلی؛ عبور یعنی 429 با `retry_after`. `[VERIFIED]`
- متن حداکثر 4096 کاراکتر؛ قالب ما سقف داخلی ۱۵۰۰ کاراکتر دارد و بقیه به داشبورد ارجاع می‌دهد. `[VERIFIED]`
- صف داخلی Telegram حداقل فاصلهٔ ۱٫۱ ثانیه بین دو پیام یک چت را رعایت می‌کند، حتی اگر گروه‌بندی پیام‌های زیادی ساخته باشد.
- در LAB فقط mock server محلی؛ هیچ توکن واقعی در تست و CI استفاده نمی‌شود. `[LAB_ONLY]`
- دکمهٔ inline فقط برای «مشاهده در داشبورد» و «سکوت ۲ ساعت»؛ هر callback باید امضا و انقضا داشته باشد و از شبکهٔ محلی تأیید شود. `[UNKNOWN]` تا طراحی auth کامل شود، دکمهٔ اقدام از راه دور فعال نمی‌شود.

### ۷.۳ Webhook عمومی

- `POST` با JSON رویداد، هدرهای `X-HomeNet-Event-Id`، `X-HomeNet-Timestamp`، `X-HomeNet-Signature: sha256=<hmac>`.
- امضا: `HMAC-SHA256(secret, timestamp + "." + raw_body)`؛ گیرنده timestamp قدیمی‌تر از ۵ دقیقه را رد می‌کند. `[VERIFIED]`
- فقط HTTPS؛ HTTP فقط برای مقصد LAN با هشدار صریح کاربر. `[INFERENCE]`
- پاسخ 2xx یعنی تحویل؛ 429/5xx/timeout یعنی retry؛ بقیهٔ 4xx یعنی dead.
- محافظ SSRF: مقصدهای loopback/metadata ابری به‌صورت پیش‌فرض مسدود، مگر allowlist صریح در LAB.

### ۷.۴ ntfy و Gotify (خودمیزبان)

- ntfy: انتشار روی topic؛ نام topic عملاً رمز است، پس باید تصادفی و بلند باشد و در UI مثل رمز رفتار شود. `[VERIFIED]`
- نگاشت اولویت ntfy: critical=5، warning=4، info=3، digest=2. `[INFERENCE]` از بازهٔ ۱ تا ۵.
- Gotify: توکن اپلیکیشن جدا برای HomeNet؛ اولویت critical=8، warning=5، info=3. `[INFERENCE]` از بازهٔ ۰ تا ۱۰.
- هر دو در LAB با کانتینر/ mock محلی تست می‌شوند؛ سرور عمومی پیش‌فرض فعال نیست.
- اگر کاربر هر دو را فعال کند، هر دو می‌گیرند؛ موتور اعلان «بهترین کانال» حدس نمی‌زند.

### ۷.۵ ایمیل (SMTP)

- فقط برای warning به بالا و digest؛ info تکی ایمیل نمی‌شود.
- موضوع فارسی کوتاه + بدنهٔ متنی ساده؛ پیوست و HTML سنگین ممنوع (سازگاری و حجم).
- رمز SMTP در خزانهٔ secret دستگاه است، نه در فایل کانفیگ قابل export.
- سقف: حداکثر ۲۰ ایمیل در ساعت برای هر گیرنده؛ سرریز به digest تبدیل می‌شود.

### ۷.۶ LED و صدای محلی

- LED از مسیر sysfs کرنل کنترل می‌شود (`trigger`/`brightness`). `[VERIFIED]`
- اما نام و وجود LED روی D5H و X28 هنوز `[UNKNOWN]` است؛ کد باید نبودن LED را بی‌صدا تحمل کند.
- الگوی پیشنهادی `[INFERENCE]`: critical = چشمک سریع، warning = چشمک آرام، سالم = ثابت/خاموش طبق تنظیم کاربر.
- در quiet hours، LED به کم‌نورترین سطح می‌رود؛ خاموش‌کردن کامل LED در شب گزینهٔ کاربر است.
- بازر/صدا فقط اگر سخت‌افزار و مدرک آن وجود داشته باشد؛ پیش‌فرض خاموش. `[UNKNOWN]`

### ۷.۷ SMS از سیم‌کارت دستگاه

- ایده: وقتی اینترنت قطع است، SMS از همان سیم‌کارت تنها مسیر بیرونی است.
- وضعیت: `[UNKNOWN]` و `[LAB_ONLY]`؛ روی D5H/X28 مدرک AT/ModemManager برای SMS نداریم.
- تا مدرک نیاید، فقط رابط mock تعریف می‌شود و در UI با برچسب «آزمایشی/غیرفعال» دیده می‌شود.
- خطرها: هزینه، لو رفتن شماره، اسپم، قفل PIN؛ هر پیاده‌سازی واقعی نیازمند بازبینی امنیتی جداگانه است.

---

## ۸. قالب پیام

```text
🔴 [D5H] اینترنت قطع شد
هر دو مسیر اینترنت از ۲۳:۱۴ پاسخ نمی‌دهند.
وضعیت: در حال تلاش برای اتصال مجدد (تلاش ۳)
داشبورد محلی: http://homenet.local/alerts/evt_...
کد: ALL_WAN_DOWN · شناسه: evt_01J...
```

- ایموجی فقط نشانهٔ severity است و جای متن را نمی‌گیرد (دسترس‌پذیری).
- هر پیام: چه شد، از کی، اثرش چیست، قدم بعدی چیست؛ بدون jargon خام مثل stack trace.
- اعداد حساس ماسک می‌شوند: IP به‌صورت `192.168.1.x`، شماره به‌صورت `09xx***1234`.
- قالب انگلیسی هم‌ارز برای هر code وجود دارد؛ انتخاب زبان به‌ازای کانال است، نه سراسری اجباری.
- resolved قالب جدا دارد: «✅ برگشت» + مدت قطعی؛ مدت از `first_seen` تا رفع محاسبه می‌شود.

---

## ۹. پیکربندی

```yaml
notify:
  timezone: Asia/Tehran
  dedup_window: 15m
  group_wait: {critical: 10s, warning: 60s, info: 5m}
  repeat_interval: {critical: 60m, warning: 12h}
  max_repeats: 5
  quiet_hours:
    - days: [sat, sun, mon, tue, wed, thu, fri]
      from: "23:00"
      to: "07:00"
      allow: [critical]
      digest_at_end: true
  channels:
    dashboard: {enabled: true}
    telegram: {enabled: false, min_severity: warning}
    webhook:  {enabled: false, min_severity: info}
    ntfy:     {enabled: false, min_severity: warning}
    gotify:   {enabled: false, min_severity: warning}
    email:    {enabled: false, min_severity: warning}
    led:      {enabled: true, night_dim: true}
```

- کانفیگ نامعتبر هرگز موتور را نمی‌کشد؛ مقدار قبلی سالم می‌ماند و خطا در داشبورد دیده می‌شود.
- export کانفیگ، secretها را حذف می‌کند؛ import بدون secret کانال را `needs_secret` می‌کند.
- تغییر کانفیگ رویداد `CONFIG_CHANGED` می‌سازد، ولی خودش از quiet hours عبور نمی‌کند.

---

## ۱۰. امنیت و حریم خصوصی

- توکن‌ها و secretها: فایل با مجوز 0600 یا خزانهٔ سیستم؛ هرگز در Git، لاگ یا پیام.
- متن اعلان دادهٔ شخصی کمینه دارد؛ محتوای SMS دریافتی، نام کلاینت‌های LAN و تاریخچهٔ مرور هرگز در اعلان نیست.
- webhook خروجی می‌تواند توپولوژی خانه را لو بدهد؛ UI هنگام فعال‌سازی به فارسی هشدار می‌دهد.
- acknowledge و silence نیازمند نشست داشبورد است؛ لینک داخل پیام به‌تنهایی مجوز اقدام نیست.
- نرخ ورود رویداد از تولیدکننده‌ها سقف دارد؛ تولیدکنندهٔ خراب نباید صف را با میلیون رویداد پر کند.

---

## ۱۱. مشاهده‌پذیری خود موتور

- شمارنده‌ها: `events_in, deduped, inhibited, grouped, sent{channel}, failed{channel}, dead, dropped`.
- داشبورد صفحهٔ «سلامت اعلان‌ها»: آخرین ارسال موفق هر کانال، صف فعلی، dead letterها با دکمهٔ تلاش مجدد دستی.
- heartbeat داخلی هر ۶۰ ثانیه در journal؛ نبودن آن یعنی بنر «موتور اعلان پاسخ نمی‌دهد».
- لاگ ساخت‌یافته با `event_id` در هر خط؛ بدون secret و بدون متن کامل پیام در سطح info.

---

## ۱۲. کارهای کدنویس (Coder Tasks)

> هر تسک مستقل، قابل تحویل در LAB، بدون نیاز به سخت‌افزار واقعی D5H/X28.

- [ ] **N-01 مدل رویداد و اعتبارسنجی:** schema `homenet.alert.v1`، allowlist برچسب‌ها، رد `device` غیر از `d5h/x28`.
- [ ] **N-02 Journal پایدار:** ذخیرهٔ append-only/SQLite، نگهداری ۳۰ روز/۱۰هزار، پرس‌وجوی داشبورد.
- [ ] **N-03 Dedup:** کلید، پنجرهٔ ۱۵دقیقه، شمارنده، تشدید severity، resolved یتیم ممنوع.
- [ ] **N-04 Flap guard:** `for=60s` و `keep_firing_for=120s` با fake clock.
- [ ] **N-05 Inhibition:** سه قاعدهٔ بخش ۵.۳ با دامنهٔ برابر device/sim.
- [ ] **N-06 Grouping:** `group_wait/group_interval` به‌ازای severity و پیام خلاصهٔ فارسی.
- [ ] **N-07 Quiet hours:** بازهٔ عبور از نیمه‌شب، timezone درست، digest پایان سکوت.
- [ ] **N-08 Silence/maintenance:** سقف ۷ روز، شمارش معکوس، ثبت ممیزی.
- [ ] **N-09 Outbox و retry:** backoff با jitter، 429 و `retry_after`، dead letter، بازیابی بعد از کرش.
- [ ] **N-10 کانال داشبورد:** فهرست، فیلتر، acknowledge، بنر critical، سلامت اعلان‌ها.
- [ ] **N-11 کانال Telegram (mock):** قالب، سقف 4096، فاصلهٔ ۱٫۱ثانیه، مدیریت 429.
- [ ] **N-12 کانال Webhook:** امضای HMAC با timestamp، محافظ SSRF، idempotency header.
- [ ] **N-13 کانال ntfy/Gotify (mock):** نگاشت اولویت، topic/token به‌مثابه secret.
- [ ] **N-14 کانال ایمیل (mock SMTP):** سقف ساعتی، digest، بدون HTML سنگین.
- [ ] **N-15 LED adapter:** کشف sysfs، تحمل نبودن LED، کم‌نور شبانه؛ بدون فرض نام روی D5H/X28.
- [ ] **N-16 قالب‌های فارسی/انگلیسی:** هر code هر دو زبان، ماسک IP/شماره، مدت قطعی در resolved.
- [ ] **N-17 کانفیگ:** اعتبارسنجی، ماندن روی مقدار سالم، export بدون secret.
- [ ] **N-18 تست ارسال:** `TEST_NOTIFICATION` و گزارش جدا برای هر کانال.
- [ ] **N-19 شمارنده‌ها و heartbeat:** متریک‌های بخش ۱۱ و بنر خرابی موتور.
- [ ] **N-20 رابط SMS mock:** فقط قرارداد و UI غیرفعال با برچسب آزمایشی؛ بدون ارسال واقعی.

---

## ۱۳. تست‌ها (Tests)

### ۱۳.۱ واحد (Unit)

- [ ] dedup: دو رویداد هم‌کلید در ۱۵ دقیقه ⇒ یک ارسال، `count=2`.
- [ ] dedup: تشدید warning→critical در پنجره ⇒ ارسال فوری دوم.
- [ ] flap: شرط ۳۰ ثانیه‌ای با `for=60s` ⇒ هیچ firing.
- [ ] flap: رفع و برگشت در ۱۲۰ ثانیه ⇒ resolved جعلی ارسال نمی‌شود.
- [ ] inhibition: `ALL_WAN_DOWN` روی d5h، هشدار DNS همان دستگاه ساکت، ولی X28 آزاد.
- [ ] grouping: ۵ warning هم‌گروه در ۶۰ ثانیه ⇒ یک پیام خلاصه با شمارش درست.
- [ ] quiet: warning ساعت ۰۲:۰۰ نگه داشته و ۰۷:۰۰ در digest می‌آید.
- [ ] quiet: critical ساعت ۰۲:۰۰ فوری می‌رود؛ تکرارش زودتر از ۶۰ دقیقه نمی‌رود.
- [ ] quiet: بازهٔ ۲۳:۰۰–۰۷:۰۰ در مرز نیمه‌شب و تغییر timezone درست محاسبه می‌شود.
- [ ] silence: بعد از انقضا خودکار برداشته می‌شود؛ silence بیش از ۷ روز رد می‌شود.
- [ ] قالب: IP و شماره ماسک می‌شوند؛ متن Telegram از 4096 رد نمی‌شود.
- [ ] اعتبارسنجی: `device=other` و label ناشناخته رد/حذف و لاگ می‌شوند.

### ۱۳.۲ یکپارچه (Integration، همه mock)

- [ ] Telegram mock پاسخ 429 با `retry_after=3` می‌دهد ⇒ ارسال بعدی زودتر از ۳ ثانیه نیست و در نهایت موفق است.
- [ ] webhook گیرنده امضای HMAC را تأیید می‌کند؛ امضای دست‌کاری‌شده و timestamp کهنه رد می‌شوند.
- [ ] webhook دوبار با یک `event_id` می‌رسد ⇒ گیرندهٔ نمونه فقط یک‌بار پردازش می‌کند.
- [ ] قطعی اینترنت شبیه‌سازی‌شده: پیام‌ها صف می‌شوند و بعد از برگشت، به‌ترتیب severity می‌روند.
- [ ] کرش موتور وسط ارسال و ری‌استارت ⇒ ردیف `sending` به retry برمی‌گردد و پیام گم نمی‌شود.
- [ ] سرریز صف: info قدیمی حذف، critical حفظ، شمارندهٔ dropped درست.
- [ ] کانال خراب (توکن غلط) ⇒ `degraded` در داشبورد، بقیهٔ کانال‌ها سالم ادامه می‌دهند.
- [ ] digest صبحگاهی: سه warning شبانه + یک resolved ⇒ دقیقاً یک پیام.
- [ ] LED ناموجود در محیط تست ⇒ موتور بدون خطای کشنده کار می‌کند.

### ۱۳.۳ سناریوهای پذیرش LAB

- [ ] سناریو A: قطع WAN1 روی D5H، failover موفق ⇒ یک info گروه‌بندی‌شده، نه ده پیام.
- [ ] سناریو B: قطع هر دو WAN روی X28 ساعت ۰۲:۰۰ ⇒ یک critical فوری، DNS/VPN سرکوب‌شده در داشبورد.
- [ ] سناریو C: نوسان سیگنال هر ۲۰ ثانیه برای ۱۰ دقیقه ⇒ حداکثر یک warning و یک resolved.
- [ ] سناریو D: سهمیه ۸۰٪، ۹۵٪، تمام ⇒ سه پیام مجزا با severity درست، بدون تکرار ۸۰٪.
- [ ] سناریو E: کاربر silence دو ساعته می‌گذارد و تعمیر می‌کند ⇒ سکوت، شمارش معکوس، ثبت ممیزی.

---

## ۱۴. معیار پذیرش و خروج از LAB

- همهٔ تست‌های بخش ۱۳ سبز، بدون هیچ تماس شبکهٔ واقعی به Telegram/SMTP/ntfy عمومی.
- هیچ secret واقعی در مخزن، فایل تست یا لاگ نمونه وجود ندارد.
- داشبورد سلامت اعلان‌ها، dead letter و silence فعال را نشان می‌دهد.
- خروج از `LAB_ONLY` برای هر کانال جدا تصمیم‌گیری می‌شود و نیازمند مدرک روی D5H یا X28 واقعی است؛
  به‌ویژه LED و SMS تا مدرک سخت‌افزاری نیاید `[UNKNOWN]` می‌مانند.
- این سند به‌تنهایی مجوز فلش، ارسال واقعی، یا فعال‌سازی پیش‌فرض هیچ کانال بیرونی نیست.

---

## ۱۵. پرسش‌های باز

1. نام و مسیر واقعی LED روی D5H و X28 چیست؟ `[UNKNOWN]`
2. آیا SMS از مسیر AT روی هرکدام ممکن و امن است؟ `[UNKNOWN]`
3. داشبورد محلی با چه نامی در LAN حل می‌شود تا لینک داخل پیام کار کند؟ `[UNKNOWN]`
4. پیش‌فرض quiet hours برای خانهٔ ایرانی ۲۳–۰۷ باشد یا کاربر در راه‌اندازی انتخاب کند؟ `[INFERENCE]`
5. آیا acknowledge از Telegram با امضای callback امن شدنی است؟ `[UNKNOWN]`

---

*پایان سند — HomeNet OS، فقط D5H و X28، فقط LAB_ONLY.*
