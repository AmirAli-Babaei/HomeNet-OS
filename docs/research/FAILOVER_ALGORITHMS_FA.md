# الگوریتم‌های Failover و Load-Balancing در HomeNet OS

> **وضعیت:** `LAB_ONLY` — سند پژوهشی/طراحی، نه ادعای محصول یا فریمور اعتبارسنجی‌شده روی سخت‌افزار.
> **دامنهٔ سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28؛ بقیهٔ محصولات صرفاً مرجع پژوهشی‌اند.
> **زمینه:** دو WAN سلولی در ایران، پشت CGNAT اپراتور؛ بدون فرض IP عمومی، بدون فرض همکاری سمت اپراتور (نه BFD همتا، نه BGP).
> **تاریخ گردآوری شواهد:** 2026-12-26. همهٔ URLهای این سند در همین تاریخ بررسی شده‌اند.
> **نوشتن در GitHub:** ندارد؛ این فایل فقط خروجی محلی پژوهش است.

## ۰) برچسب‌های شواهد

| برچسب | معنا |
|---|---|
| `[E1]` | سند رسمی/استاندارد (RFC، مستندات سازندهٔ همان محصول) |
| `[E2]` | صفحهٔ رسمی محصول/فروشنده (ادعای قابلیت، نه اندازه‌گیری مستقل) |
| `[E3]` | منبع ثانویهٔ فنی (وبلاگ/فروم/راهنمای شخص ثالث)؛ برای الگو، نه برای تضمین |
| `[LAB]` | استنتاج یا پیشنهاد طراحی HomeNet OS؛ تا تست netns/سخت‌افزار، اثبات‌شده نیست |
| `[UNKNOWN]` | روی D5H/X28 یا شبکهٔ اپراتور ایران هنوز اندازه‌گیری نشده است |

قاعده: هر عدد پیش‌فرض در این سند یا از منبع آمده (با برچسب) یا `[LAB]` است و باید در تست تنظیم شود.
هیچ عددی «بهینهٔ ایران» ادعا نمی‌شود؛ رفتار ICMP/DNS اپراتورهای ایران `[UNKNOWN]` است و باید روی هر دو مودم و هر اپراتور جدا اندازه‌گیری شود.

---

## ۱) خلاصهٔ اجرایی

1. **سلامت WAN را از link-state نگیرید.** مودم می‌تواند لینک/PDP زنده داشته باشد ولی مسیر اینترنت مرده باشد (قطع upstream، اتمام حجم، اختلال CGNAT/DNS). الگوی مشترک mwan3 و pfSense، پروب فعالِ end-to-end به مقصد بیرونی است، نه فقط gateway محلی. `[E1][E3]`
2. **پروب باید WAN-pinned باشد**؛ وگرنه پروب WAN مرده از WAN سالم می‌رود و هر دو «سالم» دیده می‌شوند. `[LAB]`
3. **یک نوع پروب کافی نیست.** ICMP ارزان و سریع است ولی ممکن است rate-limit یا فیلتر شود؛ DNS و TCP/HTTP لایه‌های دیگری را می‌سنجند. Peplink هر سهٔ PING/DNS Lookup/HTTP را به‌عنوان health check فهرست می‌کند. `[E2]`
4. **تصمیم دودویی UP/DOWN کافی نیست.** حالت میانی `DEGRADED` با امتیاز پیوسته، هیسترزیس (آستانهٔ ورود ≠ خروج) و damping لازم است تا لینک سلولیِ نوسانی باعث flap نشود. `[LAB]`، با الهام از آستانه‌های دوپله‌ای pfSense (warning/down). `[E1]`
5. **Failover سریع، Failback کند.** قطع را در چند ثانیه اعلام کنید، برگشت را با hold-down و ramp تدریجی؛ وگرنه ترافیک بین دو WAN پینگ‌پنگ می‌شود. `[LAB]`؛ mwan3 همین ایده را با شمارنده‌های جدا `down`/`up` و بازه‌های جدا failure/recovery پیاده می‌کند. `[E3]`
6. **بدون تانل/باندینگ، جلسهٔ موجود از failover جان سالم به در نمی‌برد.** با تغییر IP خروجی (CGNAT هر اپراتور)، TCP موجود عملاً می‌شکند؛ وظیفهٔ ما شکستِ سریع و تمیز (selective conntrack flush) است تا اپ زود reconnect کند، نه وانمودکردنِ «seamless». Hot Failover بدون قطعی جلسه در Peplink محصول SpeedFusion (تانل روی همهٔ WANها) است، نه failover سادهٔ NAT. `[E2][LAB]`
7. **Load-balance در سطح اتصال (per-connection) باشد، نه per-packet**؛ وزن‌دهی داخل یک tier، اولویت با metric/tier. `[E3]` Per-packet روی دو مسیر با RTT متفاوت، reordering و افت TCP می‌دهد. `[LAB]`

---

## ۲) ادبیات مرجع — چه چیزی از هر کدام می‌گیریم

### ۲٫۱) mwan3 (OpenWrt) — نزدیک‌ترین الگو به پیاده‌سازی لینوکسی ما

- چهار جزء: **interface** (پایش سلامت)، **member** (metric=اولویت، weight=سهم در همان metric)، **policy** (مجموعهٔ memberها)، **rule** (نگاشت ترافیک به policy، با گزینهٔ `sticky`). `[E3]` https://deepwiki.com/openwrt/packages/2.2.1-mwan3-(multi-wan-manager) — 2026-12-26
- پایش: چند `track_ip`، پارامتر `reliability` (حداقل تعداد مقصد پاسخ‌دهنده)، `count`، `timeout`، `interval`، و شمارنده‌های `down`/`up` برای اعلام قطع/برگشت پس از چند دور متوالی. نمونه‌های رایج: interval ‏۳–۵ ثانیه، down=3، up=3 تا ۵. `[E3]` https://www.hawxtech.net/configure-dual-wan-failover-on-openwrt-for-uninterrupted-internet.html — 2026-12-26 ؛ نمونهٔ reliability=2 از ۳ مقصد با interval=5 و down/up=3: https://tanmayp.com/blog/dual-wan-openwrt-mwan3/ — 2026-12-26
- بازه‌های جدا برای حالت خرابی و بازیابی (`failure_interval`/`recovery_interval`) در کانفیگ‌های واقعی دیده می‌شود؛ یعنی در حالت مشکوک تندتر پروب بزن، در بازیابی محتاط‌تر برگرد. `[E3]` https://forum.openwrt.org/t/help-connect-multiple-wans-only-1-main-line/55266 — 2026-12-26
- `flush_conntrack` بومی mwan3 سراسری است (همهٔ conntrack)؛ تجربهٔ عملی نشان می‌دهد همین «بمب سراسری» اتصال‌های WAN سالم و VPN را هم می‌کشد و راه‌حل، حذف انتخابی بر اساس mark اینترفیس مرده است. `[E3]` https://github.com/vjt/mwan3-selective-flush — 2026-12-26 ؛ شرح کامل: https://sindro.me/posts/2026-05-01-mwan3-failover-conntrack/ — 2026-12-26
- پورت nftables جدیدتر mwan3 هنگام downشدن اینترفیس، فقط entryهای دارای fwmark همان اینترفیس را flush می‌کند و به تداخل software flow-offload با تصمیم‌های cacheشده هم توجه دارد. `[E3]` https://forum.openwrt.org/t/mwan3-port-to-nftables/248270 — 2026-12-26

