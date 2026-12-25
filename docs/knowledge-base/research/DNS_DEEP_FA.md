# DNS عمیق برای HomeNet OS — DoH/DoT/DoQ، فیلتر تبلیغات، Split DNS ایران/VPN

> **دامنه:** فقط GreenPacket D5H (D5H-EA62) و ZLT X28؛ کلاس MediaTek T750/MT6890، کرنل فروشنده 4.19، الگوی userspace ‏OpenWrt. بقیه‌ی دستگاه‌ها/محصول‌ها فقط مرجع تحقیق‌اند.
> **نقش این سند:** تحقیق (R&D) توسط بَرده؛ پیاده‌سازی با کدنویس‌هاست. پایان سند: تسک + معیار پذیرش.
> **برچسب‌ها:** `[تأییدشده]` = در منبع بازشده/نتیجه‌ی جست‌وجو مستقیم دیده شد؛ `[ادعا]` = گفته‌ی منبع ثانویه/وبلاگ/فروم یا استنتاج، نیازمند تست روی D5H/X28؛ `[نامشخص]` = برای سخت‌افزار هدف هنوز داده نداریم و نباید حدس زده شود.
> تاریخ تحقیق: 2026-12-26 (Asia/Tehran).

---

## ۰) نتیجه‌ی اجرایی (تصمیم پیشنهادی)

1. **پیش‌فرض HomeNet نباید AdGuard Home باشد.** روی RAM نامشخصِ D5H/X28، معماری امن این است: **dnsmasq در جلو** (DHCP، نام‌های محلی، rebinding، conditional forwarding، ‏nftset/ipset) + **یک upstream رمزنگاری‌شده‌ی سبک** (https-dns-proxy برای DoH یا stubby برای DoT) + **blocklist کامپایل‌شده به فرمت dnsmasq با سقف سخت تعداد رکورد** (الگوی adblock-fast/adblock-lean). `[ادعا-طراحی، بر پایه‌ی اندازه‌گیری‌های زیر]`
2. **AdGuard Home = پروفایل اختیاری «پیشرفته»** فقط وقتی RAM آزادِ اندازه‌گیری‌شده روی دستگاه واقعی کافی باشد و سقف لیست اعمال شود. دلیل: اوج مصرف هنگام به‌روزرسانی لیست ۲ تا ۳ برابر RSS پایدار است و با لیست‌های میلیونی روی روتر ۵۱۲MB هم OOM می‌دهد. `[تأییدشده از اندازه‌گیری منبع ۲]`
3. **SmartDNS جذاب‌ترین گزینه‌ی «یک‌دیمن» برای ایران است** (C، سبک، DoH/DoT/DoQ/DoH3، ‏domain shunt، ‏nftset) ولی «fastest IP» آن پیش‌فرض خاموش/محدود شود؛ وگرنه CDN/anycast، ‏Happy Eyeballs و منطق Split VPN را خراب می‌کند. `[تأییدشده قابلیت‌ها؛ ادعا درباره‌ی ریسک]`
4. **Unbound بازگشتی (recursive از root) پیش‌فرض ایران نیست:** پرس‌وجوی plain UDP/53 به root/authoritative در معرض مسموم‌سازی/مسدودی است، cold latency بالاست و Split ایران/تحریم را حل نمی‌کند. Unbound فقط به‌صورت **forwarder با DoT + DNSSEC** یا پروفایل حریم‌خصوصی اختیاری معنا دارد. `[ادعا-طراحی]`
5. **Split DNS بدون پین‌کردن مسیر خروجی (egress) upstream نشتی دارد.** انتخاب resolver بر اساس دامنه کافی نیست؛ سوکت upstream باید با fwmark/policy-routing به WAN مستقیم یا تونل VPN بسته شود و در قطعی VPN، رفتار fail-closed/fail-open صریح باشد.
6. **ECS پیش‌فرض خاموش.** فقط opt-in و درشت‌دانه (حداکثر /24) برای مسیر مستقیم، هرگز از داخل VPN (موقعیت واقعی را لو می‌دهد و CDN را به ایران برمی‌گرداند).

---

## ۱) واقعیت شبکه‌ی ایران که طراحی را تعیین می‌کند

| پدیده | اثر روی DNS | برچسب |
|---|---|---|
| فیلترینگ دولتی: دامنه‌ی مسدود از resolver مسیر TIC با IP خصوصی `10.10.34.x` (صفحه‌ی مسدودی) برمی‌گردد، نه رکورد واقعی | پاسخ «خصوصی» است؛ پس rebind protection آن را دور می‌اندازد (گاهی مطلوب، گاهی خطای گیج‌کننده). تشخیص فیلتر از روی همین امضا ممکن است | `[تأییدشده]` منبع ۱۷،۱۸ |
| تحریم سرویس‌های خارجی (GitHub، Docker Hub، Google Cloud و…) علیه IP ایران | resolver عمومی (8.8.8.8) IP واقعی می‌دهد ولی اتصال در مقصد رد می‌شود؛ resolverهای ضدتحریم داخلی (Shecan، ‏403.online، ‏Begzar/Radar) برای دامنه‌های تحریمی IP پروکسی شفاف برمی‌گردانند | `[تأییدشده]` منبع ۱۷،۱۸ |
| Shecan رایگان: `178.22.122.100` و `185.51.200.2`؛ DoH/DoT با `free.shecan.ir`؛ ‏403.online: ‏`10.202.10.202` (آدرس خصوصی، فقط داخل ایران) + DoH/DoT `dns.403.online` | این‌ها **سیاست**‌اند نه فقط resolver: پاسخ را عمداً بازنویسی می‌کنند؛ با DNSSEC سخت‌گیرانه و rebind protection ممکن است تعارض داشته باشند؛ نباید بی‌صدا پیش‌فرض همه‌ی دامنه‌ها شوند | `[تأییدشده]` منبع ۱۸ |
| endpointهای DoH شناخته‌شده (مثلاً `cloudflare-dns.com`) معمولاً مسدودند؛ endpoint مبتنی بر IP با SNI جایگزین بهتر از مسدودی DNS عبور می‌کند | bootstrap و انتخاب upstream باید IP-based و چندمسیره باشد، نه وابسته به یک hostname | `[ادعا]` منبع ۱۸ |
| دوره‌ی «شبکه‌ی ملی»/قطع بین‌الملل: resolver خارجی پاسخ نمی‌دهد، داخلی‌ها (.ir، بانک، سرویس داخلی) کار می‌کنند | Split DNS باید حالت degraded داخلی داشته باشد؛ fallback خارجیِ بی‌صدا در این حالت فقط timeout می‌سازد | `[تأییدشده]` منبع ۱۸ |

