# پژوهش عمیق محصولات Multi-WAN و Bonding

> تاریخ پژوهش: ۲۰۲۶-۱۲-۲۵ | فقط پژوهش؛ بدون نوشتن در GitHub و بدون کار با سخت‌افزار
> هدف: مبنای تصمیم برای HomeNet OS — تمایز failover / load-balance / true bonding، نیاز به نقطهٔ بازترکیب (recombination point)، health check، سیاست per-device، قیمت/لایسنس و سخت‌افزار
> برچسب‌ها: **[تأییدشده]** = مستند رسمی سازنده/پروژه یا متن بازشدهٔ مستقیم؛ **[ادعا]** = ادعای فروشنده، بازفروشنده یا مقالهٔ ثالث که در این پژوهش روی سخت‌افزار بازتولید نشده است. قیمت‌ها عکسِ لحظه‌ایِ دسامبر ۲۰۲۶ از منابع ثالث‌اند و باید پیش از خرید دوباره چک شوند.

---

## ۱. تعریف‌ها — سه کلمه‌ای که مدام قاطی می‌شوند

| روش | یک session چه می‌گیرد؟ | هنگام قطع یک لینک | نقطهٔ بازترکیب لازم است؟ |
|---|---|---|---|
| **Failover** | پهنای یک لینک؛ بقیه بیکار | سوییچ به پشتیبان؛ sessionهای فعال معمولاً قطع و دوباره برقرار می‌شوند، IP عمومی عوض می‌شود | نه |
| **Load balancing (per-connection/session)** | پهنای یک لینک برای هر session؛ sessionها پخش می‌شوند | sessionهای روی لینک مرده قطع می‌شوند؛ sessionهای جدید روی لینک سالم | نه |
| **True bonding (per-packet / per-subflow)** | مجموع پهنای لینک‌های فعال برای یک session واحد | ترافیک روی لینک‌های باقی‌مانده ادامه می‌یابد؛ session داخل تونل زنده می‌ماند | **بله، همیشه** — یک hub/server/peer در انتهای دیگر باید بسته‌ها را مرتب و بازترکیب کند |

**[تأییدشده]** MikroTik در مستند رسمی RouterOS همین تمایز را صریح می‌گوید: per-connection تنها روشی است که وقتی فقط یک سر را کنترل می‌کنید کار می‌کند، چون سر دیگر هر اتصال را از یک IP عمومی می‌بیند؛ per-packet «فقط وقتی هر دو سر لینک‌ها را کنترل می‌کنید» برای TCP و اتصال‌های رمزنگاری‌شده قابل اعتماد است. منبع: https://manual.mikrotik.com/docs/high-availability-solutions/load-balancing/

**[تأییدشده]** Peplink هم صریح است: «SpeedFusion needs both ends… The far end must be a SpeedFusion peer, so SpeedFusion does not accelerate a plain internet connection.» منبع: https://manual.peplink.com/incontrol2-user-guide/speedfusion-vpn/

نتیجهٔ معماری برای هر محصولی، از جمله HomeNet OS: **بدون سرِ دوم، bonding واقعی وجود ندارد**؛ هر ادعای «تجمیع سرعت یک دانلود» بدون hub/VPS/peer یا دروغ است یا per-connection load balancing با اسم بازاریابی.

---

## ۲. بررسی تک‌تک محصولات

### ۲.۱ Peplink — SpeedFusion

- **نوع:** true bonding + hot failover + WAN smoothing (تکثیر بسته) + FEC/Boost. **[تأییدشده]** مستند InControl 2: Bonding/Dynamic Weighted Bonding لینک‌ها را به یک لینک بزرگ‌تر تجمیع می‌کند؛ Smoothing همان بسته را روی چند لینک می‌فرستد با سربار تا ۱۰۰٪ (Normal)، ۲۰۰٪ (Medium)، ۳۰۰٪ (High) — یعنی روی لینک حجمی می‌تواند مصرف را ۲ تا ۴ برابر کند؛ Hot failover لینک standby را وارد می‌کند و «while the primary link is healthy» تجمیعی ندارد. https://manual.peplink.com/incontrol2-user-guide/speedfusion-vpn/
- **بازترکیب:** الزامی؛ یا روتر Peplink دوم، یا FusionHub (مجازی، self-hosted)، یا SpeedFusion Connect/Cloud (هاب میزبانی‌شدهٔ Peplink). **[تأییدشده]** همان منبع بالا.
- **بدون SpeedFusion:** روترهای Peplink load balancing و failover معمولی (outbound policy) هم دارند؛ آن بخش per-session است و session روی لینک مرده قطع می‌شود. **[ادعا/ثالث]** https://thetechfactory.shop/en-eu/pages/peplink-speedfusion-explained
- **Health check:** کیفیت تونل به‌صورت پیوسته سنجیده می‌شود (latency/drop rate هر WAN در هر دو سر، Link Failure Detection Time، Max Latency Diff برای کنارگذاشتن لینک با تأخیر خیلی متفاوت از bonding). **[تأییدشده]** https://manual.peplink.com/incontrol2-user-guide/speedfusion-vpn/ — جزئیات آستانه‌های WAN health check معمولی (ping/DNS/HTTP) در این پژوهش از مستند رسمی استخراج نشد؛ **[نامشخص]**.
- **Per-device policy:** Outbound Policy بر اساس source IP/MAC، مقصد، پروتکل و دستهٔ اپلیکیشن؛ می‌توان دستگاهی را به تونل SpeedFusion، یک WAN خاص، یا الگوریتم‌های priority/least-used/fastest-response فرستاد و sub-tunnel جدا (مثلاً smoothing فقط برای VoIP) ساخت. **[ادعا/فروم رسمی]** https://forum.peplink.com/t/excluding-some-traffic-from-speedfusion-cloud/32900 و https://forum.peplink.com/t/b-one-speedfusion-hot-failover-configuration-questions-lots-and-lots-of-questions/50111/2
- **قیمت/لایسنس [ادعا/ثالث، دسامبر ۲۰۲۶]:** سخت‌افزار اختصاصی Peplink (B One 5G حدود ۵۰۰–۶۹۹ دلار، Balance 20X حدود ۳۵۰ دلار، MAX Transit حدود ۸۰۰–۱۲۰۰ دلار)؛ PrimeCare/CarePlan برای فعال‌ماندن SpeedFusion روی مدل‌های ورودی لازم است (از حدود ۴۹ دلار/سال)؛ SpeedFusion Connect حجمی: 500GB/200Mbps ‏۲۰ دلار، 1TB ‏۴۰ دلار، 10TB ‏۲۹۹ دلار، Unlimited/400Mbps ‏۹۹ دلار/ماه یا حدود ۸۰۰–۸۵۰ دلار/سال؛ FusionHub Solo رایگان برای ۱ peer، Essential (۵ peer) ‏۴۹۹ دلار یک‌باره، Pro (۲۰ peer) ‏۱۹۹۹ دلار، تا ۴۰۰۰ peer ‏۱۴۹۹۹ دلار. منابع: https://www.waveform.com/guides/bonding-platform-review ، https://crosstalkmobile.com/blogs/news/speedfusion-hub-vs-speedfusion-connect ، https://buypeplink.com/product/fusionhub-license/ ، https://speedify.com/blog/enterprise-internet-bonding-software/speedify-self-hosted-server-vs-peplink-fusionhub-comparison/
- **سخت‌افزار:** فقط Peplink؛ SpeedFusion روی روتر شخص ثالث نصب نمی‌شود. **[ادعا/ثالث]** https://www.waveform.com/guides/bonding-platform-review
- **نکتهٔ صادقانه:** قوی‌ترین و بالغ‌ترین bonding تجاری این فهرست است، ولی قفل‌شدگی کامل به سخت‌افزار + اشتراک + (برای cloud) حجم دارد. اعداد «۹۲–۹۷٪ پهنای مجموع» در مقالات ثالث **[ادعا]** هستند و به اختلاف latency لینک‌ها حساس‌اند؛ خود Peplink هشدار می‌دهد لینک‌های با latency خیلی متفاوت خوب bond نمی‌شوند. **[تأییدشده]** https://manual.peplink.com/incontrol2-user-guide/speedfusion-vpn/

