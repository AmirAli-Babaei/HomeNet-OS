# HomeNet OS — Phase 6C

**وضعیت کل مرحله PARTIAL.** زیرساخت NAT، علت و اصلاح Xray و تجمیع واقعی سه مسیر MPTCP با شواهد بسته و payload تأیید شدند. محصول Software Beta کامل هنوز تحویل نشده است.

## نتیجه NAT و Gateway

- overlay مستقل `lab/gateway-qemu/phase6c/nat.qcow2` با backing دیسک Phase 6B. اصل دیسک همان اندازه و زمان تغییر ثبت‌شده قبل از مأموریت دارد. سه snapshot قبلی محفوظ هستند.
- Launcher مستقل `lab/gateway-qemu/phase6c/launch.cjs` ابتدا overlay را از محیط rescue آفلاین آماده و سپس Debian را با QEMU user-mode NAT، بدون bridge یا host forwarding بوت می‌کند. حالت `--boot-only` از آماده‌سازی مجدد صرف‌نظر می‌کند. NIC با MAC آزمایشگاهی ثابت به namespace جدا منتقل می‌شود تا root namespace فقط loopback داشته باشد و guard اصلی بدون تغییر عمل کند. IPv6 خارجی در NAT عمداً خاموش است و فقط link-local دیده شد.
- DHCP در نسخه نخست probe با UDP قبل از پیکربندی IP شکست خورد. Frame DHCP لایه دوم در نسخه اصلاحی ACK واقعی دریافت کرد: 10.0.2.15/24، gateway=10.0.2.2 و DNS=10.0.2.3. مسیر و MAC در لاگ ثبت شده‌اند. پاسخ WAN داخلی `d5h 10.101.1.1` و وضعیت active سرویس gateway تأیید شدند.
- اجرای معمول sandbox: DNS و TCP عمومی timeout شدند و آزمون مستقیم میزبان EACCES داد. در اجرای مجاز خارج از محدودیت شبکه sandbox، DNS 61 بایت پاسخ A، TCP به example.com و HTTPS معتبر TLS1.3 با 932 بایت دریافت شدند. بنابراین مانع اجرای اولیه در لایه دسترسی محیط اجرا بود. مشاهده Registry در زمان آزمون ProxyEnable=0، فرایند V2RayN فعال، متغیر محیطی پروکسی موجود نبود. تست VM از socket مستقیم استفاده کرد؛ مسیر تونل میزبان و IP عمومی جداگانه احراز نشدند. هیچ تنظیم میزبان یا تجهیزات فیزیکی تغییر نکرد.
- در اجرای نهایی، SOCKS واقعی Xray با outbound Freedom نیز به example.com وصل شد و 932 بایت HTTPS معتبر تحویل داد. این مسیر عمومی مستقیم است. آزمایش VLESS/REALITY/XHTTP رمزنگاری‌شده جداگانه در همتای محلی مجازی اجرا شد.

## علت بنیادی Xray و اصلاح

پیش از تغییر، در topology مستقل بدون policy routing و در Gateway، سه حالت VLESS/XHTTP/REALITY، VLESS/XHTTP/TLS و VLESS/RAW/TLS پس از SOCKS-ready شکست خوردند. tcpdump روی هر دو طرف نشان می‌دهد درخواست HTTP از SOCKS فرستاده و ACK می‌شود، در تونل اتصال وجود دارد اما SYN از server Freedom به endpoint خصوصی 10.101.1.2:8081 صادر نمی‌شود. درخواست HTTP مستقیم به همان endpoint کنترل مثبت موفق است. لاگ دقیق Xray: `proxy/freedom: blocked target: tcp:10.101.1.2:8081, blackholing connection`.

در Xray 26.10.21 نام تنظیم معتبر `finalRules` است. فیلد `firewall` در مستند نسل جدید موجب اصلاح آزمون این نسخه نشد. بخش Freedom در سورس نسخه دقیق تأیید می‌کند inbound VLESS مقصدهای خصوصی را پیش‌فرض مسدود می‌کند و rule صریح پیش از پیش‌فرض بررسی می‌شود. اصلاح فقط اجازه TCP پورت 8081 و UDP پورت 5353 روی 10.101.1.2/32 در تست مربوطه است. `product/gateway/vpn_lab.py` استثنای محدود TCP را دارد و probe تشخیصی علاوه بر آن UDP/DNS را آزمایش می‌کند. تغییر حالت یا timeout انجام نشد.

هر شش ترکیب (سه transport/security در دو توپولوژی) پس از اصلاح HTTP proof و DNS مصنوعی UDP با 45 بایت پاسخ تونل را دریافت کردند. شواهد قبل و بعد tcpdump و لاگ مستقل بررسی شدند. TPROXY و VPN مدیریت‌شده پایدار، پروتکل OpenVPN، سرور خارجی VLESS و VPN failover هنوز تکمیل نشده‌اند.

- منبع دقیق نسخه: https://github.com/XTLS/Xray-core/blob/v26.10.21/infra/conf/freedom.go
- رفتار پیش‌فرض: https://github.com/XTLS/Xray-core/blob/v26.10.21/proxy/freedom/freedom.go

