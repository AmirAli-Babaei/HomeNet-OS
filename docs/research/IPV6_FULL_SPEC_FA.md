# HomeNet OS — اسپک کامل IPv6 (فارسی)

> **وضعیت:** `LAB_ONLY` — فقط آزمایشگاه
> **دامنه سخت‌افزاری:** فقط GreenPacket D5H-EA62 (`D5H`) و ZLT X28 (`X28`)
> **خارج از دامنه:** هر مودم، روتر یا برد دیگر؛ محصولات دیگر فقط مرجع پژوهشی‌اند، نه هدف پیاده‌سازی.
> **ادعای ممنوع:** این سند هیچ فریمور، درایور سلولار، یا رفتار واقعی WAN روی D5H/X28 را تأییدشده اعلام نمی‌کند.
> **موضوع:** Prefix Delegation (PD)، Relay/NDP Proxy، NAT6/NAT66، NPTv6، فایروال IPv6، جلوگیری از نشت (Leak)
> **مخاطب:** کدنویس‌های HomeNet OS، بازبین‌ها، و تست‌کننده‌های آزمایشگاه

---

## ۰) برچسب‌های شواهد — در کل سند

| برچسب | معنی |
|---|---|
| `[منبع]` | گزاره مستقیماً از منبع وبِ جست‌وجوشده در همین تحقیق آمده؛ URL در بخش منابع است. |
| `[استنتاج]` | نتیجه‌گیری طراحی HomeNet OS از ترکیب منابع؛ استاندارد نیست و باید در بازبینی تأیید شود. |
| `[نیازمند تست D5H/X28]` | روی سخت‌افزار واقعی هنوز ثابت نشده؛ تا تست، فرض ممنوع است. |
| `[LAB_ONLY]` | فقط در QEMU/Debian/netns یا میز آزمایش؛ مجوز انتشار/فلش نیست. |
| `[ممنوع]` | رفتار صریحاً ممنوع در این اسپک. |
| `[پیش‌فرض امن]` | اگر کاربر چیزی انتخاب نکرد، این رفتار اعمال می‌شود. |

قاعده: هرجا `[منبع]` نیست، آن گزاره را «واقعیت استاندارد» جا نزنید.
قاعده: URLها فقط همان‌هایی هستند که `browser.search` برگردانده؛ URL حدسی ممنوع است.

---

## ۱) مسئله اصلی: چرا IPv6 روی D5H/X28 با روتر خانگی ثابت فرق دارد؟

### ۱.۱ واقعیت سلولار

- `[منبع]` Prefix Delegation روی شبکه‌های سلولار (LTE/5G) عموماً پشتیبانی نمی‌شود؛ PD بیشتر روی ثابتِ ISP خانگی است.
- `[استنتاج]` پس طراحی HomeNet OS نباید PD را مسیر اصلی فرض کند؛ PD فقط یکی از چهار حالت است.
- `[نیازمند تست D5H/X28]` اپراتورهای ایران روی سیم‌کارت‌های تست، روی هر APN، چه می‌دهند: فقط یک `/64` با SLAAC؟ یک `/128`؟ PD واقعی؟ IPv4-only؟ CGNAT + IPv6؟ — هنوز نامعلوم.
- `[نیازمند تست D5H/X28]` رابط سلولار در D5H/X28 چه مدلی است: `rmnet`/`wwan` با QMI/MBIM، یا رابط Ethernet داخلی از مودم به SoC، یا PPP؟ نام اینترفیس در این سند عمداً ثابت فرض نمی‌شود؛ در کد باید از لایه انتزاع WAN بیاید.
- `[استنتاج]` تا پاسخ تست بالا نیاید، حالت پیش‌فرض امن برای LAN باید «بدون GUA عمومیِ قابل نشت» باشد (بخش ۳).

### ۱.۲ چهار حالت مجاز IPv6 برای هر WAN

| حالت | نام داخلی | کی استفاده شود | LAN چه می‌گیرد؟ |
|---|---|---|---|
| A | `pd` | WAN واقعاً DHCPv6-PD داد و prefix قابل subnet شدن است | GUA از PD، هر LAN یک `/64` |
| B | `relay` | WAN فقط یک `/64` مشترک داد، PD نیست، کاربر صریحاً relay خواست | همان `/64` بالادستی با RA/NDP proxy |
| C | `ula-nat6` | WAN فقط یک آدرس GUA دارد یا PD/relay ناممکن/ناامن است | ULA پایدار + NAT6 یا NPTv6 به سمت WAN |
| D | `off` | IPv6 خاموش، یا VPN-only، یا تست نشت | هیچ GUA/ULA قابل مسیریابی به اینترنت؛ فقط link-local |

- `[پیش‌فرض امن]` حالت پیش‌فرض هر WAN تازه: `off` تا تشخیص خودکار + تأیید سیاست کاربر.
- `[ممنوع]` فعال‌کردن هم‌زمان `relay` و `ula-nat6` روی یک LAN بدون سیاست صریح؛ منبع آدرس مبهم می‌شود.
- `[ممنوع]` تبلیغ GUA روی LAN وقتی مسیر برگشت/فایروال آن آماده نیست (نشت + blackhole).
- `[استنتاج]` در multi-WAN، هر WAN حالت خودش را دارد؛ LAN می‌تواند هم‌زمان چند prefix داشته باشد فقط در حالت A چندگانه یا ترکیب کنترل‌شده A+C، نه B+B.

### ۱.۳ اصل‌های غیرقابل مذاکره

1. **Fail-closed:** قطع WAN/VPN/PD یعنی قطع IPv6 خروجی، نه fallback خاموش به WAN دیگرِ بدون سیاست.
2. **بدون نشت ULA:** آدرس `fc00::/7` هرگز با همان صورت از WAN بیرون نمی‌رود.
3. **بدون نشت GUA قدیمی:** prefix منقضی/پس‌گرفته‌شده باید deprecated و بعد حذف شود؛ RA با lifetime صفر.
4. **فایروال قبل از RA:** اول ruleها، بعد تبلیغ prefix. ترتیب برعکس ممنوع.
5. **ICMPv6 حیاتی است:** بستن کور ICMPv6 یعنی شکست ND/PMTUD؛ فقط گزینشی فیلتر شود.
6. **هیچ NATی پیش‌فرض نیست:** NAT6/NPTv6 فقط با دلیل ثبت‌شده (نبود PD) و برچسب در UI.
7. **قابل مشاهده بودن:** هر تغییر حالت/prefix/route در لاگ ساخت‌یافته + داشبورد دیده شود.
8. **بازگشت‌پذیری:** هر حالت با یک دستور/دکمه به `off` برگردد و ruleهایش پاک شود.

---

## ۲) مفاهیم و استانداردهای پایه

### ۲.۱ آدرس‌دهی

