# سند پایه تحقیق و طراحی HomeNet OS

iturn319816image1turn319816image0turn319816image2turn319816image4

## جمع‌بندی اجرایی

نتیجه اصلی تحقیق این است که ایده **HomeNet OS شدنی است**، اما شکل درست آن «یک Firmware واحد برای D5H و X28» نیست. معماری واقع‌بینانه و قابل نگهداری، **یک codebase مشترک + رابط کاربری/API/config مشترک + دو یا چند build سخت‌افزاری مستقل** است. حتی X28 و X28 Pro با وجود نام بسیار نزدیک، در بخش Wi‑Fi تفاوت واقعی دارند؛ پروژه X28 OpenWrt برای نسخه Pro مجبور شده پروفایل مخصوص دو چیپ Wi‑Fi را تشخیص و تولید کند. بنابراین یکسان بودن SoC خانواده T750/MT6890 به‌هیچ‌وجه برای یک image مشترک کافی نیست. citeturn934711view0turn934711view1

از بین دو دستگاه، **ZLT X28 امروز پایه تحقیقاتی بسیار قوی‌تری دارد**. پروژه `mralinp/zlt-x28-openwrt` عملاً OpenWrt 23.05.5 userspace را روی kernel اختصاصی 4.19.205 سازنده اجرا کرده و روی دستگاه واقعی X28 و X28 Pro، 5G، Wi‑Fi، DHCP/DNS، NAT، IPv6، band/cell lock، WireGuard، PassWall2/TPROXY، SMS، A/B update و recovery را آزمایش کرده است. پروژه به‌طور روشن بین «tested» و «unproven» تفکیک می‌کند، که برای ما بسیار ارزشمند است. citeturn344693view0turn344693view1

برای **Greenpacket D5H-EA62** شواهد به این قوت نیست. SoC آن MediaTek T750/MT6890 است و خود دستگاه قابلیت‌هایی مانند APN، PLMN/Band/Cell Lock، SMS، NAT/Bridge، IPv4/IPv6، VLAN و مدیریت شبکه را در firmware کارخانه‌ای ارائه می‌دهد، اما هیچ پورت متن‌باز و عمومی OpenWrt که روی D5H آزمایش و مستند شده باشد پیدا نکردم. پروژه GreenPacket-Jailbreak صریحاً می‌گوید D5H فقط *از نظر تئوری* ممکن است با همان خانواده نرم‌افزاری سازگار باشد و دستگاه‌های تست‌شده‌اش H5-200Q1 و O5A هستند، نه D5H. citeturn675987search1turn347329view2

در عوض یک شاهد مهم داریم: WRTPro به‌صورت تجاری **D5H-EA62 را رسماً در فهرست دستگاه‌های پشتیبانی‌شده** قرار داده و برای آن APN، band/cell lock، SMS و USSD را اعلام کرده است. این ثابت نمی‌کند OpenWrt کامل روی D5H قابل نصب است، اما ثابت می‌کند حداقل در بعضی revision/firmwareهای D5H، یک لایه نرم‌افزاری ثالث می‌تواند به backend مودم دسترسی عملی پیدا کند. ActiveNet همچنین می‌گوید installer قبل از نصب firmware version را چک می‌کند و فقط نسخه‌های آزمایش‌شده را می‌پذیرد؛ همین نکته تأیید می‌کند که **revision و firmware vendor مهم‌اند**. citeturn350378view0

برای نسخه اول HomeNet OS، هدف صحیح **Multi-WAN محلی، load balancing در سطح flow/connection، policy routing و failover** است. `mwan3` برای چند WAN، connection tracking، failover و load balancing طراحی شده و PBR نیز می‌تواند بر اساس IP، MAC، port، protocol و domain مسیر را انتخاب کند. اما اینها **سرعت یک TCP/UDP flow را با دو اینترنت جمع نمی‌کنند**؛ مثلاً یک دانلود واحد معمولاً از یک WAN خارج می‌شود. True bonding/MPTCP موضوع جداگانه‌ای است و در این فاز باید صریحاً خارج از scope بماند. citeturn298330search0turn298330search1turn298330search7

**توصیه طراحی:** پروژه را روی X28 به‌عنوان reference implementation شروع کنیم، ولی architecture را از روز اول hardware-independent بنویسیم. برای D5H فقط بعد از read-only inventory و اثبات recovery، hardware adapter جدا بسازیم. تلاش برای فلش مستقیم image X28 روی D5H تصمیم فنی بدی است.

### زبان وضعیت شواهد

در ادامه از چهار وضعیت استفاده می‌کنم:

| وضعیت | معنی |
|---|---|
| **Proven / P** | روی سخت‌افزار واقعی و نسخه مشخص آزمایش شده |
| **Available / A** | در code/docs موجود است ولی همه سناریوها روی سخت‌افزار تأیید نشده |
| **Likely / L** | از نظر معماری و قطعات بسیار محتمل است، ولی port لازم دارد |
| **Unknown / U** | مدرک کافی نداریم؛ نیازمند reverse engineering |
| **Blocked / B** | kernel/driver فعلی مانع جدی ایجاد می‌کند |

## واقعیت سخت‌افزار و Firmware دو خانواده

### SoC مشترک به چه معناست؟

