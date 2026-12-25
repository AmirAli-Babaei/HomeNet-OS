# روترهای VPN جهانیِ سفر/خانه — تحقیق عمیق برای HomeNet OS

> تاریخ: ۲۰۲۶-۱۲-۲۵ (تهران) | نوع: **تحقیق فقط — بدون نوشتن در GitHub، بدون دست‌کاری سخت‌افزار**
> برچسب‌ها: **[تأییدشده]** = از صفحه رسمی سازنده که مستقیم باز شد یا دیتاشیت رسمی؛ **[ادعای سازنده]** = عدد throughput سازنده در تست محلی؛ **[گزارش ثالث/قیمت لحظه‌ای]** = قیمت/بنچمارک سایت ثالث در دسامبر ۲۰۲۶، قابل تغییر.
> قیمت‌ها USD و بدون مالیات/ارسال‌اند مگر خلافش گفته شود. سرعت VPN تقریباً همیشه «حداکثر محلیِ کلاینت» است، نه سرعت واقعی اینترنت/VPN تجاری.

## خلاصه اجرایی

بازار سه لایه دارد: **(۱) سفرِ جیبی OpenWrt** (GL.iNet: ۳۰ تا ۱۶۰ دلار)، **(۲) روتر خانگی Wi‑Fi با VPN policy** (ASUS Merlin/VPN Fusion، TP‑Link Archer، Synology SRM: ۸۰ تا ۵۰۰ دلار)، **(۳) گیت‌وی سیمیِ فایروال** (Firewalla، Protectli+OPNsense/pfSense، Netgate/pfSense Plus، TP‑Link Omada ER605: ۵۵ تا ۹۷۹+ دلار، معمولاً بدون Wi‑Fi).
هیچ‌کدام هم‌زمان این چهار را ندارند: متن‌باز کامل + چند WAN سلولیِ واقعی (دو سیم/دو مودم) + پنل فارسی بومی + استفاده مجدد از مودم‌های موجود کاربر (D5H‑EA62 / ZLT X28). همین شکاف، تمایز HomeNet OS است — اما امروز HomeNet فقط **LAB_ONLY** است: نمونه آزمایشگاهی/QEMU، بدون فریم‌ور تأییدشده و بدون WAN واقعیِ اثبات‌شده. نباید با اعداد GL.iNet/Firewalla مقایسه عملکردی شود.

---

## ۱) GL.iNet — کامل‌ترین خط سفر/خانه مبتنی بر OpenWrt

**ماهیت:** فریم‌ور اختصاصی روی OpenWrt (اغلب پایه قدیمی‌تر 21.02/23.05 + کرنل vendor) با LuCI، SSH روت، opkg؛ پنل ساده GL + اپ موبایل. نه کاملاً متن‌بازِ upstream، نه کاملاً بسته. AdGuard Home، DoH/DoT، VPN server+client هم‌زمان، cascading، Tailscale toggle در مدل‌های جدید [گزارش ثالث].
منابع: https://www.gl-inet.com/en-eu/products/gl-mt3000 ، https://computingforgeeks.com/best-travel-router-wireguard-tailscale/ ، https://in-right.com/products/gl-inet/

