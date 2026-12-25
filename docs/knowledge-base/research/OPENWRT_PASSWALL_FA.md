# اکوسیستم OpenWrt برای HomeNet OS — PassWall و ابزارهای مرتبط

> تاریخ پژوهش: ۲۰۲۶-۱۲-۲۵ (Asia/Tehran) — فقط پژوهش؛ بدون نوشتن در GitHub و بدون تماس با سخت‌افزار.
> روش: `browser.search` و `browser.open` روی README رسمی، مستندات رسمی هسته‌ها و منابع ثانویه.
> **برچسب‌ها:** ✅ «تأییدشده» = در README/مستندات رسمی یا کد/صفحهٔ پروژه دیده شد. ⚠️ «ادعا/ثانویه» = وبلاگ، نصاب شخص ثالث، DeepWiki (تولیدشده از کد، ممکن است قدیمی باشد) یا عدد بدون بنچمارک قابل تکرار. هر ادعای مهم URL منبع دارد؛ URLها عیناً از نتایج جستجو کپی شده‌اند.

## یافته‌ها

### ۰. تصویر کلی و نتیجهٔ معماری

- در OpenWrt سه لایه از هم جداست: **(۱) پنل LuCI** (PassWall/PassWall2/SSR Plus+/HomeProxy/OpenClash) که UCI یا YAML را می‌نویسد، **(۲) هستهٔ پروکسی** (Xray-core / sing-box / Mihomo) که JSON/YAML تولیدشده را اجرا می‌کند، **(۳) لایهٔ شبکهٔ OpenWrt** (fw4/nftables یا iptables قدیمی، dnsmasq، mwan3، SQM، pbr). PassWall2 صریحاً همین مدل را دارد: LuCI + وابستگی‌هایی مثل `geoview, v2ray-geoip, v2ray-geosite` و بسته‌های اختیاری Xray/Sing-Box/Shadowsocks-Rust/HAProxy ✅ https://github.com/Openwrt-Passwall/openwrt-passwall2
- HomeProxy برعکسِ PassWall فقط sing-box است و Xray/Clash ندارد؛ دو نمونهٔ sing-box (کلاینت و سرور اختیاری)، nftables، UCI در `homeproxy` و تولید JSON با ucode ⚠️(DeepWiki از کد) https://deepwiki.com/kenzok8/small/7-luci-app-homeproxy
- OpenClash خودش پروتکل پیاده نمی‌کند؛ مدیر هستهٔ Mihomo (Clash Meta سابق) است ✅/⚠️ https://hysenlabs.com/projects/vernesong-openclash
- **تعارض مهم منابع (باید در HomeNet OS تست شود، نه از روی جدول حدس زده شود):**
  - نصاب‌های ایرانی قدیمی می‌نویسند «REALITY: Xray ✅ / Sing-Box ❌» و «HYSTERIA2: Xray ❌ / Sing-Box ✅» ⚠️ https://github.com/amirhosseinchoghaei/Passwall — اما README فعلی PassWall2 برای Xray هم Hysteria2 را فهرست می‌کند ✅ https://github.com/Openwrt-Passwall/openwrt-passwall2 و منابع sing-box، VLESS+Reality را در sing-box نشان می‌دهند ⚠️ https://dementor.cn/en/sing-box-server/ . نتیجه: این جدول‌ها وابسته به **نسخهٔ هسته**‌اند؛ HomeNet OS باید قابلیت را از نسخهٔ نصب‌شده probe کند، نه hard-code.
  - XHTTP/SplitHTTP عملاً قابلیت Xray است (در فهرست transportهای Xray: raw/ws/grpc/xhttp/mKCP/httpUpgrade) ⚠️ https://docs.tuqise.com/networking/protocols ؛ برای sing-box/Mihomo در منابع بررسی‌شده سند رسمیِ XHTTP پیدا نشد → **نامشخص/ادعا**، پیش‌فرض: پشتیبانی نمی‌شود مگر تست نسخهٔ مشخص خلافش را نشان دهد.
  - TUIC در PassWall2 فقط زیر Sing-Box آمده، نه Xray ✅ https://github.com/Openwrt-Passwall/openwrt-passwall2

### ۱. جدول مقایسهٔ سریع

| ابزار | هسته | قالب کانفیگ کاربر | اشتراک (Subscription) | Split routing | Per-device | انتخاب خودکار سرور | حداقل RAM اعلامی |
|---|---|---|---|---|---|---|---|
| PassWall (v1) | Xray + sing-box + کلاینت‌های جدا | UCI (`passwall`) → JSON هسته | ✅ `subscribe.lua` | shunt + geoip/geosite + direct/block lists | ✅ ACL | HAProxy/balancer + تست نود ⚠️ | — (نصاب شخص ثالث: 256MB ⚠️) |
| PassWall2 | Xray + sing-box + SS-Rust/SSR + HAProxy | UCI (`passwall2`) → JSON | ✅ | shunt، geo/domain | ✅ + زمان‌بندی (ادعای README) | Failover + Load Balancing (ادعای README) | **256MB** ✅ |
| SSR Plus+ | Xray/V2Ray، SS/SSR libev/rust، Trojan، Hysteria، TUIC… | UCI (`shadowsocksr`) | ✅ | حالت‌های GFWList/China-direct/global ⚠️ | محدود (ACL/IP) ⚠️ | دستی/تست پینگ ⚠️ | — |
| HomeProxy | فقط sing-box | UCI (`homeproxy`) → JSON با ucode | ✅ (Node Settings) ⚠️ | routing_mode + rule-set `.srs` | ACL ⚠️ | selector/urltest خود sing-box | 128–256MB ⚠️ |
| OpenClash | Mihomo (+ Smart core) | YAML کلش + UCI تنظیمات افزونه | ✅ چند اشتراک + Subconverter | rules + GEOIP/GEOSITE + rule-providers | blacklist/whitelist | proxy-groups: url-test/fallback/load-balance | — (وابسته به Mihomo+geo) |
| sing-box (هسته) | — | JSON | ندارد (پنل باید بسازد) | route rules + remote rule-set | با inbound/source rule | `urltest`/`selector` ✅ | باینری بزرگ؛ idle ~25–35MB ⚠️ |
| Xray-core (هسته) | — | JSON | ندارد | routing rules + geoip/geosite `.dat` | با source/inbound rule | balancer + observatory ✅ | مشابه Go؛ geo `.dat` سنگین ⚠️ |
| mwan3 | — | UCI (`mwan3`) | — | policy routing بر اساس src/dest/port | ✅ با rule بر اساس src | health-check ping + failover/balance | سبک ✅ |
| SQM/QoS | — | UCI (`sqm`) | — | — | fairness per-host در CAKE | — | CPUمحور، نه RAMمحور |
| WireGuard/OpenVPN LuCI | کرنل WG / userspace OpenVPN | UCI شبکه / فایل `.ovpn` | — | با pbr/mwan3 | با pbr ✅ | watchdog endpoint ⚠️ | WG سبک، OpenVPN سنگین‌تر |

