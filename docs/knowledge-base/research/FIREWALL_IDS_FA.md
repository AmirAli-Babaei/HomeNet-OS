# فایروال و IDS در HomeNet OS — nftables در برابر iptables-legacy روی کرنل 4.19

> **دامنه:** فقط GreenPacket D5H (D5H-EA62) و ZLT X28 (کلاس MediaTek T750/MT6890، کرنل vendor 4.19). هر دستگاه/محصول دیگری در این سند **فقط مرجع تحقیق** است، نه هدف.
> **نقش:** تحقیق R&D (بَرده). پیاده‌سازی با کدنویس‌هاست؛ انتهای سند تسک + معیار پذیرش دارد.
> **تاریخ:** 2026-12-26

## برچسب اطمینان

- **[تأییدشده]** = از منبع اولیه/رسمی یا چند منبع مستقل قابل بررسی.
- **[ادعا]** = گزارش یک منبع ثانویه/وبلاگ/بنچمارک جامعه؛ روی D5H/X28 اندازه‌گیری نشده.
- **[نامشخص روی D5H/X28]** = تا وقتی کانفیگ کرنل و مشخصات دقیق همین دو دستگاه خوانده نشود، نباید فرض گرفته شود.

---

## ۱) خلاصه تصمیم (TL;DR)

1. **«کرنل 4.19 یعنی nftables نیست» غلط است.** [تأییدشده] nftables از کرنل 3.13 وارد mainline شده و flowtable از 4.16 وجود دارد؛ پس 4.19 از نظر نسخه، ذاتاً nftables را رد نمی‌کند. مانع واقعی دو چیز است: (الف) vendor ممکن است `CONFIG_NF_TABLES` و ماژول‌هایش را اصلاً در کانفیگ کرنل روشن نکرده باشد، (ب) firewall4 مدرن OpenWrt روی قابلیت‌های جدیدتر از 4.19 تکیه دارد (مثلاً NAT در خانواده `inet` از 5.2 و ingress hook در `inet` از 5.10). [تأییدشده]
2. **پیش‌فرض امن برای فاز فعلی: xtables/iptables-legacy + ipset**، چون با کرنل vendor 4.19 و درایورهای شتاب‌دهی vendor (NAT/PPE/WED و مشابه) بیشترین شانس سازگاری را دارد — ولی این هم **[نامشخص روی D5H/X28]** است تا وقتی ماژول‌های موجود روی دستگاه فهرست شوند.
3. **معماری درست: یک مدل سیاستی واحد (zone/rule/set) + دو backend** (`xtables` و `nftables`)، با تشخیص قابلیت در زمان اجرا (capability probe) و انتخاب خودکار. هیچ‌وقت هر دو backend را هم‌زمان روی یک جدول فعال نکنید؛ اختلاط nft و iptables-legacy رفتار NAT/اولویت chain را غیرقابل پیش‌بینی می‌کند (هرچند از 4.18 ناسازگاری NAT بین این دو برداشته شده، ترکیبشان در محصول خانگی منبع باگ است). [تأییدشده برای 4.18؛ توصیه محصولی از ماست]
4. **Suricata/Snort به‌صورت IPS خطی (inline) پیش‌فرض نباشد.** روی T750 (چهار هسته Cortex-A55 @2GHz [تأییدشده از MediaTek]) از نظر CPU ناممکن نیست، اما RAM دقیق D5H/X28 **[نامشخص]** است و گزارش‌های مرجع برای Suricata با رول‌ست ET Open صدها مگابایت RAM و افت throughput جدی نشان می‌دهند [ادعا]. حالت پیشنهادی: IDS غیرفعال‌پیش‌فرض، اختیاری، با رول‌ست حداقلی و فقط روی ترافیک منتخب (مثلاً WAN→LAN یا IoT egress)، نه همه فلوها.
5. **UPnP/NAT-PMP/PCP پیش‌فرض خاموش.** [تأییدشده] این پروتکل‌ها احراز هویت ندارند؛ هر برنامه روی LAN می‌تواند پورت باز کند و پیاده‌سازی‌های خراب روی WAN هم پاسخ داده‌اند.
6. **Kill-switch فقط «حذف lan→wan» نیست**؛ سه لایه می‌خواهد: فایروال (forwarding)، مسیریابی (blackhole/unreachable در جدول تونل) و DNS/IPv6. وگرنه نشت دارد. [ادعا/تجربه مرجع، ولی منطقش قابل تست است]

---

## ۲) nftables در برابر iptables-legacy روی 4.19

### ۲.۱ واقعیت‌های نسخه‌ای

