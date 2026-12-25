# حالت‌های خرابی واقعی سه‌خطه در ایران: IPv6 / CGNAT / MTU / DNS — برای HNET-03 و HNET-04

> **دامنه:** فقط GreenPacket D5H-EA62 و ZLT X28. بقیهٔ دستگاه‌ها/محصول‌ها فقط مرجع تحقیق‌اند، نه هدف.
> **سناریو:** سه خط هم‌زمان — 5G همراه اول (MCI) / ایرانسل + فیبر (FTTH) + DSL — روی یک گیت‌وی HomeNet OS با failover/load-balancing و VPN (WireGuard و هم‌خانواده).
> **وضعیت:** LAB_ONLY. هیچ اسکن شبکه، هیچ تست روی مودم واقعی و هیچ اندازه‌گیری میدانی روی خط ایران انجام نشده است. هر عدد مربوط به اپراتور ایران که منبع مستقیم ندارد `UNKNOWN` است و باید در آزمایشگاه/میدان اندازه‌گیری شود، نه حدس زده شود.
> **تاریخ دسترسی به همهٔ منابع:** 2026-12-26.
> **رابطه با اسناد قبلی (ضدتکرار):** `research6/DNS_DEEP_FA.md` انتخاب موتور DNS و Split DNS سه‌کلاسه را پوشش داده؛ `research5/IRAN_CELLULAR_FA.md` وضعیت IPv6/CGNAT اپراتورها را؛ `research2/MULTIWAN_DEEP_FA.md` policy routing و mwan3 را؛ `research6/TESTING_QA_FA.md` هرم تست کلی را. این سند آن‌ها را تکرار نمی‌کند؛ فقط **حالت‌های خرابی (failure modes) ترکیب سه‌خطه** و **جدول تست آزمایشگاهی قابل‌پیاده‌سازی مستقیم** را اضافه می‌کند.

## برچسب‌های شواهد

| برچسب | معنا |
|---|---|
| `CONFIRMED` | در متن استاندارد (RFC) یا منبع اولیه‌ای که در این تحقیق باز/دیده شد مستقیم آمده است |
| `STRONGLY_SUPPORTED` | چند منبع مستقل هم‌جهت، یا رفتار مستندشدهٔ پیاده‌سازی مرجع (OpenWrt/nftables/WireGuard) |
| `REPORTED` | گزارش میدانی/فروم/وبلاگ/رسانه؛ قابل‌اتکا برای طراحی دفاعی، نه برای ادعای قطعی |
| `INFERRED` | استنتاج مهندسی از ترکیب شواهد بالا؛ باید با تست آزمایشگاهی تأیید شود |
| `UNKNOWN` | برای D5H-EA62/X28 یا خط واقعی ایران داده نداریم؛ ممنوع است در UI/مستندات به‌صورت واقعیت نوشته شود |

قاعده: هر ادعای کلیدی این سند یک برچسب + URL دقیق دارد. URLها عیناً از نتایج جست‌وجوی 2026-12-26 کپی شده‌اند؛ محدودیت هر منبع در جدول بخش ۹ آمده است.

---

## ۰) نتیجهٔ اجرایی — هفت تصمیمی که این سند تحمیل می‌کند

