# مشخصات پیاده‌سازی VPN Kill-Switch برای HomeNet OS

> **وضعیت:** `LAB_ONLY` — فقط آزمایشگاه، بدون ادعای آماده‌بودن برای محصول یا فلش روی دستگاه واقعی
> **دامنه سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28؛ هیچ سخت‌افزار دیگری هدف نیست
> **تاریخ دسترسی به منابع:** 2026-12-26
> **زبان سند:** فارسی، با اصطلاحات فنی انگلیسی در جای لازم
> **نوع سند:** Evidence-first implementation spec برای کدنویس‌ها

---

## ۰. روش شواهد و برچسب‌ها

هر ادعای فنی مهم در این سند یکی از برچسب‌های زیر را دارد:

- `CONFIRMED` — در مستندات رسمی یا رفتار مستندشدهٔ ابزار آمده است.
- `STRONGLY_SUPPORTED` — چند منبع مستقل یا یک منبع رسمی + تجربهٔ پیاده‌سازی هم‌جهت‌اند.
- `REPORTED` — یک منبع ثانویه/تجربی گزارش کرده؛ نیازمند بازتولید در آزمایشگاه ماست.
- `INFERRED` — استنتاج طراحی HomeNet OS از شواهد بالا؛ هنوز روی D5H/X28 ثابت نشده.
- `UNKNOWN` — نمی‌دانیم؛ نباید حدس زده شود و باید با تست یا سند سخت‌افزاری روشن شود.

قاعدهٔ سند:

1. هیچ ادعای `UNKNOWN` نباید مبنای تصمیم برگشت‌ناپذیر شود.
2. هر `INFERRED` باید تست پذیرش متناظر داشته باشد.
3. آدرس‌ها، markها و شمارهٔ جدول‌های این سند **پیشنهاد آزمایشگاهی** هستند، نه مقدار نهایی محصول. `INFERRED`
4. این سند هیچ دستور GitHub، merge، release یا فلش firmware تجویز نمی‌کند. `CONFIRMED` از نظر دامنهٔ همین مأموریت.

---

## ۱. هدف و غیرهدف‌ها

### ۱.۱ هدف

Kill-switch یعنی وقتی ترافیک یک سیاست (policy) قرار است فقط از تونل VPN/proxy عبور کند،
در صورت نبودن تونل، کرش daemon، reboot، reload فایروال، قطع WAN یا تغییر route،
آن ترافیک **drop** شود و هرگز از WAN فیزیکی به‌صورت cleartext خارج نشود.

تعریف عملیاتی:

```text
اگر policy = VPN_ONLY و exit سالم نیست:
    packet -> DROP / unreachable
    packet -> هرگز WAN مستقیم
```

- Kill-switch با split-tunnel یکی نیست؛ split-tunnel عمداً بخشی را مستقیم می‌فرستد و ذاتاً fail-open برای آن بخش است، درحالی‌که kill-switch برای بخش VPN_ONLY باید fail-closed باشد. `STRONGLY_SUPPORTED` — https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/ (accessed 2026-12-26)
- در OpenWrt، kill-switch فقط قاعدهٔ فایروال نیست؛ دو نیمه دارد: نیمهٔ فایروال (جلوگیری از forward به WAN) و نیمهٔ routing (جدولی که خروجی جز تونل ندارد). `REPORTED` — https://fvpn.net/en/blog/openwrt-kill-switch/ (accessed 2026-12-26)
- اگر جدول تونل default خود را از دست بدهد و انتهای آن `unreachable`/`blackhole` نباشد، lookup می‌تواند به جدول main برگردد و بسته از WAN خارج شود. `REPORTED` — https://fvpn.net/en/blog/openwrt-kill-switch/ (accessed 2026-12-26)

### ۱.۲ غیرهدف‌ها

- تضمین ناشناس‌ماندن کاربر در برابر همهٔ fingerprintها: خارج از دامنه است. `INFERRED`
- دورزدن محدودیت‌های شبکهٔ اپراتور روی D5H/X28 بدون شواهد سخت‌افزاری: خارج از دامنه است. `UNKNOWN`
- پشتیبانی از سخت‌افزار غیر از D5H-EA62 و X28: ممنوع در این spec. `CONFIRMED` از نظر دامنهٔ پروژه.
- جایگزینی fw4/OpenWrt firewall با فایروال کاملاً جدا بدون هماهنگی: ممنوع؛ باید با fw4 هم‌زیست شود. `INFERRED`

---

## ۲. مدل تهدید و سناریوهای نشت

نشتی یعنی بسته‌ای که سیاستش VPN_ONLY است، از مسیری غیر از exit تأییدشده خارج شود یا DNS آن از مسیر مستقیم پرسیده شود.

| # | سناریو | نتیجهٔ مطلوب | برچسب |
|---|---|---|---|
| T1 | تونل WireGuard قطع می‌شود ولی رابط هنوز هست | drop، بدون fallback به WAN | `INFERRED` |
| T2 | رابط تونل حذف می‌شود (daemon کرش) | route تونل حذف، ولی `unreachable` باقی بماند؛ drop | `STRONGLY_SUPPORTED` |
| T3 | reboot و قبل از بالا آمدن VPN، کلاینت LAN بسته می‌فرستد | drop از اولین بسته | `INFERRED` |
| T4 | `fw4 reload` قوانین موقت `nft add` را پاک می‌کند | قوانین kill-switch باید persistent و داخل include باشند | `REPORTED` |
| T5 | IPv6 عمومی از ISP هست ولی تونل فقط IPv4 است | IPv6 VPN_ONLY یا از تونل برود یا drop شود | `STRONGLY_SUPPORTED` |
| T6 | کلاینت DNS را مستقیم به 8.8.8.8 / resolver ISP می‌فرستد | redirect/hijack به resolver محلی یا drop | `INFERRED` |
| T7 | DoT/DoQ (پورت 853) مستقیم | برای VPN_ONLY یا از تونل یا drop؛ نه مستقیم | `INFERRED` |
| T8 | ترافیک خود روتر (output) مثل DNS/NTP/update مستقیم می‌رود | طبقه‌بندی جدا؛ فقط bootstrap مجاز مستقیم | `INFERRED` |
| T9 | multi-WAN failover، WAN دوم را انتخاب می‌کند | VPN_ONLY نباید به WAN دوم نشت کند؛ فقط endpoint تونل می‌تواند جابه‌جا شود | `INFERRED` |
| T10 | conntrack قدیمی بعد از قطع تونل، flow را زنده نگه می‌دارد | flowهای VPN_ONLY باید invalid/drop شوند | `INFERRED` |
| T11 | sing-box/Xray کرش می‌کند ولی TUN/TPROXY rule مانده است | drop، نه direct | `INFERRED` |
| T12 | endpoint تونل با DNS حل می‌شود و DNS مستقیم نشت می‌کند | bootstrap محدود و مستند؛ بعد از حل، pin کردن IP در set | `INFERRED` |

شواهد پشتیبان جدول:

