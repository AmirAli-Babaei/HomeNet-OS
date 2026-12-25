# HomeNet OS — مشخصات Watchdog / Self-Healing و Health Checks

> **وضعیت:** `LAB_ONLY` — سند طراحی و پژوهش آزمایشگاهی
> **دامنه سخت‌افزاری:** فقط GreenPacket D5H-EA62 (`D5H`) و ZLT X28 (`X28`)
> **تاریخ تدوین:** 2026-12-26
> **زبان:** فارسی (اصطلاحات فنی و نام APIها به انگلیسی نگه داشته شده‌اند)
> **مخاطب:** کدنویس‌های HomeNet OS، بازبین‌ها و تست‌کننده‌های آزمایشگاه

---

## ۰. هشدار و مرز اعتبار

- `[LAB_ONLY]` این سند مشخصات طراحی است، نه ادعای فریم‌ور آماده، نه نتیجه تست روی سخت‌افزار واقعی D5H یا X28.
- `[LAB_ONLY]` هیچ عدد تایمینگ، آستانه دما، دستور AT، مسیر `/dev/watchdog*` یا رفتار ریبوت در این سند روی D5H/X28 اندازه‌گیری نشده است؛ همه پیش‌فرض‌ها باید در آزمایشگاه و روی هر دو دستگاه جداگانه اعتبارسنجی شوند.
- `[CONFIRMED — منبع وب]` مفاهیم عمومی procd، systemd watchdog، watchdog سخت‌افزاری لینوکس، mwan3 و الگوهای backoff/circuit-breaker از منابع بخش ۱۸ گرفته شده‌اند.
- `[INFERRED]` نگاشت این مفاهیم به HomeNet OS استنتاج طراحی است، نه رفتار اثبات‌شده دستگاه.
- `[UNKNOWN]` وجود، نوع و تایم‌اوت watchdog سخت‌افزاری در D5H و X28، در دسترس بودن AT/QMI/MBIM، و امکان power-cycle نرم‌افزاری مودم سلولی؛ تا زمان شاهد سخت‌افزاری، فرض ممنوع است.
- `[RULE]` تا وقتی شاهد سخت‌افزاری ثبت نشده، هیچ اکشن مخرب (ریبوت کل سیستم، factory reset، پاک‌کردن کانفیگ، تغییر IMEI/باند/فرکانس) نباید به‌صورت خودکار فعال باشد.
- `[RULE]` دستگاه‌های دیگر فقط مرجع پژوهشی‌اند؛ هدف پیاده‌سازی فقط D5H و X28 است.

### برچسب‌های اطمینان در این سند

| برچسب | معنا |
|---|---|
| `[CONFIRMED]` | در منبع وب ارجاع‌شده صریحاً آمده است |
| `[INFERRED]` | استنتاج مهندسی از منابع؛ نیازمند تست |
| `[LAB_ONLY]` | فقط برای نمونه آزمایشگاهی/QEMU مجاز است |
| `[UNKNOWN]` | روی D5H/X28 معلوم نیست؛ نباید حدس زده شود |
| `[RULE]` | قاعده الزامی طراحی HomeNet OS در این سند |
| `[DEFAULT]` | مقدار پیش‌فرض پیشنهادی برای شروع تست، نه مقدار نهایی |

---

## ۱. هدف

1. `[INFERRED]` تشخیص زودهنگام خرابیِ «زنده ولی گیرکرده» (hang/deadlock) جدا از کرش ساده.
2. `[INFERRED]` بازیابی خودکار پلکانی با کم‌خطرترین اکشن اول: probe → restart سرویس → restart اینترفیس → reset مودم → ریبوت، با سقف تلاش.
3. `[INFERRED]` جلوگیری از flap (نوسان up/down)، retry storm و حلقه ریبوت (reboot loop).
4. `[INFERRED]` ارائه وضعیت سلامت قابل فهم در داشبورد فارسی/انگلیسی: چه چیزی، از کی، چرا، چه اکشنی انجام شد، نتیجه چه بود.
5. `[INFERRED]` ثبت شواهد کافی برای دیباگ پس از حادثه، بدون پرکردن فلش و بدون نشت داده حساس.
6. `[RULE]` سلامت WAN، سلامت مودم سلولی، سلامت سرویس‌ها و سلامت سیستم چهار محور جدا باشند؛ خرابی یکی نباید خودکار به ریبوت کل دستگاه منجر شود.

## ۲. غیرهدف‌ها (Non-goals)

- `[RULE]` این سند فریم‌ور، ایمیج قابل فلش یا دستورالعمل فلش‌کردن D5H/X28 تعریف نمی‌کند.
- `[RULE]` باندلینگ واقعی (true bonding)، QoS و VPN policy در اسناد خودشان تعریف می‌شوند؛ اینجا فقط health signal آن‌ها مصرف می‌شود.
- `[RULE]` هیچ اکشن خودکار روی SIM، PIN/PUK، اپراتور یا تنظیمات رادیویی فراتر از restart/reset مستندشده مجاز نیست.
- `[RULE]` watchdog نباید جایگزین رفع باگ شود؛ هر فعال‌سازی آن یک رخداد قابل شمارش و قابل هشدار است.
- `[LAB_ONLY]` در فاز اول، اجرای واقعی فقط روی QEMU/Debian و ماک (mock) است.

---

## ۳. اصول طراحی

### ۳.۱ سه نوع probe — قاطی نکنید

`[CONFIRMED]` در الگوی Kubernetes، liveness یعنی «گیر کرده و فقط restart نجاتش می‌دهد»، readiness یعنی «الان می‌تواند ترافیک بگیرد یا نه» و startup یعنی «هنوز در حال بالا آمدن است و نباید قضاوت شود»؛ شکست readiness هرگز restart نمی‌کند، شکست liveness می‌کند. منبع: بخش ۱۸، مورد ۱۴.

نگاشت به HomeNet OS:

| Probe | سؤال | شکست یعنی | اکشن مجاز |
|---|---|---|---|
| `startup` | سرویس/مودم بالا آمده؟ | هنوز آماده نیست | صبر؛ ممنوعیت قضاوت liveness/readiness |
| `liveness` | پروسه پیشرفت واقعی دارد؟ | hang/deadlock محتمل | restart همان سرویس |
| `readiness` | می‌تواند ترافیک/درخواست بگیرد؟ | وابستگی یا مسیر خراب است | خروج از rotation (مثلاً WAN از failover)؛ بدون restart |
| `dependency` | DNS/VPN/اپراتور سالم است؟ | وابستگی بیرونی خراب | degrade + هشدار؛ نه restart کور |

