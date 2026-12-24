# 17 · کاتالوگ تحقیق و مخازن

HomeNet OS　|　2026-12-12　|　LAB_ONLY

## حسابرسی نسخه‌ها

[جدول کامل 94 مخزن](repositories.csv) شامل ۹۰ ارجاع یکتا از متن‌ها و دارایی‌های ورودی و چهار مرجع تکمیلی است. صفحه اصلی ۸۸ مخزن در این مرور در دسترس بود. بازبینی جزئی شامل اطلاعات صفحه، ساختار قابل مشاهده و فراداده اولین انتشار در صورت دسترسی است. ردیف‌های بدون صفحه با منشأ تاریخی تفکیک شده‌اند. تاریخ دسترسی ۲۰۲۶-۱۲-۱۲ است.

شناسه کوتاه، commit متناظر با انتشار قابل مشاهده است، نه الزاماً HEAD. اولین عنوان ممکن است آزمایشی یا متعلق به یک زیرپروژه باشد. زبان‌ها راهنمای بازبینی‌اند. مجوز از نشان صفحه یا README است و برای بازتوزیع باید در همان commit و به تفکیک اجزا بررسی شود. UNKNOWN به معنی نبود پروژه یا نبود مجوز نیست. هیچ ممیزی خط‌به‌خط همه upstreamها یا اجرای آن‌ها انجام نشده است.

