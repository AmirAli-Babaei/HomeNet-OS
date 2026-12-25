# sing-box در برابر Xray — بررسی عمیق برای HomeNet OS

> تاریخ تهیه: ۲۰۲۶-۱۲-۲۵ (Asia/Tehran) — تحقیق صرفاً اسنادی؛ بدون تماس با سخت‌افزار و بدون نوشتن در GitHub.
> دامنه: دروازهٔ چند WAN ‏(multi-WAN gateway)، پنل فارسی، مودم‌های GreenPacket D5H-EA62 و ZLT X28، بازار ایران.
> قرارداد برچسب: **[تأییدشده]** = در مستند رسمی/سورس پروژه یا چند منبع مستقل هم‌سو دیده شد.
> **[ادعا]** = منبع ثانویه، بنچمارک بازاریابی، فورک، یا عددی که روی سخت‌افزار HomeNet اندازه‌گیری نشده است.
> نکتهٔ نسخه: بازار این هسته‌ها سریع عوض می‌شود؛ هر تصمیم باید با نسخهٔ پین‌شده (pinned) در CI دوباره آزموده شود، نه با «آخرین نسخه».

## ۰. خلاصهٔ اجرایی و پیشنهاد معماری

- **[تأییدشده]** sing-box و Xray «پروتکل» نیستند؛ پلتفرم قابل‌برنامه‌ریزیِ inbound/outbound/routing/DNS هستند و پروتکل‌ها ماژول‌های داخل آن‌اند: https://routeharden.com/blog/sing-box-and-xray-architecture
- **[تأییدشده]** هیچ‌کدام به‌تنهایی همهٔ نیاز بازار ایران را پوشش نمی‌دهند: sing-box رسمی XHTTP ندارد، Xray رسمی Hysteria2/TUIC بومی ندارد (جزئیات §۲).
- **[تأییدشده]** XHTTP در sing-box رسمی نیست و لینک XHTTP در اپ sing-box-based کار نمی‌کند: https://tunnelhq.com/blog/vless-transports-compared/ و https://nordic-vpn.com/en/blog/what-is-xhttp/
- **[تأییدشده]** Hysteria2 و TUIC در sing-box بومی‌اند و در ماتریس قابلیت پنل‌ها «فقط sing-box» ثبت شده‌اند: https://ipmartnetwork.github.io/VortexUI/13-protocols-config/
- **پیشنهاد HomeNet (نتیجه‌گیری این تحقیق، نه واقعیت خارجی):** معماری دوهسته‌ایِ اختیاری با یک مدل دادهٔ داخلی واحد:
  1. هستهٔ پیش‌فرض روی روتر: sing-box (TUN/TPROXY، ‏rule-set ‏.srs، ‏selector/urltest، ‏WireGuard endpoint، ‏Hysteria2/TUIC).
  2. هستهٔ همراه (sidecar) فقط وقتی لازم است: Xray برای پروفایل‌های XHTTP / VLESS Encryption / mKCP و سازگاری کامل با خروجی پنل‌های Xray.
  3. پنل فارسی هرگز مستقیم JSON هسته را ویرایش نکند؛ مدل داخلی `Node/Group/Rule/WanPolicy` بسازد و برای هر هسته renderer جدا داشته باشد.
  4. اگر منابع D5H/X28 (RAM/فلش/CPU) اجازهٔ دو هسته ندهد، sing-box تنها بماند و پروفایل XHTTP با پیام فارسی واضح «پشتیبانی نمی‌شود» رد شود، نه با خطای خام هسته.
- **[ادعا]** ادعای «sing-box روی روتر ۲۵۶ مگابایتی همیشه سبک‌تر است» بدون اندازه‌گیری روی D5H/X28 قابل اتکا نیست؛ اعداد منتشرشده دامنهٔ وسیع دارند (§۴ و §۹): https://v2raybk.com/en/compare/xray-core-vs-sing-box
- **ارتباط HomeNet:** تصمیم اصلی محصولی این نیست که «کدام هسته بهتر است»؛ این است که کاربر ایرانی اشتراک آماده (3x-ui/Marzban/Hiddify) را وارد می‌کند و انتظار دارد همهٔ نودها کار کنند. پس پوشش فرمت اشتراک و گزارش شفاف نودهای ناسازگار از خود هسته مهم‌تر است.

## ۱. روش و محدودیت شواهد

- منابع رسمی در اولویت بودند: مستند sing-box، مستند Hiddify، README پروژه‌های rule-set ایران و مبدل‌ها.
- مستند رسمی sing-box برای TUN: https://sing-box.sagernet.org/configuration/inbound/tun/
- مستند رسمی sing-box برای rule-set: https://sing-box.sagernet.org/configuration/rule-set/
- صفحهٔ رسمی Hiddify برای فرمت اشتراک: https://hiddify.com/manager/domain-worker-cdn-and-tunneling/Subscription-link-formats-on-HiddifyManager/
- بخشی از نتایج جستجو مقالات تحلیلی جدیدند؛ هرجا فقط همان‌ها منبع بودند، برچسب **[ادعا]** خورد.
- **[ادعا]** تاریخ/شمارهٔ نسخه در بعضی مقالات ثانویه (مثلاً ارجاع به نسخه‌های آیندهٔ Xray/sing-box) نباید مبنای پین‌کردن نسخه شود؛ فقط برای جهت‌گیری بازار استفاده شدند.
- هیچ بنچمارکی روی D5H-EA62 یا X28 در منابع پیدا نشد؛ همهٔ اعداد عملکردی برای HomeNet «نیازمند اندازه‌گیری» هستند.
- هیچ تماس سخت‌افزاری، تست زندهٔ اشتراک، یا نوشتن در GitHub در این تحقیق انجام نشد.

## ۲. ماتریس پشتیبانی پروتکل و ترنسپورت

### ۲.۱ جدول اصلی

| قابلیت | sing-box رسمی | Xray رسمی | نکته برای HomeNet |
|---|---|---|---|
| VLESS + REALITY + Vision (`xtls-rprx-vision`) | ✅ inbound/outbound | ✅ inbound/outbound | مسیر اصلی اشتراک‌های ایرانی؛ هر دو هسته |
| VLESS + XHTTP | ❌ | ✅ | دلیل اصلی نیاز به Xray sidecar |
| VLESS Encryption (`mlkem768x25519plus`) | ❌ رسمی / فورک‌ها ✅ | ✅ جدید | در UI به‌عنوان «فقط Xray» علامت بخورد |
| VMess (WS/gRPC/HTTPUpgrade) | ✅ | ✅ | قدیمی‌تر؛ برای سازگاری نگه داشته شود |
| Trojan + TLS (TCP/WS/gRPC) | ✅ | ✅ | Trojan-gRPC در هر دو |
| Trojan + XHTTP | ❌ | ✅ | مثل VLESS-XHTTP |
| Shadowsocks (کلاسیک + 2022) | ✅ | ✅ | SIP002/SIP022؛ پلاگین‌ها متفاوت‌اند |
| Hysteria2 (QUIC، salamander، port hopping) | ✅ | ❌ بومی | مزیت sing-box روی لینک سلولی پراتلاف |
| Hysteria v1 | ✅ | ❌ | کم‌اهمیت برای محصول جدید |
| TUIC v5 | ✅ | ❌ بومی | پنل‌ها گاهی sidecar می‌گذارند |
| WireGuard | ✅ endpoint (از ۱.۱۱) | ✅ outbound؛ inbound وابسته به پنل/نسخه | برای VPN سنتی و WARP |
| AmneziaWG | ❌ رسمی / فورک ✅ | ❌ هسته؛ پنل sidecar | وارد MVP نشود مگر تقاضای روشن |
| OpenVPN | ❌ بومی | ❌ بومی | هر دو نیازمند پروسهٔ جدا (`openvpn`) |
| NaiveProxy / ShadowTLS / AnyTLS / Snell | ✅ (بخشی وابسته به build tag) | ❌ عمدتاً | مزیت sing-box، ولی اولویت پایین ایران |
| SOCKS / HTTP / Mixed inbound | ✅ | ✅ | برای تست و اشتراک‌گذاری LAN |
| Dokodemo-door / Tunnel | معادل‌های redirect/tproxy/tun | ✅ | مفهوم Xray برای شفاف‌سازی و API |
| mKCP | ❌ | ✅ | فقط Xray؛ کم‌مصرف ولی در اشتراک‌ها هست |
| Tor / SSH outbound | ✅ outbound | ❌/محدود | خارج از دامنهٔ HomeNet |
| Tailscale endpoint | ✅ (build وابسته) | ❌ | خارج از دامنهٔ فعلی |

