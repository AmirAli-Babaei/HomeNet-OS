# پژوهش عمیق Multi-WAN برای HomeNet OS

> تاریخ پژوهش: ۲۰۲۶-۱۲-۲۵ | نوع سند: پژوهش (Research Only) — بدون تماس با سخت‌افزار و بدون نوشتن روی GitHub
> مخاطب: تیم HomeNet OS (گیت‌وی چند-WAN، داشبورد فارسی/انگلیسی، هدف اولیه GreenPacket D5H-EA62)

## قرارداد برچسب‌گذاری شواهد

- **[تأییدشده]** یعنی در منبع اولیه (مستندات کرنل، ویکی/کد پروژه، دفترچه سازنده) یا چند منبع مستقل هم‌سو دیده شد.
- **[ادعا]** یعنی گفته سازنده/بازاریابی یا یک منبع منفرد است و در این پژوهش به‌صورت مستقل اندازه‌گیری نشده است.
- **[استنتاج]** یعنی نتیجه‌گیری مهندسی نویسنده از ترکیب منابع برای HomeNet؛ باید با تست آزمایشگاهی ثابت شود.
- **[نامطمئن/متعارض]** یعنی منابع با هم اختلاف دارند یا نسخه‌ها تغییر کرده‌اند؛ قبل از کدنویسی باید روی نسخه هدف بررسی شود.
- هیچ عدد عملکردی در این سند «تست‌شده روی D5H» نیست؛ همه اعداد یا از منابع‌اند یا معیار پذیرش پیشنهادی برای تست آینده‌اند.

---

## ۱. خلاصه اجرایی: سه مسئله متفاوت که نباید قاطی شوند

| مسئله | سازوکار | یک flow تکی سریع‌تر می‌شود؟ | نیاز به سرور دوردست؟ | قطع وسط flow |
|---|---|---|---|---|
| Failover | انتخاب یک WAN سالم برای flowهای جدید | خیر | خیر | flow موجود معمولاً می‌میرد/گیر می‌کند |
| Load Balancing | پخش flowهای مختلف روی WANها | خیر، فقط مجموع چند flow | خیر | همان بالا |
| True Bonding / Aggregation | شکستن یک flow به بسته/subflow و بازترکیب در مقصد مشترک | بله، در حد مجموع منهای سربار | **بله** (VPS/سرور سازنده/پیر دوم) | می‌تواند بدون قطع session ادامه دهد |

- **[تأییدشده]** mwan3 در دسته اول و دوم است: «load balancing خروجی بر اساس وزن عددی» و «مانیتورینگ با ping و هدایت ترافیک به WAN دیگر هنگام قطع». منبع: https://oldwiki.archive.openwrt.org/doc/howto/mwan3
- **[تأییدشده]** bonding واقعی (MPTCP، Speedify، SpeedFusion، OpenMPTCProuter) همیشه یک نقطه بازترکیب دارد؛ بدون آن، IP مبدأ هر WAN متفاوت است و مقصد نمی‌تواند بسته‌های یک session را یکی بداند.
- **[استنتاج]** برای HomeNet باید در UI و مستندات سه واژه جدا داشته باشیم: «پشتیبان (Failover)»، «تقسیم بار (Load Balance)»، «تجمیع واقعی (Bonding با سرور)». وعده «جمع سرعت دو خط» بدون سرور، از نظر فنی غلط و از نظر محصول خطرناک است.
- **[استنتاج]** ترتیب منطقی پیاده‌سازی: اول failover درست + conntrack flush انتخابی، بعد weighted balancing، بعد (اختیاری و جدا) bonding با VPS. برعکس این ترتیب یعنی ساختن پیچیده‌ترین بخش روی ناپایدارترین پایه.

---

## ۲. Linux Policy Routing: زیربنای همه‌چیز

### ۲.۱ مدل ذهنی RPDB

- **[تأییدشده]** کرنل یک جدول مسیریابی ندارد؛ چند جدول دارد و فهرست مرتب `ip rule` (Routing Policy Database) تعیین می‌کند هر بسته در کدام جدول lookup شود. حالت پیش‌فرض:
  ```text
  0:     from all lookup local     # جدول 255: آدرس‌های خود دستگاه
  32766: from all lookup main      # جدول 254
  32767: from all lookup default   # جدول 253، معمولاً خالی
  ```
  اولویت کمتر یعنی زودتر بررسی می‌شود؛ اولین rule منطبق، جدول را انتخاب می‌کند و اگر در آن جدول route منطبق نباشد، بررسی rule بعدی ادامه می‌یابد. منبع: https://www.linuxdoc.org/HOWTO/Adv-Routing-HOWTO.html
- **[تأییدشده]** selectorهای `ip rule` شامل `from`، `to`، `iif`، `oif`، `fwmark <mark>[/mask]`، `tos` و موارد دیگرند؛ انعطاف‌پذیرترین آن‌ها `fwmark` است چون netfilter می‌تواند بر اساس هر ویژگی بسته (پورت، پروتکل، DSCP، وضعیت اتصال) mark بگذارد و RPDB فقط mark را می‌بیند.
- **[تأییدشده]** mark فقط داخل کرنل (فیلد `mark` در `sk_buff`) زندگی می‌کند و هرگز روی سیم ارسال نمی‌شود؛ پس با NAT یا DSCP اشتباه گرفته نشود.
- **[استنتاج]** برای هر WAN یک جدول جدا بسازید (مثلاً table id = 100+index) که در آن: route شبکه متصل همان WAN، default via گیت‌وی همان WAN، و routeهای شبکه‌های محلی/متصل لازم وجود دارد. جدول main را دست‌نخورده و قابل بازگشت نگه دارید تا rollback ساده باشد.
- **[استنتاج]** اولویت ruleها را صریح و ثابت اختصاص دهید (نه پیش‌فرض تصادفی iproute2) و فضای شماره‌گذاری را مستند کنید؛ برخورد با ruleهای VPN (WireGuard/Tailscale جدول 52 و markهای خودش) یک خرابی واقعی گزارش‌شده در اکوسیستم mwan3 است. نمونه: https://dev.to/osag/how-tailscales-route-table-gets-wiped-by-mwan3-on-openwrt-4jln

### ۲.۲ fwmark و ماسک بیت‌ها

- **[تأییدشده]** الگوی استاندارد: در prerouting/output با nftables یا iptables mark بگذارید، بعد `ip rule add fwmark 0x100/0x3f00 lookup 1` آن را به جدول WAN1 می‌فرستد. ماسک اجازه می‌دهد چند زیرسیستم (multi-WAN، VPN، QoS) هرکدام چند بیت از mark را مالک باشند بدون اینکه هم را پاک کنند.
- **[تأییدشده]** mwan3 به‌صورت پیش‌فرض `mmx_mask = 0x3F00` دارد؛ یعنی ۶ بیت برای شناسه اینترفیس (mark = id << 8)، و مقادیر رزروشده برای blackhole/unreachable/default. نمونه خروجی واقعی `ip rule` با همین ماسک در فروم OpenWrt دیده می‌شود: https://forum.openwrt.org/t/mwan3-port-to-nftables/248270?page=16
- **[استنتاج]** HomeNet از روز اول باید «نقشه بیت‌های mark» داشته باشد و در کد به‌صورت ثابت‌های نام‌دار تعریف شود، مثلاً:
  ```text
  0x000000ff  رزرو: QoS/DSCP داخلی
  0x00003f00  multi-WAN: شناسه WAN (۱ تا ۶۲)
  0x000fc000  VPN policy: شناسه تونل
  0x00f00000  رزرو آینده / تست
  ```
  هر ماژول فقط بیت‌های خودش را با عملیات ماسک‌دار تغییر دهد (`meta mark set meta mark & ~mask | value`)، هرگز `meta mark set <عدد کامل>` بدون ماسک.