- `[RULE]` وابستگی بیرونی (اینترنت، DNS عمومی، سرور VPN) هرگز داخل liveness نباشد؛ وگرنه قطعی اپراتور همه سرویس‌ها را restart می‌کند.
- `[RULE]` heartbeat باید پیشرفت واقعی را ثابت کند، نه فقط زنده‌بودن یک thread جدا.
- `[CONFIRMED]` اگر thread جدا `WATCHDOG=1` بفرستد ولی حلقه اصلی فریز باشد، watchdog به‌اشتباه سلامت را تأیید می‌کند. منبع: بخش ۱۸، مورد ۴.
- `[INFERRED]` پس هر زیرسیستم بحرانی یک `last_progress_monotonic` دارد و heartbeat فقط وقتی ارسال می‌شود که همه در بازه مجاز باشند.

### ۳.۲ کم‌خطرترین اکشن اول (Escalation Ladder)

- `[RULE]` ترتیب اکشن‌ها از کم‌اثر به پراثر است و بعد از هر پله، health check دوباره اجرا می‌شود؛ با اولین موفقیت، نردبان متوقف می‌شود.
- `[CONFIRMED]` نمونه بازیابی مودم سلولی در منبع وب دقیقاً همین الگو را دارد: پله‌پله، چک سلامت بعد از هر پله، توقف در اولین موفقیت، و reset مخرب فقط در انتها. منبع: بخش ۱۸، مورد ۱۰.
- `[RULE]` هر پله سقف تلاش، cooldown و بودجه زمانی دارد؛ عبور از سقف یعنی `quarantine` + هشدار، نه تلاش بی‌نهایت.

### ۳.۳ ضد نوسان (Anti-flap)

- `[CONFIRMED]` در mwan3 برای down و up شمارنده جدا هست (مثلاً down=3 و up=5) تا لینک ناپایدار سریع برنگردد. منبع: بخش ۱۸، موردهای ۷ و ۸.
- `[RULE]` آستانه برگشت (up) سخت‌گیرانه‌تر از آستانه افت (down) باشد (hysteresis).
- `[RULE]` حداقل زمان ماندن در هر وضعیت (`min_dwell`) تعریف شود؛ تغییر وضعیت سریع‌تر از آن ممنوع است مگر خرابی سخت (link down فیزیکی).

### ۳.۴ بودجه تلاش (Retry Budget) و Circuit Breaker

- `[CONFIRMED]` backoff نمایی با jitter کامل، سقف تلاش و circuit breaker سه مکانیزم مکمل‌اند؛ backoff به‌تنهایی جلوی hammer کردن وابستگی مرده را نمی‌گیرد. منبع: بخش ۱۸، موردهای ۱۱ تا ۱۳.
- `[RULE]` فرمول تأخیر: `delay = random(0, min(cap, base * 2^attempt))` (full jitter).
- `[RULE]` خطای دائمی (کانفیگ غلط، احراز هویت، SIM غایب) retry نمی‌شود؛ مستقیم `quarantine` و پیام واضح کاربر.
- `[RULE]` برای هر وابستگی circuit breaker جدا باشد، نه یک breaker سراسری.

### ۳.۵ ایمنی و برگشت‌پذیری

- `[RULE]` هر اکشن خودکار باید idempotent یا دست‌کم امن برای تکرار باشد.
- `[RULE]` قبل از اکشن مخرب، snapshot وضعیت (نه داده حساس) در لاگ ثبت شود.
- `[RULE]` دکمه/فلگ `watchdog.enabled=false` و `dry_run=true` برای آزمایشگاه الزامی است؛ در dry-run فقط تصمیم لاگ می‌شود، اکشن اجرا نمی‌شود.
- `[RULE]` کاربر همیشه بتواند از داشبورد، بازیابی خودکار هر ماژول را موقتاً متوقف (pause) کند؛ pause باید زمان‌دار و قابل مشاهده باشد.

---

## ۴. معماری لایه‌ای

```text
L5  Hardware watchdog (/dev/watchdog*)        [UNKNOWN روی D5H/X28]
L4  Init supervisor (procd یا معادل)          respawn سرویس‌ها
L3  HomeNet health daemon (hnet-healthd)      تصمیم‌گیر مرکزی، state machine
L2  Probes (WAN / modem / DNS / VPN / svc)    اندازه‌گیری، بدون اکشن
L1  Actuators (restart svc/iface/modem)       اجرا، با lock و سقف تلاش
L0  Telemetry (log / metrics / dashboard)     مشاهده و حسابرسی
```

- `[CONFIRMED]` procd در OpenWrt سرویس‌ها را supervise و با پارامترهای قابل تنظیم (threshold/interval/retry) respawn می‌کند و watchdog سخت‌افزاری را از ابتدای بوت تغذیه می‌کند. منبع: بخش ۱۸، موردهای ۱ و ۲.
- `[CONFIRMED]` در systemd، `WatchdogSec=` قرارداد heartbeat سرویس است و `RuntimeWatchdogSec=` لایه سخت‌افزاری PID 1 را تغذیه می‌کند؛ الگوی لایه‌ای hardware → init → application است. منبع: بخش ۱۸، موردهای ۳ تا ۶.
- `[INFERRED]` روی D5H/X28 ممکن است init واقعی نه procd باشد نه systemd؛ پس `hnet-healthd` نباید به هیچ‌کدام وابسته سخت باشد و باید آداپتور داشته باشد: `adapter=procd|systemd|none`.
- `[RULE]` Probe هرگز خودش اکشن اجرا نمی‌کند؛ فقط نتیجه ساخت‌یافته برمی‌گرداند. تصمیم فقط در L3، اجرا فقط در L1.
- `[RULE]` یک lock سراسری برای اکشن‌های مخرب (mutex) وجود داشته باشد تا دو مسیر بازیابی هم‌زمان مودم/اینترفیس را دست‌کاری نکنند.
- `[CONFIRMED]` در نمونه بازیابی مودم، همه مسیرهای بازیابی یک lock مشترک دارند و سقف زمانی اجرا دارند. منبع: بخش ۱۸، مورد ۱۰.

### ۴.۱ مسئولیت هر لایه

| لایه | مسئولیت | ممنوع |
|---|---|---|
| L2 Probe | اندازه‌گیری با timeout سخت، برگرداندن `ok/degraded/down/unknown` | restart، تغییر route، نوشتن کانفیگ |
| L3 Health daemon | state machine، hysteresis، backoff، breaker، تصمیم اکشن | اجرای مستقیم دستور shell بدون actuator |
| L1 Actuator | اجرای یک اکشن مشخص، تأیید نتیجه، برگرداندن کد خطا | تصمیم‌گیری سیاستی |
| L4 Supervisor | respawn پروسه مرده | قضاوت سلامت WAN/modem |
| L5 HW watchdog | ریبوت در hang کامل سیستم | جایگزینی health check نرم‌افزاری |

---

