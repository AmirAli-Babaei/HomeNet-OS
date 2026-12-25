# HomeNet OS — مشخصات کنترل والدین، شبکهٔ مهمان و Captive Portal

- **وضعیت:** `LAB_ONLY` — سند مشخصات و پژوهش؛ ادعای آماده‌بودن برای محصول یا فلش روی سخت‌افزار نیست.
- **تاریخ:** 2026-12-26
- **هدف‌های سخت‌افزاری مجاز:** فقط GreenPacket D5H-EA62 (`D5H`) و ZLT X28 (`X28`).
- **سایر دستگاه‌ها/محصولات:** فقط مرجع پژوهشی‌اند، نه هدف پیاده‌سازی.
- **زبان رابط کاربری:** فارسی (RTL) و انگلیسی (LTR)؛ این سند فارسی است و اصطلاح‌های فنی به انگلیسی نگه داشته شده‌اند.
- **دامنه:** Kids SSID/VLAN، زمان‌بندی، DNS امن، Guest Isolation، Captive Portal و CAPPORT.
- **خارج از دامنه:** نظارت محتوای داخل TLS، خواندن پیام‌ها، کنترل دادهٔ موبایل، جایگزینی Screen Time/Family Link، احراز هویت سازمانی/RADIUS کامل.

## ۰. روش و برچسب شواهد

هر ادعای مهم یکی از این برچسب‌ها را دارد:

- **[شاهد]** — مستقیماً از منبع بیرونیِ لینک‌شده پشتیبانی می‌شود.
- **[استنباط]** — نتیجه‌گیری طراحی HomeNet OS از شواهد؛ هنوز روی D5H/X28 ثابت نشده است.
- **[نامشخص-روی-D5H/X28]** — به قابلیت رادیو/درایور/سوییچ/کرنل همین دو دستگاه وابسته است و تا تست آزمایشگاهی نباید قطعی گفته شود.
- **[تصمیم-پیشنهادی]** — انتخاب محصولیِ قابل تغییر توسط مالک پروژه.
- **[محدودیت]** — چیزی که این سامانه اصولاً نمی‌تواند تضمین کند.

قاعده: هیچ قابلیتی فقط با وجود SSID یا صفحهٔ تنظیمات «فعال» محسوب نمی‌شود؛
فعال یعنی تست عبور/مسدودی روی ترافیک واقعی یا شبیه‌سازی شبکه‌ایِ قابل تکرار پاس شده باشد.

## ۱. خلاصهٔ اجرایی

1. **[استنباط]** واحد اصلی سیاست، «SSID/VLAN/زون» است، نه MAC منفرد؛ چون MAC تصادفی
   سیاست مبتنی بر MAC را می‌شکند.
2. **[تصمیم-پیشنهادی]** سه زون جدا: `main` برای خانواده/مدیریت، `kids` برای کودکان،
   `guest` برای مهمان. هر زون زیرشبکه، DHCP، DNS و فایروال خودش را دارد.
3. **[شاهد]** شبکهٔ مهمانِ درست یعنی SSID جدا، زیرشبکهٔ جدا، دسترسی فقط به اینترنت،
   عدم دسترسی به LAN اصلی و رابط مدیریت، و ایزولاسیون کلاینت‌ها از یکدیگر.
4. **[شاهد]** Captive Portal به‌تنهایی دیوار امنیتی نیست؛ ایزولاسیون واقعی از
   VLAN + فایروال زیر آن می‌آید و پورتال فقط یک دروازهٔ رضایت/ورود است.
5. **[شاهد]** DNS امن یک لایهٔ پشتیبان است، نه جایگزین گفت‌وگو یا کنترل روی خود دستگاه؛
   VPN، دادهٔ موبایل، IP مستقیم و DoH می‌توانند آن را دور بزنند.
6. **[تصمیم-پیشنهادی]** برای خانه، حالت پیش‌فرض مهمان «رمز WPA2/WPA3 + بدون پورتال»
   یا «OWE + کلیک تأیید» باشد؛ پورتال نباید برای هر مهمان خانگی اصطکاک بی‌دلیل بسازد.
7. **[تصمیم-پیشنهادی]** CAPPORT (RFC 8908/8910) مسیر مدرن و اختیاری است؛
   probeهای کلاسیک سیستم‌عامل‌ها همچنان fallback لازم‌اند.
8. **[نامشخص-روی-D5H/X28]** تعداد SSID هم‌زمان، VLAN روی پورت‌ها، client isolation
   در درایور، OWE/WPA3 و عملکرد nftables روی هر دو دستگاه باید جداگانه سنجیده شود.

## ۲. چرا MAC به‌تنهایی کافی نیست؟

- **[شاهد]** کنترل والدین سنتیِ مبتنی بر MAC با فعال‌شدن Private Wi-Fi Address /
  MAC randomization در iOS، Android و Windows از کار می‌افتد؛ راه مقاوم‌تر،
  SSID/VLAN اختصاصی کودکان و اعمال سیاست روی کل آن شبکه است.
  منبع: https://packetsaver.com/parental-control-router-setup/
- **[شاهد]** در iOS 18 به بعد حالت‌های Off / Fixed / Rotating وجود دارد و
  Rotating می‌تواند آدرس را دوره‌ای عوض کند؛ Android 10+ به‌صورت پیش‌فرض
  MAC تصادفیِ پایدار برای هر شبکه می‌سازد.
  منبع: https://wifiweekly.com/guides/private-wifi-address/
- **[شاهد]** همین چرخش MAC، captive portal و رزرو DHCP و زمان‌بندی دستگاه را هم
  می‌شکند، چون روتر دستگاه را «جدید» می‌بیند.
  منبع: https://www.proxyhorizon.com/blog/mac-address-randomization
- **[استنباط]** پس در HomeNet OS:
  - سیاست اصلی روی `kids` و `guest` اعمال می‌شود، حتی اگر MAC عوض شود.
  - پروفایل دستگاه (نام کودک، دستگاه) لایهٔ دوم و اختیاری است.
  - UI باید هشدار بدهد: «اگر رمز SSID اصلی را به کودک بدهید، این کنترل‌ها دور زده می‌شود.»
  - برای دستگاه ثابت کودک، راهنمای Fixed/private-address ثابت نمایش داده شود،
    ولی امنیت نباید به آن وابسته باشد.
- **[محدودیت]** اگر کودک رمز `main` را بداند یا به کابل LAN اصلی وصل شود،
  سیاست `kids` اعمال نمی‌شود؛ این باید در UI صریح نوشته شود، نه پنهان.

## ۳. معماری شبکهٔ پیشنهادی

### ۳.۱ زون‌ها و آدرس‌دهی پیش‌فرض

