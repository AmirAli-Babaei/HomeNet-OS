# سیستم‌عامل‌ها و فرم‌ورهای روتر/مودم — پژوهش برای HomeNet OS

> تاریخ تهیه: ۲۰۲۶-۱۲-۲۵ (Asia/Tehran) — پژوهش فقط، بدون هیچ نوشتن در GitHub.
> روش: `browser.search` / `browser.open` روی منابع رسمی پروژه‌ها، ریلیز نوت‌ها و در نبود آن‌ها منابع ثانویه.
> قرارداد برچسب: **[تأییدشده]** = در منبع رسمی/ریلیز/ریپوی خود پروژه دیده شد. **[ادعا/ثانویه]** = وبلاگ، فروم، ویکی‌پدیا یا استنتاج؛ قبل از تصمیم محصولی باید روی سخت‌افزار/سورس خودمان راستی‌آزمایی شود. **[استنتاج برای HomeNet]** = نتیجه‌گیری ما، نه گفتهٔ منبع.

---

## ۱) یافته‌ها

### ۱٫۱ جدول مقایسهٔ سریع

| گزینه | کلاس سخت‌افزار هدف | کرنل (نماینده) | فایروال | توسعه‌پذیری پنل/هستهٔ سفارشی | لایسنس | سند رسمی |
|---|---|---|---|---|---|---|
| **OpenWrt** | تقریباً همهٔ روترهای مصرفی/حرفه‌ای، x86، SBC؛ +۱۹۷۰ دستگاه در 24.10 و +۲۱۸۰ در 25.12 **[تأییدشده]** | 24.10: ‏6.6‏؛ 25.12: ‏6.12‏ **[تأییدشده]** | firewall4/fw4 روی **nftables** از 22.03 **[تأییدشده]** | بسیار بالا: feed اختصاصی، پکیج، LuCI app، UCI/ubus، procd/netifd | GPL-2.0 (پکیج‌ها هرکدام لایسنس خود) **[تأییدشده]** | https://openwrt.org/docs/guide-developer/start |
| **ImmortalWrt** | مثل OpenWrt + دستگاه‌های بیشتر، به‌ویژه بازار چین **[تأییدشده: ادعای خود پروژه]** | هم‌خانوادهٔ برنچ OpenWrt متناظر؛ شاخه‌های قدیمی‌تر با درایور MTK روی 5.4 هم دیده می‌شود **[ادعا/ثانویه]** | مثل OpenWrt متناظر (fw4/nft در برنچ‌های جدید) **[استنتاج]** | بالا، ولی هک‌های non-upstreamable؛ ریسک واگرایی از آپ‌استریم | GPL-2.0-only **[تأییدشده]** | https://github.com/immortalwrt/immortalwrt/ |
| **Padavan** | MediaTek/Ralink MT7620/MT7621/MT7628، RT3883 (MIPS) **[تأییدشده از کانفیگ‌ها]** | کلاسیک 3.4.x؛ فورک padavan-4.4 روی 4.4.198 **[تأییدشده]** | **iptables legacy** ‏(1.4.16.3) + ipset + HW NAT/PPE **[ادعا/ثانویه، سازگار با سورس]** | متوسط/پایین: مونولیتیک، NVRAM، httpd اختصاصی؛ پنل سفارشی یعنی فورک کل فرم‌ور | ترکیبی GPL + درایورهای باینری وندور **[ادعا/ثانویه]** | https://github.com/simonchen/padavan-4.4 |
| **FreshTomato** | فقط Broadcom ARM/MIPS (و AX) **[تأییدشده]** | ARM: ‏2.6.36.4brcmarm‏؛ MIPS: ‏2.6.22.19‏ (به‌علت درایور باینری Broadcom) **[ادعا/ثانویه، چند منبع هم‌سو]** | **iptables legacy** ‏(تا 1.8.x legacy در بیلدهای جدیدتر) + ebtables **[ادعا/ثانویه]** | پایین: اسکریپت‌های init/firewall/wanup، Entware روی USB/JFFS؛ بدون مدیر پکیج بومی | GPL + اجزای proprietary Broadcom **[ادعا/ثانویه]** | https://freshtomato.org و https://wiki.freshtomato.org/doku.php/start?do=export_xhtml |
| **DD-WRT** | بسیار گسترده: Broadcom، Atheros/Qualcomm، MediaTek، Marvell، x86 **[ادعا/ثانویه]** | وابسته به پلتفرم: K2.4/K2.6 قدیمی تا 3.10/4.4 و جدیدتر در بیلدهای rolling **[ادعا/ثانویه]** | **iptables/IPset** ‏(SPI) **[تأییدشده در حد فهرست قابلیت]** | پایین/متوسط: بیلدهای مونولیتیک micro/mini/std/mega، NVRAM، اسکریپت؛ ساخت سفارشی پیچیده | «مختلف: proprietary و آزاد»؛ فعال‌سازی پولی برای x86/حرفه‌ای **[ادعا/ثانویه]** | https://en.wikipedia.org/wiki/DD-WRT (سایت رسمی: dd-wrt.com) |
| **Gargoyle** | زیرمجموعهٔ OpenWrt: ath79، bcm27xx/47xx، ipq40xx/806x، mediatek، mvebu، ramips، rockchip، x86؛ حداقل 8MB فلش/32MB RAM **[ادعا/ثانویه]** | = بیس OpenWrt آن ریلیز (مثلاً 1.15 روی 24.10) **[ادعا/ثانویه]** | = OpenWrt متناظر + QoS/کووتای اختصاصی خودش | متوسط: در اصل فرانت‌اند روی OpenWrt؛ از نظر معماری نزدیک‌ترین الگو به «پنل HomeNet روی OpenWrt» | GPLv2 (رابط وب، با clarification) **[ادعا/ثانویه]** | https://en.wikipedia.org/wiki/Gargoyle_(router_firmware) و gargoyle-router.com |
| **MediaTek SDK (mtk-openwrt-feeds)** | MT7981/7986/7988 و Filogic MT798x **[تأییدشده]** | 21.02→5.4؛ 24.10→6.6؛ 25.12→6.12 **[تأییدشده]** | = بیس OpenWrt؛ به‌علاوهٔ شتاب‌دهی وندور (PPE/HW NAT، درایور mt_wifi بسته در بسیاری از استاک‌ها) | بالا از نظر feed/patch روی OpenWrt وانیلا، ولی وابستگی به پچ‌ها و باینری‌های وندور | ترکیبی: OpenWrt GPL + اجزای وندور با شرایط خودشان **[استنتاج/احتیاط حقوقی]** | https://github.com/mediatek/mtk-openwrt-feeds |
| **Qualcomm QSDK** | IPQ50xx/60xx/807x/806x و رادیوهای QCN/ath11k **[تأییدشده در حد منابع پروژه‌های QSDK]** | QSDKهای قدیمی 4.4.60/5.4.250 (حتی 32بیتی روی SoC ‏64بیتی)؛ QSDK 11.5/12.5/14.0 جدیدتر **[ادعا/ثانویه]** | iptables/nft بسته به بیس + **NSS/ECM** برای offload (خارج از آپ‌استریم) | متوسط: OpenWrt-محور ولی با درایور/فرم‌ور NSS بسته و پچ‌های تهاجمی کرنل | ترکیبی GPL + باینری NSS/وای‌فای Qualcomm | https://openwrt.org/unsupported/nss_acceleration |
| **Buildroot (خام)** | هر برد لینوکسی؛ بدون target روتری آماده | هر کرنلی که خودمان پین کنیم | خودمان: nft یا iptables | کامل، ولی همه‌چیز (netifd/UCI/پنل/آپدیت) را باید بسازیم | GPL و لایسنس هر پکیج؛ خروجی legal-info | https://buildroot.org (مقایسه‌ها در منابع §۲) |
| **Yocto/OpenEmbedded** | محصول/خانوادهٔ محصول، BSP وندورها | هر کرنلی؛ BSP وندور تعیین‌کننده | خودمان | کامل + لایه/رسيپی، SDK، فید پکیج، SBOM/SPDX؛ منحنی یادگیری تند | مثل Buildroot + مانیفست لایسنس/SPDX | https://www.yoctoproject.org (مقایسه‌ها در منابع §۲) |