## ۵. کاتالوگ Health Checkها

هر check این فیلدها را دارد: `id, kind(startup|liveness|readiness|dependency), interval, timeout, fail_threshold, success_threshold, severity, action_on_fail`.

### ۵.۱ سیستم و پروسه‌ها

| ID | چک | نوع | `[DEFAULT]` بازه/تایم‌اوت | شکست پیاپی | اکشن |
|---|---|---|---|---|---|
| `sys.boot_complete` | بوت و سرویس‌های پایه بالا آمده‌اند | startup | 2s / 1s | — | صبر؛ فعال‌سازی بقیه probeها بعد از موفقیت |
| `svc.hnet_core.liveness` | `last_progress` هسته تازه است | liveness | 5s / 2s | 3 | restart سرویس هسته |
| `svc.dashboard.readiness` | پاسخ HTTP محلی داشبورد | readiness | 10s / 3s | 3 | degrade داشبورد؛ نه ریبوت |
| `svc.dns_local.readiness` | پاسخ resolver محلی به کوئری آزمایشی | readiness | 10s / 3s | 3 | restart سرویس DNS محلی |
| `svc.dhcp.readiness` | پروسه DHCP زنده و lease می‌دهد | readiness | 15s / 3s | 3 | restart سرویس DHCP |
| `sys.memory` | حافظه آزاد و OOM رخ نداده | dependency | 30s / 2s | 2 | هشدار + degrade سرویس غیرحیاتی |
| `sys.storage` | فضای overlay/log کافی است | dependency | 60s / 2s | 2 | چرخش لاگ؛ توقف لاگ پرحجم |
| `sys.thermal` | دما در بازه مجاز | dependency | 30s / 2s | 2 | `[UNKNOWN]` آستانه روی D5H/X28؛ فقط هشدار تا شاهد |
| `sys.clock` | ساعت سیستم معقول و NTP همگام | dependency | 60s / 3s | 3 | هشدار؛ ممنوعیت تصمیم مبتنی بر wall-clock |
| `sys.load` | load average غیرعادی نیست | dependency | 30s / 2s | 4 | هشدار؛ تعویق اکشن‌های سنگین |

- `[RULE]` همه تایم‌اوت‌های داخلی با ساعت monotonic سنجیده شوند، نه wall-clock؛ پرش ساعت نباید watchdog را شلیک کند.
- `[INFERRED]` چک دما بدون کالیبراسیون سخت‌افزاری نباید اکشن خودکار داشته باشد.

### ۵.۲ WAN و مسیر اینترنت (به‌ازای هر uplink)

| ID | چک | نوع | `[DEFAULT]` | شکست پیاپی | اکشن |
|---|---|---|---|---|---|
| `wan.<id>.link` | link فیزیکی/اینترفیس up است | readiness | 3s / 1s | 1 | خروج فوری از rotation |
| `wan.<id>.addr` | آدرس IP و gateway معتبر دارد | readiness | 5s / 2s | 2 | renew DHCP / restart اینترفیس |
| `wan.<id>.gateway_ping` | gateway پاسخ می‌دهد | readiness | 5s / 2s | 3 | degrade |
| `wan.<id>.track_ping` | ping به چند هدف بیرونی از همان اینترفیس | readiness | 5s / 2s | 3 | down اعلام شود؛ failover |
| `wan.<id>.dns` | حل نام از مسیر همان WAN | dependency | 15s / 3s | 3 | degrade؛ نه down کامل |
| `wan.<id>.http_canary` | درخواست سبک HTTP(S) آزمایشی | dependency | 30s / 5s | 3 | degrade؛ تشخیص captive portal |
| `wan.<id>.loss_latency` | loss/latency در بازه کیفیت | dependency | 10s / — | 4 | کاهش وزن در load-balance |

- `[CONFIRMED]` الگوی mwan3: ping به چند IP ردیابی از هر اینترفیس، با `reliability` (چند هدف باید پاسخ دهند)، `interval`، `timeout`، شمارنده `down` و `up`. منبع: بخش ۱۸، موردهای ۷ تا ۹.
- `[DEFAULT]` حداقل دو هدف ردیابی متفاوت برای هر WAN؛ `reliability=1` برای شروع آزمایشگاه.
- `[RULE]` ترافیک probe باید صریحاً از همان اینترفیس خارج شود (bind/mark)؛ ping از مسیر پیش‌فرض، سلامت uplink دیگر را ثابت نمی‌کند.
- `[RULE]` موفقیت برگشت WAN نیازمند `success_threshold` بزرگ‌تر از آستانه افت باشد (مثلاً up=5 در برابر down=3).
- `[INFERRED]` DNS و HTTP canary برای تشخیص «ping هست ولی اینترنت نیست» (captive portal، فیلترینگ، خرابی DNS اپراتور) لازم‌اند، اما نباید به‌تنهایی WAN را down کنند.
- `[RULE]` هزینه probe روی لینک سلولی (حجم/باتری/سهمیه) محدود شود: بازه بزرگ‌تر برای uplink سلولی نسبت به سیمی.

### ۵.۳ مودم سلولی (D5H و X28 — هر دو `[UNKNOWN]` تا شاهد)

| ID | چک | نوع | نکته |
|---|---|---|---|
| `modem.present` | دستگاه مودم در سیستم دیده می‌شود | startup | `[UNKNOWN]` مسیر device روی هر دو مدل |
| `modem.control` | کانال کنترل (AT/QMI/MBIM) پاسخ می‌دهد | liveness | `[UNKNOWN]` کدام کانال در دسترس است |
| `modem.sim` | SIM حاضر و آماده است | dependency | خطای SIM = دائمی؛ retry ممنوع |
| `modem.registration` | ثبت روی شبکه اپراتور | readiness | عدم ثبت طولانی ≠ ریبوت فوری |
| `modem.bearer` | bearer/data session برقرار است | readiness | جدا از registration سنجیده شود |
| `modem.signal` | کیفیت سیگنال (RSRP/RSRQ/SINR یا معادل) | dependency | فقط degrade/هشدار؛ آستانه `[UNKNOWN]` |
| `modem.data_path` | ترافیک واقعی از bearer رد می‌شود | readiness | با `wan.<id>.track_ping` ترکیب شود |

