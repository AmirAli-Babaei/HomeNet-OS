# نقشه ترکیب فریمور نهایی HomeNet OS

- تاریخ: 2026-12-25
- روش: تحقیق دور چهارم در شش زیرسیستم موازی؛ اسناد جزئی کنار همین سندند:
  `VPN_PROXY_LAYER_FA.md`، `MULTIWAN_LAYER_FA.md`، `QOS_PARENTAL_LAYER_FA.md`،
  `CELLULAR_LAYER_FA.md`، `WIFI_MESH_LAYER_FA.md`، `UI_UPDATE_SECURITY_FA.md`
- هدف سخت‌افزار: کلاس D5H-EA62 / ZLT X28 (کرنل 4.19، حدود 1GB RAM/NAND)، وضعیت LAB_ONLY.
- اصل حاکم: بهترین نمونه هر لایه را الگو می‌گیریم و ترکیب می‌کنیم؛ کد اختصاصی رقیب کپی نمی‌شود،
  کامپوننت متن‌باز به‌صورت aggregation (پروسه جدا + تولید کانفیگ) می‌نشیند تا لایسنس‌ها تمیز بمانند.

## لایه‌ها و انتخاب نهایی

### 0. بیس
- OpenWrt با feed اختصاصی HomeNet و ImageBuilder؛ نه فورک.
- کنترل‌پلین و پنل فارسی RTL خودمان؛ LuCI فقط ابزار تعمیرکار در ایمیج بزرگ.

### 1. VPN/پروکسی (الگو: PassWall/HomeProxy/OpenClash/WRTPro)
- دو هسته جدا، فقط یکی فعال: sing-box پیش‌فرض (Hysteria2/TUIC/WireGuard/rule-set)،
  Xray تخصصی XHTTP/REALITY/Vision. mihomo هسته سوم نیست.
- رهگیری TPROXY پیش‌فرض، Redirect fallback، TUN سازگاری.
- پارس اشتراک ۱۰۰٪ محلی؛ مبدل عمومی ممنوع. داده ایران vendored و پین‌شده.
- لایسنس: sing-box GPL-3.0+شرط نام، Xray MPL-2.0، PassWall2 GPL-3.0، HomeProxy GPL-2.0.
- بودجه: ≤۴۹MB فشرده، ≤۲۲۰MB RAM یک هسته فعال، بدون UPX.

### 2. Multi-WAN (الگو: mwan3/Peplink/MikroTik PCC/pfSense)
- سه حالت جدا: Failover، Load-Balance per-flow، True Bonding per-packet؛ اسم مشترک ممنوع.
- پیش‌فرض بدون VPS: health چندهدفه k-از-n با hysteresis، fwmark+connmark+جدول جدا هر WAN،
  sticky فقط ترافیک حساس، flush گزینشی conntrack فقط WAN مرده.
- Bonding واقعی فقط با Hub/VPS کاربر؛ روی 4.19 تونل UDP userspace (glorytun BSD-2 نامزد اول)، نه MPTCP.
- ECMP خام محصول نیست.

### 3. QoS/سهمیه/والدین (الگو: CAKE/SQM/Firewalla/ASUS/MikroTik)
- CAKE روی هر WAN جدا (egress + IFB ingress، ۹۰–۹۵٪ نرخ خط، autorate برای سلولی).
- دو حالت: SQM انصاف per-host، یا Cap/Guarantee با HTB (limit-at/max-limit) + fq_codel.
- سهمیه nft quota + ذخیره دوره‌ای used و بازیابی بعد از ریبوت؛ IPv6 هم‌سنگ IPv4.
- والدین مدل Firewalla: گروه فرزند، خواب، مکث، قرنطینه دستگاه جدید؛ «زمان اپ» برآوردی برچسب بخورد.
- DPI سه‌لایه سبک؛ nDPI فقط افزونه خاموش با هشدار لایسنس دوگانه dissectors.