### ۲. PassWall (v1) — `luci-app-passwall`

- **مخزن:** سازمان `Openwrt-Passwall`، مخزن `openwrt-passwall` (Lua، GPL-3.0، فعال تا ۲۰۲۶-۱۲-۲۵) ✅ https://github.com/Openwrt-Passwall و https://moststarred.com/Openwrt-Passwall/openwrt-passwall
- **معماری:** لایهٔ یکپارچه‌سازی LuCI/OpenWrt: کانفیگ وب، پیش‌فرض‌های UCI، سرویس‌های boot (`init.d/passwall` و `passwall_server`)، ارکستراسیون firewall/DNS، اشتراک، قوانین و آداپتور هسته‌ها؛ هسته‌ها از feed جدا‌ی `openwrt-passwall-packages` می‌آیند ⚠️ https://gitdiagram.com/openwrt-passwall/openwrt-passwall
- **پروتکل‌ها:** دو هستهٔ چندپروتکلی sing-box و Xray + کلاینت‌های اختصاصی. sing-box: VMess/VLESS/Shadowsocks/Trojan/Hysteria/Hysteria2/TUIC/NaiveProxy/AnyTLS/HTTP/SOCKS5/WireGuard/SSH؛ Xray: VMess/VLESS/Shadowsocks/Trojan/Hysteria2/HTTP/SOCKS5/WireGuard و transportهای mKCP و XHTTP ⚠️(DeepWiki از `subscribe.lua` و Makefile) https://deepwiki.com/Openwrt-Passwall/openwrt-passwall/4.1-supported-proxy-protocols
  - **VLESS Reality:** ✅ در هر دو هسته در کد PassWall (Reality با public key/short ID/spiderX، flow مثل `xtls-rprx-vision`، ECH) ⚠️ همان منبع بالا. ادعای «sing-box Reality ندارد» در نصاب‌های قدیمی با این ناسازگار است (بخش ۰).
  - **XHTTP:** فقط مسیر Xray ⚠️ https://deepwiki.com/Openwrt-Passwall/openwrt-passwall/4-proxy-protocol-support
  - **Hysteria2/TUIC:** Hysteria2 هر دو هسته؛ TUIC مسیر sing-box (و کلاینت جدا در برخی buildها) ⚠️ همان منبع.
  - **Trojan gRPC:** Trojan روی هر دو هسته و transport gRPC در فهرست transportها (TCP/mKCP/WS/HTTP2/gRPC/QUIC/HTTPUpgrade/SplitHTTP) ⚠️ https://deepwiki.com/xiaorouji/openwrt-passwall2 — برای v1 هم از همان خانوادهٔ کد است ولی **مستقیم برای v1 تأیید نشد**.
- **کانفیگ:** UCI منبع حقیقت است؛ Lua (`util_xray.lua`/`util_sing-box.lua`) JSON هسته را تولید می‌کند ⚠️ https://deepwiki.com/Openwrt-Passwall/openwrt-passwall/4-proxy-protocol-support
- **اشتراک:** `subscribe.lua` لینک‌های `vless://` و مشابه را parse می‌کند و هسته را با `get_core` بر اساس تنظیم کاربر و موجودبودن باینری انتخاب می‌کند ⚠️ https://deepwiki.com/Openwrt-Passwall/openwrt-passwall/4.1-supported-proxy-protocols . جزئیات به‌روزرسانی خودکار (cron/بازه/حفظ نود فعال هنگام update) در منابع بررسی‌شده **تأیید نشد** → برای HomeNet OS باید از کد خوانده/تست شود.
- **Split routing:** shunt rules با `geosite:`/`geoip:`/`domain:`/`ext:iran.dat:all` و لیست‌های Direct/Block/Proxy؛ نمونهٔ عملی ایران: دانلود `iran.dat` در `/usr/share/v2ray/` و ساخت shuntهای Block/Proxy/Direct با `geoip:ir` + `geoip:private` ⚠️ https://raw.githubusercontent.com/MasterKia/iran-hosted-domains/main/README.md
- **Per-device:** ACL بر اساس IP/MAC در خانوادهٔ PassWall ⚠️؛ سند مستقیم v1 در این پژوهش باز نشد.
- **انتخاب خودکار:** تست latency نود + HAProxy/balancer در v2 مستندتر است؛ برای v1 **ادعا** محسوب شود تا تست شود.
- **منابع/محدودیت:** نصاب ایرانی شخص ثالث حداقل CPU ‏700MHz و RAM ‏256MB می‌گوید و برای 128MB، OpenWrt 22.03.3 را پیشنهاد می‌کند ⚠️ https://github.com/amirhosseinchoghaei/Passwall — این **توصیهٔ نصاب است، نه سند رسمی پروژه**.

