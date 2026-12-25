# ورود و شناسایی دستگاه‌های LAN در HomeNet OS

> وضعیت: **LAB_ONLY** — سند پژوهشی/طراحی، نه ادعای محصول آماده.
> سخت‌افزار هدف فقط: **GreenPacket D5H-EA62** و **ZLT X28**.
> هیچ دستگاه یا روتر دیگری هدف پیاده‌سازی نیست؛ محصولات دیگر فقط مرجع پژوهشی‌اند.
> تاریخ بررسی منابع: **2026-12-26**

## ۱. هدف و دامنه

- کاربر باید ببیند چه دستگاهی تازه وارد شبکه شده، آن را نام‌گذاری کند، به شخص/گروه/سیاست وصل کند و در صورت ناشناس‌بودن محدودش کند.
- این سند پوشش می‌دهد: کشف LAN، onboarding، قرنطینهٔ دستگاه ناشناس، MAC randomization، نام/آیکون پیشنهادی و تخصیص سیاست به‌ازای دستگاه.
- خارج از دامنه: فلش‌کردن D5H/X28، ادعای پشتیبانی واقعی رادیو/سوئیچ، ردیابی اشخاص، fingerprinting تهاجمی و اسکن فعال گستردهٔ پورت‌ها.
- اصل مرکزی: **MAC هویت دستگاه نیست؛ فقط یک مشاهدهٔ رابط شبکه است.**
- اصل دوم: هیچ سیگنال منفردی (hostname، OUI، DHCP، mDNS) اثبات هویت نیست.
- اصل سوم: تصمیم امنیتی باید بر اساس وضعیت تأیید کاربر باشد، نه حدس نوع دستگاه.

## ۲. برچسب شواهد

- `CONFIRMED`: مستند رسمی فروشنده/پروژه یا رفتار استاندارد روشن.
- `STRONGLY_SUPPORTED`: چند منبع مستقل هم‌جهت، بدون آزمون روی D5H/X28.
- `REPORTED`: گزارش یک منبع/تجربهٔ عملی؛ نیازمند بازآزمایی.
- `INFERRED`: استنتاج طراحی HomeNet OS از شواهد بالا.
- `UNKNOWN`: برای D5H-EA62 یا X28 هنوز شاهد معتبر نداریم.
- هر ادعای بیرونی زیر با URL و تاریخ دسترسی 2026-12-26 آمده است.
- ادعاهای `INFERRED` توصیهٔ طراحی‌اند، نه واقعیت اندازه‌گیری‌شده.

## ۳. منابع کشف و ارزش هرکدام

### ۳.۱ DHCP lease

- `STRONGLY_SUPPORTED` lease نشان می‌دهد سرور چه IPای را به چه MACای و تا چه زمانی داده است؛ اما lease تازه‌بودنِ حضور فیزیکی را ثابت نمی‌کند. https://mortezaa.com/arp-table-vs-dhcp-lease-device-identity/ (2026-12-26)
- `STRONGLY_SUPPORTED` در OpenWrt فایل lease پیش‌فرض dnsmasq در `/tmp/dhcp.leases` است و expiry، MAC، IP، hostname ادعایی و client-id دارد. https://mortezaa.com/arp-table-vs-dhcp-lease-device-identity/ (2026-12-26)
- `INFERRED` HomeNet OS باید رویداد lease را منبع اصلی «ورود اولیه» بداند، ولی وضعیت آنلاین را از آن به‌تنهایی نتیجه نگیرد.
- `INFERRED` hostname داخل lease ورودی نامطمئنِ کلاینت است؛ قبل از نمایش باید sanitize، محدود به طول مشخص و بدون HTML/کنترل‌کاراکتر شود.
- `UNKNOWN` مسیر/فرمت lease و امکان hook در فریم‌ورک فعلی D5H و X28 معلوم نیست.

### ۳.۲ ARP / Neighbor table

- `STRONGLY_SUPPORTED` ARP نشان می‌دهد چه کسی اخیراً برای یک IP پاسخ داده؛ احراز هویت ندارد و هر دستگاه روی سگمنت می‌تواند پاسخ بدهد. https://mortezaa.com/arp-table-vs-dhcp-lease-device-identity/ (2026-12-26)
- `STRONGLY_SUPPORTED` وضعیت‌های neighbor مثل `REACHABLE` و `STALE` معنای زمانی متفاوت دارند و نباید همه «آنلاین» نمایش داده شوند. https://mortezaa.com/arp-table-vs-dhcp-lease-device-identity/ (2026-12-26)
- `INFERRED` مدل حضور باید سه سطح داشته باشد: `online`، `recently_seen`، `offline/unknown` و دلیل هر سطح در جزئیات دستگاه دیده شود.
- `INFERRED` اسکن ARP فعال فقط روی subnetهای LAN خودمان، با نرخ محدود و به‌صورت opt-in/تشخیصی باشد؛ پیش‌فرض، مشاهدهٔ غیرفعال است.

