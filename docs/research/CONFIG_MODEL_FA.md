# مدل یکپارچهٔ سیاست و پیکربندی HomeNet OS — مشخصات اسکیما (پیشنهاد LAB)

> **وضعیت:** `LAB_ONLY` — سند پژوهشی/طراحی برای کدنویس‌ها؛ نه فریمور اعتبارسنجی‌شده، نه ادعای محصول آماده، و نه مجوز اعمال روی مودم واقعی.
> **دامنهٔ سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28. هر محصول/فریمور دیگری در این سند فقط مرجع پژوهشی الگوست، نه هدف پشتیبانی.
> **تاریخ دسترسی به منابع وب:** 2026-12-26. همهٔ URLهای بخش منابع در همین تاریخ بررسی شده‌اند.
> **نوشتن در GitHub:** ندارد؛ این فایل فقط خروجی محلی پژوهش است.
> **نقطهٔ شروع داخلی:** اسکیمای موجود آزمایشگاهی `schema: 2` در `hn_config.py` (wan/groups/devices/rules/vpn.tunnels/firewall/dns/time) مبنای مهاجرت است؛ این سند `schema: 3` را به‌عنوان مدل یکپارچهٔ بعدی پیشنهاد می‌کند و چیزی را که در کد فعلی نیست «موجود» جا نمی‌زند.

---

## ۰) برچسب‌های شواهد

| برچسب | معنا در این سند |
|---|---|
| `CONFIRMED` | در کد/سند داخلی موجود دیده شده، یا سند رسمی/استاندارد/راهنمای همان ابزار صریحاً گفته است. |
| `STRONGLY_SUPPORTED` | چند منبع فنی مستقل یا الگوی بالغ چند محصول هم‌جهت‌اند؛ برای D5H/X28 هنوز اندازه‌گیری نشده است. |
| `REPORTED` | یک منبع ثانویه/وبلاگ/فروم گزارش کرده؛ برای الگو خوب است، برای تضمین نه. |
| `INFERRED` | استنتاج یا پیشنهاد طراحی HomeNet OS؛ تا تست netns/سخت‌افزار اثبات‌شده نیست. |
| `UNKNOWN` | روی D5H/X28، کرنل فروشنده، یا شبکهٔ اپراتور ایران هنوز اندازه‌گیری/اثبات نشده است. |

قاعدهٔ خواندن: هر عدد پیش‌فرض یا از منبع آمده (با برچسب) یا `INFERRED` است و باید در تست تنظیم شود. هیچ پیش‌فرضی «بهینهٔ ایران» ادعا نمی‌شود.

---

## ۱) خلاصهٔ اجرایی — تصمیم‌های اصلی

1. **یک سند کانفیگ، چند خروجی رندرشده.** منبع حقیقت (source of truth) یک سند JSON نسخه‌دار است؛ فایل‌های UCI/nftables/tc/dnsmasq/هستهٔ VPN «خروجی تولیدشده»اند و دستی ویرایش نمی‌شوند. ویرایش دستی خروجی در reload بعدی گم می‌شود؛ همین مرز در اکوسیستم OpenWrt هم شناخته‌شده است: UCI لایهٔ ذخیره/ویرایش است، سرویس‌ها کانفیگ واقعی خود را از آن تولید می‌کنند. `STRONGLY_SUPPORTED`
2. **سه حالت جدا: `desired` / `candidate` / `running` (+ `startup`).** کاربر همیشه `candidate` می‌سازد؛ اعتبارسنجی و رندر روی candidate انجام می‌شود؛ فقط بعد از اعمال موفق و تأیید سلامت، candidate به `running` و سپس `startup` تبدیل می‌شود. این همان الگوی candidate/running/startup در NETCONF (RFC 6241) و confirmed-commit آن است: اگر تأیید در مهلت نرسد، تغییر خودکار برمی‌گردد. `CONFIRMED` (الگوی استاندارد) / `INFERRED` (نگاشت به HomeNet)
3. **اسرار داخل سند اصلی نیستند.** URL اشتراک VPN، رمزها، کلیدها و توکن‌ها فقط با ارجاع `secretRef` در سند می‌آیند و در خزانهٔ اسرار جدا (فایل با مجوز 0600 یا مکانیزم پلتفرم) نگه داشته می‌شوند. خروجی export/backup پیش‌فرض redact‌شده است. `INFERRED`
4. **هویت پایدار با `id` رشته‌ای، نه شمارهٔ ردیف.** همهٔ موجودیت‌ها (WAN، گروه، دستگاه، اشتراک، گروه VPN، سیاست، قانون) `id` پایدار دارند؛ ارجاع‌ها با id است، نه با ایندکس آرایه یا IP. حذف موجودیتِ ارجاع‌شده یا ممنوع است یا باید در همان تراکنش ارجاع‌ها را هم اصلاح کند. `INFERRED`
5. **سیاست از مکانیزم جداست.** سند می‌گوید «این دستگاه از VPN برود، سقفش این باشد، ساعت خوابش این باشد»؛ اینکه با fwmark/nftset/tc/htb/cake یا outbound هستهٔ VPN اجرا شود، کار renderer است. این تفکیک اجازه می‌دهد کرنل 4.19 فروشنده و محدودیت‌هایش (`UNKNOWN`) بدون تغییر اسکیما دور زده شوند. `INFERRED`
6. **قفل باند/سلول تنظیم کاربر است، نه ثابت فریمور.** پیش‌فرض `auto`؛ کاربر به‌ازای هر سیم هر ترکیبی را که مودم پشتیبانی می‌کند انتخاب می‌کند؛ هیچ ترکیبی (از جمله B3+B7) هاردکد نمی‌شود و پریست فقط میانبر اختیاری است. اعمال آن هم تراکنشی و با بازگشت خودکار است. `CONFIRMED` (الزام محصولی ثبت‌شدهٔ پروژه) / جزئیات اجرا `INFERRED`
7. **اعمال، اتمیک در سطح تراکنش است، نه در سطح هر فایل.** یا همهٔ رندرها (nft/tc/DNS/VPN/مودم) با هم اعمال و تأیید می‌شوند یا هیچ‌کدام نمی‌مانند. اتمیک‌بودن تک‌فایل nftables و rename اتمیک فایل، قطعه‌های لازم‌اند ولی به‌تنهایی تراکنش چندسرویسی نمی‌سازند. `STRONGLY_SUPPORTED`
8. **کانفیگ ≠ وضعیت لحظه‌ای.** سلامت WAN، مصرف quota، نود فعال VPN، باند/سلول فعلی و شمارنده‌ها در سند کانفیگ نوشته نمی‌شوند؛ در لایهٔ `observed/runtime` جدا هستند و فقط خواندنی‌اند. قاطی‌کردن این دو، هم مهاجرت را خراب می‌کند هم rollback را. `INFERRED`

---

## ۲) معماری لایه‌ها

```
┌──────────────────────────────────────────────────────────────┐
│ UI (پنل فارسی/انگلیسی)  ── فقط candidate می‌سازد و diff نشان می‌دهد │
├──────────────────────────────────────────────────────────────┤
│ Config Service                                                │
│   schema validation → semantic validation → capability check  │
│   → render (dry-run) → apply transaction → health confirm     │
├──────────────┬───────────────┬───────────────┬───────────────┤
│ renderer:    │ renderer:     │ renderer:     │ renderer:     │
│ nft/routing  │ tc/QoS        │ DNS           │ VPN core      │
│ (multi-WAN,  │ (cake/htb)    │ (dnsmasq+     │ (sing-box/    │
│  firewall)   │               │  upstream)    │  xray/…)      │
├──────────────┴───────────────┴───────────────┴───────────────┤
│ modem adapter (D5H/X28): band/cell lock, SIM, RAT — LAB gate  │
└──────────────────────────────────────────────────────────────┘
   secret vault (جدا)        observed state (فقط خواندنی)
```

