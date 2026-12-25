# لایه Multi-WAN در HomeNet OS — Load Balance / Failover / Bonding

> پژوهش فقط؛ بدون نوشتن در GitHub و بدون سخت‌افزار. مبنا: کرنل 4.19، بدون MPTCP.
> برچسب‌ها: **[تأییدشده]** = در منبع رسمی/اولیه یا کد دیده شد. **[ادعا]** = گفته فروشنده یا منبع ثانویه، روی سخت‌افزار ما اندازه‌گیری نشده. **[استنتاج]** = نتیجه مهندسی ما از ترکیب منابع.
> تاریخ پژوهش: 2026-12-25.

## ۰) تصمیم نهایی (Picks) — اول این را بخوان

1. **سه حالت را در UI و کد از هم جدا کن؛ یک اسم «bonding» برای هر سه نگذار.** Failover، Load-Balance (per-flow) و True Bonding (per-packet + نقطه بازترکیب) سه محصول متفاوت‌اند با تضمین متفاوت. همه رقبای بررسی‌شده همین تفکیک را دارند، حتی وقتی بازاریابی‌شان آن را قاطی می‌کند. [استنتاج از §۲]
2. **حالت پیش‌فرض و همیشه‌روشن: Failover + Load-Balance بومی، بدون VPS.** مدل mwan3/pfSense/MikroTik PCC: health-check فعال، policy routing با fwmark + جدول مسیریابی جدا برای هر WAN، چسبندگی per-flow (و اختیاری per-src برای HTTPS/بانک)، و flush گزینشی conntrack هنگام جابه‌جایی. روی کرنل 4.19 با xtables موجود پروژه قابل ساخت است؛ نیازی به MPTCP نیست.
3. **True Bonding فقط به‌صورت ماژول اختیاری با نقطه بازترکیب (VPS/Hub کاربر)** — چون بدون طرف دوم، تجمیع یک flow روی چند WAN از نظر فیزیکی ممکن نیست: سرور مقصد هر flow را با یک IP مبدأ می‌بیند. Peplink، Speedify و OpenMPTCProuter هر سه دقیقاً به همین دلیل hub/VPS/سرور دارند. [تأییدشده §۳]
4. **برای bonding روی 4.19: تونل UDP چندمسیره در userspace (مدل glorytun/MLVPN)، نه MPTCP.** MPTCP اصلی از کرنل 5.6 آمده و روی 4.19 وجود ندارد [تأییدشده]. glorytun با مجوز BSD-2-Clause و وابستگی فقط libsodium گزینه اول برای fork/ارزیابی است؛ MLVPN هم BSD-2 ولی قدیمی‌تر. OpenMPTCProuter را به‌عنوان وابستگی نیاور (GPL-3.0 + کرنل وصله‌خورده + VPS اجباری)؛ فقط مدل محصولش را کپی کن.
5. **ECMP خام کرنل را به‌تنهایی عرضه نکن.** با `fib_multipath_hash_policy=1` (هش L4) روی 4.19 در دسترس است [تأییدشده ثانویه] و برای توزیع per-flow خوب است، ولی health-check، وزن‌دهی معنادار، sticky و مدیریت conntrack ندارد؛ لایه کنترلی خودمان باید رویش بنشیند یا اصلاً از fwmark+جدول جدا (مدل PCC/mwan3) استفاده شود که کنترل کامل می‌دهد.
6. **وعده صادقانه به کاربر:** بدون VPS = «مجموع سرعت چند کاربر/چند اتصال» و failover با قطع لحظه‌ای sessionهای روی لینک مرده. با VPS = «یک دانلود هم مجموع را می‌گیرد و session هنگام مرگ لینک نمی‌میرد»، به قیمت هزینه/تأخیر/اعتماد به VPS و سقف پهنای باند آن.

---

## ۱) فیزیک مسئله: چرا bonding نقطه بازترکیب می‌خواهد