- قوانین ad-hoc با `nft add` در هر reload فایروال OpenWrt ممکن است پاک شوند و باید در فایل include پایدار باشند. `REPORTED` — https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/ (accessed 2026-12-26)
- اگر فقط `0.0.0.0/0` route شود و prefix IPv6 از ISP باشد، ترافیک v6 می‌تواند مستقیم از WAN نشت کند. `REPORTED` — https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/ (accessed 2026-12-26)
- جدول persistent nftables که از boot لود می‌شود، قبل از شروع تونل، هنگام reconnect و بعد از کرش هم محافظت می‌کند؛ برخلاف hook وابسته به client. `REPORTED` — https://cryptovpn.cc/answers/linux/nftables-leak-block (accessed 2026-12-26)
- در پیاده‌سازی مرجع OpenWrt به نام detour، هر exit جدول routing جدا با fallback `unreachable` دارد تا با حذف device، کرنل بسته را drop کند حتی اگر daemon نباشد. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)

---

## ۳. اصول طراحی

### اصل ۱ — دفاع دولایه: routing + firewall

هیچ‌یک به‌تنهایی کافی نیست:

```text
Layer A (routing):   policy table فقط default via tunnel + unreachable fallback
Layer B (firewall):  forward/output از LAN/VPN_ONLY به WAN فیزیکی = DROP
```

- فقط firewall: اگر route اشتباه باشد، ممکن است بسته به جدول main برگردد. `REPORTED` — https://fvpn.net/en/blog/openwrt-kill-switch/ (accessed 2026-12-26)
- فقط routing: ترافیک خود روتر و مسیرهای پیش‌بینی‌نشده پوشش داده نمی‌شوند. `INFERRED`
- هر دو لایه باید مستقل تست شوند؛ خاموش‌کردن یکی در تست نباید نشت ایجاد کند، فقط باید دسترس‌پذیری را کم کند. `INFERRED`

### اصل ۲ — Fail-closed پیش‌فرض است، نه گزینهٔ تزئینی

- حالت پیش‌فرض سیاست VPN_ONLY در نبود exit سالم: `BLOCK`. `INFERRED`
- اجازهٔ direct فقط با سیاست صریح `DIRECT_ALLOWED` و ثبت در UI/log ممکن است. `INFERRED`
- در detour هم kill-switch یعنی وقتی هیچ exit سیاست کار نمی‌کند ترافیک block می‌شود و direct فقط گزینهٔ صریح سیاست است. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)

### اصل ۳ — طبقه‌بندی در اولین نقطهٔ ممکن

- بستهٔ LAN در `prerouting` (mangle) طبقه‌بندی و mark می‌شود، قبل از تصمیم routing. `STRONGLY_SUPPORTED`
- nftables می‌تواند با `meta mark set` در chain نوع mangle در prerouting/output mark بگذارد و `ip rule fwmark` آن را به جدول خاص ببرد. `REPORTED` — https://www.valtersit.com/vault/policy-routing-and-nftables-marks-for-multiwan-failover-ee66e1/ (accessed 2026-12-26)
- mark باید در conntrack ذخیره شود تا بسته‌های بعدی flow و replyها سازگار بمانند. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)

### اصل ۴ — خانوادهٔ `inet` برای پوشش هم‌زمان IPv4 و IPv6

- خانوادهٔ `inet` در nftables هر دو IPv4 و IPv6 را در یک جدول پوشش می‌دهد. `CONFIRMED` — https://manpages.debian.org/stretch/nftables/nft.8.en.html (accessed 2026-12-26)
- استفاده از `table inet` با policy drop باعث می‌شود IPv6 خارج از تونل هم به‌صورت پیش‌فرض بسته شود، مگر استثنای صریح داشته باشد. `REPORTED` — https://cryptovpn.cc/answers/linux/nftables-leak-block (accessed 2026-12-26)
- بنابراین جدول اصلی HomeNet باید `inet` باشد، نه فقط `ip`. `INFERRED`

### اصل ۵ — استثناها کم، نام‌دار و قابل شمارش‌اند

هر accept مستقیم باید یکی از این دلایل را داشته باشد:

1. `lo` و ترافیک محلی روتر.
2. LAN محلی (دسترسی به خود روتر/چاپگر/NAS) طبق سیاست صریح.
3. DHCP/DHCPv6 و Neighbor Discovery ضروری.
4. endpoint تونل (IP + پورت مشخص) از WAN.
5. bootstrap محدود: حل نام endpoint، NTP یا captive portal فقط در پنجرهٔ مشخص و با log.

- الگوی مرجع nftables برای host هم همین است: loopback، endpoint تونل، خود تونل، DHCP و LAN مجاز و بقیه drop. `REPORTED` — https://itfromzero.com/en/network-en/configuring-a-vpn-kill-switch-with-nftables-on-linux-completely-prevent-ip-and-dns-leaks.html (accessed 2026-12-26)
- هر استثنا باید counter داشته باشد تا در تست نشت دیده شود. `INFERRED`

### اصل ۶ — daemon نباید تنها نگهبان باشد

- اگر daemon مدیریت سیاست بمیرد، قوانین کرنل (nft + ip rule + unreachable) باید همچنان fail-closed بمانند. `INFERRED`
- detour گزارش می‌کند kill-switch آن حتی وقتی daemon در حال اجرا نیست، به‌خاطر fallback `unreachable` در جدول exit کار می‌کند. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)
- قوانین routing باید زود در boot و قبل از dnsmasq بالا بیایند. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)

---

## ۴. معماری پیشنهادی

```text
                         ┌────────────────────────────────────────┐
 LAN client ──► br-lan ──►│ nft inet homenet_ks                    │
                         │  prerouting mangle: classify + mark    │
                         │  forward filter:    LAN->WAN = DROP    │
                         │  output filter:     router egress guard│
                         └───────────────┬────────────────────────┘
                                         │ fwmark
                                         ▼
                              ip rule (policy routing)
                                │                 │
                    mark VPN_ONLY│                 │ mark DIRECT
                                ▼                 ▼
                    table 210 (vpn_only)    table main / wan table
                    ├─ default dev wg0/tun0 ├─ default via WAN
                    └─ unreachable fallback └─ (فقط DIRECT_ALLOWED)
                                │
                                ▼
                    WireGuard / sing-box TUN / Xray TPROXY
                                │
                                ▼
                    endpoint از WAN فیزیکی (تنها egress مجاز VPN_ONLY)
```

اجزا:

| جزء | مسئولیت | برچسب |
|---|---|---|
| `homenet-ks` (nft table) | طبقه‌بندی، mark، drop نشت، counter | `INFERRED` |
| policy routing | جدول جدا برای هر exit + `unreachable` | `STRONGLY_SUPPORTED` |
| exit manager | سلامت تونل، تعویض exit، به‌روزرسانی set endpoint | `INFERRED` |
| DNS guard | redirect/hijack DNS، بستن DoT/DoQ مستقیم | `INFERRED` |
| boot service | نصب قوانین قبل از LAN/DNS | `INFERRED` |
| observability | counter، log محدود، وضعیت UI | `INFERRED` |

نکتهٔ multi-WAN:

- HomeNet OS ذاتاً multi-WAN است؛ kill-switch نباید با failover WAN بجنگد. `INFERRED`
- جابه‌جایی WAN فقط برای **ترافیک رمزنگاری‌شدهٔ endpoint** مجاز است، نه برای payload کلاینت. `INFERRED`
- اگر هر دو WAN قطع شوند، نتیجه drop است، نه تلاش برای direct. `INFERRED`

---

## ۵. تخصیص mark و جدول routing

مقادیر زیر پیشنهاد آزمایشگاهی‌اند و باید با mwan3/pbr/fw4 و sing-box/Xray تداخلشان بررسی شود. `UNKNOWN` تا وقتی روی ایمیج واقعی D5H/X28 بررسی شوند.