- `[CONFIRMED]` در ModemManager، `Reset()` کانفیگ ناپایدار را پاک و دستگاه را به وضعیت تازه‌روشن برمی‌گرداند و ممکن است power-cycle کند؛ `FactoryReset()` جدا و نیازمند کد اپراتور است. منبع: بخش ۱۸، مورد ۱۵.
- `[RULE]` `FactoryReset` هرگز اکشن خودکار watchdog نیست.
- `[CONFIRMED]` نمونه‌های بازیابی مودم از نردبان استفاده می‌کنند: enable کردن مودم، restart سرویس مدیریت مودم، toggle USB، و در انتها reset با دستور AT؛ reset مخرب آخرین پله است. منبع: بخش ۱۸، موردهای ۱۰ و ۱۶.
- `[UNKNOWN]` دستور AT دقیق، پورت AT و امنیت reset روی D5H/X28؛ تا سند/شاهد، actuator مودم در حالت `dry_run` می‌ماند.
- `[RULE]` قبل از هر اکشن مودم، هویت دستگاه (مدل/مسیر) با مقدار مورد انتظار تطبیق داده شود تا روی دستگاه اشتباه دستور اجرا نشود.

### ۵.۴ VPN و سرویس‌های وابسته

| ID | چک | نوع | اکشن شکست |
|---|---|---|---|
| `vpn.<id>.process` | پروسه VPN زنده و پیشرفت دارد | liveness | restart همان VPN |
| `vpn.<id>.handshake` | handshake تازه است | readiness | rekey/reconnect با backoff |
| `vpn.<id>.throughput_canary` | ترافیک آزمایشی از تونل رد می‌شود | dependency | degrade مسیر VPN؛ نه ریبوت |
| `dns.upstream` | upstream DNS پاسخ می‌دهد | dependency | تعویض upstream پشتیبان |
| `ntp.sync` | همگام‌سازی زمان | dependency | هشدار؛ تلاش مجدد با backoff |

- `[RULE]` خرابی VPN نباید WAN سالم را down اعلام کند و برعکس.
- `[INFERRED]` سیاست fail-closed/fail-open VPN خارج از این سند است؛ health daemon فقط وضعیت را گزارش می‌کند و policy مصرف می‌کند.

---

## ۶. ماشین وضعیت (State Machine)

وضعیت‌های هر موجودیت (سرویس/WAN/مودم): `STARTING → HEALTHY ⇄ DEGRADED → DOWN → RECOVERING → HEALTHY` و از هر وضعیتِ شکستِ تکراری: `→ QUARANTINED → (cooldown یا دخالت کاربر) → STARTING`.

| گذار | شرط `[DEFAULT]` |
|---|---|
| `STARTING → HEALTHY` | startup probe موفق + یک readiness موفق |
| `HEALTHY → DEGRADED` | شکست نرم (DNS/canary/کیفیت) یا ۱ شکست سخت |
| `DEGRADED → HEALTHY` | `success_threshold` موفقیت پیاپی |
| `DEGRADED → DOWN` | `fail_threshold` شکست پیاپی سخت |
| `DOWN → RECOVERING` | شروع اکشن نردبان بازیابی |
| `RECOVERING → HEALTHY` | readiness موفق پس از اکشن + dwell |
| `RECOVERING → DOWN` | اکشن تمام شد ولی هنوز خراب؛ پله بعدی |
| `* → QUARANTINED` | سقف تلاش/بودجه ریبوت تمام شد یا خطای دائمی |
| `QUARANTINED → STARTING` | پایان cooldown طولانی یا فرمان کاربر |

- `[RULE]` هر گذار با دلیل (`reason_code`)، زمان monotonic و شمارنده‌ها لاگ شود.
- `[RULE]` وضعیت `UNKNOWN` جدا از `DOWN` است: وقتی probe خودش خراب است (timeout داخلی، خطای اجرا)، موجودیت down اعلام نمی‌شود؛ probe quarantine می‌شود.
- `[INFERRED]` داشبورد باید هر پنج وضعیت را با رنگ و متن فارسی/انگلیسی نشان دهد، نه فقط سبز/قرمز.

### ۶.۱ کدهای دلیل (Reason Codes) — نمونه الزامی

```text
PROBE_TIMEOUT, PROBE_ERROR, LINK_DOWN, NO_ADDRESS, GATEWAY_UNREACHABLE,
TRACK_PING_FAIL, DNS_FAIL, CANARY_FAIL, MODEM_ABSENT, SIM_ERROR,
NOT_REGISTERED, BEARER_DOWN, SERVICE_HANG, SERVICE_CRASH_LOOP,
THERMAL_HIGH, STORAGE_LOW, CLOCK_SKEW, MANUAL_PAUSE, DRY_RUN
```

---

## ۷. نردبان بازیابی (Recovery Ladder)

### ۷.۱ سرویس نرم‌افزاری

1. `[DEFAULT]` صبر و probe مجدد (بدون اکشن) — حداکثر ۲ بار.
2. reload کانفیگ (اگر سرویس پشتیبانی می‌کند).
3. restart همان سرویس — حداکثر ۳ بار در ۱۰ دقیقه با backoff+jitter.
4. restart سرویس‌های وابسته به ترتیب معکوس وابستگی.
5. `QUARANTINED` + هشدار کاربر. ریبوت سیستم برای یک سرویس ممنوع، مگر سرویس حیاتیِ تعریف‌شده.

- `[CONFIRMED]` procd با `respawn <threshold> <timeout> <retry>` حلقه کرش را محدود می‌کند و پس از سقف، سرویس را crash-loop اعلام می‌کند. منبع: بخش ۱۸، موردهای ۱ و ۲.
- `[RULE]` اگر supervisor خودش respawn می‌کند، health daemon نباید هم‌زمان همان سرویس را restart کند؛ مالکیت restart هر سرویس فقط یک جا باشد.

### ۷.۲ اینترفیس WAN

1. probe مجدد + بررسی link/address.
2. renew آدرس (DHCP) یا re-apply کانفیگ اینترفیس.
3. down/up اینترفیس — حداکثر ۳ بار در ۱۵ دقیقه.
4. خروج از rotation و failover به uplink سالم (اگر هست).
5. `QUARANTINED` موقت با cooldown؛ probe کم‌فرکانس ادامه یابد تا برگشت خودکار ممکن شود.

### ۷.۳ مودم سلولی

1. probe مجدد کانال کنترل و registration.
2. reconnect bearer / data session.
3. restart سرویس مدیریت مودم (اگر وجود دارد).
4. reset نرم مودم (`Reset` معادل) — `[LAB_ONLY]` تا شاهد D5H/X28.
5. power-cycle یا reset سخت — `[UNKNOWN]`؛ فقط با فلگ صریح و شاهد سخت‌افزاری.
6. `QUARANTINED` + هشدار؛ هرگز factory reset خودکار.

- `[DEFAULT]` سقف کل نردبان مودم: ۳ دور کامل در ساعت؛ بعد از آن cooldown حداقل ۳۰ دقیقه.
- `[RULE]` در هر پله، قبل از پله بعد، زمان کافی برای ثبت مجدد روی شبکه داده شود (`[DEFAULT]` ۶۰ تا ۱۲۰ ثانیه، قابل تنظیم)؛ قضاوت زودهنگام ممنوع.