### ۳. PassWall2 — `luci-app-passwall2`

- **مخزن و مجوز:** `Openwrt-Passwall/openwrt-passwall2`، GPL-3.0، OpenWrt 21.02+، **حداقل 256MB RAM**، ترجمهٔ فارسی دارد (`luci-i18n-passwall2-fa`) ✅ https://github.com/Openwrt-Passwall/openwrt-passwall2
- **نصب:** دو مسیر opkg (`.ipk`) و apk (`.apk`)؛ مسیر apk دستی با `--allow-untrusted` امضا را دور می‌زند و README خودش هشدار امنیتی می‌دهد؛ مسیر توصیه‌شده افزودن repository و کلید امضاست ✅ همان منبع. برای HomeNet OS: هرگز `--allow-untrusted` در مسیر پیش‌فرض نباشد.
- **پروتکل‌ها (README رسمی):** Xray: HTTP/Socks/Shadowsocks/VMess/VLESS/Trojan/**Hysteria2**/WireGuard؛ Sing-Box: HTTP/Socks/SSH/Shadowsocks/VMess/VLESS/Trojan/**TUIC**/Hysteria/Hysteria2/WireGuard/AnyTLS؛ به‌علاوه Shadowsocks-Rust، ShadowsocksR قدیمی و HAProxy ✅ همان منبع.
  - Reality/XHTTP/Trojan-gRPC در README نام برده نشده‌اند؛ از transportهای کد (gRPC، SplitHTTP/XHTTP، XTLS Vision/REALITY، uTLS، ECH، fragmentation) ⚠️ https://deepwiki.com/xiaorouji/openwrt-passwall2 نتیجه می‌شود که از مسیر Xray در دسترس‌اند، ولی **سطح UI برای هرکدام باید روی نسخهٔ هدف تست شود**.
- **ویژگی‌های README:** Load Balancing، Smart Routing دامنه/geo، کنترل DNS و DoH/DoT، Transparent Proxy، Subscription، تست نود، Failover، QR، Per-Device Rules، whitelist/blacklist، قوانین زمان‌بندی ✅(ادعای رسمی پروژه؛ کیفیت هرکدام تست نشده) https://github.com/Openwrt-Passwall/openwrt-passwall2
- **کانفیگ:** UCI در `/etc/config/passwall2`؛ `app.sh` ارکستراتور است و `util_xray.lua`/`util_sing-box.lua` JSON تولید می‌کنند ⚠️ https://deepwiki.com/xiaorouji/openwrt-passwall2
- **Split routing ایران (تجربهٔ عملی):** shunt با `geosite:ir`/`geoip:ir`/`geoip:private` برای Direct و `geosite:category-ads-all` برای Block؛ فایل‌های geo از Chocolate4U/Iran-v2ray-rules با cron به‌روز می‌شوند ⚠️ https://gist.github.com/ahbanavi/ef39d70aef6a1778a9c83c5f0fb86dfc و نمونهٔ دیگر با `ext: geosite_IR.dat:ir` ⚠️ https://cloudzio.dev/en/google-wifi-ac-1304-with-openwrt-a-smooth-and-powerful-experience/
- **محدودیت:** روی 128MB احتمال OOM؛ منبعی HomeProxy+`.srs` را برای RAM کم ترجیح می‌دهد ⚠️ https://v2raybk.com/en/clients/passwall2 (سایت ثانویه، عدد قطعی نیست).

### ۴. ShadowsocksR Plus+ — `luci-app-ssr-plus`

- **مخزن:** `fw876/helloworld` (feed شامل SSR Plus+) ⚠️ https://deepwiki.com/fw876/helloworld/1-overview
- **معماری:** LuCI + اسکریپت‌های shell/Lua؛ transparent proxy با iptables، DNS routing و import اشتراک؛ همهٔ state در UCI به نام `shadowsocksr` و هر سرور یک section از نوع `servers` با فیلد `type` ⚠️ https://deepwiki.com/kenzok8/small/5-luci-app-ssr-plus
- **پروتکل‌ها:** `type`ها شامل v2ray/xray (با `v2ray_protocol`)، `ssr`، `ss` (libev/rust) و در وابستگی‌ها: trojan، naiveproxy، hysteria، tuic-client، shadow-tls ⚠️ https://deepwiki.com/fw876/helloworld/1-overview . transportهای v2ray/xray: raw/kcp/ws/httpupgrade/**xhttp**/h2/quic/**grpc** ⚠️ https://deepwiki.com/kenzok8/small/5-luci-app-ssr-plus → پس VLESS Reality و Trojan gRPC از مسیر Xray ممکن‌اند، ولی UI آن قدیمی‌تر و چین‌محورتر از PassWall است (برداشت تحلیلی).
- **اشتراک:** subscribe URL و به‌روزرسانی خودکار سرورها ⚠️ https://deepwiki.com/fw876/helloworld/1-overview
- **Split/per-device/خودکار:** حالت‌های مسیریابی سنتی (global/GFWList/direct) و DNS ضد poisoning ⚠️ همان منبع؛ per-device و health-check پیشرفته در منابع بررسی‌شده مستند نشد → **ضعیف‌تر از PassWall2/OpenClash فرض شود**.
- **منابع:** وابستگی‌های زیاد (dnsmasq-full، ipset، iptables-mod-tproxy، jq، lua…) ⚠️ همان منبع؛ روی fw4/nftables مدرن، سازگاری iptables باید تست شود.

