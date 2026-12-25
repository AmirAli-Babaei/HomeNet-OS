# امنیت و حریم خصوصی HomeNet OS — پژوهش عمیق

> تاریخ: 2026-12-25 | دامنه: فقط پژوهش، بدون تماس با سخت‌افزار و بدون نوشتن در GitHub
> مخاطب: تیم HomeNet OS (گیت‌وی چند-WAN، داشبورد فارسی/انگلیسی، هدف اولیه GreenPacket D5H-EA62 و مطالعه ZLT X28)
> روش: جستجو و خواندن وب با browser.search / browser.open؛ هر ادعا با برچسب مشخص شده است.

## راهنمای خواندن: تأییدشده در برابر ادعا

- **[تأییدشده]** یعنی در منبع خوانده‌شده صریحاً آمده یا رفتار استاندارد/مستند پروتکل است (RFC، مستند OpenWrt، OWASP).
- **[ادعا/تجربه]** یعنی توصیه وبلاگ، فروم یا تجربه عملیاتی؛ ممکن است درست باشد ولی روی سخت‌افزار HomeNet اثبات نشده است.
- **[استنتاج HomeNet]** یعنی نتیجه‌گیری این سند برای معماری HomeNet؛ باید با تست آزمایشگاهی (QEMU/netns) ثابت شود، نه با نقل‌قول.
- هیچ عدد کارایی، سازگاری D5H یا رفتار فریم‌ور اختصاصی در این سند «تأییدشده» نیست مگر منبعش ذکر شده باشد.
- اصل حاکم: **fail-closed**؛ هر جا بین «اینترنت قطع شود» و «ترافیک از مسیر ناامن نشت کند» انتخاب است، پیش‌فرض امن قطع است، با استثنای صریح و قابل مشاهده برای کاربر.

## خلاصه اجرایی

1. نشت DNS سه لایه دارد: کلاینتِ سرکش (DNS هاردکد/DoH داخلی مرورگر)، روتر (dnsmasq که از WAN نشت می‌کند)، و مسیر (PBR بدون split-DNS). هر سه باید هم‌زمان بسته شوند.
2. Kill switch واقعی ترکیب دو مکانیزم مستقل است: nftables با policy drop در forward **و** جدول مسیریابی اختصاصی با blackhole. یکی به‌تنهایی کافی نیست.
3. IPv6 رایج‌ترین سوراخ kill switch است؛ یا تونل IPv6 کامل، یا drop صریح forward6، یا خاموش‌کردن آگاهانه RA/DHCPv6 در LAN محافظت‌شده. «IPv6 را نادیده بگیر» گزینه نیست.
4. WebUI روتر هدف حمله محلی و CSRF است؛ الگوهای CVE اخیر نشان می‌دهند ACL اشتباه، نبود rate-limit و باگ پیش از لاگین از رمز ضعیف خطرناک‌ترند.
5. به‌روزرسانی باید امضاشده (Ed25519: usign/minisign/signify)، ضد rollback، و ترجیحاً A/B با watchdog و mark-good باشد؛ روی فلش کوچک، حداقلِ قابل قبول sysupgrade امضاشده + recovery مستند است.
6. رازها روی روتر عملاً در کانفیگ و بکاپ‌اند؛ پس بکاپ = راز. رمزنگاری بکاپ، redaction در لاگ/خروجی، و مجوز فایل 0600 حداقل‌ها هستند، نه آپشن.

---

## ۱. جلوگیری از نشت DNS

### ۱.۱ تعریف دقیق نشت

- **[تأییدشده]** نشت یعنی پرس‌وجوی DNS از مسیری غیر از مسیر موردنظر (تونل/VPN یا resolver منتخب) برود، یا به resolver دیگری برسد؛ ناهماهنگی جغرافیای DNS و IP خروجی همان چیزی است که سرویس‌های استریم/بانک برای تشخیص VPN می‌سنجند. منبع: https://github.com/egc112/openwrt-egc-add-on/blob/HEAD/stop-dns-leak/README.md
- **[تأییدشده]** «نشت معکوس» هم وجود دارد: با PBR، اگر همه DNS از تونل برود، کلاینتِ روی WAN هم DNS تونل را می‌گیرد و سایت‌هایی خراب می‌شوند. همان منبع بالا.
- **[استنتاج HomeNet]** در HomeNet «مسیر موردنظر» برای هر دستگاه/گروه تعریف می‌شود (WAN مستقیم، تونل، bonding)؛ پس نشت باید نسبت به سیاست همان دستگاه سنجیده شود، نه یک قانون سراسری.

### ۱.۲ DoH و DoT: چه می‌کنند و چه نمی‌کنند

- **[تأییدشده]** DoT یعنی DNS داخل TLS روی TCP/853 (RFC 7858) و DoH یعنی پیام DNS داخل HTTPS روی 443 (RFC 8484)؛ DoQ روی UDP/853 است (RFC 9250). منابع: https://meghraj.dev/posts/dns-over-https-explained-doh-vs-dot-on-or-off و https://nhimg.org/encrypted-dns-doh-dot-guide
- **[تأییدشده]** هر دو پرس‌وجو را از ناظر مسیر پنهان می‌کنند، اما از خود resolver پنهان نمی‌کنند و SNI/IP مقصد بعدی را هم پنهان نمی‌کنند. منبع: https://meghraj.dev/posts/dns-over-https-explained-doh-vs-dot-on-or-off
- **[تأییدشده]** پورت اختصاصی 853، DoT را قابل شناسایی و قابل بستن می‌کند؛ DoH روی 443 با ترافیک وب مخلوط می‌شود و بستن انتخابی‌اش سخت است. منبع: https://scan.now/guides/secure-dns-explained
- **[تأییدشده]** روی OpenWrt الگوی رایج: dnsmasq در LAN می‌ماند (DHCP + نام‌های محلی + کش) و upstream را به پروکسی محلی می‌دهد؛ https-dns-proxy برای DoH (پیش‌فرض 127.0.0.1:5053) یا Stubby برای DoT (127.0.0.1:5453). منبع: https://www.dnsium.com/blog/openwrt-encrypted-dns-doh-dot
- **[ادعا/تجربه]** «DoH همیشه بهتر از DoT است» ادعای بازاری است؛ برای گیت‌وی، DoT به‌خاطر قابلیت حاکمیت (بستن/هدایت 853) و سادگی اشکال‌زدایی اغلب انتخاب مهندسی بهتری است، و DoH وقتی لازم است که شبکه بالادست 853 را ببندد.
- **[استنتاج HomeNet]** HomeNet باید هر دو را به‌عنوان upstream قابل انتخاب بدهد، اما پیش‌فرض را DoT با اعتبارسنجی گواهی (strict، نه opportunistic) بگذارد و fallback خاموش به DNS ساده را ممنوع کند؛ fallback فقط با هشدار صریح در داشبورد.

### ۱.۳ dnsmasq + SmartDNS و split-DNS