## True Bonding

Kernel MPTCP با socket protocol 262 در دو namespace مستقل، سه لینک veth مستقل با TBF ظرفیت‌های 2/3/4 Mbps و endpoint دور آزمایشگاهی اجرا شد. در اجرای 1797892531745، اندازه‌گیری فردی 1.937، 2.894، 3.849 Mbps و تجمیع یک اتصال 8.309 Mbps با 4,718,592 بایت تأییدشده توسط دریافت‌کننده بود. سه شمارنده TX مستقل 1,079,108، 1,697,638 و 2,228,764 بایت و `subflows_total:3` در ss ثبت شدند. اجرای 1797892779369 نیز 8.132 Mbps و 4,898,816 بایت تأیید کرد. این تجمیع یک اتصال MPTCP واقعی است، هنوز به مسیر forwarding سه WAN اصلی و کنترل داشبورد متصل نشده و آزمون ترکیب‌های دو لینک، UDP چندمسیره، تغییر ظرفیت، jitter، packet loss، failover و overhead کامل باقی هستند.

## ماتریس قابلیت

| بخش | وضعیت |
|---|---|
| Debian Gateway + NAT DHCP IPv4 + DNS + TCP + HTTPS | PASS |
| ترافیک واقعی WAN مجازی پایه و سرویس systemd | PASS |
| Xray TCP و UDP DNS در VLESS/REALITY/XHTTP، XHTTP/TLS، RAW/TLS | PASS در دو توپولوژی محلی |
| Xray SOCKS خارجی Freedom و HTTPS | PASS |
| MPTCP سه‌لینک یک اتصال و baseline مستقل | PASS در توپولوژی مستقل |
| IPv6 خارجی NAT | NOT TESTED، IPv6 در پروفایل خاموش است |
| Multi-WAN پایه، QoS پایه، Accounting و Firewall پایه | شواهد Phase 6B محفوظ، در Phase 6C فقط مسیر پایه بازآزمایی شد |
| VPN Manager پایدار، چند تونل، TPROXY، VPN per-device و failover | PARTIAL / NOT TESTED |
| QoS پیشرفته، DNS/Firewall zone، RBAC، device management و UI controls جدید | PARTIAL / NOT TESTED |
| اتصال Bonding به Core، WAN واقعی، پایداری طولانی و Firmware | NOT TESTED |

تست نرم‌افزاری قدیمی: 212 Node و 14 Python، مجموع 226 PASS؛ تست‌های تاریخی مرورگر و suiteهای واقعی guest سابق در این مرحله کامل بازآزمایی نشده‌اند. بازبینی مستقل انجام شد و علت Xray و تجمیع واقعی MPTCP را تأیید کرد. خطاهای اولیه و لاگ‌های قبل از اصلاح محفوظ‌اند. اجرای آزمایش qualification به‌صورت خودکار guest را خاموش می‌کند و deployment مستقیم به دیسک اصلی ممنوع است.

## اجرا و شواهد

- [Launcher](../../../lab/gateway-qemu/phase6c/launch.cjs) — `node lab/gateway-qemu/phase6c/launch.cjs`، یا `--boot-only` برای overlay آماده؛ اتصال خارجی در محیط اجرای محدود به مجوز شبکه ابزار نیاز دارد.
- [علت قبل از اصلاح](debian-1797892421166.log) و [شکست استفاده از فیلد نسخه نادرست و شواهد MPTCP](debian-1797892531745.log).
- [اولین اجرای کامل Xray اصلاح‌شده](debian-1797892671030.log)، [بوت موفق NAT و Xray](debian-1797892779369.log)، [شواهد نهایی NAT و SOCKS عمومی، Packet Capture و آزمون‌های شبکه](debian-1797892845523.log).
- [تست‌های Node](software-tests.txt)، [تست legacy](legacy-device-tests.txt)، [مشاهده وضعیت پروکسی](host-proxy-observation.json).
- [NAT probe](../../../lab/gateway-qemu/phase6c/nat-probe.py)، [Xray diagnostic](../../../lab/gateway-qemu/phase6c/vpn_lab_diag.py)، [آزمون bonding](../../../lab/gateway-qemu/phase6c/mptcp-check.py)، [اصلاح سورس Gateway](../../../product/gateway/vpn_lab.py).

گام بعدی، اتصال موتور MPTCP و VPN Manager به backend و پنل موجود و اجرای آزمون‌های failover، per-device و محدودیت شبکه است. هیچ نصب Firmware یا تغییر شبکه واقعی انجام نشده است.

اجرای نهایی 1797892845523: HN6C_PROBE_EXIT 0، شش Xray PASS، HN6C_XRAY_EXIT 0، MPTCP_AGGREGATION_VERIFIED (7.811 Mbps، 4,898,816 بایت)، HN6C_MPTCP_EXIT 0، Power down. بررسی qemu-img check بدون خطا و snapshot آزمایشگاهی phase6c-nat-xray-mptcp-verified ایجاد شد. سه snapshot اصلی مجدداً فهرست شدند.