منابع جدول:
- **[تأییدشده]** فهرست inbound/outbound sing-box و نبود XHTTP: https://tegant.com/articles/what-is-sing-box/
- **[تأییدشده]** ماتریس قابلیت دو هسته در یک پنل واقعی: https://ipmartnetwork.github.io/VortexUI/13-protocols-config/
- **[تأییدشده]** مقایسهٔ ترنسپورت‌های VLESS و وضعیت deprecation در Xray: https://tunnelhq.com/blog/vless-transports-compared/
- **[تأییدشده]** تاریخچهٔ XHTTP (SplitHTTP سابق) و مودهای آن: https://nordic-vpn.com/en/blog/what-is-xhttp/
- **[تأییدشده]** پارامترهای REALITY در لینک (`pbk`/`sid`/`spx`/`fp`/`flow`): https://nordic-vpn.com/en/blog/what-is-reality/
- **[ادعا]** فورک sing-box-lx ادعای XHTTP + VLESS Encryption + AmneziaWG روی پایهٔ sing-box دارد؛ فورک رسمی نیست و ریسک نگهداری/لایسنس/امنیت دارد: https://github.com/leadaxe/sing-box-lx/blob/HEAD/README.md
- **[ادعا]** فورک podkop-engine هم XHTTP را به sing-box اضافه می‌کند؛ برای OpenWrt جالب است ولی وابستگی به فورک برای محصول اصلی پرریسک است: https://github.com/podkop-net/podkop-engine

### ۲.۲ VLESS Reality

- **[تأییدشده]** REALITY لایهٔ امنیت اتصال است، نه پروتکل مستقل؛ با RAW/XHTTP/gRPC کار می‌کند و با WS/HTTPUpgrade/mKCP نه: https://nordic-vpn.com/en/blog/what-is-reality/
- **[تأییدشده]** Vision فقط روی RAW+TLS/Reality (یا VLESS Encryption) معنا دارد و باید بین کلاینت و سرور یکسان باشد: https://velivpn.com/protocols/vless/
- **[تأییدشده]** در sing-box، Reality گزینهٔ TLS است و کلید با `sing-box generate reality-keypair` ساخته می‌شود: https://tegant.com/articles/what-is-sing-box/
- **ارتباط HomeNet:** پارسر لینک `vless://` باید `security=reality&type=tcp|grpc|xhttp&flow=&pbk=&sid=&sni=&fp=&spx=` را کامل نگه دارد؛ حذف هر فیلد = نود خراب بدون پیام قابل فهم.
- **ارتباط HomeNet:** اگر `type=xhttp&security=reality` آمد و هستهٔ فعال sing-box بود، نود نباید بی‌صدا حذف شود؛ در پنل با برچسب «نیازمند Xray» نمایش داده شود.

### ۲.۳ XHTTP

- **[تأییدشده]** XHTTP ترنسپورت HTTP در Xray است (packet-up / stream-up / stream-one)، با TLS و REALITY و CDN کار می‌کند: https://nordic-vpn.com/en/blog/what-is-xhttp/
- **[تأییدشده]** Xray ترنسپورت‌های WS/gRPC/HTTPUpgrade را deprecated اعلام کرده و به XHTTP H2/H3 مهاجرت می‌دهد، ولی هنوز اجراشان می‌کند: https://tunnelhq.com/blog/vless-transports-compared/
- **[تأییدشده]** sing-box رسمی XHTTP ندارد؛ mihomo دارد: https://velivpn.com/protocols/vless/
- **ارتباط HomeNet:** روند بازار پنل‌های Xray به سمت XHTTP است؛ نداشتن آن یعنی بخشی از اشتراک‌های جدید ایرانی روی HomeNet کار نمی‌کنند. این مهم‌ترین شکاف sing-box-تنهاست.
- **ارتباط HomeNet:** راه‌حل‌ها به ترتیب ریسک: (۱) Xray sidecar رسمی، (۲) فورک sing-box، (۳) رد شفاف. پیشنهاد این سند گزینهٔ ۱ است.

### ۲.۴ Hysteria2 و TUIC

- **[تأییدشده]** هر دو QUIC-based و در sing-box بومی‌اند؛ Hysteria2 با obfs ‏salamander و port hopping: https://pub.dev/documentation/sing_box/1.1.0/
- **[تأییدشده]** در پنل‌های Xray، Hysteria2/TUIC معمولاً با هستهٔ دوم یا sidecar ارائه می‌شوند، نه Xray خالص: https://digitaldtech.com/blog/3x-ui-vs-marzban-vs-hiddify-vs-remnawave/
- **[ادعا]** برتری Hysteria2 روی لینک پراتلاف سلولی در ادبیات رایج است، ولی برای اپراتورهای ایران (همراه اول/ایرانسل/رایتل) و مودم D5H/X28 دادهٔ اندازه‌گیری‌شده‌ای در منابع نبود.
- **ارتباط HomeNet:** برای multi-WAN سلولی، Hysteria2/TUIC روی UDP ممکن است زیر NAT/CGNAT اپراتور یا فیلترینگ UDP آسیب ببیند؛ پنل باید سلامت UDP هر WAN را جدا از TCP نشان دهد.
- **ارتباط HomeNet:** گروه `urltest` باید نودهای QUIC و TCP را با تست متناسب بسنجد؛ تست HTTP ساده برای قضاوت Hysteria2 کافی نیست.

### ۲.۵ Trojan gRPC، Shadowsocks، WireGuard، OpenVPN

- **[تأییدشده]** Trojan روی gRPC/WS/TCP در هر دو هسته هست؛ تفاوت اصلی در XHTTP و جزئیات TLS/uTLS است: https://ipmartnetwork.github.io/VortexUI/13-protocols-config/
- **[تأییدشده]** Shadowsocks در هر دو هست، شامل 2022؛ در لینک‌ها SIP002 و برای cipherهای 2022 قواعد SIP022 (بدون base64 در userinfo) مهم است: https://digitaldtech.com/blog/vpn-subscription-url-formats/
- **[تأییدشده]** WireGuard در sing-box از نسخهٔ ۱.۱۱ «endpoint» است، نه outbound قدیمی؛ تگ endpoint مثل outbound در route قابل ارجاع است: https://github.com/fosteev/wayfork/blob/HEAD/docs/roadmap/more-tunnel-types.md
- **[تأییدشده]** Xray خروجی WireGuard دارد و پنل 3x-ui از آن برای WARP/Nord/PIA استفاده می‌کند: https://docs.sanaei.dev/docs/operations/outbounds-routing/
- **[تأییدشده]** OpenVPN در هیچ‌کدام بومی نیست؛ Hiddify فایل `.ovpn` جدا می‌دهد و 3x-ui آن را «مدیریت‌شده/آزمایشی» با پروسهٔ جدا ارائه می‌کند: https://hiddify.com/manager/domain-worker-cdn-and-tunneling/Subscription-link-formats-on-HiddifyManager/ و https://docs.sanaei.dev/docs/operations/outbounds-routing/
- **ارتباط HomeNet:** OpenVPN اگر وارد محصول شود، باید ماژول جدا با چرخهٔ حیات، DNS و kill-switch مستقل باشد؛ نباید داخل مدل sing-box/Xray جا زده شود.
- **ارتباط HomeNet:** WireGuard برای «VPN سنتی روی روتر» و اتصال سایت‌به‌سایت از Hysteria2 مهم‌تر است و در sing-box تمیزتر مدل می‌شود.


## ۳. حالت‌های شفاف‌سازی ترافیک روی Linux/OpenWrt: TUN در برابر TPROXY در برابر Redirect

### ۳.۱ تعریف عملی هر حالت

| حالت | مکانیزم | TCP | UDP | مقصد اصلی | نیاز کرنل | ریسک اصلی |
|---|---|---|---|---|---|---|
| Redirect | ‏nftables/iptables ‏`REDIRECT` به پورت محلی | ✅ | ❌ عملاً | از conntrack/SO_ORIGINAL_DST | کم | UDP و IPv6 و DNS |
| TPROXY | ‏`TPROXY` + policy routing با fwmark | ✅ | ✅ | حفظ می‌شود | `kmod-nft-tproxy`، ‏`kmod-nft-socket` | پیچیدگی قواعد و تداخل multi-WAN |
| TUN | اینترفیس مجازی + استک شبکهٔ کاربر (system/gvisor/mixed) | ✅ | ✅ | داخل پکت IP | `kmod-tun` | حلقهٔ مسیریابی، MTU، کارایی، DNS |

- **[تأییدشده]** در اکوسیستم OpenWrt+sing-box هر سه حالت کنار هم استفاده می‌شوند؛ ترکیب پیش‌فرض رایج `redirect_tproxy` است (TCP با redirect، ‏UDP با TPROXY): https://deepwiki.com/kenzok8/small/7-luci-app-homeproxy
- **[تأییدشده]** پروژهٔ Momo روی OpenWrt هر سه حالت redirect/TPROXY/TUN را روی IPv4/IPv6 می‌دهد و به OpenWrt 24.10+، کرنل 5.13+ و firewall4 نیاز دارد: https://hysenlabs.com/projects/nikkinikki-org-openwrt-momo
- **[تأییدشده]** وابستگی‌های Momo شامل `kmod-nft-tproxy`، ‏`kmod-nft-socket`، ‏`kmod-tun`، ‏`ip-full` و sing-box ‏≥1.12 است: https://hysenlabs.com/projects/nikkinikki-org-openwrt-momo
- **[تأییدشده]** مستند TUN sing-box می‌گوید `auto_redirect` روی Linux توصیه می‌شود، از TPROXY کارایی بهتری می‌دهد و با bridge داکر کمتر تداخل دارد: https://sing-box.sagernet.org/configuration/inbound/tun/
- **[تأییدشده]** در TUN، برای جلوگیری از loop باید `route.auto_detect_interface` یا `default_interface` یا `bind_interface` درست تنظیم شود: https://sing-box.sagernet.org/configuration/inbound/tun/
- **[تأییدشده]** یک مدیر OpenWrt دیگر هم TProxy gateway با nftables، ‏DNS hijack، ‏kill switch و override به‌ازای دستگاه را پیاده کرده و TUN را اختیاری گذاشته است: https://github.com/aminmokhtari94/openwrt-singbox/blob/HEAD/README.md