| زون | SSID نمونه | VLAN پیشنهادی | زیرشبکهٔ IPv4 | دروازه | دسترسی پیش‌فرض |
|---|---|---:|---|---|---|
| `main` | `HomeNet` | 1 یا 10 | `192.168.1.0/24` | `.1` | اینترنت + مدیریت + LAN |
| `kids` | `HomeNet-Kids` | 30 | `192.168.30.0/24` | `.1` | اینترنت فیلترشده + زمان‌بندی |
| `guest` | `HomeNet-Guest` | 50 | `192.168.50.0/24` | `.1` | فقط اینترنت، با/بدون پورتال |
| `iot` (اختیاری، آینده) | `HomeNet-IoT` | 20 | `192.168.20.0/24` | `.1` | اینترنت محدود، بدون LAN |

- **[تصمیم-پیشنهادی]** شماره VLAN و زیرشبکه قابل تغییر باشد؛ تداخل با WAN/CGNAT
  و زیرشبکهٔ مودم بالادستی قبل از اعمال بررسی شود.
- **[شاهد]** در الگوی OpenWrt، مهمان باید رابط منطقی، DHCP و زون فایروال خودش را
  داشته باشد و به bridge اصلی LAN وصل نشود؛ مثال رایج `192.168.50.0/24` است.
  منبع: https://router.homes/en/wireless-vlan/guest-wifi/
- **[شاهد]** ایزولاسیون مهمان چند لایه است: Wi-Fi، VLAN، DHCP و فایروال؛
  بدون سخت‌افزار واقعی نباید ادعای «ایزوله است» کرد.
  منبع: https://router.homes/en/wireless-vlan/guest-wifi/
- **[نامشخص-روی-D5H/X28]** اگر سوییچ داخلی DSA/bridge-VLAN ندارد، fallback این است:
  bridge جدا برای هر SSID بدون VLAN سیمی؛ UI باید سطح ایزولاسیون را
  «SSID+فایروال» بنامد، نه «VLAN».

### ۳.۲ ماتریس دسترسی پیش‌فرض

| از ↓ به → | اینترنت/WAN | `main` | `kids` | `guest` | خود روتر |
|---|---|---|---|---|---|
| `main` | مجاز | مجاز | فقط شروع از main (اختیاری) | فقط شروع از main (اختیاری) | مجاز |
| `kids` | مجازِ مشروط به زمان/DNS | ممنوع | کلاینت‌به‌کلاینت ممنوع مگر بازی محلی | ممنوع | فقط DHCP/DNS/پورتالِ لازم |
| `guest` | مجاز پس از پورتال/رمز | ممنوع | ممنوع | کلاینت‌به‌کلاینت ممنوع | فقط DHCP/DNS/پورتال |
| WAN | — | ممنوع ورودی | ممنوع | ممنوع | ممنوع مگر سرویس صریح |

- **[شاهد]** الگوی مرجع مهمان: `guest→WAN` مجاز، `guest→router` رد به‌جز DHCP/DNS،
  `guest→LAN` رد، و client isolation برای مهمان‌به‌مهمان.
  منبع: https://github.com/FootGod-bot/OpenWRT-Guides/blob/main/README.md
- **[استنباط]** استثناها باید تک‌قاعده و قابل مشاهده باشند؛ مثلاً چاپگر یا Chromecast:
  `guest:IP مشخص → main:IP چاپگر:631`، نه بازکردن کل `guest→lan`.
- **[تصمیم-پیشنهادی]** mDNS/Bonjour و SSDP بین زون‌ها پیش‌فرض خاموش؛
  reflector فقط با انتخاب صریح سرویس (مثلاً AirPlay) و هشدار نشت نام دستگاه‌ها.

### ۳.۳ IPv6 — مسیر دورزدنِ خاموش

- **[استنباط]** اگر IPv6 روی WAN فعال است ولی سیاست فقط IPv4 است، کودک/مهمان
  از مسیر IPv6 فایروال و DNS را دور می‌زند.
- الزام‌ها:
  - یا IPv6 برای `kids/guest` خاموش/بدون RA باشد،
  - یا prefix جدا، فایروال IPv6 هم‌ارز، DNSv6 امن و تست جداگانه داشته باشد.
  - RA جعلی از سمت کلاینت و DHCPv6 سرکش باید با RA-Guard/DHCPv6-Guard
    در صورت پشتیبانی درایور مهار شود. **[نامشخص-روی-D5H/X28]**
  - UI وضعیت IPv6 هر زون را جدا نشان دهد: `off / filtered / unfiltered-warning`.

## ۴. کنترل والدین (`kids`)

### ۴.۱ پروفایل‌ها

- **[تصمیم-پیشنهادی]** پروفایل سنی آماده: `زیر ۷`، `۷ تا ۱۲`، `۱۳ تا ۱۷`، `سفارشی`.
- هر پروفایل شامل: SSID/VLAN، DNS امن، SafeSearch، دسته‌های مسدود،
  زمان‌بندی، سقف سرعت/حجم اختیاری، استثناهای مجاز (مدرسه/کلاس آنلاین).
- **[محدودیت]** دسته‌بندی سنی دقیق نیست؛ UI نباید وعدهٔ «محتوای نامناسب هرگز دیده نمی‌شود» بدهد.
- چند کودک با سن متفاوت: یا چند SSID/VLAN (`kids-young`, `kids-teen`) اگر رادیو اجازه دهد،
  یا یک SSID با پروفایل دستگاهیِ لایهٔ دوم. **[نامشخص-روی-D5H/X28: سقف SSID]**

### ۴.۲ زمان‌بندی (Schedules)

- **[شاهد]** زمان‌بندی و قطع دسترسی از مؤثرترین کارهای روتر است، چون روتر واقعاً
  اتصال را کنترل می‌کند؛ در مقابل فیلتر محتوای داخل اپ‌ها از دست روتر خارج است.
  منبع: https://giakreasi.com/en/guides/parental-controls-on-a-wifi-router
- مشخصات:
  - منطقهٔ زمانی پیش‌فرض `Asia/Tehran`، قابل تغییر؛ ساعت سیستم از NTP و
    وضعیت همگام‌سازی در UI دیده شود. اگر ساعت نامطمئن است، زمان‌بندی
    «نامطمئن» علامت بخورد، نه اینکه بی‌صدا اشتباه اجرا شود.
  - برنامهٔ هفتگی: روز × بازهٔ مجاز/ممنوع؛ مثال شب مدرسه ۲۱:۰۰ تا ۰۷:۰۰ ممنوع.
  - حالت‌های قطع: `internet-off` (LAN محلیِ kids می‌ماند)، `wifi-off`
    (SSID خاموش/کلاینت جدا)، `slow` (محدودیت سرعت به‌جای قطع کامل).
  - «تمدید ۱۵/۳۰ دقیقه‌ای» توسط والد از داشبورد، با ثبت در گزارش.
  - «مکث فوری» (Pause) برای کل kids یا یک پروفایل، با تایمر بازگشت خودکار.
  - استثنای دامنه/سرویس مدرسه در ساعت خواب، فقط با فهرست صریح والد.
  - رفتار اتصال‌های باز هنگام شروع ممنوعیت: قطع sessionهای موجود
    (conntrack flush محدود به زون) یا فقط بستن اتصال جدید؛ انتخاب والد، پیش‌فرض قطع کامل اینترنت زون.