**نتیجه:** HomeNet سه کلاس دامنه دارد، نه دو تا:
- **ایران-مستقیم:** `.ir` + دامنه‌های میزبانی‌شده در ایران + اپ/سرویس داخلی → resolver داخلی از WAN مستقیم.
- **خارجی-VPN:** بقیه → resolver رمزنگاری‌شده از داخل تونل (یا DoH مستقیم اگر VPN خاموش است، طبق سیاست کاربر).
- **تحریمی-توسعه:** GitHub/Docker/npm و مانند آن → یا VPN (تمیزتر) یا Shecan/403 (بدون VPN)؛ این انتخاب باید در UI صریح باشد چون Shecan/403 پاسخ را بازنویسی می‌کنند و ترافیک را از پروکسی خودشان عبور می‌دهند. `[ادعا-طراحی]`

منبع فهرست دامنه‌ی ایرانی برای کلاس اول: پروژه‌های Iran-clash-rules / Iran-v2ray-rules (دسته‌های `ir`، ‏`ir-lite`، ‏`ads`، ‏`category-ads-all`، ‏`ircidr`) که خودشان از Iran Hosted Domains و PersianBlocker تغذیه می‌شوند. `[تأییدشده]` منبع ۹. نکته: این‌ها فهرست **مسیریابی**‌اند؛ تبدیل به conditional-forwarding ‏dnsmasq/SmartDNS و به‌روزرسانی امن آن‌ها کار کدنویس است (تسک ۴).

---

## ۲) DoH در برابر DoT در برابر DoQ (و DoH3)

| | DoH | DoT | DoQ | DoH3 |
|---|---|---|---|---|
| RFC / پورت | RFC 8484، ‏TCP/443 | RFC 7858، ‏TCP/853 | RFC 9250، ‏UDP/853 | RFC 9250، ‏UDP/443 (QUIC) |
| دیده‌شدن برای فیلتر | شبیه HTTPS؛ سخت‌ترین برای مسدودی پورتی، ولی endpoint/SNI شناخته‌شده مسدود می‌شود | پورت اختصاصی 853؛ با یک قانون مسدود می‌شود | UDP/853؛ با قانون پورت یا مسدودی QUIC می‌میرد | شبیه QUIC/HTTP3؛ جاهایی که QUIC محدود است می‌میرد |
| هزینه روی T750 | TLS+HTTP/2؛ اتصال ماندگار (keepalive) حیاتی است | سبک‌ترین سربار؛ TLS روی TCP | TLS 1.3 داخل QUIC در userspace؛ CPU و حساسیت به UDP/NAT/موبایل (تعویض IP سلولار) | مثل DoQ + HTTP/3 |
| کلاینت در OpenWrt | `https-dns-proxy` (رسمی، LuCI دارد، dnsmasq را خودش بازپیکربندی می‌کند)؛ `dnscrypt-proxy2`؛ AdGuard/SmartDNS داخلی | `stubby`؛ Unbound ‏(`forward-tls-upstream`)؛ AdGuard/SmartDNS | عمدتاً AdGuard Home و SmartDNS و `dnsproxy`؛ در روترها نادر | SmartDNS/AdGuard |
| برچسب | `[تأییدشده]` منابع ۵،۶،۷،۸ | `[تأییدشده]` همان | `[تأییدشده]` همان | `[ادعا]` منبع ۷ |

نکات طراحی:
- **پیش‌فرض پیشنهادی: DoH** (عبور از فیلتر پورتی) با **DoT به‌عنوان جایگزین** وقتی شبکه تمیز است؛ DoQ فقط opt-in آزمایشی تا روی کرنل 4.19 و NAT سلولار D5H/X28 اندازه‌گیری شود. QUIC در userspace روی Cortex-A55 مشترک با مودم 5G و Wi-Fi، بدون UDP GSO/GRO مدرن کرنل 4.19، می‌تواند CPU را در burst بگیرد. `[ادعا]`
- رمزنگاری فقط **hop روتر→resolver** را می‌پوشاند؛ LAN تا روتر plain است (قابل قبول در خانه) و resolver مقصد همه‌ی پرس‌وجوها را می‌بیند. DoH حریم‌خصوصی از ISP می‌دهد، نه ناشناسی. `[تأییدشده]` منبع ۸
- **bootstrap:** برای حل hostname ‏DoH نباید به DNS plain ‏ISP تکیه کرد (مسموم/مسدود). upstream باید با IP + نام TLS (SNI/Host) تعریف شود یا bootstrap محدود و مشخص داشته باشد؛ وگرنه اولین پرس‌وجو نشت/شکست است. `[تأییدشده]` منابع ۸،۱۸
- **keepalive و موازی‌سازی:** بازکردن TLS برای هر پرس‌وجو روی لینک سلولار فاجعه‌ی latency است. اتصال ماندگار + پرس‌وجوی موازی به ۲ upstream حداکثر؛ موازی‌سازی به ۴+ upstream یعنی نشت پرس‌وجو به ۴ شرکت و بار CPU. AdGuard حالت parallel/load-balancing دارد؛ load-balancing برای حریم‌خصوصی بهتر است. `[ادعا]`

---

## ۳) مقایسه‌ی چهار موتور روی OpenWrt

