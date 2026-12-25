# پنل‌های پروکسی OpenWrt — بررسی جامع برای HomeNet OS

> تاریخ بررسی: ۲۰۲۶-۱۲-۲۵ (Asia/Tehran) — فقط پژوهش؛ هیچ تغییر GitHub یا تست سخت‌افزاری انجام نشده است.
> دامنه: PassWall، PassWall2، SSR Plus (ShadowsocksR Plus+)، HomeProxy، OpenClash، Nikki، Momo، daed/dae، sing-box UI، V2RayA و Bypass.

## روش و سطح اطمینان

- **تأییدشده (Verified):** در README/Makefile/مستند رسمی پروژه یا صفحهٔ خود مخزن دیده شد.
- **ادعا (Claim):** فقط در منبع ثانویه (DeepWiki، وبلاگ، گردآورنده‌ها) یا نتیجهٔ جست‌وجو آمده و روی روتر/نسخهٔ مشخص آزمایش نشده است.
- **نامشخص (؟):** در منابع بررسی‌شده سند کافی پیدا نشد؛ نباید در طراحی HomeNet OS فرض گرفته شود.
- نکتهٔ بنیادی: بیشتر این‌ها «پنل/لایهٔ یکپارچه‌سازی LuCI» هستند، نه موتور پروکسی. پروتکل واقعی را هستهٔ زیرین (Xray، sing-box، mihomo، dae یا باینری‌های تخصصی) تعیین می‌کند؛ پس پشتیبانی از Reality/XHTTP/Hysteria2/TUIC تابع **نسخهٔ هستهٔ نصب‌شده و این‌که UI آن فیلد را expose می‌کند یا نه** است، نه فقط نام پنل.

## خلاصهٔ اجرایی

1. **سه خانوادهٔ اصلی:** (الف) چند‌هسته‌ایِ گره‌محور: PassWall/PassWall2/SSR Plus/Bypass؛ (ب) تک‌هسته‌ایِ پروفایل‌محور: OpenClash/Nikki (mihomo) و HomeProxy/Momo (sing-box)؛ (ج) خارج از LuCI یا کرنلی: V2RayA (سرویس وب مستقل، هستهٔ فورک Xray) و dae/daed (eBPF).
2. **XHTTP** نقطهٔ تمایز واقعی است: در Xray و mihomo جدید پشتیبانی می‌شود؛ در sing-box بالادستی (upstream) به‌صورت بومی نیست و در فورک‌های extended/hiddify دیده می‌شود (ادعا)؛ در فهرست رسمی ترنسپورت‌های dae هم XHTTP نیامده است. بنابراین پنل sing-box-only برای نود XHTTP به‌تنهایی کافی نیست.
3. **TUIC/Hysteria2** در sing-box و mihomo بومی‌اند؛ در Xray جدید Hysteria2 آمده ولی TUIC نه؛ PassWall/PassWall2 این خلأ را با sing-box/باینری جدا پر می‌کنند.
4. **سابسکریپشن دو مدل دارد:** گره‌محور (PassWall/SSR Plus/V2RayA/daed: لینک‌ها parse و به UCI/DB تبدیل می‌شوند) در برابر پروفایل‌محور (OpenClash/Nikki/Momo: کل YAML/JSON هسته دانلود و mixin می‌شود). مدل دوم ساده‌تر و وفادارتر به کانفیگ ارائه‌دهنده است، ولی نرمال‌سازی، فیلتر و سیاست چند WAN روی آن سخت‌تر است.
5. **Transparent proxy:** مسیر مدرن = firewall4/nftables + TPROXY یا TUN؛ مسیر قدیمی = iptables/ipset + REDIRECT/TPROXY. dae تنها گزینهٔ eBPF است و به BTF کرنل نیاز دارد؛ روی سخت‌افزارهای ضعیف/کرنل قدیمی (مثل هدف‌های اولیهٔ HomeNet OS) ریسک ناسازگاری بالاست.
6. **نگهداری (تا دسامبر ۲۰۲۶ طبق نتایج جست‌وجو):** PassWall/PassWall2، OpenClash، Nikki، SSR Plus فعال‌اند؛ Momo و HomeProxy فعال ولی کم‌سرعت‌تر؛ **daed در ۲۴ سپتامبر ۲۰۲۶ آرشیو شده** (تأییدشده در صفحهٔ releases) در حالی که خود dae ادامه دارد؛ Bypass کلاسیک عملاً legacy/پراکنده در فورک‌هاست؛ «sing-box UI» یک محصول واحد نیست.

## ماتریس ۱ — هسته و پروتکل‌ها

راهنما: ✅ پشتیبانی مستند/بومی · ◐ وابسته به هسته/نسخه/UI یا باینری جدا · ❌ نیست · ؟ نامشخص