### ۱٫۲ OpenWrt — ستون فقرات محتمل HomeNet

**بیلد سیستم.** OpenWrt یک buildroot سفارشی (Makefile/Kconfig) است که تول‌چین، کرنل، پکیج‌ها و ایمیج هر target/subtarget را از سورس می‌سازد: `./scripts/feeds update -a && ./scripts/feeds install -a && make menuconfig && make`. **[تأییدشده]** سه ابزار از یک درخت بیرون می‌آیند و نباید قاطی شوند:

- **Buildroot کامل:** برای تغییر کرنل/target/تول‌چین، افزودن برد، و تولید SDK/ImageBuilder خودمان.
- **SDK:** تول‌چین و هدرهای آمادهٔ یک target برای کامپایل فقط پکیج‌ها؛ برای feed اختصاصی HomeNet کافی است، به شرط هم‌نسخه بودن با کرنل ایمیج (kmodها به vermagic دقیق کرنل گره خورده‌اند). **[تأییدشده/ثانویهٔ معتبر]**
- **ImageBuilder:** بدون کامپایلر؛ ایمیج را از پکیج‌های آمادهٔ همان ریلیز + فایل‌های `files/` + اسکریپت‌های `uci-defaults` سرهم می‌کند؛ برای ایمیج per-SKU/مشتری و تکرارپذیری عالی است. **[تأییدشده]**

