# لایهٔ VPN/Proxy در HomeNet OS — ترکیب‌بندی نهایی (LAB_ONLY)

> وضعیت: **LAB_ONLY** — تحقیق و طراحی؛ بدون نوشتن روی GitHub، بدون تست سخت‌افزار، بدون ادعای firmware قابل فلش.
> هدف سخت‌افزاری فرضی: کلاس GreenPacket D5H-EA62 / ZLT X28، کرنل **4.19**، حدود **1GB RAM / 1GB NAND** (طبق تسک؛ روی برد واقعی باید دوباره اندازه‌گیری شود).
> تاریخ تحقیق: 2026-12-25 (Asia/Tehran)
> یافته‌های قبلیِ داده‌شده: sing-box فاقد XHTTP بومی؛ Xray فاقد Hysteria2/TUIC بومیِ قابل اتکا؛ WRTPro رقیب با پنل فارسی. این سند آن‌ها را مبنا می‌گیرد و جاهایی که منابع جدید نشانهٔ تغییر می‌دهند، صریح علامت می‌زند.

## برچسب اطمینان

- **[تأییدشده]** = در مستندات/مخزن رسمی یا متن لایسنس/کرنل دیده شد.
- **[ادعا]** = گفتهٔ فروشنده/وبلاگ/فورک/صفحهٔ ثالث؛ برای تصمیم نهایی کافی نیست.
- **[استنتاج طراحی]** = نتیجه‌گیری مهندسی این سند از ترکیب منابع؛ باید با تست LAB/QEMU/برد اثبات شود.
- **[نیازمند بازبینی در پین نسخه]** = پروتکل‌ها سریع عوض می‌شوند؛ در لحظهٔ بیلد، نسخهٔ دقیق هسته و `check` کانفیگ ملاک است، نه این سند.

---

## ۱) تصمیم اجرایی (بهترین انتخاب)

### انتخاب اصلی

**یک کنترل‌پلین فارسیِ خودِ HomeNet OS + دو هستهٔ جدا به‌صورت پروسهٔ مستقل، با فقط یک هستهٔ فعال در هر لحظه:**

| نقش | انتخاب | چرا |
|---|---|---|
| پنل/کنترل‌پلین | **کد خودمان** (نه fork مستقیم PassWall/HomeProxy/OpenClash/WRTPro) | UX فارسی/RTL، مدل دادهٔ multi-WAN/QoS/دستگاه، و مرز لایسنس تمیز |
| هستهٔ پیش‌فرض (default) | **sing-box** | پوشش پهن: Hysteria2/TUIC/WireGuard/TUN/TPROXY/Redirect/rule-set/DNS در یک باینری Go [تأییدشده] |
| هستهٔ تخصصی XHTTP/REALITY/Vision | **Xray-core** | خانهٔ XHTTP و REALITY/XTLS؛ sing-box XHTTP ندارد (یافتهٔ قبلی) |
| هستهٔ سوم | **mihomo فقط به‌عنوان گزینهٔ وارداتی/آزمایشی، نه پیش‌فرض فریمور** | اکوسیستم Clash/fake-ip قوی است، ولی هستهٔ سوم = حجم، سطح حمله و ماتریس تست سه‌برابر |
| WireGuard پرسرعت | **kmod-wireguard کرنلی** وقتی ماژول 4.19 موجود/بک‌پورت‌شده باشد؛ وگرنه endpoint کاربرفضای sing-box | مسیر کرنلی از TUN/userspace سریع‌تر است [استنتاج/ادعای عملکردی] |
| رهگیری شفاف پیش‌فرض | **TPROXY (TCP+UDP) روی nftables/iptables موجود** + Redirect فقط fallback TCP | حفظ مقصد اصلی، UDP واقعی، بدون پشتهٔ شبکهٔ کاربرفضا |
| حالت جایگزین | **TUN (sing-box/mihomo)** برای سازگاری/ICMP/برنامه‌های خاص، نه پیش‌فرض روی 4.19 | auto_route/auto_redirect و حلقهٔ مسیریابی روی multi-WAN پرریسک‌تر است |

**قاعدهٔ طلایی ترکیب:** هرگز sing-box + Xray + mihomo هم‌زمان به‌عنوان data-plane فعال نکنید. هر پروفایل یک `core` دارد؛ سوییچ پروفایل = توقف هستهٔ قبلی، پاک‌سازی mark/route/DNS، بالا آوردن هستهٔ جدید، health-check، و در شکست rollback خودکار. زنجیره‌کردن دو هسته (مثلاً sing-box → SOCKS → Xray برای XHTTP+Hysteria2 هم‌زمان) فقط حالت پیشرفتهٔ opt-in با هشدار کارایی/دیباگ باشد، نه مسیر عادی کاربر خانگی.

### چرا نه فقط یک هسته؟

- فقط sing-box: کاربرِ کانفیگ VLESS+XHTTP (رایج در اشتراک‌های ایرانی) بی‌پاسخ می‌ماند.
- فقط Xray: Hysteria2/TUIC/WireGuard-endpoint/TUN یکپارچه و rule-set مدرن را از دست می‌دهیم (طبق یافتهٔ قبلی؛ نشانه‌های جدیدِ «hysteria transport» در Xray را در §۴ ببینید — تا پین و تست، مبنای محصول نیست).
- فقط mihomo: XHTTP/REALITY در سطح Xray نیست و مدل YAML/Clash با مدل دادهٔ HomeNet یکی نیست؛ واردکردن اشتراک Clash خوب است، وابستگی کامل نه.
- هر سه هم‌زمان: روی 1GB RAM شاید جا شود، ولی روی NAND، آپدیت، امنیت و پشتیبانی نمی‌ارزد.

### چرا پنل آماده را fork نکنیم؟

PassWall2 (GPL-3.0)، HomeProxy (GPL-2.0-only)، OpenClash (MIT ولی وابسته به mihomo GPL-3.0) هر سه LuCI-محورند و مدلشان «یک پروکسی برای LAN» است، نه «gateway چندWAN با سیاست per-device/per-WAN/QoS». fork یعنی ارث‌بردن بدهی LuCI/Lua/Ruby/ucode و قید لایسنس، برای رسیدن به UXای که WRTPro نشان داده کاربر فارسی می‌خواهد ساده و اپ‌مانند باشد. از آن‌ها **الگو** می‌گیریم، نه کد — مگر قطعه‌ای با لایسنس سازگار و attribution کامل و تصمیم حقوقی صریح.

---

## ۲) نقشهٔ اکوسیستم: پنل‌ها

### ۲.۱ PassWall / PassWall2