- **[تأییدشده]** dnsmasq اگر resolv.conf را بخواند، از همه upstreamهای شناخته‌شده می‌پرسد و سریع‌ترین را برمی‌دارد؛ ترتیب و dns_metric و حتی strict-order تضمین ضد نشت نیستند. منبع: https://github.com/egc112/openwrt-egc-add-on/blob/HEAD/stop-dns-leak/README.md
- **[تأییدشده]** ترکیب `noresolv=1` + فهرست صریح `server` و `peerdns=0` روی WAN یعنی dnsmasq فقط به resolverهای تعیین‌شده می‌رود و DNS تبلیغ‌شده ISP وارد بازی نمی‌شود. همان منبع.
- **[تأییدشده]** الگوی dnsmasq→SmartDNS (پورت نمونه 6053) برای split بر اساس دامنه/گروه upstream استفاده می‌شود؛ دامنه‌های داخلی به گروه داخلی و بقیه به گروه خارجی/تونل می‌روند. منبع: https://github.com/houminxi/surflare-watchdog/blob/HEAD/router/README.md
- **[ادعا/تجربه]** SmartDNS با پرس‌وجوی هم‌زمان از چند upstream و انتخاب سریع‌ترین، برای دورزدن پاسخ‌های خالی/دستکاری‌شده مفید گزارش شده، اما همین «همه را بپرس» اگر گروه‌بندی اشتباه باشد خودش نشت است. منبع تجربه: https://www.andy-y.cn/en/posts/campus-ipv6-notes/
- **[تأییدشده]** dnsmasq به‌تنهایی per-source-IP upstream ندارد؛ تفکیک بر اساس منبع نیازمند چند نمونه resolver، یا redirect با nftables، یا DHCP option 6، یا PBR DNS policy است. منبع: https://forum.openwrt.org/t/split-dns-can-of-worms-or-trying-to-figure-out-best-ways/241577/1
- **[استنتاج HomeNet]** معماری پیشنهادی: یک نمونه dnsmasq برای DHCP/نام محلی، و برای هر «کلاس سیاست» (مستقیم/تونل/کودک/IoT) یک نمونه resolver جدا روی IP یا پورت جدا، با upstream و مسیر خروجی قفل‌شده به همان کلاس. این از ترفندهای تک‌نمونه‌ای قابل تست‌تر است.

### ۱.۴ Hijack / Redirect پورت 53

- **[تأییدشده]** قانون redirect در fw4/nftables همه TCP/UDP پورت 53 از LAN را به resolver روتر برمی‌گرداند، هر DNSای که کلاینت هاردکد کرده باشد (مثل 8.8.8.8). منبع: https://forum.openwrt.org/t/solved-user-guide-dns-hijacking/174198
- **[تأییدشده]** این قانون DoH/DoT کلاینت را نمی‌گیرد، چون پورت دیگری است؛ برای DoT می‌توان 853 خروجی را reject کرد و برای DoH باید سراغ فهرست IPهای DoH شناخته‌شده (مثل banIP feed مربوط به doh) یا canary رفت. منابع: https://forum.openwrt.org/t/prevent-dns-sharing-between-interfaces/239181/3 و https://maxdoubin.com/blog/encrypted-dns-and-internal-name-resolution
- **[تأییدشده]** دامنه canary فایرفاکس `use-application-dns.net` اگر NXDOMAIN بگیرد، DoH پیش‌فرض مرورگر خاموش می‌شود؛ این قرارداد موزیلاست، نه استاندارد، و بقیه ملزم به رعایتش نیستند. منبع: https://maxdoubin.com/blog/encrypted-dns-and-internal-name-resolution
- **[تأییدشده]** استانداردهای جدیدتر: DDR (RFC 9462) و DNR (RFC 9463) به شبکه اجازه می‌دهند resolver رمزنگاری‌شده خودش را تبلیغ کند تا کلاینت به‌جای دورزدن، به همان ارتقا یابد. منبع: https://nhimg.org/encrypted-dns-doh-dot-guide
- **[ادعا/تجربه]** بستن کامل DoH با فهرست IP، مسابقه تسلیحاتی است و false positive دارد (IP مشترک CDN)؛ به‌عنوان لایه کمکی خوب است، به‌عنوان تنها دفاع نه.
- **[استنتاج HomeNet]** سیاست پیش‌فرض: redirect اجباری 53 (v4 و v6)، reject خروجی 853 مگر به resolver منتخب، پاسخ NXDOMAIN به canary، و گزینه شفاف «مسدودسازی DoH شناخته‌شده» با گزارش در داشبورد؛ هر استثنا per-device و با برچسب «این دستگاه DNS خودش را دارد».

### ۱.۵ DNS به‌ازای هر دستگاه (per-device)

- **[تأییدشده]** سه سازوکار مستند: (الف) DHCP option 6 با tag بر اساس MAC/static lease، (ب) redirect با src_mac/src_ip در nftables به resolver دلخواه، (ج) چند نمونه dnsmasq و هدایت هر گروه به نمونه خودش. منبع: https://github.com/egc112/openwrt-egc-add-on/blob/HEAD/stop-dns-leak/README.md
- **[تأییدشده]** option 6 فقط پیشنهاد است؛ کلاینت سرکش یا Private DNS موبایل آن را نادیده می‌گیرد، پس بدون redirect اجباری تضمین نیست. همان منبع و https://forum.openwrt.org/t/split-dns-can-of-worms-or-trying-to-figure-out-best-ways/241577/1
- **[تأییدشده]** PBR DNS policy در OpenWrt می‌تواند بر اساس MAC/IP/interface پرس‌وجو را به DNS تونل یا IP مشخص بفرستد، ولی در عوض dnsmasq و سیاست‌های دامنه‌ای (nftset) برای آن دستگاه از کار می‌افتند. منبع: https://github.com/mossdef-org/docs.mossdef.org/blob/HEAD/pbr/1.1.9/README.md
- **[استنتاج HomeNet]** مدل داده داشبورد: هر دستگاه یک «پروفایل DNS» دارد (دنباله‌روی سیاست مسیر / resolver سفارشی / آزاد) و موتور سیاست آن را به ترکیب tag+redirect+نمونه resolver ترجمه می‌کند؛ کاربر نباید nftables ببیند.
- **[استنتاج HomeNet]** MAC تصادفی موبایل‌ها per-device را می‌شکند؛ باید هشدار و راهنمای «MAC ثابت برای این شبکه» و جایگزین مبتنی بر VLAN/SSID جدا در UI باشد.

### ۱.۶ نشت از خود روتر (OUTPUT)

- **[تأییدشده]** پرس‌وجوی dnsmasq ترافیک خروجی خود روتر است، نه forward؛ پس kill switch فقط-forward جلوی نشت DNS روتر را نمی‌گیرد و باید مسیر upstream resolver هم قفل شود. منبع: http://wiki.365finds.com/en/articles/vpn-run-b403959d22f9420aa7a31b2062cbfae4/
- **[تأییدشده]** بوت‌استرپ مشکل مرغ‌وتخم دارد: برای وصل‌شدن تونل گاهی باید نام endpoint حل شود؛ این حل اولیه نباید بهانه نشت دائمی شود (IP ثابت endpoint، یا resolver بوت‌استرپ محدود و لاگ‌شده).
- **[استنتاج HomeNet]** برای هر resolver نمونه، خروجی با fwmark و جدول خودش قفل شود؛ اگر تونل خوابید، resolver تونلی باید SERVFAIL بدهد، نه اینکه از WAN بپرسد.

---

## ۲. طراحی Kill Switch

### ۲.۱ چرا مسیریابی به‌تنهایی نشت می‌کند

- **[تأییدشده]** در Linux اگر جدول اختصاصی PBR مسیر پیش‌فرضش را از دست بدهد (تونل افتاد، PPPoE قطع و وصل شد)، lookup روی جدول miss خاتمه نمی‌یابد و کرنل سراغ rule بعدی و در نهایت جدول main می‌رود؛ یعنی ترافیک بی‌صدا از WAN بیرون می‌رود. منبع: http://wiki.365finds.com/en/articles/vpn-run-cffc869a9f134c2b86b56d781fd8db58/
- **[تأییدشده]** اگر forwarding lan→wan در فایروال باز مانده باشد، همان لحظه NAT و conntrack نشت را کامل می‌کنند. همان منبع.
- **[استنتاج HomeNet]** هر طراحی‌ای که فقط `ip rule` + مسیر تونل باشد، در HomeNet مردود است؛ تست پذیرش باید قطع عمدی تونل و PPPoE flap را شامل شود.