- `[منبع]` IPv6 در RFC 8200 تعریف شده؛ آدرس ۱۲۸ بیتی، هدر ثابت ۴۰ بایتی، بدون checksum هدر، و فقط مبدأ fragment می‌کند.
- `[منبع]` link-local یعنی `fe80::/10`، multicast یعنی `ff00::/8`، loopback یعنی `::1`، و GUA معمولاً از `2000::/3` است.
- `[منبع]` ULA در `fc00::/7` است (در عمل `fd00::/8`)، برای ارتباط محلی داخل سایت، و نباید روی اینترنت عمومی مسیریابی شود.
- `[منبع]` مرز `/64` برای SLAAC حیاتی است: host از prefix ‏`/64` + شناسه ۶۴ بیتی آدرس می‌سازد.
- `[استنتاج]` هر LAN/VLAN/مهمان/IoT در HomeNet OS دقیقاً یک `/64` می‌گیرد؛ subnet کوچک‌تر از `/64` برای LAN ممنوع (SLAAC می‌شکند)، بزرگ‌تر هم ممنوع (هدررفت و ابهام relay).
- `[استنتاج]` آدرس خود روتر روی هر LAN: `::1` از همان `/64` (مثلاً ULA ‏`fdxx:…:1::1`)؛ قابل پیش‌بینی برای DNS/مدیریت، ولی در UI قابل تغییر.

### ۲.۲ SLAAC، RA، ND، DAD

- `[منبع]` SLAAC (RFC 4862): روتر با Router Advertisement (RA) prefix ‏`/64` را تبلیغ می‌کند و host خودش آدرس می‌سازد و با Duplicate Address Detection (DAD) یکتایی را چک می‌کند.
- `[منبع]` Neighbor Discovery (RFC 4861) روی ICMPv6 کار می‌کند و جای ARP را می‌گیرد؛ RA/RS/NS/NA اجزای آن‌اند.
- `[منبع]` DHCPv6 آدرس gateway نمی‌دهد؛ default route از RA روی لینک WAN می‌آید، و آدرس WAN می‌تواند SLAAC یا DHCPv6 IA_NA باشد.
- `[منبع]` Privacy Extensions (RFC 4941، بعداً RFC 8981) آدرس موقت تصادفی برای خروجی می‌سازد تا IID ثابتِ برگرفته از MAC قابل ردیابی نباشد.
- `[استنتاج]` داشبورد نباید IID/MAC را به‌عنوان «هویت دستگاه» قطعی نشان دهد؛ آدرس موقت عوض می‌شود.
- `[استنتاج]` برای دستگاه‌های ثابت (سرور خانگی، دوربین) رزرو DHCPv6 یا آدرس ثابت ULA پیشنهاد شود، نه تکیه بر GUA موقت.

### ۲.۳ انتخاب آدرس مبدأ (Source Address Selection)

- `[منبع]` RFC 6724 الگوریتم انتخاب آدرس مبدأ/مقصد پیش‌فرض را تعریف می‌کند و جدول سیاست آن ULA ‏(`fc00::/7`، precedence=3) را پایین‌تر از IPv4 (35) و GUA می‌گذارد.
- `[استنتاج]` پیامد عملی: اگر LAN هم ULA دارد هم IPv4، بسیاری از hostها برای نام‌های داخلی IPv4 را ترجیح می‌دهند؛ این «خرابی IPv6» نیست، رفتار RFC 6724 است و باید در UI/مستند کاربر توضیح داده شود.
- `[استنتاج]` در multi-WAN با دو GUA، host ممکن است آدرس WAN-الف را برای خروجی از WAN-ب انتخاب کند و اپراتور ب آن را به‌عنوان spoof دور بیندازد (ingress filtering). راه‌حل در بخش ۷ (source-based routing) است، نه خاموش‌کردن فیلتر.
- `[ممنوع]` دستکاری جدول سیاست hostها از راه RA نامعتبر؛ HomeNet OS فقط روی روتر سیاست می‌گذارد.

### ۲.۴ الزامات روتر لبه (CE Router)

- `[منبع]` RFC 7084 الزامات پایه روتر لبه IPv6 است: رفتار host روی WAN، درخواست PD، تبلیغ روی LAN، و امنیت.
- `[منبع]` همان RFC می‌گوید روتر نباید ترافیک LAN↔WAN را forward کند تا آدرس‌دهی و prefix کامل نشده، و پشتیبانی از توصیه‌های فایروال RFC 6092 را SHOULD می‌داند.
- `[منبع]` odhcpd در OpenWrt تلاش می‌کند الزامات روتر خانگی IPv6 را دنبال کند و سرور/relay برای DHCPv6/RA/NDP می‌دهد.
- `[استنتاج]` HomeNet OS این‌ها را چک‌لیست انطباق می‌گیرد، ولی ادعای «سازگار با RFC 7084» تا تست انطباق ممنوع است.

---

## ۳) ماشین حالت IPv6 هر WAN

### ۳.۱ حالت‌ها و گذارها

```text
                 ┌─────────────┐
   boot/unknown─▶│  detecting  │
                 └──────┬──────┘
        ┌───────────────┼────────────────┬───────────────┐
        ▼               ▼                ▼               ▼
   ┌─────────┐    ┌──────────┐    ┌────────────┐   ┌────────┐
   │   pd    │    │  relay   │    │  ula-nat6  │   │  off   │
   └────┬────┘    └────┬─────┘    └─────┬──────┘   └────────┘
        └───────────────┴──── خطا/قطع ───┴──▶ degraded ──▶ off (fail-closed)
```

- `detecting`: فقط گوش‌دادن به RA بالادستی و یک دور DHCPv6 Solicit برای IA_NA+IA_PD؛ هیچ RA روی LAN نیست.
- `pd`: PD معتبر + route برگشت فرضی + فایروال آماده ⇒ تبلیغ GUA روی LAN.
- `relay`: فقط با opt-in کاربر و هشدار «آدرس عمومی روی همه دستگاه‌ها».
- `ula-nat6`: ULA همیشه روی LAN هست؛ NAT6/NPTv6 فقط وقتی WAN GUA و default route دارد.
- `degraded`: prefix در حال انقضا، WAN ناپایدار، یا VPN قطع؛ تبلیغ جدید ممنوع، خروجی جدید fail-closed.
- `off`: RA با lifetime صفر، حذف routeها، حذف ruleهای NAT/relay، نگه‌داشتن فقط link-local.

### ۳.۲ تایمرها و هیسترزیس `[استنتاج]`

| پارامتر | مقدار آزمایشگاهی | دلیل |
|---|---|---|
| مهلت تشخیص اولیه | ۳۰ ثانیه | RA سلولار ممکن است کند باشد |
| حداقل ماندن در یک حالت | ۶۰ ثانیه | جلوگیری از flap بین pd/relay |
| هشدار پیش از انقضای PD | در T1 (Renew) | فرصت تمدید بدون قطعی |
| deprecated کردن prefix قدیمی | بلافاصله پس از PD جدید | hostها آدرس جدید بسازند |
| حذف کامل prefix قدیمی | پایان valid lifetime یا سقف ۲ ساعت | جلسه‌های قدیمی ناگهان نمیرند، ولی نشت هم نماند |
| backoff تلاش مجدد DHCPv6 | نمایی، سقف ۵ دقیقه | باتری/دیتا و بار اپراتور |

- `[نیازمند تست D5H/X28]` این اعداد روی سلولار واقعی باید اندازه‌گیری شوند؛ مقادیر بالا فقط نقطه شروع LAB هستند.

### ۳.۳ رکورد وضعیت (State Record) — قرارداد داده

هر WAN یک رکورد JSON-مانند در حافظه/دیسک دارد؛ داشبورد و تست‌ها فقط از همین می‌خوانند:

