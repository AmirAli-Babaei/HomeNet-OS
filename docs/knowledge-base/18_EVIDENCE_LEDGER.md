# 18 · دفتر شواهد

HomeNet OS　|　2026-12-12　|　LAB_ONLY

## قواعد ثبت

ترتیب داوری از F002 §§۳–۴ گرفته شد. مالک دامنه را تعیین می‌کند. رفتار برد به شاهد برد احتیاج دارد. در ادعای فنی، ابتدا شاهد مستقیم نسخه، سپس منبع و آزمون معتبر، سپس مستند پروژه، روایت و استنتاج بررسی شود. در هر بخش عنوان وضعیت به تمام ردیف‌های آن بخش تا برچسب بعدی تسری دارد. شناسه F به [فهرست فایل‌ها](sources.csv)، C به سند ۰۳ و W به منابع زیر ارجاع می‌دهد.

| برچسب | معنی عملی |
|---|---|
| CONFIRMED-EXACT | آزمون با دستگاه، PCB و نسخه قابل شناسایی. در این بررسی صفر مورد |
| SOURCE-VERIFIED | دیده‌شده در فایل، تصویر، متن فنی معتبر یا نتیجه آزمون مشخص، فقط همان دامنه |
| PROJECT-DOCUMENTED | تصمیم یا گزاره ثبت‌شده پروژه |
| REPORTED | روایت مالک، نتیجه نقل‌شده یا آزمایش منتشرشده ثالث |
| RELATED-MODEL | خانواده یا برد مرتبط |
| INFERRED | نتیجه تحلیلی مشروط |
| PROPOSED | طرح یا آزمون اجرا نشده |
| UNKNOWN | شاهد کافی وجود ندارد |
| BLOCKED | مانع مشخص |
| SUPERSEDED | گزاره با شاهد جدیدتر جایگزین شده |

در اسناد قدیمی CONFIRMED بدون revision مستقیم به CONFIRMED-EXACT تبدیل نمی‌شود. STRONGLY_SUPPORTED به سطح منبع و دامنه قابل مشاهده تفکیک می‌شود. طبقه‌های U، A، H در F220 در این گزارش همگی روایت تاریخی‌اند. P پیشنهاد و D محاسبه است.

## دفتر ادعاها

| کلید | گزاره محدود | وضعیت | منبع و حد |
|---|---|---|---|
| E01 | وضعیت LAB_ONLY تغییر نکرده | PROJECT-DOCUMENTED | F029، F041، F052، F066 |
| E02 | هویت صفحه و نسخه 130.4249.401.051 | SOURCE-VERIFIED | F357، نسخه UI در یک زمان |
| E03 | Super Admin برای دو دستگاه | REPORTED | C08، F002 §۵، دسترسی فعلی نامعلوم |
| E04 | ۱۱ JS یکتا و ۷ مشترک | SOURCE-VERIFIED | F221–264، مقایسه بایتی |
| E05 | نمایش نقش و Visibility | SOURCE-VERIFIED | F225 و F367، مجوز backend نامعلوم |
| E06 | مشاهده پاسخ PLMN | SOURCE-VERIFIED | F370 و F374–376، بدون گواه ماندگاری |
| E07 | SSH فعال در config و آزمون ناموفق | SOURCE-VERIFIED | F363 و F377، لایه‌های جدا |
| E08 | تکرار عدم اتصال بعد از reboot | REPORTED | F071، C12، بدون زمان‌بندی کامل |
| E09 | T750 در سری D5H | RELATED-MODEL | W5–6 و F070، PCB مجهول |
| E10 | حرارت و سرعت‌های شهریور | REPORTED | F220:56–189، فاقد فایل خام |
| E11 | قطع DSL و بازگشت PPP | SOURCE-VERIFIED | F218:27–52، F213–215 |
| E12 | آرشیو جدید یک سند افزوده دارد | SOURCE-VERIFIED | F001 با F211 و F212، F032 |
| E13 | انتشار X28 و شناسه | SOURCE-VERIFIED | W1، چک‌اوت محلی انجام نشد |
| E14 | کارکرد X28 و تفاوت Pro | REPORTED | W2–4 و F043، فقط نمونه‌های جامعه |
| E15 | پشتیبانی هم‌زمان سه WAN | UNKNOWN | F033 §۳۵، نگاشت برد لازم |
| E16 | تجمیع با MPTCP نیازمند دو سر سازگار | SOURCE-VERIFIED | W7، هیچ اثباتی برای سه برد نیست |
| E17 | Firmware و Recovery مستقل بردها | BLOCKED | F013، F048، F072، W2 |
| E18 | خروجی قدیمی v1.1.1 | SUPERSEDED | F033:44 در برابر W1 و F035 |
| E19 | سیاست مشترک با adapter مجزا | PROJECT-DOCUMENTED | F002 §۵ و F033 §۱۹ |
| E20 | تفکیک مسیر و انتخاب موتور | PROPOSED | سندهای ۱۲ تا ۱۵ |
| E21 | بسته کامل محصول در RAR نیست | INFERRED | فهرست F003–210، دامنه فقط همین ورودی |
| E22 | خطر افشای نشست و رمزها | SOURCE-VERIFIED | F342، F365، F368، بدون بازنشر مقدار |
| Q1 | چهار آزمون Mock روی میزبان | SOURCE-VERIFIED | F074، F080 و سند ۲۷، بدون تست برد |