| قابلیت | از کرنل | روی 4.19؟ |
|---|---|---|
| nf_tables پایه | 3.13 | بله، اگر در کانفیگ روشن باشد |
| flowtable (software offload) | 4.16 | بله، اگر روشن باشد |
| connlimit در nft (با باگ تا 4.19.10) | 4.18 | بله ولی نسخه دقیق vendor مهم است |
| tproxy statement | 4.19 | بله |
| NAT در خانواده `inet` (یک جدول برای v4+v6) | 5.2 | **نه** → جدول‌های جدا `ip` و `ip6` لازم است |
| ingress hook در `inet` | 5.10 | **نه** |
| hardware flow offload / VLAN+PPPoE در flowtable | 5.13 | **نه** |

منبع جدول: ویکی nftables و مستندات کرنل [تأییدشده].

نتیجه عملی: حتی اگر nft روی دستگاه vendor روشن باشد، **firewall4 آماده OpenWrt 22.03+ را نمی‌شود عیناً آورد**؛ fw4 از 22.03 پیش‌فرض OpenWrt است و روی کرنل 5.10 آن نسخه بنا شده [تأییدشده]. banIP جدید هم صریحاً OpenWrt با nft/firewall4 می‌خواهد و دستگاه زیر 256MB RAM را پشتیبانی نمی‌کند؛ نسخه‌های جدیدش حتی OpenWrt 23.x را به‌خاطر قدیمی بودن کرنل/کتابخانه nft رد می‌کنند [تأییدشده از README پروژه]. پس روی 4.19 یا باید backend اختصاصی HomeNet نوشت، یا xtables.

یک مرجع هم‌خانواده (نه هدف): در یک دستگاه T750 دیگر، کرنل vendor 4.19.190 «بدون nftables» گزارش شده و userspace بر پایه OpenWrt 19.07 بوده [ادعا — یک دستگاه، یک گزارش]. این ثابت نمی‌کند D5H/X28 هم همین‌اند، ولی نشان می‌دهد فرض «vendor حتماً nft را روشن کرده» خطرناک است.

### ۲.۲ جدول مقایسه

| معیار | iptables-legacy (xtables) + ipset | nftables (روی 4.19، اگر روشن باشد) |
|---|---|---|
| شانس وجود در کرنل vendor 4.19 | بالا [ادعا] | نامشخص؛ باید probe شود |
| سازگاری با شتاب‌دهی vendor (HW NAT/PPE) | معمولاً مسیر تست‌شده vendor [ادعا] | نامشخص؛ ممکن است offload را دور بزند یا برعکس |
| IPv4+IPv6 | دو ابزار جدا (`iptables`/`ip6tables`)، خطر ناهماهنگی | در 4.19 عملاً باز هم جدول جدا؛ مزیت `inet` از 5.2 است |
| ست‌های بزرگ (geo/banlist) | ipset `hash:net` با timeout و swap اتمیک؛ بالغ [تأییدشده] | set بومی، atomic load؛ banIP از همین استفاده می‌کند [تأییدشده] |
| به‌روزرسانی اتمیک کل رول‌ست | ضعیف؛ `iptables-restore` نیمه‌اتمیک، پنجره ناسازگاری دارد | قوی؛ تراکنش netlink [تأییدشده] |
| rate-limit / anti-scan | `hashlimit`، `recent`، `connlimit` بالغ [تأییدشده] | `limit` + meter/set با timeout؛ `recent` معادل مستقیم ندارد، باید با set پویا ساخت |
| لاگ و شمارنده | LOG target + counters | log + counter بومی، انعطاف‌پذیرتر |
| اکوسیستم آماده (fw4/banIP/miniupnpd-nft) | fw3 قدیمی، banIP جدید ندارد | fw4/banIP هست ولی نسخه کرنل/کتابخانه جدید می‌خواهد |
| آینده (اگر کرنل بالا رفت) | بن‌بست؛ باید مهاجرت کرد | مسیر درست بلندمدت |
| ریسک اصلی | دوگانگی v4/v6، رول‌های خطی زیاد = کندی | نبودن در کانفیگ vendor، ناسازگاری offload، کمبود قابلیت 5.x |

**توصیه:** مدل سیاستی انتزاعی + backend xtables اول (برای رسیدن به محصول روی 4.19)، backend nft دوم با همان تست‌ها. هیچ قابلیت کاربرپسندی نباید مستقیم به سینتکس یک backend گره بخورد.

---

## ۳) پیش‌فرض انکار روی WAN (default-deny)