### ۳.۲ Xray در همین زمین

- **[تأییدشده]** Xray برای شفاف‌سازی به dokodemo-door + ‏TPROXY/REDIRECT بیرونی تکیه می‌کند؛ TUN بومیِ هم‌سطح sing-box ندارد و کلاینت‌ها آن را بیرون هسته می‌سازند.
- **[تأییدشده]** dokodemo-door هم برای tunnel شفاف و هم برای inbound ‏API به کار می‌رود؛ این دو نقش نباید با هم قاطی شوند: https://v2rayadmin.com/en/blog/articles/xray-api-dynamic-routing-management-2026.html
- **ارتباط HomeNet:** اگر Xray sidecar فقط برای چند نود XHTTP باشد، نباید مالک شفاف‌سازی LAN شود؛ sing-box مالک TUN/TPROXY می‌ماند و ترافیک منتخب را با SOCKS/HTTP محلی به Xray می‌سپارد (chain). این مرز، تداخل قواعد nftables دو هسته را حذف می‌کند.
- **ارتباط HomeNet:** chain ‏sing-box→Xray یک hop محلی اضافه می‌کند؛ اثرش روی تأخیر/CPU باید در QEMU و بعد روی سخت‌افزار واقعی سنجیده شود، نه حدس زده شود.

### ۳.۳ برخورد با multi-WAN ‏HomeNet

- **[ادعا]** هیچ منبع بررسی‌شده‌ای ترکیب «multi-WAN واقعی + sing-box TUN/TPROXY + failover سلولی» را روی سخت‌افزار مشابه D5H/X28 مستند نکرده است؛ این بخش طراحی خود HomeNet است.
- خطر ۱ — حلقهٔ مسیریابی: خروجی هسته نباید دوباره وارد TUN/TPROXY شود؛ fwmark و جدول مسیریابی جدا برای هر WAN لازم است.
- خطر ۲ — تداخل fwmark: ‏HomeProxy/Momo از markهایی مثل `0x80/0x81` یا `102` استفاده می‌کنند؛ HomeNet باید فضای mark خودش را رزرو و مستند کند: https://deepwiki.com/nikkinikki-org/OpenWrt-momo/4.1-proxy-settings
- خطر ۳ — ‏DNS: ‏hijack پورت ۵۳، ‏DoH/DoT داخل تونل، و DNS اپراتور برای دامنه‌های ایرانی باید سیاست جدا داشته باشند؛ وگرنه «مستقیم ایران» با DNS خارجی لو می‌رود یا برعکس.
- خطر ۴ — ‏IPv6: اگر WAN ‏IPv6 دارد ولی سیاست پروکسی فقط IPv4 است، نشت IPv6 رخ می‌دهد؛ یا هر دو خانواده شفاف شوند یا IPv6 آگاهانه مهار شود.
- خطر ۵ — ‏kill switch: هنگام قطع هسته/WAN، ترافیک LAN نباید بی‌صدا مستقیم شود، مگر کاربر صریحاً حالت «بدون پروکسی» را انتخاب کرده باشد.
- خطر ۶ — ‏MTU و سلولی: TUN + QUIC + encapsulation روی لینک سلولی به MTU حساس است؛ مقدار پیش‌فرض دسکتاپ برای D5H/X28 مناسب فرض نشود.
- **پیشنهاد مرحله‌بندی:** فاز اول TPROXY (TCP+UDP) یا TUN+auto_redirect روی Debian/QEMU؛ مقایسه با معیارهای §۱۰؛ بعد تصمیم نهایی برای کرنل D5H/X28. کرنل قدیمی مودم ممکن است `kmod-nft-tproxy` یا nftables کامل نداشته باشد و آن‌وقت redirect+TUN تنها گزینهٔ واقع‌بینانه است.

## ۴. موتور قوانین: geosite/geoip، ‏rule-set و قالب `.srs`

### ۴.۱ sing-box

- **[تأییدشده]** از sing-box ‏1.8 قالب rule-set جای geoip/geosite قدیمی (`.db`) را گرفته و `.db` deprecated است: https://github.com/chocolate4u/iran-sing-box-rules/blob/HEAD/README.md
- **[تأییدشده]** rule-set سه نوع دارد: `inline`، ‏`local` و `remote`؛ قالب فایل `source` ‏(JSON) یا `binary` ‏(`.srs`) است: https://sing-box.sagernet.org/configuration/rule-set/
- **[تأییدشده]** فایل local با تغییر خودکار reload می‌شود؛ remote با `update_interval` (پیش‌فرض `1d`) و کش `cache_file` به‌روز می‌شود: https://sing-box.sagernet.org/configuration/rule-set/
- **[تأییدشده]** در نسخه‌های جدید `download_detour` به نفع `http_client` deprecated شده است؛ renderer ‏HomeNet باید نسخه‌محور باشد: https://sing-box.sagernet.org/configuration/rule-set/
- **[تأییدشده]** قالب `.srs` باینری فشرده با magic ‏`SRS` است و با `sing-box rule-set compile` از JSON ساخته می‌شود: https://singbox-internals.hidandelion.com/advanced/rule-sets.html
- **[ادعا]** اعداد «کاهش ۷۰٪ RAM با `.srs`» و «۱۸ تا ۴۲ مگابایت» از منابع ثانویه‌اند و به اندازهٔ لیست و نسخه وابسته‌اند: https://v2raybk.com/en/rules و https://v2raybk.com/en/compare/xray-core-vs-sing-box
- **ارتباط HomeNet:** روی فلش/RAM محدود مودم، فقط rule-setهای لازم دانلود شوند (ایران + ads/malware اختیاری)، نه کل geosite جهان.
- **ارتباط HomeNet:** دانلود rule-set خودش یک وابستگی شبکه‌ای است؛ اگر GitHub/jsDelivr در ایران کند/مسدود بود، هسته نباید از کار بیفتد. نسخهٔ localِ همراه firmware + به‌روزرسانی اختیاری امن‌تر است.
- **[ادعا]** فورک podkop-engine ادعا می‌کند با دانلود ناموفق rule-set هم بالا می‌آید؛ رفتار هستهٔ رسمی در این سناریو باید در تست HomeNet صریح بررسی شود: https://github.com/podkop-net/podkop-engine

### ۴.۲ Xray

- **[تأییدشده]** Xray از `geoip.dat`/`geosite.dat` ‏(protobuf) و قواعد `geosite:ir`، ‏`geoip:ir`، ‏`geoip:private` استفاده می‌کند: https://raw.githubusercontent.com/cnpouyesh/Iran-v2ray-rules/main/README.md
- **[تأییدشده]** ترتیب قواعد و `domainStrategy` در Xray تعیین می‌کند دامنه قبل از IP دیده شود یا نه؛ معادل دقیق رفتار sniff در sing-box نیست و ترجمهٔ خودکار قانون بین دو هسته خطاپذیر است.
- **ارتباط HomeNet:** مدل قانون داخلی HomeNet باید مستقل از هر دو قالب باشد و برای هر هسته تست طلایی (golden test) داشته باشد؛ کپی‌کردن JSON یک هسته به دیگری ممنوع.

### ۴.۳ دادهٔ ایران