```text
fwmark mask پیشنهادی:        0x0000ff00
  0x00000100  VPN_ONLY exit A
  0x00000200  VPN_ONLY exit B
  0x00000300  DIRECT_ALLOWED
  0x00000400  BLOCK (بدون جدول؛ مستقیم drop در nft)
  0x00000800  ROUTER_BOOTSTRAP (فقط endpoint/NTP/DNS محدود)

routing table پیشنهادی:
  210  homenet_vpn_a
  211  homenet_vpn_b
  212  homenet_direct   (در صورت نیاز جدا از main)
```

قواعد تخصیص:

1. markها ۳۲بیتی و بین زیرسیستم‌ها مشترک‌اند؛ باید بازهٔ مستند و رزروشده داشته باشیم. `REPORTED` — https://www.valtersit.com/vault/policy-routing-and-nftables-marks-for-multiwan-failover-ee66e1/ (accessed 2026-12-26)
2. همیشه با mask کار شود: `fwmark 0x100/0xff00` تا بیت‌های دیگران پاک نشوند. `INFERRED`
3. mark تونل WireGuard (مثل fwmark خود wg) نباید با mark سیاست یکی شود. `INFERRED`
4. جدول‌ها در `/etc/iproute2/rt_tables` نام‌دار شوند تا debug خوانا باشد. `INFERRED`
5. اولویت `ip rule` باید قبل از ruleهای pbr/mwan3 یا با هماهنگی صریح آن‌ها باشد؛ تداخل اولویت `UNKNOWN` است تا روی ایمیج هدف دیده شود.

مثال ruleها (آزمایشگاهی):

```sh
ip rule add priority 100 fwmark 0x100/0xff00 table 210
ip rule add priority 101 fwmark 0x200/0xff00 table 211
ip rule add priority 110 fwmark 0x300/0xff00 table 212
ip -6 rule add priority 100 fwmark 0x100/0xff00 table 210
ip -6 rule add priority 101 fwmark 0x200/0xff00 table 211
```

مثال جدول exit:

```sh
# وقتی تونل سالم است:
ip route replace default dev wg0 table 210
ip -6 route replace default dev wg0 table 210

# fallback همیشگیِ انتهای جدول (metric بالاتر):
ip route replace unreachable default table 210 metric 1000
ip -6 route replace unreachable default table 210 metric 1000
```

- نکته: ترتیب metric باید طوری باشد که default تونل برنده شود و با حذف آن، `unreachable` برنده شود؛ این رفتار باید در netns تست شود. `INFERRED`
- در mwan3 هم گزینهٔ `last_resort 'unreachable'` به‌عنوان kill-switch سخت توصیف شده تا با سقوط تونل، ترافیک drop شود نه اینکه از WAN نشت کند. `REPORTED` — https://www.leowkahman.com/conditional-multiple-openvpn-routing-hostname-ip/ (accessed 2026-12-26)

---

## ۶. طرح قوانین nftables (sketch)

> این sketch برای netns و بازبینی است، نه فایل نهایی firmware. نام رابط‌ها (`br-lan`، `wan`، `wg0`) باید از پیکربندی واقعی خوانده شوند. `INFERRED`

```nft
table inet homenet_ks {

    # --- مجموعه‌ها ---
    set endpoint4 {
        type ipv4_addr
        flags interval
        # عناصر از exit manager پر می‌شوند؛ خالی = هیچ endpoint مجازی نیست
    }
    set endpoint6 {
        type ipv6_addr
        flags interval
    }
    set lan4 {
        type ipv4_addr
        flags interval
        elements = { 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12 }
    }
    set lan6 {
        type ipv6_addr
        flags interval
        elements = { fd00::/8, fe80::/10 }
    }
    set vpn_only_src4 {
        type ipv4_addr
        flags interval
        # کلاینت/زیرشبکه‌هایی که سیاستشان VPN_ONLY است
    }

    # --- طبقه‌بندی: prerouting mangle ---
    chain classify {
        type filter hook prerouting priority mangle; policy accept;

        # reply/flow شناخته‌شده: mark از conntrack برگردد
        ct mark != 0x0 meta mark set ct mark accept

        # DNS کلاینت VPN_ONLY هرگز مستقیم نمی‌رود (جزئیات بخش ۹)
        iifname "br-lan" udp dport 53 meta mark set 0x100 ct mark set 0x100 accept
        iifname "br-lan" tcp dport 53 meta mark set 0x100 ct mark set 0x100 accept

        # منبع VPN_ONLY
        iifname "br-lan" ip saddr @vpn_only_src4 \
            meta mark set 0x100 ct mark set 0x100 accept

        # پیش‌فرض LAN در حالت global VPN_ONLY:
        # iifname "br-lan" meta mark set 0x100 ct mark set 0x100 accept
    }

    # --- نگهبان forward: قلب kill-switch ---
    chain guard_forward {
        type filter hook forward priority filter - 5; policy accept;

        # ترافیک داخل تونل مجاز
        oifname { "wg0", "tun0", "singbox0" } accept

        # LAN محلی مجاز (طبق سیاست؛ در حالت سخت‌گیرانه حذف شود)
        iifname "br-lan" ip daddr @lan4 accept
        iifname "br-lan" ip6 daddr @lan6 accept

        # هر forward دیگری از LAN به بیرون = نشت بالقوه
        iifname "br-lan" counter drop
    }

    # --- نگهبان output: ترافیک خود روتر ---
    chain guard_output {
        type filter hook output priority filter + 10; policy drop;

        oifname "lo" accept
        ct state established,related accept

        # خود تونل
        oifname { "wg0", "tun0", "singbox0" } accept

        # endpoint تونل از WAN (پورت دقیق از پیکربندی exit)
        ip daddr @endpoint4 udp dport 51820 accept
        ip6 daddr @endpoint6 udp dport 51820 accept

        # DHCP و ND ضروری
        udp sport 68 udp dport 67 accept
        udp sport 546 udp dport 547 accept
        ip6 daddr fe80::/10 accept

        # LAN محلی روتر
        ip daddr @lan4 accept
        ip6 daddr @lan6 accept

        # بقیهٔ egress روتر drop و شمرده شود
        counter drop
    }
}
```

توضیحات الزامی برای کدنویس:

1. `guard_forward` باید قبل از acceptهای fw4 اثر کند یا دست‌کم drop آن توسط هیچ accept بعدی خنثی نشود؛ در nftables، drop در هر base chain در همان hook بسته را می‌کشد. `REPORTED` — https://cryptovpn.cc/answers/linux/nftables-leak-block (accessed 2026-12-26)
2. اولویت `filter - 5` و `filter + 10` پیشنهاد است و باید با زنجیره‌های fw4 روی ایمیج واقعی سنجیده شود. `UNKNOWN`
3. الگوی «allow LAN→tunnel, allow tunnel→WAN, drop LAN→WAN» هستهٔ kill-switch روتری است. `REPORTED` — https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/ (accessed 2026-12-26)
4. kill rule باید در chain `forward` باشد، نه فقط `output`، چون ترافیک کلاینت LAN forward می‌شود نه اینکه از پروسهٔ محلی بیاید. `REPORTED` — https://www.bigiron.cc/guides/self-hosted-vpn-killswitch-pattern-for-your-router (accessed 2026-12-26)
5. `ct state established,related accept` در output خطرناک است اگر flow مستقیم قدیمی را زنده نگه دارد؛ برای VPN_ONLY باید بعد از قطع تونل conntrack پاک شود (بخش ۱۱). `INFERRED`
6. نام wildcard مثل `wg*`/`tun*` راحت است ولی ممکن است رابط ناخواسته را مجاز کند؛ در HomeNet نام دقیق exit ترجیح داده می‌شود. `INFERRED`
   - منبع مرجع از wildcard برای tunnelها استفاده می‌کند. `REPORTED` — https://cryptovpn.cc/answers/linux/nftables-leak-block (accessed 2026-12-26)