**برداشت برای HomeNet:** اسکلت interface/member/policy/rule و reliability-of-N را بگیرید؛ flush سراسری را نگیرید؛ امتیاز پیوسته و DEGRADED را خودمان اضافه کنیم (mwan3 ذاتاً دودویی‌تر است). `[LAB]`

### ۲٫۲) pfSense — Gateway Groups و dpinger

- **Tier** اولویت را تعیین می‌کند: هم‌tier = load-balance، tier متفاوت = failover به سمت tier پایین‌ترِ سالم. سه گروه رایج: یک balanced و دو failover با اولویت معکوس. `[E1/E3]` https://pfsense-docs.netlify.app/routing/multi-wan.html — 2026-12-26
- **Trigger Level** چهار حالت دارد: `Member Down` (فقط loss صددرصدی)، `Packet Loss`، `High Latency`، یا هر دو؛ یعنی سیاستِ «چه‌قدر خرابی برای کنارگذاشتن کافی است» جدا از خودِ اندازه‌گیری است. `[E3]` همان URL — 2026-12-26
- dpinger پیش‌فرض‌ها: probe interval ‏۵۰۰ms، loss interval ‏۲۰۰۰ms، time period ‏۶۰۰۰۰ms (پنجرهٔ میانگین‌گیری)، آستانهٔ latency ‏۲۰۰/۵۰۰ms (warning/down)، آستانهٔ loss ‏۱۰٪/۲۰٪. `[E1]` https://docs.netgate.com/pfsense/en/latest/routing/gateway-configure.html — 2026-12-26
- Monitor IP پیش‌فرض gateway است ولی می‌توان IP عمومی بیرونی گذاشت تا مسیر end-to-end سنجیده شود؛ برای هر gateway مقصد متمایز لازم است تا خرابی یک مقصد، هر دو را down نکند (و در pfSense به‌علت host route برای monitor IP). `[E1][E3]` https://docs.netgate.com/pfsense/en/latest/routing/gateway-configure.html و https://opennix.org/en/docs/pfsense/multi-wan/pfsense-multi-wan-failover/ — 2026-12-26
- نکتهٔ سلولی: آستانه‌های پیش‌فرض برای LTE تندند؛ راهنماهای عملی latency warning/down را ۳۰۰/۵۰۰ms و loss را شل‌تر پیشنهاد می‌کنند و probe زیر ۲۵۰ms را به‌علت rate-limit اپراتور منع می‌کنند. `[E3]` https://www.bigiron.cc/guides/dual-wan-failover-on-pfsense-opnsense-and-linux — 2026-12-26

**برداشت برای HomeNet:** تفکیک «اندازه‌گیری (dpingerمانند)» از «سیاست trigger» و آستانهٔ دوپله‌ای warning/down را بگیرید؛ اعداد پیش‌فرض pfSense برای سلول ایران بدون اندازه‌گیری قابل کپی نیستند. `[LAB]`

### ۲٫۳) Peplink — تنوع پروب و الگوریتم‌های توزیع

- Health check سه‌گانه: PING، DNS Lookup، HTTP. `[E2]` https://www.peplink.com/products/enterprise-routers/sdx/ — 2026-12-26
- الگوریتم‌های load balancing فهرست‌شده: Weighted، Enforced، Persistence، Priority، Overflow، Least Used، Lowest Latency، Fastest Response Time؛ به‌همراه Intelligent Failover و Session Persistence و توزیع per-service. `[E2]` همان URL و https://www.peplink.com/products/enterprise-routers/balance-310-fiber-5g/ — 2026-12-26
- Hot Failover «بدون قطعی جلسه» و Bandwidth Bonding محصول SpeedFusion است: تانل روی همهٔ WANها زنده نگه داشته می‌شود و ترافیک داخل تانل جابه‌جا می‌شود. `[E2]` https://www.peplink.com/products/enterprise-routers/sdx/ — 2026-12-26

**برداشت برای HomeNet:** تنوع پروب و منوی الگوریتم‌ها را به‌عنوان چک‌لیست بگیرید؛ اما بدون نقطهٔ پایانی تانل (سرور بیرونی)، ادعای bonding/hot-failover برای D5H+X28 پشت CGNAT صادقانه نیست. در فاز LAB، failover + load-balance per-connection سقف واقع‌بینانه است. `[LAB]`

### ۲٫۴) BFD — ایدهٔ «ضریب تشخیص» بدون خود پروتکل

- BFD (RFC 5880، ژوئن ۲۰۱۰) خرابی مسیر forwarding بین دو موتور را با بسته‌های کنترلی کوچک و سریع تشخیص می‌دهد؛ مستقل از رسانه و پروتکل مسیریابی. `[E1]` https://rfc.akl.run/rfc5880 — 2026-12-26
- زمان تشخیص ارسال نمی‌شود؛ گیرنده آن را حساب می‌کند: `Detection Time = Detect Mult × max(Desired Min TX, Required Min RX)`؛ مثلاً ۳۰۰ms×۳ = ۹۰۰ms (پیش‌فرض رایج FRRouting). `[E1/E3]` https://ronutz.com/en/learn/bfd-timers-the-arithmetic-of-detection/ — 2026-12-26
- ضریب ۱ یعنی یک بستهٔ گمشده = down؛ عملاً ضریب ≥۳. `[E3]` https://www.ipinfo.co/articles/bfd-bidirectional-forwarding-detection — 2026-12-26

**برداشت برای HomeNet:** BFD واقعی ممکن نیست — همتای آن‌سوی CGNAT با ما جلسهٔ BFD ندارد. `[LAB]` اما دو ایده‌اش منتقل می‌شود: (الف) زمان تشخیص = بازه × ضریب، و هر دو را آگاهانه انتخاب کنید، نه اینکه «interval» را با «زمان تشخیص» اشتباه بگیرید؛ (ب) روی لینک سلولی با jitter و CPU محدود مودم، تشخیص زیرثانیه‌ای یعنی flap کاذب هنگام اسپایک CPU/رادیو. هدف LAB تشخیصِ چندثانیه‌ایِ مطمئن است، نه میلی‌ثانیه‌ای. `[LAB]`

### ۲٫۵) PCC و ECMP — دو مدل hash برای توزیع