| مدل | سخت‌افزار [تأییدشده/گزارش] | Wi‑Fi / پورت | VPN [ادعای سازنده] | قیمت |
|---|---|---|---|---|
| **Mango GL‑MT300N‑V2** | MT7628NN 580MHz، RAM 128MB DDR2، Flash 16MB NOR — https://docs.gl-inet.com/router/en/3/specification/gl-mt300n-v2/ | فقط 2.4GHz N300، 2×100M | WireGuard ~25–50، OpenVPN ~25 Mbps | $29.99 |
| **Beryl AX GL‑MT3000** | MT7981B دوهسته 1.3GHz، 512MB DDR4، 256MB NAND [تأییدشده: صفحه رسمی] | AX3000 (574+2402)، WAN 2.5G + LAN 1G، USB3، USB‑C PD | WG 300 / OVPN 150 Mbps کلاینت، 30+ سرویس | $98.99 / €103.71 |
| **Slate AX GL‑AXT1800** | IPQ6000 چهارهسته 1.2GHz، 512MB، 128MB NAND | AX1800 (600+1200)، 3×1G | WG ~500–550 / OVPN ~120–500 (اختلاف منبع!) | $119.99 |
| **Flint GL‑AX1800 / Flint 2 GL‑MT6000** | Flint2: مدیاتک چهارهسته 2.0GHz، 1GB، 8GB eMMC — https://www.gl-inet.com/en-us/pages/gl-mt6000?country=US | Flint2 AX6000، 2×2.5G+4×1G | Flint2 WG 900 / OVPN ~250–880 (با DCO بالاتر) | Flint2 $169.99؛ Flint3 Wi‑Fi7 $209.99 |
| **Brume 2 GL‑MT2500A / Brume 3** | Brume2 هم‌خانواده Beryl AX ولی 1GB/8GB eMMC؛ بدون Wi‑Fi | 2.5G WAN+1G LAN | Brume2 WG 355/OVPN150؛ Brume3 ادعای WG 1100 | Brume2 ~$77.99–89.99؛ Brume3 $129.99 |

- **پروتکل‌ها:** WireGuard + OpenVPN کلاینت/سرور، در مدل‌های جدید Tailscale؛ IPsec معمولاً محور نیست.
- **Multi‑WAN/Failover:** در پنل: Ethernet WAN + repeater Wi‑Fi + USB tether + دانگل 4G/5G با اولویت/failover و در برخی مدل‌ها load‑balance؛ اما سفرها فقط ۱–۲ پورت دارند — «چند WAN» بیشتر نرم‌افزاری/تترینگ است تا چند پورت WAN واقعی. Flint/Brume برای خانه مناسب‌ترند.
- **Policy per‑device:** VPN policy بر اساس MAC/IP/شبکه مهمان (بسته به فریم‌ور)، kill‑switch (در Slate کلید سخت‌افزاری گزارش شده)، DNS رمزنگاری‌شده. به دانه‌بندی pfSense نیست.
- **UX:** بهترینِ کلاس سفر: راه‌اندازی هتل/captive‑portal، toggle VPN، QR. نقطه ضعف: پایه OpenWrt قدیمی، وابستگی به آپدیت vendor، سابقه رخداد ابری (گزارش ثالث نوامبر ۲۰۲۶) — برای HomeNet درس: آپدیت امضاشده + بدون وابستگی ابری اجباری.
- **باز/بسته:** نیمه‌باز. درس کلیدی: کاربر «OpenWrt» می‌خرد ولی تجربه GL را می‌خواهد؛ پنل ساده روی هسته باز.

## ۲) Firewalla — گیت‌وی امنیتی اپ‌محور، بسته

منبع اصلی [تأییدشده]: https://help.firewalla.com/hc/en-us/articles/360010465893-Guide-How-to-Choose-between-Different-Firewalla-Security-Gateways

| مدل | CPU/RAM | پورت | Packet processing* | WG / OVPN [ادعای سازنده] | قیمت رسمی |
|---|---|---|---|---|---|
| Purple SE | ARM چهارهسته / 2GB | 2×1G، بدون Wi‑Fi | 500 Mbps | 220 / 60 | $299 |
| Orange | ARM چهارهسته / 2GB | 2×2.5G + Wi‑Fi 7 | 2 Gbps | 350 / 100 | $399 |
| Gold SE | ARM چهارهسته / 4GB | 2×2.5G+2×1G | 2 Gbps | 350 / 100 | $559 |
| Gold Plus | Intel چهارهسته AES‑NI / 4GB | 4×2.5G | 5 Gbps با LAG | 500 / 120 | $699 |
| Gold Pro | Intel چهارهسته / 8GB | 2×10G+2×2.5G | 10 Gbps | 2000 / 500 | $979 |

