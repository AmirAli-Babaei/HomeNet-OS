# D5H-EA62 — گزارش بررسی فقط‌خواندنی پنل وب (2026-12-25)

تاریخ: `2026-12-25` (حدود `22:40+03:30`) | مبنا: `main` (`6d34ec8`) | مرتبط با: **Issue #5 (HNET-05)**
مجوز: استثنای `D5H_WEBUI_READ_ONLY` (طرح `WIFI-01`) روی پنل احراز هویت‌شدهٔ مالک، **بدون استفاده از رمز چت، بدون تغییر تنظیمات، بدون API مستقیم و بدون باز کردن صفحات خصوصی یا مخفی**.

> **تضمین حریم خصوصی و ایمنی:** هیچ گذرواژه، کوکی، توکن، آدرس IP، MAC، IMEI، IMSI، MSISDN، SerialNumber، Cell ID، موقعیت، SSID یا کلید Wi-Fi ثبت نشده است. هیچ دکمه‌ای از جنس Apply/Save/Reset/Reboot/Update/Backup/Download/Ping/Iperf فشرده نشد و هیچ اسکریپت جاوااسکریپتی برای آشکارسازی منوهای مخفی یا دور زدن نقش اجرا نشد.

---

## ۱. مشاهدات تأییدشده در پنل زنده (`CONFIRMED`)

| بخش | مشاهدهٔ غیرحساس |
|---|---|
| **هویت و نسخه** | `Product Model`: `D5H-EA62` · `Hardware Version`: `D5H-EA62` · `Software Version`: `130.4249.401.051` · U-Boot/Modem/Baseband/Build date: نمایش داده نمی‌شود |
| **Uptime / منابع / دما** | `Running Time`: `1:30 hour` · CPU / RAM / Temperature / وضعیت حرارتی: **نمایش داده نمی‌شود** |
| **شبکهٔ سلولی (Home)** | متصل هم‌زمان **5G + 4G** (NSA) · خوانش اول: 5G `SINR 17 dB`, `RSRP -102 dBm` و 4G `SINR 10 dB`, `RSRP -75 dBm` · خوانش بازگشت: 5G `SINR 19 dB`, `RSRP -102 dBm` و 4G `SINR 7 dB`, `RSRP -76 dBm` · `RSRQ`/`RSSI`/عرض باند/برچسب CA روی Home نمایش داده نمی‌شود |
| **انتخاب شبکه و باند** | `Network Selection Mode`: `Auto(NSA/SA)` · `Cell Selection`: `Auto Select` · `Lock Band` (جدول Technology Mode Setting): **5G `N78`** و **4G `B3`, `B7`** |
| **Multi-APN** | ۴ پروفایل با Class IDهای `0, 1, 7, 8` · VLAN IDهای `0, 0, 1, 1` · نوع IP: `IPv4v6` (Class `0`) و `IP` (Classes `1, 7, 8`) · LAN Access Mode: `nat` (Classes `0, 7, 8`) و `tr069` (Class `1`) · **Class `8` فعال (`Enable/Active`)**، بقیه غیرفعال |
| **مسیریابی (Route Information)** | جدول مسیر IPv4 هسته شامل رابط‌های **`ccmni1`** و **`br-lan`** (نشانی‌ها حذف شده‌اند) |
| **DHCP و Static Route** | `DHCP Server`: فعال (`Enabled`) · Lease Time: `86400 s` (بازه `3600~86400s`) · `Static Route Settings`: `No data available` · صفحهٔ مجزای LAN IPv6 / وضعیت فیزیکی پورت اترنت / کلید Bridge mode دیده نشد |
| **Wi-Fi (بدون SSID/کلید)** | **5 GHz:** Enabled، `802.11a/n/ac/ax`، کانال `48`، `HT80`، توان `20 dBm`، نرخ `2.401 Gb/s`، `WPA2-PSK (AES)` · **2.4 GHz:** Enabled، `802.11b/g/n/ax`، کانال `11`، `HT20`، توان `20 dBm`، نرخ `573 Mb/s`، `WPA2-PSK (AES)` · `5G Prefer`: Disabled · **`WPS`: Enabled** |
| **Firewall و شبکه‌های جانبی** | `SPI Firewall`: Enabled · `Block Anonymous Internet Requests`: تیک‌نخورده · `Filter IDENT (Port 113)`: تیک‌نخورده · `ALG` (IPSec/L2TP/PPTP/FTP/H323/SIP): همگی تیک‌نخورده · `Port Forwarding`: سقف `16` (خالی) · `DMZ`: Disabled (گزینه‌های `Exclude Web Server Port`، `Exclude Telnet/SSH Port`، `Exclude Ping Service` وجود دارند) · `UPnP`: Enabled (بازه `60 s`) · `URL Filtering`: Disabled (خالی) |
| **System & Voice** | `DDNS`: Disabled · `TR069`: Periodic Inform Disabled (بازه `7200 SEC`) · `NTP`: Enabled، Time Zone `+0330`، Summer Time Disabled · `Voice / SIP Server`: `UNREGISTERING` (پورت `5060`، سرور دوم غیرفعال، Dial Plan خالی) |

*(برچسب مجزای وضعیت SIM — Ready/Absent/Locked — در صفحات عادی مشاهده‌شده نمایش داده نشد.)*

---

## ۲. درخت کامل منوهای قابل‌مشاهده در این نقش