- **[استنباط]** اجرای زمان‌بندی نباید به cron شکننده وابسته باشد؛ یک سرویس
  سیاست با ساعت monotonic + wall-clock و اعمال idempotent روی nftables لازم است.

### ۴.۳ DNS امن و SafeSearch

- **[شاهد]** گزینه‌های عمومی خانواده: Cloudflare for Families
  (`1.1.1.3`/`1.0.0.3` بدافزار+محتوای بزرگسال؛ `1.1.1.2` فقط بدافزار)،
  OpenDNS FamilyShield (`208.67.222.123`/`208.67.220.123`) و
  AdGuard Family (`94.140.14.15`/`94.140.15.16`).
  منبع: https://secureyourkidsdevice.com/guides/topics/router-network-controls
- **[شاهد]** همین گزینه‌ها و محدودیت DoH/VPN در راهنمای روتر هم آمده است.
  منبع: https://sthq.pages.dev/guides/setup/setup-parental-controls
- **[تصمیم-پیشنهادی]** سه حالت DNS برای kids:
  1. `family-upstream`: فوروارد به DNS خانوادهٔ انتخابی والد؛ ساده، وابسته به بیرون.
  2. `local-filter`: فیلتر محلی (blocklist + SafeSearch CNAME) روی خود دستگاه؛
     حریم خصوصی بهتر، هزینهٔ CPU/RAM و به‌روزرسانی فهرست دارد.
  3. `custom`: والد resolver خودش را وارد می‌کند؛ با تست سلامت قبل از اعمال.
- **[شاهد]** SafeSearch اجباری با نگاشت DNS انجام می‌شود:
  `www.google.com → forcesafesearch.google.com`،
  یوتیوبِ پنج میزبان (`www/m/youtubei/youtube.googleapis.com/www.youtube-nocookie.com`)
  به `restrict.youtube.com` (سخت) یا `restrictmoderate.youtube.com` (متوسط)،
  `www.bing.com → strict.bing.com` و `duckduckgo.com → safe.duckduckgo.com`.
  منبع: https://www.dnsium.com/blog/force-safesearch-youtube-restricted-mode-dns
- **[شاهد]** همین نگاشت‌ها در مستندات فروشنده‌ها هم تکرار شده است.
  منبع: https://docs.versa-networks.com/Security_Service_Edge_(SSE)/Configuration_from_Concerto/Configure_Safe_Search
- **[استنباط]** در dnsmasq، CNAME محلی به‌تنهایی کافی نیست و ممکن است نیاز به
  host-record/IP ثابت داشته باشد که با تغییر IP سرویس می‌شکند؛ پس پیاده‌سازی
  باید resolverای را انتخاب کند که CNAME override واقعی و قابل تست دارد،
  یا IPها را دوره‌ای resolve و سلامت‌سنجی کند.
  منبع: https://spotlightcybersecurity.com/openwrt-dnsmasq-google-youtube-bing-filtering.html
- پاسخ دامنهٔ مسدود: انتخاب والد بین `NXDOMAIN`، `0.0.0.0/::` یا صفحهٔ توضیح محلی؛
  پیش‌فرض `NXDOMAIN` شفاف‌تر و کم‌عارضه‌تر است. صفحهٔ توضیح برای HTTPS
  نباید با جعل گواهی انجام شود.

### ۴.۴ بستن مسیرهای دورزدن DNS

- **[شاهد]** فیلتر DNS با DoH مرورگر/اپ و VPN دور زده می‌شود؛ بستن DoH با
  مسدودکردن providerهای شناخته‌شده ممکن ولی ناقص است.
  منبع: https://sthq.pages.dev/guides/setup/setup-parental-controls
- **[شاهد]** الگوی homelab: فیلتر per-device، زمان‌بندی، و بستن DoH/DoT در فایروال؛
  با این تصریح که DNS فقط backstop است و IP مستقیم/VPN/دادهٔ موبایل بیرون از آن‌اند.
  منبع: https://www.bigiron.cc/guides/kid-safe-internet-on-the-homelab-dns-filtering-and-time-of-day
- الزام‌های HomeNet OS برای `kids` (و در صورت انتخاب، `guest`):
  - redirect اجباری DNS سادهٔ خروجی (UDP/TCP 53) به resolver محلی زون،
    یا drop با پیام روشن در گزارش؛ redirect تجربهٔ بهتری دارد.
  - drop خروجی DoT (TCP 853) و DNS-over-QUIC شناخته‌شده، مگر resolver مجاز والد.
  - blocklist دامنه/IP providerهای DoH شناخته‌شده + canary domain مرورگرها
    در صورت پشتیبانی؛ با برچسب «ناقص» در UI.
  - جلوگیری از resolver IPv6 جایگزین (RA/DHCPv6 فقط DNS امن زون).
  - **[محدودیت]** DoH روی IP ناشناخته، VPN، Tor، پروکسی و دادهٔ موبایل
    با این لایه بسته نمی‌شوند؛ بستن کامل VPN هم کلاس/بازی/کار والد را می‌شکند،
    پس فقط گزینهٔ «حالت سخت‌گیرانه» با هشدار باشد، نه پیش‌فرض.

### ۴.۵ گزارش و حریم خصوصی کودک

- **[تصمیم-پیشنهادی]** گزارش پیش‌فرض تجمیعی است: زمان آنلاین، حجم،
  دسته‌های مسدودشده و تلاش دورزدن؛ نه فهرست کامل همهٔ دامنه‌ها.
- نگهداری محلی روی دستگاه، سقف زمانی پیش‌فرض ۷ تا ۳۰ روز، حذف دستی و خودکار.
- هیچ داده‌ای از kids/guest بدون رضایت صریح به ابر فرستاده نشود.
- UI برای کودک (صفحهٔ «چرا اینترنت قطع است؟») محترمانه و روشن باشد:
  ساعت بازگشت و دکمهٔ «درخواست تمدید از والد»، بدون نمایش جزئیات نظارتی.


## ۵. شبکهٔ مهمان (`guest`)

### ۵.۱ حالت‌های ورود مهمان