- در load-balance/failover بومی، هر اتصال (flow) از یک WAN با IP عمومی همان WAN خارج می‌شود. سرور مقصد همان IP را می‌بیند؛ اگر وسط اتصال WAN عوض شود، IP مبدأ عوض می‌شود و TCP/HTTPS session می‌شکند. pfSense صریحاً همین را دلیل sticky و مشکلات بانک‌ها می‌داند [تأییدشده: docs.netgate.com].
- در bonding واقعی، بسته‌های یک flow روی چند WAN پخش و در یک نقطه مشترک (hub/VPS/سرور فروشنده) دوباره مرتب/ترکیب و با یک IP واحد به مقصد فرستاده می‌شوند. پس session داخل تونل زندگی می‌کند، نه روی یک لینک؛ مرگ یک لینک session را نمی‌کشد (Hot Failover پیپلینک، Redundant/Speed مود Speedify). [تأییدشده: manual.peplink.com، support.speedify.com]
- نتیجه: **هر ادعای «bonding بدون سرور» یا دروغ است یا load-balance با اسم دیگر.** در UI HomeNet این را شفاف بنویس.

## ۲) مقایسه شش سیستم

| سیستم | Health check | چسبندگی session | conntrack/state | نقطه بازترکیب | مجوز |
|---|---|---|---|---|---|
| **mwan3** (OpenWrt) | `mwan3track`: ping/arping/httping/nping/nslookup به چند `track_ip`، آستانه `reliability` از N هدف، شمارنده up/down با hysteresis [تأییدشده ثانویه] | per-connection با connmark؛ `sticky` اختیاری per-src (مثلاً rule مخصوص 443) [تأییدشده از کانفیگ‌های واقعی] | `flush_conntrack` قابل تنظیم: never/always/ifup/ifdown/connected/disconnected [تأییدشده از کانفیگ] | ندارد — bonding نیست | GPL-2.0 [تأییدشده: Makefile رسمی OpenWrt] |
| **Peplink SpeedFusion** | health-check داخل تونل به peer؛ زمان تشخیص: Recommended ‏15s، Fast ‏6s، Faster ‏2s، Extreme ‏<1s [تأییدشده: manual رسمی] | session داخل تونل؛ Hot Failover بدون قطع [ادعای فروشنده، سازوکارش معتبر] | state در دو سر تونل، نه وابسته به WAN | روتر Peplink دوم / FusionHub / SpeedFusion Cloud [تأییدشده] | اختصاصی/پتنت‌شده؛ بعضی مدل‌ها PrimeCare/لایسنس جدا برای bonding [تأییدشده] |
| **MikroTik PCC/ECMP** | `check-gateway=ping` (فقط hop اول!) یا Netwatch/route recursive برای فراتر از gateway [تأییدشده ثانویه] | PCC: هش روی آدرس/پورت اتصال جدید → connmark → routing-mark؛ کل اتصال روی یک WAN [تأییدشده ثانویه]. ECMP در RouterOS7 هش src/dst [ادعا/ثانویه] | connmark در mangle؛ اتصال‌های established از mark پیروی می‌کنند | ندارد | RouterOS اختصاصی، لایسنس سطحی بسته به سخت‌افزار [تأییدشده: manual.mikrotik.com] |
| **OpenMPTCProuter** | مانیتورینگ interface + failover سرور/VPS [ادعا/رسمی] | MPTCP subflow یا تونل UDP؛ session روی VPS زنده می‌ماند | state روی روتر+VPS | **VPS اجباری** (KVM؛ کرنل وصله‌خورده MPTCP) [تأییدشده] | GPL-3.0 برای لایه توزیع [تأییدشده: صفحه commercial رسمی] |
| **pfSense Gateway Groups** | `dpinger`: ICMP به Monitor IP جدا برای هر gateway، آستانه latency/loss، trigger level [تأییدشده: docs.netgate.com] | round-robin per-connection بین tier هم‌سطح؛ sticky = نگاشت client-IP→gateway تا انقضای state [تأییدشده] | گزینه kill/keep states هنگام failover و recovery [تأییدشده] | ندارد | pfSense ‏Apache-2.0، ‏dpinger ‏BSD-2-Clause [تأییدشده: netgate.com] |
| **Speedify** | مانیتورینگ پیوسته کیفیت هر اتصال + تعویض پروتکل TCP/UDP/HTTPS [ادعای رسمی] | بسته‌ای داخل تونل TUN؛ Speed/Redundant/Streaming mode [تأییدشده: support رسمی] | state در کلاینت+سرور Speedify | سرورهای Speedify (یا Dedicated/Self-Hosted) [تأییدشده] | اختصاصی/اشتراکی [تأییدشده] |

