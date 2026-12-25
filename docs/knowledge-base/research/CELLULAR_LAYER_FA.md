# لایه مدیریت مودم سلولار HomeNet OS — ترکیب، انتخاب‌ها و برنامه پیاده‌سازی

> **دامنه:** GreenPacket D5H-EA62 و ZLT X28 (کلاس MediaTek T750 / MT6890) + مودم‌های خارجی USB/M.2 برای استقلال سخت‌افزاری
> **نوع سند:** پژوهش و تصمیم معماری؛ هیچ تست سخت‌افزاری و هیچ نوشتنی روی GitHub در این پژوهش انجام نشده است.
> **تاریخ:** 2026-12-25

## ۰) خلاصه تصمیم (TL;DR)

1. **هسته HomeNet نباید ModemManager باشد.** برای D5H/X28 مودم داخل SoC است (T750 مودم 5G یکپارچه دارد)، نه یک ماژول USB با QMI/MBIM؛ پس مسیر اصلی، **بک‌اند بومی T750** است: کانال AT فروشنده (سریال/`atcid`/MIPC — هرکدام که روی دستگاه واقعی ثابت شد) + اینترفیس داده بومی (`ccmni*` یا معادل آن) + یک دیمن سبک خودمان (`hn-celld`) با API یکدست روی ubus.
2. **ModemManager گزینه اختیاری (پروفایل «USB/عمومی») است**، نه پیش‌فرض: API یکدست AT/QMI/MBIM، سیگنال، SMS، USSD و پروفایل APN می‌دهد، اما dbus+glib+libqmi+libmbim می‌کشد، پورت AT را انحصاری می‌گیرد و با ابزارهای sms-tool/modemband/3ginfo-lite ناسازگار است (خودشان صریحاً می‌گویند با ModemManager کار نمی‌کنند).
3. **برای مودم USB خارجی، مسیر سبک پیش‌فرض `uqmi`/`umbim` + `luci-proto-qmi`/`luci-proto-mbim`** است؛ ModemManager فقط وقتی کاربر/سخت‌افزار به مدیریت پیچیده (چند APN هم‌زمان، بازیابی خودکار، eSIM/UIM) نیاز دارد.
4. **SMS/USSD/AT خام با `sms_tool`** (Apache-2.0، خروجی JSON، UCS2/فارسی، پیام چندبخشی) انجام شود، زیر قفل انحصاری پورتِ `hn-celld`؛ `atinout` فقط ابزار عیب‌یابی/نجات است، نه مسیر محصول.
5. **قفل باند/سلول ذاتاً vendor-specific است** و استاندارد ندارد: Quectel با `QCFG/QNWPREFCFG/QNWLOCK`، Fibocom/T750 با `GTACT/GTCELLLOCK` و در لایه MediaTek با ماسک `EPBSEH` و خواندن سلول با `ECELL/ECSQ`. پس در HomeNet باید «قابلیت» (capability) باشد، نه دکمه‌ای که روی همه دستگاه‌ها وعده داده شود؛ با rollback خودکار و watchdog.
6. **eSIM فاز ۲ و افزونه جدا** است: `lpac` (AGPL-3.0) + `libeuicc` (LGPL-2.1) برای SGP.22؛ تا وقتی کانال APDU روی D5H/X28 ثابت نشده و وجود eUICC تأیید نشده، وارد ایمیج اصلی نشود.
7. **بودجه:** هسته سلولار خودمان + sms_tool + uqmi/umbim باید زیر **۱ MB فلش فشرده و ۸ MB RAM** بماند؛ پروفایل ModemManager جدا و حدود **۳–۸ MB فلش / ۱۵–۴۰ MB RAM** برآورد می‌شود (برآورد، نیازمند اندازه‌گیری در buildroot).

---

## ۱) روش و برچسب اطمینان

هر ادعای مهم یکی از این برچسب‌ها را دارد:

- **[تأییدشده]** — در منبع اولیه/مستندات رسمی یا کد/پکیج دیده شد.
- **[ادعا]** — فروشنده، فروم، وبلاگ یا پروژه جامعه؛ ممکن است درست باشد ولی برای D5H/X28 ما ثابت نشده.
- **[استنتاج]** — نتیجه مهندسی ما از ترکیب منابع.
- **[نیازمند تست]** — فقط روی سخت‌افزار واقعی (با SIM و آنتن) قابل اثبات است؛ در این پژوهش تست نشده.

قاعده: هیچ قابلیتی (قفل سلول، eSIM، USSD، باندها) برای D5H/X28 «موجود» اعلام نمی‌شود مگر بعد از تست روی دستگاه؛ UI باید بر اساس probe واقعی، قابلیت را نشان/پنهان کند.

---

## ۲) واقعیت سخت‌افزاری: T750 یعنی چه؟