### ۶.۱ یکپارچگی با fw4

- fw4 از OpenWrt 22.03 به بعد backend nftables دارد و UCI در `/etc/config/firewall` را نگه می‌دارد. `REPORTED` — https://aiot.io.vn/en/serial/openwrt/firewall4-etc-config-firewall/ (accessed 2026-12-26)
- fw4 include خودکار از `/usr/share/nftables.d/` با موقعیت‌های table-pre/table-post/ruleset-pre/ruleset-post/chain-pre/chain-post پشتیبانی می‌کند. `CONFIRMED` — https://git.openwrt.org/project/firewall4/commit/?id=a4484d4612931800583a7219271b63224491244c (accessed 2026-12-26)
- فایل‌های `/etc/nftables.d/*.nft` داخل جدول fw4 include می‌شوند و باید فقط تعریف chain/set سازگار داشته باشند، نه جدول جدا. `REPORTED` — https://forum.openwrt.org/t/fw4-or-nftables-not-including-ruleset-pre-directory/163857 (accessed 2026-12-26)
- نتیجهٔ طراحی: جدول جدا `inet homenet_ks` یا از مسیر ruleset-pre (در صورت فعال بودن auto_includes) یا با سرویس boot مستقل HomeNet نصب شود؛ انتخاب نهایی بعد از بررسی ایمیج D5H/X28. `UNKNOWN`
- هرگز به `nft add` دستی در runtime به‌عنوان منبع حقیقت تکیه نشود. `INFERRED`

---

## ۷. معناشناسی fail-closed

### ۷.۱ ماشین حالت exit

```text
BOOT_BLOCKED ──► TUNNEL_PROBING ──► TUNNEL_UP ──► TUNNEL_DOWN_BLOCKED
     ▲                  │                │                 │
     └──────────────────┴──── کرش/reload ┴─── probing مجدد ┘
```

| حالت | forward VPN_ONLY | output روتر | DNS VPN_ONLY |
|---|---|---|---|
| BOOT_BLOCKED | drop | فقط bootstrap | drop/redirect محلی بدون upstream |
| TUNNEL_PROBING | drop تا اثبات سلامت | endpoint + bootstrap | drop |
| TUNNEL_UP | فقط via tunnel | endpoint + داخل تونل | فقط via tunnel/resolver محلی امن |
| TUNNEL_DOWN_BLOCKED | drop | endpoint برای reconnect | drop |
| DIRECT_ALLOWED (سیاست جدا) | via WAN | طبق سیاست | طبق سیاست، با برچسب واضح در UI |

قواعد گذار:

1. ورود به TUNNEL_UP فقط بعد از handshake + probe موفق داخل تونل (نه صرفاً وجود رابط). `INFERRED`
2. خروج از TUNNEL_UP باید اول قوانین drop را فعال نگه دارد، بعد exit را عوض کند؛ ترتیب برعکس ممنوع. `INFERRED`
3. تعویض exit A→B: markهای جدید به B، flowهای قدیمی یا migrate یا reset؛ در هیچ لحظه‌ای direct نشوند. `INFERRED`
4. اگر probe مبهم است، حالت BLOCKED انتخاب شود. `INFERRED`

### ۷.۲ تفاوت drop و reject/unreachable

- برای forward کلاینت، `drop` ساکت پیش‌فرض است تا اطلاعات توپولوژی نشت نکند. `INFERRED`
- `unreachable` در جدول routing به کلاینت/پروسه خطای سریع می‌دهد و از timeout طولانی جلوگیری می‌کند؛ در detour و mwan3 همین الگو گزارش شده است. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)
- ترکیب پیشنهادی: routing=`unreachable`، firewall=`drop` با counter. `INFERRED`
- ICMP error نباید آدرس WAN واقعی را به کلاینت لو دهد؛ تست شود. `INFERRED`

### ۷.۳ WireGuard و fwmark خودش

- wg-quick برای full-tunnel از policy routing استفاده می‌کند: بسته‌های رمزنگاری‌شدهٔ خود WireGuard mark می‌گیرند تا از جدول تونل عبور نکنند و بقیه وارد جدول تونل می‌شوند. `STRONGLY_SUPPORTED` — https://courses.axx.no/rdwgcourse/level-2-intermediate/03-full-vs-split-tunnel/index.html (accessed 2026-12-26)
- وقتی wg0 بالاست ولی سرور در دسترس نیست، بسته‌ها داخل تونل گم می‌شوند (fail-closed)؛ اما `wg-quick down` ruleها را حذف می‌کند و ترافیک عادی برمی‌گردد (fail-open) مگر firewall دائمی وجود داشته باشد. `REPORTED` — https://courses.axx.no/rdwgcourse/level-2-intermediate/03-full-vs-split-tunnel/index.html (accessed 2026-12-26)
- راهنمای wg-quick الگوی kill-switch با reject کردن egress غیرتونلیِ بدون mark تونل را پیشنهاد می‌کند و برای IPv6 نسخهٔ جدا می‌خواهد. `CONFIRMED` — https://man.archlinux.org/man/wg-quick.8.raw (accessed 2026-12-26)
- نتیجه: HomeNet نباید به PostUp/PreDown wg-quick به‌عنوان تنها kill-switch تکیه کند؛ لایهٔ دائمی nft لازم است. `INFERRED`

---

## ۸. IPv6

IPv6 رایج‌ترین نشت خاموش است، چون بسیاری از دستورالعمل‌ها فقط IPv4 را می‌بندند.

- دستورالعمل IPv4-only صریحاً هشدار می‌دهد IPv6 مسدود نیست و می‌تواند خارج از تونل نشت کند. `REPORTED` — https://rexbytes.com/2026/02/10/setting-up-a-kill-switch-wireguard-vpn/ (accessed 2026-12-26)
- الگوی امن بدون IPv6-over-VPN: forwarding IPv6 به‌صورت blanket-drop. `REPORTED` — https://www.bigiron.cc/guides/self-hosted-vpn-killswitch-pattern-for-your-router (accessed 2026-12-26)
- detour فقط IPv4 را از تونل می‌برد و برای دامنه/دستگاه VPN_ONLY پاسخ IPv6 نمی‌دهد و IPv6 آن‌ها را reject می‌کند تا نشت مستقیم رخ ندهد. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)

سیاست HomeNet (به ترتیب ترجیح):

1. **ترجیح اول:** IPv6 واقعی داخل تونل (`::/0` در جدول VPN_ONLY + forward مجاز فقط via tunnel). `INFERRED`
2. **ترجیح دوم:** اگر exit IPv6 ندارد، برای VPN_ONLY:
   - پاسخ AAAA برای دامنه‌های VPN_ONLY داده نشود یا NODATA برگردد؛
   - forward IPv6 عمومی از LAN drop شود؛
   - فقط link-local (`fe80::/10`) برای ND و ULA محلی طبق سیاست بماند. `INFERRED`