| حالت | تجربهٔ مهمان | امنیت | کاربرد |
|---|---|---|---|
| `psk` | رمز WPA2/WPA3، بدون پورتال | خوب برای خانه | پیش‌فرض خانگی |
| `owe` | بدون رمز، رمزنگاری OWE | خوبِ بدون احراز هویت AP | مهمان زیاد، بدون اشتراک رمز |
| `owe+portal` | OWE + کلیک تأیید/قوانین | رضایت + سقف زمان/حجم | کافه/دفتر کوچک/اجاره |
| `open+portal` | باز + پورتال | ضعیف در لایهٔ رادیو | فقط سازگاری قدیمی |
| `voucher` | کد یک‌بار/چندبار مصرف | کنترل مدت/حجم | اجارهٔ کوتاه‌مدت، دفتر |
| `qr` | اسکن QR حاوی رمز PSK | همان PSK، راحت‌تر | خانه؛ QR روی یخچال |

- **[شاهد]** OWE (Enhanced Open، RFC 8110) روی شبکهٔ بدون رمز، برای هر کلاینت
  رمزنگاری جداگانه می‌سازد، ولی احراز هویت AP نمی‌کند و جلوی evil-twin را نمی‌گیرد.
  منبع: https://en.wikipedia.org/wiki/Opportunistic_Wireless_Encryption
- **[شاهد]** پورتال و رمزنگاری رادیو دو لایهٔ جدا هستند؛ تغییر یکی دیگری را
  خودکار درست نمی‌کند و در 6GHz شبکهٔ بازِ ساده مجاز نیست.
  منبع: https://www.captifi.io/blog/wpa3-enhanced-open-guest-wifi
- **[شاهد]** WPA3/OWE به PMF نیاز دارد و دستگاه‌های قدیمی ممکن است وصل نشوند؛
  حالت transition سازگاری را بیشتر و امنیت را کمتر می‌کند.
  منبع: https://explore.antamedia.com/explore/are-guest-wifi-networks-encrypted-wpa3-owe-and-captive-portals-explained
- **[نامشخص-روی-D5H/X28]** پشتیبانی واقعی OWE/SAE/PMF و transition در درایور
  هر دو دستگاه؛ تا تست، UI گزینهٔ OWE را «آزمایشی» نشان دهد.
- **[تصمیم-پیشنهادی]** چرخش رمز مهمان: دستی + برنامهٔ اختیاری (مثلاً بعد از هر مهمانی)،
  با QR تازه و قطع sessionهای قبلی؛ رمز مهمان هرگز رمز `main` نباشد.

### ۵.۲ ایزولاسیون مهمان

- **[شاهد]** ایزولاسیون کامل یعنی SSID جدا + VLAN/زیرشبکهٔ جدا + فایروال +
  client isolation؛ SSID جدا روی همان bridge فقط ایزولاسیون متوسط است.
  منبع: https://router.homes/en/wireless-vlan/guest-wifi/
- **[شاهد]** در DSA، مهمان یک VLAN است تا فریم‌ها broadcast domain مشترک با
  شبکهٔ اصلی نداشته باشند و فایروال تعیین کند چه چیزی قابل دسترسی است.
  منبع: https://exitzero.hd-baba.com/tutorials/openwrt-dsa-bridge-vlan-trusted-lan-isolated-guest/
- الزام‌ها:
  - `isolate=1` در سطح AP برای مهمان‌به‌مهمان، به‌علاوهٔ drop فایروال
    برای ترافیک بین‌کلاینتیِ عبوری از روتر (hairpin).
    **[نامشخص-روی-D5H/X28: isolate در درایور واقعاً L2 را می‌بندد؟]**
  - ممنوعیت دسترسی مهمان به مدیریت (80/443/22/23 روتر)، NAS، چاپگر، دوربین،
    مودم بالادستی و صفحهٔ مدیریت D5H/X28؛ فقط DHCP/DNS/پورتال.
  - ممنوعیت شروع اتصال از مهمان به kids/main؛ پاسخ به اتصالِ شروع‌شده از main
    فقط اگر والد صریحاً فعال کند.
  - سقف سرعت/حجم/تعداد کلاینت و زمان session برای مهمان، جدا از QoS اصلی.
  - DNS مهمان: پیش‌فرض امنِ بدافزار (`1.1.1.2`مانند)؛ فیلتر محتوای بزرگسال
    برای مهمان بزرگسال پیش‌فرض نباشد، گزینهٔ والد/میزبان باشد.
  - لاگ مهمان حداقلی: زمان ورود/خروج و حجم؛ بدون ثبت مقصدها به‌صورت پیش‌فرض.

### ۵.۳ اشتراک‌گذاری کنترل‌شده با مهمان

- چاپ، نمایش روی TV و فایل مشترک فقط با «اشتراک موقت» زمان‌دار:
  انتخاب دستگاه مقصد + پورت/سرویس + مدت (۱۵ دقیقه تا ۲۴ ساعت) + لغو فوری.
- هر اشتراک در داشبورد دیده و در گزارش ثبت شود؛ انقضای خودکار اجباری است.
- **[استنباط]** این از بازکردن دائمی `guest→lan` امن‌تر و برای کاربر فهم‌پذیرتر است.

## ۶. Captive Portal

### ۶.۱ چه زمانی پورتال لازم است و چه زمانی نیست؟

- **[شاهد]** پورتال «پادری است نه دیوار»: صفحه‌ای نشان می‌دهد و قاعدهٔ فایروال را
  عوض می‌کند و دستگاه را با MAC/IP می‌شناسد که هر دو قابل جعل‌اند؛ ایزولاسیون
  واقعی از VLAN و فایروال زیر آن می‌آید.
  منبع: https://www.bigiron.cc/guides/captive-portal-for-guest-wifi-self-hosted-options
- **[تصمیم-پیشنهادی]** پورتال فقط وقتی روشن شود که یکی از این‌ها لازم است:
  پذیرش قوانین، voucher، سقف زمان/حجم، پرداخت/ثبت‌نام، یا اطلاع‌رسانی مهمان.
- برای خانهٔ معمولی، PSK یا OWE بدون پورتال تجربهٔ بهتر و خرابی کمتری دارد.

### ۶.۲ حالت‌های پورتال HomeNet OS

1. `click` — نمایش قوانین فارسی/انگلیسی + دکمهٔ «اتصال»؛ بدون حساب.
2. `password` — رمز مشترک مهمان روی صفحهٔ پورتال (نه رمز Wi-Fi).
3. `voucher` — کد با مدت/حجم/تعداد دستگاه؛ ساخت دسته‌ای و چاپ QR.
4. `approve` — مهمان درخواست می‌دهد، میزبان در داشبورد تأیید می‌کند.
5. `kids-request` — فقط برای تمدید زمان کودک؛ پورتال ورود اینترنت کودک نیست.