| معیار | dnsmasq | AdGuard Home | Unbound | SmartDNS |
|---|---|---|---|---|
| نقش ذاتی | DHCP + forwarder + نام محلی | فیلتر + UI + آمار + upstream رمزنگاری‌شده | resolver بازگشتی + اعتبارسنج DNSSEC | forwarder سریع + shunt دامنه‌ای |
| زبان/حجم | C، بسیار سبک؛ پیش‌فرض OpenWrt | Go؛ باینری ~۱۱٫۴MB دانلود در فید aarch64 و نصب کامل ~۱۰۰MB با لاگ/لیست `[تأییدشده]` منابع ۲،۳،۴ | C، متوسط | C، سبک، async چندنخی `[تأییدشده]` منبع ۱۰ |
| RAM پایدار | چند MB؛ کش پیش‌فرض ۱۵۰ رکورد (عملاً بی‌فایده، باید بالا برود) `[ادعا]` منبع ۱۳ | ده‌ها تا صدها MB بسته به لیست؛ هنگام refresh ‏۲–۳× اوج `[تأییدشده]` منبع ۲ | کش msg/rrset قابل تنظیم؛ مصرف واقعی ۲–۲٫۵× مجموع کش `[ادعا]` منبع ۱۲ | کش LRU کوچک (پیش‌فرض ۵۱۲ رکورد) `[تأییدشده]` منبع ۱۰ |
| DoH/DoT/DoQ upstream | **هیچ‌کدام**؛ فقط plain ‏53 `[تأییدشده]` منبع ۸ | هر سه + DNSCrypt | DoT (forward)؛ DoH محدود/وابسته به بیلد `[ادعا]` | هر سه + DoH3، هم کلاینت هم سرور `[تأییدشده]` منبع ۱۰ |
| فیلتر تبلیغات | با blocklist فرمت dnsmasq (‏`local=/domain/` یا address)؛ بدون UI | بهترین UI، قانون regex، per-client، آمار | ‏`local-zone` خام؛ بدون UI | suffix matching سریع؛ ادعای فیلتر ۲۰۰هزار رکورد <۱ms `[ادعا-فروشنده]` منبع ۱۰ |
| Split DNS دامنه‌ای | `server=/domain/upstream` بالغ | upstream اختصاصی دامنه‌ای + per-client `[ادعا]` | ‏`forward-zone` بالغ | گروه‌بندی دامنه→upstream + nftset/ipset `[تأییدشده]` منبع ۱۰ |
| DNSSEC | نیازمند بیلد `dnsmasq-full` + trust anchor `[ادعا]` | اعتبارسنجی داخلی | بهترین/مرجع اعتبارسنجی + qname minimisation + aggressive NSEC `[تأییدشده]` منبع ۱۱ | ضعیف/نامشخص `[نامشخص]` |
| rebinding | داخلی: `rebind_protection` + ‏`rebind_domain` استثنا `[تأییدشده]` منبع ۱۶ | وابسته به تنظیم private/reverse؛ هم‌تراز dnsmasq نیست `[ادعا]` | ‏`private-address` دقیق `[تأییدشده]` منبع ۱۵ | نامشخص `[نامشخص]` |
| ریسک اصلی روی D5H/X28 | نداشتن رمزنگاری (حل با proxy کنارش) | OOM هنگام refresh لیست؛ نوشتن لاگ/آمار روی tmpfs = RAM و ناپدیدشدن بعد reboot `[تأییدشده]` منابع ۳،۴ | cold latency، plain ‏53 به root در ایران، پیچیدگی anchor | fastest-IP مخرب؛ probing ‏ping/TCP؛ بلوغ کمتر و مستندات عمدتاً چینی `[ادعا]` |
| حکم HomeNet | **جلو و همیشه روشن** | پروفایل اختیاری با سقف لیست | اختیاری؛ فقط forwarder/حریم‌خصوصی | نامزد upstream پیش‌فرض، مشروط به تست |

### معماری‌های قابل قبول (به ترتیب اولویت)
- **A (پیش‌فرض):** کلاینت → dnsmasq:53 ‏(محلی/rebind/blocklist سبک) → conditional: ‏`.ir` و داخلی به resolver داخلی مستقیم؛ بقیه به https-dns-proxy/stubby روی loopback → DoH/DoT از مسیر درست (VPN یا مستقیم با fwmark).
- **B (SmartDNS):** کلاینت → dnsmasq:53 (فقط DHCP/محلی، یا حتی حذف از مسیر) → SmartDNS (shunt + DoH/DoQ + nftset برای policy routing) با `speed-check-mode none` یا محدود. مزیت: یک دیمن به‌جای proxy+shunt. ریسک: rebinding/DNSSEC باید جبران شود.
- **C (AdGuard):** کلاینت → AdGuard:53 → dnsmasq روی پورت ۵۴ فقط برای reverse/نام محلی `[تأییدشده الگو]` منبع ۳؛ سقف لیست و `GOMEMLIMIT/GOGC` و لاگ خاموش/کوتاه. فقط با RAM اثبات‌شده.
- **D (Unbound):** AdGuard یا dnsmasq جلو + Unbound ‏5335 ‏forwarder ‏DoT با DNSSEC؛ بازگشتی خالص فقط با هشدار صریح «در ایران ممکن است کند/مسدود شود».

**قانون تک‌کش:** فقط یک لایه کش بزرگ داشته باشد. کش هم‌زمان dnsmasq + AdGuard + Unbound یعنی TTLهای ناسازگار، پاسخ کهنه بعد از تعویض VPN/WAN و RAM هدررفته. منابع هم برای AdGuard+Unbound کش AdGuard را کوچک (۴MB) و optimistic خاموش توصیه می‌کنند وقتی Unbound کش اصلی است. `[تأییدشده]` منبع ۱۵

---

## ۴) Blocklistها؛ فارسی/ایرانی و جهانی