```json
{
  "wan_id": "wan-cell-1",
  "device_model": "D5H|X28|lab",
  "mode": "detecting|pd|relay|ula-nat6|degraded|off",
  "wan_gua": "2001:db8::2/64|null",
  "delegated_prefix": "2001:db8:1200::/56|null",
  "ula_prefix": "fd42:…::/48",
  "default_route_via": "fe80::1|null",
  "pd_preferred_lifetime_s": 0,
  "pd_valid_lifetime_s": 0,
  "dns6": ["…"],
  "last_change_reason": "pd_reply|ra_timeout|vpn_down|user_off|…",
  "leak_guard": "armed|tripped|disabled_by_user"
}
```

- `[ممنوع]` ذخیره DUID/IMEI/IMSI در لاگ عمومی یا داشبورد بدون ماسک.
- `[استنتاج]` `2001:db8::/32` در همه مثال‌ها documentation prefix است و هرگز نباید روی WAN واقعی دیده شود؛ تست باید آن را در خروجی واقعی رد کند.

---

## ۴) حالت A — DHCPv6 Prefix Delegation (PD)

### ۴.۱ پروتکل

- `[منبع]` PD در RFC 3633 معرفی و در RFC 8415 (§6.3) ادغام شد؛ روتر درخواست‌کننده (Requesting Router) از روتر واگذارنده (Delegating Router) یک prefix کامل می‌گیرد، نه یک آدرس تنها.
- `[منبع]` پیام‌ها: Solicit ← Advertise ← Request ← Reply (و variant دومرحله‌ای Rapid Commit)؛ بعد Renew/Rebind/Release برای نگهداری lease.
- `[منبع]` گزینه حامل prefix یعنی `IA_PD` با یک یا چند `IAPREFIX` شامل prefix، طول، و preferred/valid lifetime؛ تایمرهای T1/T2 زمان Renew/Rebind را می‌گویند.
- `[منبع]` کلاینت DHCPv6 روی UDP/546 و سرور/relay روی UDP/547 است و Solicit به multicast ‏`ff02::1:2` می‌رود.
- `[منبع]` اندازه‌های رایج PD: ‏`/48`، ‏`/56`، ‏`/60` و حتی فقط `/64`؛ hint طول از طرف کلاینت فقط پیشنهاد است و سرور می‌تواند نادیده بگیرد.
- `[منبع]` گرفتن prefix به‌تنهایی چیزی را پیکربندی نمی‌کند: روتر باید آن را به `/64`ها بشکند، روی هر LAN بگذارد، و با RA (SLAAC) یا DHCPv6 به hostها بدهد؛ و بالادست باید route برگشت به سمت روتر داشته باشد.

### ۴.۲ الزامات پیاده‌سازی HomeNet OS

1. `[استنتاج]` روی هر WAN سلولار دقیقاً یک کلاینت DHCPv6 با DUID پایدار (ثابت بین rebootها، ذخیره در حافظه پایدار، نه برگرفته از IMEI).
2. درخواست هم‌زمان `IA_NA` (آدرس خود WAN، اگر اپراتور بدهد) و `IA_PD` با hint ‏`/56`؛ پذیرش هر اندازه از `/48` تا `/64`.
3. اگر PD ‏`/64` آمد: فقط یک LAN اصلی GUA می‌گیرد؛ LANهای دیگر ULA می‌مانند و UI صریح می‌گوید چرا.
4. اگر PD ‏`/60` آمد: حداکثر ۱۶ تا `/64`؛ تخصیص قطعی و مستند: `0=LAN اصلی، 1=مهمان، 2=IoT، 3=مدیریت، بقیه رزرو`.
5. اگر PD ‏`/56` یا `/48` آمد: همان نقشه تخصیص، با subnet-id ثابت؛ جابه‌جایی نقشه بین rebootها ممنوع.
6. lifetime تبلیغ‌شده روی LAN هرگز از lifetime باقی‌مانده PD بیشتر نباشد.
7. در Renew ناموفق و رسیدن به T2: Rebind؛ در پایان valid lifetime: RA با lifetime صفر + حذف route + ورود به `degraded`.
8. تغییر prefix (renumbering): اول prefix جدید تبلیغ، قبلی deprecated، بعد حذف؛ هرگز هر دو با preferred lifetime کامل برای مدت طولانی.
9. DNS از DHCPv6 (گزینه DNS_SERVERS) یا RDNSS در RA گرفته شود، ولی سیاست DNS بخش ۹ بر آن حاکم است؛ DNS اپراتور نباید سیاست VPN را دور بزند.
10. `[ممنوع]` درخواست PD روی LAN از hostها به بالادست relay شود، مگر حالت B با opt-in.

### ۴.۳ نمونه پیکربندی مرجع (OpenWrt/odhcp6c — فقط الگو)

```text
# [LAB_ONLY] الگوی مرجع، نه کانفیگ قطعی D5H/X28
config interface 'wan6'
    option proto 'dhcpv6'
    option reqaddress 'try'
    option reqprefix '56'
config interface 'lan'
    option ip6assign '64'
    option ip6hint '0'
```

- `[نیازمند تست D5H/X28]` آیا استک واقعی D5H/X28 اصلاً odhcp6c/odhcpd دارد یا کلاینت اختصاصی مودم؟ تا پاسخ، این نمونه فقط برای QEMU/Debian معتبر است.

### ۴.۴ خطاهای رایج PD و واکنش

| نشانه | علت محتمل | واکنش HomeNet OS |
|---|---|---|
| Solicit بی‌جواب | اپراتور PD نمی‌دهد (سلولار) | بعد از مهلت، پیشنهاد حالت C؛ نه تلاش ابدی |
| Advertise بدون IA_PD | فقط IA_NA مجاز است | ثبت در UI: «PD پشتیبانی نمی‌شود» |
| PD ‏`/64` تنها | سیاست اپراتور | یک LAN GUA + بقیه ULA |
| prefix هر بار عوض می‌شود | lease کوتاه/بدون رزرو | هشدار renumbering؛ تکیه بر ULA برای سرویس داخلی |
| GUA هست ولی برگشت نیست | route بالادستی غایب | تست reachability؛ در صورت شکست `degraded` |

---

## ۵) حالت B — Relay: RA + DHCPv6 + NDP Proxy

### ۵.۱ کی و چرا

- `[منبع]` odhcpd می‌تواند RA، DHCPv6 و NDP را بین اینترفیس‌های routed (غیر bridge) relay کند «در صورتی که prefix واگذارشده‌ای در دسترس نباشد».
- `[منبع]` در relay، روتر prefix نمی‌سازد: RA بالادستی را به LAN می‌رساند، hostها از همان `/64` بالادستی آدرس GUA می‌سازند، و روتر با NDP proxy و route ‏`/128` برای هر host ترافیک برگشت را می‌گیرد.
- `[منبع]` در این حالت دستگاه‌های LAN آدرس عمومی قابل مسیریابی دارند و دیگر پشت NAT نیستند؛ فایروال پیش‌فرض OpenWrt اتصال جدید WAN→LAN را رد می‌کند و باید همان بماند.

### ۵.۲ الزامات