### ۷.۴ کل سیستم و ریبوت

- `[RULE]` ریبوت خودکار فقط وقتی مجاز است که: (الف) سرویس حیاتی پس از نردبان کامل هنوز down است، یا (ب) watchdog سخت‌افزاری شلیک کرده، یا (ج) کاربر صریحاً فعال کرده است.
- `[DEFAULT]` بودجه ریبوت: حداکثر ۳ ریبوت خودکار در ۶ ساعت؛ بعد از آن `QUARANTINED` و انتظار برای کاربر.
- `[RULE]` شمارنده ریبوت باید روی حافظه پایدار (با نوشتن کم‌تعداد و امن) بماند تا reboot loop بعد از هر بوت از صفر شروع نشود.
- `[RULE]` اگر بوت قبلی به وضعیت `HEALTHY` نرسیده، بودجه ریبوت سریع‌تر مصرف شود (boot-failure counter).
- `[INFERRED]` حالت امن (safe mode): پس از اتمام بودجه ریبوت، سیستم با حداقل سرویس‌ها و داشبورد محلی بالا بیاید تا کاربر بتواند عیب‌یابی کند.

---

## ۸. Watchdog سخت‌افزاری

- `[CONFIRMED]` در لینوکس، بازکردن `/dev/watchdog` تایمر را شروع می‌کند؛ نوشتن یا `WDIOC_KEEPALIVE` آن را تغذیه می‌کند؛ `WDIOC_SETTIMEOUT` تایم‌اوت را تنظیم می‌کند و درایور ممکن است مقدار واقعی را گرد کند، پس باید با `WDIOC_GETTIMEOUT` خوانده شود. منبع: بخش ۱۸، موردهای ۵ و ۶.
- `[CONFIRMED]` بستن امن نیازمند magic close (نوشتن `'V'`) است و با `CONFIG_WATCHDOG_NOWAYOUT=y` پس از شروع نمی‌توان آن را غیرفعال کرد. منبع: بخش ۱۸، موردهای ۵ و ۶.
- `[CONFIRMED]` watchdog سخت‌افزاری مستقل از CPU است و hang کرنل را هم پوشش می‌دهد؛ `softdog` فقط برای تست روی میزبان توسعه مناسب است. منبع: بخش ۱۸، مورد ۵.
- `[UNKNOWN]` وجود `/dev/watchdog*`، تایم‌اوت مجاز، NOWAYOUT و علت آخرین ریبوت (`WDIOC_GETBOOTSTATUS`) روی D5H و X28.
- `[RULE]` فقط یک پروسه مالک تغذیه watchdog سخت‌افزاری باشد (init یا health daemon، نه هر دو).
- `[RULE]` تغذیه فقط وقتی انجام شود که حلقه اصلی health daemon پیشرفت کرده و زیرسیستم‌های حیاتی در بازه مجازند؛ تغذیه از timer/interrupt جدا ممنوع.
- `[DEFAULT]` بازه تغذیه حداکثر نصف تایم‌اوت واقعی خوانده‌شده از درایور باشد.
- `[LAB_ONLY]` تست شلیک watchdog فقط روی QEMU/softdog یا دستگاه آزمایشگاهی با دسترسی فیزیکی و برنامه بازیابی انجام شود.
- `[RULE]` قبل از فعال‌سازی روی هر مدل، این شواهد ثبت شود: مسیر device، تایم‌اوت واقعی، رفتار magic close/NOWAYOUT، علت ریبوت قابل خواندن هست یا نه، و زمان بوت تا تغذیه اول.

---

## ۹. زمان‌بندی، Backoff و Circuit Breaker — مقادیر شروع

| پارامتر | `[DEFAULT]` آزمایشگاه | توضیح |
|---|---|---|
| `probe.interval.fast` | 3–5s | link و track ping |
| `probe.interval.slow` | 15–60s | DNS/canary/thermal/storage |
| `fail_threshold` | 3 | شکست پیاپی برای DOWN |
| `success_threshold` | 5 | موفقیت پیاپی برای برگشت WAN |
| `backoff.base` | 5s | شروع تأخیر اکشن |
| `backoff.cap` | 300s | سقف یک تأخیر |
| `backoff.jitter` | full | `random(0, min(cap, base*2^n))` |
| `breaker.failures` | 5 در ۱۰ دقیقه | بازشدن مدار برای یک وابستگی |
| `breaker.cooldown` | 5–30 دقیقه | سپس half-open با یک probe |
| `min_dwell.healthy` | 30s | حداقل ماندن در HEALTHY |
| `min_dwell.down` | 15s | حداقل ماندن در DOWN پیش از برگشت |
| `reboot.budget` | 3 در ۶ ساعت | سقف ریبوت خودکار |

- `[CONFIRMED]` در circuit breaker سه وضعیت closed/open/half-open وجود دارد و در half-open فقط یک probe آزمایشی عبور می‌کند؛ شکست آن مدار را فوراً دوباره باز می‌کند. منبع: بخش ۱۸، موردهای ۱۲ و ۱۳.
- `[RULE]` همه این اعداد کانفیگ‌پذیر باشند و تغییرشان بدون ریبوت اعمال شود (reload امن).
- `[RULE]` کانفیگ نامعتبر (بازه صفر، آستانه منفی، cap کمتر از base) رد شود و کانفیگ قبلی سالم بماند.

---

## ۱۰. کانفیگ پیشنهادی (اسکیما)

```yaml
# [LAB_ONLY] نمونه اسکیما — نام فایل نهایی با معماری کلی پروژه هماهنگ شود
watchdog:
  enabled: true
  dry_run: true            # تا شاهد سخت‌افزاری، پیش‌فرض آزمایشگاه
  adapter: none            # procd | systemd | none
  hardware:
    enabled: false         # [UNKNOWN] روی D5H/X28
    device: null           # مثال: /dev/watchdog0 — فقط پس از شاهد
    feed_ratio: 0.5        # تغذیه حداکثر هر نصف تایم‌اوت واقعی
  reboot_budget:
    max: 3
    window_sec: 21600
  entities:
    - id: wan1
      kind: wan
      probes: [link, addr, track_ping, dns]
      track_targets: ["1.1.1.1", "8.8.8.8"]  # نمونه؛ قابل تنظیم کاربر
      reliability: 1
      interval_sec: 5
      timeout_sec: 2
      fail_threshold: 3
      success_threshold: 5
    - id: modem0
      kind: modem
      device_model: unknown  # d5h | x28 | unknown
      allow_reset: false     # تا شاهد، false
      allow_power_cycle: false
      ladder_max_rounds_per_hour: 3
  backoff:
    base_sec: 5
    cap_sec: 300
    jitter: full
  circuit_breaker:
    failures: 5
    window_sec: 600
    cooldown_sec: 900
```