- **چرا JSON؟** اسکیمای فعلی (schema 2) همین حالا JSON-محور و pure است (`validate()` بدون دسترسی سیستمی) `CONFIRMED`؛ JSON Schema امکان بستن شیءها (`additionalProperties: false`) و رد کلید تایپی/ناشناخته را می‌دهد — به‌صورت پیش‌فرض کلید اضافی در JSON Schema مجاز است و باید صریح بسته شود. `CONFIRMED`
- **چرا نه UCI به‌عنوان منبع حقیقت؟** UCI مرحله‌بندی (stage در `/tmp/.uci`)، `commit` و `revert` دارد و LuCI با rollback زمان‌دار (پیش‌فرض ۳۰ ثانیه) اعمال می‌کند `CONFIRMED`؛ اما UCI اسکیمای مرکزی/تایپ/بازه و تراکنش چندکانفیگی اتمیک ندارد `REPORTED`. پس: سند JSON منبع حقیقت، UCI یکی از خروجی‌های renderer (اگر پلتفرم OpenWrtمانند باشد).
- **چرا نه YAML؟** اشتراک‌های Clash/mihomo YAML هستند، ولی آن قالبِ «منبع نود» است، نه مدل سیاست ما؛ ورودی اشتراک هر فرمتی باشد، خروجی نرمال‌شده وارد مدل ما می‌شود (بخش ۶٫۴). `INFERRED`

### ۲٫۱) سه سند، نه یکی

| سند | محتوا | ماندگاری | چه کسی می‌نویسد |
|---|---|---|---|
| `config.json` (desired/startup) | سیاست کاربر، schema 3 | فلش، اتمیک | فقط Config Service بعد از confirm |
| `secrets.*` | URL اشتراک، کلید/رمز نودها، رمز پنل | فلش، 0600 | Config Service |
| `runtime/observed` | سلامت WAN، مصرف، نود فعال، سیگنال | tmpfs/RAM (+ شمارندهٔ quota با checkpoint دوره‌ای) | دیمن‌های پایش |

شمارندهٔ quota استثنای مهم است: اگر فقط در RAM باشد با reboot صفر می‌شود و quota بی‌معنا می‌شود؛ اگر هر بسته روی فلش نوشته شود فلش می‌سوزد. راه‌حل: checkpoint دوره‌ای (مثلاً هر ۶۰ ثانیه یا هر X مگابایت) + نوشتن هنگام shutdown تمیز؛ دقت quota در نتیجه «تقریبی با سقف خطای checkpoint» است و UI باید همین را بگوید. `INFERRED`، نرخ سایش فلش D5H/X28 `UNKNOWN`.

---

## ۳) قواعد عمومی اسکیما

1. **بسته بودن همهٔ شیءها:** هر شیء `additionalProperties: false`؛ کلید ناشناخته = خطای اعتبارسنجی، نه نادیده‌گرفتن بی‌صدا. استثنا فقط داخل `extensions` با فضای نام فروشنده/آزمایشی است و renderer حق ندارد از آن رفتار امنیتی بسازد. `INFERRED` بر پایهٔ رفتار JSON Schema `CONFIRMED`.
2. **`id`ها:** رشتهٔ `[a-z0-9][a-z0-9-]{0,63}`، یکتا در کل سند (نه فقط در نوع خودش) تا ارجاع مبهم نشود؛ id بعد از ساخت عوض نمی‌شود؛ نام نمایشی (`name`) آزاد و فارسی‌پذیر است (شامل نیم‌فاصله ZWNJ — در schema 2 هم همین نکته لحاظ شده بود `CONFIRMED`).
3. **واحدها در نام فیلد:** `downKbit`، `dailyBytes`، `intervalSec`، `timeoutMs`؛ هیچ عدد بی‌واحدی نیست. `0` یعنی «نامحدود/خاموش» فقط جایی که صریح گفته شده؛ برای بقیه `null` یعنی «به ارث ببر/تنظیم نشده». این دو معنا هرگز قاطی نمی‌شوند. `INFERRED`
4. **زمان:** ساعت‌ها به‌صورت محلی با `timeZone` از نوع IANA (پیش‌فرض `Asia/Tehran`) ذخیره می‌شوند، نه offset ثابت؛ offset ثابت schema 2 (`utcOffsetMinutes`) در مهاجرت تبدیل می‌شود. دلیل: تغییر ساعت رسمی/قانونی نباید کانفیگ را بی‌صدا جابه‌جا کند. `INFERRED`
5. **ترتیب قوانین معنادار است:** آرایهٔ `rules` مرتب است و اولین تطابق برنده است (first-match)؛ renderer حق مرتب‌سازی مجدد ندارد. در عوض، اعتبارسنج باید قانون «سایه‌افتاده» (shadowed، هرگز قابل رسیدن نیست) را هشدار دهد. `INFERRED`
6. **پیش‌فرض‌ها در کد، نه در سند:** سند فقط انحراف از پیش‌فرض را نگه می‌دارد یا همه‌چیز را صریح؟ تصمیم: **سند ذخیره‌شده کامل و صریح است** (بعد از normalize)، ولی ورودی UI می‌تواند ناقص باشد و سرویس آن را با پیش‌فرض‌های نسخهٔ اسکیما کامل می‌کند. دلیل: مهاجرت و diff و rollback با سند کامل قطعی‌اند؛ پیش‌فرضِ ضمنی یعنی معنای سند با آپدیت نرم‌افزار عوض شود. `INFERRED`
7. **سقف‌های ضد DoS کانفیگ:** سقف تعداد هر موجودیت (مثل schema 2: گروه ≤۲۰، دستگاه ≤۱۰۰، قانون ≤۱۰۰) حفظ و برای موجودیت‌های جدید هم تعریف می‌شود؛ سند بزرگ‌تر از سقف بایت (پیشنهاد ۱MiB بدون اسرار) رد می‌شود. `CONFIRMED` (الگوی schema 2) / اعداد جدید `INFERRED`

---

## ۴) نقشهٔ موجودیت‌ها

| موجودیت | نقش | ارجاع می‌دهد به |
|---|---|---|
| `system` | نام دستگاه، زبان، منطقهٔ زمانی، unknown-device policy | — |
| `wans[]` | هر uplink: سیم/مودم، RAT، قفل باند/سلول، پروب سلامت | — |
| `wanPolicies[]` | گروه memberها با metric/weight + lastResort | `wans` |
| `vpn.subscriptions[]` | منبع نود: URL/فایل/دستی، بازهٔ refresh | `secretRef` |
| `vpn.groups[]` | selector/urltest/fallback/load-balance روی نودها | subscriptions |
| `groups[]` | گروه دستگاه (خانواده/مهمان/…) با سقف و برنامهٔ پیش‌فرض | wanPolicy/vpnGroup |
| `devices[]` | دستگاه شناخته‌شده: MAC/IP ثابت، گروه، overrideها | groups |
| `rules[]` | قانون مسیریابی/سیاست مرتب، first-match | device/group، wanPolicy/vpnGroup/direct/block |
| `qos` | shaping هر WAN + سقف گروه/دستگاه | wans |
| `quota` | سقف حجم روزانه/ماهانه + کنش هنگام اتمام | groups/devices |
| `parental` | برنامهٔ خواب، دسته‌بندی، pause، override موقت | groups/devices |
| `dns` | split DNS: کلاس دامنه → resolver + مسیر خروجی | wanPolicy/vpnGroup |
| `firewall` | blockها و port-forwardها | devices، wans |

الگوی member/metric/weight/policy/rule از mwan3 گرفته شده: member با metric کوچک‌تر اولویت دارد، هم‌metricها با weight تقسیم می‌شوند، policy مجموعهٔ memberهاست و `last_resort` رفتار وقتی همهٔ memberها down هستند را تعیین می‌کند (`unreachable`/`blackhole`/`default`). `CONFIRMED` (مستندات mwan3/Turris) — ولی پیاده‌سازی ما الزاماً خود mwan3 نیست؛ فقط مدل داده‌اش را می‌گیریم. `INFERRED`