### ۲.۲ لایه یک: nftables با default-drop در forward

- **[تأییدشده]** الگوی مرجع: chain forward با `policy drop`، اجازه فقط LAN→VPN و برگشت established/related و LAN→LAN، و drop بقیه؛ قانون کشنده باید در forward باشد نه فقط output، چون دستگاه‌های LAN از روتر عبور می‌کنند. منبع: https://www.bigiron.cc/guides/self-hosted-vpn-killswitch-pattern-for-your-router
- **[تأییدشده]** جدول `inet` هر دو خانواده v4/v6 را پوشش می‌دهد؛ با این حال برای IPv6 بدون تونل، drop صریح forward6 پیش‌فرض امن است. همان منبع.
- **[تأییدشده]** خروجی خود روتر (OUTPUT) باید دست‌کم برای handshake تونل و DNS بوت‌استرپ باز بماند؛ بستن کور OUTPUT تونل را هم می‌کشد. همان منبع و http://wiki.365finds.com/en/articles/vpn-run-b403959d22f9420aa7a31b2062cbfae4/
- **[ادعا/تجربه]** محدودکردن OUTPUT به فقط endpoint تونل و resolver منتخب «کمربند و بند شلوار» است ولی نگهداری‌اش هنگام تغییر endpoint دردسر دارد؛ برای HomeNet با تولید خودکار قانون از کانفیگ، این دردسر قابل حذف است و توصیه می‌شود.
- **[استنتاج HomeNet]** قوانین باید از مدل سیاست تولید شوند (نه دست‌نویس)، با شمارنده (counter) و کامنت پایدار، تا داشبورد بتواند «چند بسته توسط kill switch افتاد» را نشان دهد؛ drop بی‌صدا و بی‌شمارنده برای کاربر خانگی یعنی «اینترنت خراب است» و خاموش‌کردن کل حفاظت.

### ۲.۳ لایه دو: جدول اختصاصی + blackhole

- **[تأییدشده]** الگوی مکمل: بسته‌های گروه محافظت‌شده با fwmark علامت می‌خورند، فقط جدول اختصاصی را می‌بینند، مسیر اصلی آن جدول تونل است و مسیر fallback کم‌اولویت‌تر `blackhole` است؛ با افتادن تونل، تنها blackhole می‌ماند و ترافیک drop می‌شود، نه اینکه به WAN برگردد. منابع: https://www.cortex-university.com/services/protonvpn-wgproton.html و https://www.cortex-university.com/docs/runbooks/router-vpn.html
- **[تأییدشده]** خاموش‌کردن route خودکار WireGuard (`route_allowed_ips=0` / `Table=off`) و ساختن دستی همه مسیرها، از hijack مسیر پیش‌فرض کل روتر جلوگیری می‌کند. همان منابع و https://www.bigiron.cc/guides/self-hosted-vpn-killswitch-pattern-for-your-router
- **[استنتاج HomeNet]** ترکیب هر دو لایه اجباری است: blackhole جلوی fallback مسیریابی را می‌گیرد و nftables جلوی هر مسیری که از هر راه دیگری ساخته شود (route دستی، باگ netifd، کانفیگ خراب). دفاع در عمق یعنی خرابی یکی، نشت نیست.

### ۲.۴ Watchdog و خودترمیمی

- **[ادعا/تجربه]** watchdog دوره‌ای که handshake کهنه WireGuard (مثلاً بیش از ۲۰۰ ثانیه) را تشخیص و تونل را restart می‌کند، در عمل خانگی جواب داده است. منبع: https://www.cortex-university.com/services/protonvpn-wgproton.html
- **[ادعا/تجربه]** الگوی apply با auto-rollback: پشتیبان کانفیگ + تایمر تأیید (مثلاً ۶۰۰ ثانیه)؛ اگر اپراتور تأیید نکرد، روتر خودش به حالت قبل برمی‌گردد تا تغییرِ قطع‌کننده لینک خودش را خنثی کند. منبع: https://www.cortex-university.com/docs/runbooks/router-vpn.html
- **[استنتاج HomeNet]** watchdog HomeNet سه وظیفه جدا دارد: (۱) سلامت تونل و restart با backoff، (۲) سلامت قوانین (اگر جدول nftables یا blackhole ناپدید شد، بازسازی فوری + هشدار)، (۳) سلامت مسیر (probe خروجی از هر WAN/تونل و ثبت در داشبورد). هر سه باید در لاگ ساخت‌یافته دیده شوند.
- **[استنتاج HomeNet]** watchdog نباید برای «درست‌کردن اینترنت» kill switch را باز کند؛ تنها اقدام مجازش restart تونل و بازسازی قوانین بسته است. بازکردن مسیر مستقیم فقط با اقدام صریح کاربر و تایمر انقضا.

### ۲.۵ حالت‌های خاص HomeNet: چند WAN و bonding

- **[استنتاج HomeNet]** در multi-WAN، «WAN مستقیم» یک مقصد نیست چند مقصد است؛ kill switch باید همه egressهای فیزیکی (DSL/PPPoE، سلولی، WAN دوم) را برای گروه محافظت‌شده ببندد، نه فقط wan پیش‌فرض را. تست باید failover بین WANها را هم پوشش دهد.
- **[استنتاج HomeNet]** در bonding/aggregation، افتادن یک پا نباید سیاست را عوض کند؛ گروه محافظت‌شده یا از تونلِ روی هر پا می‌رود یا drop می‌شود.
- **[استنتاج HomeNet]** ترافیک مدیریت روتر (داشبورد، SSH) هرگز نباید پشت kill switch گیر کند؛ مسیر مدیریت LAN همیشه باز و از سیاست تونل جداست.

---

## ۳. بردارهای نشت IPv6

### ۳.۱ نقشه آدرس‌ها و چرا IPv6 «خاموش» نیست

- **[تأییدشده]** link-local ‏(`fe80::/10`) روی هر اینترفیس اجباری است، ULA ‏(`fc00::/7`، عملاً `fd00::/8`) معادل RFC1918 است و GUA ‏(`2000::/3`) جهانی و بدون NAT است. منبع: https://www.hackuniversity.dev/cheatsheets/networking/ipv6
- **[تأییدشده]** حتی بدون روتر IPv6، هاست‌ها آدرس link-local دارند و به NDP جواب می‌دهند؛ یعنی «IPv6 نداریم» روی LAN معمولاً نادرست است. منبع: https://skills.lc/xalgord/xalgorix/xalgord-xalgorix-internal-tools-skills-data-network-security-exploiting-ipv6-vulnerabilities-skill-md
- **[تأییدشده]** فایروال فقط-v4 یعنی سرویس‌ها روی v6 کاملاً بازند؛ هر دو ruleset باید نوشته شود و بستن همه ICMPv6، NDP و PMTUD و SLAAC را می‌شکند. منبع: https://www.hackuniversity.dev/cheatsheets/networking/ipv6

### ۳.۲ RA / SLAAC / DHCPv6