### ۲.۲ Speedify (Connectify)

- **نوع:** true bonding نرم‌افزاری (channel bonding)؛ حالت‌های Speed / Redundant (تکثیر) / Streaming. **[ادعا/ثالث]** https://www.waveform.com/guides/bonding-platform-review
- **بازترکیب:** الزامی؛ سرورهای Speedify (داخل اشتراک) یا Dedicated/Self-Hosted Server پولی. ترافیک روی سرور Speedify بازترکیب می‌شود و IP خروجی همان سرور است. **[ادعا/ثالث]** https://edefines.com/speedify-vpn-review/
- **Health check:** پایش پیوستهٔ هر کانال و جابه‌جایی «در میلی‌ثانیه» هنگام قطع. **[ادعا]** — عدد میلی‌ثانیه ادعای بازاریابی است، در این پژوهش اندازه‌گیری نشده. https://capyrate.com/tools/speedify
- **Per-device policy:** در اصل per-device app است (Windows/macOS/Linux/iOS/Android)؛ برای هر اتصال می‌توان Always/Backup/Never و سقف حجم گذاشت و ترافیک real-time (Zoom/Teams/OBS) اولویت می‌گیرد؛ Pair & Share اشتراک سلولار بین دو دستگاه. نسخهٔ Speedify for Routers روی OpenWrt/GL.iNet کل LAN را پوشش می‌دهد. **[ادعا/ثالث]** https://capyrate.com/tools/speedify ، https://www.waveform.com/guides/bonding-platform-review
- **قیمت [ادعا/ثالث]:** رایگان ۵GB/ماه؛ Individual ‏۱۴٫۹۹ دلار/ماه، ۸۹٫۹۹ دلار/سال، ۱۷۹٫۹۹ دلار/۳ سال (۵ دستگاه)؛ Families ‏۱۳۵ دلار/سال (۵ حساب)؛ Teams ‏۸۹٫۹۹ دلار/کاربر/سال؛ Router plans حجمی 100GB ‏۱۲۹ دلار/سال تا 3TB ‏۴۵۰ دلار/سال؛ Dedicated Server از ۷۵ دلار/ماه (پرداخت سالانه). منابع: https://capyrate.com/tools/speedify ، https://toolgpa.com/tools/speedify
- **سخت‌افزار:** لازم نیست (app)؛ برای router-wide سخت‌افزار OpenWrt پشتیبانی‌شده (Raspberry Pi 4/5، Banana Pi R3، x86_64/aarch64، GL.iNet). **[ادعا/ثالث]** https://www.waveform.com/guides/bonding-platform-review
- **نکته:** ساده‌ترین راه رسیدن به bonding واقعی برای کاربر نهایی، ولی همهٔ ترافیک از زیرساخت یک شرکت آمریکایی رد می‌شود (حریم خصوصی/تحریم/دسترسی از ایران باید جداگانه بررسی شود — در این پژوهش بررسی نشد) و سقف throughput واقعی در ریویوها بسیار متغیر گزارش شده (۳۰ تا ۳۰۰+ Mbps). **[ادعا]** https://www.waveform.com/guides/bonding-platform-review

### ۲.۳ OpenMPTCProuter (OMR)

