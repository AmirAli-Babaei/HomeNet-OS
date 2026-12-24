# پرونده تخصصی GreenPacket D5H-EA62 --- نسخه Etisalat

## تحقیق سخت‌افزار، Firmware، Jailbreak، قابلیت‌های پنهان و نقشه ارتقای HomeNet OS

**نسخه:** 1.0\
**تاریخ:** 12 دسامبر 2026\
**مخاطب:** Codex و تیم توسعه HomeNet OS\
**دستگاه هدف:** GreenPacket D5H-EA62، نسخه‌ای که مالک آن را Etisalat
معرفی کرده است\
**دسترسی اعلام‌شده:** Superadmin پنل وب؛ Root/SSH/Bootloader/Recovery
هنوز مستقلاً تأیید نشده‌اند.

> این سند گزارش مهندسی و برنامه تحقیق غیرمخرب است، نه راهنمای فلش فوری.
> هیچ Firmware یا Jailbreak صرفاً به‌خاطر شباهت نام GreenPacket یا چیپست
> T750 برای D5H-EA62 قابل نصب فرض نمی‌شود. تا زمان اثبات Board ID، نسخه
> Firmware، نقشه پارتیشن و Recovery مستقل، هیچ نوشتن روی حافظه،
> Downgrade یا تغییر Bootloader مجاز نیست.

------------------------------------------------------------------------

# 1. خلاصه مدیریتی

## 1.1 نتایج اصلی

1.  وب‌سایت رسمی Green Packet خانواده D5H را مبتنی بر **MediaTek T750**
    معرفی می‌کند؛ با 5G SA/NSA، قابلیت 2NR Carrier Aggregation، Wi-Fi 6،
    اتصال 4G/5G و broadband سیمی.
2.  D5H چند SKU دارد: EA20، EA60، EA62 و در بعضی فهرست‌ها EA62-1. پورت‌ها
    و تعداد زنجیره‌های Wi-Fi بین نسخه‌ها ممکن است متفاوت باشد.
3.  پروژه عمومی `Troll338cz/GreenPacket-Jailbreak` وجود دارد، اما
    دستگاه‌های تست‌شده‌اش H5-200Q1، O5A و Yes 5G Gateway هستند. پشتیبانی
    D5H فقط به‌صورت نظری مطرح شده و تست دقیق D5H-EA62 گزارش نشده است.
4.  یک سند قدیمی `d5h_130` وجود دارد که مشخصاً D5H-EA20 را نام می‌برد و به
    نظر می‌رسد فرایند Network/SIM Unlock باشد؛ نه Linux Root، نه
    Jailbreak و نه HomeNet OS. این فایل برای EA62 تأیید نشده و نباید نصب
    شود.
5.  در منابع عمومی بررسی‌شده، Firmware مستقل و قابل‌اعتماد با تطبیق دقیق
    Board ID برای D5H-EA62 نسخه Etisalat پیدا نشد.
6.  پروژه‌های OpenWrt مبتنی بر T750 برای D-Link DWR-2000M A3 و Telstra 5G
    Modem 2 مراجع مهندسی ارزشمندی هستند، اما Imageهایشان برای D5H نیست.
7.  D5H از نظر پلتفرم T750 هدف جذابی است؛ اما RAM، Flash، Kernel،
    Bootloader، Partition Map، Wi-Fi driver، Ethernet mapping و Recovery
    دستگاه مالک هنوز باید از خود دستگاه استخراج شوند.
8.  به‌دلیل سابقه داغ‌شدن و خاموشی D5H زیر بار دانلود سنگین، بررسی Thermal
    و Power پیش از هر تست سنگین الزامی است.

## 1.2 تصمیم‌های پیشنهادی

-   D5H یک Target سخت‌افزاری مستقل در HomeNet OS باشد.
-   از پروژه‌های T750 روی D-Link و Telstra برای فهم SoC، درایورها و
    سرویس‌های مودم استفاده شود، نه برای فلش.
-   از `GreenPacket-Jailbreak` فعلاً فقط برای مطالعه API و ساختار
    Firmware استفاده شود.
-   فایل `d5h_130` و Firmwareهای 912/112 مخزن Jailbreak روی D5H نصب
    نشوند.
-   تا اثبات Backup کامل و Recovery مستقل، فقط اطلاعات Read-only جمع‌آوری
    شود.
-   اولین نسخه اختصاصی، در صورت امکان، Userspace جدید را با حفظ
    Kernel/Modem/Bootloader/Calibration کارخانه اجرا کند.
-   Full Custom Kernel هدف بلندمدت باشد، نه پیش‌شرط نسخه اول.

------------------------------------------------------------------------

# 2. روش برچسب‌گذاری شواهد

  ---------------------------------------------------------------------
  برچسب                              معنی
  ---------------------------------- ----------------------------------
  `VERIFIED-EXACT`                   روی همان D5H-EA62 و همان Revision
                                     عملاً تأیید شده

  `OFFICIAL-FAMILY`                  در مستند رسمی خانواده D5H ذکر شده؛
                                     SKU دقیق معلوم نیست

  `PROJECT-DOCUMENTED`               در پروژه متن‌باز یک دستگاه دیگر ثبت
                                     شده

  `RELATED-PLATFORM`                 مربوط به دستگاه دیگری با
                                     T750/MT6890

  `SELLER-CLAIM`                     ادعای فروشنده یا محتوای بازاریابی

  `UNVERIFIED`                       شواهد کافی وجود ندارد

  `UNKNOWN`                          باید از دستگاه مالک استخراج شود

  `NOT-COMPATIBLE-BY-DEFAULT`        بدون Port اختصاصی قابل استفاده فرض
                                     نشود
  ---------------------------------------------------------------------

در زمان تهیه سند، Firmware و سخت‌افزار فیزیکی دستگاه مالک از راه دور
بررسی نشده است. هیچ مشخصه‌ای از مدل‌های دیگر نباید به‌عنوان مشخصه قطعی D5H
ثبت شود.

------------------------------------------------------------------------

# 3. هویت D5H و نسخه Etisalat

## 3.1 GreenPacket، Etisalat و Omantel

Green Packet سازنده/طراح خانواده دستگاه است و اپراتورها می‌توانند
Firmware و تنظیمات اختصاصی خود را روی آن عرضه کنند. در بازار، عبارت‌هایی
مانند «Etisalat D5H-EA62» و حتی عنوان‌های ترکیبی «Omantel/Etisalat» دیده
می‌شود. این عناوین فروشگاهی به‌تنهایی اثبات نمی‌کنند Firmware دقیق دستگاه
متعلق به کدام اپراتور یا منطقه است.

یک ویدیوی فروشگاهی فارسی در سال 2026 نسخه D5H-EA62 را به سفارش Etisalat
معرفی می‌کند. یک فروشگاه نیز عنوان ترکیبی Omantel/Etisalat را استفاده
می‌کند. این‌ها شواهد بازارند، نه سند رسمی Firmware یا پشتیبانی اپراتور.

### اطلاعاتی که باید از روی دستگاه استخراج شود

-   Model دقیق: D5H-EA20 / EA60 / EA62 / EA62-1
-   Hardware Version / HW Revision
-   Product ID / Board ID
-   Software Version / Build Number / Build Date
-   Operator/Carrier Customization
-   Baseband / Modem Firmware
-   وضعیت SIM Lock یا Network Lock
-   نام Role حساب واردشده در پنل
-   وضعیت Update Server / FOTA / TR-069، فقط در حد نمایش

اطلاعات حساس را در گزارش عمومی یا Repository قرار ندهید: IMEI، Serial،
ICCID، IMSI، MAC کامل، شماره تلفن، رمز عبور، Token، Cookie، کلیدها و
فایل Backup رمزدار. در صورت نیاز به مقایسه، مقادیر حساس را Redact کنید.

## 3.2 Superadmin چه چیزی را ثابت می‌کند؟

مالک دسترسی Superadmin پنل وب را تأیید کرده است. این موضوع مفید است، اما
با این سطوح فرق دارد:

  سطح                      وضعیت
  ------------------------ -----------------------------------------------------
  Superadmin Web UI        اعلام‌شده توسط مالک
  مشاهده تنظیمات پیشرفته   باید با فهرست صفحات ثبت شود
  API مدیریتی              احتمالاً UI از آن استفاده می‌کند؛ Read-only بررسی شود
  SSH                      نامشخص
  Telnet                   نامشخص
  Linux Root               نامشخص
  Bootloader               نامشخص
  خواندن Flash خام         نامشخص
  Backup کامل              نامشخص
  Recovery مستقل           نامشخص

Superadmin در پنل وب لزوماً حساب Linux با UID 0 یا دسترسی Bootloader
نیست.

------------------------------------------------------------------------

# 4. مشخصات سخت‌افزاری D5H

## 4.1 اطلاعات رسمی خانواده D5H

وب‌سایت رسمی Green Packet برای خانواده D5H موارد زیر را اعلام می‌کند:

-   3GPP Release 15
-   MediaTek T750 5G Platform
-   پشتیبانی 5G SA و NSA
-   قابلیت 2NR Carrier Aggregation
-   Wi-Fi 6
-   آنتن‌های پرقدرت
-   آنتن 9 dBi در صفحه GP Classic
-   Ethernet با رده 2.5Gbps/1Gbps در صفحه GP Classic
-   Wi-Fi 6 Easy Mesh
-   اتصال 5G/4G و broadband سیمی
-   dual-channel acceleration و dual-channel backup

منابع رسمی: - https://www.greenpacket.com/smart-devices/5g -
https://www.greenpacket.com/smart-devices/gp-classic -
https://www.greenpacket.com/our-news/green-packets-5g-cpe-devices-now-supports-2nr-carrier-aggregation-extending-sub6-ghz-spectrum-coverage

## 4.2 SKUهای خانواده

مشخصات فروشگاهی معمولاً تفاوت‌های زیر را گزارش می‌کنند؛ باید با برچسب
دستگاه واقعی تطبیق داده شوند:

  -----------------------------------------------------------------------
  مدل               Wi-Fi MIMO        پورت‌های گزارش‌شده  وضعیت
                    گزارش‌شده                            
  ----------------- ----------------- ----------------- -----------------
  D5H-EA20          2×2               معمولاً 2×GE       گزارش فروشگاهی؛
                                                        تأیید لازم

  D5H-EA60          4×4               معمولاً 2×GE       گزارش فروشگاهی؛
                                                        تأیید لازم

  D5H-EA62          4×4               2×GE + یک 2.5G    گزارش فروشگاهی؛
                                      WAN و RJ11 در     تطبیق لازم
                                      بعضی مشخصات       

  D5H-EA62-1        مشابه EA62 در     باید از روی       Revision مستقل
                    برخی فهرست‌ها      دستگاه تأیید شود  فرض شود
  -----------------------------------------------------------------------

توضیحات فروشگاهی درباره پورت‌ها گاهی متناقض‌اند؛ به‌خصوص تفاوت WAN/LAN،
RJ45 و RJ11. عکس پشت دستگاه و نوشته کنار پورت‌ها باید مبنا باشد.

## 4.3 MediaTek T750 / MT6890

طبق صفحه رسمی MediaTek:

-   T750 یک پلتفرم 7nm است.
-   SoC اصلی آن MT6890 است.
-   CPU چهار هسته Arm Cortex-A55 تا 2GHz.
-   5G NR modem مجتمع.
-   پشتیبانی 5G SA/NSA.
-   5G Carrier Aggregation دو Component Carrier تا 200MHz در FR1.
-   LTE Carrier Aggregation تا 5CC بسته به طراحی محصول.
-   سخت‌افزار شتاب‌دهی شبکه برای مسیر چند گیگابیتی 5G به Ethernet/Wi-Fi.
-   دو رابط 2.5Gbps SGMII.
-   چهار PCIe Gen3.
-   پشتیبانی پلتفرم از Wi-Fi 6 و راهکارهای MediaTek مانند خانواده
    MT7915.
-   USB 3.0.
-   رابط PCM/SPI برای اتصال SLIC و پورت تلفن RJ11.
-   انواع حافظه پشتیبانی‌شده در پلتفرم: LPDDR4x، SPI، eMMC 5.1 و ONFI
    NAND.

منبع: https://www.mediatek.com/products/5g-broadband/mediatek-t750

**این‌ها توانایی‌های پلتفرم T750 هستند، نه اثبات نصب تمام قطعات روی
D5H-EA62.** اندازه RAM، نوع Flash، تعداد پورت‌های فعال، چیپ Wi-Fi و نقشه
برد D5H باید از خود دستگاه استخراج شود.

## 4.4 مودم سلولی و Quectel

یک فهرست رگولاتوری برای Greenpacket D5H ماژول RF یکپارچه
`Quectel RG500L-EU` را ثبت کرده است. این سرنخ مهمی برای بررسی معماری
مودم است، اما باید با Device Information، لاگ‌ها و Firmware دستگاه مالک
تطبیق داده شود.

منبع:
https://device.report/m/9cfb21fd50cc333cb8a60400ccb1645d6d224d038da1e8cc00b4c133891633f5.pdf

پروژه‌های دیگر T750 نشان می‌دهند مسیر کنترل مودم می‌تواند مبتنی بر
CCCI/CCMNI/eCCCI و Daemonهای اختصاصی باشد، نه لزوماً QMI یا MBIM.
بااین‌حال پیاده‌سازی یک سازنده را نمی‌توان به D5H منتقل کرد.

## 4.5 مشخصات هنوز نامشخص

  مشخصه                                  وضعیت
  -------------------------------------- ---------
  RAM واقعی D5H-EA62 مالک                UNKNOWN
  نوع و ظرفیت Flash                      UNKNOWN
  Boot Chain دقیق                        UNKNOWN
  Partition Table                        UNKNOWN
  A/B یا Single Slot                     UNKNOWN
  Kernel Version/Config                  UNKNOWN
  Wi-Fi Chip و Driver                    UNKNOWN
  Switch/PHY و Port Mapping              UNKNOWN
  USB Diagnostic Port در Revision مالک   UNKNOWN
  UART Voltage و Pinout                  UNKNOWN
  Thermal Sensorها و Thresholdها         UNKNOWN
  RF Calibration Partitionها             UNKNOWN
  Recovery مستقل                         UNKNOWN

این داده‌ها باید با روش Read-only و در صورت امکان از Firmware اصلی
استخراج شوند.

------------------------------------------------------------------------

# 5. قابلیت‌های سلولی و شبکه‌ای D5H

## 5.1 باندهای فرکانسی

صفحه رسمی Green Packet برای D5H family این باندها را ذکر می‌کند:

**5G NR:** n1 / n3 / n5 / n7 / n8 / n18 / n20 / n28 / n38 / n40 / n41 /
n77 / n78\
**LTE FDD:** B1 / B3 / B5 / B7 / B8 / B20 / B28 / B32\
**LTE TDD:** B38 / B40 / B41 / B42

در بعضی مشخصات فروشگاهی B43 نیز دیده می‌شود. اختلاف فهرست‌ها نشان می‌دهد
باید Band Mask واقعی مودم و Firmware منطقه‌ای استخراج شود.

پشتیبانی سخت‌افزاری از یک باند به معنی فعال بودن آن در Firmware، مجاز
بودن آن در کشور، پشتیبانی اپراتور یا امکان Carrier Aggregation با باند
دیگر نیست.

## 5.2 SA، NSA و 2NR CA

-   **SA:** اتصال 5G مستقل از Anchor LTE.
-   **NSA:** استفاده از LTE به‌عنوان Anchor و 5G NR به‌عنوان Secondary
    Radio.
-   **2NR CA:** تجمیع دو Component Carrier از نوع 5G NR در یک اتصال
    رادیویی، در ترکیب‌های پشتیبانی‌شده.

2NR CA قابلیت سلولی است؛ به معنی تجمیع دو اینترنت مستقل مثل ADSL و Fiber
نیست.

در HomeNet باید این مفاهیم از هم جدا باشند: - Cellular Carrier
Aggregation - LTE/NR Dual Connectivity - Dual-channel acceleration
سازنده - Local Multi-WAN - True Bonding مبتنی بر Endpoint بیرونی

## 5.3 قابلیت‌های نرم‌افزاری گزارش‌شده برای خانواده D5H

این فهرست در مشخصات نرم‌افزاری ثانویه خانواده D5H آمده است؛ وجود آن‌ها در
پنل Etisalat و دسترسی مالک به هرکدام باید با UI و API بررسی شود.

  قابلیت                     شرح                                      وضعیت
  -------------------------- ---------------------------------------- ------------------------------
  Multiple APN               تعریف APNهای متعدد                       گزارش خانواده
  PLMN Lock                  انتخاب/قفل اپراتور                       گزارش خانواده
  Band Lock                  محدود کردن باندهای LTE/NR                گزارش خانواده
  Cell Lock                  قفل سلول/دکل در صورت پشتیبانی Firmware   گزارش خانواده
  SIM PIN/Lock               مدیریت PIN سیم‌کارت                       گزارش خانواده
  SMS                        ارسال و دریافت پیامک                     گزارش خانواده
  QoS                        تنظیم اولویت/کیفیت سرویس                 گزارش خانواده
  Network Slicing            قابلیت مرتبط با شبکه/اپراتور             نیازمند بررسی
  NAT / Bridge               حالت‌های Router و Bridge                  گزارش خانواده
  DHCP                       تنظیم DHCP                               گزارش خانواده
  DDNS                       Dynamic DNS                              گزارش خانواده
  VPN Tunnel / Passthrough   قابلیت VPN کارخانه                       نوع پروتکل نامشخص
  IPv4 / IPv6                Dual Stack                               گزارش خانواده
  VLAN                       تنظیمات VLAN                             کاربرد WAN/LAN باید روشن شود
  Firewall                   فایروال داخلی                            گزارش خانواده
  Port Forward               انتقال پورت                              گزارش خانواده
  MAC/IP/URL/Port Filter     فیلترینگ                                 گزارش خانواده
  UPnP / DMZ                 امکانات NAT                              گزارش خانواده
  TR-069 / HOTA / FOTA       مدیریت و به‌روزرسانی راه دور              گزارش خانواده
  SNMP                       مانیتورینگ/مدیریت                        گزارش خانواده
  Wi-Fi Easy Mesh            توسعه پوشش Mesh                          گزارش خانواده
  Client List                مشاهده کلاینت‌ها                          گزارش خانواده
  Multiple SSID              چند شبکه Wi-Fi                           گزارش ثانویه
  CPU/RAM Stats              آمار CPU و حافظه                         داشبورد گزارش‌شده
  WAN/Throughput Stats       آمار WAN و ترافیک                        داشبورد گزارش‌شده