- **[تأییدشده]** SLAAC از Router Advertisement پیشوند /64 می‌گیرد و هاست خودش آدرس می‌سازد؛ پرچم‌های RA تعیین می‌کنند آدرس از SLAAC بیاید (A) یا DHCPv6 ‏(M) و DNS از DHCPv6 ‏(O) یا از خود RA با RDNSS. منبع: https://www.hackuniversity.dev/cheatsheets/networking/ipv6
- **[تأییدشده]** DHCPv6 هرگز default gateway نمی‌دهد؛ روتر همیشه از RA می‌آید، پس بستن RA یعنی شکستن IPv6 حتی با DHCPv6 سالم. همان منبع.
- **[تأییدشده]** اگر تونل فقط v4 باشد ولی روتر RA با پیشوند جهانی بدهد، سیستم‌عامل ترافیک `2000::/3` را مستقیم از link-local روتر بیرون می‌فرستد و VPN دور زده می‌شود. منبع: https://stepdiag.com/guide/vpn-leak-test-failed-dns-webrtc-fix
- **[تأییدشده]** RA جعلی (rogue RA) از هر هاستی ممکن است و حمله mitm6 روی ویندوز از همین راه DNS قربانی را می‌گیرد؛ RA Guard سوییچ و فیلتر RA از سمت LAN دفاع‌اند. منابع: https://www.hackuniversity.dev/cheatsheets/networking/ipv6 و https://skills.lc/xalgord/xalgorix/xalgord-xalgorix-internal-tools-skills-data-network-security-exploiting-ipv6-vulnerabilities-skill-md
- **[استنتاج HomeNet]** سه حالت مجاز و فقط همین سه: (الف) IPv6 کامل از تونل با RA کنترل‌شده HomeNet، (ب) IPv6 مستقیم آگاهانه برای گروه غیرمحافظت‌شده + drop6 برای گروه محافظت‌شده، (ج) IPv6 خاموش در LAN محافظت‌شده (بدون RA، بدون DHCPv6، drop forward6) با توضیح شفاف در UI. حالت پیش‌فرض نصب: (ج) تا وقتی تونل v6 ثابت نشده.
- **[استنتاج HomeNet]** HomeNet باید RA ورودی از LAN را drop کند (فقط خودش RA بدهد) و RDNSS را فقط به resolver خودش اشاره دهد.

### ۳.۳ ULA و link-local به‌عنوان مسیر فرار محلی

- **[استنتاج HomeNet]** ULA برای مدیریت و نام‌های داخلی مفید است، اما اگر سرویس مدیریت روی ULA و GUA هر دو گوش دهد، سیاست «فقط LAN» باید هر دو را پوشش دهد؛ تست اسکن v6 از سمت WAN و از VLAN مهمان لازم است.
- **[استنتاج HomeNet]** DNS روی link-local روتر (`fe80::1`) هم باید زیر redirect/hijack بیاید؛ وگرنه کلاینت با DNS link-local از سیاست per-device فرار می‌کند.
- **[ادعا/تجربه]** نشت شناسه سخت‌افزاری در آدرس EUI-64 قدیمی است و سیستم‌های مدرن آدرس privacy/stable-random می‌سازند؛ HomeNet نباید برای شناسایی دستگاه به IID تکیه کند. منبع: https://www.hackuniversity.dev/cheatsheets/networking/ipv6

### ۳.۴ Teredo / 6to4 / ISATAP و تونل‌های گذار

- **[تأییدشده]** Teredo ‏(`2001::/32`، UDP/3544)، 6to4 ‏(`2002::/16`، پروتکل 41) و ISATAP ترافیک IPv6 را داخل IPv4 کپسوله می‌کنند و از فایروال فقط-v4 رد می‌شوند؛ Teredo حتی از پشت NAT اتصال ورودی ممکن می‌کند. منابع: https://www.hackuniversity.dev/cheatsheets/networking/ipv6 و http://ftp.funet.fi/rfc/rfc7123.txt.pdf
- **[تأییدشده]** RFC 7123 صریحاً می‌گوید IPv6 برنامه‌ریزی‌نشده و مکانیزم‌های گذار می‌توانند باعث نشت VPN و در دسترس‌شدن جهانی هاست داخلی شوند. منبع: http://ftp.funet.fi/rfc/rfc7123.txt.pdf
- **[تأییدشده]** بستن عملی: drop پروتکل 41 و UDP/3544 در هر دو جهت، مگر استثنای صریح. منبع: https://www.agskills.dev/mukul975/Anthropic-Cybersecurity-Skills/exploiting-ipv6-vulnerabilities
- **[استنتاج HomeNet]** این دو بستن باید در قالب سیاست پیش‌فرض HomeNet باشد و در داشبورد با زبان ساده توضیح داده شود («تونل‌های قدیمی IPv6 بسته‌اند»)، نه قانون مخفی.

### ۳.۵ Happy Eyeballs و اولویت v6

- **[ادعا/تجربه]** مرورگرها و سیستم‌ها v6 را ترجیح می‌دهند؛ پس حتی نشت جزئی v6 عملاً مسیر اصلی ترافیک وب می‌شود و تست نشت فقط-v4 گمراه‌کننده است. منبع: https://www.bigiron.cc/guides/self-hosted-vpn-killswitch-pattern-for-your-router
- **[استنتاج HomeNet]** صفحه «تست نشت» داشبورد باید هر چهار را جدا نشان دهد: IP خروجی v4، IP خروجی v6، resolver دیده‌شده، و وضعیت Teredo/6to4؛ سبزِ کلی بدون جزئیات ممنوع.

---

## ۴. سخت‌سازی WebUI

### ۴.۱ الگوهای CVE در پنل‌های روتر (درس، نه ترس)

- **[تأییدشده]** نمونه ACL اشتباه: در یک روتر OpenWrt-محور، فایل ACL مربوط به unauthenticated متد نوشتنی `uci.apply` را سفید کرده بود و مهاجم بدون لاگین کانفیگ را دستکاری می‌کرد (CWE-862). منبع: https://www.sentinelone.com/vulnerability-database/cve-2026-101000/
- **[تأییدشده]** نمونه نبود rate-limit: پنل LuCI یک روتر تجاری بدون محدودیت تلاش، lockout یا CAPTCHA اجازه brute-force نامحدود رمز ادمین از LAN می‌داد (CWE-307) و با command injection احرازشده زنجیره RCE می‌ساخت. منبع: https://aleksazatezalo.medium.com/critical-command-injection-vulnerability-in-gl-inet-gl-axt1800-router-firmware-e6d67d81ee51
- **[تأییدشده]** نمونه باگ پیش از لاگین: نقص ۱۳ساله uhttpd-mod-ubus در OpenWrt اجازه اجرای دستور root بدون احراز هویت از سمت هرکس که به WebUI برسد می‌داد (GHSA-788h-w5m4-j5xv، CVSS 9.8) و تغییر رمز کمکی نمی‌کرد؛ دفاع، به‌روزرسانی و محدودکردن دسترسی بود. منبع: https://www.thefactum.ai/articles/5dc80ef0-cb6e-4a4a-89c7-c78c7ea9de54
- **[تأییدشده]** نمونه ACL ناسازگار + path traversal: کاربر کم‌امتیاز LuCI از راه افزونه کانتینر به root می‌رسید (CVE-2026-72842). منبع: https://wasteland.me/intel/CVE-2026-72842
- **[استنتاج HomeNet]** چهار درس مستقیم: (۱) سطح unauthenticated باید فهرست سفید حداقلی و تست‌شده باشد، (۲) rate-limit جزو احراز هویت است نه آپشن، (۳) وب‌سرور و RPC هم کد حمله‌پذیرند و باید به‌روز و کم‌سطح باشند، (۴) هر افزونه/قابلیت تازه یک مرز ACL تازه است و تست مجوز می‌خواهد.

### ۴.۲ احراز هویت و رمز