**Feeds.** پکیج‌ها از feed می‌آیند (`feeds.conf.default`: ‏packages، luci، routing، telephony و…؛ هر feed یک ریپوی جدا). الگوی درست برای HomeNet: **feed اختصاصی خودمان** (`src-git homenet …`) به‌جای دست‌کاری درخت OpenWrt؛ هسته/پنل به‌صورت پکیج‌های استاندارد با Makefile پکیج. **[تأییدشده + استنتاج]**

**کرنل و ریلیز.** 24.10.0 کرنل 6.6.73 برای همهٔ targetها، فقط opkg (APK پشتیبانی نمی‌شود) و +۱۹۷۰ دستگاه دارد. **[تأییدشده — ریلیز رسمی]** سری 25.12 کرنل 6.12 و گذار opkg→**apk** (Alpine Package Keeper) را دارد؛ دلیل اعلام‌شده: فورک opkg دیگر نگه‌داری نمی‌شود و apk فعال است؛ نام بیشتر پکیج‌ها عوض نشده ولی آرگومان‌های CLI فرق می‌کند و چیت‌شیت رسمی مهاجرت وجود دارد. **[تأییدشده — ریلیز کاندیدهای رسمی 25.12]** نکتهٔ عملی: apk روی OpenWrt یعنی پکیج‌های خود OpenWrt با فرمت apk، نه سازگاری با ریپوی Alpine. **[ادعا/ثانویه، ولی بدیهی از نظر معماری]**

**DSA در برابر swconfig.** از 21.02 مهاجرت به DSA (Distributed Switch Architecture) شروع شد: هر پورت سوییچ یک اینترفیس جدا (lan1…lan4, wan) و VLAN با bridge VLAN filtering در `/etc/config/network`. در 24.10 هم ipq806x به DSA رفت و برای آن مسیر مهاجرت کانفیگ از swconfig وجود ندارد (آپگرید بدون حفظ کانفیگ). **[تأییدشده]** برای HomeNet یعنی مدل دادهٔ پورت/VLAN باید از اول DSA-محور باشد و برای دستگاه‌های swconfig قدیمی یک لایهٔ ترجمه/تشخیص جدا لازم است. **[استنتاج]**

**فایروال: nft در برابر iptables legacy.** از 22.03 پیش‌فرض firewall4 (fw4) است که کانفیگ UCI فایروال را به قواعد **nftables** ترجمه می‌کند و جای firewall3 مبتنی بر iptables را گرفته؛ ایمیج‌های پیش‌فرض ابزار legacy ندارند. **[تأییدشده/ثانویهٔ هم‌سو با ریلیز نوت‌ها]** برای کرنل 4.19 هدف HomeNet: nftables و xtables-compat از کرنل ≥4.2 وجود دارند و `iptables-nft` روی زیرسیستم nf_tables کار می‌کند، در حالی که `iptables-legacy` از API قدیمی getsockopt/setsockopt استفاده می‌کند؛ پس روی 4.19 هر دو مسیر از نظر کرنل ممکن‌اند، مشروط به کانفیگ کرنل (`CONFIG_NF_TABLES`، `nft_compat`، ماژول‌های xt_*) و نسخهٔ userspace. **[تأییدشده از manpageها]** خطر اصلی مخلوط‌کردن legacy و nft روی یک دستگاه و تکیه بر اکستنشن‌هایی است که در nft_compat نیستند. **[استنتاج]**

**sysupgrade و overlay.** مدل کلاسیک: rootfs فقط‌خواندنی SquashFS (در مدل‌های جدیدتر FIT شامل کرنل+DTB+rootfs) + overlay قابل‌نوشتن (JFFS2 روی NOR، UBIFS روی NAND، ext4/F2FS روی بلوک)؛ sysupgrade ایمیج جدید می‌نویسد و فقط کانفیگ (`/etc/config` و فایل‌های `/etc/sysupgrade.conf`) را نگه می‌دارد، پکیج‌های نصب‌شده با opkg/apk از دست می‌روند مگر Attended Sysupgrade/owut آن‌ها را در ایمیج جدید بگنجاند. **[تأییدشده/ثانویهٔ معتبر]** نتیجه برای HomeNet: هر چیزی که باید بماند یا باید داخل ایمیج باشد (ImageBuilder/feed) یا در فهرست حفظ sysupgrade و با مهاجرت کانفیگ نسخه‌دار. **[استنتاج]**

**A/B و dual-partition.** OpenWrt آپ‌استریم به‌صورت عمومی A/B یکپارچه ندارد؛ بعضی دستگاه‌ها (مثلاً Linksys WRT3200ACM و برخی ramipsها) دو پارتیشن بوت وندوری دارند و sysupgrade پارتیشن غیرفعال را می‌نویسد و از آن بوت می‌شود، ولی بعضی دیگر را OpenWrt عمداً تک‌اسلات می‌کند (`bootImage=0`). **[ادعا/ثانویه — فروم و کامیت‌های device]** پروژه‌های جانبی مثل openwrt-abpp برای x86_64 A/B با rollback می‌سازند، ولی رسمی نیست. **[ادعا/ثانویه]** پس A/B برای HomeNet یک تصمیم per-device و وابسته به بوتلودر است، نه قابلیت آمادهٔ پلتفرم. **[استنتاج]**