\* IDS/IPS کامل + ۳ منطقه مسدود + لیست ۱۰۰۰تایی، LAN↔WAN DHCP [تأییدشده: تعریف خود Firewalla]. PPPoE کندتر است.

- **VPN:** سرور OpenVPN/WireGuard/AmneziaWG (بتا)، کلاینت OpenVPN/WG/AnyConnect/AmneziaWG، site‑to‑site (Gold: ۱۰، Pro: ۲۰، Purple/Orange: ۱)، ۵ کلاینت VPN فعال هم‌زمان (Pro: ۱۰). بدون اشتراک برای سخت‌افزار فیزیکی [تأییدشده].
- **Multi‑WAN:** Gold: چند WAN اترنتی + load‑balance/failover + LAG 802.3ad؛ Purple/Orange: Wi‑Fi+Ethernet؛ Purple SE: فقط Wi‑Fi SD+Ethernet. Policy‑based routing برای WAN و VPN در همه.
- **Per‑device:** نقطه قوت: گروه دستگاه، کاربر، rule دامنه/دسته/اپ، قرنطینه دستگاه جدید، Active Protect، Geo‑IP (Gold نامحدود، Purple: ۱۰ کشور)، VLAN (Gold نامحدود، Purple حداکثر ۵)، Smart Queue FQ‑CoDel/CAKE.
- **UX:** اپ موبایل برای ستاپ **اجباری**، MSP وب برای چند دستگاه؛ ابر AWS آمریکا برای ارتباط اپ/آپدیت/threat intel [تأییدشده]. بدون AP خارجی در Gold/Purple Wi‑Fi ندارید.
- **باز/بسته:** بسته (Linux زیرین + SSH/Docker ممکن، ولی محصول/ابر/قوانین بسته). درس: UX و «دستگاه‌محوری» می‌فروشد، نه پروتکل؛ اما وابستگی ابری/اپ برای کاربر ایرانی ریسک است.

## ۳) Protectli Vault — سخت‌افزار خنثی برای OPNsense/pfSense

منابع: https://privacygear.nl/en/reviews/protectli-vault-review/ ، https://productbible.com/blog/best-mini-pcs-for-opnsense-pfsense ، https://cyberguardnet.com/protectli-vault-fw4b-4-port-firewall/?utm_source=rss&utm_medium=rss&utm_campaign=protectli-vault-fw4b-4-port-firewall

| مدل | CPU | پورت Intel | RAM/ذخیره | قیمت [گزارش ثالث] |
|---|---|---|---|---|
| V1210 | N5105 چهارهسته | 2×2.5GbE I226‑V | 4GB، eMMC+M.2 | $349 |
| V1410 | N5105 | 4×2.5GbE I226‑V | 8GB لحیم‌شده، 32GB eMMC+NVMe | ~$480 |
| VP2430e | N150 چهارهسته تا 3.6GHz | 4×2.5GbE I226‑V | اسلات DDR5 تا 64GB، NVMe، coreboot | $419 barebone |
| VP2440e | N150 | 2×10G SFP+ X710 + 2×2.5G | DDR5، NVMe | ~$499–540 barebone |

فن‌لس، بدون Wi‑Fi عملی (ماژول M.2 هست ولی BSD پشتیبانی ضعیف)، اسلات LTE/5G در برخی. تست VPN منتشرشده Protectli روی OPNsense برای V1410: WG ~2180 / OVPN ~1020 Mbps در site‑to‑site iPerf3 [ادعای سازنده از طریق ثالث] — با خط واقعی اشتباه نشود.
- **نرم‌افزار:** خودتان OPNsense (متن‌باز) یا pfSense CE/Plus نصب می‌کنید؛ Protectli می‌تواند OPNsense پیش‌نصب بفرستد. یعنی UX = UX آن OS.
- **باز/بسته:** سخت‌افزار بسته ولی استاندارد x86 + coreboot در Pro؛ نرم‌افزار انتخابی و عمدتاً باز. درس: جداسازی سخت‌افزار از OS اعتماد می‌سازد؛ HomeNet هم باید روی سخت‌افزار متنوع (x86/QEMU/D5H/X28) یک هسته داشته باشد.