- **[تأییدشده]** اپ LuCI برای OpenWrt؛ هسته‌های اختیاری Xray، sing-box، Shadowsocks-Rust/SSR، HAProxy؛ اشتراک، تست نود، failover، کنترل per-device، DNS و transparent proxy. لایسنس **GPL-3.0**. منبع: https://github.com/Openwrt-Passwall/openwrt-passwall2
- **[تأییدشده/ثالث]** دو روش رهگیری REDIRECT و TPROXY؛ TPROXY با mangle + fwmark + policy routing به table 100 و `local 0.0.0.0/0 dev lo`؛ نیازمند `kmod-nft-socket`/`kmod-nft-tproxy` یا `kmod-ipt-tproxy`؛ تشخیص خودکار iptables/nftables. منبع: https://deepwiki.com/xiaorouji/openwrt-passwall2/5.2-sing-box-configuration
- نکتهٔ مهم: README جدید PassWall2 زیر Xray عبارت Hysteria2 را هم فهرست می‌کند [ادعا/نیازمند بازبینی در پین نسخه]. این با یافتهٔ قبلی ما («Xray بدون Hysteria2 بومی») تعارض ظاهری دارد؛ احتمال‌ها: transport جدید، یا فهرست بازاریابیِ شلخته. **تا وقتی نسخهٔ پین‌شدهٔ Xray با کانفیگ واقعی Hysteria2 در LAB پاس نشود، در UI قولش را ندهید.**
- درس برای HomeNet: کامل‌ترین ماتریس پروتکل و ACL؛ ولی پیچیدگی UI و وابستگی‌های Lua/coreutils/geoview برای کاربر خانگی زیاد است. الگوی «نود/اشتراک/ACL/DNS» را ساده‌سازی‌شده بردارید.

### ۲.۲ HomeProxy (ImmortalWrt)

- **[تأییدشده]** پلتفرم پروکسی ImmortalWrt برای ARM64/AMD64 با sing-box؛ وابستگی‌ها: `sing-box + firewall4 + kmod-nft-tproxy + ucode-mod-digest`؛ لایسنس **GPL-2.0-only** (Makefile: `SPDX-License-Identifier: GPL-2.0-only`). منابع: https://github.com/immortalwrt/homeproxy/blob/master/Makefile و https://github.com/orgs/immortalwrt/repositories
- **[ثالث]** معماری لایه‌ای: UCI → دو generator با ucode → JSON sing-box (کلاینت و سرور جدا)؛ ادغام با dnsmasq/firewall4/procd؛ اجرای ujail با کاربر `sing-box`؛ حالت‌های redirect (TCP، پورت پیش‌فرض 5331) و tproxy (UDP، 5332) و TUN. منابع: https://deepwiki.com/immortalwrt/homeproxy و https://deepwiki.com/kenzok8/small/7-luci-app-homeproxy
- **[ادعا/ثالث]** بدون release تگ‌خوردهٔ رسمی؛ در فید ImmortalWrt عرضه می‌شود و OpenWrt استوک پکیج رسمی ندارد. منبع: https://www.aethovpn.com/en/blog/self-hosting-and-networking/homeproxy-openwrt-setup
- درس برای HomeNet: **تمیزترین الگوی معماری** برای ما — یک هسته، تولید کانفیگ از مدل داخلی، `sing-box check` قبل از اجرا، sandbox، جدا بودن client/server. اما firewall4/nftables و OpenWrt جدید فرض گرفته؛ روی کرنل 4.19 و استک قدیمی D5H باید لایهٔ سازگاری خودمان را بنویسیم، نه اینکه HomeProxy را عیناً بیاوریم.
- فورک‌هایی مثل Re:HomeProxy با hiddify-core/sing-box-extended و ادعای XHTTP وجود دارند [ادعا]: https://github.com/1andrevich/homeproxy-hiddify — برای محصول، هستهٔ فورکِ غیررسمی یعنی ریسک امنیت/نگهداری؛ فقط برای رصد بازار.

### ۲.۳ OpenClash + mihomo

- **[تأییدشده/ثالث]** OpenClash پلاگین LuCI با لایسنس **MIT** است که هستهٔ mihomo (Clash Meta سابق) را مدیریت می‌کند؛ حالت‌های redir-host، fake-ip، mixed و TUN؛ هر دو بک‌اند iptables و nftables؛ وابستگی‌هایی مثل bash/curl/ruby/ruby-yaml/dnsmasq-full/ipset/ip-full و برای TUN ماژول `kmod-tun` و برای PROCESS-NAME ماژول `kmod-inet-diag`. منابع: https://hysenlabs.com/projects/vernesong-openclash و https://github.com/changsongyang/OpenClash
- **[تأییدشده]** خود mihomo **GPL-3.0** است و شرط نام‌گذاری دارد (پروژهٔ غیر وابسته نباید «mihomo» در نامش باشد). منبع: https://pkg.go.dev/github.com/metacubex/mihomo
- **[ثالث]** اشتراک‌ها کنار هم نگه داشته می‌شوند و تبدیل آنلاین با Subconverter انجام می‌شود [ادعا]: https://opentoolshub.com/tools/openclash — **هشدار حریم خصوصی:** فرستادن لینک اشتراک (که عملاً رمز عبور است) به سرویس تبدیل ثالث، در HomeNet ممنوع پیش‌فرض باشد؛ تبدیل فقط محلی روی روتر.
- درس برای HomeNet: fake-ip و گروه‌های proxy (select/url-test/fallback/load-balance) و rule-provider بهترین UX انتخاب نود را می‌سازند؛ این مفاهیم را در مدل خودمان پیاده کنید، بدون Ruby و بدون وابستگی به YAML به‌عنوان مدل داخلی.

### ۲.۴ WRTPro (رقیب فارسی)

- **[ادعا — گفتهٔ فروشنده]** پنل فارسی RTL از ابتدا، نصب روی خود روتر/مودم، واردکردن یک‌بارهٔ کانفیگ/لینک ساب، تفکیک ترافیک ایران (مستقیم) از بقیه، محدودیت سرعت/ساعت خاموشی per-device، QoS بازی و نمایش NAT type، لایسنس یک‌بارهٔ قفل‌شده به مدل دستگاه؛ مدل‌های اعلامی شامل Google WiFi، D-Link DWR-2000M A3/B1 و **GreenPacket D5H-EA62**. منابع: https://www.wrtpro.ir/ و https://activenetco.ir/product/wrtpro-license/ و https://activenetco.ir/product/google-router-with-openwrt-capability/
- **[ادعا]** «هستهٔ اختصاصی بهینه‌شده» و جایگزینی PassWall2، نه کنار آن؛ پروتکل‌های تبلیغ‌شده در ویدیوها شامل VLESS/Trojan/REALITY/Hysteria2/XHTTP/gRPC و WireGuard. منابع: همان صفحات بالا و https://www.instagram.com/reel/De4nnYWMRvu/ و https://www.instagram.com/reel/DfSLAkNs8sA/
- **[تأییدنشده]** سورس عمومی، معماری هسته، روش رهگیری، مصرف RAM/CPU و ادعای سرعت/بهینه‌سازی — هیچ‌کدام مستقل راستی‌آزمایی نشده‌اند؛ در کامنت‌ها هم مطالبهٔ سورس/ممیزی دیده می‌شود [ادعا/ثالث].
- درس رقابتی (بدون کپی کد/برند): کاربر پول می‌دهد برای **سادگی فارسی + تفکیک ایران + کنترل دستگاه + بازی**، نه برای اسم هسته. HomeNet باید همین چهار تا را شفاف‌تر (سورس/لایسنس روشن، بدون قفل مدل، بدون ادعای اندازه‌گیری‌نشده) تحویل دهد. عدد «—» به‌جای عدد ساختگی در پنل WRTPro ایدهٔ درستی است؛ ما هم هر متریکی که اندازه نگرفته‌ایم را خالی نشان می‌دهیم.