### فارسی/ایرانی
| فهرست | قالب | مناسب DNS؟ | نکته |
|---|---|---|---|
| **PersianBlocker** ‏(MasterKia) — `PersianBlockerAds.txt` | قانون مرورگر (‏`||domain^` + cosmetic مثل `##.class`) | نیمه: بخش دامنه‌ای بله، cosmetic در DNS بی‌اثر و فقط RAM می‌خورد | فعال؛ جایگزین بهبودیافته‌ی Adblock-Iran/Persian قدیمیِ رهاشده؛ شبکه‌های تبلیغاتی ایرانی مثل yektanet، mediaad، sabavision، najva، pushe و… `[تأییدشده]` منابع ۹ (بخش ads)، و نتایج جست‌وجو |
| **PersianBlockerAds-Domains.txt** | فقط دامنه | **بله، انتخاب درست برای HomeNet** | همان پوشش بدون سربار cosmetic؛ نمونه: `yektanet.com`، ‏`dsp.aparat.com`، ‏`a-banners.divarcdn.com` `[تأییدشده]` |
| AdGuard DNS Filter | دامنه‌ای، شامل «Persian Blocker Hosts» به‌عنوان لیست منطقه‌ای | بله | یعنی با فعال‌کردن لیست پیش‌فرض AdGuard بخشی از پوشش فارسی از قبل هست؛ دوباره‌کاری نکنید `[تأییدشده]` |
| Iran-clash-rules: ‏`ads` / `category-ads-all` | قانون مسیریابی Clash | با تبدیل | ‏`category-ads-all` ترکیب فارسی+خارجی با false-positive کم و حجم کوچک ادعا می‌شود `[ادعا]` منبع ۹ |
| `unwanted-iranian.txt` ‏(DRSDavidSoft) که در لیست‌های ترکیبی AdGuard می‌آید | دامنه | **پیش‌فرض نه** | «ناخواسته» سلیقه‌ی نگه‌دارنده است، نه تبلیغات؛ برای کاربر ایرانی می‌تواند سرویس داخلی را بشکند `[ادعا-طراحی]` |
| Adblock Iran / Adblock Persian / AdBlockFarsi | مرورگر | نه | قدیمی/کم‌نگه‌داری؛ PersianBlocker برای جایگزینی آن‌ها ساخته شد `[تأییدشده]` |

URLهای مستقیم (عیناً از نتایج جست‌وجو):
- `https://cdn.jsdelivr.net/gh/MasterKia/PersianBlocker@master/PersianBlockerAds.txt`
- `https://cdn.jsdelivr.net/gh/MasterKia/PersianBlocker@master/PersianBlockerAds-Domains.txt`

### جهانی و بودجه‌ی اندازه
- HaGeZi پنج سطح دارد: Light / Normal / Pro (پیشنهادی) / Pro++ / Ultimate + ‏Threat Intelligence Feeds ‏(TIF) جدا. شمار رکوردها بین منابع و تاریخ‌ها فرق می‌کند (Pro حدود ۱۶۰ تا ۲۴۰ هزار؛ TIF کامل از ~۷۵۰ هزار تا بیش از ۲ میلیون)؛ **عدد ثابت در UI ننویسید، هنگام دانلود بشمارید.** `[تأییدشده اختلاف]` منابع ۱۹،۲۰
- راهنمای عملی adblock-lean برای dnsmasq: روتر ۶۴MB ‏<۱۰۰هزار رکورد؛ ۱۲۸MB ‏<۳۰۰هزار؛ ۲۵۶MB ‏<۶۰۰هزار؛ ۵۱۲MB ‏<۱٫۲میلیون. `[تأییدشده]` منبع ۱۹
- AdGuard گران‌تر است: برآورد ~۲۹۶ بایت برای هر NetworkRule و اوج ~۱KB به ازای هر خط هنگام rebuild؛ ۲٫۳ میلیون رکورد یعنی ~۲٫۳GB فشار اوج. `[ادعا-اندازه‌گیری وبلاگ]` منبع ۱. اندازه‌گیری دیگر: refresh لیست بزرگ RSS را از ۲۷۹MB به ۷۹۴MB رساند؛ تنظیم Go ‏(`GOMEMLIMIT`/`GOGC`) حداکثر حدود یک‌سوم اوج را کم می‌کند و وقتی داده‌ی زنده از RAM بیشتر است هیچ تنظیمی نجات نمی‌دهد. `[تأییدشده]` منبع ۲
- نگه‌دارنده‌ی AdGuard برای دستگاه زیر ~۱GiB ‏RAM لیست کوچک‌تر توصیه کرده است. `[تأییدشده]` منبع ۴
- adblock-fast برای ۶۴MB و adblock برای ۱۲۸MB به بالا طراحی شده‌اند؛ هر دو روی dnsmasq/SmartDNS/Unbound سوار می‌شوند و بعد از ساخت کانفیگ خارج می‌شوند (دیمن ماندگار ندارند). `[تأییدشده]` منبع ۴

### سیاست لیست HomeNet (پیشنهاد)
- پیش‌فرض: **PersianBlockerAds-Domains + HaGeZi Light یا Pro-mini**؛ سقف کل پیش‌فرض **≤۱۵۰هزار رکورد** تا RAM واقعی معلوم شود. TIF کامل و Ultimate هرگز پیش‌فرض نیستند.
- allowlist داخلی محافظ: بانک/پرداخت/دولت/اپراتور و دامنه‌هایی که شکستنشان هزینه دارد؛ دکمه‌ی «این دامنه را آزاد کن» با اثر فوری و TTL کوتاه پاسخ مسدود (۱۰ ثانیه) تا رفع اشتباه سریع دیده شود. `[ادعا]` منبع ۱۴
- پاسخ مسدود: NXDOMAIN سریع‌تر از `0.0.0.0` حس می‌شود ولی بعضی اپ‌ها با NXDOMAIN رفتار retry تهاجمی دارند؛ انتخاب باید قابل تنظیم و تست‌شده باشد. `[ادعا]` منبع ۱۴
- به‌روزرسانی: دانلود از مسیر مشخص (مستقیم یا VPN)، بررسی حداقل تعداد خط و سلامت قالب، ساخت فایل جدید کنار فایل قدیم، تعویض اتمیک، نگه‌داشتن نسخه‌ی قبلی برای rollback، و **هرگز refresh هم‌زمان با boot یا تعویض WAN**. شکست دانلود = ادامه با لیست قبلی، نه DNS خالی.
- حریم‌خصوصی/مجوز: مجوز هر لیست (PersianBlocker ‏AGPL-3.0 طبق منبع ۹) در سند محصول ثبت شود؛ لیست‌ها از CDN عمومی می‌آیند و خودِ دانلودشان برای ISP قابل مشاهده است.

---

## ۵) Rebinding، نشت و بستن راه‌های فرار