- **[تأییدشده]** MediaTek T750 شامل MT6890 با مودم یکپارچه 5G NR FR1، CPU چهار‌هسته‌ای Cortex-A55 تا 2GHz، پشتیبانی SA/NSA، 5G-CA دوحامله (200MHz)، LTE CA تا 5CC، و «قابلیت dual SIM (DSDS) بسته به نیاز مشتری» است؛ سقف نظری 4.7Gbps دانلود / 2.3Gbps آپلود اعلام شده. منبع: https://www.mediatek.com/products/5g-broadband/mediatek-t750
- **[ادعا]** فروشندگان D5H-EA62 را T750 + LTE Cat19 + سقف 4.6Gbps/1.6Gbps معرفی می‌کنند؛ این‌ها مشخصات تبلیغاتی‌اند، نه سند رسمی GreenPacket. نمونه: https://5gstore.pk/product/greenpacket-d5h-ea62-4g-5g-indoor-sim-router/ و https://techcore.pk/products/greenpacket-d5h-ea62-5g-router-rugged-outdoor-wi-fi-6
- **[ادعا]** برای ZLT X28 هم T750، قفل باند/سلول، SMS/USSD و در بعضی آگهی‌ها SIM/eSIM ذکر شده؛ هیچ‌کدام سند رسمی سازنده نیست. نمونه: https://medium.com/@pegah.shop290/the-zlt-x28-modem-your-ultimate-guide-to-high-speed-connectivity-7d2343509ce8
- **[تأییدشده برای دستگاه هم‌خانواده، نه D5H/X28]** روی Telstra AW1000 Ultra (T750/MT6890 + Fibocom FG360) با OpenWrt، اینترفیس داده `ccmni1` از نوع raw-IP دیده شده، ماسک باند با `AT+EPBSEH?` خوانده/نوشته شده و سلول سرویس‌دهنده/همسایه با `AT+ECELL`/`AT+ECSQ` گرفته شده است: https://blog.euhe.eu/posts/debugging-5g-gaming-stutter/
- **[ادعا]** پروژه AW1000 Manager برای همان خانواده، تغییر حالت شبکه با `AT+GTACT` و قفل باند/سلول (PCI/EARFCN/ARFCN) با `AT+GTCELLLOCK` و SMS/USSD از حافظه ME/SM را گزارش می‌کند: https://forum.openwrt.org/t/project-aw1000-manager-open-source-5g-telemetry-pwa-android-companion-for-telstra-aw1000-ultra-mediatek-t750-mt6890-fibocom-fg360/255646
- **[ادعا]** در یک CPE دیگرِ T750، دیمن AT فروشنده (`atcid` روی TCP 17171 فقط روی localhost) و `modem_webapi` گزارش شده است؛ یعنی کانال AT روی این کلاس دستگاه لزوماً `/dev/ttyUSB*` نیست: https://devplace.net/news/ca0f560b94ad-my-second-hand-5g-router-came-with-a-tailscale-backdoor-named-after-me
- **[تأییدشده]** Fibocom FG360 ماژول هوشمند مبتنی بر T750 است، مجموعه AT آن 3GPP TS 27.007/27.005 + دستورات اختصاصی Fibocom است و eSIM در آن «optional» ذکر شده: https://es.t-mobile.com/content/dam/digx/tfb/us/en/assets/iot/oemSpecSheet/Fibocom_FG360-NA-05_5G_Module/Fibocom-FG360-NA-05-Datasheet.pdf

**[استنتاج] نتیجه معماری:** فرض «مودم = USB + QMI/MBIM + ttyUSB» برای محصول اصلی غلط است. اول باید روی D5H/X28 این‌ها probe شود: نام اینترفیس داده، مسیر AT (tty؟ atcid؟ MIPC؟ سوکت؟)، دستورات پشتیبانی‌شده (`AT+CLAC`)، وجود eUICC، دو سیم‌کارته بودن واقعی، و رفتار NVRAM (ماندگاری قفل باند بعد از reboot). تا آن روز، همه‌چیز پشت abstraction می‌ماند.

---

## ۳) مقایسه سه مسیر مدیریت مودم

| معیار | A) بومی T750 + hn-celld (پیشنهاد اصلی) | B) سبک OpenWrt: uqmi/umbim + sms_tool | C) ModemManager + libqmi/libmbim |
|---|---|---|---|
| مناسب | D5H/X28 و CPEهای T750 | مودم USB/M.2 با QMI یا MBIM | مودم‌های متنوع USB/PCIe، چند APN، بازیابی پیچیده |
| کانال کنترل | AT فروشنده (GTACT/GTCELLLOCK/EPBSEH/ECELL) **[نیازمند تست]** | QMI/MBIM برای داده + AT برای SMS/قفل | AT/QMI/MBIM/QCDM یکدست روی D-Bus **[تأییدشده]** |
| داده | `ccmni*` raw-IP یا معادل بومی **[ادعا برای خانواده]** | `wwan0` + netifd proto qmi/mbim **[تأییدشده]** | netifd proto modemmanager |
| SMS/USSD | sms_tool یا AT مستقیم زیر قفل دیمن | sms_tool روی پورت AT | Messaging + 3gpp Ussd داخلی **[تأییدشده]** |
| قفل باند/سلول | بله، اگر firmware اجازه دهد **[نیازمند تست]** | فقط با AT فروشنده؛ uqmi/umbim قفل سلول ندارند | انتخاب باند محدود؛ قفل سلول استاندارد ندارد **[استنتاج]** |
| وزن | کمترین؛ فقط کد خودمان | کم؛ ابزارهای کوچک C | سنگین؛ dbus/glib/libqmi/libmbim/ppp |
| ریسک | وابستگی به firmware فروشنده و مستندات ناقص | مدیریت دستی خطا/PIN/roaming ضعیف‌تر | تعارض پورت با sms-tool/modemband؛ پیچیدگی D-Bus روی OpenWrt |
| لایسنس | کد خودمان | عمدتاً GPL/Apache (جدول §۹) | GPL-2.0+ / LGPL-2.1+ |

منابع این جدول: ModemManager API یکدست روی AT/QMI/MBIM و لایسنس GPLv2+/LGPLv2+ — https://chromium.googlesource.com/chromiumos/third_party/modemmanager-next.git/+/1b6a02a18d2848bcef951950c25496f721a7e88f ؛ وابستگی‌های OpenWrt آن (`glib2, dbus, ppp, libmbim, libqmi`) — https://github.com/openwrt/packages/issues/16370 ؛ ناسازگاری modemband/sms-tool-js/3ginfo-lite با ModemManager — https://github.com/4IceG/luci-app-modemband/blob/main/README.md

**[استنتاج] تصمیم:** A مسیر محصول، B مسیر مودم خارجی پیش‌فرض، C افزونه اختیاری با ایمیج/پروفایل جدا. هر سه پشت یک API داخلی یکسان قرار می‌گیرند تا داشبورد و منطق multi-WAN از بک‌اند خبر نداشته باشند.

---

## ۴) ترکیب پیشنهادی (Composition)