MediaTek T750 یک پلتفرم 5G CPE است که MT6890 را به‌عنوان SoC اصلی به همراه بخش‌های RF و modem تشکیل می‌دهد. داشتن همین SoC مشترک به ما کمک می‌کند بخشی از دانش، toolchain، boot behavior و modem integration را reuse کنیم؛ اما board support فقط SoC نیست. citeturn280925search13turn280925search25

برای boot کردن مطمئن هر دستگاه حداقل این بخش‌ها باید مستقلاً شناخته شوند:

| لایه | قابلیت اشتراک |
|---|---|
| UI، API، config schema | بسیار بالا |
| mwan3/PBR logic | بالا |
| Xray/Sing-box manager | بالا |
| DNS/QoS/monitoring logic | بالا |
| Modem abstract API | مشترک در interface، نه implementation |
| Kernel | احتمالاً device-specific |
| Device Tree | device/revision-specific |
| Wi‑Fi driver/calibration | device-specific |
| Ethernet switch/PHY map | device-specific |
| NAND/eMMC partition map | device-specific |
| Bootloader/A-B metadata | device-specific |
| recovery/flashing | device-specific |
| proprietary modem blobs | device/firmware-specific |

پروژه DWR-2000M A3 دقیقاً همین الگو را نشان می‌دهد: OpenWrt 24.10.8 userspace را روی **kernel vendor و modem/Wi‑Fi stack کارخانه** نگه داشته، زیرا آن بخش‌ها قابل بازسازی عمومی نیستند. حتی build محلی آن نیاز دارد مالک دستگاه فایل‌های proprietary را از dump خودش تأمین کند. citeturn347329view1

### X28 معمولی در چه وضعیتی است؟

پروژه X28 اکنون userspace استاندارد OpenWrt 23.05.5 را روی kernel 4.19.205 vendor اجرا می‌کند. 5G از طریق daemon و پروتکل MIPC vendor به netifd وصل شده، دو باند Wi‑Fi از driver اختصاصی `mt_wifi` استفاده می‌کنند و networking، DHCP، DNS، NAT و IPv6 توسط OpenWrt کنترل می‌شوند. citeturn344693view0

تست‌های پروژه روی یک X28 شامل backup کامل 51 partition، USB recovery، kernel inventory، boot slot، cellular، Wi‑Fi، A/B sysupgrade، WireGuard، TPROXY و PassWall2 بوده است. بنابراین این پروژه بهترین نقطه شروع فعلی برای HomeNet OS است. citeturn344693view1

### X28 Pro واقعاً چه تفاوتی دارد؟

نباید X28 Pro را صرفاً «همان X28 با اسم Pro» فرض کنیم. تست عملی پروژه نشان داده نسخه Pro از **دو Wi‑Fi chip/profile** استفاده می‌کند و تنظیمات مخصوص `l1profile` لازم دارد؛ بدون آن 5GHz timeout و crash دیده شده است. پروژه بعداً detection مخصوص دو چیپ را اضافه کرده است. citeturn934711view0turn934711view1

با این حال خود maintainer می‌گوید تفاوت‌های X28 و X28 Pro فقط در مواردی که واقعاً تست شده‌اند شناخته شده و نباید از آن فراتر تعمیم داد. بنابراین قبل از اینکه دستگاه دوستت را «X28 معمولی» یا «Pro» طبقه‌بندی کنیم، board/firmware inventory لازم است. citeturn344693view0

### D5H کجای کار است؟

Greenpacket D5H-EA62 هم بر پایه T750 گزارش شده و firmware کارخانه‌ای آن قابلیت‌های 5G، multiple APN، QoS، PLMN/Band/Cell Lock، PIN protection، SMS، NAT/Bridge، DHCP، DDNS، VPN passthrough، IPv4/IPv6 و VLAN را ارائه می‌دهد. این یعنی backend vendor احتمالاً API/daemon لازم برای بخش مهمی از قابلیت‌ها را دارد؛ مسئله این است که interface داخلی آن هنوز عمومی و مستند نیست. citeturn675987search1

پروژه GreenPacket-Jailbreak فقط می‌گوید دستگاه‌های Greenpacket توسعه‌یافته توسط OEM مشابه *ممکن است* codebase نزدیک داشته باشند؛ D5H آزمایش نشده است. بنابراین هر ادعای «D5H هم مثل X28 OpenWrt می‌گیرد» در وضعیت فعلی فرضیه است. citeturn347329view2

WRTPro از سمت دیگر یک مدرک عملی تجاری است: روی D5H، APN، band/cell lock، SMS و USSD را عرضه می‌کند. اما کد آن بسته است، روش integration منتشر نشده و خود فروشنده نیز سازگاری را firmware-version-specific می‌داند. پس WRTPro **اثبات امکان integration** است، نه اثبات امکان reuse مستقیم. citeturn350378view0

### Kernel 4.19 چه بلایی سر قابلیت‌ها می‌آورد؟

مشکل بزرگ X28 این است که kernel vendor فاقد `nf_tables` و namespaces است؛ در نتیجه firmware از fw3/iptables-legacy استفاده می‌کند، نه firewall4/nftables. official OpenWrt kernel modules نیز به‌دلیل ABI و `CONFIG_MODVERSIONS` قابل نصب مستقیم نیستند و پروژه مجبور شده feed مخصوص kernel خودش بسازد. citeturn344693view0

این محدودیت مطلق نیست. پروژه X28 توانسته WireGuard و ماژول‌های TPROXY/socket را برای همین kernel بسازد و PassWall2 را واقعاً اجرا کند، اما این کار نیازمند kernel-specific module engineering است. citeturn221519view3turn221519view4