- **[تأییدشده]** OWASP: Argon2id با حداقل 19MiB حافظه، t=2، p=1؛ اگر نبود scrypt با N=2^17؛ bcrypt فقط legacy با cost حداقل ۱۰ و سقف ۷۲ بایت؛ PBKDF2-HMAC-SHA256 با 600k تکرار برای FIPS. منبع: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- **[ادعا/تجربه]** روی CPU ضعیف روتر، پارامتر OWASP ممکن است لاگین را چند ثانیه‌ای کند؛ راه درست اندازه‌گیری روی سخت‌افزار هدف و انتخاب ردیف هم‌قدرت پایین‌ترِ جدول OWASP است، نه برگشت به هش سریع. منبع جدول ردیف‌های هم‌قدرت: https://dev.to/ricco020/argon2id-scrypt-bcrypt-pbkdf2-reading-the-owasp-parameter-table-and-picking-a-row-2i5n
- **[استنتاج HomeNet]** رمز پیش‌فرض سراسری ممنوع؛ یا رمز یکتای چاپ‌شده روی دستگاه، یا اجبار ساخت رمز در اولین راه‌اندازی از LAN، و تا قبل از آن WebUI فقط صفحه راه‌اندازی بدهد. رمز خالی root الگوی قدیمی OpenWrt برای محصول خانگی قابل قبول نیست.
- **[استنتاج HomeNet]** نقش‌ها از روز اول: admin و viewer (فقط مشاهده)؛ viewer نباید به هیچ endpoint نوشتنی، حتی با دستکاری درخواست، برسد (تست خودکار ماتریس مجوز).
- **[استنتاج HomeNet]** بازیابی رمز فقط با دسترسی فیزیکی (دکمه reset / کنسول)؛ «فراموشی رمز» ایمیلی روی روتر خانگی سطح حمله بی‌فایده است.

### ۴.۳ Session و کوکی

- **[تأییدشده]** کوکی نشست سخت‌شده: `__Host-` prefix، ‏Secure، ‏HttpOnly، ‏SameSite=Lax یا Strict، ‏Path=/، بدون Domain، شناسه تصادفی حداقل ۱۲۸ بیت سمت سرور. منابع: https://anglerstone.com/training/insecure-cookie-attributes.html و https://calculator-toolbox.com/apps/learn/sec-web-security/cookies/
- **[تأییدشده]** HttpOnly جلوی خواندن کوکی با اسکریپت را می‌گیرد ولی جلوی استفاده XSS از نشست را نه؛ SameSite دفاع در عمق CSRF است نه جایگزین توکن. همان منابع.
- **[تأییدشده]** چرخش شناسه نشست هنگام لاگین، انقضای idle و absolute، و ابطال سمت سرور هنگام logout و تغییر رمز لازم است. منبع: https://calculator-toolbox.com/apps/learn/sec-web-security/cookies/
- **[استنتاج HomeNet]** نشست به IP/MAC قفل نشود (موبایل در LAN جابه‌جا می‌شود)؛ به‌جایش انقضای کوتاه برای عملیات حساس و re-auth برای تغییرهای خطرناک (بازکردن kill switch، export بکاپ، تغییر رمز، فلش فریم‌ور).

### ۴.۴ CSRF و CORS

- **[تأییدشده]** دفاع اصلی توکن anti-CSRF تصادفی per-session در هر فرم/درخواست نوشتنی و رد درخواست بدون توکن درست است؛ SameSite لایه دوم است. منبع: https://treehouseintheforest.nl/fundamentals/security/web-application-security.html
- **[استنتاج HomeNet]** همه عملیات نوشتنی فقط POST/PUT/DELETE با توکن؛ هیچ GET نباید وضعیت عوض کند (الگوی کلاسیک CSRF روترها: تغییر DNS با یک تگ img).
- **[استنتاج HomeNet]** بررسی Origin/Referer به‌عنوان لایه سوم برای درخواست‌های نوشتنی، و CORS پیش‌فرض بسته؛ API داشبورد فقط same-origin.
- **[استنتاج HomeNet]** DNS rebinding دفاع جدا می‌خواهد: اعتبارسنجی Host header علیه فهرست نام/IPهای مجاز روتر، وگرنه سایت مخرب از مرورگر کاربر به 192.168.1.1 می‌رسد. این نکته در منابع بالا نیامده و **[استنتاج]** است؛ باید با تست ثابت شود.

### ۴.۵ TLS روی LAN و معضل گواهی

- **[تأییدشده]** HSTS فقط روی HTTPS معنا دارد و OWASP max-age دوساله را پیشنهاد می‌کند؛ برای نام عمومی معتبر است، برای IP خصوصی و گواهی self-signed عملاً قفل‌شدن کاربر می‌سازد. منبع: https://www.alexherrera.dev/en/blog/how-to-secure-a-web-application
- **[ادعا/تجربه]** گواهی self-signed با هشدار مرورگر، کاربر خانگی را به کلیک‌کردن روی هشدار عادت می‌دهد و امنیت واقعی را کم می‌کند؛ راه‌های میانی: CA محلی HomeNet با راهنمای نصب یک‌باره، یا نام محلی با گواهی عمومی از راه DNS-01 برای دامنه‌ای که کاربر دارد.
- **[استنتاج HomeNet]** پیش‌فرض: HTTPS با گواهی تولیدشده روی دستگاه + fingerprint قابل مشاهده در داشبورد و روی برچسب/QR راه‌اندازی؛ HTTP فقط redirect به HTTPS یا صفحه راه‌اندازی اولیه، هرگز پنل کامل روی HTTP.
- **[استنتاج HomeNet]** مدیریت از WAN پیش‌فرض خاموش؛ روشن‌کردنش هشدار صریح، IP allowlist و لاگ جدا می‌خواهد. درس CVEهای بالا: هرکس به WebUI برسد، سطح حمله کامل را دارد.

### ۴.۶ Rate limit، هدرها و کم‌کردن سطح

- **[تأییدشده]** نبود محدودیت تلاش لاگین به‌تنهایی یک آسیب‌پذیری ثبت‌شده است (CWE-307). منبع: https://aleksazatezalo.medium.com/critical-command-injection-vulnerability-in-gl-inet-gl-axt1800-router-firmware-e6d67d81ee51
- **[استنتاج HomeNet]** محدودیت پلکانی per-IP و سراسری، تأخیر فزاینده، و قفل موقت با اطلاع در داشبورد؛ بدون CAPTCHA خارجی (روتر آفلاین هم باید کار کند).
- **[استنتاج HomeNet]** هدرهای امنیتی: CSP سخت‌گیرانه بدون inline script، ‏`X-Content-Type-Options: nosniff`، ‏frame-ancestors 'none'، ‏Referrer-Policy، و حذف هدرهای افشاکننده نسخه.
- **[استنتاج HomeNet]** آپلود فایل (بکاپ/فریم‌ور) فقط بعد از احراز هویت و re-auth، با سقف حجم، بررسی نوع از محتوا نه پسوند، و پردازش در مسیر جدا از وب‌سرور با کمترین امتیاز ممکن.
- **[استنتاج HomeNet]** لاگ امنیتی جدا از لاگ سیستم: لاگین موفق/ناموفق، تغییر سیاست، export، فلش؛ بدون ثبت راز و رمز در لاگ.

---

## ۵. امضای به‌روزرسانی فریم‌ور و کانفیگ

### ۵.۱ ابزارها: signify / minisign / usign