منبع ثانویه:
https://routers.pk/index.php/product/greenpacket-d5h-ea62-4g-5g-sim-router/

## 5.4 نکات مهم درباره قابلیت‌های پنهان

### Band Lock

ممکن است پنل فقط چند باند را نمایش دهد یا ترکیب‌های خاص را محدود کند. قبل
از تغییر، وضعیت فعلی RAT، Band، EARFCN/NR-ARFCN و PCI ثبت شود. قفل
اشتباه ممکن است مودم را بدون سرویس کند.

### Cell/PCI Lock

PCI به‌تنهایی شناسه جهانی دکل نیست. فرکانس، PCI، Cell ID و در صورت امکان
TAC/NR Cell Identity باید کنار هم ثبت شوند. قفل روی سلول اشتباه می‌تواند
باعث قطع ارتباط شود.

### PLMN Lock

قفل اپراتور ممکن است انتخاب خودکار شبکه یا Roaming را مختل کند.

### Multiple APN

وجود چند APN لزوماً به معنی چند WAN مستقل قابل Load Balance نیست؛ ممکن
است برای Voice/Data/Management یا PDP Contextهای خاص استفاده شود.

### Network Slicing

به پشتیبانی شبکه اپراتور، پروفایل SIM و سرویس اپراتور وابسته است. وجود
گزینه در پنل به معنی امکان ساخت Slice دلخواه توسط کاربر نیست.

### Bridge Mode

Bridge Mode لزوماً IP عمومی واقعی نمی‌دهد. اگر اپراتور CGNAT داشته باشد،
Bridge نیز CGNAT را حذف نمی‌کند. IPv4، IPv6، DHCP/PPPoE، passthrough و
NAT واقعی باید تست شوند.

### VPN

عبارت VPN Tunnel/VPN Penetration مشخص نمی‌کند Xray، VLESS، WireGuard یا
OpenVPN پشتیبانی می‌شوند. Xray باید در HomeNet OS جداگانه پیاده‌سازی شود.

### VLAN

VLAN در CPE ممکن است برای سرویس اپراتور/Management/WAN باشد، نه الزاماً
برای تفکیک آزاد LAN، Guest و IoT.

### Dual-channel acceleration

Green Packet این عبارت را برای D5H به‌کار می‌برد، اما جزئیات عمومی کافی
برای اثبات الگوریتم، نوع تجمیع یا حفظ Session منتشر نشده است. نباید آن
را معادل Multi-WAN عمومی یا True Bonding دانست.

------------------------------------------------------------------------

# 6. Jailbreak و ابزارهای موجود

## 6.1 پروژه GreenPacket-Jailbreak

Repository: https://github.com/Troll338cz/GreenPacket-Jailbreak

License: GPL-3.0\
فایل‌های اصلی: - `GPJailbreak.py` - `Disassembly.md` -
`decrypt_config.md` - `payloads/` - `factory_config/` - `utils/`

README می‌گوید دستگاه‌های تست‌شده: - GreenPacket H5-200Q1 - O5A - Yes 5G
Wireless Fibre Infinite Gateway

README اضافه می‌کند که D5H و بعضی مدل‌های دیگر ممکن است به‌دلیل اشتراک کد
OEM با تغییرات جزئی کار کنند؛ اما این صرفاً فرضیه توسعه‌دهنده است و تست
موفق D5H نیست.

### قابلیت‌هایی که کد پروژه برای دستگاه‌های پشتیبانی‌شده ارائه می‌کند

-   خواندن Device Information از API
-   ایجاد/مدیریت Superadmin در مدل‌های سازگار
-   دسترسی Shell از مسیرهای خاص Firmware
-   باز کردن Command Shell در مدل‌های سازگار
-   اصلاح Firewall
-   تغییر رفتار TR-069
-   برخی Firmware Upgradeها

### تحلیل فنی و ریسک

بررسی کد عمومی نشان می‌دهد ابزار از APIهای Web UI استفاده می‌کند و برای
برخی عملیات به رفتار آسیب‌پذیر/قابل تزریق در تنظیمات DDNS تکیه دارد. این
پروژه یک Firmware مستقل نیست؛ ابزار مدیریت/Unlock است.

در کد عمومی: - برای درخواست‌های HTTPS از `verify=False` استفاده شده
است. - برای بعضی Payloadها از HTTP محلی استفاده می‌شود. - Scriptها
می‌توانند سرویس‌ها و تنظیمات سیستمی را تغییر دهند. - گزینه‌هایی برای تغییر
Superadmin و Firewall وجود دارد. - گزینه‌ای برای تغییر/غیرفعال‌سازی TR-069
وجود دارد. - در کد توضیح داده شده که بعضی دستگاه‌ها مانند D5H ساختار حساب
Superadmin مشابه دستگاه‌های هدف ندارند.

**تصمیم: این پروژه را فعلاً روی D5H اجرا نکنید.**

علت: 1. D5H در لیست دستگاه‌های تست‌شده نیست. 2. تفاوت ساختار حساب‌ها در کد
صریحاً اشاره شده است. 3. API، Firmware و SoC دستگاه‌های تست‌شده الزاماً با
D5H-EA62 یکی نیستند. 4. اجرای Shell یا تغییر Firewall می‌تواند دسترسی
مدیریت را قطع کند. 5. غیرفعال کردن TR-069 ممکن است به provisioning،
مدیریت اپراتور یا به‌روزرسانی آسیب بزند. 6. اجرای اسکریپت با TLS
verification غیرفعال و Payload HTTP برای مودم حساس، ریسک امنیتی دارد.

این مخزن برای مطالعه ساختار API و شناخت خانواده Firmwareها مفید است؛ نه
به‌عنوان دستورالعمل اجرایی D5H.

## 6.2 نسخه‌های Firmware داخل GreenPacket-Jailbreak

README نسخه‌هایی مانند این‌ها را برای مدل‌های تحت پشتیبانی پروژه فهرست
می‌کند:

-   `912.001.604.010`
-   `912.001.604.002`
-   `912.001.604.057`
-   `912.001.604.145`
-   `912.001.604.150`
-   `112.00100.103.008`

این شماره‌ها را نباید به D5H-EA62 نسبت داد. README آن‌ها را در ارتباط با
Carrier/مدل‌های دیگری مانند Telekom Slovenije، O2.cz و WINDTRE فهرست کرده
است. نسخه `912.001.604.150` نیز در فعالیت اخیر Repository مطرح شده است.

README درباره Downgrade هشدار می‌دهد که تنظیمات ISP مانند Users، VLAN و
APN ممکن است از بین بروند.

**هیچ‌کدام از این فایل‌ها تا زمان اثبات Board ID، Hardware Revision، Image
Header، Partition Map و سازگاری Modem/Radio نباید روی D5H نصب شوند.**

## 6.3 راهنمای قدیمی D5H-EA20 و فایل d5h_130

منبع:
https://it.scribd.com/document/824730025/Greenpacket-D5H-EA20-SWUpgrade-Unlock-Guide

این سند عنوان `Greenpacket D5H-EA20 SWUpgrade Unlock Guide` دارد و فایل
`d5h_130` با حجم حدود 72.6MB را ذکر می‌کند. در توضیح سند، پس از Software
Upgrade و راه‌اندازی مجدد، دستگاه برای ورود Unlock Code نمایش می‌دهد و سپس
امکان استفاده از سیم‌کارت اپراتور دیگر مطرح شده است.

### تفسیر صحیح

این فرایند به احتمال زیاد **Network/SIM Unlock** است، نه: - Linux Root -
SSH Unlock - Bootloader Unlock - Jailbreak - نصب OpenWrt - جایگزینی
Firmware با HomeNet OS

### چرا برای EA62 خطرناک است؟

-   سند مربوط به EA20 است، نه EA62.
-   لینک اصلی فایل در نسخه عمومی سند مشخص/قابل راستی‌آزمایی نیست.
-   SHA256 یا امضای دیجیتال قابل بررسی ارائه نشده است.
-   Hardware Revision هدف مشخص نیست.
-   مشخص نیست فایل شامل Modem Firmware، RootFS یا پارتیشن‌های دیگر است.
-   مسیر Recovery در سند اثبات نشده است.
-   سند با عنوان Proprietary & Confidential منتشر شده است.