### ۲٫۱ mwan3 — نزدیک‌ترین مدل به ما
- چهار بلوک: interface (health) → member (metric+weight) → policy (مجموعه memberها؛ metric برابر = balanced، metric متفاوت = failover) → rule (src/dst/proto/port → policy). [تأییدشده ثانویه]
- پیاده‌سازی: mark در iptables mangle با ماسک `mmx_mask` پیش‌فرض `0x3F00` + جدول مسیریابی جدا برای هر WAN + `mwan3rtmon` برای تغییرات route. نسخه کلاسیک iptables است؛ روی fw4/nftables با لایه سازگاری کار می‌کند و پورت native nftables در راه است. [تأییدشده ثانویه] — برای ما که xtables کرنل 4.19 داریم، مدل iptables دقیقاً قابل استفاده است.
- درس کلیدی: health-check باید **فراتر از gateway** باشد (چند IP عمومی، reliability ‏2 از 3)، وگرنه «مودم زنده، اینترنت مرده» دیده نمی‌شود. همین درس در pfSense (Monitor IP جدا) و MikroTik (ضعف check-gateway) تکرار می‌شود.
- محدودیت صادقانه: per-connection است؛ یک دانلود از یک لینک سریع‌تر نمی‌شود. [تأییدشده]

### ۲٫۲ Peplink — مرجع UX و واژگان bonding
- سه قابلیت جدا روی یک تونل: Bandwidth Bonding (پخش بسته‌ای)، WAN Smoothing (تکثیر بسته؛ Normal حداکثر 2× و Medium حداکثر 3× مصرف)، Hot Failover؛ به‌علاوه FEC با سربار Low ‏13.3٪ و High ‏26.7٪ و Receive/Jitter Buffer تا 2000/500ms. [تأییدشده: manual رسمی]
- Dynamic Weighted Bonding: فقط لینک‌های با latency مشابه bond می‌شوند تا لینک ضعیف کل تونل را خراب نکند؛ Latency Difference Cutoff هم دارد. [تأییدشده] — این را کپی کن: bonding کور روی لینک‌های ناهمگون (فیبر+LTE پرتأخیر) throughput را کم می‌کند.
- ادعاهای «instant/zero downtime» و اعداد تجمیع، ادعای فروشنده‌اند؛ روی سخت‌افزار ما هیچ عددی از Peplink قابل انتقال نیست. [ادعا]

### ۲٫۳ MikroTik PCC/ECMP — مرجع چسبندگی ارزان
- PCC همان connmark+hash است: `both-addresses` (پایدارتر برای session) در برابر `both-addresses-and-ports` (پخش بهتر، ولی اتصال‌های یک کاربر به یک سرور روی چند WAN). وزن‌دهی با bucket بیشتر (مثلاً 3 bucket: دو تا WAN1، یکی WAN2). [تأییدشده ثانویه]
- ECMP ساده‌ترین است ولی کنترل وزن/sticky/ورودی (پاسخ از همان WAN) ندارد؛ برای HomeNet فقط به‌عنوان fallback داخلی، نه محصول.
- درس: اتصال ورودی از هر WAN باید از همان WAN جواب بگیرد (mark در prerouting ورودی) — در mwan3/pfSense هم هست و در تست‌ها باید پوشش داده شود.

### ۲٫۴ OpenMPTCProuter — اثبات مدل VPS، نه وابستگی
- تا 8 اتصال، خروجی با IP VPS، ترانسپورت‌های Shadowsocks/Glorytun/MLVPN/V2Ray/XRay روی MPTCP. [تأییدشده: سایت رسمی + ثانویه]
- برای ما بن‌بست است: کرنل وصله‌خورده روی روتر **و** VPS، GPL-3.0، و عملاً یک نگهدارنده اصلی. ولی دو ایده‌اش را بردار: (الف) bypass برای ترافیکی که نباید از VPS رد شود، (ب) failover خود VPS (دو hub).
- نکته: زیرلایه‌های userspace آن (glorytun/MLVPN) BSD-2 هستند و از لایه GPL جدا قابل استفاده‌اند. [تأییدشده ثانویه + glorytun رسمی]

