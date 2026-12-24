# امکان‌سنجی OpenWrt و تصمیم معماری

مبنای محلی: D5H_HARDWARE_ARCHITECTURE.md، D5H_BACKUP_STRUCTURE.md، D5H_API_CLASSIFICATION.md. مدل D5H-EA62 با build 130.4249.401.051. تاریخ بررسی 2026-12-21. نتایج رسمی زیر مربوط به شاخه main/master در زمان مشاهده هستند؛ commit دقیق صفحات پویا ثبت نشده است.

| مؤلفه | شواهد رسمی و نتیجه برای D5H |
|---|---|
| SoC و معماری | [MediaTek target](https://github.com/openwrt/openwrt/blob/main/target/linux/mediatek/Makefile) زیرهدف‌های filogic، mt7622، mt7623 و mt7629 دارد. نام driver MT6880 در دستگاه برای انتخاب هیچ هدف کافی نیست. جست‌وجوی محدود منابع رسمی target یا DTS ویژه این مدل را تأیید نکرد. CPU architecture و board revision UNKNOWN. |
| Kernel | [config هدف Filogic](https://github.com/openwrt/openwrt/blob/main/target/linux/mediatek/filogic/config-6.18) نمونه ARM64 با kernel 6.18 است. لاگ دستگاه 4.19.205 دارد؛ ABI مودم و درایورها، libc و امکان انتقال به هسته دیگر UNKNOWN. |
| NAND | همان config پشتیبانی MTD/UBI و NAND مدیاتک دارد؛ لاگ D5H از PMT و raw NAND vendor و 50 پارتیشن و UBI گزارش می‌دهد. ECC، BMT، هندسه و layout دقیق برد باید تطبیق داده شوند. |
| Wi-Fi | [mt76](https://github.com/openwrt/mt76) و [تعریف بسته mt7915e](https://github.com/openwrt/openwrt/blob/main/package/kernel/mt76/Makefile) پشتیبانی خانواده MT7915 و firmware مربوطه را نشان می‌دهند. firmware calibration، اتصال PCI و توان RF این برد UNKNOWN. |
| Ethernet | [مدخل نمونه MT7531AE](https://openwrt.org/toh/hwdata/unielec/unielec_u7981-01_emmc) و config Filogic از خانواده DSA MT7530 شواهد پشتیبانی اجزای مشابه‌اند؛ MAC/PHY و نگاشت درگاه D5H UNKNOWN. |
| Cellular | شواهد دستگاه CCCI v6، DPMAIF، سرویس md_init و md_fsd است. استفاده از مودم داخلی با driverهای USB/QMI متداول اثبات نشده است. حفظ ABI، firmware و داده‌های کالیبراسیون اولویت دارد. |
| Bootloader | [تعاریف U-Boot MediaTek](https://github.com/openwrt/openwrt/blob/main/package/boot/uboot-mediatek/Makefile) و [تعاریف image](https://github.com/openwrt/openwrt/blob/main/target/linux/mediatek/image/filogic.mk) وابستگی به هدف را نشان می‌دهند. لاگ D5H نام پارتیشن‌های preloader و boot/rootfs A/B را دارد. معنای فعال بودن slot، امضای بسته، unlock و مسیر بازیابی UNKNOWN. |

## مقایسه مسیرها

| گزینه | امکان‌پذیری و پیش‌نیاز | کوشش | ریسک/بازیابی | محدودیت عملکرد |
|---|---|---|---|---|
| External HomeNet OS Controller | مناسب‌ترین مسیر آزمایش؛ سیستم خارجی با اتصال LAN و API رسمی مستند. برای اعمال Multi-WAN و QoS روی ترافیک، کنترلر باید در مسیر عبور بسته باشد یا backend مجاز D5H فراهم شود. | کم تا متوسط | کم برای مشاهده؛ بازگشت با حذف کنترلر خارجی | ظرفیت رابط‌ها، CPU خارجی و دسترسی API؛ bonding تک‌اتصال نیازمند peer سازگار |
| Vendor Firmware Extension | مشروط؛ نیازمند SDK رسمی، روش اجرای مجاز، ABI، ظرفیت و rollback معتبر | متوسط تا زیاد | متوسط تا زیاد؛ وابسته به مکانیزم نصب رسمی | محدودیت kernel 4.19، سرویس‌های اختصاصی و hardware offload |
| Independent OpenWrt Port | BLOCKED؛ SoC/CPU/DTB، درایور cellular، image همسان، boot chain و Recovery مستقل لازم است | زیاد | زیاد؛ بازیابی هنوز اثبات نشده | سازگاری و کارایی RF، سوئیچ، NAT و مودم نامعلوم |

## کوتاه‌ترین مسیر مهندسی

ابتدا adapter خارجی فقط‌خواندنی را با پاسخ‌های ساختگی منطبق بر schema کد بساز و تست کن؛ سپس ثبت پاسخ واقعی با ابزار مرورگر برای مسیرهای نمایشی که ماهیت خواندن تأیید شده است. در صورت نیاز به اعمال شبکه، ساخت و تست dataplane روی روتر آزمایشگاهی مستقل و اتصال D5H به عنوان uplink تنها پس از مجوز جداگانه. همزمان SDK و تصویر firmware همسان رسمی و روش recovery مستقل را مطالبه کن. هیچ firmware یا تنظیمی در این مرحله تغییر نکرد؛ هیچ API زنده فراخوانی نشد. تصمیم فعلی برای محصول اولیه A است و B/C دروازه‌های فنی مستقل دارند.