### DNS rebinding
- حمله: دامنه‌ی عمومی با TTL کم اول IP عمومی و بعد IP خصوصی (‏`192.168.x.x`) می‌دهد تا مرورگر به شبکه‌ی داخلی حمله کند. dnsmasq با `rebind_protection` پاسخ upstream حاوی RFC1918/CGNAT/loopback را دور می‌اندازد؛ Unbound با `private-address`. `[تأییدشده]` منابع ۱۵،۱۶
- استثنا فقط دامنه‌ای: `rebind_domain` در dnsmasq (مثل `plex.direct` یا دامنه‌ی داخلی VPN)؛ **خاموش‌کردن کلی حفاظت برای یک دامنه ممنوع.** `[تأییدشده]` منبع ۱۶
- تعارض ایرانی: پاسخ فیلترینگ `10.10.34.x` خصوصی است و rebind protection آن را حذف می‌کند → کاربر به‌جای صفحه‌ی مسدودی خطای DNS می‌بیند. این را به‌عنوان «تشخیص فیلتر» در UI نشان دهید، نه خطای خام. همچنین resolverهای ضدتحریم و captive portal ممکن است پاسخ خصوصی مشروع بدهند؛ برای آن‌ها استثنای دامنه‌ای/حالت موقت لازم است، نه خاموشی دائم. `[ادعا-طراحی بر پایه‌ی منابع ۱۶،۱۷]`
- نام‌های محلی (`.lan`، ‏`home.arpa`) و reverse ‏(PTR خصوصی) هرگز به upstream نروند: `domain-needed` + ‏`bogus-priv` + دامنه‌ی محلی مشخص. `[تأییدشده]` منبع ۱۶ (الگوی split)

### جلوگیری از نشت (leak prevention)
چک‌لیست اجباری؛ هر مورد تست دارد (تسک ۶):
1. DHCP فقط IP روتر را به‌عنوان DNS بدهد (نه DNS ‏ISP، نه DNS ‏VPN به‌صورت مستقیم؛ وگرنه نام محلی و reverse می‌میرد). `[تأییدشده]` منبع ۱۶
2. ‏`peerdns=0` روی WAN و VPN؛ resolver ‏ISP/VPN خودکار وارد زنجیره نشود.
3. Intercept ‏پورت ۵۳ ‏(TCP+UDP، ‏IPv4+IPv6) از LAN به روتر؛ بستن ۸۵۳ ‏(TCP+UDP) خروجی مستقیم کلاینت‌ها. `[تأییدشده الگو]` منبع ۲۱
4. DoH کلاینت (مرورگر/اپ) با پورت بسته نمی‌شود: فهرست IP/دامنه‌ی DoH شناخته‌شده (فید `doh` ‏banIP یا لیست bypass ‏HaGeZi) + پاسخ NXDOMAIN به canary ‏`use-application-dns.net`. پوشش کامل ممکن نیست و نباید در UI ادعای «۱۰۰٪» شود. `[تأییدشده]` منبع ۲۱
5. IPv6: ‏RA ‏RDNSS فقط روتر؛ اگر IPv6 WAN نیست، AAAA و مسیر فرار v6 مدیریت شود؛ نشت کلاسیک از v6 است.
6. Android Private DNS (DoT) و DNS سخت‌کدشده‌ی IoT/TV با قانون ۳ و ۴ گرفته می‌شوند؛ بعضی دستگاه‌ها با DNS مسدود کلاً آفلاین حس می‌شوند → allowlist per-device لازم است.
7. **fallback خالی:** اگر upstream اصلی خوابید، fallback عمومیِ plain یعنی نشت بی‌صدا. یا fail-closed با پیام واضح، یا fallback رمزنگاری‌شده‌ی ازپیش‌تعریف‌شده؛ هرگز fallback پیش‌فرض سازنده. `[تأییدشده الگو]` منبع ۱۵
8. قطعی VPN: پرس‌وجوهای کلاس خارجی یا صبر/خطا (fail-closed) یا DoH مستقیم (fail-open)؛ انتخاب کاربر، پیش‌فرض fail-closed برای پروفایل حریم‌خصوصی و fail-open برای پروفایل «اینترنت همیشه».
9. خود روتر (NTP، به‌روزرسانی لیست، resolver سیستم) هم از همان سیاست عبور کند؛ نشت از خود روتر رایج‌ترین نشتِ فراموش‌شده است.

---

## ۶) ECS، کش، DNSSEC

### EDNS Client Subnet ‏(RFC 7871)
- ECS تکه‌ای از IP کلاینت (معمولاً /24) را به authoritative می‌فرستد تا CDN نزدیک‌تر انتخاب شود؛ هزینه‌اش لو رفتن زیرشبکه به شرکت‌هایی است که کاربر با آن‌ها طرف نیست. resolverهای حریم‌خصوصی‌محور (Cloudflare، Quad9، AdGuard DNS، Control D) ECS را پیش‌فرض خاموش نگه می‌دارند. `[تأییدشده]` منابع ۲۲،۲۳
- در HomeNet: خاموش پیش‌فرض (`edns_client_subnet.enabled=false` در AdGuard). استثنای موجه: مسیر مستقیم ایران با resolver خارجی که CDN را به کشور اشتباه می‌فرستد → ECS درشت و فقط همان مسیر. از داخل VPN، ECS یعنی افشای مکان واقعی و برگشت CDN به ایران؛ ممنوع. `[ادعا-طراحی]`
- توجه: وقتی upstream ‏Shecan/403 است، خودِ بازنویسی آن‌ها مکان را تعیین می‌کند و ECS بی‌معناست.

### کش
- اندازه: dnsmasq از ۱۵۰ به چند هزار رکورد (‏`cachesize` ‏۴۰۰۰–۱۰۰۰۰)؛ AdGuard پیش‌فرض ۴MB؛ Unbound ‏msg/rrset با نسبت ۱:۲ و بودجه‌ی واقعی ۲–۲٫۵×. `[تأییدشده/ادعا]` منابع ۱۲،۱۳،۱۴
- **optimistic / serve-stale:** پاسخ کهنه فوری + تازه‌سازی پس‌زمینه، روی لینک سلولار پرنوسان حس سرعت را زیاد می‌کند؛ سقف کهنگی (مثلاً ۱۲ ساعت) و استثنا برای دامنه‌های بانکی/پرداخت. Unbound ‏`serve-expired` و AdGuard ‏optimistic caching همین کار را می‌کنند. `[تأییدشده]` منابع ۱۱،۱۴
- **TTL clamp:** ‏`cache_ttl_min` بزرگ (مثلاً ۶۰۰ ثانیه) پرس‌وجو را کم می‌کند ولی failover ‏WAN/VPN و جابه‌جایی CDN را کهنه نگه می‌دارد؛ در HomeNet که multi-WAN است، min-TTL محافظه‌کارانه (۰ تا ۶۰) و **flush کش هنگام تعویض مسیر پیش‌فرض** لازم است. `[ادعا-طراحی]`
- negative caching کوتاه (NXDOMAIN ‏۶۰ ثانیه) تا دامنه‌ی تازه‌رفع‌فیلترشده گیر نکند؛ prefetch فقط در Unbound و فقط برای رکوردهای داغ.

