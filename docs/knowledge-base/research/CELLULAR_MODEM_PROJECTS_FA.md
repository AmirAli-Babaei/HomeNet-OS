# پروژه‌های فریم‌ور سفارشی مودم‌های سلولاری — گزارش پژوهشی برای HomeNet OS

> **دامنه و روش:** تحقیق فقط‌خواندنی وب در ۲۰۲۶-۱۲-۲۵؛ هیچ تماس با سخت‌افزار و هیچ نوشتن روی GitHub انجام نشد. هر ردیف فقط دربارهٔ همان مدل/ریویژن نام‌برده است؛ شواهد یک مدل به مدل هم‌خانواده تعمیم داده نمی‌شود.
> **برچسب‌ها:** «تأییدشده» = سند رسمی، کامیت/ویکی OpenWrt، یا گزارش روی دستگاه با جزئیات قابل بازبینی. «ادعا» = فروشنده، انجمن، شبکهٔ اجتماعی یا README بدون تست مستقل. «نامشخص» یعنی در منابع بررسی‌شده مدرک کافی پیدا نشد، نه اینکه وجود ندارد.

## خلاصهٔ اجرایی

1. **نزدیک‌ترین مرجع به HomeNet OS، ZLT X28/X28 Pro و D-Link DWR-2000M A3 هستند**، چون هر دو بر MediaTek MT6890/T750 و کرنل استاک 4.19.205 تکیه دارند و OpenWrt را فقط در فضای کاربری (userspace) جایگزین می‌کنند؛ کرنل، مودم و وای‌فای بسته می‌مانند. این «پورت رسمی OpenWrt» نیست.
2. **برای GreenPacket D5H-EA62 مدرک روت/فریم‌ور سفارشیِ مخصوص همین مدل پیدا نشد.** حتی چیپست در منابع فروشنده متناقض است (T750 در برابر Snapdragon X55). پروژهٔ GreenPacket-Jailbreak صریحاً فقط چند مدل دیگر را پشتیبانی‌شده می‌داند و D5H را صرفاً «نظری» ذکر می‌کند.
3. **مسیر بالغ و قابل اتکا برای LTE قدیمی‌تر، OpenWrt رسمی روی مدل‌های مشخص** مثل ZTE MF286D و D-Link DWR-921/960 (ریویژن‌های مشخص) است؛ نصب اغلب سریال/U-Boot/TFTP می‌خواهد و بکاپ استاک حیاتی است.
4. **Huawei B-series عمدتاً دنیای فریم‌ور مادشدهٔ Balong/آنلاک اپراتوری است، نه OpenWrt.** روت B525s-23a با تست‌پوینت و USB loader مستند شده؛ برای B535-232 OpenWrt پشتیبانی نمی‌شود و ریکاوری multicast در حد گزارش انجمن است.
5. **Quectel دو دنیای جدا دارد:** ماژول به‌عنوان مودمِ هاست OpenWrt (QMI/MBIM/ECM/AT) که بالغ است؛ و فریم‌ور داخلی خود ماژول که فقط برای EG25-G (PinePhone) SDK سفارشی جدی دارد. برای RM500Q/RM520N فریم‌ور سفارشی عمومی پیدا نشد؛ به‌روزرسانی رسمی با QFirehose مطرح است.

## ماتریس مقایسه