**تصمیم: فایل d5h_130 را روی EA62 نصب نکنید.** فقط به‌عنوان سرنخ تاریخی
درباره مسیر Network Unlock در خانواده D5H ثبت شود.

## 6.4 پروژه OpenWrt برای GreenPacket H5-200Q1

Repository: https://github.com/AidenShaw2020/openwrt-greenpacket-h5

این پروژه برای **H5-200Q1 مبتنی بر Qualcomm SDX65** است. خود README آن
دستگاه را SDX65 معرفی می‌کند. این پلتفرم با D5H مبتنی بر MediaTek
T750/MT6890 یکی نیست.

این پروژه از نظر روش مستندسازی، Build، Recovery و تست مفید است، اما: -
Image آن برای D5H نیست. - Device Tree آن برای D5H نیست. - درایورهای آن
برای D5H نیستند. - Modem Firmware آن قابل انتقال فرض نمی‌شود. - Partition
Layout آن قابل انتقال فرض نمی‌شود.

## 6.5 پروژه OpenWrt برای D-Link DWR-2000M A3 مبتنی بر MT6890

Repository: https://github.com/Mr-JoE1/openwrt-mt6890

این پروژه یک مرجع ارزشمند برای خانواده T750 است.

ویژگی‌های گزارش‌شده روی D-Link DWR-2000M A3: - SoC: MT6890 / T750 - چهار
Cortex-A55 - RAM: 1GiB - Kernel کارخانه: Linux 4.19.205 - Modem:
CCCI/CCMNI و سرویس‌های Vendor - Wi-Fi: MT7915 با درایور proprietary
`mt_wifi.ko` - Switch: MT7531 family - NAND و PMT - 49 MTD partition -
UBI rootfs slot حدود 64MiB - A/B rootfs - OpenWrt 24.10.8 userspace -
حفظ Kernel، Modem Firmware و Bootloader کارخانه - استفاده از inactive
slot و readback/verification در فرایند ارتقا

این پروژه نشان می‌دهد روی یک دستگاه T750 می‌توان Userspace را به OpenWrt
جدیدتر ارتقا داد و درایور/Modem/Kernel کارخانه را حفظ کرد.

**اما D-Link DWR-2000M A3 همان D5H نیست.** نقشه پارتیشن، RAM، Board ID،
Wi-Fi، Switch، Boot Chain و Firmware آن را نباید به D5H کپی کرد.

## 6.6 پروژه Telstra 5G Modem 2 مبتنی بر T750

مقاله: https://blog.euhe.eu/posts/telstra-5g-modem-2-linux-6-12/

Repository: https://github.com/dpusta/telstra-5g-modem-2

این پروژه در دسامبر 2026 نمونه مهم دیگری از Port کردن T750 به OpenWrt
جدید است. دستگاه هدف Arcadyan AW1000 Ultra با MediaTek T750 است، نه
GreenPacket D5H.

گزارش توسعه‌دهنده: - OpenWrt 25.12.6 - Linux 6.12.118 - چهار Cortex-A55 -
Fibocom FG360-EAU - CCCI/MIPC - دو MT7915 روی PCIe - Ethernet با MT7531
و PHY 2.5G - Kernel Vendor قدیمی 4.19.190 - Port کردن بخش‌هایی از
Platform SDK به Kernel جدید - کار روی eCCCI، Ethernet، Wi-Fi، Thermal،
LEDs و Boot Flow

نکته مهم: نویسنده تصریح می‌کند پشتیبانی T750 در Mainline Kernel آماده
نبوده و انتقال آن به Kernel جدید نیازمند Port کردن بخش‌های متعدد MediaTek
بوده است.

این پروژه برای HomeNet OS یک مرجع معماری پیشرفته است؛ نه Firmware قابل
نصب روی D5H.

## 6.7 پروژه ZLT X28 Unbrick

Repository: https://github.com/safuapy/zlt-x28-unbrick

این پروژه برای ZLT X28 است و اطلاعات زیر را مستند می‌کند: - MediaTek
MT6890 / T750 - Quectel RG500L-EU-AC - NAND با PMT - Flash حدود 1.07GB
در دستگاه مورد مطالعه - Firmware مشخص
`gem-mp-1907-mp1.V1.27_QUECTEL_1907MP1_RG500L_P38` - ابزار و Download
Agent سفارشی

این پروژه برای HomeNet OS به‌عنوان مرجع دوم T750/Quectel و NAND/PMT مهم
است. اما: - Partition Layout X28 را به D5H نسبت ندهید. - Download Agent
آن را برای D5H استفاده نکنید. - Backup دستگاه X28 را روی D5H Restore
نکنید. - Calibration و NVRAM دو دستگاه قابل جابه‌جایی نیستند.

------------------------------------------------------------------------

# 7. Firmwareهای موجود و قابل استفاده برای D5H

## 7.1 جمع‌بندی موجودی عمومی

  ------------------------------------------------------------------------------
  منبع                    نوع فایل/پروژه    هدف اعلام‌شده       قابل استفاده روی
                                                               D5H-EA62؟
  ----------------------- ----------------- ------------------ -----------------
  GreenPacket-Jailbreak   Firmwareهای       H5-200Q1/O5A/Yes   خیر؛ تطبیق اثبات
                          912/112           5G و مدل‌های تست‌شده نشده

  `d5h_130` guide         Software          D5H-EA20           برای EA62 تأیید
                          Upgrade/Unlock                       نشده؛ نصب ممنوع

  OpenWrt H5-200Q1        OpenWrt source    Qualcomm SDX65     خیر
                          port              H5-200Q1           

  OpenWrt MT6890 D-Link   OpenWrt userspace D-Link DWR-2000M   خیر؛ فقط مرجع فنی
                          روی Kernel        A3                 
                          کارخانه                              

  Telstra T750 port       OpenWrt جدید +    Arcadyan AW1000    خیر؛ فقط مرجع فنی
                          Kernel 6.12       Ultra              

  ZLT X28 Unbrick         ابزار Recovery و  ZLT X28            خیر؛ فقط مرجع فنی
                          DA                                   

  Firmware رسمی Etisalat  فایل قابل تأیید   D5H-EA62 Etisalat  در این تحقیق پیدا
  D5H-EA62                عمومی                                نشد
  ------------------------------------------------------------------------------

## 7.2 چه چیزی برای تأیید Firmware لازم است؟

قبل از اینکه هر Firmware حتی «نامزد آزمایش» شود، باید موارد زیر مشخص
باشد:

1.  Exact Model
2.  Board ID / HW Revision
3.  SoC و Board Device Tree
4.  Kernel ABI و Architecture
5.  Image Header و امضای Firmware
6.  Partition Map و اندازه پارتیشن‌ها
7.  RootFS Format
8.  Bootloader و Boot Slot Behavior
9.  Modem Firmware Compatibility
10. Wi-Fi Driver/Calibration Compatibility
11. Ethernet Switch/PHY Mapping
12. RF Calibration و NVRAM Preservation
13. Recovery مستقل
14. SHA256 و منشأ فایل
15. Release Notes و گزارش تست روی همان Revision

بدون این موارد، «فایل Firmware پیدا شد» به معنی «Firmware قابل نصب است»
نیست.

------------------------------------------------------------------------

# 8. قابلیت‌های پنهان Etisalat و روش کشف امن

## 8.1 انواع محدودسازی احتمالی اپراتور

در نسخه‌های Operator-branded ممکن است برخی موارد در UI پنهان یا محدود شده
باشند: - صفحات پیشرفته Cellular - انتخاب دستی PLMN - Band/Cell Lock -
APNهای اضافی - VLANهای اپراتوری - Bridge/Passthrough - Remote
Management - TR-069/ACS - Firmware Update URL - Firmware Rollback
Policy - SMS/USSD - QoS و Device Priority - Guest SSID - Mesh - VPN
Passthrough - IPv6 - Port Forwarding - UPnP/DMZ - SNMP -
Diagnostics/Logs

وجود این قابلیت‌ها در یک Firmware دیگر، وجود آن‌ها را در نسخه Etisalat
اثبات نمی‌کند.

## 8.2 TR-069 و ACS

TR-069/ACS معمولاً برای مدیریت راه دور CPE توسط اپراتور استفاده می‌شود.
کارکردهای احتمالی: - Provisioning - تنظیم APN - تنظیم VLAN - ارسال
تنظیمات Wi-Fi - دریافت وضعیت دستگاه - گزارش خطا - Firmware Management

این قابلیت به‌خودی‌خود بدافزار یا جاسوسی محسوب نمی‌شود؛ اما یک سطح مدیریتی
مهم است.

برای HomeNet OS: - ابتدا آدرس ACS، وضعیت فعال/غیرفعال، زمان آخرین Inform
و نوع تنظیمات را فقط مشاهده و مستند کنید. - هیچ TR-069 یا ACS را بدون
فهم اثرات آن غیرفعال نکنید. - اگر هدف نهایی حذف وابستگی اپراتور است،
جایگزین محلی برای provisioning، update و monitoring طراحی شود. - هیچ
credential یا ACS secret در Git ذخیره نشود.

