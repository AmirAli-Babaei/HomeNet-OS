# شبکه مهمان و Captive Portal برای D5H و X28 — تحقیق R&D

> وضعیت: سند تحقیقاتی (LAB_ONLY). هیچ تست روی مودم واقعی انجام نشده است.
> هدف سخت‌افزاری فقط GreenPacket D5H-EA62 و ZLT X28 است؛ بقیه منابع مرجع‌اند.
> تاریخ: 2026-12-26 — بَرده (R&D)

## خلاصه اجرایی

شبکه مهمان در HomeNet OS باید یک «زون جدا» باشد، نه فقط یک SSID دوم روی همان LAN.
سه لایه مستقل لازم است و هیچ‌کدام جای دیگری را نمی‌گیرد:

1. **جداسازی شبکه (segmentation):** ساب‌نت/زون فایروال جدا برای مهمان؛ فقط مسیر به WAN.
2. **جداسازی کلاینت (client isolation):** مهمان‌ها همدیگر را هم نبینند.
3. **رمزنگاری هوا:** WPA3-SAE با رمز، یا OWE (Enhanced Open) بدون رمز.

Captive portal (صفحه ورود/قوانین) لایه چهارم و **اختیاری** است؛ برای خانه معمولاً
رمز WPA3 کافی است و پورتال بیشتر برای مغازه/کافه/اجاره کوتاه‌مدت معنا دارد.
اگر پورتال آمد، باید با استانداردهای CAPPORT (RFC 8908/8910/8952) باشد، نه با
جعل DNS/HTTP قدیمی.

## ۱) جداسازی شبکه در OpenWrt

الگوی مرجع OpenWrt برای guest Wi-Fi:

- یک اینترفیس منطقی جدا (مثلاً `guest`) با bridge خودش (`br-guest`) و ساب‌نت جدا
  از LAN اصلی؛ DHCP جدا برای همان اینترفیس.
- SSID مهمان روی هر دو رادیو (2.4/5 گیگاهرتز) به اینترفیس `guest` وصل می‌شود، نه `lan`.
- زون فایروال جدا به نام `guest`:
  - `input REJECT` (دسترسی به خود روتر بسته، جز سرویس‌های لازم)،
  - forwarding فقط `guest -> wan`،
  - هیچ forwarding به `lan` وجود ندارد.
- استثناهای حداقلی روی input: DHCP (UDP 67/68) و DNS (TCP/UDP 53) به خود روتر.
- دسترسی به پنل مدیریت (22/80/443 روی IPهای روتر در هر دو شبکه) صریحاً REJECT شود؛
  صرفِ نبودن forwarding کافی نیست، چون IP روتر روی ساب‌نت مهمان هم قابل دسترس است.

نکته IPv6: جداسازی باید برای IPv6 هم برقرار باشد (RA/DHCPv6 جدا، فایروال v6،
نبودن مسیر guest به prefixهای LAN و ULA). guest فقط-IPv4 با IPv6 باز، جداسازی را
دور می‌زند؛ این با سند IPV6_TRANSITION_FA.md همین مخزن باید یکجا دیده شود.

## ۲) جداسازی کلاینت و محدودیت‌هایش

- در OpenWrt گزینه `isolate '1'` روی wifi-iface مهمان، ارتباط مستقیم کلاینت‌به‌کلاینت
  روی همان AP را می‌بندد.
- محدودیت‌ها: isolation در سطح AP است؛ اگر مهمان روی چند AP/مش باشد یا از مسیر
  سیمی/bridge برگردد، فایروال زون باید جلوی guest-to-guest را هم بگیرد
  (forward داخل زون REJECT). تکیه فقط به isolate کافی نیست.
- عوارض جانبی مورد انتظار: Cast/AirPlay/چاپگر روی شبکه مهمان کار نمی‌کند؛ این باید
  در UI صریح گفته شود، نه اینکه کاربر آن را خرابی بداند.
- mDNS/SSDP نباید از guest به lan نشت کند (بدون reflector پیش‌فرض).

## ۳) رمزنگاری: WPA3، OWE، یا باز؟

| حالت | رمز | رمزنگاری هوا | احراز هویت شبکه | کاربرد |
|---|---|---|---|---|
| Open | ندارد | ندارد | ندارد | اجتناب؛ شنود غیرفعال ممکن است |
| OWE / Enhanced Open | ندارد | بله، برای هر کلاینت | ندارد (evil-twin را نمی‌بندد) | مهمان عمومی بدون رمز |
| OWE transition | ندارد | برای دستگاه‌های OWE بله | ندارد | مهاجرت تدریجی |
| WPA3-Personal (SAE) | مشترک | بله + forward secrecy | جزئی (دانستن رمز) | پیش‌فرض خانه |
| WPA2/WPA3 transition | مشترک | بله | جزئی | سازگاری با دستگاه قدیمی |