### DNSSEC
- اعتبارسنجی باید **یک جا** انجام شود: یا Unbound، یا AdGuard، یا dnsmasq-full؛ اعتماد به بیت AD از upstream روی DoH یعنی اعتماد به resolver، نه اعتبارسنجی محلی. `[ادعا]`
- پیش‌نیاز پنهان: **ساعت درست**. روی مودم بدون RTC، بعد از boot تا NTP sync نشود اعتبارسنجی می‌خوابد؛ ترتیب boot ‏(NTP با IP ثابت → DNSSEC) و رفتار degraded باید طراحی شود. `[ادعا]`
- در ایران: دامنه‌ی امضاشده‌ی فیلترشده با پاسخ جعلی `10.10.34.x` در اعتبارسنجی رد می‌شود (SERVFAIL) که از نظر امنیتی درست و از نظر UX نیازمند پیام «فیلتر شد» است. دامنه‌های بدون امضا (بخش بزرگی از وب) از DNSSEC سودی نمی‌برند؛ DNSSEC جای DoH را نمی‌گیرد (محرمانگی نمی‌دهد، فقط اصالت). `[ادعا]`
- ‏`harden-dnssec-stripped`، ‏qname minimisation و aggressive NSEC در Unbound الگوی مرجع‌اند. `[تأییدشده]` منبع ۱۱

---

## ۷) بودجه‌ی RAM/CPU/فلش برای کلاس T750

`[نامشخص]` RAM و فلش واقعی D5H-EA62 و X28 در منابع عمومی پیدا نشد؛ یک پست شبکه‌ی اجتماعی برای X28 عبارت مبهم «8GB ROM/RAM» دارد که قابل اتکا نیست. **هیچ بودجه‌ای بر اساس آن بسته نشود**؛ اولین تسک کدنویس اندازه‌گیری روی دستگاه است. تا آن روز، طراحی با فرض محافظه‌کارانه‌ی **۲۵۶MB ‏RAM کل** و ارتقای خودکار پروفایل بعد از اندازه‌گیری:

| پروفایل (RAM کل دستگاه) | موتور | سقف رکورد blocklist | کش DNS | لاگ پرس‌وجو |
|---|---|---|---|---|
| ≤۲۵۶MB | dnsmasq + https-dns-proxy/stubby (یا SmartDNS) | ≤۱۵۰هزار | dnsmasq ‏۴–۱۰هزار رکورد | خاموش |
| ۵۱۲MB | همان، یا SmartDNS کامل | ≤۳۵۰هزار | + serve-stale | خاموش/۲۴ ساعت روی tmpfs با سقف |
| ≥۱GB | AdGuard اختیاری مجاز | ≤۵۰۰هزار با پایش اوج refresh | AdGuard ‏۱۶–۳۲MB | کوتاه، چرخشی، هرگز روی فلش بدون سقف |

قواعد سخت:
- اوج refresh ملاک است نه RSS پایدار؛ تست پذیرش باید refresh هم‌زمان با ترافیک واقعی و دانلود 5G باشد و OOM-killer نباید هیچ سرویسی را بکشد.
- `/var` در OpenWrt معمولاً tmpfs است: لاگ/آمار/لیست AdGuard آنجا یعنی مصرف RAM و حذف بعد از reboot. `[تأییدشده]` منابع ۳،۴ مسیر داده باید آگاهانه روی فلش با سقف نوشتن (فرسایش) یا tmpfs با سقف حجم باشد.
- باینری Go ‏(AdGuard) و QUIC ‏userspace روی CPU مشترک مودم/Wi-Fi؛ بنچمارک باید زیر بار iperf + ‏Wi-Fi انجام شود، نه روتر خالی. `[ادعا]`
- کرنل 4.19: وجود nftables/nftset در برابر iptables/ipset، پشتیبانی dnsmasq از nftset (از ۲٫۸۷) و ماژول‌های TPROXY/fwmark باید روی بیلد واقعی بررسی شود؛ فرض OpenWrt مدرن (fw4/nftables) روی vendor kernel معتبر نیست. `[ادعا]`

---

## ۸) ریسک‌ها و ضدالگوها

- **«همه‌چیز روشن»:** AdGuard + Unbound بازگشتی + TIF کامل + DoQ + ECS + لاگ ۹۰ روزه روی مودم سلولار = OOM و DNS کند؛ هر قابلیت پروفایل و سقف دارد.
- **fastest-IP ‏SmartDNS پیش‌فرض:** یک IP برمی‌گرداند و انتخاب کلاینت/Happy Eyeballs را حذف می‌کند؛ probing ‏ping روی سلولار هم ترافیک و هم بیداری رادیو می‌سازد؛ و اگر از WAN اشتباه سنجیده شود، برای مسیر VPN بدترین IP را انتخاب می‌کند.
- **اعتماد به شمار رکورد ثابت لیست‌ها** در UI/مستندات؛ لیست‌ها روزانه عوض می‌شوند.
- **پیش‌فرض‌کردن Shecan/403 برای همه:** بازنویسی پاسخ و عبور ترافیک از پروکسی ثالث، بدون رضایت صریح کاربر، هم حریم‌خصوصی و هم اعتماد را می‌شکند.
- **ادعای «بدون نشت ۱۰۰٪»:** DoH داخل اپ و DNS-over-... همیشه راه فرار دارد؛ ادعای صادقانه: «نشتی‌های شناخته‌شده بسته و قابل تست‌اند».
- **لاگ پرس‌وجو:** حساس‌ترین داده‌ی خانه است؛ پیش‌فرض خاموش، نگهداری کوتاه، و هرگز ارسال به بیرون.

---

## ۹) تسک‌های کدنویس + معیار پذیرش