## 8.3 روش کشف قابلیت‌ها از Web UI

با توجه به دسترسی Superadmin فعلی، امن‌ترین راه شروع:

1.  تمام منوها و زیرمنوها را فهرست کنید.
2.  از هر صفحه Screenshot بگیرید؛ IMEI/Serial/MAC و اطلاعات حساس را
    بپوشانید.
3.  فقط مقادیر فعلی را ثبت کنید؛ فعلاً Save/Apply نزنید.
4.  در مرورگر Developer Tools → Network، درخواست‌های GET را برای شناسایی
    APIهای خواندنی بررسی کنید.
5.  درخواست‌های POST/PUT/DELETE را اجرا نکنید؛ حتی اگر ظاهراً فقط برای
    نمایش وضعیت باشند.
6.  فایل HAR خام را به Codex یا Git ندهید؛ ممکن است Cookie، Bearer
    Token، Password یا IMEI داخل آن باشد.
7.  فقط نام Endpoint، HTTP Method، نام فیلدها و پاسخ Redacted را نگه
    دارید.
8.  Endpoint ناشناخته را قبل از فراخوانی، Read-only یا Mutating طبقه‌بندی
    کنید.

## 8.4 دسته‌بندی قابلیت‌های کشف‌شده

برای هر قابلیت یکی از وضعیت‌های زیر ثبت شود: - Visible and Working -
Visible but Disabled - Hidden in UI, Read API Exists - API Exists, Role
Restricted - Carrier Provisioned - Hardware Unsupported - Firmware
Unsupported - Unknown

هدف این نیست که همه گزینه‌ها صرفاً ظاهر شوند؛ هدف این است که قابلیت واقعاً
کار کند و به سخت‌افزار صدمه نزند.

------------------------------------------------------------------------

# 9. روش مهندسی معکوس غیرمخرب D5H

## 9.1 فاز A --- Inventory از پنل وب

بدون تغییر تنظیمات: - System Information - Software/Firmware Version -
Hardware Version - Network Status - Cellular Status - WAN Status - Wi-Fi
Status - Ethernet Status - Device/Client List - Advanced Network - APN -
Band/Cell/PLMN - SMS - Firewall - VLAN - Bridge - DHCP - IPv6 - QoS -
VPN - Remote Management - Backup/Restore page (فقط مشاهده) - Firmware
Update page (فقط مشاهده)

## 9.2 فاز B --- جمع‌آوری Read-only از Shell، فقط اگر دسترسی رسمی و موجود باشد

اگر دستگاه از قبل SSH/Shell مدیریتی مجاز دارد، فقط دستورات خواندنی اجرا
شود. اگر SSH وجود ندارد، برای ایجاد آن از Exploit، Command Injection یا
Jailbreak استفاده نشود؛ ابتدا مستندات و مسیر رسمی بررسی شود.

نمونه دستورات صرفاً خواندنی:

``` sh
uname -a
cat /proc/version
cat /etc/os-release 2>/dev/null
cat /proc/cpuinfo
cat /proc/meminfo
cat /proc/cmdline
cat /proc/partitions
cat /proc/mtd 2>/dev/null
mount
df -h
free -h
ip -br link
ip -br addr
ip route
cat /proc/modules
dmesg | tail -n 250
ps w
ubus list 2>/dev/null
ls -l /sys/class/thermal/ 2>/dev/null
```

برای Thermal، در صورت وجود Sensorها:

``` sh
for z in /sys/class/thermal/thermal_zone*; do
  echo "== $z =="
  cat "$z/type" 2>/dev/null
  cat "$z/temp" 2>/dev/null
done
```

این دستورات نباید به شکل خودکار توسط Codex روی مودم اجرا شوند؛ مالک باید
خروجی را بررسی و در صورت وجود اطلاعات حساس Redact کند.

**ممنوع:** خواندن/انتشار `/etc/shadow`، کلیدهای خصوصی، credentialها،
فایل‌های حاوی IMEI/IMSI، Tokenهای ACS، رمز Wi-Fi و فایل‌های کالیبراسیون
خام در چت یا Repository عمومی.

## 9.3 فاز C --- تحلیل Firmware Package

فقط روی فایل Firmware رسمی یا Backup متعلق به خود دستگاه و پس از کپی امن
به PC انجام شود.

ابزارها: - `file` - `sha256sum` - `binwalk` - `7z` - `unsquashfs` -
`strings` - `readelf` - `objdump` - `hexdump` - `dtc` - `fdtget` -
`dumpimage` - `mkimage` - `fwtool` - `Ghidra` - `radare2`

مواردی که باید استخراج شوند: - Architecture - Kernel Image - Kernel
Version - Device Tree - RootFS - Init Scripts - Services/Daemons -
Network Configuration - Firewall Backend - Wireless Driver - Modem
Daemons - API Endpoints - Firmware Manifest - Partition References -
Update Mechanism - Certificates/Keys metadata، بدون انتشار Secretها -
License/Third-party notices

هیچ Firmware دست‌کاری‌شده‌ای به مودم برگردانده نشود.

## 9.4 فاز D --- تحلیل API و Web UI

هدف، ساخت Device Adapter برای HomeNet OS است: - `d5h-system` -
`d5h-cellular` - `d5h-sms` - `d5h-wifi` - `d5h-ethernet` -
`d5h-firewall` - `d5h-qos` - `d5h-monitoring`

هر Adapter فقط عملیات شناخته‌شده و مستندشده را ارائه کند. APIهای ناشناخته
باید `unsupported` یا `read-only-unknown` باشند.

------------------------------------------------------------------------

# 10. معماری HomeNet OS مخصوص D5H

## 10.1 سه مسیر معماری

### گزینه A --- Stock Firmware + Overlay

مزیت: - کمترین تغییر - حفظ سرویس‌های مودم - مناسب برای اثبات APIها

محدودیت: - وابستگی به Firmware کارخانه - فضای ذخیره‌سازی و ابزارهای
محدود - کنترل کم بر Kernel و Firewall

### گزینه B --- OpenWrt Userspace + Vendor Kernel

مزیت: - پنل LuCI یا UI اختصاصی - بسته‌های جدیدتر - Multi-WAN/PBR - کنترل
بیشتر بر DNS/Firewall/QoS - حفظ Kernel و درایورهای اصلی

محدودیت: - Kernel قدیمی ممکن است nftables، namespaces، seccomp یا
TUN/TPROXY مناسب نداشته باشد. - درایور Wi-Fi و Modem proprietary باقی
می‌مانند. - ABI ماژول‌ها باید دقیقاً حفظ شود.

### گزینه C --- Full Custom Kernel + Full Custom Userspace

مزیت: - کنترل حداکثری - امکان استفاده از Kernel جدیدتر - امنیت و
قابلیت‌های مدرن‌تر در بلندمدت

محدودیت: - پورت سخت‌افزاری دشوار - خطر خرابی Modem/PCIe/Ethernet/Wi-Fi -
نیاز به Port کردن CCCI/eCCCI، Clock، Power Domain، PMIC، Thermal، PCIe،
PHY، Switch و Device Tree - خطر از دست دادن RF calibration یا Boot

**تصمیم پیشنهادی:** C هدف بلندمدت است؛ B نامزد عملی‌تر برای اولین نسخه
اختصاصی است؛ A برای جمع‌آوری اطلاعات و اثبات سازگاری استفاده می‌شود.
انتخاب نهایی بعد از بررسی خود D5H انجام شود.

## 10.2 Shared Core و D5H Backend

کد مشترک HomeNet OS: - WAN Manager - Policy Routing Engine - Firewall
Manager - DNS Manager - VPN/Xray Manager - Device Manager - QoS
Manager - Monitoring - Logging - UI/API - Configuration Schema

Backend اختصاصی D5H: - `d5h-modem` - `d5h-radio` - `d5h-wifi` -
`d5h-ethernet` - `d5h-thermal` - `d5h-led` - `d5h-sms` - `d5h-recovery`

هیچ Device Tree یا Partition Map مشترکی صرفاً بر اساس T750 بودن دو دستگاه
ساخته نشود.

## 10.3 معماری Modem Backend

تا زمان کشف واقعی پروتکل: - QMI را فرض نکنید. - MBIM را فرض نکنید. -
AT-only را فرض نکنید. - MIPC/CCCI را فرض نکنید. - Quectel RG500L-EU را
با Fibocom FG360-EAU یکی ندانید.

باید با Firmware اصلی مشخص شود: - Daemonهای Modem - Data Path
Interface - Control Interface - APN Configuration API - RAT/PLMN/Band
API - Cell Lock API - Signal Metrics - SMS API - SIM Status - IPv4/IPv6
PDP - Modem Reset/Recovery

HomeNet OS باید Abstract Modem API داشته باشد و Backend D5H آن را با
سرویس‌های واقعی دستگاه پیاده‌سازی کند.

## 10.4 Multi-WAN و Xray

