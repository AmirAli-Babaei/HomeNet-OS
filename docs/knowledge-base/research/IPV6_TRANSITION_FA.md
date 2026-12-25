# گذار IPv6 برای HomeNet OS روی D5H و X28 — تحقیق R&D

> وضعیت: سند تحقیقاتی (LAB_ONLY). هیچ ادعایی درباره رفتار واقعی D5H/X28 یا اپراتورهای ایران بدون اندازه‌گیری روی دستگاه/سیم‌کارت واقعی معتبر نیست. هدف سخت‌افزاری فقط D5H و X28 است؛ بقیه نمونه‌ها مرجع‌اند.
> تاریخ: 2026-12-26 — نویسنده: بَرده (R&D)

## چرا این موضوع برای HomeNet حیاتی است؟

HomeNet یک گیت‌وی multi-WAN است: چند WAN (سلولی + ثابت) با failover/load-balance، VPN policy و DNS/firewall. IPv4 این مدل را ساده می‌کند چون NAT44 مبدأ را پنهان می‌کند؛ اما IPv6 دقیقاً برعکس طراحی شده: هر LAN باید prefix عمومی خودش را داشته باشد و انتخاب مبدأ (source address selection) روی خودِ کلاینت انجام می‌شود، نه روتر. نتیجه عملی که جامعه OpenWrt بارها گزارش کرده: **multi-WAN IPv6 مسئله حل‌شده‌ای نیست** و mwan3 بدون اسکریپت سفارشی NAT6/NPTv6 عملاً IPv6 را درست failover/load-balance نمی‌کند؛ در LAN باید فقط ULA تبلیغ شود و روتر prefix را ترجمه کند، وگرنه کلاینت نمی‌داند کدام مبدأ را برای کدام WAN انتخاب کند [1][2][3].

پس تصمیم IPv6 برای HomeNet یک تصمیم معماری است، نه یک تیک در داشبورد. سه سناریوی واقعی پیش روست:

1. **WAN فقط IPv4/CGNAT** (وضعیت غالب امروز ایران): IPv6 فقط داخل LAN/VPN معنا دارد.
2. **WAN دوال‌استک با prefix delegation واقعی** (/56 یا /60): حالت ایده‌آل ثابت.
3. **WAN سلولی IPv6-only یا تک‌/64 بدون PD**: حالت معمول LTE/5G در دنیا؛ روی D5H/X28 باید اندازه‌گیری شود.

## واقعیت سلولی: تک‌/64 و نبود PD

در شبکه‌های سلولی، CPE معمولاً فقط یک /64 می‌گیرد و DHCPv6-PD برای LAN داده نمی‌شود؛ در OpenWrt راه‌حل این حالت «relay mode» است: odhcpd بین WAN و LAN، RA/DHCPv6/NDP را relay می‌کند تا همان /64 به LAN برسد (designated master + RA/DHCPv6/NDP relay). این کار می‌کند ولی شکننده است: همه دستگاه‌ها در یک /64، بدون امکان subnet جدا برای guest/IoT، و وابسته به رفتار NDP اپراتور [4][5]. odhcpd هر دو حالت server (SLAAC/DHCPv6/PD) و relay را پشتیبانی می‌کند و حتی گزینه `ra_pref64` برای اعلام PREF64 (RFC 8781) دارد [6] — یعنی ابزار پایه در OpenWrt هست، ولی انتخاب حالت باید خودکار و بر اساس تشخیص نوع WAN باشد.

نکته مهم برای داشبورد فارسی: کاربر نباید بین «relay / PD / NAT6 / خاموش» انتخاب کند؛ HomeNet باید خودش تشخیص دهد WAN چه داده و حالت درست را اعمال و در UI به زبان ساده گزارش کند («IPv6: فعال، تک‌prefix سلولی — شبکه مهمان IPv6 ندارد»).

## 464XLAT و NAT64/DNS64: وقتی WAN IPv6-only است

اگر اپراتور به سمت IPv6-only برود (روند جهانی موبایل)، IPv4 کلاینت‌ها فقط با ترجمه زنده می‌مانند:

- **NAT64 (RFC 6146) + DNS64 (RFC 6147)**: DNS64 برای نام‌های فقط-IPv4 یک AAAA مصنوعی در prefix ترجمه (معمولاً `64:ff9b::/96`) می‌سازد و NAT64 ترجمه stateful انجام می‌دهد. ضعف‌ها: برنامه‌هایی که IPv4 literal دارند یا DNS نمی‌پرسند کار نمی‌کنند و DNSSEC سمت کلاینت با رکورد مصنوعی سازگار نیست [7][8].
- **464XLAT (RFC 6877)**: یک CLAT سمت مشتری (داخل گوشی یا روتر) ترجمه stateless ‏4→6 انجام می‌دهد و PLAT سمت اپراتور (همان NAT64) ‏6→4 برمی‌گرداند. IPv4 literal و سوکت IPv4-only کار می‌کند و نیازی به DNS64 نیست. کشف prefix ترجمه از راه PREF64 در RA (RFC 8781) یا پرس‌وجوی `ipv4only.arpa` ‏(RFC 7050) است. این الگوی استاندارد شبکه‌های موبایل IPv6-only دنیاست [7][8][9].
- در OpenWrt پکیج آماده `464xlat` وجود دارد (وابسته به `kmod-nat46`) که دقیقاً نقش CLAT را روی روتر بازی می‌کند [10]. پیاده‌سازی‌های مرجع دیگر: Jool (ماژول کرنل، SIIT/NAT64) و Tayga/clatd در userspace [11][12]. برای D5H/X28 با کرنل قدیمی (4.19 در مسیر X28) سازگاری `kmod-nat46` باید جداگانه بررسی شود؛ این یک سؤال باز R&D است، نه فرض.

پیامد برای HomeNet: اگر روزی WAN سلولی ایران IPv6-only شود، بدون CLAT داخلی، نیمی از اینترنت برای کاربر «خراب» به نظر می‌رسد. داشتن 464xlat به‌صورت قابلیت آماده‌به‌کار (تشخیص خودکار PREF64/DNS64 و فعال‌سازی) یک مزیت رقابتی واقعی است؛ ولی امروز نباید پیش‌فرض روشن باشد.

## multi-WAN + IPv6: گزینه‌های معماری

| گزینه | چطور کار می‌کند | مزیت | هزینه/ریسک |
|---|---|---|---|
| خاموش کردن IPv6 روی LAN | فقط IPv4 + NAT | ساده، قابل‌پیش‌بینی، بدون نشت | از دست دادن IPv6 بومی؛ بعضی سرویس‌ها کندتر (Happy Eyeballs) |
| ULA در LAN + NPTv6 per-WAN | LAN فقط ULA می‌گیرد؛ روتر prefix را 1:1 به prefix هر WAN ترجمه می‌کند | failover/load-balance واقعی، بدون NAT stateful | نیازمند اسکریپت/پیاده‌سازی NPT؛ آدرس عمومی کلاینت عوض می‌شود؛ inbound پیچیده |
| NAT6 (masquerade به آدرس WAN) | همه خروجی IPv6 از آدرس WAN دیده می‌شود | ساده‌ترین راه کارکرد mwan3 | از دست رفتن end-to-end؛ پورت‌فوروارد و ردیابی سخت |
| PD واقعی + source-based routing | هر WAN prefix خودش را به LAN می‌دهد، کلاینت مبدأ انتخاب می‌کند | «درست‌ترین» از نظر RFC | انتخاب مبدأ کلاینت قابل‌کنترل نیست؛ failover کند/ناقص؛ نیازمند PD از همه WANها |
| relay تک‌/64 (سلولی) | همان /64 اپراتور به LAN relay می‌شود | IPv6 بومی بدون PD | فقط یک subnet؛ multi-WAN هم‌زمان عملاً ناممکن |

تجربه جامعه: mwan3 اینترفیس dual-stack را پشتیبانی نمی‌کند و باید WAN و WAN6 جدا شوند؛ پشتیبانی IPv6 آن هنوز edge-case زیاد دارد و راه‌حل عملی رایج NAT6/NPT است [2][3]. نسخه‌های جدیدتر mwan3-nft در حال افزودن قابلیت‌های IPv6 و MAC matcher هستند [13]، ولی تا وقتی روی کرنل/پلتفرم D5H/X28 آزموده نشده، مبنای طراحی ما نیست.

**پیشنهاد R&D برای HomeNet (نیازمند تأیید تیم پیاده‌سازی):**
- پیش‌فرض امن: IPv6 LAN خاموش یا ULA-only تا وقتی رفتار WANها شناخته نشده؛ جلوگیری از نشت IPv6 خارج از VPN policy (هم‌خانواده با HNET-04).
- فاز بعد: ULA + NPTv6 به‌عنوان مدل اصلی multi-WAN، چون تنها مدلی است که failover و policy routing را مثل IPv4 قابل‌کنترل می‌کند.
- relay فقط وقتی یک WAN سلولی تک‌/64 فعال است و کاربر IPv6 بومی خواسته؛ با هشدار روشن در UI.
- 464xlat آماده ولی خاموش؛ فعال‌سازی فقط با تشخیص قطعی IPv6-only + PREF64/DNS64.

## ایران: چه می‌دانیم و چه نمی‌دانیم؟