- **[تأییدشده]** پروژهٔ Chocolate4U برای هر سه اکوسیستم خروجی جدا دارد: Iran-sing-box-rules ‏(`.srs`)، ‏Iran-v2ray-rules ‏(`.dat`) و Iran-clash-rules: https://github.com/chocolate4u/iran-sing-box-rules/blob/HEAD/README.md
- **[تأییدشده]** ‏`geosite-ir.srs` و `geoip-ir.srs` از GitHub و jsDelivr قابل دریافت‌اند: https://raw.githubusercontent.com/Chocolate4U/Iran-sing-box-rules/rule-set/geoip-ir.srs
- **[تأییدشده]** ‏`geoip:ir` علاوه بر IP ایران، پیام‌رسان‌های ایرانی و CDNهای آروان/دراک/ایران‌سرور/پارس‌پک را هم دربر می‌گیرد: https://github.com/chocolate4u/iran-sing-box-rules/blob/HEAD/README.md
- **[تأییدشده]** ‏`geosite:ir` دامنه‌های ایرانی با TLD غیر `.ir` و قاعدهٔ bypass همهٔ `.ir` را دارد: https://github.com/chocolate4u/iran-sing-box-rules/blob/HEAD/README.md
- **[ادعا]** کیفیت/تازگی این لیست‌ها و معیار ورود دامنه‌ها شفافِ کامل نیست و مصرف‌کننده به blob آماده اعتماد می‌کند: https://hysenlabs.com/projects/chocolate4u-iran-v2ray-rules
- **ارتباط HomeNet:** سیاست پیش‌فرض پیشنهادی برای کاربر ایرانی: خصوصی/LAN مستقیم، ایران مستقیم، تبلیغ/بدافزار مسدود (اختیاری)، بقیه از گروه پروکسی؛ با کلید روشن/خاموش فارسی برای هر بخش.
- **ارتباط HomeNet:** «مستقیم ایران» باید per-WAN قابل تنظیم باشد؛ مثلاً ترافیک بانکی/دولتی فقط روی WAN مشخص، و بقیهٔ ایران روی هر WAN سالم.
- **ارتباط HomeNet:** نسخهٔ rule-set، منبع، زمان دانلود و checksum در پنل نمایش داده شود؛ به‌روزرسانی ناموفق نباید قانون قبلی سالم را پاک کند (atomic replace).

## ۵. ‏APIها و آمار: Clash API، ‏V2Ray API و Xray gRPC

### ۵.۱ sing-box — Clash API

- **[تأییدشده]** ‏Clash API در بخش `experimental.clash_api` با `external_controller` فعال می‌شود، REST/WebSocket است و با داشبوردهای Clash سازگار است: https://github.com/metacubex/sing-box/blob/HEAD/docs/configuration/experimental/index.md
- **[تأییدشده]** احراز هویت با هدر `Authorization: Bearer <secret>` است و روی `0.0.0.0` حتماً باید secret گذاشت: https://github.com/metacubex/sing-box/blob/HEAD/docs/configuration/experimental/index.md
- **[تأییدشده]** ‏endpointهایی مثل `/traffic`، ‏`/connections`، ‏`/logs` و `/proxies` برای ترافیک لحظه‌ای، اتصال‌ها و تعویض selector به کار می‌روند: https://deepwiki.com/KaringX/sing-box/7-external-apis-and-integration
- **[تأییدشده]** ‏Clash API در همهٔ buildها پیش‌فرض نیست و به build tag ‏`with_clash_api` وابسته است: https://github.com/metacubex/sing-box/blob/HEAD/docs/configuration/experimental/index.md
- **[تأییدشده]** آمار و مدیریت اتصال می‌تواند کارایی را کم کند؛ `direct_io`/splice با گزارش لحظه‌ای ناسازگار است: https://github.com/metacubex/sing-box/blob/HEAD/docs/configuration/experimental/index.md
- **[ادعا]** ‏Clash API هویت کاربر per-user را در `/connections` نمی‌دهد؛ برای سهمیهٔ دقیق کاربر کافی نیست: https://github.com/web-panel-sing-box/shilka-web-panel/blob/HEAD/.context/backend-implementation-2026-05-31.md
- **ارتباط HomeNet:** برای پنل فارسی، Clash API بهترین کانال آماده برای سرعت لحظه‌ای، اتصال‌های فعال، تعویض نود selector و سلامت گروه‌هاست؛ ولی باید فقط روی loopback یا شبکهٔ مدیریت با secret باشد.

### ۵.۲ sing-box — V2Ray API

- **[تأییدشده]** ‏V2Ray API در `experimental.v2ray_api` با `listen` فعال می‌شود و gRPC آمار به سبک V2Ray می‌دهد: https://github.com/metacubex/sing-box/blob/HEAD/docs/configuration/experimental/index.md
- **[تأییدشده]** فقط inbound/outbound/userهای صریحاً فهرست‌شده در `stats` شمرده می‌شوند و نام شمارنده‌ها الگوی `inbound>>>tag>>>traffic>>>uplink` دارد: https://singbox-internals.hidandelion.com/advanced/v2ray-api.html
- **[تأییدشده]** این API هم build tag ‏`with_v2ray_api` می‌خواهد و در باینری رسمی پیش‌فرض نیست: https://singbox-internals.hidandelion.com/advanced/v2ray-api.html
- **ارتباط HomeNet:** اگر HomeNet باینری sing-box را خودش build نمی‌کند، روی V2Ray API حساب باز نکند؛ یا build سفارشی با tagهای مشخص و تست‌شده، یا آمار از Clash API + شمارندهٔ nftables/اینترفیس WAN.
- **ارتباط HomeNet:** سهمیهٔ «به‌ازای دستگاه LAN» از خود هسته درنمی‌آید؛ باید در لایهٔ HomeNet (nftables accounting بر اساس MAC/IP) ساخته شود.

### ۵.۳ Xray — gRPC API

- **[تأییدشده]** ‏Xray API ‏gRPC است؛ `HandlerService` ‏inbound/outbound را در زمان اجرا اضافه/حذف می‌کند و `StatsService` شمارنده‌ها را می‌خواند: https://v2rayadmin.com/en/blog/articles/xray-api-dynamic-routing-management-2026.html
- **[تأییدشده]** الگوی رایج: inbound ‏dokodemo-door روی `127.0.0.1:10085` + ‏outbound ویژهٔ `api` + قاعدهٔ مسیریابی اختصاصی: https://www.v2ray-guard.com/en/blog/articles/xray-api-dynamic-node-management-2026.html
- **[تأییدشده]** تغییر runtime از راه API جایگزین کانفیگ پایدار نیست و با restart از بین می‌رود؛ منبع حقیقت باید دیتابیس/کانفیگ HomeNet بماند: https://www.v2ray0.com/en/blog/articles/xray-api-dynamic-node-management-2026.html
- **[تأییدشده]** پنل 3x-ui دقیقاً همین الگو را به کار می‌برد: تولید کانفیگ از DB و اعمال ترجیحاً hot-diff از راه gRPC به‌جای restart کامل: https://git.envs.net/fq/3x-ui/src/commit/246d9207a5ca62127a40eb571d3eceaa38f1c4f8/docs/architecture.md
- **ارتباط HomeNet:** برای Xray sidecar، ‏API فقط loopback، بدون احراز هویت داخلیِ قابل اتکا فرض شود و هرگز روی LAN/WAN باز نشود.
- **ارتباط HomeNet:** تعویض نود بدون قطع اتصال‌های فعال، مزیت واقعی Xray API است؛ در sing-box ‏reload معمولاً اتصال‌ها را ریست می‌کند **[ادعا]**: https://github.com/web-panel-sing-box/shilka-web-panel/blob/HEAD/.context/backend-implementation-2026-05-31.md


## ۶. مبدل‌های اشتراک (subscription converters)

### ۶.۱ مسئلهٔ اصلی

- **[تأییدشده]** «اشتراک» یک استاندارد واحد نیست؛ بدنه می‌تواند base64ِ لیست لینک، متن ساده، YAML ‏Clash/mihomo، ‏JSON ‏sing-box یا JSON ‏Xray باشد و انتخاب قالب اغلب با User-Agent یا مسیر URL انجام می‌شود: https://digitaldtech.com/blog/vpn-subscription-url-formats/
- **[تأییدشده]** هدرهای de facto از حدود ۲۰۱۹ در اکوسیستم رایج‌اند و RFC رسمی ندارند: https://github.com/Leadaxe/LxBox/blob/HEAD/docs/PROTOCOLS.md
- **ارتباط HomeNet:** واردکنندهٔ اشتراک باید «دفاعی» باشد: تشخیص قالب از روی محتوا، نه اعتماد به پسوند/User-Agent؛ و هر نود ناموفق با دلیل فارسی گزارش شود.

### ۶.۲ subconverter ‏(tindy2013 و فورک‌ها)

- **[تأییدشده]** ‏subconverter اصلی ابزار تبدیل بین قالب‌های اشتراک است با رابط `GET /sub?target=...&url=...&config=...` روی پورت پیش‌فرض 25500: https://hub.docker.com/r/tindy2013/subconverter
- **[تأییدشده]** هدف‌های کلاسیک: `clash`، ‏`surge`، ‏`quanx`، ‏`loon`، ‏`ss`، ‏`ssr`، ‏`v2ray` و مشابه؛ چند اشتراک با `|` ادغام می‌شوند: https://hub.docker.com/r/tindy2013/subconverter
- **[تأییدشده]** ‏`target=auto` از روی User-Agent قالب را حدس می‌زند و endpoint ‏`getruleset` قوانین را تبدیل می‌کند: https://deepwiki.com/tindy2013/subconverter/2.3-quick-start-guide
- **[تأییدشده]** فورک asdlokj1qpi233 پشتیبانی singbox و پروتکل‌های جدیدتر (anytls/hy2/vless) را اضافه کرده است: https://github.com/asdlokj1qpi233/subconverter
- **[ادعا]** مبدل‌های جدیدتر مثل subconverter-ng ادعای سازگاری پارامتری با tindy2013 و هدف `singbox` با version gating دارند: https://sub.jungley.net/en/url-params/
- **ارتباط HomeNet:** اجرای subconverter روی خود روتر (C++، حافظه، سطح حمله) توجیه ندارد؛ الگوی پارامتر و رفتار آن برای تست سازگاری مفید است، نه به‌عنوان وابستگی runtime.
- **ارتباط HomeNet:** هرگز اشتراک کاربر به مبدل عمومی اینترنتی فرستاده نشود؛ لینک اشتراک معادل رمز عبور است و نشت آن یعنی نشت همهٔ نودها.