### ۳.۳ فهرست ایستگاه‌های Wi-Fi

- `STRONGLY_SUPPORTED` association table وای‌فای حضور رادیویی فعلی، SSID/BSSID و معمولاً RSSI/نرخ لینک را بهتر از lease نشان می‌دهد. https://trendswheel.com/how-to/how-to-find-who-is-stealing-home-wifi-mac-spoofing-dhcp-lease-audit (2026-12-26)
- `REPORTED` ابزارهای OpenWrt می‌توانند host hints، lease و assoclist را از ubus/hostapd/iwinfo ترکیب کنند؛ دسترسی دقیق به ACL و پکیج‌ها وابسته است. https://pypi.org/project/aioubus/0.5.0/ (2026-12-26)
- `UNKNOWN` روی D5H/X28 معلوم نیست hostapd استاندارد، درایور اختصاصی یا API فروشنده در دسترس است؛ پس adapter باید capability-gated باشد.
- `INFERRED` اگر assoclist در دسترس نبود، UI باید «وضعیت وای‌فای نامعلوم» بگوید، نه اینکه دستگاه سیمی حدس بزند.

### ۳.۴ mDNS، SSDP/UPnP و نام‌های محلی

- `STRONGLY_SUPPORTED` mDNS روی UDP/5353 و گروه 224.0.0.251 نام `.local` و نوع سرویس‌ها را اعلام می‌کند؛ SSDP روی UDP/1900 به 239.255.255.250 برای کشف UPnP به‌کار می‌رود. https://www.ipinfo.co/articles/how-to-automate-device-discovery-and-connectivity (2026-12-26)
- `STRONGLY_SUPPORTED` mDNS برای Apple/Linux/چاپگر و SSDP برای تلویزیون، مدیاپلیر و IoT مفید است، اما هیچ‌کدام همهٔ دستگاه‌ها را پوشش نمی‌دهد. https://www.bigiron.cc/guides/lan-scanning-with-python-stdlib-when-nmap-is-too-much (2026-12-26)
- `REPORTED` XML توضیح UPnP اغلب سازنده، مدل و نام دوستانه دارد، ولی رفتار فروشنده‌ها ناسازگار و داده کاملاً self-reported است. https://dev.to/deviceshelf/what-a-local-network-scanner-actually-knows-about-your-devices-2lkf (2026-12-26)
- `INFERRED` mDNS/SSDP فقط برای «پیشنهاد نام و نوع» استفاده شود، هرگز برای اعتماد خودکار، خروج از قرنطینه یا تخصیص سیاست حساس.
- `INFERRED` واکشی URL توضیح UPnP باید فقط به IP همان دستگاه، با timeout کوتاه، سقف اندازه و بدون دنبال‌کردن redirect به بیرون LAN باشد.
- `INFERRED` multicast معمولاً از مرز VLAN/زیرشبکه عبور نمی‌کند؛ نبودن پاسخ mDNS نباید «دستگاه وجود ندارد» تفسیر شود.

### ۳.۵ OUI و سازنده

- `STRONGLY_SUPPORTED` در MAC جهانی، پیشوند IEEE می‌تواند MA-L ‏۲۴بیتی، MA-M ‏۲۸بیتی یا MA-S ‏۳۶بیتی باشد؛ lookup فقط با سه بایت اول کامل نیست. https://lunchboxhands.com/blog/why-mac-address-lookup-fails/ (2026-12-26)
- `STRONGLY_SUPPORTED` OUI سازندهٔ چیپ/رابط را نشان می‌دهد، نه الزاماً برند روی بدنه یا نوع محصول؛ ODMها این تفاوت را رایج می‌کنند. https://lunchboxhands.com/blog/why-mac-address-lookup-fails/ (2026-12-26)
- `INFERRED` نمایش درست: «سازندهٔ رابط: X (حدس از OUI)»؛ نه «این دستگاه X است».
- `INFERRED` پایگاه OUI باید آفلاین و نسخه‌دار باشد؛ برای صرفه‌جویی روی D5H/X28 می‌توان subset فشرده یا lookup تنبل داشت، بدون ارسال MAC به ابر.
- `UNKNOWN` بودجهٔ فلش/RAM قابل‌قبول برای OUI روی هر دو هدف هنوز سنجیده نشده.

### ۳.۶ اثر انگشت DHCP