1. `[پیش‌فرض امن]` relay پیش‌فرض خاموش است؛ فعال‌سازی نیازمند تأیید صریح کاربر با متن هشدار فارسی در داشبورد.
2. هر سه جزء با هم: `ra=relay` + `dhcpv6=relay` + `ndp=relay` روی LAN و WAN، و WAN به‌عنوان `master`. relay ناقص (فقط RA) ممنوع؛ host آدرس می‌گیرد ولی برگشت ندارد.
3. `[استنتاج]` بازنویسی DNS در RA/DHCPv6 relay مجاز و لازم است تا سیاست DNS/VPN دور زده نشود؛ odhcpd این بازنویسی را پشتیبانی می‌کند `[منبع]`.
4. سقف تعداد route ‏`/128` و ورودی NDP proxy (مثلاً ۵۱۲) با هشدار در داشبورد؛ سرریز یعنی `degraded`، نه رشد بی‌نهایت جدول.
5. فایروال حالت B سخت‌گیرانه‌تر از A است (بخش ۸): ورودی جدید از WAN به LAN فقط با rule صریح کاربر.
6. `[ممنوع]` relay روی LAN مهمان/IoT؛ فقط LAN اصلیِ مورد اعتماد.
7. `[ممنوع]` relay هم‌زمان از دو WAN به یک LAN (دو RA با دو prefix و NDP proxy متقاطع = حلقه و نشت).
8. قطع WAN ⇒ توقف فوری relay RA و ارسال RA با lifetime صفر روی LAN؛ host نباید با GUA مرده بماند.

### ۵.۳ نمونه مرجع odhcpd `[منبع]` (الگو، LAB_ONLY)

```text
config dhcp 'lan'
    option dhcpv6 'relay'
    option ra 'relay'
    option ndp 'relay'
config dhcp 'wan6'
    option dhcpv6 'relay'
    option ra 'relay'
    option ndp 'relay'
    option master '1'
    option interface 'wan6'
# و درخواست PD خاموش شود: network.wan6.reqprefix='no'
```

### ۵.۴ ریسک‌های relay که باید در UI گفته شود

- هر دستگاه LAN از اینترنت قابل آدرس‌دهی است؛ امنیت فقط فایروال است، نه NAT.
- آدرس دستگاه‌ها prefix اپراتور را لو می‌دهد (موقعیت/اپراتور)؛ برای سیاست VPN-only نامناسب است.
- تغییر `/64` بالادستی همه آدرس‌های LAN را عوض می‌کند.
- بعضی اپراتورها NDP proxy را با فیلتر ND خنثی می‌کنند؛ `[نیازمند تست D5H/X28]`.

---

## ۶) حالت C — ULA + NAT6/NAT66 یا NPTv6

### ۶.۱ ایده

- `[استنتاج]` چون PD روی سلولار عموماً نیست `[منبع]`، حالت پیش‌فرض عملی HomeNet OS برای D5H/X28 همین C است: LAN همیشه ULA پایدار دارد و خروجی IPv6 از راه ترجمه به GUA یگانه WAN می‌رود.
- `[منبع]` ULA از `fc00::/7` (عملاً `fd00::/8`) است، داخل سایت مسیریابی می‌شود و اینترنت آن را forward نمی‌کند.
- `[استنتاج]` ULA هر نصب یک `/48` تصادفی پایدار است (تولید شبه‌تصادفی طبق RFC 4193، ذخیره پایدار)؛ هرگز `fd00::/48` ثابت برای همه دستگاه‌ها نباشد (برخورد در VPN سایت‌به‌سایت).

### ۶.۲ NAT6/NAT66 (masquerade)

- `[منبع]` NAT66 یعنی ترجمه آدرس مبدأ ULA خروجی به آدرس عمومی خود روتر (masquerade در nftables) و برگرداندن آن در پاسخ، با conntrack برای هر flow.
- `[منبع]` در OpenWrt جدید، fw4 از NAT6 بومی پشتیبانی می‌کند (`option masq6` روی zone) و اسکریپت دستی لازم نیست.
- مزیت: با یک GUA یگانه کار می‌کند؛ آدرس داخلی لو نمی‌رود؛ failover بین دو WAN ساده‌تر است (مبدأ عوض می‌شود، LAN ثابت می‌ماند).
- عیب: شکست end-to-end، نیاز به conntrack، مشکل پروتکل‌های جاسازی‌کننده آدرس، و port-forward دستی برای ورودی.
- الزام: masquerade فقط برای مبدأ ULA همان LAN، فقط روی اینترفیس WAN انتخاب‌شده، با شمارنده (counter) برای مشاهده در داشبورد.
- `[ممنوع]` masquerade برای GUAهای حالت A/B؛ آن‌ها باید routed بمانند.

### ۶.۳ NPTv6 (ترجمه prefix)

- `[منبع]` NPTv6 (RFC 6296، Experimental) ترجمه یک‌به‌یک و برگشت‌پذیر prefix است: بخش prefix عوض می‌شود، بخش host (IID) می‌ماند، و نگاشت checksum-neutral است تا checksum لایه انتقال نشکند.
- `[منبع]` NPTv6 ترجمه پورت ندارد؛ برای هر آدرس داخلی یک آدرس خارجی متناظر هست و با فایروال + NDP proxy همراه می‌شود.
- `[استنتاج]` NPTv6 وقتی ممکن است که WAN یک prefix قابل استفاده (نه فقط یک `/128`) بدهد؛ با GUA یگانه سلولار معمولاً ممکن نیست و NAT66 تنها گزینه C است.
- `[استنتاج]` اگر هر دو ممکن بود، ترتیب ترجیح: `pd` ‏> `nptv6` ‏> `relay` ‏> `nat66`؛ دلیل در UI ثبت شود.
- الزام: نگاشت NPTv6 قطعی و مستند (ULA ‏`/48` ↔ GUA prefix)، بدون state پورت، با rule فایروال جداگانه؛ ترجمه به‌تنهایی مجوز عبور نیست.
- `[ممنوع]` NPTv6 روی prefix با طول نابرابر بدون تست checksum و رفتار subnet ‏`0xffff`؛ RFC 6296 برای این‌ها قاعده دارد و پیاده‌سازی کور ممنوع است.

### ۶.۴ مقایسه تصمیم‌ساز

| معیار | PD (A) | Relay (B) | NPTv6 (C1) | NAT66 (C2) |
|---|---|---|---|---|
| نیاز PD اپراتور | بله | نه | prefix لازم | نه، یک GUA کافی |
| آدرس LAN | GUA | GUA بالادستی | ULA | ULA |
| پایداری آدرس داخلی | وابسته اپراتور | وابسته اپراتور | پایدار | پایدار |
| end-to-end | کامل | کامل | تقریباً | شکسته |
| ورودی از اینترنت | با فایروال | با فایروال | نگاشت ثابت | فقط port-forward |
| ریسک نشت هویت | متوسط | بالا | کم | کم |
| مناسب multi-WAN | با source routing | ضعیف | متوسط | خوب |
| پیش‌فرض HomeNet | اگر PD واقعی بود | هرگز | اگر prefix بود | بله، روی سلولار |

---

## ۷) Multi-WAN و مسیریابی IPv6 (D5H + X28 هم‌زمان)

### ۷.۱ سناریوهای مجاز