---

## ۳) هسته‌ها: مقایسهٔ فنی

| بُعد | sing-box | Xray-core | mihomo |
|---|---|---|---|
| زبان/فرم | Go، تک‌باینری [تأییدشده] | Go، تک‌باینری [تأییدشده] | Go، تک‌باینری [تأییدشده] |
| لایسنس | GPL-3.0-or-later + شرط نام/عدم انتساب [تأییدشده] | MPL-2.0 [تأییدشده] | GPL-3.0 + شرط نام [تأییدشده] |
| پروتکل شاخص | Hysteria2، TUIC، WireGuard endpoint، AnyTLS، ShadowTLS، Naive | VLESS+REALITY+Vision، XHTTP | TUIC/Hysteria2/WireGuard/AnyTLS + اکوسیستم Clash |
| XHTTP | ندارد (یافتهٔ قبلی) | دارد [تأییدشده] | محدود/وابسته به نسخه [نیازمند بازبینی] |
| رهگیری | TUN، redirect، tproxy inbound [تأییدشده] | dokodemo-door/TPROXY از مسیر iptables/nft بیرونی؛ TUN در برخی بیلدها [نیازمند بازبینی] | redir، tproxy-port، TUN (sing-tun) [تأییدشده/ثالث] |
| موتور قانون | route rules + rule-set باینری `.srs`، selector/urltest | routing JSON + geoip/geosite `.dat` | rules ترتیبی + rule-provider + proxy-group |
| DNS | داخلی، DoH/DoT، fake-ip (در نسخه‌های جدید)، rule-based | داخلی محدودتر؛ معمولاً کنار dnsmasq | داخلی قوی، fake-ip/redir-host |
| کانفیگ | JSON | JSON | YAML |
| نقش در HomeNet | **پیش‌فرض** | **تخصصی XHTTP/REALITY** | وارداتی/آزمایشی |

منابع این جدول: https://sing-box.sagernet.org/configuration/inbound/ ، https://github.com/XTLS/Xray-core ، https://fexyn.com/blog/xray-core-vpn-explained ، https://digitaldtech.com/blog/xray-vs-sing-box ، https://pkg.go.dev/github.com/metacubex/mihomo ، https://mihomo.my/en/what-is-mihomo/

### نکتهٔ Xray و Hysteria2 (تعارض منابع)

- یافتهٔ قبلی پروژه: Xray فاقد Hysteria2/TUIC بومی.
- منابع جدید از transport به نام `hysteria` در فهرست transportهای Xray و فهرست PassWall2 نام می‌برند [ادعا/ثالث]: https://fexyn.com/blog/xray-core-vpn-explained و https://github.com/Openwrt-Passwall/openwrt-passwall2
- **حکم طراحی:** تا پین نسخه + تست کانفیگ واقعی (کلاینت روی روتر ↔ سرور Hysteria2 شناخته‌شده، UDP، obfs/port-hopping) این قابلیت «ناموجود» فرض شود و Hysteria2/TUIC همیشه به sing-box سپرده شود. اگر تست پاس شد، فقط جدول مسیریابی پروتکل→هسته عوض می‌شود، نه معماری.

---

## ۴) رهگیری شفاف: TPROXY / TUN / REDIRECT روی کرنل 4.19

### ۴.۱ واقعیت کرنل

- **[تأییدشده]** پشتیبانی transparent proxy در nf_tables از کرنل **4.18** آمده و عبارت `tproxy` در nftables با **4.19** فهرست شده است؛ ماژول‌های لازم `NFT_TPROXY` و `NFT_SOCKET` (و در iptables: `NETFILTER_XT_TARGET_TPROXY` و `NETFILTER_XT_MATCH_SOCKET`). منابع: https://docs.kernel.org/6.1/networking/tproxy.html و https://nftables.docs.oxl.app/usage/List_of_updates_since_Linux_kernel_3.13.html
- **[استنتاج]** پس روی 4.19 از نظر «وجود قابلیت» TPROXY ممکن است، اما سه چیز را باید روی ایمیج واقعی D5H/X28 ثابت کرد: (۱) ماژول‌ها در کانفیگ کرنل vendor روشن‌اند یا قابل لودند؛ (۲) نسخهٔ nftables/iptables userland با کرنل جور است؛ (۳) درایورهای سلولار/آفلود سخت‌افزاری ترافیک را از netfilter دور نمی‌زنند. هیچ‌کدام از روی کاغذ قابل قول نیست — گیت LAB دارد.
- **[ادعا/ثالث]** بعضی پکیج‌های مدرن sing-box روی OpenWrt کف کرنل 5.13 و firewall4 می‌خواهند (مثل Momo)؛ این کفِ آن پکیج است، نه کفِ خود TPROXY: https://hysenlabs.com/projects/nikkinikki-org-openwrt-momo
- **[ادعا/ثالث]** آفلود سخت‌افزاری (hardware flow offloading) می‌تواند قواعد nft/tproxy را دور بزند و باید هنگام فعال‌بودن پروکسی خاموش/محدود شود: https://chebavpn.tech/en/blog/vless-on-openwrt-router — روی SoC سلولار این تست حیاتی است.

### ۴.۲ مقایسهٔ روش‌ها

| روش | TCP | UDP | حفظ مقصد | هزینه | ریسک روی 4.19/multi-WAN | حکم |
|---|---|---|---|---|---|---|
| **TPROXY** | بله | بله | بله (socket شفاف) | کم؛ فقط mark+route | نیازمند ماژول و policy routing درست؛ تعارض mark با multi-WAN | **پیش‌فرض** |
| **REDIRECT** | بله | عملاً نه | با SO_ORIGINAL_DST | کم | NAT و IPv6 ضعیف؛ UDP/DNS/بازی ناقص | fallback TCP |
| **TUN (userspace stack)** | بله | بله | در سطح IP | متوسط–زیاد؛ کپی و پشتهٔ Go/gVisor | حلقهٔ مسیر، auto_route با چند WAN، MTU/ICMP، مصرف CPU | حالت سازگاری |
| **fake-ip + redir/tproxy** | بله | بله | دامنه از روی fake-IP بازیابی می‌شود | کم–متوسط | نشت/کش DNS، برنامه‌های IP‌محور، DoH داخلی مرورگر | گزینهٔ DNS، نه اجباری |
| **SOCKS/HTTP صریح** | بله | SOCKS5 UDP محدود | — | کم | فقط برنامهٔ آگاه | برای تست/دستگاه خاص |

- **[تأییدشده]** sing-box هر سه inbound یعنی `tun`، `redirect`، `tproxy` را دارد: https://sing-box.sagernet.org/configuration/inbound/
- **[تأییدشده/ثالث]** مستندات sing-box برای TUN روی لینوکس `auto_redirect` (nftables) را توصیه و حتی از TPROXY سریع‌تر توصیف می‌کند [ادعای عملکردی بالادست]: https://singbox.ai/wiki/configuration/inbound/tun/index.html — روی gateway چندWAN ما، سرعت خام معیار اول نیست؛ قابل‌پیش‌بینی‌بودن مسیر و عدم حلقه مهم‌تر است. این ادعا باید در LAB با iperf3 روی همان SoC سنجیده شود، نه پذیرفته.
- **[ثالث]** mihomo هم listenerهای redir و TProxy و TUN دارد: https://github.com/harveytvt/mihomo/blob/HEAD/CLAUDE.md