همین تفکیک در دنیای VPN هم هست: در mihomo، `proxy-providers` منبع نودهاست و `proxy-groups` تصمیم‌گیرنده (select/url-test/fallback) و این دو لایه جدا نگه داشته می‌شوند؛ refresh موفق اشتراک فقط یعنی fetch/parse موفق، نه مسیر سالم. `REPORTED` در sing-box هم outboundها tag دارند و route ruleها به tag ارجاع می‌دهند، نه به جزئیات نود. `REPORTED` مدل ما همین دو تفکیک را دارد: subscription ≠ group ≠ rule.

---

## ۵) مثال کامل اسکیما (schema 3، نمونهٔ LAB)

مثال زیر سندِ کاملِ normalize‌شده است. مقادیر نمونه‌اند، نه پیش‌فرض توصیه‌شدهٔ محصول؛ مخصوصاً باندها و resolverها.

```json
{
  "schema": 3,
  "revision": 42,
  "system": {
    "hostname": "homenet-lab",
    "language": "fa",
    "timeZone": "Asia/Tehran",
    "unknownDevices": "allow",
    "confirmTimeoutSec": 90
  },
  "wans": [
    {
      "id": "wan-sim1", "name": "سیم ۱", "enabled": true,
      "kind": "cellular", "simSlot": 1,
      "cellular": {
        "rat": "auto",
        "bandLock": { "mode": "auto", "lteBands": [], "nrBands": [] },
        "cellLock": { "mode": "off", "pci": null, "earfcn": null, "nrarfcn": null },
        "caMode": "auto"
      },
      "health": {
        "probeTypes": ["icmp", "dns", "tcp"],
        "targets": ["1.1.1.1", "8.8.8.8"],
        "intervalSec": 5, "timeoutMs": 2000,
        "downAfter": 3, "upAfter": 5,
        "degradedLossPct": 20, "degradedLatencyMs": 600
      }
    },
    {
      "id": "wan-sim2", "name": "سیم ۲", "enabled": true,
      "kind": "cellular", "simSlot": 2,
      "cellular": {
        "rat": "lte",
        "bandLock": { "mode": "manual", "lteBands": [3, 7], "nrBands": [] },
        "cellLock": { "mode": "off", "pci": null, "earfcn": null, "nrarfcn": null },
        "caMode": "auto"
      },
      "health": {
        "probeTypes": ["icmp", "dns"],
        "targets": ["1.1.1.1", "9.9.9.9"],
        "intervalSec": 5, "timeoutMs": 2000,
        "downAfter": 3, "upAfter": 5,
        "degradedLossPct": 20, "degradedLatencyMs": 600
      }
    }
  ],
  "wanPolicies": [
    {
      "id": "wp-balanced", "name": "متعادل",
      "mode": "weighted",
      "members": [
        { "wan": "wan-sim1", "metric": 1, "weight": 2 },
        { "wan": "wan-sim2", "metric": 1, "weight": 1 }
      ],
      "lastResort": "unreachable",
      "stickiness": { "mode": "connection", "timeoutSec": 600 }
    },
    {
      "id": "wp-failover", "name": "پشتیبان‌دار",
      "mode": "failover",
      "members": [
        { "wan": "wan-sim1", "metric": 1, "weight": 1 },
        { "wan": "wan-sim2", "metric": 2, "weight": 1 }
      ],
      "lastResort": "unreachable",
      "stickiness": { "mode": "connection", "timeoutSec": 600 }
    }
  ],
  "vpn": {
    "subscriptions": [
      {
        "id": "sub-main", "name": "اشتراک اصلی", "enabled": true,
        "source": { "type": "url", "secretRef": "sub-main-url" },
        "refreshIntervalSec": 21600,
        "fetchVia": "direct",
        "includeNameRegex": null, "excludeNameRegex": null,
        "protocols": ["vless", "vmess", "trojan", "ss", "hysteria2", "tuic"]
      }
    ],
    "groups": [
      {
        "id": "vpn-auto", "name": "خودکار", "type": "urltest",
        "fromSubscriptions": ["sub-main"],
        "healthUrl": "https://www.gstatic.com/generate_204",
        "intervalSec": 300, "toleranceMs": 80,
        "onAllDown": "block"
      },
      {
        "id": "vpn-manual", "name": "دستی", "type": "selector",
        "fromSubscriptions": ["sub-main"],
        "selectedNodeKey": null,
        "onAllDown": "block"
      }
    ]
  },
  "groups": [
    {
      "id": "grp-family", "name": "خانواده",
      "defaultEgress": { "type": "vpnGroup", "ref": "vpn-auto" },
      "limits": { "downKbit": 0, "upKbit": 0, "dailyBytes": 0, "monthlyBytes": 0 },
      "parentalProfile": "par-kids"
    },
    {
      "id": "grp-guest", "name": "مهمان",
      "defaultEgress": { "type": "wanPolicy", "ref": "wp-balanced" },
      "limits": { "downKbit": 20000, "upKbit": 5000, "dailyBytes": 5368709120, "monthlyBytes": 0 },
      "parentalProfile": null
    }
  ],
  "devices": [
    {
      "id": "dev-tv", "name": "تلویزیون", "group": "grp-family",
      "mac": "aa:bb:cc:dd:ee:01", "ipv4": "192.168.1.50", "ipv6": null,
      "blocked": false,
      "limits": { "downKbit": null, "upKbit": null, "dailyBytes": null, "monthlyBytes": null },
      "egressOverride": null,
      "parentalOverride": null
    },
    {
      "id": "dev-kid-tablet", "name": "تبلت بچه", "group": "grp-family",
      "mac": "aa:bb:cc:dd:ee:02", "ipv4": "192.168.1.51", "ipv6": null,
      "blocked": false,
      "limits": { "downKbit": 10000, "upKbit": null, "dailyBytes": 2147483648, "monthlyBytes": null },
      "egressOverride": null,
      "parentalOverride": null
    }
  ],
  "rules": [
    {
      "id": "rule-bank-direct", "enabled": true,
      "match": { "device": null, "group": null, "domainSuffixes": ["ir"], "dstCidrs": [], "protocol": null, "dstPorts": [] },
      "action": { "type": "wanPolicy", "ref": "wp-failover" }
    },
    {
      "id": "rule-tv-vpn", "enabled": true,
      "match": { "device": "dev-tv", "group": null, "domainSuffixes": [], "dstCidrs": [], "protocol": null, "dstPorts": [] },
      "action": { "type": "vpnGroup", "ref": "vpn-manual" }
    }
  ],
  "qos": {
    "enabled": true,
    "perWan": [
      { "wan": "wan-sim1", "downKbit": 45000, "upKbit": 18000, "qdisc": "cake", "perHostFairness": true },
      { "wan": "wan-sim2", "downKbit": 0, "upKbit": 0, "qdisc": "cake", "perHostFairness": true }
    ]
  },
  "quota": {
    "resetDayOfMonth": 1,
    "countDirections": "both",
    "onExhausted": "throttle",
    "throttleDownKbit": 512, "throttleUpKbit": 256,
    "warnAtPct": [80, 95]
  },
  "parental": {
    "profiles": [
      {
        "id": "par-kids", "name": "بچه‌ها",
        "schedule": [
          { "days": ["sat", "sun", "mon", "tue", "wed"], "allow": [["07:00", "21:00"]] },
          { "days": ["thu", "fri"], "allow": [["08:00", "22:30"]] }
        ],
        "blockedCategories": ["adult", "gambling"],
        "safeSearch": true,
        "pause": { "paused": false, "until": null }
      }
    ]
  },
  "dns": {
    "enforce": true,
    "rebindProtection": true,
    "classes": [
      {
        "id": "dns-iran", "match": { "domainSuffixes": ["ir"], "ruleSets": ["iran-hosted"] },
        "upstreams": [{ "type": "plain", "address": "10.202.10.10" }],
        "egress": { "type": "wanPolicy", "ref": "wp-failover" },
        "onEgressDown": "failClosed"
      },
      {
        "id": "dns-global", "match": { "domainSuffixes": [], "ruleSets": [] },
        "upstreams": [{ "type": "doh", "url": "https://dns.example/dns-query" }],
        "egress": { "type": "vpnGroup", "ref": "vpn-auto" },
        "onEgressDown": "failClosed"
      }
    ],
    "blockedDomains": [],
    "cacheTtlMaxSec": 3600
  },
  "firewall": {
    "blocks": [],
    "forwards": [
      { "id": "fwd-1", "wan": "wan-sim1", "protocol": "tcp", "port": 8080, "device": "dev-tv", "toPort": 80 }
    ]
  }
}
```