| پنل | موتور هسته | VLESS+Reality | XHTTP | Hysteria2 | TUIC | Trojan | سایر مهم |
|---|---|---|---|---|---|---|---|
| PassWall | Xray + sing-box + SS/SSR/Hysteria/Naive جداگانه | ✅ (Xray/sing-box) | ◐ از مسیر Xray؛ expose شدن در UI وابسته به نسخه | ✅ sing-box/باینری | ✅ sing-box | ✅ | VMess، SS/SSR، WireGuard، SOCKS/HTTP، shunt/balancing/urltest |
| PassWall2 | Xray + sing-box + SS-Rust/SSR + HAProxy | ✅ | ◐ از مسیر Xray | ✅ هر دو هسته طبق README | ✅ sing-box | ✅ | AnyTLS (sing-box)، SSH، WireGuard، HAProxy |
| SSR Plus | Xray + mihomo(Clash) + SS/SSR/Trojan/Naive/TUIC/Hysteria/ShadowTLS/AnyTLS (طبق Makefile) | ◐ Xray/mihomo | ◐ Xray/mihomo جدید | ◐ | ✅ | ✅ | ChinaDNS-NG/MosDNS/DNS2TCP، fake-ip در شاخه‌های جدید (ادعا) |
| HomeProxy | فقط sing-box | ✅ sing-box | ❌ upstream / ◐ فورک extended | ✅ | ✅ | ✅ | WireGuard endpoint، حالت سرور هم دارد |
| OpenClash | فقط mihomo (Meta) + Smart core | ✅ mihomo | ✅ mihomo جدید (ادعا/وابسته به نسخهٔ هستهٔ دانلودی) | ✅ | ✅ | ✅ | SS/SSR، Snell، WireGuard، داشبوردهای metacubexd/zashboard/Yacd |
| Nikki | فقط mihomo (meta/alpha) | ✅ | ✅/◐ مثل OpenClash | ✅ | ✅ | ✅ | پروفایل YAML + mixin |
| Momo | فقط sing-box ≥1.12 (ادعا) | ✅ | ❌ upstream | ✅ | ✅ | ✅ | پروفایل JSON sing-box + mixin |
| dae / daed | dae (eBPF + outbound library خودش) | ✅ طبق مستند رسمی (TCP/WS/gRPC/HTTPUpgrade/Meek + Reality) | ❌ در فهرست رسمی نیست | ✅ | ✅ v5 | ✅ | SS/SSR، Juicity، AnyTLS، زنجیرهٔ پروکسی |
| sing-box UI | sing-box؛ UI فقط داشبورد/ویرایشگر است | ✅ اگر کانفیگ داشته باشد | ❌ upstream | ✅ | ✅ | ✅ | Clash API + external UI (zashboard/metacubexd/Yacd) |
| V2RayA | هستهٔ اختصاصی فورک Xray (`v2raya_core`) | ◐/✅ میراث Xray؛ در README صریح نیامده | ◐ میراث Xray | ✅ طبق README | ✅ طبق README | ✅ | Juicity، AnyTLS، WireGuard؛ SSR ❌ صریحاً |
| Bypass (کلاسیک) | Xray + SS/SSR libev + Trojan-Plus + Naive + Hysteria(v1) + Kcptun (طبق Makefile) | ◐ فقط اگر Xray/UI نسخهٔ جدید باشد؛ سند مستقیم پیدا نشد | ؟ | ❌/؟ (Hysteria v1 در Makefile) | ❌ | ✅ | ChinaDNS-NG، SmartDNS، DoH، failover با نود واسط (ادعا) |

## ماتریس ۲ — سابسکریپشن، مسیریابی، transparent، نگهداری