### ۲٫۵ pfSense — مرجع مدل ذهنی tier و sticky
- Gateway Group: tier برابر = load-balance، tier متفاوت = failover، تا 5 tier، ترکیب هر دو در یک گروه؛ weight نسبت اتصال‌ها را عوض می‌کند نه حجم ترافیک را. [تأییدشده: docs رسمی]
- sticky بر اساس IP کلاینت است نه مقصد؛ عیبش: یک کلاینت سنگین کلاً روی یک WAN می‌چسبد و balancing خراب می‌شود. [تأییدشده] — پس در HomeNet sticky را per-src+dst یا فقط برای پورت‌های حساس (443/بانک) بگذار، نه سراسری پیش‌فرض.
- kill states هنگام failover/recovery گزینه جدا دارد؛ پیش‌فرض ما: فقط stateهای WAN مرده kill شوند، نه همه (برخلاف «reset all states»).

### ۲٫۶ Speedify — مرجع حالت‌های bonding و اولویت هزینه
- سه مود: Speed (تجمیع)، Redundant (تکثیر، اولین نسخه برنده)، Streaming (ترکیب خودکار + اولویت QoS). اولویت اتصال: Primary/Secondary/Backup/Never برای کنترل هزینه داده سلولی. [تأییدشده: support رسمی]
- Local Load Balancer mode بدون سرور دارد و خودشان صریح می‌گویند bonding تک‌اتصالی و failover بی‌درز نمی‌دهد. [تأییدشده] — دقیقاً همان صداقتی که UI ما لازم دارد.
- اعداد «95٪ مجموع» و «failover میلی‌ثانیه‌ای» ادعای فروشنده‌اند. [ادعا] PEP و اعداد سرعتش هم همین‌طور.

## ۳) قید کرنل 4.19

- **MPTCP نیست.** پشتیبانی اصلی از 5.6 شروع شد؛ روی کرنل <5.6 سوکت MPTCP خطای EINVAL می‌دهد و `CONFIG_MPTCP` گزینه bool است (ماژول قابل لود نیست). [تأییدشده: docs.kernel.org و mptcp.dev] پس هر bonding باید userspace باشد.
- **ECMP هش L4 هست.** `net.ipv4.fib_multipath_hash_policy=1` هش 5-tuple می‌دهد (0=L3، ‏2=inner-L3) و `fib_multipath_use_neigh=1` nexthop مرده از نظر neighbor را رد می‌کند؛ این گزینه‌ها از حدود 4.17 در کرنل‌اند و روی 4.19 در دسترس گزارش شده‌اند. [تأییدشده: docs.kernel.org برای معنا؛ ثانویه برای نسخه] نیازمند `CONFIG_IP_ROUTE_MULTIPATH` — باید روی بیلد D5H بررسی شود، فرض نگیر.
- **nexthop objects و resilient groups را فرض نگیر.** گروه‌های resilient که فقط flowهای لینک مرده را جابه‌جا می‌کنند مال کرنل‌های جدیدترند (5.12+ گزارش شده) [ثانویه]. روی 4.19 با تغییر مجموعه nexthop، بخشی از flowهای سالم هم re-hash می‌شوند؛ دلیل دیگری برای مدل fwmark+جدول جدا که رفتارش دست خودمان است. [استنتاج]
- **conntrack و xtables موجودند** (پروژه قبلاً xtables کرنل 4.19 را مرج کرده)؛ connmark، MARK، ipset و `conntrack -D` ابزارهای اصلی لایه بومی‌اند. وجود `/proc/net/nf_conntrack` یا ابزار conntrack برای flush گزینشی باید روی دستگاه تأیید شود؛ mwan3 کلاسیک بدون آن flush را از دست می‌دهد. [ثانویه]

## ۴) ترکیب پیشنهادی HomeNet OS (Composition)

