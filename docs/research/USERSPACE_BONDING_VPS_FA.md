# پیوند در فضای کاربر و VPS برای HomeNet OS — glorytun / MLVPN / udp2raw / WireGuard در برابر MPTCP

> **وضعیت: LAB_ONLY — فقط پژوهش و آزمایشگاه.** این سند هیچ تماس با سخت‌افزار، هیچ فلش، هیچ نوشتن روی GitHub و هیچ استقرار تولیدی را مجاز نمی‌کند.
> **دامنهٔ سخت‌افزاری: فقط GreenPacket D5H-EA62 و ZLT X28.** هر دستگاه، روتر، VPS یا محصول دیگری در این سند فقط مرجع پژوهشی است، نه هدف پشتیبانی.
> **تاریخ دسترسی به همهٔ منابع: 2026-12-26.** قیمت‌ها و وضعیت فیلترینگ در این تاریخ گزارش شده‌اند و ممکن است تغییر کرده باشند.
> **برچسب هر ادعا:** `CONFIRMED` = منبع اولیه/مستقیم؛ `STRONGLY_SUPPORTED` = چند منبع هم‌جهت یا منبع معتبر ثانویه؛ `REPORTED` = گزارش یک منبع/تجربهٔ میدانی؛ `INFERRED` = استنتاج مهندسی از منابع ذکرشده؛ `UNKNOWN` = در منابع بررسی‌شده اثبات نشد و نباید مبنای تصمیم قطعی باشد.

---

## ۱. نتیجهٔ اجرایی

1. **[CONFIRMED]** MPTCP در کرنل اصلی لینوکس از نسخهٔ 5.6 آمده است؛ بنابراین کرنل استاک 4.19 ــ بدون پچ خارج از درخت ــ MPTCP ندارد. منبع: https://www.mptcp.dev/setup.html — دسترسی: 2026-12-26
2. **[CONFIRMED]** WireGuard نیز در مارس 2020 وارد کرنل 5.6 شد؛ پس روی 4.19 استاک، WireGuard درون‌کرنلی وجود ندارد و باید از پیاده‌سازی فضای کاربر یا ماژول خارج از درخت استفاده شود، که هر دو برای D5H/X28 نیازمند اثبات جداگانه‌اند. منبع: https://en.wikipedia.org/wiki/WireGuard — دسترسی: 2026-12-26
3. **[INFERRED]** نتیجهٔ معماری برای HomeNet OS این است: **مسیر اصلی پیوند واقعی (true bonding) باید در فضای کاربر و روی UDP باشد** ــ glorytun به‌عنوان گزینهٔ اول آزمایشگاهی و MLVPN به‌عنوان گزینهٔ مقایسه‌ای ــ و MPTCP فقط وقتی مطرح شود که کرنل جدیدتر روی همان سخت‌افزار، با شواهد بوت و بازیابی، اثبات شده باشد. مبنای استنتاج: https://www.mptcp.dev/setup.html — دسترسی: 2026-12-26
4. **[CONFIRMED]** glorytun یک تونل UDP چندمسیره است که تجمیع و failover را برای TCP و دیگر پروتکل‌ها ادعا می‌کند و مسیر پشتیبان (backup path) هم دارد. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
5. **[CONFIRMED]** MLVPN برای ساخت تونل تجمیع بین دو میزبان طراحی شده و تجمیع پهنای‌باند، تشخیص بالا/پایین شدن لینک و امنیت با libsodium را از ویژگی‌های اصلی خود می‌داند. منبع: https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn — دسترسی: 2026-12-26
6. **[CONFIRMED]** udp2raw خودش ابزار پیوند نیست؛ ترافیک UDP را با سوکت خام به FakeTCP/UDP/ICMP رمزنگاری‌شده تبدیل می‌کند تا از دیوار آتش UDP عبور کند و برای حمل همهٔ ترافیک باید با یک VPN مبتنی بر UDP ترکیب شود. منبع: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
7. **[STRONGLY_SUPPORTED]** WireGuard به‌تنهایی یک endpoint دارد و چندWAN بودن آن معمولاً با failover یا لایهٔ بیرونیِ تکثیر/توزیع بسته حل می‌شود، نه با تجمیع ذاتی یک جریان. منبع: https://bramaguard.com/ — دسترسی: 2026-12-26
8. **[REPORTED]** در ایران، در مقاطع تشدید فیلترینگ، تقریباً همهٔ پروتکل‌های UDP ــ از جمله WireGuard و QUIC ــ روی شبکه‌های اصلی غیرفعال شده و استثنای قابل‌توجه UDP/53 بوده است. منبع: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
9. **[INFERRED]** پس برای کاربر ایران، طراحی فقط-UDP ناقص است: باید یک **مسیر جایگزین TCP** ــ Xray یا sing-box با VLESS+REALITY روی TCP/443 ــ وجود داشته باشد، اما این مسیر جایگزین، پیوند بسته‌ای نیست و نباید به‌عنوان bonding فروخته شود. مبنای استنتاج: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
10. **[INFERRED]** هر بایت پیوندخورده از VPS عبور می‌کند؛ پس VPS گلوگاه، نقطهٔ شکست واحد و هزینهٔ جاری است و اندازه‌گذاری آن باید بر اساس مجموع ترافیک ماهانه، نه فقط سرعت لحظه‌ای، انجام شود. مبنای استنتاج: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — دسترسی: 2026-12-26

### معماری پیشنهادی آزمایشگاهی

```text
LAN ── D5H-EA62 یا X28 (LAB_ONLY)
        ├─ WAN-A (مثلاً سلولی) ─┐
        └─ WAN-B (مثلاً سلولی/ثابت) ─┤
                                      ├─ glorytun/MLVPN روی UDP ── VPS ── اینترنت
                                      └─ جایگزین: Xray/sing-box روی TCP/443 ── VPS (بدون تجمیع بسته‌ای)
        در صورت فیلتر UDP: glorytun/MLVPN ← udp2raw (FakeTCP) ← VPS   [فقط پس از اثبات CAP_NET_RAW و iptables]
```

- **[INFERRED]** این نمودار پیشنهاد آزمایش است، نه ادعای کارکرد روی D5H/X28؛ کارکرد TUN، سوکت خام، مسیریابی چندجدولی و CPU هر دو دستگاه `UNKNOWN` است تا در آزمایشگاه اثبات شود. مبنای احتیاط: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26

---

## ۲. چرا MPTCP روی کرنل استاک 4.19 راه‌حل نیست؟