| پنل | سابسکریپشن | Split routing / Geo | Transparent proxy | وضعیت نگهداری | مخزن |
|---|---|---|---|---|---|
| PassWall | گره‌محور: `subscribe.lua` + تبدیل Clash (`clash_subconverter.lua`)؛ فیلتر/به‌روزرسانی خودکار (ثانویه) | shunt rule، ACL به‌ازای دستگاه، geoip/geosite (v2ray dat)، DNS shunt (chinadns-ng/smartdns/dnsmasq)، FakeDNS | iptables و nftables؛ REDIRECT/TPROXY (ثانویه) | فعال؛ سازمان در دسامبر ۲۰۲۶ به‌روز شده (نتیجهٔ جست‌وجو) | Openwrt-Passwall/openwrt-passwall |
| PassWall2 | گره‌محور: import از URL سابسکریپشن (README)؛ تست تأخیر، failover، QR | domain/geo routing، load balancing، per-device، whitelist/blacklist، زمان‌بندی (README) | شفاف شبکه‌ای؛ جزئیات TPROXY/nft در README نیامده (؟/ثانویه: iptables/nft) | فعال؛ release در ۲۰۲۶-۱۲-۲۳، فارسی هم دارد (تأییدشده) | Openwrt-Passwall/openwrt-passwall2 |
| SSR Plus | گره‌محور + مدیریت نود (ادعا) | GFWList/قوانین سفارشی، load balancing، DNS چندراهبردی (ثانویه) | انتخاب iptables یا nftables در Makefile؛ TPROXY | فعال؛ Makefile نسخهٔ ۱۹۸ و release ‏v196.6 دیده شد | fw876/helloworld |
| HomeProxy | گره‌محور از share-link (`update_subscriptions.uc`)؛ کندی صفحه با نود زیاد در TODO خود پروژه | حالت‌های bypass/proxy چین، gfwlist، global، custom؛ rule-set ‏.srs ‏geoip/geosite؛ DNS rule | firewall4/nft + `kmod-nft-tproxy`؛ TUN در infra (ثانویه) | فعال ولی بدون release تگ‌دار؛ به‌روزرسانی نوامبر ۲۰۲۶ (نتیجهٔ جست‌وجو)؛ ناسازگاری با sing-box قدیمی گزارش شده | immortalwrt/homeproxy |
| OpenClash | پروفایل‌محور: چند سابسکریپشن، تبدیل آنلاین با Subconverter، هدر سفارشی، چند پروفایل (ثانویه) | rules ‏Clash/mihomo: DOMAIN/GEOIP/GEOSITE/RULE-SET/rule-providers، proxy-groups، fake-ip/redir-host | REDIRECT/TPROXY + TUN؛ iptables و nftables | بسیار فعال؛ v0.48.002 در اکتبر ۲۰۲۶ و commit دسامبر ۲۰۲۶ | vernesong/OpenClash |
| Nikki | پروفایل‌محور: دانلود/به‌روزرسانی پروفایل mihomo + mixin + ویرایشگر (README) | هرچه در YAML mihomo باشد (rules/groups/providers)؛ ACL در سطح پنل | Redirect/TPROXY/TUN، IPv4/IPv6، nftables تولیدی (README)؛ نیاز OpenWrt ≥24.10 و firewall4 | فعال؛ به‌روزرسانی ۲۰۲۶-۱۲-۲۵ (نتیجهٔ جست‌وجو)، ۹۲ release | nikkinikki-org/OpenWrt-nikki |
| Momo | پروفایل‌محور: پروفایل sing-box + mixin/ویرایشگر (ثانویه) | هرچه در JSON sing-box باشد (route rules/rule-sets)؛ ACL | Redirect/TPROXY/TUN، IPv4/IPv6، firewall4؛ OpenWrt ≥24.10 | فعال کم‌سرعت؛ v1.2.2 اکتبر ۲۰۲۶، به‌روزرسانی دسامبر ۲۰۲۶ | nikkinikki-org/OpenWrt-momo |
| dae/daed | dae: بخش `subscription` در کانفیگ؛ daed: import/update گرافیکی و کشیدن نود به گروه | RoutingA/DSL خود dae: ‏`domain(geosite:)`، ‏`dip(geoip:)`، ‏pname، گروه با policy ‏(min_moving_avg/fixed) | **eBPF (TC/XDP)**؛ نه TUN نه TPROXY؛ نیاز BTF (`/sys/kernel/btf/vmlinux`) و کرنل جدید | dae فعال (نوامبر ۲۰۲۶)؛ **daed آرشیو ۲۰۲۶-۰۹-۲۴**؛ فید رسمی OpenWrt برای dae/honk در حال شکل‌گیری (ادعا) | daeuniverse/dae ، daeuniverse/daed |
| sing-box UI | هسته سابسکریپشن ندارد؛ UIهای کوچک OpenWrt (مثل openwrt-singbox) اضافه می‌کنند (ادعا) | route/rule-set خود sing-box؛ داشبورد فقط انتخاب outbound/مشاهده | وابسته به inbound کانفیگ: TUN/TPROXY/Redirect | پراکنده و کوچک؛ محصول رسمی واحدی برای OpenWrt نیست | SagerNet/sing-box + پروژه‌های UI جدا |
| V2RayA | گره‌محور: سابسکریپشن + share-link + QR؛ به‌روزرسانی دوره‌ای (README) | RoutingA + geoip/geosite.dat؛ قالب آمادهٔ ایران/روسیه/GFWList (ثانویه)؛ گروه کمترین تأخیر | Linux: ‏redirect/tproxy (iptables/nftables) و tun (README) | فعال (۱۹۰ release)؛ ولی بستهٔ OpenWrt عقب است: فیدها 2.2.7.x با xray جدا، نصب دستی باینری لازم (README) | v2rayA/v2rayA |
| Bypass | ؟ سند مستقیم پیدا نشد؛ احتمالاً مدل قدیمی SSR-Plus‌مانند (ادعا) | ChinaDNS-NG + SmartDNS، فیلتر IPv6 برای سایت‌های پروکسی، MaxMind (ثانویه) | iptables + ipset + `iptables-mod-tproxy` (Makefile) | legacy؛ فورک‌های پراکنده، بدون release در فورک بررسی‌شده؛ پروژهٔ هم‌نام جدید و نامرتبط هم وجود دارد | kiddin9/garypang13 (اصل)؛ فورک‌ها |