- session با ترکیب `MAC + IP + زون + زمان انقضا` شناخته شود؛ با تغییر MAC،
  session تازه لازم است و UI این را به‌عنوان رفتار عادی توضیح دهد.
- سقف session: مدت، حجم، سرعت و تعداد دستگاه هم‌زمان؛ هشدار نزدیک انقضا
  از راه صفحهٔ وضعیت پورتال و CAPPORT `seconds-remaining`.
- خروج دستی مهمان (`/logout`) و قطع توسط میزبان هر دو لازم‌اند.

### ۶.۳ پیش از احراز (Pre-auth / Walled Garden)

- **[شاهد]** پیش از ورود، دستگاه در لایهٔ ۲ وصل ولی در لایهٔ ۳ پشت دیوار است:
  فقط پورتال و walled garden کوچک مجاز است؛ بعد از تأیید، MAC/IP از مجموعهٔ
  deny به allow منتقل می‌شود.
  منبع: https://www.bigiron.cc/guides/captive-portal-for-guest-wifi-self-hosted-options
- مجازهای پیش‌احراز، حداقلی و صریح:
  - DHCP، DNS فقط به resolver محلی، NTP در صورت نیاز ساعت دستگاه.
  - صفحهٔ پورتال و فایل‌های خودش روی IP دروازهٔ guest.
  - دامنه‌های walled garden انتخابی میزبان (مثلاً صفحهٔ قوانین/پرداخت).
- **[شاهد]** openNDS نمونهٔ سبک OpenWrt است: splash ساده، FAS برای احراز بیرونی،
  PreAuth محلی برای دستگاه کم‌منبع، walled garden و سهمیهٔ حجم/سرعت؛
  نسخه‌های تازه به nftables مهاجرت کرده‌اند.
  منبع: https://opennds.readthedocs.io/en/v10.1.0/faq.html
- **[استنباط]** HomeNet OS می‌تواند از الگوی openNDS/NoDogSplash بیاموزد، ولی
  وابستگی مستقیم فقط بعد از بررسی مجوز، اندازهٔ باینری و سازگاری کرنل D5H/X28.
  **[نامشخص-روی-D5H/X28]**
- **[محدودیت]** رهگیری HTTPS (پورت 443) برای نمایش پورتال ممنوع است؛
  هشدار گواهی می‌سازد و اعتماد را خراب می‌کند. تکیه باید روی CPD و CAPPORT باشد.
  منبع پشتیبان: https://opennds.readthedocs.io/en/v7.0.1/faq.html

### ۶.۴ تشخیص پورتال توسط سیستم‌عامل (CPD probes)

- **[شاهد]** سیستم‌عامل‌ها بعد از اتصال، probe HTTP ساده می‌فرستند و از پاسخ
  غیرمنتظره/redirect می‌فهمند پشت پورتال‌اند و پنجرهٔ ورود را باز می‌کنند.
  منبع: https://www.purple.ai/en-us/guides/troubleshooting-captive-portal-redirects-resolving-guest-wifi-connection-failures
- جدول probeهای شناخته‌شده و پاسخ «آنلاین»:

| پلتفرم | Probe | پاسخ آنلاین |
|---|---|---|
| Android/ChromeOS | `http://connectivitycheck.gstatic.com/generate_204` | `204` خالی |
| iOS/iPadOS/macOS | `http://captive.apple.com/hotspot-detect.html` | `200` با `Success` |
| Windows | `http://www.msftconnecttest.com/connecttest.txt` | `200` با `Microsoft Connect Test` |
| Firefox | `http://detectportal.firefox.com/success.txt` | `200` با متن موفقیت |
| Linux/NetworkManager | `http://nmcheck.gnome.org/check_network_status.txt` | متن آنلاین |

  منبع: https://applied-ee.github.io/embedded/docs/networking/wifi/softap-captive-portal/
- **[شاهد]** اگر فایروال/DNS فیلتر، probe را drop کند، دستگاه «اینترنت نیست»
  نتیجه می‌گیرد و پورتال هرگز باز نمی‌شود؛ پس probe پیش‌احراز باید redirect
  بگیرد، نه drop.
  منبع: https://www.purple.ai/en-us/guides/troubleshooting-captive-portal-redirects-resolving-guest-wifi-connection-failures
- الزام‌ها:
  - پیش‌احراز: HTTP سادهٔ خروجی (80) به پورتال redirect شود؛ دست‌کم probeهای جدول.
  - پس‌احراز: probeها بدون دستکاری عبور کنند تا OS وضعیت آنلاین را بفهمد.
  - صفحهٔ پورتال در مرورگر محدود CNA کار کند: بدون وابستگی سنگین به JS،
    cookie و localStorage؛ فرم ساده، دکمهٔ بزرگ، RTL درست.
    **[شاهد]** مرورگر پورتال iOS/Android کامل نیست و JS/ذخیره‌سازی محدود دارد.
    منبع: https://applied-ee.github.io/embedded/docs/networking/wifi/softap-captive-portal/
  - سازنده‌های Android ممکن است probe خودشان را داشته باشند؛ فهرست probe
    قابل به‌روزرسانی و قابل مشاهده در تنظیمات پیشرفته باشد.
    منبع: https://www.shubhkumar.in/blogs/captive-portals

### ۶.۵ CAPPORT — مسیر استاندارد مدرن

- **[شاهد]** RFC 8910 نشانی API پورتال را با DHCPv4 option 114،
  DHCPv6 option 103 و IPv6 RA option 37 اعلام می‌کند؛ RFC 8908 خود API را
  تعریف می‌کند و RFC 8952 معماری کلی را.
  منبع: https://eventwifi.au/news/captive-portal-api-rfc-8910-event-guest-wifi-login
- **[شاهد]** پاسخ API، JSON با نوع `application/captive+json` روی HTTPS است:
  `captive` اجباری، و اختیاری‌های `user-portal-url`، `venue-info-url`،
  `seconds-remaining`، `bytes-remaining` و `can-extend-session`.
  منبع: https://eventwifi.au/news/captive-portal-api-rfc-8910-event-guest-wifi-login
- **[شاهد]** پشتیبانی شناخته‌شده: Android 11+ و iOS/iPadOS 14+ و macOS 11+؛
  دستگاه ناسازگار option 114 را نادیده می‌گیرد و fallback probe لازم می‌ماند.
  منبع: https://wiki.articatech.com/proxy-service/hotspot/rfc-8908
- **[شاهد]** API باید HTTPS با گواهی معتبر باشد؛ دستگاهی که گواهی را تأیید نکند
  نباید ادامه دهد و برای شبکهٔ بدون پورتال مقدار
  `urn:ietf:params:capport:unrestricted` وجود دارد.
  منبع: https://eventwifi.au/news/captive-portal-api-rfc-8910-event-guest-wifi-login