| سناریو | WAN-۱ (D5H) | WAN-۲ (X28) | سیاست LAN |
|---|---|---|---|
| S1 | ula-nat6 | ula-nat6 | failover یا load-balance با conntrack چسبان |
| S2 | pd | ula-nat6 | GUA از WAN-۱؛ پشتیبان ULA/NAT از WAN-۲ |
| S3 | pd | pd | دو GUA روی LAN + source-based routing اجباری |
| S4 | relay | off | فقط یک WAN فعال IPv6 |
| S5 | off (VPN-only) | off | IPv6 فقط داخل تونل یا کاملاً بسته |

- `[ممنوع]` load-balance بسته‌به‌بسته (per-packet) برای IPv6؛ فقط per-flow با hash پایدار.
- `[استنتاج]` «true bonding» برای IPv6 در این اسپک ادعا نمی‌شود؛ بدون سرور تجمیع، bonding واقعی نیست و نباید در UI چنین نامیده شود.

### ۷.۲ Source-based routing

1. هر prefix خروجی یک جدول مسیریابی جدا دارد: `table wan1`، ‏`table wan2`، ‏`table vpn`.
2. قاعده `ip -6 rule`: مبدأ از prefix WAN-۱ ⇒ جدول WAN-۱؛ مبدأ ULA با mark ‏WAN-۱ ⇒ جدول WAN-۱ و NAT همان WAN.
3. default route هر جدول فقط از RA همان WAN می‌آید؛ قاطی‌کردن gatewayها ممنوع.
4. در failover: mark flowهای جدید عوض شود، flowهای قدیمی یا تمام شوند یا با NAT جدید از نو ساخته شوند؛ سکوت و blackhole ممنوع، در لاگ ثبت شود.
5. `[نیازمند تست D5H/X28]` رفتار اپراتور با مبدأ «غلط» (ingress filtering/BCP 38) روی هر سیم‌کارت اندازه‌گیری شود.

### ۷.۳ Happy Eyeballs و تجربه کاربر

- `[منبع]` سیستم‌های مدرن با Happy Eyeballs (RFC 8305) IPv6 را ترجیح می‌دهند؛ IPv6 نیمه‌خراب یعنی کندی محسوس، نه fallback تمیز به IPv4.
- `[استنتاج]` پس IPv6 خراب از IPv6 خاموش بدتر است: اگر تست سلامت IPv6 WAN رد شد، RA متوقف و حالت `off/degraded` شود تا کاربر روی IPv4 سالم بماند.
- تست سلامت: RA معتبر + default route + پاسخ ICMPv6/TCP به دو مقصد مستقل + نبود نشت ULA.

---

## ۸) فایروال IPv6 — اسپک کامل

### ۸.۱ اصول

- `[منبع]` RFC 7084 پشتیبانی از توصیه‌های امنیتی RFC 6092 (فایروال ساده CPE) را SHOULD می‌داند و ingress filtering طبق BCP 38 را توصیه می‌کند.
- `[استنتاج]` سیاست پیش‌فرض HomeNet OS: `input=drop` از WAN، `forward=drop` WAN→LAN، `output=accept` LAN→WAN با state، و استثناهای صریح زیر.
- فایروال IPv6 و IPv4 یک سیاست واحد در UI دارند؛ rule فقط-IPv4 که راه IPv6 را باز بگذارد باگ امنیتی است.
- هر rule نام، دلیل، و شمارنده دارد؛ rule بی‌نام در تولید ممنوع.

### ۸.۲ ICMPv6 — چه چیزی باید بگذرد

| نوع | جهت | حکم | دلیل |
|---|---|---|---|
| 1 Destination Unreachable | هر دو | accept با rate-limit | خطای واقعی شبکه |
| 2 Packet Too Big | هر دو | **accept اجباری** | PMTUD؛ بستنش یعنی hang |
| 3 Time Exceeded | هر دو | accept با rate-limit | traceroute/تشخیص حلقه |
| 4 Parameter Problem | هر دو | accept با rate-limit | خطای هدر |
| 128/129 Echo | LAN→WAN و پاسخ | accept؛ WAN→LAN فقط opt-in | ping تشخیصی |
| 133/134 RS/RA | فقط روی لینک خودش | accept روی WAN از gateway، drop روی LAN از host | ضد rogue RA |
| 135/136 NS/NA | فقط link-local همان لینک | accept محلی، هرگز forward | ND |
| 137 Redirect | — | drop پیش‌فرض | سوءاستفاده کلاسیک |
| 130–132,143 MLD | محلی | accept محلی، forward ممنوع | multicast محلی |

- `[ممنوع]` `drop all icmpv6` در هر zone.
- rate-limit ICMPv6 خطا: شروع آزمایشگاهی ۱۰ بسته/ثانیه برای هر مبدأ؛ `[نیازمند تست D5H/X28]` تنظیم نهایی.

### ۸.۳ فیلترهای ورودی WAN (ingress)

1. drop مبدأ ULA/link-local/multicast/loopback/documentation (`2001:db8::/32`) از WAN.
2. drop مقصد ULA از WAN، مگر نگاشت NPTv6 صریح.
3. drop بسته با مبدأ از prefix خود LAN ولی ورودی از WAN (spoof).
4. drop RA/RS/DHCPv6-server از سمت LAN به روتر به‌عنوان gateway (rogue RA/DHCPv6 guard) و لاگ هشدار.
5. drop fragment هم‌پوشان و زنجیره extension header غیرعادی/بیش‌ازحد طولانی؛ `[منبع]` هدرهای افزونه فیلترینگ را سخت می‌کنند و فایروال باید کل زنجیره را بپیماید.
6. conntrack: فقط `established/related` از WAN به LAN؛ `new` فقط با rule کاربر (port-forward IPv6 = بازکردن آدرس+پورت مشخص، با تاریخ انقضا اختیاری).
7. سرویس‌های خود روتر (داشبورد/SSH) روی WAN IPv6 پیش‌فرض بسته‌اند؛ بازکردن نیازمند تأیید جدا از IPv4 است.

### ۸.۴ فیلترهای خروجی LAN (egress) و ضد نشت

1. drop خروجی با مبدأ ULA بدون NAT/NPT روی هر WAN (قفل نشت اصلی).
2. drop خروجی با مبدأ GUA منقضی یا GUA متعلق به WAN دیگر از این WAN.
3. drop مقصد link-local به سمت WAN؛ link-local هرگز route نمی‌شود.
4. DNS خروجی مستقیم (UDP/TCP 53 و DoT 853) فقط به resolver سیاست؛ بقیه redirect یا drop طبق بخش ۹.
5. در حالت VPN-only: drop هر IPv6 خروجی از WAN فیزیکی به‌جز بسته‌های خود تونل (بخش ۹).
6. SMTP خروجی (25) پیش‌فرض drop با opt-in؛ ضد اسپم از دستگاه آلوده IoT.

### ۸.۵ جداسازی LANها

- LAN اصلی ↔ مهمان ↔ IoT: forward پیش‌فرض drop در هر دو خانواده IP؛ استثنا فقط rule نام‌دار (مثلاً IoT به چاپگر ممنوع، به اینترنت مجاز).
- mDNS/SSDP فقط داخل همان LAN؛ relay بین LANها opt-in جدا.
- مدیریت روتر فقط از LAN اصلی و فقط ULA/آدرس مدیریت؛ از مهمان/IoT هرگز.

### ۸.۶ نمونه اسکلت nftables `[LAB_ONLY]`