## ۴) Netgate / pfSense Plus — مرجع متن‌بازِ تجاری‌شده

منبع [تأییدشده]: https://www.netgate.com/appliances

| مدل | CPU/RAM | پورت | فایروال iPerf3 / IPsec [ادعای سازنده] | قیمت |
|---|---|---|---|---|
| 1100 | ARM A53 دوهسته 1.2GHz / 1GB | 3×1G سوئیچ‌شده | 607 / 247 Mbps | $289 |
| 2100 | A53 دوهسته / 4GB | 1×1G combo + 4×1G | 964 / 254 | $599 |
| 4200 | Atom C1110 چهارهسته / 4GB LPDDR5 | 4×2.5G غیرسوئیچی | 8.61G / 3.20G | $829 |
| 6100 | Atom C3558 QAT / 8GB | 2×10G SFP+ + 4×2.5G + 2×1G | 9.93G / 1.77G | $1,499 |

pfSense Plus + آپدیت مادام‌العمر + TAC Lite روی دستگاه؛ مدل‌های ARM فقط Plus (نه CE). VPN: IPsec، OpenVPN، WireGuard (پکیج/هسته بسته به نسخه). Multi‑WAN کلاسیک و کامل: gateway group با tier، trigger بر اساس loss/latency/down، load‑balance هم‌tier، failover ناهم‌tier، policy routing با rule فایروال، CARP/pfsync برای HA دو دستگاه — https://pfsense-docs.netlify.app/routing/multi-wan.html و معادل OPNsense: https://docs.opnsense.org/manual/how-tos/multiwan.html
- **Per‑device:** هر rule با source IP/alias/VLAN → gateway/VPN خاص؛ قدرتمندترین و در عین حال پیچیده‌ترین.
- **UX:** وب GUI متراکمِ ادمین شبکه؛ برای کاربر خانگی فارسی‌زبان بدون آموزش، دیوار است.
- **باز/بسته:** pfSense CE باز، Plus بسته/تجاری؛ OPNsense فورک بازتر. درس: مدل tier/trigger/health‑check (dpinger) استاندارد طلایی multi‑WAN است؛ HomeNet باید همین مدل ذهنی را با زبان ساده فارسی عرضه کند، نه اینکه از صفر اختراع کند.

## ۵) ASUS + Merlin / VPN Fusion — بهترین روتر خانگی Wi‑Fi با policy

منابع: https://www.asus.com/ca-en/networking-iot-servers/wifi-routers/all-series/filter?Series=ASUS-Gaming-Routers ، https://wiki.365finds.com/en/articles/vpn-run-05eb047ec3d049b09e53dbb0ef59f0df/ ، https://www.venclikovi.com/best-vpn-routers-2026-asus-merlin-pfsense-wireguard/