- `STRONGLY_SUPPORTED` ترکیب و ترتیب Option 55، رشتهٔ Option 60 و hostname Option 12 می‌تواند خانوادهٔ سیستم‌عامل/کلاس دستگاه را حدس بزند. https://www.bigiron.cc/guides/detecting-rogue-devices-with-dhcp-fingerprinting (2026-12-26)
- `STRONGLY_SUPPORTED` این سیگنال‌ها قابل جعل‌اند و هویت رمزنگاری‌شده نیستند؛ خروجی آن‌ها فرضیهٔ کلاس دستگاه است، نه اثبات. https://www.cloudi-fi.com/blog/dhcp-fingerprinting-device-identification (2026-12-26)
- `STRONGLY_SUPPORTED` دستگاه IP ثابت ممکن است اصلاً DHCP نزند و lease طولانی مشاهدهٔ بعدی را عقب بیندازد؛ پس fingerprint پوشش کامل ندارد. https://www.cloudi-fi.com/blog/dhcp-fingerprinting-device-identification (2026-12-26)
- `INFERRED` در فاز آزمایشگاهی فقط hash/کلاس درشت ذخیره شود، نه payload خام نامحدود؛ و کاربر بتواند fingerprinting را خاموش و داده‌اش را پاک کند.
- `UNKNOWN` dnsmasq روی D5H/X28 آیا Option 55/60 را به hook می‌دهد یا نه.

## ۴. مدل هویت پیشنهادی

- `INFERRED` سه موجودیت جدا لازم است:
  1. `DeviceRecord`: چیزی که کاربر می‌شناسد؛ نام، آیکون، مالک/گروه، سیاست.
  2. `InterfaceObservation`: MAC، IPها، SSID/BSSID یا پورت، first/last seen.
  3. `Evidence`: منبع هر حدس، زمان، مقدار نرمال‌شده و امتیاز اطمینان.
- `INFERRED` یک DeviceRecord می‌تواند چند MAC داشته باشد (وای‌فای + اترنت، یا MAC خصوصی قدیم/جدید)؛ یک MAC در یک زمان فقط به یک رکورد فعال وصل شود.
- `INFERRED` ادغام خودکار دو رکورد ممنوع است؛ فقط «احتمالاً همان دستگاه» پیشنهاد شود و کاربر تأیید کند.
- `INFERRED` امتیاز اطمینان برای نمایش باشد، نه آستانهٔ مخفی اعتماد: - بالا: تأیید کاربر یا PSK اختصاصی معتبر. - متوسط: hostname + mDNS + کلاس DHCP هم‌جهت. - پایین: فقط OUI یا فقط hostname. - نامعلوم: MAC تصادفی بدون هیچ سیگنال دیگر.
- `INFERRED` هر تغییر نام/گروه/سیاست باید audit محلی داشته باشد: چه کسی، چه زمانی، مقدار قبلی/جدید؛ بدون ارسال به بیرون.

## ۵. ماشین حالت onboarding

- `INFERRED` حالت‌ها: `discovered → pending_review → trusted | guest | quarantined | blocked | ignored` و از هر حالت امکان بازگشت به بازبینی.
- `INFERRED` دستگاه شناخته‌شده با MAC قبلی مستقیم به سیاست قبلی برمی‌گردد و فقط رویداد «دوباره وصل شد» ثبت می‌شود، نه هشدار دستگاه جدید.
- `INFERRED` دستگاه جدید در حالت پیش‌فرضِ امنِ قابل‌تنظیم وارد شود: - حالت «اطلاع‌رسانی»: دسترسی عادی + هشدار؛ مناسب راه‌اندازی اولیه. - حالت «قرنطینه»: محدود تا تأیید؛ مناسب پس از کامل‌شدن فهرست خانه. - حالت «مهمان خودکار»: فقط اینترنت، بدون LAN؛ برای SSID مهمان.
- `CONFIRMED` مرجع Firewalla دستگاه جدید را به گروه Quarantine می‌برد و هشدار می‌سازد؛ قواعد پیش‌فرضش اینترنت و شبکه‌های محلی دیگر را می‌بندد. https://help.firewalla.com/hc/en-us/articles/360058853313-Firewalla-New-Device-Quarantine?page=1 (2026-12-26)
- `INFERRED` هنگام نصب اولیه، قرنطینهٔ سخت همهٔ خانه را فلج می‌کند؛ پس wizard باید «دورهٔ شناخت» با شمارش معکوس و فهرست تأیید گروهی داشته باشد.
- `INFERRED` اقدام‌های سریع روی کارت دستگاه: «مال من است»، «مهمان است»، «نمی‌شناسم/مسدود کن»، «بعداً»؛ هرکدام پیامدش را قبل از اجرا نشان دهد.

## ۶. قرنطینهٔ دستگاه ناشناس

### ۶.۱ معنای دقیق قرنطینه