- `[RULE]` اسکیما نسخه‌دار باشد (`schema_version`) و migration کانفیگ قدیمی تست شود.
- `[RULE]` هیچ راز (رمز، PIN، توکن) در کانفیگ watchdog یا لاگ آن نباشد.

---

## ۱۱. API و داشبورد

### ۱۱.۱ خروجی وضعیت (پیشنهاد)

```json
{
  "schema_version": 1,
  "generated_at_monotonic_sec": 123456,
  "overall": "degraded",
  "dry_run": true,
  "entities": [
    {
      "id": "wan1",
      "kind": "wan",
      "state": "down",
      "since_sec_ago": 42,
      "reason_code": "TRACK_PING_FAIL",
      "fail_streak": 3,
      "success_streak": 0,
      "last_action": "iface_restart",
      "last_action_result": "failed",
      "next_retry_in_sec": 87,
      "quarantined": false
    }
  ],
  "reboot_budget": {"used": 0, "max": 3, "window_sec": 21600}
}
```

- `[RULE]` API وضعیت فقط خواندنی برای کاربر عادی؛ اکشن‌های دستی (restart/pause/reset) نیازمند احراز هویت و ثبت audit هستند.
- `[INFERRED]` داشبورد فارسی/انگلیسی برای هر موجودیت نشان دهد: وضعیت، دلیل به زبان ساده، از کی، آخرین اکشن خودکار، تلاش بعدی کی است، و دکمه pause بازیابی.
- `[RULE]` متن کاربر نباید ادعای قطعی غلط داشته باشد؛ مثلاً «اینترنت این مسیر پاسخ نمی‌دهد» به‌جای «اپراتور قطع است»، مگر شاهد قطعی.
- `[RULE]` رخدادهای مهم (DOWN، بازیابی موفق، quarantine، ریبوت خودکار) در تاریخچه رخداد داشبورد بمانند.

### ۱۱.۲ فرمان‌های دستی مجاز (با audit)

| فرمان | اثر | محافظ |
|---|---|---|
| `health.pause(entity, minutes)` | توقف موقت بازیابی خودکار | سقف زمان + نمایش در داشبورد |
| `health.resume(entity)` | ادامه بازیابی | — |
| `health.probe_now(entity)` | اجرای فوری probe | rate limit |
| `health.restart(entity)` | اجرای یک پله نردبان به‌صورت دستی | lock + تأیید کاربر |
| `health.clear_quarantine(entity)` | خروج از quarantine | audit |

---

## ۱۲. لاگ، متریک و حریم خصوصی

- `[RULE]` لاگ ساخت‌یافته: `ts, entity, probe, result, reason_code, streak, action, action_result, duration_ms`.
- `[RULE]` لاگ چرخشی با سقف حجم؛ watchdog نباید فلش را پر کند یا عمر آن را با نوشتن مکرر کم کند.
- `[DEFAULT]` وضعیت لحظه‌ای در حافظه/tmp؛ فقط رخدادهای مهم و شمارنده ریبوت روی حافظه پایدار.
- `[RULE]` IP عمومی، شماره SIM/IMEI/IMSI، SSID و محتوای ترافیک در لاگ سلامت ثبت نشود؛ در صورت نیاز دیباگ، ماسک شود.
- `[INFERRED]` متریک‌های حداقلی: `health_state{entity}`, `probe_failures_total`, `recovery_actions_total{action,result}`, `reboots_total{cause}`, `flap_total{entity}`.
- `[RULE]` هر فعال‌سازی watchdog سخت‌افزاری یا ریبوت خودکار یک رخداد سطح بالا (alert) است، نه لاگ عادی.

---

## ۱۳. حالت‌های خرابی و رفتار مورد انتظار

| سناریو | رفتار مورد انتظار |
|---|---|
| کابل WAN کشیده شد | `link` فوری down؛ failover؛ بدون restart مودم |
| gateway هست، اینترنت نیست | track ping شکست؛ WAN down؛ DNS/canary دلیل را دقیق‌تر می‌کنند |
| فقط DNS خراب است | WAN degraded نه down؛ تعویض upstream |
| captive portal | canary شکست؛ پیام واضح؛ نه حلقه restart |
| مودم ثبت نمی‌شود | نردبان مودم با صبر کافی؛ سقف دور؛ quarantine |
| SIM غایب/خطای PIN | خطای دائمی؛ بدون retry؛ پیام کاربر |
| سرویس کرش می‌کند | supervisor respawn با سقف؛ crash-loop هشدار |
| سرویس hang می‌کند | liveness شکست؛ restart همان سرویس |
| داشبورد خراب، شبکه سالم | فقط داشبورد degraded؛ ترافیک دست‌نخورده |
| هر دو WAN down | وضعیت کلی down؛ probe ادامه؛ ریبوت فقط طبق بودجه و شرایط بخش ۷.۴ |
| لینک ناپایدار (flap) | hysteresis + dwell؛ کاهش وزن؛ هشدار flap |
| ساعت سیستم پرید | تصمیم‌ها با monotonic؛ بدون شلیک اشتباه |
| فلش پر شد | چرخش لاگ؛ توقف لاگ پرحجم؛ هشدار storage |
| برق رفت و برگشت | شمارنده بوت/ریبوت سالم؛ بدون حلقه |
| probe خودش خراب شد | وضعیت `UNKNOWN`؛ quarantine probe، نه موجودیت |

---

## ۱۴. تسک‌های کدنویس (Coder Tasks)

هر تسک: خروجی مشخص + تست همراهش. ترتیب، ترتیب پیشنهادی پیاده‌سازی است.

### فاز A — هسته بدون سخت‌افزار (`LAB_ONLY`)

- [ ] **WD-01** اسکیمای کانفیگ + اعتبارسنجی + رد کانفیگ نامعتبر با حفظ کانفیگ سالم قبلی.
- [ ] **WD-02** مدل داده probe result و reason codeها (بخش ۶.۱) + سریال‌سازی JSON نسخه‌دار.
- [ ] **WD-03** state machine هر موجودیت با hysteresis و `min_dwell`؛ ساعت monotonic قابل تزریق (fake clock) برای تست.
- [ ] **WD-04** backoff نمایی با full jitter + سقف تلاش + retry budget؛ منبع تصادف قابل تزریق برای تست قطعی.
- [ ] **WD-05** circuit breaker به‌ازای هر وابستگی (closed/open/half-open).
- [ ] **WD-06** موتور نردبان بازیابی: پله‌ها، سقف دور، cooldown، lock اکشن مخرب، حالت `dry_run`.
- [ ] **WD-07** probeهای ماک (mock) برای WAN/modem/service با سناریوهای قابل اسکریپت (موفق، شکست، flap، hang).
- [ ] **WD-08** لاگ ساخت‌یافته + چرخش + ماسک داده حساس.
- [ ] **WD-09** API وضعیت فقط‌خواندنی طبق بخش ۱۱.۱ + فرمان‌های دستی با audit و rate limit.
- [ ] **WD-10** بودجه ریبوت و boot-failure counter روی ذخیره‌سازی پایدار ماک؛ منطق safe mode.