- **مدل‌های مرجع:** RT‑AX86U Pro (چهارهسته 2.0GHz BCM4912، 1GB RAM، AX5700، 2.5G configurable، $239.99 فروشگاه ASUS کانادا [گزارش])، RT‑AX88U Pro ($319.99)، RT‑BE88U (2.6GHz، 2GB، Wi‑Fi7 BE7200، dual 10G + quad 2.5G، $359.99–499.99). Dual WAN + WAN aggregation + دانگل LTE در مشخصات رسمی.
- **تمایز نام‌ها:** فریم‌ور رسمی = **VPN Fusion**؛ Merlin (شخص ثالث) = **VPN Director**. هر دو: پروفایل WireGuard/OpenVPN وارد کن، دستگاه‌ها را per‑device به تونل بچسبان، بقیه مستقیم بروند. پیش‌شرط عملی: IP ثابت DHCP برای هر دستگاه، kill‑switch، مراقبت DNS leak. WireGuard رسمی از 3.0.0.4.388.23000 روی سری AX؛ Merlin از 388.1.
- **سرعت [گزارش ثالث]:** RT‑AX86U Pro WG ~520 / OVPN ~215؛ BE88U/GT‑AX6000 WG ~680–740. فعال‌شدن VPN شتاب سخت‌افزاری NAT را برای IPهای تونل‌شده دور می‌زند.
- **Multi‑WAN:** Dual WAN failover/load‑balance رسمی، ولی سیاست‌گذاری‌اش به عمق pfSense نیست و با VPN Director ترکیبش ظریف است.
- **باز/بسته:** ASUSWRT بسته؛ Merlin نیمه‌بازِ جامعه روی باینری‌های Broadcom. درس UX: «کارت پروفایل + تیک دستگاه» (Fusion) برای کاربر خانگی از «جدول ip rule» (Director/pfSense) برنده است — پنل فارسی HomeNet باید همین الگو را بگیرد و جزئیات را در حالت پیشرفته نشان دهد.

## ۶) TP‑Link — ارزان و گسترده: Archer (خانه) + Omada ER605 (سیمیِ کسب‌وکار)

منابع: https://gizmopc.com/best-router-with-vpn-under-150/ ، https://www.bpctech.com.au/product/er605-tp-link-omada-er605-safestream-gigabit-multi-wan-vpn-router.html

- **Archer BE230** ($89.99): Wi‑Fi7 BE3600، چهارهسته 2.0GHz، 2×2.5G، کلاینت/سرور WireGuard/OpenVPN/PPTP/L2TP. **Archer AX55 Pro** ($79.99): مشابه + 2.5G. تست مستقل VPN پیدا نشد [گزارش ثالث] — اعداد سرعت منتشر نمی‌شوند.
- **Omada ER605 v2** ($54.99–64.99 / ~€73): 5×1G (تا 3 WAN اترنت + USB LTE برای بکاپ)، RAM 256MB، load‑balance بر اساس نسبت پهنای باند، IPsec تا 20 تونل، OpenVPN/WireGuard (ادعای TP‑Link: WG 82.62، IPsec ~251–261، OVPN 15.90 Mbps — بسیار کند)، policy‑based routing، مدیریت Omada SDN ابری/کنترلر یا standalone. بدون Wi‑Fi.
- **Per‑device:** Archer: انتخاب دستگاه برای VPN client در مدل‌های جدید (محدودتر از ASUS)؛ ER605: policy routing بر اساس IP/شبکه، نه تجربه مصرف‌کننده.
- **باز/بسته:** کاملاً بسته؛ ارزشش قیمت و دسترس‌پذیری است. درس: ER605 نشان می‌دهد multi‑WAN ارزان بدون VPN سریع و بدون پنل خوب، کالای نیمه‌کاره است؛ HomeNet نباید فقط «چند WAN» بفروشد.

## ۷) Synology RT — پنل شبیه NAS، VPN قدیمی‌تر

منابع: https://www.synology.com/en-sg/company/news/article/RT6600ax ، https://www.windowscentral.com/synology-rt6600ax-review ، https://routermag.com/routers/synology-rt6600ax/