- Zoneها: `wan` (input=REJECT/DROP، forward=DROP)، `lan/trusted`، `iot`، `guest`، `vpn`. forwarding فقط صریح و یک‌طرفه: trusted→wan، trusted→iot، iot→wan (یا هیچ، برای دوربین)، guest→wan. هرگز wan→lan بدون رول صریح port-forward/pinhole. این همان الگوی پیش‌فرض OpenWrt است [تأییدشده].
- استثناهای WAN فقط این‌ها: DHCP renew (UDP 68)، ICMP/ICMPv6 ضروری (بخش ۷)، DHCPv6 client (UDP 546 از fe80::/10)، و پاسخ established/related از conntrack. بقیه drop با شمارنده (لاگ محدودشده).
- **واقعیت CGNAT:** روی سیم‌کارت/5G ایران کاربر اغلب پشت CGNAT است و اصلاً IP عمومی ورودی ندارد؛ port-scan ورودی و port-forward آنجا بی‌معناست. UI نباید «محافظت از اسکن» را وقتی WAN خصوصی/CGNAT است به‌عنوان دستاورد بفروشد؛ وضعیت «WAN عمومی نیست» باید صریح نمایش داده شود. [استنتاج محصولی]
- مدیریت دستگاه (وب/SSH) هرگز روی WAN پیش‌فرض باز نباشد؛ اگر کاربر فعال کرد: فقط با allowlist IP + rate-limit + هشدار.
- Anti-spoofing: drop بسته ورودی WAN با مبدأ RFC1918/loopback/link-local (به‌جز استثناهای DHCP/ICMPv6)، drop مبدأ LAN با IP خارج از سابنت LAN (egress filtering)، drop `ct state invalid`، drop فلگ‌های نامعتبر TCP (NULL/XMAS و ترکیب‌های غیرممکن) — با شمارنده، بدون لاگ سیلابی.

---

## ۴) تشخیص port-scan

ابزارهای کرنلی موجود در xtables [تأییدشده]: `recent` (ردیابی IP در پنجره زمانی)، `hashlimit` (محدودیت نرخ به‌ازای مبدأ)، `connlimit`، و ماژول `psd` در xtables-addons (خارج از mainline؛ نسخه‌های جدیدش کرنل 5.4+ می‌خواهند [ادعا]، پس روی 4.19 به آن تکیه نکنید).

طرح پیشنهادی (xtables):
- فقط روی بسته‌های NEW به پورت‌های بسته/مدیریتی WAN شمارش شود، نه همه SYNها؛ وگرنه کاربر عادی با مرورگر/بازی false positive می‌گیرد.
- آستانه محافظه‌کارانه: مثلاً ≥۱۵ پورت متمایز یا ≥۳۰ تلاش NEW ناموفق در ۶۰ ثانیه از یک مبدأ → افزودن به ipset `scan_ban` با timeout پلکانی (۱۵ دقیقه، بعد ۱ ساعت، بعد ۲۴ ساعت).
- `recent` پیش‌فرض فقط ۱۰۰ آدرس در هر جدول نگه می‌دارد [تأییدشده از manpage]؛ برای مقیاس بزرگ ipset با timeout بهتر است. اندازه جدول‌ها باید سقف داشته باشد تا خودِ مکانیزم ضد اسکن ابزار DoS حافظه نشود.
- در nft: set پویا با `timeout` + meter؛ همان منطق، پیاده‌سازی متفاوت.
- لاگ: فقط اولین رخداد هر IP در هر پنجره، با `limit` سراسری (مثلاً ۵/دقیقه). لاگ بدون سقف = پر شدن فلش و CPU.
- صادقانه در UI: «تشخیص اسکن» روی CGNAT و روی IPv6 با privacy address ارزش محدود دارد؛ اسکن کند (slow scan) از آستانه رد می‌شود. این قابلیت بیشتر برای کم‌کردن نویز و brute-force است تا امنیت واقعی؛ امنیت واقعی همان default-deny است.

---

## ۵) Geo-blocking و banlist (سبک banIP)

- banIP مرجع خوبی برای طراحی است: feedهای آماده (کشور، ASN، bogon، فهرست‌های reputation مثل debl/cinsscore/turris)، جدول جدا، IPv4+IPv6، بارگذاری اتمیک set، allow/block محلی، و مانیتور لاگ برای ban خودکار ورود ناموفق [تأییدشده]. اما خودش روی 4.19 قابل نصب فرض نمی‌شود (fw4 + کرنل جدید می‌خواهد).
- معادل xtables: هر feed → ipset `hash:net` (v4) و `hash:net family inet6` (v6)؛ به‌روزرسانی با ساخت set موقت و `ipset swap` برای اتمیک بودن؛ یک رول `-m set --match-set X src -j DROP` به‌جای هزاران رول خطی [تأییدشده: ipset هش است و یک lookup دارد].
- `xt_geoip` (xtables-addons) جایگزین است ولی ماژول خارج از درخت می‌خواهد و نسخه جدیدش کرنل 5.4+ [ادعا]؛ روی vendor 4.19 یعنی نگهداری پچ کرنل — **توصیه نمی‌شود**. CIDRهای کشور در ipset ساده‌تر و قابل حمل بین هر دو backend است.
- اندازه: انتخاب کوچک banIP حدود ۲۰ هزار IP است و خود پروژه هشدار OOM روی دستگاه کم‌حافظه و «همه feedها را روشن نکنید» می‌دهد [تأییدشده]. سقف پیش‌فرض HomeNet: مجموع ≤۵۰ هزار prefix، با نمایش مصرف RAM تخمینی و رد کردن feed اگر از بودجه گذشت.
- جهت مهم است: feedهای reputation مبدأ مهاجم‌اند → inbound (WAN input+forward). feedهای DNS/DoH مقصدند → outbound از LAN. قاطی‌کردن جهت، یا بی‌اثر است یا اینترنت کاربر را می‌شکند.
- Geo-blocking مرز امنیتی نیست: VPN/پروکسی/سرور ابری کشور را عوض می‌کند و پایگاه CIDR کشور خطا و کهنگی دارد. کاربرد مشروع: کم‌کردن نویز روی سرویس عمومی (مثلاً فقط کشور خود کاربر به SSH/وب مدیریت). هرگز پیش‌فرض روشن نباشد، هرگز کشور خود کاربر/allowlist را نبندد، و قبل از اعمال، «اگر خودت را قفل کردی چه می‌شود» در UI گفته شود.
- یکپارچگی feed: فقط HTTPS، بررسی امضا/هش اگر منبع دارد، نگه‌داشتن نسخه قبلی و rollback اگر دانلود خراب/خالی بود (feed خالی نباید set را خالی یا همه‌چیز را ببندد)، به‌روزرسانی زمان‌بندی‌شده با jitter، نه در هر بوت.