```
LAN ──► classifier (ruleهای کاربر: src/dst/port/proto/QoS/quota)
          │
          ├─► حالت بومی (پیش‌فرض، بدون VPS):
          │     connmark هش PCC-مانند / sticky اختیاری
          │     fwmark ─► جدول مسیریابی هر WAN ─► NAT همان WAN
          │     health daemon ─► عضویت policy (tier/metric/weight)
          │     failover ─► flush گزینشی conntrack همان WAN
          │
          └─► حالت Bonding (اختیاری، با Hub کاربر):
                TUN ─► تونل UDP چندمسیره userspace (glorytun-مانند)
                هر مسیر = یک WAN با bind به interface + اولویت/هزینه
                scheduler: aggregate / redundant / latency-cutoff
                Hub (VPS کاربر): بازترکیب، NAT خروجی، bypass ruleها
                سقوط Hub ─► برگشت خودکار به حالت بومی (نه قطعی کامل)
```

اصول ترکیب:
1. **یک health daemon مشترک** برای هر دو حالت: پروب فراتر از gateway (ICMP به ۳ هدف + در صورت امکان DNS/HTTP سبک)، reliability ‏k از n، hysteresis جدا برای down/up، و امتیاز کیفیت (loss/latency/jitter) نه فقط صفر/یک — چون bonding و smoothing به کیفیت نیاز دارند، نه فقط زنده/مرده. الگو: mwan3track + dpinger + Link Failure Detection پیپلینک (بازه قابل تنظیم 0.1 تا 5 ثانیه با هزینه پهنای باند).
2. **policy یک مدل داده واحد** داشته باشد: گروه‌ها با tier (pfSense) = member با metric/weight (mwan3) = bucket هش (PCC). کاربر سه پیش‌تنظیم ببیند: «فقط پشتیبان»، «تقسیم بار»، «تجمیع با سرور من». بقیه جزئیات زیر Advanced.
3. **هزینه/حجم شهروند درجه‌یک است:** هر WAN برچسب metered/quota دارد؛ لینک گران پیش‌فرض Backup است (مدل Speedify) و smoothing/redundant روی آن ممنوع مگر با اجازه صریح — تکثیر بسته یعنی 2 تا 3 برابر مصرف. [تأییدشده: اعداد Peplink]
4. **IPv6 را جدا و صادقانه:** load-balance IPv6 بدون NAT/NPT مسئله source-address دارد و mwan3 هم در آن ضعیف است [ثانویه]. فاز اول: IPv6 فقط failover با یک prefix فعال؛ bonding IPv6 فقط داخل تونل. ادعای balancing IPv6 نکن تا تست واقعی داشته باشیم.
5. **ورودی (inbound/port-forward) همیشه از WAN ورودی جواب می‌گیرد** (connmark ورودی)؛ در حالت bonding، ورودی از IP هاب است.

## ۵) بودجه منابع (Resource Budgets) — هدف، نه اندازه‌گیری

> هیچ‌کدام روی D5H اندازه‌گیری نشده‌اند؛ این‌ها سقف طراحی برای تست‌اند. [استنتاج/هدف]

| بخش | بودجه هدف | دلیل |
|---|---|---|
| Health daemon | ‏≤2MB RSS، پروب هر WAN هر 5s (قابل تنظیم تا 1s)، ترافیک پروب ‏≤1KB/s برای هر WAN در حالت عادی | الگوی mwan3/pfSense؛ حالت Extreme پیپلینک (0.1s) فقط اختیاری |
| لایه بومی (mark/route/NAT) | هزینه per-packet در حد یک MARK+lookup؛ بدون کپی userspace | همان مسیر فعلی xtables |
| conntrack | سقف جدول متناسب با RAM دستگاه؛ flush گزینشی با فیلتر WAN، نه flush کامل | flush کامل = قطع همه sessionها |
| تونل bonding (userspace) | یک پروسه، ‏≤16MB RSS هدف؛ سربار هدر تونل+رمز را در MTU/MSS clamp حساب کن (هدف سربار ‏≤5٪ روی بسته 1400B) | glorytun فقط libsodium می‌خواهد [تأییدشده]؛ ChaCha20-Poly1305 بدون AES-NI |
| Reorder buffer هاب/روتر | پیش‌فرض ‏≤150ms (الگوی jitter buffer پیپلینک)، سقف حافظه از روی نرخ×زمان حساب شود | buffer بزرگ = latency؛ کوچک = drop/reorder |
| Hub/VPS | پهنای باند هاب ≥ مجموع WANها در هر دو جهت؛ CPU رمزنگاری متناسب؛ این هزینه کاربر است و باید در UI گفته شود | فیزیک بازترکیب |

