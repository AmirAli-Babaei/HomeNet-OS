# ویزارد راه‌اندازی اول HomeNet OS — سند پژوهشی فارسی (شواهد‌محور)

- وضعیت: `LAB_ONLY` — فقط طراحی و تست نرم‌افزاری/شبیه‌سازی؛ هیچ تماس، فلش، یا تغییری روی سخت‌افزار واقعی انجام نشده است.
- سخت‌افزار هدف، فقط: GreenPacket D5H-EA62 و ZLT X28. هیچ دستگاه دیگری هدف نیست.
- دستگاه‌های OpenWrt / GL.iNet / ASUS / WRTPro در این سند فقط مرجع UX هستند، نه هدف پشتیبانی.
- تاریخ دسترسی به همه منابع: 2026-12-26.
- اصل: هر ادعای فنی با برچسب شواهد و URL آمده است؛ تصمیم طراحی HomeNet با `INFERRED` مشخص شده، نه به‌عنوان واقعیت سخت‌افزاری.

## ۱) راهنمای برچسب‌های شواهد

| برچسب | معنا |
|---|---|
| `CONFIRMED` | در مستند رسمی سازنده/پروژه صریحاً آمده است |
| `STRONGLY_SUPPORTED` | چند منبع مستقل یا منبع رسمیِ غیرمستقیم آن را پشتیبانی می‌کند |
| `REPORTED` | یک منبع ثانویه گزارش کرده؛ نیازمند راستی‌آزمایی |
| `INFERRED` | استنتاج/تصمیم طراحی ما بر پایه مراجع؛ روی D5H/X28 ثابت نشده |
| `UNKNOWN` | برای D5H-EA62 یا X28 مدرک کافی نداریم؛ حدس ممنوع |

## ۲) خلاصه اجرایی و جریان پیشنهادی

جریان پیشنهادی (۹ گام، قابل ردکردن فقط در گام‌های اختیاری): [INFERRED]
`زبان → هشدار LAB/ایمنی → رمز مدیر → SIM/APN → تست اتصال → Wi-Fi → قفل باند (پیش‌فرض Auto) → VPN (اختیاری) → بازبینی و اعمال → پایان/QR`