---

## ۶) سبک fail2ban (ban از روی لاگ)

- fail2ban واقعی: پایتون، حدود ۱۰–۳۰MB RAM در گزارش‌ها [ادعا]، فقط محلی. CrowdSec سنگین‌تر است (۵۰–۱۸۰MB + bouncer در گزارش‌های مختلف [ادعا]) و به API مرکزی وصل می‌شود — برای مودم خانگی و حریم خصوصی، پیش‌فرض مناسبی نیست.
- banIP نشان می‌دهد مانیتور لاگ سبک داخل خود فایروال ممکن است: خواندن logread و ban ورود ناموفق SSH/LuCI [تأییدشده].
- طرح HomeNet: یک watcher کوچک (ترجیحاً همان زبان agent اصلی، نه پایتون جدا) که فقط چند الگوی مشخص را می‌خواند: ورود ناموفق SSH/وب، تلاش روی پورت مدیریت از WAN. خروجی: افزودن به ipset/set با timeout پلکانی. allowlist LAN مدیریت همیشه مستثنا، تا کاربر خودش را قفل نکند؛ سقف تعداد ban هم‌زمان؛ banها بعد از ریبوت یا پاک شوند یا با سقف زمانی برگردند (نه دائمی بی‌صدا).
- نرخ‌محدودیت کرنلی (`hashlimit` روی پورت مدیریت) لایه اول است و بدون daemon کار می‌کند [تأییدشده]؛ watcher لایه دوم.

---

## ۷) فایروال IPv6

- در IPv6 NAT نجات‌بخش وجود ندارد؛ هر دستگاه LAN می‌تواند آدرس عمومی بگیرد. پس default-deny ورودی روی v6 **مهم‌تر** از v4 است: wan6 در همان zone wan، forward ورودی DROP، فقط established/related و pinhole صریح به‌ازای دستگاه+پورت. [تأییدشده: الگوی OpenWrt]
- ICMPv6 را کامل نبندید؛ IPv6 می‌شکند (PMTU، همسایه‌یابی). فهرست ضروری ورودی/فوروارد (سبک OpenWrt/RFC 4890): echo-request/reply (قابل خاموش‌کردن توسط کاربر)، destination-unreachable، packet-too-big، time-exceeded، parameter-problem/bad-header، و برای لینک مستقیم: router-solicitation/advertisement و neighbour-solicitation/advertisement فقط از link-local. با rate-limit معقول، نه آن‌قدر کم که خودش DoS شود. [تأییدشده]
- RA جعلی از LAN/IoT باید drop شود (فقط WAN حق RA دارد)؛ DHCPv6 سرور جعلی روی LAN/IoT هم همین‌طور. روی zoneهای داخلی، input به خود روتر فقط DHCP/DNS و برای trusted مدیریت.
- Pinhole v6 باید به IID پایدار دستگاه گره بخورد، نه آدرس کامل، تا با عوض‌شدن prefix اپراتور نشکند؛ و UI نشان دهد این سرویس واقعاً از اینترنت دیده می‌شود.
- Kill-switch و geo/ban و anti-scan باید نسخه v6 هم داشته باشند؛ هر قابلیتی که فقط v4 است، روی شبکه دوپشته نشت/دورزدن دارد.

---

## ۸) جداسازی IoT