**امضا و Secure Boot.** سه لایه را باید جدا کرد: (۱) امضای ایندکس پکیج‌ها و چک‌سام ایمیج‌ها (در عصر opkg با usign/GnuPG، در عصر apk با کلیدهای ECDSA) **[ادعا/ثانویهٔ معتبر]**؛ (۲) امضای متادیتای sysupgrade و رد ایمیج بدون امضا در مسیر OTA خودمان **[استنتاج/توصیه]**؛ (۳) verified/secure boot واقعی که SoC-محور است: eFuse، زنجیرهٔ بوتلودر امضاشده و FIT امضاشده در U-Boot؛ FIT چون کرنل+DTB+rootfs را در یک کانتینر دارد برای امضای یکپارچه مناسب است. **[تأییدشده در حد RFC/مستندات FIT]** دستگاه‌هایی هم هستند که استاکشان فقط FIT امضاشدهٔ وندور می‌پذیرد و OpenWrt با ترفند بوتلودر (حذف نود signature) بوت می‌شود — یعنی secure boot آن دستگاه عملاً دور زده شده، نه اینکه OpenWrt امضاشده باشد. **[ادعا/ثانویه]** برای HomeNet: اول امضای OTA و پکیج، بعد — فقط روی سخت‌افزار منتخب و با واحد قربانی برای تست eFuse — secure boot. **[استنتاج]**

### ۱٫۳ ImmortalWrt

فورک OpenWrt با پکیج و دستگاه بیشتر، پروفایل بهینه و بومی‌سازی برای کاربران چین؛ خود پروژه صریح می‌گوید اصلاحات/هک‌های non-upstreamable را برای قابلیت/کارایی/پشتیبانی بهتر می‌پذیرد و لایسنس GPL-2.0-only است. **[تأییدشده — README رسمی]** بیلدش همان جریان OpenWrt است (feeds، menuconfig، make). ارزشش برای HomeNet: منبع ایده و پچ برای دستگاه‌هایی که آپ‌استریم ندارد (به‌ویژه MTK با درایور وندور)، و هشدار نمونه‌ای از هزینهٔ واگرایی: هر هک non-upstreamable بدهی rebase همیشگی است. **[استنتاج]** ادعای «کارایی بهتر» خود پروژه است و بدون بنچمارک روی دستگاه هدف نباید مبنای تصمیم شود. **[ادعا]**

### ۱٫۴ Padavan

فرم‌ور مونولیتیک برای Ralink/MediaTek MT7620/7621/7628 و RT3883؛ کلاسیک روی کرنل 3.4.x با iptables ‏1.4.16.3، ‏ipset، ‏HW NAT از PPE و httpd/NVRAM اختصاصی؛ فورک padavan-4.4 کرنل را به 4.4.198 (از سورس GPL ‏D-Link) رسانده، WireGuard داخل کرنل و fullcone NAT دارد. **[تأییدشده/ثانویه]** درس‌هایش برای HomeNet: (۱) روی SoC ضعیف، HW NAT/PPE تفاوت ۹۳۰Mbps با سقف CPU است — ولی قواعد پیچیدهٔ ما (QoS/policy) ممکن است ترافیک را از fast-path بیرون بیندازد؛ (۲) مدل NVRAM+مونولیت برای پنل مدرن و آپدیت امن ضعیف است. به‌عنوان بیس محصول توصیه نمی‌شود؛ به‌عنوان مرجع رفتار HW NAT روی MT7621 مفید است. **[استنتاج]**

### ۱٫۵ FreshTomato

فقط Broadcom ARM/MIPS/AX؛ به‌علت درایور باینری وای‌فای Broadcom روی کرنل‌های بسیار قدیمی قفل است (ARM ‏2.6.36.4، MIPS ‏2.6.22.19) و فایروالش iptables legacy است؛ توسعه‌پذیری با اسکریپت‌های hook و Entware روی USB/JFFS. **[تأییدشده/ثانویه]** درسش: وابستگی به درایور باینری یک وندور یعنی کرنل و کل استک امنیتی برای همیشه فریز می‌شود — دقیقاً ریسکی که در انتخاب SoC برای HomeNet باید از اول سنجید (درایور آزاد mt76/ath11k در برابر mt_wifi/qca-wifi بسته). **[استنتاج]** رابط کاربری و گراف‌های پهنای‌باندش الگوی UX خوبی است، بیس فنی‌اش نه.

### ۱٫۶ DD-WRT