1. **[CONFIRMED]** پشتیبانی MPTCP با نسخهٔ 5.6 کرنل لینوکس آغاز شد و مستندات رسمی پروژه استفاده از کرنل اخیر یا LTS را توصیه می‌کند. منبع: https://www.mptcp.dev/setup.html — دسترسی: 2026-12-26
2. **[CONFIRMED]** کرنل باید با `CONFIG_MPTCP=y` ساخته شده باشد و برنامه‌ها به‌طور پیش‌فرض فقط وقتی از MPTCP استفاده می‌کنند که صریحاً سوکت MPTCP بسازند. منبع: https://www.mptcp.dev/setup.html — دسترسی: 2026-12-26
3. **[STRONGLY_SUPPORTED]** MPTCP یک اتصال منطقی را روی چند زیرجریان (subflow) حمل می‌کند، داده را روی آن‌ها پخش و مرتب بازسازی می‌کند و خرابی یک مسیر را به ارسال مجدد تبدیل می‌کند، نه قطع اتصال. منبع: https://w0rxbend.github.io/saltmere/articles/linux-tools/2026-08-07-mptcp-multipath-tcp/ — دسترسی: 2026-12-26
4. **[STRONGLY_SUPPORTED]** MPTCP به حفظ گزینهٔ ناشناختهٔ TCP توسط میان‌جعبه‌ها (middlebox) وابسته است؛ اگر فیلتر یا NAT گزینهٔ MP_CAPABLE را حذف کند، اتصال به TCP عادی برمی‌گردد و تجمیع رخ نمی‌دهد. منبع: https://w0rxbend.github.io/saltmere/articles/linux-tools/2026-08-07-mptcp-multipath-tcp/ — دسترسی: 2026-12-26
5. **[CONFIRMED]** OpenMPTCProuter ــ به‌عنوان مرجع پژوهشی، نه هدف سخت‌افزاری ــ می‌گوید اگر MPTCP پشتیبانی نشود، می‌توان از MLVPN یا Glorytun UDP با پشتیبانی چندمسیره استفاده کرد. منبع: https://github.com/Ysurac/openmptcprouter/wiki — دسترسی: 2026-12-26
6. **[CONFIRMED]** همان مرجع می‌گوید MPTCP روی OpenVZ کار نمی‌کند، اما اگر ماژول TUN در دسترس باشد Glorytun UDP قابل استفاده است و برای VPS کرنل‌دار به KVM نیاز است. منبع: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430 — دسترسی: 2026-12-26
7. **[UNKNOWN]** وجود پچ MPTCP سازگار، قابل بوت و قابل بازیابی برای کرنل 4.19 دقیقِ D5H-EA62 یا X28 در منابع این پژوهش اثبات نشد؛ تا وقتی شواهد بوت/بازیابی روی همان دستگاه نباشد، MPTCP نباید در نقشهٔ راه نزدیک قرار گیرد. منبع بررسی‌شده: https://www.mptcp.dev/setup.html — دسترسی: 2026-12-26
8. **[INFERRED]** حتی اگر سمت VPS کرنل جدید و MPTCP داشته باشد، سمت مودم با 4.19 استاک نمی‌تواند زیرجریان MPTCP بسازد؛ MPTCP یک‌طرفه تجمیع ایجاد نمی‌کند. مبنای استنتاج: https://www.mptcp.dev/setup.html — دسترسی: 2026-12-26

**حکم بخش:** **[INFERRED]** MPTCP برای فاز فعلی رد می‌شود، نه به‌خاطر ضعف پروتکل، بلکه به‌خاطر نبود آن در 4.19 استاک و نامشخص بودن پچ/بوت/بازیابی روی دو دستگاه هدف. مبنا: https://www.mptcp.dev/setup.html — دسترسی: 2026-12-26

---

## ۳. glorytun — گزینهٔ اول آزمایشگاهی

1. **[CONFIRMED]** glorytun خود را «تونل UDP چندمسیرهٔ کوچک، ساده و امن» معرفی می‌کند و استفاده از شاخهٔ stable را توصیه می‌کند. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
2. **[CONFIRMED]** وقتی AES-NI موجود باشد از AEGIS-256 و در غیر این صورت از ChaCha20-Poly1305 استفاده می‌کند و همهٔ پیام‌ها رمز، احراز و زمان‌دار می‌شوند. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
3. **[CONFIRMED]** محرمانگی پیشرو (PFS) با ECDH روی Curve25519 پیاده شده و کلیدها هر ساعت چرخانده می‌شوند. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
4. **[CONFIRMED]** ساعت دو طرف باید هم‌گام باشد و به‌طور پیش‌فرض اختلاف ۱۰ دقیقه پذیرفته می‌شود؛ این برای مودمی که پس از قطع برق ساعت ندارد یک پیش‌نیاز عملیاتی مهم است. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
5. **[CONFIRMED]** تجمیع روی لینک‌های متعارف باید کار کند، اما لینک‌های با تأخیر بسیار بالا (بیش از ۵۰۰ میلی‌ثانیه) فعلاً توصیه نمی‌شوند. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
6. **[CONFIRMED]** شکل‌دهی ترافیک (traffic shaping) در glorytun مهم دانسته شده، چون تأخیر را پایین نگه می‌دارد و به زمان‌بند چندمسیره کمک می‌کند، اما فعلاً باید دستی پیکربندی شود. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
7. **[CONFIRMED]** کشف MTU مسیر بدون ICMP انجام می‌شود تا به حفرهٔ سیاه ICMP وابسته نباشد. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
8. **[CONFIRMED]** تنها وابستگی اعلام‌شده libsodium نسخهٔ 1.0.4 یا بالاتر است و لینوکس سکوی اصلی است. منبع: https://github.com/angt/glorytun — دسترسی: 2026-12-26
9. **[REPORTED]** یک نمایهٔ ثانویه می‌گوید آخرین انتشار glorytun نسخهٔ 0.3.4 در مارس 2020 و آخرین push در فوریهٔ 2022 بوده است؛ این کندی نگهداری ریسک امنیتی و سازگاری است و باید پیش از هر تصمیم با مخزن اصلی بازبینی شود. منبع: https://shadowgraph.io/angt/glorytun — دسترسی: 2026-12-26
10. **[REPORTED]** در مرجع OpenMPTCProuter، پورت پیش‌فرض Glorytun برابر 65001 روی TCP و UDP و پورت‌های MLVPN برابر 65201 تا 65208 روی UDP گزارش شده است؛ این اعداد قرارداد آن پروژه‌اند، نه الزام پروتکل. منبع: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430 — دسترسی: 2026-12-26
11. **[REPORTED]** یک سند مرجع ثانویه می‌گوید glorytun و مسیر رمزنگاری عملاً برای هر تونل تک‌رشته‌ای‌اند و در آزمون سرعت یک هسته به ۱۰۰٪ می‌رسد، حتی با چند vCPU. منبع: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — دسترسی: 2026-12-26
12. **[UNKNOWN]** توان عملیاتی glorytun روی CPU دقیق D5H-EA62 و X28، با دو WAN سلولی هم‌زمان و بدون AES-NI، در منابع بررسی‌شده معلوم نیست و فقط با بنچمارک آزمایشگاهی روی همان سخت‌افزار یا شبیه‌ساز معتبر روشن می‌شود. منبع بررسی‌شده: https://github.com/angt/glorytun — دسترسی: 2026-12-26
13. **[INFERRED]** نبود AES-NI احتمالی روی مودم به معنی مسیر ChaCha20-Poly1305 است؛ پس سقف سرعت را CPU مودم تعیین می‌کند، نه فقط سرعت لینک‌ها، و تبلیغ «مجموع دو سیم‌کارت» بدون بنچمارک CPU گمراه‌کننده است. مبنای استنتاج: https://github.com/angt/glorytun — دسترسی: 2026-12-26