- مدل سه‌سطحی مرجع [ادعا/رویه رایج]: trusted (گوشی/لپ‌تاپ/NAS و کنترلر خانه هوشمند)، iot (تلویزیون/دوربین/پریز)، guest. قاعده اصلی stateful: trusted→iot مجاز، iot→trusted ممنوع (پاسخ established برمی‌گردد)، iot→مدیریت روتر ممنوع، iot→iot تا حد ممکن ممنوع.
- لایه ۲ هم لازم است: client isolation روی SSID مهمان/IoT، وگرنه دو دستگاه روی یک SSID بدون عبور از فایروال L3 همدیگر را می‌بینند [تأییدشده از نظر مکانیزم]. اینکه درایور وای‌فای vendor روی D5H/X28 isolation و SSID جدا و VLAN per-SSID را واقعاً پشتیبانی کند **[نامشخص]** است و باید در فهرست probe باشد؛ اگر نشد، guest SSID با isolation جایگزین حداقلی است.
- mDNS/SSDP برای Chromecast/AirPlay بین zoneها ذاتاً نمی‌گذرد؛ reflector اختیاری و پیش‌فرض خاموش باشد، چون سطح حمله و نشت اطلاعات دستگاه‌ها را برمی‌گرداند. استثنای دستی کاربر برای یک دستگاه مشخص بهتر از reflector عمومی است.
- Egress IoT: DNS اجباری به resolver روتر (بستن 53/853 خروجی مستقیم از iot، با آگاهی از اینکه DoH روی 443 کامل بسته نمی‌شود)، گزینه «دوربین بدون اینترنت» (iot→wan ممنوع، فقط trusted→دوربین)، و سقف نرخ/اتصال برای دستگاه آلوده به بات‌نت.
- UPnP روی zone iot/guest هرگز؛ وگرنه جداسازی با یک درخواست AddPortMapping دور زده می‌شود.

---

## ۹) UPnP / NAT-PMP / PCP

- [تأییدشده] IGD/UPnP و NAT-PMP احراز هویت ندارند؛ هر برنامه LAN می‌تواند پورت باز کند. CERT/CC گزارش کرده میلیون‌ها دستگاه به probe خارجی NAT-PMP پاسخ داده‌اند و نگاشت مخرب/افشای اطلاعات ممکن بوده؛ علت غالب، پیکربندی غلط miniupnpd و گوش‌دادن روی WAN بوده. CallStranger (CVE-2020-12695) هم نمونه نقص پروتکلی UPnP است [ادعا در جزئیات، اصل ماجرا شناخته‌شده].
- سیاست HomeNet: **پیش‌فرض خاموش**؛ روشن‌کردن فقط برای zone trusted، فقط روی اینترفیس LAN (هرگز WAN؛ SSDP روی UDP 1900 از WAN drop)، حالت امن: هر دستگاه فقط برای IP خودش نگاشت بسازد، بازه پورت محدود و پورت‌های مدیریت/حساس ممنوع، lease سقف‌دار (نه دائمی)، فهرست نگاشت‌های فعال در UI با دکمه حذف، و لاگ هر نگاشت.
- miniupnpd باید با backend فعال هم‌خوان باشد (نسخه iptables یا nft) و رول‌هایش در chain جدا و قابل پاک‌سازی کامل با خاموش‌کردن قابلیت باشد؛ نگاشت یتیم بعد از خاموشی نباید بماند.
- روی CGNAT، UPnP هیچ فایده‌ای برای ورودی اینترنت ندارد؛ UI این را بگوید تا کاربر بی‌دلیل روشنش نکند.

---

## ۱۰) Suricata / Snort روی T750 — امکان‌سنجی

واقعیت سخت‌افزاری: T750/MT6890 چهار هسته Cortex-A55 @2GHz و LPDDR4x است [تأییدشده، MediaTek]. اما RAM و فلش دقیق D5H و X28 در این تحقیق **[نامشخص]** ماند؛ دستگاه‌های مرجع T750 از ۱ تا ۲ گیگابایت RAM دیده شده‌اند [ادعا] و نباید به D5H/X28 تعمیم داده شود.

هزینه IDS از گزارش‌های مرجع (Raspberry Pi 4 و ARM64 هم‌کلاس، نه D5H/X28) [همه ادعا]:
- Suricata + ET Open: حدود ۳۵۰–۵۰۰MB RAM در حالت بیکار، تا ~۱GB زیر بار؛ throughput واقعی IDS حدود ۸۰–۱۲۰Mbps روی Pi 4؛ بارگذاری رول ده‌ها ثانیه.
- نتیجه: روی مودمی که باید 5G چندصد مگابیتی + Wi-Fi + VPN + QoS را هم بچرخاند، IPS خطی روی همه ترافیک یعنی یا گلوگاه، یا drop بسته، یا داغ‌کردن/ throttling.