پوشش سخت‌افزاری وسیع و بیلدهای آمادهٔ مونولیتیک (micro تا mega برحسب اندازهٔ فلش)، کانفیگ NVRAM، فایروال iptables/IPset؛ ریلیز «stable» رسمی‌اش عملاً 2008 است و آنچه مردم اجرا می‌کنند بیلدهای rolling شماره‌دار است. **[ادعا/ثانویه]** لایسنسش آمیختهٔ آزاد و proprietary است و برای x86/استفادهٔ حرفه‌ای فعال‌سازی پولی دارد؛ سابقهٔ بحث GPL هم دارد. **[ادعا/ثانویه — قبل از هر استفادهٔ تجاری بررسی حقوقی لازم است]** برای HomeNet نه بیس است نه الگوی معماری؛ فقط مرجع پوشش دستگاه و قابلیت‌های GUI. **[استنتاج]**

### ۱٫۷ Gargoyle

در اصل فرانت‌اند/توزیع مبتنی بر OpenWrt با تمرکز بر مانیتورینگ پهنای‌باند، کووتای per-IP و QoS با active congestion control؛ می‌تواند به‌صورت پکیج روی OpenWrt هم نصب شود و از opkg/‏gpkg استفاده می‌کند؛ حداقل 8MB فلش و 32MB RAM می‌خواهد و از بیس OpenWrt عقب می‌ماند (مثلاً 1.15 روی 24.10). **[ادعا/ثانویه]** مهم‌ترین درسش برای HomeNet معماری است: پنل و منطق QoS/کووتا به‌صورت لایه روی OpenWrt، نه فورک کرنل — و هم‌زمان هشدارش: عقب‌ماندن از بیس یعنی دستگاه جدید و پچ امنیتی دیر می‌رسد. **[استنتاج]**

### ۱٫۸ فرم‌ور استاک وندور: MediaTek SDK و Qualcomm QSDK

**MediaTek.** ریپوی رسمی `mediatek/mtk-openwrt-feeds` نشان می‌دهد SDK وندور یعنی feed + فایل + پچ روی OpenWrt وانیلا: برنچ 21.02 با کرنل 5.4، برنچ 24.10 با کرنل 6.6 و برنچ 25.12 با کرنل 6.12 و درایور SoftMAC ‏mt76 آپ‌استریمی. **[تأییدشده — README رسمی]** اما بسیاری از استاک‌های واقعی هنوز روی بیس 21.02/کرنل 5.4 با درایور بستهٔ `mt_wifi` هستند، چون SDK وندور همان را می‌دهد؛ نمونهٔ مستندشدهٔ GL.iNet Flint 4 با OpenWrt 21.02-SNAPSHOT و کرنل 5.4.281 است. **[ادعا/ثانویه — کالبدشکافی ایمیج]** برای دستگاه‌های هدف HomeNet (از جمله GreenPacket D5H-EA62 و ZLT X28 در حافظهٔ پروژه) باید دقیقاً مشخص شود استاک روی کدام بیس/کرنل/درایور است؛ «OpenWrt-based» بودن استاک به‌تنهایی هیچ تضمینی دربارهٔ کرنل یا nft نمی‌دهد. **[استنتاج]**

**Qualcomm QSDK.** استاک IPQها از NSS (هسته‌های شبکهٔ اختصاصی با فرم‌ور باینری Qualcomm) و درایورهای out-of-tree ‏`qca-nss-drv`/`qca-nss-ecm` برای route/NAT/bridge/shape بدون CPU اصلی استفاده می‌کند؛ OpenWrt رسمی NSS را به‌کار نمی‌گیرد و ECM به پچ‌های تهاجمی شبکهٔ کرنل نیاز دارد و آپ‌استریم نیست. **[تأییدشده — صفحهٔ رسمی OpenWrt در نتایج جست‌وجو؛ بازکردن مستقیم صفحه با Anubis مسدود شد]** QSDKهای قدیمی حتی روی SoC ‏64بیتی، کرنل 4.4.60/5.4.250 ‏32بیتی دارند؛ پروژه‌های اجتماعی NSS را روی بیس جدیدتر برگردانده‌اند ولی تک‌نگه‌دارنده و پرریسک‌اند. **[ادعا/ثانویه]** نتیجه: روی IPQ، انتخاب واقعی «کارایی NSS با استک بسته و کرنل قدیمی» در برابر «OpenWrt تمیز با سقف CPU» است و باید با بنچمارک روی همان برد تصمیم گرفت، نه با برگهٔ مشخصات. **[استنتاج]**

### ۱٫۹ Buildroot و Yocto به‌عنوان جایگزین