## بررسی تک‌تک پنل‌ها

### ۱) PassWall
- **هسته:** چند‌هسته‌ای؛ آداپتورهای `util_xray.lua`، `util_sing-box.lua`، `util_shadowsocks.lua`، `util_hysteria2.lua` و باینری‌های جدا (ثانویه/DeepWiki و GitDiagram).
- **پروتکل:** VMess/VLESS/Trojan/SS روی Xray و sing-box؛ SSR فقط ssr-libev؛ Hysteria2 روی sing-box/باینری؛ TUIC از sing-box. Reality از هر دو هسته؛ XHTTP فقط از مسیر Xray و مشروط به expose شدن در UI.
- **سابسکریپشن:** گره‌محور با `subscribe.lua` و مسیر تبدیل Clash؛ نودها در UCI ذخیره می‌شوند.
- **مسیریابی:** قوی‌ترین مدل «shunt + ACL» در این فهرست: نودهای normal/balancing/urltest/shunt/interface/SOCKS، قانون direct/proxy/block، geo و DNS shunt چندگانه.
- **Transparent:** هر دو بک‌اند iptables و nftables (`iptables.sh`/`nftables.sh`).
- **نگهداری:** فعال و بزرگ‌ترین جامعه (حدود ۱۰k ستاره طبق نتیجهٔ جست‌وجو). ریسک: پیچیدگی و وابستگی به فید بسته‌های خودش.

### ۲) PassWall2
- **هسته:** طبق README رسمی: Xray، Sing-Box، Shadowsocks-Rust، ShadowsocksR و HAProxy به‌صورت پکیج اختیاری.
- **پروتکل:** README صریحاً برای Xray ‏Hysteria2 و برای Sing-Box ‏TUIC/Hysteria/Hysteria2/AnyTLS را نام می‌برد؛ VLESS/Trojan در هر دو. حداقل ۲۵۶MB RAM و OpenWrt ≥21.02.
- **سابسکریپشن/مسیریابی:** import از URL، تست نود، failover، load balancing، قانون دامنه/geo، کنترل per-device و زمان‌بندی (همه ادعای README؛ روی سخت‌افزار تست نشده).
- **تفاوت با PassWall:** سبک‌تر/ساده‌تر («simple powerful») و تمرکز بیشتر روی shunt؛ PassWall امکانات سرور و DNS متنوع‌تری دارد (ادعا). ترجمهٔ فارسی رسمی دارد — برای کاربر ایرانی مزیت واقعی است.
- **نگهداری:** فعال؛ release دسامبر ۲۰۲۶ و فید apk/opkg.

### ۳) SSR Plus (ShadowsocksR Plus+)
- **هسته:** از Makefile شاخهٔ dev تأیید شد: عنوان LuCI شامل SS/SSR/V2Ray/Trojan/NaiveProxy/Tuic/ShadowTLS/Hysteria/AnyTLS/Socks5/Clash و گزینه‌های Xray و Mihomo و ChinaDNS-NG/MosDNS/DNS2TCP.
- **پروتکل:** Reality/XHTTP فقط از مسیر Xray یا mihomo؛ TUIC/Hysteria از باینری/mihomo. این‌که UI همهٔ فیلدهای جدید (مثلاً xhttp extra) را نگه می‌دارد نامشخص است.
- **سابسکریپشن/مسیریابی:** مدل کلاسیک گره‌محور، GFWList و قانون سفارشی، load balancing (ثانویه).
- **Transparent:** انتخاب صریح iptables یا nftables در زمان build (Makefile) — یعنی باینری نهایی به فریمور وابسته است.
- **نگهداری:** فعال (نسخه‌های ۱۹۶ تا ۱۹۸ در نتایج)؛ ولی میراث iptables/ipset و پیچیدگی build بالاست.

### ۴) HomeProxy
- **هسته:** فقط sing-box؛ LuCI/UCI را با اسکریپت ucode به JSON sing-box تبدیل می‌کند (`generate_client.uc`) و حالت سرور هم دارد. وابستگی‌ها: sing-box، firewall4، `kmod-nft-tproxy` (ثانویه).
- **پروتکل:** دقیقاً سقف sing-box: Reality/TUIC/Hysteria2/Trojan ✅، XHTTP ❌ در upstream. فورک Re:HomeProxy با hiddify-core/sing-box-extended ‏XHTTP و سابسکریپشن چندفرمتی ادعا می‌کند — پروژهٔ جدا است و نباید با اصل یکی گرفته شود.
- **سابسکریپشن:** share-link محور؛ TODO خود پروژه کندی صفحهٔ سابسکریپشن با نود زیاد را ثبت کرده است.
- **مسیریابی:** حالت‌های آمادهٔ چین‌محور (bypass/proxy mainland China، gfwlist) + custom با rule-set ‏.srs؛ برای ایران باید custom ساخته شود.
- **نگهداری:** زیر چتر ImmortalWrt، بدون release تگ‌دار؛ حساس به ناهماهنگی نسخهٔ sing-box (issue گزارش‌شده روی 23.05).