- زبان باید گام اول باشد، چون GL.iNet در راه‌اندازی اول ابتدا انتخاب زبان پنل و سپس تعیین رمز مدیر را نشان می‌دهد. [CONFIRMED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- ASUS در اولین ورود به Web GUI کاربر را خودکار به QIS می‌برد و گزینه «Create A New Network» را نشان می‌دهد. [CONFIRMED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)
- ASUSWRT 6.0 نیز انتخاب زبان، تأیید مجوز و نام/رمز Wi-Fi را جزو تنظیمات ضروری اولین راه‌اندازی می‌داند و دکمه زبان را در گوشه بالای ویزارد نگه می‌دارد. [CONFIRMED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- نتیجه طراحی: دکمه تعویض fa/en در همه گام‌ها ثابت بماند، نه فقط گام اول. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- هیچ گامی نباید کاربر را مجبور به خرید اشتراک VPN کند؛ VPN در GL.iNet یک بخش جداگانه پنل است، نه شرط راه‌اندازی اول. [STRONGLY_SUPPORTED] https://docs.gl-inet.com/router/en/4/interface_guide/vpn_client_profile/ (accessed 2026-12-26)
- قفل باند نباید در مسیر اصلی اجباری باشد؛ پیش‌فرض کارخانه‌ای مرجع TP-Link برای باند 4G «Auto» است و انتخاب دستی فقط هنگام مشکل پیشنهاد می‌شود. [CONFIRMED] https://www.tp-link.com/en/support/faq/3099/?app=aginet (accessed 2026-12-26)

## ۳) مقایسه مراجع (فقط مرجع، نه هدف)

| مرجع | ترتیب/الگوی مشاهده‌شده | درس برای HomeNet | برچسب و منبع |
|---|---|---|---|
| GL.iNet | اتصال LAN/Wi-Fi ← زبان ← رمز مدیر ← پنل | زبان اول؛ رمز مدیر جدا از Wi-Fi | [CONFIRMED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26) |
| ASUS QIS | ورود اول ← QIS خودکار ← تشخیص نوع اینترنت/دستی ← SSID و رمز ← نام کاربری/رمز روتر | تشخیص خودکار + مسیر دستی؛ Wi-Fi و مدیر دو رمز جدا | [CONFIRMED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26) |
| ASUS ExpertWiFi QIS | ورود اول ← QIS ← رمز مدیر ← تشخیص اینترنت ← SSID | ترتیب رمز مدیر قبل از WAN هم در بازار هست | [CONFIRMED] https://www.asus.com/support/faq/1051007/ (accessed 2026-12-26) |
| OpenWrt/LuCI | ورود root بدون رمز در نصب تازه، سپس تعیین رمز در System → Administration | الگوی «بدون رمز» برای محصول مصرفی ما رد شود؛ ویزارد اجباری لازم است | [REPORTED] https://wifirouterzone.com/brand-login/openwrt-router-login/ (accessed 2026-12-26) |
| OpenWrt Wi-Fi | Wi-Fi در نصب تازه خاموش گزارش شده و راه‌اندازی اول با کابل انجام می‌شود | روی D5H/X28 نامعلوم؛ هر دو مسیر LAN و Wi-Fi موقت طراحی شود | [REPORTED] https://ramtin.zone/posts/openwrt-router-setup-for-beginners-internet-wifi-backup/ (accessed 2026-12-26) |
| WRTPro | در جست‌وجوی 2026-12-26 منبع رسمی/معتبر مشخصی برای «WRTPro setup wizard» پیدا نشد | هیچ الگویی از آن اقتباس نشود تا منبع معتبر ارائه شود | [UNKNOWN] https://portal.pcwrt.com/forums/topic/router-initial-setup/ (accessed 2026-12-26) |

- نکته WRTPro: نتیجه بالا pcWRT است، نه WRTPro؛ این دو نباید یکی فرض شوند. [INFERRED] https://portal.pcwrt.com/forums/topic/router-initial-setup/ (accessed 2026-12-26)
- GL.iNet صریحاً می‌گوید رمز پنل مدیر، رمز Wi-Fi را تغییر نمی‌دهد. [CONFIRMED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- ASUS هشدار می‌دهد فراموشی نام کاربری/رمز ورود ممکن است به ریست کارخانه و راه‌اندازی از ابتدا نیاز داشته باشد. [CONFIRMED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)

## ۴) گام ۰ — ورود به ویزارد و پیش‌شرط‌ها

- ویزارد فقط وقتی `first_run_done != true` یا پس از factory reset نمایش داده شود و بقیه مسیرهای پنل تا پایان آن قفل باشند. [INFERRED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)
- آدرس IP پیش‌فرض، SSID پیش‌فرض و رمز برچسب D5H-EA62 و X28 در این پژوهش ثابت نشده‌اند و نباید در UI یا مستند حدس زده شوند. [UNKNOWN] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- GL.iNet اتصال اولیه را از LAN یا Wi-Fi ممکن می‌داند و تأکید می‌کند این اتصال فقط LAN است و اینترنت هنوز برقرار نیست. [CONFIRMED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- متن صفحه شروع باید همین را فارسی/انگلیسی بگوید: «هنوز اینترنت ندارید؛ اول راه‌اندازی را تمام کنید.» [INFERRED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- اگر کاربر با Wi-Fi موقت وصل است، قبل از گام Wi-Fi هشدار قطع‌شدن و نیاز به اتصال مجدد نمایش داده شود؛ ASUSWRT 6.0 همین قطع کوتاه و اتصال به شبکه جدید را ذکر می‌کند. [CONFIRMED] https://rog.asus.com/my/support/faq/1057700/ (accessed 2026-12-26)
- دکمه «بعداً/رد کردن» برای کل ویزارد وجود نداشته باشد؛ فقط VPN و قفل باند و APN دستی قابل رد/تعویق باشند. [INFERRED] https://www.asus.com/support/faq/1051007/ (accessed 2026-12-26)
- پیشرفت (مثلاً «گام ۳ از ۹»)، دکمه بازگشت بدون از دست رفتن ورودی، و ذخیره پیش‌نویس در حافظه نشست لازم است. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- رمزها هرگز در پیش‌نویسِ قابل‌خواندن، لاگ، URL یا localStorage ذخیره نشوند. [INFERRED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)

## ۵) گام ۱ — زبان فارسی/انگلیسی و RTL

- گزینه‌ها فقط `فارسی (fa)` و `English (en)` باشند؛ فارسی پیش‌انتخاب‌شده ولی قابل تغییر، بدون حدس از روی IP یا SIM. [INFERRED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- فهرست زبان‌های GL.iNet در منبع بررسی‌شده فارسی ندارد؛ پس ترجمه فارسی باید کار خود HomeNet باشد، نه اقتباس آماده. [CONFIRMED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- در LuCI کلاس زبان روی عنصر `<html>` امکان CSS اختصاصی زبان را می‌دهد و برای RTL پیشنهاد `direction: rtl` مطرح شده است. [REPORTED] https://forum.openwrt.org/t/how-to-translate-openwrt-luci-to-arabic/28752 (accessed 2026-12-26)
- یک تم LuCI پشتیبانی RTL بومی برای fa و ar و حالت خودکار/اجباری جهت را گزارش کرده است؛ این اثبات نمی‌کند تم پیش‌فرض ما RTL کامل دارد. [REPORTED] https://forum.openwrt.org/t/luci-theme-fluent-fluent-theme-for-openwrt/251341 (accessed 2026-12-26)
- الزام پیاده‌سازی: `lang="fa" dir="rtl"` و `lang="en" dir="ltr"` روی ریشه، با CSS منطقی (`margin-inline-start` و مشابه) به‌جای left/right ثابت. [INFERRED] https://forum.openwrt.org/t/how-to-translate-openwrt-luci-to-arabic/28752 (accessed 2026-12-26)
- IP، APN، SSID، رمز، IMEI/ICCID (در صورت نمایش) و نام باند باید `dir="ltr"` و bidi-isolated باشند تا در جمله فارسی جابه‌جا نشوند. [INFERRED] https://forum.openwrt.org/t/how-to-translate-openwrt-luci-to-arabic/28752 (accessed 2026-12-26)
- اعداد: در متن فارسی اعداد فارسی مجازند، اما در فیلدهای فنی (PIN/APN/IP/رمز) فقط رقم لاتین پذیرفته و نمایش داده شود. [INFERRED] https://forum.openwrt.org/t/how-to-translate-openwrt-luci-to-arabic/28752 (accessed 2026-12-26)
- آیکن «بعدی/قبلی» در RTL آینه شود، اما لوگو، نمودار سیگنال و ترتیب باندها آینه نشوند. [INFERRED] https://forum.openwrt.org/t/luci-theme-fluent-fluent-theme-for-openwrt/251341 (accessed 2026-12-26)
- همه رشته‌ها کلید ترجمه داشته باشند؛ متن فارسی hard-code در کامپوننت ممنوع و fallback گمشده باید در تست CI شکست بخورد. [INFERRED] https://git.vai-rice.space/amnezia-vpn/amnezia-openwrt-luci/src/commit/44fd0155ff7885bf1c5a5fbea22c7663bc193470/doc_gen/tutorials/i18n.md (accessed 2026-12-26)
- ترجمه‌های LuCI به‌صورت فایل‌های `po/` هر مؤلفه نگهداری می‌شوند و رشته‌های JS با `_()` علامت می‌خورند. [REPORTED] https://git.vai-rice.space/amnezia-vpn/amnezia-openwrt-luci/src/commit/44fd0155ff7885bf1c5a5fbea22c7663bc193470/doc_gen/tutorials/i18n.md (accessed 2026-12-26)

## ۶) گام ۲ — هشدار ایمنی و LAB_ONLY

متن پیشنهادی، کوتاه و بدون ترساندن بی‌مورد: [INFERRED]

> ⚠️ این نسخه آزمایشی (LAB) است. تنظیمات را فقط در محیط تست اعمال کنید. هنگام «اعمال» دستگاه را خاموش نکنید. رمز مدیر با رمز Wi-Fi فرق دارد و بازیابی رمز فراموش‌شده ممکن است فقط با ریست کارخانه ممکن باشد.

- ASUS می‌گوید اگر رمز ورود فراموش شود، ممکن است ریست و راه‌اندازی از ابتدا لازم شود. [CONFIRMED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)
- تا وقتی رمز مدیر تعیین نشده، هرکس در LAN می‌تواند به پنل بدون اعتبارنامه برسد؛ این خطر در راهنمای OpenWrt صریحاً هشدار داده شده است. [REPORTED] https://ramtin.zone/posts/openwrt-router-setup-for-beginners-internet-wifi-backup/ (accessed 2026-12-26)
- بنابراین قبل از تعیین رمز مدیر، WAN/مدیریت از راه دور و VPN نباید فعال شوند. [INFERRED] https://ramtin.zone/posts/openwrt-router-setup-for-beginners-internet-wifi-backup/ (accessed 2026-12-26)
- چک‌باکس تأیید فقط برای LAB و ریست/قفل باند باشد، نه برای هر گام؛ تأییدهای تکراری هشدارها را بی‌اثر می‌کنند. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- روش ریست فیزیکی، زمان نگه‌داشتن دکمه و رفتار LED در D5H-EA62 و X28 نامعلوم است و نباید از ASUS/OpenWrt کپی شود. [UNKNOWN] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)

## ۷) گام ۳ — رمز مدیر (Admin)

- GL.iNet می‌گوید رمز پیش‌فرض پنل وجود ندارد و کاربر باید رمز خودش را بسازد؛ حداقل آنجا ۵ نویسه است. [CONFIRMED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- حداقل ۵ نویسه برای HomeNet کافی نیست؛ حداقل پیشنهادی ۱۰ نویسه است و گزارش ثانویه ASUS نیز بیش از ۱۰ نویسه و ترکیب حروف/عدد/نماد را توصیه می‌کند. [REPORTED] https://routerblogs.com/asus-router-login/ (accessed 2026-12-26)
- فیلدها: رمز جدید + تکرار + نمایش/پنهان‌کردن + سنجش قدرت محلی؛ نام کاربری ثابت یا قابل انتخاب؟ برای D5H/X28 نامعلوم و تصمیم محصول لازم است. [UNKNOWN] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)
- رمز مدیر نباید با رمز Wi-Fi یا PIN سیم‌کارت یکی باشد؛ UI در صورت برابری هشدار سخت بدهد. [INFERRED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- رمزهای رایج/دنباله‌ای (`1234567890`، `qwertyuiop` و مشابه) رد شوند؛ این نمونه‌ها در گزارش توصیه ASUS آمده‌اند. [REPORTED] https://routerblogs.com/asus-router-login/ (accessed 2026-12-26)
- پس از تعیین رمز، نشست ویزارد باید احرازشده شود و ورود مجدد با همان رمز در تست پذیرش ثابت شود. [INFERRED] https://ramtin.zone/posts/openwrt-router-setup-for-beginners-internet-wifi-backup/ (accessed 2026-12-26)
- SSH/مدیریت راه دور در ویزارد روشن نشود؛ راهنمای OpenWrt محدودکردن SSH به LAN را پیشنهاد می‌کند. [REPORTED] https://itorakul.com.ua/en/openwrt-router/ (accessed 2026-12-26)
- هیچ رمز پیش‌فرض مشترک یا `admin/admin` در محصول نهایی پذیرفته نیست. [INFERRED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)

## ۸) گام ۴ — SIM و APN

### ۸٫۱ آنچه از مراجع می‌دانیم

- در OpenWrt ModemManager فقط `device` و `proto` اجباری‌اند و `apn`، `pincode`، نام کاربری/رمز، `iptype` و roaming اختیاری‌اند. [CONFIRMED] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
- همان منبع برای تعویض SIM گزینه initial EPS bearer با حالت network را برای بازنویسی APN قبلی مودم توضیح می‌دهد. [CONFIRMED] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
- در مسیر QMI، APN اپراتور، PIN در صورت نیاز، احراز هویت و نوع IP/PDP از کاربر گرفته و رابط به ناحیه فایروال `wan` افزوده می‌شود. [REPORTED] https://teklager.se/en/knowledge-base/openwrt-4g-wwan-configuration/ (accessed 2026-12-26)
- تعداد اسلات SIM، eSIM، پروتکل مودم (QMI/MBIM/سایر) و APN پیش‌فرض D5H-EA62 و X28 در این سند ثابت نشده است. [UNKNOWN] https://teklager.se/en/knowledge-base/openwrt-4g-wwan-configuration/ (accessed 2026-12-26)
- APN اپراتورهای ایران در این پژوهش بررسی/ثابت نشده؛ هیچ preset حدسی در UI گذاشته نشود. [UNKNOWN] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)

### ۸٫۲ جریان UX پیشنهادی

1. وضعیت تشخیص: «سیم‌کارت پیدا نشد / PIN لازم است / آماده / در حال ثبت در شبکه / متصل» با دکمه تلاش مجدد. [INFERRED] https://ten64doc.traverse.com.au/applications/cellular/ (accessed 2026-12-26)
2. اگر SIM آماده است: APN خودکار/خالی به‌عنوان گزینه اول، و «APN دستی» به‌صورت بازشونده. [INFERRED] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
3. فیلدهای دستی: APN، نام کاربری (اختیاری)، رمز (اختیاری)، نوع IP (`IPv4` پیش‌فرض / `IPv6` / `IPv4v6`). [INFERRED] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
4. `iptype` در ModemManager مقادیر `ipv4`، `ipv6` یا `ipv4v6` دارد و پیش‌فرضش `ipv4` است. [CONFIRMED] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
5. roaming پیش‌فرض خاموش و فقط با توضیح هزینه/تعرفه روشن شود. [INFERRED] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
6. اگر اینترنت سلولی برقرار نشد، کاربر بتواند با هشدار «بدون اینترنت ادامه بده» به Wi-Fi برسد و بعداً برگردد؛ ویزارد نباید بن‌بست شود. [INFERRED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)

### ۸٫۳ PIN و خطر قفل‌شدن

- PIN سیم‌کارت معمولاً ۴ تا ۸ رقم است و از اپراتور/ارائه‌دهنده گرفته می‌شود. [CONFIRMED] https://www.cisco.com/c/en/us/td/docs/routers/iot-antennas/cellular-pluggable-modules/b-cellular-pluggable-interface-module-configuration-guide/m-sim-cards-on-the-pim.html (accessed 2026-12-26)
- سه PIN اشتباه پیاپی می‌تواند SIM را مسدود کند و برای بازکردن، PUK اپراتور لازم شود. [CONFIRMED] https://www.cisco.com/c/en/us/td/docs/routers/iot-antennas/cellular-pluggable-modules/b-cellular-pluggable-interface-module-configuration-guide/m-sim-cards-on-the-pim.html (accessed 2026-12-26)
- ذخیره PIN اشتباه در کانفیگ خطرناک است، چون دستگاه در هر بوت دوباره آن را امتحان می‌کند و تلاش‌ها را تمام می‌کند. [CONFIRMED] https://infocenter.nokia.com/public/7705SARHM217R1A/topic/com.sarhm.interface_configuration/html/hm_cell_interfaces.html (accessed 2026-12-26)
- پس: فیلد PIN فقط وقتی SIM واقعاً قفل است دیده شود، هرگز retry خودکار نشود، و پس از یک خطا پیام «دوباره حدس نزنید» بیاید. [INFERRED] https://infocenter.nokia.com/public/7705SARHM217R1A/topic/com.sarhm.interface_configuration/html/hm_cell_interfaces.html (accessed 2026-12-26)
- تعداد تلاش باقی‌مانده فقط اگر مودم آن را قابل‌اعتماد گزارش می‌کند نمایش داده شود؛ در غیر این صورت نمایش داده نشود. [INFERRED] https://infocenter.nokia.com/public/7705SARHM217R1A/topic/com.sarhm.interface_configuration/html/hm_cell_interfaces.html (accessed 2026-12-26)
- PUK در ویزارد اول گرفته نشود؛ فقط راهنمای تماس با اپراتور نمایش داده شود. [INFERRED] https://www.cisco.com/c/en/us/td/docs/routers/iot-antennas/cellular-pluggable-modules/b-cellular-pluggable-interface-module-configuration-guide/m-sim-cards-on-the-pim.html (accessed 2026-12-26)

## ۹) گام ۵ — تست اتصال

- تست باید مرحله‌ای و قابل فهم باشد: ثبت در شبکه ← گرفتن IP ← DNS ← دسترسی اینترنت؛ شکست هر مرحله پیام جدا داشته باشد. [INFERRED] https://ten64doc.traverse.com.au/applications/cellular/ (accessed 2026-12-26)
- «ثبت در شبکه» به‌تنهایی به معنی جاری‌بودن داده اینترنت نیست. [REPORTED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)
- سیگنال با برچسب کیفی (ضعیف/متوسط/خوب) و در بخش جزئیات با RSRP/SINR نشان داده شود؛ آستانه عددی برای D5H/X28 نامعلوم است. [UNKNOWN] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)
- RSRP قدرت سیگنال و SINR کیفیت سیگنال را نشان می‌دهد. [REPORTED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)
- تست سرعت در ویزارد اول انجام نشود، چون روی SIM حجمی مصرف داده و نتیجه گمراه‌کننده دارد. [INFERRED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)

## ۱۰) گام ۶ — Wi-Fi

- ASUS در QIS نام یکتای SSID و رمز می‌گیرد، امکان تنظیم جدا 2.4/5 GHz دارد و حداقل رمز Wi-Fi را ۸ نویسه اعلام می‌کند. [CONFIRMED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)
- تعداد رادیو، باندها و پشتیبانی WPA3 در D5H-EA62 و X28 در این سند ثابت نشده؛ UI باید بر اساس capability گزارش‌شده دستگاه ساخته شود، نه فرض دو بانده. [UNKNOWN] https://itorakul.com.ua/en/openwrt-router/ (accessed 2026-12-26)
- راهنمای OpenWrt حالت WPA2-PSK/WPA3-SAE Mixed با CCMP و رمز حداقل ۱۲ نویسه را پیشنهاد می‌کند و TKIP را رد می‌کند. [REPORTED] https://itorakul.com.ua/en/openwrt-router/ (accessed 2026-12-26)
- حالت transition هم‌زمان WPA2 و WPA3 را با یک رمز می‌پذیرد و دستگاه قدیمی با WPA2 وصل می‌شود. [REPORTED] https://passwordgeneratorlab.com/guides/wpa2-vs-wpa3/ (accessed 2026-12-26)
- همان منبع هشدار می‌دهد در transition مهاجم هنوز می‌تواند سمت WPA2 را هدف بگیرد، پس رمز بلند لازم است. [REPORTED] https://passwordgeneratorlab.com/guides/wpa2-vs-wpa3/ (accessed 2026-12-26)
- رمز WPA2 باید ۸ تا ۶۳ نویسه ASCII قابل چاپ باشد. [REPORTED] https://privatepasswordgenerator.com/blog/strong-wi-fi-password/ (accessed 2026-12-26)
- پیش‌فرض پیشنهادی HomeNet: SSID خالی/قابل ویرایش با پیشنهاد غیرشخصی، رمز حداقل ۱۲ نویسه، WPA2/WPA3 mixed اگر رادیو پشتیبانی کند. [INFERRED] https://itorakul.com.ua/en/openwrt-router/ (accessed 2026-12-26)
- SSID نباید نام شخص، شماره خانه یا مدل دستگاه را لو بدهد؛ این توصیه در راهنمای امنیت Wi-Fi آمده است. [REPORTED] https://rondelgroup.com/secure-your-home-wifi.html (accessed 2026-12-26)
- WPS در ویزارد روشن نشود و گزینه‌ای هم برای روشن‌کردنش در این گام نباشد. [INFERRED] https://passwordgeneratorlab.com/guides/wpa2-vs-wpa3/ (accessed 2026-12-26)
- کد کشور/regulatory domain کانال و توان مجاز را تعیین می‌کند و باید مکان واقعی باشد. [REPORTED] https://vahac.com/blogs/openwrt-wifi-6-wifi-7-setup-guide/ (accessed 2026-12-26)
- کشور در ویزارد یا از انتخاب صریح کاربر بیاید یا پیش‌فرض مستند محصول باشد؛ حدس از روی زبان فارسی ممنوع است. [INFERRED] https://vahac.com/blogs/openwrt-wifi-6-wifi-7-setup-guide/ (accessed 2026-12-26)
- قبل از اعمال Wi-Fi هشدار داده شود که اتصال فعلی قطع و اتصال به SSID جدید لازم می‌شود. [INFERRED] https://rog.asus.com/my/support/faq/1057700/ (accessed 2026-12-26)
- در پایان، QR اتصال Wi-Fi فقط روی صفحه محلی و پس از احراز مدیر نشان داده شود، نه در لاگ/اشتراک‌گذاری. [INFERRED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)

## ۱۱) گام ۷ — قفل باند (Band Lock)، قابل تنظیم توسط کاربر، پیش‌فرض Auto

- قفل باند یعنی محدودکردن مودم به باند/باندهای انتخابی به‌جای انتخاب خودکار. [REPORTED] https://www.merobix.com/blog/what-is-cellular-band-locking-remote-gateway (accessed 2026-12-26)
- مودم در حالت خودکار پیوسته باند و سلول را بر اساس قواعد شبکه/اپراتور ارزیابی و انتخاب می‌کند. [REPORTED] https://www.merobix.com/blog/what-is-cellular-band-locking-remote-gateway (accessed 2026-12-26)
- هزینه قفل، از دست رفتن سازگاری است: اگر باند قفل‌شده خراب/حذف شود، مودم به گزینه دیگر برنمی‌گردد و ممکن است سرویس از دست برود. [REPORTED] https://www.merobix.com/blog/what-is-cellular-band-locking-remote-gateway (accessed 2026-12-26)
- مرجع TP-Link می‌گوید باند پیش‌فرض Auto است و انتخاب دستی وقتی باند بهینه نیست یا مدام عوض و باعث قطعی می‌شود، قابل امتحان است. [CONFIRMED] https://www.tp-link.com/en/support/faq/3099/?app=aginet (accessed 2026-12-26)
- همان مرجع هشدار می‌دهد باند پشتیبانی‌نشده توسط اپراتور می‌تواند به 3G یا بی‌سرویسی منجر شود. [CONFIRMED] https://www.tp-link.com/en/support/faq/3099/?app=aginet (accessed 2026-12-26)
- فهرست باندهای واقعی D5H-EA62 و X28 و دستور/رابط قفل آن‌ها نامعلوم است؛ هیچ شماره باندی در UI hard-code نشود. [UNKNOWN] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)
- دستورهای AT قفل باند بین سازنده‌ها یکسان نیستند و مقدار اشتباه می‌تواند سرویس را قطع کند. [REPORTED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)

طراحی UX: [INFERRED]

- در ویزارد فقط یک کارت جمع‌شده: «باند: خودکار (پیشنهادی)» + دکمه «تنظیم دستی (پیشرفته)».
- حالت دستی فقط باندهایی را نشان دهد که backend از capability/اسکن گزارش می‌کند، با وضعیت فعلی و سیگنال هر باند.
- انتخاب صفر باند ممنوع؛ انتخاب یک باند هشدار قوی‌تر از چند باند داشته باشد.
- قبل از اعمال: خلاصه «Auto ← B?/B?»، هشدار بی‌سرویسی، و دکمه بازگشت به Auto.
- پس از اعمال ناموفق/بی‌سرویسی، بازگشت خودکار به Auto پس از مهلت مشخص و قابل تست انجام شود.
- محدودیت دستی می‌تواند تجمیع حامل (CA) و سرعت اوج را کم کند. [REPORTED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)
- قفل باند با SIM-lock یا تغییر اپراتور یکی نیست و UI نباید این تصور را بسازد. [REPORTED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)

## ۱۲) گام ۸ — VPN و اشتراک (کاملاً اختیاری)

- GL.iNet از firmware v4.9 صفحه یکپارچه VPN Client Profile دارد که ورود به سرویس‌های یکپارچه یا آپلود دستی کانفیگ را ممکن می‌کند. [CONFIRMED] https://docs.gl-inet.com/router/en/4/interface_guide/vpn_client_profile/ (accessed 2026-12-26)
- همان منبع می‌گوید برای ارائه‌دهنده‌های دیگر می‌توان فایل کانفیگ را با Add Manually آپلود کرد. [CONFIRMED] https://docs.gl-inet.com/router/en/4/interface_guide/vpn_client_profile/ (accessed 2026-12-26)
- برای WireGuard در GL.iNet آپلود فایل‌هایی مثل conf/zip/tar/gz/txt گزارش شده است. [REPORTED] https://thevpnwired.com/how-to/routers/gl-inet-router-vpn (accessed 2026-12-26)
- Kill Switch در GL.iNet به‌عنوان قطع اینترنت LAN هنگام افت VPN برای جلوگیری از افشای IP واقعی توضیح داده شده است. [CONFIRMED] https://docs.gl-inet.com/router/en/4/interface_guide/vpn_client_profile/ (accessed 2026-12-26)

طراحی UX: [INFERRED]

- عنوان گام: «VPN (اختیاری)» با دو دکمه هم‌وزن «رد کردن» و «افزودن VPN»؛ دکمه رد کردن کوچک/پنهان نباشد.
- سه مسیر: «اشتراک دارم» (ورود/توکن)، «فایل کانفیگ دارم» (WireGuard/OpenVPN)، «بعداً».
- هیچ صفحه پرداخت، شمارش معکوس، یا ادعای «بدون VPN ناامن هستید» در ویزارد نباشد.
- اعتبارنامه/کلید خصوصی VPN هرگز در لاگ، پیش‌نمایش خلاصه یا export پشتیبانِ بدون رمز نیاید.
- Kill Switch پیش‌فرض خاموش در ویزارد باشد و روشن‌کردنش هشدار قطع کامل اینترنت هنگام افت VPN را نشان دهد.
- اگر VPN وصل نشد، ویزارد با وضعیت «VPN ناموفق، اینترنت مستقیم فعال» تمام شود، مگر کاربر صریحاً Kill Switch را روشن کرده باشد.
- پروتکل‌ها و توان رمزنگاری D5H-EA62/X28 نامعلوم‌اند؛ سرعت یا پشتیبانی قطعی وعده داده نشود. [UNKNOWN] https://docs.gl-inet.com/router/en/4/interface_guide/vpn_client_profile/ (accessed 2026-12-26)

## ۱۳) گام ۹ — بازبینی، اعمال اتمی و پایان

- خلاصه نهایی: زبان، SIM/APN (بدون PIN/رمز)، SSID و حالت امنیت (بدون رمز)، باند Auto/دستی، VPN روشن/خاموش. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- اعمال باید تراکنشی باشد: یا همه تنظیمات معتبر ذخیره شوند یا وضعیت قبلی سالم برگردد؛ اعمال نیمه‌کاره ممنوع. [INFERRED] https://ten64doc.traverse.com.au/applications/cellular/ (accessed 2026-12-26)
- در OpenWrt الگوی Save و سپس Save & Apply و بازبینی Pending Changes وجود دارد. [REPORTED] https://ten64doc.traverse.com.au/applications/cellular/ (accessed 2026-12-26)
- ترتیب اعمال پیشنهادی: رمز مدیر ← Wi-Fi ← APN/باند ← VPN ← علامت `first_run_done`. [INFERRED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- اگر برق/مرورگر وسط اعمال قطع شد، بوت بعدی یا ویزارد را از گام امن ادامه دهد یا به آخرین وضعیت سالم برگردد؛ هرگز پنل بدون رمز مدیر باز نشود. [INFERRED] https://ramtin.zone/posts/openwrt-router-setup-for-beginners-internet-wifi-backup/ (accessed 2026-12-26)
- صفحه پایان: وضعیت اینترنت، SSID، دکمه ورود به داشبورد، و یادآوری نگهداری رمز مدیر در جای امن. [INFERRED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)
- اجرای دوباره ویزارد از داشبورد ممکن باشد، اما رمز مدیر فعلی را بخواهد و تنظیمات موجود را پیش‌پر کند. [INFERRED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)
- ASUS می‌گوید QIS را بعداً هم می‌توان از گوشه بالای Web GUI دوباره اجرا کرد. [CONFIRMED] https://www.asus.com/fi/support/FAQ/1044663/ (accessed 2026-12-26)

## ۱۴) مدل داده و قرارداد backend (پیشنهادی، LAB)

```text
wizard_state: not_started | in_progress | applying | done | failed_recoverable
language: fa | en
admin_password_set: bool        # خود رمز هرگز در state نیاید
sim: {present, pin_required, apn_mode:auto|manual, apn, iptype, roaming}
wifi: {ssid, security:sae|sae-mixed|psk2, bands:[capability-driven]}
band_lock: {mode:auto|manual, bands:[] }   # پیش‌فرض auto
vpn: {mode:skipped|subscription|import, protocol, kill_switch:false}
```

- این مدل تصمیم طراحی است و نگاشت آن به UCI/کانفیگ واقعی D5H/X28 نامعلوم است. [UNKNOWN] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
- API باید capability-driven باشد: `GET /wizard/capabilities` شامل رادیوها، باندها، SIM و پروتکل‌های VPN گزارش‌شده. [INFERRED] https://itorakul.com.ua/en/openwrt-router/ (accessed 2026-12-26)
- اعتبارسنجی در backend تکرار شود؛ اعتبارسنجی فقط در مرورگر کافی نیست. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- خطاها کد ماشین‌خوان + کلید ترجمه داشته باشند، نه متن خام مودم/AT برای کاربر. [INFERRED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)
- همه عملیات مودم در LAB با mock/fixture انجام شود؛ هیچ AT command واقعی در این فاز ارسال نشود. [INFERRED] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)

## ۱۵) دسترس‌پذیری و کیفیت UX

- هر فیلد label واقعی، خطای متصل با `aria-describedby`، فوکوس قابل مشاهده و ترتیب Tab منطقی در RTL و LTR داشته باشد. [INFERRED] https://forum.openwrt.org/t/how-to-translate-openwrt-luci-to-arabic/28752 (accessed 2026-12-26)
- خطا فقط با رنگ نشان داده نشود؛ آیکن + متن فارسی/انگلیسی لازم است. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- در موبایل، دکمه اصلی پایین صفحه ثابت و هدف لمسی حداقل ۴۴px باشد. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)
- تایمر/اسپینر بدون پیام نماند: «در حال ثبت در شبکه…» با زمان سپری‌شده و امکان لغو امن. [INFERRED] https://ten64doc.traverse.com.au/applications/cellular/ (accessed 2026-12-26)
- متن هشدارها کوتاه، مشخص و عملی باشد: چه اتفاقی، چه پیامدی، چه کاری. [INFERRED] https://www.cisco.com/c/en/us/td/docs/routers/iot-antennas/cellular-pluggable-modules/b-cellular-pluggable-interface-module-configuration-guide/m-sim-cards-on-the-pim.html (accessed 2026-12-26)

## ۱۶) ماتریس تست LAB (بدون سخت‌افزار)

| سناریو | انتظار |
|---|---|
| اولین بوت mock | ویزارد اجباری، زبان اول، داشبورد قفل |
| تعویض fa↔en وسط گام | ورودی حفظ، جهت و چیدمان درست، فیلد فنی LTR |
| رمز مدیر کوتاه/تکراری/برابر Wi-Fi | رد با پیام مشخص |
| SIM غایب | پیام روشن + ادامه بدون اینترنت ممکن |
| PIN اشتباه mock | فقط یک تلاش، بدون retry خودکار، هشدار PUK |
| APN دستی نامعتبر | خطای فیلد، بدون اعمال |
| Wi-Fi قطع اتصال | هشدار قبل از اعمال + راهنمای اتصال مجدد |
| باند دستی بی‌سرویس mock | بازگشت خودکار به Auto |
| VPN رد شود | پایان موفق بدون VPN و بدون upsell |
| VPN ناموفق + Kill Switch خاموش | اینترنت مستقیم با هشدار وضعیت |
| قطع مرورگر وسط اعمال | بازیابی امن، پنل بدون رمز باز نشود |
| اجرای دوباره ویزارد | نیازمند رمز مدیر، مقادیر پیش‌پر، رمزها خالی |

- این ماتریس تست طراحی است و روی D5H-EA62/X28 اجرا نشده است. [INFERRED] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)

## ۱۷) وظایف کدنویس با معیار پذیرش

### T1 — اسکلت ویزارد و ماشین حالت
- گام‌های ۱ تا ۹، پیشرفت، بازگشت، قفل داشبورد تا `done`.
- پذیرش: تست E2E mock هر ۹ گام را طی کند؛ refresh وسط گام ورودی غیررمز را حفظ کند؛ URL مستقیم داشبورد قبل از پایان به ویزارد برگردد.

### T2 — i18n و RTL کامل
- کاتالوگ fa/en برای همه رشته‌ها، `dir/lang` پویا، CSS منطقی، bidi isolation فیلدهای فنی.
- پذیرش: تست snapshot هر گام در fa و en؛ CI روی کلید گمشده fail شود؛ هیچ متن hard-code در کامپوننت نباشد.

### T3 — رمز مدیر امن
- حداقل ۱۰ نویسه، رد رمز رایج و برابری با Wi-Fi/PIN، نمایش/پنهان، بدون لاگ رمز.
- پذیرش: تست واحد اعتبارسنجی + جست‌وجوی لاگ mock برای رمز تست و نیافتن آن؛ ورود مجدد پس از پایان موفق باشد.

### T4 — SIM/APN با mock مودم
- حالت‌های غایب/PIN/آماده/ثبت/متصل، APN خودکار و دستی، `iptype` و roaming.
- پذیرش: PIN اشتباه دقیقاً یک بار ارسال شود؛ APN خالی در حالت خودکار مجاز و در دستی نامعتبر باشد؛ ادامه بدون اینترنت کار کند.

### T5 — Wi-Fi capability-driven
- SSID و رمز حداقل ۱۲، امنیت بر اساس capability، هشدار قطع اتصال، QR محلی پس از احراز.
- پذیرش: mock تک‌رادیو و دو‌رادیو هر دو درست رندر شوند؛ رمز ۸–۱۱ نویسه با پیام «حداقل ۱۲» رد شود؛ TKIP/WEP/WPS در UI نباشد.

### T6 — قفل باند Auto-default
- کارت جمع‌شده Auto، حالت دستی پیشرفته، هشدار بی‌سرویسی، بازگشت خودکار به Auto.
- پذیرش: پیش‌فرض همیشه `auto` باشد؛ صفر باند رد شود؛ mock بی‌سرویسی در مهلت مقرر به Auto برگردد و رویداد ثبت شود.

### T7 — VPN اختیاری
- رد کردن هم‌وزن، مسیر اشتراک و import، Kill Switch با هشدار و پیش‌فرض خاموش.
- پذیرش: مسیر skip بدون هیچ درخواست شبکه/پرداخت به پایان برسد؛ کانفیگ نامعتبر خطای قابل فهم بدهد؛ کلید خصوصی در لاگ/خلاصه نیاید.

### T8 — اعمال اتمی و بازیابی
- تراکنش اعمال، `first_run_done` فقط در پایان، بازیابی از قطع مرورگر/برق شبیه‌سازی‌شده.
- پذیرش: تزریق خطا در هر مرحله یا وضعیت سالم قبلی یا ادامه امن بدهد؛ در هیچ حالت پنل بدون رمز مدیر باز نشود.

### T9 — دسترس‌پذیری و موبایل
- label/aria، فوکوس، خطای غیررنگی، چیدمان موبایل RTL/LTR.
- پذیرش: پیمایش کامل فقط با صفحه‌کلید؛ axe یا معادل آن خطای بحرانی نداشته باشد؛ اسکرین‌شات 360px بدون هم‌پوشانی باشد.

## ۱۸) ناشناخته‌ها و دروازه‌های قبل از سخت‌افزار

- IP/SSID/رمز برچسب، دکمه ریست و LED در D5H-EA62 و X28: [UNKNOWN] https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/ (accessed 2026-12-26)
- تعداد SIM، پروتکل مودم، باندهای پشتیبانی‌شده و رابط قفل باند هر دو دستگاه: [UNKNOWN] https://laptopjudge.com/what-is-lte-band-locking/ (accessed 2026-12-26)
- رادیوهای Wi-Fi، WPA3، کد کشور و توان مجاز هر دو دستگاه: [UNKNOWN] https://itorakul.com.ua/en/openwrt-router/ (accessed 2026-12-26)
- APN/preset اپراتورهای هدف و رفتار roaming: [UNKNOWN] https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409 (accessed 2026-12-26)
- مدل اشتراک VPN، ارائه‌دهنده و الزام حساب کاربری: [UNKNOWN] https://docs.gl-inet.com/router/en/4/interface_guide/vpn_client_profile/ (accessed 2026-12-26)
- منبع معتبر WRTPro و ارتباط آن با این پروژه: [UNKNOWN] https://portal.pcwrt.com/forums/topic/router-initial-setup/ (accessed 2026-12-26)
- هیچ‌یک از این ناشناخته‌ها با حدس پر نشود؛ هرکدام نیازمند سند/شواهد جداگانه و تأیید LAB است. [INFERRED] https://www.asus.com/support/faq/1057700/ (accessed 2026-12-26)

## ۱۹) منابع

همه منابع زیر در 2026-12-26 دسترسی شده‌اند:

1. GL.iNet First Time Setup — https://docs.gl-inet.com/en/3/setup/mini_router/first_time_setup/
2. GL.iNet VPN Client Profile — https://docs.gl-inet.com/router/en/4/interface_guide/vpn_client_profile/
3. ASUS QIS (Web GUI) — https://www.asus.com/fi/support/FAQ/1044663/
4. ASUS ExpertWiFi QIS — https://www.asus.com/support/faq/1051007/
5. ASUSWRT 6.0 Setup — https://www.asus.com/support/faq/1057700/
6. OpenWrt ModemManager README — https://git-03.infra.openwrt.org/feed/packages/tree/net/modemmanager/README.md?id=5d1701add598a29868d1f2f0cc70744dcb971409
7. OpenWrt LuCI RTL forum — https://forum.openwrt.org/t/how-to-translate-openwrt-luci-to-arabic/28752
8. TP-Link manual 4G band — https://www.tp-link.com/en/support/faq/3099/?app=aginet
9. Cisco SIM PIN/PUK — https://www.cisco.com/c/en/us/td/docs/routers/iot-antennas/cellular-pluggable-modules/b-cellular-pluggable-interface-module-configuration-guide/m-sim-cards-on-the-pim.html
10. Nokia SIM security — https://infocenter.nokia.com/public/7705SARHM217R1A/topic/com.sarhm.interface_configuration/html/hm_cell_interfaces.html

> پایان سند — `LAB_ONLY`، فقط D5H-EA62 و ZLT X28، بدون تماس با سخت‌افزار.