- **نوع:** true bonding متن‌باز بر پایهٔ MPTCP؛ برای UDP که MPTCP حمل نمی‌کند، VPN دوم روی آن سوار می‌شود (از نسخهٔ ۰٫۶۴ پیش‌فرض MQVPN مبتنی بر QUIC؛ گزینه‌های Glorytun-UDP/MLVPN/OpenVPN). **[ادعا/رقیب]** https://speedify.com/blog/enterprise-internet-bonding-software/speedify-vs-openmptcprouter-starlink-bonding/ — این منبع صفحهٔ Speedify است و ذی‌نفع؛ اصلِ «MPTCP فقط TCP» از نظر فنی درست است.
- **بازترکیب:** الزامی؛ VPS خودتان (KVM؛ روی OpenVZ/LXC/Docker کرنل MPTCP لود نمی‌شود)، با کرنل پچ‌شدهٔ MPTCP، Shadowsocks، Glorytun و Shorewall؛ حداقل حدود ۱GB RAM؛ هر بایت از VPS رد می‌شود و IP عمومی نهایی IP همان VPS است (مزیت: عبور از CGNAT). **[تأییدشده/ویکی پروژه]** https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430
- **Health check:** وضعیت subflowهای MPTCP و schedulerها (در کرنل legacy ‏۵٫۴: fullmesh/redundant/BLEST/round-robin؛ در mainline فعلی عمدتاً fullmesh)؛ سقف latency مستندشده کمتر از ۵۰۰ms. **[ادعا/ثالث]** https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md
- **Per-device policy:** از طریق OpenWrt/LuCI و policy routing قابل انجام است، ولی تجربهٔ کاربری‌اش «مهندسی» است نه محصولی؛ bypass برای ترافیک خاص (مثلاً بانکی) باید دستی ساخته شود. **[استنتاج از معماری OpenWrt؛ در این پژوهش مستند رسمی per-device بررسی نشد]**
- **قیمت:** نرم‌افزار رایگان/متن‌باز؛ هزینه = VPS (حدود ۳–۶ پوند/ماه در مثال‌های ثالث) + نگهداری، امنیت و به‌روزرسانی VPS با خودتان؛ پشتیبانی تجاری برای فرد ندارد (wiki/GitHub/IRC). **[ادعا/ثالث]** https://rocketrouters.com/blog-openwrt-guide ، https://speedify.com/blog/enterprise-internet-bonding-software/speedify-vs-openmptcprouter-starlink-bonding/
- **سخت‌افزار:** روتر فلش‌شده با بیلد OpenWrt پروژه (Raspberry Pi 4/5، GL.iNet GL-MT2500/GL-X3000، x86 و…) تا ۸ اتصال. **[ادعا]** همان منابع بالا.
- **نکته:** نزدیک‌ترین رقیب مفهومی HomeNet OS و اثبات اینکه bonding متن‌باز ممکن است؛ ولی وابستگی‌اش به کرنل MPTCP دقیقاً همان چیزی است که روی کرنل ۴٫۱۹ هدف ما وجود ندارد (بخش ۴).

### ۲.۴ MikroTik — PCC / ECMP / NTH

- **نوع:** failover + load balancing per-connection؛ **bonding واقعی روی اینترنت عمومی ندارد**. **[تأییدشده]** جدول رسمی: PCC فقط per-connection، ECMP فقط per-connection، NTH هر دو (ولی per-packet روی اینترنت عمومی قابل اعتماد نیست)، Bonding (balance-rr و…) برای لینک بین دو دستگاه خودتان است. https://manual.mikrotik.com/docs/high-availability-solutions/load-balancing/
  - **PCC:** هش روی src/dst address/port؛ هر اتصال روی یک WAN قفل می‌شود؛ روش توصیه‌شده. **[تأییدشده]** همان منبع + https://siberkale.com/en/blog/mikrotik-load-balancing/
  - **ECMP:** چند route هم‌هزینه؛ توزیع per-connection بر اساس ترکیب src-dst؛ ریسک جابه‌جایی session و شکست سایت‌های حساس به IP. **[تأییدشده/ثالث]** همان منابع.
  - **NTH:** شمارندهٔ هر N بسته/اتصال؛ می‌تواند per-packet شود و همان ریسک‌ها را دارد. **[تأییدشده]** https://manual.mikrotik.com/docs/high-availability-solutions/load-balancing/
- **بازترکیب:** برای PCC/ECMP/NTH لازم نیست (و به همین دلیل تجمیع تک-session هم نیست)؛ برای bonding بین دو MikroTik هر دو سر باید دست شما باشد.
- **Health check:** `check-gateway=ping` روی route (فقط gateway محلی را می‌بیند)، recursive routing برای دیدن خرابی پشت gateway اپراتور، و Netwatch با اسکریپت. **[تأییدشده]** https://manual.mikrotik.com/docs/high-availability-solutions/load-balancing/ — دام کلاسیک: ping به 8.8.8.8 بدون pin کردن مسیر، از WAN اشتباه می‌رود و false positive می‌دهد. **[ادعا/ثالث]** https://www.techbreeze.in/mikrotik-dual-wan-routeros-7/
- **Per-device policy:** کامل ولی دستی: mangle + connection/routing mark + جدول‌های جدا؛ هر سیاستی (per-device/per-destination/per-port) ساختنی است، با هزینهٔ پیچیدگی و خطای پیکربندی بالا. **[تأییدشده از نظر مکانیزم]** https://manual.mikrotik.com/docs/high-availability-solutions/load-balancing/
- **قیمت/لایسنس [تأییدشده]:** لایسنس RouterOS روی سخت‌افزار MikroTik پیش‌نصب و دائمی است؛ سطح‌ها: L4 ‏۴۵ دلار، L5 ‏۹۵ دلار، L6 ‏۲۵۰ دلار (برای خرید جدا/CHR)؛ سطح عمدتاً سقف تونل/Hotspot را تعیین می‌کند نه multi-WAN را. https://manual.mikrotik.com/docs/7.24/getting-started/routeros-licensing/mikrotik-hardware/ — مثال سخت‌افزار: hAP ax³ با قیمت پیشنهادی سازنده در منابع مختلف ۱۳۹ تا ۱۹۹ دلار گزارش شده **[ادعا/ناسازگار]** https://mikrotik.com/product/hap_ax3 ، RB5009UG+S+IN حدود ۱۹۹–۲۱۹ دلار **[ادعا]** https://datacenterdisk.com/networking/mikrotik
- **نکته:** ارزان‌ترین «جعبهٔ ابزار کامل» برای failover/load-balance حرفه‌ای؛ ضعفش UX و نبود bonding و نبود مدیریت ابری یکپارچهٔ ساده است.

### ۲.۵ Ubiquiti UniFi — Dual/Multi-WAN