پیشنهاد HomeNet OS:

- پیش‌فرض مهمان خانه: WPA3-SAE (یا transition اگر سخت‌افزار/کلاینت لازم دارد)،
  رمز جدا از رمز LAN اصلی، با دکمه «تولید رمز تازه» و QR کد برای مهمان.
- حالت «بدون رمز» فقط با OWE؛ اگر رادیو/درایور D5H یا X28 OWE را پشتیبانی نکند
  (نامشخص — نیازمند شواهد سخت‌افزاری)، UI نباید open ساده را بی‌هشدار عرضه کند.
- رمز مهمان نباید همان رمز مدیریت یا LAN باشد؛ چرخش رمز مهمان نباید دستگاه‌های
  خانه را قطع کند — همین دلیل اصلی جدا بودن SSID مهمان است.

## ۴) DNS مهمان و جلوگیری از نشت/rebinding

- مهمان فقط DNS روتر (یا resolver انتخابی کاربر برای زون مهمان) را بگیرد؛
  نام‌های داخلی LAN (leaseهای DHCP خانه) نباید برای مهمان resolve شوند.
- `rebind_protection` در dnsmasq روشن بماند: پاسخ upstream با IP خصوصی
  (RFC1918، CGNAT، loopback، ULA/link-local) دور ریخته می‌شود تا حمله
  DNS rebinding از مرورگر مهمان به پنل مدیریت نرسد. استثنا فقط per-domain
  (`rebind_domain`)، هرگز خاموش‌کردن کلی.
- دور زدن با DNS دستی/DoH توسط کلاینت مهمان: اگر سیاست «DNS اجباری» انتخاب شد،
  redirect پورت 53 به resolver روتر لازم است؛ DoH روی 443 را نمی‌شود تمیز بست و
  نباید ادعای بستن کامل کرد. این انتخاب باید در UI شفاف باشد.
- فیلتر محتوای مهمان (خانواده/امن) جدا از سیاست LAN قابل تنظیم باشد.

## ۵) Captive Portal مدرن: CAPPORT

روش قدیمی (جعل پاسخ DNS و redirect اجباری HTTP) با HTTPS و DNSSEC می‌شکند و
شبیه حمله MITM است. استاندارد IETF:

- **RFC 8952** — معماری: provisioning، API server، enforcement device، user portal؛
  الزام: بدون جعل DNS/HTTP، سازگار با DNSSEC، در لایه IP و بالاتر.
- **RFC 8910** — اعلام نشانی API به کلاینت: DHCPv4 option 114، DHCPv6 option 103،
  IPv6 RA option 37. (کد قدیمی 160 در RFC 7710 کنار گذاشته شد.)
- **RFC 8908** — خود API روی HTTPS با پاسخ JSON از نوع `application/captive+json`:
  کلید اجباری `captive` (true/false) و کلیدهای اختیاری `user-portal-url`،
  `venue-info-url`، `seconds-remaining`، `bytes-remaining`، `can-extend-session`.
- شبکه بدون پورتال می‌تواند `urn:ietf:params:capport:unrestricted` اعلام کند تا
  کلاینت probing اضافه نکند.
- پشتیبانی کلاینت: Android 11 به بعد option 114 و Captive Portal API را دارد؛
  بقیه سیستم‌ها هنوز با probing کلاسیک (generate_204 و مشابه) تشخیص می‌دهند، پس
  پورتال واقعی باید هر دو مسیر را پشتیبانی کند.
- پیش‌شرط عملی RFC 8908: گواهی HTTPS معتبر برای نام عمومی API؛ روی مودم خانگی
  بدون دامنه/گواهی، این بخش سخت‌ترین قسمت است و دلیل دیگری برای اختیاری‌بودن
  پورتال در فاز خانه.

## ۶) گزینه‌های پیاده‌سازی روی OpenWrt (مرجع، نه انتخاب نهایی)

| گزینه | فایروال | CAPPORT | نکته |
|---|---|---|---|
| NoDogSplash | iptables-nft | فقط CPD کلاسیک | سبک، صفحه splash ایستا، برای منابع خیلی محدود |
| openNDS | nftables بومی (v10+) | CPD + CPI (RFC 8910/8908) | جانشین فعال؛ splash پویا، FAS برای احراز هویت خارجی، سهمیه حجم/نرخ داخلی، سازگار با SQM |