D5H می‌تواند WAN سلولی داخلی HomeNet باشد و در صورت وجود پورت WAN واقعی،
اینترنت فیبر یا ADSL نیز به آن متصل شود. تعداد و نقش پورت‌ها باید روی SKU
دقیق تأیید شود.

قابلیت‌های هدف: - Cellular WAN - Ethernet WAN - DHCP Client - Static
WAN - PPPoE در صورت نیاز - IPv4/IPv6 - VLAN - Policy Routing - Sticky
Sessions - Per-flow Load Balancing - Health Checks - Failover/Failback -
Per-device Routing - Domain-based rules با محدودیت‌های DNS - VPN endpoint
pinning - Kill Switch

True bonding برای یک TCP flow بدون endpoint تجمیع‌کننده بیرونی وعده داده
نشود.

برای Xray: - Xray-core به‌صورت Package مستقل و Version-pinned اجرا شود. -
Subscription Import اعتبارسنجی شود. - URLهای Subscription نباید امکان
SSRF یا دسترسی به LAN/Router API ایجاد کنند. - Secrets با Permission
مناسب نگهداری شوند. - TUN/TPROXY فقط پس از بررسی Kernel support فعال
شود. - IPv6 و DNS leak prevention تست شود. - VPN endpoint به WAN مشخص
Pin شود. - Kill Switch در صورت Down شدن VPN، مسیر مستقیم را مسدود کند. -
Xray نباید بدون بررسی CPU/RAM/Thermal روی D5H اجرا شود.

## 10.5 Wi-Fi، Firewall، DNS و QoS

-   اگر Wi-Fi driver کارخانه proprietary باشد، ابتدا همان درایور حفظ
    شود.
-   Calibration EEPROM/NVRAM دست‌کاری نشود.
-   چند SSID، Guest و VLAN فقط در صورت پشتیبانی واقعی Driver پیاده شود.
-   Easy Mesh کارخانه با 802.11s یا Mesh متن‌باز یکسان فرض نشود.
-   پیش از انتخاب nftables/firewall4 باید Kernel و Netfilter بررسی شوند.
-   اگر Kernel فقط iptables-legacy را پشتیبانی کند، firewall4 بدون Port
    واقعی کار نخواهد کرد.
-   TPROXY، conntrack و packet marking باید بررسی شوند.
-   DNS Policy به DoH/DoT، ECH و IPهای مشترک توجه کند.
-   Remote Administration به‌صورت پیش‌فرض غیرفعال بماند.
-   Hardware offload ممکن است با QoS/SQM، packet marking و traffic
    accounting تداخل داشته باشد.
-   معیار تست فقط Speedtest نیست؛ latency و stability زیر بار مهم‌ترند.

------------------------------------------------------------------------

# 11. Thermal و Power --- ریسک ویژه D5H

مالک قبلاً گزارش کرده که D5H زیر دانلود سنگین داغ می‌شود و گاهی خاموش
می‌شود. این مشکل باید مستقل از Firmware بررسی شود.

## 11.1 موارد قابل بررسی

-   دمای SoC
-   دمای Modem/Baseband
-   RF PA Temperature
-   PCB/Board NTC
-   ورودی ولتاژ 12V
-   جریان مصرفی
-   سلامت Adapter
-   دمای محیط
-   تهویه و فاصله از دیوار
-   وضعیت فن و جریان هوا
-   دمای زیر بار 5G SA/NSA
-   دمای زیر بار Wi-Fi 6
-   دمای همزمان VPN + Download
-   زمان تا رخ دادن Thermal Throttle یا Shutdown

## 11.2 قوانین

-   Thermal Protection خاموش نشود.
-   Thresholdهای یک مودم T750 دیگر به D5H منتقل نشوند.
-   اگر سنسور در دسترس نیست، دمای CPU به‌عنوان دمای کل مودم تلقی نشود.
-   تست سنگین طولانی قبل از ثبت دمای Idle و Load انجام نشود.
-   تست با فن/هیت‌سینک خارجی جایگزین بررسی Power Adapter یا تهویه نشود.
-   هر تغییر Thermal باید قابل بازگشت باشد.

## 11.3 نمونه مرجع غیرقابل انتقال

در پروژه Telstra T750، توسعه‌دهنده چند Thermal Zone و کنترل Thermal مرتبط
با مودم را گزارش کرده است. این نشان می‌دهد مدیریت حرارتی به زنجیره
Modem/Radio متصل است؛ اما اعداد و Thresholdهای آن Board خاص نباید به D5H
اعمال شوند.

------------------------------------------------------------------------

# 12. Backup، Recovery و جلوگیری از Brick

## 12.1 اصل اساسی

**Backup داشتن با Recovery داشتن یکی نیست.**

یک فایل Backup تنظیمات Web UI جایگزین Full Flash Dump و Recovery مستقل
نیست.

## 12.2 داده‌هایی که باید حفظ شوند

در صورت وجود: - Preloader - Bootloader / LK - Boot partitions - Recovery
partitions - Modem Firmware - DSP/MD firmware - NVRAM - NVDATA - RF
calibration - Wi-Fi calibration - Device identity - MAC address data -
IMEI-related data - SIM/network activation data - Partition metadata -
RootFS slots - User data/config - Boot control metadata

این بخش‌ها نباید بین دو مودم جابه‌جا شوند. Backup دوست شما از X28 برای D5H
قابل استفاده نیست.

## 12.3 Gateهای اجباری پیش از هر Flash

1.  مدل و Revision دقیق مشخص باشد.
2.  Firmware فعلی و Hash آن ثبت شده باشد.
3.  Partition Map از خود دستگاه استخراج شده باشد.
4.  Backup کامل و قابل خواندن تهیه شده باشد.
5.  Hash تمام Backupها ثبت شده باشد.
6.  مسیر Recovery مستقل از OS و Web UI اثبات شده باشد.
7.  روش بازگردانی دقیقاً روی همان Hardware Revision تست شده باشد.
8.  فایل Firmware از نظر Board ID و Image Format بررسی شده باشد.
9.  Modem/Calibration partitions از Image تغییرناپذیر حفظ شوند.
10. برق پایدار و روش قطع اضطراری مشخص باشد.
11. تست اول روی دستگاه آزمایشی/نمونه اضافی انجام شود، نه دستگاه اصلی
    روزمره.
12. مالک دستگاه تأیید صریح بدهد.

اگر Recovery مستقل وجود ندارد یا اثبات نشده، فلش ممنوع است.

## 12.4 UART و USB Diagnostic

-   وجود پورت USB Diagnostic در یک دستگاه دیگر GreenPacket، وجود آن در
    D5H را ثابت نمی‌کند.
-   Pinout، Voltage و UART baud rate باید از Revision دقیق D5H مشخص شود.
-   اتصال 3.3V به UART با منطق 1.8V می‌تواند آسیب بزند.
-   پین VCC را به‌عنوان UART TX/RX استفاده نکنید.
-   USB Preloader/Download Agent یک مدل دیگر را روی D5H امتحان نکنید.
-   ابزارهای MTK مانند mtkclient فقط با شناخت دقیق SoC، DA، Storage و
    PMT قابل استفاده‌اند.
-   هیچ فرمان Write/Erase در مرحله تحقیق اجرا نشود.

------------------------------------------------------------------------

# 13. ابزارهای Open Source پیشنهادی

  -----------------------------------------------------------------------
  ابزار                   کاربرد                  احتیاط
  ----------------------- ----------------------- -----------------------
  `file` / `sha256sum`    شناسایی و Hash فایل     امن

  `binwalk`               شناسایی اجزای Firmware  فقط روی فایل محلی

  `7z` / `unsquashfs`     استخراج Archive و       Read-only
                          SquashFS                

  `strings`               پیدا کردن رشته‌ها و      امن
                          مسیرها                  

  `readelf` / `objdump`   بررسی ELF و باینری      امن

  Ghidra / radare2        مهندسی معکوس آفلاین     تحلیل محلی

  `dtc` / `fdtget`        بررسی Device Tree       امن

  `hexdump`               بررسی ساختار باینری     امن

  `fwtool`                بررسی Metadata Firmware روی فایل محلی
                          OpenWrt                 

  OpenWrt Buildroot       ساخت Firmware           فقط محیط Build

  QEMU                    تست بخشی از Userspace   5G/Wi-Fi واقعی را
                                                  شبیه‌سازی نمی‌کند

  Linux Network           شبیه‌سازی Multi-WAN      مناسب Core
  Namespaces                                      

  `tc netem`              شبیه‌سازی Loss/Latency   آزمایشگاهی

  iproute2                Route/Rule/Link         ابتدا در VM

  nftables/iptables       Firewall                ابتدا در VM

  tcpdump/Wireshark       تحلیل ترافیک            داده‌ها را Redact کنید

  strace/ltrace           مشاهده رفتار Process    Shell مجاز لازم است

  gdb/perf                Debug/Performance       Kernel support لازم است

  bpftrace                Trace پیشرفته           ممکن است Kernel
                                                  پشتیبانی نکند

  `mtkclient`             تعامل با بعضی           سازگاری D5H اثبات نشده؛
                          BootROM/DAهای MediaTek  Write ممنوع
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 14. ساختار پیشنهادی Repository برای D5H