پروژه DWR-2000M نشان می‌دهد همین strategy را می‌توان روی MT6890 دیگر با userspace 24.10 انجام داد: kernel، Wi‑Fi و modem vendor حفظ شوند و لایه بالاتر مدرن شود. citeturn347329view1

## کاتالوگ قابلیت‌های HomeNet OS

برای اینکه پروژه تبدیل به آش شله‌قلمکار نشود، قابلیت‌ها باید Must/Should/Could باشند.

### Must: هسته‌ای که بدون آن HomeNet OS معنی ندارد

| حوزه | Feature | طراحی پیشنهادی |
|---|---|---|
| Cellular | APN و Multi-APN | adapter به modem daemon |
| Cellular | auto/manual operator | adapter |
| Cellular | LTE/5G/SA/NSA mode | فقط اگر backend واقعی expose کند |
| Cellular | band lock | adapter |
| Cellular | cell lock | adapter |
| Cellular | RSRP/RSRQ/SINR/RSSI | read-only telemetry |
| Cellular | SIM state/PIN | در صورت vendor support |
| Cellular | roaming | default off |
| Cellular | SMS | unified API |
| Ethernet | dynamic port roles | netifd/UCI + board profile |
| Ethernet | DHCP/Static/PPPoE | OpenWrt |
| Ethernet | WAN VLAN/MTU/MAC clone | OpenWrt |
| Network | IPv4/IPv6 | OpenWrt |
| LAN | DHCP static lease | dnsmasq |
| LAN | device naming | persistent client DB |
| Wi‑Fi | 2.4/5GHz SSID | vendor driver adapter |
| Wi‑Fi | WPA2/WPA3 | driver capability detection |
| Wi‑Fi | guest SSID/isolation | bridge/firewall |
| Multi-WAN | 5G + Ethernet WANs | mwan3/core engine |
| Multi-WAN | weighted per-flow LB | mwan3 |
| Multi-WAN | failover/failback | health engine |
| Routing | device/IP/MAC/port/domain rules | PBR abstraction |
| VPN | Xray/VLESS | one selected proxy manager |
| VPN | WireGuard | native/kernel module |
| VPN | OpenVPN | package |
| DNS | local resolver/cache | dnsmasq-full |
| Firewall | zones/NAT/forward | fw3 or fw4 backend |
| Security | VPN kill switch | generated firewall policy |
| Security | IPv6 leak control | dual-stack policy |
| Monitoring | per-WAN/device traffic | nlbwmon/collectors |
| System | signed updates | mandatory |
| System | rollback/recovery | mandatory |
| UI | Persian/English | RTL/LTR |
| UI | responsive dashboard | shared frontend |

X28 already proves many of these primitives, including cellular data, operator selection, band/cell locking, IPv6, WireGuard، PassWall2، SMS و signed A/B upgrades. citeturn344693view0turn860630view1

### Should: قابلیت‌هایی که نسخه 1.x را واقعاً حرفه‌ای می‌کنند

Guest/IoT VLANs، static routes، split DNS، DoH/DoT، per-device DNS، ad blocking، QoS، speed limit، scheduling، failover hysteresis، latency/loss-aware health checks، subscription manager، node health tests، backup/export/import، notifications و audit log باید در این سطح باشند. OpenWrt PBR به‌طور رسمی policy بر اساس IP/MAC/port/protocol/domain را پشتیبانی می‌کند و SQM برای کنترل bufferbloat معمولاً CAKE یا fq_codel را به کار می‌گیرد. citeturn298330search7turn298330search3

### Could: قابلیت‌هایی که نباید نسخه اول را نابود کنند

Mesh، roaming controller، DAWN، advanced IDS/threat feeds، application identification، multi-router controller، smart radio optimization، smart cell scanning، remote fleet management و true bonding باید بعد از هسته پایدار اضافه شوند. DAWN خودش یک controller غیرمتمرکز برای steering کلاینت بین چند AP است و فقط در معماری چند AP ارزش واقعی دارد. citeturn860702search0

### سناریوهای Routing که HomeNet OS باید بتواند بیان کند

Rule engine باید intent-based باشد، نه اینکه کاربر مجبور شود raw iptables بنویسد.

| Priority | Match | Action |
|---|---|---|
| 10 | Gaming-PC + UDP/game ports | ADSL |
| 20 | Download-PC + large-download policy | Fiber |
| 30 | Smart-TV | Fiber direct |
| 40 | Work laptop | VPN group A via Fiber |
| 50 | Banking domains | Direct, preferred Fiber |
| 60 | IoT VLAN | 5G/Fiber, no LAN access |
| 70 | Guest SSID | Fiber, rate-limited |
| 80 | Fiber health fail | fail to 5G |
| 90 | VPN group down | block or direct according to kill-switch policy |
| default | all other flows | weighted Fiber/5G |

«large download» را نباید با حدس روی application name جادویی کنیم. Rule قابل اتکا باید بر اساس device، destination، port/protocol، domain/IP sets، DSCP یا user-defined category باشد. DPI/application classification اگر اضافه شود باید optional و best-effort باشد.

`mwan3` flowهای جدید را بین members توزیع می‌کند و connection tracking برای session consistency استفاده می‌شود. بنابراین یک connection موجود هنگام failover ممکن است از بین برود و دوباره ساخته شود؛ failover محلی معادل seamless session migration نیست. citeturn298330search0turn298330search1