> ترتیب اجرا مهم است؛ تسک ۱ پیش‌نیاز بودجه‌ی بقیه است. هیچ تسکی نیازمند تماس با سخت‌افزار از طرف بَرده نیست؛ اندازه‌گیری‌ها روی دستگاه توسط تیم انجام و نتیجه ثبت می‌شود.

### تسک ۱ — اندازه‌گیری مبنای D5H/X28
ثبت RAM کل/آزاد، فلش آزاد، نسخه‌ی dnsmasq و بیلد آن (full یا نه)، وجود nftables/ipset/fwmark/TPROXY، و RSS هر سرویس در حالت بی‌بار و زیر بار.
- **پذیرش:** جدول اندازه‌گیری برای هر دو دستگاه در ریپو ثبت شده؛ پروفایل پیش‌فرض بر اساس عدد واقعی انتخاب شده، نه حدس؛ اگر RAM ≤۲۵۶MB بود AdGuard از پیش‌فرض حذف است.

### تسک ۲ — زنجیره‌ی پیش‌فرض dnsmasq + upstream رمزنگاری‌شده
dnsmasq جلو (DHCP فقط روتر، `domain-needed`، ‏`bogus-priv`، ‏`rebind_protection=1`، ‏`peerdns=0`) و https-dns-proxy ‏(DoH، ‏IP-based bootstrap) یا stubby ‏(DoT) روی loopback؛ fallback خالی.
- **پذیرش:** ‏`dig` از کلاینت LAN برای دامنه‌ی خارجی موفق؛ روی WAN هیچ پرس‌وجوی plain ‏53 دیده نمی‌شود (tcpdump)؛ قطع upstream خطای واضح می‌دهد و به plain برنمی‌گردد؛ نام محلی و PTR خصوصی بدون رفتن به WAN حل می‌شوند.

### تسک ۳ — blocklist سبک با سقف و rollback
PersianBlockerAds-Domains + HaGeZi Light/Pro-mini به فرمت dnsmasq؛ سقف رکورد پروفایل؛ به‌روزرسانی اتمیک با بررسی حداقل خط، نسخه‌ی قبلی و rollback؛ allowlist کاربر با اثر فوری.
- **پذیرش:** دامنه‌ی نمونه‌ی فارسی (مثلاً `yektanet.com`) مسدود و دامنه‌ی بانکی/دولتی نمونه آزاد است؛ refresh زیر بار ترافیک OOM نمی‌دهد و DNS در طول refresh پاسخ می‌دهد؛ دانلود خراب/ناقص لیست قبلی را نگه می‌دارد؛ شمار رکورد واقعی در UI نمایش داده می‌شود.

### تسک ۴ — Split DNS سه‌کلاسه با egress پین‌شده
کلاس ایران-مستقیم (`.ir` + فهرست دامنه‌ی ایرانی تبدیل‌شده از Iran-clash-rules/Iran Hosted Domains)، خارجی-VPN، تحریمی (VPN یا Shecan/403 با انتخاب صریح)؛ fwmark/policy-routing برای سوکت upstream هر کلاس.
- **پذیرش:** با VPN روشن، پرس‌وجوی `.ir` از WAN مستقیم و پرس‌وجوی خارجی فقط از تونل دیده می‌شود (tcpdump هر دو سمت)؛ قطع VPN طبق سیاست fail-closed/fail-open رفتار می‌کند و نشت خاموش ندارد؛ حالت شبکه‌ی ملی: دامنه‌ی داخلی حل می‌شود و خارجی timeout سریع و پیام‌دار می‌دهد، نه hang طولانی.

### تسک ۵ — SmartDNS به‌عنوان upstream جایگزین (آزمایشی)
SmartDNS با shunt و DoH/DoT (DoQ فقط پرچم آزمایشی)، `speed-check-mode none` پیش‌فرض، nftset/ipset برای policy routing؛ جبران rebinding در dnsmasq جلو.
- **پذیرش:** مقایسه‌ی A/B با تسک ۲ روی همان دستگاه: latency میانه و p95، ‏RSS، ‏CPU زیر بار؛ fastest-IP فقط وقتی فعال می‌شود که بهبود اندازه‌گیری‌شده بدون شکست CDN/IPv6 نشان داده شود؛ پاسخ خصوصی جعلی (rebinding تستی) رد می‌شود.

### تسک ۶ — بستن نشت کلاینت
Intercept ‏53 ‏(v4/v6)، بستن 853 خروجی کلاینت، فهرست DoH شناخته‌شده + canary ‏`use-application-dns.net`، ‏RDNSS فقط روتر، allowlist per-device.
- **پذیرش:** کلاینت با DNS دستی 8.8.8.8 و Android Private DNS و مرورگر DoH‌دار تست شده و نتیجه (بسته/عبورکرده) صادقانه ثبت است؛ دستگاه allowlist‌شده کار می‌کند؛ IPv6 نشت ندارد.

### تسک ۷ — کش، ECS، DNSSEC و ساعت
یک لایه‌ی کش اصلی؛ serve-stale/optimistic با سقف؛ flush کش هنگام تعویض WAN/VPN؛ ECS خاموش پیش‌فرض و opt-in فقط مسیر مستقیم؛ اعتبارسنجی DNSSEC در یک لایه با ترتیب boot ‏NTP→DNSSEC.
- **پذیرش:** ‏`dnssec-failed.org` ‏SERVFAIL و دامنه‌ی امضاشده‌ی سالم پاسخ معتبر می‌دهد؛ بعد از reboot بدون NTP، DNS به حالت degraded مشخص می‌رود نه شکست کامل؛ تعویض VPN پاسخ کهنه‌ی مسیر قبلی را نگه نمی‌دارد؛ ECS در پرس‌وجوی خروجی VPN دیده نمی‌شود.

### تسک ۸ — پروفایل اختیاری AdGuard (مشروط به تسک ۱)
AdGuard روی 53 و dnsmasq روی 54 برای reverse/محلی؛ سقف لیست پروفایل، `GOMEMLIMIT/GOGC`، لاگ خاموش یا کوتاه با سقف tmpfs، مسیر داده‌ی آگاهانه.
- **پذیرش:** refresh بزرگ‌ترین لیست مجاز زیر بار، بدون OOM و بدون قطعی DNS؛ RSS پایدار و اوج هر دو ثبت شده؛ حذف AdGuard و برگشت به معماری A با یک اقدام ممکن است.