- **[استنتاج]** تست واحد برای renderer: هیچ rule تولیدی نباید mark خارج از ماسک اختصاص‌یافته را تغییر دهد؛ این تست ارزان‌ترین بیمه در برابر تداخل VPN/QoS است.

### ۲.۳ Multipath / ECMP داخل یک جدول

- **[تأییدشده]** یک route می‌تواند چند nexthop وزن‌دار داشته باشد:
  ```bash
  ip route replace default \
      nexthop via 198.51.100.1 dev eth0 weight 1 \
      nexthop via 203.0.113.1 dev eth1 weight 3
  ```
  کرنل برای هر flow (نه هر بسته) یک nexthop را با hash انتخاب می‌کند؛ پس یک دانلود تکی سریع‌تر نمی‌شود ولی flowهای زیاد پخش می‌شوند. منبع: https://www.linuxdoc.org/HOWTO/Adv-Routing-HOWTO.html
- **[تأییدشده]** `net.ipv4.fib_multipath_hash_policy=0` (پیش‌فرض) فقط بر اساس آدرس مبدأ/مقصد hash می‌کند؛ مقدار ۱ پورت‌ها را هم وارد می‌کند و پخش per-connection بهتری می‌دهد. با policy صفر، دو هاست پرترافیک ممکن است عملاً فقط روی یک لینک بیفتند.
- **[استنتاج]** ECMP برای HomeNet گزینه دوم است، نه اول: وزن‌دهی‌اش آماری و hash‌محور است، کنترل per-policy/per-rule (مثلاً «VoIP فقط WAN1») نمی‌دهد، و رفتارش هنگام مرگ یک nexthop به carrier/route withdrawal وابسته است نه health-check برنامه‌ای. مزیتش سادگی و نبود وابستگی به conntrack mark است.
- **[نامطمئن/متعارض]** رفتار دقیق حذف nexthop مرده و rehash شدن flowها بین نسخه‌های کرنل و تنظیمات (`fib_multipath_use_neigh` و مانند آن) فرق می‌کند؛ روی کرنل هدف باید تست شود، نه از روی مستندات کرنل جدید حدس زده شود.

### ۲.۴ دام‌های کلاسیک policy routing

- **[تأییدشده]** `rp_filter` سخت‌گیرانه (مقدار ۱) بسته‌هایی را که مسیر برگشتشان با اینترفیس ورود نمی‌خواند دور می‌اندازد و multi-WAN نامتقارن را بی‌صدا می‌شکند؛ راه‌حل معمول loose mode (مقدار ۲) روی اینترفیس‌های WAN است. منبع نمونه: https://access.redhat.com/solutions/7080139
- **[استنتاج]** پاسخ به ترافیکی که از WAN2 وارد شده (port-forward، سرویس روی روتر) باید از همان WAN2 برگردد؛ این با connmark (بخش ۳.۳) حل می‌شود، نه با default route.
- **[استنتاج]** ترافیک خود روتر (DNS resolver، NTP، آپدیت، health-check) جدا از ترافیک forwarded است و به chain خروجی (`output` با hook نوع route) نیاز دارد؛ فراموش‌کردنش یعنی «کلاینت‌ها اینترنت دارند ولی خود روتر ندارد» یا برعکس.
- **[استنتاج]** هر تغییر rule/table باید idempotent و قابل rollback باشد: قبل از اعمال، snapshot از `ip rule` و جدول‌ها؛ بعد از اعمال، verify با `ip route get <dst> mark <m>` برای هر WAN.

---

## ۳. درون mwan3

### ۳.۱ چهار بلوک سازنده

- **[تأییدشده]** مدل mwan3 چهار مفهوم دارد: **interface** (WAN تحت پایش)، **member** (اینترفیس + metric + weight)، **policy** (فهرست memberها + رفتار last_resort)، **rule** (تطبیق ترافیک بر اساس مبدأ/مقصد/پروتکل/پورت و ارجاع به policy). منابع: https://oldwiki.archive.openwrt.org/doc/howto/mwan3 و https://tanmayp.com/blog/dual-wan-openwrt-mwan3/
- **[تأییدشده]** معماری اجرایی: رویداد hotplug هنگام بالا/پایین آمدن اینترفیس، جدول مسیریابی اختصاصی و ruleهای marking را می‌سازد/حذف می‌کند؛ اسکریپت پس‌زمینه `mwan3track` سلامت هر WAN را می‌سنجد و هنگام تغییر وضعیت، رویداد hotplug صادر می‌کند تا mwan3 جدول‌ها را اصلاح کند.
- **[تأییدشده]** مسیر بسته (نسخه ۲ به بعد): hook مارکینگ اول mark ذخیره‌شده اتصال را restore می‌کند؛ اگر بسته از WAN آمده باشد mark همان اینترفیس را می‌گیرد؛ مقصدهای شبکه‌های شناخته‌شده/متصل mark پیش‌فرض می‌گیرند تا از policy routing عبور نکنند؛ در غیر این صورت ruleهای کاربر و policy انتخاب WAN را انجام می‌دهند.
- **[استنتاج]** همین مدل چهارلایه برای HomeNet مناسب است، ولی نام‌ها در UI فارسی باید ساده شوند: «خط اینترنت»، «اولویت و سهم»، «گروه مسیر»، «قانون ترافیک». مدل داده داخلی می‌تواند دقیقاً interface/member/policy/rule بماند تا با دانش موجود OpenWrt سازگار باشد.

### ۳.۲ metric در برابر weight (مهم‌ترین سوءتفاهم)

- **[تأییدشده]** در یک policy، اول **metric** تصمیم می‌گیرد: فقط memberهای با کمترین metric فعال‌اند. **weight** فقط بین memberهای هم‌metric نسبت تقسیم را تعیین می‌کند. مثال مستند: metricهای ۱ و ۲ یعنی failover خالص و weight بی‌اثر است؛ هر دو metric=۱ با weightهای ۳ و ۱ یعنی تقسیم تقریبی ۷۵/۲۵. منبع: https://forum.openwrt.org/t/mwan3-load-balancing-kernel-commands/133769
- **[تأییدشده]** پیاده‌سازی تقسیم در iptables با ماژول statistic و احتمال تصادفی ترتیبی انجام می‌شود (قاعده اول با احتمال سهم خودش، باقی‌مانده به بعدی)؛ در پورت nftables همین کار با `numgen random mod N map {...}` انجام می‌شود. نمونه nft: https://foomuuri.foobar.fi/latest/example/multiple-isp/
- **[استنتاج]** UI نباید یک اسلایدر «درصد» تنها نشان دهد؛ باید دو مفهوم جدا و واضح باشد: «اولویت» (metric) و «سهم از ترافیک هم‌اولویت» (weight). وگرنه کاربر weight خط پشتیبان را زیاد می‌کند و انتظار تقسیم دارد ولی هیچ اتفاقی نمی‌افتد.