### ۶.۳ sing-box-subscribe ‏(Toperlock)

- **[تأییدشده]** ‏sing-box-subscribe از روی قالب کانفیگ (template) و providers، فایل `config.json` ‏sing-box تولید می‌کند و نودهای اشتراک را داخل گروه‌ها می‌نشاند: https://raw.githubusercontent.com/Toperlock/sing-box-subscribe/refs/heads/main/instructions/README.md
- **[تأییدشده]** پارامترهایی مثل `emoji`، ‏`prefix`، ‏`ua`، ‏`file` (قالب)، ‏`eps` (حذف پروتکل) و `enn` (حذف نام) دارد و چند اشتراک را پشتیبانی می‌کند: https://raw.githubusercontent.com/Toperlock/sing-box-subscribe/refs/heads/main/instructions/README.md
- **[تأییدشده]** مدل آن «قالب + تزریق outbound» است، نه ترجمهٔ کامل سیاست؛ کاربر باید outbound/DNS/route ‏sing-box را بشناسد: https://github.com/sliverkiss/sing-box-subscribe/blob/HEAD/instructions/README.md
- **[تأییدشده]** بازنویسی پایتونی آن PySingBoxConverter است: https://pypi.org/project/PySingBoxConverter/0.5.1.dev0/
- **ارتباط HomeNet:** ایدهٔ «قالب HomeNet + تزریق نود» دقیقاً درست است، ولی پیاده‌سازی باید داخل خود HomeNet و با تست باشد؛ وابستگی به اسکریپت بیرونی و قالب‌های آمادهٔ چینی برای پنل فارسی مناسب نیست.
- **ارتباط HomeNet:** هشدار امنیتی مستندشده دربارهٔ سایت‌های مبدل عمومی (نشت کلید) باید در راهنمای فارسی کاربر هم بیاید: https://forum.qubes-os.org/t/the-easiest-way-to-set-up-a-sing-box-proxy-vm-to-bypass-the-chinese-gfw-on-qubes-without-having-to-apply-any-firewall-rules-qubes-sing-box-gfw/35760

### ۶.۴ SubConverter-Extended

- **[تأییدشده]** ‏SubConverter-Extended بر پایهٔ فورک asdlokj1qpi233 ساخته شده و تمرکزش Mihomo/Proxy Provider است، با هدف‌های singbox/surge/quanx/loon/stash و خروجی‌های لینکی مثل vless/hysteria2/trojan: https://github.com/Aethersailor/SubConverter-Extended
- **[تأییدشده]** نوآوری ادعایی‌اش: به‌جای دانلود اشتراک در backend، ‏proxy-provider می‌سازد تا خود کلاینت mihomo اشتراک را بگیرد؛ و پارسر Mihomo را با CGO داخل مبدل آورده است: https://deepwiki.com/Aethersailor/SubConverter-Extended
- **[تأییدشده]** خروجی Docker و حتی بستهٔ OpenWrt دارد و روی پورت 25500 سرویس می‌دهد: https://github.com/Aethersailor/SubConverter-Extended/releases/tag/v1.5.2
- **[ادعا]** «پشتیبانی کامل همهٔ پروتکل‌های Mihomo» ادعای پروژه است و برای HomeNet بدون تست fixture قابل قبول نیست: https://deepwiki.com/Aethersailor/SubConverter-Extended
- **ارتباط HomeNet:** درس معماری مهم: پارسر را از خود هسته/کتابخانهٔ مرجع بگیر، نه بازنویسی دستی هر پروتکل؛ ولی برای HomeNet سبک‌تر است که پارسر لینک داخلیِ تست‌شده داشته باشیم تا C++/CGO روی مودم.
- **ارتباط HomeNet:** اگر روزی خروجی اشتراک برای گوشی کاربر دادیم (HomeNet به‌عنوان ارائه‌دهندهٔ اشتراک LAN)، قالب‌های mihomo/sing-box/base64 هر سه لازم‌اند.

### ۶.۵ هدرهای اشتراک (قرارداد de facto)

| هدر پاسخ | قالب | کاربرد در پنل فارسی |
|---|---|---|
| `subscription-userinfo` | `upload=N; download=N; total=N; expire=UNIX` | نوار حجم و تاریخ انقضا؛ `total=0` یعنی نامحدود |
| `profile-title` | متن یا `base64:...` | نام اشتراک؛ حتماً decode شود |
| `profile-update-interval` | ساعت (عدد صحیح) | فاصلهٔ به‌روزرسانی خودکار |
| `support-url` | URL | لینک پشتیبانی فروشنده |
| `profile-web-page-url` | URL | صفحهٔ حساب کاربر |
| `announce` | متن/base64 | پیام فروشنده؛ محتوای نامطمئن |
| `content-disposition` | نام فایل | برای دانلود کانفیگ |

- **[تأییدشده]** این هدرها را Marzban/Hiddify/3x-ui و پنل‌های مشابه می‌فرستند و کلاینت‌ها یکسان پارس می‌کنند: https://github.com/Leadaxe/LxBox/blob/HEAD/docs/PROTOCOLS.md
- **[تأییدشده]** در Marzban/Hiddify معمولاً `upload=0` است و کل مصرف در `download` می‌آید؛ پنل نباید آن را «فقط دانلود» تفسیر کند: https://digitaldtech.com/blog/vpn-subscription-url-formats/
- **[تأییدشده]** پیش‌فرض فاصلهٔ به‌روزرسانی بین پنل‌ها فرق دارد (مثلاً ۱۲ ساعت در 3x-ui/Marzban و ۱ ساعت در Hiddify) **[ادعا/ثانویه]**: https://digitaldtech.com/blog/vpn-subscription-url-formats/
- **[تأییدشده]** بعضی کلاینت‌ها هدرهای درخواستی HWID مثل `x-hwid` می‌فرستند و بعضی پنل‌ها محدودیت دستگاه را با آن اعمال می‌کنند: https://digitaldtech.com/blog/vpn-subscription-url-formats/
- **ارتباط HomeNet:** ‏HomeNet یک «دستگاه» است ولی پشت آن چند کاربر LAN هستند؛ اگر فروشنده محدودیت HWID/IP دارد، رفتار HomeNet باید شفاف و قابل تنظیم باشد و دورزدن محدودیت فروشنده هدف محصول نیست.
- **ارتباط HomeNet:** مقادیر هدر نامطمئن‌اند (نام، لینک، announce)؛ در UI فارسی escape شوند و لینک‌ها با هشدار باز شوند.

## ۷. پنل‌ها و کلاینت‌ها: معماری و قالب اشتراک

### ۷.۱ 3x-ui ‏(MHSanaei)

- **[تأییدشده]** ‏3x-ui پنل وب کنترل Xray است: backend ‏Go منبع حقیقت است، inbound/client را در DB نگه می‌دارد، کانفیگ JSON ‏Xray تولید می‌کند، پروسهٔ Xray را supervise می‌کند و REST/WebSocket می‌دهد؛ UI ‏React داخل باینری embed شده است: https://git.envs.net/fq/3x-ui/src/commit/246d9207a5ca62127a40eb571d3eceaa38f1c4f8/docs/architecture.md
- **[تأییدشده]** سرور اشتراک جدا از پنل مدیریت است و خروجی raw/JSON/Clash می‌دهد: https://git.envs.net/fq/3x-ui/src/commit/246d9207a5ca62127a40eb571d3eceaa38f1c4f8/docs/architecture.md
- **[تأییدشده]** پاسخ عادی اشتراک لیست لینک خط‌به‌خط است، معمولاً base64 ‏(`subEncrypt`)؛ مسیرهای جدا JSON کامل Xray و YAML ‏Mihomo هم وجود دارد: http://git.vasthecat.com/roentgen.git/tree/docs/research/3x-ui-subscriptions.md?h=main&id=da2e0eef42d5d611b0125de17e467dbddf3d8d71
- **[تأییدشده]** شناسهٔ پایدار جهانی برای هر نود خروجی تعریف نشده است؛ ترتیب لیست و نام remark تنها سرنخ‌اند: http://git.vasthecat.com/roentgen.git/tree/docs/research/3x-ui-subscriptions.md?h=main&id=da2e0eef42d5d611b0125de17e467dbddf3d8d71
- **[ادعا]** نسخه‌های جدید 3x-ui پروتکل‌های sidecar مثل TUIC/Hysteria2/WireGuard/AmneziaWG/MTProto را هم کنار Xray می‌نشانند؛ یعنی «اشتراک 3x-ui» دیگر الزاماً فقط Xray نیست: https://toolhunter.cc/tools/3x-ui
- **ارتباط HomeNet:** مهم‌ترین منبع اشتراک در بازار ایران احتمالاً 3x-ui است؛ واردکننده باید هر سه خروجی raw/base64، ‏Xray JSON و Mihomo YAML آن را بشناسد.
- **ارتباط HomeNet:** چون شناسهٔ پایدار نود نیست، HomeNet باید هویت نود را از روی (پروتکل+هاست+پورت+اعتبارنامهٔ هش‌شده) بسازد تا به‌روزرسانی اشتراک، انتخاب کاربر و آمار را به‌هم نریزد.