- **[تأییدشده]** usign ابزار OpenWrt بر پایه Ed25519 است؛ کلید با `usign -G` ساخته، تصویر با `usign -S` امضا و با `usign -V` و کلید عمومی بررسی می‌شود و امضا روی کل فایل نهایی است؛ هر تغییر بعد از امضا، حتی padding، آن را می‌شکند. منبع: https://hermetry.com/docs/devices/build-and-sign-firmware/
- **[تأییدشده]** در sysupgrade اوپن‌ویرت، اعتبارسنجی تصویر شامل بررسی امضا با کلیدهای عمومی روی دستگاه و تطابق دستگاه/پلتفرم است و تصویر خراب حتی با force هم نباید رد شود. منبع: https://deepwiki.com/ansuel/openwrt/6.3-firmware-upgrade-(sysupgrade)-framework
- **[تأییدشده]** minisign از خانواده signify است و سازگاری‌اش با signify در نسخه‌های کلاسیک Ed25519 حفظ شده؛ نسخه‌های تازه‌تر الگوریتم پساکوانتومی هم افزوده‌اند که با کلاینت قدیمی خوانا نیست. منبع: https://github.com/jedisct1/minisign/releases
- **[ادعا/تجربه]** چک‌سام تنها (md5/sha256 بدون امضا) فقط خرابی تصادفی را می‌گیرد، نه جایگزینی مخرب را؛ هرجا چک‌سام در کانال جدا از فایل نیاید، ارزش امنیتی ندارد. منبع بحث: https://boardor.com/blog/openwrt-firmware-signing-and-verification
- **[استنتاج HomeNet]** انتخاب: Ed25519 با قالب usign یا minisign (ساده، کوچک، بدون PKI سنگین)؛ کلید خصوصی فقط در محیط انتشار آفلاین/CI محافظت‌شده، روی دستگاه فقط کلید عمومی. دو کلید فعال برای چرخش بدون قفل‌شدن دستگاه‌های قدیمی.

### ۵.۲ چه چیزی باید امضا شود

- **[استنتاج HomeNet]** مانیفست امضاشده شامل: هش تصویر، مدل دستگاه، نسخه، حداقل نسخه قابل ارتقا، و شماره سریال انتشار (ضد rollback). امضای فقط فایل بدون مانیفست، حمله downgrade به نسخه آسیب‌پذیر قدیمی را باز می‌گذارد.
- **[استنتاج HomeNet]** کانفیگ و بکاپ وارداتی هم باید یا امضا داشته باشند یا دست‌کم پس از import در حالت «اعتماد نشده» با بازبینی تفاوت‌ها اعمال شوند؛ import کور کانفیگ معادل اجرای کد است.
- **[ادعا/تجربه]** اسکریپت نصب از راه دور هم باید امضا شود و کاربر بتواند قبل از اجرا به‌عنوان root آن را بررسی کند؛ الگوی عملی در منبع زیر دیده می‌شود. منبع: https://github.com/Ace1337z/AW1000_BYTE_NSS

### ۵.۳ A/B، watchdog و rollback

- **[تأییدشده]** الگوی A/B: دو اسلات، نوشتن روی اسلات غیرفعال هنگام اجرای اسلات فعال، سوئیچ بوت‌لودر در ریبوت، و برگشت خودکار اگر بوت یا health-check شکست خورد؛ قطع برق وسط نوشتن اسلات فعال را دست‌نخورده می‌گذارد. منابع: https://github.com/cubeos-app/docs/blob/HEAD/architecture/11_OTA_ASSESSMENT.md و https://www.opulion.dev/guides/mender-swupdate-rauc-embedded-linux-updates
- **[تأییدشده]** RAUC و SWUpdate هر دو A/B و امضا و rollback دارند؛ RAUC باندل امضاشده SquashFS و `mark-good` دارد و SWUpdate انعطاف handler بیشتری دارد؛ هر دو فقط نیمه دستگاه‌اند و سرور انتشار جدا لازم است. منبع: https://www.opulion.dev/guides/mender-swupdate-rauc-embedded-linux-updates
- **[ادعا/تجربه]** شمارنده تلاش بوت (مثلاً ۳ بار) + watchdog سخت‌افزاری + مهلت mark-good (مثلاً چند دقیقه) ترکیب عملیاتی رایج است. منبع: https://portfolio.shaharyarshakir.workers.dev/notes/embedded-linux-ota-updates-rauc-mender
- **[استنتاج HomeNet]** روی سخت‌افزار فلش‌کوچک (D5H) A/B کامل شاید جا نشود؛ حداقل قابل قبول: sysupgrade امضاشده + حفظ کانفیگ + recovery مستند و تست‌شده (TFTP/serial) + عدم فلش بوت‌لودر در به‌روزرسانی عادی. ادعای A/B بدون اثبات روی همان برد ممنوع.
- **[استنتاج HomeNet]** health-check بعد از آپدیت باید شبکه را هم بسنجد (داشبورد بالا، DNS جواب می‌دهد، kill switch قوانینش سر جاست) نه فقط «کرنل بوت شد»؛ وگرنه آپدیتِ نشت‌دهنده mark-good می‌گیرد.

### ۵.۴ کانال انتشار

- **[استنتاج HomeNet]** دانلود فقط HTTPS با اعتبارسنجی گواهی، اما اعتماد نهایی به امضاست نه TLS؛ سرور هک‌شده نباید بتواند تصویر جعلی بدهد، فقط می‌تواند آپدیت را نگه دارد.
- **[استنتاج HomeNet]** انتشار پلکانی و توقف خودکار هنگام خطای دسته‌جمعی برای وقتی که ناوگان بزرگ شد؛ برای امروز، کانال stable/beta جدا و changelog فارسی/انگلیسی کافی است.

---

## ۶. نگهداری رازها روی روتر

### ۶.۱ واقعیت: کانفیگ یعنی راز

- **[تأییدشده]** کلید خصوصی WireGuard روی OpenWrt داخل `/etc/config/network` است و هر بکاپ کانفیگ آن را دارد؛ پس بکاپ‌ها محرمانه‌اند و باید همان‌طور رفتار شود. منابع: https://nologvpn.cc/setup/openwrt-wireguard و https://tomcore.io/docs/articles/Networking/openwrt-raspberry-pi-4b-wireguard/
- **[تأییدشده]** خروجی export بدون رمزنگاری در روترهای تجاری کلید خصوصی را متن ساده بیرون می‌دهد و ارسالش با ایمیل/چت خطای رایج عملیاتی است؛ بکاپ رمزنگاری‌شده و export با hide-sensitive راه درست است. منبع: https://miktunnel.id/en/menyimpan-kunci-privat-wireguard/
- **[تأییدشده]** تاریخچه کانفیگ برای MSPها باید قبل از ذخیره، رازها (PSK، کلید WireGuard، هش رمز) را redact کند و اگر رازی از scrub رد شد، کل capture رد شود. منبع: https://proxylink.dev/blog/router-firewall-config-change-history-msp
- **[استنتاج HomeNet]** فهرست رازهای HomeNet: کلیدهای WireGuard/OpenVPN، رمزهای PPPoE و وای‌فای، توکن‌های DDNS/API، هش رمز ادمین، کلید خصوصی TLS داشبورد، و PSKها. هر خروجی (بکاپ، لاگ، گزارش اشکال، اسکرین‌شات داشبورد) باید نسبت به این فهرست بررسی شود.

### ۶.۲ کنترل‌های حداقلی