قانون: اگر bonding روی CPU دستگاه به سقف خورد، اول aggregate را به redundant برای ترافیک حساس محدود کن و بقیه را بومی بفرست؛ کل ترافیک را قربانی تونل نکن.

## ۶) مجوزها — چه چیزی را می‌شود آورد، چه چیزی را نه

| جزء | مجوز | حکم برای HomeNet |
|---|---|---|
| mwan3 | GPL-2.0 [تأییدشده] | مدل و رفتار را یاد بگیر؛ کدش را فقط اگر کل پروژه با GPL-2.0 سازگار است vendor کن. پیاده‌سازی تمیز خودمان با همان مدل، ریسک کمتری دارد |
| pfSense / dpinger | Apache-2.0 / BSD-2-Clause [تأییدشده] | ایده tier/sticky آزاد است؛ کد FreeBSD/pf به Linux نمی‌خورد. dpinger از نظر مجوز قابل بررسی برای ایده/کد است، ولی پروب خودمان ساده‌تر است |
| MikroTik PCC/ECMP | اختصاصی [تأییدشده] | فقط الگوی رفتاری؛ هیچ کدی نیست |
| Peplink SpeedFusion | اختصاصی/پتنت‌شده [تأییدشده] | فقط واژگان و UX؛ ادعای سازگاری یا کپی پروتکل ممنوع |
| Speedify | اختصاصی/اشتراکی [تأییدشده] | فقط الگوی مودها و اولویت هزینه |
| OpenMPTCProuter | GPL-3.0 [تأییدشده] | وابستگی نیاور؛ کرنل وصله‌خورده + GPL-3.0 + VPS اجباری با قید 4.19 ما نمی‌خواند |
| glorytun / MLVPN | BSD-2-Clause [تأییدشده glorytun؛ ثانویه MLVPN] | نامزد fork/ارزیابی برای تونل bonding؛ قبل از هر استفاده، تازگی نگهداری و امنیت کد audit شود (گزارش ثانویه از کندی نگهداری هر دو می‌گوید [ادعا/ثانویه]) |
| engarde | GPL-2.0 [ثانویه] | تکثیر بسته است نه تجمیع؛ فقط اگر مجوز پروژه اجازه دهد |

## ۷) تسک‌های کدنویسی (به ترتیب وابستگی)