- **منوی اصلی (`+`):** `Home`, `Mobile Network`, `Wi-Fi Basic Setting`, `Devices`, `SMS`, `Advanced`
- **سربرگ بالا-راست:** `Language`, منوی `...` (`Update`, `Reset`, `Logout`)
- **`Mobile Network`:** `Internet Connection`, `Mobile Network Searching`
- **`Advanced`:**
  - `Device Information`
  - `Network`: `APN Management`, `DHCP Settings`, `Cell Selection`, `Lock Band`, `Network Selection`, `Route Information`, `Cell Scanning Information`
  - `Wi-Fi`: `WLAN Status`, `WLAN Settings`, `WPS`, `MAC FILTER`
  - `Firewall`: `Firewall Settings`, `ALG`, `Port Forwarding`, `DMZ settings`, `UPnP`, `URL Filtering`
  - `System`: `Maintenance`, `DDNS`, `General`, `Ping`, `Update`, `TR069`, `Iperf`
  - `Voice Settings`: `SIP Server`, `Digital Map`

---

## ۳. صفحه‌های عمداً ردشده (حریم خصوصی / ایمنی)

- `Devices` و `Connect devices(3)` — جلوگیری از باز کردن فهرست کلاینت‌های متصل
- `SMS` — جلوگیری از مشاهدهٔ پیامک‌ها
- `Advanced -> Wi-Fi -> MAC FILTER` — جلوگیری از مشاهدهٔ فهرست MACها
- `Mobile Network -> Mobile Network Searching` و `Advanced -> Network -> Cell Scanning Information` — جلوگیری از اسکن فعال RF یا افشای شناسهٔ سلول‌ها
- `Advanced -> System -> Maintenance`, `Ping`, `Update`, `Iperf` و منوی `...` (`Update`/`Reset`/`Logout`) — جلوگیری از تست تشخیصی، آپدیت، بکاپ/لاگ، ریبوت یا ریست
- بخش `Change Password` در `Advanced -> System -> General` — بدون تعامل؛ فقط `Time Settings` خوانده شد

---

## ۴. تطبیق با قابلیت‌های موجود در کد ایستا (بدون بازکردن/اجرای کد مخفی)

بر اساس استخراج ایستای قبلی (`2026-12-21`) در [D5H_WEBUI_API_MAP.md](device-readonly-20261221T102108Z/D5H_WEBUI_API_MAP.md) (۱۰۷ مسیر یکتا)، **موارد زیر در JS رابط وجود دارند اما در منوی فعلی این نشست دیده نشدند** (احتمالاً تابع پاسخ `/web/v1/startup/webui/visibilityinfo` یا پروفایل اپراتور هستند — وضعیت پشتیبانی سمت سرور همچنان **`UNKNOWN`** است):

- **VPN:** `/web/v1/setting/vpn/{gresetting,l2tpsetting,pptpsetting,vpnsetting}`
- **IP / Port Filter:** `/web/v1/setting/firewall/{ipfilterconfig,ipfilterforward,portfilterconfig,portfilterforward}`
- **مهندسی رادیو:** `/web/v1/engineermode/radio/radioparainfo`
- **SIM / PIN / PLMN:** `/web/v1/setting/network/pinmanagement/*`, `/web/v1/setting/network/plmn*`
- **باتری / مدیریت دستگاه / آپدیت از راه دور:** `/web/v1/setting/system/battery/config`, `/web/v1/setting/system/devicemanagement/config`, `/web/v1/update/{ftp,http,ota}upgrade/*`
- **آمار / وضعیت WAN:** `/web/v1/status/statistics`, `/web/v1/setting/network/wansetting`

> وجود رشته در JavaScript ایستا **به هیچ وجه** اثبات فعال‌بودن، امن‌بودن یا پشتیبانی سمت سرور نیست. طبق `AGENTS.md` و `WIFI-01`، بازکردن مسیرهای مخفی یا تزریق جاوااسکریپت برای نمایش آن‌ها انجام نشد.

---

## ۵. نکات امنیتی و طراحی برای HomeNet OS

1. **تأیید رابط‌های شبکه روی D5H-EA62 واقعی:** دیدن **`ccmni1`** و **`br-lan`** در `Route Information` با فرض `COMMON` در `product/gateway/core/hn_openwrt.py` هم‌خوان است (هرچند پیکربندی کرنل و `installable: False` همچنان دست‌نخورده و `UNKNOWN` می‌مانند).
2. **تأیید قابلیت Wi-Fi 6 دو بانده (2×2):** `2.4 GHz` تا `573 Mb/s` (`HT20`, `ax`) و `5 GHz` تا `2.401 Gb/s` (`HT80`, `ax`) با خانوادهٔ `MT7915` هم‌خوان است (`STRONGLY_SUPPORTED` برای تراشه، `CONFIRMED` برای مقادیر نمایشی پنل).
3. **عدم وجود نمایشگر دما/CPU/RAM در پنل عادی:** شکاف `GATE-08` (پایش حرارتی) را تأیید می‌کند.
4. **موارد تنظیماتی قابل توجه (توصیه برای بررسی مالک؛ هیچ تغییری اعمال نشد):**
   - `WPS` فعال است (`Enabled`).
   - `Block Anonymous Internet Requests` تیک نخورده است.
   - `UPnP` فعال است (`Enabled`).
   - در فرم `DMZ` گزینهٔ `Exclude Telnet/SSH Port` وجود دارد (صرفاً برچسب UI؛ نشانهٔ فعال بودن سرویس نیست).
   - رمز مدیریت مودم که در گفتگو ارسال شده بود باید توسط مالک تغییر داده شود.