```text
داشبورد HomeNet (FA/EN)
        │  ubus / JSON
┌───────▼────────────────────────────────────────────┐
│ hn-celld  (دیمن خودمان، مالک انحصاری کانال کنترل)   │
│  - probe و capability registry                     │
│  - صف دستور AT + timeout + parse + allowlist       │
│  - نرمال‌سازی سیگنال/سلول/CA، تاریخچه کوتاه        │
│  - پروفایل APN، PIN، roaming، حالت شبکه            │
│  - SMS/USSD (از sms_tool یا AT مستقیم)             │
│  - قفل باند/سلول با تراکنش + rollback + watchdog   │
│  - رویداد برای failover/load-balance هسته گیت‌وی   │
└───┬──────────────┬──────────────────┬──────────────┘
    │              │                  │
 T750 native    QMI/MBIM USB      ModemManager (اختیاری)
 AT فروشنده     uqmi/umbim        mmcli/D-Bus
 ccmni*         wwan0             wwan*
```

قواعد ترکیب:

1. **یک مالک برای هر پورت:** هیچ‌وقت sms_tool، atinout، LuCI و ModemManager هم‌زمان روی یک پورت AT کار نکنند. همه از hn-celld رد می‌شوند؛ atinout فقط با توقف موقت دیمن و در حالت عیب‌یابی.
2. **داده از کنترل جداست:** قطع/وصل داده با netifd (proto بومی/qmi/mbim/modemmanager)؛ hn-celld فقط وضعیت و رویداد می‌دهد و به هسته multi-WAN می‌گوید لینک «سالم/ضعیف/قطع» است. منطق failover نباید داخل لایه مودم تکرار شود.
3. **Capability-first:** هر بک‌اند اعلام می‌کند چه دارد: `band_lock`, `cell_lock`, `sms`, `ussd`, `esim`, `dual_sim`, `ca_info`, `neighbor_cells`, `nr_sa/nsa`. UI فقط همان‌ها را نشان می‌دهد.
4. **بدون دستور خام آزاد در محصول:** «ترمینال AT» فقط حالت پیشرفته با احراز هویت، allowlist، ثبت لاگ و هشدار؛ دستورهای مخرب/غیرقانونی (تغییر IMEI و مشابه) هرگز در allowlist نیستند.
5. **حریم خصوصی:** IMEI/IMSI/ICCID پیش‌فرض ماسک، نمایش کامل فقط با اقدام صریح و timeout کوتاه (الگوی AW1000 Manager **[ادعا]**)؛ در لاگ و گزارش خطا هرگز کامل نیایند.

---

## ۵) قفل باند و قفل سلول

### ۵.۱) واقعیت استاندارد

- **[تأییدشده/استنتاج]** در 3GPP AT استاندارد (TS 27.007/27.005) قفل باند/سلول وجود ندارد؛ این‌ها افزونه فروشنده‌اند. دستورات استاندارد مثل `COPS/CREG/CEREG/CSQ/CESQ/CGDCONT/CUSD/CMGF/CMGS` بین سازندگان مشترک‌اند و افزونه‌ها با پیشوند فروشنده می‌آیند: https://iot.cards/en/resources/tools/at-command-cheatsheet و https://onomondo.com/blog/at-commands-guide-for-iot-devices/

### ۵.۲) جدول دستورها به تفکیک خانواده

| خانواده | خواندن/تنظیم باند | قفل سلول | سیگنال/سلول | منبع و اطمینان |
|---|---|---|---|---|
| Quectel LTE (EC25/EG25/EP06…) | `AT+QCFG="band"` ماسک هگز (بیت band-1)؛ `AT+QCFG="nwscanmode",3,1` فقط LTE | `AT+QNWLOCK="common/4g",<n>,<EARFCN>,<PCI>` و آزادسازی با `,0` | `AT+QCSQ`, `AT+QRSRP`, `AT+QENG="servingcell"`, `AT+QCAINFO`, `AT+QNWINFO` | **[تأییدشده روی EP06 در منبع]** https://docs.omnitouch.com.au/docs/repos/Platform/OmniWeb/docs/modem-at-commands/ و فهرست جامعه https://github.com/4IceG/luci-app-atcommands |
| Quectel 5G (RM5xx/RG600L…) | `AT+QNWPREFCFG="lte_band"/"nr5g_band"/"mode_pref"` | وابسته به firmware؛ `QNWLOCK` برای NR در همه مدل‌ها یکسان نیست **[نیازمند تست]** | `QENG/QCAINFO/QCSQ` | **[ادعا]** همان فهرست 4IceG؛ برای هر مدل باید از AT manual همان firmware خوانده شود |
| Fibocom/T750 (FG360/AW1000) | `AT+GTACT` برای حالت شبکه/باند | `AT+GTCELLLOCK` با PCI+EARFCN/NR-ARFCN | تله‌متری PCI/RSRP/SINR/RSRQ/CA در پروژه جامعه | **[ادعا]** https://forum.openwrt.org/t/project-aw1000-manager-open-source-5g-telemetry-pwa-android-companion-for-telstra-aw1000-ultra-mediatek-t750-mt6890-fibocom-fg360/255646 |
| MediaTek خام (MT6890) | `AT+EPBSEH?` ماسک GSM/UMTS/LTE/NR؛ نوشتن ماسک جدید باند را حذف می‌کند | نامشخص؛ شاید فقط از مسیر Fibocom/GreenPacket | `AT+ECELL` / `AT+ECSQ` سلول و همسایه | **[تأییدشده روی AW1000، نه D5H/X28]** https://blog.euhe.eu/posts/debugging-5g-gaming-stutter/ |
| ModemManager | انتخاب RAT/باند از API عمومی (محدود به پشتیبانی مودم) | ندارد | Signal + GetCellInfo (LTE/NR: TAC/CI/PCI/EARFCN/RSRP/RSRQ/SINR) | **[تأییدشده]** https://www.freedesktop.org/software/ModemManager/doc/latest/ModemManager/gdbus-org.freedesktop.ModemManager1.Modem.Signal.html |