- **PCC (MikroTik):** فیلدهای انتخابی هدر (src/dst address/port) hash و به عدد ۳۲بیتی تبدیل می‌شود؛ باقی‌ماندهٔ تقسیم بر denominator، bucket را تعیین می‌کند (`both-addresses-and-ports:3/0` و مانند آن). وزن‌دهی با تخصیص چند bucket به یک WAN ساخته می‌شود (مثلاً ۲ از ۳ bucket برای WAN سریع‌تر). `[E1]` https://manual.mikrotik.com/docs/7.24/high-availability-solutions/load-balancing/per-connection-classifier/ — 2026-12-26
- **ECMP لینوکس:** کرنل بین nexthopهای هم‌وزن با hash فیلدهای جریان انتخاب می‌کند؛ `net.ipv4.fib_multipath_hash_policy=0` پیش‌فرض فقط L3 (src+dst IP) است و `=1` پنج‌تایی L4 را hash می‌کند. بدون L4، همهٔ اتصال‌های یک جفت میزبان روی یک مسیر قفل می‌شوند. `[E3]` https://stackharbor.com/en/knowledge-base/ecmp-routing-multipath/ و https://itnotes.dev/configuring-equal-cost-multi-path-ecmp-routing-on-linux-with-frrouting-and-fib_multipath_hash_policy/ — 2026-12-26
- وقتی عضوی از گروه ECMP حذف می‌شود، در مدل کلاسیک بخش بزرگی از جریان‌ها re-hash می‌شوند؛ گروه‌های resilient/nexthop-object کرنل‌های جدیدتر فقط جریان‌های عضو مرده را جابه‌جا می‌کنند — ولی پشتیبانی کرنل D5H/X28 از این‌ها `[UNKNOWN]` است و نباید فرض شود. `[E3][UNKNOWN]`

**برداشت برای HomeNet:** مدل PCCمانند در لایهٔ nftables/mark دست خودمان است و به نسخهٔ کرنل وابسته نیست؛ ECMP کرنلی ساده‌تر است ولی کنترل stickiness و وزن و حذف انتخابی conntrack در آن کمتر است. پیشنهاد LAB: PCCمانند با mark. `[LAB]`

---

## ۳) طراحی پروب سلامت (Health Probe)

### ۳٫۱) اصل اول: WAN-pinned بودن

هر پروب باید به‌اجبار از همان WANای برود که می‌سنجد، مستقل از default route لحظه‌ای: `[LAB]`

- جدول مسیریابی جدا برای هر WAN (`table wan_d5h`، `table wan_x28`) با default route خودش؛
- `ip rule` بر اساس fwmark پروب (مثلاً mark اختصاصی پروب هر WAN) یا `SO_BINDTODEVICE` در سوکت پروب؛
- source address = IP همان اینترفیس WAN (مهم پشت CGNAT و برای برگشت پاسخ)؛
- راستی‌آزمایی در تست: `ip route get <target> mark <probe_mark>` و tcpdump روی هر دو اینترفیس؛ پروب نباید هرگز از WAN دیگر دیده شود (تست T-02 در بخش ۱۱).

دام کلاسیک: مقصد پروب مشترک + host route ثابت (درس pfSense) باعث می‌شود پروب هر دو WAN عملاً از یک مسیر برود یا خرابی مقصد هر دو را down کند. `[E3]` راه‌حل ما: pinning با mark (نه host route) + مجموعه مقصد متمایز یا چرخشی برای هر WAN. `[LAB]`

### ۳٫۲) انواع پروب و نقش هر کدام

| پروب | چه را ثابت می‌کند | ضعف | نقش پیشنهادی `[LAB]` |
|---|---|---|---|
| ICMP echo به مقصد بیرونی | زنده‌بودن مسیر IP تا بیرون CGNAT، RTT/loss ارزان | rate-limit/فیلتر ICMP اپراتور یا مقصد؛ پاسخ ICMP ≠ سلامت TCP | پروب اصلیِ سریع (هر دور) |
| ICMP به gateway اپراتور | فقط سگمنت محلی مودم↔اپراتور | upstream مرده را نمی‌بیند | سیگنال تشخیصی، نه معیار down |
| DNS query (UDP/53، و در صورت نیاز TCP/53) به resolver مشخص | مسیر UDP + سرویس DNS؛ Peplink هم DNS Lookup دارد `[E2]` | رهگیری/بازنویسی DNS در شبکه (در ایران محتمل؛ `[UNKNOWN]` برای هر اپراتور)، پاسخ جعلی/فیلترینگ | پروب تأییدی هر چند دور؛ پاسخ باید از نظر ساختار و رکورد مورد انتظار معتبر باشد، نه فقط «هر پاسخی» |
| TCP SYN / connect به پورت ۴۴۳ مقصد مشخص | مسیر TCP تا سرویس واقعی | هزینهٔ بیشتر، مقصد ممکن است SYN را rate-limit کند | پروب تأییدی؛ داور هنگام اختلاف ICMP و DNS |
| HTTP GET سبک (مثلاً پاسخ مورد انتظار 204 یا بدنهٔ ثابت) | سلامت لایهٔ کاربرد end-to-end؛ Peplink HTTP check دارد `[E2]` | فیلترینگ/صفحهٔ واسط (اتمام حجم، captive) ممکن است 200 جعلی بدهد؛ TLS هزینه دارد | پروب کم‌تکرارِ «حقیقت نهایی»؛ اعتبارسنجی status + بدنه/hash، نه فقط اتصال |

قاعدهٔ ترکیب `[LAB]`: دور پروب وقتی «موفق» است که حداقل `reliability` مقصد از N مقصد ICMP پاسخ دهند (الگوی mwan3 `[E3]`)؛ اما اگر ICMP موفق و DNS+TCP هر دو ناموفق باشند، دور «ناموفقِ لایهٔ بالا» حساب می‌شود و امتیاز را پایین می‌کشد، چون کاربر با ping سالم و وب مرده راضی نیست. برعکس، اگر ICMP ناموفق ولی TCP موفق باشد (ICMP فیلترشده)، WAN down اعلام نمی‌شود؛ فقط پرچم `icmp_unreliable` برای آن اپراتور ثبت و وزن ICMP کم می‌شود.

### ۳٫۳) انتخاب مقصدها در ایران

- حداقل ۳ مقصد برای هر WAN، از زیرساخت‌های متفاوت (نه سه IP از یک anycast واحد)، تا خرابی یک مقصد WAN را نکشد؛ reliability=2 از ۳ نقطهٔ شروع معقولی است. `[LAB]` بر پایهٔ الگوی mwan3. `[E3]`
- مجموعهٔ مقصد دو WAN بهتر است هم‌پوشانی جزئی داشته باشد: کاملاً یکسان = خرابی مقصد هر دو را می‌کشد؛ کاملاً جدا = مقایسهٔ امتیاز دو WAN بی‌معنا می‌شود. پیشنهاد: ۲ مقصد مشترک + ۱ مقصد اختصاصی برای هر WAN، با pinning مارکی. `[LAB]`
- مقصد داخلی/نزدیک و خارجی هر دو لازم‌اند: فقط خارجی = اختلال مسیر بین‌الملل، WAN سالمِ داخلی را down می‌کند؛ فقط داخلی = قطعی اینترنت بین‌الملل دیده نمی‌شود. امتیاز جدا برای `domestic_score` و `intl_score` لاگ شود و سیاست انتخاب کند کدام برای کاربر مهم‌تر است. `[LAB]` این‌که کدام مقصدهای مشخص در هر اپراتور ایران پایدار و بدون رهگیری‌اند `[UNKNOWN]` و خروجی فاز اندازه‌گیری است، نه حدس این سند.
- مقصدها باید قابل‌پیکربندی باشند و تغییرشان نیازمند ری‌استارت سرویس نباشد؛ فیلترینگ و دسترس‌پذیری در ایران متغیر زمانی است. `[LAB]`

### ۳٫۴) هزینهٔ حجم پروب