---

## ۴. MLVPN — گزینهٔ مقایسه‌ای

1. **[CONFIRMED]** MLVPN از الگوریتم weighted round-robin استفاده می‌کند تا بسته‌ها را متناسب با ظرفیت لینک‌های با پهنای‌باند ناهمسان بفرستد. منبع: https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn — دسترسی: 2026-12-26
2. **[CONFIRMED]** MLVPN جداسازی امتیاز دارد: فرایند ناظر با root فقط کارهای ممتاز را انجام می‌دهد و فرایند دیگر بیشتر کارها را انجام می‌دهد. منبع: https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn — دسترسی: 2026-12-26
3. **[STRONGLY_SUPPORTED]** MLVPN یک دستگاه مجازی TUN/TAP می‌سازد و ترافیک را از چند اتصال UDP رمزنگاری‌شده به سرور راه دور می‌فرستد و بسته‌ها را روی همهٔ لینک‌ها توزیع می‌کند. منبع: https://deepwiki.com/zehome/MLVPN — دسترسی: 2026-12-26
4. **[REPORTED]** یک بازنویسی Rust جدیدتر به نام mlvpn-rs وجود دارد که خود را بازنویسی MLVPN می‌داند، اما صریحاً می‌گوید هیچ کدی با نسخهٔ اصلی مشترک نیست و برای توزیع‌های جدید Debian/Ubuntu و Fedora/RHEL هدف‌گذاری شده است؛ این برای مودم 4.19 مرجع است، نه گزینهٔ آماده. منبع: https://gitlab.jpps.us/jpps/mlvpn-rs — دسترسی: 2026-12-26
5. **[INFERRED]** weighted round-robin ساده، در برابر لینک‌های سلولی با تأخیر و اتلاف متغیر، بیشتر از زمان‌بند آگاه از تأخیر glorytun در معرض بی‌نظمی ترتیب بسته (reordering) و افت TCP داخلی است؛ این باید در آزمایش با تأخیر ناهمسان سنجیده شود، نه با فرض. مبنای استنتاج: https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn — دسترسی: 2026-12-26
6. **[UNKNOWN]** وضعیت نگهداری، آخرین انتشار امنیتی و قابلیت کامپایل MLVPN اصلی برای زنجیره‌ابزار دقیق D5H/X28 در این پژوهش اثبات نشد. منبع بررسی‌شده: https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn — دسترسی: 2026-12-26

**مقایسهٔ glorytun و MLVPN:** **[INFERRED]** glorytun به‌خاطر زمان‌بند چندمسیره، shaping، کشف MTU بدون ICMP و مسیر پشتیبان، گزینهٔ اول آزمایش است و MLVPN خط مبنای ساده‌تر برای مقایسهٔ reordering و CPU است؛ هیچ‌کدام بدون بنچمارک روی سخت‌افزار هدف «برنده» اعلام نمی‌شوند. مبنا: https://github.com/angt/glorytun — دسترسی: 2026-12-26

---

## ۵. udp2raw — لایهٔ عبور از فیلتر UDP، نه پیوند

1. **[CONFIRMED]** udp2raw ترافیک UDP را با سوکت خام به ترافیک رمزنگاری‌شدهٔ FakeTCP/UDP/ICMP تبدیل می‌کند تا به عبور از دیوار آتش UDP یا محیط ناپایدار UDP کمک کند. منبع: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
2. **[CONFIRMED]** به‌تنهایی فقط UDP را تونل می‌کند و با یک VPN مبتنی بر UDP می‌تواند همهٔ ترافیک TCP/UDP/ICMP را حمل کند. منبع: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
3. **[CONFIRMED]** در حالت FakeTCP، دست‌دهی سه‌مرحله‌ای و seq/ack و چند گزینهٔ TCP شبیه‌سازی می‌شود، اما ذاتاً UDP است: تحویل بلادرنگ و خارج از ترتیب دارد و کنترل ازدحام و ارسال مجدد ندارد، پس مشکل TCP-over-TCP ایجاد نمی‌کند. منبع: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
4. **[CONFIRMED]** رمزنگاری اعلام‌شده AES-128-CBC است؛ این انتخاب قدیمی‌تر از AEADهای glorytun است و نباید لایهٔ امنیتی اصلی تلقی شود. منبع: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
5. **[CONFIRMED]** روی لینوکس به root یا قابلیت `cap_net_raw` نیاز دارد و OpenWrt از سکوهای ذکرشده است. منبع: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
6. **[REPORTED]** گزینهٔ `-a` به‌طور خودکار قواعد iptables اضافه می‌کند و udp2raw برای کار پایدار به آن قاعده وابسته است؛ تعارض این قواعد با فایروال HomeNet OS باید آزمایش شود. منبع: https://git.luxing.im/hlx98007/udp2raw-tunnel — دسترسی: 2026-12-26
7. **[REPORTED]** حالت FakeTCP صددرصد مثل TCP واقعی رفتار نمی‌کند و ارائه‌دهندهٔ اینترنت ممکن است بتواند ترافیک شبیه‌سازی‌شده را از TCP واقعی تشخیص دهد، هرچند پرهزینه است. منبع: https://archive.org/details/github.com-wangyu--udp2raw-tunnel_-_2017-08-22_04-20-25 — دسترسی: 2026-12-26
8. **[INFERRED]** ترکیب glorytun روی udp2raw روی هر WAN یعنی برای هر لینک یک نمونهٔ udp2raw، سربار سرآیند و CPU اضافه و دو لایه رمزنگاری؛ این فقط وقتی توجیه دارد که UDP مستقیم واقعاً فیلتر یا QoS شود. مبنای استنتاج: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
9. **[UNKNOWN]** در دسترس بودن `CAP_NET_RAW`، ماژول‌های iptables لازم و رفتار کرنل 4.19 استاک D5H/X28 با بسته‌های FakeTCP در منابع بررسی‌شده معلوم نیست. منبع بررسی‌شده: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26

---

## ۶. WireGuard چندمسیره — چه چیزی هست و چه چیزی نیست