- **[استنباط / مسئلهٔ LAB]** روی D5H/X28 خانگی، گواهی عمومی برای نام محلی
  پورتال مسئله است: یا دامنهٔ عمومی + گواهی معتبر + DNS محلیِ همان نام،
  یا CAPPORT خاموش و فقط CPD. جعل/گواهی self-signed برای CAPPORT راه‌حل نیست.
- **[تصمیم-پیشنهادی]** فاز اول: CPD درست و قابل تست. فاز دوم: CAPPORT اختیاری
  با دامنهٔ کاربر و گواهی معتبر؛ هرگز پیش‌شرط کارکرد پورتال نباشد.
- نمونهٔ پاسخ API پیش‌احراز (قرارداد برای کدر):

```json
{
  "captive": true,
  "user-portal-url": "https://portal.example.ir/guest/login",
  "venue-info-url": "https://portal.example.ir/guest/info",
  "can-extend-session": false
}
```

- نمونهٔ پاسخ پس‌احراز:

```json
{
  "captive": false,
  "seconds-remaining": 3540,
  "bytes-remaining": 524288000,
  "can-extend-session": true,
  "user-portal-url": "https://portal.example.ir/guest/status"
}
```

## ۷. تجربهٔ کاربری فارسی/انگلیسی

- راه‌اندازی قدم‌به‌قدم: «کودکان» و «مهمان» جدا؛ هر قدم با نتیجهٔ قابل فهم،
  نه اصطلاح VLAN/زون در صفحهٔ اول. اصطلاح فنی در «پیشرفته» دیده شود.
- هر قابلیت سه وضعیت روشن داشته باشد: `خاموش`، `روشن و تست‌شده`،
  `روشن ولی تأییدنشده/نامطمئن`؛ وضعیت سوم برای D5H/X28 تا پایان تست سخت‌افزار.
- صفحهٔ وضعیت زنده: کلاینت‌های هر زون، زمان باقی‌ماندهٔ kids/guest،
  DNS فعلی، ساعت و NTP، IPv6، و آخرین تست ایزولاسیون.
- هشدارهای صادقانه در همان صفحهٔ تنظیم:
  - «رمز شبکهٔ اصلی را به کودک ندهید.»
  - «دادهٔ موبایل و VPN بیرون از این کنترل است.»
  - «مهمان به شبکهٔ اصلی دسترسی ندارد؛ چاپ/TV نیاز به اشتراک موقت دارد.»
- دسترس‌پذیری: کنتراست، فونت خوانا، دکمهٔ بزرگ در پورتال، کار با صفحه‌کلید،
  و عدم وابستگی به رنگ تنها برای وضعیت‌ها.

## ۸. مدل داده و پیکربندی (قرارداد کدر)

```yaml
parental_guest:
  timezone: Asia/Tehran
  zones:
    kids:
      enabled: true
      ssid: HomeNet-Kids
      vlan_id: 30
      subnet: 192.168.30.0/24
      security: wpa2_wpa3_transition
      client_isolation: true
      dns:
        mode: family_upstream   # family_upstream|local_filter|custom
        upstream: [1.1.1.3, 1.0.0.3]
        force_safesearch: true
        youtube_restricted: strict  # off|moderate|strict
        block_doh_dot: true
      schedule:
        default_action: allow
        rules:
          - days: [sat, sun, mon, tue, wed]
            deny: "21:00-07:00"
            deny_mode: internet_off  # internet_off|wifi_off|slow
      pause_until: null
    guest:
      enabled: true
      ssid: HomeNet-Guest
      vlan_id: 50
      subnet: 192.168.50.0/24
      security: owe             # psk|owe|owe_portal|open_portal|voucher
      client_isolation: true
      dns: { mode: malware_only, upstream: [1.1.1.2, 1.0.0.2] }
      portal:
        enabled: true
        mode: click             # click|password|voucher|approve
        session_minutes: 240
        quota_mb: 2048
        rate_mbps: 20
        capport_enabled: false  # نیازمند دامنه+گواهی معتبر
      temporary_shares: []      # {dst_ip, port, proto, expires_at}
```

- اعتبارسنجی قبل از اعمال: تداخل زیرشبکه/VLAN/SSID، رمز ضعیف،
  DNS نامعتبر، بازهٔ زمانی وارونه، سقف‌های منفی و تداخل با WAN.
- اعمال اتمیک با rollback: اگر ساخت زون/فایروال/DHCP نیمه‌کاره ماند،
  به پیکربندی قبلی برگردد و مدیریت main قطع نشود.
- نسخه‌بندی schema و مهاجرت؛ export/import بدون رمزها به‌صورت پیش‌فرض.


## ۹. امنیت و تهدیدها

| تهدید | مهار طراحی | باقی‌مانده |
|---|---|---|
| کودک رمز main را می‌گیرد | هشدار UI، رمز جدا، چرخش رمز | **[محدودیت]** کاملاً انسانی |
| MAC randomization | سیاست روی SSID/VLAN | پروفایل دستگاهی ضعیف می‌شود |
| DNS دستی 8.8.8.8 | redirect/drop پورت 53 خروجی | DoH/VPN باقی است |
| DoH/DoT | drop 853 + blocklist DoH | IP ناشناخته باقی است |
| IPv6 بدون فیلتر | خاموش یا فایروال/DNS هم‌ارز | نیازمند تست WAN واقعی |
| مهمان به LAN/modem می‌رسد | زون جدا + input/forward رد | استثنای اشتراک موقت |
| مهمان‌به‌مهمان | client isolation + drop hairpin | **[نامشخص-روی-D5H/X28]** درایور |
| جعل MAC/IP برای عبور پورتال | session کوتاه + سقف + لاگ | **[محدودیت]** پورتال احراز قوی نیست |
| evil-twin مهمان OWE | هشدار؛ PSK برای حساس | OWE احراز AP نمی‌کند |
| صفحهٔ پورتال جعلی/فیشینگ | بدون گرفتن رمز main؛ متن روشن | آموزش کاربر |
| قطع مدیریت با VLAN اشتباه | اعمال اتمیک + rollback + تایمر بازگشت | تست روی هر دو دستگاه |
| نشت لاگ کودک/مهمان | محلی، حداقلی، حذف خودکار | دسترسی فیزیکی به دستگاه |

- **[شاهد]** پورتال دستگاه را با MAC/IP می‌شناسد و هر دو قابل جعل‌اند؛ پس
  نباید روی آن امنیت LAN بنا شود.
  منبع: https://www.bigiron.cc/guides/captive-portal-for-guest-wifi-self-hosted-options