- **[استنتاج HomeNet]** مجوز فایل کانفیگ رازدار 0600 و مالک root، دایرکتوری 0700؛ هیچ رازی در argv خط فرمان (در `ps` دیده می‌شود)، در متغیر محیطی ماندگار، یا در URL.
- **[استنتاج HomeNet]** بکاپ پیش‌فرض رمزنگاری‌شده با رمز کاربر (KDF قوی + AEAD)؛ export متن ساده فقط با هشدار قرمز و re-auth و لاگ.
- **[استنتاج HomeNet]** داشبورد هرگز راز موجود را برنمی‌گرداند؛ فیلد رمز خالی با placeholder «تنظیم شده» و امکان جایگزینی/حذف، نه نمایش مقدار. QR کانفیگ کلاینت WireGuard هم راز است و نمایش دوباره‌اش re-auth می‌خواهد.
- **[استنتاج HomeNet]** چرخش کلید: هر دستگاه/peer کلید یکتا، امکان revoke فوری peer، و راهنمای چرخش دوره‌ای؛ کلید مشترک بین دستگاه‌ها ممنوع. پشتوانه عملیاتی: https://miktunnel.id/en/menyimpan-kunci-privat-wireguard/
- **[ادعا/تجربه]** ذخیره راز در TPM/TEE روی روتر خانگی ارزان معمولاً در دسترس نیست؛ ادعای «رمزنگاری روی دستگاه» بدون سخت‌افزار امن، فقط obfuscation است و نباید در بازاریابی امنیت گفته شود. دفاع واقعی: کم‌کردن سطح دسترسی، بکاپ رمزنگاری‌شده، و پاک‌سازی هنگام reset کارخانه.
- **[استنتاج HomeNet]** reset کارخانه باید رازها را واقعاً پاک کند (overlay پاک + بازنویسی ناحیه کانفیگ در حد امکان فلش) و تستش در چک‌لیست انتشار باشد.

### ۶.۳ لاگ و تله‌متری

- **[استنتاج HomeNet]** پیش‌فرض بدون ارسال تله‌متری؛ هر گزارش خطای ارسالی با رضایت، پیش‌نمایش متن کامل و redaction خودکار رازها و IP/MACها.
- **[استنتاج HomeNet]** لاگ DNS به‌صورت پیش‌فرض خاموش یا فقط تجمیعی؛ تاریخچه پرس‌وجوهای خانواده خودش داده حساس حریم خصوصی است و نباید بی‌صدا جمع شود.

---

## ۷. ارتباط با HomeNet OS و اولویت‌بندی

| حوزه | خطر برای HomeNet | اولویت | دلیل |
|---|---|---|---|
| Kill switch دو لایه | نشت هنگام flap سلولی/PPPoE و failover چند WAN | P0 | وعده اصلی محصول حریم خصوصی است |
| DNS اجباری + split | دستگاه‌های IoT/TV با DNS هاردکد و PBR | P0 | رایج‌ترین نشت واقعی خانه |
| IPv6 سه‌حالته | RA پیش‌فرض ISP و تونل فقط-v4 | P0 | سوراخ بی‌صدا و همیشگی |
| WebUI auth/rate-limit/CSRF | حمله از LAN و سایت مخرب (rebinding/CSRF) | P0 | داشبورد فارسی/انگلیسی سطح اصلی محصول است |
| امضای آپدیت | جایگزینی فریم‌ور و downgrade | P1 قبل از انتشار عمومی | بدون آن OTA نباید روشن شود |
| A/B و rollback | brick شدن دستگاه خانگی | P1 وابسته به برد | روی D5H نامشخص، نیازمند اثبات |
| بکاپ رمزنگاری‌شده و redaction | لو رفتن کلیدها با یک فایل | P1 | ارزان و پراثر |
| DNR/DDR و مسدودسازی DoH | فرار مرورگر از سیاست DNS | P2 | لایه کمکی، نه دفاع اصلی |

- **[استنتاج HomeNet]** ترتیب ساخت: اول موتور سیاست و تولید قوانین (nftables + routing + DNS) با تست netns، بعد داشبورد روی همان مدل، و در پایان OTA. داشبوردی که سیاست ناموجود را زیبا نشان دهد، بدهی امنیتی است.

## ۸. تسک‌های کدنویسی با معیار پذیرش

> قالب هر تسک: هدف، خروجی، معیار پذیرش قابل تست. همه تست‌ها اول در QEMU/netns؛ هیچ‌کدام نیازمند تماس با سخت‌افزار واقعی در فاز اول نیستند.

### SEC-01 — تولیدکننده قوانین kill switch (nftables)

- خروجی: ماژولی که از مدل سیاست، ruleset با forward policy drop، اجازه‌های حداقلی، شمارنده و کامنت پایدار تولید و اتمیک اعمال می‌کند.
- پذیرش: با تونل قطع، از netns کلاینت محافظت‌شده هیچ بسته‌ای به WAN نمی‌رسد (tcpdump روی WAN صفر بسته داده)؛ کلاینت غیرمحافظت‌شده سالم است؛ شمارنده drop در خروجی API دیده می‌شود.
- پذیرش: اعمال ruleset خراب، حالت قبلی را نگه می‌دارد و خطا را گزارش می‌کند (بدون پنجره باز).

### SEC-02 — جدول مسیریابی + blackhole

- خروجی: fwmark، جدول اختصاصی و مسیر blackhole fallback برای هر گروه محافظت‌شده؛ route خودکار تونل خاموش.
- پذیرش: حذف مسیر تونل و flap شبیه‌سازی‌شده PPPoE، ترافیک گروه را drop می‌کند و به جدول main نمی‌افتد؛ `ip route get` از مبدأ گروه blackhole نشان می‌دهد.
- پذیرش: ریبوت و restart سرویس شبکه، blackhole را قبل از بالا آمدن forwarding برمی‌گرداند.

### SEC-03 — DNS اجباری و split per-device

- خروجی: redirect پورت 53 برای v4/v6، reject خروجی 853 جز resolver منتخب، canary NXDOMAIN، و نمونه resolver جدا برای هر کلاس سیاست با `noresolv=1` و `peerdns=0`.
- پذیرش: کلاینت با DNS هاردکد 8.8.8.8 پاسخ را از resolver سیاست خودش می‌گیرد؛ با تونل قطع، resolver تونلی SERVFAIL می‌دهد و هیچ پرس‌وجویی روی WAN دیده نمی‌شود.
- پذیرش: دو دستگاه با سیاست متفاوت، resolver متفاوت در تست نشت نشان می‌دهند و نشت معکوس رخ نمی‌دهد.

### SEC-04 — DoH/DoT upstream

- خروجی: انتخاب upstream DoT (پیش‌فرض، strict) یا DoH، با اعتبارسنجی گواهی و بدون fallback خاموش به DNS ساده.
- پذیرش: گواهی نامعتبر یا upstream خوابیده، خطای صریح در داشبورد و SERVFAIL می‌دهد، نه پرس‌وجوی ساده روی سیم (tcpdump پورت 53 خروجی صفر).

### SEC-05 — سیاست IPv6 سه‌حالته

- خروجی: حالت‌های «تونل v6»، «مستقیم + drop6 محافظت‌شده»، «خاموش در LAN محافظت‌شده»؛ drop RA ورودی از LAN؛ بستن پروتکل 41 و UDP/3544.
- پذیرش: در حالت خاموش، کلاینت محافظت‌شده آدرس GUA نمی‌گیرد و forward6 صفر است؛ RA جعلی از کلاینت بی‌اثر است؛ ICMPv6 لازم برای NDP/PMTUD در حالت فعال سالم است.
- پذیرش: صفحه تست نشت، v4 و v6 و resolver و Teredo/6to4 را جدا گزارش می‌کند.

### SEC-06 — احراز هویت و نشست WebUI

- خروجی: Argon2id با پارامتر اندازه‌گیری‌شده روی هدف، نقش admin/viewer، کوکی `__Host-` با Secure/HttpOnly/SameSite، چرخش نشست، انقضای idle/absolute، re-auth عملیات حساس.
- پذیرش: ماتریس مجوز خودکار نشان می‌دهد viewer به هیچ endpoint نوشتنی نمی‌رسد؛ کوکی بدون پرچم‌ها در هیچ پاسخی نیست؛ نشست بعد از logout و تغییر رمز سمت سرور باطل است.
- پذیرش: نبود رمز پیش‌فرض سراسری؛ اولین راه‌اندازی ساخت رمز را اجبار می‌کند.