1. **[CONFIRMED]** WireGuard در مارس 2020 وارد کرنل 5.6 شد و به کرنل‌های قدیمی‌تر در برخی توزیع‌ها backport شد؛ backport توزیع با کرنل استاک مودم یکی نیست. منبع: https://en.wikipedia.org/wiki/WireGuard — دسترسی: 2026-12-26
2. **[REPORTED]** پیش از 5.6، راه‌های موجود ماژول خارج از درخت با DKMS یا پیاده‌سازی‌های فضای کاربر wireguard-go و boringtun بودند. منبع: https://noferi.it/en/blog/wireguard-kernel/ — دسترسی: 2026-12-26
3. **[STRONGLY_SUPPORTED]** WireGuard خودش با یک endpoint صحبت می‌کند؛ پاسخ‌های معمول چندWAN یا failover پس از تشخیص خرابی است یا bonding با لایهٔ بیرونی که ترافیک را روی لینک‌ها پخش می‌کند. منبع: https://bramaguard.com/ — دسترسی: 2026-12-26
4. **[REPORTED]** یک لایهٔ مرجع به نام bramaguard هر بستهٔ رمزنگاری‌شدهٔ WireGuard را روی همهٔ WANهای فعال تکثیر می‌کند و گیرندهٔ WireGuard با پنجرهٔ anti-replay نسخهٔ اول را نگه می‌دارد و بقیه را حذف می‌کند؛ این افزونگی است، نه تجمیع پهنای‌باند، و ترافیک را چند برابر می‌کند. منبع: https://bramaguard.com/technology — دسترسی: 2026-12-26
5. **[INFERRED]** سه الگوی WireGuard چندWAN باید از هم جدا شوند: (الف) چند تونل WireGuard جدا + توزیع بر اساس جریان = تجمیع مجموع جریان‌ها، نه یک جریان؛ (ب) تکثیر بسته = تاب‌آوری با هزینهٔ ترافیک چندبرابری؛ (ج) WireGuard روی glorytun/MLVPN = تجمیع واقعی زیرین، اما دو لایه رمز و سربار MTU. مبنای استنتاج: https://bramaguard.com/ — دسترسی: 2026-12-26
6. **[INFERRED]** برای HomeNet OS، WireGuard بیشتر نقش «تونل داخلی آشنا برای کاربر» یا «دسترسی راه دور» دارد تا موتور پیوند؛ موتور پیوند همان glorytun/MLVPN است. مبنای استنتاج: https://bramaguard.com/ — دسترسی: 2026-12-26
7. **[UNKNOWN]** کارایی wireguard-go یا boringtun روی CPU و حافظهٔ دقیق D5H/X28 در این پژوهش سنجیده نشد و نباید از بنچمارک رایانهٔ رومیزی تعمیم داده شود. منبع بررسی‌شده: https://noferi.it/en/blog/wireguard-kernel/ — دسترسی: 2026-12-26

---

## ۷. جایگزین TCP با Xray / sing-box — وقتی UDP بسته است

1. **[STRONGLY_SUPPORTED]** REALITY ابتدا در Xray-core پیاده شد و بعد به هسته‌های دیگری مانند sing-box منتقل شد و ایده‌اش این است که سرور بدون گواهی TLS خودش، دست‌دهی واقعی یک وب‌سایت معتبر را قرض می‌گیرد. منبع: http://anubizhost.com/en/proxy-protocol-resilience-ranking-2026 — دسترسی: 2026-12-26
2. **[REPORTED]** یک رتبه‌بندی ثانویهٔ 2026، VLESS+REALITY را برای ایران و Hysteria2 را برای سرعت در UDP باز توصیه می‌کند و هشدار می‌دهد جایی که UDP به‌طور گسترده مسدود یا کند شود، Hysteria2 افت می‌کند یا می‌میرد و باید جایگزین TCP نگه داشت. منبع: http://anubizhost.com/en/proxy-protocol-resilience-ranking-2026 — دسترسی: 2026-12-26
3. **[REPORTED]** همان منبع می‌گوید در ایران، فیلترینگ SNI و مسدودسازی پروتکل غالب است و انتقالی که SNI و دست‌دهی‌اش متعلق به یک سایت واقعی مسدودنشده باشد، محرک فیلتر را فعال نمی‌کند. منبع: http://anubizhost.com/en/proxy-protocol-resilience-ranking-2026 — دسترسی: 2026-12-26
4. **[REPORTED]** یک راهنمای ثانویه می‌گوید sing-box می‌تواند هم‌زمان inboundهای REALITY روی TCP/443 و Hysteria2 روی UDP/443 را از یک پیکربندی ارائه کند، چون یکی TCP و دیگری UDP است و تداخل ندارند. منبع: https://dementor.cn/en/sing-box-server/ — دسترسی: 2026-12-26
5. **[INFERRED]** Xray/sing-box به‌تنهایی پیوند بسته‌ای نمی‌سازد: توزیع بین چند outbound در بهترین حالت بر اساس اتصال/جریان است، پس یک دانلود تک‌جریانی مجموع دو لینک را نمی‌گیرد و قطع لینک وسط جریان می‌تواند اتصال را بشکند. مبنای استنتاج: https://dementor.cn/en/sing-box-server/ — دسترسی: 2026-12-26
6. **[INFERRED]** اگر ترافیک داخلی TCP روی یک تونل TCP حمل شود، خطر TCP-over-TCP ــ ارسال مجدد دو لایه و فروپاشی گذردهی روی لینک پراتلاف ــ وجود دارد؛ udp2raw دقیقاً برای پرهیز از همین مشکل FakeTCP بدون کنترل ازدحام را تبلیغ می‌کند. مبنای استنتاج: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
7. **[INFERRED]** نقش درست Xray/sing-box در HomeNet OS «حالت بقا» است: وقتی UDP بسته است، اتصال کاربر حفظ شود، با پیام روشن در داشبورد که «پیوند فعال نیست؛ تک‌لینک TCP». مبنای استنتاج: http://anubizhost.com/en/proxy-protocol-resilience-ranking-2026 — دسترسی: 2026-12-26
8. **[UNKNOWN]** دوام REALITY در برابر فیلترینگ آیندهٔ ایران، و اینکه کدام SNI/مقصد در هر اپراتور و هر مقطع زمانی سالم می‌ماند، قابل تضمین نیست و در منابع بررسی‌شده پاسخ قطعی ندارد. منبع بررسی‌شده: http://anubizhost.com/en/proxy-protocol-resilience-ranking-2026 — دسترسی: 2026-12-26

---

## ۸. CGNAT و فیلتر UDP در ایران

### ۸.۱ CGNAT