نکته مهم EPBSEH: در نمونه AW1000 چهار رشته هگز به‌ترتیب GSM، UMTS، LTE (دو تکه 32بیتی) و NR (سه تکه 32بیتی) بودند و حذف n3 فقط با تغییر یک بیت انجام شد و سشن فعال هم قطع نشد **[تأییدشده روی همان دستگاه]**. اما نوشتن ماسک اشتباه می‌تواند مودم را بی‌شبکه کند؛ در آن نمونه NVRAM روی RAM بود و تنظیم با UCI در هر بوت دوباره اعمال می‌شد. **[استنتاج]** برای HomeNet هم الگوی درست همین است: ماسک مطلوب در کانفیگ ما ذخیره شود، در هر بوت/اتصال دوباره اعمال و verify شود، نه اینکه به ماندگاری NVRAM فروشنده اعتماد کنیم.

### ۵.۳) طراحی امن قفل در HomeNet

- قبل از اعمال: خواندن وضعیت فعلی (snapshot)، اعتبارسنجی باند/PCI/EARFCN در برابر لیست پشتیبانی‌شده و سلول‌های دیده‌شده، هشدار «ممکن است اتصال قطع شود».
- اعمال به‌صورت تراکنش: `apply → wait registration (مثلاً ۶۰–۱۲۰ ثانیه) → verify serving cell/signal → commit`؛ اگر ثبت نشد یا سیگنال بدتر از آستانه شد، **rollback خودکار** به snapshot.
- قفل سلول همیشه با «انقضا/بازبینی» همراه باشد (مثلاً یادآوری بعد از جابه‌جایی دستگاه) و دکمه «آزادسازی همه قفل‌ها» در دسترس و بدون نیاز به اینترنت کار کند.
- NSA حساس است: قفل سلول NR بدون anchor LTE مناسب، یا قفل باند LTE ضعیف، می‌تواند 5G را عملاً حذف کند؛ UI باید anchor و NR را جدا نشان دهد.
- هرگز قفل را به‌صورت پیش‌فرض فعال نکنیم؛ حالت پیش‌فرض Auto است.

---

## ۶) سیگنال و سلول: مدل داده نرمال

### ۶.۱) چه چیزی جمع کنیم

برای هر RAT (LTE و NR جدا، مخصوصاً در NSA): `rsrp_dbm, rsrq_db, sinr_db, rssi_dbm, band, earfcn/nrarfcn, pci, tac, cell_id, mcc, mnc, ca_bands[], bandwidth_mhz` + همسایه‌ها (PCI/کانال/RSRP) + دمای مودم اگر موجود بود. ModemManager همین‌ها را در Signal (LTE: rssi/rsrq/rsrp/snr؛ NR: rsrq/rsrp/snr) و GetCellInfo می‌دهد **[تأییدشده]**؛ در مسیر AT از `CESQ/CSQ` استاندارد + دستور مهندسی فروشنده (`QENG` یا `ECELL/ECSQ` یا `GTCCINFO`) پر می‌شود.

### ۶.۲) آستانه‌های نمایش (قراردادی، نه استاندارد)

- **[تأییدشده]** 3GPP تعریف و بازه گزارش RSRP/RSRQ/SINR را مشخص می‌کند ولی «خوب/بد» تعریف نمی‌کند؛ آستانه‌ها قرارداد فروشندگان‌اند و بین آن‌ها فرق می‌کند: https://noim3.com/what-is-a-good-rsrp-rsrq-and-sinr
- جدول رایج Teltonika که چند منبع تکرار کرده‌اند: عالی RSRP ≥ ‎-80dBm و RSRQ ≥ ‎-10dB و SINR ≥ 20dB؛ خوب ‎-80 تا ‎-90 / ‎-10 تا ‎-15 / 13 تا 20؛ ضعیف ‎-90 تا ‎-100 / ‎-15 تا ‎-20 / 0 تا 13؛ بد بدتر از ‎-100 / ‎-20 / 0. منبع: https://www.industrialwirelessio.com/network-paths/cellular-signal-quality-rsrp-rsrq-sinr-checklist-for-remote-telemetry/

**[استنتاج] در HomeNet:** امتیاز سلامت لینک برای failover فقط RSRP نباشد؛ ترکیب SINR + RSRQ + نرخ خطا/قطعی ثبت + throughput واقعی هسته گیت‌وی باشد. نمونه واقعی AW1000 نشان داد RSRP قابل‌قبول با SINR حدود 1.75dB (دو دکل هم‌فرکانس) عملاً لینک را خراب می‌کند **[تأییدشده روی آن دستگاه]**.

### ۶.۳) نرخ نمونه‌برداری و بودجه

- داشبورد باز: هر ۲–۵ ثانیه؛ پس‌زمینه: هر ۳۰–۶۰ ثانیه؛ هنگام alignment/قفل: ۱ ثانیه برای مدت محدود.
- تاریخچه روی دستگاه: حلقه‌ای و کوچک (مثلاً ۲۴ ساعت با نمونه ۱ دقیقه‌ای ≈ ۱۴۴۰ رکورد)؛ بدون نوشتن مداوم روی فلش (RAM + flush دوره‌ای).
- polling AT ارزان است ولی صف دستور را اشغال می‌کند؛ SMS/USSD و قفل باید اولویت بالاتر از telemetry داشته باشند.

---

## ۷) APN و پروفایل اتصال