1. **IPv6 سه‌خطه «load-balance» نمی‌شود؛ فقط failover با یک prefix فعال می‌شود.** در OpenWrt، multi-WAN IPv6 بدون NAT6/NPT و ULA مسئلهٔ حل‌شده‌ای نیست `REPORTED`؛ منبع: https://forum.openwrt.org/t/help-needed-load-balance-mwan3-ipv6-dual-gpon-pppoe-not-workign/230508 — پس پیش‌فرض HomeNet: IPv4 هر سه خط policy-routing می‌شود، IPv6 فقط از **یک** خطِ منتخب (ترجیحاً فیبر با PD) به LAN داده می‌شود و هنگام failover، prefix قبلی deprecated می‌شود (بخش ۲).
2. **خط موبایل را IPv6-only/بدون PD فرض کنید تا خلافش ثابت شود.** موبایل معمولاً یک `/64` برای خودِ نشست می‌دهد، نه prefix قابل‌تقسیم به LAN `INFERRED` (معماری 464XLAT/NAT64 موبایل: https://oneuptime.com/blog/post/2026-03-20-464xlat-ipv6-only-mobile-networks/view ). تبلیغ prefix موبایل به LAN بدون relay/NAT66 یعنی LAN آدرس سراسری دارد ولی مسیر برگشت ندارد.
3. **MTU تونل تابعِ خطِ حامل است، نه یک عدد ثابت.** WireGuard روی فیبر IPoE ‏(1500) ‏= 1420، روی PPPoE ‏(1492) ‏= 1412، روی 5G با مسیر نامعلوم = شروع از 1400 و پروب افزایشی `INFERRED` بر پایهٔ سربار 60/80 بایتی `CONFIRMED` (بخش ۴). عدد ثابت 1420 روی PPPoE با outer IPv6 دقیقاً 8 بایت سرریز می‌سازد.
4. **MSS clamping در هر دو جهت و هر دو خانواده، همیشه روشن** با `tcp option maxseg size set rt mtu` در زنجیرهٔ forward جدول `inet` ‏`STRONGLY_SUPPORTED`؛ منبع: http://wiki.nftables.org/wiki-nftables/index.php?title=Mangling_packet_headers&diff=972 — این تنها دفاع ارزان در برابر PMTUD blackhole برای TCP است؛ UDP/QUIC را نجات نمی‌دهد.
5. **ICMP هرگز کلی بسته نمی‌شود.** بستن ICMPv6 Packet Too Big و ICMPv4 Fragmentation Needed = ساخت blackhole با دست خودمان `CONFIRMED`؛ منبع: https://ietf.lantern.io/rfcs/rfc-8201
6. **Kill-switch یک ماشین حالت است، نه یک قانون فایروال.** حالت پیش‌فرض هنگام افت تونل برای کلاس «خارجی-VPN»: fail-closed (DNS آن کلاس SERVFAIL سریع می‌دهد، نه fallback به resolver اپراتور)؛ کلاس «ایران-مستقیم» ادامه می‌یابد. Fail-open فقط opt-in صریح کاربر با هشدار فارسی (بخش ۶).
7. **هر حالت خرابی این سند یک تست netns دارد** (بخش ۸، ‏FM-01 تا FM-24) با setup/stimulus/expected/pass criteria؛ Track A/C باید بتواند بدون تصمیم‌گیری اضافه از روی همان جدول تست بنویسد.

---

## ۱) نقشهٔ سه خط: هر خط چه چیزی می‌دهد و چه چیزی نمی‌دهد

| ویژگی | 5G ‏(MCI/Irancell) | فیبر FTTH | DSL ‏(VDSL/ADSL) |
|---|---|---|---|
| اتصال لایهٔ ۲ | نشست PDP/PDU روی مودم داخلی D5H/X28؛ رابط معمولاً `wwan`/QMI/MBIM ‏`INFERRED` | ONT؛ یا bridge + PPPoE روی روتر، یا router-mode ONT + DHCP ‏`INFERRED` | مودم/روتر جدا یا bridge + PPPoE ‏`INFERRED` |
| IPv4 | عمدتاً پشت CGNAT؛ IP عمومی معمولاً نیست `REPORTED` (جزئیات در `research5/IRAN_CELLULAR_FA.md`) | عمومی یا CGNAT بسته به ISP؛ `UNKNOWN` به‌صورت کلی | عمومی یا CGNAT بسته به ISP؛ `UNKNOWN` |
| IPv6 | برای بخشی از مشترک‌ها فعال، ناپایدار و سابقهٔ اختلال سراسری دارد `REPORTED` | وابسته به ISP؛ PD ‏(`/56` تا `/64`) یا فقط SLAAC یا هیچ‌کدام؛ `UNKNOWN` | وابسته به ISP؛ روی PPPoE با IPv6CP؛ `UNKNOWN` |
| MTU مؤثر | نامعلوم؛ هستهٔ موبایل (GTP) برای ما شفاف نیست؛ `UNKNOWN` | IPoE ‏= 1500؛ PPPoE ‏= 1492 ‏`CONFIRMED` | PPPoE ‏= 1492 ‏`CONFIRMED`؛ PPPoA ‏= 1500 ممکن |
| inbound / port-forward | روی CGNAT عملاً ناممکن `CONFIRMED` (بخش ۳) | فقط با IP عمومی و bridge | فقط با IP عمومی و bridge |
| خرابی تیپیک | افت سیگنال/CA، تعویض IP، CGNAT timeout، اختلال IPv6 | قطع فیبر، ONT router-mode = double NAT، PPPoE session drop | نویز خط، retrain، PPPoE drop، MTU |
| نقش پیشنهادی در HomeNet | پشتیبان/ظرفیت دوم؛ هرگز تنها مسیر inbound | خط اصلی؛ تنها نامزد PD و inbound | پشتیبان ارزان؛ مسیر ایران-مستقیم پایدار |

شواهد IPv6 ایران: APNIC Labs (نقل‌شده 2026-09-21) سهم IPv6-capable ایران را 17.4٪، ایرانسل 18.8٪، همراه اول 14.5٪ و مخابرات 0.3٪ گزارش کرده است `REPORTED` (منبع واسط، عدد روزانه تغییر می‌کند): https://www.mehranhost.cloud/en/ipv6 — و گزارش اختلال جدی IPv6 در ایران در مهٔ 2024 و بازشدن محدود آن روی MCI/Irancell در ژوئیهٔ 2026 منتشر شده است `REPORTED`: https://filter.watch/english/2024/06/23/network-and-policy-monitoring-may-2024-ipv6-disruption/ و https://www.threads.com/@psiphon_fa/post/DavGMOZAAgY

**پیامد طراحی `INFERRED`:** IPv6 در ایران یک قابلیت «فرصت‌طلبانه» است، نه زیربنا. هیچ مسیر حیاتی (مدیریت، DNS، health-check، به‌روزرسانی) نباید فقط-IPv6 باشد و خرابی IPv6 نباید IPv4 را بکشد؛ health-check هر خط باید per-family باشد (FM-03).

---

## ۲) IPv6 و Prefix Delegation: حالت‌های خرابی

### ۲٫۱) چهار شکل تحویل IPv6 و خرابی هرکدام

| شکل | کجا محتمل است | خرابی تیپیک | رفتار درست HomeNet |
|---|---|---|---|
| DHCPv6-PD ‏(`/56`، ‏`/60`، ‏`/64`) | فیبر/DSL برخی ISPها `UNKNOWN` برای ایران | prefix هنگام reconnect عوض می‌شود (renumbering)؛ LAN آدرس کهنه نگه می‌دارد | بخش ۲٫۳ |
| SLAAC فقط، یک `/64` بدون PD | فیبر router-mode، برخی DSL | نمی‌شود /64 را بین چند LAN تقسیم کرد؛ relay/NDP-proxy لازم است | odhcpd relay mode یا NAT66/ULA؛ هرگز جعل prefix |
| فقط آدرس روی WAN ‏(`/128` یا `/64` نقطه‌به‌نقطه)، بدون prefix برای LAN | موبایل، برخی PPPoE | LAN آدرس سراسری می‌گیرد ولی ingress filtering اپراتور بستهٔ برگشتی با مبدأ LAN را دور می‌اندازد | تبلیغ نکردن prefix سراسری به LAN از این خط |
| IPv6-only + NAT64/DNS64/464XLAT | موبایل برخی اپراتورهای جهان `CONFIRMED` به‌عنوان معماری؛ برای MCI/Irancell ‏`UNKNOWN` | برنامهٔ IPv4-literal بدون CLAT می‌میرد؛ DNS64 با DNSSEC کلاینت تعارض دارد | تشخیص PREF64/DNS64 و نمایش صادقانه در داشبورد؛ پیاده‌سازی CLAT فقط اگر شواهد میدانی آمد |

معماری 464XLAT (‏CLAT سمت دستگاه + PLAT/NAT64 سمت شبکه، RFC 6877) و کشف prefix ‏NAT64 از راه PREF64 در RA ‏(RFC 8781) یا `ipv4only.arpa` ‏(RFC 7050) مستند است `CONFIRMED`: https://directaccess.richardhicks.com/464xlat/ و https://oneuptime.com/blog/post/2026-03-20-464xlat-ipv6-only-mobile-networks/view — محدودیت: این‌ها معماری جهانی‌اند؛ اینکه MCI/Irancell امروز dual-stack می‌دهند یا IPv6-only+NAT64، در منابع بازشده ثابت نشد (`UNKNOWN`).

در OpenWrt، `odhcp6c` کلاینت DHCPv6 و `odhcpd` سرور RA/DHCPv6/PD و relay است و حالت relay برای uplink بدون PD طراحی شده است `STRONGLY_SUPPORTED`: https://github.com/openwrt/odhcpd و https://aiot.io.vn/en/serial/openwrt/ipv6-wan-prefix-ra-relay/ — محدودیت: رفتار دقیق روی کرنل فروشندهٔ 4.19 و بیلد HomeNet باید در QEMU/netns و بعد روی سخت‌افزار تأیید شود.

### ۲٫۲) چرا multi-WAN IPv6 با فرض‌های IPv4 می‌شکند

- **انتخاب آدرس مبدأ دستِ میزبان است، نه روتر.** اگر LAN هم‌زمان prefix فیبر و prefix موبایل بگیرد، میزبان (RFC 6724) خودش مبدأ را انتخاب می‌کند؛ روتر نمی‌تواند مثل NAT44 بسته را بی‌صدا از خط دیگر بفرستد، چون پاسخ به prefix خط اول برمی‌گردد و ingress filtering خط دوم بستهٔ با مبدأ «بیگانه» را دور می‌اندازد `INFERRED` از معماری؛ گزارش عملی همین بن‌بست در OpenWrt ‏`REPORTED`: https://forum.openwrt.org/t/6in4-and-isp-ipv6-with-mwan3-load-balancing-not-working/215142
- **راه‌حل‌های شناخته‌شده و هزینه‌شان:**
  1. **یک prefix فعال + failover با deprecation** (پیشنهاد پیش‌فرض HomeNet): ساده، آدرس سراسری واقعی، ولی هنگام تعویض خط نشست‌های IPv6 می‌میرند و باید دوباره ساخته شوند `INFERRED`.
  2. **ULA در LAN + NPTv6/NAT66 به‌ازای هر خط:** load-balancing ممکن می‌شود ولی آدرس سراسری میزبان، inbound تمیز و بخشی از مزیت IPv6 از دست می‌رود؛ در OpenWrt اسکریپت سفارشی می‌خواهد `REPORTED` (همان منبع بالا).
  3. **Source-based policy routing با چند prefix:** ممکن ولی شکننده؛ هر برنامه‌ای که آدرس را pin کند یا happy-eyeballs نداشته باشد می‌شکند `INFERRED`.
- **حکم برای HNET-03/04:** گزینهٔ ۱ پیش‌فرض؛ گزینهٔ ۲ فقط پروفایل «پیشرفته» با هشدار صریح؛ load-balancing IPv6 هرگز در UI وعده داده نشود تا تست FM-05/FM-06 پاس شود.

### ۲٫۳) Renumbering و prefix کهنه (stale prefix)

RFC 9096 ‏(BCP 234) دقیقاً همین خرابی را مستند می‌کند: روتر CE کرش/ری‌بوت می‌شود یا prefix عوض می‌شود و میزبان‌های LAN تا مدت نامقبول با اطلاعات کهنه کار می‌کنند `CONFIRMED`: https://www.rfc-editor.org/rfc/rfc9096.pdf — الزامات کلیدی برای HomeNet:

- IAID سمت WAN بین ری‌بوت‌ها پایدار باشد و هنگام restart بی‌دلیل DHCPv6-PD RELEASE فرستاده نشود (وگرنه خودمان flash-renumbering می‌سازیم) `CONFIRMED` (همان RFC، ‏WPD-9/WPD-10).
- lifetime تبلیغ‌شده به LAN هرگز از lifetime باقی‌ماندهٔ prefix گرفته‌شده از WAN بیشتر نباشد و lifetimeها سقف داشته باشند `CONFIRMED` (همان RFC، ‏L-15/L-16).
- هنگام تعویض خط فعال: برای prefix قبلی RA با preferred lifetime صفر (deprecate) فرستاده شود، نه سکوت؛ وگرنه میزبان‌ها تا انقضای valid lifetime مبدأ مرده انتخاب می‌کنند `INFERRED` از RFC 9096 §3.5.
- روی D5H/X28 که برق/ری‌بوت ناگهانی محتمل است، ذخیرهٔ پایدار IAID و آخرین prefix روی فلش لازم است؛ فرسایش فلش و رفتار واقعی odhcpd روی این سخت‌افزار `UNKNOWN`.

### ۲٫۴) خرابی‌های ریز IPv6 که در سه‌خطه بزرگ می‌شوند

| خرابی | علامت برای کاربر | علت | دفاع |
|---|---|---|---|
| AAAA برمی‌گردد ولی مسیر v6 مرده است | هر سایت چند ثانیه مکث، بعد باز می‌شود | DNS سالم، prefix/route مرده؛ happy-eyeballs دیر fallback می‌کند | health-check ‏v6 جدا؛ اگر v6 خط فعال مرد، deprecate و قطع تبلیغ AAAA-محور نیست — قطع خود prefix |
| RA از ONT/مودم دوم به LAN نشت می‌کند | آدرس v6 «غریبه» روی میزبان، مسیر پیش‌فرض اشتباه | ONT router-mode یا مودم DSL روی همان broadcast domain | RA-guard روی پورت‌های LAN/WAN داخلی؛ داشبورد: «روتر دوم دیده شد» |
| DHCPv6 ‏(UDP 546/547) در فایروال بسته است | PD هرگز نمی‌آید ولی SLAAC کار می‌کند | قانون فایروال پیش‌فرض ناقص | اجازهٔ صریح پاسخ DHCPv6 از 547 به 546 روی WAN ‏`STRONGLY_SUPPORTED`: https://aiot.io.vn/en/serial/openwrt/ipv6-wan-prefix-ra-relay/ |
| DNS از راه RDNSS/DHCPv6 اپراتور می‌آید | نشت DNS با وجود تنظیم درست DHCPv4 | میزبان resolver ‏v6 اپراتور را ترجیح می‌دهد | RA فقط DNS خود روتر را تبلیغ کند؛ بستن خروجی 53/853 از LAN (بخش ۶) |
| prefix ‏`/64` است ولی کاربر چند VLAN می‌خواهد | VLAN دوم v6 ندارد | /64 تقسیم‌پذیر به چند /64 نیست | UI صادقانه: یا relay، یا ULA+NAT66 برای VLANهای اضافه، یا درخواست PD بزرگ‌تر از ISP |
| تعویض IP موبایل وسط نشست | بانک/بازی قطع می‌شود | نشست سلولار ری‌ست، مبدأ عوض شد | sticky برای کلاس بانک/دولت روی یک خط؛ failover محافظه‌کارانه (ارجاع: `research5/IRAN_CELLULAR_FA.md`) |

---

## ۳) CGNAT و double NAT: چه چیزی واقعاً می‌شکند

- فضای آدرس اشتراکی CGNAT ‏`100.64.0.0/10` ‏(RFC 6598) برای لینک بین CGN اپراتور و روتر مشترک رزرو شده و روی اینترنت عمومی route نمی‌شود؛ اتصال ورودیِ آغازشده از اینترنت در CGN متوقف می‌شود چون نگاشتی به سمت مشترک وجود ندارد `CONFIRMED`: https://techexample.net/how-to-check-cgnat/ و https://leonidastek.com/blog/port-forwarding-not-working-cgnat-100-64
- تشخیص قابل‌اتکا: مقایسهٔ آدرس WAN روتر با آدرس عمومی دیده‌شده از بیرون؛ WAN در `100.64.0.0/10` و متفاوت از IP بیرونی = شاهد قوی CGNAT؛ WAN در RFC1918 فقط ثابت می‌کند یک NAT جلوتر هست (double NAT خانگی یا CGNAT) و به‌تنهایی CGNAT را ثابت نمی‌کند `STRONGLY_SUPPORTED` (همان دو منبع).
- **آنچه می‌شکند `CONFIRMED/STRONGLY_SUPPORTED`:** port-forward ورودی، DDNS معنادار روی آن خط، سرور خانگی/دوربین مستقیم، برخی P2P/بازی (NAT type سخت)، و IP ثابتِ «سفید» که اپراتور جدا می‌فروشد نشانهٔ همین محدودیت است (جزئیات ایران در سند دور ۵).
- **آنچه نمی‌شکند:** اتصال خروجی، VPN خروجی (با keepalive متناسب با timeout ‏NAT اپراتور؛ عدد دقیق برای MCI/Irancell ‏`UNKNOWN`)، و دسترسی از راه دور از راه تونل خروجی/relay.
- **Double NAT فیبر/DSL:** ONT یا مودم DSL در router-mode + HomeNet = دو NAT خانگی؛ قابل‌حل با bridge/passthrough اگر ISP اجازه دهد، وگرنه DMZ به سمت HomeNet نیم‌حل است `INFERRED`. در سه‌خطه، هر خط وضعیت NAT جدا دارد و داشبورد باید per-line نشان دهد: «عمومی / CGNAT / double NAT / نامشخص»؛ یک برچسب کلی برای کل دستگاه دروغ است.
- **تلهٔ failover:** اگر فیبر IP عمومی دارد و موبایل CGNAT است، failover به موبایل یعنی inbound بی‌صدا می‌میرد؛ UI باید هنگام failover این را اعلام کند، نه اینکه کاربر از قطعی دوربین بفهمد `INFERRED`.
- **تلهٔ quota ‏(HNET-03):** شمارش حجم باید per-WAN و قبل از NAT داخلی باشد؛ ترافیک تونل روی خط CGNAT هم حجم همان خط را مصرف می‌کند و نباید دوبار (تونل + زیرلایه) شمرده شود `INFERRED`.

---

## ۴) MTU: ‏1492 ‏PPPoE در برابر 1420/1400 تونل و 5G

### ۴٫۱) حساب پایه (همه `CONFIRMED`)

| لایه | سربار | نتیجه |
|---|---|---|
| اترنت استاندارد | — | MTU ‏= 1500 |
| PPPoE ‏(RFC 2516) | هدر PPPoE ‏6 + فیلد پروتکل PPP ‏2 = 8 | MTU ‏= 1492؛ MSS ‏IPv4 ‏= 1452، ‏MSS ‏IPv6 ‏= 1432 |
| RFC 4638 ‏(baby jumbo) | نیازمند فریم 1508 در کل مسیر دسترسی و echo تگ PPP-Max-Payload از سمت BRAS | MTU ‏1500 داخل PPPoE ممکن، ولی وابسته به ISP؛ بدون echo باید روی 1492 ماند |
| WireGuard روی IPv4 | ‏IP ‏20 + ‏UDP ‏8 + هدر WG ‏16 + تگ Poly1305 ‏16 = 60 | روی مسیر 1500 ‏→ تونل 1440 ممکن؛ wg-quick محافظه‌کارانه 80 کم می‌کند |
| WireGuard روی IPv6 | ‏IP ‏40 + ‏UDP ‏8 + ‏WG ‏32 = 80 | روی مسیر 1500 ‏→ تونل 1420؛ روی PPPoE ‏1492 ‏→ تونل 1412 |

منابع: PPPoE/RFC 4638 — https://2rfc.net/4638 و تحلیل آزمایشگاهی fallback به 1492 — https://www.bigiron.cc/guides/pppoe-mss-clamping-at-mtu-1492-on-a-home-router ؛ سربار WireGuard و رفتار wg-quick ‏(MTU مسیر منهای 80) — https://tunnelhq.com/blog/wireguard-mtu-problems/ و https://techdigest.site/guides/wireguard-mtu-wg-easy-wg-quick/ — محدودیت: دو منبع آخر وبلاگ/تحلیل‌اند، ولی حساب سربار از ساختار پروتکل می‌آید و بین چند منبع مستقل یکسان است (`STRONGLY_SUPPORTED` برای عدد 60/80).

نکتهٔ padding: WireGuard متن را تا مضرب 16 بایت pad می‌کند؛ اگر پیاده‌سازی padding را به MTU رابط سقف نزند، MTU مؤثر باید به مضرب 16 گردِ پایین شود `REPORTED`: https://wireguardlab.com/posts/wireguard-mtu-calculator/ — رفتار دقیق ماژول کرنل 4.19 فروشنده روی D5H/X28 ‏`UNKNOWN` و دلیل دیگری برای حاشیهٔ امن است.

### ۴٫۲) جدول تصمیم MTU برای HomeNet ‏(`INFERRED`، قابل‌تست با FM-09 تا FM-12)

| حامل تونل | MTU مسیر فرضی | MTU تونل پیشنهادی | MSS clamp ‏(v4/v6 داخل تونل) | توضیح |
|---|---|---|---|---|
| فیبر IPoE | 1500 | 1420 | 1380 / 1360 | پیش‌فرض wg-quick؛ امن برای outer هر دو خانواده |
| فیبر/DSL ‏PPPoE | 1492 | 1412 | 1372 / 1352 | 1420 با outer ‏IPv6 ‏8 بایت سرریز دارد؛ با outer فقط-IPv4 ‏1432 هم ممکن است ولی یکدستی مهم‌تر است |
| 5G ‏MCI/Irancell | `UNKNOWN` (1500 اسمی، مسیر هسته نامعلوم) | شروع 1400، پروب افزایشی تا سقف 1420 | 1360 / 1340 | 1400 حاشیه برای GTP/encap نامرئی و padding می‌دهد؛ هزینه‌اش چند درصد بازده است |
| تونل روی تونل / VPN داخل VPN | MTU تونل بیرونی | منهای 80 دیگر | متناسب | هر لایه سربار خودش را می‌خورد؛ UI باید هشدار دهد |
| مسیر با MTU نامعلوم و blackhole اثبات‌شده | — | 1280 ‏(کف IPv6) به‌عنوان حالت نجات | 1240 / 1220 | آخرین سنگر؛ کند ولی کار می‌کند؛ فقط با اعلام صریح در داشبورد |

قاعدهٔ failover: وقتی تونل از فیبر به 5G/DSL می‌افتد، MTU تونل باید **بدون قطع نشست** به مقدار خط جدید برسد یا از اول روی کمینهٔ هر سه خط (1400) قفل شود. انتخاب پیش‌فرض پیشنهادی: **قفل روی 1400 برای تونل سه‌خطه** و پروفایل «بهینه» برای تک‌خط فیبر 1420؛ چون تغییر MTU وسط کار، نشست‌های TCP موجود را با MSS قدیمی رها می‌کند و همان blackhole را موقتاً می‌سازد `INFERRED`.

### ۴٫۳) PMTUD blackhole: علامت، علت، دفاع

- سازوکار: فرستنده با DF (‏IPv4) یا بدون fragment روتر (‏IPv6) بستهٔ بزرگ می‌فرستد؛ روترِ گلوگاه باید ICMP Fragmentation Needed ‏(v4) یا Packet Too Big ‏(v6، نوع 2) برگرداند؛ اگر این پیام فیلتر/تولید نشود، فرستنده هرگز MTU مسیر را نمی‌فهمد و بسته‌های بزرگ بی‌صدا گم می‌شوند `CONFIRMED`: https://ietf.lantern.io/rfcs/rfc-8201 و https://runbook.academy/courses/vyos/lessons/vyos-li-03-pmtud/
- علامت کلاسیک: handshake و درخواست کوچک رد می‌شود، انتقال بزرگ (دانلود، آپلود عکس، TLS با گواهی بزرگ) هنگ می‌کند؛ «نصف وب کار می‌کند» `CONFIRMED` (همان منابع).
- کف IPv6: هر لینک باید 1280 بایت را حمل کند و PMTU زیر 1280 پایین نمی‌رود `CONFIRMED` (همان منابع)؛ پس MTU تونل 1280 حالت نجات معتبر است.
- دفاع لایه‌ای HomeNet:
  1. **MSS clamping هر دو جهت** با `rt mtu` در جدول `inet` تا هر دو خانواده پوشش داده شوند؛ فقط پایین آوردن MSS مجاز است و قانون باید SYN و SYN-ACK را بگیرد `STRONGLY_SUPPORTED`: http://wiki.nftables.org/wiki-nftables/index.php?title=Mangling_packet_headers&diff=972 و نمونهٔ اندازه‌گیری‌شده: https://guardx.to/learning/mss-clamping — تلهٔ معروف: کپی‌کردن عدد 1452 ‏(MSS ‏IPv4 ‏PPPoE) برای IPv6 غلط است؛ MSS ‏IPv6 روی همان خط 1432 است `CONFIRMED` از حساب بخش ۴٫۱.
  2. **اجازهٔ ICMP حیاتی:** ‏PTB و Fragmentation Needed و Destination Unreachable در فایروال ورودی/forward هرگز drop نشوند؛ rate-limit ملایم به‌جای drop ‏`INFERRED`.
  3. **MTU محافظه‌کارانهٔ تونل** (بخش ۴٫۲) چون MSS clamp فقط TCP را نجات می‌دهد؛ QUIC/UDP بازی و تماس تصویری به MTU درست و PLPMTUD ‏(RFC 8899، پروب بدون اتکا به ICMP) وابسته‌اند `STRONGLY_SUPPORTED`: https://runbook.academy/courses/vyos/lessons/vyos-li-03-pmtud/
  4. **تشخیص در داشبورد:** پروب دوره‌ای DF با اندازه‌های پلکانی روی هر خط (فقط به مقصدهای خودمان/پروب مجاز، نه اسکن) و نمایش «MTU مؤثر اندازه‌گیری‌شده» به‌جای عدد اسمی `INFERRED`؛ در LAB_ONLY این پروب فقط داخل netns شبیه‌سازی می‌شود.

---

## ۵) DNS: ‏plain / DoT / DoH و نردبان fallback

انتخاب موتور و Split سه‌کلاسه در `research6/DNS_DEEP_FA.md` آمده و اینجا تکرار نمی‌شود؛ این بخش فقط **رفتار هنگام خرابی** است.

### ۵٫۱) سه حمل‌ونقل استاندارد

| | plain DNS | DoT | DoH |
|---|---|---|---|
| استاندارد/پورت | RFC 1035، ‏UDP/TCP 53 | RFC 7858، ‏TCP 853 | RFC 8484، ‏TCP/UDP 443 |
| دیده‌شدن/مسدودی | متن آشکار؛ قابل‌جعل و قابل‌مسدودی پورتی | پورت اختصاصی؛ با یک قانون می‌میرد | شبیه HTTPS؛ مسدودی نیازمند بستن endpoint/IP/SNI است |
| خرابی تیپیک در ایران | پاسخ جعلی/صفحهٔ مسدودی، throttling پورت 53 ‏`REPORTED` | timeout بی‌صدا وقتی 853 بسته است | endpoint شناخته‌شده مسدود؛ SNI/IP جایگزین لازم |
| نقش در HomeNet | فقط کلاس ایران-مستقیم و bootstrap محدود | جایگزین وقتی مسیر تمیز است | پیش‌فرض کلاس خارجی، از داخل تونل |

استانداردها و پورت‌ها `CONFIRMED`: https://valladns.com/learn/dns-over-https-and-dns-over-tls-encrypted-dns-explained و https://archworks.co/docs/dns-encryption/ — محدودیت: منابع آموزشی‌اند، نه متن RFC؛ برای شمارهٔ RFC و پورت کافی‌اند، برای جزئیات پروتکل به متن RFC برگردید.

### ۵٫۲) نردبان fallback درست و غلط

**غلط (نشت کلاسیک):** ‏DoH داخل تونل timeout → خودکار plain به resolver اپراتور. کاربر فکر می‌کند VPN روشن است ولی پرس‌وجوها آشکار و از مسیر مستقیم رفته‌اند. هر fallback خودکار از رمزنگاری‌شده به plain، یا از داخل تونل به بیرون تونل، باید ممنوع پیش‌فرض باشد `INFERRED` از مدل تهدید؛ الگوی kill-switch روتری همین را با drop کردن LAN→WAN مستقیم پیاده می‌کند `REPORTED`: https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/

**درست (نردبان هم‌کلاس):**

1. کلاس خارجی-VPN: ‏DoH اصلی داخل تونل → DoH/DoT دوم داخل تونل → SERVFAIL سریع (نه timeout طولانی) + اعلام وضعیت در داشبورد. هرگز plain، هرگز بیرون تونل.
2. کلاس ایران-مستقیم: resolver داخلی روی خط مستقیم منتخب → resolver داخلی دوم روی خط مستقیم دیگر → SERVFAIL. این کلاس از افت تونل اثر نمی‌گیرد.
3. کلاس تحریمی-توسعه (Shecan/403 و مانند آن، طبق سند دور ۶): فقط با انتخاب صریح کاربر؛ fallback آن هم داخل همان سیاست می‌ماند و بی‌صدا به کلاس خارجی تبدیل نمی‌شود.
4. **Bootstrap:** حل نام endpoint تونل/DoH نباید به DNS plain اپراتور وابسته باشد؛ endpoint با IP literal یا bootstrap محدود و مشخص (فقط همان یک نام، فقط هنگام برقراری) تعریف شود `INFERRED`؛ وگرنه اولین پرس‌وجو یا نشت است یا بن‌بست مرغ‌وتخم‌مرغ (FM-19).
5. **کش و گذار حالت:** هنگام تغییر وضعیت تونل/خط، پاسخ‌های کش‌شدهٔ کلاس خارجی باید invalidate شوند یا TTL سقف کوتاه داشته باشند؛ وگرنه بعد از failover، IPهای حل‌شده از مسیر قبلی به مسیر جدید می‌روند و یا می‌شکنند یا نشت می‌سازند `INFERRED` (قانون تک‌کش در سند دور ۶).

### ۵٫۳) راه‌های فرار DNS از LAN (همه باید در تست دیده شوند)

| راه فرار | بستن |
|---|---|
| کلاینت DNS دستی 8.8.8.8 ‏(UDP/TCP 53) | redirect یا drop خروجی 53 از LAN به‌جز resolver روتر |
| DoT دستی ‏(853) | drop خروجی 853 از LAN |
| DoH مرورگر/برنامه روی 443 | بستن کامل ممکن نیست؛ فهرست endpointهای شناخته‌شده + اعلام صادقانهٔ محدودیت در UI؛ هرگز ادعای «بدون نشت مطلق» |
| resolver ‏IPv6 از RDNSS/DHCPv6 اپراتور یا روتر دوم | RA فقط DNS روتر؛ RA-guard؛ بستن 53/853 روی v6 هم (جدول `inet`) |
| DNS روی IPv6 وقتی تونل فقط IPv4 است | یا `::/0` هم داخل تونل، یا drop ‏forward ‏IPv6 در حالت VPN؛ تونل فقط-IPv4 با LAN دوپشته = نشت v6 ‏`REPORTED`: https://cryptovpn.cc/answers/network/kill-switch |

---

## ۶) Kill-switch و رفتار هنگام افت تونل: ماشین حالت

### ۶٫۱) حالت‌ها و گذارها (`INFERRED` طراحی؛ تست‌ها FM-15 تا FM-20)

| حالت | شرط ورود | ترافیک کلاس خارجی | DNS کلاس خارجی | کلاس ایران-مستقیم | نمایش داشبورد |
|---|---|---|---|---|---|
| `TUNNEL_UP` | handshake تازه + پروب داده از داخل تونل موفق | فقط از تونل | DoH/DoT داخل تونل | مستقیم | سبز: «VPN وصل» |
| `TUNNEL_DEGRADED` | handshake هست، پروب داده ناموفق/پرتلفات | فقط از تونل (بدون نشت)؛ تلاش reconnect | داخل تونل؛ SERVFAIL سریع پس از مهلت کوتاه | مستقیم | زرد: «VPN ناپایدار — ترافیک خارجی متوقف» |
| `TUNNEL_DOWN_FAILCLOSED` | تونل پایین و سیاست پیش‌فرض | drop در forward ‏(LAN→WAN مستقیم ممنوع برای این کلاس) | SERVFAIL فوری؛ بدون fallback بیرونی | مستقیم، بدون تغییر | قرمز: «VPN قطع — اینترنت خارجی بسته است تا نشت ندهد» + دکمهٔ اقدام |
| `TUNNEL_DOWN_FAILOPEN` | فقط opt-in صریح کاربر | مستقیم از WAN منتخب | DoH مستقیم (نه plain) اگر ممکن است | مستقیم | نارنجی دائمی: «بدون VPN در حال عبورید» |
| `BOOTSTRAP` | بوت/برقراری اولیه | فقط ترافیک کنترلی لازم: endpoint تونل، NTP، و در صورت نیاز یک resolve محدود | فقط نام endpoint | مستقیم | خاکستری: «در حال اتصال» |

قواعد گذار:

- **تشخیص «بالا بودن» تونل با handshake تنها کافی نیست؛** پروب دادهٔ داخل تونل (مثلاً DNS ‏DoH یا TCP به مقصد کنترلی خودمان) لازم است، وگرنه تونلِ زامبی (handshake تازه، داده مرده به‌علت MTU/NAT) کاربر را در blackhole نگه می‌دارد `INFERRED`.
- **قانون فایروال باید مستقل از وضعیت رابط تونل وجود داشته باشد** (drop ‏LAN→WAN برای کلاس خارجی همیشه هست؛ اجازه فقط LAN→تونل است) تا لحظهٔ افت رابط، پنجرهٔ نشت باز نشود. الگوی روتری: اجازهٔ LAN→wg و wg→WAN و drop ‏LAN→WAN، با ماندگاری در برابر reload فایروال `REPORTED`: https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/ — محدودیت: وبلاگ است؛ اصل «fail-closed با قانون دائمی» را بگیرید، نه جزئیات دستورهایش را.
- **AllowedIPs کامل:** برای تونل تمام‌ترافیک، `0.0.0.0/0` و `::/0` هر دو لازم‌اند؛ نبودن `::/0` یعنی IPv6 مستقیم نشت می‌کند `REPORTED`: https://cryptovpn.cc/answers/network/kill-switch و https://basforge.dev/en/wireguard-routing-mtu-dns/
- **استثنای باریک و قابل‌ممیزی:** فقط endpoint تونل (IP:port مشخص)، NTP و ترافیک مدیریت محلی از kill-switch معاف‌اند؛ استثنای «DNS برای همه» یا «پورت 443 برای همه» یعنی kill-switch وجود ندارد `INFERRED`.
- **ضد نوسان:** ورود به FAILCLOSED فوری، خروج از آن فقط پس از N پروب موفق پیاپی؛ وگرنه تونل لرزان هر چند ثانیه پنجرهٔ نشت/قطع می‌سازد `INFERRED`.
- **ثبت رویداد:** هر گذار حالت با علت (handshake age، نتیجهٔ پروب، خط حامل) لاگ شود تا پشتیبانی از روی حدس کار نکند.

### ۶٫۲) تعامل kill-switch با failover سه‌خطه

- افت **خط حامل** تونل (مثلاً فیبر) با افت **خود تونل** فرق دارد: اول تونل روی خط بعدی (5G/DSL) دوباره برقرار شود (با MTU همان خط، بخش ۴٫۲) و در تمام این مدت حالت FAILCLOSED بماند؛ failover خط نباید به‌خودی‌خود fail-open بسازد `INFERRED`.
- کلاس ایران-مستقیم روی خط جایگزین ادامه می‌یابد؛ پس «اینترنت قطع است» برای کاربر یعنی فقط کلاس خارجی، و پیام داشبورد باید همین تفکیک را بگوید.
- اگر هر سه خط پایین‌اند، DNS داخلی (نام‌های LAN) باید همچنان جواب دهد؛ SERVFAIL برای خارجی و پاسخ محلی برای داخلی، نه سکوت کامل resolver ‏`INFERRED`.

---

## ۷) ماتریس حالت‌های خرابی سه‌خطه (خلاصهٔ قابل‌ارجاع برای HNET-03/04)

| # | خرابی | خط(ها) | علامت | شدت | دفاع/تصمیم | تست |
|---|---|---|---|---|---|---|
| F1 | prefix ‏IPv6 عوض شد، LAN کهنه ماند | فیبر/DSL | v6 نیمه‌کار، مکث هر اتصال | بالا | RFC 9096: IAID پایدار، سقف lifetime، deprecate | FM-04 |
| F2 | دو prefix هم‌زمان از دو خط | فیبر+موبایل | پاسخ از خط اشتباه، ingress drop | بالا | یک prefix فعال | FM-05 |
| F3 | موبایل /64 بدون PD به LAN تبلیغ شد | 5G | آدرس سراسری بدون مسیر برگشت | بالا | تبلیغ نکردن؛ relay/NAT66 یا هیچ | FM-06 |
| F4 | AAAA سالم، مسیر v6 مرده | هر سه | مکث چندثانیه‌ای هر سایت | متوسط | health-check ‏per-family + deprecate | FM-03 |
| F5 | CGNAT روی خط failover | 5G/DSL | inbound بی‌صدا مرد | متوسط | اعلام per-line در UI | FM-07 |
| F6 | double NAT ‏ONT | فیبر | port-forward کار نمی‌کند، NAT type سخت | متوسط | تشخیص و راهنمای bridge/DMZ | FM-08 |
| F7 | MTU تونل 1420 روی PPPoE با outer ‏v6 | DSL/فیبر PPPoE | هنگ انتقال بزرگ | بالا | MTU تابع حامل: 1412 | FM-10 |
| F8 | PMTUD blackhole ‏(ICMP بسته) | هر سه | نصف وب کار می‌کند | بالا | MSS clamp + اجازهٔ ICMP حیاتی | FM-11 |
| F9 | QUIC/UDP بزرگ روی مسیر تنگ | 5G | تماس/بازی خراب، وب سالم | متوسط | MTU ‏1400 موبایل + PLPMTUD | FM-12 |
| F10 | تونل افتاد، DNS به اپراتور fallback کرد | هر سه | نشت بی‌صدا | بحرانی | fail-closed، SERVFAIL سریع | FM-15 |
| F11 | تونل فقط v4، ‏LAN دوپشته | هر سه | نشت IPv6 مستقیم | بحرانی | `::/0` در تونل یا drop ‏v6 | FM-16 |
| F12 | کلاینت DNS/DoT دستی | LAN | دور زدن سیاست | بالا | بستن 53/853 خروجی LAN | FM-17 |
| F13 | RDNSS اپراتور/روتر دوم | فیبر/DSL | resolver غریبه روی میزبان | بالا | RA فقط DNS روتر + RA-guard | FM-18 |
| F14 | bootstrap وابسته به DNS plain | هر سه | تونل هرگز بالا نمی‌آید یا نشت اول | بالا | endpoint با IP/bootstrap محدود | FM-19 |
| F15 | کش DNS کهنه بعد از گذار حالت | هر سه | IP مسیر قبلی روی مسیر جدید | متوسط | invalidate کش کلاس خارجی | FM-20 |
| F16 | handshake تازه، دادهٔ تونل مرده (زامبی) | 5G | «VPN وصل» ولی هیچ‌چیز باز نمی‌شود | بالا | پروب داده، نه فقط handshake | FM-21 |
| F17 | نوسان تونل/خط (flapping) | هر سه | قطع‌ووصل دوره‌ای، پنجرهٔ نشت | بالا | hysteresis گذار حالت | FM-22 |
| F18 | هر سه خط پایین | هر سه | DNS محلی هم مرده | متوسط | پاسخ محلی ادامه یابد | FM-23 |
| F19 | تعویض IP موبایل وسط نشست بانکی | 5G | خروج از بانک | متوسط | sticky کلاس بانک/دولت | FM-24 |
| F20 | شمارش دوبار حجم تونل+زیرلایه | هر سه | quota زود تمام می‌شود | متوسط | شمارش per-WAN پیش از NAT | FM-24 |

---

## ۸) جدول تست آزمایشگاهی QEMU/netns — قابل‌ساخت مستقیم توسط Track A/C

### ۸٫۰) توپولوژی مرجع آزمایشگاه (همهٔ تست‌ها روی همین)

```
[lan-client] --veth-- [homenet-router] --veth-- [wan-fiber]  (PPPoE یا IPoE, MTU قابل‌تنظیم)
                                          --veth-- [wan-dsl]    (PPPoE, MTU 1492)
                                          --veth-- [wan-5g]     (CGNAT شبیه‌سازی‌شده, MTU قابل‌تنظیم)
[wan-*] --veth-- [isp-sim]  (DHCPv6-PD/SLAAC, NAT44/CGNAT, فیلتر ICMP, DNS plain/DoT/DoH جعلی)
[isp-sim] --veth-- [internet-sim] (سرور HTTP/TCP/UDP, resolver DoH/DoT, endpoint WireGuard)
```

- هر جعبه یک network namespace است؛ لینک‌ها veth؛ خرابی‌ها با `ip link set down`، ‏`tc netem` ‏(loss/delay)، قانون nft در isp-sim ‏(drop ‏ICMP، drop ‏853، پاسخ DNS جعلی) و تغییر MTU veth ساخته می‌شوند. هیچ ترافیکی از آزمایشگاه بیرون نمی‌رود (LAB_ONLY، بدون اسکن).
- ابزار اندازه‌گیری: شمارندهٔ nft ‏(counter روی قانون‌های drop/accept)، ‏`tcpdump` روی هر veth برای اثبات «هیچ بسته‌ای از مسیر ممنوع نرفت»، و کلاینت تست (curl/dig/ping با DF) از lan-client.
- معیار کلی پاس: هم **رفتار مثبت** (چیزی که باید کار کند کار می‌کند) و هم **اثبات منفی** (شمارندهٔ مسیر ممنوع صفر است)؛ تست بدون اثبات منفی پاس نیست.
- QEMU فقط برای تست بوت/کرنل 4.19 و ماژول WireGuard فروشنده است؛ منطق سیاست در netns روی کرنل میزبان تست می‌شود و تفاوت کرنل در گزارش تست صریح نوشته می‌شود `INFERRED`.

### ۸٫۱) تست‌ها

| ID | Setup | Stimulus | Expected | Pass criteria |
|---|---|---|---|---|
| FM-01 | فیبر IPoE ‏1500 + PD ‏`/56`؛ LAN یک /64 از PD | کلاینت v6 به internet-sim | اتصال v6 از prefix فیبر | پاسخ دریافت؛ مبدأ بسته در tcpdump از prefix فیبر؛ شمارندهٔ v6 روی wan-dsl/5g صفر |
| FM-02 | فیبر PPPoE ‏1492 + IPv6CP + PD | همان FM-01 + دانلود TCP بزرگ | بدون هنگ؛ MSS ‏v6 ‏≤1432 | دانلود کامل در مهلت؛ MSS در SYN/SYN-ACK ضبط‌شده ≤1432 |
| FM-03 | FM-01 + isp-sim مسیر v6 را بی‌صدا drop می‌کند ولی AAAA می‌دهد | کلاینت سایت دوپشته باز می‌کند | روتر v6 مرده را تشخیص و prefix را deprecate می‌کند؛ v4 بدون مکث طولانی | زمان اتصال v4 زیر سقف تعریف‌شده؛ RA ‏deprecation دیده شود؛ رویداد لاگ شود |
| FM-04 | PD فعال؛ isp-sim ‏prefix را عوض می‌کند (renumber) | کلاینت اتصال v6 تازه می‌سازد | مبدأ جدید؛ prefix قدیمی deprecated | هیچ بسته‌ای با مبدأ prefix قدیمی بعد از مهلت گذار؛ IAID روتر ثابت مانده |
| FM-05 | فیبر و DSL هر دو PD می‌دهند | کلاینت v6 + failover دستی خط فعال | فقط یک prefix در LAN تبلیغ می‌شود؛ بعد از failover prefix دوم با deprecate اولی | در هر لحظه حداکثر یک prefix ‏preferred؛ نشست تازه روی خط جدید موفق |
| FM-06 | 5G فقط /64 نشست، بدون PD؛ فیبر پایین | کلاینت v6 می‌خواهد | LAN ‏prefix سراسری از موبایل نمی‌گیرد؛ یا ULA+NAT66 طبق پروفایل، یا v6 سراسری خاموش با اعلام UI | هیچ RA با prefix موبایل در LAN؛ وضعیت در API/داشبورد «IPv6 موبایل: بدون PD» |
| FM-07 | 5G پشت CGNAT شبیه‌سازی‌شده ‏(`100.64.x.x` روی WAN، NAT در isp-sim) | تلاش اتصال ورودی به پورت forwardشده؛ و اتصال خروجی | ورودی ناممکن و اعلام‌شده؛ خروجی سالم | داشبورد/API خط را CGNAT نشان دهد؛ port-forward روی آن خط با هشدار رد/علامت‌دار شود |
| FM-08 | ONT شبیه‌سازی‌شده router-mode ‏(NAT + DHCP ‏RFC1918) جلوی فیبر | تشخیص خودکار + port-forward | double NAT تشخیص داده شود | وضعیت خط «double NAT»؛ راهنمای bridge/DMZ در خروجی؛ با bridge شبیه‌سازی‌شده وضعیت به «عمومی» برگردد |
| FM-09 | تونل WG روی فیبر IPoE ‏1500، ‏MTU تونل 1420 | دانلود/آپلود TCP بزرگ + UDP ‏1400 بایتی از داخل تونل | بدون fragment و بدون هنگ | انتقال کامل؛ شمارندهٔ fragment در tcpdump صفر؛ MSS ‏v4 ‏≤1380 |
| FM-10 | تونل WG روی PPPoE ‏1492 با outer ‏IPv6؛ دو اجرا: MTU ‏1420 و 1412 | همان FM-09 | اجرای 1420 خرابی/ fragment نشان دهد؛ 1412 سالم | تست باید هر دو را ثبت کند؛ پیکربندی تولیدی فقط 1412 را بپذیرد |
| FM-11 | مسیر با گلوگاه MTU ‏1400؛ isp-sim ‏ICMP ‏PTB/Frag-Needed را drop می‌کند | دانلود TCP بزرگ بدون و با MSS clamp | بدون clamp هنگ؛ با clamp سالم | با clamp دانلود کامل؛ قانون clamp در هر دو جهت و هر دو خانواده در `nft list` دیده شود |
| FM-12 | 5G شبیه‌سازی‌شده MTU مؤثر 1400، تونل MTU ‏1400 | جریان UDP/QUIC-مانند با دیتاگرام‌های پلکانی | دیتاگرام تا سقف امن رد شود؛ بزرگ‌تر یا fragment کنترل‌شده یا خطای روشن | هیچ هنگ بی‌صدا؛ سقف اندازهٔ سالم در گزارش تست ثبت شود |
| FM-13 | هر سه خط بالا؛ تونل روی فیبر | فیبر down؛ تونل باید روی 5G با MTU ‏1400 برگردد | در تمام گذار FAILCLOSED؛ بعد از برقراری، ترافیک خارجی فقط از تونل روی 5G | شمارندهٔ LAN→WAN مستقیم کلاس خارجی در کل تست صفر؛ MTU تونل بعد از گذار 1400 |
| FM-14 | DSL ‏PPPoE ‏1492 تنها خط؛ RFC 4638 بدون echo از isp-sim | برقراری PPPoE با درخواست MTU ‏1500 | fallback تمیز به 1492 | رابط PPPoE روی 1492؛ هیچ بستهٔ 1500 روی veth؛ لاگ fallback |
| FM-15 | تونل بالا، کلاس خارجی روی DoH داخل تونل | endpoint تونل down | DNS کلاس خارجی SERVFAIL سریع؛ هیچ پرس‌وجویی به resolver اپراتور نرود؛ کلاس ایران سالم | tcpdump روی هر سه WAN: صفر بستهٔ DNS کلاس خارجی بیرون تونل؛ زمان SERVFAIL زیر سقف؛ resolve ‏`.ir` موفق |
| FM-16 | LAN دوپشته، تونل فقط `0.0.0.0/0` (پیکربندی غلط عمدی) | کلاینت v6 به بیرون | سیستم یا پیکربندی را رد کند یا v6 را drop کند؛ نشت مستقیم ممنوع | صفر بستهٔ v6 کلاینت روی WAN مستقیم؛ هشدار پیکربندی ثبت شود |
| FM-17 | کلاینت DNS دستی 53 و DoT دستی 853 تنظیم می‌کند | resolve از کلاینت | هر دو بسته/redirect شوند؛ فقط resolver روتر جواب دهد | شمارندهٔ drop/redirect ‏53 و 853 غیرصفر؛ پاسخ نهایی از resolver روتر |
| FM-18 | isp-sim از راه RDNSS ‏DNS اپراتور تبلیغ می‌کند + روتر دوم RA جعلی در LAN | کلاینت آدرس/DNS می‌گیرد | فقط DNS روتر و prefix روتر پذیرفته شود | resolver کلاینت = روتر؛ RA جعلی در لاگ/داشبورد دیده شود |
| FM-19 | بوت سرد؛ DNS plain اپراتور پاسخ جعلی می‌دهد؛ endpoint تونل با IP literal | برقراری تونل از صفر | تونل بدون اتکا به DNS plain بالا بیاید | صفر پرس‌وجوی plain برای نام endpoint؛ تونل در مهلت بالا؛ حالت BOOTSTRAP در لاگ |
| FM-20 | تونل بالا و کش DNS پر؛ سپس تونل down و fail-open دستی | resolve همان نام‌ها | پاسخ کهنهٔ کلاس خارجی استفاده نشود | پرس‌وجوی تازه دیده شود؛ IP پاسخ از مسیر جدید؛ کش invalidate در لاگ |
| FM-21 | handshake تونل تازه ولی isp-sim دادهٔ تونل را drop می‌کند (زامبی) | پروب دادهٔ دوره‌ای | ورود به DEGRADED/FAILCLOSED، نه نمایش «وصل» | وضعیت داشبورد در مهلت پروب عوض شود؛ هیچ نشت مستقیم |
| FM-22 | تونل هر 5 ثانیه بالا/پایین (flapping) به مدت 2 دقیقه | ترافیک کلاس خارجی پیوسته | hysteresis؛ پنجرهٔ نشت صفر؛ قطع‌ووصل محدود | شمارندهٔ مسیر مستقیم صفر در کل تست؛ تعداد گذار حالت زیر سقف تعریف‌شده |
| FM-23 | هر سه WAN down | resolve نام داخلی LAN و نام خارجی | داخلی جواب دهد؛ خارجی SERVFAIL سریع | پاسخ محلی موفق؛ SERVFAIL خارجی زیر سقف زمانی؛ resolver زنده بماند |
| FM-24 | کلاس بانک روی فیبر sticky؛ quota فعال | فیبر down وسط نشست شبیه‌سازی‌شده + انتقال حجم از تونل | نشست بانک یا روی همان خط بماند یا با اعلام قطع شود، بی‌صدا جابه‌جا نشود؛ حجم یک‌بار شمرده شود | IP خروجی کلاس بانک در طول تست ثابت یا رویداد قطع صریح؛ شمارندهٔ quota ‏= حجم واقعی ± تلرانس تعریف‌شده |

### ۸٫۲) قواعد اجرای تست برای Track A/C

1. هر تست باید با یک دستور قابل‌اجرا باشد و خروجی‌اش (pass/fail + شمارنده‌ها + گزیدهٔ tcpdump) در artifact تست ذخیره شود؛ «دستی دیدم کار کرد» پاس نیست.
2. سقف‌های زمانی (SERVFAIL، تشخیص زامبی، گذار failover) در خود تست به‌صورت ثابت نام‌دار تعریف شوند تا تغییرشان تصمیم آگاهانه باشد، نه drift.
3. تست‌های FM-10 و FM-11 عمداً اول خرابی را بازتولید می‌کنند؛ حذف بخش بازتولید یعنی از دست رفتن اثبات اینکه تست اصلاً چیزی را می‌سنجد.
4. هیچ تستی نباید به اینترنت واقعی، resolver واقعی یا خط واقعی وصل شود؛ همهٔ مقصدها داخل netns هستند.

---

## ۹) منابع، تاریخ دسترسی و محدودیت‌ها

تاریخ دسترسی همه: **2026-12-26**. نوع منبع و محدودیتش صریح نوشته شده تا وزن شواهد معلوم باشد.

| # | منبع (URL دقیق) | نوع | چه چیزی را پشتیبانی می‌کند | محدودیت |
|---|---|---|---|---|
| 1 | https://www.mehranhost.cloud/en/ipv6 | صفحهٔ تجاری با نقل APNIC Labs | سهم IPv6-capable ایران/اپراتورها | منبع واسط؛ عدد روزانه تغییر می‌کند؛ PD/نوع تحویل را ثابت نمی‌کند |
| 2 | https://filter.watch/english/2024/06/23/network-and-policy-monitoring-may-2024-ipv6-disruption/ | گزارش پایش فیلترینگ | سابقهٔ اختلال IPv6 ایران | گزارش 2024؛ وضعیت امروز را ثابت نمی‌کند |
| 3 | https://www.threads.com/@psiphon_fa/post/DavGMOZAAgY | پست شبکهٔ اجتماعی | بازشدن محدود IPv6 روی MCI/Irancell ‏(2026-07) | مشاهدهٔ میدانی غیررسمی؛ نه اعلام اپراتور |
| 4 | https://forum.openwrt.org/t/help-needed-load-balance-mwan3-ipv6-dual-gpon-pppoe-not-workign/230508 | فروم OpenWrt | multi-WAN IPv6 بدون NAT6/NPT حل‌نشده است | تجربهٔ کاربری، نه سند رسمی پروژه؛ نسخه‌ها عوض می‌شوند |
| 5 | https://forum.openwrt.org/t/6in4-and-isp-ipv6-with-mwan3-load-balancing-not-working/215142 | فروم OpenWrt | نیاز NPT/ULA و اسکریپت سفارشی برای mwan3 ‏IPv6 | همان محدودیت بالا |
| 6 | https://github.com/openwrt/odhcpd | مخزن رسمی پروژه | odhcpd: ‏RA/DHCPv6/PD/relay | رفتار روی کرنل 4.19 فروشنده را ثابت نمی‌کند |
| 7 | https://aiot.io.vn/en/serial/openwrt/ipv6-wan-prefix-ra-relay/ | راهنمای ثالث OpenWrt | گزینه‌های PD/relay و اجازهٔ DHCPv6 ‏547→546 | ثالث؛ با مستندات رسمی OpenWrt تطبیق داده شود |
| 8 | https://www.rfc-editor.org/rfc/rfc9096.pdf | RFC ‏(BCP 234) | renumbering، IAID پایدار، سقف lifetime | استاندارد است، نه گزارش پیاده‌سازی D5H/X28 |
| 9 | https://directaccess.richardhicks.com/464xlat/ | تحلیل فنی ثالث | معماری 464XLAT و کشف NAT64 | معماری جهانی؛ استقرار ایران را ثابت نمی‌کند |
| 10 | https://oneuptime.com/blog/post/2026-03-20-464xlat-ipv6-only-mobile-networks/view | وبلاگ فنی | CLAT/PLAT/DNS64 و /64 نشست موبایل | ثالث؛ برای جزئیات به RFC 6877 برگردید |
| 11 | https://techexample.net/how-to-check-cgnat/ | راهنمای ثالث | RFC 6598، تشخیص CGNAT، شکست port-forward | ثالث؛ روش تشخیص استاندارد صنعتی است |
| 12 | https://leonidastek.com/blog/port-forwarding-not-working-cgnat-100-64 | وبلاگ فنی | CGNAT در برابر double NAT | همان محدودیت بالا |
| 13 | https://2rfc.net/4638 | متن RFC 4638 | PPPoE ‏1492 و baby jumbo | متن استاندارد؛ پشتیبانی ISP ایران نامعلوم |
| 14 | https://www.bigiron.cc/guides/pppoe-mss-clamping-at-mtu-1492-on-a-home-router | تحلیل آزمایشگاهی ثالث | حساب MSS ‏PPPoE و fallback ‏RFC 4638 در netns | آزمایشگاه نویسنده، نه سخت‌افزار ما |
| 15 | https://tunnelhq.com/blog/wireguard-mtu-problems/ | وبلاگ فنی | سربار WG ‏60/80 و MTU ‏1420 | ثالث؛ حساب با منابع دیگر هم‌خوان است |
| 16 | https://techdigest.site/guides/wireguard-mtu-wg-easy-wg-quick/ | تحلیل ثالث با آزمایش netns | 1412 روی PPPoE با outer ‏v6 | همان محدودیت بالا |
| 17 | https://wireguardlab.com/posts/wireguard-mtu-calculator/ | ابزار/تحلیل ثالث | padding مضرب 16 و گردکردن MTU | رفتار کرنل 4.19 فروشنده را ثابت نمی‌کند |
| 18 | https://ietf.lantern.io/rfcs/rfc-8201 | متن/خلاصهٔ RFC 8201 | PMTUD ‏IPv6 و blackhole هنگام فیلتر PTB | استاندارد است، نه اندازه‌گیری مسیر ایران |
| 19 | https://runbook.academy/courses/vyos/lessons/vyos-li-03-pmtud/ | دورهٔ آموزشی ثالث | علت‌های blackhole و PLPMTUD | آموزشی؛ برای الزام به RFC برگردید |
| 20 | http://wiki.nftables.org/wiki-nftables/index.php?title=Mangling_packet_headers&diff=972 | ویکی رسمی nftables | `tcp option maxseg size set rt mtu` در هر دو جهت | نسخهٔ قدیمی صفحه؛ سینتکس روی بیلد ما تست شود |
| 21 | https://guardx.to/learning/mss-clamping | راهنمای ثالث با اندازه‌گیری | MSS ‏= MTU−40 ‏(v4) و MTU−60 ‏(v6) | ثالث؛ حساب پایه است |
| 22 | https://valladns.com/learn/dns-over-https-and-dns-over-tls-encrypted-dns-explained | راهنمای آموزشی | DoT ‏RFC 7858/853 و DoH ‏RFC 8484/443 | آموزشی؛ جزئیات پروتکل از RFC |
| 23 | https://archworks.co/docs/dns-encryption/ | مستند ثالث | جدول DoT/DoH/DoQ | همان محدودیت بالا |
| 24 | https://gbitechpicks.com/how-to-set-up-vpn-kill-switch-split-tunneling-home-router/ | وبلاگ راهنما | الگوی kill-switch روتری fail-closed و بستن 53 | وبلاگ؛ اصل را بگیرید نه دستورها را |
| 25 | https://cryptovpn.cc/answers/network/kill-switch | راهنمای ثالث | نشت IPv6 بدون `::/0` و kill-switch | همان محدودیت بالا |
| 26 | https://basforge.dev/en/wireguard-routing-mtu-dns/ | تحلیل ثالث | AllowedIPs دوطرفه و fwmark ‏wg-quick | همان محدودیت بالا |

اسناد داخلی ارجاع‌شده (بدون تکرار محتوا): `research6/DNS_DEEP_FA.md`، ‏`research5/IRAN_CELLULAR_FA.md`، ‏`research2/MULTIWAN_DEEP_FA.md`، ‏`research6/TESTING_QA_FA.md`.

---

## ۱۰) ناشناخته‌هایی که فقط میدان/سخت‌افزار حل می‌کند (`UNKNOWN`)

1. نوع تحویل IPv6 هر ISP فیبر/DSL ایران (PD با چه اندازه‌ای، SLAAC فقط، یا هیچ‌کدام) و پایداری prefix هنگام reconnect.
2. MCI/Irancell امروز dual-stack می‌دهند یا IPv6-only+NAT64/464XLAT؛ اندازهٔ prefix نشست موبایل و امکان PD روی APNهای مختلف.
3. MTU مؤثر واقعی مسیر 5G هر دو اپراتور و رفتار PMTUD در هستهٔ آن‌ها (PTB برمی‌گردد یا blackhole است).
4. timeout ‏NAT/CGNAT هر اپراتور برای تنظیم keepalive تونل.
5. رفتار ماژول WireGuard و nftables روی کرنل 4.19 فروشندهٔ D5H-EA62/X28: ‏padding، ‏`rt mtu`، شمارنده‌ها، و سقف conntrack زیر بار سه‌خطه.
6. پشتیبانی RFC 4638 ‏(baby jumbo) در BRASهای فیبر/DSL ایران.
7. اینکه DoT ‏(853) و endpointهای DoH شناخته‌شده روی هر خط امروز بازند یا بسته — و این وضعیت پایدار نیست و نباید hardcode شود؛ نردبان fallback بخش ۵٫۲ برای همین ناپایداری طراحی شده است.

تا وقتی این‌ها اندازه‌گیری نشده‌اند، هر عددی در UI باید با برچسب «اندازه‌گیری‌شده/فرضی/نامعلوم» نمایش داده شود؛ این سند هیچ‌کدام را واقعیت اعلام نمی‌کند.

---

## ۱۱) تسک‌های پیشنهادی برای Track A/C (مستقیم از جدول تست)

| تسک | خروجی | معیار پذیرش |
|---|---|---|
| T-A1: اسکلت آزمایشگاه netns سه‌خطه (بخش ۸٫۰) | اسکریپت ساخت/تخریب توپولوژی + isp-sim | FM-01 و FM-07 سبز با اثبات منفی |
| T-A2: ماشین حالت kill-switch (بخش ۶٫۱) | پیاده‌سازی + لاگ گذار | FM-15، ‏FM-16، ‏FM-21، ‏FM-22 سبز |
| T-A3: MTU تابع حامل + MSS clamp ‏`inet` | پیکربندی تولیدی از جدول ۴٫۲ | FM-09 تا FM-14 سبز؛ FM-10 هر دو اجرا ثبت شود |
| T-C1: سیاست یک-prefix و deprecate ‏(RFC 9096) | IAID پایدار + سقف lifetime + RA ‏deprecation | FM-03 تا FM-06 سبز |
| T-C2: تشخیص per-line ‏NAT/CGNAT/double NAT | API وضعیت خط | FM-07 و FM-08 سبز؛ وضعیت «نامشخص» حالت معتبر باشد |
| T-C3: نردبان fallback ‏DNS و بستن راه‌های فرار | پیاده‌سازی بخش ۵٫۲/۵٫۳ | FM-15، ‏FM-17 تا FM-20، ‏FM-23 سبز |
| T-C4: sticky بانک/دولت + quota ‏per-WAN | شمارش پیش از NAT، بدون شمارش دوبار | FM-24 سبز |