### ۴.۳ طراحی mark و جدول مسیر (پیشنهاد)

- یک بازهٔ fwmark اختصاصی HomeNet رزرو شود (مثلاً بیت‌های بالا برای «پروکسی» و بیت‌های پایین برای «WAN انتخابی») تا با markهای failover/load-balance قاطی نشود. مقدار دقیق بعد از ممیزی کد gateway فعلی قفل شود — این سند عدد جادویی تحمیل نمی‌کند.
- جدول مسیر اختصاصی پروکسی (مثلاً 100، به سبک PassWall2) فقط `local default dev lo` برای TPROXY؛ خروجی خود هسته با mark «bypass» و `bind_interface`/خروجی WAN مشخص از رهگیری معاف شود تا حلقه ساخته نشود.
- ترتیب زنجیره: اول معافیت‌ها (LAN، مدیریت روتر، DNS محلی، ترافیک مستقیم ایرانِ قطعی، خود هسته)، بعد سیاست per-device، بعد رهگیری. هر قاعده counter داشته باشد تا در پنل «چرا این ترافیک مستقیم رفت؟» قابل توضیح باشد.
- IPv6: یا TPROXY کامل و تست‌شده، یا خاموش‌کردن صریح IPv6 روی LAN در حالت پروکسی با هشدار فارسی. حالت نیمه‌کاره = نشت خاموش. **[استنتاج طراحی]**
- kill-switch: وقتی هسته می‌میرد، پیش‌فرضِ کاربر خانگی «قطع ترافیک پروکسی‌شده» باشد نه «سقوط به مستقیم»؛ ولی ترافیک مستقیمِ ایران/مدیریت نباید بمیرد. انتخاب در UI با متن روشن: «اگر اتصال امن قطع شد: اینترنت خارجی قطع شود / مستقیم شود».

---

## ۵) موتور قانون و تفکیک ایران

### ۵.۱ مدل قانون HomeNet (مستقل از هسته)

مدل داخلی خودمان را نگه دارید و به هر هسته ترجمه کنید؛ کاربر نباید JSON sing-box یا YAML Clash یاد بگیرد:

```text
DevicePolicy → (direct | proxy | block | per-app/domain override)
DomainRule   → suffix/exact/keyword + action
IPRule       → CIDR + action
GeoRule      → ir-direct | ads-block | private-direct
Final        → proxy | direct
```

ترجمه‌ها:
- sing-box: `route.rules` + `rule_set`های `.srs` (از 1.8 به‌جای geoip/geosite `.db` منسوخ‌شده) [تأییدشده/ثالث]: https://github.com/Chocolate4U/Iran-sing-box-rules/
- Xray: `routing.rules` با `geoip:ir`/`geosite:ir` یا فایل ext؛ استراتژی دامنه `IPIfNonMatch` برای دقت بیشتر با هزینهٔ DNS [ثالث]: https://raw.githubusercontent.com/MasterKia/iran-hosted-domains/main/README.md
- mihomo: rules ترتیبی `DOMAIN-SUFFIX,...` و `GEOIP,IR,DIRECT` و RULE-SET [ثالث]: https://mihomo.my/en/what-is-mihomo/

### ۵.۲ دادهٔ ایران

- **[ثالث]** مجموعه‌های آمادهٔ ایران برای sing-box با `geoip-ir.srs` و `geosite-ir.srs` و دستهٔ ads وجود دارد: https://github.com/Chocolate4U/Iran-sing-box-rules/
- **[استنتاج]** این داده را **vendored و پین‌شده با هش** داخل فریمور بگذارید، آپدیتش را امضاشده و اختیاری کنید، و هرگز در بوت به GitHub وابسته نباشید (هم سانسور، هم حریم خصوصی، هم تکرارپذیری). لایسنس دادهٔ هر مجموعه جدا از کد بررسی شود؛ اگر نامشخص بود، دادهٔ خودمان را از منابع بازِ قابل استناد بسازیم.
- ترتیب قانون پیش‌فرض پیشنهادی: private/LAN مستقیم ← دامنه‌های بانکی/دولتیِ کاربر مستقیم ← geosite-ir مستقیم ← geoip-ir مستقیم ← ads مسدود (اختیاری) ← بقیه پروکسی. قانون کاربر همیشه بالای geo.
- دامنه‌ای که IP خارجی دارد ولی ایرانی است (CDN) و برعکس؛ پس هر دو لایهٔ دامنه و IP لازم است و UI باید «تست یک دامنه» داشته باشد که نشان دهد کدام قانون گرفت.

### ۵.۳ DNS — نیمی از محصول

- DNS پروکسی‌شده از داخل تونل با DoH/DoT؛ DNS مستقیم ایران از resolver محلی/ISP یا DoH داخلی؛ هیچ کوئری‌ای نباید از WAN اشتباه بیرون برود.
- fake-ip اختیاری و پیش‌فرض خاموش برای شروع؟ **[استنتاج]** fake-ip قانون دامنه‌ای را روی TPROXY قوی می‌کند ولی با برنامه‌های حساس به IP واقعی (بعضی بازی/بانک/وای‌فای‌کالینگ) دردسر دارد. پیش‌فرض: sniffing دامنه (SNI/Host) + DNS واقعیِ جدا؛ fake-ip به‌عنوان «حالت پیشرفته» با لیست معافیت.
- نشت DoH مرورگر و DNS-over-QUIC: یا رهگیری پورت 53 و مسدودسازی DoH شناخته‌شده در حالت سخت‌گیرانه، یا پذیرش و اعلام شفاف. قول «بدون نشت» بدون تست نگیرید.

---

## ۶) اشتراک و کانفیگ: ورود داده

### فرمت‌هایی که باید محلی پارس شوند

| ورودی | هستهٔ مقصد | نکته |
|---|---|---|
| `vless://` (tcp/ws/grpc/httpupgrade/xhttp + tls/reality + flow) | Xray اگر xhttp/vision؛ وگرنه sing-box | تشخیص خودکار از روی پارامترها |
| `vmess://`، `trojan://`، `ss://` | sing-box پیش‌فرض | |
| `hysteria2://` / `hy2://`، `tuic://` | sing-box | obfs، port-hopping |
| `wireguard://` / فایل `.conf` | kmod یا sing-box endpoint | کلید خصوصی فقط روی دستگاه |
| لینک اشتراک base64 / plain share-links | پارس محلی | رایج‌ترین فرمت فروشنده‌های ایرانی |
| اشتراک Clash YAML | استخراج نودها به مدل داخلی (نه اجرای YAML خام) | بدون Subconverter ثالث |
| اشتراک sing-box JSON / Xray JSON | استخراج outboundها با اعتبارسنجی سخت‌گیرانه | JSON خام کاربر مستقیم اجرا نشود |
| QR | همان share-link | دوربین/آپلود تصویر در پنل |

### قواعد امنیتی اشتراک