- رمز پورتال/voucher هرگز رمز مدیریت یا Wi-Fi اصلی نباشد و در لاگ نوشته نشود.
- نرخ تلاش ورود پورتال محدود شود (rate-limit per MAC/IP) تا حدس voucher سخت شود.
- صفحهٔ پورتال headerهای امنیتی و بدون اسکریپت بیرونی داشته باشد؛
  پیش‌احراز نباید به CDN اینترنت وابسته باشد.

## ۱۰. ناشناخته‌های D5H و X28 — قبل از هر ادعا

برای هر دستگاه جداگانه ثبت شود؛ نتیجهٔ یکی به دیگری تعمیم داده نشود:

1. چند SSID هم‌زمان روی هر باند؟ افت سرعت/پایداری با ۳ تا ۴ SSID چقدر است؟
2. `client_isolation` در درایور واقعاً فریم کلاینت‌به‌کلاینت را می‌بندد یا فقط broadcast را؟
3. VLAN سیمی/DSA/bridge-VLAN هست؟ پورت LAN می‌تواند trunk یا access مهمان شود؟
4. WPA3-SAE، transition و OWE/PMF پشتیبانی و پایداری واقعی دارند؟
5. nftables/fw4 یا iptables قدیمی؟ سقف rule/set و هزینهٔ CPU در ترافیک واقعی؟
6. dnsmasq نسخه و قابلیت CNAME override، per-zone DNS و redirect پورت 53؟
7. RAM/Flash برای blocklist محلی و سرویس پورتال؛ رفتار هنگام پرشدن حافظه؟
8. ساعت/NTP پس از قطع برق و بدون WAN؛ زمان‌بندی در boot چه می‌کند؟
9. IPv6 روی WAN سلولی/ثابت و امکان prefix جدا برای زون‌ها؟
10. بازگشت امن (failsafe/rollback) اگر پیکربندی زون مدیریت را قطع کرد؟

تا پاسخ این‌ها با لاگ و تست ثبت نشود، وضعیت قابلیت در UI و مستندات
`LAB_ONLY / تأییدنشده روی سخت‌افزار` می‌ماند.

## ۱۱. تسک‌های کدر (Coder Tasks)

### P0 — هستهٔ ایزولاسیون و سیاست

- [ ] **PG-01 مدل پیکربندی و اعتبارسنجی:** schema بخش ۸، خطاهای فارسی/انگلیسی،
      تشخیص تداخل زیرشبکه/VLAN/SSID و rollback اتمیک.
- [ ] **PG-02 ساخت زون kids/guest:** رابط/bridge یا VLAN، DHCP جدا،
      زون فایروال با پیش‌فرض رد و فقط forwarding به WAN.
- [ ] **PG-03 ایزولاسیون:** client isolation، drop مهمان/کودک به main و مدیریت،
      اجازهٔ حداقلی DHCP/DNS/پورتال، drop hairpin بین کلاینت‌ها.
- [ ] **PG-04 زمان‌بندی kids:** برنامهٔ هفتگی Asia/Tehran، Pause، تمدید،
      سه حالت قطع، رفتار NTP نامطمئن و قطع session موجود.
- [ ] **PG-05 DNS امن:** upstream خانواده، redirect/drop پورت 53، drop 853،
      SafeSearch/YouTube CNAME و تست سلامت resolver قبل از اعمال.
- [ ] **PG-06 IPv6 هم‌ارز یا خاموش:** هیچ زونی IPv6 بدون سیاست نداشته باشد؛
      وضعیت در API/UI گزارش شود.
- [ ] **PG-07 داشبورد FA/EN:** راه‌اندازی kids/guest، وضعیت تست‌شده/تأییدنشده،
      هشدارهای صادقانهٔ بخش ۷ و صفحهٔ «چرا اینترنت قطع است؟».

### P1 — پورتال و مهمان پیشرفته

- [ ] **PG-08 پورتال click/password:** pre-auth walled garden، redirect probeها،
      session با انقضا/حجم/سرعت، logout و قطع توسط میزبان.
- [ ] **PG-09 voucher و approve:** ساخت/ابطال کد، سقف دستگاه، rate-limit تلاش،
      تأیید میزبان و گزارش حداقلی.
- [ ] **PG-10 اشتراک موقت:** قاعدهٔ تک‌مقصد زمان‌دار برای چاپ/TV با انقضای خودکار.
- [ ] **PG-11 QR مهمان و چرخش رمز:** QR PSK، چرخش دستی/برنامه‌ای، قطع session قدیمی.
- [ ] **PG-12 CAPPORT اختیاری:** DHCP option 114 + API RFC 8908 فقط با
      دامنه و گواهی معتبر؛ fallback CPD همیشه فعال بماند.
- [ ] **PG-13 گزارش حریم‌خصوصی‌محور:** تجمیعی، محلی، سقف نگهداری و حذف خودکار.

### P2 — بعد از اثبات سخت‌افزار

- [ ] **PG-14 OWE/transition** فقط اگر تست D5H/X28 پایداری را ثابت کند.
- [ ] **PG-15 فیلتر محلی blocklist** با بودجهٔ RAM/CPU و به‌روزرسانی امن فهرست.
- [ ] **PG-16 چند پروفایل سنی/SSID** فقط در سقف واقعی رادیو.

## ۱۲. تست‌ها (Tests)

### ۱۲.۱ تست واحد/قرارداد

- [ ] اعتبارسنجی schema: زیرشبکهٔ هم‌پوشان، VLAN تکراری، بازهٔ زمانی وارونه رد شود.
- [ ] محاسبهٔ زمان‌بندی در مرز ۲۱:۰۰/۰۷:۰۰، تغییر روز هفته و timezone.
- [ ] ساخت ruleهای فایروال از پیکربندی، snapshot قابل بازبینی و idempotent.
- [ ] پاسخ CAPPORT پیش/پس‌احراز دقیقاً با کلیدهای بخش ۶.۵ و `captive` اجباری.
- [ ] انقضای session/voucher/اشتراک موقت با ساعت جعلی (fake clock).

### ۱۲.۲ تست یکپارچهٔ شبکه (آزمایشگاه نرم‌افزاری)

- [ ] کلاینت guest IP از `192.168.50.0/24` می‌گیرد، اینترنت دارد،
      به `192.168.1.1` مدیریت و یک میزبان main نمی‌رسد.
- [ ] دو کلاینت guest به هم ping/TCP ندارند؛ دو کلاینت kids طبق سیاست.
- [ ] kids در ساعت ممنوع اینترنت ندارد ولی صفحهٔ توضیح/درخواست تمدید را می‌بیند.
- [ ] DNS دستی `8.8.8.8` از kids به resolver امن redirect یا drop می‌شود.
- [ ] DoT به 853 و دامنهٔ DoH شناخته‌شده از kids مسدود و در گزارش دیده می‌شود.
- [ ] `www.google.com` در kids به SafeSearch و یوتیوب به Restricted می‌رسد؛
      در main بدون تغییر می‌ماند.
