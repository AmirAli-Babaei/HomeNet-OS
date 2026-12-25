# مرز پروتکل‌های پروکسی ۲۰۲۶ — پژوهش دور ۵، موضوع ۴

> **HomeNet OS — Research Round 5 / Topic 4: Proxy Protocol Frontier 2026**
> تاریخ تدوین: ۲۰۲۶-۱۲-۲۶ (Asia/Tehran) · نوع: پژوهش فقط، بدون تغییر GitHub/سخت‌افزار
> معماری مبنا: `sing-box` هستهٔ پیش‌فرض + `Xray` سایدکار برای XHTTP؛ sing-box رسمی XHTTP ندارد، Xray بومی Hysteria2/TUIC کلاینت ندارد (با اصلاحیهٔ §۲.۲).
> بستر: سانسور ایران (TIC/NIN، DPI، SNI، فیلترینگ/کندسازی انتخابی) + درس‌های GFW چین و TSPU روسیه.

---

## ۰. روش و سطح اطمینان

هر ادعا با یکی از برچسب‌ها مشخص شده است:

- **[تأییدشده]** — در مستندات رسمی/کد منبع/مقالهٔ داوری‌شده یا چند منبع مستقل هم‌سو دیده شد.
- **[گزارش‌شده]** — گزارش میدانی/وبلاگ/ایssue معتبر، اما اندازه‌گیری مستقل عمومی ندارد.
- **[ادعا]** — ادعای فروشنده/جامعه بدون اندازه‌گیری قابل بازتولید؛ نباید مبنای تصمیم معماری شود.
- **[استنتاج]** — نتیجه‌گیری این سند از شواهد بالا برای HomeNet؛ نیازمند آزمون روی سخت‌افزار هدف.

**هشدار نسخه:** این حوزه ماهانه جابه‌جا می‌شود. منابع بازیابی‌شده عمدتاً وضعیت اواخر ۲۰۲۶ را توصیف می‌کنند (sing-box 1.14.x، Xray v26.x، mihomo 1.19.x، Hysteria 2.13/2.14، AmneziaWG 3.1). هر ماتریس بدون پین نسخه، ظرف چند ماه دروغ می‌شود؛ پس در HomeNet نسخهٔ هسته‌ها باید پین و ماتریس با تست خودکار بازتولید شود (§۹، تسک T1).

**محدودیت صادقانه:** هیچ اندازه‌گیری مستقلی از «نرخ موفقیت هر پروتکل از داخل ایران به تفکیک ISP» در منابع عمومی یافت نشد؛ یک منبع تجاری صریحاً همین را اعتراف می‌کند [تأییدشده]. بنابراین رتبه‌بندی‌های زیر از طراحی پروتکل + شواهد GFW/روسیه + گزارش‌های ایران استنتاج شده‌اند، نه از بنچمارک ایرانی. HomeNet باید تله‌متری موفقیت اتصال خودش را (بدون نشت حریم خصوصی) بسازد.

---

## ۱. خلاصهٔ اجرایی

1. **معماری فعلی (sing-box پیش‌فرض + Xray سایدکار XHTTP) همچنان درست است** [استنتاج]، اما دلیلش در ۲۰۲۶ عوض شده: دیگر فقط «XHTTP فقط در Xray است» نیست؛ **شکست سازگاری REALITY پساکوانتومی** است. از Xray v26.9.8 (۸ سپتامبر ۲۰۲۶) سرور REALITY کلاینتی را که ClientHello آن key-share هیبریدی `X25519MLKEM768` پیش از X25519 ندارد، رد می‌کند و sing-box رسمی آن key-share را حذف می‌کند؛ نتیجه: `reality verification failed` برای کلاینت sing-box به سرور Xray جدید [تأییدشده]. یعنی حتی VLESS+REALITY ساده هم دیگر بین دو هسته تضمین‌شده نیست. سایدکار Xray از «قابلیت اضافه» به «بیمهٔ سازگاری» تبدیل شده است.
2. **mihomo دیگر عقب نیست:** mihomo 1.19.x کلاینت XHTTP، REALITY (با opt-in برای MLKEM)، Hysteria2، TUIC، AnyTLS، ShadowTLS و AmneziaWG تا 3.1 دارد و Naive در خط alpha/پس از 1.19.35 آمده است [تأییدشده/گزارش‌شده]. پس mihomo رقیب جدی «تک‌هسته» است؛ اما مدل Clash/provider و سابقهٔ روتر آن با مدل TUN/route-action sing-box فرق دارد و تعویض هستهٔ پیش‌فرض بدون PoC روی ARM ضعیف توجیه ندارد [استنتاج].
3. **هیچ پروتکلی برندهٔ مطلق نیست؛ تنوع ترابری برنده است.** DPI مدرن چهار سلاح دارد: فیلتر SNI (حتی داخل QUIC)، اثر انگشت TLS/QUIC (JA3/JA4 و فراتر)، تحلیل آماری/ML جریان (TLS-in-TLS، آنتروپی، اندازه/زمان‌بندی)، و پروب فعال + مسدودسازی IP/ASN و کندسازی حجمی. هر پروتکل فقط زیرمجموعه‌ای را خنثی می‌کند [تأییدشده].
4. **QUIC دیگر پناهگاه نیست:** از ۷ آوریل ۲۰۲۴ GFW بسته‌های QUIC Initial را در مقیاس ملی رمزگشایی و SNI را استخراج و مسدود می‌کند (USENIX Security 2025) [تأییدشده]. کلید Initial برای هر ناظری قابل استخراج است؛ این نقص ساختاری است نه باگ. Hysteria2/TUIC از «روی QUIC بودن» هیچ مصونیتی نمی‌گیرند؛ SNI بیرونی بی‌خطر + SNI-slicing (در quic-go از مه ۲۰۲۵، رسیده به sing-box/Xray/Hysteria) لازم است.
5. **Domain fronting کلاسیک مرده است** [تأییدشده]: Cloudflare ۲۰۱۵، Google/Amazon ۲۰۱۸، Azure ۲۰۲۲–۲۰۲۴، Fastly ۲۰۲۴ ناهمخوانی SNI/Host را بستند. جانشین عملی آن REALITY/ShadowTLS (قرض‌گرفتن handshake سایت واقعی روی سرور خودت) است، نه fronting روی CDN دیگران. **ECH** جانشین جزئی و شکننده است: در ایران گزارش شده که IRGFW کوئری DNS رکورد HTTPS (کلید ECH) را مسدود می‌کند تا کلاینت اصلاً کلید را نگیرد [گزارش‌شده، MahsaNet/IRGFW نوامبر ۲۰۲۶]؛ در روسیه از نوامبر ۲۰۲۴ ترکیب `cloudflare-ech.com` + افزونهٔ ECH دراپ می‌شود [گزارش‌شده]. ECH را نباید ستون معماری کرد؛ فقط لایهٔ فرصت‌طلبانه.
6. **ایران در ۲۰۲۶ به‌سمت whitelist/کندسازی رفته، نه فقط بلاک:** گزارش IRGFW نوامبر ۲۰۲۶: تروتل Cloudflare روی همهٔ ISPها، تروتل IPهای هاستینگ خاکستری (Hetzner/OVH) پس از ~۱۰ بسته، بلاک دوبارهٔ TLS fragmentation از ۲ نوامبر، مسدودسازی پیشوندهای Hetzner/OVH از ۱۳ نوامبر؛ اثر انگشت uTLS به‌ندرت بلاک شد (فقط iOS قدیمی روی MTN) و هیچ اثر انگشت Chrome بلاک نشد [گزارش‌شده]. نتیجهٔ عملی: **انتخاب IP/ASN و تنوع مسیر WAN به اندازهٔ انتخاب پروتکل مهم است** — و این دقیقاً نقطهٔ قوت HomeNet (multi-WAN) است.
7. **NaiveProxy بهترین داستان پسیو را روی کاغذ دارد** (پشتهٔ واقعی Chromium، padding) اما outbound آن در sing-box به پلتفرم‌های خاص و `libcronet` وابسته است (از 1.13.0؛ Apple/Android/Windows و برخی Linux) و inbound sing-box مقاومت پروب مرجع Caddy را ندارد [تأییدشده]. روی ARM ضعیف روتر، cronet هزینهٔ حجم/CPU دارد؛ گزینهٔ tier-2/3 است نه پیش‌فرض.
8. **AmneziaWG به 3.1 رسیده** (اوت ۲۰۲۶، پاسخ به بلاک روسیه) با هدر پویا، padding همهٔ انواع بسته، بسته‌های تقلید QUIC/DNS (I1–I5) و تغییر آماری اندازه/توالی/زمان‌بندی [تأییدشده از مستندات Amnezia]. اما پشتیبانی کلاینت باریک است: mihomo (تا 3.1)، فورک‌های sing-box (sing-box-lx/podkop-engine)، اپ Amnezia؛ sing-box/Xray رسمی ندارند [تأییدشده]. برای HomeNet یعنی سایدکار سوم یا پذیرش mihomo برای آن مسیر؛ فقط به‌عنوان پشتیبان UDP.
9. **هزینهٔ CPU روی ARM ضعیف:** QUIC در user-space (Hysteria2/TUIC) ذاتاً از TCP کرنلی گران‌تر است و مستندات Hysteria هشدار می‌دهند دستگاه کم‌توان گلوگاه می‌شود [تأییدشده]. gVisor در sing-box و process-routing هزینهٔ شناخته‌شده دارند و با کانفیگ قابل اجتناب‌اند [گزارش‌شده]. بنچمارک‌های عمومی قابل تعمیم به D5H-EA62 نیستند؛ اعداد موجود (مثلاً ~۸۴۳ Mbps AnyTLS و ~۹۹۵ Mbps REALITY-Vision روی IPQ8074 چهار هسته‌ای Cortex-A53 با TPROXY) فقط سقف آزمایشگاهی‌اند [گزارش‌شده]. HomeNet باید بودجهٔ CPU/GB خودش را روی سخت‌افزار هدف اندازه بگیرد (§۸).
10. **توصیهٔ tier برای HomeNet** (§۷): Tier-1 پیش‌فرض: VLESS+REALITY+Vision (TCP/RAW) از sing-box + Hysteria2 (UDP/QUIC) از sing-box؛ Tier-1 سایدکار: VLESS+XHTTP+REALITY و XHTTP+TLS/CDN از Xray؛ Tier-2: AnyTLS+REALITY/TLS، ShadowTLSv3+SS2022، TUIC؛ Tier-3 فرصت‌طلبانه: NaiveProxy، AmneziaWG، ECH، WebSocket/HTTPUpgrade+TLS+CDN (سازگاری)، Tor/WebTunnel و DNS tunnel فقط اضطراری.