### ۷.۲ Marzban ‏(Gozargah)

- **[تأییدشده]** ‏Marzban پنل Xray با معماری panel + node است؛ پنل کانفیگ کامل Xray را به هر node می‌فرستد و از راه API کنترلش می‌کند: https://tunnelhq.com/blog/marzban-node-monitoring/
- **[تأییدشده]** ‏node دو پورت دارد: `SERVICE_PORT` ‏(62050، کنترل) و `XRAY_API_PORT` ‏(62051، ‏gRPC ‏Xray برای کاربر و آمار): https://tunnelhq.com/blog/marzban-node-monitoring/
- **[تأییدشده]** اشتراک Marzban با توکن در مسیر (`/sub/<token>/`) و هدرهای `subscription-userinfo`، ‏`profile-title`، ‏`profile-update-interval`، ‏`support-url` پاسخ می‌دهد: https://tunnelhq.com/blog/marzban-node-monitoring/
- **[تأییدشده]** مسیرهای صریح قالب هم دارد، مثل `.../<token>/v2ray` برای base64 و `.../<token>/v2ray-json` برای JSON: https://docs.smproxy.io/en/dev-docs/panel-setup/
- **[تأییدشده]** خروجی‌های Marzban شامل base64، ‏Clash، ‏Clash Meta، ‏sing-box، ‏Outline و Xray JSON گزارش شده است: https://digitaldtech.com/blog/3x-ui-vs-marzban-vs-hiddify-vs-remnawave/
- **[ادعا]** ریتم انتشار Marzban کندتر شده (آخرین release بررسی‌شده در منابع قدیمی‌تر از رقباست)؛ برای سازگاری اشتراک مهم نیست، برای انتخاب پنل سرور مهم است: https://tunnelhq.com/blog/marzban-node-monitoring/
- **ارتباط HomeNet:** اگر کاربر لینک Marzban داد، HomeNet می‌تواند با User-Agent مناسب یا مسیر صریح، قالب sing-box/Xray JSON بگیرد؛ ولی نباید به رفتار یک نسخهٔ خاص پنل قفل شود.

### ۷.۳ Hiddify ‏(Manager + App)

- **[تأییدشده]** ‏Hiddify Manager هر دو هستهٔ Xray و sing-box ‏(Hiddify Core) را روی یک سرور می‌نشاند و برای هر کاربر مجموعه کانفیگ چندپروتکلی می‌سازد: https://velivpn.com/vs/3x-ui-hiddify-manager/
- **[تأییدشده]** هر کاربر یک لینک دارد (`https://domain/PATH/UUID/`) و پنل از روی اپ درخواست‌کننده قالب را انتخاب می‌کند: sing-box JSON، ‏Clash Meta YAML، ‏Xray JSON یا base64: https://hiddify.com/manager/domain-worker-cdn-and-tunneling/Subscription-link-formats-on-HiddifyManager/
- **[تأییدشده]** مسیرهای صریح: `auto/`، ‏`sub/` ‏(متن)، ‏`sub64/`، ‏`xray/`، ‏`singbox/`، ‏`clashmeta/`، ‏`wireguard/` و `openvpn/`: https://hiddify.com/manager/domain-worker-cdn-and-tunneling/Subscription-link-formats-on-HiddifyManager/
- **[تأییدشده]** همهٔ قالب‌ها همهٔ پروتکل‌ها را حمل نمی‌کنند و تعداد کانفیگ بین قالب‌ها فرق می‌کند: https://hiddify.com/manager/domain-worker-cdn-and-tunneling/Subscription-link-formats-on-HiddifyManager/
- **[تأییدشده]** زیرساخت Manager سنگین‌تر است (MariaDB/Redis، دامنه، پورت ۸۰/۴۴۳، Ubuntu مشخص) و برای روتر الگوی مناسبی نیست: https://digitaldtech.com/blog/3x-ui-vs-marzban-vs-hiddify-vs-remnawave/
- **ارتباط HomeNet:** اشتراک Hiddify غنی‌ترین منبع تست است، چون یک کاربر هم‌زمان نود sing-box و Xray و WireGuard/OpenVPN دارد؛ fixtureهای HomeNet باید از همین سناریو ساخته شوند (بدون دادهٔ واقعی کاربر).
- **ارتباط HomeNet:** درس UX: «یک لینک برای همهٔ اپ‌ها + انتخاب خودکار قالب» همان تجربه‌ای است که کاربر ایرانی انتظار دارد؛ پنل فارسی HomeNet باید همین سادگی را در واردکردن اشتراک بدهد.

### ۷.۴ Nekoray / NekoBox و v2rayNG

- **[تأییدشده]** ‏Nekoray دسکتاپ بر پایهٔ sing-box بود و توسعه‌اش متوقف/آرشیو شده؛ ادامه‌اش Throne است و Xray را هستهٔ اضافه دارد: https://faun.dev/toolbox/throne-vs-v2rayng/
- **[تأییدشده]** ‏NekoBox اندروید sing-box-based است (VLESS/Hysteria2/TUIC/WireGuard) و با Nekoray دسکتاپ یکی نیست: https://vpnon.io/en/blog/top-10-vpn-apps-for-connection-2026
- **[تأییدشده]** ‏v2rayNG اندروید Xray-based است، اشتراک/QR/لینک می‌گیرد و از geoip/geosite ‏`.dat` استفاده می‌کند: https://faun.dev/toolbox/throne-vs-v2rayng/
- **[ادعا]** پشتیبانی Hysteria2 در v2rayNG به نسخهٔ هستهٔ همراهش وابسته است و در منابع مختلف یکسان گزارش نشده؛ مبنای طراحی قرار نگیرد: https://www.vpndh.com/en/blog/articles/android-vpn-setup-guide.html
- **ارتباط HomeNet:** این دو کلاینت «مرجع رفتار کاربر» هستند، نه وابستگی فنی؛ اگر اشتراکی در v2rayNG کار می‌کند ولی در HomeNet نه، کاربر HomeNet را خراب می‌داند. پس ماتریس سازگاری باید با همین دو ذهنیت تست شود.
- **ارتباط HomeNet:** نام‌گذاری فارسی گروه‌ها/نودها و emoji در remarkها در این کلاینت‌ها رایج است؛ پارسر باید UTF-8 و نام‌های فارسی/emoji را بدون خراب‌کردن نگه دارد.

### ۷.۵ مقایسهٔ فشردهٔ پنل‌ها برای HomeNet

| پنل | هستهٔ سرور | خروجی اشتراک شاخص | درس برای HomeNet |
|---|---|---|---|
| 3x-ui | Xray + sidecarها | base64/raw، ‏Xray JSON، ‏Mihomo YAML | پوشش هر سه قالب؛ هویت نود بساز |
| Marzban | Xray روی nodeها | base64، ‏sing-box، ‏Clash، ‏Xray JSON، ‏Outline | مسیر صریح قالب؛ هدرها کامل |
| Hiddify | Xray + sing-box | انتخاب خودکار + مسیر صریح هر قالب | UX یک‌لینک؛ غنی‌ترین fixture |
| Remnawave (اشاره) | Xray روی node | قالب‌های templateمحور | روند بازار: template اشتراک |
| Nekoray/NekoBox | کلاینت sing-box | مصرف‌کننده | مرجع سازگاری sing-box |
| v2rayNG | کلاینت Xray | مصرف‌کننده | مرجع سازگاری Xray |

- منبع مقایسهٔ پنل‌ها: https://digitaldtech.com/blog/3x-ui-vs-marzban-vs-hiddify-vs-remnawave/


## ۸. گروه‌ها، انتخاب نود و سلامت (selector/urltest در برابر balancer/observatory)