- **[تأییدشده]** در OpenWrt مسیر QMI با `kmod-usb-net-qmi-wwan + uqmi + luci-proto-qmi` و MBIM با `kmod-usb-net-cdc-mbim + umbim + luci-proto-mbim` است و کانفیگ netifd شامل `proto/device/apn/pdptype/auth/username/password/pincode` می‌شود؛ QMI پروتکل اختصاصی Qualcomm و MBIM استاندارد USB-IF است: https://www.scribd.com/document/749002227/OpenWrt-Wiki-How-to-use-LTE-modem-in-QMI-mode-for-WAN-connection (کپی ویکی OpenWrt) و نمونه‌های کانفیگ در https://forum.openwrt.org/t/umbim-does-not-support-roaming-was-huawei-k5150-uqmi-does-not-work/134482
- **[تأییدشده]** دستور استاندارد تعریف PDP/APN، `AT+CGDCONT=<cid>,"IP|IPV6|IPV4V6","<apn>"` و احراز هویت با `AT+CGAUTH` است: https://iot.cards/en/resources/tools/at-command-cheatsheet
- **[تأییدشده]** ModemManager از 1.18 رابط 3gppProfileManager برای پروفایل‌های ذخیره‌شده روی مودم (AT/QMI/MBIM) و multiplexing چند APN روی یک اینترفیس دارد: https://lists.openembedded.org/g/openembedded-devel/messages?page=748&after=1646312837068263450&subsort=1

**طراحی HomeNet:**

```text
config apn_profile 'irancell_default'
  option name 'ایرانسل — پیش‌فرض'
  option mcc '432' / option mnc '35'        # فقط مثال ساختاری؛ مقدار واقعی از SIM/اپراتور
  option apn '...'                          # از دیتابیس یا ورود کاربر
  option pdptype 'ipv4v6'                   # با fallback به ipv4
  option auth 'none|pap|chap'
  option roaming '0'
  option pin ''                             # هرگز plaintext در لاگ/بکاپ بدون رمزنگاری
```

- Auto-APN بر اساس MCC/MNC از SIM + دیتابیس کوچک داخلی (اپراتورهای ایران + رایج جهانی)؛ منبع آماده `mobile-broadband-provider-info` وجود دارد ولی حجم/لایسنس/به‌روزبودنش برای ایمیج ما باید جدا سنجیده شود **[نیازمند بررسی]**.
- چند پروفایل ذخیره شود ولی فقط یکی فعال؛ تعویض پروفایل = قطع و وصل کنترل‌شده با rollback اگر ثبت/داده نیامد.
- `ipv4v6` پیش‌فرض کور نباشد: اگر اپراتور IPv6 ندهد، بعضی مودم‌ها در QMI گیر می‌کنند **[ادعا از فروم]**؛ پس fallback خودکار به `ip` بعد از timeout.
- PIN/PUK: تلاش محدود، هرگز brute-force؛ بعد از ۲ تلاش ناموفق توقف و درخواست کاربر. رمز APN و PIN در خروجی پشتیبانی ماسک شوند.

---

## ۸) SMS و USSD

### ۸.۱) ابزارها

- **[تأییدشده]** `sms_tool` (پکیج OpenWrt: `sms-tool`) ارسال/دریافت/حذف SMS، USSD و AT خام دارد، PDU خام یا متن رمزگشایی‌شده، UCS2 و UTF-8، پیام چندبخشی GSM-7/UCS2 و خروجی JSON برای recv می‌دهد؛ لایسنس پکیج OpenWrt آن Apache-2.0 است: https://github.com/obsy (پروژه sms_tool) و Makefile پکیج http://x-nagi.com/cgit/packages/tree/utils/sms-tool/Makefile?id=3ee7b46610e9dbd8fd2bba87bd06024cd0d9c08f
- **[تأییدشده]** رابط‌های LuCI جامعه (4IceG: sms-tool-js/atcommands/modemband/3ginfo-lite) GPL-3.0 یا MIT هستند ولی صریحاً با ModemManager کار نمی‌کنند و از مخزن جامعه نصب می‌شوند، نه فید رسمی؛ برای محصول، UI خودمان را می‌سازیم و فقط از ایده/رفتارشان یاد می‌گیریم: https://github.com/4IceG/luci-app-atcommands و https://github.com/4IceG/luci-app-modemband/blob/main/README.md
- **[تأییدشده]** ModemManager USSD تعاملی دارد: `Initiate/Respond/Cancel` و `mmcli --3gpp-ussd-initiate/respond/cancel`: https://www.freedesktop.org/software/ModemManager/libmm-glib/libmm-glib/MmGdbusModem3gppUssd.html
- **[تأییدشده]** دستورهای استاندارد: SMS با `AT+CMGF` (0=PDU، 1=text)، `AT+CMGS/CMGL/CMGR/CMGD/CPMS` و USSD با `AT+CUSD`: https://www.hughes.com/wp-content/uploads/2026/01/AT_Command_Reference_5_8_4_3.pdf

### ۸.۲) تصمیم و نکات فارسی/ایران

- مسیر اصلی SMS/USSD در هر دو بک‌اند A و B، `sms_tool` زیر قفل hn-celld است؛ در بک‌اند C از ModemManager استفاده می‌شود تا پورت دو مالک نداشته باشد.
- **PDU/UCS2 اجباری است** چون فارسی و USSD اپراتورها اغلب UCS2 می‌آیند؛ حالت text ساده برای فارسی قابل اعتماد نیست **[استنتاج از قابلیت UCS2 sms_tool]**.
- USSD جلسه‌ای است (منو، پاسخ عددی، timeout، لغو)؛ API ما باید session داشته باشد، نه یک دستور یک‌طرفه. کدهای پرکاربرد اپراتورها به‌صورت میانبر قابل ویرایش، بدون هاردکد کردن کد اشتباه.
- ذخیره SMS: اول روی دستگاه ما (با سقف تعداد/حجم و حذف خودکار قدیمی‌ها) و همگام‌سازی اختیاری؛ پیام روی SIM (SM) و حافظه مودم (ME) هر دو خوانده شوند ولی مالکیت حذف روشن باشد.
- اعلان پیام جدید از URC (`+CMTI`) یا polling سبک؛ در مسیر ModemManager از سیگنال Messaging.
- امنیت: SMS ورودی داده غیرقابل اعتماد است؛ هیچ دستور اجرایی از SMS بدون احراز هویت قوی و allowlist اجرا نشود (در فاز اول اصلاً اجرا نشود).