### ۵) OpenClash
- **هسته:** فقط mihomo (Clash Meta) + گزینهٔ Smart core؛ هسته بعد از نصب دانلود/به‌روز می‌شود، پس نسخهٔ پروتکل‌ها شناور است.
- **پروتکل:** سقف mihomo: VLESS+Reality، XHTTP (نسخهٔ جدید)، Hysteria2، TUIC، Trojan، SS/SSR، Snell، WireGuard.
- **سابسکریپشن:** بالغ‌ترین مدل پروفایل‌محور: چند سابسکریپشن، Subconverter، پروفایل‌های قابل‌تعویض، ویرایش YAML آنلاین، بکاپ (ثانویه).
- **مسیریابی:** rules و proxy-groups و rule-providers ‏mihomo؛ داشبوردهای metacubexd (پیش‌فرض)، zashboard، Yacd-meta، Razord-meta.
- **Transparent:** redir-host/fake-ip/mixed/TUN؛ iptables و nftables هر دو.
- **نگهداری:** بسیار فعال و پرکاربر؛ ریسک: سنگینی (Ruby/YAML)، دانلود هسته در اولین اجرا و وابستگی به کیفیت YAML ارائه‌دهنده.

### ۶) Nikki
- **هسته:** فقط mihomo (بسته‌های mihomo-meta و mihomo-alpha در مخزن).
- **مدل:** «پروفایل را بگیر، mixin کن، mihomo را اجرا کن، ip rule و nftables تولید کن» (README) — یعنی عمداً لایهٔ نازک روی mihomo است، نه بازنویسی کانفیگ.
- **پروتکل/مسیریابی:** سقف mihomo و YAML کاربر؛ ACL، ویرایشگر پروفایل و restart زمان‌بندی‌شده در پنل.
- **Transparent:** Redirect/TPROXY/TUN روی IPv4/IPv6 با firewall4؛ پیش‌نیاز OpenWrt ≥24.10 و کرنل ≥5.13.
- **نگهداری:** فعال و تمیز؛ برای HomeNet OS بهترین نمونهٔ «لایهٔ نازک و قابل‌ممیزی» روی یک هسته است.

### ۷) Momo
- **هسته:** فقط sing-box (هم‌خانوادهٔ Nikki از همان سازمان)؛ پیش‌نیاز مشابه: OpenWrt ≥24.10، کرنل ≥5.13، firewall4.
- **مدل:** پروفایل JSON sing-box + mixin/ویرایشگر + ACL + restart زمان‌بندی‌شده (ثانویه).
- **پروتکل:** سقف sing-box؛ XHTTP ندارد.
- **Transparent:** Redirect/TPROXY/TUN روی IPv4/IPv6.
- **نگهداری:** فعال ولی کوچک‌تر از Nikki (v1.2.2 در اکتبر ۲۰۲۶). درس طراحی: جدا کردن «پنل mihomo» و «پنل sing-box» به‌جای یک پنل چند‌هسته‌ای، نگهداری را ساده می‌کند.

### ۸) daed / dae
- **هسته:** dae موتور eBPF است؛ ترافیک direct در کرنل جدا می‌شود و وارد userspace نمی‌شود. daed داشبورد وب (React + dae-wing) روی همان هسته بود.
- **پروتکل (مستند رسمی dae):** VMess/VLESS با TCP/WS/TLS شامل Reality/gRPC/Meek/HTTPUpgrade — **XHTTP در فهرست نیست**؛ SS/SSR، Trojan، TUIC v5، Juicity، Hysteria2، AnyTLS، SOCKS، HTTP(S) و زنجیرهٔ پروکسی.
- **سابسکریپشن:** در DSL خود dae بخش `subscription` و گروه با filter روی subtag و policy انتخاب؛ daed import/update گرافیکی داشت.
- **مسیریابی:** DSL ‏RoutingA‌مانند با `domain(geosite:)`، `dip(geoip:)`، نام پروسه و fallback؛ DNS routing جدا.
- **Transparent:** eBPF/TC؛ نیازمند BTF و کرنل جدید — روی کرنل 4.19 هدف‌های فعلی HomeNet OS عملاً منتفی است.
- **نگهداری:** dae ادامه دارد، ولی **daed در ۲۰۲۶-۰۹-۲۴ آرشیو و read-only شد** و مستند رسمی می‌گوید «استفاده نکنید»؛ جانشین‌های جامعه (openwrt-daede، honk) ادعای ثانویه‌اند و نباید مبنای محصول باشند.