- **نوع:** failover-only یا load balancing وزنی per-session؛ **bonding ندارد**؛ یک دانلود با دو لینک سریع‌تر نمی‌شود. **[ادعا/ثالث هم‌سو]** https://kiroloss.com/blog/post/how-to-set-up-dual-wan-failover-and-load-balancing-on-a-unifi-gateway ، https://guides.merroway.tech/guides/unifi-dual-wan-failover-load-balancing-setup/ — در مستند رسمی بررسی‌شده هم فقط از «WAN failover and load balancing» حرف است، نه bonding. **[تأییدشده]** https://help.ui.com/hc/en-us/articles/44285138420631-UniFi-for-Enterprise-Reliability-Compliance-and-Support
- **بازترکیب:** لازم نیست.
- **Health check:** SLA monitor: probe پیوسته به سرورهای verification (ping/DNS) با آستانهٔ latency/loss؛ SLA سفارشی برای هر WAN؛ failback پیش‌فرض preemptive است (به محض سالم‌شدن WAN1 برمی‌گردد و یک اختلال دوم کوچک می‌سازد). **[ادعا/ثالث]** https://demarcnetworks.com/guides/gateway-wan-failover ، https://buymeacoffee.com/pnwcomputers/unifi-cloud-gateway-wan2-failover-setup — وجود «SLA-based WAN failover» و SLA سفارشی در مستند رسمی تأیید می‌شود. **[تأییدشده]** https://help.ui.com/hc/en-us/articles/44199240807703-Configuring-BGP-over-MPLS-and-Private-Connections
- **Per-device policy:** Policy-Based Routing / Traffic Routes: دستگاه، شبکه/VLAN یا مقصد را به WAN خاص pin می‌کند؛ برای 5G backup می‌توان شبکه‌های حیاتی را فعال و guest را غیرفعال کرد و سقف حجم گذاشت. **[تأییدشده برای بخش 5G]** https://help.ui.com/hc/en-us/articles/29887153953559-UniFi-5G-and-LTE-Backup-Best-Practices ، **[ادعا/ثالث برای جزئیات PBR]** https://bits-mart.com/blogs/ubiquiti/unifi-dual-wan-load-balancing-qos
- **قیمت/لایسنس:** بدون اشتراک اجباری برای multi-WAN؛ هزینه = gateway (Cloud Gateway Ultra/Max تا UDM Pro/SE و بالاتر)؛ تعداد WAN به مدل بستگی دارد (Express تک-WAN است؛ مدل‌های بالاتر تا ۴ WAN یا بیشتر با remap پورت). **[ادعا/ثالث]** https://bits-mart.com/blogs/ubiquiti/unifi-dual-wan-load-balancing-qos — قیمت دقیق مدل‌ها در این پژوهش از منبع رسمی استخراج نشد؛ **[نامشخص]**.
- **نکته:** بهترین UX در این فهرست برای failover/load-balance خانگی-SMB؛ سقفش نبود bonding و کنترل محدودتر از MikroTik/pfSense است. SD-WAN سایت‌به‌سایت UniFi (Site Magic) bonding اینترنتی نیست؛ تونل بین gatewayهاست. **[تأییدشده]** https://help.ui.com/hc/en-us/articles/16750417515159-UniFi-Gateway-Setting-Up-SD-WAN-with-UniFi-Site-Manager-and-Fabrics

### ۲.۶ Cradlepoint (Ericsson) — NetCloud / NCX SD-WAN

- **نوع:** پیش‌فرض intelligent failover + load balancing per-session؛ **Intelligent Bonding فقط با لایسنس NCX SD-WAN روی مدل‌های پشتیبانی‌شده** (بعضی مدل‌ها مثل IBR1700/R920/R980 پشتیبانی نمی‌کنند). **[ادعا/رقیب+ثالث]** https://speedify.com/blog/enterprise-internet-bonding-software/speedify-vs-cradlepoint-starlink-bonding/ ، https://thenetworkinstallers.com/blog/peplink-vs-cradlepoint/
- **بازترکیب:** برای bonding، سرِ دوم SD-WAN/NCX لازم است (معماری SD-WAN سازمانی)؛ جزئیات دقیق توپولوژی در این پژوهش از مستند رسمی Ericsson استخراج نشد؛ **[نامشخص]**.
- **Health check:** پایش لینک و steering بر اساس کیفیت در NetCloud؛ جزئیات آستانه‌ها **[نامشخص]** در این پژوهش.
- **Per-device policy:** سیاست‌های SD-WAN/SASE در NetCloud (application-aware routing)؛ قدرت اصلی‌اش مدیریت ناوگان (fleet)، zero-touch و انطباق سازمانی است. **[ادعا/ثالث]** https://thenetworkinstallers.com/blog/peplink-vs-cradlepoint/
- **قیمت/لایسنس [ادعا/ثالث]:** گران‌ترین مدل این فهرست؛ سخت‌افزار فقط با اشتراک NetCloud فروخته می‌شود (E400 با ۳ سال حدود ۲۹۴۹ دلار، R980 با ۱ سال حدود ۱۳۰۵ دلار، E300 حدود ۱۹۹۹ دلار با ۱ سال) و bonding لایسنس NCX جدا می‌خواهد؛ با انقضای NetCloud روتر با آخرین کانفیگ به کار ادامه می‌دهد ولی مدیریت/آپدیت/تغییر کانفیگ از دست می‌رود. https://speedify.com/blog/enterprise-internet-bonding-software/speedify-vs-cradlepoint-starlink-bonding/ ، https://thenetworkinstallers.com/blog/peplink-vs-cradlepoint/
- **نکته:** رقیب سازمانی/ناوگانی است، نه خانگی؛ درسش برای HomeNet OS «مدیریت ابری و سیاست متمرکز» است، نه قیمت و نه bonding.

### ۲.۷ TP-Link Omada — ER605 / ER707-M2 / ER7206 / ER8411