---

## ۹) eSIM / eUICC

- **[تأییدشده]** `lpac` یک LPA متن‌باز C برای SGP.22 نسخه 2.2.2 است: فهرست/فعال/غیرفعال/حذف/نام‌گذاری پروفایل و notification؛ هسته و درایورها AGPL-3.0 و `libeuicc` با LGPL-2.1 (یا تجاری) است: https://github.com/estkme-group/lpac
- **[ادعا]** برای X28 و بعضی CPEهای T750، eSIM در آگهی/مشخصات فروشنده آمده و FG360 آن را optional دارد؛ وجود eUICC روی D5H-EA62 و X28 مشخص ما **ثابت نشده** و کانال APDU (AT+CSIM/CGLA، QMI UIM، MBIM، یا مسیر بومی MTK) معلوم نیست **[نیازمند تست]**.
- **[استنتاج] تصمیم:** eSIM افزونه فاز ۲ با پکیج جدا (`hn-esim` + lpac به‌صورت پروسه جدا)؛ به‌خاطر AGPL، کد آن با هسته HomeNet لینک نشود و سورس و لایسنسش در ایمیج همراه باشد. تا probe سخت‌افزاری، در UI فقط «پشتیبانی نمی‌شود/نامشخص» و بدون وعده فروش.
- اگر eUICC نبود، گزینه جایگزین «eSIM فیزیکی قابل جابه‌جایی» در اسلات SIM است که از نظر نرم‌افزار همان مسئله APDU را دارد؛ آن هم فاز ۲.

---

## ۱۰) پکیج‌های OpenWrt و لایسنس‌ها

| پکیج/پروژه | نقش | لایسنس | وضعیت در HomeNet | منبع |
|---|---|---|---|---|
| `modemmanager` + `mmcli` | دیمن مدیریت مودم | GPL-2.0-or-later | اختیاری، پروفایل جدا | https://chromium.googlesource.com/chromiumos/third_party/modemmanager-next.git/+/1b6a02a18d2848bcef951950c25496f721a7e88f |
| `libmm-glib` / هدرهای API | کتابخانه کلاینت MM | LGPL-2.1-or-later | فقط با MM | همان منبع |
| `libqmi` / `libmbim` | پروتکل QMI/MBIM برای MM | LGPL (نسخه دقیق از پکیج نهایی بررسی شود) **[نیازمند بررسی]** | فقط با MM | وابستگی در https://github.com/openwrt/packages/issues/16370 |
| `uqmi` / `umbim` | کنترل سبک QMI/MBIM در netifd | GPL-2.0 (رایج OpenWrt؛ از Makefile نهایی تأیید شود) **[نیازمند بررسی]** | پیش‌فرض مودم خارجی | https://forum.openwrt.org/t/umbim-does-not-support-roaming-was-huawei-k5150-uqmi-does-not-work/134482 |
| `luci-proto-qmi` / `luci-proto-mbim` / `luci-proto-modemmanager` | فرم LuCI پروتکل | Apache-2.0 (LuCI) **[نیازمند بررسی نسخه]** | مرجع رفتار؛ UI اصلی خودمان | نمونه نصب در https://github.com/ilblogdicristiangallo/ZTE-MF286D-OpenWrt-25.12.4-by-ilblogdicristiangallo |
| `sms-tool` (`sms_tool`) | SMS/USSD/AT | Apache-2.0 | **انتخاب اصلی** | http://x-nagi.com/cgit/packages/tree/utils/sms-tool/Makefile?id=3ee7b46610e9dbd8fd2bba87bd06024cd0d9c08f |
| `atinout` | اجرای ترتیبی AT از stdin/فایل | GPL-3.0-or-later (SUSE) / GPLv2 در بعضی فیدها — اختلاف نسخه بررسی شود | فقط عیب‌یابی | https://packagehub.suse.com/packages/atinout/ |
| 4IceG: `luci-app-sms-tool-js`, `atcommands`, `3ginfo-lite` | UI جامعه SMS/AT/سیگنال | GPL-3.0 | استفاده مستقیم نه؛ مرجع UX | https://github.com/4IceG/luci-app-atcommands |
| 4IceG: `luci-app-modemband` | UI قفل باند | MIT (طبق اسکن لایسنس) **[ادعا]** | مرجع رفتار؛ پیاده‌سازی خودمان | https://socket.dev/go/package/github.com/x-wrt/com.ptpt52.openwrt?section=license |
| `koshev-msk/modemfeed` | فید جامعه (modeminfo/mmconfig/atinout…) | نامشخص/مخلوط (NOASSERTION) | وارد ایمیج نشود؛ فقط مرجع | https://github.com/koshev-msk/modemfeed |
| `lpac` / `libeuicc` | LPA eSIM | AGPL-3.0 / LGPL-2.1 | افزونه فاز ۲ جدا | https://github.com/estkme-group/lpac |
| `luci-app-lpac` (جامعه) | UI eSIM | Apache-2.0، ولی باینری lpac همراه AGPL/LGPL | مرجع؛ UI خودمان | https://@github.com/tsaQB/luci-app-lpac |

قواعد لایسنس برای محصول:

1. برای هر ایمیج، فهرست SBOM + متن لایسنس‌ها + سورس متناظر GPL/AGPL منتشر شود؛ «پکیج از فید آمده» مسئولیت را حذف نمی‌کند.
2. کد اختصاصی/هسته HomeNet با GPL لینک نشود؛ ارتباط با sms_tool/ModemManager/lpac از راه پروسه و API (exec/ubus/D-Bus) باشد. این مرز را وکیل/بازبینی لایسنس قبل از فروش تأیید کند **[استنتاج حقوقی نیست]**.
3. از فیدهای جامعه (4IceG/modemfeed) باینری آماده وارد ایمیج رسمی نشود؛ یا از سورس با پین نسخه و بازبینی ساخته شود یا فقط ایده گرفته شود.
4. نام‌ها و دستورهای AT فروشنده (Quectel/Fibocom/MediaTek) مستندات اختصاصی‌اند؛ پیاده‌سازی ما بر اساس رفتار مشاهده‌شده و منابع عمومی باشد و متن manual اختصاصی کپی نشود.