### ۵. HomeProxy — `luci-app-homeproxy`

- **مخزن:** `immortalwrt/homeproxy`؛ در feed رسمی ImmortalWrt هست، در OpenWrt خاموش رسمی نیست و release تگ‌دار ندارد → pin کردن نسخه لازم است ⚠️ https://www.aethovpn.com/en/blog/self-hosting-and-networking/homeproxy-openwrt-setup
- **وابستگی‌ها:** `sing-box`، `firewall4`، `kmod-nft-tproxy`، `ucode-mod-digest` ✅/⚠️ همان منبع و https://deepwiki.com/immortalwrt/homeproxy/5.1-build-system
- **معماری:** فقط sing-box؛ کلاینت `sing-box-c` + سرور اختیاری `sing-box-s`؛ UCI `homeproxy` → JSON با ucode؛ هنگام start فایل `/var/run/homeproxy/sing-box-c.json` ساخته و `sing-box check` اجرا می‌شود ⚠️ https://deepwiki.com/kenzok8/small/7-luci-app-homeproxy و https://www.aethovpn.com/en/blog/self-hosting-and-networking/homeproxy-openwrt-setup
- **حالت‌ها:** `routing_mode` و `proxy_mode` (redirect برای TCP روی پورت پیش‌فرض 5331، tproxy برای UDP روی 5332 و TUN) ⚠️ https://deepwiki.com/kenzok8/small/7-luci-app-homeproxy
- **پروتکل‌ها:** هرچه sing-box بدهد: VLESS (از جمله Reality ⚠️)، Trojan (از جمله gRPC)، Hysteria2، TUIC، Shadowsocks، WireGuard…؛ **XHTTP ندارد** (نامشخص/بدون سند). نمونهٔ راه‌اندازی VLESS+HomeProxy با subscription و ACL دستگاهی ⚠️ https://chebavpn.tech/en/blog/vless-on-openwrt-router
- **هشدار عملی:** Hardware Flow Offloading می‌تواند nftables/tproxy را دور بزند و باید خاموش شود ⚠️ همان منبع.
- **منابع:** توصیهٔ ثانویه: حداقل 32MB فلش و 128–256MB RAM؛ sing-box+rule-set حدود 15–25MB ⚠️ همان منبع.

### ۶. OpenClash — `luci-app-openclash` + Mihomo

- **مخزن:** `vernesong/OpenClash`، MIT، LuCI 19.07+ ⚠️ https://hysenlabs.com/projects/vernesong-openclash و https://reporank.net/en/repo/vernesong-openclash.html
- **هسته:** Mihomo (Clash Meta سابق) و Smart core؛ دانلود/به‌روزرسانی آنلاین هسته و تعویض با یک کلیک؛ داشبوردهای metacubexd/zashboard/Yacd-meta/Razord-meta ⚠️ https://hysenlabs.com/projects/vernesong-openclash
- **پروتکل‌ها از مسیر Mihomo:** Shadowsocks/ShadowsocksR/VMess/VLESS/Trojan/Snell/TUIC/Hysteria(/2) ⚠️ همان منبع؛ VLESS+XTLS-Reality و Hysteria2 و TUIC و WireGuard outbound در توضیح Mihomo آمده ⚠️ https://digitalwaysinfo.com/openclash-setup-guide/ . Trojan gRPC و XHTTP در Mihomo در این پژوهش **تأیید نشد**.
- **کانفیگ:** YAML کلش (نه UCI برای نودها)؛ چند فایل کانفیگ، ویرایش آنلاین، backup/restore، رمزنگاری Age، override ماژولار YAML ⚠️ https://hysenlabs.com/projects/vernesong-openclash
- **اشتراک:** چند اشتراک هم‌زمان، تبدیل با Subconverter، User-Agent و هدر سفارشی ⚠️ https://reporank.net/en/repo/vernesong-openclash.html
- **حالت اجرا:** redir-host / fake-ip / mixed / TUN؛ با iptables و nftables (fw4) ⚠️ https://hysenlabs.com/projects/vernesong-openclash
- **Split:** rules ترتیبی با DOMAIN/IP-CIDR/GEOIP/GEOSITE/RULE-SET و rule-providers؛ مثال `GEOSITE,cn,DIRECT` + `GEOIP,CN,DIRECT` ⚠️ https://clashofficialhome.com/en/protocols.html (برای ایران: `GEOSITE,ir`/`GEOIP,ir` — تعمیم تحلیلی، نیازمند تست دیتابیس geo)
- **انتخاب خودکار (proxy-groups):** `select` دستی، `url-test` کمترین latency با interval/tolerance، `fallback` اولین سالم، `load-balance` با consistent-hashing/round-robin، `relay` زنجیره‌ای ⚠️ https://clashhot.com/en/reference.html — این بالغ‌ترین مدل گروه‌بندی در بین گزینه‌هاست (تحلیل).
- **Per-device:** blacklist/whitelist و قوانین firewall سفارشی ⚠️ https://hysenlabs.com/projects/vernesong-openclash
- **محدودیت:** وابستگی Ruby/YAML، dnsmasq-full، ipset، ip-full و دانلود هسته در اولین اجرا ⚠️ https://reporank.net/en/repo/vernesong-openclash.html ؛ YAML بزرگ + geo database روی مودم ضعیف سنگین است (تحلیل، بدون بنچمارک).