- لینک اشتراک = اعتبارنامه؛ در لاگ، بکاپ ابری، تله‌متری و URLهای خروجی هرگز چاپ نشود؛ در UI ماسک شود.
- واکشی اشتراک فقط HTTPS با تأیید گواهی؛ گزینهٔ «بدون تأیید» فقط با هشدار قرمز و برای یک بار. User-Agent قابل تنظیم (بعضی فروشنده‌ها بر اساس UA فرمت می‌دهند) ولی پیش‌فرض خنثی.
- به‌روزرسانی خودکار اشتراک: زمان‌بندی + نگه‌داشتن نسخهٔ قبلی + اگر همهٔ نودها حذف/خراب شدند، پروفایل فعال دست نخورد.
- سقف تعداد نود (مثلاً 200) و سقف حجم پاسخ؛ پارس در پروسهٔ کم‌امتیاز با timeout.
- تست نود: TCP connect + TLS handshake + درخواست واقعی از داخل پروکسی به مقصد خنثی؛ «پینگ» به‌تنهایی معیار انتخاب نباشد. url-test گروهی به سبک mihomo/sing-box با بازهٔ معقول (نه هر ۱۰ ثانیه روی سلولار).
- اطلاعات حجم/انقضای اشتراک از هدر `Subscription-Userinfo` اگر بود نمایش داده شود [استنتاج/رویهٔ رایج]؛ اگر نبود «—».

---

## ۷) لایسنس‌ها و معنای ترکیب‌کردن (نه مشاورهٔ حقوقی)

> این بخش مهندسیِ ریسک است، نه نظر وکیل. قبل از توزیع تجاری/فروش دستگاه، بازبینی حقوقی لازم است.

### ۷.۱ جدول لایسنس قطعات

| قطعه | لایسنس | منبع |
|---|---|---|
| PassWall2 | GPL-3.0 | https://github.com/Openwrt-Passwall/openwrt-passwall2 |
| HomeProxy | GPL-2.0-only | https://github.com/immortalwrt/homeproxy/blob/master/Makefile |
| OpenClash (پنل) | MIT | https://github.com/changsongyang/OpenClash |
| mihomo (هسته) | GPL-3.0 + شرط نام | https://pkg.go.dev/github.com/metacubex/mihomo |
| sing-box | GPL-3.0-or-later + شرط نام/عدم انتساب | https://www.opensourcedrop.com/tools/SagerNet/sing-box |
| Xray-core | MPL-2.0 | https://github.com/XTLS/Xray-core |
| WireGuard کرنلی | GPL-2.0 (ماژول) | https://nlnet.nl/project/WireGuard-upscale/ |
| Linux kernel | GPL-2.0 | — |

### ۷.۲ سه حالت ترکیب و حکمش

1. **Aggregation (کنار هم گذاشتن):** چند برنامهٔ مستقل در یک ایمیج فریمور که با فایل/سوکت/خط فرمان حرف می‌زنند؛ GPL صریحاً می‌گوید aggregation لایسنس را به بقیه سرایت نمی‌دهد [تأییدشده/ثالث]: https://studiomarzaduri.com/en/open-source/open-source-license-compatibility/ و https://cra-reference.eu/en/licensing/triggers/
2. **Combination (یکی‌کردن):** لینک‌کردن/کامپایل مشترک/اشتراک ساختار داخلی؛ این‌جا سازگاری لایسنس‌ها لازم است و GPL کل اثر ترکیبی را می‌خواهد [همان منابع].
3. **توزیع (conveying):** فروختن/دادن دستگاه یا ایمیج، ماشهٔ تعهدات است؛ استفادهٔ داخلی آزمایشگاهی ماشه نیست [ثالث]: https://rdr.legal/en/aktuelles/open-source-lizensen-unternehmen

### ۷.۳ حکم عملی برای HomeNet

- **معماری پیشنهادی این سند عمداً aggregation است:** پنل ما فایل JSON تولید می‌کند و پروسهٔ sing-box/Xray را اجرا می‌کند؛ هیچ‌کدام را به‌صورت کتابخانه لینک نمی‌کنیم، کدشان را کپی نمی‌کنیم و fork نمی‌کنیم. در این حالت پنل می‌تواند لایسنس خودش را داشته باشد، ولی **خود باینری‌های GPL/MPL هنگام توزیع همچنان تعهد دارند**: متن لایسنس، attribution و برای GPL/MPL عرضهٔ سورس متناظرِ همان نسخه (یا پیشنهاد کتبی معتبر) و برای MPL سورس فایل‌های تغییریافته.
- اگر روزی sing-box/mihomo را **تغییر** دادیم و توزیع کردیم: تغییرات زیر GPL-3.0 و سورس کامل آن قطعه باید عرضه شود؛ نام sing-box/mihomo هم نباید طوری استفاده شود که انتساب/تأیید القا کند.
- Xray با MPL-2.0 ملایم‌تر است: تغییر فایل‌های MPL باید با سورس MPL عرضه شود، ولی اثر بزرگ‌تر می‌تواند شرایط خودش را داشته باشد [ثالث]: https://www.syntaqx.com/docs/compliance/open-source-licenses
- MIT بودن OpenClash به‌معنای آزادبودن mihomo نیست؛ هر قطعه لایسنس خودش را دارد. همین‌طور GPL-2.0-only بودن HomeProxy با GPL-3.0 sing-box در یک اثر ترکیبی مسئله‌ساز است، ولی در aggregation کنار هم می‌نشینند — دلیل دیگر برای fork نکردن و جدا نگه‌داشتن پروسه‌ها.
- **چک‌لیست انتشار:** SBOM کامل (نام/نسخه/هش/لایسنس هر باینری و دادهٔ geo)، پوشهٔ `licenses/` در ایمیج و در پنل («درباره ← لایسنس‌های متن‌باز»)، آرشیو سورس متناظر برای هر نسخهٔ منتشرشده، و ممنوعیت باینریِ بدون منشأ (مثل «هستهٔ بهینهٔ» بی‌سورس) در ایمیج رسمی.
- نام محصول و UI نباید «PassWall/HomeProxy/OpenClash/WRTPro/sing-box/mihomo» باشد یا تأیید آن‌ها را القا کند؛ ذکر «قدرت‌گرفته از sing-box/Xray» در صفحهٔ درباره با attribution درست، امن‌ترین فرم است.

---

## ۸) بودجهٔ حجم و RAM روی 1GB/1GB

### ۸.۱ اعداد مشاهده‌شده (با برچسب)