### تسک ۹ — تشخیص فیلتر و UX فارسی
تشخیص پاسخ `10.10.34.x` و SERVFAIL ‏DNSSEC به‌عنوان «احتمالاً فیلتر شده» با پیشنهاد اقدام (VPN/Shecan)؛ وضعیت هر کلاس دامنه و upstream فعال در داشبورد فارسی/انگلیسی.
- **پذیرش:** دامنه‌ی فیلترشده‌ی نمونه پیام فارسی درست می‌دهد، نه خطای خام؛ کاربر می‌بیند هر کلاس از کدام مسیر حل می‌شود؛ هیچ ادعای «بدون نشت ۱۰۰٪» در UI نیست.

---

## ۱۰) منابع

1. AdGuard Home Next-Gen — تحلیل حافظه‌ی NetworkRule و اوج rebuild: https://blog.bosscher.ch/posts/adguard_home_next_gen/
2. ‏OOM ‏AdGuard روی OpenWrt هنگام refresh و اندازه‌گیری اوج: https://www.bigiron.cc/guides/adguard-home-oom-on-openwrt-after-filter-updates
3. نصب AdGuard روی OpenWrt، نیاز RAM/فضا و الگوی dnsmasq روی پورت ۵۴: https://aiot.io.vn/en/serial/openwrt/huong-dan-cai-dat-adguardhome-truc-tiep-len-openwrt/
4. مقایسه‌ی adblock / adblock-fast / AdGuard و راهنمای RAM: https://openwrtguide.com/posts/openwrt-adblock-adblock-fast-adguard-home-banip/
5. مقایسه‌ی DoH/DoT/DoQ/DNSCrypt/ODoH: https://www.dnsium.com/blog/which-encrypted-dns-protocol-to-choose
6. DNS رمزنگاری‌شده روی OpenWrt و پکیج‌ها: https://www.eduspotlite.com/2026/10/configuring-encrypted-dns-and-privacy.html
7. راهنمای پروتکل‌ها و RFCها: https://tools.yiteai.com/hi/tools/dns-encryption-guide
8. ‏dnsmasq فقط plain است؛ الگوی proxy روی loopback و تعامل با VPN: https://docs.dial0ut.org/guide/dns/
9. Iran-clash-rules و دسته‌های ir/ads و منابع آن: https://raw.githubusercontent.com/mahditaqipour/Iran-clash-rules/main/README.md
10. SmartDNS — قابلیت‌ها، fastest IP، کش و پروتکل‌ها: https://opensourcedex.com/tool/smartdns و https://deepwiki.com/pymumu/smartdns/1.1-key-features و https://www.linuxlinks.com/smartdns-local-dns-server/
11. Unbound بازگشتی پشت AdGuard روی روتر OpenWrt، کش و DNSSEC: https://erfi.dev/guides/unbound-agh-mt3000/
12. Unbound — اندازه‌ی کش و مصرف واقعی: https://usavps.com/guides/unbound-dns-resolver/ و https://itnotes.dev/how-to-deploy-a-recursive-dns-server-with-unbound-on-linux-caching-dnssec-and-domain-blocking/
13. هزینه‌ی RAM ‏resolver روی روتر و کش ۱۵۰ رکوردی dnsmasq: https://www.hvr.biz/articles/topic.php?slug=the-hidden-cost-of-recursive-dns-why-your-home-router-s-dns
14. تنظیمات AdGuard: کش optimistic، ‏NXDOMAIN، ‏TTL پاسخ مسدود: https://craftmycloud.de/en/docs/0500-applications/0507-adguard-home-howto/
15. Unbound پشت AdGuard: ‏`private-address`، ‏fallback خالی، تک‌کش: https://blog.cyberfront.org/index.php/2026/12/21/debian-unbound-behind-adguard/
16. Split DNS و rebinding در OpenWrt/dnsmasq ‏(`rebind_domain`، ‏`noresolv`، ‏DHCP option 6): https://fvpn.net/en/blog/openwrt-vpn-dnsmasq/
17. فیلترینگ DNS ایران، `10.10.34.x` و resolverهای ضدتحریم: https://globaldnschecker.com/iran-dns-servers و https://atlas.maronix.net/articles/internet-censorship-in-iran/
18. Shecan/403/Radar، ‏DoH مبتنی بر IP و Split در شبکه‌ی ملی: https://ghourchiani.ir/projects/cargo-rust-network-ir
19. adblock-lean و بودجه‌ی رکورد بر اساس RAM روتر: https://forum.openwrt.org/t/adblock-lean-set-up-adblock-using-dnsmasq-blocklist/157076?page=51
20. سطوح و اندازه‌های HaGeZi: https://grasppy.com/radar/repo/hagezi/dns-blocklists/ و https://www.ithub.directory/blog/best-open-source-network-wide-ad-blockers
21. بستن DoT/DoQ و DoH شناخته‌شده و intercept پورت ۵۳ در OpenWrt: https://forum.openwrt.org/t/adblock-in-openwrt/246667/22 و https://forum.openwrt.org/t/prevent-dns-sharing-between-interfaces/239181/3
22. ECS و حریم‌خصوصی: https://www.dnsium.com/blog/edns-client-subnet-privacy
23. resolverهای بدون ECS و بدون لاگ: https://www.testsdns.com/best-dns-for-privacy
24. PersianBlocker (قانون مرورگر و نسخه‌ی دامنه‌ای): https://cdn.jsdelivr.net/gh/MasterKia/PersianBlocker@master/PersianBlockerAds.txt و https://cdn.jsdelivr.net/gh/MasterKia/PersianBlocker@master/PersianBlockerAds-Domains.txt
25. مشخصات عمومی D5H/T750 از سازنده (بدون RAM/فلش): https://www.greenpacket.com/smart-devices/5g

> یادداشت منبع: بخشی از منابع وبلاگ/فروم‌اند و برچسب `[ادعا]` گرفته‌اند؛ اعداد RAM لیست و شمار رکوردها بین تاریخ‌ها تغییر می‌کنند و ملاک نهایی، اندازه‌گیری تسک ۱ و ۳ روی D5H/X28 واقعی است.