- `INFERRED` قرنطینه یعنی default-deny برای: اینترنت، سایر دستگاه‌های LAN، پنل مدیریت، SSH و سرویس‌های خود روتر؛ به‌جز حداقل لازم برای onboarding.
- `INFERRED` حداقل مجاز: DHCP، DNS محدودِ خود روتر (یا حتی بدون DNS)، ICMP تشخیصی محدود و صفحهٔ وضعیت قرنطینه؛ بدون captive-portal فریبنده.
- `REPORTED` یک پیاده‌سازی متن‌باز قرنطینه را «فقط DHCP، DNS و ping، هرگز admin UI» تعریف کرده و جدول nftables جدا و اعمال اتمیک دارد. https://git.canutethegreat.com/CanuteTheGreat/patronus/commit/f79d1ac50124e42dd5ed05c0b89d95b864862ee0.diff (2026-12-26)
- `CONFIRMED` Firewalla صریحاً می‌گوید به‌عنوان روتر/فایروال نمی‌تواند ترافیک LAN بین دستگاه‌های یک شبکه را کنترل کند؛ با AP خودش جداسازی کامل‌تر می‌شود. https://help.firewalla.com/hc/en-us/articles/360058853313-Firewalla-New-Device-Quarantine?page=1 (2026-12-26)
- `INFERRED` پس UI نباید وعدهٔ «جداسازی کامل» بدهد مگر آزمون L2 روی همان D5H/X28 و همان توپولوژی آن را ثابت کرده باشد.

### ۶.۲ نقاط اعمال

- `INFERRED` لایهٔ ۳: nftables روی forward/input با set پویا از MAC/IP و جدول اختصاصی HomeNet OS، اعمال اتمیک و rollback در خطا.
- `STRONGLY_SUPPORTED` در OpenWrt می‌توان forwarding LAN→WAN را حذف و برای MACهای مجاز/مقصدهای خاص استثنا ساخت؛ اما MAC تصادفی این مدل را می‌شکند. https://forum.openwrt.org/t/mac-address-filtering-nftables/216023 (2026-12-26)
- `REPORTED` جداسازی واقعی مهمان در OpenWrt گاهی به bridge filtering و `kmod-nft-bridge` نیاز دارد، نه فقط قواعد IP. https://forum.openwrt.org/t/ebtables-rules-to-fully-isolate-guest-clients-in-23-05-3-router-switch-ap/193700/59 (2026-12-26)
- `INFERRED` اگر bridge isolation روی هدف ثابت نشد، راه جایگزین SSID/VLAN جدا برای قرنطینه است؛ جابه‌جایی دستگاه تأییدشده با راهنمای اتصال مجدد.
- `UNKNOWN` پشتیبانی D5H/X28 از nft bridge، client isolation، VLAN روی پورت‌ها و DSA/swconfig هنوز برای این سند احراز نشده است.
- `REPORTED` دستگاه‌های سیمی پشت سوئیچ unmanaged با هم از مسیر سوئیچ حرف می‌زنند و روتر نمی‌تواند بین آن‌ها جداسازی کند. https://git.canutethegreat.com/CanuteTheGreat/patronus/src/branch/security-overview-r2/README.md (2026-12-26)
- `INFERRED` این محدودیت باید در UI با زبان ساده گفته شود: «دستگاه‌های پشت یک سوئیچ ساده ممکن است همدیگر را ببینند.»

### ۶.۳ IPv6 و راه‌های دورزدن

- `STRONGLY_SUPPORTED` در SLAAC میزبان از prefix آگهی‌شده و شناسهٔ خودش آدرس می‌سازد و جدول lease مرکزی وجود ندارد. https://ronutz.com/en/glossary/slaac/ (2026-12-26)
- `STRONGLY_SUPPORTED` آدرس‌های موقت/حریم‌خصوصی IPv6 می‌چرخند؛ پس سیاست فقط‌مبتنی‌بر-IP برای دستگاه پایدار نیست. https://trendswheel.com/tech/ipv6-slaac-vs-dhcpv6-privacy-extensions-rfc8981-tracking-explained (2026-12-26)
- `INFERRED` قرنطینه باید هم‌زمان IPv4 و IPv6 را ببندد؛ تست قبولی بدون تست IPv6 معتبر نیست، حتی اگر WAN فعلی فقط IPv4 باشد.
- `INFERRED` بستن فقط TCP/UDP کافی نیست؛ سیاست «بدون اینترنت/LAN» باید همهٔ پروتکل‌ها را پوشش دهد، با استثناهای صریح DHCP/DNS/ICMP محدود.
- `INFERRED` تغییر IP دستی، MAC spoofing و اتصال از پورت/SSID دیگر سناریوهای آزمون‌اند؛ MAC filtering به‌تنهایی مرز امنیتی محسوب نمی‌شود.

## ۷. MAC randomization