### ۳.۳ conntrack mark و چسبندگی session

- **[تأییدشده]** تصمیم انتخاب WAN فقط برای بسته اول گرفته و در conntrack ذخیره می‌شود (`ct mark set meta mark`)؛ بسته‌های بعدی و پاسخ‌ها mark را restore می‌کنند (`meta mark set ct mark`) و از همان WAN می‌روند. بدون این جفت save/restore، پاسخ‌ها سرگردان می‌شوند. منابع: https://access.redhat.com/solutions/7080139 و https://www.bigiron.cc/guides/policy-based-routing-with-ip-rule-and-multiple-tables
- **[تأییدشده]** نتیجه عملی: تغییر policy یا failover فقط روی اتصال‌های **جدید** اثر دارد؛ اتصال‌های موجود روی WAN قبلی می‌مانند. اگر آن WAN مرده باشد، TCPهای بلندعمر تا timeout برنامه آویزان می‌مانند، در حالی که اتصال جدید سالم است — علامت کلاسیک «اینترنت هست ولی تماس/SSH قطع نمی‌شود و وصل هم نمی‌شود». منبع تحلیلی: https://sindro.me/posts/2026-05-01-mwan3-failover-conntrack/
- **[تأییدشده]** گزینه داخلی `flush_conntrack` در mwan3 یک flush سراسری است (همه flowها) و همه برنامه‌ها را مجبور به reconnect می‌کند؛ راه جراحی، حذف انتخابی فقط ورودی‌های دارای mark خط مرده است: `conntrack -D -m <mark>/0x3F00` روی رویداد disconnected. منبع: https://github.com/vjt/mwan3-selective-flush
- **[تأییدشده]** flow offload نرم‌افزاری (flowtable در fw4) این مشکل را بدتر می‌کند: flow تثبیت‌شده از chainهای معمول عبور نمی‌کند و روی مسیر مرده می‌ماند؛ flush باید ورودی flowtable را هم بی‌اعتبار کند (حذف conntrack معمولاً این کار را می‌کند، ولی باید تست شود).
- **[تأییدشده]** دام ریز nftables: انتخاب WAN با شرط `ct state new` به‌تنهایی کافی نیست، چون بسته‌های قبل از اولین پاسخ (SYN retransmit، دیتاگرام دوم UDP/QUIC، retry DNS) هنوز `new` هستند و می‌توانند دوباره random بگیرند و mark را عوض کنند، در حالی که SNAT روی انتخاب اول قفل شده است؛ نتیجه flow مرده با آدرس مبدأ WAN اشتباه. گارد درست `ct mark == 0` یا `ct status ! confirmed` است. منبع با تست آزمایشگاهی: https://vyos.dev/T9800
- **[نامطمئن/متعارض]** گزینه `sticky` در ruleهای mwan3 (چسبندگی بر اساس مبدأ برای سرویس‌های حساس به تغییر IP مثل بانک/HTTPS) در منابع خوانده‌شده با جزئیات پیاده‌سازی (ساختار داده، timeout) مستند نشده بود؛ قبل از تقلید، کد منبع نسخه هدف خوانده شود.
- **[استنتاج]** برای HomeNet سه سطح چسبندگی تعریف کنید: (۱) پیش‌فرض per-flow با connmark؛ (۲) sticky per-source-IP برای مقصد/پورت مشخص با timeout قابل تنظیم؛ (۳) pin سخت per-device/per-VLAN به یک WAN. هر سه باید در UI از هم جدا باشند.

### ۳.۴ iptables یا nftables؟ وضعیت متعارض

- **[نامطمئن/متعارض]** منابع درباره mwan3 فعلی اختلاف دارند: برخی می‌گویند mwan3 رسمی هنوز iptables-محور است و روی OpenWrtهای جدید (fw4/nftables از 22.03) به shim سازگاری iptables-nft تکیه دارد که گاهی خطای ترجمه می‌دهد؛ یک پورت اجتماعی nftables (mwan3-nft) وجود دارد که chainهای بومی `table inet mwan3` می‌سازد. منابع: https://dev.to/osag/how-tailscales-route-table-gets-wiped-by-mwan3-on-openwrt-4jln و https://forum.openwrt.org/t/mwan3-port-to-nftables/248270?page=16
- **[استنتاج]** برای HomeNet روی کرنل قدیمی هدف (شاخه 4.19 در کارهای فعلی پروژه) سؤال اصلی این است: روی ایمیج واقعی دستگاه، nftables و `numgen` و flowtable در دسترس‌اند یا فقط xtables؟ پاسخ این سؤال معماری renderer را تعیین می‌کند و نباید از مستندات OpenWrt جدید حدس زده شود. (این نکته با کار جاری پروژه روی xtables هم‌جهت است.)
- **[استنتاج]** renderer را دوخروجی طراحی کنید (nft و xtables) با یک مدل میانی مشترک و تست golden-file برای هر دو؛ منطق policy یک بار نوشته شود، فقط ترجمه فرق کند.

### ۳.۵ tracking در mwan3

- **[تأییدشده]** پارامترهای tracking هر اینترفیس: روش (`ping` و روش‌های جایگزین مثل arping/httping/nslookup در نسخه‌ها)، فهرست `track_ip`ها، `reliability` (حداقل تعداد پاسخ موفق از میان هدف‌ها)، `count`، `timeout`، `interval`، `failure_interval`، `recovery_interval`، و شمارنده‌های `down`/`up` (چند دور ناموفق/موفق متوالی برای تغییر وضعیت). نمونه config واقعی: https://forum.openwrt.org/t/mwan3-not-showing-the-correct-status-on-luci/128440
- **[تأییدشده]** مثال عملی گزارش‌شده: ping هر ۵ ثانیه به سه هدف، نیاز به پاسخ حداقل دو هدف، سه دور ناموفق متوالی یعنی حدود ۱۵ ثانیه تا اعلام down، و سه دور موفق برای بازگشت. منبع: https://tanmayp.com/blog/dual-wan-openwrt-mwan3/
- **[استنتاج]** این اعداد نقطه شروع معقولی برای پیش‌فرض HomeNet‌اند، ولی باید به‌صورت پروفایل («سریع/متعادل/محافظه‌کار») عرضه شوند، نه ده فیلد خام در UI.

---

## ۴. تشخیص خرابی و Failover

### ۴.۱ هر روش دقیقاً چه چیزی را ثابت می‌کند؟