- **RT6600ax** ($299.99): چهارهسته 1.8GHz، 1GB DDR3، Wi‑Fi6 سه‌باند AX6600 (600+4800+1200، باند 5.9GHz)، 1×2.5G WAN/LAN + 1×1G WAN + 3×1G LAN، Dual WAN، SRM 1.3، تا ۵ شبکه جدا/۱۵ SSID، Safe Access، Threat Prevention.
- **RT2600ac** (~$180، قدیمی‌تر): Wi‑Fi5 ولی همان SRM/VLAN/QoS.
- **VPN:** قوتش **سرور** است: VPN Plus شامل SSL VPN، WebVPN، Site‑to‑Site، Remote Desktop + OpenVPN/L2TP‑IPsec/PPTP/SSTP. کلاینت خروجی: PPTP/OpenVPN/L2TP — **WireGuard کلاینت محور نیست** (در منابع بررسی‌شده دیده نشد؛ ادعای نبودِ مطلق نمی‌کنیم). برای «همه خانه از VPN تجاری رد شود» از GL/ASUS عقب است.
- **UX:** SRM دسکتاپ‌مانند شبیه DSM، DS Router اپ؛ بهترین حس «سیستم‌عامل» بین روترهای خانگی بسته.
- **باز/بسته:** بسته. درس: پنل دسکتاپ‌مانند + شبکه‌های جدا با نام انسانی (IoT/مهمان/کار) الگوی خوبی برای پنل فارسی است.

---

## ماتریس ویژگی‌ها

| معیار | GL.iNet | Firewalla Gold | Protectli+OPNsense | Netgate pfSense+ | ASUS Merlin/Fusion | TP‑Link Archer/ER605 | Synology RT | **HomeNet OS (هدف)** |
|---|---|---|---|---|---|---|---|---|
| قیمت ورودی | $30–170 | $299–979 | $349–540+AP | $289–829 | $240–500 | $55–90 | $180–300 | نرم‌افزار رایگان؛ سخت‌افزار موجود کاربر |
| Wi‑Fi داخلی | بله (جز Brume) | نه (جز Orange) | نه | نه | بله، قوی | Archer بله / ER605 نه | بله | وابسته به D5H/X28/AP |
| WireGuard کلاینت/سرور | بله/بله | بله/بله | بله/بله | بله/بله | بله/بله | بله/بله (ER605 کند) | ضعیف/بله (SSL) | هدف: بله/بله |
| OpenVPN | بله | بله | بله | بله | بله | بله | بله | هدف: بله |
| IPsec site‑to‑site | محدود | از مسیر VPN | بله | بله قوی | محدود | ER605 بله | بله | بعداً |
| Multi‑WAN واقعی | تتر/ریپیتر+۱ پورت | Gold بله | بله (پورت آزاد) | بله مرجع | Dual WAN | ER605 تا 3 WAN | Dual WAN | **هدف اصلی: چند WAN سلولی+اترنت** |
| Failover+Load‑balance | پایه | بله | بله tier | بله tier | پایه | بله ER605 | failover | هدف: tier ساده فارسی |
| Policy per‑device | متوسط | عالی (گروه/کاربر) | عالی (rule) | عالی (rule) | عالی (کارت دستگاه) | متوسط | شبکه‌محور | هدف: کارت دستگاه فارسی |
| پنل | ساده EN | اپ موبایل EN | ادمینی EN | ادمینی EN | خوب EN | متوسط | دسکتاپ‌مانند EN | **فارسی/انگلیسی بومی RTL** |
| متن‌باز | نیمه (OpenWrt) | بسته | OS باز | CE باز/Plus بسته | Merlin نیمه | بسته | بسته | **باز** |
| وابستگی ابر | اختیاری | زیاد | هیچ | هیچ | کم | Omada اختیاری | کم | **هیچ (محلی‌اول)** |
| سلولی داخلی | مدل‌های Spitz/Mudi جدا | نه | اسلات ماژول | نه | دانگل | دانگل USB | دانگل | **D5H‑EA62 / X28 موجود** |
| وضعیت اثبات | محصول بالغ | محصول بالغ | محصول بالغ | محصول بالغ | محصول بالغ | محصول بالغ | محصول بالغ | **LAB_ONLY — اثبات‌نشده** |

## تمایز HomeNet OS — صادقانه