- `STRONGLY_SUPPORTED` بیت U/L در بایت اول MAC اگر ۱ باشد آدرس locally administered است؛ برای unicast، رقم دوم هگز `2/6/A/E` نشانهٔ آن است. https://hexsift.com/guides/how-to-look-up-a-mac-address-vendor (2026-12-26)
- `STRONGLY_SUPPORTED` چنین آدرسی OUI معتبر ندارد و lookup سازنده برای بیشتر گوشی‌ها عمداً «نامعلوم» برمی‌گرداند. https://lunchboxhands.com/blog/why-mac-address-lookup-fails/ (2026-12-26)
- `STRONGLY_SUPPORTED` Android از نسخهٔ ۱۰ به‌طور پیش‌فرض MAC تصادفیِ پایدار به‌ازای شبکه دارد؛ در موارد خاص Android 12+ می‌تواند ناپایدار شود. https://hwaddress.com:443/guide/randomized-mac-addresses/ (2026-12-26)
- `STRONGLY_SUPPORTED` Apple در iOS 18+ سه حالت Off/Fixed/Rotating دارد؛ Fixed برای شبکهٔ WPA2+ پیش‌فرض و Rotating تقریباً هر دو هفته عوض می‌شود. https://hwaddress.com:443/guide/randomized-mac-addresses/ (2026-12-26)
- `CONFIRMED` Firewalla می‌گوید دستگاه با MAC چرخان هر بار «جدید» دیده می‌شود و برای قرنطینه‌نشدن مکرر، خاموش‌کردن randomization را پیشنهاد می‌کند. https://help.firewalla.com/hc/en-us/articles/360058853313-Firewalla-New-Device-Quarantine?page=1 (2026-12-26)
- `INFERRED` HomeNet OS نباید کاربر را مجبور به خاموش‌کردن حریم‌خصوصی کند؛ راهنما باید اول Fixed/پایدار به‌ازای همین شبکه را پیشنهاد دهد.
- `INFERRED` برچسب UI: «MAC خصوصی/تصادفی — سازنده از روی MAC معلوم نیست»؛ نه «دستگاه مشکوک». تصادفی‌بودن به‌تنهایی نشانهٔ نفوذ نیست.
- `INFERRED` وقتی MAC جدید با hostname/کلاس/زمان‌بندی شبیه رکورد قبلی آمد، فقط پیشنهاد «ادغام با دستگاه قبلی؟» بده؛ سیاست حساس خودکار منتقل نشود.
- `INFERRED` برای کودک/سیاست سخت‌گیرانه، قرنطینهٔ پیش‌فرض راه دورزدن با MAC جدید را می‌بندد، ولی هزینه‌اش هشدار/تأیید دوباره است؛ این بده‌بستان باید در تنظیمات شفاف نوشته شود.

### ۷.۱ PSK اختصاصی به‌عنوان هویت قوی‌تر

- `CONFIRMED` OpenWrt Dynamic VLAN/MPSK اجازه می‌دهد با یک SSID و کلیدهای متفاوت، دستگاه‌ها به شبکه‌های متفاوت بروند. https://openwrt.org/docs/guide-user/network/wifi/dynamic-vlan (2026-12-26)
- `CONFIRMED` همان راهنما هشدار می‌دهد در WPA3/حالت مختلط MAC دستگاه لازم است و MAC تصادفیِ ناپایدار این اتکا را خراب می‌کند. https://openwrt.org/docs/guide-user/network/wifi/dynamic-vlan (2026-12-26)
- `REPORTED` hostapd با `wpa_psk_file` می‌تواند PSK به‌ازای MAC و حتی `vlanid=` به‌ازای ورودی داشته باشد؛ MAC صفر نقش wildcard دارد. https://www.radiusdesk.com/wiki24/technical/ppsk-hostapd (2026-12-26)
- `CONFIRMED` Firewalla AP7 با SSID+personal key دستگاه را حتی با MAC randomization به گروه/کاربر/شبکهٔ درست نگاشت می‌کند. https://help.firewalla.com/hc/en-us/articles/360058853313-Firewalla-New-Device-Quarantine?page=1 (2026-12-26)
- `INFERRED` مسیر مطلوب بلندمدت: کلید اختصاصی شخص/گروه، نه الزام MAC ثابت؛ اما فقط اگر hostapd و رادیوی D5H/X28 در آزمایشگاه ثابت شوند.
- `UNKNOWN` پشتیبانی واقعی MPSK/PPSK و dynamic VLAN روی هر دو هدف نامعلوم است.

## ۸. نام‌گذاری و آیکون

- `INFERRED` اولویت نام نمایشی:
  1. نام انتخابی کاربر (همیشه برنده، هرگز بازنویسی خودکار).
  2. نام تأییدشدهٔ قبلی برای همان DeviceRecord.
  3. پیشنهاد mDNS/UPnP پاک‌سازی‌شده. 4. hostname مربوط به DHCP. 5. «نوع حدسی + چهار رقم آخر MAC» مثل «گوشی • A3F2». 6. «دستگاه ناشناس • A3F2».