1. **مدل داده policy:** ‏`WanLink{health, tier, weight, metered, quota}` و `PolicyGroup` و `Rule`؛ سه پیش‌تنظیم کاربر. تست واحد برای تبدیل tier/weight به bucket.
2. **Health daemon:** پروب ICMP چندهدفه با bind به هر WAN (SO_BINDTODEVICE یا source+جدول جدا)، reliability ‏k/n، hysteresis، امتیاز loss/latency، رویداد up/down/degraded. تست با netns و لینک مصنوعی خراب (gateway زنده، بالادست مرده).
3. **رندر بومی xtables:** connmark هش (both-addresses پیش‌فرض، both+ports اختیاری)، sticky per-src برای ruleهای حساس، mark ورودی برای پاسخ هم‌WAN، جدول مسیریابی هر WAN، `last_resort=unreachable` به‌جای نشت به جدول اصلی. تست: عدم نشت ترافیک به WAN اشتباه هنگام مرگ لینک.
4. **Failover و conntrack:** هنگام down شدن WAN فقط stateهای همان WAN حذف شوند؛ هنگام recovery سیاست keep/kill قابل تنظیم (پیش‌فرض keep). تست: session روی WAN سالم هنگام مرگ WAN دیگر نمی‌میرد؛ session روی WAN مرده سریع reset می‌شود نه با timeout.
5. **ECMP اختیاری داخلی:** اگر `CONFIG_IP_ROUTE_MULTIPATH` روی بیلد بود، `fib_multipath_hash_policy=1` فقط برای مسیرهای داخلی/خاص؛ محصول اصلی روی fwmark بماند. اول روی دستگاه verify شود.
6. **اسپایک bonding:** glorytun را در lab (دو netns + hub) بالا بیاور؛ اندازه‌گیری واقعی: throughput تجمیعی، سربار، CPU، رفتار هنگام مرگ لینک و latency ناهمگون. معیار ادامه/توقف قبل از اسپایک نوشته شود.
7. **Scheduler bonding خودمان روی تونل:** حالت‌های aggregate/redundant، latency-cutoff (حذف لینک خیلی کندتر)، اولویت هزینه و ممنوعیت تکثیر روی metered، reorder buffer محدود. الگو: Peplink + Speedify.
8. **Hub حداقلی کاربر:** اسکریپت نصب روی VPS معمولی (بدون کرنل خاص)، NAT خروجی، bypass rule، و برگشت خودکار روتر به حالت بومی هنگام مرگ هاب. بدون این برگشت، bonding عرضه نشود.
9. **UI صادقانه:** برای هر حالت بنویس چه چیزی تضمین می‌شود و چه چیزی نه (یک دانلود؟ session هنگام قطعی؟ هزینه VPS؟ مصرف دوبرابری smoothing؟). نمایش زنده: سلامت هر WAN، سهم ترافیک، دلیل آخرین failover.
10. **تست پذیرش روی سخت‌افزار واقعی** (بعد از رفع قیدهای فعلی پروژه): failover زیر بار، HTTPS/بانک با sticky، VoIP با redundant، دانلود تکی با و بدون هاب، لینک metered. تا آن روز همه اعداد این سند «هدف» می‌مانند.

## ۸) منابع

- mwan3: مدل چهار بلوکی و tracking — https://deepwiki.com/openwrt/packages/2.2.1-mwan3-(multi-wan-manager) ؛ رفتار per-connection و مثال reliability — https://tanmayp.com/blog/dual-wan-openwrt-mwan3/ ؛ کانفیگ‌های واقعی sticky/flush_conntrack — https://forum.openwrt.org/t/mwan3-not-reverting-back-to-main-wan/75099 و https://forum.openwrt.org/t/help-connect-multiple-wans-only-1-main-line/55266 ؛ مجوز GPL-2.0 — https://git.openwrt.org/?p=feed/packages.git;a=blob;f=net/mwan3/Makefile;h=8d55479eb3d46c4d04dde6d04a8400049de14d29
- Peplink SpeedFusion: manual رسمی (smoothing/FEC/تشخیص خرابی/پتنت) — https://manual.peplink.com/peplink-max-user-manual/12-speedfusion-vpn/ ؛ صفحه فناوری — https://www.peplink.com/technology/speedfusion-bonding-technology/
- MikroTik PCC/ECMP: https://mikrotikdojo.com/en/dojo/aggregate-internet-connections-mikrotik-pcc/ و https://www.netpilot.io/blog/mikrotik-load-balancing-pcc ؛ مجوز RouterOS — https://manual.mikrotik.com/docs/getting-started/routeros-licensing/mikrotik-hardware/
- OpenMPTCProuter: https://www.openmptcprouter.com و مجوز/تجاری — https://www.openmptcprouter.com/commercial
- pfSense: گروه‌ها/tier/sticky — https://docs.netgate.com/pfsense/en/latest/multiwan/load-balance-and-failover.html و https://docs.netgate.com/pfsense/en/latest/routing/gateway-groups.html ؛ مجوز — https://www.netgate.com/blog/pfsense-moves-to-apache-license و https://www.netgate.com/docs/pfsense/licensing/index.html
- Speedify: https://support.speedify.com/article/273-how-speedify-works
- کرنل: MPTCP از 5.6 — https://docs.kernel.org/networking/mptcp.html و https://www.mptcp.dev/setup.html ؛ هش multipath — https://docs.kernel.org/6.1/networking/ip-sysctl.html و https://vyos.dev/T1109
- glorytun: https://github.com/angt/glorytun (BSD-2-Clause، فقط libsodium، لینک بالای 500ms توصیه نمی‌شود)