| روش | چه را ثابت می‌کند | نقطه کور | مثبت کاذب رایج |
|---|---|---|---|
| رویداد اینترفیس (carrier/link) | لینک فیزیکی/PPPoE بالا یا پایین است | خرابی بالادست ISP با لینک سالم | — (منفی کاذب زیاد) |
| ARP/ND به گیت‌وی | همسایه محلی پاسخ می‌دهد | هر خرابی بعد از گیت‌وی | گیت‌وی ICMP/ARP را محدود می‌کند |
| ICMP به IP دوردست | مسیر IP رفت‌وبرگشت تا آن نقطه کار می‌کند | سلامت برنامه، DNS، پورت‌ها | rate-limit یا فیلتر ICMP در مسیر |
| DNS query | resolver و مسیر UDP/TCP 53 کار می‌کند | بقیه اینترنت | cache محلی پاسخ می‌دهد ولی WAN مرده است |
| HTTP(S) probe (مثل generate_204) | نزدیک‌ترین تقریب به تجربه کاربر: NAT+DNS+TCP+HTTP | سلامت بقیه مقصدها | captive portal پاسخ 200 جعلی می‌دهد |
| BFD (RFC 5880) | سلامت forwarding بین دو همتای توافق‌کرده، زیرثانیه | نیازمند پشتیبانی طرف مقابل | روی اینترنت عمومی بدون توافق ISP عملاً ناموجود |

- **[تأییدشده]** اصل راهنما: «تشخیص خرابی باید همان سطح سرویسی را تست کند که تصمیم مسیریابی قرار است محافظت کند»؛ carrier، probe مسیریابی‌شده و probe برنامه‌ای سیگنال‌های مرتبط ولی غیرقابل‌جایگزینی‌اند. منبع: https://harshvermac5.github.io/learn/2026/diagnosing-wan-failures/
- **[تأییدشده]** ICMP به‌تنهایی health-check ضعیفی است: در مسیر deprioritize یا فیلتر می‌شود و خرابی جزئی (مثلاً «ping هست، HTTPS نیست») را نمی‌بیند؛ ترکیب probe مسیریابی‌شده + یک بررسی سطح برنامه قابل دفاع‌تر است. منابع: https://valtersit.com/guides/networking/dual-wan-failover-because_my_internet_is_down_is_not_an_option/ و https://netverge.com/blog/wan-failover-testing
- **[تأییدشده]** BFD برای تشخیص سریع forwarding طراحی شده ولی برای اینترنت عمومی بدون هماهنگی با ISP قابل اتکا نیست؛ در عمل برای HomeNet «BFD-like» یعنی probeهای مکرر کوچک با تایمر و ماشین حالت صریح، نه خود پروتکل BFD.
- **[استنتاج]** probe باید **حتماً** به همان WAN سنجاق شود (bind به اینترفیس/آدرس مبدأ یا mark اختصاصی probe)؛ وگرنه policy routing خودش probe را از WAN سالم می‌فرستد و خط مرده همیشه «سالم» دیده می‌شود. این رایج‌ترین باگ پیاده‌سازی خانگی است.
- **[استنتاج]** هدف‌های probe باید چندگانه و مستقل باشند (نه فقط 8.8.8.8) و `reliability` یعنی «k از n هدف»؛ وگرنه خرابی خود هدف، failover بی‌دلیل می‌سازد.

### ۴.۲ ماشین حالت و ضد نوسان (flapping)

- **[استنتاج]** وضعیت هر WAN حداقل چهار حالت داشته باشد: `up`، `degraded` (loss/latency بالا ولی زنده)، `down`، `recovering` (در حال اثبات سلامت). گذار down با شمارنده متوالی (مثلاً ۳ دور) و گذار up با شمارنده بزرگ‌تر و hold-down انجام شود تا خط ناپایدار هر ۱۰ ثانیه ترافیک را جابه‌جا نکند.
- **[استنتاج]** کیفیت (loss٪، RTT میانگین/صدک، jitter) جدا از up/down ثبت شود؛ این داده هم برای UI («خط ۲ زنده است ولی ۸٪ loss دارد») لازم است هم برای policy آینده «بهترین خط» و هم برای اثبات اینکه failover درست بوده.
- **[استنتاج]** هنگام down شدن: (۱) member از policyهای فعال حذف شود، (۲) conntrack فقط با mark همان WAN flush شود، (۳) DNS resolverها به خط سالم اشاره کنند، (۴) رویداد با دلیل (کدام probe، چند دور) در لاگ و UI ثبت شود. هنگام up شدن برعکس، ولی بدون flush (اتصال‌های روی خط پشتیبان را بی‌دلیل نکشید) مگر کاربر «بازگشت اجباری» بخواهد.
- **[ادعا]** اعداد بازاریابی «failover در میلی‌ثانیه» مربوط به bonding است که هر دو لینک از قبل ترافیک حمل می‌کنند؛ در failover کلاسیک، زمان تشخیص = interval × شمارنده + زمان اعمال، و ذاتاً ثانیه‌ای است. این دو نباید در UI/تبلیغات قاطی شوند.

---

## ۵. تقسیم بار وزن‌دار و عدالت

- **[تأییدشده]** تقسیم mwan3/nftables/ECMP همگی per-flow و آماری‌اند: نسبت وزن‌ها در تعداد زیاد flow تقریب زده می‌شود، نه تضمین لحظه‌ای پهنای باند. یک flow سنگین می‌تواند سهم آماری را کاملاً به‌هم بزند.
- **[استنتاج]** وزن پیش‌فرض را از سرعت اندازه‌گیری‌شده خط (speed test کنترل‌شده یا ورودی کاربر) پیشنهاد دهید، ولی خودکار و بی‌صدا تغییرش ندهید؛ تغییر وزن فقط روی flowهای جدید اثر دارد و کاربر باید این را در UI ببیند.
- **[استنتاج]** برای خط سلولی/حجمی، weight به‌تنهایی کافی نیست: سقف حجم (quota)، «فقط پشتیبان»، و «فقط وقتی خط اصلی اشباع است» (overflow) سه سیاست متفاوت‌اند و باید جدا مدل شوند. Speedify همین تمایز را به‌صورت cost-aware policy عرضه می‌کند. منبع: https://speedify.com/features/channel-bonding/
- **[استنتاج]** معیار سنجش درستی تقسیم در تست: با N flow هم‌زمان (مثلاً ۱۰۰ اتصال iperf3 موازی یا دانلودهای موازی) سهم بایت هر WAN در بازه تلرانس آماری وزن باشد؛ تست با یک flow منفرد برای اثبات تقسیم، بی‌معناست.

---

## ۶. Bonding واقعی

### ۶.۱ MPTCP در کرنل لینوکس