### ۷. sing-box (هسته)

- **مستندات رسمی:** https://sing-box.sagernet.org/configuration/outbound/ — outboundهای `selector` و `urltest` جزو هسته‌اند ✅
- **انتخاب خودکار:** `urltest` با فیلدهای outbounds/url (پیش‌فرض `https://www.gstatic.com/generate_204`)/interval (پیش‌فرض `3m`)/tolerance (پیش‌فرض 50ms)/idle_timeout/interrupt_exist_connections ✅ https://sing-box.sagernet.org/configuration/outbound/urltest/ و `selector` فقط از Clash API قابل کنترل است ✅ https://sing-box.sagernet.org/configuration/outbound/selector/
- **پروتکل‌ها:** VLESS+Reality، Hysteria2، TUIC v5، Trojan، Shadowsocks-2022، VMess، WireGuard، AnyTLS (1.12+) ⚠️ https://dementor.cn/en/sing-box-server/ و https://valebyte.com/en/blog/sing-box-as-server-client-vless-hysteria2-tuic-config/ . Trojan gRPC از transportهای sing-box است ⚠️ https://github.com/ipmartnetwork/vortexui/blob/HEAD/docs/protocols.md . **XHTTP: بدون سند رسمی در این پژوهش.**
- **کانفیگ:** JSON (inbounds/outbounds/route/dns)؛ rule-set راه‌دور باینری `.srs` با interval به‌روزرسانی، مثل geoip/geosite کشوری ⚠️ https://valebyte.com/en/blog/sing-box-as-server-client-vless-hysteria2-tuic-config/
- **اشتراک:** هسته subscription ندارد؛ پنل (HomeProxy/PassWall) باید لینک‌ها را به outbound تبدیل کند (تحلیل از معماری).
- **منابع:** بیلد کامل حدود 44–51MB روی دیسک، UPX حدود 9.5–12.5MB ولی جهش RAM ‏35–45MB هنگام unpack؛ idle حدود 25–35MB؛ روی 128MB، UPX می‌تواند OOM killer را فعال کند ⚠️ https://github.com/MANCrimSon/sing-box-extended-lite (بیلد شخص ثالث؛ برای بیلد رسمی باید اندازه‌گیری شود).

### ۸. Xray-core (هسته)

- **مستندات رسمی:** routing و balancer و observatory در Project X ✅ https://xtls.github.io/en/config/routing.html و https://xtls.github.io/en/config/observatory.html
- **انتخاب خودکار:** balancer با استراتژی‌هایی مثل leastLoad/leastPing به observatory یا burstObservatory (HTTPing دوره‌ای/تصادفی) نیاز دارد؛ fallbackTag وقتی همه خراب‌اند ✅ https://xtls.github.io/en/config/routing.html . هشدار رسمی: probe دوره‌ای ثابت می‌تواند fingerprint بسازد و در transparent proxy ممکن است خودِ probe دوباره وارد Xray شود ✅ https://xtls.github.io/en/config/observatory.html
- **پروتکل/transport:** VLESS با Reality/Vision/XHTTP/gRPC/WS/HTTPUpgrade/mKCP؛ Trojan با TLS/Reality/WS/gRPC؛ Hysteria2 بومی QUIC با Salamander و port hopping در نسخه‌های جدید ⚠️ https://docs.tuqise.com/networking/protocols . **TUIC در Xray نیست** (در PassWall2 فقط زیر sing-box آمده ✅).
- **کانفیگ:** JSON چندفایلی هم ممکن است (00_log تا 99_version) و geo در `/usr/local/share/xray/` ⚠️ https://xtls.github.io/en/document/install.html
- **Split:** routing rules با domain/ip و `geoip.dat`/`geosite.dat`؛ ترتیب اولین rule مؤثر برنده است ✅ https://xtls.github.io/en/config/routing.html
- **اشتراک:** ندارد؛ پنل لازم است.

### ۹. mwan3 — چند WAN

- **مدل:** چهار بلوک interface (health-check) / member (metric+weight) / policy / rule؛ پینگ به چند IP (مثل 1.1.1.1/8.8.8.8/9.9.9.9)، reliability، down/up count؛ metric کمتر = اولویت failover، weight = نسبت توزیع اتصال‌های جدید ⚠️ https://tanmayp.com/blog/dual-wan-openwrt-mwan3/ و https://itnotes.dev/configuring-multi-wan-load-balancing-and-failover-with-openwrt-and-mwan3/
- **محدودیت بنیادی:** load balancing **به‌ازای اتصال** است، نه پکت؛ یک دانلود تکی از یک خط سریع‌تر نمی‌شود و «true bonding» نیست ⚠️ https://tanmayp.com/blog/dual-wan-openwrt-mwan3/
- **کانفیگ:** UCI در `/etc/config/mwan3` + metric روی interfaceهای شبکه؛ بسته‌ها `mwan3` و `luci-app-mwan3` ⚠️ https://www.hawxtech.net/configure-dual-wan-failover-on-openwrt-for-uninterrupted-internet.html
- **تعامل با VPN:** WireGuard روی mwan3 نیازمند rule جدا برای endpoint و سیاست dummy است و هنگام جابه‌جایی WAN تونل دوباره برقرار می‌شود؛ PBR و mwan3 «out of the box» با هم خوب کار نمی‌کنند ⚠️ https://forum.openwrt.org/t/wireguard-tunnel-over-mwan3/151685/4 و https://forum.openwrt.org/t/how-to-selectively-direct-certain-devices-from-my-local-network-to-the-wireguard-tunnel/157873
- **Per-device:** با rule بر اساس src_ip به policy خاص ⚠️ همان منبع دوم.
- **منابع:** سبک؛ روی MT7621 با 128MB RAM هم نمونهٔ عملی دارد و فلش مصرفی mwan3 کم گزارش شده ⚠️ https://tanmayp.com/blog/dual-wan-openwrt-mwan3/