نکته‌های مثال: `revision` شمارندهٔ یکنواخت سند است (برای optimistic concurrency، بخش ۹)؛ `limits` با `null` یعنی ارث از گروه و `0` یعنی نامحدود؛ در `wan-sim2` باندهای `[3,7]` انتخابِ نمونهٔ کاربرند، نه پیش‌فرض فریمور؛ resolver و DoH نمونه placeholder هستند و نباید به‌عنوان پیش‌فرض محصول خوانده شوند. `INFERRED`

---

## ۶) مشخصات هر زیرسیستم

### ۶٫۱) Multi-WAN: failover و load-balance

- `mode`: یکی از `failover` (فقط کمترین metric سالم)، `weighted` (هم‌metricها با weight، per-connection)، `latency` (کمترین RTT اندازه‌گیری‌شده با هیسترزیس)، `strict` (فقط member اول؛ بقیه حتی در خرابی هم استفاده نمی‌شوند — معادل forced در schema 2). نگاشت از schema 2: `failover/weighted/strict/latency` همان چهار حالت موجودند `CONFIRMED`؛ در schema 3 این حالت روی هر `wanPolicy` است، نه یک تنظیم سراسری، تا گروه مهمان balanced و تلویزیون failover هم‌زمان ممکن باشد. `INFERRED`
- توزیع **per-connection** است، نه per-packet؛ per-packet روی دو مسیر سلولی با RTT متفاوت reordering و افت TCP می‌دهد. `STRONGLY_SUPPORTED`
- `stickiness.mode`: `off` / `connection` (conntrack mark) / `srcHash` (hash قطعی مبدأ، PCCمانند). چسبندگی برای بانک/پرداخت لازم است چون تغییر IP خروجی CGNAT جلسه را می‌شکند؛ failover بدون تانل «seamless» نیست و سند/UI نباید چنین ادعایی کنند. `STRONGLY_SUPPORTED`
- `health`: پروب چندنوعی (icmp/dns/tcp) و چندمقصدی با `downAfter/upAfter` جدا (failover سریع، failback کند) و آستانهٔ `degraded` جدا از down. پروب باید WAN-pinned باشد وگرنه WAN مرده از WAN سالم پروب می‌خورد و سالم دیده می‌شود. جزئیات الگوریتم در سند failover پژوهشی پروژه آمده؛ این‌جا فقط جای پارامترها در اسکیما مشخص می‌شود. `INFERRED`
- `lastResort`: `unreachable` (پیش‌فرض امن: خطای سریع) / `blackhole` / `default`. وقتی همهٔ memberها down هستند، رفتار باید صریح و انتخاب کاربر باشد، نه حدس renderer. `CONFIRMED` (وجود این گزینه در mwan3) / پیش‌فرض ما `INFERRED`
- اعتبارسنجی معنایی: member تکراری ممنوع؛ policy بدون member ممنوع؛ در `weighted` دست‌کم دو member هم‌metric لازم است وگرنه هشدار «عملاً failover است»؛ ارجاع به WAN غیرفعال هشدار است نه خطا (کاربر ممکن است موقت خاموش کرده باشد) ولی policyای که همهٔ memberهایش غیرفعال‌اند خطاست. `INFERRED`

### ۶٫۲) سلولی و قفل باند/سلول — قابل تنظیم توسط کاربر

اصل حاکم (الزام ثبت‌شدهٔ پروژه): قفل باند/سلول تنظیم پنل است، مثل فریمور استوک؛ هیچ ترکیبی هاردکد نمی‌شود؛ بازگشت به Auto همیشه یک کلیک است. `CONFIRMED`

- `bandLock.mode`: `auto` (پیش‌فرض کارخانه؛ لیست باندها خالی و بی‌اثر) یا `manual` (فقط باندهای انتخاب‌شده مجازند). در `manual` لیست خالی خطاست (یعنی قطع کامل پوشش). باندها عدد صحیح‌اند (LTE: مثل 1,3,7,8,20,28,40,41,42؛ NR: مثل 1,3,7,28,41,78) ولی **مجموعهٔ مجاز از capability مودم/سیم خوانده می‌شود**، نه از لیست ثابت در اسکیما؛ اسکیما فقط بازهٔ معقول (۱ تا ۹۹۹) را چک می‌کند و capability-check در لایهٔ اعتبارسنجی ۴ (بخش ۷) انجام می‌شود. `INFERRED`؛ فهرست باند واقعی D5H/X28 و دستور AT/API آن‌ها `UNKNOWN`.
- `cellLock`: `off` یا `manual` با `pci` + (`earfcn` برای LTE یا `nrarfcn` برای NR). انتخاب از فهرست سلول‌های همسایهٔ مشاهده‌شده در UI انجام می‌شود، نه ورود دستی کور؛ ولی اسکیما ورود دستی را هم می‌پذیرد (کاربر حرفه‌ای). قفل سلول بدون قفل باند متناظر هشدار می‌گیرد. `INFERRED`
- `rat`: `auto`/`lte`/`nr`/`lte+nr`؛ `caMode`: `auto`/`off`/`manual` (ترکیب‌های CA فقط از باندهای انتخاب‌شده و فقط ترکیب پشتیبانی‌شدهٔ مودم نمایش داده می‌شود). `INFERRED`؛ پشتیبانی واقعی CA combo روی هر دو مودم `UNKNOWN`.
- پریست‌ها (مثل «ایران — B3+B7») **در اسکیما وجود ندارند**؛ پریست فقط در UI لیست باند را پر می‌کند و بعد از آن کاربر آزادانه تغییرش می‌دهد. این‌طوری پریست هرگز به قفل تبدیل نمی‌شود. `INFERRED`
- اعمال تغییر سلولی پرریسک‌ترین اعمال است (ممکن است خودِ اتصال مدیریت/اینترنت قطع شود): حتماً با confirmed-commit و بازگشت خودکار اگر ثبت سلولی/دیتا در مهلت برنگشت؛ قبل از اعمال، UI سیگنال فعلی (RSRP/RSRQ/SINR) و بعد از اعمال مقدار جدید را نشان می‌دهد. هشدار پوشش («این باند شاید در منطقهٔ شما نباشد») هشدار است، نه منع؛ انتخاب نهایی با کاربر است. `INFERRED`
- مرز LAB: تا بسته‌شدن گیت‌های ریکاوری/شواهد سخت‌افزاری، renderer سلولی فقط dry-run است و هیچ دستور واقعی به مودم نمی‌فرستد. `CONFIRMED` (قانون LAB_ONLY پروژه)

### ۶٫۳) دستگاه، گروه و سیاست per-device

- هویت دستگاه: `mac` + IP ثابت رزرو‌شده (`ipv4` و اختیاری `ipv6`)؛ هر دو یکتا در سند. هشدار صریح UI: MAC randomization گوشی‌ها هویت را می‌شکند؛ دستگاه ناشناخته طبق `system.unknownDevices` (`allow`/`block`، موجود در schema 2 `CONFIRMED`) رفتار می‌کند و کاربر می‌تواند آن را به دستگاه شناخته‌شده تبدیل کند. `INFERRED`
- ارث‌بری: `device.limits.* = null` یعنی از گروه؛ گروه `0` یعنی نامحدود. `egressOverride` دستگاه بر `defaultEgress` گروه مقدم است، ولی قانون صریح `rules` بر هر دو مقدم است (بخش ۶٫۷). `INFERRED`
- `blocked: true` یعنی قطع کامل ترافیک دستگاه (به‌جز شاید DNS/DHCP محلی برای نمایش صفحهٔ اطلاع‌رسانی — تصمیم renderer، ولی رفتار باید در تست مشخص شود). `INFERRED`

