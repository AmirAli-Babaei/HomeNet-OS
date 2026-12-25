# تحقیق دور سوم: نمونه‌های مشابه — ایندکس

- تاریخ: 2026-12-25
- دامنه: فقط نمونه‌های مشابه/محصولات رقیب، عمیق‌تر از دورهای قبل. فقط تحقیق؛ بدون نوشتن در GitHub و بدون تماس با سخت‌افزار.
- هر سند: ماتریس ویژگی/قیمت، منابع با URL، برچسب تأییدشده/ادعای فروشنده/نامشخص، تمایز HomeNet OS و وظایف کدنویسی با معیار پذیرش.

## اسناد

| سند | موضوع | خطوط |
|---|---|---|
| [IRAN_PANELS_FA.md](IRAN_PANELS_FA.md) | پنل‌ها و فروشندگان ایرانی VPN روی مودم/روتر | 266 |
| [GLOBAL_VPN_ROUTERS_FA.md](GLOBAL_VPN_ROUTERS_FA.md) | روترهای VPN سفر/خانه جهانی | 178 |
| [OPENWRT_PANELS_FA.md](OPENWRT_PANELS_FA.md) | پنل‌های پروکسی OpenWrt | 201 |
| [MULTIWAN_PRODUCTS_FA.md](MULTIWAN_PRODUCTS_FA.md) | محصولات multi-WAN و bonding | 218 |
| [CELLULAR_MODEM_PROJECTS_FA.md](CELLULAR_MODEM_PROJECTS_FA.md) | پروژه‌های فریمور سفارشی مودم سلولی | 187 |

مجموع: 1050 خط سند تخصصی + این ایندکس.

## جمع‌بندی راهبردی

1. **رقیب مستقیم ایران WRTPro است**: تنها پنل فارسی محصولی مستند برای مودم سیم‌کارتی، لایسنس یک‌باره ۵ میلیون تومان قفل‌شده به یک دستگاه، روی Google WiFi و DWR-2000M و D5H-EA62؛ ZLT فعلاً فروخته نمی‌شود. صرف «پنل فارسی + v2ray» تمایز نیست.
2. **هیچ رقیبی ترکیب ما را ندارد**: متن‌باز/قابل ممیزی + multi-WAN سلولی واقعی + پنل فارسی RTL بومی + استفاده از D5H-EA62/ZLT X28 موجود + بدون قفل لایسنس. اما امروز LAB_ONLY هستیم و در سرعت/بلوغ/Wi-Fi از بازار عقبیم؛ اعداد بازار سقف‌اند نه ادعای برابری.
3. **bonding واقعی همیشه نقطه بازترکیب می‌خواهد** (Peplink/Speedify/OpenMPTCProuter) و MPTCP روی کرنل 4.19 هدف نیست. مسیر درست: failover/load-balance/policy درجه‌یک و صادقانه بدون VPS، بعد bonding اختیاری با hub کاربر از تونل userspace.
4. **XHTTP تمایز پروتکلی است**: در Xray و mihomo هست، در sing-box upstream نیست؛ TUIC/Hysteria2 برعکس. هیچ پنل/هسته‌ای به‌تنهایی کافی نیست؛ معماری چند‌هسته‌ای با مدل نرمال اشتراک لازم است. هیچ پنل OpenWrt محور WAN ندارد — فرصت ما سیاست یکپارچه WAN×پروکسی×دستگاه است.
5. **D5H-EA62 همچنان LAB_ONLY**: هیچ مدرک روت/OpenWrt/ریکاوری مخصوص این مدل نیست و چیپست در منابع متناقض است (T750 در برابر Snapdragon X55). X28 و DWR-2000M A3 مراجع همان معماری با OpenWrt userspace و فلشر A/B هستند؛ شواهدشان به D5H تعمیم داده نمی‌شود.
6. **الگوهای UX قابل برداشت**: کارت پروفایل + تیک دستگاه (ASUS VPN Fusion)، gateway-group و health-check پین‌شده (pfSense)، per-device/group policy (Firewalla)، سادگی سفر (GL.iNet).

## اولویت کدنویسی از این دور

- P0: مدل Policy یکپارچه Device→Egress (WAN/VPN/direct/block) با رفتار خرابی صریح.
- P0: health checker چندWAN پین‌شده به همان WAN + anti-flap.
- P0: مدل نرمال اشتراک چند‌هسته‌ای (Xray sidecar برای XHTTP، sing-box برای TUIC/Hysteria2).
- P1: داشبورد سلولی فقط‌خواندنی LAB_ONLY، سهمیه/QoS، کارت VPN Fusion‌مانند در پنل فارسی.
- P1: device-identity guard و مانیفست بکاپ برای دروازه‌های ریکاوری D5H.