- **[تأییدشده]** MPTCP (RFC 8684، نسخه ۱) افزونه TCP است: یک اتصال منطقی از چند subflow (هرکدام یک TCP معمولی روی یک اینترفیس) تشکیل می‌شود؛ می‌تواند پهنای باند را تجمیع کند، مسیر کم‌تأخیر را ترجیح دهد، یا هنگام مرگ مسیر، داده را روی مسیرهای دیگر reinject کند. منبع اولیه: https://docs.kernel.org/networking/mptcp.html
- **[تأییدشده]** دو جزء داخلی: **Path Manager** (ساخت/حذف subflow و اعلام آدرس با ADD_ADDR/REMOVE_ADDR؛ معمولاً کلاینت subflow می‌سازد و سرور آدرس اعلام می‌کند) و **Packet Scheduler** (انتخاب subflow برای بسته بعدی). هر دو با sysctl کنترل می‌شوند (`net.mptcp.path_manager`، `net.mptcp.scheduler`).
- **[تأییدشده]** MPTCP در لینوکس opt-in است: برنامه باید صریحاً `socket(..., IPPROTO_MPTCP)` بخواهد (از کرنل 5.6)؛ وگرنه با ابزارهایی مثل `mptcpize` (LD_PRELOAD) یا eBPF (`mptcpify`) تحمیل می‌شود. اگر طرف مقابل یا middlebox پشتیبانی نکند، اتصال بی‌صدا به TCP تک‌مسیره downgrade می‌شود.
- **[تأییدشده]** Path Manager دو نوع دارد: درون‌کرنلی (قواعد یکسان برای همه اتصال‌ها، پیکربندی با `ip mptcp endpoint add <IP> dev <iface> [signal|subflow] [backup]...`) و userspace که با دیمن `mptcpd` کنترل می‌شود و می‌تواند برای هر اتصال قاعده جدا داشته باشد. منبع: https://www.mptcp.dev/pm.html
- **[تأییدشده]** `mptcpd` و NetworkManager (از 1.40) می‌توانند endpointها را خودکار با پرچم subflow پیکربندی کنند؛ پیکربندی دستی با `ip mptcp` نیازمند iproute2 کامل است (BusyBox کافی نیست).
- **[استنتاج]** پیامد مستقیم برای HomeNet: روی کرنل 4.19 هدف فعلی، MPTCP mainline وجود ندارد (از 5.6 آمده)؛ bonding مبتنی بر MPTCP یا نیازمند کرنل جدیدتر روی دستگاه است، یا باید روی سخت‌افزار/VM جدا اجرا شود، یا اصلاً در فاز اول نباشد. این یک تصمیم معماری است، نه جزئیات پیاده‌سازی.
- **[استنتاج]** MPTCP فقط TCP است؛ UDP/QUIC/DNS/ICMP به سازوکار جدا (تونل UDP چندمسیره مثل Glorytun-UDP/MLVPN/MQVPN) نیاز دارند. هر طراحی bonding که فقط TCP را ببیند، نصف اینترنت مدرن را جا می‌اندازد.

### ۶.۲ Shadowsocks روی MPTCP: الگوی پروکسی شفاف

- **[تأییدشده]** الگوی کلاسیک: اتصال TCP کلاینت روی روتر terminate می‌شود (ss-redir شفاف)، یک اتصال جدید از روتر به VPS با سوکت MPTCP ساخته می‌شود (shadowsocks-libev وصله‌خورده با پشتیبانی MPTCP)، و VPS اتصال معمولی به مقصد نهایی باز می‌کند. به این ترتیب هم تجمیع رخ می‌دهد هم از TCP-over-TCP (تونل‌کردن TCP داخل TCP و تداخل retransmissionها) پرهیز می‌شود. منابع: https://blog.bitsofnetworks.org/ovh-overthebox-mptcp/ و https://github.com/Ysurac/openmptcprouter/wiki/Technologies
- **[تأییدشده]** همین الگو در ادبیات پژوهشی به‌عنوان MPTCP proxy مبتنی بر SOCKS/Shadowsocks اندازه‌گیری شده و استفاده خودکار از ظرفیت لینک اضافه و failover بدون قطع ترافیک موجود گزارش شده است؛ محدودیت ذاتی‌اش TCP-only بودن است. منبع: https://www.hasselmeyer.com/pdf/cloudnet17.pdf
- **[استنتاج]** هزینه‌های پنهان الگو: همه ترافیک از VPS می‌گذرد (تأخیر اضافه، هزینه پهنای باند، IP خروجی = IP VPS و پیامدهایش برای سرویس‌های حساس به کشور/IP)، نقطه شکست و اعتماد جدید، و نیاز VPS به کرنل/مجوز مناسب (مجازی‌سازی‌هایی که کرنل مهمان را محدود می‌کنند برای MPTCP مشکل‌سازند).
- **[استنتاج]** برای کاربر ایرانی HomeNet، انتخاب محل VPS خودش یک مسئله محصول است (تأخیر، دسترسی، هزینه، پایداری مسیر بین‌الملل) و نباید در UI به‌صورت «فقط یک IP وارد کن» ساده‌سازی شود؛ حداقل باید تست تأخیر/دسترس‌پذیری قبل از فعال‌سازی و هشدار «همه ترافیک از این سرور عبور می‌کند» وجود داشته باشد.

### ۶.۳ OpenMPTCProuter (OMR)

- **[تأییدشده]** معماری پیش‌فرض OMR: Shadowsocks-libev برای TCP بین روتر و VPS، Glorytun-TCP برای UDP و ICMP، و هر دو روی MPTCP برای تجمیع؛ گزینه‌های جایگزین V2Ray/XRay (MPTCP برای TCP و UDP)، Glorytun-UDP و MLVPN (تجمیع UDP بدون MPTCP)، و OpenVPN-TCP (کندتر). VPS برای ترکیب لینک‌ها و خروج با سرعت تجمیع‌شده لازم است. منبع: https://github.com/Ysurac/openmptcprouter/wiki/Technologies
- **[ادعا]** سازنده تجمیع «تا ۸ اتصال» با ماهیت‌های متفاوت (فیبر، ADSL، 4G، 5G) و failover اتصال و سرور را اعلام می‌کند؛ عدد ۸ و کیفیت تجمیع در عمل به سخت‌افزار، کرنل و مسیر VPS وابسته است و اینجا مستقل سنجیده نشده. منبع: https://www.openmptcprouter.com
- **[تأییدشده]** OMR روی OpenWrt + LuCI سوار است و اجزایی مثل unbound، ndpi-filter، quota و connection tracker را یکپارچه کرده؛ یعنی bonding در عمل یک «سیستم‌عامل روتر کامل» است نه یک ماژول کوچک.
- **[استنتاج]** درس برای HomeNet: یا OMR را به‌عنوان مرجع رفتار/UX مطالعه کنید و bonding را فاز جدا با دامنه محدود بسازید، یا صریحاً تصمیم بگیرید bonding خارج از دامنه است. کپی‌کردن سطح ویژگی OMR بدون تیم/کرنل آن، پروژه را می‌بلعد.
- **[نامطمئن/متعارض]** جزئیات schedulerها (minRTT پیش‌فرض mainline در برابر BLEST/ECF/redundant در کرنل‌های وصله‌خورده/BPF) بین نسخه‌های OMR و کرنل سریع تغییر می‌کند؛ هر ادعای مشخص درباره scheduler باید با نسخه دقیق کرنل هر دو سر (روتر و VPS) ذکر شود.

### ۶.۴ Speedify