**برنده نیستیم در:** سرعت VPN اثبات‌شده، Wi‑Fi، بلوغ فایروال، پشتیبانی، گواهی، دسترس‌پذیری خرید. GL.iNet Flint2 با $170 و Firewalla Gold SE با $559 امروز هر دو از HomeNet «محصول‌تر»اند.
**می‌توانیم برنده باشیم در:**
1. **چند WAN سلولیِ درجه‌یک:** ترکیب دو مودم/دو سیم (D5H‑EA62 + ZLT X28 یا تتر گوشی) با failover/load‑balance/bonding واقعی، سهمیه/QoS per‑WAN و پایش سلولی — جایی که بقیه یا دانگل فرعی دارند یا اصلاً سلولی ندارند.
2. **پنل فارسی RTL بومی** با الگوی ASUS Fusion (کارت پروفایل+تیک دستگاه) و نام‌های انسانی Synology، روی مدل ذهنی pfSense (tier/trigger) — بدون ترجمه ماشینیِ منوی ادمینی.
3. **متن‌باز و محلی‌اول:** بدون ابر اجباری Firewalla/Omada، بدون قفل Plus، قابل حسابرسی، آپدیت امضاشده.
4. **استفاده مجدد از سخت‌افزار موجود** در ایران، جایی که خرید GL/Firewalla/Netgate گران/محدود است (حتی GL.iNet دسته سلولی را برای ایران محدود اعلام می‌کند [تأییدشده: صفحه Beryl AX]).
5. **Policy یکپارچه:** دستگاه ← (WAN یا VPN یا مستقیم) + DNS + سهمیه، در یک کارت — نه سه منوی جدا.

**قید LAB_ONLY:** تا وقتی فریم‌ور روی D5H/X28 با WAN واقعی، failover اندازه‌گیری‌شده و recovery اثبات نشده، هر ادعای برابری با جدول بالا ممنوع است. اعداد این سند «هدف طراحی» نیستند؛ سقف بازارند.

## تسک‌های کدنویسی پیشنهادی (با معیار پذیرش)

1. **مدل داده Policy یکپارچه (Device→Egress)** — موجودیت DeviceGroup، EgressProfile (WAN/VPN/Direct)، Rule با اولویت. پذیرش: تست واحد برای تعارض دو rule، حذف پروفایلِ در حال استفاده، و خروجی deterministic به nftables/ip‑rule در QEMU؛ بدون اعمال روی سخت‌افزار واقعی.
2. **موتور Health‑Check چندWAN (الگوی dpinger)** — probe چند مقصد per‑WAN، آستانه loss/latency/down، hysteresis ضد flapping. پذیرش: شبیه‌سازی قطعی/افت کیفیت در netns/QEMU، failover زیر آستانه زمانیِ تعریف‌شده در تست، لاگ رویداد فارسی/انگلیسی، عدم failover با یک probe ناموفق.
3. **Gateway Group ساده (tier فارسی)** — «اصلی/پشتیبان/تقسیم بار» روی tierهای pfSense‌مانند. پذیرش: سه سناریوی تست (failover، load‑balance هم‌tier، policy مهمان روی WAN ارزان) با جدول روتینگ مورد انتظار snapshot.
4. **کارت VPN Fusion‌مانند در پنل** — ساخت پروفایل WireGuard/OpenVPN با import فایل، تیک دستگاه‌ها، kill‑switch، تست DNS leak. پذیرش: تست UI فارسی RTL + انگلیسی، خطای فایل نامعتبر بدون اعمال نیمه‌کاره، kill‑switch در قطع تونل ترافیک دستگاه منتخب را ببندد (تست QEMU).
5. **واردکننده کانفیگ WireGuard/OpenVPN + اعتبارسنجی** — parse امن، رد کلید/endpoint نامعتبر، ماسک‌کردن secret در لاگ/API. پذیرش: fuzz/تست منفی، هیچ secret در خروجی تست و لاگ، round‑trip بدون تغییر معنایی.
6. **داشبورد سلولی D5H/X28 (فقط خواندنی، LAB_ONLY)** — نمایش RSRP/RSRQ/SINR/باند/اپراتور از منبع شبیه‌سازی‌شده/ثبت‌شده، با برچسب واضح «داده آزمایشگاهی». پذیرش: بدون ادعای خواندن از سخت‌افزار واقعی، fixture تست، حالت نبود داده بدون کرش.
7. **سهمیه و QoS per‑WAN/per‑Device** — شمارنده مصرف، سقف ماهانه، هشدار ۸۰٪، صف‌بندی پایه. پذیرش: تست شمارنده در ریستارت سرویس (پایداری)، عدم شمارش دوباره، اعمال سقف فقط روی گروه هدف.
8. **آپدیت امضاشده + Recovery Gate** — بررسی امضا/هش، rollback، جلوگیری از اعمال روی مدل ناشناخته. پذیرش: بسته دست‌کاری‌شده رد شود، قطع برق شبیه‌سازی‌شده به وضعیت سالم برگردد، هیچ مسیر فلش سخت‌افزار واقعی در این تسک فعال نشود.
9. **ماتریس رقیب زنده در ریپو (docs)** — همین جدول به‌صورت داده ساخت‌یافته با تاریخ و منبع هر سلول. پذیرش: validator لینک/تاریخ/برچسب verified‑vs‑claim؛ سلول بدون منبع CI را قرمز کند.