## مقایسه اکوسیستم نرم‌افزار و انتخاب اجزای پروژه

### پایه سیستم‌عامل

| پروژه | مزیت | ضعف برای ما | تصمیم |
|---|---|---|---|
| OpenWrt | upstream، UCI/netifd/LuCI، ecosystem بزرگ | X28 mainline target ندارد | **پایه مفهومی اصلی** |
| ImmortalWrt | package/device بیشتر، optimizationهای غیر-upstream | drift از upstream | منبع package/idea |
| iStoreOS | UX خوب، app store، backup plugins | NAS-oriented، target ما نیست | منبع UX |
| X28 OpenWrt | سخت‌افزار ما را واقعاً پشتیبانی می‌کند | kernel 4.19/fw3 | **base عملی X28** |
| DWR-2000M MT6890 port | 24.10 روی T750 + vendor kernel | board متفاوت | reference معماری D5H |

ImmortalWrt رسماً خود را fork OpenWrt با package/device بیشتر و تغییرات performance/support معرفی می‌کند. iStoreOS نیز OpenWrt-based است و app store، plugin backup/restore و online updates دارد. citeturn388626search7turn388626search3

**پیشنهاد من این نیست که HomeNet OS را روی ImmortalWrt fork کنیم.** بهتر است upstream OpenWrt interfaceها را مبنا بگیریم ولی X28 branch در ابتدا userspace 23.05.5 proven فعلی را حفظ کند. D5H بعد از inventory ممکن است branch متفاوتی داشته باشد. نسخه جدیدتر بودن به‌تنهایی مزیت نیست وقتی kernel proprietary قفل اصلی است. citeturn344693view0turn347329view1

### Proxy/VPN manager

چهار گزینه اصلی را نباید هم‌زمان نصب کنیم.

| Manager | Core | قوت | نظر HomeNet OS |
|---|---|---|---|
| PassWall2 | Xray + Sing-box | پروتکل زیاد، subscription، TPROXY | **بهترین baseline X28** |
| HomeProxy | Sing-box | مدرن و ساده‌تر | candidate آینده |
| Nikki | Mihomo | rule/group ecosystem عالی | جایگزین، نه همزمان |
| Momo | Sing-box | transparent proxy سبک‌تر | جایگزین |

PassWall2 از Xray با HTTP/SOCKS/Shadowsocks/VMess/VLESS/Trojan/Hysteria2/WireGuard و Sing-box با مجموعه بزرگی از protocolها پشتیبانی می‌کند و subscription URL import دارد. citeturn566500search0turn566500search4

HomeProxy یک platform مبتنی بر sing-box برای ARM64/AMD64 است. Nikki برای transparent proxy با Mihomo و Momo برای transparent proxy با sing-box ساخته شده‌اند. citeturn566500search2turn566500search1turn566500search18

**نصب هم‌زمان PassWall2 + Nikki + Momo + HomeProxy ایده بدی است.** همه می‌خواهند routing tables، DNS و firewall interception را کنترل کنند. HomeNet OS باید یک **Proxy Provider API** تعریف کند و در هر build فقط یکی active باشد. برای نسخه اول X28، PassWall2 انتخاب منطقی است چون روی همین hardware/kernel آزمایش شده. citeturn221519view4

### DNS و filtering

`dnsmasq-full` باید resolver پایه بماند. AdGuard Home گزینه اختیاری برای کاربرانی است که filtering/UI پیشرفته می‌خواهند؛ OpenWrt package رسمی برای AdGuard Home دارد، ولی این سرویس Go-based است و نسبت به dnsmasq حافظه بیشتری می‌خواهد. citeturn598948search9turn598948search6

برای یک CPE با modem stack سنگین، **AdGuard Home نباید default باشد**. یک adblock سبک بر پایه dnsmasq/ipset/nftset مناسب‌تر است و AGH باید optional profile باشد.

### Monitoring

`nlbwmon` برای accounting per-host مبتنی بر conntrack طراحی شده و امکان commit interval و database generations دارد. این دقیقاً برای مصرف ماهانه هر دستگاه مناسب است، ولی polling و persist باید محافظه‌کارانه باشد تا flash wear و CPU overhead ایجاد نکند. citeturn598948search0turn598948search11

### UI؛ از چه چیزی الهام بگیریم؟

WRTPro نقاط قوت UX مهمی دارد: status یکپارچه، device rules، kill switch، cellular tools، line-health history، DNS، subscription import و auto-node selection. اما قابلیت‌ها در مدل‌ها متفاوت‌اند و حتی خود سایت مثلاً guest network را فقط برای Google WiFi ذکر می‌کند. citeturn350378view0

GL.iNet الگوی بسیار خوبی برای UX policy است: VPN dashboard، tunnel groups، priority، kill switch و rule-based routing را در UI ساده ارائه می‌کند. citeturn388626search0turn388626search10

iStoreOS نیز dashboard خود را با **Go backend + Vue 3 frontend** پیاده کرده و network setup، device management و app launcher را از LuCI کلاسیک جدا کرده است. citeturn388626search5

برای HomeNet OS پیشنهاد من یک frontend مستقل سبک است که از `ubus/rpcd/UCI` استفاده کند و LuCI به‌عنوان **Advanced/Recovery UI** باقی بماند. LuCI خودش modular و دارای client-side JavaScript APIs است، بنابراین لازم نیست آن را حذف کنیم. citeturn860702search4turn860702search14