## منابع وب • بازبینی جزئی ۱۲ دسامبر ۲۰۲۶

- W1 [README](https://github.com/mralinp/zlt-x28-openwrt)، [Releases](https://github.com/mralinp/zlt-x28-openwrt/releases)، [commit](https://github.com/mralinp/zlt-x28-openwrt/commit/6a0e08a437d687cdacf59195f2d655d0de3b7393)
- W2 [STATUS](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/STATUS.md) بخش‌های Working و Open or unproven. صفحه حاوی اطلاعات چند نسخه است.
- W3 [TESTING](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/TESTING.md) آزمون‌های ۳۱، ۳۷، ۳۹، ۴۱–۵۳ و مشاهدات بعدی
- W4 [HARDWARE](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/HARDWARE.md) بخش RAM و Flash، [BUILD](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/BUILD.md) جدول userspace/vendor
- W5 [Green Packet](https://www.greenpacket.com/smart-devices/5g) بخش D5H، [GP Classic](https://www.greenpacket.com/smart-devices/gp-classic)
- W6 [MediaTek T750](https://www.mediatek.com/products/5g-broadband/mediatek-t750) حوزه SoC
- W7 [RFC 8684](https://www.rfc-editor.org/rfc/rfc8684.html)، [MPTCP Linux](https://www.mptcp.dev/)، [مستند Kernel](https://docs.kernel.org/networking/mptcp.html)
- W8 [بسته mwan3](https://openwrt.org/packages/pkgdata/mwan3)، [راهنمای نوع غیررسمی nft](https://openwrt.org/docs/guide-user/network/wan/multiwan/mwan3-nft) فقط برای مفاهیم Sticky، بدون تعمیم به fw3
- W9 [OpenMPTCProuter](https://www.openmptcprouter.com/) و [درخت پروژه](https://github.com/Ysurac/openmptcprouter)
- W10 [D-Link A3](https://github.com/Mr-JoE1/openwrt-mt6890)، [شرح v3.2.3](https://github.com/Mr-JoE1/openwrt-mt6890/blob/main/docs/RELEASE-v3.2.3.md)
- W11 [کانال‌های رسمی OpenWrt](https://downloads.openwrt.org/)

برای هر شاهد تازه، تاریخ و منطقه زمانی، مدل و revision، نسخه، ابزار، محیط، شناسه آزمون، نتیجه مثبت یا منفی، محل دقیق، هش، حدود و صاحب بازبینی ثبت شود. لینک‌های main متغیرند. شواهد خام حاوی هویت یا داده اپراتور در Git قرار نگیرند.

---

[00 · راهنمای ورود](00_MASTER_README.md) · [26 · تعارض‌ها و اصلاحات](26_CONFLICTS.md) · [27 · گزارش نهایی و کنترل کیفیت](27_QA_AND_FINAL_REPORT.md) · [19 · ثبت تصمیم‌ها و ADRها](19_DECISION_LOG.md)