``` text
homenet-os/
├── AGENTS.md
├── README.md
├── LICENSE
├── SECURITY.md
├── docs/
│   ├── d5h/
│   │   ├── device-identity.md
│   │   ├── hardware-matrix.md
│   │   ├── firmware-inventory.md
│   │   ├── api-inventory.md
│   │   ├── modem-stack.md
│   │   ├── wifi-stack.md
│   │   ├── ethernet-map.md
│   │   ├── thermal-report.md
│   │   ├── partition-map-redacted.md
│   │   └── recovery-plan.md
│   ├── research/
│   │   ├── greenpacket-jailbreak-audit.md
│   │   ├── t750-reference-projects.md
│   │   └── firmware-compatibility.md
│   ├── architecture/
│   ├── security/
│   └── testing/
├── targets/
│   └── greenpacket/
│       └── d5h-ea62/
│           ├── target.mk
│           ├── board/
│           ├── dts/
│           ├── packages/
│           ├── modem/
│           ├── wifi/
│           ├── ethernet/
│           ├── thermal/
│           └── recovery/
├── core/
│   ├── wan-manager/
│   ├── routing-engine/
│   ├── vpn-manager/
│   ├── firewall-manager/
│   ├── dns-manager/
│   ├── device-manager/
│   ├── qos-manager/
│   └── monitoring/
├── ui/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── network-namespaces/
│   └── mocks/
├── build/
└── artifacts/
```

هیچ Backup، IMEI، Serial، Secret، Calibration Dump یا Firmware اختصاصی
در Git عمومی قرار نگیرد. فایل‌های حساس باید خارج از Repository و
رمزگذاری‌شده نگهداری شوند.

------------------------------------------------------------------------

# 15. دستورهای اولیه Codex

## Phase D5H-0 --- No-Write Investigation

Codex باید فقط تحقیق و بررسی محلی انجام دهد.

### Task 1 --- Repository Audit

-   سند Master HomeNet OS را بخوان.
-   Repository فعلی را بررسی کن.
-   فایل‌های موجود را فهرست کن.
-   تغییرات قبلی را حفظ کن.

### Task 2 --- Public Source Audit

این پروژه‌ها را بررسی کن: -
https://github.com/Troll338cz/GreenPacket-Jailbreak -
https://github.com/Mr-JoE1/openwrt-mt6890 -
https://github.com/dpusta/telstra-5g-modem-2 -
https://github.com/safuapy/zlt-x28-unbrick -
https://github.com/AidenShaw2020/openwrt-greenpacket-h5

برای هر Repository: - License - Exact target device - SoC - Kernel -
Modem - Wi-Fi - Ethernet - Flash layout - Recovery - Build process -
Tested features - Known limitations - Latest commit/release را ثبت کن.

### Task 3 --- Compatibility Matrix

جدول تهیه کن که نشان دهد: - چه چیزی از T750 مشترک است؟ - چه چیزی فقط روی
D-Link است؟ - چه چیزی فقط روی Telstra است؟ - چه چیزی فقط روی X28 است؟ -
چه چیزی درباره D5H هنوز Unknown است؟

### Task 4 --- D5H UI/API Inventory

تا زمانی که مالک اطلاعات UI را نداده، هیچ درخواست به مودم ارسال نکن. بعد
از دریافت Screenshot یا HAR پاک‌سازی‌شده، فقط APIهای Read-only را مستند
کن.

### Task 5 --- HomeNet Core

بخش‌های مستقل از سخت‌افزار را روی PC/VM توسعه بده: - WAN state model -
Policy schema - Health checks - Failover state machine - Xray
subscription parser - Device inventory - Firewall policy compiler -
Automated tests

### Task 6 --- Safety

-   هیچ دستور Flash/Erase/Write اجرا نشود.
-   هیچ Exploit یا Command Injection اجرا نشود.
-   هیچ API تغییردهنده فراخوانی نشود.
-   هیچ TR-069 یا Firewall زنده تغییر نکند.
-   هیچ Firmware Downgrade انجام نشود.
-   هیچ فایل حساس در Git ذخیره نشود.

## متن پیشنهادی برای ابتدای AGENTS.md

``` text
D5H SAFETY POLICY

The physical GreenPacket D5H-EA62 must remain unchanged during Phase 0.

The owner has confirmed Superadmin Web UI access only. Root, SSH, bootloader,
raw flash, partition layout, backup and independent recovery are NOT confirmed.

Never flash, erase, write partitions, change boot slots, alter bootloaders,
run jailbreak payloads, execute command injection, disable TR-069, modify
firewall rules or change live modem settings without explicit authorization.

Treat all hardware facts from other T750 devices as reference-only.
Do not reuse D-Link, Telstra, X28 or H5-200Q1 firmware images, device trees,
partition maps, calibration data, bootloaders or download agents on D5H.

Do not store IMEI, IMSI, ICCID, serials, MAC addresses, credentials, cookies,
tokens, private keys or calibration dumps in Git.

All unknown facts must remain marked UNKNOWN until verified on the exact
D5H hardware revision.
```

------------------------------------------------------------------------

# 16. برنامه اجرایی پیشنهادی

## هفته اول --- شناخت دقیق D5H

  -----------------------------------------------------------------------
  روز                     فعالیت                  خروجی
  ----------------------- ----------------------- -----------------------
  1                       شناسایی SKU، Hardware   Device Identity Report
                          Revision و Firmware     

  2                       ثبت منوهای Superadmin   UI Feature Map

  3                       ثبت وضعیت شبکه، باند،   Cellular Capability
                          CA و SIM                Report

  4                       ثبت WAN/LAN/Wi-Fi و     Network Interface Map
                          پورت‌ها                  

  5                       بررسی دما و رفتار زیر   Thermal Baseline
                          بار سبک/عادی            

  6                       بررسی APIهای Read-only  API Inventory

  7                       جمع‌بندی Unknownها و     D5H Phase-0 Report
                          Risk Register           
  -----------------------------------------------------------------------

## هفته دوم --- تحلیل Firmware و معماری

  -----------------------------------------------------------------------
  روز                     فعالیت                  خروجی
  ----------------------- ----------------------- -----------------------
  8                       تحلیل منابع عمومی       Vendor Firmware
                          GreenPacket             Research

  9                       تحلیل Jailbreak Project Jailbreak Compatibility
                                                  Report

  10                      تحلیل T750 OpenWrt      T750 Porting Report
                          Reference               

  11                      استخراج Read-only       Kernel/Storage Report
                          اطلاعات سیستم در صورت   
                          دسترسی مجاز             

  12                      طراحی D5H Backend       Adapter Architecture

  13                      تست HomeNet Core در VM  Automated Test Report

  14                      تصمیم معماری            ADR و Go/No-Go
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 17. معیارهای پذیرش قبل از شروع Port واقعی

-   [ ] مدل دقیق D5H تأیید شده باشد.
-   [ ] Hardware Revision تأیید شده باشد.
-   [ ] Firmware Version و Build ID ثبت شده باشد.
-   [ ] SoC و Modem Stack از خود دستگاه تأیید شده باشند.
-   [ ] Kernel Version و ABI مشخص شده باشد.
-   [ ] Wi-Fi Chip/Driver مشخص شده باشد.
-   [ ] Ethernet Port Map مشخص شده باشد.
-   [ ] RAM و Storage واقعی مشخص شده باشند.
-   [ ] Partition Map از خود دستگاه به دست آمده باشد.
-   [ ] Backup قابل اعتبارسنجی وجود داشته باشد.
-   [ ] Recovery مستقل و قابل اجرا اثبات شده باشد.
-   [ ] Thermal Baseline ثبت شده باشد.
-   [ ] APIهای Read-only مستند شده باشند.
-   [ ] هیچ وابستگی به Firmware مدل دیگر وجود نداشته باشد.
-   [ ] Codex گزارش ریسک و Rollback را تکمیل کرده باشد.

اگر هرکدام از موارد Recovery، Backup یا Partition Map نامشخص باشد، نصب
Firmware انجام نشود.

------------------------------------------------------------------------

# 18. ریسک‌ها و Unknownهای اصلی

  -----------------------------------------------------------------------
  موضوع                   ریسک                    اقدام
  ----------------------- ----------------------- -----------------------
  نصب Firmware 912/112 از بسیار بالا              ممنوع تا اثبات تطبیق
  پروژه Jailbreak                                 

  نصب `d5h_130` روی EA62  بسیار بالا              سند فقط EA20 را هدف
                                                  می‌گیرد

  اجرای                   بالا                    D5H تست نشده؛ فعلاً فقط
  GreenPacket-Jailbreak                           Audit

  فرض A/B بودن D5H        بحرانی                  از خود دستگاه استخراج
                                                  شود

  فرض Kernel 4.19.205     بالا                    از خود دستگاه تأیید شود

  فرض 1GB RAM/NAND PMT    بالا                    داده D-Link/X28 را کپی
                                                  نکنید

  فرض MT7915              متوسط/بالا              از PCI/Driver inventory
                                                  تأیید شود

  فرض RG500L-EU           متوسط                   شواهد رگولاتوری وجود
                                                  دارد؛ Revision مالک
                                                  لازم است

  خاموش کردن TR-069       بالا                    اثرات provisioning
                                                  بررسی شود

  تغییر Band/Cell Lock    متوسط                   فقط بعد از ثبت وضعیت
                                                  فعلی

  تغییر Wi-Fi Calibration بحرانی                  دست‌کاری نشود

  حذف Thermal Daemon      بحرانی                  ممنوع

  تعویض Kernel            بحرانی                  نیازمند Port اختصاصی

  استفاده از Backup       بحرانی                  ممنوع
  دستگاه دیگر                                     
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 19. منابع اصلی و میزان اعتبار