```nft
table inet homenet6 {
  chain forward {
    type filter hook forward priority 0; policy drop;
    ct state established,related accept
    iifname "br-lan" oifname "wan-cell-1" ip6 saddr fd42::/48 accept
    iifname "wan-cell-1" oifname "br-lan" drop
  }
  chain postrouting {
    type nat hook postrouting priority srcnat; policy accept;
    oifname "wan-cell-1" ip6 saddr fd42::/48 masquerade
  }
}
```

- این اسکلت آموزشی است؛ نام اینترفیس و prefix واقعی از لایه انتزاع و رکورد وضعیت می‌آید، نه hardcode.

---

## ۹) جلوگیری از نشت (Leak) — IPv6، DNS، VPN

### ۹.۱ تعریف نشت در HomeNet OS

نشت یعنی هر بسته یا پرس‌وجویی که برخلاف سیاست انتخابی کاربر، از مسیر دیگری برود یا هویت دیگری نشان دهد:

1. **IPv6 leak:** تونل فقط IPv4 است و IPv6 مستقیم از WAN می‌رود.
2. **DNS leak:** پرس‌وجوی DNS از resolver اپراتور/RA به‌جای resolver سیاست/VPN.
3. **ULA leak:** آدرس ULA خام از WAN بیرون می‌رود.
4. **GUA قدیمی:** بعد از تعویض سیم‌کارت/WAN، prefix قبلی هنوز مبدأ خروجی است.
5. **Failover leak:** WAN اصلی قطع و ترافیک بی‌صدا از WAN دومِ بدون VPN می‌رود.
6. **WebRTC/برنامه‌ای:** خارج از کنترل روتر، ولی روتر نباید آدرس اضافی لو بدهد.

### ۹.۲ شواهد و قاعده‌ها

- `[منبع]` اگر VPN فقط IPv4 را بگیرد، سیستم مسیر IPv6 بیرون تونل را نگه می‌دارد و چون IPv6 ترجیح داده می‌شود، سایت‌های dual-stack آدرس واقعی را می‌بینند.
- `[منبع]` دو راه تمیز: تونل IPv6 را هم بگیرد (`AllowedIPs = 0.0.0.0/0, ::/0` در WireGuard) یا IPv6 خروجی بیرون تونل با فایروال بسته شود؛ حتی drop کامل IPv6 از نشت امن‌تر است.
- `[منبع]` kill switch یعنی fail-closed: بدون تونل، ترافیک نیست؛ و باید با قطع عمدی تونل تست شود، نه با اعتماد به آیکون «متصل».
- `[منبع]` DNS leak با دو کار بسته می‌شود: resolver داخل تونل/سیاست + بستن DNS روی بقیه اینترفیس‌ها.
- `[استنتاج]` در HomeNet OS kill switch در فایروال روتر زندگی می‌کند، نه داخل اپ VPN؛ مرگ پروسه VPN نباید قفل را باز کند.

### ۹.۳ سیاست‌های نشت قابل انتخاب کاربر

| سیاست | رفتار IPv6 | رفتار DNS | هنگام قطع VPN/WAN |
|---|---|---|---|
| `normal` | طبق حالت WAN | resolver انتخابی | failover طبق سیاست multi-WAN |
| `vpn-preferred` | اول تونل، بعد WAN با هشدار | اول تونل | fallback با لاگ و اعلان |
| `vpn-only` `[پیش‌فرض امن برای پروفایل VPN]` | فقط داخل تونل؛ بیرون drop | فقط داخل تونل | **fail-closed کامل** |
| `ipv6-off` | drop همه IPv6 خروجی | فقط IPv4 سیاست | IPv4 طبق سیاست |

- `[ممنوع]` تغییر خودکار از `vpn-only` به `normal` هنگام خطا؛ فقط کاربر.
- ترتیب اعمال در boot: اول فایروال kill-switch، بعد RA، بعد تونل، بعد بازکردن خروجی. پنجره نشت در boot باگ P0 است.
- هنگام تعویض WAN: اول بستن خروجی قبلی، بعد ساخت NAT/route جدید؛ overlap ممنوع.

### ۹.۴ DNS روی IPv6

1. RDNSS در RA و گزینه DNS در DHCPv6 هر دو از سیاست DNS می‌آیند، نه کورکورانه از اپراتور.
2. اگر سیاست `vpn-only` است، RA نباید DNS اپراتور تبلیغ کند.
3. DoH روی مرورگر خارج از کنترل روتر است؛ روتر فقط می‌تواند resolver پیش‌فرض را درست بدهد و در UI صادقانه بگوید.
4. تست نشت DNS باید هر دو خانواده و هر دو WAN را جدا چک کند.

### ۹.۵ حریم خصوصی آدرس

- `[منبع]` آدرس موقت Privacy Extensions برای خروجی ترجیح داده می‌شود تا IID ثابت ردیابی نشود.
- در حالت NAT66 همه hostها پشت یک GUA دیده می‌شوند (حریم بیشتر، ولی همبستگی flowها نزد اپراتور ممکن است).
- در حالت relay/PD هر دستگاه GUA خودش را دارد؛ UI باید این را قبل از فعال‌سازی بگوید.
- لاگ‌ها آدرس کامل host را پیش‌فرض نگه نمی‌دارند؛ ماسک `/64` برای لاگ عمومی.

---

## ۱۰) داشبورد و تجربه کاربر (فارسی/انگلیسی)

1. کارت هر WAN: مدل (D5H/X28)، حالت IPv6 با برچسب فارسی («واگذاری prefix»، «رله»، «ULA+NAT6»، «خاموش»)، GUA/PD/ULA ماسک‌شده، lifetime باقی‌مانده، DNS، وضعیت قفل نشت.
2. هشدارهای اجباری: فعال‌سازی relay، بازکردن ورودی IPv6، خاموش‌کردن kill switch، PD ‏`/64` تنها.
3. دکمه «تست نشت IPv6/DNS» که نتیجه را با زمان و WAN مربوط نشان دهد؛ نتیجه سبز بدون تست واقعی ممنوع.
4. تاریخچه تغییر حالت با دلیل (`last_change_reason`) به زبان ساده.
5. `[ممنوع]` نمایش «IPv6 فعال است» وقتی فقط link-local هست یا تست سلامت رد شده.

## ۱۱) لاگ، متریک، عیب‌یابی

- رویدادهای ساخت‌یافته: `ipv6.mode_change`، ‏`ipv6.pd_lease`، ‏`ipv6.ra_sent`، ‏`ipv6.leak_blocked`، ‏`ipv6.rogue_ra`، ‏`ipv6.health_fail`.
- شمارنده هر rule فایروال/NAT و هر حالت؛ قابل خواندن در داشبورد و تست.
- دستورهای عیب‌یابی مستند برای LAB: `ip -6 addr`، ‏`ip -6 route`، ‏`ip -6 rule`، ‏`nft list ruleset`، ‏`tcpdump -i <wan> icmp6` — با هشدار حریم خصوصی در خروجی.
- `[ممنوع]` ارسال خودکار لاگ/آدرس‌ها به سرور بیرونی.

## ۱۲) امنیت پیاده‌سازی