### فاز B — یکپارچگی آزمایشگاهی (QEMU/Debian)

- [ ] **WD-11** probe واقعی link/address/track-ping با bind به اینترفیس مشخص؛ timeout سخت برای هر probe.
- [ ] **WD-12** probe DNS محلی/upstream و HTTP canary سبک با سقف حجم و بازه.
- [ ] **WD-13** آداپتور supervisor: `none` و در صورت امکان `systemd` (heartbeat فقط با پیشرفت واقعی) و `procd` (respawn)؛ مالکیت restart بدون تداخل.
- [ ] **WD-14** actuator restart سرویس و down/up اینترفیس در محیط آزمایشگاه، با تأیید نتیجه پس از اکشن.
- [ ] **WD-15** داشبورد: نمایش وضعیت/دلیل/آخرین اکشن/تلاش بعدی به فارسی و انگلیسی + pause/resume.
- [ ] **WD-16** متریک‌های بخش ۱۲ و تاریخچه رخداد.

### فاز C — شاهد سخت‌افزاری D5H و X28 (جداگانه برای هر مدل)

- [ ] **WD-17** ثبت شاهد watchdog سخت‌افزاری هر مدل طبق چک‌لیست بخش ۸؛ بدون شاهد، `hardware.enabled=false` می‌ماند.
- [ ] **WD-18** شناسایی کانال کنترل مودم هر مدل (AT/QMI/MBIM یا هیچ‌کدام) با شاهد؛ ثبت دستورهای امن و ناامن.
- [ ] **WD-19** actuator مودم (reconnect/reset) فقط پس از WD-18، ابتدا `dry_run`، سپس روی دستگاه آزمایشگاهی با دسترسی فیزیکی.
- [ ] **WD-20** کالیبراسیون آستانه‌ها (دما، سیگنال، زمان ثبت شبکه) روی هر مدل و ثبت در سند شواهد؛ مقادیر دو مدل قاطی نشوند.

### فاز D — سخت‌سازی

- [ ] **WD-21** تست soak آزمایشگاهی حداقل ۷۲ ساعت با تزریق خرابی دوره‌ای؛ گزارش flap و تعداد اکشن‌ها.
- [ ] **WD-22** بازبینی امنیتی: احراز هویت فرمان دستی، audit، نبود راز در لاگ/کانفیگ، rate limit.
- [ ] **WD-23** مستند کاربر فارسی/انگلیسی: معنای هر وضعیت و پیام، و نحوه pause/clear quarantine.

---

## ۱۵. تست‌ها (Tests)

### ۱۵.۱ واحد (Unit)

- [ ] **T-U01** گذارهای state machine: همه گذارهای بخش ۶ با fake clock.
- [ ] **T-U02** hysteresis: برگشت WAN با کمتر از `success_threshold` رخ نمی‌دهد.
- [ ] **T-U03** backoff: تأخیر همیشه در `[0, min(cap, base*2^n)]` و سقف تلاش رعایت می‌شود.
- [ ] **T-U04** circuit breaker: بازشدن پس از آستانه، half-open با یک probe، بازگشایی فوری با شکست.
- [ ] **T-U05** خطای دائمی (SIM/کانفیگ) retry نمی‌شود و مستقیم quarantine می‌شود.
- [ ] **T-U06** کانفیگ نامعتبر رد و کانفیگ سالم قبلی حفظ می‌شود.
- [ ] **T-U07** بودجه ریبوت: پس از سقف، ریبوت خودکار ممنوع و safe mode فعال می‌شود.
- [ ] **T-U08** پرش wall-clock هیچ گذار یا شلیکی ایجاد نمی‌کند.
- [ ] **T-U09** ماسک داده حساس در لاگ (IP/SIM/IMEI در خروجی نیست).

### ۱۵.۲ یکپارچگی با ماک (Integration / Mock)

- [ ] **T-I01** WAN down شبیه‌سازی‌شده → failover؛ برگشت پایدار → بازگشت بدون flap.
- [ ] **T-I02** flap سریع لینک → حداکثر تعداد گذار مجاز در بازه؛ هشدار flap ثبت می‌شود.
- [ ] **T-I03** سرویس hang (بدون پیشرفت) → liveness شکست و restart همان سرویس؛ بقیه دست‌نخورده.
- [ ] **T-I04** قطعی DNS فقط → degraded، نه down و نه restart WAN.
- [ ] **T-I05** مودم ماکِ ثبت‌نشده → نردبان کامل با صبر بین پله‌ها، سقف دور و quarantine.
- [ ] **T-I06** دو خرابی هم‌زمان → lock مانع اکشن مخرب هم‌زمان می‌شود.
- [ ] **T-I07** `dry_run=true` → تصمیم لاگ می‌شود، هیچ actuator اجرا نمی‌شود.
- [ ] **T-I08** pause کاربر → بازیابی خودکار متوقف، probe و گزارش ادامه دارد؛ انقضای pause خودکار.
- [ ] **T-I09** probe خراب → وضعیت `UNKNOWN` و quarantine probe، نه down موجودیت.
- [ ] **T-I10** کرش‌لوپ سرویس → سقف respawn و هشدار؛ بدون ریبوت کل سیستم.

### ۱۵.۳ آزمایشگاه QEMU/Debian (`LAB_ONLY`)

- [ ] **T-L01** قطع مسیر track ping یک اینترفیس → تشخیص down در بازه مورد انتظار (ثبت زمان واقعی).
- [ ] **T-L02** برگشت مسیر → برگشت فقط پس از `success_threshold` و dwell.
- [ ] **T-L03** کشتن/فریزکردن سرویس آزمایشی → بازیابی طبق نردبان و ثبت رخداد.
- [ ] **T-L04** softdog: توقف تغذیه → ریبوت آزمایشگاهی؛ تغذیه سالم → بدون ریبوت در soak کوتاه.
- [ ] **T-L05** پرشدن فضای لاگ شبیه‌سازی‌شده → چرخش و ادامه کار health daemon.

### ۱۵.۴ سخت‌افزار D5H و X28 (فقط با شاهد و دسترسی فیزیکی)