---

## ۲. اصلاحیه‌های مهم نسبت به فرض‌های رایج

### ۲.۱ «REALITY بین همهٔ هسته‌ها یکی است» — دیگر نه [تأییدشده]
- کامیت XTLS/REALITY در ۸ سپتامبر ۲۰۲۶: سرور ClientHello فاقد `X25519MLKEM768` (code point 4588) پیش از X25519 را کلاینت REALITY نمی‌داند و بی‌صدا به dest واقعی fallback می‌کند؛ کلاینت خطای verification می‌بیند.
- همهٔ ریلیزهای Xray از v26.9.8 تا v26.10.10 این را دارند. sing-box 1.14.3 (۹ اکتبر ۲۰۲۶) هنوز key-share را از `supported_groups` و `key_share` حذف می‌کند؛ issue #4520 از ۱۱ سپتامبر باز بوده و فیکس روی فورک شخصی مانده بود (در زمان بررسی منبع).
- mihomo آن را opt-in کرده (`support-x25519mlkem768`) چون با سرور قدیمی REALITY درست کار نمی‌کند.
- فورک‌ها (sing-box-lx، Hiddify، podkop-engine) آن را ارسال می‌کنند؛ ClientHello هیبریدی ~۱٫۷KB و دو سگمنت TCP می‌شود — روی شبکه‌ای که سگمنت دوم را می‌اندازد، خودِ این یک امضای رفتاری/نقطهٔ شکست است و `record_fragment`/`key_share: classical` برای سرور قدیمی لازم می‌شود [گزارش‌شده].
- امضای پساکوانتومی REALITY (`pqv`/ML-DSA-65) و `spiderX` مکانیزم دیگری‌اند و در sing-box نیستند [گزارش‌شده].

**پیامد HomeNet:** مسیریابی «هر REALITY به sing-box» خطرناک است. یا نسخهٔ سرور مقصد باید شناخته شود، یا REALITY ناشناس به سایدکار Xray برود، یا فورک sing-box با PQ پذیرفته شود (هزینهٔ نگهداری فورک). این تصمیم باید صریح و تست‌شده باشد، نه ضمنی.

### ۲.۲ «Xray اصلاً Hysteria2 ندارد» — نیمه‌درست [گزارش‌شده]
منابع اواخر ۲۰۲۶ می‌گویند Xray v26 سمت **سرور** پروتکل `hysteria` نسخهٔ ۲ را دارد ولی **کلاینت/outbound** Hysteria2 ندارد؛ کلاینت Hysteria2 یعنی sing-box/mihomo/Happ. همچنین transportهای `hysteria` و `masque` در Xray TLS می‌خواهند و REALITY نمی‌پذیرند. برای HomeNet که عمدتاً کلاینت/گیت‌وی است، نتیجه عوض نمی‌شود: Hysteria2/TUIC از sing-box (یا mihomo)، نه Xray. اما در مستندات محصول نباید نوشت «Xray هیچ Hysteria2 ندارد»؛ دقیقش «outbound ندارد».

### ۲.۳ «sing-box XHTTP ندارد» — رسمی بله، اکوسیستم نه [تأییدشده]
sing-box رسمی (تا 1.14.4) در فهرست transportهای V2Ray خود HTTP/WebSocket/QUIC/gRPC/HTTPUpgrade دارد و XHTTP/mKCP ندارد؛ لینک `type=xhttp` در آن بالا نمی‌آید. اما فورک‌های فعال (sing-box-lx با build tag `with_xhttp`، Karing با هستهٔ خودش، podkop-engine، Hiddify) XHTTP همهٔ modeها + VLESS `encryption` پساکوانتومی (`mlkem768x25519plus`) + AmneziaWG را اضافه کرده‌اند و ادعای اعتبارسنجی زنده علیه سرور Xray دارند [گزارش‌شده]. پذیرش فورک یعنی پذیرش چرخهٔ merge بالادست و ریسک امنیتی؛ برای HomeNet فقط با معیار خروج روشن (§۹، T8).

### ۲.۴ «mihomo XHTTP ندارد» — قدیمی است [تأییدشده]
mihomo 1.19.28/1.19.34 در بررسی ۱۸ نوامبر ۲۰۲۶ روی XHTTP وصل شده‌اند؛ ماتریس‌های قدیمی‌تر (که XHTTP را «انحصاری Xray» می‌دانستند) منسوخ‌اند. همین‌طور dae بالادستی XHTTP ندارد ولی فورک‌های Rust آن (DaeNext/honk) XHTTP H2 را دارند — dae را نباید با فورک‌هایش یکی گرفت.

---

## ۳. مدل تهدید: DPI در ۲۰۲۶ چه می‌بیند؟