### ۹) sing-box UI
- **واقعیت:** «sing-box UI» یک پنل واحد نیست. سه چیز متفاوت با این نام قاطی می‌شود: (الف) Clash API خود sing-box + داشبورد خارجی (zashboard/metacubexd/Yacd) از مسیر `external_ui`؛ (ب) پنل‌های LuCI تک‌هسته‌ای مثل HomeProxy/Momo؛ (ج) پروژه‌های کوچک مستقل مثل `aminmokhtari94/openwrt-singbox` (دیمن Go + LuCI، سابسکریپشن و TProxy و per-device override ادعا می‌کند) و `lauyv/luci-app-sing-box` (ویرایشگر JSON + داشبورد zashboard).
- **پروتکل/مسیریابی:** هرچه در JSON sing-box باشد؛ داشبورد فقط انتخاب outbound، مشاهدهٔ اتصال/ترافیک و لاگ است و سابسکریپشن/قانون تولید نمی‌کند.
- **درس برای HomeNet OS:** Clash API یک رابط کنترل آماده و استاندارد بالفعل است؛ می‌توان داشبورد را از آن تغذیه کرد، ولی نباید آن را «مدیریت سابسکریپشن» حساب کرد. روی `0.0.0.0` بدون secret خطرناک است (مستند sing-box).

### ۱۰) V2RayA
- **هسته:** سرویس وب مستقل (نه LuCI) با هستهٔ اختصاصی فورک Xray؛ نسخهٔ سرویس و هسته باید یکی باشد.
- **پروتکل (README):** VMess، VLESS، SS، Trojan، Hysteria2، TUIC، Juicity، AnyTLS، WireGuard، SOCKS5، HTTP(S)؛ **SSR صریحاً پشتیبانی نمی‌شود**. Reality/XHTTP از میراث Xray محتمل ولی در README صریح نیست (◐).
- **سابسکریپشن:** import سابسکریپشن و share-link و QR، گروه با انتخاب کمترین تأخیر یا pin، به‌روزرسانی دوره‌ای.
- **مسیریابی:** RoutingA با ویرایشگر فهرستی/متنی و قالب آماده؛ دادهٔ geoip/geosite.dat.
- **Transparent:** Linux ‏redirect/tproxy با iptables یا nftables و tun.
- **نگهداری/ریسک OpenWrt:** پروژه فعال است ولی README خودش می‌گوید فید OpenWrt هنوز 2.2.7.x با xray جدا دارد و برای نسخهٔ جدید نصب دستی باینری لازم است — یعنی روی روتر تجربهٔ درجه‌دو نیست.

### ۱۱) Bypass
- **هسته (Makefile کلاسیک):** SS/SSR libev، Xray، Trojan-Plus، NaiveProxy، Kcptun، Hysteria (v1)، redsocks2/microsocks؛ عنوان: «SS/SSR/Xray/Trojan/NaiveProxy/Socks5/Tun».
- **پروتکل:** Trojan ✅؛ Reality/XHTTP فقط در حد توان Xray همراه و UI قدیمی (نامشخص)؛ Hysteria2/TUIC در Makefile دیده نشد.
- **مسیریابی/DNS:** ChinaDNS-NG + SmartDNS + DoH و مسدودسازی IPv6 برای دامنه‌های پروکسی (README فورک).
- **Transparent:** iptables/ipset/`iptables-mod-tproxy` و dnsmasq-full — نسل قدیمی.
- **نگهداری:** اصل پروژه (kiddin9/garypang13) در فورک‌های پراکنده زنده است؛ فورک بررسی‌شده release ندارد. یک پروژهٔ هم‌نام جدید و نامرتبط (BypassCore + naiveproxy، فقط nftables) هم هست که نباید با Bypass کلاسیک اشتباه شود.
- **نتیجه:** برای HomeNet OS فقط ارزش تاریخی/درس DNS دارد، نه مبنای پیاده‌سازی.

## ارتباط با HomeNet OS و تمایز

HomeNet OS طبق حافظهٔ پروژه، سیستم مدیریت شبکه/گیت‌وی چند-WAN مستقل از سخت‌افزار با داشبورد فارسی/انگلیسی است (failover/load-balancing/bonding، QoS/quota، سیاست VPN، فایروال/DNS، پایش سلولی) و هنوز در مرحلهٔ آزمایشگاهی است. هیچ‌یک از پنل‌های بالا این‌ها را ندارند؛ همه فرض می‌کنند «یک WAN سالم وجود دارد و مسئله فقط انتخاب نود پروکسی است».