- [ ] **T-H01** برای هر مدل جدا: وجود/نبود `/dev/watchdog*`، تایم‌اوت واقعی، magic close/NOWAYOUT، علت ریبوت.
- [ ] **T-H02** برای هر مدل جدا: کانال کنترل مودم و پاسخ به probe فقط‌خواندنی (بدون reset).
- [ ] **T-H03** برای هر مدل جدا: زمان ثبت شبکه پس از reconnect/reset نرم؛ ثبت عدد واقعی، نه حدس.
- [ ] **T-H04** قطع آنتن/سیم‌کارت در شرایط کنترل‌شده → پیام درست کاربر و نبود حلقه restart.
- [ ] **T-H05** soak روی دستگاه آزمایشگاهی هر مدل با گزارش اکشن‌ها؛ معیار قبولی پیش از تست نوشته شود.

- `[RULE]` هیچ تست سخت‌افزاری بدون برنامه بازیابی فیزیکی (دسترسی به دستگاه، راه برگشت کانفیگ) اجرا نشود.
- `[RULE]` نتیجه هر تست سخت‌افزاری با مدل دقیق (D5H یا X28)، نسخه نرم‌افزار و تاریخ ثبت شود؛ نتیجه یک مدل به دیگری تعمیم داده نشود.

---

## ۱۶. معیار پذیرش (Acceptance Criteria)

1. `[LAB_ONLY]` همه تست‌های T-U و T-I سبز هستند و در CI اجرا می‌شوند.
2. `[LAB_ONLY]` در سناریوی flap ماک، تعداد گذار وضعیت در ۱۰ دقیقه از سقف تعریف‌شده بیشتر نمی‌شود.
3. `[LAB_ONLY]` هیچ سناریوی ماک به ریبوت خودکار بیش از بودجه یا factory reset منجر نمی‌شود.
4. داشبورد برای هر وضعیت و reason code متن فارسی و انگلیسی دارد.
5. `dry_run` پیش‌فرض آزمایشگاه است و فعال‌سازی اکشن واقعی نیازمند فلگ صریح است.
6. برای D5H و X28، تا تکمیل WD-17 تا WD-20، اکشن‌های سخت‌افزاری غیرفعال می‌مانند.
7. لاگ نمونه بررسی شده و داده حساس در آن نیست.

## ۱۷. ریسک‌ها و پرسش‌های باز

| # | مورد | وضعیت |
|---|---|---|
| R1 | watchdog سخت‌افزاری روی D5H/X28 وجود دارد؟ تایم‌اوت و NOWAYOUT چیست؟ | `[UNKNOWN]` |
| R2 | کانال کنترل مودم هر مدل چیست و reset امن کدام است؟ | `[UNKNOWN]` |
| R3 | init واقعی هر مدل چیست و respawn چگونه کار می‌کند؟ | `[UNKNOWN]` |
| R4 | نوشتن شمارنده ریبوت روی فلش، عمر/امنیت آن را تهدید نمی‌کند؟ | `[INFERRED]` نیازمند طراحی ذخیره‌سازی |
| R5 | probeهای ping/DNS در شبکه واقعی کاربر (فیلترینگ/captive) false positive نمی‌دهند؟ | `[INFERRED]` نیازمند تست میدانی آزمایشگاهی |
| R6 | آستانه دما/سیگنال هر مدل چیست؟ | `[UNKNOWN]` |
| R7 | زمان واقعی ثبت مجدد مودم روی شبکه هر مدل چقدر است؟ | `[UNKNOWN]` |
| R8 | تعارض مالکیت restart بین supervisor و health daemon | `[RULE]` با WD-13 حل شود |

---

## ۱۸. منابع (URLs)

منابع وب استفاده‌شده برای مفاهیم عمومی؛ هیچ‌کدام شاهد رفتار D5H/X28 نیستند.

1. procd — init و supervision در OpenWrt: https://lxr.openwrt.org/source/procd/README.md
2. مستند procd و watchdog در بوت: https://git.openwrt.org/web/tree/?&path=docs/procd.txt
3. systemd watchdog و `WatchdogSec`: https://oneuptime.com/blog/post/2026-03-02-how-to-configure-systemd-watchdog-for-service-health-checks-on-ubuntu/view
4. heartbeat باید پیشرفت واقعی را ثابت کند: https://prodcraft.dev/systemd-watchdog-detect-recover-stuck-linux-services/
5. watchdog سخت‌افزاری لینوکس و `/dev/watchdog`: https://dangvitin.github.io/linuxlearn/part6-drivers/ch51A-watchdog.html
6. الگوی تغذیه watchdog و magic close: https://lowlevellabs.in/articles/watchdog-timers-embedded-linux.html
7. mwan3 و ردیابی ping برای failover: https://www.hawxtech.net/configure-dual-wan-failover-on-openwrt-for-uninterrupted-internet.html
8. تنظیمات track/reliability/down/up در mwan3: https://itnotes.dev/configuring-multi-wan-load-balancing-and-failover-with-openwrt-and-mwan3/
9. multi-WAN و health tracking: https://www.bigiron.cc/guides/dual-wan-failover-on-pfsense-opnsense-and-linux
10. نردبان بازیابی مودم سلولی با چک پس از هر پله: https://chiefgyk3d.com/posts/closing-the-lid-killed-my-cellular-modem/
11. backoff نمایی، jitter و circuit breaker: https://modernaiguide.dev/docs/patterns/pattern-reliability
12. full jitter و retry budget: https://bitbootcamp.com/view?doc=..%2Fpatterns%2Fpattern-07-exponential-backoff-jitter.md
13. circuit breaker سه‌وضعیتی: https://www.ediverse.io/en/patterns/retry-backoff/
14. تفاوت liveness/readiness/startup probe: https://devopsdrops.uk/encyclopedia/kubernetes-liveness-readiness-startup-probes
15. ModemManager — `Reset` در برابر `FactoryReset`: https://www.freedesktop.org/software/ModemManager/doc/latest/ModemManager/gdbus-org.freedesktop.ModemManager1.Modem.html
16. بازیابی مودم و reset به‌عنوان آخرین پله: https://chiefgyk3d.com/journal/the-modem-finally-survived-sleep/

---

## ۱۹. جمع‌بندی یک‌صفحه‌ای برای کدنویس

- اول هسته ماک‌محور را بساز: state machine + hysteresis + backoff/jitter + circuit breaker + نردبان در `dry_run`.
- liveness را از readiness و dependency جدا نگه دار؛ قطعی اینترنت نباید سرویس سالم را restart کند.
- هر اکشن سقف تلاش، cooldown، lock و لاگ دلیل دارد؛ ریبوت بودجه‌دار و آخرین راه است.
- روی D5H و X28 هیچ فرض سخت‌افزاری نکن؛ شاهد هر مدل جدا ثبت شود و تا آن زمان اکشن سخت‌افزاری خاموش بماند.
- خروجی قابل مشاهده کاربر مهم است: وضعیت، دلیل ساده فارسی/انگلیسی، آخرین اکشن، تلاش بعدی.