## ماتریس پشتیبانی D5H، X28 و X28 Pro

این ماتریس مهم‌ترین خروجی تحقیق است. وضعیت D5H عمداً محافظه‌کارانه است.

| قابلیت | X28 | X28 Pro | D5H-EA62 | دلیل |
|---|---:|---:|---:|---|
| OpenWrt userspace | **P** | **P** | **U/L** | X28 هر دو روی hardware تست؛ D5H نه citeturn344693view0turn934711view0 |
| 5G data | **P** | **P** | **P vendor / U custom** | D5H stock دارد، custom unknown citeturn344693view0turn675987search1 |
| APN | **P** | **P** | **P vendor/WRTPro** | شواهد مستقیم citeturn344693view0turn350378view0 |
| operator selection | **P** | **P** | **L/U custom** | X28 tested؛ D5H vendor capability محتمل |
| LTE/5G mode | **P** | **P** | **L** | X28 adapter دارد citeturn860630view1 |
| band lock | **P** | **P** | **P vendor/WRTPro** | citeturn344693view0turn350378view0 |
| cell lock | **P** | **P** | **P vendor/WRTPro** | همان |
| signal telemetry | **P** | **P** | **P vendor / L API** | X28 LuCI، D5H stock dashboard citeturn344693view0turn675987search1 |
| SMS | **P** | **P** | **P WRTPro/vendor** | citeturn344693view0turn350378view0 |
| USSD | **U/partial** | **U/partial** | **P WRTPro claim** | WRTPro مستقیم اعلام می‌کند citeturn350378view0 |
| voice calls | **U** | **U** | **U** | X28 project صریحاً port نشده citeturn344693view0 |
| dual-band Wi‑Fi AP | **P** | **P** | **P vendor / L custom** | X28 tested؛ D5H stock Wi‑Fi 6 citeturn344693view0turn675987search1 |
| WPA3 | **A/P partial** | **A/P partial** | **L** | X28 later client tests WPA3؛ D5H driver unknown citeturn934711view2 |
| guest Wi‑Fi | **A/P basic** | **A/P basic** | **L** | X28 second SSID code موجود citeturn934711view1 |
| mesh | **U** | **U** | **P vendor / U custom** | D5H stock EasyMesh claim؛ custom driver uncertain citeturn675987search1 |
| Ethernet WAN | **L/A** | **L/A** | **P vendor / L custom** | X28 network stack قابل توسعه؛ D5H NAT/Bridge |
| Multi-WAN mwan3 | **A** | **A** | **L** | X28 package restore mwan3 proven, full scenario not proven citeturn344693view0 |
| weighted load balance | **A** | **A** | **L** | mwan3 userspace available |
| failover | **A** | **A** | **L** | same |
| domain/device PBR | **L/A** | **L/A** | **L** | fw3 compatibility requires integration |
| nftables/firewall4 | **B** | **B** | **U** | X28 kernel lacks nf_tables citeturn344693view0 |
| fw3/iptables | **P** | **P** | **U/L** | X28 proven |
| WireGuard | **P** | **P** | **U/L** | custom X28 module proven citeturn221519view3 |
| OpenVPN | **P** | **P** | **L** | X28 benchmarked |
| IPsec | **A** | **A** | **U/L** | X28 strongSwan userspace/module support exists |
| Xray/VLESS | **P** | **P** | **P WRTPro / U HomeNet** | X28 PassWall2 proven؛ D5H commercial proof only |
| TPROXY | **P custom kmod** | **P custom kmod** | **U** | X28 custom modules necessary citeturn221519view4 |
| TUN | **P** | **P** | **U/L** | X28 kernel built-in TUN support evidenced by VPN port |
| subscription manager | **A/P via PassWall2** | **A/P** | **L** | PassWall2 supports URL import citeturn566500search0 |
| kill switch | **P prototype** | **L/P** | **L** | X28 test exists but full reboot/tunnel-down matrix incomplete citeturn221519view4 |
| SQM/fq_codel | **L/A** | **L/A** | **U** | depends kernel modules |
| CAKE | **U/B likely** | **U/B likely** | **U** | must verify kernel config; do not assume |
| VLAN | **U/L** | **U/L** | **P vendor / U custom** | D5H stock claims VLAN |
| nlbwmon | **L** | **L** | **L if conntrack kmod exists** | userspace + conntrack dependency |
| signed update | **P** | **P** | **U** | X28 proven A/B signed update citeturn344693view0 |
| A/B rollback | **P** | **P** | **U** | D5H layout unknown |
| USB recovery | **P** | **P** | **U** | X28 recovery documented citeturn347329view3 |
| Persian/English UI | **L** | **L** | **L** | shared userspace feature |
| same binary image | **نه** | **نه** | **نه** | board/revision specific |

این جدول عملاً جواب سؤال اصلی پروژه است: **common software stack بله؛ common firmware image نه.**

## معماری نهایی پیشنهادی HomeNet OS

### ساختار نرم‌افزار