1. همه ورودی‌های RA/DHCPv6 بالادستی غیرقابل اعتمادند: اعتبارسنجی طول prefix، lifetime، و گزینه‌ها قبل از اعمال.
2. سقف نرخ پردازش RA/NS/DHCPv6 برای جلوگیری از DoS روی CPU ضعیف D5H/X28؛ `[نیازمند تست D5H/X28]` بودجه CPU/RAM واقعی.
3. تغییر حالت فقط از API احرازشده داشبورد؛ فایل کانفیگ دستی نباید قفل نشت را بی‌صدا بردارد.
4. اعمال اتمیک ruleها: یا همه یا هیچ؛ نیمه‌کاره ماندن فایروال یعنی `off`.
5. بازگشت به تنظیم کارخانه: ULA جدید تصادفی، DUID جدید، relay خاموش، kill switch طبق پروفایل پیش‌فرض.

## ۱۳) خارج از دامنه این اسپک

- 6to4، Teredo، DS-Lite، MAP-E/MAP-T، NAT64/DNS64: فقط اگر اپراتور واقعی لازمشان کرد، اسپک جدا می‌خواهند.
- DHCPv6-PD به پایین‌دست (دادن prefix به روتر دوم کاربر): فاز بعد، با سقف و فایروال جدا.
- مسیریابی پویا (OSPFv3/BGP) روی LAN/WAN.
- هر سخت‌افزار غیر از D5H و X28.

---

## ۱۴) وظایف کدنویس (Coder Tasks)

> هر وظیفه: کد + تست واحد + لاگ ساخت‌یافته. بدون تست، «تمام» نیست.
> اولویت: P0 = قفل نشت/فایروال، P1 = حالت‌های اصلی، P2 = بهبود.

| شناسه | وظیفه | اولویت | خروجی قابل قبول |
|---|---|---|---|
| IPV6-01 | ماشین حالت هر WAN (بخش ۳) با رکورد وضعیت JSON | P1 | گذارها فقط طبق نمودار؛ تست گذار غیرمجاز |
| IPV6-02 | تشخیص PD: Solicit IA_NA+IA_PD، hint ‏`/56`، مهلت و backoff | P1 | در netns با سرور جعلی، هر سه پاسخ (PD/بدون PD/سکوت) درست طبقه‌بندی شود |
| IPV6-03 | شکستن PD به `/64` با نقشه تخصیص ثابت و lifetime سقفی | P1 | ‏`/48,/56,/60,/64` هر چهار تست شوند |
| IPV6-04 | renumbering: تبلیغ جدید، deprecated قدیمی، حذف زمان‌دار | P1 | تست با lifetime کوتاه در LAB |
| IPV6-05 | ULA ‏`/48` تصادفی پایدار + تبلیغ همیشگی روی LANها | P1 | reboot در LAB همان ULA را نگه دارد |
| IPV6-06 | NAT66 masquerade فقط ULA→WAN انتخابی + counter | P1 | بسته ULA خام هرگز از WAN دیده نشود |
| IPV6-07 | NPTv6 نگاشت قطعی + تست checksum-neutral | P2 | فقط وقتی prefix واقعی در LAB هست |
| IPV6-08 | relay سه‌جزئی RA/DHCPv6/NDP با opt-in و سقف `/128` | P2 | relay ناقص قابل فعال‌سازی نباشد |
| IPV6-09 | فایروال پایه بخش ۸ (ICMPv6 گزینشی، ingress/egress) | P0 | تست جدول ICMPv6 ردیف‌به‌ردیف |
| IPV6-10 | rogue RA/DHCPv6 guard روی LAN + هشدار | P0 | RA جعلی از host، gateway را عوض نکند |
| IPV6-11 | kill switch ‏`vpn-only` در فایروال + ترتیب boot امن | P0 | قطع تونل/پروسه = صفر بسته خروجی |
| IPV6-12 | سیاست DNS: RDNSS/DHCPv6 از سیاست، بستن DNS مستقیم | P0 | DNS اپراتور در vpn-only تبلیغ نشود |
| IPV6-13 | source-based routing دو WAN + failover per-flow | P1 | مبدأ هر prefix فقط از WAN خودش برود |
| IPV6-14 | تست سلامت IPv6 و ورود به `degraded/off` | P1 | IPv6 خراب، RA را متوقف کند |
| IPV6-15 | داشبورد: کارت WAN، هشدار relay، تست نشت | P1 | هیچ وضعیت سبز بدون تست واقعی |
| IPV6-16 | لاگ/متریک ساخت‌یافته + ماسک آدرس | P2 | رویدادهای بخش ۱۱ کامل باشند |
| IPV6-17 | اعمال اتمیک ruleها و rollback به `off` | P0 | خطای میانه اعمال، فایروال نیمه‌باز نگذارد |
| IPV6-18 | انتزاع اینترفیس WAN برای D5H/X28 (بدون hardcode نام) | P1 | همان کد روی دو نام اینترفیس LAB کار کند |

## ۱۵) برنامه تست (Tests)

### ۱۵.۱ محیط‌ها

- `LAB-netns`: چند network namespace لینوکس (WAN جعلی، روتر، host) — محیط اصلی CI.
- `LAB-QEMU`: ایمیج Debian/HomeNet آزمایشی؛ بدون ادعای سخت‌افزار.
- `HW-D5H` / `HW-X28`: فقط وقتی دستگاه و سیم‌کارت تست حاضرند؛ نتیجه جدا ثبت شود و به LAB تعمیم داده نشود.

### ۱۵.۲ تست‌های اجباری

| شناسه | تست | معیار قبولی |
|---|---|---|
| T-IPV6-01 | PD ‏`/56` از سرور جعلی | ۴ LAN هرکدام `/64` درست بگیرند، SLAAC کار کند |
| T-IPV6-02 | PD ‏`/64` تنها | فقط LAN اصلی GUA؛ بقیه ULA؛ هشدار UI |
| T-IPV6-03 | بدون PD، فقط SLAAC ‏`/64` | پیشنهاد حالت C؛ relay خودکار فعال نشود |
| T-IPV6-04 | سکوت کامل DHCPv6/RA | ورود به `off/degraded` در مهلت؛ RA روی LAN نرود |
| T-IPV6-05 | انقضای PD | RA lifetime صفر، حذف route، صفر خروجی با مبدأ قدیمی |
| T-IPV6-06 | renumbering | آدرس جدید قبل از حذف قدیمی کار کند |
| T-IPV6-07 | NAT66 | host ULA به اینترنت جعلی برسد؛ مبدأ دیده‌شده = GUA روتر |
| T-IPV6-08 | نشت ULA | tcpdump روی WAN: صفر بسته با مبدأ `fc00::/7` |
| T-IPV6-09 | NPTv6 | IID ثابت بماند، checksum سالم، برگشت درست |
| T-IPV6-10 | relay کامل | host GUA بالادستی بگیرد و برگشت داشته باشد |
| T-IPV6-11 | relay ناقص | فعال‌سازی رد شود |
| T-IPV6-12 | ورودی WAN→LAN جدید | drop؛ established عبور کند |
| T-IPV6-13 | ICMPv6 Packet Too Big | عبور کند؛ PMTUD در LAB ثابت شود |
| T-IPV6-14 | rogue RA از LAN | نادیده + هشدار؛ gateway hostها عوض نشود |
| T-IPV6-15 | spoof مبدأ LAN از WAN | drop + شمارنده |
| T-IPV6-16 | kill switch: قطع تونل | صفر بسته IPv4/IPv6/DNS خروجی از WAN |
| T-IPV6-17 | kill switch: کشتن پروسه VPN | همان T-16؛ قفل در فایروال بماند |
| T-IPV6-18 | boot در vpn-only | از لحظه اول صفر نشت تا آماده‌شدن تونل |
| T-IPV6-19 | DNS leak | پرس‌وجو فقط به resolver سیاست، هر دو خانواده |
| T-IPV6-20 | failover D5H→X28 | flow جدید از WAN دوم، بدون مبدأ غلط و بدون نشت VPN |
| T-IPV6-21 | دو PD هم‌زمان (S3) | source routing درست؛ اپراتور جعلی spoof نبیند |
| T-IPV6-22 | جداسازی مهمان/IoT | forward بین LANها drop در IPv6 هم |
| T-IPV6-23 | fragment/extension header بد | drop بدون crash و بدون عبور مخفی |
| T-IPV6-24 | بار RA/NS جعلی | CPU در سقف LAB بماند، سرویس اصلی زنده بماند |
| T-IPV6-25 | rollback خطای اعمال rule | وضعیت نهایی `off` امن، نه نیمه‌باز |
| T-IPV6-26 | reboot پایداری | ULA/DUID/نقشه subnet ثابت بمانند |
| T-IPV6-27 | روی HW: اپراتور واقعی هر سیم‌کارت | ثبت: PD؟ اندازه؟ lifetime؟ ingress filter؟ — جدا برای D5H و X28 |
| T-IPV6-28 | روی HW: قطع/وصل سلولار و تعویض سیم‌کارت | بدون نشت GUA قدیمی، بدون RA مرده |