---

## ۱۱) بودجه‌ها

### ۱۱.۱) فلش و RAM (برآورد مهندسی، نه اندازه‌گیری)

| پروفایل | اجزا | فلش فشرده برآوردی | RAM در حال اجرا برآوردی | اطمینان |
|---|---|---:|---:|---|
| هسته T750 (A) | hn-celld + sms_tool + atinout (عیب‌یابی) | ۰٫۳–۱ MB | ۳–۸ MB | **[استنتاج]**؛ atinout روی aarch64 حدود 27KiB گزارش شده: https://openfactory.tech/packages/opensuse-leap-15-6/atinout |
| مودم خارجی سبک (B) | A + uqmi/umbim + kmodهای USB/QMI/MBIM | +۰٫۲–۰٫۸ MB | +۱–۳ MB | **[استنتاج]** |
| ModemManager (C) | modemmanager+mmcli+libqmi+libmbim+glib2+dbus+ppp | ۳–۸ MB | ۱۵–۴۰ MB | **[استنتاج]** از روی درخت وابستگی؛ باید در buildroot اندازه‌گیری شود |
| eSIM (فاز ۲) | lpac + libeuicc + UI | ۰٫۵–۲ MB | فقط هنگام اجرا | **[استنتاج]** |

روش بستن بودجه: در SDK واقعی هر هدف، `opkg/apk info` + اندازه `.ipk/.apk` + `du` روی rootfs + RSS دیمن بعد از ۲۴ ساعت؛ عدد نهایی در سند release ثبت شود، نه این برآورد.

### ۱۱.۲) CPU و زمان

- telemetry عادی باید زیر ۱٪ CPU یک هسته A55 بماند؛ اسکن شبکه (`COPS=?`) و جست‌وجوی سلول عملیات سنگین و فقط با اقدام کاربر.
- timeoutها: AT ساده ۲–۵ ثانیه، SMS تا ۳۰ ثانیه، USSD تا ۶۰–۱۲۰ ثانیه، ثبت بعد از قفل/تعویض APN تا ۱۲۰ ثانیه با پیشرفت در UI.

### ۱۱.۳) بودجه توسعه (نفر-روز، برآورد)

| بخش | برآورد |
|---|---:|
| probe سخت‌افزار D5H/X28 و ثبت capability واقعی | ۳–۵ |
| hn-celld: صف AT، parse، ubus API، تست با مودم مجازی | ۸–۱۲ |
| سیگنال/سلول/CA + داشبورد | ۵–۸ |
| APN پروفایل + Auto-APN + fallback | ۴–۶ |
| SMS/USSD فارسی/UCS2 + UI | ۶–۱۰ |
| قفل باند/سلول تراکنشی + rollback (هر خانواده) | ۵–۸ |
| بک‌اند QMI/MBIM خارجی | ۴–۶ |
| بک‌اند ModemManager اختیاری | ۵–۸ |
| eSIM با lpac (بعد از اثبات APDU) | ۸–۱۵ |

---

## ۱۲) ریسک‌ها و ناشناخته‌های D5H/X28

1. **کانال AT و داده بومی نامعلوم است** — مهم‌ترین ناشناخته؛ بدون آن، بقیه برنامه روی هواست. **[نیازمند تست]**
2. firmware فروشنده ممکن است قفل باند/سلول را در UI خودش داشته باشد ولی در AT ببندد، یا برعکس؛ یا بعد از reboot برگرداند.
3. باندهای واقعی هر SKU (EA62 و X28 منطقه‌ای) با ماسک firmware محدود می‌شوند؛ «قفل باند» باندی که RF/فیلتر ندارد را فعال نمی‌کند.
4. دو سیم‌کارته/eSIM روی کاغذ T750 ممکن است روی برد نهایی وجود نداشته باشد.
5. USSD/SMS روی بعضی firmwareهای CPE فقط از webapi فروشنده کار می‌کند و AT مستقیم آن بسته است.
6. به‌روزرسانی firmware مودم (DFOTA) خارج از دامنه فاز اول است؛ اشتباه در آن دستگاه را brick می‌کند.
7. تغییر IMEI و دور زدن قفل اپراتور/منطقه در محصول پیاده‌سازی نمی‌شود.

---

## ۱۳) تسک‌های کدنویسی (به ترتیب اجرا)

### P0 — اثبات سخت‌افزار (قبل از هر UI)

- [ ] **CELL-01 Probe D5H/X28:** فهرست اینترفیس‌ها (`ccmni*`؟)، ttyها، سوکت‌های AT (`atcid`؟)، `AT+CLAC`، مدل/فریمور، SIM/eUICC، باندهای `EPBSEH?`؛ خروجی: گزارش capability واقعی با ماسک شناسه‌ها.
- [ ] **CELL-02 مودم مجازی برای تست:** شبیه‌ساز AT با پاسخ‌های ضبط‌شده Quectel/Fibocom/MediaTek + خطا/timeout/URC؛ همه parserها تست واحد داشته باشند.
- [ ] **CELL-03 hn-celld اسکلت:** مالکیت انحصاری کانال، صف اولویت‌دار، timeout، allowlist، لاگ امن، ubus API نسخه‌دار.

### P1 — محصول حداقلی سلولار