- **نوع:** Intelligent Load Balance (per-session، وزنی) + Link Backup (failover، با حالت Timing برای ساعات فعال پشتیبان)؛ **bonding ندارد**. **[ادعا/ثالث بر پایهٔ مشخصات سازنده]** https://www.netgenie.net/reviews/best-dual-wan-router.html
- **بازترکیب:** لازم نیست.
- **Health check:** Online Detection: Auto (DNS lookup) یا Manual (ping + DNS) با Echo Server قابل تنظیم و بازهٔ detection در کنترلر؛ نکتهٔ مستندشده: Link Backup بدون فعال‌بودن load balancing درست کار نمی‌کند. **[ادعا/ثالث]** https://www.netgenie.net/blogs/dual-wan-failover-setup.html
- **Per-device policy:** Policy Routing بر اساس source (IP/IP Group/VLAN)، مقصد و سرویس، با حالت Priority (در خرابی به WAN دیگر برو) یا Only (فقط همان WAN، وگرنه قطع)؛ دام مستندشده: اگر Link Backup فعال باشد، pin کردن دائمی یک کلاینت به WAN2 کار نمی‌کند و باید Link Backup خاموش شود. **[تأییدشده/فروم رسمی TP-Link]** https://community.tp-link.com/en/business/forum/topic/676776?replyId=1388004
- **قیمت/لایسنس:** بدون اشتراک برای multi-WAN؛ کنترلر Omada (سخت‌افزاری/نرم‌افزاری/ابری) برای مدیریت متمرکز جداست و بعضی قابلیت‌ها (SD-WAN) فقط در حالت کنترلر هستند. **[ادعا/ثالث]** https://shop.ntsdirect.com/product/ER8411-Z/TP-LINK-ER8411-Omada-VPN-Router.html — قیمت دقیق مدل‌ها در این پژوهش استخراج نشد؛ **[نامشخص]** (ردهٔ قیمتی ER605 خانگی/SMB ارزان است).
- **سخت‌افزار:** ER605 تا ۳ WAN گیگابیتی + USB موبایل؛ ER707-M2 تا ۶ WAN با ۲٫۵G؛ ER8411 تا ۱۰ WAN با 2×10G SFP+. **[ادعا/ثالث]** https://www.netgenie.net/reviews/best-dual-wan-router.html
- **نکته:** ارزان‌ترین مسیر «چند WAN + کنترلر»؛ ضعفش عمق سیاست و کیفیت health check نسبت به pfSense/MikroTik و نبود bonding است.

### ۲.۸ pfSense (Netgate) — Gateway Groups

- **نوع:** failover و load balancing per-connection با یک مکانیزم واحد: **Gateway Group**؛ tier متفاوت = failover، tier یکسان = load balancing (round-robin per-connection) و چون gateway خراب از pool حذف می‌شود، همان گروه failover هم می‌کند؛ تا ۵ tier. **bonding ندارد**؛ یک دانلود روی یک WAN می‌ماند. **[ادعا/ثالث هم‌سو با مستند Netgate]** https://pfsenselab.com/posts/pfsense-multi-wan-failover-load-balancing/ ، https://www.wundertech.net/how-to-set-up-dual-multi-wan-in-pfsense/
- **بازترکیب:** لازم نیست.
- **Health check:** بالغ‌ترین در این فهرست: Monitor IP جدا و یکتا برای هر gateway (باید آن‌طرف مودم باشد، وگرنه خرابی upstream دیده نمی‌شود)، آستانهٔ latency (پیش‌فرض ۲۰۰–۵۰۰ms) و packet loss (۱۰–۲۰٪)، probe هر ۵۰۰ms، trigger level قابل تنظیم (Member Down / Packet Loss / High Latency) و sticky connections برای چسبیدن sessionهای یک مبدأ به یک gateway. **[ادعا/ثالث برای اعداد]** https://pfsenselab.com/posts/pfsense-multi-wan-failover-load-balancing/ — اصلِ monitor IP و دام «ping کردن خود مودم» در مستند رسمی Netgate تأیید می‌شود. **[تأییدشده]** https://docs.netgate.com/pfsense/en/latest/multiwan/test.html — همچنین Netgate صریح می‌گوید توزیع پهنای باند الزاماً مساوی نیست چون round-robin بدون توجه به مصرف پهنای باند است. **[تأییدشده]** همان منبع.
- **Per-device policy:** Policy routing با firewall rule: هر rule (بر اساس source/destination/port) gateway group خودش را دارد؛ می‌توان برای یک دستگاه گروه failover، برای دیگری گروه balance و برای سومی WAN ثابت گذاشت. DNS باید برای هر WAN جدا طراحی شود وگرنه failover روی کاغذ می‌ماند. **[ادعا/ثالث]** https://www.wundertech.net/how-to-set-up-dual-multi-wan-in-pfsense/
- **قیمت/لایسنس [ادعا/ثالث]:** pfSense CE رایگان و متن‌باز (Apache-2.0) روی سخت‌افزار amd64 خودتان؛ Plus روی سخت‌افزار شخص ثالث از ۱۲۹ دلار/سال به‌ازای هر فایروال (TAC Lite) و روی applianceهای Netgate شامل است (1100 از ۲۸۹ دلار، 2100 از ۵۹۹ دلار، 4200 از ۸۲۹ دلار). https://pfsenserouter.com/posts/pfsense-ce-vs-pfsense-plus-differences/ — ادعای «ادغام CE و Plus در 26.10 به‌صورت رایگان» در منابع ثالث آمده و تا انتشار نهایی نباید مبنای تصمیم باشد. **[ادعا/نامشخص]**
- **سخت‌افزار:** هر x86_64 با چند NIC، یا appliance Netgate؛ ARM شخص ثالث پشتیبانی نمی‌شود. **[ادعا/ثالث]** https://www.macrostack.net/compare/opnsense-vs-pfsense
- **نکته:** بهترین الگوی طراحی health check + gateway group برای تقلید در HomeNet OS؛ ضعفش نبود bonding، نبود سلولار داخلی و UX قدیمی‌تر است.

---

## ۳. ماتریس ویژگی‌ها