```text
                   HomeNet OS
 ┌───────────────────────────────────────────┐
 │ Web UI / Mobile UI                        │
 │ Persian + English / RTL + LTR             │
 ├───────────────────────────────────────────┤
 │ HomeNet API                               │
 │ Devices | WAN | Cellular | VPN | Rules    │
 ├───────────────────────────────────────────┤
 │ Common Configuration Schema               │
 │ UCI-backed + validation + migrations      │
 ├───────────────┬──────────────┬────────────┤
 │ Routing Core  │ Proxy Core   │ Monitoring │
 │ mwan3 / PBR   │ PassWall2    │ nlbwmon    │
 │ health engine │ adapter API  │ telemetry  │
 ├───────────────┴──────────────┴────────────┤
 │ OpenWrt common userspace                  │
 │ netifd | ubus | rpcd | dnsmasq | procd    │
 └──────────────────────┬────────────────────┘
                        │
              Hardware Abstraction Layer
          ┌─────────────┴──────────────┐
          │                            │
 ┌────────▼─────────┐          ┌───────▼─────────┐
 │ X28 / X28 Pro HAL│          │ D5H-EA62 HAL   │
 │ x28_mipc         │          │ gp_modem TBD    │
 │ mt_wifi adapter  │          │ WiFi adapter TBD│
 │ switch adapter   │          │ Ethernet TBD    │
 │ A/B updater      │          │ updater TBD     │
 └────────┬─────────┘          └────────┬─────────┘
          │                             │
     X28 image                    D5H image
```

این architecture عمداً modem backend را پشت abstraction قرار می‌دهد. X28 امروز `x28_mipc` دارد؛ D5H باید چیزی مثل `gp_modem` داشته باشد که API/daemon vendor را ترجمه کند. پروژه X28 خودش دقیقاً packages جدا برای modem، Wi‑Fi، LEDs، switch، telephony، boot و sysupgrade دارد، بنابراین الگوی بسیار خوبی برای HAL ماست. citeturn860630view0

### انتخاب Base

**X28/X28 Pro v0/v1:** OpenWrt 23.05.5 userspace + kernel vendor 4.19.205، چون همین ترکیب روی دستگاه واقعی proven است. تلاش برای جهش مستقیم به 25.12 قبل از تثبیت hardware integration ارزش ندارد. citeturn344693view0

**D5H prototype:** هنوز base انتخاب نمی‌کنیم. اول inventory تعیین می‌کند stock firmware از چه kernel، libc، layout و daemonهایی استفاده می‌کند. DWR-2000M ثابت کرده userspace 24.10.8 روی stock 4.19.205 MT6890 ممکن است، اما D5H باید جداگانه اثبات شود. citeturn347329view1

**Long-term:** اگر روزی kernel قابل بازسازی برای هر دو دستگاه داشته باشیم، می‌توانیم branchها را روی نسخه جدیدتر OpenWrt همگرا کنیم. تا آن زمان «latest» نباید هدف باشد؛ **compatibility و recoverability هدف است.**

### Build pipeline

Pipeline پیشنهادی:

```text
Git tag
  ↓
Common packages/tests
  ↓
Target X28                 Target D5H
  ↓                           ↓
vendor inputs             vendor inputs
  ↓                           ↓
ImageBuilder/Buildroot     ImageBuilder/Buildroot
  ↓                           ↓
device validation          device validation
  ↓                           ↓
unit/QEMU tests            unit/QEMU tests
  ↓                           ↓
signed artifact            signed artifact
  ↓                           ↓
manual hardware gate       manual hardware gate
```

OpenWrt ImageBuilder برای تولید imageهای custom بدون rebuild کامل طراحی شده و sysupgrade server خود OpenWrt نیز همین مدل را استفاده می‌کند. اما targetهای ما به vendor kernel/modules نیاز دارند، پس pipeline باید reproducible userspace را از vendor blobs جدا نگه دارد. citeturn860702search12turn860702search22

Image signing و package feed signing باید مثل پروژه X28 mandatory باشد؛ آن پروژه signed sysupgrade و signed package feed با kernel-compatible package rejection دارد. citeturn344693view0

### UI پیشنهادی

Dashboard اولیه باید فقط اطلاعات مهم را نشان دهد:

```text
HomeNet OS
────────────────────────────────────────
Internet
 Fiber      923 Mbps   7 ms     Healthy
 5G         287 Mbps   21 ms    Healthy
 ADSL        62 Mbps   14 ms    Standby

VPN
 Group A    VLESS/XHTTP   Healthy
 Group B    WireGuard     Offline

Devices
 18 online | 3 guest | 4 IoT

Routing
 Gaming PC       → ADSL
 Work Laptop     → VPN A / Fiber
 TV              → Fiber Direct
 Default         → Fiber + 5G weighted

Cellular
 5G NSA | n78 | PCI xxx
 RSRP -88 | SINR 19 | Temp 43°C
────────────────────────────────────────
```

صفحات تخصصی: Overview، Internet/WAN، Cellular، Wi‑Fi، Devices، Routing Rules، VPN/Proxy، DNS، Firewall، QoS، Monitoring، SMS، System/Updates.

UI نباید مستقیماً config file بنویسد؛ backend باید schema validation، transaction و rollback داشته باشد. این تفاوت میان «پنل خوشگل» و Firmware حرفه‌ای است.

### Performance و Thermal

مهم‌ترین benchmark واقعی موجود برای X28:

| تست | نتیجه | شرایط |
|---|---:|---|
| raw send | 856 Mbps | LAN benchmark |
| WireGuard 1 stream | 630 Mbps | kernel module custom |
| WireGuard 4 streams | 715 Mbps | ~55–58% total CPU |
| OpenVPN AES-GCM | حدود 100 Mbps | single-core-limited |
| PassWall2 Xray VLESS/XHTTP | 206 Mbps down / 40 up | LAN client + cellular/node path |
| Xray CPU estimate | ~0.45 core / 100 Mbps | local SOCKS test |

این اعداد از test log خود پروژه هستند و نباید به‌عنوان سرعت تضمینی اینترنت تفسیر شوند. citeturn221519view3turn221519view4

در تست PassWall2، SoC بعد از حدود 206 Mbps تقریباً 44.7°C بوده است. پروژه همچنین stock idle را حدود 65°C و native image را حدود 40°C گزارش کرده؛ maintainer احتمال می‌دهد حذف بسیاری از vendor services عامل کاهش دما باشد ولی آن را causal اثبات نکرده است. citeturn221519view1turn221519view2

برای HomeNet OS باید این سیاست‌ها default باشند:

| سیاست | دلیل |
|---|---|
| polling cellular هر 5–10 ثانیه، نه زیر 1 ثانیه | کاهش wakeup |
| live graph در UI فقط وقتی صفحه باز است | کاهش CPU |
| log در RAM و rate-limited | flash longevity |
| nlbwmon commit هر چند ساعت/روز | کاهش writes |
| historical DB محدود | جلوگیری از flash fill |
| AdGuard Home optional | RAM/CPU بیشتر |
| Netdata default خاموش | سنگین برای CPE |
| CAKE فقط در profile لازم | CPU-intensive |
| hardware offload فقط با compatibility test | ممکن است QoS/proxy را دور بزند |
| proxy health checks با interval محافظه‌کارانه | جلوگیری از constant traffic/CPU |
| thermal sampling 30–60s | کافی برای trend |
| watchdog روی service health، نه reboot تهاجمی | جلوگیری از reboot loop |

SQM documentation خود OpenWrt نیز می‌گوید CAKE از نظر latency قوی است ولی fq_codel در CPU-limited hardware می‌تواند throughput بیشتری بدهد. citeturn298330search3

## نقشه راه، معیار پذیرش و ریسک‌ها

### فازبندی

| فاز | خروجی | Gate پذیرش |
|---|---|---|
| Research | inventory schema و source map | هیچ write روی flash |
| Hardware inventory | شناسنامه X28 و D5H | تمام revisionها ثبت |
| Recovery | backup + restore path | restore واقعاً تست‌شده |
| X28 baseline | build reproducible موجود | cellular/Wi‑Fi/LAN stable |
| D5H feasibility | backend/partition/kernel analysis | تصمیم Go/No-Go |
| Common core | UCI schema + API + device model | بدون coupling سخت‌افزاری |
| Multi-WAN | 3 WAN policy engine | failure tests |
| Proxy/VPN | subscription + kill switch + rules | leak tests IPv4/IPv6 |
| UI | bilingual frontend | config rollback |
| Performance | benchmark/thermal profile | soak test |
| Release | signed image/update | rollback hardware-tested |

هیچ مرحله destructive نباید قبل از backup کامل و مسیر recovery واقعی انجام شود. پروژه X28 همین رویکرد را اتخاذ کرده و حتی قبل از نخستین write، USB read، partition backup، slot selection و restore guards را تست کرده است. citeturn344693view1turn347329view3

### Read-only inventory موردنیاز از هر دستگاه

این تنها فهرست اجرایی فعلی پروژه است و فعلاً هیچ‌کدام destructive نیستند:

- مدل کامل، HW revision، firmware build، carrier customization؛ kernel/version/config؛ CPU/RAM/flash؛ `/proc/mtd` یا partition table؛ mount layout؛ device tree؛ loaded modules؛ Wi‑Fi chip/driver/calibration locations؛ Ethernet switch/PHY/port mapping؛ modem daemons، sockets و APIs؛ cellular interfaces؛ thermal zones؛ bootloader/A-B metadata؛ recovery USB IDs؛ vendor service list؛ binaries/libraries dependency map؛ free RAM/flash after boot؛ network interfaces and bridges؛ firewall technology؛ available TUN/TPROXY/nft/iptables features؛ update package format؛ backup format؛ read-only modem API calls؛ current port roles و VLAN behavior.

برای D5H این inventory تعیین‌کننده است. تا قبل از آن صحبت از «پورت OpenWrt» بیشتر hypothesis است تا engineering.

### ریسک‌های غیرقابل مذاکره

**Firmware بی‌نقص وجود ندارد.** حتی پروژه X28 که بسیار دقیق کار شده، در مستندات خودش موارد unproven، memory drop در soak test، محدودیت kernel module ABI و recovery constraints را ثبت کرده است. citeturn344693view0turn344693view1

**Failover بدون وقفه تضمین‌شدنی نیست.** وقتی WAN عوض شود، source IP و NAT state ممکن است تغییر کند و connection موجود reset شود. Sticky routing و conntrack مشکل را کاهش می‌دهند، نه حذف.

**Load balancing مساوی bonding نیست.** 1Gbps fiber + 300Mbps 5G می‌تواند مجموع throughput چند flow را بالا ببرد، ولی یک single TCP flow معمولاً 1.3Gbps نمی‌شود. True bonding/MPTCP را فعلاً به آینده منتقل می‌کنیم. citeturn298330search0