- `INFERRED` نام پیشنهادی باید برچسب «پیشنهاد» و منبع داشته باشد تا کاربر hostname جعلی/عمومی مثل `android-…` یا `ESP_…` را واقعیت نپندارد.
- `INFERRED` پشتیبانی کامل نام فارسی/RTL، ایموجیِ انتخاب کاربر، جست‌وجو با نرمال‌سازی ی/ک و نیم‌فاصله، و جلوگیری از نام تکراری با هشدار غیرمسدودکننده.
- `INFERRED` آیکون‌ها از مجموعهٔ محلی و معنایی باشند: گوشی، لپ‌تاپ، تلویزیون، چاپگر، دوربین، کنسول، NAS، IoT، مهمان، ناشناس؛ بدون لوگوی برندِ حدسی.
- `INFERRED` حدس آیکون از ترکیب سرویس mDNS/SSDP + کلاس DHCP + OUI بیاید و با اطمینان پایین، آیکون «ناشناس» بماند؛ کاربر همیشه بتواند عوضش کند.
- `INFERRED` رنگ وضعیت از آیکون جدا باشد: سبز=مورد اعتماد، زرد=در انتظار، قرمز=قرنطینه/مسدود، خاکستری=آفلاین؛ فقط با رنگ معنا منتقل نشود (متن هم باشد).

## ۹. تخصیص سیاست به‌ازای دستگاه

- `INFERRED` سیاست به DeviceRecord وصل شود، نه مستقیم به MAC/IP؛ لایهٔ اعمال آن را به setهای فعلی MAC/IP/PSK/VLAN ترجمه کند.
- `INFERRED` سلسله‌مراتب پیشنهادی: `شخص ← گروه ← دستگاه` با override صریح دستگاه و نمایش «سیاست مؤثر و دلیلش» در صفحهٔ دستگاه.
- `INFERRED` قالب‌های آماده: خانواده، کودک، کار، مهمان، IoT، فقط‌محلی، بدون‌اینترنت، قرنطینه؛ هر قالب پیش‌نمایش قواعدش را قبل از اعمال نشان دهد.
- `INFERRED` سیاست‌ها می‌توانند شامل دسترسی LAN/اینترنت، DNS، زمان‌بندی، سقف سرعت/حجم و مسیر VPN/WAN باشند؛ این سند فقط مدل تخصیص را تعریف می‌کند.
- `STRONGLY_SUPPORTED` بستن یک دستگاه با MAC یا IP در OpenWrt ممکن است، ولی هر دو با چرخش MAC/IP ناپایدار می‌شوند. https://forum.openwrt.org/t/firewall-block-wan-connections-to-specific-device/229415 (2026-12-26)
- `INFERRED` هنگام تغییر MAC، سیاست فقط با تأیید ادغام یا کلید اختصاصی منتقل شود؛ شباهت hostname برای انتقال سیاست کودک/کار کافی نیست.
- `INFERRED` حذف/لغو اعتماد باید نشست‌های فعال را هم قطع کند، نه فقط اتصال بعدی را؛ وگرنه دستگاه قرنطینه‌شده تا پایان flowها دسترسی دارد.
- `REPORTED` در مرجع Patronus لغو دستگاه اتصال‌های زنده‌اش را قطع می‌کند و وضعیت پس از reboot می‌ماند. https://git.canutethegreat.com/CanuteTheGreat/patronus/src/branch/security-overview-r2/README.md (2026-12-26)
- `INFERRED` اعمال سیاست باید اتمیک، idempotent و دارای dry-run/rollback باشد؛ خطای nft نباید شبکه را باز یا کاملاً قطع رها کند.

## ۱۰. تجربهٔ کاربری فارسی/انگلیسی

- `INFERRED` صفحهٔ اصلی: بنر «N دستگاه در انتظار تأیید» + فهرست کارت‌ها با نام، آیکون، وضعیت، اولین مشاهده، اتصال (Wi-Fi/سیمی/نامعلوم) و دلیل حدس.
- `INFERRED` جزئیات: MAC کامل فقط در نمای پیشرفته؛ در فهرست، چهار رقم آخر برای کم‌کردن افشای شناسه در اسکرین‌شات کافی است.
- `INFERRED` هشدار دستگاه جدید باید قابل‌خاموش‌کردنِ موقت (snooze) و تجمیع‌شونده باشد تا MAC چرخان یا مهمان‌های زیاد اعلان‌باران نسازند.
- `INFERRED` متن هشدار نمونه: «دستگاه جدیدی وصل شد. نام حدسی: …؛ MAC خصوصی است، پس سازنده معلوم نیست. اگر نمی‌شناسید، در قرنطینه نگهش دارید.»
- `INFERRED` همهٔ رشته‌ها کلید ترجمه داشته باشند؛ اعداد/IP/MAC با جهت LTR داخل متن RTL درست نمایش داده شوند.

## ۱۱. حریم‌خصوصی و نگهداری داده