1. **[STRONGLY_SUPPORTED]** CGNAT چند مشترک را پشت یک IP عمومی قرار می‌دهد و فضای آدرس مشترک RFC 6598 یعنی `100.64.0.0/10` برای سمت مشترک رزرو شده است. منبع: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26
2. **[STRONGLY_SUPPORTED]** پشت CGNAT، port forwarding ورودی وجود ندارد، چون نگاشت متعلق به اپراتور است و UPnP/NAT-PMP با روتر خانگی مذاکره می‌کنند، نه با دستگاه ترجمه‌کنندهٔ اپراتور. منبع: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26
3. **[STRONGLY_SUPPORTED]** NAT اپراتور اغلب رفتاری شبیه symmetric NAT دارد و برای هر مقصد پورت خارجی متفاوتی می‌دهد، که hole punching را شکست می‌دهد و ترافیک را به رله مجبور می‌کند. منبع: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26
4. **[STRONGLY_SUPPORTED]** نگاشت‌های UDP بیکار خیلی زودتر از TCP منقضی می‌شوند و همین دلیل ارسال keepalive توسط برنامه‌های موبایل است. منبع: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26
5. **[REPORTED]** یک راهنمای ثانویه می‌گوید نگاشت UDP در فایروال/CGNAT معمولاً پس از ۲۰ تا ۶۰ ثانیه بیکاری پاک می‌شود و برای WireGuard مقدار `PersistentKeepalive = 25` و روی شبکهٔ سلولی تهاجمی ۱۵ ثانیه پیشنهاد می‌کند. منبع: https://www.meshwg.com/blog/wireguard-nat-traversal-behind-cgnat-2026/ — دسترسی: 2026-12-26
6. **[INFERRED]** برای پیوند، هر WAN باید نگاشت CGNAT خودش را با ترافیک خروجی/keepalive زنده نگه دارد و VPS با IP عمومی نقطهٔ تجمیع باشد؛ اتصال ورودی مستقیم به مودم پشت CGNAT نباید در طراحی فرض شود. مبنای استنتاج: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26
7. **[INFERRED]** تغییر IP/پورت خروجی سلولی وسط کار باید به‌عنوان رویداد عادی طراحی شود: تونل باید بدون قطع جریان‌های داخلی، مسیر را دوباره ثبت کند و این باید در آزمایش با تغییر اجباری مبدأ سنجیده شود. مبنای استنتاج: https://www.meshwg.com/blog/wireguard-nat-traversal-behind-cgnat-2026/ — دسترسی: 2026-12-26
8. **[UNKNOWN]** نوع NAT، مهلت نگاشت UDP و سهمیهٔ پورت هر اپراتور ایرانی روی D5H/X28 در این پژوهش اندازه‌گیری نشد؛ اعداد بالا بازهٔ عمومی‌اند، نه مشخصهٔ اپراتور خاص. منبع بررسی‌شده: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26

### ۸.۲ فیلتر و کندسازی UDP در ایران

1. **[STRONGLY_SUPPORTED]** پژوهشی دربارهٔ ایران می‌گوید فیلتر پروتکل ملی فقط DNS و HTTP و HTTPS را عبور می‌دهد و بقیهٔ ترافیک بی‌صدا حذف می‌شود. منبع: https://arxiv.org/html/2507.14183v1 — دسترسی: 2026-12-26
2. **[STRONGLY_SUPPORTED]** همان پژوهش در اندازه‌گیری ژوئن ۲۰۲۵ می‌گوید DNS روی UDP/53 و HTTP روی 80 و HTTPS روی 443 عموماً عبور می‌کردند و پروتکل‌های دیگر، از جمله VPNهای رایج، بی‌صدا شکست می‌خوردند. منبع: https://arxiv.org/html/2507.14183v1 — دسترسی: 2026-12-26
3. **[REPORTED]** گزارش Nym از ژوئن ۲۰۲۵ می‌گوید تقریباً همهٔ پروتکل‌های UDP روی شبکه‌های اصلی غیرفعال شدند، از جمله WireGuard، QUIC، WebRTC و OpenVPN، و استثنای قابل‌توجه UDP/53 بود. منبع: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
4. **[REPORTED]** همان گزارش می‌گوید بخش‌های بزرگی از فضای IP ارائه‌دهندگان رایج VPS برای VPN ــ از جمله Hetzner، DigitalOcean و Linode ــ مسدود شدند. منبع: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
5. **[REPORTED]** همان گزارش می‌گوید حتی وقتی اتصال ممکن بود، پهنای‌باند به‌شدت کند می‌شد و خدمات کند یا ناپایدار بودند. منبع: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
6. **[INFERRED]** نتیجهٔ طراحی: سلامت UDP باید پیوسته و به‌تفکیک هر WAN سنجیده شود و داشبورد سه حالت را جدا نشان دهد ــ «پیوند UDP»، «تک‌مسیر UDP» و «بقای TCP» ــ تا کاربر افت تجمیع را با خرابی دستگاه اشتباه نگیرد. مبنای استنتاج: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
7. **[INFERRED]** استفاده از UDP/53 برای حمل تونل پیوند، با توجه به نقش حیاتی DNS و احتمال محدودیت نرخ/اندازه روی آن پورت، نباید مسیر اصلی باشد و در این سند توصیه نمی‌شود. مبنای استنتاج: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
8. **[UNKNOWN]** وضعیت فیلتر UDP در لحظهٔ خواندن این سند، به‌تفکیک اپراتور و شهر، از منابع تاریخی بالا قابل نتیجه‌گیری نیست و نیازمند اندازه‌گیری تازه و مجاز است. منبع بررسی‌شده: https://arxiv.org/html/2507.14183v1 — دسترسی: 2026-12-26

---

## ۹. اندازه‌گذاری VPS برای کاربر ایران

### ۹.۱ اصول

1. **[CONFIRMED]** مرجع OpenMPTCProuter می‌گوید VPS باید کمترین تأخیر ممکن نسبت به اتصال‌های کاربر داشته باشد و روی بیشتر VPSهای KVM x86_64 با حداقل ۱۰۲۴ مگابایت RAM کار می‌کند و با LXC یا Docker کار نمی‌کند. منبع: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430 — دسترسی: 2026-12-26
2. **[REPORTED]** یک سند مرجع ثانویه قاعدهٔ سرانگشتی می‌دهد که پورت VPS باید بیش از حدود ۱۲۰٪ مجموع هدف باشد تا سربار پروتکل پوشش داده شود. منبع: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — دسترسی: 2026-12-26
3. **[REPORTED]** همان سند می‌گوید فرکانس تک‌رشته‌ای محدودیت واقعی است و دست‌کم ۲ vCPU بگیرید تا کار سیستم‌عامل و IRQ روی همان هستهٔ رمزنگاری نیفتد. منبع: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — دسترسی: 2026-12-26
4. **[INFERRED]** برای HomeNet OS که موتورش فضای کاربر است و به کرنل MPTCP روی VPS نیاز ندارد، الزام KVM از جنس «کرنل اختصاصی» نیست؛ اما TUN، سوکت خام برای udp2raw و iptables روی VPS باید پیش از خرید اثبات شود و کانتینر ارزان بدون این‌ها ممکن است بی‌مصرف باشد. مبنای استنتاج: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430 — دسترسی: 2026-12-26

### ۹.۲ محاسبهٔ ترافیک ماهانه — [INFERRED]

- **[INFERRED]** فرمول: ترافیک یک جهت در ماه ≈ سرعت متوسط (Mbps) × ۰٫۳۲۴ ترابایت. پس ۱۰ Mbps متوسط شبانه‌روزی ≈ ۳٫۲۴ TB و ۱۰۰ Mbps ≈ ۳۲٫۴ TB در یک جهت است؛ VPS هم دریافت و هم ارسال می‌کند، پس بسته به نحوهٔ محاسبهٔ ارائه‌دهنده، ترافیک قابل‌صورتحساب می‌تواند نزدیک دو برابر ترافیک مفید کاربر باشد. مبنای محاسبه: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — دسترسی: 2026-12-26