Buildroot یک ایمیج rootfs واحد با Kconfig/Make می‌سازد، مدیر پکیج روی دستگاه ندارد و یادگیری/بیلدش سریع است؛ Yocto/OpenEmbedded یک توزیع کامل از لایه‌ها و رسیپی‌ها با BitBake می‌سازد: فید پکیج (rpm/deb/ipk)، SDK، sstate-cache، مانیفست لایسنس و SPDX/SBOM، و BSP بیشتر وندورهای SoC اول برای Yocto منتشر می‌شود — در عوض منحنی یادگیری و زمان بیلد سرد بسیار بیشتر است. **[ادعا/ثانویهٔ هم‌سو — چند مقایسهٔ مستقل]** هیچ‌کدام netifd/UCI/fw4/LuCI/sysupgrade آمادهٔ روتری ندارند؛ رفتن سراغشان یعنی ساختن دوبارهٔ همان چیزی که OpenWrt دارد. فقط وقتی معنا پیدا می‌کنند که (الف) BSP یک SoC خاص فقط Yocto باشد، یا (ب) محصول از روتر مصرفی به appliance سازمانی با الزام SBOM/نگه‌داری چندساله برسد. **[استنتاج]**

### ۱٫۱۰ جمع‌بندی فایروال برای کرنل 4.19

- روی 4.19، ‏nftables بالغِ اولیه و xtables-compat موجودند (شرط مستند compat: کرنل ≥4.2)؛ پس «4.19 یعنی مجبوریم legacy باشیم» نادرست است — تعیین‌کننده کانفیگ کرنل استاک و userspace موجود روی دستگاه است. **[تأییدشده + استنتاج]**
- اگر استاک دستگاه هدف فقط iptables-legacy و ماژول‌های xt_ دارد و CONFIG_NF_TABLES خاموش است، هستهٔ HomeNet باید یک backend ‏xtables-legacy داشته باشد و قواعد را طوری تولید کند که بعداً به nft قابل ترجمه باشند (مدل داخلی مستقل از backend). **[استنتاج]**
- مخلوط legacy+nft روی یک دستگاه و اتکا به اکستنشن‌های خاص (مثلاً برخی match/targetهای وندوری یا fullcone) نقاط شکست مهاجرت‌اند؛ هر اکستنشن مصرفی باید در فهرست سازگاری nft ثبت شود. **[استنتاج]**
- HW offload (PPE/NSS/HW NAT) با QoS، quota، policy routing و VPN policy تداخل دارد؛ در همهٔ فرم‌ورهای بررسی‌شده offload یا قواعد را دور می‌زند یا باید برای فلوهای خاص خاموش شود. این باید در طراحی هسته فرض پیش‌فرض باشد، نه استثنا. **[استنتاج از Padavan/QSDK/OpenWrt]**

---

## ۲) منابع

### رسمی/اولیه
- OpenWrt 24.10.0 release (کرنل 6.6.73، فقط opkg، DSA برای ipq806x، +۱۹۷۰ دستگاه): https://github.com/openwrt/openwrt/releases/tag/v24.10.0
- OpenWrt 25.12.0-rc3 (گذار opkg→apk، کرنل 6.12): https://github.com/openwrt/openwrt/releases/tag/v25.12.0-rc3
- OpenWrt 25.12.0-rc5: https://github.com/openwrt/openwrt/releases/tag/v25.12.0-rc5
- ImmortalWrt README (فورک، هک non-upstreamable، GPL-2.0-only): https://github.com/immortalwrt/immortalwrt/
- MediaTek mtk-openwrt-feeds (21.02/5.4، 24.10/6.6، 25.12/6.12): https://github.com/mediatek/mtk-openwrt-feeds
- OpenWrt — Unsupported: NSS acceleration: https://openwrt.org/unsupported/nss_acceleration
- OpenWrt packages feed (GPL-2.0): https://github.com/openwrt/packages
- FreshTomato ARM (فقط Broadcom ARM): https://github.com/FreshTomato-Project/freshtomato-arm
- FreshTomato MIPS: https://github.com/FreshTomato-Project/freshtomato-mips
- FreshTomato wiki: https://wiki.freshtomato.org/doku.php/start?do=export_xhtml
- padavan-4.4 (کرنل 4.4.198، MT7621، HW NAT): https://github.com/simonchen/padavan-4.4
- xtables-compat manpage (شرط کرنل ≥4.2، nft_compat): https://manpages.debian.org/buster/iptables/xtables-compat.8.en.gz
- xtables-legacy manpage (API قدیمی getsockopt/setsockopt): https://www.man7.org/linux/man-pages/man8/xtables-legacy.8.html
- FIT/secure-boot-friendly بودن ایمیج OpenWrt (RFC): https://lore.kernel.org/all/cover.1771275704.git.daniel@makrotopia.org/T/