| مدل دقیق | SoC / مودم | RAM / Flash | سیستم استاک / کرنل | روت / فریم‌ور سفارشی | ریکاوری | جامعه / فعالیت | سطح مدرک |
|---|---|---|---|---|---|---|---|
| ZLT X28 و X28 Pro (تست‌شده؛ نه همهٔ واریانت‌ها) | MT6890/T750، ۴× Cortex-A55؛ ماژول Quectel RG500L-EU در گزارش ریکاوری؛ MT7915 و MT7531 | فروشنده: 8Gb RAM + 8Gb ROM یعنی ۱GB/۱GB؛ NAND ‏1023MiB در گزارش دستگاه. برچسب «8GB» بعضی فروشنده‌ها خطای واحد است | کرنل فروشنده 4.19.205؛ نسخهٔ دقیق userspace استاک نامشخص | OpenWrt 23.05.5 userspace + کرنل فروشنده، LuCI/UCI/netifd، پروتکل سلولاری سفارشی `x28_mipc`؛ نسخهٔ پایدار و فلشر امضاشده گزارش شده. پروژهٔ دوم UnlockerLabs فقط SW 1.5.13/HW TZ7.823.432A و LuCI 19.07 کنار استاک را ادعا می‌کند | فلشر: بکاپ کامل، A/B، USB download؛ ریکاوری NAND با download agent در RAM؛ گارد هویت boot-chain در واریانت‌های ناشناخته فلش را متوقف می‌کند (issueهای #179 و #186) | بسیار فعال در دسامبر ۲۰۲۶؛ issue واقعی از ایران و DU در روزهای اخیر؛ اما جامعه کوچک و متمرکز بر چند نگهدارنده | تأییدشده برای واحدهای گزارش‌شده؛ ادعا برای تعمیم به همهٔ X28 Proها |
| D-Link DWR-2000M **A3** | MT6890/T750؛ MT7915 در پورت | برای A3 در منابع بررسی‌شده RAM/Flash قطعی پیدا نشد. **D1** جداگانه 1GB DDR4 + 4GB eMMC است و نباید به A3 نسبت داده شود | استاک: OpenWrt 19.07 روی کرنل 4.19.205 (گزارش نگهدارندهٔ پورت) | OpenWrt 24.10.8 userspace + کرنل/مودم/وای‌فای استاک؛ `mtkmipc` و `mtwifi`؛ تست روی دستگاه 99/102 پاس ادعا شده | نصب A/B: فقط اسلات بیکار نوشته، read-back و سپس boot record عوض می‌شود؛ استاک یک ریبوت فاصله دارد | تازه (مخزن نوامبر ۲۰۲۶)، تک‌نگهدارنده‌محور؛ تاپیک OpenWrt فعال | تأییدشده/گزارش نگهدارنده؛ تست مستقل محدود |
| D-Link DWR-921 C1/C3 و DWR-922 E2 | MT7620N؛ مودم LTE داخلی QMI | 64MB / 16MB | کرنل استاک 2.6.36 در لاگ DWR-921 | OpenWrt رسمی برای ریویژن‌های مشخص؛ C3 در برهه‌ای پشتیبانی نداشت و ROMID/بوت‌لودر روسی دردسرساز بود | JBoot/JRecovery و سریال 57600؛ ریکاوری دکمه‌ای D-Link در برخی واحدها | OpenWrt بزرگ، ولی این مدل‌ها قدیمی و کم‌فعالیت | تأییدشده (ویکی/کامیت) |
| D-Link DWR-960 rev A (نه B) | MT7620A + MT7610E؛ LTE Cat6 QMI | RAM از لاگ 64MB؛ Flash ‏16MiB | کرنل 2.6.36؛ JBoot | OpenWrt رسمی برای rev A | JRecovery/سریال؛ نصب ناموفق و نیاز به سریال گزارش شده. rev B سخت‌افزار کاملاً متفاوت با Qualcomm MDM9240 و بدون پورت موفق شناخته‌شده | قدیمی؛ پرسش‌های پراکنده | تأییدشده برای A؛ B نامشخص/پشتیبانی‌نشده |
| Huawei B525s-23a (نه 65a) | HiSilicon Balong 750؛ Cat6 | ادعای 256MB RAM در سایت مشخصات؛ Flash نامشخص | HiLink؛ نسخهٔ کرنل نامشخص | فریم‌ور مادشده + telnet/root و opkg/WireGuard در README؛ OpenWrt نیست | باز کردن دستگاه، اتصال کوتاه تست‌پوینت، USB-A-to-A، ‏`balong-usbdload` + ‏`balongflash`؛ خطر پاک‌شدن NVRAM با loader نامناسب | ابزارهای Balong از اکوسیستم 4PDA (forth32 و دیگران)؛ پروژه‌های GitHub کوچک | روش روت مستند؛ مشخصات حافظه ادعایی |
| Huawei B535-232 | Balong 711/Hi6932، ۲ هسته Cortex-A7 | ادعای پایگاه دادهٔ ثالث: 128MB / 128MB SPI-NAND | HiLink؛ کرنل نامشخص | OpenWrt پشتیبانی نمی‌شود. ماد/آنلاک برای واریانت‌های دیگر B535 (مثل 932/836) ادعا می‌شود و به 232 قابل تعمیم نیست | گزارش انجمن: multicast upgrade با نگه‌داشتن Reset+WPS؛ نیاز به جفت امضاشدهٔ modem+WebUI و C-version درست | انجمن‌های آنلاک فعال ولی پراکنده و تجاری | عدم پشتیبانی OpenWrt تأییدشده؛ ریکاوری ادعای انجمن |
| Huawei B315s-936/938 و B310/B311 | Balong در واریانت‌های `s`؛ واریانت‌های `As` ممکن است SoC دیگر داشته باشند | نامشخص/وابسته به واریانت | HiLink | فریم‌ورهای مادشدهٔ آنلاک، band/PCI lock، TTL، OpenVPN/Tailscale در پست‌های فروش ۲۰۲۶ ادعا می‌شود | عمدتاً USB loader/تست‌پوینت در اکوسیستم Balong؛ برای هر واریانت جدا | فیلیپین/4PDA/فیس‌بوک فعال، اما بخش زیادی فروش خدمات و بدون سورس | ادعا؛ نیازمند راستی‌آزمایی مدل‌به‌مدل |
| ZTE MF286 (اصلی) | QCA9563؛ مودم MDM9230/MF270 | 128MB DDR2 / 128MB NAND + 2MB NOR | QSDK مبتنی بر OpenWrt (طبق کامیت پشتیبانی) | OpenWrt رسمی؛ روت از telnetd/exploit یا سریال | سریال بدون لاگین، بکاپ کامل، U-Boot+TFTP initramfs | OpenWrt؛ مدل قدیمی ولی مستند | تأییدشده |
| ZTE MF286D | IPQ4019؛ مودم mPCIe Cat12 با MDM9250 | 256MB / 128MB NAND + 2MB NOR | نسخهٔ دقیق استاک/کرنل در منابع بررسی‌شده نامشخص | OpenWrt رسمی از 22.03؛ نصب سریال + initramfs | U-Boot/TFTP؛ بکاپ استاک چون فریم‌ور اپراتوری عمومی نیست؛ برگشت با نوشتن MTDها گزارش شده | فعال در انجمن OpenWrt؛ نصب سخت‌تر از فلش وب | تأییدشده |
| ZTE MF286R | مشخصات کامل در این بررسی قطعی نشد؛ LTE Cat6 و وای‌فای دو بانده در ویکی | نامشخص | استاک اپراتوری؛ کرنل نامشخص | OpenWrt رسمی؛ exploit روت یا سریال | سریال/initramfs؛ بکاپ «الزامی» طبق ویکی؛ مودم داخلی ناپایدار و نیازمند watchcat گزارش شده | OpenWrt؛ گزارش خرابی مودم | تأییدشده برای روش؛ مشخصات ناقص |
| Quectel EG25-G (ماژول) | Qualcomm MDM9207/MDM9607 | 256Mb RAM و 256Mb Flash (مگابیت؛ RAM قابل استفادهٔ ACPU ‏160Mb) | Linux/OpenEmbedded فروشنده؛ سورس کرنل ناقص و بخش OpenEmbedded بدون سورس | SDK سفارشی PinePhone (Biktorgj)، بوت‌لودر آنلاک‌شدهٔ جایگزین، fwupd؛ ADSP همچنان blob بسته | EDL با اتصال کوتاه پین‌های تست روی برد PinePhone + بستهٔ ریکاوری؛ بوت‌لودر قفل‌شده ایمیج بدون امضا را فلش می‌کند ولی بوت نمی‌کند، پس bricking آسان است | Pine64/جامعهٔ کوچک تخصصی؛ بالغ‌تر از بقیهٔ ماژول‌ها | تأییدشده |
| Quectel EC25/EG25 به‌عنوان مودم هاست | وابسته به واریانت | وابسته به واریانت | فریم‌ور رسمی ماژول | روی OpenWrt با QMI/ECM/MBIM/RNDIS و AT؛ ابزارهای پنل مثل VoCat ادعای پشتیبانی EC20/EC25/EG25 دارند | به‌روزرسانی رسمی با QFirehose/QFlash؛ ریکاوری عمومی تضمین‌شده نیست | بزرگ (OpenWrt/ModemManager/ROOter) | تأییدشده برای اتصال هاست |
| Quectel RM500Q / RM520N-GL | Snapdragon X55 / X62 | RAM/Flash داخلی در منابع عمومی بررسی‌شده نامشخص | فریم‌ور رسمی بسته | فریم‌ور سفارشی عمومی پیدا نشد؛ استفادهٔ هاست با QMI/MBIM و AT | QFirehose برای آپدیت رسمی RM500Q-AE گزارش شده؛ قطع برق هنگام آپدیت خطرناک؛ EDL ریکاوری عمومی تأیید نشد | Wireless Joint/LTEHacks و ROOter فعال | چیپست تأییدشده؛ سفارشی‌سازی نامشخص |
| GreenPacket D5H-EA62 | متناقض: فروشنده‌ها T750/MT6890 و یک فروشنده Snapdragon X55 می‌گویند | نامشخص | نامشخص؛ کرنل نامشخص | **هیچ روت/OpenWrt مخصوص EA62 پیدا نشد** | نامشخص؛ هیچ روش ریکاوری مستند مخصوص EA62 پیدا نشد | فروش/گروه‌های کاربری منطقه‌ای؛ جامعهٔ توسعهٔ قابل مشاهده برای EA62 پیدا نشد | فقط ادعای فروشنده |
| GreenPacket H5-200Q1 / O5A / Yes 5G Gateway | در این بررسی قطعی نشد | نامشخص | نسخه‌های فریم‌ور 912.001.604.x و 112.00100.103.008 در README | GreenPacket-Jailbreak: اعتبارنامه‌های superadmin، دانگرید، SSH آنلاک‌شده در بیلدهای خاص، رمزگشایی بکاپ | دانگرید با از دست رفتن تنظیمات ISP؛ پورت تشخیصی micro-USB پس از باز کردن در README آمده | مخزن کوچک و تازه | ادعای README؛ فقط همان مدل‌ها |
| ROOter / GoldenOrb (Of Modems and Men) | روی روترهای OpenWrt + مودم USB/PCIe/M.2 | وابسته به روتر؛ 8MB فلش محدود، 16MB+ کامل‌تر | مبتنی بر OpenWrt | خودکارسازی مودم، band/cell lock برای برخی Sierra/Quectel/Telit، load balancing | وابسته به روتر میزبان | از ۲۰۱۲؛ Whirlpool فعال، ولی ریلیز رسمی سایت در منابع تا ۲۰۲۳ دیده شد و prerelease جدا دارد | تأییدشده تاریخی؛ تازگی هر بیلد باید چک شود |
| OpenWrt + ModemManager / 3ginfo-lite | هاست OpenWrt + مودم QMI/MBIM/AT | وابسته به هاست | OpenWrt جاری | netifd protoهای qmi/mbim/modemmanager؛ 3ginfo-lite برای نمایش وضعیت مودم‌های mPCIe/M.2/USB | وابسته به هاست و ماژول | بزرگ‌ترین جامعهٔ این حوزه | تأییدشده |

## نکات مدل‌به‌مدل

### ZLT X28 / X28 Pro — مرجع اصلی، ولی با گارد واریانت

- پروژهٔ `mralinp/zlt-x28-openwrt` می‌گوید روی X28 و X28 PRO تست شده، اما بیشتر تست‌ها روی X28 بوده و همهٔ قابلیت‌ها روی هر دو تأیید نشده‌اند. نصب فقط از راه `x28-flasher` پشتیبانی می‌شود: کابل USB-A به USB-C، بکاپ تأییدشدهٔ کامل، فعال‌سازی root، فلش و انتخاب اسلات. آپگرید امضاشدهٔ A/B اسلات غیرفعال را می‌نویسد؛ نخستین آپگرید می‌تواند fallback استاک را جایگزین کند.
- سند ریکاوری همان پروژه: ۵۱ پارتیشن، NAND با صفحهٔ 4096 بایت و erase block ‏256KiB، ماژول RG500L-EU، و خاموش بودن SBC/SLA/DAA روی واحد مرجع. این وضعیت امنیتی را نمی‌توان به واحد دیگر نسبت داد.
- دو issue تازه نشان می‌دهد boot-chain واریانت‌های Iran و DU (8.5.4.3، HW TZ7.823.805A) با مرجع فرق دارد و فلشر عمداً متوقف می‌شود. این بهترین درس برای HomeNet است: **guard identity قبل از هر نوشتن**، نه bypass.
- UnlockerLabs مسیر متفاوتی است: روی استاک می‌ماند و LuCI 19.07 را کنار آن اجرا می‌کند؛ فقط یک SW/HW دقیق. از نظر نگهداری و امنیت، ترکیب کرنل 4.19 + userspace قدیمی + ابزار باینری ویندوزی ریسک بالاتری از پروژهٔ OpenWrt 23.05 دارد و نباید بدون ممیزی سورس/باینری استفاده شود.

### D-Link: دو نسل کاملاً متفاوت

- DWR-921/922/960 قدیمی MIPS و OpenWrt رسمی‌اند، اما RAM/Flash کم و کرنل استاک بسیار قدیمی دارند. ارزش آن‌ها برای HomeNet بیشتر الگوی JBoot recovery و مستندسازی ریویژن است تا پلتفرم آینده.
- DWR-2000M A3 از نظر معماری به X28 نزدیک است: کرنل استاک نگه داشته می‌شود، vendor binaryها بازتوزیع نمی‌شوند و هر سازنده آن‌ها را از واحد خودش وارد می‌کند. این الگوی حقوقی/فنی برای D5H مهم است، **اگر** D5H واقعاً MT6890 و دارای A/B و دسترسی root/SSH قابل اثبات باشد؛ هنوز ثابت نشده است.
- مشخصات D1 (1GB/4GB eMMC و MT7916) نباید برای A3 استفاده شود؛ حتی چیپ وای‌فای پورت A3 MT7915 گزارش شده است.

### Huawei B-series: آنلاک و ماد، نه پلتفرم باز

- ابزارهای `balong-usbdload` و `balongflash` از forth32 و راهنماهای 4PDA (از جمله ValdikSS برای E5885L) ستون فقرات این اکوسیستم‌اند. الگو: تست‌پوینت، USB loader در RAM، فلش فریم‌ور مادشده، telnet/ADB. خطر اصلی پاک‌شدن NVRAM و از دست رفتن کالیبراسیون/IMEI است؛ loader «safe» و بکاپ NVRAM باید قبل از هر کار باشد.
- B525s-23a و B525s-65a با وجود ظاهر مشابه، باند و NVRAM متفاوت دارند؛ کراس‌فلش می‌تواند dead boot بدهد. همین قاعده برای B535-232/836/932 و B315s-936/938 برقرار است.
- پست‌های فروش فریم‌ور مادشده در ۲۰۲۶ (OpenVPN/Tailscale/TTL/band lock) مدرک فنی محسوب نمی‌شوند؛ سورس، هش، روش بکاپ و ریکاوری معمولاً منتشر نمی‌شود.

### ZTE MF286 خانواده: OpenWrt واقعی، نصب فیزیکی

- MF286، MF286D و MF286R سه سخت‌افزار متفاوت‌اند. نقطهٔ مشترک فقط روش کلی سریال/U-Boot/TFTP و ضرورت بکاپ است؛ ایمیج و پارتیشن‌ها قابل جابه‌جایی نیستند.
- MF286D از نظر سخت‌افزار (IPQ4019، ‏256MB/128MB، مودم Cat12) بهترین گزینهٔ LTE این خانواده است. MF286R طبق ویکی مودم ناپایدارتری دارد.

### Quectel: هاست را از ماژول جدا کنید

- برای HomeNet، مسیر کم‌ریسک استفاده از ماژول به‌عنوان WAN با QMI/MBIM و AT برای تله‌متری است؛ ModemManager، ‏uqmi/umbim و 3ginfo-lite ابزارهای موجودند. تغییر USB composition یا identity با AT (مثل نمونهٔ DJI/EG25) «فریم‌ور سفارشی» نیست و باید برگشت‌پذیر و مستند باشد.
- EG25-G تنها نمونهٔ عمیق فریم‌ور داخلی سفارشی است و حتی آنجا ADSP بسته می‌ماند و مجوز/سرتیفیکیشن رادیویی مانع عرضهٔ رسمی است. این مدل برای CPE پنج‌جی قابل تعمیم نیست.
- RG500L-EU داخل X28 با RM500Q یکی نیست؛ شواهد QFirehose مربوط به RM500Q-AE را نباید به RG500L نسبت داد.

### GreenPacket: خلأ مدرک برای D5H-EA62

- جست‌وجو برای D5H-EA62 عمدتاً فروشنده‌های پاکستان/منطقه‌ای آورد؛ ادعای T750 در چند فروشنده و X55 در یک فروشنده متناقض است و RAM/Flash/کرنل/ریکاوری هیچ‌کدام مستند نیست.
- GreenPacket-Jailbreak فقط H5-200Q1، ‏O5A و Yes 5G Gateway را پشتیبانی‌شده می‌داند و می‌گوید D5H/D2U «نظری» و نیازمند تست‌اند. اعتبارنامه‌ها و فریم‌ورهای آن مخزن را نباید روی D5H-EA62 امتحان کرد مگر در آزمایشگاه و با واحد قربانی و بکاپ کامل.
- یک سایت تعمیراتی ادعا می‌کند D5H (واریانت‌های EA20/250، نه EA62) بر T750 است و از nvram/nvcfg و A/B حرف می‌زند؛ این ادعای ثالث برای EA62 مدرک محسوب نمی‌شود.

### جوامع: کجا واقعاً فعال است؟

- **OpenWrt Forum/Wiki:** بزرگ‌ترین و مستندترین؛ برای X28 و DWR-2000M تاپیک‌های تازه دارد، اما پورت‌های MT6890 هنوز community build هستند، نه دستگاه رسمی.
- **GitHub:** X28 (دو پروژهٔ رقیب)، DWR-2000M، Balong tools، PinePhone modem SDK، GreenPacket-Jailbreak. کیفیت از تست روی دستگاه تا باینری بدون سورس متغیر است.
- **4PDA:** منبع تاریخی ابزارهای Balong و ماد Huawei؛ دسترسی و زبان روسی و لینک‌های قدیمی مانع است. در این بررسی صفحهٔ مستقیم 4PDA باز نشد و ارجاع‌ها از منابع ثالث‌اند.
- **XDA:** جست‌وجوی هدفمند برای مودم‌های CPE نتیجهٔ مرتبطی نداد و نتایج عمدتاً گوشی‌های Huawei با شمارهٔ بیلد مشابه (B315/B525) بودند؛ XDA برای این حوزه منبع اصلی نیست.
- **Whirlpool/ROOter، Wireless Joint/LTEHacks، PHCorner و گروه‌های فیلیپینی:** برای مودم USB/M.2 و آنلاک Huawei فعال‌اند، اما نسبت ادعای تجاری به مستند قابل بازتولید بالاست.

## ارتباط با HomeNet OS

### وضعیت مبنا

- **D5H-EA62 هدف اصلی است ولی LAB_ONLY می‌ماند** تا وقتی این‌ها روی واحد واقعی و با مدرک ثبت شود: برچسب دقیق مدل/ریویژن/اپراتور، SoC، RAM/Flash، نسخهٔ فریم‌ور و کرنل، نقشهٔ پارتیشن، وضعیت A/B و secure boot، روش بکاپ کامل و ریکاوری اثبات‌شده روی واحد قربانی.
- **X28 مرجع معماری است، نه ایمیج قابل فلش روی D5H.** شباهت احتمالی T750 به‌تنهایی هیچ سازگاری‌ای را ثابت نمی‌کند؛ تفاوت boot-chain حتی بین واریانت‌های خود X28 فلش را متوقف می‌کند.
- DWR-2000M A3 مرجع دوم برای الگوی «userspace جدید + کرنل استاک + واردکردن blob از واحد خود کاربر + A/B» است.

### دروازه‌های ریکاوری (recovery gates) پیشنهادی

1. **Gate 0 — هویت:** مدل، HW rev، SW، اپراتور، SoC و هش boot/rootfs ثبت و با allowlist مقایسه شود؛ ناشناخته = توقف، مثل گارد X28.
2. **Gate 1 — بکاپ:** بکاپ همهٔ پارتیشن‌ها + NVRAM/nvdata + کانفیگ، با هش و read-back و نسخهٔ دوم آفلاین؛ بکاپ ناقص = بدون نوشتن.
3. **Gate 2 — ریکاوری بدون نوشتن:** ورود به download/EDL/U-Boot/JRecovery و خواندن فقط، روی واحد آزمایشگاهی اثبات شود.
4. **Gate 3 — نوشتن محدود:** فقط اسلات غیرفعال یا پارتیشن غیرحیاتی، با read-back و guard پارتیشن‌های همسایه؛ boot record در آخرین قدم.
5. **Gate 4 — برگشت:** بوت استاک از اسلات دیگر و رجیستری سلولاری و وای‌فای پس از برگشت تست شود؛ تا قبل از آن آپگرید دوم که fallback را حذف می‌کند ممنوع.
6. **Gate 5 — دادهٔ رادیویی:** NVRAM/کالیبراسیون/IMEI هرگز از واحد دیگر کپی نشود؛ loader پاک‌کنندهٔ NVRAM ممنوع مگر با بکاپ اثبات‌شده.

### تصمیم‌های معماری قابل اقتباس

- پروتکل netifd سفارشی برای مودم داخلی (الگوی `x28_mipc`/`mtkmipc`) به‌جای چسباندن اسکریپت‌های پراکنده؛ UCI برای APN و IPv4/IPv6/IPv4v6.
- هندلر وای‌فای که UCI را به پروفایل درایور بسته ترجمه می‌کند (الگوی `mtwifi`)، با تست هر دو رادیو.
- فید پکیج امضاشده و سازگار با vermagic کرنل استاک؛ رد کردن ماژول ناسازگار به‌جای نصب اجباری.
- چک‌لیست اعتبارسنجی روی دستگاه (الگوی 102-check در DWR-2000M): رجیستری، دیتا، وای‌فای، LuCI، VPN، SQM، DNS و ریبوت سرد.
- برای WANهای ماژولی خارجی: QMI/MBIM + ModemManager یا uqmi/umbim و تله‌متری AT/3ginfo؛ این بخش مستقل از سرنوشت D5H قابل توسعه است.

## تسک‌های کدنویسی و پژوهشی بعدی

### پژوهشی (بدون تماس با سخت‌افزار)

1. ساخت «برگهٔ شواهد D5H-EA62» با ستون‌های مدل دقیق، منبع، تاریخ، هش فایل و سطح مدرک؛ هر ادعای فروشنده جدا از واقعیت.
2. ممیزی سورس `zlt-x28-openwrt`، ‏`x28-flasher` و `openwrt-mt6890`: مجوز، blobها، گاردها، اسکریپت نصب و نقاط نوشتن؛ بدون اجرای فلشر.
3. مقایسهٔ مستند پروتکل‌های `x28_mipc` و `mtkmipc` و هندلرهای وای‌فای؛ استخراج اینترفیس عمومی برای HomeNet.
4. بررسی وضعیت رسمی OpenWrt برای MT6890 و اینکه چرا mainline نیست؛ رصد تاپیک‌های X28/DWR-2000M.
5. گردآوری فهرست فریم‌ورهای رسمی D5H-EA62 از منابع اپراتوری/رسمی فقط، با هش و امضا؛ بدون دانلود از سایت‌های آنلاک ناشناس.
6. مطالعهٔ ابزارهای Balong و PinePhone SDK فقط برای الگوی ریکاوری و بکاپ NVRAM، نه استفاده روی D5H.

### کدنویسی (قابل انجام در QEMU/میزبان)

1. ماژول `device-identity` در HomeNet: allowlist مدل/ریویژن/هش boot و توقف پیش‌فرض برای ناشناخته.
2. ابزار بکاپ/مانیفست: هش SHA-256 هر پارتیشن، read-back، گزارش تفاوت و تست بازیابی در محیط شبیه‌سازی‌شده.
3. اسکلت netifd proto برای مودم داخلی با backend قابل تعویض (MIPC/QMI/MBIM/AT) و تست واحد برای APN/IPv4v6/قطع و وصل.
4. لایهٔ تله‌متری سلولاری نرمال‌شده (RSRP/RSRQ/SINR/باند/PCI/CA) با ورودی‌های نمونه از AT/QMI/MIPC.
5. چک‌لیست اعتبارسنجی خودکار HomeNet شبیه device-validate، ابتدا روی QEMU و روتر OpenWrt معمولی.
6. گارد پکیج: بررسی vermagic و امضای فید قبل از نصب ماژول کرنل.
7. ماشین حالت A/B و boot-confirm با تایم‌اوت و برگشت خودکار، تست‌شده بدون سخت‌افزار واقعی.

### آزمایشگاهی (فقط با واحد قربانی و پس از Gate 0 تا 2)

1. عکس برد و برچسب، خواندن فقطِ پارتیشن‌ها و `uname`، نقشهٔ MTD/UBI و وضعیت secure boot D5H-EA62.
2. اثبات ریکاوری خواندنی و سپس نوشتن اسلات غیرفعال؛ هر مرحله با لاگ و هش.
3. مقایسهٔ boot-chain D5H با X28 فقط در سطح هش/ساختار؛ هیچ فلش متقابلی.

## منابع

### ZLT X28

- https://github.com/mralinp/zlt-x28-openwrt/blob/main/README.md
- https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/RECOVERY.md
- https://forum.openwrt.org/t/zlt-x28-5g-cpe-mt6890-custom-openwrt-23-05-running-as-my-daily-router-heading-for-a-stable-release-need-advice-on-publishing-and-the-wiki-page/254974
- https://github.com/mralinp/x28-flasher/issues/179
- https://github.com/mralinp/x28-flasher/issues/186
- https://github.com/UnlockerLabs/ZLT_X28_Gateway_Deployer
- https://9to5shop.com/products/zlt-x28-5g-cpe-wifi-6-ax1800-sim-card-wireless-router-gigabit

### D-Link

- https://forum.openwrt.org/t/device-support-d-link-dwr-2000m-a3-mediatek-mt6890-dimensity-t750-openwrt-24-10-with-the-stock-kernel/255914
- https://github.com/Mr-JoE1/openwrt-mt6890/
- https://dlink-mea.com/en/products/dwr-2000m-d1-5g-ax3000-cpe-router
- https://openwrt.org/toh:d-link:dwr-960
- https://openwrt.org/toh:d-link:dwr-922_e2
- https://git.openwrt.org/openwrt/staging/981213/commit/?id=8db84cc0ee70382ea7f861691f73252cc7d3dfb3
- https://forum.openwrt.org/t/has-anyone-succeeded-installing-openwrt-on-a-d-link-dwr-960-rev-b/157598

### Huawei

- https://github.com/e1z0/Huawei-B525-root
- https://www.elektroda.com/rtvforum/topic3838501.html
- https://gorgias.me/posts/huawei-e5885l-4g-router-tinkering-notes/
- https://phcorner.org/threads/b315s-936-firmware-21-333-01-02-983-dark-theme-webui-2021.1057234/
- https://rny0007.github.io/openwrt-router-hardware-explorer/devices/huawei-b535-232/
- https://www.abpakteam.com/2026/06/huawei-b525s-23a-b525s-65a-permanent.html

### ZTE

- https://openwrt.org/toh:zte:mf286r
- https://git.openwrt.org/openwrt/staging/robimarko/commit/?id=8c78a13bfc1f34ea12076eb9864cd14bd7fe70e9
- https://forum.openwrt.org/t/cheap-router-with-lte-4g-wifi-2-4-5ghz-and-eth-ports/194651

### Quectel و OpenWrt سلولاری

- https://pine64.org/documentation/General/PineModems/
- https://forum.openwrt.org/t/how-to-update-ec25-firmware/133738/6
- https://wirelessjoint.com/viewtopic.php?p=24998&sid=2783d8747ffe54c7620ba25ae396e91f
- https://www.4gltemall.com/quectel-rm500q.html
- https://github.com/4IceG/luci-app-3ginfo-lite
- https://www.ofmodemsandmen.com/firmware.html
- https://www.ofmodemsandmen.com/news.html
- https://whirlpool.net.au/wiki/router_openwrt

### GreenPacket

- https://github.com/Troll338cz/GreenPacket-Jailbreak
- https://5gstore.pk/product/greenpacket-d5h-ea62-4g-5g-indoor-sim-router/
- https://telco.com.pk/products/greenpacket-d5h-ea62-1-5g-sim-router
- https://www.abpakteam.com/2026/06/greenpacket-d5h-unlock-service-etisalat.html