## منابع رسمی سازنده/تراشه

1.  Green Packet --- D5H 5G CPE\
    https://www.greenpacket.com/smart-devices/5g\
    **اعتبار:** رسمی؛ مشخصات خانواده D5H، نه Firmware دقیق Etisalat.

2.  Green Packet --- GP Classic / D5H\
    https://www.greenpacket.com/smart-devices/gp-classic\
    **اعتبار:** رسمی؛ 2NR CA، 9dBi، Ethernet و Wi-Fi 6.

3.  Green Packet --- 2NR Carrier Aggregation Announcement\
    https://www.greenpacket.com/our-news/green-packets-5g-cpe-devices-now-supports-2nr-carrier-aggregation-extending-sub6-ghz-spectrum-coverage\
    **اعتبار:** رسمی؛ تأیید قابلیت 2NR CA در D5H و محصولات T750.

4.  MediaTek T750\
    https://www.mediatek.com/products/5g-broadband/mediatek-t750\
    **اعتبار:** رسمی؛ مشخصات SoC و قابلیت‌های پلتفرم.

5.  Green Packet D5H regulatory listing (Quectel RG500L-EU)\
    https://device.report/m/9cfb21fd50cc333cb8a60400ccb1645d6d224d038da1e8cc00b4c133891633f5.pdf\
    **اعتبار:** سند رگولاتوری؛ سرنخ RF module، نه اثبات Revision مالک.

## Jailbreak و Firmware

6.  GreenPacket-Jailbreak Repository\
    https://github.com/Troll338cz/GreenPacket-Jailbreak\
    **اعتبار:** سورس عمومی؛ D5H صرفاً نظری، نه تست‌شده.

7.  GreenPacket-Jailbreak Activity\
    https://github.com/Troll338cz/GreenPacket-Jailbreak/activity\
    **اعتبار:** تاریخچه تغییرات؛ نسخه‌های اخیر 912.001.604.150 و کار روی
    Backup Decryption.

8.  D5H-EA20 SWUpgrade Unlock Guide\
    https://it.scribd.com/document/824730025/Greenpacket-D5H-EA20-SWUpgrade-Unlock-Guide\
    **اعتبار:** سند کاربرآپلودشده؛ هدف EA20، نه EA62؛ منبع فایل و امضا
    نامشخص.

9.  OpenWrt for GreenPacket H5-200Q1\
    https://github.com/AidenShaw2020/openwrt-greenpacket-h5\
    **اعتبار:** پروژه متن‌باز؛ هدف Qualcomm SDX65، غیرقابل انتقال به D5H.

## مراجع T750

10. OpenWrt MT6890 for D-Link DWR-2000M A3\
    https://github.com/Mr-JoE1/openwrt-mt6890\
    **اعتبار:** پروژه عملی T750؛ سخت‌افزار D-Link، نه D5H.

11. D-Link MT6890 Engineering Notes\
    https://github.com/Mr-JoE1/openwrt-mt6890/blob/main/docs/README-engineering.md\
    **اعتبار:** مستند مهندسی بر اساس Firmware و Device Tree همان D-Link.

12. Telstra 5G Modem 2 Linux 6.12 Port\
    https://blog.euhe.eu/posts/telstra-5g-modem-2-linux-6-12/\
    **اعتبار:** گزارش فنی مفصل از یک Board دیگر مبتنی بر T750.

13. Telstra T750 Repository\
    https://github.com/dpusta/telstra-5g-modem-2\
    **اعتبار:** سورس و ابزارهای Port برای Arcadyan AW1000 Ultra؛ نه D5H.

14. ZLT X28 Unbrick\
    https://github.com/safuapy/zlt-x28-unbrick\
    **اعتبار:** پروژه Recovery برای X28؛ فقط مرجع معماری و ابزار.

15. ZLT X28 Recovery Guide\
    https://github.com/safuapy/zlt-x28-unbrick/blob/main/RECOVERY_GUIDE.md\
    **اعتبار:** مشخصات X28 و PMT/DA؛ قابل انتقال مستقیم به D5H نیست.

## منابع بازار/فروشگاه و محتوای عمومی

16. Routers.pk D5H-EA62 Specs\
    https://routers.pk/index.php/product/greenpacket-d5h-ea62-4g-5g-sim-router/\
    **اعتبار:** مشخصات ثانویه فروشگاهی؛ فهرست قابلیت‌های نرم‌افزاری مفید،
    اما نیازمند تطبیق.

17. Hedyar --- Etisalat/Omantel D5H-EA62 Listing\
    https://hedyar.com/product/omantel-5g-td-lte-modem-etisalat-model-d5h-ea62/\
    **اعتبار:** فروشگاهی؛ نام‌گذاری ترکیبی و نه سند اپراتور.

18. ActiveNetCo --- D5H-EA62 Video\
    https://www.youtube.com/watch?v=vh2h6rG18D4\
    **اعتبار:** ویدیوی فروشگاهی/آموزشی؛ ادعاهای قابلیت باید با خود
    دستگاه تأیید شوند.

19. Shahrsakhtafzar D5H-EA62 Overview\
    https://www.shahrsakhtafzar.com/fa/buyer-guide/52259-best-tdlte-4g-5g-modems-with-price\
    **اعتبار:** منبع ثانویه فارسی؛ برای SKU و تفاوت نسخه‌ها مفید، اما
    برخی مشخصات پورت در بازار متناقض است.

20. GreenPacket D5H Discussion\
    https://zyzoom.net/threads/397583/\
    **اعتبار:** تجربه فروم؛ ادعای عدم دسترسی به Firmware از وب‌سایت و
    توصیه تماس با پشتیبانی، غیررسمی.

------------------------------------------------------------------------

# 20. جمع‌بندی نهایی برای Codex

D5H-EA62 یک پلتفرم ارزشمند برای HomeNet OS است؛ مهم‌ترین دارایی آن
MediaTek T750/MT6890، مودم 5G، Wi-Fi 6، قابلیت 2NR CA و امکانات گسترده
CPE است.

وضعیت فعلی دانش ما: - **D5H-EA62 Etisalat:** سخت‌افزار دقیق Revision مالک
هنوز از روی دستگاه استخراج نشده است. - **Superadmin:** دسترسی پنل وب
اعلام شده؛ Root و Bootloader نامشخص. - **GreenPacket-Jailbreak:** پروژه
واقعی است، اما D5H تست‌شده نیست. - **d5h_130:** راهنمای قدیمی EA20 برای
Network Unlock؛ Firmware عمومی EA62 محسوب نمی‌شود. - **Firmware قابل
فلش:** در این تحقیق هیچ Image عمومی قابل اعتماد و تأییدشده برای D5H-EA62
Etisalat پیدا نشد. - **T750 OpenWrt:** دو مسیر مهندسی مهم در D-Link و
Telstra وجود دارد؛ هر دو فقط Reference هستند. - **X28:** مرجع نزدیک از
نظر T750/Quectel/NAND است، اما Partition/DA آن برای D5H قابل استفاده فرض
نمی‌شود. - **Thermal:** مشکل داغ‌شدن D5H باید مستقل بررسی شود. - **HomeNet
OS:** ابتدا Read-only inventory و توسعه Core در VM؛ سپس D5H Backend؛ سپس
Build آزمایشی؛ و تنها بعد از Recovery اثبات‌شده، Hardware Pilot.

## دستور نهایی

Codex باید این سند را به‌عنوان مرجع اختصاصی D5H در کنار Master Handoff
پروژه بخواند. در صورت تناقض، داده استخراج‌شده از همان دستگاه و همان
Revision بر اطلاعات فروشگاهی یا پروژه‌های مدل‌های دیگر اولویت دارد.

در Phase فعلی: - هیچ Firmware نصب نشود. - هیچ Jailbreak اجرا نشود. - هیچ
API تغییردهنده فراخوانی نشود. - هیچ پارتیشنی نوشته یا پاک نشود. - هیچ
TR-069/Firewall/Radio setting تغییر نکند. - هیچ فایل حساس در Git ذخیره
نشود.

**اولویت مطلق: شناسایی دقیق دستگاه، حفظ امکان بازیابی و ساخت یک D5H
Target مستقل و قابل اثبات برای HomeNet OS.**