- **[ادعا]** Speedify خودش را bonding VPN معرفی می‌کند: کلاینت روی دستگاه TUN می‌سازد، هر بسته را رمزنگاری و روی یکی از اتصال‌ها می‌فرستد، و سرورهایش بسته‌ها را مرتب بازترکیب می‌کنند؛ توزیع packet-level است پس یک دانلود/آپلود تکی هم از همه لینک‌ها استفاده می‌کند. منبع سازنده: https://support.speedify.com/article/273-how-speedify-works
- **[ادعا]** سه حالت: Speed (حداکثر سرعت)، Redundant (ارسال تکراری روی چند لینک و استفاده از اولین رسیده)، و Streaming/ترکیبی (تشخیص ترافیک بلادرنگ و اعمال افزونگی انتخابی)؛ به‌علاوه سیاست هزینه برای خط حجمی (سقف، overflow، فقط پشتیبان). منبع: https://speedify.com/features/channel-bonding/
- **[ادعا]** اعدادی مثل «تا ۹۵٪ مجموع سرعت» و «failover در میلی‌ثانیه» ادعای سازنده‌اند؛ خودشان هم می‌گویند سرعت bonded همیشه کمتر از مجموع است (سربار تونل/رمزنگاری و نگه‌داشته‌شدن بسته توسط لینک کند). بدون تست مستقل روی خط‌های هدف، این اعداد نباید وارد مستندات HomeNet شوند.
- **[استنتاج]** نکته قابل تقلید بدون کپی پروتکل بسته: تفکیک حالت‌ها بر اساس نوع ترافیک (سرعت در برابر افزونگی) و سیاست هزینه خط حجمی، دقیقاً همان چیزی است که کاربر خانگی با یک خط ثابت + یک سیم‌کارت می‌فهمد.

### ۶.۵ Peplink SpeedFusion

- **[ادعا]** SpeedFusion فناوری اختصاصی/پتنت‌شده Peplink است: چند WAN یک تونل VPN منطقی واحد می‌سازند، sessionها به بسته شکسته و روی اتصال‌های WAN-to-WAN پخش می‌شوند (packet-based bonding در برابر session-based). منبع: https://www.peplink.com/newsroom/speedfusion-how-peplink-can-supercharge-connectivity/
- **[تأییدشده]** سه سازوکار مستند در دفترچه/وایت‌پیپر: Bandwidth Bonding (تجمیع)، WAN Smoothing (تکثیر بسته روی ۲ تا چند تونل و دور انداختن دیررسیده‌ها؛ سربار حداقل حدود ۵۰٪ و در عمل ۲ تا ۴ برابر داده)، و FEC (بسته‌های رزرو/پریتی با سربار اعلام‌شده 13.3٪ برای Low و 26.7٪ برای High). منبع: https://manual.peplink.com/speedfusion-engine-camera-dockable-quick-start-guide/9-advanced-speedfusion-options/
- **[تأییدشده]** Hot Failover در این مدل یعنی چون تونل از قبل روی چند مسیر زنده است، مرگ یک WAN session را نمی‌کشد؛ این با failover کلاسیک mwan3 که flow موجود را رها می‌کند تفاوت ماهوی دارد.
- **[استنتاج]** درس طراحی: افزونگی (duplication/FEC) را فقط برای کلاس ترافیک حساس (VoIP، تماس تصویری، استریم زنده) و با بودجه پهنای باند صریح فعال کنید؛ اعمالش روی همه ترافیک یعنی سوزاندن حجم خط سلولی برای دانلود فایل.

### ۶.۶ مقایسه فشرده گزینه‌های bonding برای HomeNet

| گزینه | باز است؟ | کرنل لازم | UDP | سرور لازم | ریسک اصلی |
|---|---|---|---|---|---|
| MPTCP + Shadowsocks (الگوی OMR) | بله | ≥5.6 هر دو سر (عملاً جدیدتر) | نیازمند تونل جدا | VPS خودتان | کرنل دستگاه، پیچیدگی بهره‌برداری |
| Glorytun-UDP / MLVPN / MQVPN | بله | معمولی | بله، ذاتی | VPS خودتان | بلوغ/نگهداری پروژه‌های کوچک‌تر |
| Speedify | خیر (سرویس) | — | بله | سرور سازنده | وابستگی، هزینه، اعتماد، دسترسی |
| SpeedFusion | خیر (سخت‌افزار Peplink) | — | بله | دستگاه/سرور Peplink | قفل فروشنده، هزینه سخت‌افزار |
| WireGuard چندتونله + policy | بله | معمولی | بله | VPS خودتان | bonding واقعی نیست؛ فقط failover/balance روی تونل‌ها |

- **[استنتاج]** ردیف آخر مهم است: چند تونل WireGuard + mwan3-like روی آن‌ها، IP خروجی ثابت و failover تمیز می‌دهد ولی یک flow را تجمیع نمی‌کند؛ اگر نیاز واقعی کاربر «قطع نشدن و IP ثابت» است نه «جمع سرعت»، این ارزان‌ترین راه درست است.

---

## ۷. IPv6 چند-WAN: جایی که فرض‌های IPv4 می‌شکنند

- **[تأییدشده]** مسئله بنیادی: پیشوند LAN متعلق به یک ISP است؛ وقتی آن خط می‌میرد و بسته‌ها از خط دوم بیرون می‌روند، ISP دوم بسته با آدرس مبدأ پیشوند رقیب را به‌خاطر فیلتر مبدأ (BCP 38) دور می‌اندازد. در IPv4 NAT این را پنهان می‌کند؛ در IPv6 بدون NAT، LAN عملاً IPv6 را از دست می‌دهد. منبع: https://git.canutethegreat.com/CanuteTheGreat/patronus/src/branch/main/docs/IPV6-FAILOVER.md
- **[تأییدشده]** با دو پیشوند واگذارشده (DHCPv6-PD از هر ISP) هر هاست چند آدرس سراسری دارد و خودش طبق RFC 6724 آدرس مبدأ را انتخاب می‌کند، بدون اطلاع از توپولوژی و اینکه کدام خط زنده است؛ روتر به‌تنهایی نمی‌تواند این انتخاب را تحمیل کند. منبع: https://blog.ipspace.net/2011/12/ipv6-multihoming-without-nat-problem/
- **[تأییدشده]** راه‌حل‌های شناخته‌شده و هزینه‌هایشان:
  1. **Deprecate کردن پیشوند خط غیرفعال** با `preferred_lft 0` در RA تا هاست‌ها برای اتصال جدید از آن استفاده نکنند (اتصال موجود حفظ می‌شود)؛ پیشوند گمشده باید مدتی به‌صورت deprecated اعلام شود وگرنه هاست‌ها ساعت‌ها آن را preferred نگه می‌دارند.
  2. **NAT66/NPT66** روی ULA داخلی: رفتار شبیه IPv4 و failover ساده، به قیمت از دست رفتن end-to-end و برگشتن مسئله‌های NAT.
  3. **فقط یک خط IPv6 فعال** و خاموش‌کردن IPv6 روی پشتیبان یا کل LAN هنگام failover (Happy Eyeballs کلاینت به IPv4 برمی‌گردد)؛ ساده و صادقانه، ولی از دست دادن IPv6.
  4. **تونل/VPS با پیشوند ثابت**؛ همان هزینه bonding.