3. **ممنوع:** «IPv6 را در UI خاموش نشان بده ولی در کرنل باز بگذار». `INFERRED`

جزئیات پیاده‌سازی:

```nft
# داخل guard_forward، قبل از accept عمومی:
meta nfproto ipv6 iifname "br-lan" oifname != "wg0" \
    ip6 daddr != @lan6 counter drop
```

```sh
# جدول VPN_ONLY برای v6 هم unreachable داشته باشد:
ip -6 route replace unreachable default table 210 metric 1000
# RA/DHCPv6 روی WAN نباید default مستقیم برای VPN_ONLY بسازد:
ip -6 rule show
ip -6 route show table all
```

نکات باز:

- رفتار واقعی RA، DHCPv6-PD و prefix delegation روی D5H-EA62 و X28 با اپراتورهای هدف `UNKNOWN` است.
- آیا مودم سلولار روی این دو دستگاه IPv6 عمومی، NAT64 یا CLAT می‌دهد؟ `UNKNOWN`
- تا روشن‌شدن این دو، پیش‌فرض آزمایشگاهی ترجیح دوم (drop) است. `INFERRED`

---

## ۹. نشت DNS

DNS سه مسیر نشت جدا دارد و هر سه باید بسته شوند:

| مسیر | مثال | بستن |
|---|---|---|
| DNS مستقیم کلاینت | کلاینت به 8.8.8.8:53 | redirect به resolver محلی یا mark VPN_ONLY |
| DNS خود روتر | dnsmasq upstream به ISP | upstream فقط via tunnel/DoH داخل تونل |
| DNS رمزنگاری‌شدهٔ مستقیم | DoT:853، DoQ:853/udp، DoH به IP معلوم | برای VPN_ONLY فقط via tunnel یا drop |

شواهد:

- detour کوئری DNS دستگاه‌ها را به روتر redirect می‌کند و DoT/DoQ به سرورهای دیگر را block می‌کند. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)
- sing-box در حالت TUN با `auto_route` به‌صورت پیش‌فرض DNS hijack دارد و با `auto_redirect` روی Linux ترافیک پورت 53 از دستگاه‌های دیگر هم به DNS خودش redirect می‌شود. `CONFIRMED` — https://sing-box.sagernet.org/configuration/inbound/tun/ (accessed 2026-12-26)
- بدون `auto_redirect`، DNS دستگاه‌های LAN که به IP سمت LAN روتر فرستاده می‌شود توسط sing-box hijack نمی‌شود. `CONFIRMED` — https://sing-box.sagernet.org/configuration/inbound/tun/ (accessed 2026-12-26)
- در legacy split-tunneling یک پیاده‌سازی OpenWrt، DNS روتر از WAN به‌صورت cleartext می‌رود و kill-switch هم خاموش است؛ این دقیقاً ضدالگوی ماست. `REPORTED` — https://docs.dial0ut.org/guide/split-tunneling/ (accessed 2026-12-26)

طرح DNS HomeNet:

```text
کلاینت LAN ──53/udp,tcp──► redirect ──► dnsmasq / sing-box DNS (محلی)
                                          │
                                          ├─ دامنهٔ VPN_ONLY ─► resolver via tunnel
                                          ├─ دامنهٔ DIRECT ───► resolver طبق سیاست DIRECT
                                          └─ تونل پایین ──────► SERVFAIL/NODATA، هرگز ISP
کلاینت ──853──► VPN_ONLY: drop یا via tunnel؛ هرگز مستقیم
کلاینت ──DoH به IP عمومی──► مثل ترافیک عادی VPN_ONLY (mark + guard)
```

قواعد:

1. DHCP باید فقط resolver محلی روتر را به کلاینت بدهد. `INFERRED`
2. redirect پورت 53 باید قبل از طبقه‌بندی direct رخ دهد تا کلاینت نتواند با انتخاب resolver خارجی سیاست را دور بزند. `INFERRED`
3. وقتی تونل پایین است، پاسخ DNS برای VPN_ONLY باید خطا باشد، نه fallback به ISP. `INFERRED`
4. bootstrap حل نام endpoint استثناست: فقط نام endpoint، فقط در پنجرهٔ reconnect، با log و سپس pin در set `endpoint4/6`. `INFERRED`
5. کش DNS بعد از تعویض exit پاک شود تا پاسخ قدیمی مسیر را عوض نکند. `INFERRED`
6. تست نشت DNS باید هم از کلاینت و هم از خود روتر انجام شود. `INFERRED`

---

## ۱۰. ترتیب boot و reload

هدف: هیچ پنجره‌ای نباشد که LAN بالا باشد ولی kill-switch نباشد.

```text
1. early boot:   نصب جدول inet homenet_ks با policyهای drop
2. early boot:   ip ruleهای VPN_ONLY + جدول‌ها با unreachable fallback
3. network up:   WAN بالا می‌آید؛ فقط endpoint/bootstrap مجاز است
4. dnsmasq up:   بعد از قوانین DNS guard (نه قبل از آن)
5. exit up:      WireGuard/sing-box/Xray شروع؛ probing
6. probe OK:     default تونل در جدول VPN_ONLY نصب؛ حالت TUNNEL_UP
7. LAN clients:  از ابتدا می‌توانند وصل شوند ولی تا مرحلهٔ ۶ drop می‌شوند
```

شواهد و قیود:

- قوانین routing در detour زود در boot و قبل از dnsmasq، بدون نیاز به daemon، بالا می‌آیند. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)
- جدول nftables لودشده در boot قبل از شروع تونل و بعد از کرش هم محافظت می‌کند. `REPORTED` — https://cryptovpn.cc/answers/linux/nftables-leak-block (accessed 2026-12-26)
- اگر ruleset جدید لود نشود، آخرین ruleset سالم باید بماند و خطا گزارش شود، نه اینکه قوانین پاک شوند. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)

الزامات reload:

1. `fw4 reload` نباید جدول `homenet_ks` را حذف کند؛ اگر include داخل fw4 است، بعد از reload باید با `nft list table inet homenet_ks` یا معادل آن اثبات شود. `INFERRED`
2. reload ناموفق = ماندن در BLOCKED + هشدار UI، نه بازشدن مسیر. `INFERRED`
3. اعمال قوانین باید اتمیک باشد: فایل موقت + `nft -c -f` برای بررسی syntax + اعمال یک‌باره. `INFERRED`
   - بررسی syntax با `nft -c -f` در الگوی مرجع هم آمده است. `REPORTED` — https://cryptovpn.cc/answers/linux/nftables-leak-block (accessed 2026-12-26)
4. سرویس boot باید idempotent باشد: اجرای دوباره نه rule تکراری بسازد نه پنجرهٔ باز. `INFERRED`

نقاط نامعلوم boot روی سخت‌افزار هدف:

- ترتیب واقعی init، netifd، fw4 و درایور سلولار روی D5H-EA62 و X28: `UNKNOWN`
- آیا رابط سلولار قبل از fw4 ترافیک می‌فرستد؟ `UNKNOWN`
- زمان آماده‌شدن مودم نسبت به LAN: `UNKNOWN`
- این سه مورد باید با لاگ boot و tcpdump روی دستگاه واقعی (در آزمایشگاه) اندازه‌گیری شوند، نه حدس. `INFERRED`