### ۶٫۴) VPN و اشتراک (subscription)

- `subscriptions[].source.type`: `url` (با `secretRef`؛ خود URL هرگز در سند/لاگ/diff نمی‌آید)، `file` (آپلود کاربر)، `manual` (نودهای دستی در خزانهٔ اسرار). `fetchVia`: `direct` یا یک vpnGroup دیگر (اشتراکِ داخل اشتراک)؛ چرخهٔ وابستگی (A از B و B از A) خطای اعتبارسنجی است. `INFERRED`
- پروتکل‌های پذیرفته‌شده همان مجموعهٔ پارسر موجود پروژه است: `vless, vmess, trojan, ss, hysteria2, tuic` و قالب ورودی خط‌های URI با امکان base64 کلی. `CONFIRMED` (پارسر LAB موجود) — پشتیبانی واقعی هر پروتکل در هستهٔ انتخابی روی D5H/X28 `UNKNOWN` و باید capability-check شود.
- **نودها در سند کانفیگ نیستند.** خروجی parse اشتراک یک snapshot جدا (`nodes snapshot` با hash محتوا و زمان fetch) است؛ سند فقط اشتراک و گروه را نگه می‌دارد. دلیل: refresh اشتراک نباید revision کانفیگ کاربر را عوض کند یا rollback سیاست را به نودهای قدیمی گره بزند. هویت نود برای selector دستی با `nodeKey` = hash پایدار (پروتکل+هاست+پورت+اعتبارنامهٔ هش‌شده) است، نه نام نمایشی که ارائه‌دهنده هر بار عوض می‌کند؛ اگر نود انتخاب‌شده در refresh حذف شد، گروه به رفتار `onAllDown`/انتخاب خودکار برمی‌گردد و UI اطلاع می‌دهد، بی‌صدا نود دیگری انتخاب نمی‌شود. `INFERRED`
- `groups[].type`: `selector` (دستی)، `urltest` (کمترین تأخیر با `toleranceMs` ضد flap)، `fallback` (اولین سالم به ترتیب)، `load-balance` (توزیع اتصال بین نودها). این چهارگانه الگوی mihomo/sing-box است. `REPORTED` نکتهٔ صادقانه: urltest فقط رسیدن به همان URL تست را ثابت می‌کند، نه سلامت همهٔ مقصدها. `REPORTED`
- `onAllDown`: `block` (fail-closed؛ پیش‌فرض برای گروهی که کاربر انتظار VPN دارد) یا `direct` (fail-open). این انتخاب باید به‌ازای هر گروه صریح باشد؛ پیش‌فرض سراسری پنهان ممنوع، چون نشت ترافیکِ موردانتظار-VPN به direct دقیقاً همان خطایی است که کاربر نمی‌بیند. `INFERRED`
- refresh ناموفق (شبکه/parse) هرگز snapshot سالم قبلی را پاک نمی‌کند؛ فقط سن snapshot در UI نشان داده می‌شود. سقف اندازهٔ پاسخ اشتراک و سقف تعداد نود (پیشنهاد: ۲MiB / ۵۰۰ نود) ضد پاسخ خراب/بدخواه لازم است. `INFERRED`
- متادیتای اشتراک (حجم باقی‌مانده/انقضا از هدر پاسخ) اگر ارائه‌دهنده بفرستد در observed نمایش داده می‌شود، نه در کانفیگ؛ قالب آن استاندارد واحدی ندارد. `REPORTED`/`UNKNOWN`

### ۶٫۵) QoS و quota

- دو لایهٔ جدا: (الف) **shaping لینک** به‌ازای هر WAN (`qos.perWan`): نرخ شکل‌دهی کمی زیر نرخ واقعی اندازه‌گیری‌شده، qdisc پیش‌فرض پیشنهادی CAKE با per-host fairness (`dual-srchost`/`dual-dsthost` + nat) تا یک دستگاه با جریان‌های زیاد سهم بقیه را نبلعد؛ این الگوی SQM/CAKE در OpenWrt است. `REPORTED` (ب) **سقف سخت** per-group/per-device (`limits.downKbit/upKbit`).
- تعارض شناخته‌شده: CAKE سراسری و سقف سخت سلسله‌مراتبی (HTB) با هم ساده ترکیب نمی‌شوند؛ renderer یا باید درخت HTB با برگ‌های CAKE/fq_codel بسازد یا سقف‌ها را با policer جدا اعمال کند. اسکیما هر دو را نگه می‌دارد و انتخاب مکانیزم با renderer + تست است؛ پشتیبانی CAKE در کرنل 4.19 فروشندهٔ D5H/X28 `UNKNOWN` و fallback به fq_codel/htb باید در capability مشخص شود. `INFERRED`/`UNKNOWN`
- `downKbit: 0` در perWan یعنی shaping خاموش برای آن WAN (نه نرخ صفر). نرخ shaping بزرگ‌تر از نرخ واقعی لینک، bufferbloat را برمی‌گرداند؛ UI باید نرخ اندازه‌گیری‌شده را پیشنهاد دهد، نه عدد تبلیغاتی اپراتور. `REPORTED`
- quota: سقف `dailyBytes/monthlyBytes` در گروه/دستگاه + سیاست سراسری `quota` (روز reset ماهانه، جهت شمارش، کنش هنگام اتمام: `block`/`throttle`/`notifyOnly`، آستانه‌های هشدار). شمارش روی ترافیک LAN↔WAN است؛ اینکه سربار VPN/tunnel شمرده شود یا نه باید صریح و مستند باشد (پیشنهاد: ترافیک رمزنگاری‌شدهٔ روی WAN شمرده شود، چون حجم سیم‌کارت همان را کم می‌کند). `INFERRED`
- quota گروه و دستگاه هر دو اعمال می‌شوند (هر کدام زودتر تمام شد)؛ UI باید نشان دهد کدام سقف فعال شده. reset روزانه/ماهانه با `timeZone` سند حساب می‌شود، نه UTC. `INFERRED`

### ۶٫۶) کنترل والدین (parental)

- پروفایل جدا از گروه است و گروه/دستگاه به آن ارجاع می‌دهد تا یک پروفایل روی چند گروه بنشیند. برنامهٔ هفتگی با بازه‌های مجاز per-day؛ بازهٔ عبوری از نیمه‌شب (مثل ۲۲:۰۰ تا ۰۶:۰۰) باید صریح پشتیبانی و تست شود (در schema 2 ساعت دستگاه همین منطق wrap را داشت `CONFIRMED`).
- `blockedCategories` به فهرست دامنه/دستهٔ بیرونی وابسته است؛ اسکیما فقط نام دسته را نگه می‌دارد و منبع فهرست و به‌روزرسانی‌اش بیرون از سند است. دقت دسته‌بندی و پوشش فارسی/ایرانی آن `UNKNOWN` و UI نباید وعدهٔ قطعی بدهد.
- `pause` با `until` (override موقت با انقضای خودکار)؛ pause بدون انقضا یعنی تا اطلاع ثانوی ولی در UI با نشان واضح. override موقت نباید برنامهٔ اصلی را بازنویسی کند. `INFERRED`
- اجرای parental سه نقطه دارد و هر سه باید در renderer هماهنگ باشند: DNS (دسته/دامنه)، فایروال (برنامهٔ زمانی/pause)، و quota/QoS اگر سقف جدا دارد. فقط DNS کافی نیست (DoH/DoT بیرونی و IP مستقیم دورش می‌زنند)؛ `dns.enforce` و بستن خروجی 53/853 مستقیم برای گروه parental بخشی از همین سیاست است. `INFERRED`

### ۶٫۷) ترتیب اولویت سیاست (precedence) — قطعی و قابل تست

برای هر جریان جدید، تصمیم خروجی دقیقاً با این ترتیب گرفته می‌شود و renderer حق جابه‌جایی ندارد:

1. `device.blocked` یا pause/برنامهٔ parental فعال یا quota تمام‌شده با کنش block ← **block**
2. اولین قانون منطبق در `rules` (به ترتیب آرایه) ← کنش همان قانون
3. `device.egressOverride`
4. `group.defaultEgress`
5. پیش‌فرض سراسری: اولین `wanPolicy` با id مشخص‌شده در `system` (اگر هیچ‌کدام نبود، خطای اعتبارسنجی؛ «حدس renderer» ممنوع)

سقف سرعت مؤثر = کمینهٔ سقف‌های غیرصفرِ دستگاه و گروه (با ارث null)؛ quota مؤثر = هر دو سقف با هم. تعارض قانون با parental: parental برنده است (قانون VPN نباید ساعت خواب را دور بزند). `INFERRED` — این جدول باید عیناً به تست واحد تبدیل شود (تسک ۵).

### ۶٫۸) DNS تقسیم‌شده (split DNS)

- کلاس‌های مرتب first-match بر اساس پسوند دامنه و/یا rule-set نام‌دار (مثل `iran-hosted`)؛ هر کلاس: upstreamها (plain/DoT/DoH)، **مسیر خروجی upstream** (`egress`: مستقیم از wanPolicy یا داخل vpnGroup) و رفتار هنگام down بودن خروجی (`failClosed`/`failOpen`). انتخاب resolver بدون پین‌کردن مسیر خروجی نشتی دارد؛ هر دو با هم در اسکیما هستند. `INFERRED` بر پایهٔ پژوهش DNS پروژه.
- مکانیزم مرجع: conditional forwarding در dnsmasq (`server=/domain/upstream`، دامنهٔ خاص‌تر مقدم است) و حفاظت rebinding (`--stop-dns-rebind` با استثنای دامنه‌ای `--rebind-domain-ok`). `CONFIRMED` (راهنمای dnsmasq) استثنای rebinding فقط دامنه‌ای است؛ خاموش‌کردن کلی آن در اسکیما وجود ندارد.
- کلاس پیش‌فرض (catch-all) اجباری و آخرین کلاس است؛ نبودنش خطای اعتبارسنجی است تا هیچ پرس‌وجویی بی‌مسیر نماند. دامنه‌های محلی (`.lan`، `home.arpa`، reverse خصوصی) هرگز به upstream نمی‌روند و این رفتار ثابت renderer است، نه گزینهٔ کاربر. `INFERRED`
- `dns.enforce: true` یعنی هدایت/بستن DNS مستقیم دستگاه‌ها (53 و 853) به resolver محلی؛ DoH روی 443 را نمی‌شود کامل بست و UI نباید ادعای «ضد نشت قطعی» کند. `INFERRED`/`UNKNOWN` (پوشش فهرست DoHهای شناخته‌شده)
- هنگام تعویض مسیر پیش‌فرض (failover/VPN) کش DNS باید flush یا TTLها کوتاه شوند، وگرنه پاسخ کهنه مسیر قبلی را نگه می‌دارد؛ `cacheTtlMaxSec` سقف آن است. `INFERRED`

### ۶٫۹) فایروال

- `blocks`: دستگاه/گروه + پروتکل/پورت/مقصد CIDR (گسترش مدل schema 2 که device/protocol/port/destination داشت `CONFIRMED`)؛ دست‌کم یک شرط لازم است (قانون «همه‌چیز را ببند» از این راه ساخته نمی‌شود).
- `forwards`: WAN + پروتکل + پورت بیرونی → دستگاه + پورت داخلی؛ یکتایی (wan, protocol, port). هشدار اجباری UI: پشت CGNAT اپراتور، port-forward ورودی معمولاً کار نمی‌کند؛ اسکیما آن را نگه می‌دارد ولی renderer/UI نباید موفقیت را تضمین کنند. `STRONGLY_SUPPORTED` (واقعیت CGNAT) / وضعیت هر اپراتور ایران `UNKNOWN`.
- پیش‌فرض ورودی از WAN: drop؛ هیچ فیلدی در اسکیما برای «بازکردن مدیریت از WAN» وجود ندارد و اضافه‌کردنش نیازمند بازبینی امنیتی جداست. `INFERRED`

---

## ۷) اعتبارسنجی — پنج لایه، خطای پایدار

| لایه | چه چیزی | مثال خطا |
|---|---|---|
| L0 نحو | JSON سالم، سقف بایت، بدون کلید تکراری | `INVALID_JSON` |
| L1 اسکیما | تایپ، بازه، enum، کلید ناشناخته، سقف تعداد | `INVALID_WAN`, `UNKNOWN_KEY` |
| L2 معنایی | ارجاع موجود، یکتایی id/MAC/IP/forward، چرخهٔ اشتراک، catch-all DNS، لیست باند خالی در manual | `UNKNOWN_GROUP`, `DUPLICATE_ADDRESS` |
| L3 سیاست | تعارض/سایه‌افتادن قانون، policy بی‌member سالم، quota منفیِ معنایی، برنامهٔ parental خالی | `SHADOWED_RULE` (هشدار)، `EMPTY_POLICY` |
| L4 capability | باند/CA/پروتکل VPN/qdisc پشتیبانی‌شده روی همین مودم و کرنل | `UNSUPPORTED_BAND`, `BOND_UNSUPPORTED` |
| L5 رندر خشک | خروجی هر renderer با ابزار خودش چک شود (`nft -c -f`، `dnsmasq --test`، چک کانفیگ هستهٔ VPN) | `RENDER_CHECK_FAILED` |

- کد خطا پایدار و ماشین‌خوان است (الگوی schema 2: `ValueError` با کد ثابت `CONFIRMED`)؛ پیام فارسی/انگلیسی و مسیر فیلد (`$.devices[2].group`) جدا از کد برمی‌گردد تا UI دقیقاً همان فیلد را نشان دهد. خطای L0–L2 همه با هم گزارش می‌شوند (نه یکی‌یکی)، ولی L4/L5 بعد از سالم‌بودن لایه‌های قبل. `INFERRED`
- **هشدار ≠ خطا:** هشدار (قانون سایه‌افتاده، WAN غیرفعال در policy، قفل سلول بدون باند، shaping بالاتر از نرخ اندازه‌گیری‌شده) اعمال را متوقف نمی‌کند ولی در diff/تأیید نهایی نمایش داده می‌شود و در لاگ تراکنش می‌نشیند. `INFERRED`
- اعتبارسنجی pure است: بدون دسترسی شبکه/سخت‌افزار، روی candidate و در CI با همان کد اجرا می‌شود؛ فقط L4 به capability snapshot دستگاه نیاز دارد و آن snapshot هم ورودی صریح است، نه خواندن پنهانی از سیستم. `INFERRED` (ادامهٔ الگوی pure در schema 2 `CONFIRMED`)
- `nft -c -f` فایل را parse و در کرنل validate می‌کند بدون اعمال؛ و `nft -f` کل فایل را در یک تراکنش کرنلی اعمال می‌کند (یا همه یا هیچ). `REPORTED` همین الگو برای هر renderer لازم است: چک خشک قبل از اعمال واقعی.

---

## ۸) نسخه‌بندی و مهاجرت