- **[تأییدشده]** ‏sing-box دو گروه اصلی دارد: `selector` (انتخاب دستی/از راه Clash API) و `urltest` (انتخاب خودکار با تست دوره‌ای و tolerance): https://v2raybk.com/en/compare/xray-core-vs-sing-box
- **[تأییدشده]** ‏Xray معادلش را با balancer + observatory/burstObservatory می‌سازد و chaining را با `dialerProxy` انجام می‌دهد؛ sing-box chaining را با `detour` مدل می‌کند: https://v2raybk.com/en/compare/xray-core-vs-sing-box
- **[ادعا]** فورک‌ها urltest پیشرفته‌تر (fallback، چند URL، حالت balance/loss) ادعا می‌کنند؛ هستهٔ رسمی ساده‌تر است: https://github.com/podkop-net/podkop-engine
- **ارتباط HomeNet:** سلامت نود باید «به‌ازای WAN» سنجیده شود، نه یک‌بار برای کل روتر؛ نودی که روی WAN سلولی مرده است ممکن است روی WAN ثابت سالم باشد.
- **ارتباط HomeNet:** ‏urltest داخلی sing-box از مسیر پیش‌فرض تست می‌گیرد؛ اگر HomeNet چند WAN دارد، یا باید outboundها `bind_interface` داشته باشند یا تست سلامت در لایهٔ HomeNet و per-WAN انجام شود.
- **ارتباط HomeNet:** تعویض خودکار نود نباید اتصال‌های حساس (بانک، بازی، تماس) را بی‌دلیل جابه‌جا کند؛ hysteresis/tolerance و «چسبندگی نشست» در UI فارسی قابل فهم توضیح داده شود.

## ۹. اندازه، حافظه و واقعیت سخت‌افزار D5H/X28

- **[ادعا]** بیلدهای سبک‌شدهٔ sing-box برای OpenWrt حدود ۴۴ تا ۵۱ مگابایت ELF و ۹٫۵ تا ۱۲٫۵ مگابایت UPX گزارش شده‌اند؛ UPX هنگام شروع ۳۵ تا ۴۵ مگابایت جهش RAM دارد: https://github.com/MANCrimSon/sing-box-extended-lite
- **[ادعا]** راه‌حل‌های آمادهٔ OpenWrt+sing-box گاهی حداقل ۵۱۲ مگابایت RAM/حافظه و معماری x86_64/aarch64 می‌خواهند و MIPS/۳۲بیتی را کنار می‌گذارند: https://hysenlabs.com/projects/liandu2024-open-box
- **[ادعا]** فورک sing-box-lx برای روترهای MIPS و فلش کوچک بیلد UPX جدا می‌دهد، با هزینهٔ بازشدن در RAM در هر شروع: https://github.com/leadaxe/sing-box-lx/blob/HEAD/README.md
- **[تأییدشده]** ‏build tagها تعیین می‌کنند چه چیزی داخل باینری هست (QUIC، ‏WireGuard، ‏uTLS، ‏Clash API، ‏V2Ray API، ‏gVisor و…)؛ باینری «sing-box» یک چیز ثابت نیست.
- **ارتباط HomeNet:** قبل از انتخاب نهایی باید برای D5H-EA62 و X28 این‌ها از سند/سخت‌افزار واقعی قطعی شود: معماری CPU، ‏RAM آزاد، فلش قابل نوشتن، نسخهٔ کرنل، وجود nftables/TPROXY/TUN، و امکان اجرای باینری Go ایستا.
- **ارتباط HomeNet:** دو هسته (sing-box+Xray) روی مودم کم‌منبع ممکن است از نظر RAM/فلش ناممکن باشد؛ معماری باید حالت «فقط sing-box» و «فقط Xray» را هم به‌عنوان پروفایل نصب داشته باشد.
- **ارتباط HomeNet:** ‏UPX روی RAM کم خطرناک است؛ اگر فلش کم و RAM هم کم بود، راه‌حل حذف قابلیت (build tag کمتر) است، نه فشرده‌سازی تهاجمی.

## ۱۰. ریسک‌ها و پرسش‌های باز

1. کرنل D5H/X28 دقیقاً چه ماژول‌هایی دارد؟ (`nft_tproxy`، ‏`nft_socket`، ‏`tun`، ‏`nfqueue`) — بدون این پاسخ انتخاب TUN/TPROXY حدس است.
2. ‏RAM/فلش واقعی قابل استفاده چقدر است و سقف مصرف مجاز هسته‌ها در کنار سرویس‌های مودم چیست؟
3. سهم واقعی XHTTP در اشتراک‌های هدف بازار ایران چقدر است؟ اگر کم باشد، Xray sidecar می‌تواند فاز دوم باشد.
4. رفتار UDP/QUIC روی اپراتورهای سلولی ایران برای Hysteria2/TUIC چطور است؟ نیازمند تست میدانی مجاز.
5. منبع rule-set ایران با چه مجوز و فرکانس به‌روزرسانی قابل اتکاست و آینهٔ داخلی/همراه firmware لازم است؟
6. لایسنس sing-box/Xray و فورک‌ها برای توزیع firmware تجاری HomeNet چه محدودیتی می‌گذارد؟ بررسی حقوقی جدا لازم است؛ از نام/برند فورک‌ها در محصول استفاده نشود.
7. به‌روزرسانی هسته‌ها روی دستگاه مشتری چطور امن انجام می‌شود؟ (امضا، rollback، کانفیگ ناسازگار با نسخهٔ جدید)
8. حریم خصوصی: لاگ اتصال‌ها، نام دامنه‌ها و آمار per-device در پنل فارسی چقدر نگه داشته شود؟ پیش‌فرض باید کمینه باشد.

## ۱۱. تسک‌های کدنویسی پیشنهادی با معیار پذیرش

> قالب هر تسک: هدف، خروجی، معیار پذیرش قابل تست. ترتیب، ترتیب پیشنهادی اجرا است.

### تسک ۱ — مدل دادهٔ داخلی نود و گروه (Core-agnostic)

- هدف: تعریف `Node`، ‏`Group`، ‏`Subscription`، ‏`RulePolicy`، ‏`WanBinding` مستقل از JSON هسته‌ها.
- خروجی: schema نسخه‌دار + مهاجرت نسخه‌ها + تست واحد.
- معیار پذیرش:
  - [ ] هر پروتکل §۲ در مدل جا می‌شود، حتی اگر renderer فعلی پشتیبانی نکند (`capability: unsupported` با دلیل).
  - [ ] هویت پایدار نود از هش اعتبارنامه ساخته می‌شود و با تغییر remark عوض نمی‌شود.
  - [ ] هیچ فیلد خام JSON هسته‌ای بدون نام و مستند در مدل ذخیره نمی‌شود.

### تسک ۲ — پارسر لینک‌های اشتراک (share links)

- هدف: پارس `vless://`، ‏`vmess://`، ‏`trojan://`، ‏`ss://`، ‏`hysteria2://`/`hy2://`، ‏`tuic://`، ‏`wireguard://`، ‏`socks://`، ‏`http://`.
- خروجی: پارسر + fixtureهای مصنوعی (بدون اعتبارنامهٔ واقعی) + گزارش خطای فارسی per-link.
- معیار پذیرش:
  - [ ] ‏VLESS Reality با `pbk/sid/spx/fp/flow/type` بدون افت فیلد round-trip می‌شود.
  - [ ] ‏XHTTP و VLESS Encryption شناخته و «فقط Xray» علامت می‌خورند، حذف نمی‌شوند.
  - [ ] نام فارسی/emoji و percent-encoding خراب نمی‌شود.
  - [ ] لینک خراب کل اشتراک را نمی‌خواباند؛ بقیهٔ نودها وارد می‌شوند.

### تسک ۳ — واردکنندهٔ اشتراک چندقالب + هدرها

- هدف: تشخیص base64/متن/YAML ‏mihomo/JSON ‏sing-box/JSON ‏Xray از روی محتوا و خواندن هدرهای §۶.۵.
- خروجی: fetcher امن (timeout، سقف حجم، جلوگیری از SSRF به شبکهٔ داخلی مگر اجازهٔ صریح) + پیش‌نمایش قبل از اعمال.
- معیار پذیرش:
  - [ ] خروجی‌های نمونهٔ 3x-ui، ‏Marzban و Hiddify (fixture مصنوعی) هر سه وارد می‌شوند.
  - [ ] `subscription-userinfo` و `profile-title` ‏base64 درست نمایش داده می‌شوند؛ `total=0` نامحدود است.
  - [ ] به‌روزرسانی اشتراک انتخاب فعلی کاربر و آمار را حفظ می‌کند.
  - [ ] لینک اشتراک در لاگ‌ها ماسک می‌شود.

### تسک ۴ — ‏renderer ‏sing-box

- هدف: تولید کانفیگ کامل sing-box از مدل داخلی: inbound شفاف، outboundها، گروه‌ها، DNS، route و rule-set.
- خروجی: renderer نسخه‌محور + اجرای `sing-box check` در CI روی همهٔ fixtureها.
- معیار پذیرش:
  - [ ] کانفیگ تولیدی برای همهٔ fixtureها `sing-box check` را پاس می‌کند.
  - [ ] نود XHTTP در خروجی sing-box نمی‌آید و در گزارش تولید با دلیل فهرست می‌شود.
  - [ ] ‏WireGuard به‌صورت endpoint تولید می‌شود، نه outbound قدیمی.
  - [ ] تغییر نسخهٔ هدف sing-box فقط در یک ماژول انجام می‌شود.

### تسک ۵ — ‏renderer ‏Xray و sidecar اختیاری