- **[استنتاج]** برای فاز اول HomeNet گزینه ۳ یا ۱ با مستندسازی صریح امن‌تر از NAT66 بی‌صداست؛ ولی هرکدام انتخاب شود، تستش باید شامل هاست واقعی (ویندوز/اندروید/iOS) و زمان همگرایی RA باشد، نه فقط ping از خود روتر.
- **[استنتاج]** دام‌های همراه: DNS روی IPv6 (AAAA برگرداندن وقتی مسیر IPv6 مرده است تأخیر می‌سازد)، RAهای دو روتر/دو پیشوند با lifetimeهای ناهماهنگ، PD با اندازه /64 تنها (جایی برای VLAN اضافه نیست)، و تفاوت رفتار ISPها در PD و SLAAC روی WAN سلولی که اغلب اصلاً PD نمی‌دهد.
- **[نامطمئن/متعارض]** پشتیبانی واقعی mwan3 از IPv6 (policyهای v6 جدا از v4) در منابع پیکربندی دیده می‌شود ولی کیفیت و کامل‌بودنش نسبت به IPv4 محل تردید است؛ روی نسخه هدف تست شود.

---

## ۸. پیامدهای معماری برای HomeNet OS

1. **[استنتاج] لایه‌بندی:** مدل داده (interface/member/policy/rule) ← موتور سلامت (probe + ماشین حالت) ← renderer (nft/xtables + ip rule/table) ← اعمال اتمیک با rollback و verify. هیچ لایه‌ای مستقیم به UI وصل نشود.
2. **[استنتاج] مالکیت mark و جدول:** نقشه بیت mark و بازه table id و اولویت ruleها در یک فایل ثابت مرکزی؛ تداخل با VPN/QoS در تست واحد گرفته شود.
3. **[استنتاج] رویدادمحوری:** تغییر وضعیت WAN یک رویداد با دلیل است که مصرف‌کننده‌هایش مشخص‌اند: renderer، conntrack flush انتخابی، DNS، UI/لاگ، quota. نه اسکریپت‌های پراکنده hotplug بدون قرارداد.
4. **[استنتاج] صداقت محصول:** سه حالت failover/balance/bonding در UI، نام‌گذاری و متن راهنما جدا؛ bonding فقط با سرور و با هشدار عبور ترافیک از سرور.
5. **[استنتاج] مشاهده‌پذیری:** برای هر WAN: وضعیت، دلیل آخرین گذار، loss/RTT، سهم بایت/flow، تعداد failover؛ برای هر policy: ruleهای فعال و شمارنده بسته. بدون این، پشتیبانی و دیباگ ممکن نیست.
6. **[استنتاج] کرنل هدف تصمیم‌ساز است:** قابلیت‌های nft/numgen/flowtable/MPTCP روی ایمیج واقعی D5H باید با یک ماتریس قابلیت (capability probe هنگام بوت) سنجیده و در UI نمایش داده شود؛ ویژگی ناموجود نباید دکمه فعال داشته باشد.

---

## ۹. وظایف کدنویسی پیشنهادی با معیار پذیرش

### MW-01 — نقشه mark/table/rule و renderer مدل میانی
- شرح: ثابت‌های مرکزی ماسک‌ها، table idها و اولویت‌ها؛ تولید nft و xtables از یک مدل policy مشترک.
- پذیرش: تست golden-file هر دو خروجی؛ هیچ ruleای بیت خارج از ماسک multi-WAN را تغییر نمی‌دهد؛ اعمال دوباره (idempotent) خروجی یکسان می‌دهد.

### MW-02 — جدول اختصاصی هر WAN + verify و rollback
- شرح: ساخت جدول هر WAN (متصل + default)، ruleهای fwmark و iif، snapshot قبل از اعمال و بازگشت خودکار در صورت شکست verify.
- پذیرش: در namespace آزمایشگاهی، `ip route get` با mark هر WAN خروجی درست را نشان می‌دهد؛ تزریق خطای عمدی وسط اعمال، سیستم را به snapshot برمی‌گرداند؛ ترافیک خود روتر و forwarded هر دو پوشش دارند.