حساب سرانگشتی `[LAB]`: ICMP با سربار ~۸۴ بایت روی سیم، ۳ مقصد × ۲ WAN هر ۳ ثانیه = ۲ بسته/ثانیه ≈ ۱۴٫۵ مگابایت/روز. برای سیم‌کارت حجمی ناچیز نیست. کاهش: در حالت سالمِ پایدار interval را کش بدهید (adaptive: ‏۳s در حالت مشکوک، ۱۰s در حالت سالم پایدار)، DNS/HTTP را هر ۳۰–۶۰ ثانیه بزنید، و روی WAN پشتیبانِ idle پروب را کم‌تکرارتر کنید — ولی نه آن‌قدر که هنگام failover تازه بفهمیم پشتیبان هم مرده است. پروب پشتیبان باید همیشه آن‌قدر تازه باشد که «سالمِ شناخته‌شده» باشد. `[LAB]`

### ۳٫۵) سیگنال‌های سخت (بدون پروب)

این‌ها مستقیماً و بدون انتظار شمارندهٔ پروب، WAN را از چرخه خارج می‌کنند `[LAB]`:

- link down / حذف اینترفیس؛ از دست رفتن IP یا default gateway همان WAN؛
- قطع PDP/ثبت شبکهٔ مودم (اگر از مودم قابل خواندن باشد؛ روی D5H/X28 `[UNKNOWN]`)؛
- تغییر IP WAN: به‌خودی‌خود down نیست، ولی رویداد مهمی است: conntrackهای آن WAN با NAT قدیمی بی‌اعتبارند (بخش ۷) و باید لاگ و flush انتخابی شوند.

---

## ۴) امتیازدهی (Scoring) و ماشین حالت

### ۴٫۱) پنجره و هموارسازی

به‌جای واکنش به هر پروب، روی پنجرهٔ لغزان ۶۰ ثانیه‌ای (هم‌خانواده با time period پیش‌فرض dpinger `[E1]`) این‌ها نگه داشته شود `[LAB]`:

- `loss_ratio`: نسبت دورهای ناموفق/بسته‌های گمشده؛
- `rtt_ewma` و `rtt_p95` و `jitter` (انحراف RTT)؛ EWMA با α≈0.2 تا یک اسپایک سلولی امتیاز را نابود نکند؛
- `dns_ok_ratio`، `tcp_ok_ratio` در پنجرهٔ بلندتر (۵ دقیقه) چون کم‌تکرارند؛
- `consecutive_fail` / `consecutive_ok` برای شمارنده‌های down/up.

### ۴٫۲) فرمول امتیاز (پیشنهاد LAB، قابل تنظیم)

```text
score = 100
        - 60 * loss_ratio_window          # گم‌شدن، سنگین‌ترین جریمه
        - latency_penalty(rtt_p95)         # 0 تا 25: خطی بین 150ms تا 800ms
        - 15 * (1 - dns_ok_ratio)          # خرابی لایهٔ بالا
        - flap_penalty                     # بخش ۶: جریمهٔ ناپایداری اخیر
score = clamp(score, 0, 100)
```

دلیل وزن‌ها `[LAB]`: کاربر loss را به‌صورت هنگ‌کردن حس می‌کند، latency بالا را به‌صورت کندی؛ پس loss باید زودتر WAN را از چرخه بیرون کند. آستانه‌های latency برای سلول باید از آستانهٔ فیبر شل‌تر باشند (درس pfSense برای LTE `[E3]`).

### ۴٫۳) ماشین حالت با هیسترزیس

```text
            score<60 یا loss>20٪            down_count دور ناموفق متوالی
  UP ───────────────────────────────► DEGRADED ──────────────────────► DOWN
  ▲                                       │                              │
  │  score>80 و loss<5٪                   │ score>80 پایدار              │ up_count دور موفق
  │  به‌مدت dwell_min                     ▼                              ▼
  └────────────────────────────────── (برگشت)                        RECOVERING
                                                                     │ hold-down + ramp
                                                                     ▼
                                                                    UP
  هر حالت ── flap بیش از حد در پنجره ──► QUARANTINE (penalty box، بخش ۶)
```

- **هیسترزیس:** ورود به DEGRADED با score<60 ولی خروج فقط با score>80؛ ورود DOWN با ۳ دور ناموفق متوالی ولی خروج با ۵ دور موفق متوالی + hold-down. فاصلهٔ آستانه‌ها جلوی نوسان دور یک مرز را می‌گیرد. `[LAB]`؛ دوپله‌ای‌بودن آستانه از pfSense `[E1]` و جدا بودن شمارندهٔ down/up از mwan3 `[E3]` الهام گرفته شده است.
- **DEGRADED چه می‌کند؟** در حالت load-balance وزن مؤثرش کم می‌شود (بخش ۹)؛ در حالت failover خالص، اگر WAN دیگر سالم‌تر است (اختلاف امتیاز > حاشیهٔ ۱۵) ترافیک جدید به آن می‌رود، وگرنه می‌مانیم — جابه‌جایی برای اختلاف ناچیز، خودش قطعی است. `[LAB]`
- **Trigger policy جدا از اندازه‌گیری** (درس pfSense `[E3]`): پروفایل‌ها: `conservative` (فقط DOWN کامل)، `balanced` (DEGRADED پایدار هم جابه‌جا می‌کند؛ پیش‌فرض LAB)، `aggressive` (latency بالا هم کافی است؛ فقط برای ترافیک حساس و با خطر flap بیشتر).

---

## ۵) زمان‌بندی Failover و Failback

### ۵٫۱) بودجهٔ زمانی تشخیص

```text
T_detect ≈ down_count × interval + timeout      (بدترین حالت، تقریبی)
پیش‌فرض LAB: 3 × 3s + 2s ≈ 11s   |   پروفایل سریع: 3 × 1s + 1s ≈ 4s
```

- این همان حساب BFD است (بازه × ضریب `[E1]`) ولی در مقیاس ثانیه، چون مسیر سلولی + CGNAT + CPU مودم، تشخیص زیرثانیه‌ای را به flap کاذب تبدیل می‌کند. `[LAB]`
- `failure_interval` جدا: بعد از اولین دور ناموفق، interval کوتاه شود (مثلاً ۱s) تا تأیید قطع سریع‌تر شود، بدون اینکه در حالت سالم پروب تند و پرهزینه باشد. الگوی mwan3. `[E3]`
- پس از اعلام DOWN، اعمال سیاست (تغییر mark/rule/route + flush انتخابی) باید زیر ۱ ثانیه باشد و جدا اندازه‌گیری و لاگ شود؛ «تشخیص» و «اعمال» دو عدد جدا در متریک‌ها هستند. `[LAB]`

### ۵٫۲) Failback: عمداً کند