**تمایز قابل‌دفاع HomeNet OS:**
1. **سیاست یکپارچهٔ WAN × پروکسی × دستگاه:** مثلاً «تلویزیون روی WAN سلولی + نود Hysteria2، لپ‌تاپ کاری روی WAN ثابت + Reality، دامنه‌های `.ir`/geoip-ir همیشه direct روی ارزان‌ترین WAN» — هیچ پنلی محور WAN ندارد.
2. **قابلیت‌سنجی سخت‌افزار (capability detection):** انتخاب خودکار TPROXY/TUN/REDIRECT و هسته بر اساس کرنل، RAM، BTF و firewall4/iptables؛ پنل‌ها یا پیش‌نیاز سخت می‌گذارند (Nikki/Momo: ‏24.10+) یا روی سخت‌افزار ضعیف بی‌صدا می‌شکنند.
3. **مدل دادهٔ نرمال‌شدهٔ سابسکریپشن:** parse یک‌باره به مدل داخلی (با حفظ فیلد ناشناخته) و تولید کانفیگ برای چند هسته؛ به‌جای قفل شدن در YAML ‏mihomo یا JSON ‏sing-box یا UCI ‏PassWall.
4. **ایران‌محوری واقعی:** geoip/geosite ایران، قالب RoutingA‌مانند فارسی، DNS ضد نشت و تست نشت، و داشبورد فارسی/انگلیسی درجه‌یک (فقط PassWall2 فارسی دارد).
5. **ایمنی عملیاتی:** اعمال اتمیک با rollback، اعتبارسنجی کانفیگ هسته قبل از reload (`sing-box check` / معادل Xray/mihomo)، kill-switch per-device و گزارش «چرا این ترافیک این مسیر را رفت» — چیزی که هیچ پنلی شفاف ارائه نمی‌کند.
6. **عدم وابستگی به یک هسته:** XHTTP امروز Xray/mihomo می‌خواهد و TUIC ‏sing-box/mihomo؛ معماری چند‌هسته‌ایِ PassWall درست است ولی باید با مدل نرمال و تست قرارداد (contract test) مهار شود، نه با Lua پراکنده.

**آنچه نباید کپی شود:** دانلود هسته/اسکریپت نصب از اینترنت بدون امضا، `apk add --allow-untrusted`، داشبورد بدون احراز هویت روی LAN، و فرض «چین direct، بقیه proxy» به‌عنوان پیش‌فرض جهانی.

## تسک‌های کدنویسی پیشنهادی (با معیار پذیرش)

> ترتیب = اولویت. همه بدون سخت‌افزار واقعی و با تست واحد/QEMU/ماک nft قابل انجام‌اند.

1. **مدل نرمال نود و سابسکریپشن** — parser برای share-linkهای vless/vmess/trojan/ss/hysteria2/tuic و سابسکریپشن base64 و Clash YAML و sing-box JSON به یک مدل داخلی با `raw_extra` برای فیلد ناشناخته.
   - پذیرش: تست روی نمونه‌های هر پروتکل شامل Reality (pbk/sid/spx/fp)، XHTTP (mode/path/host/extra)، Hysteria2 (obfs/port-hopping)؛ هیچ فیلدی بی‌صدا حذف نمی‌شود؛ ورودی خراب خطای نام‌دار می‌دهد.
2. **تولیدکنندهٔ کانفیگ سه هسته** — از مدل نرمال به Xray JSON، sing-box JSON و mihomo YAML با ماتریس قابلیت (capability matrix) صریح.
   - پذیرش: نود XHTTP به sing-box upstream داده نمی‌شود و خطای «هستهٔ نامناسب» برمی‌گردد؛ TUIC به Xray داده نمی‌شود؛ خروجی هر سه با validator خود هسته (در CI/QEMU) پاس می‌شود.
3. **موتور سیاست مسیریابی** — قانون‌های domain/geosite/geoip/IP-CIDR/دستگاه/WAN با اولویت و توضیح‌پذیری (explain).
   - پذیرش: سناریوی «ir direct، بقیه proxy، دستگاه X همیشه WAN2» تست واحد دارد و explain مسیر هر قانون را نشان می‌دهد؛ تعارض قانون‌ها هشدار می‌دهد.
4. **لایهٔ transparent با قابلیت‌سنجی** — انتخاب TPROXY (nft) / TUN / REDIRECT بر اساس کرنل و ماژول‌ها؛ تولید nftables به‌صورت تراکنشی با rollback.
   - پذیرش: در QEMU هر سه حالت بالا می‌آیند؛ قطع هسته وسط اعمال، شبکه را به حالت قبل برمی‌گرداند؛ IPv6 یا کامل پوشش داده می‌شود یا صریحاً مسدود و گزارش می‌شود.
5. **مدیریت سابسکریپشن امن** — به‌روزرسانی دوره‌ای با ETag، سقف اندازه، timeout، حفظ نسخهٔ قبلی در صورت خرابی و نمایش diff نودها.
   - پذیرش: سابسکریپشن خراب/خالی هرگز کانفیگ سالم قبلی را پاک نمی‌کند؛ URL و توکن در لاگ/UI ماسک می‌شوند.
6. **سلامت نود و failover** — سنجش تأخیر/اتصال واقعی (نه فقط TCP ping) برای TCP و QUIC، گروه urltest/fallback با hysteresis.
   - پذیرش: نود مرده ظرف آستانهٔ تعریف‌شده کنار می‌رود و با برگشت، بدون flapping برمی‌گردد؛ تست با سرور ماک.