| محصول | Failover | Load-balance | True bonding | بازترکیب لازم؟ | Health check | Per-device policy | لایسنس/اشتراک | سخت‌افزار |
|---|---|---|---|---|---|---|---|---|
| Peplink SpeedFusion | ✅ hot (داخل تونل) | ✅ per-session + داخل تونل | ✅ per-packet | ✅ روتر دوم/FusionHub/Connect | کیفیت تونل پیوسته، latency/drop هر WAN | ✅ Outbound Policy (IP/MAC/app) + sub-tunnel | CarePlan + حجم Connect یا لایسنس FusionHub | فقط Peplink |
| Speedify | ✅ داخل تونل | — (bonding جای آن) | ✅ channel bonding | ✅ سرور Speedify/self-hosted | پایش کانال **[ادعا]** | ✅ per-connection Always/Backup/Never + سقف حجم؛ app یا router | اشتراک کاربر یا حجمی روتر | لازم نیست / OpenWrt |
| OpenMPTCProuter | ✅ داخل MPTCP/VPN | — | ✅ MPTCP (+VPN برای UDP) | ✅ VPS خودتان (KVM) | subflow/scheduler، سقف ۵۰۰ms | ⚠️ دستی در OpenWrt | رایگان + هزینهٔ VPS | روتر فلش‌شده |
| MikroTik PCC/ECMP/NTH | ✅ check-gateway/recursive/Netwatch | ✅ PCC/ECMP/NTH per-connection | ❌ (فقط بین دو دستگاه خودتان) | ❌ | ping gateway + recursive + Netwatch اسکریپتی | ✅ کامل ولی دستی (mangle/mark) | روی سخت‌افزار شامل؛ L4/L5/L6 | MikroTik (یا CHR) |
| UniFi | ✅ SLA-based | ✅ وزنی per-session | ❌ | ❌ | SLA probe سفارشی، failback فوری | ✅ PBR + سقف حجم 5G | بدون اشتراک multi-WAN | gateway UniFi |
| Cradlepoint | ✅ intelligent | ✅ per-session | ⚠️ فقط NCX SD-WAN روی مدل‌های خاص | ✅ برای bonding (SD-WAN) | NetCloud **[جزئیات نامشخص]** | ✅ SD-WAN/SASE ابری | NetCloud اجباری + NCX جدا | فقط Cradlepoint |
| TP-Link Omada | ✅ Link Backup/Timing | ✅ وزنی per-session | ❌ | ❌ | Online Detection (DNS/ping)، Echo Server | ✅ Policy Routing Priority/Only | بدون اشتراک؛ کنترلر جدا | ER605 تا ER8411 |
| pfSense | ✅ Gateway Group tier | ✅ Gateway Group هم-tier | ❌ | ❌ | Monitor IP یکتا، آستانهٔ latency/loss، sticky | ✅ firewall rule → gateway group | CE رایگان؛ Plus از ۱۲۹$/سال | x86_64 / Netgate |

✅ = دارد، ⚠️ = مشروط/دستی، ❌ = ندارد. ردیف‌های قیمت و بعضی جزئیات health check بر پایهٔ منابع ثالث‌اند (بخش ۲).

---

## ۴. تمایز HomeNet OS — با قید کرنل ۴٫۱۹ و بدون MPTCP

### ۴.۱ قید فنی تعیین‌کننده

**[تأییدشده]** MPTCP در کرنل mainline لینوکس از نسخهٔ **۵٫۶** (مارس ۲۰۲۰) آمده و روی کرنل‌های قدیمی‌تر از ۵٫۶ اصلاً وجود ندارد (`EINVAL`). منابع: https://www.mptcp.dev/faq.html ، https://docs.kernel.org/networking/mptcp.html ، https://kernelnewbies.org/Linux_5.6

پس روی هدف فعلی HomeNet OS (کرنل ۴٫۱۹، مثلاً GreenPacket D5H-EA62):

1. **مسیر OpenMPTCProuter بسته است**: نه MPTCP mainline داریم، نه بک‌پورت واقع‌بینانهٔ استک MPTCP به ۴٫۱۹ (پروژهٔ out-of-tree قدیمی روی ۵٫۴ متوقف شده و نگهداری‌اش روی ۴٫۱۹ یعنی fork کرنل — خارج از توان و ریسک پروژهٔ lab-stage).
2. **Bonding واقعی فقط از راه تونل userspace ممکن است**: یک پروتکل تونل چندمسیرهٔ خودمان (مثل Glorytun/MLVPN/SpeedFusion در ایده) که بسته‌ها را روی چند WAN پخش و روی یک hub/VPS بازترکیب کند. این روی ۴٫۱۹ شدنی است چون به کرنل خاصی نیاز ندارد (TUN + UDP)، ولی هزینه‌اش CPU دستگاه ضعیف، MTU/overhead، مرتب‌سازی بسته‌ها و نگهداری hub است.
3. **بدون hub، سقف صادقانهٔ ما failover + load balancing per-connection است** — دقیقاً همان سقف MikroTik/UniFi/Omada/pfSense. ادعای «bonding» بدون hub نباید در داشبورد یا مستندات HomeNet OS بیاید.

### ۴.۲ جایی که می‌توانیم بهتر باشیم (تمایز واقعی، نه شعار)

| محور | وضعیت رقبا | فرصت HomeNet OS |
|---|---|---|
| سخت‌افزار | Peplink/Cradlepoint/UniFi/Omada قفل به برند؛ pfSense قفل به x86 | **hardware-independent روی CPE موجود** (D5H-EA62 و مشابه)؛ کاربر سخت‌افزار جدید نمی‌خرد |
| هزینهٔ جاری | اشتراک Peplink/Cradlepoint/Speedify؛ VPS در OMR | failover/load-balance **بدون اشتراک و بدون VPS**؛ bonding فقط وقتی کاربر hub خودش را می‌دهد (opt-in) |
| زبان/UX | همه انگلیسی‌محور | داشبورد **فارسی/انگلیسی** با توضیح صادقانهٔ «این دانلود با دو لینک سریع‌تر نمی‌شود، ولی قطع نمی‌شود» |
| سیاست per-device | MikroTik/pfSense قوی ولی پیچیده؛ UniFi/Omada ساده ولی محدود؛ Omada دام Link Backup دارد | سیاست per-device ساده و دیدنی: هر دستگاه ← WAN ترجیحی / گروه failover / گروه balance / فقط-این-WAN، با رفتار خرابی صریح (Priority در برابر Only، مثل Omada ولی بدون دام) |
| Health check | pfSense بهترین الگو؛ MikroTik دام ping از مسیر اشتباه؛ UniFi SLA خوب | الگوی pfSense: monitor یکتا و pin‌شده به هر WAN + آستانهٔ latency/loss + hysteresis ضد flapping؛ نمایش «چرا این WAN مرده اعلام شد» در داشبورد |
| سهمیه/QoS سلولار | Speedify/UniFi سقف حجم دارند؛ بقیه ضعیف | quota و «لینک حجمی فقط برای failover/دستگاه‌های حیاتی» به‌صورت first-class، چون سناریوی اصلی ما سلولار گران است |
| صداقت محصول | بازاریابی «bonding» برای load balancing رایج است | برچسب‌گذاری صریح هر حالت در UI و مستندات؛ تست پذیرش برای هر ادعا (بخش ۵) |

### ۴.۳ چیزی که نباید قول بدهیم

- تجمیع سرعت تک‌دانلود بدون hub.
- hot failover بدون قطع session در حالت بدون تونل (IP عمومی عوض می‌شود؛ تماس/استریم ممکن است قطع شود).
- bonding روی لینک‌های با اختلاف latency زیاد بدون افت (حتی Peplink هشدار می‌دهد).
- عدد throughput روی سخت‌افزار واقعی تا وقتی روی D5H-EA62 اندازه‌گیری نشده است.