- `schema` عدد صحیح یکنواخت است (نه semver)؛ هر تغییر ناسازگار یا معنایی = شمارهٔ جدید. فیلد جدیدِ اختیاری با پیش‌فرض امن می‌تواند در همان شماره اضافه شود فقط اگر renderer قدیمی با نادیده‌گرفتنش رفتار خطرناک نسازد — و چون شیءها بسته‌اند، نرم‌افزار قدیمی سند جدید را رد می‌کند؛ پس در عمل هر فیلد جدید هم شمارهٔ جدید می‌خواهد، مگر داخل `extensions`. `INFERRED`
- مهاجرت زنجیره‌ای و یک‌طرفه است: `migrate_1_to_2`, `migrate_2_to_3`, … هر تابع pure، با تست fixture از سند واقعی نسخهٔ قبل. نمونهٔ موجود: مهاجرت phase-6B به schema 2 در کد فعلی، از جمله تبدیل قانون vpn بی‌تانل به block برای حفظ معنا. `CONFIRMED`
- مهاجرت 2→3 مشخصاً: `wan{mode,weights,enabled,order}` به `wans[]` + یک `wanPolicy`؛ شماره‌های عددی گروه/دستگاه/تانل به id رشته‌ای (`grp-1`, `dev-1`)؛ `hours:[start,end]` دستگاه به پروفایل parental یا برنامهٔ دستگاه؛ `utcOffsetMinutes:210` به `timeZone:"Asia/Tehran"` فقط وقتی offset دقیقاً ۲۱۰ است وگرنه با هشدار به نزدیک‌ترین منطقهٔ زمانی/offset ثابت نگه داشته می‌شود؛ `dns.upstreams` به کلاس catch-all؛ `vpn.tunnels[]` به subscription دستی + گروه selector. هر تبدیلِ ازدست‌دهندهٔ معنا باید در گزارش مهاجرت به کاربر گفته شود، نه بی‌صدا. `INFERRED`
- قبل از مهاجرت، نسخهٔ خام سند قبلی با نام `config.schema<N>.bak` نگه داشته می‌شود؛ مهاجرت ناموفق = ماندن روی سند و نرم‌افزار قبلی، نه سند نیمه‌مهاجرت‌کرده. downgrade خودکار وجود ندارد؛ برگشت فقط با restore بکاپ و نرم‌افزار هم‌نسخه. `INFERRED`
- import/export: export پیش‌فرض بدون اسرار (`secretRef`ها به‌صورت «تنظیم‌نشده» صادر می‌شوند)؛ export با اسرار فقط با رمزگذاری و هشدار صریح. import همیشه از L0 تا L5 رد می‌شود و به‌صورت candidate می‌نشیند، هرگز مستقیم running نمی‌شود. `INFERRED`
- `revision` با هر confirm موفق یکی زیاد می‌شود و در بکاپ/لاگ می‌نشیند؛ دو ویرایش هم‌زمان از دو تب/کاربر با مقایسهٔ revision حل می‌شود: دومی خطای `STALE_REVISION` می‌گیرد و diff را می‌بیند، بی‌صدا روی اولی نمی‌نویسد. `INFERRED`

---

## ۹) اعمال اتمیک و بازگشت (apply/rollback)

### ۹٫۱) ماشین حالت تراکنش

```
candidate ──validate L0-L4──▶ validated ──render dry-run L5──▶ rendered
    │                                                        │
    │                                              apply (ترتیب §۹٫۲)
    │                                                        ▼
    └──── discard ◀── هر خطا ── applied-unconfirmed ──health OK + confirm کاربر/خودکار──▶ running = startup
                                      │
                                      └── timeout / health fail / cancel ──▶ rollback به running قبلی
```

- confirmed-commit الگوی NETCONF است: اعمال موقت، و اگر تأیید در مهلت (`confirmTimeoutSec`، پیش‌فرض پیشنهادی ۹۰ ثانیه) نرسد بازگشت خودکار. `CONFIRMED` (الگو) / عدد `INFERRED` همین ایده در LuCI/OpenWrt با rollback زمان‌دار اعمال می‌شود. `CONFIRMED`
- برای تغییرهای کم‌ریسک (نام دستگاه، quota) confirm خودکار بعد از health-check کافی است؛ برای تغییرهای پرریسک (باند/سلول، IP LAN، DNS enforce، خاموش‌کردن WAN) تأیید صریح کاربر در UI لازم است و مهلت از لحظهٔ اعمال شروع می‌شود. طبقه‌بندی ریسک از diff حساب می‌شود، نه از ادعای UI. `INFERRED`

### ۹٫۲) ترتیب اعمال و جبران (compensation)

تراکنش چندسرویسی واقعاً اتمیک نیست؛ پس ترتیب + جبرانِ ازپیش‌نوشته‌شده لازم است:

1. snapshot از running فعلی (سند + خروجی رندرها + وضعیت مودم) نگه دار.
2. رندر همهٔ خروجی‌ها در دایرکتوری موقت؛ L5 چک خشک همه.
3. اعمال به ترتیب: فایروال/routing (nft یک تراکنش) ← tc/QoS ← DNS ← هستهٔ VPN ← سلولی (آخر، چون ممکن است اتصال را قطع کند).
4. health-check: DNS محلی پاسخ می‌دهد، دست‌کم یک مسیر خروجی سالم است (یا دقیقاً همان وضعیتی که candidate خواسته)، پنل از LAN در دسترس است، برای سلولی ثبت شبکه برگشته است.
5. confirm: نوشتن اتمیک سند startup (بخش ۹٫۳)، افزایش revision، پاک‌کردن snapshot بعد از مهلت.
6. هر خطا/timeout: اعمال معکوس snapshot با همان ترتیب وارونه؛ اگر rollback هم شکست خورد، وضعیت `degraded` با آلارم UI و تلاش دوره‌ای — هرگز سکوت.

`INFERRED` — ترتیب دقیق و health-check هر renderer باید در netns تست شود (تسک ۷).

### ۹٫۳) نوشتن اتمیک فایل و قطع برق

الگوی استاندارد: نوشتن در فایل موقتِ همان دایرکتوری، `fsync` فایل، `rename` اتمیک روی مقصد، `fsync` دایرکتوری؛ crash در هر نقطه یا نسخهٔ کامل قبلی را می‌گذارد یا نسخهٔ کامل جدید را. `STRONGLY_SUPPORTED` (رفتار POSIX rename/fsync)

- همین الگو برای سند کانفیگ، خزانهٔ اسرار، snapshot نودها و checkpoint quota.
- هنگام boot: اگر سند startup خراب/ناقص بود، آخرین بکاپ سالم (`config.prev.json`) بارگذاری و رویداد در UI اعلام می‌شود؛ اگر هر دو خراب بودند، پیش‌فرض کارخانهٔ امن (WAN auto، بدون VPN، DNS محلی، مدیریت فقط LAN) — هرگز boot-loop روی کانفیگ خراب. `INFERRED`
- فلش و overlay: پرشدن overlay یعنی commit هم شکست می‌خورد؛ قبل از نوشتن، فضای آزاد چک و خطای `NO_SPACE` صریح برگردانده می‌شود، نه نوشتن نصفه. رفتار واقعی overlay روی D5H/X28 `UNKNOWN`.

### ۹٫۴) هم‌زمانی و قفل

یک قفل تراکنش سراسری (فقط یک apply در هر لحظه) + `revision` برای ویرایش. refresh اشتراک و checkpoint quota تراکنش کانفیگ نیستند و نباید قفل apply را بگیرند، ولی تعویض snapshot نودها هم اتمیک (rename) است و اگر گروه VPN فعال از آن استفاده می‌کند، reload هستهٔ VPN از مسیر همان health-check رد می‌شود. `INFERRED`

---

## ۱۰) امنیت و حریم خصوصی مدل

- سند کانفیگ حاوی نقشهٔ خانه است (دستگاه‌ها، ساعت خواب بچه‌ها، گروه‌ها)؛ export و بکاپ و لاگ باید با همین حساسیت رفتار کنند: لاگ تراکنش فقط idها و کدها را دارد، نه نام دستگاه/دامنه/URL اشتراک. `INFERRED`
- هیچ فیلدی برای اجرای دستور دلخواه، اسکریپت، یا regex نامحدود در مسیر داده وجود ندارد؛ regex نام نود اشتراک سقف طول و timeout دارد (ReDoS). دامنه/CIDR/IP با parser واقعی اعتبارسنجی می‌شوند، نه regex دست‌سازِ شل. در schema 2 هم نرمال‌سازی IP/CIDR با `ipaddress` انجام می‌شود. `CONFIRMED` (الگو)
- renderer خروجی را از دادهٔ اعتبارسنجی‌شده می‌سازد و هرگز رشتهٔ کاربر را مستقیم داخل فرمان شل نمی‌گذارد (تزریق فرمان). تست تزریق برای نام دستگاه/دامنه/نام نود اجباری است. `INFERRED`