### SEC-07 — CSRF، Host validation و rate limit

- خروجی: توکن anti-CSRF برای همه نوشتنی‌ها، فقط POST برای تغییر وضعیت، اعتبارسنجی Host و Origin، محدودیت پلکانی لاگین.
- پذیرش: درخواست cross-origin بدون توکن و GET تغییر‌دهنده وضعیت هر دو رد می‌شوند؛ Host جعلی (rebinding شبیه‌سازی‌شده) رد می‌شود؛ ۲۰ تلاش ناموفق لاگین تأخیر/قفل موقت و لاگ امنیتی تولید می‌کند.

### SEC-08 — TLS داشبورد و سطح مدیریت

- خروجی: HTTPS پیش‌فرض با گواهی روی دستگاه و نمایش fingerprint، redirect از HTTP، مدیریت WAN خاموش پیش‌فرض با allowlist اختیاری.
- پذیرش: اسکن پورت از سمت WAN هیچ سرویس مدیریتی نشان نمی‌دهد؛ پنل کامل روی HTTP هرگز سرو نمی‌شود.

### SEC-09 — امضای فریم‌ور و ضد rollback

- خروجی: مانیفست امضاشده Ed25519 (usign/minisign) شامل هش، مدل، نسخه و سریال انتشار؛ بررسی روی دستگاه قبل از هر نوشتن؛ دو کلید عمومی برای چرخش.
- پذیرش: تصویر دستکاری‌شده، مدل اشتباه و نسخه قدیمی‌تر از حداقل، هر سه قبل از فلش رد می‌شوند؛ کلید خصوصی در ریپو و روی دستگاه نیست (تست جستجوی راز در CI).

### SEC-10 — به‌روزرسانی امن و recovery

- خروجی: مسیر sysupgrade امضاشده با حفظ کانفیگ و health-check پس از بوت؛ اگر برد A/B را ثابت کرد، اسلات و mark-good و شمارنده تلاش.
- پذیرش: قطع برق شبیه‌سازی‌شده وسط آپدیت، دستگاه را به حالت سالم قبلی یا recovery مستند برمی‌گرداند؛ آپدیت با kill switch خراب mark-good نمی‌گیرد.

### SEC-11 — رازها و بکاپ

- خروجی: مجوز 0600/0700، بکاپ رمزنگاری‌شده پیش‌فرض، export ساده فقط با هشدار و re-auth، عدم برگرداندن راز در API، redaction لاگ و گزارش.
- پذیرش: بکاپ پیش‌فرض بدون رمز خوانا نیست و هیچ کلید خصوصی در آن به متن ساده نیست؛ پاسخ‌های API و لاگ‌ها در تست خودکار الگوی راز ندارند؛ reset کارخانه رازها را پاک می‌کند.

### SEC-12 — watchdog سلامت سیاست

- خروجی: پایش handshake تونل، حضور قوانین nftables و blackhole، و probe خروجی هر مسیر؛ restart با backoff و هشدار داشبورد.
- پذیرش: حذف دستی قانون kill switch در آزمایش، ظرف یک چرخه پایش بازسازی و هشدار ثبت می‌شود؛ watchdog هرگز مسیر مستقیم را برای گروه محافظت‌شده باز نمی‌کند.

## ۹. پرسش‌های باز و نیازمند اثبات

1. فلش و RAM واقعی D5H-EA62 و ZLT X28 برای چند نمونه resolver و Argon2id و A/B چقدر جا می‌دهد؟ **[نیازمند اندازه‌گیری روی برد]**
2. بوت‌لودر بردها شمارنده تلاش و سوئیچ اسلات قابل اتکا دارد یا recovery فقط TFTP/serial است؟ **[نیازمند اثبات]**
3. درایور سلولی و PPPoE هنگام flap چه routeهایی می‌سازند و آیا پنجره نشت میلی‌ثانیه‌ای وجود دارد؟ **[نیازمند تست tcpdump]**
4. کاربران خانگی ایرانی با کدام upstream DoT/DoH عملاً اتصال پایدار دارند؟ این سند هیچ ادعای جغرافیایی ندارد و انتخاب پیش‌فرض باید با اندازه‌گیری میدانی باشد. **[نیازمند داده]**
5. آیا CA محلی برای TLS داشبورد برای کاربر خانگی قابل نصب است یا fingerprint و QR راه بهتری است؟ **[نیازمند تست کاربری]**

## ۱۰. منابع

- نشت DNS و split-DNS: https://github.com/egc112/openwrt-egc-add-on/blob/HEAD/stop-dns-leak/README.md
- hijack پورت 53: https://forum.openwrt.org/t/solved-user-guide-dns-hijacking/174198
- DoH/DoT روی OpenWrt: https://www.dnsium.com/blog/openwrt-encrypted-dns-doh-dot
- DoH در برابر DoT و canary: https://meghraj.dev/posts/dns-over-https-explained-doh-vs-dot-on-or-off
- DDR/DNR و حاکمیت DNS رمزنگاری‌شده: https://nhimg.org/encrypted-dns-doh-dot-guide
- SmartDNS split: https://github.com/houminxi/surflare-watchdog/blob/HEAD/router/README.md
- PBR DNS policy: https://github.com/mossdef-org/docs.mossdef.org/blob/HEAD/pbr/1.1.9/README.md
- kill switch با nftables: https://www.bigiron.cc/guides/self-hosted-vpn-killswitch-pattern-for-your-router
- blackhole و policy routing: https://www.cortex-university.com/docs/runbooks/router-vpn.html
- نشت هنگام PPPoE flap: http://wiki.365finds.com/en/articles/vpn-run-cffc869a9f134c2b86b56d781fd8db58/
- IPv6 و SLAAC/DHCPv6: https://www.hackuniversity.dev/cheatsheets/networking/ipv6
- RFC 7123 و تونل‌های گذار: http://ftp.funet.fi/rfc/rfc7123.txt.pdf
- ACL اشتباه و bypass: https://www.sentinelone.com/vulnerability-database/cve-2026-101000/
- نبود rate-limit در LuCI: https://aleksazatezalo.medium.com/critical-command-injection-vulnerability-in-gl-inet-gl-axt1800-router-firmware-e6d67d81ee51
- باگ uhttpd پیش از لاگین: https://www.thefactum.ai/articles/5dc80ef0-cb6e-4a4a-89c7-c78c7ea9de54
- هش رمز OWASP: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- کوکی نشست: https://anglerstone.com/training/insecure-cookie-attributes.html
- usign و امضای تصویر: https://hermetry.com/docs/devices/build-and-sign-firmware/
- sysupgrade و اعتبارسنجی: https://deepwiki.com/ansuel/openwrt/6.3-firmware-upgrade-(sysupgrade)-framework
- minisign: https://github.com/jedisct1/minisign/releases
- A/B و RAUC/SWUpdate: https://www.opulion.dev/guides/mender-swupdate-rauc-embedded-linux-updates
- کلید WireGuard در کانفیگ و بکاپ: https://tomcore.io/docs/articles/Networking/openwrt-raspberry-pi-4b-wireguard/
- export و hide-sensitive: https://miktunnel.id/en/menyimpan-kunci-privat-wireguard/
- redaction تاریخچه کانفیگ: https://proxylink.dev/blog/router-firewall-config-change-history-msp

> پایان سند. هیچ تماس سخت‌افزاری و هیچ نوشتن در GitHub در این پژوهش انجام نشد.