### ثانویه (ادعا — نیازمند راستی‌آزمایی پیش از تصمیم)
- مرور OpenWrt (fw4/nft از 22.03، DSA از 21.02، ImageBuilder/SDK): https://www.dotlinux.net/blog/openwrt/
- تاریخچهٔ ریلیز و opkg→apk و امضای ایمیج/پکیج: https://safeguard.sh/resources/blog/openwrt-release-history-versions-targets-package-managers-and-security-support
- ImageBuilder عملی + sysupgrade + vermagic ماژول‌ها: https://exitzero.hd-baba.com/tutorials/openwrt-image-builder-x86-64-sysupgrade-uci-defaults/
- Buildroot/SDK/ImageBuilder و feed اختصاصی: https://www.cloudwrt.com/blog/openwrt-sdk-customization-explained/
- امضا و secure boot تجاری OpenWrt: https://www.cloudwrt.com/blog/how-to-build-commercial-routers-using-openwrt/
- Padavan کلاسیک (3.4.x، iptables 1.4.16.3، PPE): https://deepwiki.com/yuos-bit/Padavan/5-firmware-system و https://deepwiki.com/lucktu/padavan/7.3-security-and-firewall-features
- FreshTomato کرنل‌ها (2.6.36.4 ARM / 2.6.22.19 MIPS): https://www.linksysinfo.org/index.php?threads/freshtomato-kernel-version.75102/
- DD-WRT (پوشش، iptables/IPset، لایسنس آمیخته): https://en.wikipedia.org/wiki/DD-WRT و https://www.dotlinux.net/blog/dd-wrt/
- Gargoyle (بیس OpenWrt، کووتا/QoS، حداقل سخت‌افزار): https://en.wikipedia.org/wiki/Gargoyle_(router_firmware) و https://lwn.net/Articles/420657/
- استاک MTK روی 21.02/5.4 با mt_wifi بسته (نمونهٔ Flint 4): https://privacygear.nl/en/reviews/glinet-flint-4-preview/
- QSDK/NSS روی IPQ50xx و کرنل‌های قدیمی QSDK: https://github.com/flyfish-go/h3c-rt3000-product-r1/blob/HEAD/README_EN.md
- A/B دوپارتیشنهٔ دستگاهی و sysupgrade: https://forum.openwrt.org/t/solved-linksys-wrt-3200-acm-trying-to-sysupgrade-bin-to-18-06-3-new-fw-version-doesnt-work/39384 و https://deepwiki.com/eth-p/openwrt-abpp
- overlay/SquashFS و sysupgrade: https://forum.banana-pi.org/t/bpi-r3-openwrt-file-system-and-partition-hierarchy/16646
- Buildroot در برابر Yocto: https://kernelsystems.academy/articles/yocto-vs-buildroot و https://iotbastion.com/posts/buildroot-embedded-linux/ و https://www.embedcrest.com/blog/yocto-vs-buildroot

> نکتهٔ دسترسی: بازکردن مستقیم برخی صفحات openwrt.org در این نشست با Anubis («Access Denied») مسدود شد؛ ادعاهای مربوط به آن‌ها از نتایج جست‌وجو و ریلیزهای رسمی GitHub گرفته شده و در متن با برچسب مشخص است.

---

## ۳) ارتباط با HomeNet OS

1. **بیس پیشنهادی همچنان OpenWrt است** — نه به‌خاطر محبوبیت، بلکه چون تنها گزینه‌ای است که هم‌زمان feed/پکیج، UCI/ubus، netifd، fw4/nft، DSA، sysupgrade و ImageBuilder/SDK آماده دارد و پنل/هستهٔ HomeNet می‌تواند لایه‌ای روی آن باشد (الگوی Gargoyle)، نه فورک کرنل (ضدالگوی Padavan/FreshTomato/DD-WRT).
2. **دو دنیای فایروال باید هم‌زمان پشتیبانی شوند:** دستگاه‌های جدید OpenWrt با fw4/nft و دستگاه‌های هدف فعلی با کرنل 4.19 و احتمالاً xtables-legacy. مدل داخلی قواعد باید backend-agnostic باشد و هر backend (nft، iptables-legacy، و در صورت امکان iptables-nft) مترجم جدا داشته باشد؛ تست‌ها باید روی هر دو اجرا شوند.
3. **opkg→apk یک شکست واقعی در خط لوله است:** اسکریپت‌ها، feed، نام/فرمت پکیج و امضای ایندکس بین 24.10 و 25.12 فرق می‌کند. انتخاب بیس (24.10 پایدارِ opkg در برابر 25.12 ‏apk) باید آگاهانه و با برنامهٔ مهاجرت باشد، نه با ارتقای اتفاقی.
4. **DSA مدل داده را تعیین می‌کند:** پورت، VLAN و bridge باید DSA-محور مدل شوند؛ swconfig فقط به‌صورت حالت سازگاری برای دستگاه‌های قدیمی.
5. **offload دشمن پنهان قابلیت‌های HomeNet است:** failover/load-balancing/bonding، QoS/quota و VPN policy دقیقاً همان چیزهایی‌اند که HW NAT/PPE/NSS دورشان می‌زنند. روی هر دستگاه هدف باید مشخص شود کدام فلوها offload می‌شوند و کدام قابلیت با روشن‌بودن offload بی‌صدا از کار می‌افتد.
6. **آپدیت امن از روز اول:** ایمیج داخلش همه‌چیز (ImageBuilder از feed خودمان)، کانفیگ نسخه‌دار با مهاجرت، امضای ایمیج/پکیج و رد ایمیج بدون امضا در OTA؛ A/B و secure boot فقط per-device و بعد از اثبات روی سخت‌افزار واقعی.
7. **لایسنس:** OpenWrt/ImmortalWrt ‏GPL-2.0‌اند؛ هر جزء وندوری (mt_wifi، NSS، درایور Broadcom) و DD-WRT ریسک حقوقی جدا دارد و نباید بدون بررسی وارد محصول شود. توزیع ایمیج یعنی تعهد عرضهٔ سورس اجزای GPL.
8. **Buildroot/Yocto فعلاً نه:** فقط اگر BSP یک SoC منتخب فقط Yocto بود یا الزام SBOM/نگه‌داری سازمانی پیش آمد، بازبینی شود.