- **[ثالث]** باینری Xray لینوکس arm64 در ZIP حدود **14.5MB** و بازشده حدود **34MB** گزارش شده؛ فایل‌های geo حدود 10MB اضافه می‌کنند: https://dir.theazizi.ir/app/xtls-xray-core/ و https://github.com/utri24/wrt-vpn/issues/2
- **[ادعا/ثالث]** بیلدهای sing-box روی روتر از حدود 41MB تا 75–90MB بازشده گزارش شده‌اند و نسخهٔ UPX حدود 17MB روی فلش با هزینهٔ RAM و شروع کندتر؛ فورک‌های «lite» حدود 45MB ELF و 9.8MB UPX برای arm64 ادعا می‌کنند: https://github.com/Leadaxe/sing-box-lx/blob/lx/scripts-lx/openwrt/README.md و https://github.com/MANCrimSon/sing-box-extended-lite
- **[ادعا]** RSS بیکار sing-box حدود 25–35MB و جهش UPX هنگام بازشدن +35–45MB ادعا شده [همان منبع lite]. روی 1GB RAM این اعداد فاجعه نیستند، ولی UPX روی NAND یک‌گیگی هم لازم نیست: **ELF بازشده در squashfs فشرده** هم فلش را نجات می‌دهد هم جهش RAM و کندی بوت ندارد. [استنتاج]
- **[ثالث]** برای HomeProxy/PassWall روی OpenWrt معمولاً 128–256MB RAM و 32MB فلش کف عملی گفته می‌شود و sing-box+rule-set حدود 15–25MB می‌خواهد: https://chebavpn.tech/en/blog/vless-on-openwrt-router — دستگاه ما از این کف بالاتر است؛ گلوگاه واقعی CPU سلولار و حرارت است، نه RAM.
- mihomo: عدد رسمی پین‌شده در این تحقیق به دست نیامد؛ کتابخانهٔ اندرویدش حدود 40MB به‌ازای هر ABI گزارش شده [ثالث]: https://github.com/oviron/libmihomo-android/blob/HEAD/README.md — برای بودجه، هم‌ردهٔ sing-box فرض شود تا اندازه‌گیری واقعی.

### ۸.۲ بودجهٔ پیشنهادی فریمور (سقف، نه پیش‌بینی)

| قلم | سقف روی NAND (فشرده در squashfs) | سقف RAM در اجرا |
|---|---|---|
| sing-box (بیلد کمینهٔ خودمان با build tag محدود) | 20MB | RSS ≤ 120MB زیر بار |
| Xray-core | 15MB | RSS ≤ 100MB زیر بار |
| دادهٔ geo/rule-set ایران + ads | 6MB | mmap/کش ≤ 40MB |
| پنل + کنترل‌پلین + پارس اشتراک | 8MB | ≤ 60MB |
| mihomo (فقط اگر در ایمیج بیاید) | 18MB | مثل sing-box |
| **جمع بدون mihomo** | **≤ 49MB** | **یک هستهٔ فعال: ≤ 220MB** |
| حاشیهٔ آپدیت A/B و لاگ و کانفیگ | جدا از سقف بالا، در پارتیشن‌بندی لحاظ شود | — |

قواعد بیلد کمینه:
- sing-box را از سورس رسمی با فقط فیچرهای لازم بیلد کنید (حذف داشبورد/کلاینت‌های گرافیکی/پروتکل‌های بلااستفاده)؛ `-ldflags "-s -w"` و `CGO_ENABLED=0`؛ هش و نسخه پین شود. حذف فیچر = تست دوبارهٔ ماتریس پروتکل.
- `GOMEMLIMIT` و `GOGC` برای هسته‌های Go تنظیم شود تا روی فشار حافظه، GC زودتر کار کند و OOM-killer کل روتر را نخواباند [ثالث/رویه]: https://github.com/Leadaxe/sing-box-lx/blob/lx/scripts-lx/openwrt/README.md
- سقف اتصال هم‌زمان و سقف بافر UDP در کانفیگ؛ روی سلولار، هزاران اتصال نیمه‌باز دشمن باتری/حرارت/حافظه است.
- لاگ هسته چرخشی و محدود (مثلاً 2MB) و پیش‌فرض سطح `warn`؛ لاگ debug فقط موقت با تایمر خاموشی خودکار، چون دامنه/IP کاربر در لاگ می‌نشیند.

### ۸.۳ کاربرفضا در برابر کرنل

- همهٔ پروتکل‌های پروکسی (VLESS/Hysteria2/TUIC/SS/Trojan) ذاتاً کاربرفضا و Go هستند؛ «هستهٔ کرنلی» برای آن‌ها وجود ندارد و ادعای «چهار هستهٔ CPU» بازاریابی است مگر با بنچمارک. [استنتاج]
- تنها مسیر واقعاً کرنلی **WireGuard** است: ماژول کرنلی بدون کپی TUN و context-switch؛ بک‌پورت به 4.19 در پروژهٔ WireGuard سابقه دارد [تأییدشده/ثالث]: https://nlnet.nl/project/WireGuard-upscale/ و مقایسهٔ مسیرها: http://wiki.365finds.com/en/articles/vpn-run-ce7e5ef9a2df4cd5a944561906b8d843/
- **[استنتاج]** اولویت کارایی روی D5H: (۱) خاموش/محدودکردن آفلود ناسازگار فقط برای ترافیک پروکسی، (۲) TPROXY به‌جای TUN، (۳) WireGuard کرنلی برای پروفایل WG، (۴) انتخاب پروتکل کم‌هزینه برای کاربر (Hysteria2 روی لینک پراتلاف، REALITY/Vision روی TCP پایدار)، (۵) تازه بعد بهینه‌سازی باینری.

---

## ۹) معماری ترکیب پیشنهادی

```text
┌──────────────────────────── پنل فارسی HomeNet (RTL) ────────────────────────────┐
│ پروفایل/اشتراک │ دستگاه‌ها │ تفکیک ایران │ بازی/QoS │ وضعیت و تست │ لایسنس‌ها │
└──────────────────────────────────┬─────────────────────────────────────────────┘
                                   │ API محلی احرازشده (فقط LAN/مدیریت)
┌──────────────────────────────────▼─────────────────────────────────────────────┐
│ کنترل‌پلین HomeNet (کد ما)                                                     │
│ مدل داده واحد → اعتبارسنجی → تولید کانفیگ هسته → check → اعمال اتمیک → rollback │
│ پارس اشتراک محلی │ تست نود │ health-check │ مدیریت mark/route/DNS │ لاگ امن     │
└───────┬──────────────────┬──────────────────────┬──────────────────────────────┘
        │ پروسه جدا        │ پروسه جدا           │ کرنل
   ┌────▼─────┐       ┌────▼─────┐          ┌─────▼──────┐
   │ sing-box │  XOR  │ Xray-core│          │ kmod-      │
   │ (پیش‌فرض)│       │ (XHTTP)  │          │ wireguard  │
   └────┬─────┘       └────┬─────┘          └─────┬──────┘
        └──────────┬───────┴──────────────────────┘
                   │ خروجی با mark bypass روی WAN انتخابی (multi-WAN)
┌──────────────────▼─────────────────────────────────────────────────────────────┐
│ داده‌پلین: nftables/iptables TPROXY + policy routing + dnsmasq/DNS جدا + QoS   │
│ LAN ──► معافیت‌ها ──► سیاست دستگاه ──► TPROXY ──► هسته ──► WAN1/WAN2           │
└────────────────────────────────────────────────────────────────────────────────┘
```

### اصول اعمال تغییر (Apply)