| خانوادهٔ تشخیص | سازوکار | چه پروتکل‌هایی را می‌زند | دفاع شناخته‌شده |
|---|---|---|---|
| SNI فیلترینگ TCP | خواندن SNI در ClientHello، RST/دراپ | هر TLS با SNI بلاک‌شده؛ Trojan/VLESS-TLS با دامنهٔ بد | SNI سایت واقعیِ باز (REALITY/ShadowTLS)، CDN، ECH (شکننده) |
| SNI فیلترینگ QUIC | رمزگشایی Initial (کلید قابل استخراج)، استخراج SNI، دراپ UDP فلو | Hysteria2/TUIC/MASQUE با SNI بلاک‌شده؛ نمونه: `v2.hysteria.network`، زیردامنهٔ MASQUE وارپ | SNI بیرونی بی‌خطر، SNI-slicing، تکه‌تکه‌کردن Initial، ECH پشت SNI باز |
| اثر انگشت handshake | JA3/JA4، ترتیب افزونه‌ها، QUIC transport params، اندازهٔ ClientHello | کلاینت Go خام، uTLS قدیمی/ناقص، QUIC غیرمرورگری | uTLS به‌روز (Chrome واقعی)، NaiveProxy (Chromium واقعی)، Hysteria2 با اثر انگشت Chrome QUIC از 2.11 |
| TLS-in-TLS | توزیع اندازهٔ رکوردهای TLS داخلی داخل TLS بیرونی | Trojan، VLESS-TLS بدون padding، AnyTLS بدون scheme | Vision padding، AnyTLS padding scheme، Naive padding، XHTTP |
| آنتروپی/کاملاً رمزنگاری‌شده | اولین بسته‌ها کاملاً تصادفی، بدون ساختار TLS | Shadowsocks خام، VMess قدیمی، Salamander بدون پوشش | پیچیدن در TLS واقعی (ShadowTLS/REALITY)، یا پذیرش ریسک |
| پروب فعال | اتصال به IP مشکوک، replay، handshake جعلی | SS خام (replay)، Trojan، سرورهای بدون fallback | REALITY/ShadowTLS: پروب به سایت واقعی می‌رسد؛ SS2022: فیلتر replay با timestamp/salt |
| آماری/ML جریان | اندازه/جهت/زمان‌بندی بسته‌ها، حجم و مدت فلو، نسبت آپ/دان | همه، به‌ویژه تونل تک‌فلوی پرحجم به IP هاستینگ | مالتی‌پلکس/چند فلو، padding محدود، تنوع IP/WAN، عدم تمرکز حجم |
| IP/ASN و حجم | بلاک/تروتل پیشوند هاستینگ، تروتل پس از N بسته یا حجم | هر پروتکل روی Hetzner/OVH و مشابه در ایران/روسیه | IP تمیز/مسکونی‌تر، CDN، چرخش endpoint، multi-WAN |
| whitelist پروتکل | فقط 53/80/443 و TCP؛ UDP/ICMP بسته در بحران | همهٔ UDPها (Hysteria2/TUIC/WG/AWG) | مسیر TCP/443 همیشه آماده؛ UDP فقط شتاب‌دهنده، نه تنها مسیر |

نکتهٔ ایران [گزارش‌شده]: در نوامبر ۲۰۲۶ بلاک اثر انگشت نادر بود ولی تروتل Cloudflare و IP خاکستری فراگیر؛ TLS fragmentation دوباره بلاک شد؛ ECH با بلاک DNS رکورد HTTPS خنثی شد. یعنی در ایران امروز، **«کجا وصل می‌شوی» (IP/ASN/CDN) و «چقدر حجم می‌کشی» دست‌کم هم‌وزن «با چه پروتکلی» است.**

نکتهٔ GFW [تأییدشده]: فیلتر QUIC فقط اولین دیتاگرام فلوی جدید را می‌بیند، srcPort ≤ dstPort را رد می‌کند، Initial تکه‌تکه را بازسازی نمی‌کند و زیر بار محاسباتی ضعیف می‌شود؛ فهرست بلاک QUIC جدا و ~۶۰٪ فهرست DNS است. این‌ها فرصت‌های دورزدن‌اند، اما تکیه بر باگ پیاده‌سازی سانسورچی، استراتژی محصول نیست؛ فقط لایهٔ اضافه.

---

## ۴. بررسی تک‌تک پروتکل‌ها

### ۴.۱ VLESS + REALITY (+ Vision) — ستون TCP
- **چیست:** VLESS پروتکل پروکسی سبک است؛ REALITY لایهٔ امنیتی است که handshake TLS سایت واقعی ثالث را قرض می‌گیرد؛ بدون دامنه/گواهی خودت. پروب فعال به همان سایت واقعی می‌رسد [تأییدشده]. Vision (`xtls-rprx-vision`) فقط روی RAW/TCP کار می‌کند و handshake داخلی را پد می‌کند تا TLS-in-TLS کمتر دیده شود.
- **نقاط قوت:** بدون دامنه، مقاومت پروب قوی، پوشش کلاینت تقریباً همگانی، TCP/443 از whitelist رد می‌شود.
- **نقاط ضعف:** (۱) ناسازگاری PQ بالا (§۲.۱)؛ (۲) ناهمخوانی IP مقصد با SNI (IP تو، دامنهٔ دیگری) و اثر انگشت NewSessionTicket پس از handshake به‌عنوان ضعف مستند [گزارش‌شده]؛ (۳) روی IP هاستینگ خاکستری در ایران/روسیه تروتل حجمی می‌خورد هرچقدر هم تمیز باشد [گزارش‌شده]؛ (۴) از CDN رد نمی‌شود.
- **هزینه:** TCP کرنلی + رمزنگاری؛ روی ARM ضعیف از ارزان‌ترین مسیرهای امن است [استنتاج]. ClientHello هیبریدی PQ بزرگ‌تر و دوسگمنتی است.
- **حکم HomeNet:** Tier-1، ولی با مسیریابی آگاه از نسخهٔ سرور؛ پیش‌فرض امن برای مقصد ناشناس = سایدکار Xray تا وقتی sing-box رسمی PQ را درست کند یا فورک پذیرفته شود.