---

## ۵. تسک‌های کدنویسی پیشنهادی با معیار پذیرش

> ترتیب، ترتیب وابستگی است. هر تسک باید با تست خودکار (QEMU/netns) و بدون نیاز به سخت‌افزار واقعی قابل اثبات باشد؛ اندازه‌گیری روی سخت‌افزار واقعی تسک جدا و بعد از گیت‌های recovery است.

### T1 — مدل دادهٔ WAN و گروه‌ها (الهام: pfSense Gateway Groups)
- تعریف `WanLink` (interface، gateway، monitor targets، وزن، حجمی/غیرحجمی، سقف حجم) و `WanGroup` با tier و trigger (down / loss / latency).
- **پذیرش:** کانفیگ نامعتبر (monitor تکراری بین دو WAN، tier خالی، وزن صفر در گروه balance) با خطای صریح رد می‌شود؛ تست واحد برای هر قاعده؛ round-trip ذخیره/بارگذاری کانفیگ بدون از دست رفتن فیلد.

### T2 — Health checker pin‌شده به هر WAN
- probe (ICMP + DNS + در صورت امکان HTTP) با source/interface binding اجباری به همان WAN؛ آستانهٔ latency/loss، پنجرهٔ میانگین، hysteresis و حداقل زمان ماندن در وضعیت (anti-flap)؛ رویداد ساخت‌یافته با دلیل («loss ۴۰٪ در ۱۰ ثانیه») برای داشبورد.
- **پذیرش:** در تست netns، وقتی upstream پشت مودم می‌میرد ولی gateway محلی زنده است، WAN مرده اعلام می‌شود؛ probe هرگز از WAN دیگر خارج نمی‌شود (با tcpdump/route assert)؛ flapping مصنوعی (قطع/وصل هر ۲ ثانیه) حداکثر یک سوییچ در بازهٔ تعریف‌شده می‌سازد.

### T3 — Failover با failback کنترل‌شده
- سوییچ default route و policy ruleها به گروه سالم؛ انتخاب failback فوری یا با تأخیر/دستی (درس UniFi: failback فوری اختلال دوم می‌سازد)؛ پاک‌سازی conntrack انتخابی برای sessionهای مرده، نه همه.
- **پذیرش:** در تست، پس از مرگ WAN1، اتصال جدید حداکثر ظرف آستانهٔ تعریف‌شده (مثلاً ≤۵ ثانیه پس از اعلام مرگ) از WAN2 می‌رود؛ DNS در هر دو حالت کار می‌کند (resolver per-WAN یا forward مشروط)؛ failback با تأخیر ۶۰ ثانیه‌ای هیچ سوییچی قبل از موعد نمی‌کند.

### T4 — Load balancing per-connection وزنی (الهام: PCC)
- توزیع اتصال جدید بر اساس هش پایدار (src/dst) با وزن هر WAN؛ چسبندگی session (sticky) با timeout؛ حذف خودکار WAN مرده از pool و بازگشت تدریجی.
- **پذیرش:** با ۱۰۰۰ اتصال مصنوعی و وزن ۳:۱، توزیع در بازهٔ ±۵٪ وزن هدف است؛ همهٔ بسته‌های یک اتصال از یک WAN می‌روند (assert روی مارک اتصال)؛ یک دانلود تکی هرگز ادعای تجمیع ندارد و UI همین را نشان می‌دهد.

### T5 — سیاست per-device
- قانون به‌ازای دستگاه (MAC/IP ثابت/VLAN): WAN ثابت با حالت Priority یا Only، گروه failover، گروه balance، یا «هرگز روی لینک حجمی»؛ ترتیب قوانین و نمایش «کدام قانون برنده شد و چرا» برای یک دستگاه.
- **پذیرش:** دستگاه Only روی WAN مرده هیچ ترافیکی از WAN دیگر نمی‌فرستد (تست منفی)؛ دستگاه Priority به پشتیبان می‌رود و برمی‌گردد؛ تعارض قانون‌ها با اولویت صریح حل و در UI دیده می‌شود؛ دام Omada (تعارض Link Backup با pin دائمی) با تست پوشش داده شده است.

### T6 — سهمیه و نگهبان لینک حجمی
- شمارش حجم per-WAN و per-device، هشدار در آستانه‌ها، و اقدام در سقف (فقط failover، throttle، یا قطع با اطلاع)؛ ریست دوره‌ای قابل تنظیم.
- **پذیرش:** شمارش با ترافیک مصنوعی معلوم حداکثر ۲٪ خطا دارد؛ در سقف، اقدام تعریف‌شده دقیقاً یک بار اجرا و در لاگ/داشبورد ثبت می‌شود؛ ریبوت شمارش دوره را از دست نمی‌دهد.

### T7 — داشبورد صادقانهٔ وضعیت
- برای هر WAN: وضعیت، دلیل آخرین تغییر، latency/loss، حجم مصرفی؛ برای هر حالت برچسب درست (Failover / Load Balance / Bonded-via-Hub) و هشدار «IP عمومی با failover عوض می‌شود».
- **پذیرش:** هر تغییر وضعیت در T2/T3 ظرف ۲ ثانیه در API داشبورد دیده می‌شود؛ هیچ متن UI کلمهٔ bonding را برای حالت بدون hub به کار نمی‌برد (تست رشته‌ای در CI).

### T8 — نمونهٔ اولیهٔ تونل چندمسیرهٔ userspace (فقط پس از T1–T7، opt-in)
- تونل UDP روی TUN با شمارهٔ توالی، پخش وزنی روی WANها، بازترکیب و مرتب‌سازی محدود روی hub مرجع (VPS/سرور کاربر)، حالت redundant اختیاری برای ترافیک حساس با سقف سربار صریح؛ بدون رمزنگاری دست‌ساز — از Noise/WireGuard به‌عنوان لایهٔ امن استفاده شود یا تونل داخل آن قرار گیرد.
- **پذیرش:** در lab با دو لینک مصنوعی ۵۰+۵۰ Mbps و اختلاف latency ≤۲۰ms، یک جریان TCP تکی از سقف یک لینک عبور می‌کند و به حداقل ۷۰٪ مجموع می‌رسد؛ با قطع یک لینک وسط انتقال، جریان قطع نمی‌شود و فقط کند می‌شود؛ با اختلاف latency ‏۱۵۰ms، سیستم به‌جای فروپاشی، لینک کند را از bonding کنار می‌گذارد و دلیلش را گزارش می‌کند؛ سربار حالت redundant از سقف تنظیم‌شده بیشتر نمی‌شود. **تا وقتی این اعداد روی سخت‌افزار هدف اندازه‌گیری نشده‌اند، هیچ عددی در مستندات عمومی نمی‌آید.**