1. تولید کانفیگ در فایل موقت با مجوز 600؛ اجرای `sing-box check` / معادل Xray؛ شکست = هیچ تغییری در سیستم زنده.
2. اعمال اتمیک قواعد فایروال (یک تراکنش nft یا بازسازی کامل زنجیرهٔ اختصاصی ما؛ هرگز ویرایش پراکندهٔ زنجیره‌های دیگران).
3. بالا آوردن هستهٔ جدید روی پورت موقت، health-check واقعی (DNS + HTTPS از داخل پروکسی)، بعد سوییچ mark؛ شکست = برگشت به قبلی ظرف چند ثانیه و پیام فارسی روشن.
4. تایمر «تأیید دسترسی» مثل روترهای حرفه‌ای: اگر کاربر ظرف ۹۰ ثانیه تأیید نکرد، برگشت خودکار — ضد قفل‌شدن از پنل.
5. بوت: پروکسی پیش‌فرض **خاموش** تا وقتی کانفیگ معتبر و WAN آماده است؛ روتر بدون پروکسی هم باید کامل کار کند (مدیریت، DHCP، DNS مستقیم).

### تعامل با multi-WAN

- هر پروفایل می‌تواند «WAN ترجیحی» داشته باشد (مثلاً سیم‌کارت ۱ برای پروکسی، WAN سیمی برای مستقیم) و در failover، هسته بدون ری‌استارت کامل به WAN بعدی بچسبد؛ اگر پروتکل به IP مبدأ حساس است، ری‌استارت نرم و اعلام در پنل.
- load-balancing روی دو WAN برای یک تونل TCP واحد معنا ندارد؛ بالانس در سطح اتصال/دستگاه باشد و UI همین را صادقانه بگوید. «باندینگ واقعی» پروکسی تک‌اتصاله قول داده نشود.
- QoS بازی باید قبل از رهگیری پروکسی علامت بخورد تا اولویت کنسول هم در مسیر مستقیم و هم پروکسی حفظ شود؛ NAT type و UPnP فقط روی مسیر مستقیم معنا دارند و در حالت پروکسی باید وضعیت واقعی‌شان نمایش داده شود، نه سبزِ ساختگی.

### امنیت

- هسته با کاربر کم‌امتیاز و sandbox (به سبک ujail در HomeProxy)؛ فقط قابلیت‌های لازم (`CAP_NET_ADMIN` فقط اگر TUN لازم شد).
- API کنترل‌پلین فقط روی اینترفیس مدیریت، با احراز هویت و CSRF و rate-limit؛ هیچ پورت پروکسی (SOCKS/HTTP/mixed) پیش‌فرض روی LAN باز نباشد، چه رسد به WAN.
- سرور پروکسی ورودی (inbound سرور) در فریمور خانگی پیش‌فرض وجود نداشته باشد؛ اگر روزی آمد، opt-in جدا با هشدار.
- آپدیت هسته/دادهٔ geo امضاشده، با rollback و نمایش نسخه/هش در پنل؛ دانلود باینری از لینک اشتراک یا منبع کاربر ممنوع.

---

## ۱۰) بهترین انتخاب‌ها به تفکیک تصمیم

| تصمیم | انتخاب | جایگزین ردشده و چرا |
|---|---|---|
| هستهٔ پیش‌فرض | sing-box | mihomo: اکوسیستم خوب ولی XHTTP/مدل داده؛ Xray تنها: Hysteria2/TUIC |
| XHTTP/REALITY | Xray-core جدا | فورک sing-box-extended: ریسک منشأ/نگهداری |
| پنل | کد خودمان، فارسی RTL | fork PassWall/HomeProxy: لایسنس+LuCI+مدل ناسازگار |
| رهگیری | TPROXY | TUN پیش‌فرض: حلقه/CPU روی 4.19 چندWAN |
| DNS | جدا مستقیم/پروکسی، fake-ip اختیاری | fake-ip اجباری: شکست برنامه‌های IP‌محور |
| دادهٔ ایران | `.srs` پین‌شدهٔ vendored | دانلود در بوت از GitHub: سانسور/حریم/تکرارناپذیری |
| اشتراک | پارس ۱۰۰٪ محلی | Subconverter ثالث: نشت اعتبارنامه |
| WireGuard | kmod کرنلی در صورت امکان | userspace همیشگی: هزینهٔ TUN |
| فشرده‌سازی باینری | squashfs، نه UPX | UPX: جهش RAM و بوت کند روی 1GB لازم نیست |
| حالت خرابی | kill-switch برای خارجی، مستقیم ایران زنده | سقوط خاموش به مستقیم: نشت |

---

## ۱۱) تسک‌های کدنویسی با معیار پذیرش

> ترتیب، ترتیب وابستگی است. هر تسک LAB/QEMU اول؛ سخت‌افزار فقط بعد از گیت‌های ایمنی پروژه.

### HNET-VPN-01 — ممیزی قابلیت کرنل 4.19 هدف
- خروجی: گزارش ماژول‌های `NFT_TPROXY/NFT_SOCKET/xt_TPROXY/xt_socket/kmod-tun/kmod-wireguard`، نسخهٔ nft/iptables، وضعیت آفلود، روی ایمیج/کانفیگ موجود (بدون فلش).
- پذیرش: جدول «موجود/قابل لود/غایب» با مدرک کانفیگ؛ تصمیم TPROXY-nft یا TPROXY-iptables یا fallback مستند شود.

### HNET-VPN-02 — مدل داده و اسکیمای پروفایل
- خروجی: اسکیمای نسخه‌دار پروفایل/نود/اشتراک/قانون/سیاست دستگاه + مهاجرت نسخه.
- پذیرش: تست واحد رفت‌وبرگشت؛ هیچ فیلد خام JSON/YAML هسته در مدل کاربر نباشد؛ رازها جدا از کانفیگ عمومی ذخیره شوند.

### HNET-VPN-03 — پارس اشتراک محلی
- خروجی: پارس share-linkهای §۶ + base64 + Clash YAML + JSONهای sing-box/Xray با سقف حجم/تعداد.
- پذیرش: مجموعهٔ تست با نمونه‌های مصنوعی (بدون اشتراک واقعی)؛ ورودی خراب/بزرگ/تودرتو بدون کرش رد شود؛ لاگ هیچ رازی چاپ نکند (تست خودکار grep).

### HNET-VPN-04 — مولد کانفیگ sing-box
- خروجی: ترجمهٔ مدل → JSON با inboundهای tproxy/redirect/tun و rule-set ایران و DNS جدا.
- پذیرش: `sing-box check` روی همهٔ نمونه‌ها پاس؛ تست طلایی (golden) برای هر پروتکل؛ پروتکل ناشناخته خطای فارسی بدهد نه کانفیگ نیم‌بند.

### HNET-VPN-05 — مولد کانفیگ Xray برای XHTTP/REALITY
- خروجی: ترجمهٔ مدل → JSON Xray با dokodemo/TPROXY و routing ایران.
- پذیرش: `xray -test` پاس؛ نمونهٔ VLESS+XHTTP+REALITY و Vision در LAB به سرور آزمایشی خودمان وصل شود؛ ادعای Hysteria2 روی Xray تا تست جدا در UI نیاید.

### HNET-VPN-06 — داده‌پلین TPROXY و mark/route
- خروجی: اسکریپت/ماژول اعمال اتمیک قواعد با counter، معافیت‌ها، kill-switch و پاک‌سازی کامل.
- پذیرش: در QEMU/شبکهٔ آزمایشی: TCP+UDP پروکسی، LAN و مدیریت مستقیم، خاموش‌کردن هسته = قطع خارجی و زنده‌ماندن مستقیم؛ حذف پروکسی هیچ قاعدهٔ یتیمی نگذارد (diff قبل/بعد خالی).