7. **DNS یکپارچه** — fake-ip یا redir-host به‌صورت انتخاب آگاهانه، DoH/DoT، جلوگیری از نشت و دور زدن DNS مرورگر تا حد ممکن.
   - پذیرش: تست نشت در QEMU؛ دامنهٔ direct با DNS داخلی و دامنهٔ proxy با DNS تونلی حل می‌شود؛ رفتار در قطع پروکسی مشخص و مستند است.
8. **کنترل API و داشبورد** — API داخلی با احراز هویت و secret اجباری؛ سازگاری خواندنی با Clash API برای ابزارهای موجود، بدون افشای آن روی WAN.
   - پذیرش: بدون توکن هیچ endpoint کنترلی جواب نمی‌دهد؛ داشبورد فارسی/انگلیسی وضعیت WAN، نود، قانون فعال و علت مسیر را نشان می‌دهد.
9. **بسته‌بندی و به‌روزرسانی امضاشده** — فید apk/opkg با امضا، پین نسخهٔ هسته و امکان بازگشت نسخه.
   - پذیرش: نصب بدون `--allow-untrusted`؛ ارتقای ناموفق خودکار rollback می‌شود؛ SBOM/هش هسته‌ها منتشر می‌شود.
10. **تست قرارداد بین هسته‌ها (contract tests)** — مجموعهٔ طلایی نودها که روی هر نسخهٔ جدید Xray/sing-box/mihomo اجرا می‌شود.
    - پذیرش: شکست هر ترکیب پروتکل×هسته در CI قرمز می‌شود و ماتریس قابلیت از نتیجهٔ تست تولید می‌شود، نه دستی.
11. **پروفایل ایران** — geoip-ir/geosite-ir، قالب قانون آماده و تست رگرسیون آن.
    - پذیرش: دامنه/IP ایرانی نمونه direct و نمونهٔ خارجی proxy می‌رود؛ منبع و تاریخ دادهٔ geo در UI دیده می‌شود.
12. **ممیزی امنیتی پنل** — بررسی CSRF، تزریق در تولید کانفیگ از سابسکریپشن نامطمئن و اجرای هسته با کمترین privilege (ujail/user جدا مثل HomeProxy).
    - پذیرش: سابسکریپشن بدخواه نمونه نمی‌تواند دستور/مسیر فایل تزریق کند؛ هسته root نیست یا انحراف آن مستند و توجیه‌شده است.

## منابع

- PassWall2 (README رسمی): https://github.com/Openwrt-Passwall/openwrt-passwall2
- PassWall (ثانویه): https://deepwiki.com/Openwrt-Passwall/openwrt-passwall و https://gitdiagram.com/openwrt-passwall/openwrt-passwall
- SSR Plus Makefile: https://github.com/fw876/helloworld/blob/dev/luci-app-ssr-plus/Makefile و release: https://github.com/fw876/helloworld/releases/tag/v196.6
- HomeProxy (ثانویه): https://deepwiki.com/immortalwrt/homeproxy و فهرست مخزن‌ها: https://github.com/orgs/immortalwrt/repositories و issue ناسازگاری: https://github.com/immortalwrt/homeproxy/issues/632
- OpenClash releases: https://github.com/vernesong/OpenClash/releases و بررسی ثانویه: https://hysenlabs.com/projects/vernesong-openclash
- Nikki (README رسمی): https://github.com/nikkinikki-org/OpenWrt-nikki
- Momo releases: https://github.com/nikkinikki-org/OpenWrt-momo/releases و بررسی ثانویه: https://hysenlabs.com/projects/nikkinikki-org-openwrt-momo
- dae پروتکل‌ها (رسمی): https://daeuniverse.org/dae/proxy-protocols و daed releases/آرشیو: https://github.com/daeuniverse/daed/releases و سازمان: https://github.com/orgs/daeuniverse/repositories
- sing-box UI نمونه: https://github.com/aminmokhtari94/openwrt-singbox و Clash API (ثانویه): https://deepwiki.com/legiz-ru/sub2sing-box/7.2-clash-api-integration
- V2RayA (README رسمی): https://github.com/v2rayA/v2rayA
- Bypass فورک: https://github.com/miaoermua/openwrt-bypass و Makefile: https://github.com/kenzok8/small/blob/d2041330/luci-app-bypass/Makefile
- mihomo پروتکل‌ها (ثانویه): https://www.clashcache.com/en/blog/articles/mihomo-meta-kernel-features.html
- Xray پروتکل/ترنسپورت (ثانویه): https://docs.tuqise.com/networking/protocols

## محدودیت‌های این بررسی

- هیچ پنلی روی روتر واقعی نصب یا بنچمارک نشده؛ ادعاهای عملکردی (به‌ویژه eBPF ‏dae و «بدون سربار») تأیید نشده‌اند.
- وضعیت نگهداری بر اساس نتایج جست‌وجو تا ۲۰۲۶-۱۲-۲۵ است و ممکن است چند روز خطا داشته باشد.
- برای Bypass کلاسیک و جزئیات transparent ‏PassWall2 سند اولیهٔ کافی پیدا نشد و صریحاً «نامشخص/ثانویه» علامت خورده است.