| سناریوی کاربر | فرض مصرف مفید ماهانه | ترافیک عبوری VPS | نتیجهٔ اندازه‌گذاری |
|---|---|---|---|
| **[INFERRED]** خانگی سبک | ۳۰۰ GB | حدود ۰٫۶ TB رفت‌وبرگشت | کوچک‌ترین VPS با ترافیک ≥۲ TB کافی است |
| **[INFERRED]** خانگی پرمصرف/استریم | ۱ TB | حدود ۲ TB رفت‌وبرگشت | ترافیک ≥۵ TB یا سقف سخاوتمندانه لازم است |
| **[INFERRED]** دفتر کوچک، چند کاربر | ۳ TB | حدود ۶ TB رفت‌وبرگشت | ترافیک ≥۱۰ TB و ۲+ vCPU |
| **[INFERRED]** اشتراک بین چند خانوار | ۱۰ TB | حدود ۲۰ TB رفت‌وبرگشت | سقف ۲۰ TB مرزی است؛ هزینهٔ مازاد و سوءاستفاده باید مدل شود |

- **[INFERRED]** اعداد جدول فرض سناریویی‌اند، نه اندازه‌گیری مصرف کاربران ایران؛ پیش از قیمت‌گذاری محصول باید با دادهٔ واقعی و رضایت کاربر جایگزین شوند. مبنای احتیاط: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — دسترسی: 2026-12-26

### ۹.۳ مشخصات پیشنهادی — [INFERRED]

| سطح | vCPU | RAM | ترافیک ماهانه | کاربرد |
|---|---|---|---|---|
| **[INFERRED]** آزمایش/یک خانوار سبک | ۲ | ۲ GB | ≥۲ TB | اثبات glorytun + جایگزین TCP |
| **[INFERRED]** خانوار پرمصرف | ۲ تا ۴، فرکانس بالا | ۴ GB | ≥۱۰ TB | استریم و چند دستگاه |
| **[INFERRED]** چند خانوار/دفتر | ۴+ | ۸ GB | ≥۲۰ TB یا نامحدود واقعی | فقط با مدل هزینهٔ مازاد و محدودیت هر کاربر |

- **[INFERRED]** RAM به‌ندرت گلوگاه تونل است؛ CPU تک‌رشته‌ای، کیفیت شبکهٔ ارائه‌دهنده و سقف ترافیک زودتر گلوگاه می‌شوند. مبنای استنتاج: https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — دسترسی: 2026-12-26
- **[UNKNOWN]** تأخیر واقعی تهران/شهرهای ایران تا هر شهر VPS، در هر اپراتور و هر ساعت، در این پژوهش اندازه‌گیری نشد؛ انتخاب شهر بدون ping و آزمون گذردهی از داخل ایران حدس است. منبع بررسی‌شده: https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430 — دسترسی: 2026-12-26
- **[INFERRED]** به‌جای یک VPS «بهترین»، معماری باید جابه‌جایی سریع بین دست‌کم دو ارائه‌دهنده/شهر را پشتیبانی کند، چون مسدودسازی فضای IP ارائه‌دهنده در ایران گزارش شده است. مبنای استنتاج: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26

---

## ۱۰. هزینه‌ها

> **[REPORTED]** قیمت‌های زیر از منابع ثانویهٔ 2026 آمده‌اند و با هم اختلاف دارند؛ پیش از هر خرید باید از صفحهٔ رسمی ارائه‌دهنده بازبینی شوند و مالیات، IPv4 اضافه و هزینهٔ مازاد ترافیک جدا حساب شود. منبع نمونه: https://bex.co/blog/2026/08/23/hetzner-cx22-vs-ax41-cloud-vm-vs-bare-metal-paas — دسترسی: 2026-12-26

1. **[REPORTED]** برای Hetzner CX22 با ۲ vCPU اشتراکی، ۴ GB RAM، دیسک ۴۰ GB و ۲۰ TB ترافیک، قیمت‌های گزارش‌شدهٔ 2026 بین حدود ۳٫۲۹ تا ۴٫۵۰ یورو در ماه، بسته به زمان و مالیات، متفاوت‌اند. منبع: https://www.crondaily.com/reviews/hetzner-cloud-review/ — دسترسی: 2026-12-26
2. **[REPORTED]** همان ردهٔ Hetzner شامل ۲۰ TB ترافیک است و مازاد حدود ۱ تا ۱٫۱۹ یورو به ازای هر TB گزارش شده است. منبع: https://bex.co/blog/2026/08/23/hetzner-cx22-vs-ax41-cloud-vm-vs-bare-metal-paas — دسترسی: 2026-12-26
3. **[REPORTED]** یک منبع دیگر هشدار می‌دهد CX22 بازنشسته و با CX23 جایگزین شده و ردهٔ ورودی اکنون حدود ۵٫۴۹ یورو بدون مالیات است؛ پس بودجه باید با قیمت بالاتر بسته شود، نه قیمت تاریخی تبلیغ‌شده. منبع: https://bex.co/blog/2026/08/20/coolify-cloud-five-dollars-vs-hetzner-cx22-raw-box-teardown — دسترسی: 2026-12-26
4. **[REPORTED]** برای Vultr، پلن ۱ vCPU و ۱ GB RAM و ۱ TB ترافیک حدود ۵ دلار و پلن ۲ GB RAM و ۲ TB ترافیک حدود ۱۰ دلار در ماه گزارش شده است. منبع: https://vps-minute.com/en/blog/comparisons/vultr-pricing — دسترسی: 2026-12-26
5. **[REPORTED]** Vultr علاوه بر سهمیهٔ هر نمونه، ۲ TB پهنای‌باند رایگان ماهانه به ازای هر حساب می‌دهد و مازاد جداگانه صورتحساب می‌شود. منبع: https://vps-minute.com/en/blog/comparisons/vultr-pricing — دسترسی: 2026-12-26
6. **[INFERRED]** مقایسهٔ اقتصادی: برای مصرف بالای چند ترابایت، سقف ۲۰ TB ردهٔ ارزان Hetzner از نظر ترافیک بسیار سخاوتمندانه‌تر از ۱ تا ۲ TB ردهٔ هم‌قیمت Vultr است، اما ریسک مسدودسازی فضای IP Hetzner در ایران این مزیت را خنثی می‌کند و نباید تنها گزینه باشد. مبنای استنتاج: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
7. **[INFERRED]** هزینهٔ واقعی ماهانهٔ کاربر = VPS + مازاد ترافیک + IP/پشتیبان + کارمزد پرداخت بین‌المللی + زمان نگهداری؛ برای کاربر ایران، دشواری پرداخت و تمدید می‌تواند از خود قیمت VPS مهم‌تر باشد. مبنای استنتاج: https://bex.co/blog/2026/08/23/hetzner-cx22-vs-ax41-cloud-vm-vs-bare-metal-paas — دسترسی: 2026-12-26
8. **[UNKNOWN]** امکان خرید، پرداخت، احراز هویت و تمدید هر ارائه‌دهنده برای کاربر ساکن ایران، و اثر تحریم/شرایط استفادهٔ ارائه‌دهنده، در این پژوهش بررسی حقوقی نشد و نباید به کاربر وعده داده شود. منبع بررسی‌شده: https://www.crondaily.com/reviews/hetzner-cloud-review/ — دسترسی: 2026-12-26