### HNET-VPN-07 — DNS جدا و ضد نشت
- خروجی: resolver مستقیم/پروکسی، رهگیری 53، سیاست DoH، fake-ip اختیاری با معافیت.
- پذیرش: تست نشت با resolver آزمایشی خودمان؛ دامنهٔ ایران از مسیر مستقیم و خارجی از تونل حل شود؛ قطع تونل کوئری خارجی را به ISP نفرستد.

### HNET-VPN-08 — اعمال امن و rollback
- خروجی: چرخهٔ check → اعمال → health-check → تأیید/برگشت ۹۰ ثانیه‌ای.
- پذیرش: تزریق خرابی در هر مرحله (کانفیگ بد، هستهٔ مرده، WAN قطع) به وضعیت قبلی برگردد و پنل در تمام مدت از LAN در دسترس بماند.

### HNET-VPN-09 — تست نود و انتخاب خودکار
- خروجی: تست واقعی از داخل پروکسی، گروه url-test/fallback با بازهٔ محافظه‌کارانه روی سلولار.
- پذیرش: نود مرده ظرف یک چرخه کنار برود؛ تست‌ها سقف پهنای‌باند داشته باشند؛ نتیجه با زمان و روش اندازه‌گیری نمایش داده شود، نه عدد ساختگی.

### HNET-VPN-10 — سیاست per-device و تفکیک ایران در پنل فارسی
- خروجی: UI RTL برای پروفایل، دستگاه، قانون دامنه، «تست این دامنه»، وضعیت NAT/QoS صادقانه.
- پذیرش: کاربر غیرفنی در تست کاربردپذیری داخلی بتواند اشتراک بچسباند و یک دستگاه را مستقیم کند؛ همهٔ خطاها فارسی و قابل اقدام باشند.

### HNET-VPN-11 — بیلد کمینه و بودجه
- خروجی: بیلد پین‌شدهٔ sing-box/Xray از سورس رسمی با هش، SBOM و صفحهٔ لایسنس‌ها.
- پذیرش: حجم فشرده و RSS زیر بار داخل سقف §۸.۲؛ بیلد تکرارپذیر؛ هیچ باینری بدون منشأ در ایمیج نباشد.

### HNET-VPN-12 — WireGuard کرنلی (مشروط به VPN-01)
- خروجی: پروفایل WG روی kmod با همان سیاست دستگاه/قانون، یا fallback مستند به endpoint sing-box.
- پذیرش: بنچمارک iperf3 کرنلی در برابر userspace روی سخت‌افزار LAB گزارش شود؛ اگر ماژول نبود، UI دلیل را بگوید و قول سرعت ندهد.

### HNET-VPN-13 — ماتریس تست پروتکل×روش رهگیری
- خروجی: جدول خودکار VLESS/VMess/Trojan/SS/Hysteria2/TUIC/WG × TPROXY/Redirect/TUN × TCP/UDP/DNS/IPv6.
- پذیرش: هر خانه یا پاس با مدرک لاگ/تست، یا «پشتیبانی نمی‌شود» صریح در UI؛ هیچ خانهٔ خاکستری در انتشار نباشد.

---

## ۱۲) ریسک‌ها و پرسش‌های باز

1. ماژول‌های TPROXY و WireGuard در کرنل vendor واقعاً هستند؟ (VPN-01) — بزرگ‌ترین مجهول.
2. آفلود سخت‌افزاری SoC ترافیک را از netfilter دور می‌زند؟ تست روی برد لازم است.
3. نسخهٔ دقیق sing-box/Xray در زمان بیلد چه پروتکل‌هایی دارد؟ مخصوصاً Hysteria2 در Xray و fake-ip در sing-box. [نیازمند بازبینی در پین نسخه]
4. لایسنس دادهٔ geo ایران انتخابی چیست و منبع بالادستی‌اش کجاست؟
5. حرارت و CPU زیر Hysteria2/QUIC روی سلولار 5G در بار پایدار — بدون بنچمارک برد، هیچ عدد سرعتی در بازاریابی نیاید.
6. رفتار اپراتورها با UDP/QUIC و MTU سلولار؛ نیازمند پروفایل MTU و fallback خودکار TCP.
7. اگر توزیع تجاری شد: بازبینی حقوقی لایسنس و مقررات محلی، جدا از این سند.

## منابع

- PassWall2: https://github.com/Openwrt-Passwall/openwrt-passwall2
- PassWall2 transparent proxy (ثالث): https://deepwiki.com/xiaorouji/openwrt-passwall2/5.2-sing-box-configuration
- HomeProxy Makefile/لایسنس: https://github.com/immortalwrt/homeproxy/blob/master/Makefile
- HomeProxy معماری (ثالث): https://deepwiki.com/immortalwrt/homeproxy
- HomeProxy نصب (ثالث): https://www.aethovpn.com/en/blog/self-hosting-and-networking/homeproxy-openwrt-setup
- OpenClash (ثالث/مخزن): https://hysenlabs.com/projects/vernesong-openclash ، https://github.com/changsongyang/OpenClash
- mihomo لایسنس/قابلیت: https://pkg.go.dev/github.com/metacubex/mihomo ، https://mihomo.my/en/what-is-mihomo/
- sing-box inbound: https://sing-box.sagernet.org/configuration/inbound/
- sing-box TUN: https://singbox.ai/wiki/configuration/inbound/tun/index.html
- sing-box لایسنس (ثالث): https://www.opensourcedrop.com/tools/SagerNet/sing-box
- Xray-core: https://github.com/XTLS/Xray-core ، https://fexyn.com/blog/xray-core-vpn-explained
- مقایسهٔ Xray/sing-box (ثالث): https://digitaldtech.com/blog/xray-vs-sing-box
- کرنل TPROXY: https://docs.kernel.org/6.1/networking/tproxy.html ، https://nftables.docs.oxl.app/usage/List_of_updates_since_Linux_kernel_3.13.html
- دادهٔ ایران sing-box: https://github.com/Chocolate4U/Iran-sing-box-rules/
- دامنه‌های ایران (ثالث): https://raw.githubusercontent.com/MasterKia/iran-hosted-domains/main/README.md
- WRTPro (ادعای فروشنده): https://www.wrtpro.ir/ ، https://activenetco.ir/product/wrtpro-license/
- حجم Xray (ثالث): https://dir.theazizi.ir/app/xtls-xray-core/ ، https://github.com/utri24/wrt-vpn/issues/2
- حجم sing-box روی روتر (ثالث/ادعا): https://github.com/Leadaxe/sing-box-lx/blob/lx/scripts-lx/openwrt/README.md ، https://github.com/MANCrimSon/sing-box-extended-lite
- WireGuard بک‌پورت 4.19: https://nlnet.nl/project/WireGuard-upscale/
- لایسنس و aggregation (ثالث): https://studiomarzaduri.com/en/open-source/open-source-license-compatibility/ ، https://cra-reference.eu/en/licensing/triggers/ ، https://www.syntaqx.com/docs/compliance/open-source-licenses