- [ ] IPv6: یا RA/DNSv6 در kids/guest نیست، یا همان ماتریس دسترسی IPv4 پاس می‌شود.
- [ ] pre-auth: probe اندروید/اپل/ویندوز redirect می‌گیرد؛ پس‌احراز پاسخ آنلاین سالم است.
- [ ] HTTPS پیش‌احراز رهگیری/جعل گواهی نمی‌شود.
- [ ] rollback: پیکربندی خراب، مدیریت main را قطع نمی‌کند و به حالت قبل برمی‌گردد.

### ۱۲.۳ تست سخت‌افزار D5H و X28 (جداگانه)

- [ ] هر ۱۰ پرسش بخش ۱۰ با نسخهٔ firmware/کرنل، لاگ و نتیجهٔ عددی ثبت شود.
- [ ] پایداری ۲۴ ساعته با main+kids+guest هم‌زمان و کلاینت واقعی هر زون.
- [ ] سرعت/تأخیر با و بدون ایزولاسیون، DNS امن و پورتال مقایسه شود.
- [ ] قطع برق و boot سرد: زون‌ها، زمان‌بندی و sessionها رفتار تعریف‌شده داشته باشند.
- [ ] گوشی Android و iPhone واقعی: اتصال، CPD، MAC تصادفی، قطع زمان‌بندی، بازگشت.

### ۱۲.۴ معیار پذیرش (Definition of Done)

- هیچ تسکی «انجام‌شده» نیست مگر تست متناظرش در CI آزمایشگاهی یا روی
  D5H/X28 با شواهد ثبت‌شده پاس شود.
- UI برای قابلیت تست‌نشده روی سخت‌افزار، برچسب «تأییدنشده» نشان دهد.
- مستند کاربر فارسی، محدودیت VPN/دادهٔ موبایل/رمز main را صریح بگوید.

## ۱۳. تصمیم‌های باز برای مالک پروژه

1. DNS خانوادهٔ پیش‌فرض کدام باشد و آیا فیلتر محلی از فاز اول لازم است؟
2. مهمان خانگی پیش‌فرض `psk` باشد یا `owe`؛ پورتال پیش‌فرض خاموش بماند؟
3. در ساعت خواب کودک، قطع کامل اینترنت یا فقط سرویس‌های سرگرمی؟
4. گزارش کودک در چه سطحی باشد تا اعتماد خانواده حفظ شود؟
5. آیا دامنهٔ عمومی برای CAPPORT تهیه می‌شود یا CPD کافی است؟

## ۱۴. منابع

- CAPPORT و RFC 8908/8910/8952:
  https://eventwifi.au/news/captive-portal-api-rfc-8910-event-guest-wifi-login
- پشتیبانی CAPPORT در پلتفرم‌ها و نیاز گواهی:
  https://wiki.articatech.com/proxy-service/hotspot/rfc-8908
- الگوی guest در OpenWrt (زون، DHCP، ایزولاسیون):
  https://router.homes/en/wireless-vlan/guest-wifi/
- چک‌لیست ایزولاسیون مهمان:
  https://github.com/FootGod-bot/OpenWRT-Guides/blob/main/README.md
- VLAN مهمان در DSA:
  https://exitzero.hd-baba.com/tutorials/openwrt-dsa-bridge-vlan-trusted-lan-isolated-guest/
- MAC randomization و شکست کنترل مبتنی بر MAC:
  https://packetsaver.com/parental-control-router-setup/
- Private Wi-Fi Address و حالت‌های آن:
  https://wifiweekly.com/guides/private-wifi-address/
- اثر چرخش MAC بر پورتال/رزرو/زمان‌بندی:
  https://www.proxyhorizon.com/blog/mac-address-randomization
- DNS خانواده و گزینه‌ها:
  https://secureyourkidsdevice.com/guides/topics/router-network-controls
- سطوح کنترل والدین روتر و محدودیت DoH/VPN:
  https://sthq.pages.dev/guides/setup/setup-parental-controls
- الگوی homelab کودک، DoH/DoT و زمان‌بندی:
  https://www.bigiron.cc/guides/kid-safe-internet-on-the-homelab-dns-filtering-and-time-of-day
- توان واقعی روتر در زمان‌بندی در برابر محتوای اپ:
  https://giakreasi.com/en/guides/parental-controls-on-a-wifi-router
- SafeSearch و YouTube Restricted با DNS:
  https://www.dnsium.com/blog/force-safesearch-youtube-restricted-mode-dns
- جدول CNAMEهای SafeSearch:
  https://docs.versa-networks.com/Security_Service_Edge_(SSE)/Configuration_from_Concerto/Configure_Safe_Search
- محدودیت dnsmasq در CNAME محلی:
  https://spotlightcybersecurity.com/openwrt-dnsmasq-google-youtube-bing-filtering.html
- OWE و نبود احراز هویت AP:
  https://en.wikipedia.org/wiki/Opportunistic_Wireless_Encryption
- جدایی لایهٔ پورتال و رمزنگاری/WPA3:
  https://www.captifi.io/blog/wpa3-enhanced-open-guest-wifi
- PMF و سازگاری WPA3/OWE:
  https://explore.antamedia.com/explore/are-guest-wifi-networks-encrypted-wpa3-owe-and-captive-portals-explained
- پورتال به‌مثابه دروازه، نه دیوار امنیتی:
  https://www.bigiron.cc/guides/captive-portal-for-guest-wifi-self-hosted-options
- openNDS، FAS/PreAuth/walled garden:
  https://opennds.readthedocs.io/en/v10.1.0/faq.html
- عدم رهگیری HTTPS و CPD:
  https://opennds.readthedocs.io/en/v7.0.1/faq.html
- probeهای سیستم‌عامل و خطای drop:
  https://www.purple.ai/en-us/guides/troubleshooting-captive-portal-redirects-resolving-guest-wifi-connection-failures
- جدول probeها و محدودیت مرورگر CNA:
  https://applied-ee.github.io/embedded/docs/networking/wifi/softap-captive-portal/
- probeهای سازندگان و پیاده‌سازی پورتال:
  https://www.shubhkumar.in/blogs/captive-portals

---

**یادآوری نهایی:** این سند `LAB_ONLY` است؛ تا تست جداگانه روی D5H و X28،
هیچ‌یک از قابلیت‌های بالا نباید به‌عنوان قابلیت آمادهٔ محصول اعلام شود.