مکانیزم inline [تأییدشده از مستندات Suricata]: NFQUEUE با iptables/nftables؛ اگر فرایند بخوابد و `bypass` نباشد همه ترافیک می‌افتد (fail-closed)، با `bypass` بی‌صدا fail-open می‌شود. هر دو برای محصول خانگی بدند اگر کاربر نداند. همچنین flow offload/شتاب‌دهی سخت‌افزاری فلوهای established را از مسیر بازرسی بیرون می‌برد؛ IDS و offload هم‌زمان روی یک فلو یعنی بازرسی ناقص بی‌صدا — باید صریح انتخاب شود کدام فلوها offload نمی‌شوند.

**حکم:**
- پیش‌فرض: بدون Suricata/Snort. امنیت پایه از default-deny + جداسازی + banlist + به‌روزرسانی می‌آید، نه DPI.
- فاز اختیاری «IDS سبک»: فقط alert (نه drop)، رول‌ست بریده‌شده (چند صد رول مرتبط با IoT/C2/scan، نه ET Open کامل)، فقط روی iot→wan و wan→lan منتخب، سقف سخت CPU/RAM با watchdog که در فشار، IDS را می‌کشد نه اینترنت را، لاگ EVE چرخشی با سقف حجم روی فلش، و نمایش صادقانه «در سرعت‌های بالا ممکن است بسته از دست برود».
- Snort 3 در برابر Suricata: برای این کلاس دستگاه مزیت تعیین‌کننده‌ای در منابع دیده نشد؛ اگر روزی انتخاب شد، Suricata به‌خاطر چندنخی و NFQUEUE بالغ‌تر گزینه اول تست است [ادعا/استنتاج].
- جایگزین ارزان‌تر و مفیدتر برای کاربر خانگی: تشخیص ناهنجاری سبک روی متادیتا (اتصال خروجی IoT به IP/پورت غیرمعمول، نرخ اتصال، DNS مشکوک از resolver خود روتر) بدون DPI. این را «IDS» ننامید؛ «هشدار رفتار شبکه» است.

---

## ۱۱) یکپارچگی با kill-switch و چند WAN

- سه لایه لازم [ادعا/تجربه مرجع، قابل تست]: (۱) فایروال: حذف forwarding از zone تحت سیاست به wan و فقط اجازه به zone vpn؛ (۲) مسیریابی: جدول سیاست با default فقط تونل + مسیر `unreachable/blackhole` پایانی تا با افت تونل، lookup به جدول اصلی و WAN برنگردد؛ (۳) نشت‌های جانبی: DNS (resolver روتر نباید از WAN بپرسد وقتی سیاست kill-switch فعال است؛ بستن 53 خروجی مستقیم)، IPv6 (یا `::/0` داخل تونل یا drop فوروارد v6)، و ترافیک خود روتر (به‌روزرسانی/ساعت) که زیر هیچ‌کدام از دو لایه اول نیست و باید سیاست جدا داشته باشد.
- ترتیب بوت: رول‌های kill-switch قبل از بالا آمدن WAN اعمال شوند؛ پنجره «بوت تا اعمال فایروال» نشت است. همین برای default-deny.
- تعارض با failover چند WAN: kill-switch سراسری با «فیل‌اور خودکار به سیم‌کارت دوم» ناسازگار است مگر سیاست به‌ازای گروه دستگاه تعریف شود (مثلاً trusted سخت‌گیر، iot/guest آزاد). مدل داده باید kill-switch را به zone/گروه گره بزند، نه یک کلید جهانی.
- تست پذیرش kill-switch باید با قطع واقعی endpoint و گرفتن ترافیک روی WAN انجام شود (صفر بسته clear از zone تحت سیاست)، نه با نگاه‌کردن به رول‌ها.

---

## ۱۲) محدودیت‌ها و ناشناخته‌های D5H/X28 (چک‌لیست probe)

تا این‌ها خوانده نشوند، هیچ ادعای «روی دستگاه کار می‌کند» معتبر نیست:

1. `uname -r` دقیق هر دو دستگاه و `/proc/config.gz` یا کانفیگ کرنل: `CONFIG_NF_TABLES`، `CONFIG_NFT_*`، `CONFIG_IP_SET` و انواعش، `CONFIG_NETFILTER_XT_MATCH_RECENT/HASHLIMIT/CONNLIMIT`، `CONFIG_NF_CONNTRACK`، `CONFIG_NF_FLOW_TABLE`، `CONFIG_NETFILTER_XT_TARGET_NFQUEUE`.
2. فهرست ماژول‌های موجود در firmware و اینکه بارگذاری ماژول خارج از درخت ممکن/مجاز است یا نه (امضای ماژول؟).
3. RAM/فلش واقعی هر دو مدل و حافظه آزاد در بار عادی (Wi-Fi+5G+VPN).
4. مسیر شتاب‌دهی vendor: HW NAT/PPE/WED چه فلوهایی را از netfilter بیرون می‌برد و آیا با رول‌های ما (mark/set/NFQUEUE) تداخل دارد.
5. توان وای‌فای vendor: SSID جدا، client isolation، VLAN per-SSID، bridge جدا برای guest/iot.
6. miniupnpd موجود است؟ نسخه و backend آن چیست؟ روی WAN گوش می‌دهد؟
7. IPv6 اپراتور: prefix delegation هست یا فقط آدرس تکی؟ RA/DHCPv6 کدام؟