1. WAN برگشته اول `RECOVERING` است: پروب موفق متوالی (up_count) + hold-down پیش‌فرض ۶۰ ثانیه سالمِ پیوسته. `[LAB]`
2. برگشت ترافیک **تدریجی (ramp)** باشد: در load-balance وزن از ۰ به وزن هدف در چند گام (مثلاً ۲۵٪ هر ۳۰ ثانیه)؛ در failover خالص، فقط اتصال‌های جدید به WAN اصلی برگردند و اتصال‌های روی پشتیبان دست نخورند تا خودشان تمام شوند (keep failover states؛ pfSense هم چنین گزینه‌ای دارد `[E3]` https://www.technologysage.com/starlink-fiber-dual-wan-failover/ — 2026-12-26).
3. اگر در حین ramp دوباره DEGRADED/DOWN شد، مستقیم به QUARANTINE با hold-down دوبرابری (بخش ۶). `[LAB]`
4. گزینهٔ `failback=manual` برای کاربری که ترجیح می‌دهد روی پشتیبان بماند تا خودش برگرداند؛ و `failback=off` وقتی پشتیبان ارزان‌تر/بهتر شده است. `[LAB]`

دلیل کندی failback: برگشتِ زودهنگام به لینک نیم‌مرده، دومین قطعی را می‌سازد؛ کاربر یک قطعی ۱۰ثانیه‌ای را می‌بخشد، سه قطعی پشت سر هم را نه. `[LAB]`

---

## ۶) جلوگیری از Flap (Damping)

| مکانیزم | رفتار `[LAB]` |
|---|---|
| شمارندهٔ flap | هر گذار UP↔DOWN در پنجرهٔ ۱۰ دقیقه شمرده شود |
| Penalty box / QUARANTINE | ≥۴ گذار در ۱۰ دقیقه ⇒ WAN به‌مدت ۵ دقیقه از چرخه بیرون، فقط پروب؛ هر تکرار، مدت دوبرابر تا سقف ۳۰ دقیقه |
| Minimum dwell | پس از هر جابه‌جایی، حداقل ۳۰ ثانیه قبل از جابه‌جایی بعدی (مگر DOWN سختِ WAN فعال و سالم‌بودن دیگری) |
| حاشیهٔ برتری | جابه‌جایی به‌علت امتیاز فقط وقتی اختلاف >۱۵ باشد؛ برابری تقریبی = ماندن |
| جریمهٔ ناپایداری در score | هر flap اخیر، `flap_penalty` را بالا می‌برد و با زمان decay می‌شود؛ لینک ناپایدار حتی وقتی «الآن سالم» است وزن کمتری می‌گیرد |
| سقف نرخ اعمال سیاست | تغییر route/mark حداکثر هر چند ثانیه یک بار اعمال شود؛ رویدادهای میانی coalesce شوند |

نکته: damping نباید failover واقعی را خفه کند. اگر WAN فعال DOWN سخت است و دیگری سالمِ شناخته‌شده، جابه‌جایی فوری است و dwell/quarantine روی WAN مرده اعمال می‌شود، نه روی نجات. `[LAB]`

علت‌های flap خاص این بستر که باید در لاگ قابل تفکیک باشند `[LAB][UNKNOWN]`: جابه‌جایی سلول/باند مودم، افت سیگنال، اتمام/محدودیت حجم، رهگیری DNS، rate-limit ICMP، و هم‌بستگی دو سیم‌کارت (یک اپراتور/یک دکل = خرابی هم‌زمان؛ توصیهٔ عملی: دو اپراتور متفاوت، ولی این تصمیم کاربر است و در سند به‌عنوان ریسک ثبت می‌شود).

---

## ۷) Conntrack: حذف انتخابی، نه بمب سراسری

مشکل: سیاست جدید فقط اتصال‌های **جدید** را به WAN سالم می‌برد؛ conntrack اتصال‌های قبلی هنوز NAT/mark WAN مرده را دارد و TCP تا timeout اپلیکیشن یا keepalive (پیش‌فرض لینوکس ۲ ساعت) آویزان می‌ماند. flush سراسری mwan3 این را حل می‌کند ولی اتصال‌های WAN سالم، LAN و VPN را هم می‌کشد. `[E3]` https://sindro.me/posts/2026-05-01-mwan3-failover-conntrack/ — 2026-12-26

طرح HomeNet `[LAB]`:

1. هر اتصال خروجی هنگام ساخته‌شدن، `ct mark` همان WAN را می‌گیرد (همان mark مسیریابی). پیش‌شرط همهٔ حذف انتخابی‌ها همین است.
2. هنگام DOWNشدن WAN ‏X: فقط `conntrack -D -m <mark_X>/<mask>` (حذف بر اساس mark؛ همان روش selective-flush ‏`[E3]` https://github.com/vjt/mwan3-selective-flush — 2026-12-26). اگر conntrack-tools روی فریمور نباشد، معادل nftables/حذف از جدول conntrack در عامل کاربری پیاده شود؛ وجود ابزار روی D5H/X28 `[UNKNOWN]`.
3. اگر flow-offload فعال است، entryهای flowtable همان جریان‌ها هم باید باطل شوند، وگرنه fast-path تصمیم قدیمی را ادامه می‌دهد. `[E3]` https://forum.openwrt.org/t/mwan3-port-to-nftables/248270 — 2026-12-26 — این‌که offload روی این دو مودم فعال/لازم است `[UNKNOWN]`.
4. **TCP در برابر UDP:** حذف conntrack باعث می‌شود بستهٔ بعدی TCP با NAT جدید برود و سمت مقابل RST بدهد؛ یعنی شکست سریع و reconnect تمیز — مطلوب. برای UDP (VoIP/بازی) حذف یعنی ثبت‌نام/جلسهٔ جدید روی IP تازه؛ نگه‌داشتنش یعنی سکوت تا timeout. پیش‌فرض LAB: هر دو حذف شوند، با امکان استثنا برای مقصدهای خاص. `[LAB]`
5. **هنگام failback flush نکنید:** اتصال‌های روی پشتیبان سالم‌اند؛ کشتنشان برای «برگشت به اصلی» قطعیِ خودساخته است. فقط اتصال جدید به اصلی برود. `[LAB]`
6. **تغییر IP همان WAN** (بدون downشدن) هم flush انتخابی همان mark را می‌خواهد، چون NAT قبلی مرده است. `[LAB]`
7. هر flush لاگ شود: WAN، علت، تعداد entry حذف‌شده، مدت عملیات. flush بدون لاگ، در عیب‌یابی نامرئی است. `[LAB]`

هشدار صادقانه: با NAT/CGNAT، هیچ‌کدام از این‌ها جلسه را «زنده نگه» نمی‌دارد؛ فقط زمان مرگ تا reconnect را از دقیقه به ثانیه می‌رساند. زنده‌ماندن واقعی جلسه نیازمند تانل/bonding با نقطهٔ پایانی بیرونی است (مدل SpeedFusion ‏`[E2]`) و خارج از دامنهٔ این فاز است. `[LAB]`

---

## ۸) چسبندگی جلسه (Session Stickiness / Persistence)

- در load-balance، اتصال‌های مرتبط باید از یک IP خروجی دیده شوند: بانک/پرداخت/برخی سرویس‌ها تغییر IP وسط جلسه را رد می‌کنند؛ mwan3 برای همین rule چسبان (معمولاً HTTPS) دارد و Peplink الگوریتم Persistence و Session Persistence فهرست می‌کند. `[E3][E2]` https://itnotes.dev/configuring-multi-wan-load-balancing-and-failover-with-openwrt-and-mwan3/ و https://www.peplink.com/products/enterprise-routers/sdx/ — 2026-12-26
- مدل پیشنهادی `[LAB]`: جدول persistence با کلید `(src_ip, dst_ip)` و در صورت نیاز `(src_ip, dst_ip, dst_port)` برای سرویس‌های حساس؛ TTL پیش‌فرض ۳۶۰۰ ثانیه با تمدید هنگام استفاده؛ سقف اندازهٔ جدول و حذف LRU تا حافظهٔ مودم پر نشود.
- کلید فقط `src_ip` (همهٔ ترافیک یک کاربر روی یک WAN) ساده و برای VoIP/بازی خوب است ولی توازن را خراب می‌کند؛ کلید پنج‌تایی توازن عالی می‌دهد ولی چسبندگی جلسهٔ چنداتصالی را از دست می‌دهد. پیش‌فرض LAB: `(src_ip, dst_ip)` برای عمومی، پنج‌تایی برای بقیه. `[LAB]`
- stickiness فقط وقتی معنا دارد که WAN انتخاب‌شده سالم بماند؛ هنگام DOWN، رکورد persistence آن WAN باطل شود و اتصال جدید روی WAN دیگر ساخته شود — چسبیدن به WAN مرده «وفاداری» نیست. `[LAB]`
- رکورد persistence باید mark/conntrack را هم‌جهت نگه دارد؛ ناهماهنگی این دو منبع کلاسیک باگ multi-WAN است. `[LAB]`

---

## ۹) الگوریتم‌های Load-Balancing

ترتیب تصمیم برای هر اتصال جدید `[LAB]`:

```text
1) rule اختصاصی؟ (مقصد/پورت/کاربر خاص → WAN یا policy مشخص)   [Enforced/Priority در ادبیات Peplink]
2) persistence رکورد معتبر دارد؟ → همان WAN
3) از میان WANهای UP (و DEGRADED با وزن کاهیده) در پایین‌ترین tier:
      انتخاب وزنیِ قطعی با hash جریان (PCCمانند)
4) هیچ WAN سالمی نیست؟ → last_resort: رد سریع (unreachable) به‌جای آویزان‌کردن؛
   یا تلاش روی بهترینِ بدها، طبق سیاست کاربر
```

### ۹٫۱) Weighted per-connection (پیش‌فرض LAB)

- وزن متناسب با ظرفیت واقعی اندازه‌گیری‌شده، نه سرعت تبلیغاتی سیم‌کارت؛ مثلاً وزن ۳:۱ یعنی حدود سه‌چهارم اتصال‌های جدید روی WAN اول — نه سه‌چهارم بایت‌ها، چون اتصال‌ها هم‌اندازه نیستند. mwan3 همین مدل metric/weight را دارد. `[E3]`
- وزن مؤثر = وزن پایه × ضریب سلامت (`score/100`) × ضریب quota (نزدیک اتمام حجم، وزن کم شود). تغییر وزن فقط روی اتصال جدید اثر دارد. `[LAB]`
- یک دانلود تکی هرگز از یک WAN سریع‌تر نمی‌شود؛ این محدودیت ذاتی per-connection است و باید در UI صادقانه گفته شود، نه با واژهٔ bonding پوشانده شود. `[LAB]` (مشاهدهٔ مشابه در تجربهٔ mwan3: https://tanmayp.com/blog/dual-wan-openwrt-mwan3/ — 2026-12-26 `[E3]`)

### ۹٫۲) PCCمانند (hash قطعی)

- `bucket = hash(src_ip, dst_ip, src_port, dst_port, proto) mod total_buckets` و نگاشت bucketها به WANها به نسبت وزن (مثلاً ۷۵ bucket از ۱۰۰ برای وزن ۳:۱). قطعی‌بودن hash یعنی بدون جدول حالت هم همان جریان همان مسیر را می‌گیرد و عیب‌یابی قابل بازتولید است. مدل PCC میکروتیک. `[E1]`
- وقتی WANای حذف می‌شود، فقط bucketهای خودش به بازماندگان نگاشت شوند (consistent mapping) تا بقیهٔ جریان‌ها بی‌دلیل جابه‌جا نشوند؛ نگاشت سادهٔ mod روی تعداد جدید، تقریباً همه را جابه‌جا می‌کند. `[LAB]`
- hash باید seed محلی داشته باشد تا الگوی توزیع بین نصب‌ها قابل پیش‌بینی/سوءاستفاده نباشد. `[LAB]`

### ۹٫۳) ECMP کرنلی (گزینهٔ جایگزین)

- مزیت: ساده، داخل کرنل، بدون mark. عیب: پیش‌فرض L3 است و باید `fib_multipath_hash_policy=1` شود تا L4 hash شود `[E3]`؛ کنترل persistence/وزن پویا/حذف انتخابی در آن ضعیف است و رفتار re-hash هنگام حذف عضو به نسخهٔ کرنل بستگی دارد `[UNKNOWN]` روی D5H/X28.
- نتیجهٔ LAB: برای نمونهٔ اولیهٔ netns هر دو پیاده و مقایسه شوند؛ انتخاب نهایی بعد از اندازه‌گیری روی کرنل واقعی مودم‌ها. `[LAB]`

### ۹٫۴) الگوریتم‌های دیگر منوی Peplink — چرا پیش‌فرض نیستند

| الگوریتم `[E2]` | ایده | ریسک در بستر ما `[LAB]` |
|---|---|---|
| Lowest Latency / Fastest Response | همیشه کم‌تأخیرترین WAN | نوسان RTT سلولی ⇒ گله‌ای‌شدن همه روی یک WAN و flap؛ فقط با هیسترزیس و سقف سهم |
| Least Used | کم‌بارترین WAN | نیازمند سنجش بار لحظه‌ای دقیق؛ روی مودم ضعیف هزینه دارد |
| Overflow | اولی تا سقف، بعد دومی | برای quota خوب است؛ به‌عنوان سیاست فرعی نگه داشته شود |
| Priority / Enforced | اجبار مسیر برای سرویس خاص | لازم است (rule اختصاصی)، ولی الگوریتم توزیع عمومی نیست |
| Persistence | چسبندگی | بخش ۸؛ مکمل است نه جایگزین |

---

## ۱۰) متریک و لاگ — چه چیزی حتماً ثبت شود

بدون این‌ها، هر گزارش «اینترنت قطع شد» غیرقابل عیب‌یابی است. قالب: رویداد ساخت‌یافته (JSON) + شمارنده‌های دوره‌ای. `[LAB]`

**رویدادها:** گذار حالت هر WAN (از/به، علت، score و اجزایش در لحظهٔ گذار)، failover/failback (زمان تشخیص، زمان اعمال، WAN مبدأ/مقصد)، ورود/خروج QUARANTINE، flush انتخابی (تعداد entry)، تغییر IP WAN، تغییر وزن مؤثر، تصمیم last_resort.

**شمارنده/سری زمانی (هر ۱۰–۳۰ ثانیه):** برای هر WAN: ‏`score`، `loss_ratio`، `rtt_ewma/p95`، `jitter`، نسبت موفقیت DNS/TCP/HTTP، `consecutive_fail/ok`، تعداد اتصال جدید و بایت هر WAN، تعداد رکورد persistence، حجم پروب مصرفی.

**سلامت خود سامانه:** مدت هر دور پروب، خطای pinning (پاسخی که از اینترفیس اشتباه آمد)، اندازهٔ جدول conntrack، CPU/حافظهٔ عامل پایش. پروبی که خودش بیمار است نباید WAN را محکوم کند؛ خطای داخلی پروب = «نامعلوم»، نه «WAN مرده». `[LAB]`

**حریم/حجم لاگ:** IP مقصدهای کاربر در لاگ پیش‌فرض نیاید؛ لاگ چرخشی با سقف اندازه روی فلش مودم. `[LAB]`

---

## ۱۱) تست‌های netns (آزمایشگاهی، بدون سخت‌افزار)

توپولوژی پایه `[LAB]`: ‏namespaceهای `lan`، `gw` (عامل HomeNet)، `wan_a` و `wan_b` (دو «اپراتور» با NAT/CGNAT شبیه‌سازی‌شده: آدرس خصوصی و SNAT به IP متفاوت)، `net` (مقصدهای پروب و سرور تست). اختلال با `tc netem` (delay/loss/jitter)، `iptables/nft` (drop انتخابی ICMP/DNS)، و قطع لینک veth.

| شناسه | سناریو | معیار قبولی |
|---|---|---|
| T-01 | هر دو WAN سالم، load-balance وزنی ۳:۱، ‏۱۰۰۰ اتصال کوتاه | توزیع اتصال جدید تقریباً ۷۵/۲۵ با تلرانس آماری؛ هیچ اتصالی وسط عمر WAN عوض نکند |
| T-02 | راستی‌آزمایی pinning: tcpdump روی هر دو WAN | پروب هر WAN فقط روی اینترفیس خودش دیده شود؛ با default route روی A، پروب B همچنان از B برود |
| T-03 | قطع کامل WAN فعال (لینک veth down) | اعلام DOWN و اعمال سیاست در بودجهٔ زمانی بخش ۵؛ اتصال جدید روی پشتیبان موفق |
| T-04 | «مرگ خاموش»: لینک بالا ولی همهٔ ترافیک upstream drop | پروب آن را بگیرد (نه link-state) و failover رخ دهد |
| T-05 | فقط ICMP فیلتر شود، TCP سالم بماند | WAN down اعلام نشود؛ پرچم icmp_unreliable ثبت شود |
| T-06 | ICMP سالم، DNS رهگیری/پاسخ جعلی، TCP سالم | امتیاز کم شود ولی down کامل رخ ندهد؛ رویداد DNS در لاگ قابل تفکیک باشد |
| T-07 | ICMP+DNS سالم، TCP/HTTP مرده | DEGRADED/DOWN لایهٔ بالا و جابه‌جایی طبق trigger policy |
| T-08 | loss ‏۳۰٪ و jitter بالا روی WAN فعال (netem) | ورود DEGRADED، کاهش وزن/جابه‌جایی طبق پروفایل؛ بدون flap پیاپی |
| T-09 | flap: قطع/وصل هر ۲۰ ثانیه به‌مدت ۵ دقیقه | ورود QUARANTINE پس از آستانه؛ ترافیک روی WAN پایدار بماند؛ خروج پس از penalty |
| T-10 | failback: برگشت WAN اصلی | hold-down رعایت شود؛ اتصال‌های روی پشتیبان قطع نشوند؛ فقط اتصال جدید برگردد؛ ramp وزنی دیده شود |
| T-11 | conntrack: اتصال TCP طولانی روی WANای که می‌میرد | فقط entryهای mark همان WAN حذف شوند؛ اتصال WAN سالم و LAN دست‌نخورده بمانند؛ reconnect در چند ثانیه |
| T-12 | تغییر IP WAN بدون قطع لینک | flush انتخابی همان WAN + لاگ رویداد؛ اتصال جدید با NAT تازه |
| T-13 | هر دو WAN مرده | رفتار last_resort طبق سیاست (رد سریع)؛ با برگشت هرکدام، بازیابی خودکار بدون ری‌استارت |
| T-14 | خرابی یک مقصد پروب از سه مقصد | WAN سالم بماند (reliability)؛ خرابی دو مقصد ⇒ دور ناموفق |
| T-15 | stickiness: چند اتصال یک کاربر به یک مقصد | همه از یک IP خروجی؛ پس از مرگ آن WAN، رکورد باطل و اتصال جدید روی دیگری |
| T-16 | PCC: حذف یک WAN از گروه | فقط جریان‌های bucketهای همان WAN جابه‌جا شوند؛ بقیه ثابت بمانند |
| T-17 | ECMP مقایسه‌ای: hash policy ‏۰ در برابر ۱ | در ۰ قفل‌شدن جفت‌میزبان و در ۱ پخش L4 مشاهده و ثبت شود |
| T-18 | سربار: اندازه‌گیری CPU/حجم پروب در حالت سالم و مشکوک | در سقف بودجهٔ بخش ۳٫۴؛ عامل پایش خودش گلوگاه نشود |
| T-19 | ساعت/زمان: پرش ساعت سیستم وسط کار | ماشین حالت با monotonic clock کار کند و گذار جعلی ندهد |
| T-20 | ری‌استارت عامل پایش وسط failover | حالت از روی واقعیت شبکه بازسازی شود، نه فرض «هر دو سالم»؛ ترافیک بی‌دلیل جابه‌جا نشود |

هر تست باید زمان تشخیص و زمان اعمال را جدا گزارش کند و لاگ رویداد متناظر را نشان دهد؛ «کار کرد» بدون عدد قبول نیست. `[LAB]`

---

## ۱۲) جدول پارامترها و پیش‌فرض‌های LAB

| پارامتر | پیش‌فرض LAB | دامنهٔ مجاز | مبنا |
|---|---|---|---|
| `probe.interval` (سالم) | 10s | 3–30s | `[LAB]` هزینهٔ حجم، بخش ۳٫۴ |
| `probe.interval_suspect` | 3s | 1–5s | `[LAB]`؛ ایدهٔ failure_interval از mwan3 `[E3]` |
| `probe.timeout` | 2s | 1–4s | `[E3]` نمونه‌های mwan3؛ سلول کندتر ⇒ بزرگ‌تر |
| `probe.targets_per_wan` | 3 | 2–5 | `[LAB]` |
| `probe.reliability` | 2 از 3 | 1..N | `[E3]` الگوی mwan3 |
| `probe.dns_interval` | 30s | 10–120s | `[LAB]`؛ تنوع پروب Peplink `[E2]` |
| `probe.tcp_interval` | 30s | 10–120s | `[LAB]` |
| `probe.http_interval` | 60s | 30–300s | `[LAB]`؛ HTTP check در Peplink `[E2]` |
| `score.window` | 60s | 30–180s | `[LAB]`؛ هم‌خانوادهٔ time period ‏dpinger `[E1]` |
| `score.ewma_alpha` | 0.2 | 0.05–0.5 | `[LAB]` |
| `state.degraded_enter_score` | <60 | — | `[LAB]` |
| `state.degraded_exit_score` | >80 | — | `[LAB]` هیسترزیس |
| `state.down_count` | 3 دور متوالی | 2–5 | `[E3]` رایج در mwan3 |
| `state.up_count` | 5 دور متوالی | 3–10 | `[E3]` ‏up بزرگ‌تر از down برای ضد-flap |
| `trigger.profile` | balanced | conservative/balanced/aggressive | `[LAB]`؛ ایدهٔ Trigger Level ‏pfSense `[E3]` |
| `failover.margin_score` | 15 | 5–30 | `[LAB]` |
| `failback.hold_down` | 60s | 0–600s | `[LAB]` |
| `failback.ramp_step` | 25٪ هر 30s | — | `[LAB]` |
| `damping.min_dwell` | 30s | 0–300s | `[LAB]` |
| `damping.flap_threshold` | 4 گذار / 10min | — | `[LAB]` |
| `damping.quarantine_base` | 5min، دوبرابرشونده تا 30min | — | `[LAB]` |
| `conntrack.flush_mode` | selective-by-mark | selective/never | `[E3]`؛ سراسری ممنوع |
| `conntrack.flush_on_failback` | خیر | — | `[LAB]` |
| `sticky.ttl` | 3600s | 300–86400s | `[LAB]`؛ sticky در mwan3 ‏`[E3]` |
| `sticky.key` | src_ip+dst_ip | src / src+dst / 5-tuple | `[LAB]` |
| `lb.algorithm` | weighted PCCمانند | weighted-pcc / ecmp / failover-only | `[LAB]`؛ PCC ‏`[E1]`، ECMP ‏`[E3]` |
| `lb.buckets` | 100 | 10–1000 | `[LAB]` |
| `last_resort` | unreachable (رد سریع) | unreachable / best-effort | `[E3]` ‏last_resort در mwan3 |

همهٔ پیش‌فرض‌ها نقطهٔ شروع تست‌اند، نه تنظیم نهایی؛ تنظیم نهایی فقط بعد از اندازه‌گیری روی D5H و X28 با سیم‌کارت و اپراتور واقعی معنا دارد. `[LAB][UNKNOWN]`

---

## ۱۳) ریسک‌ها و ناشناخته‌ها

1. `[UNKNOWN]` رفتار ICMP/DNS هر اپراتور ایران (rate-limit، رهگیری، پاسخ جعلی) و پایداری مقصدهای پروب؛ بدون اندازه‌گیری، آستانه‌ها حدسی‌اند.
2. `[UNKNOWN]` کرنل و ابزارهای D5H/X28: نسخهٔ کرنل، nftables یا iptables، وجود conntrack-tools، flow-offload، امکان ct mark و SO_BINDTODEVICE در فریمور واقعی.
3. `[UNKNOWN]` خواندن وضعیت مودم (ثبت شبکه، PDP، سیگنال، باند) از داخل سیستم‌عامل هر دو دستگاه؛ اگر نباشد، فقط پروب شبکه‌ای داریم.
4. `[LAB]` هم‌بستگی خرابی: دو سیم‌کارت یک اپراتور یا پوشش یک دکل، افزونگی را صوری می‌کند؛ UI باید این را هشدار دهد، نه پنهان کند.
5. `[LAB]` quota: load-balance روی سیم‌کارت حجمی می‌تواند حجم پشتیبان را بی‌صدا تمام کند؛ وزن باید به quota گره بخورد و هشدار داشته باشد.
6. `[LAB]` ادعای «bonding/بدون قطعی» بدون تانل و سرور بیرونی نادرست است؛ متن UI و مستندات نباید آن را القا کند.
7. `[LAB]` پروب HTTP/DNS به مقصد خارجی، از نظر حریم و فیلترینگ حساس است؛ مقصدها باید شفاف، قابل مشاهده و قابل تغییر توسط کاربر باشند.

---

## ۱۴) منابع (همه بررسی‌شده در 2026-12-26)

1. `[E1]` Netgate — pfSense Gateway Settings (dpinger defaults): https://docs.netgate.com/pfsense/en/latest/routing/gateway-configure.html
2. `[E3]` pfSense Multi-WAN (gateway groups, tiers, trigger levels): https://pfsense-docs.netlify.app/routing/multi-wan.html
3. `[E3]` pfSense failover و monitor IP متمایز: https://opennix.org/en/docs/pfsense/multi-wan/pfsense-multi-wan-failover/
4. `[E3]` Dual-WAN روی pfSense/OPNsense/Linux و تنظیم سلولی dpinger: https://www.bigiron.cc/guides/dual-wan-failover-on-pfsense-opnsense-and-linux
5. `[E2]` Peplink Balance SDX (health check و الگوریتم‌ها، SpeedFusion): https://www.peplink.com/products/enterprise-routers/sdx/
6. `[E2]` Peplink Balance 310 Fiber 5G: https://www.peplink.com/products/enterprise-routers/balance-310-fiber-5g/
7. `[E1]` RFC 5880 — BFD: https://rfc.akl.run/rfc5880
8. `[E3]` حساب زمان تشخیص BFD: https://ronutz.com/en/learn/bfd-timers-the-arithmetic-of-detection/
9. `[E3]` BFD و ضریب تشخیص: https://www.ipinfo.co/articles/bfd-bidirectional-forwarding-detection
10. `[E3]` معماری mwan3: https://deepwiki.com/openwrt/packages/2.2.1-mwan3-(multi-wan-manager)
11. `[E3]` راهنمای mwan3 و پارامترهای tracking: https://www.hawxtech.net/configure-dual-wan-failover-on-openwrt-for-uninterrupted-internet.html
12. `[E3]` تجربهٔ dual-WAN با mwan3 (reliability و per-connection): https://tanmayp.com/blog/dual-wan-openwrt-mwan3/
13. `[E3]` کانفیگ واقعی mwan3 و failure/recovery interval: https://forum.openwrt.org/t/help-connect-multiple-wans-only-1-main-line/55266
14. `[E3]` پورت nftables ‏mwan3 و flush بر اساس mark و flow-offload: https://forum.openwrt.org/t/mwan3-port-to-nftables/248270
15. `[E3]` selective conntrack flush برای mwan3: https://github.com/vjt/mwan3-selective-flush
16. `[E3]` شرح مشکل conntrack پس از failover: https://sindro.me/posts/2026-05-01-mwan3-failover-conntrack/
17. `[E3]` mwan3، sticky و سیاست‌ها: https://itnotes.dev/configuring-multi-wan-load-balancing-and-failover-with-openwrt-and-mwan3/
18. `[E1]` MikroTik PCC: https://manual.mikrotik.com/docs/7.24/high-availability-solutions/load-balancing/per-connection-classifier/
19. `[E3]` ECMP لینوکس و hash policy: https://stackharbor.com/en/knowledge-base/ecmp-routing-multipath/
20. `[E3]` ECMP با FRRouting و fib_multipath_hash_policy: https://itnotes.dev/configuring-equal-cost-multi-path-ecmp-routing-on-linux-with-frrouting-and-fib_multipath_hash_policy/
21. `[E3]` ‏Keep Failover States در pfSense: https://www.technologysage.com/starlink-fiber-dual-wan-failover/

---

*پایان سند — `LAB_ONLY`، بدون نوشتن در GitHub، دامنهٔ سخت‌افزاری فقط D5H و X28.*