### MW-03 — connmark save/restore و گارد انتخاب یک‌باره
- شرح: restore در ابتدای chain، انتخاب فقط وقتی `ct mark == 0` (یا معادل xtables)، save بعد از انتخاب؛ پوشش prerouting و output.
- پذیرش: تست با SYN retransmit و UDP بدون پاسخ نشان می‌دهد mark و SNAT عوض نمی‌شوند (سناریوی https://vyos.dev/T9800)؛ پاسخ port-forward از همان WAN ورود برمی‌گردد.

### MW-04 — موتور سلامت چندprobe
- شرح: probe سنجاق‌شده به WAN (ICMP چندهدف + DNS + HTTP اختیاری)، reliability به‌صورت k از n، شمارنده down/up، hold-down، ثبت loss/RTT.
- پذیرش: قطع بالادست با لینک سالم تشخیص داده می‌شود؛ خرابی یک هدف probe به‌تنهایی failover نمی‌سازد؛ probe هرگز از WAN دیگر بیرون نمی‌رود (با capture اثبات شود)؛ نوسان مصنوعی خط به flapping ترافیک منجر نمی‌شود.

### MW-05 — failover با flush انتخابی conntrack
- شرح: روی رویداد down، حذف member از policy فعال + `conntrack -D -m <mark>/<mask>` فقط برای همان WAN + به‌روزرسانی DNS + ثبت دلیل.
- پذیرش: TCP بلندعمر روی خط مرده در بازه مشخص (هدف پیشنهادی: کمتر از ۵ ثانیه بعد از اعلام down) قطع/قابل‌اتصال‌مجدد می‌شود؛ flowهای خط سالم دست‌نخورده می‌مانند؛ flow offload فعال هم همین رفتار را دارد.

### MW-06 — تقسیم وزن‌دار هم‌metric
- شرح: metric برای اولویت، weight برای سهم؛ تولید numgen/statistic با احتمال‌های درست ترتیبی.
- پذیرش: با ۱۰۰ flow موازی، سهم بایت هر WAN در تلرانس آماری اعلام‌شده (مثلاً ±۵ واحد درصد برای وزن ۷۵/۲۵) است؛ با metric متفاوت، weight هیچ اثری ندارد و UI همین را نشان می‌دهد.

### MW-07 — چسبندگی و pin
- شرح: sticky per-source با timeout برای rule مشخص؛ pin per-device/VLAN به WAN مشخص.
- پذیرش: دو اتصال متوالی از یک مبدأ به مقصد sticky روی یک WAN می‌مانند و بعد از timeout می‌توانند جابه‌جا شوند؛ دستگاه pinشده حتی هنگام balance روی خط خودش می‌ماند و هنگام مرگ آن خط، رفتار (failover یا قطع) طبق تنظیم صریح است.

### MW-08 — سیاست خط حجمی و quota
- شرح: حالت‌های «فقط پشتیبان»، «overflow هنگام اشباع»، سقف حجم دوره‌ای با هشدار و اقدام (کاهش سهم/قطع/فقط اطلاع).
- پذیرش: رسیدن به سقف، رفتار تنظیم‌شده را دقیقاً اجرا و در UI دلیل را نشان می‌دهد؛ شمارنده حجم با شمارنده اینترفیس در تلرانس مشخص می‌خواند.

### MW-09 — IPv6: تصمیم و پیاده‌سازی حداقلی صادقانه
- شرح: انتخاب مستند بین deprecate پیشوند، NAT66، یا غیرفعال‌سازی هنگام failover؛ پیاده‌سازی همان یکی با RA درست.
- پذیرش: تست با حداقل دو سیستم‌عامل کلاینت: بعد از failover، اتصال جدید IPv6 (یا بازگشت سریع به IPv4) در زمان اندازه‌گیری‌شده برقرار است و هیچ هاستی با پیشوند مرده preferred رها نمی‌شود.

### MW-10 — ماتریس قابلیت کرنل و گیت ویژگی‌ها
- شرح: probe هنگام بوت برای nft/numgen/flowtable/conntrack-tools/MPTCP و نمایش در UI؛ غیرفعال‌کردن ویژگی ناموجود با توضیح فارسی.
- پذیرش: روی ایمیج بدون هر قابلیت، UI آن را «در این دستگاه پشتیبانی نمی‌شود» نشان می‌دهد و هیچ config خرابی تولید نمی‌شود.

### MW-11 — (فاز جدا، اختیاری) نمونه bonding با VPS
- شرح: اثبات مفهومی روی سخت‌افزار/VM با کرنل ≥5.6: Shadowsocks روی MPTCP برای TCP + تونل UDP چندمسیره، با سنجش سربار و رفتار مرگ لینک وسط flow.
- پذیرش: یک دانلود تکی از مجموع دو لینک منهای سربار اندازه‌گیری‌شده استفاده می‌کند؛ کشتن یک لینک وسط دانلود، session را نمی‌کشد؛ اعداد واقعی (نه ادعای سازنده) در سند ثبت می‌شوند؛ تصمیم ادامه/توقف بر اساس همین اعداد گرفته می‌شود.

### MW-12 — مشاهده‌پذیری و لاگ رویداد
- شرح: صفحه وضعیت هر WAN/policy با دلیل گذارها، نمودار loss/RTT، شمارنده ruleها و تاریخچه failover.
- پذیرش: هر گذار وضعیت در UI با زمان، دلیل probe و اقدام انجام‌شده قابل ردیابی است؛ کاربر بدون SSH می‌تواند بفهمد «چرا الان روی خط ۲ هستیم».

---

## ۱۰. ریسک‌ها و پرسش‌های باز

- **[نامطمئن/متعارض]** قابلیت دقیق کرنل/ایمیج D5H (nft، numgen، flowtable، conntrack-tools) در این پژوهش سنجیده نشده و گلوگاه MW-01 تا MW-05 است.
- **[نامطمئن/متعارض]** رفتار sticky و IPv6 در mwan3 نسخه‌های مختلف یکدست مستند نیست؛ اگر قرار است رفتار مرجع باشد، کد منبع همان نسخه خوانده شود.
- **[استنتاج]** بزرگ‌ترین ریسک محصولی، وعده bonding بدون سرور است؛ دومین ریسک، failoverای است که flowهای موجود را آویزان می‌گذارد و کاربر آن را «کار نکردن» می‌بیند، حتی اگر از نظر فنی درست عمل کرده باشد.
- **[استنتاج]** پرسش تصمیم‌ساز برای تیم: نیاز واقعی کاربر هدف «قطع نشدن»، «جمع سرعت» یا «IP ثابت» است؟ پاسخ، بین MW-05، MW-11 و تونل چندگانه WireGuard انتخاب می‌کند و نباید هر سه هم‌زمان ساخته شوند.

---

## ۱۱. منابع

### منابع اولیه و مستندات
- مستندات کرنل لینوکس، MPTCP: https://docs.kernel.org/networking/mptcp.html
- Path Manager در MPTCP لینوکس: https://www.mptcp.dev/pm.html
- ویکی OpenWrt (نسخه آرشیوی) درباره mwan3: https://oldwiki.archive.openwrt.org/doc/howto/mwan3
- ویکی OpenMPTCProuter، فناوری‌ها: https://github.com/Ysurac/openmptcprouter/wiki/Technologies
- سایت OpenMPTCProuter: https://www.openmptcprouter.com
- دفترچه Peplink، گزینه‌های پیشرفته SpeedFusion: https://manual.peplink.com/speedfusion-engine-camera-dockable-quick-start-guide/9-advanced-speedfusion-options/
- راهنمای Speedify، نحوه کار: https://support.speedify.com/article/273-how-speedify-works
- صفحه Channel Bonding در Speedify: https://speedify.com/features/channel-bonding/
- صفحه SpeedFusion در Peplink: https://www.peplink.com/newsroom/speedfusion-how-peplink-can-supercharge-connectivity/
- راهنمای مسیریابی پیشرفته لینوکس: https://www.linuxdoc.org/HOWTO/Adv-Routing-HOWTO.html
- Red Hat، مسیریابی بر اساس connection mark: https://access.redhat.com/solutions/7080139

### منابع تحلیلی و تجربی
- فروم OpenWrt، پورت nftables برای mwan3: https://forum.openwrt.org/t/mwan3-port-to-nftables/248270?page=16
- فروم OpenWrt، فرمان‌های کرنلی تقسیم بار mwan3 و معنای metric/weight: https://forum.openwrt.org/t/mwan3-load-balancing-kernel-commands/133769
- فروم OpenWrt، نمونه config و پارامترهای tracking: https://forum.openwrt.org/t/mwan3-not-showing-the-correct-status-on-luci/128440
- تحلیل conntrack و failover در mwan3: https://sindro.me/posts/2026-05-01-mwan3-failover-conntrack/
- ابزار flush انتخابی conntrack: https://github.com/vjt/mwan3-selective-flush
- تجربه دو خط فیبر با mwan3: https://tanmayp.com/blog/dual-wan-openwrt-mwan3/
- باگ انتخاب دوباره WAN قبل از اولین پاسخ (VyOS): https://vyos.dev/T9800
- مثال چند ISP با nftables: https://foomuuri.foobar.fi/latest/example/multiple-isp/
- تداخل mwan3 با جدول مسیریابی Tailscale: https://dev.to/osag/how-tailscales-route-table-gets-wiped-by-mwan3-on-openwrt-4jln
- مقاله MPTCP proxy مبتنی بر Shadowsocks: https://www.hasselmeyer.com/pdf/cloudnet17.pdf
- تحلیل OverTheBox و پرهیز از TCP-over-TCP: https://blog.bitsofnetworks.org/ovh-overthebox-mptcp/
- مسئله multihoming در IPv6 بدون NAT: https://blog.ipspace.net/2011/12/ipv6-multihoming-without-nat-problem/
- سند IPv6 failover و deprecate پیشوند: https://git.canutethegreat.com/CanuteTheGreat/patronus/src/branch/main/docs/IPV6-FAILOVER.md
- تشخیص خرابی WAN فراتر از وضعیت لینک: https://harshvermac5.github.io/learn/2026/diagnosing-wan-failures/
- تست failover و مقایسه انواع probe: https://netverge.com/blog/wan-failover-testing
- راهنمای failover دو WAN و دام‌های health-check: https://valtersit.com/guides/networking/dual-wan-failover-because_my_internet_is_down_is_not_an_option/
- policy routing و connmark: https://www.bigiron.cc/guides/policy-based-routing-with-ip-rule-and-multiple-tables

*پایان سند — پژوهش فقط؛ هیچ تغییر روی GitHub یا سخت‌افزار انجام نشده است.*