---

## ۱۳) تسک‌های کدنویس + معیار پذیرش

> همه تست‌ها اول در QEMU/netns روی لینوکس 4.19 (یا نزدیک‌ترین در دسترس) و بدون تماس با سخت‌افزار؛ تست دستگاهی فقط بعد از probe بخش ۱۲.

**T1 — مدل سیاستی و backend xtables (پایه)**
مدل zone/forwarding/rule/set مستقل از backend؛ تولید رول iptables+ip6tables+ipset؛ اعمال اتمیک تا حد ممکن با rollback در خطا.
- پذیرش: تست netns سه zone (wan/lan/iot)؛ wan→lan و iot→lan drop، lan→wan و lan→iot مجاز، established برگشت مجاز؛ اعمال رول خراب، رول‌ست قبلی را دست‌نخورده نگه می‌دارد؛ خروجی رول‌ها snapshot تست دارد.

**T2 — capability probe**
تشخیص در اجرا: nft هست؟ ipset/recent/hashlimit/NFQUEUE هست؟ نسخه کرنل؟ نتیجه در UI/لاگ و انتخاب backend.
- پذیرش: روی محیط بدون nft، بدون خطای کاربر به xtables می‌افتد؛ روی محیط با nft، backend nft انتخاب می‌شود؛ هیچ‌وقت هر دو هم‌زمان فعال نیستند (تست).

**T3 — backend nftables (جدول جدا ip/ip6 برای 4.19)**
همان مدل T1 با nft؛ بدون اتکا به NAT در `inet`.
- پذیرش: همان مجموعه تست T1 روی هر دو backend سبز است (تست پارامتری مشترک).

**T4 — anti-scan + rate-limit مدیریت**
hashlimit روی پورت‌های مدیریت + شمارش تلاش ناموفق و ban پلکانی در ipset/set با سقف اندازه و لاگ محدود.
- پذیرش: اسکن مصنوعی (nmap در netns) بعد از آستانه ban می‌شود؛ ترافیک عادی مرورگر/دانلود موازی ban نمی‌شود؛ لاگ در اسکن ۱۰ هزار بسته‌ای از سقف تعیین‌شده بیشتر نمی‌شود؛ allowlist مدیریت هرگز ban نمی‌شود.

**T5 — banlist/geo با ipset swap**
feedها به‌صورت set جدا با جهت inbound/outbound، سقف مجموع prefix و بودجه RAM، به‌روزرسانی HTTPS با نگه‌داشتن نسخه قبلی و rollback، allowlist همیشه مقدم.
- پذیرش: feed خراب/خالی رول‌ست فعلی را خراب نمی‌کند؛ swap در حین ترافیک قطعی نمی‌سازد؛ عبور از سقف با پیام روشن رد می‌شود؛ تست جهت: IP در feed ورودی از LAN خروجی بسته نمی‌شود و برعکس.

**T6 — watcher سبک سبک‌fail2ban**
خواندن لاگ ورود ناموفق SSH/وب، ban پلکانی، سقف هم‌زمانی، انقضای خودکار.
- پذیرش: ۵ ورود ناموفق → ban موقت؛ ورود موفق از LAN مدیریت در حین ban IP مهاجم کار می‌کند؛ بعد از انقضا دسترسی برمی‌گردد؛ مصرف RAM watcher اندازه‌گیری و گزارش می‌شود.

**T7 — IPv6 کامل**
zone v6 هم‌تراز v4، ICMPv6 ضروری، drop RA/DHCPv6 جعلی از داخلی، pinhole بر اساس IID.
- پذیرش: تست netns v6: ورودی ناخواسته drop، PMTUD با packet-too-big کار می‌کند، RA از iot drop می‌شود، با تعویض prefix pinhole سالم می‌ماند.

**T8 — جداسازی IoT/guest**
zone جدا، client isolation (در حد توان درایور)، DNS اجباری، گزینه دوربین بدون اینترنت، mDNS reflector پیش‌فرض خاموش.
- پذیرش: iot به lan و به مدیریت روتر نمی‌رسد، trusted به iot می‌رسد، دو کلاینت iot همدیگر را نمی‌بینند (اگر درایور اجازه دهد؛ وگرنه محدودیت مستند می‌شود)، DNS مستقیم iot به بیرون drop و به resolver روتر هدایت می‌شود.

**T9 — UPnP امن و پیش‌فرض خاموش**
فقط trusted، فقط LAN، secure-mode (فقط IP خود دستگاه)، سقف lease و بازه پورت، فهرست و حذف نگاشت در UI، پاک‌سازی کامل هنگام خاموشی.
- پذیرش: درخواست از iot/guest/WAN رد می‌شود؛ دستگاه نمی‌تواند برای IP دیگری نگاشت بسازد؛ خاموش‌کردن، همه نگاشت‌ها را حذف می‌کند؛ روی CGNAT هشدار بی‌فایدگی نمایش داده می‌شود.