- `INFERRED` دادهٔ دستگاه‌ها روی خود D5H/X28 بماند؛ بدون ابر، بدون ارسال MAC/hostname به سرویس lookup بیرونی.
- `INFERRED` نگهداری پیش‌فرض محدود باشد: مشاهده‌های خام کوتاه‌مدت، رکورد تأییدشده تا حذف کاربر، و دکمهٔ «پاک‌کردن تاریخچهٔ دستگاه‌های ناشناس».
- `INFERRED` دستگاه آفلاینِ قدیمی خودکار حذف نشود مگر کاربر سیاست انقضا انتخاب کند؛ حذف یعنی «دفعهٔ بعد دوباره جدید و شاید قرنطینه».
- `CONFIRMED` در مرجع Firewalla حذف دستگاه غیرفعال باعث می‌شود هنگام بازگشت دوباره جدید حساب شود؛ همین پیامد باید در HomeNet OS هم هشدار داده شود. https://help.firewalla.com/hc/en-us/articles/57961316662163-Firewalla-App-Release-1-71-Guest-and-Lockdown-Networks-Wi-Fi-SD-Backup-WAN-and-more (2026-12-26)

## ۱۲. حالت‌های شکست مهم

- `INFERRED` دو دستگاه با hostname یکسان؛ راه‌حل: پسوند MAC و عدم ادغام خودکار.
- `INFERRED` دستگاه IP ثابت بدون DHCP؛ باید از neighbor/assoc دیده شود یا صریحاً «پوشش کشف کامل نیست» اعلام شود.
- `INFERRED` MAC spoofing دستگاه مورد اعتماد؛ بدون PSK اختصاصی/802.1X قابل‌تشخیص قطعی نیست و نباید ادعای خلافش شود.
- `INFERRED` reboot روتر وسط onboarding؛ وضعیت pending/quarantine و سیاست‌ها باید پایدار و پس از بوت دوباره اعمال شوند.
- `INFERRED` ساعت سیستم اشتباه؛ first/last seen با monotonic برای مدت و wall-clock فقط برای نمایش ذخیره شود.
- `INFERRED` سیل دستگاه جعلی/تغییر MAC سریع؛ سقف رکورد pending، تجمیع هشدار و عدم رشد نامحدود دیتابیس/قواعد nft.

## ۱۳. تسک‌های کدنویسی با معیار پذیرش

### T1 — مدل داده و ماشین حالت
- پیاده‌سازی DeviceRecord/Observation/Evidence و حالت‌های بخش ۵.
- پذیرش: تست واحد برای گذارهای مجاز/ممنوع؛ ادغام فقط با تأیید؛ نام کاربر هرگز با پیشنهاد جدید بازنویسی نمی‌شود.

### T2 — جمع‌آوری lease و neighbor
- adapter خواندن lease و `ip neigh` با capability detection و خطای نرم.
- پذیرش: fixtureهای lease/neighbor؛ lease منقضی «آنلاین» نمی‌سازد؛ `REACHABLE/STALE/FAILED` به حضور سه‌سطحی درست نگاشت می‌شوند.

### T3 — تشخیص MAC خصوصی و OUI آفلاین
- تشخیص بیت U/L، عدم lookup برای LAA، lookup longest-prefix برای MA-L/M/S.
- پذیرش: بردار تست `2/6/A/E`، multicast و OUIهای چندسطحی؛ هیچ درخواست شبکه‌ای هنگام lookup ثبت نمی‌شود.

### T4 — پیشنهاد نام/آیکون
- موتور اولویت بخش ۸ با sanitize، RTL و منبع/اطمینان هر پیشنهاد.
- پذیرش: hostname مخرب/طولانی/HTML خنثی می‌شود؛ نام فارسی و تکراری درست کار می‌کند؛ حدس کم‌اطمینان آیکون ناشناس می‌دهد.

### T5 — mDNS/SSDP غیرفعال و محدود
- شنود/پرس‌وجوی محدود، parser امن، سقف زمان/اندازه و ذخیرهٔ Evidence.
- پذیرش: پاسخ جعلی فقط پیشنهاد می‌سازد و اعتماد/سیاست را عوض نمی‌کند؛ URL بیرون LAN واکشی نمی‌شود.

### T6 — قرنطینهٔ L3 اتمیک
- جدول nft اختصاصی، set پویا، IPv4+IPv6، استثناهای حداقلی و rollback.
- پذیرش در QEMU/lab: دستگاه قرنطینه DHCP می‌گیرد ولی اینترنت، LAN، admin و SSH ندارد؛ خطای اعمال، ruleset قبلی را سالم نگه می‌دارد.

### T7 — جداسازی L2 و اثبات روی هدف
- بررسی client isolation/bridge filtering/VLAN روی D5H و X28 جداگانه.
- پذیرش: ماتریس تست Wi-Fi↔Wi-Fi، Wi-Fi↔سیمی، سیمی↔سیمی و پشت سوئیچ unmanaged؛ هر خانه یا PASS با شاهد یا صریحاً «پشتیبانی نمی‌شود».

### T8 — تخصیص سیاست و لغو زنده
- اتصال سیاست به DeviceRecord، ترجمه به setها، قطع flowهای فعال هنگام لغو.
- پذیرش: تغییر گروه بدون reboot اثر می‌کند؛ flow باز پس از قرنطینه قطع می‌شود؛ سیاست مؤثر و دلیلش در API/UI قابل مشاهده است.

