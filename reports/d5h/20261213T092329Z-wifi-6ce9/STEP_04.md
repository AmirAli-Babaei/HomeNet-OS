# مرحله ۴ • پژوهش دستگاه و معماری پروژه‌ها

تاریخ دسترسی ۲۰۲۶-۱۲-۱۳ تهران. داده‌های ناشر و پروژه **REPORTED**، تحلیل و طراحی **INFERRED** و انطباق دقیق همهٔ موارد با برد EA62 و build فعلی **UNKNOWN** است. فقط منابع عمومی خوانده شدند. کد مرجع وارد نمونه نشد. شاخه‌های متحرک ممکن است بعداً تغییر کنند. شناسهٔ commit رأس شاخه‌ها در پاسخ قابل استناد نبود. نسخهٔ بسته لزوماً نسخهٔ نصب‌شده یا محتوای همان لحظهٔ شاخهٔ دیگر نیست.

## دستگاه، چیپ و اپراتور

- W1 معادل W02 قدیمی است. [GP Classic، بخش D5H](https://www.greenpacket.com/smart-devices/gp-classic) سکوی T750 و دو حالت 4×4 یا 2×2 را توصیف می‌کند. جست‌وجوی EA62 در متن صفحه نتیجه نداد. مشخصات سایر محصولات همان صفحه به D5H نسبت داده نشد.
- W2 معادل W01 قدیمی است. [سری D5H](https://www.greenpacket.com/smart-devices/5g) از اتصال سیمی و سلولی، Wi-Fi 6، پشتیبانی ارتباطی دوکاناله و 2NR CA نام می‌برد. تعداد مسیرهای سیمی مستقل، رفتار تغییر مسیر، نوع تجمیع، نقش پورت و روش بازیابی سیستم از این توصیف درنمی‌آید.
- W3 [گزارش سازنده در ۱۷ ژوئن ۲۰۲۱](https://www.greenpacket.com/our-news/green-packets-5g-cpe-devices-now-supports-2nr-carrier-aggregation-extending-sub6-ghz-spectrum-coverage) انتساب T750 و آزمایش 2NR CA را در سطح محصولات D5H و دیگر CPEها تقویت می‌کند. ترکیب فعال باند و نسخهٔ اپراتوری گزارش نشده است.
- W4 [مشخصات T750 از MediaTek](https://www.mediatek.com/products/5g-broadband/mediatek-t750) به MT6890، چهار Cortex-A55 تا ۲ GHz، LPDDR4x و گزینه‌های SPI و eMMC 5.1 و ONFI اشاره می‌کند. دو رابط SGMII با نرخ ۲٫۵ گیگابیت برای اتصال سوئیچ بیرونی شرح داده شده است. این داده برای انتخاب نوع حافظهٔ نصب‌شده، ظرفیت فیزیکی، نقشهٔ پارتیشن یا شمار پورت‌های بدنه کافی نیست.
- [معرفی سرویس e&](https://www.eand.ae/en/c/support/home/home-wireless/overview-and-benefits.html) و [راهنمای استفاده](https://www.eand.ae/en/c/support/home/home-wireless/usage.html) به زمینهٔ سرویس مربوط‌اند. [صفحهٔ ارتباط سازنده](https://www.greenpacket.com/contact-us) راه پیگیری مدارک است. هیچ درخواستی ارسال نشد. در منابع بازشده و جست‌وجوی عمومی نام دقیق EA62 همراه با Etisalat، firmware و recovery سند رسمی منطبق با بازبینی برد و نسخه به دست نیامد. جست‌وجوی بیرونی به نام عمومی محصول و پروژه محدود شد.
- [فهرست دستگاه‌های OpenWrt](https://openwrt.org/supported_devices) در ابزار دسترسی نداد. [انتخابگر تصویر](https://firmware-selector.openwrt.org/) فقط فرم عمومی در نمای ابزار نشان داد. جست‌وجوی نام مدل در وب‌سایت و مخزن OpenWrt نیز شناسهٔ هدف معتبر نداد. از محدودیت جست‌وجو نمی‌توان نبود پشتیبانی در تمام نسخه‌ها را نتیجه گرفت.

## تصمیم معماری

**INFERRED** مرز پیشنهادی شامل ورودی فقط‌خواندنی دستگاه، مدل وضعیت لینک، انتخاب سیاست جریان و نمایش نتیجه است. نمونه هیچ مرحله‌ای برای نصب قاعده در سیستم‌عامل ندارد. [راهنمای RPDB لینوکس](https://man7.org/linux/man-pages/man8/ip-rule.8.html) ترتیب اولویت قواعد و گزینش جدول را توضیح می‌دهد. در نمونه رتبهٔ قاعده، رتبهٔ گروه مسیر و وزن در گروه سه متغیر مستقل‌اند. منع صریح پیش از انتخاب مسیر اعمال می‌شود. در مدل فعلی ترجیح صریح یک قاعدهٔ سازگار می‌تواند انتخاب پیش‌فرض گروه را تغییر دهد. نگاشت دقیق این قرارداد به جدول واقعی و بازبینی مجوزها کار بعدی است.

**INFERRED** ترکیب مستقیم وابستگی‌های iptables در نسخهٔ بررسی‌شدهٔ mwan3 با fw4 و nft در pbr پیش از تعیین مسئول جدول، mark، ترتیب، خانواده‌های IP و نسل قواعد قابل اعتماد نیست. یک موتور تصمیم واحد برای آزمایش انتخاب شد. برای شبیه‌سازی، دسته‌بندی نمادین کاربر و مقصد از نیاز به ترافیک واقعی می‌کاهد. هیچ تشخیص خودکار برنامه یا پیاده‌سازی VPN و DNS ایجاد نشده است.

**INFERRED** اولویت مطالعه و بازسازی رفتاری با LuCI برای نمایش، mwan3 برای گروه مسیر و Linux MPTCP برای مرزهای ظرفیت است. collectd الگوی قرارداد سنجه و SQM الگوی بررسی تأخیر است. افزودن بازرسی بسته یا سرویس وابسته به همتا فعلاً نیاز به کاربرد مستند و سنجش هزینه، مجوز و حریم خصوصی دارد. در [ماتریس پروژه‌ها](PROJECTS.csv) وابستگی‌ها نمونه‌های مهم‌اند. بررسی مجوز در سطح metadata است و اجازهٔ توزیع یک ترکیب نهایی را تعیین نمی‌کند.

### OpenWrt

**REPORTED** • main • commit UNKNOWN • GPL-2.0-only برای هستهٔ پروژه، بسته‌ها جدا • [مرجع 1](https://raw.githubusercontent.com/openwrt/openwrt/main/README.md)، [مرجع 2](https://raw.githubusercontent.com/openwrt/openwrt/main/COPYING)

چارچوب ساخت هدف و مدیریت بسته و فایل‌سیستم. وابستگی‌ها و منابع مورد توجه شامل هدف پشتیبانی‌شده، هسته و درایور، فضای تصویر و RAM است.

**INFERRED** مزیت اصلی تفکیک سرویس از تصویر و بسته‌بندی ماژولار است. محدودیت‌های مهم شامل نیاز به تعریف برد و مسیر بازگشت است. کاربرد آزمایشگاهی مورد بررسی شامل قرارداد ورودی جدا از UI، مدل عمومی قابل اجرا در میزبان مستقل، ساخت تصویر انجام نشد است.

### LuCI

**REPORTED** • master • luci-mod-status release 4 • commit UNKNOWN • Apache-2.0 طبق مخزن، اجزا جدا • [مرجع 1](https://github.com/openwrt/luci)، [مرجع 2](https://raw.githubusercontent.com/openwrt/luci/master/modules/luci-mod-status/htdocs/luci-static/resources/view/status/index.js)، [مرجع 3](https://raw.githubusercontent.com/openwrt/luci/master/modules/luci-mod-status/Makefile)

نمای وضعیت با بارگذاری اجزا، render و حذف handler ذخیره. وابستگی‌ها و منابع مورد توجه شامل luci-base، libiwinfo، rpcd-mod-iwinfo، حافظه سرویس وب و مرورگر است.

**INFERRED** مزیت اصلی فصل مشترک نمایش و جمع‌آوری است. محدودیت‌های مهم شامل وابستگی RPC و schema دستگاه، نقش کاربر است. کاربرد آزمایشگاهی مورد بررسی شامل نمای محلی بدون عملیات، آزمایش داده غایب و کهنه و دیدپذیری منو است.

### mwan3

**REPORTED** • master • 2.12.5-1 • commit UNKNOWN • GPL-2.0 طبق بسته • [مرجع 1](https://raw.githubusercontent.com/openwrt/packages/master/net/mwan3/Makefile)، [مرجع 2](https://raw.githubusercontent.com/openwrt/packages/master/net/mwan3/files/etc/config/mwan3)، [مرجع 3](https://raw.githubusercontent.com/openwrt/packages/master/net/mwan3/files/usr/sbin/mwan3track)

interface، member با metric و weight، policy و rule، ردیابی وضعیت هر رابط. وابستگی‌ها و منابع مورد توجه شامل ipset، iptables، ماژول‌های conntrack، rpcd، چند uplink قابل تشخیص است.

**INFERRED** مزیت اصلی ترکیب اولویت و سهم توزیع است. محدودیت‌های مهم شامل ناهمگونی نسل فایروال، حالت اتصال، بازیابی اینترنت با بازگشت حامل فرق دارد است. کاربرد آزمایشگاهی مورد بررسی شامل انتخاب در نخستین گروه سالم، وزن پایدار جریان و ساعت افت، بدون ادعای تطابق الگوریتم است.

### pbr

**REPORTED** • master • 1.2.4-2 • commit UNKNOWN • AGPL-3.0-or-later • [مرجع 1](https://raw.githubusercontent.com/openwrt/packages/master/net/pbr/Makefile)، [مرجع 2](https://raw.githubusercontent.com/openwrt/packages/master/net/pbr/files/lib/pbr/nft.uc)

سرویس سیاست و ماژول تولید قواعد، مجموعه‌های nft و حل نام. وابستگی‌ها و منابع مورد توجه شامل OpenWrt 23.05+، fw4، ucode، ubus، nftables-json، حافظه مجموعه‌های آدرس است.

**INFERRED** مزیت اصلی طبقه‌بندی قابل ترکیب سرویس و مقصد است. محدودیت‌های مهم شامل تغییر مقصد، کش DNS، همپوشانی سیاست و mark است. کاربرد آزمایشگاهی مورد بررسی شامل برچسب نمادین realm و کاربر و سرویس، تعارض با منع محافظه‌کارانه، بدون اعمال قواعد است.

### Linux MPTCP

**REPORTED** • master • RFC 8684 • commit UNKNOWN • GPL-2.0 WITH Linux-syscall-note در COPYING، sched.c تحت GPL-2.0، RFC تحت شرایط IETF • [مرجع 1](https://docs.kernel.org/networking/mptcp.html)، [مرجع 2](https://www.rfc-editor.org/rfc/rfc8684.html)، [مرجع 3](https://raw.githubusercontent.com/torvalds/linux/master/net/mptcp/sched.c)، [مرجع 4](https://raw.githubusercontent.com/torvalds/linux/master/COPYING)

مدیر مسیر و زمان‌بند زیرجریان‌های TCP. وابستگی‌ها و منابع مورد توجه شامل هستهٔ سازگار، چند مسیر، همتای MPTCP و حافظه بازچینی است.

**INFERRED** مزیت اصلی تفکیک اتصال کاربرد از مسیرهای حامل است. محدودیت‌های مهم شامل تفاوت RTT، ازدحام مشترک و بازگشت به TCP عادی است. کاربرد آزمایشگاهی مورد بررسی شامل کران ظرفیت با همتا و بدون همتا، بازسازی پروتکل انجام نشده است.

### OpenMPTCProuter

**REPORTED** • develop README • commit UNKNOWN • GPL-3.0 طبق مخزن اصلی، VPS جدا • [مرجع 1](https://github.com/Ysurac/openmptcprouter)، [مرجع 2](https://raw.githubusercontent.com/Ysurac/openmptcprouter/develop/README.md)

روتر مبتنی بر OpenWrt، چند مسیر و انتهای مقابل روی VPS. وابستگی‌ها و منابع مورد توجه شامل روتر، چند uplink، CPU برای تونل و رمز، پهنای باند سمت سرور است.

**INFERRED** مزیت اصلی جداسازی لینک‌های محلی از مقصد نهایی است. محدودیت‌های مهم شامل هزینه و اعتماد به VPS، تأخیر و گلوگاه مشترک است. کاربرد آزمایشگاهی مورد بررسی شامل محدودکننده peer، قطع هر مسیر و تفکیک بار چندجریان از کران تک‌جریان، بدون VPS است.

### sqm-scripts / CAKE

**REPORTED** • 1.8.0-1 • 77cf89e82ced9b215cc02f64fd471f5278b7d031 • GPL-2.0-only برای بسته، کد هسته جدا • [مرجع 1](https://raw.githubusercontent.com/openwrt/packages/master/net/sqm-scripts/Makefile)، [مرجع 2](https://man7.org/linux/man-pages/man8/tc-cake.8.html)، [مرجع 3](https://www.rfc-editor.org/rfc/rfc8290.html)

پیکربندی صف و شکل‌دهی، تفکیک جریان و رده. وابستگی‌ها و منابع مورد توجه شامل tc، ip، kmod-sched-cake، kmod-ifb، nftables، CPU کافی در نرخ هدف است.

**INFERRED** مزیت اصلی هدف‌گذاری تأخیر زیر بار است. محدودیت‌های مهم شامل نرخ متغیر سلولی، سربار، تداخل offload، نیاز به اندازه‌گیری است. کاربرد آزمایشگاهی مورد بررسی شامل مدل صف ثابت و تأخیر یک‌طرف صف، آزمون نرخ و اتلاف، بدون اجرای CAKE است.

### collectd

**REPORTED** • master package 5.12.1-1 • commit UNKNOWN • MIT و GPL-2.0-or-later طبق بسته، افزونه‌ها جدا • [مرجع 1](https://raw.githubusercontent.com/openwrt/packages/master/utils/collectd/Makefile)، [مرجع 2](https://github.com/collectd/collectd)

گردآورنده با افزونه‌های ورودی و خروجی قابل انتخاب. وابستگی‌ها و منابع مورد توجه شامل کتابخانه‌های هر افزونه، دسترسی به سنجه، RAM و بودجه ذخیره است.

**INFERRED** مزیت اصلی جداسازی گردآوری از نمایش و مقصد است. محدودیت‌های مهم شامل هزینه نمونه‌برداری و نگهداری تاریخچه، حریم داده است. کاربرد آزمایشگاهی مورد بررسی شامل نمونهٔ محلی CPU و حافظه با قرارداد تازگی، بدون سرویس پایش زنده است.

### nDPI

**REPORTED** • dev • commit UNKNOWN • LGPLv3 هسته، اجزای dual-license تابع کاربرد و شرایط جدا • [مرجع 1](https://raw.githubusercontent.com/ntop/nDPI/dev/README.md)، [مرجع 2](https://raw.githubusercontent.com/ntop/nDPI/dev/README.license.md)

کتابخانه تشخیص پروتکل و تحلیلگرهای مجزا. وابستگی‌ها و منابع مورد توجه شامل هزینه CPU هر بسته و RAM هر جریان، ابزار ساخت و libpcap برای نمونه‌ها است.

**INFERRED** مزیت اصلی رده‌بندی غنی‌تر از شمارهٔ پورت است. محدودیت‌های مهم شامل حریم خصوصی، رمزنگاری، خطای تشخیص و مجوز اجزا است. کاربرد آزمایشگاهی مورد بررسی شامل فقط برچسب نمادین سرویس و آزمون قواعد، بدون دریافت یا بررسی بسته و بدون DPI است.