### ۱۰. SQM/QoS

- **مدل:** `luci-app-sqm` + `sqm-scripts` + qdisc ‏CAKE (پیشنهادی) یا fq_codel (سبک‌تر)؛ سقف نرخ 85–95٪ سرعت واقعی برای انتقال صف به روتر و حذف bufferbloat ⚠️ https://wrtstudio.com/articles/sqm/ و https://bufferbloattesti.com/en/guides/sqm-setup-openwrt/
- **کانفیگ:** UCI `sqm` (enabled/interface/download/upload/qdisc/script/linklayer/overhead) ⚠️ https://wrtstudio.com/articles/sqm/
- **CAKE:** fairness به‌ازای host با `nat dual-dsthost ingress` و `nat dual-srchost`؛ `piece_of_cake.qos` تک‌لایه، `layer_cake.qos` لایه‌های DSCP ⚠️ https://bufferbloattesti.com/en/guides/sqm-setup-openwrt/ و https://toneprobe.net/docs/cake-sqm-openwrt-bufferbloat/
- **محدودیت‌ها:** فقط روی interface شکل‌دهی‌شده اثر دارد، bufferbloat داخل مودم ISP/Wi-Fi را حل نمی‌کند؛ **Hardware/Software Flow Offloading باید خاموش شود** وگرنه SQM دور زده می‌شود ⚠️ https://wrtstudio.com/articles/sqm/ و https://openwrtguide.com/posts/openwrt-sqm-cake-setup-guide-fix-bufferbloat/
- **چند WAN:** هر WAN نمونهٔ SQM جدا با نرخ خودش می‌خواهد (تحلیل از مدل per-interface)؛ نرخ سلولی متغیر (4G/5G) سقف ثابت را مسئله‌دار می‌کند → نیازمند اندازه‌گیری تطبیقی در HomeNet OS.

### ۱۱. WireGuard و OpenVPN در LuCI

- **WireGuard:** بسته‌های `luci-proto-wireguard` + `wireguard-tools` + ماژول کرنل؛ interface از Network→Interfaces با private key/addresses و peer با public key/endpoint/AllowedIPs/keepalive 25؛ وضعیت handshake در Status→WireGuard ⚠️ https://vpnguard.cc/vpn-setup/openwrt-router و https://anonymousvpn.cc/configure/openwrt
- **Kill switch:** zone جدا `vpn` با masquerading و forwarding فقط lan→vpn و حذف lan→wan ⚠️ https://vpnguard.cc/vpn-setup/openwrt-router
- **OpenVPN:** `openvpn-openssl` + `luci-app-openvpn`؛ آپلود `.ovpn`، فایل auth، ساخت interface روی `tun0` و zone؛ مزیت: TCP 443 وقتی UDP بسته است ⚠️ همان منبع و https://freevpn.pk/openwrt-vpn-setup/
- **Per-device/domain:** بستهٔ `pbr` + `luci-app-pbr` (جانشین vpn-policy-routing) با policy بر اساس src_addr یا دامنه (با dnsmasq-full و nftset) و strict enforcement به‌عنوان kill switch ⚠️ https://dedicated-ip-vpn.com/set-up-dedicated-ip-vpn-openwrt/ و https://dariusz.wieckiewicz.org/en/policy-based-routing-openwrt/
- **منابع:** WireGuard کرنلی سبک‌تر و سریع‌تر از OpenVPN userspace است ⚠️ https://freevpn.pk/openwrt-vpn-setup/ (عدد دقیق روی سخت‌افزار هدف باید اندازه‌گیری شود).

### ۱۲. سخت‌افزار ضعیف مودم (جمع‌بندی محدودیت‌ها)

- PassWall2 رسماً حداقل 256MB RAM می‌خواهد ✅ https://github.com/Openwrt-Passwall/openwrt-passwall2 ؛ نصاب‌های ایرانی برای 128MB نسخهٔ قدیمی‌تر OpenWrt را پیشنهاد می‌کنند ⚠️ https://github.com/amirhosseinchoghaei/Passwall
- باینری‌های Go (Xray/sing-box/Mihomo) ده‌ها MB فلش و ده‌ها MB RAM می‌خواهند؛ UPX فلش را کم ولی جهش RAM هنگام شروع می‌سازد و روی 128MB خطر OOM دارد ⚠️ https://github.com/MANCrimSon/sing-box-extended-lite
- ادعاهای ثانویه: MIPS تک‌هسته‌ای در Hysteria2 بالای ~50–100Mbps اشباع می‌شود و 64–128MB RAM کرش OOM مکرر دارد ⚠️ https://apium.cloud/en/blog/vless-hy2-router-setup-keenetic-netcraze-openwrt-guide — **بدون بنچمارک روی D5H-EA62/ZLT X28 قابل تعمیم نیست.**
- Flow offloading سخت‌افزاری با SQM و با tproxy/transparent proxy تعارض دارد و خاموش‌کردنش هزینهٔ CPU دارد ⚠️ https://chebavpn.tech/en/blog/vless-on-openwrt-router و https://wrtstudio.com/articles/sqm/
- geo database کامل (`.dat`/`.srs`/YAML rule-provider) هم فلش هم RAM و هم زمان به‌روزرسانی می‌خواهد؛ نسخهٔ سبک ایران‌محور (فقط ir/private/ads) منطقی‌تر است (تحلیل از نمونه‌های بخش ۳).