### T9 — UX فارسی onboarding
- بنر pending، کارت دستگاه، اقدام‌های سریع، snooze و متن محدودیت‌ها.
- پذیرش: سناریوی کامل FA/EN روی موبایل/دسکتاپ؛ وضعیت فقط با رنگ فهمیده نمی‌شود؛ MAC/IP در RTL به‌هم نمی‌ریزد.

### T10 — پایداری، حریم‌خصوصی و سقف منابع
- ذخیرهٔ پایدار، انقضای قابل‌تنظیم، پاک‌سازی، سقف pending و audit محلی.
- پذیرش: reboot وسط pending؛ سیل ۱۰۰۰ MAC جعلی دیتابیس/قواعد را منفجر نمی‌کند؛ حذف تاریخچه واقعاً رکوردهای ناشناس را پاک می‌کند.

### T11 — پژوهش PSK اختصاصی روی هدف
- اثبات یا رد MPSK/PPSK/dynamic VLAN روی رادیوی D5H و X28 در آزمایشگاه.
- پذیرش: گزارش شاهددار برای WPA2 و WPA3/mixed؛ اگر نشد، قابلیت در UI اصلاً نمایش داده نمی‌شود و جایگزین SSID جدا مستند می‌شود.

## ۱۴. ماتریس آزمون آزمایشگاهی حداقلی

- `INFERRED` گوشی Android با MAC پایدار، گوشی با MAC چرخان، لپ‌تاپ سیمی، دستگاه IP ثابت، IoT بدون hostname و مهمان روی SSID جدا.
- `INFERRED` برای هرکدام: کشف، نام پیشنهادی، قرنطینه، تأیید، تخصیص سیاست، قطع/وصل مجدد، reboot روتر و بازگشت با MAC جدید ثبت شود.
- `INFERRED` معیار خروج از LAB_ONLY: هر ادعای UI با تست روی همان مدل (D5H یا X28) پشتیبانی شود؛ نتیجهٔ یک مدل به مدل دیگر تعمیم داده نشود.

## ۱۵. ناشناخته‌های باز برای D5H-EA62 و X28

- `UNKNOWN` سیستم‌عامل/هسته، dnsmasq/hostapd و نسخه و hookهای واقعی هر دو.
- `UNKNOWN` دسترسی به assoclist، RSSI، پورت سیمی و رویداد join/leave.
- `UNKNOWN` nftables/bridge filtering، client isolation و VLAN قابل‌اتکا.
- `UNKNOWN` MPSK/PPSK، dynamic VLAN و رفتار WPA3 با MAC تصادفی.
- `UNKNOWN` بودجهٔ CPU/RAM/flash برای OUI، mDNS/SSDP و دیتابیس دستگاه‌ها.
- `UNKNOWN` پایداری ذخیره‌سازی و رفتار پس از قطع برق وسط نوشتن.
- `INFERRED` تا این‌ها روشن نشوند، خروجی درست «قابلیت مشروط و خاموش تا اثبات» است، نه دکمهٔ نمایشی در داشبورد.

## ۱۶. جمع‌بندی تصمیم

- `INFERRED` نسخهٔ اول: کشف چندمنبعی + پیشنهاد نام/آیکون + تأیید انسانی + قرنطینهٔ L3 قابل‌اثبات + سیاست متصل به رکورد دستگاه.
- `INFERRED` نسخهٔ بعد، فقط پس از اثبات روی هدف: جداسازی L2 کامل و PSK اختصاصی برای عبور از مسئلهٔ MAC چرخان.
- `INFERRED` معیار موفقیت کاربرمحور: «دستگاه جدید را در کمتر از یک دقیقه می‌شناسم، نام می‌گذارم و جایش را تعیین می‌کنم؛ ناشناس هم امن می‌ماند.»

## ۱۷. منابع اصلی

- Firewalla New Device Quarantine — 2026-12-26 https://help.firewalla.com/hc/en-us/articles/360058853313-Firewalla-New-Device-Quarantine?page=1
- OpenWrt Dynamic VLAN — 2026-12-26 https://openwrt.org/docs/guide-user/network/wifi/dynamic-vlan
- ARP vs DHCP lease — 2026-12-26 https://mortezaa.com/arp-table-vs-dhcp-lease-device-identity/
- MAC randomization (Android/Apple) — 2026-12-26 https://hwaddress.com:443/guide/randomized-mac-addresses/
- OUI و بیت locally administered — 2026-12-26 https://lunchboxhands.com/blog/why-mac-address-lookup-fails/
- mDNS/SSDP discovery — 2026-12-26 https://www.ipinfo.co/articles/how-to-automate-device-discovery-and-connectivity
- DHCP fingerprinting — 2026-12-26 https://www.bigiron.cc/guides/detecting-rogue-devices-with-dhcp-fingerprinting
- SLAAC و نبود lease مرکزی — 2026-12-26 https://ronutz.com/en/glossary/slaac/