**CGNAT توسط Firmware حل نمی‌شود.** Router می‌تواند NAT، UPnP و forwarding را مدیریت کند، ولی اگر اپراتور public inbound route ندهد، Firmware نمی‌تواند آن را اختراع کند.

**Band/cell lock باید fail-safe باشد.** WRTPro هم در طراحی خودش rollback خودکار از lock ناموفق را تبلیغ می‌کند؛ HomeNet OS نیز باید timeout و recovery داشته باشد. citeturn350378view0

**Mesh/roaming را نباید زود وعده بدهیم.** vendor Wi‑Fi drivers محدودیت دارند. DAWN و 802.11r/k/v فقط وقتی باید فعال شوند که driver واقعی device آن‌ها را اثبات کند. citeturn860702search0

**UPnP باید پیش‌فرض خاموش باشد** و کاربر صریحاً فعالش کند. Remote admin نیز باید LAN-only باشد مگر کاربر policy دیگری تعریف کند.

### تصمیم پایه پروژه

**HomeNet OS باید یک distribution چند-target باشد، نه یک firmware binary عمومی.**

```text
                HomeNet OS Repository
                         │
       ┌─────────────────┴─────────────────┐
       │                                   │
 Shared Core/UI/API                Device Integrations
       │                                   │
       │                         ┌─────────┴─────────┐
       │                         │                   │
       │                     X28/X28 Pro           D5H
       │                         │                   │
       └───────────────┬─────────┴─────────┬─────────┘
                       │                   │
                 X28 firmware         D5H firmware
```

برای X28 از پروژه موجود fork نمی‌کنیم که بعد صدها تغییر upstream را گم کنیم؛ بهتر است **upstream-friendly package layer** بسازیم و تا حد ممکن روی پروژه X28 contribution/rebase داشته باشیم. برای D5H یک target/adapter جدا لازم است.

### منابع پایه پروژه

| منبع | کاربرد |
|---|---|
| [ZLT X28 OpenWrt](https://github.com/mralinp/zlt-x28-openwrt) | مهم‌ترین reference عملی X28/X28 Pro citeturn280925search0 |
| [X28 Documentation](https://github.com/mralinp/zlt-x28-openwrt/tree/main/docs) | test/recovery/hardware/passwall/thermal citeturn860630view0 |
| [ZLT X28 recovery toolkit](https://github.com/safuapy/zlt-x28-unbrick) | NAND/recovery/mtkclient reference citeturn347329view3 |
| [OpenWrt MT6890 / DWR-2000M](https://github.com/Mr-JoE1/openwrt-mt6890) | معماری userspace جدید روی kernel vendor T750 citeturn347329view1 |
| [GreenPacket Jailbreak](https://github.com/Troll338cz/GreenPacket-Jailbreak) | تحقیق Greenpacket، با caveat جدی D5H untested citeturn347329view2 |
| [WRTPro](https://activenetco.ir/product/wrtpro-license/) | نمونه تجاری D5H، UX و modem integration citeturn350378view0 |
| [OpenWrt mwan3](https://openwrt.org/docs/guide-user/network/wan/multiwan/mwan3-nft) | Multi-WAN/failover/load balancing citeturn298330search0 |
| [OpenWrt PBR](https://git.openwrt.org/feed/packages/tree/net/pbr/README.md) | policy routing citeturn298330search7 |
| [PassWall2](https://github.com/Openwrt-Passwall/openwrt-passwall2) | Xray/Sing-box/subscription citeturn566500search4 |
| [HomeProxy](https://github.com/immortalwrt/homeproxy) | alternative Sing-box manager citeturn566500search2 |
| [Nikki](https://github.com/nikkinikki-org/OpenWrt-nikki) | Mihomo-based transparent proxy citeturn566500search1 |
| [Momo](https://github.com/nikkinikki-org/OpenWrt-momo) | Sing-box transparent proxy alternative citeturn566500search18 |
| [iStoreOS Quickstart](https://github.com/istoreos/quickstart) | reference UI architecture citeturn388626search5 |
| [OpenWrt LuCI](https://github.com/openwrt/luci) | native admin/API layer citeturn860702search4 |
| [nlbwmon](https://github.com/jow-/nlbwmon) | per-client traffic accounting citeturn598948search20 |
| [AdGuard Home](https://github.com/AdguardTeam/AdGuardHome) | optional advanced DNS filtering citeturn598948search6 |
| [DAWN](https://github.com/berlin-open-wireless-lab/DAWN) | future multi-AP Wi‑Fi steering citeturn860702search0 |

**نتیجه نهایی تحقیق در این مرحله:** X28/X28 Pro از نظر امکان‌پذیری از مرحله «ایده» عبور کرده‌اند و پایه واقعی برای HomeNet OS داریم. D5H از نظر سخت‌افزاری و شواهد تجاری امیدبخش است، ولی هنوز باید feasibility آن اثبات شود. بزرگ‌ترین اشتباه پروژه این خواهد بود که به خاطر SoC مشترک، D5H را با X28 یکسان فرض کنیم. بزرگ‌ترین فرصت پروژه هم این است که تقریباً تمام قابلیت‌هایی که می‌خواهی—Multi-WAN، rules، VPN، subscription، cellular control، SMS، DNS، QoS، monitoring و UI مشترک—می‌توانند در لایه common باشند؛ بخش دردناک و تخصصی فقط HAL/kernel/vendor integration هر دستگاه است.