### ۱۵.۳ قاعده قبولی

- هیچ P0ای بدون تست سبز در `LAB-netns` merge نمی‌شود.
- تست HW جای تست LAB را نمی‌گیرد و برعکس.
- هر تست نشت باید با capture روی WAN ثابت شود، نه فقط با «ping نشد».

## ۱۶) پرسش‌های باز — قبل از هر ادعای محصول

1. `[نیازمند تست D5H/X28]` هر اپراتور/سیم‌کارت تست دقیقاً چه IPv6ای می‌دهد؟ (T-IPV6-27)
2. `[نیازمند تست D5H/X28]` نام و نوع اینترفیس سلولار و امکان nftables/odhcpd روی استک واقعی چیست؟
3. `[نیازمند تست D5H/X28]` بودجه CPU/RAM برای conntrack + NDP proxy + فایروال چقدر است؟
4. آیا کاربر نهایی relay را اصلاً می‌خواهد، یا حالت C برای همه کافی است؟
5. سیاست پیش‌فرض محصول: `normal` یا `vpn-only` برای پروفایل اول؟

تا پاسخ ۱ تا ۳ نیاید، وضعیت این اسپک `LAB_ONLY` می‌ماند.

---

## ۱۷) منابع (فقط URLهای برگشتی از browser.search)

### PD و DHCPv6
- Prefix delegation — https://en.wikipedia.org/wiki/Prefix_delegation
- DHCPv6 Prefix Delegation Explained — https://dev.to/ipye_com/dhcpv6-prefix-delegation-explained-how-a-router-gets-its-own-ipv6-prefix-1blg
- Configuring DHCPv6-PD on Linux — https://itnotes.dev/configuring-dhcpv6-prefix-delegation-dhcpv6-pd-on-linux-production-guide/
- RFC 8415 (متن) — https://www.tech-invite.com/y80/tinv-ietf-rfc-8415-3.html
- Prefix delegation (دانشنامه) — https://webiano.digital/knowledge-base/networking/address-configuration/prefix-delegation/

### Relay و odhcpd
- odhcpd README (OpenWrt) — https://lxr.openwrt.org/source/odhcpd/README.md
- odhcpd README (raw) — https://raw.githubusercontent.com/openwrt/odhcpd/5d7be43f8b9dec0eb47e245cfab81108bb131273/README.md
- IPv6 relay mode در عمل — https://forum.gl-inet.com/t/glinet-mt6000-pr-500ki-relay-ipv6-hotplug/72121
- IPv6 configuration on OpenWrt — https://aiot.io.vn/en/serial/openwrt/ipv6-wan-prefix-ra-relay/

### NPTv6 و multihoming
- RFC 8678 (multihoming بدون NPT) — https://ftp.funet.fi/rfc/rfc8678.html
- How NPTv6 Works — https://origin-docs.paloaltonetworks.com/ngfw/networking/nptv6/how-nptv6-works
- RFC 7421 مرز ۶۴ بیتی — http://pike.roxen.se/docs/ietf/rfc/74/rfc7421.xml

### پایه IPv6، SLAAC، حریم خصوصی
- RFC 8504 IPv6 Node Requirements — http://www.nic.funet.fi/rfc/rfc8504.txt.pdf
- IPv4 and IPv6 Explained — https://safeguard.sh/resources/blog/ipv4-vs-ipv6-explained-headers-addressing-and-security
- Privacy Extensions for IPv6 SLAAC — https://www.internetsociety.org/resources/deploy360/2014/privacy-extensions-for-ipv6-slaac/
- IPv6 on Linux — https://linuxjunkies.org/guides/ipv6-on-linux

### روتر لبه و فایروال
- RFC 7084 و فهرست CPE — http://www.makikiweb.com/ipv6/soho_cpe_ipv6_wish_list.html
- APNIC: SOHO IPv6 wish list — https://blog.apnic.net/2022/02/25/small-home-office-network-ipv6-wish-list/
- draft-ietf-v6ops-rfc7084bis — https://dataTracker.ietf.org/doc/html/draft-ietf-v6ops-rfc7084bis

### NAT6/NAT66
- IPv6 NAT on WireGuard: NAT66 — https://fvpn.net/en/blog/wireguard-ipv6/
- Setup IPv6 NAT on OpenWrt — https://www.infinitescript.com/2016/04/setup-ipv6-nat-on-openwrt-router/
- NAT6 script with fw4 — https://forum.openwrt.org/t/nat6-script-with-netfilter-fw4/136892
- NAT6 subnet-specific / NPT — https://forum.openwrt.org/t/correct-way-to-set-subnet-specific-nat6/194240
- NAT6 قدیمی OpenWrt — https://oldwiki.archive.openwrt.org/doc/howto/ipv6.nat6

### نشت و kill switch
- VPN Kill Switch and Leaks — https://auroravpn.org/guides/kill-switch-and-leaks/
- Build a VPN Kill Switch (nftables) — https://www.proxyhorizon.com/blog/vpn-kill-switch-nftables-ufw
- Prevent DNS and IPv6 Leaks — http://wiki.365finds.com/en/articles/vpn-run-7ec1a2dffe6b4570a49111650d298760/

### ULA و انتخاب آدرس
- Unique local address — https://www.edgepedia.org/unique-local-address
- RFC 6724 (متن) — https://ftp.kaist.ac.kr/rfc/rfc6724.txt.pdf
- Using ULA in Enterprise Networks — https://industrynetcouncil.org/wp-content/uploads/2022/10/Using-Unique-Local-Addressing-ULA-in-IPv6-Enterprise-Networks.pdf

---

*پایان اسپک — HomeNet OS، فقط D5H + X28، وضعیت LAB_ONLY. هیچ بخشی از این سند مجوز فلش فریمور یا ادعای محصول نیست.*