---

## ۱۱. ریسک‌ها

| ریسک | برچسب و شرح | منبع و تاریخ |
|---|---|---|
| **[REPORTED]** مسدودسازی IP ارائه‌دهنده | فضای IP ارائه‌دهندگان رایج VPS در ایران مسدود شده است؛ IP «تمیز» امروز تضمین فردا نیست | https://nym.com/blog/nym-iran-report-2025 — 2026-12-26 |
| **[STRONGLY_SUPPORTED]** فیلتر پروتکل/UDP | فقط DNS/HTTP/HTTPS عبور می‌کند و بقیه حذف می‌شود؛ پیوند UDP در آن مقطع از کار می‌افتد | https://arxiv.org/html/2507.14183v1 — 2026-12-26 |
| **[REPORTED]** نگهداری glorytun | آخرین انتشار گزارش‌شده 2020 و آخرین push گزارش‌شده 2022 است؛ آسیب‌پذیری اصلاح‌نشده ممکن است | https://shadowgraph.io/angt/glorytun — 2026-12-26 |
| **[CONFIRMED]** هم‌گامی ساعت glorytun | اختلاف بیش از ۱۰ دقیقه پیش‌فرض پذیرفته نمی‌شود؛ بوت بدون RTC/NTP می‌تواند تونل را بشکند | https://github.com/angt/glorytun — 2026-12-26 |
| **[CONFIRMED]** نیاز root/CAP_NET_RAW در udp2raw | سطح حمله و تعارض iptables روی مودم و VPS | https://github.com/wangyu-/udp2raw — 2026-12-26 |
| **[REPORTED]** تشخیص FakeTCP | ارائه‌دهنده ممکن است FakeTCP را از TCP واقعی تشخیص دهد | https://archive.org/details/github.com-wangyu--udp2raw-tunnel_-_2017-08-22_04-20-25 — 2026-12-26 |
| **[INFERRED]** CPU مودم | رمزنگاری فضای کاربر روی دو لینک می‌تواند پیش از اشباع لینک، CPU را اشباع کند و تأخیر را بالا ببرد | https://github.com/angt/glorytun — 2026-12-26 |
| **[INFERRED]** ناهمگونی تأخیر لینک‌ها | اختلاف تأخیر زیاد سلولی/ثابت باعث reordering و افت TCP داخلی می‌شود؛ glorytun لینک +۵۰۰ms را توصیه نمی‌کند | https://github.com/angt/glorytun — 2026-12-26 |
| **[INFERRED]** نقطهٔ شکست واحد VPS | خرابی، تعلیق حساب یا اتمام ترافیک VPS یعنی قطع همهٔ کاربران آن گره | https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — 2026-12-26 |
| **[INFERRED]** حریم خصوصی و سوءاستفاده | VPS همهٔ ترافیک خروجی را می‌بیند و IP خروجی مشترک، مسئولیت سوءاستفاده و مسدودسازی سرویس‌ها را متمرکز می‌کند | https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md — 2026-12-26 |
| **[INFERRED]** هزینهٔ مازاد ترافیک | اشتراک چند خانوار روی سقف کم‌ترافیک می‌تواند صورتحساب غافلگیرکننده بسازد؛ سقف و هشدار لازم است | https://vps-minute.com/en/blog/comparisons/vultr-pricing — 2026-12-26 |
| **[UNKNOWN]** انطباق حقوقی | وضعیت حقوقی ارائهٔ چنین سرویسی به کاربران ایران در این سند بررسی نشده است | https://nym.com/blog/nym-iran-report-2025 — 2026-12-26 |

---

## ۱۲. وظایف کدنویس با معیار پذیرش — فقط آزمایشگاه

> **[INFERRED]** همهٔ وظایف زیر در QEMU/netns یا روی میز آزمایش انجام می‌شوند؛ هیچ‌کدام تماس با D5H/X28 تولیدی، فلش یا نوشتن روی GitHub را شامل نمی‌شود. مبنای دامنه: https://github.com/angt/glorytun — دسترسی: 2026-12-26

### T1 — خط مبنای glorytun در netns
- **[INFERRED]** ساخت دو namespace به‌عنوان WAN-A/WAN-B با تأخیر، اتلاف و سقف نرخ قابل تنظیم و یک namespace به‌عنوان VPS و اجرای glorytun دو سر تونل. مبنا: https://github.com/angt/glorytun — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** یک جریان TCP تک‌اتصالی با iperf3 دست‌کم ۸۰٪ مجموع دو لینک هم‌تأخیر را بگیرد؛ قطع یک WAN وسط انتقال، اتصال را نشکند و بازیابی بدون راه‌اندازی مجدد تونل رخ دهد؛ گزارش CPU، reordering و تأخیر ضمیمه شود. مبنا: https://github.com/angt/glorytun — دسترسی: 2026-12-26

### T2 — مقایسهٔ MLVPN با همان بستر
- **[INFERRED]** اجرای MLVPN روی دقیقاً همان netns و همان پروفایل‌های تأخیر/اتلاف T1. مبنا: https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** جدول مقایسهٔ گذردهی تک‌جریان، تأخیر، CPU و رفتار هنگام قطع لینک برای سه حالت تأخیر برابر، اختلاف ۵۰ms و اختلاف ۱۵۰ms منتشر شود و هیچ ادعای برتری بدون دادهٔ خام پذیرفته نشود. مبنا: https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn — دسترسی: 2026-12-26

### T3 — شبیه‌سازی CGNAT و تغییر مبدأ
- **[INFERRED]** قرار دادن NAT متقارن شبیه‌سازی‌شده جلوی هر WAN، انقضای نگاشت UDP در ۳۰ ثانیه و تغییر اجباری IP/پورت خروجی وسط انتقال. مبنا: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** keepalive انتخاب‌شده نگاشت را در ۱۰ دقیقه بیکاری زنده نگه دارد؛ پس از تغییر مبدأ، تونل بدون قطع جریان داخلی بازیابی شود؛ سربار keepalive بر حسب بایت/ساعت گزارش شود. مبنا: https://www.meshwg.com/blog/wireguard-nat-traversal-behind-cgnat-2026/ — دسترسی: 2026-12-26