---

## ۴) وظایف مشخص (پیشنهادی، قابل تبدیل به Issue)

1. **ثبت واقعیت دستگاه‌های هدف:** برای GreenPacket D5H-EA62 و ZLT X28 (و هر دستگاه بعدی) یک جدول شواهد بسازید: SoC، کرنل دقیق (`uname -a`)، `iptables -V` (legacy یا nft)، وجود `nft`، کانفیگ کرنل مرتبط با NF_TABLES/xt_*، مدل سوییچ (DSA یا swconfig)، پارتیشن‌بندی و A/B بودن، وضعیت secure boot و درایور وای‌فای (آزاد یا بسته). بدون این جدول هیچ تصمیم backend گرفته نشود.
2. **تصمیم بیس OpenWrt:** انتخاب مستند بین 24.10 (opkg، کرنل 6.6) و 25.12 (apk، کرنل 6.12) برای خط اصلی، با فهرست شکست‌های مهاجرت (اسکریپت‌های opkg، feed، امضا) و تاریخ بازبینی.
3. **feed اختصاصی HomeNet:** ساخت `homenet` feed با پکیج‌های هسته/پنل به‌صورت پکیج استاندارد OpenWrt؛ بیلد با SDK هم‌نسخه و ایمیج با ImageBuilder؛ ممنوعیت دست‌کاری مستقیم درخت OpenWrt مگر به‌صورت پچ مستند و قابل rebase.
4. **مدل فایروال دو-backend:** تعریف مدل داخلی قواعد + مترجم nft و مترجم iptables-legacy + فهرست اکستنشن‌های مجاز و ناسازگار با nft_compat؛ تست واحد/یکپارچه روی کرنل 4.19 (QEMU) و روی OpenWrt جدید.
5. **ماتریس offload:** روی هر دستگاه هدف، بنچمارک و ثبت رفتار HW NAT/PPE/NSS با QoS، quota، policy routing، VPN و multi-WAN؛ خروجی: جدول «قابلیت × offload روشن/خاموش» و پیش‌فرض امن در پنل.
6. **مدل پورت/VLAN ‏DSA-محور:** بازبینی مدل دادهٔ شبکه بر اساس DSA و bridge VLAN filtering؛ حالت سازگاری swconfig فقط با تست روی دستگاه واقعی.
7. **خط لولهٔ ایمیج و OTA امضاشده:** ImageBuilder در CI، `uci-defaults` برای پیش‌فرض‌ها، `/etc/sysupgrade.conf` و مهاجرت کانفیگ نسخه‌دار، امضای ایمیج و ایندکس پکیج (usign یا معادل apk) و رد ایمیج بدون امضا در مسیر به‌روزرسانی؛ تست sysupgrade با حفظ کانفیگ و تست rollback دستی.
8. **ارزیابی A/B و secure boot per-device:** برای هر دستگاه منتخب، مستندسازی امکان A/B واقعی (بوتلودر، پارتیشن، متغیر بوت) و secure boot (eFuse/FIT امضاشده) با واحد قربانی؛ تا قبل از اثبات، در اسناد محصول ادعای A/B/secure boot نوشته نشود.
9. **بررسی حقوقی لایسنس:** فهرست همهٔ اجزای ایمیج (GPL، proprietary وندور، فونت/دارایی پنل) و تعهد عرضهٔ سورس؛ حذف یا جداسازی اجزای DD-WRT/Broadcom/NSS/mt_wifi از مسیر محصول مگر با مجوز روشن.
10. **مطالعهٔ موردی Gargoyle و ImmortalWrt:** استخراج الگوی کووتا/QoS از Gargoyle و فهرست پچ‌های non-upstreamable ‏ImmortalWrt برای دستگاه‌های هدف، هرکدام با تصمیم «می‌گیریم/نمی‌گیریم و چرا» — بدون کپی کورکورانهٔ کد.