| مرجع | نسخه یا برچسب دیده‌شده | کاربرد | محدودیت |
|---|---|---|---|
| [Troll338cz/GreenPacket-Jailbreak](https://github.com/Troll338cz/GreenPacket-Jailbreak) | UNKNOWN | تحقیق پیشین مدل‌های دیگر | سازگاری D5H نامشخص، خارج اجرا |
| [mralinp/zlt-x28-openwrt](https://github.com/mralinp/zlt-x28-openwrt) | v1.4.0 | مرجع X28 | اجزای vendor، انتقال فقط با تطبیق برد |
| [Mr-JoE1/openwrt-mt6890](https://github.com/Mr-JoE1/openwrt-mt6890) | v3.2.3 • docs | الگوی DWR-2000M A3 | فقط روش جداسازی وابستگی |
| [gaglians/zlt-x28-openwrt2305](https://github.com/gaglians/zlt-x28-openwrt2305) | UNKNOWN | پورت قدیمی | patch نسخه‌محور، بررسی فاصله با مبنا |
| [safuapy/zlt-x28-unbrick](https://github.com/safuapy/zlt-x28-unbrick) | UNKNOWN | سابقه بازیابی | وابسته به مدل و مجوز، خارج اجرا |
| [EngineerMazeed/ZLT-X28](https://github.com/EngineerMazeed/ZLT-X28) | UNKNOWN | مطالعه بردهای مرتبط | فقط مرجع معماری |
| [immortalwrt/immortalwrt](https://github.com/immortalwrt/immortalwrt) | بدون GitHub Release در صفحه | سیستم پایه و build | نیاز به profile مستقل و toolchain |
| [immortalwrt/homeproxy](https://github.com/immortalwrt/homeproxy) | بدون GitHub Release در صفحه | رابط و مدیریت | فقط یک مدیر فعال، وابسته به feed و firewall |
| [openwrt/openwrt](https://github.com/openwrt/openwrt) | v25.12.6 | سیستم پایه و build | نیاز به profile مستقل و toolchain |
| [Openwrt-Passwall/openwrt-passwall2](https://github.com/Openwrt-Passwall/openwrt-passwall2) | 26.12.1-1 | رابط و مدیریت | فقط یک مدیر فعال، وابسته به feed و firewall |
| [nikkinikki-org/OpenWrt-nikki](https://github.com/nikkinikki-org/OpenWrt-nikki) | v1.27.0 | رابط و مدیریت | فقط یک مدیر فعال، وابسته به feed و firewall |
| [XTLS/Xray-core](https://github.com/XTLS/Xray-core) | Xray-core v26.11.9 | موتور VPN | کنترل ABI، حجم و حافظه |
| [SagerNet/sing-box](https://github.com/SagerNet/sing-box) | 1.15.0-beta.1 | موتور VPN | کنترل ABI، حجم و حافظه |
| [openwrt/packages](https://github.com/openwrt/packages) | بدون GitHub Release در صفحه | feed شامل mwan3 | انتخاب branch و backend الزامی |
| [mossdef-org/pbr](https://github.com/mossdef-org/pbr) | Build v1.2.4-4 | مقایسه سیاست | منشأ بسته دقیق، mask و backend باید احراز شود |
| [AidenShaw2020/openwrt-greenpacket-h5](https://github.com/AidenShaw2020/openwrt-greenpacket-h5) | UNKNOWN | مطالعه بردهای مرتبط | فقط مرجع معماری |
| [dpusta/telstra-5g-modem-2](https://github.com/dpusta/telstra-5g-modem-2) | UNKNOWN | مطالعه بردهای مرتبط | فقط مرجع معماری |
| [ReFirmLabs/binwalk](https://github.com/ReFirmLabs/binwalk) | Binwalk v3.1.0 | تشخیص ساختار | روی کپی معتبر و فقط در محیط ایزوله |
| [onekey-sec/ubi_reader](https://github.com/onekey-sec/ubi_reader) | 0.8.16 | ساختار UBI و UBIFS | فقط کپی، خطای هندسه محتمل |
| [NationalSecurityAgency/ghidra](https://github.com/NationalSecurityAgency/ghidra) | Ghidra 12.2 | بررسی ایستای محدود | فقط باینری مجاز و ABI معلوم |
| [radareorg/radare2](https://github.com/radareorg/radare2) | 6.2.6 | بررسی ساختار فایل | بدون اجرای نمونه |
| [bkerler/mtkclient](https://github.com/bkerler/mtkclient) | UNKNOWN | سابقه بازیابی | وابسته به مدل و مجوز، خارج اجرا |
| [nikkinikki-org/OpenWrt-momo](https://github.com/nikkinikki-org/OpenWrt-momo) | v1.2.2 | رابط و مدیریت | فقط یک مدیر فعال، وابسته به feed و firewall |
| [openwrt/luci](https://github.com/openwrt/luci) | بدون GitHub Release در صفحه | رابط و مدیریت | فقط یک مدیر فعال، وابسته به feed و firewall |
| [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | v0.9.129 | وابستگی کد | محلی پس از وجود مخزن واقعی، بدون داده خصوصی |
| [mralinp/x28-flasher](https://github.com/mralinp/x28-flasher) | UNKNOWN | سابقه بازیابی | وابسته به مدل و مجوز، خارج اجرا |
| [e-m-b-a/emba](https://github.com/e-m-b-a/emba) | EMBA v2.0.5 - Iced latte edt. | ممیزی ایستای بسته | هزینه زیاد، VM جدا و فاز بعد |
| [onekey-sec/unblob](https://github.com/onekey-sec/unblob) | 26.11.26 | مقایسه استخراج | parser ایزوله، خطر ورودی ناقص |
| [pr0v3rbs/FirmAE](https://github.com/pr0v3rbs/FirmAE) | FirmAE first release | شبیه‌سازی پژوهشی | خارج فاز فعلی، peripheral و NV واقعی را مدل نمی‌کند |
| [firmadyne/firmadyne](https://github.com/firmadyne/firmadyne) | بدون GitHub Release در صفحه | شبیه‌سازی پژوهشی | خارج فاز فعلی، peripheral و NV واقعی را مدل نمی‌کند |
| [plougher/squashfs-tools](https://github.com/plougher/squashfs-tools) | Squashfs tools 4.7.5 | قالب سیستم فایل | پس از شناسایی قالب، بررسی آفلاین |
| [Ysurac/openmptcprouter](https://github.com/Ysurac/openmptcprouter) | v0.65 • W9 | تجمیع | نیاز به مسیر همگرا، پژوهش مستقل |
| [qemu/qemu](https://github.com/qemu/qemu) | بدون GitHub Release در صفحه | میزبان آزمایش مجازی | فقط user space عمومی |
| [attify/firmware-analysis-toolkit](https://github.com/attify/firmware-analysis-toolkit) | UNKNOWN | شبیه‌سازی پژوهشی | خارج فاز فعلی، peripheral و NV واقعی را مدل نمی‌کند |
| [sigma-star/mtd-utils](https://github.com/sigma-star/mtd-utils) | UNKNOWN | قالب سیستم فایل | پس از شناسایی قالب، بررسی آفلاین |

## نکته‌های انتخاب

- روی DWR-2000M A3 نسخه v3.2.3 از ۱۰۲ بررسی، ۹۹ موفق و سه مورد ردشده از دامنه آزمون گزارش کرده است. گزارش نسخه تاریخ ۱ دسامبر دارد. تاریخ ۳۰ نوامبر در F035 الزاماً تاریخ همان رویداد نیست. ایده مفید تولید فهرست moduleهای واقعاً فراهم‌شده و حفظ سازگاری vendor است. W10
- در W11 شاخه 25.12.6 از 24.10.8 متمایز است. آزمایش generic x86 می‌تواند با نسخه جدید انجام شود. برای مرجع X28 همان userspace پورت حفظ شود. Image Builder برای profile پشتیبانی‌شده و ترکیب package مناسب است. فقدان BSP، Kernel یا driver را حل نمی‌کند.
- [mwan3](https://github.com/openwrt/packages/tree/master/net/mwan3) و [pbr در feed](https://git.openwrt.org/feed/packages/tree/net/pbr) باید با branch دستگاه بررسی شوند. معرفی یک repo با نام مشابه، زنجیره تأمین نسخه نصب‌شده را ثابت نمی‌کند. WRTPro، ActiveNet و نمونه‌های GL.iNet در F033 و F035 فقط مقایسه محصول و UX هستند.
- F053، F058 و F059 فهرست انتخاب‌اند. پشته ابتدایی پیشنهادی Git، Python و تست داخلی است. ابزارهای سنگین فقط پس از نیاز واقعی، بررسی نسخه و اجازه نصب. استفاده از Graphify پیش از داشتن کد و dependency graph واقعی ارزش کمی دارد.

---

[00 · راهنمای ورود](00_MASTER_README.md) · [18 · دفتر شواهد](18_EVIDENCE_LEDGER.md) · [26 · تعارض‌ها و اصلاحات](26_CONFLICTS.md) · [27 · گزارش نهایی و کنترل کیفیت](27_QA_AND_FINAL_REPORT.md)