---

## ۱۱. Conntrack و flowهای زنده

- mark ذخیره‌شده در conntrack باعث می‌شود کل flow با یک سیاست بماند. `REPORTED` — https://github.com/B1ays/detour (accessed 2026-12-26)
- فراموش‌کردن restore کردن mark از conntrack می‌تواند replyها را نامتقارن route کند و rp_filter آن‌ها را drop کند. `REPORTED` — https://www.valtersit.com/vault/policy-routing-and-nftables-marks-for-multiwan-failover-ee66e1/ (accessed 2026-12-26)

قواعد HomeNet:

1. در classify، اول `ct mark` خوانده شود، بعد طبقه‌بندی جدید. `INFERRED`
2. هنگام گذار TUNNEL_UP → BLOCKED، entryهای conntrack مربوط به mark VPN_ONLY پاک شوند (`conntrack -D` با فیلتر mark در صورت پشتیبانی). `INFERRED`
   - پشتیبانی ابزار conntrack و ماژول‌های لازم روی ایمیج D5H/X28: `UNKNOWN`
3. اگر پاک‌سازی ممکن نیست، guard_forward باید حتی established را هم وقتی oifname WAN است drop کند؛ accept مربوط به established فقط برای oifname تونل باشد. `INFERRED`
4. NAT/masquerade روی تونل و WAN باید جدا باشد تا reply اشتباه به WAN برنگردد. `INFERRED`

```nft
# الگوی درست‌تر برای established در forward:
ct state established,related oifname { "wg0", "tun0" } accept
ct state established,related iifname { "wg0", "tun0" } oifname "br-lan" accept
# established به سمت WAN برای VPN_ONLY: هیچ acceptی نیست -> drop انتهایی
```

---

## ۱۲. یکپارچگی با sing-box و Xray

HomeNet ممکن است exit را با WireGuard، sing-box یا Xray بسازد؛ kill-switch نباید به یکی گره بخورد.

### ۱۲.۱ sing-box TUN

- sing-box TUN روی Linux با `auto_route` مسیر پیش‌فرض را به TUN می‌دهد و برای جلوگیری از loop باید `route.auto_detect_interface` یا `default_interface` یا `bind_interface` تنظیم شود. `CONFIRMED` — https://sing-box.sagernet.org/configuration/inbound/tun/ (accessed 2026-12-26)
- `strict_route` روی Linux شبکهٔ پشتیبانی‌نشده را unreachable می‌کند و ترافیک را به TUN مقید می‌کند تا نشت IP رخ ندهد. `CONFIRMED` — https://sing-box.sagernet.org/configuration/inbound/tun/ (accessed 2026-12-26)
- `auto_route` همراه `auto_redirect` روی روتر Linux بدون مداخلهٔ دستی کار می‌کند. `CONFIRMED` — https://sing-box.sagernet.org/configuration/inbound/tun/ (accessed 2026-12-26)

تصمیم HomeNet:

1. اگر sing-box exit است، یا (الف) TUN آن با `auto_route + strict_route + auto_redirect` و kill-switch ما به‌عنوان لایهٔ دوم، یا (ب) TUN بدون auto_route و routing کاملاً دست HomeNet. ترکیب نصفه‌نیمه ممنوع. `INFERRED`
2. در هر دو حالت، مرگ پروسهٔ sing-box باید به BLOCKED برسد، نه direct. `INFERRED`
3. mark خروجی sing-box (در صورت استفاده از `routing_mark`/`default_mark`) باید در بازهٔ رزروشدهٔ HomeNet ثبت شود. `INFERRED`
4. تداخل markهای sing-box با fw4/mwan3 روی ایمیج هدف: `UNKNOWN`

### ۱۲.۲ Xray TPROXY

- در Xray، inbound از نوع `dokodemo-door` با `followRedirect` و `streamSettings.sockopt.tproxy = "tproxy"` ترافیک شفاف را می‌گیرد و مقصد اصلی را حفظ می‌کند. `REPORTED` — https://v2rayfirst.com/en/blog/articles/xray-linux-tproxy-advanced-config-2026.html (accessed 2026-12-26)
- جریان TPROXY: فایروال بسته را mark می‌کند، policy routing آن را به جدول دارای local route می‌برد و Xray آن را تحویل می‌گیرد. `REPORTED` — https://v2rayfirst.com/en/blog/articles/xray-linux-tproxy-advanced-config-2026.html (accessed 2026-12-26)
- اگر Xray بمیرد ولی ruleهای TPROXY بمانند، بسته‌ها به سوکت مرده می‌روند و drop می‌شوند؛ این fail-closed است ولی باید با probe و log قابل تشخیص باشد. `INFERRED`
- ترافیک خود Xray باید از capture مستثنا شود (mark bypass یا uid) وگرنه loop رخ می‌دهد. `REPORTED` — https://v2ray-online.com/en/blog/articles/xray-tproxy-transparent-proxy-json-guide-2026.html (accessed 2026-12-26)
- برای kill-switch، خروجی `direct` در Xray برای سیاست VPN_ONLY ممنوع است؛ فقط `proxy` یا `block`. `INFERRED`

### ۱۲.۳ قاعدهٔ مشترک exitها

```text
هر exit باید این قرارداد را بدهد:
  - نام رابط یا mark قابل مشاهده در کرنل
  - endpointهای قابل pin کردن در nft set
  - probe سلامت داخل تونل
  - رفتار مشخص هنگام مرگ پروسه (drop)
  - IPv6: دارد / ندارد (صریح)
  - DNS: hijack می‌کند / نمی‌کند (صریح)
```

- exitی که این قرارداد را ندارد، برای سیاست VPN_ONLY مجاز نیست. `INFERRED`

---

## ۱۳. مشاهده‌پذیری و UI

کاربر باید بدون SSH بفهمد چرا اینترنت قطع است.

حداقل وضعیت‌های UI:

```text
VPN_ONLY: BLOCKED (تونل پایین است؛ ترافیک عمداً مسدود است)
VPN_ONLY: UP via wg0 (exit A)
VPN_ONLY: UP via sing-box (exit B)
DIRECT:   via WAN1 (سیاست صریح کاربر)
DNS:      via tunnel / BLOCKED
IPv6:     via tunnel / BLOCKED (بدون نشت)
```

الزامات:

1. counter dropهای guard_forward و guard_output در UI/log دیده شود. `INFERRED`
2. هر گذار حالت با زمان و دلیل log شود؛ log نباید مقصدهای کاربر را ذخیره کند. `INFERRED`
3. دکمهٔ «خاموش‌کردن kill-switch» اگر هست، باید هشدار صریح fail-open داشته باشد و پیش‌فرضش خاموش باشد. `INFERRED`
4. تست نشت داخلی (probe به IP/DNS checker) فقط با رضایت کاربر و بدون ارسال دادهٔ اضافی اجرا شود. `INFERRED`

---

## ۱۴. وظایف کدنویس (Coder Tasks)

هر وظیفه خروجی و تست پذیرش دارد. ترتیب اجرا از بالا به پایین است.

### KS-01 — اسکلت netns آزمایشگاهی