### ۴.۲ XHTTP (SplitHTTP سابق) — ستون CDN و تنوع
- **چیست:** transport در Xray (نه پروتکل، نه رمزنگاری): VLESS/Trojan داخل درخواست‌های HTTP روی HTTP/1.1، HTTP/2 یا HTTP/3. سه mode: `packet-up` (آپلود تکه‌ای POST، دانلود جدا)، `stream-up` (آپلود جریانی، دانلود جدا)، `stream-one` (یک POST دوسویه؛ پیش‌فرض با REALITY). با TLS پیش‌فرض `auto` از v25.5.16 به packet-up می‌رود. از CDN/reverse-proxy رد می‌شود؛ REALITY از CDN رد نمی‌شود پس ترکیب‌ها: XHTTP+REALITY مستقیم، یا XHTTP+TLS پشت CDN [تأییدشده].
- **تاریخچهٔ فشرده:** تغییر نام SplitHTTP→XHTTP و پشتیبانی رسمی REALITY در v24.10.31؛ حذف transport قدیمی HTTP در v24.12.18 با مهاجرت به XHTTP؛ BBR پیش‌فرض XHTTP/3 در v26.3.27 [گزارش‌شده]. WebSocket/gRPC در Xray deprecated و مهاجرت به XHTTP توصیه شده است.
- **نقاط قوت:** تنها مسیر جدی «یک transport برای مستقیم + CDN»؛ جداسازی آپ/دان (حتی دو endpoint متفاوت با downloadSettings)؛ روی HTTP/2/3 شبیه وب واقعی؛ وقتی IP سرور بلاک است CDN نجات می‌دهد.
- **نقاط ضعف:** Vision ندارد؛ sing-box رسمی ندارد؛ پیچیدگی mode/padding/xmux و خطاهای بی‌صدا (ناهمخوانی کانفیگ = سکوت، نه ارور)؛ گزارش رشد حافظهٔ XHTTP در Xray (~۱GB آزادنشده و ده‌ها هزار سوکت ESTABLISHED پس از ~۷ روز در issueهای #5344/#5719) [گزارش‌شده] — روی روتر کم‌حافظه باید watchdog/ری‌استارت دوره‌ای سایدکار طراحی شود؛ روی iOS محدودیت حافظهٔ NetworkExtension با اسپایک XHTTP گزارش شده (برای گیت‌وی کمتر مرتبط).
- **هزینه:** HTTP/2 framing + چند درخواست؛ از RAW گران‌تر، از QUIC user-space معمولاً ارزان‌تر [استنتاج]. packet-up روی لینک پرتلفات/پرRTT سربار درخواست دارد.
- **حکم:** Tier-1 سایدکار Xray. mode پیش‌فرض: REALITY→stream-one، TLS/CDN→packet-up یا stream-up طبق تست؛ `auto` را در کانفیگ نهایی صریح کن تا رفتار با آپدیت هسته عوض نشود.

### ۴.۳ Hysteria2 — شتاب‌دهندهٔ UDP روی لینک خراب
- **چیست:** پروکسی روی QUIC استاندارد (RFC 9000 + دیتاگرام RFC 9221)؛ لاگین شبیه HTTP/3؛ masquerade: به پروب بدون اعتبار، وب‌سایت HTTP/3 (404 یا سایت تنظیم‌شده) جواب می‌دهد؛ اثر انگشت Chrome QUIC از 2.11 [تأییدشده].
- **Brutal:** کنترل ازدحام با نرخ ثابت اعلامی و جبران تلفات؛ روی لینک پرتلفات با ظرفیت معلوم، نرخ را نگه می‌دارد؛ اگر نرخ اعلامی از ظرفیت واقعی بیشتر باشد، نتیجه کندی و ناپایداری است [تأییدشده]. بدون bandwidth اعلامی، BBR (پیش‌فرض) یا Reno. سرور می‌تواند با `ignoreClientBandwidth` همه را BBR کند.
- **Salamander/Gecko:** Salamander هر بستهٔ QUIC را با XOR مبتنی بر BLAKE2b-256(کلید+salt تصادفی ۸بایتی) می‌پوشاند؛ شکل QUIC حذف می‌شود ولی masquerade و سازگاری HTTP/3 هم از دست می‌رود و ترافیک «UDP تصادفی» می‌شود که خودش کلاس آنتروپی است [تأییدشده]. Gecko (آزمایشی) بسته‌های handshake را تکه‌تکه و پد می‌کند. **Port hopping** بلاک/تروتل تک‌پورت UDP را دور می‌زند، بلاک کلی UDP را نه.
- **نقاط ضعف:** وابستگی کامل به UDP (در بحران ایران/whitelist اول می‌میرد)؛ SNI در Initial قابل خواندن است (§۳)؛ نیاز به دامنه/گواهی (یا insecure که امضاست)؛ CPU user-space QUIC؛ پیاده‌سازی‌های ثالث از رسمی عقب می‌مانند (Gecko/Chrome-FP در sing-box از 1.14.0).
- **حکم:** Tier-1 در sing-box به‌عنوان مسیر سریع/پرتلفات، هرگز تنها مسیر. پیش‌فرض BBR؛ Brutal فقط با سقف نرخ محافظه‌کارانه و اندازه‌گیری ظرفیت هر WAN. Salamander فقط وقتی QUIC مشخصاً تروتل می‌شود ولی UDP آزاد است؛ پیش‌فرض خاموش.

### ۴.۴ TUIC v5 — QUIC مؤدب‌تر، بی‌پوشش‌تر
- **چیست:** پروکسی سبک روی QUIC؛ UUID+رمز، 0-RTT، UDP به‌صورت دیتاگرام یا stream؛ کنترل ازدحام cubic/new_reno/bbr [تأییدشده].
- **تفاوت با Hysteria2:** masquerade ندارد، obfuscation ندارد، port hopping ندارد، اثر انگشت QUIC تقلیدی در spec نیست [تأییدشده]. در عوض رفتارش روی لینک سالم باثبات‌تر و «خوش‌رفتارتر» است. قاعدهٔ سرانگشتی منابع: تلفات بالای ~۱۰٪ → Hysteria2؛ تلفات کم + تأخیر کم UDP → TUIC [ادعا/تجربه].
- **ریسک نگهداری:** upstream آن یک‌بار آرشیو و دوباره شروع شد [گزارش‌شده]؛ پوشش کلاینت از Hysteria2 باریک‌تر.
- **حکم:** Tier-2 در sing-box؛ فقط وقتی سرور مقصد TUIC می‌دهد یا Hysteria2 روی آن مسیر بد عمل می‌کند. سرمایه‌گذاری محصولی روی TUIC (UI/بهینه‌سازی) توجیه ندارد.

### ۴.۵ AnyTLS — پدینگ علیه TLS-in-TLS
- **چیست:** پروکسی TCP داخل TLS با مالتی‌پلکس داخلی، استفادهٔ مجدد از session و **padding scheme قابل تنظیم سمت سرور** برای به‌هم‌ریختن توزیع اندازهٔ رکوردهای اولیه (پیش‌فرض `stop=8` با الگوهای 30-30، 100-400، 400-500 و…)؛ از sing-box 1.12.0 inbound/outbound [تأییدشده]. UDP از راه udp-over-tcp v2. با TLS یا REALITY.
- **نقاط قوت:** مستقیماً TLS-in-TLS را هدف می‌گیرد؛ TCP/443؛ session reuse سربار handshake را کم می‌کند.
- **نقاط ضعف:** جوان (پروتکل v2 در آوریل ۲۰۲۵)، پوشش کلاینت باریک‌تر (sing-box 1.12+، mihomo، dae)؛ مقاومت پروب فعالش بدون REALITY ضعیف‌تر است (اتصال را می‌بندد) [گزارش‌شده]؛ پدینگ «نامرئی‌شدن» را تضمین نمی‌کند و سربار دارد [تأییدشده از راهنمای اصلاح‌شده]؛ URI اشتراک استاندارد ندارد (فرم de-facto شبیه Trojan).
- **هزینه:** TCP + پدینگ اولیه؛ روی ARM ارزان‌تر از QUIC [استنتاج]؛ بنچمارک آزمایشگاهی IPQ8074 حدود ۸۴۳ Mbps تک‌استریم با TPROXY گزارش کرده [گزارش‌شده].
- **حکم:** Tier-2 قوی؛ به‌ویژه AnyTLS+REALITY به‌عنوان جایگزین Vision وقتی Vision در دسترس نیست. padding scheme پیش‌فرض را دست نزن مگر با تست A/B؛ scheme سفارشی خودش اثر انگشت می‌شود.

### ۴.۶ ShadowTLS v3 + Shadowsocks-2022 — قرض handshake بدون REALITY
- **چیست:** لایهٔ استتار، نه پروکسی: handshake TLS 1.3 واقعی سایت ثالث را شفاف relay می‌کند؛ احراز با HMAC در SessionID؛ پس از سوئیچ، داده در application_data با HMAC چهاربایتی می‌رود و پروتکل داخلی (معمولاً Shadowsocks) حمل می‌شود [تأییدشده از spec v3]. strict mode فقط TLS 1.3. پروبی که HMAC را ندارد مستقیم به سایت واقعی فوروارد می‌شود.
- **نقاط قوت:** بدون دامنه/گواهی؛ مقاومت پروب هم‌خانوادهٔ REALITY؛ در sing-box/mihomo هست؛ SS2022 فیلتر replay (timestamp/salt) می‌دهد.
- **نقاط ضعف:** دادهٔ داخلی پد نمی‌شود (TLS-in-TLS/اندازه‌ها باقی است)؛ TCP-only و بدون UDP بومی (UoT لازم)؛ اگر پورت خام SS هم روی همان IP منتشر شود، کل استتار بی‌اثر می‌شود — SS باید فقط داخلی/detour باشد [تأییدشده به‌عنوان خطای رایج]؛ SS2022 نامرئی‌تر از AEAD قدیمی نیست، فقط replay را می‌بندد.
- **حکم:** Tier-2؛ پشتیبان خوب وقتی REALITY روی مسیری سوخته یا سرور فقط ShadowTLS می‌دهد. هرگز SS خام را کنارش منتشر نکن.

### ۴.۷ NaiveProxy — بهترین تقلید، بدترین قابلیت حمل
- **چیست:** پروکسی HTTPS روی HTTP/2 (و HTTP/3) با پشتهٔ شبکهٔ واقعی Chromium (cronet)؛ padding روی فریم‌های اولیهٔ DATA و هدرهای CONNECT؛ سرور مرجع پشت Caddy با fallback به وب‌سایت واقعی [تأییدشده]. از نظر پسیو، ClientHello و رفتار HTTP/2 واقعاً مرورگر است، نه تقلید uTLS.
- **شواهد:** در موج بلاک TLS اکتبر ۲۰۲۲ GFW، گزارشی از بلاک NaiveProxy نرسید درحالی‌که Trojan/V2Ray-TLS گسترده بلاک شدند [گزارش‌شده] — شاهد قوی ولی قدیمی و غیبتِ گزارش، اثبات مصونیت نیست.
- **نقاط ضعف:** outbound sing-box از 1.13.0 و فقط پلتفرم‌های خاص + `libcronet`؛ inbound sing-box مقاومت پروب Caddy را ندارد [تأییدشده]؛ حجم باینری و CPU cronet روی ARM ضعیف؛ UDP بومی ندارد (UoT در پیاده‌سازی‌های جدید)؛ اکوسیستم کوچک. همچنین sing-box در مستنداتش هشدار داده uTLS به‌علت محدودیت معماری برای دورزدن سانسور توصیه نمی‌شود و Naive را پیشنهاد کرده — این موضع upstream است و باید جدی گرفته شود [تأییدشده].
- **حکم:** Tier-3 فرصت‌طلبانه روی سخت‌افزار قوی‌تر/به‌عنوان outbound اختیاری؛ روی D5H-EA62 فقط پس از اندازه‌گیری حجم/CPU. اگر روزی REALITY/uTLS به‌طور گسترده سوخته شود، Naive مهم‌ترین کارت ذخیره است — پس parser کانفیگش را داشته باش، پیش‌فرضش نکن.

### ۴.۸ AmneziaWG — WireGuard با صورت عوض‌شده
- **چیست:** فورک WireGuard؛ رمزنگاری دست‌نخورده، فقط ظاهر روی سیم عوض می‌شود: WireGuard خام امضای ثابت دارد (هدر نوع ۱–۴، handshake دقیقاً ۱۴۸ و پاسخ ۹۲ بایت) و DPI بدون رمزگشایی می‌شناسدش [تأییدشده]. AWG: بسته‌های junk پیش از handshake، هدرهای جایگزین/بازه‌ای پویا (H1–H4)، padding (S1–S4)، بسته‌های تقلید پروتکل UDP مثل QUIC/DNS (I1–I5 از 1.5)، و در 3.x حفاظت هدر، padding محتوا، تایمر بازه‌ای و ضدتحلیل آماری [تأییدشده از مستندات Amnezia].
- **نسخه‌ها:** 1.0 اواخر ۲۰۲۳؛ 1.5 ژوئیهٔ ۲۰۲۵؛ 2.0 اواخر ۲۰۲۵؛ 3.0 ژوئیهٔ ۲۰۲۶؛ 3.1 اوت ۲۰۲۶ در پاسخ به بلاک گستردهٔ روسیه در ژوئن–ژوئیهٔ ۲۰۲۶ [تأییدشده]. در اوت–سپتامبر ۲۰۲۶ در روسیه بلاک IP سرورهای فقط-AWG هم گزارش شده — یعنی استتار پروتکل، بلاک IP را حل نمی‌کند [گزارش‌شده].
- **نقاط ضعف:** UDP-only؛ با پارامترهای خالی = WireGuard خام (پیکربندی غلط یعنی بی‌استتار)؛ سازگاری نسخه‌ای سخت (کلاینت و سرور باید هم‌نسخه/هم‌پارامتر باشند)؛ پوشش کلاینت باریک (mihomo تا 3.1، فورک‌های sing-box، اپ Amnezia؛ sing-box/Xray رسمی نه)؛ mihomo قدیمی‌تر فقط AWG پایه بدون CPS کامل بود، پس نسخه مهم است.
- **هزینه:** نزدیک به WireGuard؛ روی ARM از ارزان‌ترین تونل‌های UDP است [استنتاج]، به‌ویژه اگر مسیر کرنلی/endpoint سبک باشد.
- **حکم:** Tier-3 پشتیبان UDP برای وقتی سرور AWG می‌دهد و QUIC سوخته است. پیاده‌سازی در HomeNet یعنی یا سایدکار mihomo/AWG-go یا فورک sing-box؛ هزینهٔ نگهداری‌اش را فقط با تقاضای واقعی کاربر بپذیر.

### ۴.۹ بقیهٔ میدان (کوتاه)
- **Trojan / VLESS+WS یا HTTPUpgrade+TLS+CDN:** هنوز در ایران «پایدار» گزارش می‌شوند [گزارش‌شده] و سازگاری کلاینتی بالایی دارند، اما TLS-in-TLS و اثر انگشت دارند و Xray مسیر WS/gRPC را deprecated کرده. نقش: سازگاری و CDN، نه آینده.
- **Shadowsocks خام (حتی 2022):** کلاس آنتروپی؛ GFW از ۲۰۲۱ آن را پسیو تشخیص می‌دهد [تأییدشده]. فقط داخل ShadowTLS یا شبکهٔ تمیز.
- **VMess:** میراثی؛ دلیل تازه‌ای برای سرمایه‌گذاری نیست.
- **MASQUE/WARP:** روی QUIC و SNI آن در GFW بلاک شده؛ در ایران WARP رفتار ناپایدار دارد. فرصت‌طلبانه، نه ستون.
- **Tor + WebTunnel/meek:** کند ولی مستقل از اکوسیستم پروکسی تجاری؛ برای اضطرار و بوت‌استرپ کانفیگ، نه ترافیک خانه.
- **DNS tunnel:** آخرین سنگر whitelist سخت؛ پهنای باند ناچیز، فقط سیگنالینگ/اضطرار.

---

## ۵. ماتریس پروتکل × هسته (کلاینت/outbound، اواخر ۲۰۲۶)

Legend: ✅ بومی رسمی · ⚠️ جزئی/مشروط/alpha/فورک · ❌ نیست · S فقط سرور

| پروتکل/ترابری | sing-box رسمی 1.14.x | Xray v26.x | mihomo 1.19.x | dae بالادستی |
|---|---|---|---|---|
| VLESS+REALITY+Vision (RAW) | ⚠️ هست ولی PQ-MLKEM را حذف می‌کند؛ به سرور Xray ≥26.9.8 وصل نمی‌شود | ✅ مرجع | ✅ (MLKEM opt-in) | ✅ |
| VLESS+XHTTP (+REALITY/TLS) | ❌ (فورک lx/podkop/Hiddify: ✅) | ✅ مرجع | ✅ | ❌ (فورک Rust: ⚠️ H2) |
| VLESS `encryption` پساکوانتومی | ❌ (فورک: ✅) | ✅ مرجع | ✅ | ❌/نامشخص |
| Hysteria2 | ✅ (با `with_quic`؛ Gecko/Chrome-FP از 1.14) | S (outbound ❌) | ✅ | ✅ |
| TUIC v5 | ✅ | ❌ | ✅ | ✅ |
| AnyTLS | ✅ از 1.12 | ❌/نامشخص رسمی | ✅ | ✅ |
| ShadowTLS v3 | ✅ | ❌/نامشخص رسمی | ✅ | ⚠️ از راه پلاگین SS |
| NaiveProxy outbound | ⚠️ از 1.13، پلتفرم محدود + libcronet | ❌ | ⚠️ alpha/پس از 1.19.35 | ⚠️ HTTPS بدون Chromium؛ استتار ضعیف‌تر |
| AmneziaWG | ❌ (فورک lx: ✅ 2.0/3.x) | ❌ | ✅ تا 3.1 | ❌ |
| WireGuard | ✅ endpoint | ⚠️ محدود | ✅ | ❌/نامشخص |
| Trojan/VMess/SS2022 | ✅ | ✅ | ✅ | ✅ |
| WS/gRPC/HTTPUpgrade | ✅ | ✅ (WS/gRPC deprecated) | ✅ | ✅ |
| mKCP | ❌ | ✅ | ❌/نامشخص | ❌ |
| TUN بومی + route action | ✅ system/gvisor/mixed | ⚠️ عمدتاً wrapper بیرونی | ⚠️ TUN دارد، مدل متفاوت | ✅ eBPF شفاف (کرنل ≥5.17) |

منابع ماتریس: مقایسهٔ transportهای VLESS در Xray v26.10.31/sing-box 1.14.4؛ بررسی کلاینت XHTTP در ۱۸ نوامبر ۲۰۲۶ (Xray و mihomo 1.19.28/34 وصل، sing-box رسمی نه)؛ ماتریس سازگاری EgressFox (mihomo 1.19.31 و sing-box 1.14.1 پین‌شده)؛ ADR انتخاب هستهٔ Nexus (۲۰۲۶-۰۹-۱۳)؛ مستندات پروتکل dae؛ ریلیزهای mihomo (AWG 3.0/3.1، Naive)؛ ریلیز sing-box 1.13 (Naive outbound)؛ گزارش شکست PQ REALITY. URLها در §۱۰.

**خوانش ماتریس برای HomeNet:** هیچ هستهٔ رسمیِ واحدی همه‌چیز را ندارد. sing-box بهترین «خانه» است (TUN، route، Hysteria2/TUIC/AnyTLS/ShadowTLS، RAM کم با `.srs`) ولی در جبههٔ Xray (XHTTP/PQ) عقب است. Xray مرجع جبههٔ خودش است ولی خانهٔ خوبی نیست. mihomo پهن‌ترین پوشش پروتکلی را دارد ولی مدل و اکوسیستمش Clash‌محور است. dae برای split در کرنل با eBPF جذاب است اما کرنل/مجوز/نگهداری‌اش روی فریمور روتر ریسک دارد و XHTTP رسمی ندارد؛ فقط موضوع پژوهش آینده، نه تعویض هسته.

---

## ۶. کارایی و هزینه روی ARM ضعیف

### ۶.۱ آنچه تأییدشده است
- QUIC user-space از TCP کرنلی CPU بیشتری می‌خواهد؛ مستندات Hysteria دستگاه کم‌توان و VPS ارزانِ CPU-throttled را گلوگاه می‌داند [تأییدشده].
- Hysteria2/TUIC برای زنده‌نگه‌داشتن اتصال heartbeat دوره‌ای دارند (توصیهٔ رایج ۱۰–۲۰ ثانیه موبایل، idle timeout ۶۰–۱۲۰ ثانیه)؛ روی گیت‌وی همیشه‌روشن هزینهٔ انرژی کمتر از موبایل مهم است ولی بیدارباش و ترافیک پس‌زمینه روی WAN متری مهم است [گزارش‌شده].
- gVisor stack و process-name routing در sing-box هزینهٔ CPU شناخته‌شده دارند و با انتخاب `system`/`mixed` و حذف process rule قابل اجتناب‌اند [گزارش‌شده].
- XHTTP در Xray گزارش رشد حافظه/سوکت در اجرای طولانی دارد [گزارش‌شده]؛ سایدکار باید سقف حافظه و ری‌استارت سلامت‌محور داشته باشد.
- RAM: sing-box با rule-set کامپایل‌شدهٔ `.srs` حدود ۱۸–۴۲MB و Xray با geoip/geosite حدود ۳۵–۶۵MB در یک مقایسهٔ تجاری گزارش شده [ادعا/گزارش]؛ جهت کلی (sing-box سبک‌تر) با تجربهٔ OpenWrt سازگار است: حداقل عملی ۲۵۶MB و بهینه ۵۱۲MB+ برای استک کامل پروکسی روی روتر [گزارش‌شده].

### ۶.۲ اعداد آزمایشگاهی (قابل تعمیم مستقیم نیستند)
روی IPQ8074 (چهار Cortex-A53 ‏۲٫۲GHz، OpenWrt، TPROXY، RTT محلی ~۰): SS2022 ~۹۷۴، VLESS-REALITY-Vision ~۹۹۵ و AnyTLS ~۸۴۳ Mbps تک‌استریم؛ چهاراستریم کمتر (AnyTLS ~۶۲۱). Hysteria2 روی همان روتر ~۲۵۰ Mbps goodput با خطاهای بافر UDP در بیلدهای قدیمی‌تر [گزارش‌شده]. این‌ها سقف مسیر محلی‌اند، نه پیش‌بینی WAN ایران با RTT بالا، تلفات و تروتل. D5H-EA62 ضعیف‌تر از IPQ8074 است؛ پس بودجه‌بندی باید روی خودش اندازه‌گیری شود.

### ۶.۳ قواعد طراحی برای HomeNet [استنتاج]
1. مسیر پیش‌فرض TCP (REALITY/AnyTLS) و مسیر سریع UDP (Hysteria2) را هم‌زمان زنده نگه دار ولی ترافیک حجیم را به ارزان‌ترین مسیر سالم بفرست؛ QUIC را برای همهٔ فلوها اجباری نکن.
2. Brutal را با نرخ ثابت بالا روشن نکن؛ اول BBR، بعد سقف محافظه‌کارانه بر اساس ظرفیت اندازه‌گیری‌شدهٔ هر WAN و با backoff خودکار هنگام تلفات بالا.
3. TUN: `system` برای TCP و فقط در صورت نیاز UDP، `mixed`؛ gVisor کامل فقط با دلیل و اندازه‌گیری.
4. سایدکار Xray: cgroup/memory limit، watchdog سوکت/حافظه، ری‌استارت بدون قطعی محسوس (drain)، و لاگ نسخه در هر بوت.
5. rule-setها را `.srs` و حداقلی نگه دار؛ geo دیتابیس کامل روی فلش/RAM روتر دشمن است.
6. هر پروتکل جدید باید «هزینهٔ هر گیگ» (CPU·s/GB و MB RAM در ۱۰۰/۵۰۰ Mbps) روی سخت‌افزار هدف گزارش کند، وگرنه وارد tier-1 نمی‌شود.

---

## ۷. توصیهٔ Tier برای HomeNet OS

### Tier 1 — پیش‌فرض محصول (باید همیشه کار کند)
| مسیر | هسته | نقش | شرط |
|---|---|---|---|
| VLESS+REALITY+Vision (RAW/TCP 443) | sing-box اگر سرور قدیمی/سازگار؛ وگرنه Xray | ستون TCP، ضد پروب، بدون دامنه | تشخیص نسخهٔ سرور یا fallback خودکار به سایدکار هنگام `reality verification failed` |
| VLESS+XHTTP+REALITY (stream-one) | Xray سایدکار | ستون دوم TCP، تنوع fingerprint | watchdog حافظه؛ mode صریح |
| VLESS+XHTTP+TLS پشت CDN (packet-up/stream-up) | Xray سایدکار | نجات وقتی IP بلاک/تروتل است | دامنه/گواهی تمیز؛ نام دامنه بدون واژه‌های VPN/proxy |
| Hysteria2 (BBR پیش‌فرض، masquerade، SNI بی‌خطر) | sing-box | سرعت روی لینک پرتلفات/موبایل | فقط وقتی UDP سالم است؛ health-check جدا برای UDP |

### Tier 2 — پشتیبان رسمی (پشتیبانی و تست می‌شود، پیش‌فرض نیست)
- **AnyTLS+REALITY یا AnyTLS+TLS** (sing-box) — جایگزین Vision و تنوع TLS-in-TLS.
- **ShadowTLS v3 + SS2022** (sing-box) — وقتی REALITY سوخته؛ SS فقط داخلی.
- **TUIC v5** (sing-box) — وقتی سرور فقط TUIC می‌دهد.
- **Trojan/VLESS+HTTPUpgrade یا WS+TLS+CDN** — سازگاری با اشتراک‌های موجود؛ با برچسب «میراثی» در UI.

### Tier 3 — فرصت‌طلبانه/آزمایشی (پشت فلگ، بدون وعدهٔ محصول)
- **NaiveProxy outbound** — فقط بیلد/سخت‌افزار واجد libcronet و پس از بنچمارک.
- **AmneziaWG 2.0/3.x** — از راه سایدکار mihomo یا AWG-go؛ فقط با تقاضا و تست نسخه‌ای.
- **ECH** — هرجا رکورد HTTPS واقعاً می‌رسد؛ هرگز تنها راه.
- **Salamander/Gecko، port hopping** — واکنش به تروتل مشخص QUIC/پورت، نه پیش‌فرض.
- **Tor/WebTunnel، DNS tunnel** — اضطرار/بوت‌استرپ.

### ممنوع/ضدالگو
- Shadowsocks/VMess خام به‌عنوان مسیر اصلی اینترنت.
- WireGuard خام روی WAN سانسورشده به‌عنوان «VPN» (امضای ثابت؛ در ایران ۲۰۲۲ بلاک شد [گزارش‌شده]).
- تکیهٔ تک‌مسیره بر UDP، تک‌IP، تک‌ASN یا تک‌CDN.
- آپدیت خودکار هسته بدون تست سازگاری REALITY/XHTTP (درس PQ).
- scheme پدینگ سفارشی، SNI عجیب، یا fingerprint قدیمی به اسم «بهینه‌سازی» بدون A/B.

### منطق انتخاب مسیر (پیشنهاد)
Health-check باید چهار بُعد جدا داشته باشد: (۱) TCP/443 به endpoint، (۲) UDP/QUIC به endpoint، (۳) کیفیت واقعی (تلفات/RTT/throughput کوتاه)، (۴) نشانهٔ تروتل حجمی (افت پس از N بسته/حجم). انتخاب: اول سالم‌ترین Tier-1 TCP برای کنترل و ترافیک حساس؛ Hysteria2 برای حجیم فقط اگر UDP سالم و CPU آزاد است؛ با مشاهدهٔ تروتل IP، چرخش endpoint/CDN پیش از تعویض پروتکل. این ترتیب از شواهد ایران می‌آید: اول IP/حجم، بعد پروتکل.

---

## ۸. ریسک‌های تشخیص و شکست (جمع‌بندی)

| ریسک | شدت برای HomeNet | کاهش |
|---|---|---|
| شکست PQ REALITY بین sing-box و سرور Xray جدید | **بالا و همین حالا** | مسیریابی آگاه از نسخه، fallback به Xray، پین و تست ماتریس |
| تروتل/بلاک IP هاستینگ و Cloudflare در ایران | بالا | چند endpoint/ASN، CDN، multi-WAN، تشخیص تروتل حجمی |
| بلاک کلی UDP در بحران/whitelist | بالا | TCP Tier-1 همیشه آماده؛ UDP شتاب‌دهنده |
| SNI خوانا در QUIC Initial | متوسط | SNI بی‌خطر، SNI-slicing به‌روز، عدم استفاده از دامنهٔ شناخته‌شدهٔ پروکسی |
| اثر انگشت uTLS/QUIC قدیمی | متوسط | به‌روزرسانی منظم هسته، fingerprint مرورگر جاری، Naive به‌عنوان ذخیره |
| TLS-in-TLS | متوسط | Vision/AnyTLS/Naive/XHTTP؛ عدم استفاده از Trojan خام طولانی |
| پروب فعال و replay | متوسط | REALITY/ShadowTLS، SS2022، بستن پورت خام داخلی |
| تحلیل آماری حجم/زمان | متوسط و رو به رشد | چند فلو/endpoint، پرهیز از تمرکز، padding محدود و سنجیده |
| رشد حافظهٔ XHTTP در اجرای طولانی | متوسط روی روتر | سقف حافظه، watchdog، ری‌استارت drain‌دار |
| ECH با بلاک DNS خنثی شود | پایین (اگر ستون نباشد) | فرصت‌طلبانه، fallback بی‌صدا |
| ناسازگاری نسخهٔ AWG/Naive/cronet | پایین تا متوسط | فلگ آزمایشی، تست نسخه‌ای، عدم وعدهٔ UI |

---

## ۹. تسک‌های کدنویس‌ها با معیار پذیرش

> قالب: هر تسک مستقل، قابل تست، بدون نیاز به سخت‌افزار واقعی مگر جایی که گفته شده. «پذیرش» یعنی شرط بستن تسک.

### T1 — ماتریس سازگاری خودکار هسته‌ها (اولویت ۱)
- **کار:** اسکریپت/CI که نسخه‌های پین‌شدهٔ sing-box و Xray (و در صورت وجود mihomo) را بالا می‌آورد و اتصال واقعی TCP+UDP را برای هر ترکیب Tier-1/2 تست می‌کند: REALITY قدیمی/جدید (PQ)، XHTTP سه mode، Hysteria2، TUIC، AnyTLS، ShadowTLS+SS2022.
- **پذیرش:** گزارش ماشینی (JSON) با نسخه‌ها و pass/fail هر خانه؛ شکست PQ sing-box→Xray جدید در گزارش دیده شود (نه پنهان)؛ اجرای CI زیر ۱۵ دقیقه؛ آپدیت نسخهٔ هسته بدون سبز شدن ماتریس merge نشود.

### T2 — Fallback خودکار REALITY به سایدکار Xray
- **کار:** وقتی outbound REALITY در sing-box با verification failure/تایم‌اوت handshake شکست خورد، همان نود از مسیر Xray تلاش شود و نتیجه برای آن endpoint کش شود (با TTL).
- **پذیرش:** تست یکپارچه با سرور Xray جدید و قدیمی؛ کاربر قطعی بیش از یک تلاش اضافه نمی‌بیند؛ کش با تغییر endpoint/نسخه باطل می‌شود؛ لاگ دلیل fallback را بدون نشت کلید ثبت می‌کند.

### T3 — Health-check چهاربعدی و تشخیص تروتل
- **کار:** پروب جدا برای TCP، UDP/QUIC، کیفیت و افت حجمی؛ امتیاز مسیر برای انتخاب Tier.
- **پذیرش:** سناریوهای شبیه‌سازی‌شده (UDP بسته، TCP سالم؛ افت پس از حجم؛ RTT/تلفات بالا) در تست خودکار به انتخاب درست می‌رسند؛ پروب‌ها سقف پهنای باند و فاصلهٔ حداقلی دارند تا خودشان امضا/هزینه نشوند.

### T4 — مدیریت چرخهٔ عمر سایدکار Xray
- **کار:** memory limit، شمارش سوکت/حافظه، ری‌استارت drain‌دار هنگام عبور از آستانه، و بازگشت خودکار پس از crash.
- **پذیرش:** تست soak حداقل ۷۲ ساعته در آزمایشگاه با ترافیک XHTTP؛ حافظه از سقف رد نمی‌شود؛ ری‌استارت، فلوهای سالم sing-box را قطع نمی‌کند؛ متریک‌ها در داشبورد/لاگ دیده می‌شوند.

### T5 — کانفیگ صریح و ضدغافلگیری
- **کار:** تولید کانفیگ با mode صریح XHTTP، fingerprint جاری، SNI اعتبارسنجی‌شده، و رد کانفیگ‌های خطرناک (SS خام عمومی، WG خام روی WAN سانسورشده، Brutal بدون سقف، Salamander پیش‌فرض).
- **پذیرش:** تست واحد برای هر قاعدهٔ رد/هشدار؛ خروجی کانفیگ برای ورودی یکسان deterministic است؛ هیچ secret در لاگ/گزارش تست نیست.

### T6 — بنچمارک ARM و بودجهٔ هزینه
- **کار:** بنچمارک تکرارپذیر روی سخت‌افزار هدف (یا نزدیک‌ترین QEMU/برد موجود با برچسب صریح) برای Tier-1/2: throughput، CPU·s/GB، RAM، در RTT/تلفات کنترل‌شده.
- **پذیرش:** جدول نتایج با نسخهٔ هسته و شرایط شبکه منتشر شود؛ آستانهٔ ورود به Tier-1 از قبل تعریف شده باشد؛ نتیجهٔ QEMU هرگز به‌عنوان نتیجهٔ سخت‌افزار واقعی گزارش نشود.

### T7 — parser و نرمال‌سازی اشتراک
- **کار:** پارس لینک‌های vless (xhttp/reality/encryption)، hysteria2، tuic، anytls، shadowtls، naive و amneziawg؛ نود ناسازگار با هستهٔ مقصد حذف/مسیریابی شود، نه اینکه کل اشتراک را بشکند.
- **پذیرش:** مجموعهٔ تست با لینک‌های نمونهٔ هر پروتکل و حالت‌های خراب؛ هر نود برچسب هستهٔ اجراکننده می‌گیرد؛ نود XHTTP هرگز به sing-box رسمی سپرده نمی‌شود.

### T8 — ارزیابی فورک sing-box (lx/podkop/Hiddify) با معیار خروج
- **کار:** PoC محدود: XHTTP+PQ+AWG در فورک در برابر سایدکار Xray؛ سنجش حجم باینری، CPU/RAM، سرعت merge بالادست، سابقهٔ امنیتی.
- **پذیرش:** گزارش تصمیم با اعداد و ریسک نگهداری؛ اگر فورک پذیرفته شود، برنامهٔ خروج به رسمی/سایدکار و مالک به‌روزرسانی مشخص است؛ بدون این گزارش، فورک وارد محصول نمی‌شود.

### T9 — NaiveProxy و AmneziaWG پشت فلگ آزمایشی
- **کار:** outbound اختیاری Naive (در بیلد واجد شرایط) و مسیر AWG از راه سایدکار؛ UI با برچسب آزمایشی.
- **پذیرش:** روی سخت‌افزار هدف حجم/CPU اندازه‌گیری شده؛ شکست هرکدام مسیر Tier-1 را نمی‌شکند؛ نسخهٔ AWG کلاینت/سرور در UI/لاگ صریح است.

### T10 — تله‌متری موفقیت بدون نشت
- **کار:** ثبت تجمیعی و محلیِ موفقیت/شکست اتصال به تفکیک پروتکل، هسته، نوع WAN و ISP (بدون دامنهٔ مقصد کاربر، بدون payload).
- **پذیرش:** طرح داده بازبینی حریم خصوصی شده؛ پیش‌فرض محلی و opt-in برای اشتراک؛ داشبورد روند ۳۰ روزهٔ نرخ موفقیت هر Tier را نشان می‌دهد تا رتبه‌بندی از حدس به اندازه‌گیری برسد.

---

## ۱۰. منابع

### رسمی/اولیه
- مستندات AmneziaWG (نسخه‌های 1.5/2.0/3.1 و سازوکار): https://docs.amnezia.org/documentation/amnezia-wg/
- spec ShadowTLS v3: https://github.com/ihciah/shadow-tls/blob/master/docs/protocol-v3-en.md
- ریلیز sing-box 1.13.0-rc.1 (Naive outbound، هشدار uTLS): https://github.com/SagerNet/sing-box/releases/tag/v1.13.0-rc.1
- ریلیزهای mihomo (AWG 3.0/3.1، Naive، XHTTP): https://github.com/MetaCubeX/mihomo/releases
- مستندات پروتکل‌های dae: http://aigc.wujun.li/code/dae/tree/docs/en/proxy-protocols.md?id=ed92f27457d952b60339e63772e64eaef91698f6
- مقالهٔ USENIX Security 2025 دربارهٔ سانسور QUIC در GFW (نسخهٔ NSF): https://par.nsf.gov/servlets/purl/10623743

### اندازه‌گیری/گزارش میدانی
- IRGFW/MahsaNet، نوامبر ۲۰۲۶ (uTLS، تروتل Cloudflare/IP، ECH، fragmentation): https://github.com/net4people/bbs/issues/692
- شکست PQ REALITY (sing-box در برابر Xray ≥26.9.8): https://proxypicker.com/post-quantum-reality-split/
- issue سازگاری Karing/sing-box با REALITY جدید: https://github.com/KaringX/karing/issues/1952
- REALITY در Hiddify (key_share و ClientHello هیبریدی): https://hiddify.com/core/features/reality-hiddify/
- sing-box-lx (XHTTP/PQ/AWG در فورک): https://github.com/leadaxe/sing-box-lx/blob/HEAD/README.md
- podkop-engine (فورک sing-box برای OpenWrt): https://github.com/podkop-net/podkop-engine
- بنچمارک روتر IPQ8074 و هزینهٔ TUN/TPROXY: https://github.com/NodePassProject/anywhere-rs/issues/2

### مقایسه‌ها و ماتریس‌ها
- مقایسهٔ transportهای VLESS (Xray v26.10.31، sing-box 1.14.4): https://tunnelhq.com/blog/vless-transports-compared/
- XHTTP چیست و کدام کلاینت‌ها (بررسی ۱۸ نوامبر ۲۰۲۶): https://nordic-vpn.com/en/blog/what-is-xhttp/
- Xray در برابر sing-box: https://velivpn.com/guides/xray-vs-sing-box/
- فهرست و مقایسهٔ پروتکل‌ها: https://velivpn.com/protocols/
- Reality/Hysteria2/TUIC/AnyTLS/ShadowTLS: https://dementor.cn/en/protocol-comparison/
- پروتکل‌های مقاوم در برابر DPI در sing-box (یادداشت پژوهشی ۲۰۲۶-۰۹-۲۹): https://github.com/minlaxz/nekohasekai/blob/HEAD/docs/research/sing-box-dpi-resistant-protocols.md
- ماتریس سازگاری EgressFox (نسخه‌های پین‌شده): https://github.com/egressfox-io/egressfox/blob/HEAD/docs/designs/engine-protocol-compatibility.md
- ADR انتخاب هستهٔ Nexus (۲۰۲۶-۰۹-۱۳): https://github.com/similook/nexus/blob/HEAD/docs/adr/ADR-0001-core-engine-selection.md
- مقایسهٔ Hysteria2 و TUIC: https://tunnelhq.com/blog/hysteria2-vs-tuic/
- شرح Hysteria2 (Brutal/Salamander/masquerade): https://tunnelhq.com/blog/hysteria2-protocol-explained/
- AmneziaWG چیست (نسخه‌ها و امضای WireGuard): https://encapsulated.network/what-is-amneziawg/
- راهنمای AnyTLS و padding scheme: https://www.ermao.net/en/article/anytls-guide/
- NaiveProxy در sing-box: https://sudonull.com/configuring-naiveproxy-in-sing-box-a-secure-alternative-to-vless
- سازگاری مبدل اشتراک (mihomo/sing-box/XHTTP/AWG/Naive): https://sub.jungley.net/en/compat/

### سانسور، ECH و domain fronting
- جدول حداقل‌های دورزدن سانسور (QUIC/ECH/domain fronting): https://code.crosse.org/seth/wasmproxy/raw/branch/main/docs/circumvention-table-stakes.md
- SNI/ECH/domain fronting در ۲۰۲۶: http://anubizhost.com/en/sni-domain-fronting-vps-2026
- تاریخچهٔ بستن domain fronting توسط CDNها: https://blogs.abhipanseriya.dev/blog/domain-fronting
- VPN در ایران ۲۰۲۶ (TIC/NIN و پروتکل‌ها؛ منبع تجاری، با احتیاط): https://www.privacyproof.online/blog/vpn-in-iran-protocols-and-circumvention-2026
- مقایسهٔ پروتکل‌های دورزدن سانسور (اعتراف به نبود اندازه‌گیری کشوری): https://fexyn.com/blog/censorship-circumvention-protocols-compared

---

## ۱۱. جمع‌بندی برای تصمیم‌گیر

معماری فعلی را نگه دار، اما سه چیز را همین حالا اصلاح کن: **(۱)** REALITY را آگاه از نسخه و با fallback به Xray مسیریابی کن، چون شکست PQ واقعی و جاری است؛ **(۲)** انتخاب مسیر را چهاربعدی کن تا تروتل IP/حجم و مرگ UDP را از شکست پروتکل تشخیص دهد؛ **(۳)** ماتریس سازگاری و بنچمارک ARM را خودکار کن تا تصمیم بعدی (فورک sing-box، mihomo، Naive، AWG) با عدد گرفته شود نه با موج جامعه. پروتکل برندهٔ ۲۰۲۶ وجود ندارد؛ **سبد متنوع Tier-1 + چرخش endpoint + اندازه‌گیری مداوم** برنده است.