- هدف: تولید کانفیگ Xray برای نودهای XHTTP/mKCP/VLESS-Encryption و اتصال chain از sing-box با SOCKS محلی.
- خروجی: renderer + supervisor پروسه + API فقط loopback.
- معیار پذیرش:
  - [ ] کانفیگ با `xray -test` نسخهٔ پین‌شده پاس می‌شود.
  - [ ] ‏API روی `127.0.0.1` است و از LAN/WAN در تست شبکه قابل دسترسی نیست.
  - [ ] مرگ Xray sidecar بقیهٔ ترافیک sing-box را نمی‌خواباند و در پنل هشدار فارسی می‌دهد.
  - [ ] حالت نصب «بدون Xray» هم کار می‌کند و نودهای وابسته شفاف غیرفعال‌اند.

### تسک ۶ — شفاف‌سازی LAN: ‏TUN+auto_redirect و TPROXY

- هدف: پیاده‌سازی هر دو حالت پشت یک انتزاع، با fwmark/جدول مسیریابی رزروشدهٔ HomeNet.
- خروجی: ماژول nftables/policy-routing + تست در QEMU/Debian با دو WAN مصنوعی.
- معیار پذیرش:
  - [ ] ‏TCP و UDP و DNS هر سه طبق سیاست هدایت می‌شوند؛ نشت IPv6 در تست دیده نمی‌شود.
  - [ ] با قطع هسته، kill switch ترافیک را مستقیم نمی‌کند (مگر حالت صریح کاربر).
  - [ ] حلقهٔ مسیریابی با تعویض WAN رخ نمی‌دهد.
  - [ ] بازگشت کامل (rollback) قواعد بعد از توقف سرویس در تست ثابت می‌شود.

### تسک ۷ — سیاست ایران و rule-set

- هدف: ‏rule-setهای `geosite-ir`/`geoip-ir` (+ads/malware اختیاری) به‌صورت local همراه + به‌روزرسانی امن remote.
- خروجی: مدیر rule-set با checksum، نسخه، منبع و atomic replace + معادل `.dat` برای Xray.
- معیار پذیرش:
  - [ ] بدون اینترنت هم سیاست ایران با نسخهٔ همراه کار می‌کند.
  - [ ] دانلود خراب/ناقص قانون سالم قبلی را جایگزین نمی‌کند.
  - [ ] دامنهٔ `.ir` و IP خصوصی در تست مستقیم می‌روند؛ دامنهٔ خارجی از گروه پروکسی.
  - [ ] منبع و زمان آخرین به‌روزرسانی در پنل فارسی دیده می‌شود.

### تسک ۸ — آمار و سلامت در پنل فارسی

- هدف: اتصال Clash API ‏sing-box (و StatsService ‏Xray در صورت sidecar) به داشبورد فارسی.
- خروجی: سرعت لحظه‌ای، اتصال فعال، سلامت per-node/per-WAN، حجم اشتراک از هدرها.
- معیار پذیرش:
  - [ ] ‏Clash API فقط loopback + secret است؛ secret در UI افشا نمی‌شود.
  - [ ] قطع API داشبورد را نمی‌خواباند و وضعیت «نامشخص» فارسی نشان می‌دهد.
  - [ ] اعداد حجم اشتراک با هدر فروشنده یکی است و `upload=0` گمراه‌کننده نمایش داده نمی‌شود.
  - [ ] لاگ پیش‌فرض دامنه/مقصد کاربر را نگه نمی‌دارد.

### تسک ۹ — ماتریس سازگاری و تست طلایی

- هدف: جدول زندهٔ «این نود روی کدام هسته کار می‌کند» در پنل و CI.
- خروجی: fixture مشترک برای هر پروتکل×ترنسپورت×امنیت + گزارش سازگاری.
- معیار پذیرش:
  - [ ] هر ردیف §۲ حداقل یک fixture و نتیجهٔ مشخص (کار می‌کند/فقط Xray/فقط sing-box/پشتیبانی نمی‌شود) دارد.
  - [ ] ارتقای نسخهٔ هسته بدون پاس‌شدن ماتریس merge نمی‌شود.
  - [ ] پیام فارسی هر وضعیت ناسازگار برای کاربر غیرفنی قابل فهم است.

### تسک ۱۰ — بودجهٔ منابع روی سخت‌افزار هدف

- هدف: اندازه‌گیری RAM/فلش/CPU هر هسته و هر حالت شفاف‌سازی روی QEMU و سپس D5H/X28 واقعی (در فاز سخت‌افزار جدا).
- خروجی: گزارش عددی + پروفایل نصب (کامل/سبک/تک‌هسته) بر اساس بودجه.
- معیار پذیرش:
  - [ ] مصرف idle و زیر بار با rule-set ایران و ۵۰ نود اشتراک عدد دارد، نه ادعا.
  - [ ] سقف مجاز مصرف و رفتار هنگام فشار حافظه (OOM) تعریف و تست شده است.
  - [ ] اگر دو هسته در بودجه جا نشد، پروفایل تک‌هسته به‌صورت خودکار پیشنهاد می‌شود.

## ۱۲. جمع‌بندی تصمیم

- **[نتیجه‌گیری]** ‏sing-box هستهٔ اصلی روتر HomeNet باشد: شفاف‌سازی، ‏rule-set ‏`.srs`، ‏Hysteria2/TUIC، ‏WireGuard endpoint و Clash API برای پنل فارسی.
- **[نتیجه‌گیری]** ‏Xray نقش sidecar سازگاری را داشته باشد: XHTTP، ‏VLESS Encryption، ‏mKCP و خروجی‌های خاص پنل‌های Xray؛ نه مالک LAN و نه مسیر پیش‌فرض.
- **[نتیجه‌گیری]** سرمایهٔ اصلی HomeNet مدل داخلی + پارسر اشتراک + rendererهای تست‌شده + UX فارسی است؛ هسته‌ها قابل تعویض‌اند و نباید مدل محصول به JSON هیچ‌کدام قفل شود.
- **[نتیجه‌گیری]** تا وقتی بودجهٔ منابع و ماژول‌های کرنل D5H/X28 قطعی نشده، هر ادعای عملکردی یا انتخاب نهایی TUN/TPROXY موقت است.

## ۱۳. منابع اصلی

- مستند TUN ‏sing-box: https://sing-box.sagernet.org/configuration/inbound/tun/
- مستند rule-set ‏sing-box: https://sing-box.sagernet.org/configuration/rule-set/
- ‏experimental/Clash/V2Ray API: https://github.com/metacubex/sing-box/blob/HEAD/docs/configuration/experimental/index.md
- مقایسهٔ ترنسپورت VLESS: https://tunnelhq.com/blog/vless-transports-compared/
- ‏XHTTP: https://nordic-vpn.com/en/blog/what-is-xhttp/
- ‏REALITY: https://nordic-vpn.com/en/blog/what-is-reality/
- ماتریس پروتکل پنل: https://ipmartnetwork.github.io/VortexUI/13-protocols-config/
- ‏HomeProxy/OpenWrt: https://deepwiki.com/kenzok8/small/7-luci-app-homeproxy
- ‏Momo/OpenWrt: https://hysenlabs.com/projects/nikkinikki-org-openwrt-momo
- قوانین ایران sing-box: https://github.com/chocolate4u/iran-sing-box-rules/blob/HEAD/README.md
- قوانین ایران v2ray/xray: https://raw.githubusercontent.com/cnpouyesh/Iran-v2ray-rules/main/README.md
- ‏subconverter: https://hub.docker.com/r/tindy2013/subconverter
- ‏sing-box-subscribe: https://raw.githubusercontent.com/Toperlock/sing-box-subscribe/refs/heads/main/instructions/README.md
- ‏SubConverter-Extended: https://github.com/Aethersailor/SubConverter-Extended
- معماری 3x-ui: https://git.envs.net/fq/3x-ui/src/commit/246d9207a5ca62127a40eb571d3eceaa38f1c4f8/docs/architecture.md
- اشتراک 3x-ui: http://git.vasthecat.com/roentgen.git/tree/docs/research/3x-ui-subscriptions.md?h=main&id=da2e0eef42d5d611b0125de17e467dbddf3d8d71
- ‏Marzban node: https://tunnelhq.com/blog/marzban-node-monitoring/
- اشتراک Hiddify: https://hiddify.com/manager/domain-worker-cdn-and-tunneling/Subscription-link-formats-on-HiddifyManager/
- مقایسهٔ پنل‌ها: https://digitaldtech.com/blog/3x-ui-vs-marzban-vs-hiddify-vs-remnawave/
- قالب‌های اشتراک و هدرها: https://digitaldtech.com/blog/vpn-subscription-url-formats/
- هدرهای اشتراک: https://github.com/Leadaxe/LxBox/blob/HEAD/docs/PROTOCOLS.md
- ‏Nekoray/Throne و v2rayNG: https://faun.dev/toolbox/throne-vs-v2rayng/
- ‏Xray gRPC API: https://v2rayadmin.com/en/blog/articles/xray-api-dynamic-routing-management-2026.html