## منابع

**رسمی/پروژه:**
- PassWall2 README و نیازمندی‌ها: https://github.com/Openwrt-Passwall/openwrt-passwall2
- سازمان PassWall (هر دو مخزن): https://github.com/Openwrt-Passwall
- sing-box outbound/urltest/selector: https://sing-box.sagernet.org/configuration/outbound/ ، https://sing-box.sagernet.org/configuration/outbound/urltest/ ، https://sing-box.sagernet.org/configuration/outbound/selector/
- Xray routing/balancer: https://xtls.github.io/en/config/routing.html
- Xray observatory: https://xtls.github.io/en/config/observatory.html
- Xray نصب/چیدمان فایل: https://xtls.github.io/en/document/install.html

**ثانویه/تجربی (ادعا، نیازمند تست):**
- PassWall پروتکل‌ها (DeepWiki از کد): https://deepwiki.com/Openwrt-Passwall/openwrt-passwall/4.1-supported-proxy-protocols ، https://deepwiki.com/Openwrt-Passwall/openwrt-passwall/4-proxy-protocol-support ، https://deepwiki.com/xiaorouji/openwrt-passwall2
- SSR Plus+: https://deepwiki.com/fw876/helloworld/1-overview ، https://deepwiki.com/kenzok8/small/5-luci-app-ssr-plus
- HomeProxy: https://deepwiki.com/kenzok8/small/7-luci-app-homeproxy ، https://deepwiki.com/immortalwrt/homeproxy/5.1-build-system ، https://www.aethovpn.com/en/blog/self-hosting-and-networking/homeproxy-openwrt-setup ، https://chebavpn.tech/en/blog/vless-on-openwrt-router
- OpenClash/Mihomo: https://hysenlabs.com/projects/vernesong-openclash ، https://reporank.net/en/repo/vernesong-openclash.html ، https://clashhot.com/en/reference.html ، https://clashofficialhome.com/en/protocols.html
- ایران direct در PassWall: https://raw.githubusercontent.com/MasterKia/iran-hosted-domains/main/README.md ، https://gist.github.com/ahbanavi/ef39d70aef6a1778a9c83c5f0fb86dfc ، https://cloudzio.dev/en/google-wifi-ac-1304-with-openwrt-a-smooth-and-powerful-experience/
- mwan3: https://tanmayp.com/blog/dual-wan-openwrt-mwan3/ ، https://itnotes.dev/configuring-multi-wan-load-balancing-and-failover-with-openwrt-and-mwan3/ ، https://forum.openwrt.org/t/wireguard-tunnel-over-mwan3/151685/4
- SQM: https://wrtstudio.com/articles/sqm/ ، https://bufferbloattesti.com/en/guides/sqm-setup-openwrt/ ، https://toneprobe.net/docs/cake-sqm-openwrt-bufferbloat/
- WireGuard/OpenVPN/pbr: https://vpnguard.cc/vpn-setup/openwrt-router ، https://dedicated-ip-vpn.com/set-up-dedicated-ip-vpn-openwrt/ ، https://dariusz.wieckiewicz.org/en/policy-based-routing-openwrt/
- منابع سخت‌افزاری: https://github.com/MANCrimSon/sing-box-extended-lite ، https://apium.cloud/en/blog/vless-hy2-router-setup-keenetic-netcraze-openwrt-guide ، https://github.com/amirhosseinchoghaei/Passwall

## ارتباط با HomeNet OS

1. **هسته را خودمان اختراع نکنیم؛ پنل فارسی روی هستهٔ موجود بسازیم.** الگوی موفق همهٔ این‌ها «UCI/YAML → تولید کانفیگ هسته → nftables» است. برای HomeNet OS (پنل فارسی/انگلیسی، چند WAN، سیاست VPN) نزدیک‌ترین الگو PassWall2 است (ترجمهٔ فارسی آماده، shunt، per-device) ولی حداقل 256MB RAM آن با مودم ضعیف ناسازگار است؛ HomeProxy+sing-box سبک‌تر و nftables-native است ولی XHTTP ندارد و در OpenWrt خاموش رسمی نیست.
2. **پیشنهاد معماری (تحلیل، نیازمند تصمیم و تست):** لایهٔ سیاست HomeNet OS مستقل از هسته باشد: مدل داخلی نود/گروه/قانون (مثل proxy-groups میهومو: select/url-test/fallback/load-balance) و دو آداپتور خروجی: sing-box JSON (پیش‌فرض، TUIC/Hysteria2/Reality، rule-set `.srs` سبک) و Xray JSON (وقتی XHTTP لازم است). قابلیت هر نود بر اساس نسخهٔ هستهٔ نصب‌شده probe شود، چون جدول‌های پروتکل بین نسخه‌ها عوض شده‌اند (Hysteria2 در Xray، Reality در sing-box).
3. **Split ایران باید پیش‌فرض محصول باشد:** Direct برای `geosite:ir`/`geoip:ir`/`geoip:private` و Block برای ads، با دیتای سبک و به‌روزرسانی زمان‌بندی‌شده و قابل خاموش‌کردن — دقیقاً الگوی عملی کاربران ایرانی PassWall2، اما بدون وابستگی به اسکریپت cron دستی کاربر.
4. **چند WAN و VPN را یک مسئله ببینیم:** mwan3 به‌تنهایی bonding نیست (per-connection) و با pbr/WireGuard تعامل ظریف دارد؛ HomeNet OS باید مالک واحد policy routing باشد (markها، جدول‌ها، health-check) و mwan3/pbr را یا کامل بپذیرد یا کامل جایگزین کند، نه هر دو را هم‌زمان روی یک ترافیک.
5. **SQM روی هر WAN جدا و با نرخ تطبیقی** برای لینک سلولی؛ و تصمیم صریح دربارهٔ flow offloading (روشن = سرعت، خاموش = SQM/tproxy درست) در پنل فارسی توضیح داده شود.
6. **اشتراک:** import چند اشتراک، به‌روزرسانی خودکار با حفظ نود/گروه فعال، تشخیص قالب (base64 لینک‌ها، Clash YAML، sing-box JSON) و نمایش مصرف/انقضا اگر هدر اشتراک بدهد — این‌ها در OpenClash بالغ‌ترند و باید الگو شوند، نه PassWall.
7. **امنیت زنجیرهٔ تأمین:** نصب فقط از repository امضاشده؛ `--allow-untrusted` و اسکریپت `wget | sh` نصاب‌های شخص ثالث در محصول ممنوع.