---

## ۱۱) ریسک‌ها و ناشناخته‌ها

| مورد | برچسب | اثر روی مدل |
|---|---|---|
| دستور/API قفل باند و سلول روی D5H و X28، فهرست باند و CA combo واقعی | `UNKNOWN` | capability-check و renderer سلولی تا شواهد سخت‌افزاری dry-run می‌مانند |
| CAKE/htb/nftables کامل روی کرنل 4.19 فروشنده | `UNKNOWN` | qdisc و مکانیزم سقف در اسکیما انتخاب‌پذیر و fallbackدارند |
| RAM/فلش/overlay واقعی هر دو مودم | `UNKNOWN` | سقف تعداد موجودیت و اندازهٔ snapshot محافظه‌کارانه است |
| رفتار CGNAT و امکان port-forward اپراتورهای ایران | `UNKNOWN` | forwards در اسکیما هست، وعدهٔ کارکرد در UI نیست |
| دقت دسته‌بندی parental و فهرست دامنهٔ ایران | `UNKNOWN` | دسته‌ها ارجاع بیرونی‌اند، نه حقیقت داخل سند |
| قالب متادیتای اشتراک (حجم/انقضا) | `REPORTED` | فقط observed، هرگز مبنای تصمیم کانفیگ نیست |
| MAC randomization و هویت دستگاه | `STRONGLY_SUPPORTED` | unknown-device policy و تبدیل دستی به دستگاه شناخته‌شده لازم است |

---

## ۱۲) تسک‌های کدنویس + معیار پذیرش

| # | تسک | معیار پذیرش |
|---|---|---|
| 1 | JSON Schema رسمی schema 3 (همهٔ شیءها بسته) + تولید تایپ/validator از آن | مثال بخش ۵ معتبر است؛ کلید ناشناخته در هر سطح رد می‌شود؛ تست منفی برای هر enum/بازه |
| 2 | validator معنایی L2/L3 pure با کد خطای پایدار و مسیر فیلد | fixtureهای خطا: ارجاع گمشده، id/MAC/IP تکراری، چرخهٔ اشتراک، DNS بدون catch-all، باند manual خالی، قانون سایه‌افتاده (هشدار) |
| 3 | مهاجرت 2→3 + گزارش تبدیل‌های ازدست‌دهنده | fixture سند schema 2 واقعی؛ خروجی معتبر L0–L3؛ مهاجرت دوباره (idempotent روی 3)؛ بکاپ خام قبل از مهاجرت |
| 4 | خزانهٔ اسرار جدا + export redact‌شده | URL اشتراک در سند/diff/لاگ/export پیش‌فرض دیده نمی‌شود؛ مجوز فایل 0600 تست می‌شود |
| 5 | موتور precedence بخش ۶٫۷ به‌صورت تابع pure + جدول تست | هر ۵ سطح و تعارض parental/rule/quota با تست واحد؛ renderer از همان خروجی استفاده می‌کند |
| 6 | rendererهای nft/tc/DNS/VPN با dry-run چک خشک هر کدام | `nft -c` و معادل بقیه در CI؛ خروجی قطعی (deterministic) برای ورودی یکسان؛ تست تزریق رشتهٔ کاربر |
| 7 | تراکنش apply با snapshot، ترتیب، health-check، confirmed-commit و rollback در netns | تزریق خطا در هر مرحله ⇒ بازگشت کامل به running قبلی؛ timeout تأیید ⇒ rollback؛ قطع برق شبیه‌سازی‌شده وسط نوشتن ⇒ سند کامل قبلی یا جدید |
| 8 | قفل باند/سلول در مدل + UI capability-driven (renderer سلولی dry-run تا گیت سخت‌افزار) | پیش‌فرض auto؛ هیچ باند هاردکدی در کد نیست (grep در CI)؛ پریست فقط UI؛ بازگشت به auto یک کلیک؛ اعمال ناموفق شبیه‌سازی‌شده rollback می‌شود |
| 9 | اشتراک: fetch امن با سقف اندازه/نود، snapshot اتمیک، nodeKey پایدار | refresh ناموفق snapshot سالم را نگه می‌دارد؛ حذف نود انتخاب‌شده اطلاع‌رسانی می‌شود؛ refresh revision کانفیگ را عوض نمی‌کند |
| 10 | quota با checkpoint دوره‌ای + reset منطقهٔ زمانی | reboot شبیه‌سازی‌شده حداکثر به اندازهٔ بازهٔ checkpoint از دست می‌دهد؛ reset در مرز ماه با Asia/Tehran درست است |
| 11 | optimistic concurrency با revision | دو ویرایش هم‌زمان: دومی `STALE_REVISION` + diff می‌گیرد؛ هیچ بازنویسی بی‌صدایی نیست |
| 12 | boot امن روی کانفیگ خراب | سند خراب ⇒ بکاپ سالم؛ هر دو خراب ⇒ پیش‌فرض کارخانهٔ امن + اعلام UI؛ بدون boot-loop در تست |

ترتیب پیشنهادی: ۱←۲←۳←۵←۶←۷ ستون فقرات است؛ ۸ و ۹ و ۱۰ روی آن سوار می‌شوند؛ هیچ تسکی مجوز اعمال واقعی روی مودم نمی‌دهد و گیت LAB_ONLY سر جایش است.

---

## ۱۳) منابع (همه بررسی‌شده در 2026-12-26)

1. LuCI UCI API — apply با rollback زمان‌دار، commit/revert/confirm: https://openwrt.github.io/luci/api/modules/luci.model.uci.html
2. JSON Schema 2020-12، `additionalProperties` و بستن شیء: https://www.learnjsonschema.com/2020-12/applicator/additionalproperties/
3. mwan3 (Turris/OpenWrt) — interface/member/metric/weight/policy/rule و `last_resort`: https://wiki.turris.cz/en/howto/multiwan
4. nftables — چک خشک `nft -c -f` و اعمال تراکنشی `nft -f`: https://www.kloudvin.com/article/nftables-stateful-firewall-zones-nat-rulesets/
5. NETCONF (RFC 6241) در مستندات Cisco — candidate/running/startup، validate، confirmed-commit و بازگشت خودکار: https://www.cisco.com/c/en/us/td/docs/dcn/nx-os/nexus9000/106x/programmability/cisco-nexus-9000-series-nx-os-programmability-guide-106x/m-netconf-agent.html
6. جایگزینی اتمیک فایل — temp + fsync + rename + fsync دایرکتوری: https://mercemay.com/articles/mobile-computing/mobile-storage/atomic-file-replacement-and-crash-safety/
7. mihomo proxy-providers — جدایی منبع نود از گروه تصمیم‌گیر و معنای health-check: https://clashclients.com/en_US/clash-blog/mihomo-proxy-providers-filter-health-check-2026.html
8. sing-box — outbound با tag و route rule ارجاع‌دهنده به tag: https://routeharden.com/blog/sing-box-config-reference
9. SQM/CAKE — shaping زیر نرخ واقعی و per-host fairness: https://www.bigiron.cc/guides/fixing-bufferbloat-with-cake-sqm-the-config-that-works
10. راهنمای dnsmasq — conditional forwarding و `--stop-dns-rebind`/`--rebind-domain-ok`: https://manpages.ubuntu.com/manpages/focal/man8/dnsmasq.8.txt
11. Split DNS و conditional forwarding: https://splitdns.guide/

منابع داخلی پروژه (بدون URL عمومی): اسکیمای schema 2 و مهاجرت آن در `hn_config.py`، پارسر اشتراک LAB (`parse.cjs` با پروتکل‌های vless/vmess/trojan/ss/hysteria2/tuic)، سند الزام قفل باند/سلول قابل تنظیم کاربر، و اسناد پژوهشی failover و DNS پروژه. ادعاهای متکی بر این‌ها با `CONFIRMED` مشخص شده‌اند و به معنای اعتبارسنجی روی سخت‌افزار نیستند.