- این دو پکیج با هم conflict دارند و هم‌زمان نصب نمی‌شوند.
- openNDS با FAS (Forwarding Authentication Service) می‌تواند صفحه ورود را به
  سرویس بیرونی بسپارد؛ برای HomeNet OS آفلاین/محلی، splash محلی ساده کافی است.
- پورتال هرگز نباید پورت 443 را capture کند؛ تشخیص CPD سیستم‌عامل برای همین است.
- سهمیه مهمان (زمان/حجم/سرعت) باید با لایه QoS/quota موجود پروژه (HNET-03) یکپارچه
  شود، نه یک شمارنده جدا و ناسازگار.

## ۷) مدل UX پیشنهادی برای داشبورد

1. کلید «شبکه مهمان» با سه حالت: خاموش / رمزدار (WPA3) / بدون رمز (OWE).
2. نام SSID، رمز + QR، دکمه چرخش رمز، زمان‌بندی خاموشی خودکار (مثلاً بعد از ۲۴ ساعت).
3. سقف سرعت و سهمیه حجم مهمان جدا از LAN؛ نمایش مصرف مهمان در داشبورد.
4. چک‌لیست جداسازی در UI (فقط خواندنی): دسترسی به LAN خاموش، دسترسی به پنل خاموش،
   جداسازی کلاینت روشن، DNS داخلی مخفی — با وضعیت واقعی از فایروال، نه متن ثابت.
5. پورتال قوانین/ورود: فاز بعد، فقط برای حالت مغازه؛ پیش‌فرض خاموش.

## ۸) تست‌های پذیرش (آزمایشگاهی، قبل از هر ادعا)

- از کلاینت مهمان: ping/اتصال به IPهای LAN و به پنل مدیریت (هر دو IP روتر) باید fail شود؛
  اینترنت باید کار کند (کنترل مثبت).
- دو کلاینت مهمان نباید همدیگر را ببینند (ping و اسکن پورت)، روی هر دو باند.
- resolve نام داخلی LAN از مهمان باید fail شود؛ پاسخ rebinding جعلی باید دور ریخته شود.
- IPv6: از مهمان مسیر به prefix/ULA شبکه LAN نباید وجود داشته باشد.
- چرخش رمز مهمان، کلاینت‌های LAN را قطع نمی‌کند؛ خاموش‌کردن مهمان SSID را واقعاً حذف می‌کند.
- اگر پورتال فعال شد: کلاینت Android با option 114، صفحه ورود را خودکار باز کند و
  بعد از پذیرش، `captive:false` بگیرد؛ کلاینت قدیمی با probing هم به همان صفحه برسد.

## ۹) ناشناخته‌های D5H/X28

- پشتیبانی واقعی رادیو/درایور هر دو مودم از چند SSID هم‌زمان، isolate، WPA3-SAE و OWE
  هنوز با شواهد دستگاهی ثابت نشده است؛ تا آن زمان این سند طراحی مرجع است، نه قابلیت قطعی.
- سقف تعداد SSID و افت throughput با SSID دوم روی این سخت‌افزار نامشخص است.
- هیچ‌کدام از این موارد با تغییر تنظیمات روی مودم واقعی تست نمی‌شود (LAB_ONLY).

## منابع

- OpenWrt Forum — Guest SSID on a separate LAN and firewall zone:
  https://forum.openwrt.org/t/how-to-guest-ssid-on-a-separate-lan-and-firewall-zone/181162
- OpenWrt Forum — Restrict Guest Wi-Fi Access (ارجاع به راهنمای رسمی guestwifi):
  https://forum.openwrt.org/t/how-to-restrict-guest-wi-fi-access-via-luci-ssh/212721/3
- RFC 8908/8910/8952 — خلاصه CAPPORT:
  https://eventwifi.au/news/captive-portal-api-rfc-8910-event-guest-wifi-login
  و https://glossary.cloud/terms/captive-portal/
- openNDS FAQ (تفاوت با NoDogSplash، nftables، سهمیه، CPD):
  https://opennds.readthedocs.io/en/stable/faq.html
- مقایسه پکیج‌های captive portal در OpenWrt routing:
  https://deepwiki.com/openwrt/routing/6-captive-portal-solutions
- امنیت شبکه مهمان (segmentation، isolation، OWE/WPA3):
  https://www.kybersystems.com/blog/guest-wifi-businesses-schools-captive-portal-isolation-cipa/
  و https://www.vgroup.work/en/guides/wifi-security-wpa3-guest-isolation/
- DNS rebinding و rebind protection در dnsmasq:
  https://www.mdmhost.com/guides/dns-rebind-protection-private-ip-record-not-resolving