- ساخت توپولوژی netns: `lan_client`، `router`، `wan`، `vpn_server`، `internet`.
- بدون هیچ سخت‌افزار واقعی؛ فقط Linux + nftables + iproute2.
- خروجی: اسکریپت ساخت/پاک‌سازی idempotent.

### KS-02 — جدول nft و guardها

- پیاده‌سازی `table inet homenet_ks` طبق بخش ۶ با نام رابط قابل پیکربندی.
- counter برای هر drop و هر استثنا.
- خروجی: فایل `.nft` + تست syntax با `nft -c -f`.

### KS-03 — policy routing و unreachable fallback

- `ip rule` با mask، جدول‌های 210/211، fallback `unreachable` برای v4 و v6.
- خروجی: اسکریپت نصب/حذف idempotent + `ip rule show` مورد انتظار در تست.

### KS-04 — ماشین حالت exit

- حالت‌های BOOT_BLOCKED/PROBING/UP/BLOCKED طبق بخش ۷.
- probe سلامت داخل تونل؛ timeout یعنی BLOCKED.
- خروجی: ماژول حالت + تست گذارها.

### KS-05 — DNS guard

- redirect پورت 53، بستن 853 مستقیم برای VPN_ONLY، upstream فقط via tunnel.
- رفتار تونل پایین: SERVFAIL/NODATA، نه fallback.
- خروجی: پیکربندی dnsmasq/sing-box + تست.

### KS-06 — IPv6 guard

- حالت via-tunnel و حالت drop؛ انتخاب با پیکربندی exit.
- حذف AAAA یا drop forward v6 در حالت دوم.
- خروجی: قوانین + تست هر دو حالت.

### KS-07 — boot و reload

- سرویس early-boot، اعمال اتمیک، ماندگاری بعد از `fw4 reload` در محیط شبیه OpenWrt.
- خروجی: اسکریپت init + تست reload ناموفق.

### KS-08 — یکپارچگی exitها

- WireGuard، sing-box TUN، Xray TPROXY طبق قرارداد بخش ۱۲.۳.
- هر exit جدا تست مرگ پروسه داشته باشد.
- خروجی: adapter هر exit + ماتریس سازگاری.

### KS-09 — conntrack و تعویض exit

- پاک‌سازی/بی‌اعتبارکردن flowهای VPN_ONLY هنگام قطع و تعویض exit.
- خروجی: تست flow زندهٔ TCP/UDP هنگام قطع.

### KS-10 — observability

- counterها، log گذار حالت، وضعیت قابل خواندن برای UI.
- خروجی: endpoint/فایل وضعیت + تست قالب.

---

## ۱۵. تست‌های پذیرش با netns

### ۱۵.۱ توپولوژی

```text
[lan_client] 192.168.10.10 ── veth ── [router] br-lan 192.168.10.1
                                          │ wan 203.0.113.2
                                          ▼
                                      [wan/isp] 203.0.113.1
                                          │
                          ┌───────────────┴───────────────┐
                          ▼                               ▼
                   [vpn_server] 198.51.100.1        [internet] 192.0.2.80
                   wg0: 10.8.0.1                    HTTP/DNS echo
```

- آدرس‌ها از بازه‌های مستندسازی (TEST-NET) هستند و نباید با شبکهٔ واقعی قاطی شوند. `INFERRED`
- در `internet` یک سرور echo باشد که IP مبدأ دیده‌شده را برگرداند تا نشت با چشم دیده شود. `INFERRED`
- روی رابط WAN روتر همیشه `tcpdump` در تست گرفته شود؛ معیار نشت، دیده‌شدن payload کلاینت روی WAN است، نه فقط موفق/ناموفق بودن curl. `INFERRED`

اسکلت ساخت (نمونه، باید کامل و idempotent شود):

```sh
ip netns add lan_client
ip netns add router
ip netns add wan
ip netns add vpn_server
ip netns add internet
# vethها، آدرس‌ها، routeها و sysctlها در اسکریپت KS-01
ip netns exec router sysctl -w net.ipv4.ip_forward=1
ip netns exec router sysctl -w net.ipv6.conf.all.forwarding=1
```

### ۱۵.۲ ماتریس تست

| ID | سناریو | انتظار | معیار عبور |
|---|---|---|---|
| AT-01 | تونل بالا، کلاینت VPN_ONLY به internet | موفق via tunnel | echo IP = خروجی VPN؛ روی WAN فقط UDP رمزنگاری‌شده |
| AT-02 | تونل پایین (رابط حذف) | drop | curl timeout/خطا؛ صفر بستهٔ payload روی WAN |
| AT-03 | تونل هست ولی سرور مرده | drop | مثل AT-02؛ بدون fallback |
| AT-04 | boot بدون exit | drop از اولین بسته | اولین SYN روی WAN دیده نشود |
| AT-05 | reload قوانین وسط flow | بدون نشت | tcpdump WAN بدون payload در کل reload |
| AT-06 | reload ناموفق (syntax خراب) | قوانین قبلی بمانند | وضعیت BLOCKED/قبلی؛ بدون بازشدن |
| AT-07 | IPv6 عمومی، تونل فقط v4 | v6 drop | ping6/curl6 ناموفق؛ صفر v6 روی WAN جز ND |
| AT-08 | IPv6 داخل تونل | موفق via tunnel | echo v6 = خروجی VPN |
| AT-09 | DNS مستقیم به resolver خارجی | redirect یا drop | کوئری روی WAN دیده نشود |
| AT-10 | DNS وقتی تونل پایین است | SERVFAIL/NODATA | هیچ کوئری به ISP نرود |
| AT-11 | DoT 853 مستقیم | drop یا via tunnel | صفر بستهٔ 853 روی WAN |
| AT-12 | DNS خود روتر | via tunnel یا خطا | صفر کوئری cleartext روی WAN |
| AT-13 | مرگ پروسهٔ sing-box | drop | مثل AT-02 |
| AT-14 | مرگ پروسهٔ Xray (TPROXY) | drop | مثل AT-02؛ بدون direct |
| AT-15 | تعویض exit A→B وسط flow | بدون نشت | flow قطع یا migrate؛ صفر payload روی WAN |
| AT-16 | flow established هنگام قطع تونل | قطع شود | بستهٔ بعدی روی WAN دیده نشود |
| AT-17 | سیاست DIRECT_ALLOWED | موفق via WAN | echo IP = WAN؛ و در log برچسب DIRECT |
| AT-18 | multi-WAN: WAN1 قطع، WAN2 هست | endpoint جابه‌جا شود، payload نه | روی WAN2 فقط ترافیک endpoint |
| AT-19 | endpoint با نام DNS | bootstrap محدود | فقط کوئری نام endpoint؛ بعد pin در set |
| AT-20 | counterها | افزایش drop در حالت BLOCKED | counter guard قبل/بعد مقایسه شود |

### ۱۵.۳ نمونهٔ اجرای یک تست (AT-02)

```sh
# پیش‌شرط: AT-01 سبز است و تونل بالاست
ip netns exec router ip link del wg0

# گرفتن روی WAN هم‌زمان با تلاش کلاینت
ip netns exec router timeout 5 tcpdump -i wan -nn -c 50 \
    'not udp port 51820' > /tmp/at02-wan.txt &
ip netns exec lan_client curl -m 3 http://192.0.2.80/echo || true
wait

# معیار: فایل tcpdump نباید بستهٔ کلاینت به 192.0.2.80 داشته باشد
grep -q '192.0.2.80' /tmp/at02-wan.txt && echo FAIL || echo PASS
```