- [ ] **CELL-04 وضعیت و سیگنال نرمال:** RAT/ثبت/اپراتور/RSRP/RSRQ/SINR/PCI/کانال/باند/CA/همسایه؛ داشبورد FA/EN با آستانه‌های §۶.
- [ ] **CELL-05 APN پروفایل:** CRUD، Auto-APN از MCC/MNC، pdptype با fallback، PIN امن، تعویض تراکنشی با rollback.
- [ ] **CELL-06 SMS:** فهرست/خواندن/ارسال/حذف، UCS2 و چندبخشی، ME+SM، اعلان پیام جدید، سقف ذخیره.
- [ ] **CELL-07 USSD جلسه‌ای:** initiate/respond/cancel، timeout، میانبرهای قابل ویرایش، نمایش درست فارسی.
- [ ] **CELL-08 حالت شبکه و قفل باند:** Auto/4G/5G-NSA/5G-SA و ماسک باند، فقط جایی که capability هست؛ تراکنش + rollback + watchdog.
- [ ] **CELL-09 قفل سلول:** انتخاب از سلول‌های دیده‌شده (PCI+کانال)، verify بعد از اعمال، آزادسازی یک‌کلیکی، هشدار NSA/anchor.
- [ ] **CELL-10 یکپارچگی multi-WAN:** رویداد سلامت لینک سلولار برای failover/load-balance هسته؛ بدون منطق تکراری.

### P2 — گسترش

- [ ] **CELL-11 بک‌اند QMI/MBIM خارجی:** uqmi/umbim + netifd + sms_tool روی پورت AT؛ تست با دست‌کم یک Quectel و یک مودم MBIM.
- [ ] **CELL-12 بک‌اند ModemManager اختیاری:** پروفایل ایمیج جدا، mmcli/D-Bus، بدون تعارض پورت با sms_tool.
- [ ] **CELL-13 eSIM:** اول اثبات APDU/eUICC، بعد lpac به‌صورت افزونه جدا با SBOM و سورس AGPL.
- [ ] **CELL-14 ترمینال AT پیشرفته:** allowlist، احراز هویت، لاگ، حالت نجات با atinout و توقف hn-celld.
- [ ] **CELL-15 بودجه و لایسنس در CI:** اندازه پکیج‌ها، RSS، SBOM و متن لایسنس‌ها برای هر ایمیج؛ شکست build اگر از بودجه گذشت.

### معیار پذیرش نمونه

- قفل باند اشتباه عمدی در تست، بدون دخالت کاربر به وضعیت قبل برگردد و اینترنت وصل شود.
- SMS فارسی بلند (چندبخشی UCS2) ارسال و دریافت و در UI درست نمایش داده شود.
- USSD منودار تا پاسخ نهایی و لغو جلسه کار کند؛ timeout جلسه را تمیز ببندد.
- با قطع آنتن/ضعف SINR، رویداد سلامت به هسته multi-WAN برسد و failover طبق سیاست هسته انجام شود.
- هیچ لاگ/بکاپ/گزارشی IMEI/IMSI/ICCID/PIN کامل نداشته باشد.

---

## ۱۴) منابع

1. MediaTek T750 — https://www.mediatek.com/products/5g-broadband/mediatek-t750
2. Fibocom FG360 datasheet — https://es.t-mobile.com/content/dam/digx/tfb/us/en/assets/iot/oemSpecSheet/Fibocom_FG360-NA-05_5G_Module/Fibocom-FG360-NA-05-Datasheet.pdf
3. AW1000/T750: EPBSEH, ECELL/ECSQ, ccmni — https://blog.euhe.eu/posts/debugging-5g-gaming-stutter/
4. AW1000 Manager: GTACT/GTCELLLOCK, SMS/USSD — https://forum.openwrt.org/t/project-aw1000-manager-open-source-5g-telemetry-pwa-android-companion-for-telstra-aw1000-ultra-mediatek-t750-mt6890-fibocom-fg360/255646
5. ModemManager: API و لایسنس — https://chromium.googlesource.com/chromiumos/third_party/modemmanager-next.git/+/1b6a02a18d2848bcef951950c25496f721a7e88f
6. ModemManager Signal — https://www.freedesktop.org/software/ModemManager/doc/latest/ModemManager/gdbus-org.freedesktop.ModemManager1.Modem.Signal.html
7. ModemManager USSD — https://www.freedesktop.org/software/ModemManager/libmm-glib/libmm-glib/MmGdbusModem3gppUssd.html
8. وابستگی‌های ModemManager در OpenWrt — https://github.com/openwrt/packages/issues/16370
9. Quectel EP06 AT (QNWLOCK/QCFG band) — https://docs.omnitouch.com.au/docs/repos/Platform/OmniWeb/docs/modem-at-commands/
10. فهرست AT کوئکتل جامعه 4IceG — https://github.com/4IceG/luci-app-atcommands
11. luci-app-modemband و ناسازگاری با ModemManager — https://github.com/4IceG/luci-app-modemband/blob/main/README.md
12. sms-tool پکیج و لایسنس Apache-2.0 — http://x-nagi.com/cgit/packages/tree/utils/sms-tool/Makefile?id=3ee7b46610e9dbd8fd2bba87bd06024cd0d9c08f
13. atinout — https://packagehub.suse.com/packages/atinout/
14. lpac eSIM — https://github.com/estkme-group/lpac
15. آستانه سیگنال و نبود استاندارد «خوب» — https://noim3.com/what-is-a-good-rsrp-rsrq-and-sinr و https://www.industrialwirelessio.com/network-paths/cellular-signal-quality-rsrp-rsrq-sinr-checklist-for-remote-telemetry/
16. AT استاندارد و APN/SMS/USSD — https://iot.cards/en/resources/tools/at-command-cheatsheet و https://www.hughes.com/wp-content/uploads/2026/01/AT_Command_Reference_5_8_4_3.pdf
17. ادعاهای فروشنده D5H/X28 (فقط ادعا) — https://5gstore.pk/product/greenpacket-d5h-ea62-4g-5g-indoor-sim-router/ و https://medium.com/@pegah.shop290/the-zlt-x28-modem-your-ultimate-guide-to-high-speed-connectivity-7d2343509ce8