## وظایف کدنویسی مشخص برای ایجنت‌های دیگر

> هر وظیفه مستقل، با خروجی و تست مشخص. هیچ‌کدام نیازمند تماس با سخت‌افزار واقعی نیست مگر جایی که صریحاً گفته شده.

1. **ماتریس قابلیت هسته (probe):** اسکریپتی که نسخهٔ `xray`/`sing-box`/`mihomo` نصب‌شده را می‌خواند و با `xray run -test` / `sing-box check` روی کانفیگ‌های نمونهٔ VLESS-Reality، VLESS-XHTTP، Trojan-gRPC، Hysteria2، TUIC نتیجهٔ پشتیبانی را JSON گزارش می‌دهد. تست: fixture با باینری جعلی + یک اجرای واقعی در QEMU/Debian.
2. **پارسر لینک اشتراک:** کتابخانهٔ parse برای `vless://` (شامل reality: pbk/sid/spx/fp/flow، xhttp: mode/path/host/extra)، `trojan://` (grpc: serviceName)، `hysteria2://`/`hy2://` (obfs/mport)، `tuic://`، `ss://`، `vmess://` به مدل داخلی نود؛ خطای نام‌دار برای پارامتر ناشناخته به‌جای حذف خاموش. تست: حداقل ۳۰ fixture واقعی‌نما + round-trip.
3. **آداپتور sing-box:** تولید JSON از مدل داخلی (outboundها، `urltest`/`selector`، route rules، rule-set راه‌دور `.srs` برای ir/private/ads، DNS) + اعتبارسنجی با `sing-box check` در CI. تست: snapshot JSON + check واقعی اگر باینری در CI هست.
4. **آداپتور Xray:** تولید JSON (routing rules ترتیبی، balancer + burstObservatory، fallbackTag، shunt ایران با geoip/geosite) + `xray run -test`. تست: snapshot + سناریوی «همهٔ نودها خراب → fallback».
5. **موتور اشتراک:** fetch با User-Agent سفارشی، تشخیص قالب (base64/YAML/JSON)، diff نودها، حفظ انتخاب فعال هنگام update، زمان‌بندی به‌روزرسانی، rollback اگر fetch خراب بود. تست: سرور HTTP محلی با پاسخ‌های خراب/نیمه.
6. **سیاست per-device:** مدل UCI/JSON برای دستگاه (MAC/IP ثابت) → گروه خروجی (direct/proxy/WAN خاص/VPN) و تولید nftables/pbr/mwan3 rule بدون تداخل mark؛ تست واحد روی خروجی تولیدشده و تست یکپارچه در netns.
7. **یکپارچه‌سازی mwan3:** تولید کانفیگ mwan3 از مدل HomeNet (interface/member/policy/rule، health-check چندهدفه، sticky برای HTTPS) و هندل رویداد up/down برای ری‌استارت تونل VPN و به‌روزرسانی endpoint. تست: شبیه‌سازی رویداد hotplug در QEMU.
8. **SQM تطبیقی:** اندازه‌گیری نرخ واقعی هر WAN (iperf/speedtest سبک)، محاسبهٔ سقف 85–95٪، تولید UCI `sqm` با CAKE و overhead درست بر اساس نوع لینک (PPPoE/سلولی/اترنت)، و هشدار تعارض flow offloading. تست: محاسبات واحد + snapshot UCI.
9. **WireGuard/OpenVPN:** import فایل `.conf` و `.ovpn` به UCI، zone و kill-switch، watchdog endpoint، و سیاست pbr برای هر دستگاه/دامنه. تست: fixture فایل‌ها + snapshot UCI/firewall.
10. **بودجهٔ منابع و پروفایل سبک:** بنچمارک RAM/فلش/CPU هر هسته با geo سبک و کامل در QEMU با سقف 128/256MB؛ خروجی جدول و تصمیم «پروفایل مودم ضعیف» (یک هسته، بدون UPX، geo فقط ir). این وظیفه روی سخت‌افزار واقعی فقط با مجوز جدا انجام شود.
11. **پنل فارسی:** صفحات نودها/اشتراک/گروه‌ها/قوانین ایران/per-device با RTL کامل، بر اساس مدل داخلی وظایف ۲ تا ۶؛ بدون وابستگی به LuCI (یا به‌صورت LuCI app با ترجمهٔ fa مثل PassWall2). تست: اسکرین‌شات/رندر در مرورگر آزمایشی.
12. **امنیت نصب:** repository امضاشدهٔ apk/opkg برای بسته‌های HomeNet OS و حذف هر مسیر `--allow-untrusted`/`curl | sh` از مستندات نصب. تست: نصب در ایمیج تمیز QEMU فقط با کلید عمومی پروژه.