### 4. سلولی (الگو: ModemManager/Quectel/Teltonika/WRTPro)
- هسته ModemManager نیست؛ دیمن سبک `hn-celld` روی بک‌اند بومی T750 با API ubus و مالکیت انحصاری پورت.
- ModemManager افزونه اختیاری مودم خارجی؛ پیش‌فرض سبک uqmi/umbim.
- SMS/USSD با sms_tool (Apache-2.0) زیر قفل hn-celld.
- قفل باند/سلول capability-based و تراکنشی با snapshot/verify/rollback.
- سیگنال نرمال LTE/NR؛ سلامت failover = SINR+RSRQ+throughput.
- eSIM فاز ۲، پکیج جدا، بدون وعده محصول.

### 5. Wi-Fi/Mesh (الگو: usteer/GL.iNet/AiMesh)
- Backhaul سیمی پیش‌فرض؛ 802.11s fallback؛ batman-adv فقط برای عبور Guest/IoT بی‌سیم.
- usteer مغز steering؛ DAWN آزمایشی؛ هرگز هر دو.
- 802.11k+v روشن، 802.11r opt-in خاموش؛ تصمیم رومینگ با کلاینت است.
- سه SSID: اصلی، Guest ایزوله، IoT 2.4GHz/WPA2؛ هرکدام VLAN/zone جدا.
- wpad کامل در ایمیج؛ MT7915 سقف 80MHz، بدون وعده AX3200.

### 6. UI/آپدیت/امنیت (الگو: LuCI/RAUC/ASU)
- پنل سفارشی فارسی RTL تنها UI کاربر؛ uhttpd + rpcd/ubus با ACL حداقلی؛ Vazirmatn OFL.
- OTA دو کلاس: دوسلاتی RAUC (A/B اتمیک، X.509، mark-good)؛ تک‌اسلات sysupgrade امضاشده + ریکاوری مستند.
- مانیفست Ed25519، ضد rollback با security_version، انقضای مانیفست، کلید root آفلاین.
- کانفیگ UCI + schema_version + migration شماره‌دار؛ بکاپ نسخه‌دار با hash و ضد path-traversal.
- ویزارد first-run اتمیک، رمز مدیر اجباری، WAN بسته تا تکمیل.

## بودجه کلی (هدف طراحی، نه اندازه‌گیری)
- فلش: هسته‌های پروکسی ≤۴۹MB فشرده؛ پنل ≤۲۵۰kB gzip؛ hn-celld <۱MB؛ RAUC ≤۱.۵MB.
- RAM: یک هسته پروکسی فعال ≤۲۲۰MB؛ health daemon ≤۲MB؛ تونل bonding ≤۱۶MB.
- CPU: حداکثر ۷۰٪ یک هسته در بدترین ترکیب SQM+سهمیه+طبقه‌بند+VPN؛ offload برای مسیر سیاست‌دار خاموش و هزینه‌اش در UI گفته شود.

## ترتیب یکپارچه‌سازی
1. گیت‌های probe سخت‌افزار: ماژول‌های TPROXY/CAKE/IFB/nft quota روی کرنل هدف، کانال AT بومی، mac80211 بودن رادیو، کلاس OTA. تا این‌ها روشن نشوند هیچ وعده‌ای قطعی نیست.
2. مدل داده یکپارچه Policy: WAN × پروکسی × دستگاه × QoS در یک مدل.
3. داده‌پلین: TPROXY + kill-switch + DNS ضد نشت + split ایران.
4. multi-WAN بدون VPS: health، failover، load-balance.
5. QoS/سهمیه/والدین و hn-celld (سیگنال/APN/SMS).
6. پنل فارسی، ویزارد، بکاپ، OTA امضاشده.
7. فاز بعد: bonding با Hub کاربر، eSIM، mesh بی‌سیم، DPI لایه ۳.

## تمایز نهایی
متن‌باز و بدون قفل لایسنس، multi-WAN سلولی واقعی، پنل فارسی RTL، روی D5H/X28 موجود،
با شفافیت صادقانه درباره محدودیت‌ها (bonding بدون Hub، زمان اپ برآوردی، LAB_ONLY تا اثبات ریکاوری).