### T9 — ماتریس تست خرابی (الهام: مستند تست Netgate)
- سناریوهای خودکار: کشیدن کابل، مرگ upstream با gateway زنده، loss بالا بدون قطع، latency بالا، DNS مرده روی یک WAN، هر دو WAN با gateway/subnet یکسان، بازگشت WAN.
- **پذیرش:** هر سناریو تست خودکار دارد و نتیجهٔ مورد انتظارش (سوییچ/عدم سوییچ و زمان آن) در خود تست نوشته شده؛ گزارش تست در CI منتشر می‌شود. منبع الگو: https://docs.netgate.com/pfsense/en/latest/multiwan/test.html

---

## ۶. جمع‌بندی برای تصمیم

1. **بازار دو دسته است:** bonding واقعی (Peplink، Speedify، OpenMPTCProuter، Cradlepoint+NCX) که همیشه سرِ دوم و معمولاً اشتراک/VPS می‌خواهد؛ و failover/load-balance (MikroTik، UniFi، Omada، pfSense) که بدون سرِ دوم کار می‌کند ولی تک-session را سریع‌تر نمی‌کند.
2. **HomeNet OS روی کرنل ۴٫۱۹** نمی‌تواند مسیر MPTCP برود؛ مسیر درست، اول یک failover/load-balance/policy درجه‌یک و صادقانه (T1–T7، T9) و بعد bonding اختیاری با hub کاربر از راه تونل userspace (T8) است.
3. **تمایز ما** سخت‌افزار موجود، بدون اشتراک، فارسی/انگلیسی، سیاست per-device ساده و سهمیهٔ سلولار است — نه ادعای bonding بدون hub.

## منابع

- Peplink: https://manual.peplink.com/incontrol2-user-guide/speedfusion-vpn/ ، https://forum.peplink.com/t/excluding-some-traffic-from-speedfusion-cloud/32900 ، https://forum.peplink.com/t/b-one-speedfusion-hot-failover-configuration-questions-lots-and-lots-of-questions/50111/2 ، https://www.waveform.com/guides/bonding-platform-review ، https://crosstalkmobile.com/blogs/news/speedfusion-hub-vs-speedfusion-connect ، https://buypeplink.com/product/fusionhub-license/ ، https://thetechfactory.shop/en-eu/pages/peplink-speedfusion-explained
- Speedify: https://capyrate.com/tools/speedify ، https://toolgpa.com/tools/speedify ، https://edefines.com/speedify-vpn-review/ ، https://www.waveform.com/guides/bonding-platform-review ، https://speedify.com/blog/enterprise-internet-bonding-software/speedify-self-hosted-server-vs-peplink-fusionhub-comparison/
- OpenMPTCProuter: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430 ، https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md ، https://rocketrouters.com/blog-openwrt-guide ، https://speedify.com/blog/enterprise-internet-bonding-software/speedify-vs-openmptcprouter-starlink-bonding/
- MikroTik: https://manual.mikrotik.com/docs/high-availability-solutions/load-balancing/ ، https://manual.mikrotik.com/docs/7.24/getting-started/routeros-licensing/mikrotik-hardware/ ، https://mikrotik.com/product/hap_ax3 ، https://siberkale.com/en/blog/mikrotik-load-balancing/ ، https://www.techbreeze.in/mikrotik-dual-wan-routeros-7/ ، https://datacenterdisk.com/networking/mikrotik
- UniFi: https://help.ui.com/hc/en-us/articles/44285138420631-UniFi-for-Enterprise-Reliability-Compliance-and-Support ، https://help.ui.com/hc/en-us/articles/29887153953559-UniFi-5G-and-LTE-Backup-Best-Practices ، https://help.ui.com/hc/en-us/articles/44199240807703-Configuring-BGP-over-MPLS-and-Private-Connections ، https://help.ui.com/hc/en-us/articles/16750417515159-UniFi-Gateway-Setting-Up-SD-WAN-with-UniFi-Site-Manager-and-Fabrics ، https://kiroloss.com/blog/post/how-to-set-up-dual-wan-failover-and-load-balancing-on-a-unifi-gateway ، https://guides.merroway.tech/guides/unifi-dual-wan-failover-load-balancing-setup/ ، https://demarcnetworks.com/guides/gateway-wan-failover ، https://bits-mart.com/blogs/ubiquiti/unifi-dual-wan-load-balancing-qos ، https://buymeacoffee.com/pnwcomputers/unifi-cloud-gateway-wan2-failover-setup
- Cradlepoint: https://speedify.com/blog/enterprise-internet-bonding-software/speedify-vs-cradlepoint-starlink-bonding/ ، https://thenetworkinstallers.com/blog/peplink-vs-cradlepoint/
- TP-Link Omada: https://www.netgenie.net/reviews/best-dual-wan-router.html ، https://www.netgenie.net/blogs/dual-wan-failover-setup.html ، https://community.tp-link.com/en/business/forum/topic/676776?replyId=1388004 ، https://shop.ntsdirect.com/product/ER8411-Z/TP-LINK-ER8411-Omada-VPN-Router.html
- pfSense: https://docs.netgate.com/pfsense/en/latest/multiwan/test.html ، https://pfsenselab.com/posts/pfsense-multi-wan-failover-load-balancing/ ، https://www.wundertech.net/how-to-set-up-dual-multi-wan-in-pfsense/ ، https://pfsenserouter.com/posts/pfsense-ce-vs-pfsense-plus-differences/ ، https://www.macrostack.net/compare/opnsense-vs-pfsense
- MPTCP/کرنل: https://www.mptcp.dev/faq.html ، https://docs.kernel.org/networking/mptcp.html ، https://kernelnewbies.org/Linux_5.6