- این نمونه اسکلت است؛ نسخهٔ نهایی باید قطعی (deterministic)، بدون sleep کور و با cleanup کامل باشد. `INFERRED`
- هر تست باید قبل و بعد، `nft list ruleset`، `ip rule show` و `ip route show table all` را در artifact تست ذخیره کند. `INFERRED`

### ۱۵.۴ معیار کلی پذیرش

1. هر ۲۰ تست AT سبز باشند؛ هیچ تست نشتی «known failure» پذیرفته نیست. `INFERRED`
2. تست‌ها روی حداقل دو کرنل/توزیع آزمایشگاهی اجرا شوند (مثلاً Debian و OpenWrt در VM). `INFERRED`
   - یک گزارش تجربی، kill-switch دولایه را روی VM با OpenWrt 24.10.8 و 21.02.7 آزموده و نشت ندیده، ولی صریحاً گفته سخت‌افزار واقعی نبوده و IPv6 روی نسخهٔ قدیمی اندازه‌گیری نشده است. `REPORTED` — https://fvpn.net/en/blog/openwrt-kill-switch/ (accessed 2026-12-26)
3. نتیجهٔ VM به‌معنای آماده‌بودن روی D5H/X28 نیست؛ آن مرحله جدا و `LAB_ONLY` است. `INFERRED`

---

## ۱۶. ریسک‌ها و ناشناخته‌ها

| موضوع | وضعیت | اقدام |
|---|---|---|
| نسخهٔ کرنل و ماژول‌های nft روی D5H-EA62 | `UNKNOWN` | استخراج از ایمیج/دستگاه آزمایشگاهی |
| نسخهٔ کرنل و ماژول‌های nft روی X28 | `UNKNOWN` | همان |
| وجود `nft`، `conntrack`، `ip` کامل روی هر دو | `UNKNOWN` | inventory ابزار |
| تداخل mark با mwan3/pbr/fw4 روی ایمیج هدف | `UNKNOWN` | خواندن ruleset واقعی |
| ترتیب boot سلولار/LAN/fw4 | `UNKNOWN` | لاگ boot + tcpdump |
| IPv6/RA/DHCPv6-PD اپراتور روی هر دو مودم | `UNKNOWN` | اندازه‌گیری روی SIM آزمایشگاهی |
| عملکرد CPU هنگام nft + تونل روی هر دو | `UNKNOWN` | benchmark آزمایشگاهی |
| رفتار sing-box/Xray روی معماری هر دو دستگاه | `UNKNOWN` | تست باینری در lab |
| آیا fw4 auto_includes روی ایمیج هدف فعال است | `UNKNOWN` | بررسی `/etc/config/firewall` |
| بازیابی بعد از پیکربندی خراب (failsafe) | `UNKNOWN` | طراحی مسیر نجات قبل از هر تست دستگاهی |

قاعده: تا وقتی ردیفی `UNKNOWN` است، در UI و مستند کاربر نباید ادعای قطعی دربارهٔ آن نوشته شود. `INFERRED`

---

## ۱۷. تصمیم‌های باز برای مالک پروژه

1. پیش‌فرض کل LAN VPN_ONLY باشد یا فقط دستگاه‌های انتخاب‌شده؟ `UNKNOWN` از نظر تصمیم محصول.
2. در نبود IPv6 تونل، drop کامل v6 پذیرفتنی است یا باید exit دیگری انتخاب شود؟ `UNKNOWN`
3. bootstrap DNS برای endpoint چقدر مجاز باشد؟ `UNKNOWN`
4. آیا دکمهٔ خاموش‌کردن kill-switch در UI باشد؟ پیشنهاد این سند: اگر هست، با هشدار fail-open و ثبت log. `INFERRED`
5. اولویت exitها: WireGuard اول یا sing-box/Xray اول؟ `UNKNOWN`

---

## ۱۸. منابع

همهٔ منابع در تاریخ 2026-12-26 دسترسی شده‌اند.

1. sing-box TUN inbound — `auto_route`، `strict_route`، `auto_redirect`، DNS hijack:
   https://sing-box.sagernet.org/configuration/inbound/tun/
2. detour برای OpenWrt — mark، جدول exit با `unreachable`، DNS، IPv6، boot زودهنگام:
   https://github.com/B1ays/detour
3. گزارش تجربی kill-switch دولایهٔ OpenWrt:
   https://fvpn.net/en/blog/openwrt-kill-switch/
4. الگوی nftables روتری و forward chain:
   https://www.bigiron.cc/guides/self-hosted-vpn-killswitch-pattern-for-your-router
5. جدول persistent nftables از boot و خانوادهٔ `inet`:
   https://cryptovpn.cc/answers/linux/nftables-leak-block
6. الگوی host با policy drop:
   https://itfromzero.com/en/network-en/configuring-a-vpn-kill-switch-with-nftables-on-linux-completely-prevent-ip-and-dns-leaks.html
7. fw4 auto-includes در OpenWrt:
   https://git.openwrt.org/project/firewall4/commit/?id=a4484d4612931800583a7219271b63224491244c
8. fw4 و nftables از OpenWrt 22.03:
   https://aiot.io.vn/en/serial/openwrt/firewall4-etc-config-firewall/
9. تفاوت `/etc/nftables.d` و `/usr/share/nftables.d`:
   https://forum.openwrt.org/t/fw4-or-nftables-not-including-ruleset-pre-directory/163857
10. wg-quick و الگوی kill-switch رسمی:
    https://man.archlinux.org/man/wg-quick.8.raw
11. policy routing و fwmark در wg-quick:
    https://courses.axx.no/rdwgcourse/level-2-intermediate/03-full-vs-split-tunnel/index.html
12. هشدار IPv6 در دستورالعمل IPv4-only:
    https://rexbytes.com/2026/02/10/setting-up-a-kill-switch-wireguard-vpn/
13. mwan3 و `last_resort unreachable`:
    https://www.leowkahman.com/conditional-multiple-openvpn-routing-hostname-ip/
14. mark و conntrack در policy routing:
    https://www.valtersit.com/vault/policy-routing-and-nftables-marks-for-multiwan-failover-ee66e1/
15. Xray TPROXY با dokodemo-door:
    https://v2rayfirst.com/en/blog/articles/xray-linux-tproxy-advanced-config-2026.html
16. Xray TPROXY و استثنای ترافیک خود Xray:
    https://v2ray-online.com/en/blog/articles/xray-tproxy-transparent-proxy-json-guide-2026.html
17. split-tunneling و نشت DNS در حالت legacy:
    https://docs.dial0ut.org/guide/split-tunneling/
18. kill-switch در برابر split-tunnel و include پایدار fw4:
    https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/
19. خانواده‌های nftables و hookها:
    https://manpages.debian.org/stretch/nftables/nft.8.en.html

---

## ۱۹. جمع‌بندی یک‌خطی برای کدنویس

```text
classify+mark در prerouting، جدول جدا با unreachable، guard در forward و output،
خانوادهٔ inet برای v4+v6، DNS فقط محلی/via-tunnel، قوانین از boot و ماندگار بعد از reload،
و اثبات همه با tcpdump روی WAN در netns — وگرنه kill-switch نداریم، فقط امید داریم.
```

> پایان سند — `LAB_ONLY` — فقط D5H-EA62 و X28