**T10 — kill-switch سه‌لایه به‌ازای zone**
فایروال + جدول مسیریابی blackhole + DNS/IPv6، اعمال قبل از WAN در بوت، سازگار با failover گروه‌های دیگر.
- پذیرش: با قطع endpoint، صفر بسته clear از zone تحت سیاست روی WAN دیده می‌شود (tcpdump در تست)، شامل DNS و IPv6؛ گروه بدون kill-switch هم‌زمان اینترنت دارد؛ ریبوت در حین قطعی تونل نشت نمی‌سازد.

**T11 — (اختیاری، بعد از probe حافظه) IDS سبک**
Suricata alert-only با رول بریده، فقط ترافیک منتخب، watchdog منابع، لاگ چرخشی سقف‌دار؛ تصمیم offload صریح.
- پذیرش: بنچمارک throughput/CPU/RAM روی سخت‌افزار واقعی گزارش می‌شود؛ زیر فشار، IDS می‌میرد نه اینترنت؛ درصد بسته ازدست‌رفته نمایش داده می‌شود؛ پیش‌فرض خاموش است.

**T12 — مشاهده‌پذیری**
شمارنده drop به‌ازای علت (wan-in، scan-ban، geo، iot-isolation، killswitch) در UI، بدون لاگ سیلابی و بدون ذخیره محتوای ترافیک.
- پذیرش: هر drop در تست‌ها در شمارنده درست می‌نشیند؛ لاگ روزانه سقف حجم دارد؛ هیچ payload کاربر ذخیره نمی‌شود.

---

## ۱۴) منابع

- nftables از کرنل 3.13 و فهرست قابلیت‌ها بر اساس نسخه (flowtable 4.16، NAT در inet از 5.2، ingress در inet از 5.10): https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13
- مستندات کرنل، flowtable از 4.16: https://www.kernel.org/doc/html/v5.12/networking/nf_flowtable.html
- OpenWrt 22.03 و firewall4 مبتنی بر nftables (کرنل 5.10): https://forum.openwrt.org/t/openwrt-22-03-0-first-stable-release/136252
- banIP (پیش‌نیاز fw4، حداقل 256MB RAM، feedها، مانیتور لاگ): https://github.com/liuxiaobing/packages/blob/HEAD/net/banip/files/README.md
- MediaTek T750/MT6890 (چهار هسته Cortex-A55 @2GHz): https://www.mediatek.com/products/5g-broadband/mediatek-t750
- مرجع هم‌خانواده T750 با کرنل vendor 4.19.190 بدون nftables (نه D5H/X28): https://github.com/dpusta/telstra-5g-modem-2/blob/main/docs/FINDINGS.md
- ماژول‌های recent/hashlimit و ipset در xtables: https://manpages.debian.org/wheezy/iptables/ip6tables.8.en.html و https://oneuptime.com/blog/post/2026-03-20-iptables-rate-limiting-ddos/view
- Geo-blocking با ipset در برابر xt_geoip: https://oneuptime.com/blog/post/2026-03-20-geoip-blocking-iptables-nftables/view و https://introserv.com/tutorials/linux-firewall-block-traffic-by-country-with-geoip/
- Suricata روی ARM/Pi 4 (مصرف RAM و throughput، ادعا): https://github.com/mahdihedhli/vedetta/blob/HEAD/research/deep-dive-suricata-integration.md و https://www.hvr.biz/articles/topic.php?slug=monitoring-network-traffic-with-suricata-on-low-cost-arm64-s
- Suricata inline/NFQUEUE و bypass: https://docs.suricata.io/en/suricata-8.0.8/_sources/ips/setting-up-ipsinline-for-linux.rst.txt
- fail2ban در برابر CrowdSec (مصرف منابع، ادعا): https://igprod.net/crowdsec-vs-fail2ban و https://www.deployhq.com/blog/fail2ban-comprehensive-protection-for-your-servers
- ریسک NAT-PMP/UPnP (CERT/CC): https://www.kb.cert.org/vuls/id/184540
- فایروال IPv6 و ICMPv6 ضروری در OpenWrt: https://oneuptime.com/blog/post/2026-03-20-configure-ipv6-firewall-home-routers/view
- جداسازی IoT/guest و client isolation: https://netchecklab.com/blog/guest-network-and-iot-isolation-at-home و https://trendswheel.com/how-to/how-to-secure-home-wifi-router-guest-iot-vlan-isolation-firewall
- kill-switch سه‌لایه و نشت DNS/IPv6: https://fvpn.net/en/blog/openwrt-kill-switch/ و https://packetsaver.com/vpn-kill-switch-router/