## منابع (URLهای استفاده‌شده)

- GL.iNet Beryl AX رسمی: https://www.gl-inet.com/en-eu/products/gl-mt3000
- GL.iNet Mango مشخصات: https://docs.gl-inet.com/router/en/3/specification/gl-mt300n-v2/
- GL.iNet Flint 2: https://www.gl-inet.com/en-us/pages/gl-mt6000?country=US
- مقایسه سفر GL.iNet: https://computingforgeeks.com/best-travel-router-wireguard-tailscale/
- بررسی خط GL.iNet و قیمت‌ها: https://in-right.com/products/gl-inet/
- Firewalla راهنمای رسمی انتخاب: https://help.firewalla.com/hc/en-us/articles/360010465893-Guide-How-to-Choose-between-Different-Firewalla-Security-Gateways
- Protectli Vault: https://privacygear.nl/en/reviews/protectli-vault-review/
- Protectli مدل‌های جدید: https://productbible.com/blog/best-mini-pcs-for-opnsense-pfsense
- Protectli تست VPN: https://cyberguardnet.com/protectli-vault-fw4b-4-port-firewall/?utm_source=rss&utm_medium=rss&utm_campaign=protectli-vault-fw4b-4-port-firewall
- Netgate appliances رسمی: https://www.netgate.com/appliances
- pfSense Multi‑WAN: https://pfsense-docs.netlify.app/routing/multi-wan.html
- OPNsense Multi‑WAN: https://docs.opnsense.org/manual/how-tos/multiwan.html
- ASUS قیمت/مدل‌ها: https://www.asus.com/ca-en/networking-iot-servers/wifi-routers/all-series/filter?Series=ASUS-Gaming-Routers
- ASUS VPN Fusion در برابر Merlin Director: https://wiki.365finds.com/en/articles/vpn-run-05eb047ec3d049b09e53dbb0ef59f0df/
- ASUS سرعت VPN گزارش‌شده: https://www.venclikovi.com/best-vpn-routers-2026-asus-merlin-pfsense-wireguard/
- TP‑Link Archer/ER605: https://gizmopc.com/best-router-with-vpn-under-150/
- TP‑Link ER605 مشخصات: https://www.bpctech.com.au/product/er605-tp-link-omada-er605-safestream-gigabit-multi-wan-vpn-router.html
- Synology RT6600ax رسمی: https://www.synology.com/en-sg/company/news/article/RT6600ax
- Synology RT6600ax بررسی/مشخصات: https://www.windowscentral.com/synology-rt6600ax-review
- Synology RT6600ax مشخصات VPN: https://routermag.com/routers/synology-rt6600ax/