- اپراتورهای بزرگ ایران prefixهای IPv6 ثبت‌شده و announceشده دارند (MCI و Irancell در داده‌های BGP/IP) و Irancell از 2016 تست IPv6 را اعلام کرده بود؛ اما این به معنی ارائه IPv6 به کاربر نهایی روی APN عمومی نیست [14][15][16].
- در گزارش اندازه‌گیری OONI از پاییز 2022، ترافیک IPv6 ایرانسل در دوره اختلال به‌شدت افت کرد؛ یعنی IPv6 روی شبکه موبایل ایران وجود داشته و قابل اختلال بوده است [17]. نتیجه برای HomeNet: IPv6 در ایران «ناموجود» نیست؛ «ناپایدار و وابسته به شرایط» است — دقیقاً دلیلی که failover و kill-switch باید هر دو خانواده آدرس را پوشش دهند.
- نامشخص‌ها (باید با سیم‌کارت واقعی روی D5H/X28، فقط خواندنی و LAB، اندازه‌گیری شود): APN عمومی هر اپراتور IPv4-only است یا dual-stack؟ PD داده می‌شود یا تک‌/64؟ PREF64/DNS64 هست؟ MTU و رفتار RA چطور است؟

## چک‌لیست اندازه‌گیری LAB (برای تیم پیاده‌سازی، نه بَرده)

1. برای هر اپراتور/APN: نوع PDP ‏(IPv4/IPv6/IPv4v6)، آدرس و prefix دریافتی، وجود PD، RA و PREF64، DNSهای اعلام‌شده.
2. تست نشت: با VPN روشن، آیا IPv6 از کنار تونل رد می‌شود؟ (مثبت/منفی کنترل، هم‌سبک HNET-04)
3. تست failover هر دو خانواده: قطع WAN اول، زمان بازگشت IPv4 و IPv6 جدا اندازه‌گیری شود.
4. سازگاری `kmod-nat46`/`464xlat` و NPTv6 (NETMAP) با کرنل هدف D5H و X28 در QEMU/lab، قبل از هر صحبت از دستگاه واقعی.
5. رفتار Android (فقط SLAAC، بدون DHCPv6) و Windows در هر حالت LAN [4].

## منابع

[1] OpenWrt Forum — 6in4 and ISP IPv6 with mwan3 load balancing not working: https://forum.openwrt.org/t/6in4-and-isp-ipv6-with-mwan3-load-balancing-not-working/215142
[2] Multihoming with IPv6… It's still complicated: https://www.jmwhite.co.uk/blog/multihoming-with-ipv6-its-still-complicated
[3] OpenWrt Forum — mwan3 IPv6 dual PPPoE: https://forum.openwrt.org/t/help-needed-load-balance-mwan3-ipv6-dual-gpon-pppoe-not-workign/230508
[4] OpenWrt Forum — IPv6 Prefix Delegation: https://forum.openwrt.org/t/trying-to-understand-how-ipv6-prefix-delegation-works/212071
[5] OpenWrt Forum — IPv6 relay when only /64: https://forum.openwrt.org/t/need-help-setting-up-separate-openwrt-ipv6-network-in-large-house/203377
[6] odhcpd README: https://raw.githubusercontent.com/openwrt/odhcpd/5d7be43f8b9dec0eb47e245cfab81108bb131273/README.md
[7] What is 464XLAT? CLAT, PLAT: https://directaccess.richardhicks.com/464xlat/
[8] IPv6 Transition Mechanisms Reference: https://www.baud9600.com/articles/ipv6-transition-mechanisms/
[9] DS-Lite vs 464XLAT Explained: https://allaboutitinfrastructure.com/articles/ds-lite-464xlat-explained/
[10] OpenWrt packages (464xlat): https://downloads.openwrt.org/releases/24.10.3/packages/mips_24kc/base/Packages
[11] NAT64/DNS64 with Jool, clatd/Tayga: https://privacyhosting.cc/blog/nat64-dns64-explained
[12] NAT64 and 464XLAT implementations: https://ipfyi.com/guides/ipv6-transition/nat64-and-464xlat/
[13] OpenWrt Forum — Mwan3 port to nftables: https://forum.openwrt.org/t/mwan3-port-to-nftables/248270?page=29
[14] IPXpert — Iran IP address space: https://ipxpert.ir/networks/
[15] BGP directory, Iran IPv6 ASes: https://bgp.cloud.me/asns?category=ipv6&country=IR
[16] Financial Tribune — MTN-Irancell Begins IPv6 Testing (2016): https://financialtribune.com/articles/economy-sci-tech/41375/mtn-irancell-begins-ipv6-testing
[17] OONI — Iran shutdowns multi-stakeholder report (2022): https://ooni.github.io/documents/OONI-Iran-multi-stakeholder-report.pdf

RFCهای مرجع: 6146 (NAT64)، 6147 (DNS64)، 6877 (464XLAT)، 7050 (کشف NAT64)، 7915 (ترجمه IP/ICMP)، 8781 (PREF64).