### T4 — فیلتر UDP و جایگزین TCP
- **[INFERRED]** مسدود کردن همهٔ UDP خروجی به‌جز DNS در بستر آزمایش و فعال‌سازی خودکار مسیر Xray یا sing-box روی TCP/443. مبنا: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** تشخیص فیلتر و جابه‌جایی به TCP در زمان مشخص و قابل اندازه‌گیری رخ دهد؛ داشبورد حالت «بقای TCP، بدون پیوند» را صریح نشان دهد؛ با باز شدن UDP، بازگشت به پیوند بدون نوسان رفت‌وبرگشتی (flapping) انجام شود. مبنا: http://anubizhost.com/en/proxy-protocol-resilience-ranking-2026 — دسترسی: 2026-12-26

### T5 — udp2raw زیر glorytun
- **[INFERRED]** اجرای glorytun روی دو نمونهٔ udp2raw FakeTCP و سنجش سربار نسبت به UDP مستقیم، همراه با ثبت قواعد iptables افزوده‌شده. مبنا: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** افت گذردهی و افزایش CPU و MTU مؤثر اندازه‌گیری و گزارش شود؛ حذف udp2raw قواعد iptables را پاک کند؛ بدون `CAP_NET_RAW` خطای روشن و بدون سقوط خاموش رخ دهد. مبنا: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26

### T6 — ساعت، MTU و shaping
- **[INFERRED]** آزمون اختلاف ساعت بیش از ۱۰ دقیقه، MTUهای 1280/1400/1500 و shaping دستی glorytun روی لینک ناهمسان. مبنا: https://github.com/angt/glorytun — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** رفتار هر حالت مستند شود؛ پیکربندی پیش‌فرض پیشنهادی با دلیل عددی ارائه شود؛ هیچ حالت «کار می‌کند» بدون لاگ و اندازه‌گیری پذیرفته نشود. مبنا: https://github.com/angt/glorytun — دسترسی: 2026-12-26

### T7 — مدل هزینه و سقف ترافیک VPS
- **[INFERRED]** پیاده‌سازی شمارندهٔ ترافیک هر کاربر/گره، هشدار در ۷۰٪ و ۹۰٪ سقف و توقف نرم پیش از مازاد پرهزینه، با شبیه‌سازی سناریوهای بخش ۹.۲. مبنا: https://vps-minute.com/en/blog/comparisons/vultr-pricing — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** در شبیه‌سازی، هیچ سناریویی بدون هشدار از سقف عبور نکند و هزینهٔ ماهانهٔ هر سناریو با فرمول قابل بازبینی محاسبه شود. مبنا: https://bex.co/blog/2026/08/23/hetzner-cx22-vs-ax41-cloud-vm-vs-bare-metal-paas — دسترسی: 2026-12-26

### T8 — ممیزی نگهداری و امنیت وابستگی‌ها
- **[INFERRED]** ثبت نسخه، آخرین انتشار، مجوز و وابستگی‌های glorytun، MLVPN، udp2raw، Xray و sing-box و بررسی آسیب‌پذیری‌های شناخته‌شده در زمان ممیزی. مبنا: https://shadowgraph.io/angt/glorytun — دسترسی: 2026-12-26
- **معیار پذیرش:** **[INFERRED]** برای هر جزء یک حکم «قابل قبول برای آزمایش / نیازمند جایگزین / رد» با شاهد و تاریخ صادر شود و اجرای هر جزء با حداقل امتیاز ممکن مستند شود. مبنا: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26

---

## ۱۳. پرسش‌های باز

1. **[UNKNOWN]** CPU، RAM، TUN و `CAP_NET_RAW` دقیق روی D5H-EA62 و X28 با کرنل استاک چیست؟ منبع بررسی‌شده: https://github.com/wangyu-/udp2raw — دسترسی: 2026-12-26
2. **[UNKNOWN]** هر اپراتور ایرانی روی هر دستگاه چه نوع NAT و مهلت نگاشت UDP دارد؟ منبع بررسی‌شده: https://devicefarm.io/glossary/cgnat — دسترسی: 2026-12-26
3. **[UNKNOWN]** کدام شهر/ارائه‌دهندهٔ VPS در عمل از ایران کمترین تأخیر و کمترین مسدودسازی را دارد؟ منبع بررسی‌شده: https://nym.com/blog/nym-iran-report-2025 — دسترسی: 2026-12-26
4. **[UNKNOWN]** آیا glorytun با وجود کندی نگهداری گزارش‌شده، برای محصول قابل قبول است یا باید فورک و نگهداری داخلی شود؟ منبع بررسی‌شده: https://shadowgraph.io/angt/glorytun — دسترسی: 2026-12-26
5. **[UNKNOWN]** مصرف واقعی ماهانه و تمایل پرداخت کاربر هدف ایران چقدر است تا اندازه‌گذاری بخش ۹ از فرض به داده تبدیل شود؟ منبع بررسی‌شده: https://www.crondaily.com/reviews/hetzner-cloud-review/ — دسترسی: 2026-12-26

---

## ۱۴. منابع

همهٔ منابع زیر در تاریخ **2026-12-26** دسترسی شده‌اند:

- https://github.com/angt/glorytun
- https://shadowgraph.io/angt/glorytun
- https://github.com/zehome/MLVPN/blob/ev/man/mlvpn.1.ronn
- https://deepwiki.com/zehome/MLVPN
- https://gitlab.jpps.us/jpps/mlvpn-rs
- https://github.com/wangyu-/udp2raw
- https://git.luxing.im/hlx98007/udp2raw-tunnel
- https://archive.org/details/github.com-wangyu--udp2raw-tunnel_-_2017-08-22_04-20-25
- https://www.mptcp.dev/setup.html
- https://w0rxbend.github.io/saltmere/articles/linux-tools/2026-08-07-mptcp-multipath-tcp/
- https://en.wikipedia.org/wiki/WireGuard
- https://noferi.it/en/blog/wireguard-kernel/
- https://bramaguard.com/
- https://bramaguard.com/technology
- https://github.com/Ysurac/openmptcprouter/wiki
- https://github.com/Ysurac/openmptcprouter/wiki/Install-or-update-the-VPS/d80405542a72cdd3b185b84a4a8738b27d45c430
- https://github.com/mhalaba/niab-network-in-a-box/blob/HEAD/docs/en/03-software-bonding.md
- http://anubizhost.com/en/proxy-protocol-resilience-ranking-2026
- https://dementor.cn/en/sing-box-server/
- https://arxiv.org/html/2507.14183v1
- https://nym.com/blog/nym-iran-report-2025
- https://devicefarm.io/glossary/cgnat
- https://www.meshwg.com/blog/wireguard-nat-traversal-behind-cgnat-2026/
- https://www.crondaily.com/reviews/hetzner-cloud-review/
- https://bex.co/blog/2026/08/23/hetzner-cx22-vs-ax41-cloud-vm-vs-bare-metal-paas
- https://bex.co/blog/2026/08/20/coolify-cloud-five-dollars-vs-hetzner-cx22-raw-box-teardown
- https://vps-minute.com/en/blog/comparisons/vultr-pricing
