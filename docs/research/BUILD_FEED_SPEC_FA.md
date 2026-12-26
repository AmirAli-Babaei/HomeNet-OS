# مشخصات سیستم ساخت HomeNet OS: فید OpenWrt و ImageBuilder

> **برچسب کلی سند: `LAB_ONLY`**
> **دامنه سخت‌افزاری: فقط GreenPacket D5H-EA62 (`D5H`) و ZLT X28 (`X28`)**
> **وضعیت: مشخصات پژوهشی/آزمایشگاهی؛ مجوز فلش، انتشار عمومی یا استفاده تولیدی نیست.**
> **زبان سند: فارسی؛ نام بسته‌ها، متغیرها و فرمان‌ها عمداً لاتین می‌مانند.**

## ۰. قرارداد برچسب‌گذاری شواهد

در سراسر سند از این برچسب‌ها استفاده می‌شود:

- `[تأییدشده-منبع]`: گزاره مستقیماً از منبع ارجاع‌شده پشتیبانی می‌شود.
- `[ادعای-منبع]`: منبع چنین می‌گوید، اما در HomeNet OS هنوز بازتولید نشده است.
- `[استنتاج-طراحی]`: تصمیم معماری HomeNet OS بر پایه منابع؛ واقعیت بالادستی نیست.
- `[نامشخص]`: داده کافی نداریم؛ کدنویس نباید حدس را به کد تبدیل کند.
- `[نیازمند-سخت‌افزار]`: فقط با D5H یا X28 واقعی، لاگ سریال و مسیر بازیابی قابل اثبات است.
- `[LAB_ONLY]`: خروجی فقط برای آزمایشگاه؛ روی دستگاه کاربر نهایی نصب نمی‌شود.
- `[ممنوع]`: کاری که در این مرحله نباید انجام شود، حتی اگر از نظر فنی ممکن باشد.

هر ادعای فنی جدید در پیاده‌سازی باید یکی از این برچسب‌ها را در کامیت،
توضیح PR داخلی یا گزارش آزمون داشته باشد.
نبود برچسب یعنی ادعا هنوز بررسی نشده است.

## ۱. هدف و غیرهدف‌ها

### ۱.۱ هدف

ساختن یک خط لوله تکرارپذیر که:

1. کد HomeNet OS را به‌صورت یک فید مستقل OpenWrt نگه دارد؛
2. بسته‌های `.ipk` یا `.apk` متناسب با نسخه قفل‌شده OpenWrt بسازد؛
3. با ImageBuilder، ایمیج آزمایشگاهی برای پروفایل تأییدشده D5H/X28 بسازد؛
4. مانیفست، چک‌سام، فهرست بسته‌ها و اطلاعات منشأ هر ایمیج را تولید کند؛
5. بدون دست‌کاری درخت اصلی OpenWrt، به‌روزرسانی بالادستی را ممکن کند؛
6. تفاوت «ساخته شد» با «روی سخت‌افزار بوت شد» و «قابل بازیابی است» را حفظ کند.

### ۱.۲ غیرهدف‌ها

- `[ممنوع]` افزودن هدف سخت‌افزاری سوم؛ دستگاه‌های دیگر فقط مرجع پژوهشی‌اند.
- `[ممنوع]` ادعای پشتیبانی رسمی OpenWrt از D5H یا X28 بدون پروفایل بالادستی اثبات‌شده.
- `[ممنوع]` فلش خودکار، sysupgrade خودکار یا OTA در این مرحله.
- `[ممنوع]` قرار دادن رمز، کلید خصوصی، توکن یا پیکربندی شخصی در ایمیج.
- `[ممنوع]` ویرایش مستقیم بسته‌های بالادستی در `package/` به‌جای فید اختصاصی.
- `[ممنوع]` استفاده از ایمیج x86/QEMU به‌عنوان اثبات بوت D5H یا X28.
- `[ممنوع]` انتشار فید عمومی پیش از تعیین سیاست امضا، مجوز و پشتیبانی.

## ۲. انتخاب ابزار: Buildroot، SDK، ImageBuilder و ASU

`[تأییدشده-منبع]` این سه ابزار از یک سیستم ساخت می‌آیند اما مسئله متفاوتی حل می‌کنند:
Buildroot کل درخت منبع، toolchain، کرنل و ایمیج را می‌سازد؛ SDK برای کامپایل
بسته علیه یک target منتشرشده است؛ ImageBuilder بدون کامپایل، ایمیج را از
بسته‌های آماده سرهم می‌کند.
منبع: https://www.cloudwrt.com/blog/openwrt-sdk-customization-explained/

| ابزار | نقش در HomeNet OS | ورودی اصلی | خروجی | چه زمانی |
|---|---|---|---|---|
| Buildroot کامل | کرنل، target، DTS، toolchain | درخت OpenWrt + پچ‌های target | ایمیج، SDK، ImageBuilder | فقط وقتی پروفایل/کرنل لازم است |
| SDK | ساخت بسته‌های فید `homenet` | SDK هم‌نسخه با کرنل هدف | `.ipk`/`.apk` و ایندکس | توسعه روزمره بسته‌ها |
| ImageBuilder | سرهم‌کردن ایمیج نهایی آزمایشگاهی | بسته آماده + `FILES` + پروفایل | ایمیج sysupgrade/factory | هر ساخت قابل تکرار |
| ASU/owut | مرجع آینده برای ارتقا | فهرست بسته‌های نصب‌شده | ایمیج سفارشی سمت سرور | `[نامشخص]`؛ فعلاً خارج از دامنه |

`[تأییدشده-منبع]` بسته‌های دارای ماژول کرنل باید دقیقاً با همان کرنلی ساخته شوند
که روی آن اجرا می‌شوند؛ بنابراین SDK و ImageBuilder باید از همان ساخت کرنل بیایند.
همان منبع بالا.

`[استنتاج-طراحی]` قاعده HomeNet OS:

```text
اگر فقط کد کاربری/LuCI عوض شد:
    SDK هم‌قفل -> بسته -> ImageBuilder هم‌قفل -> ایمیج LAB_ONLY
اگر کرنل/DTS/target عوض شد:
    Buildroot -> SDK جدید + ImageBuilder جدید -> بازسازی همه kmodها
اگر فقط پیکربندی پیش‌فرض عوض شد:
    FILES/uci-defaults -> ImageBuilder -> ایمیج LAB_ONLY
```

`[تأییدشده-منبع]` ASU می‌تواند ایمیج را با بسته‌های نصب‌شده بازسازی و پیکربندی را
حفظ کند و کلاینت‌های آن Firmware Selector، LuCI ASU و `owut` هستند.
منبع: https://forum.openwrt.org/t/openwrt-25-12-0-stable-release/247228

`[استنتاج-طراحی]` ASU عمومی برای D5H/X28 فرض گرفته نمی‌شود؛ چون پروفایل،
فید خصوصی و کلید امضای HomeNet در سرور عمومی وجود ندارد.
ASU خودمیزبان فقط پس از اثبات ImageBuilder و sysupgrade روی سخت‌افزار بررسی می‌شود.

## ۳. قفل نسخه و ماتریس سازگاری

### ۳.۱ فایل قفل

کدنویس باید فایل `build/lock.env` یا معادل ساخت‌یافته آن را بسازد:

```sh
# LAB_ONLY - مقادیر نمونه‌اند و تا اثبات پروفایل، مقدار واقعی محسوب نمی‌شوند
OPENWRT_RELEASE="نامشخص"
OPENWRT_COMMIT="نامشخص"
OPENWRT_TARGET_D5H="نامشخص"
OPENWRT_SUBTARGET_D5H="نامشخص"
OPENWRT_PROFILE_D5H="نامشخص"
OPENWRT_TARGET_X28="نامشخص"
OPENWRT_SUBTARGET_X28="نامشخص"
OPENWRT_PROFILE_X28="نامشخص"
PACKAGE_MANAGER="نامشخص"   # opkg یا apk؛ از روی نسخه قفل‌شده تعیین می‌شود
FEED_PACKAGES_COMMIT="نامشخص"
FEED_LUCI_COMMIT="نامشخص"
FEED_ROUTING_COMMIT="نامشخص"
FEED_TELEPHONY_COMMIT="نامشخص"
HOMENET_FEED_COMMIT="نامشخص"
SOURCE_DATE_EPOCH="نامشخص"
```

قواعد:

- هیچ ساخت رسمی آزمایشگاهی با مقدار `نامشخص` در فیلد مورد استفاده مجاز نیست.
- تغییر هر commit باید در یک تغییر جدا، با دلیل و نتیجه آزمون ثبت شود.
- شاخه شناور مانند `main` یا `master` برای ساخت قابل انتشار آزمایشگاهی ممنوع است.
- نسخه OpenWrt، SDK، ImageBuilder و کرنل باید یک خانواده واحد باشند.
- برای هر دستگاه، target/subtarget/profile جداگانه قفل می‌شود؛ شباهت نام کافی نیست.
- `[نیازمند-سخت‌افزار]` پروفایل D5H و X28 تا وقتی از DTS، لاگ بوت و پارتیشن‌بندی
  واقعی تأیید نشده، فقط «نامزد پروفایل» است.

### ۳.۲ گذار opkg به apk

`[ادعای-منبع]` در OpenWrt 25.12 مدیر بسته `apk` جای `opkg` را گرفته و قالب
بسته و ایندکس عوض شده است؛ برای opkg ایندکس `Packages`/`Packages.gz` و برای
apk فایل `packages.adb` به کار می‌رود.
منابع:
https://www.greptile.com/grepository/openwrt/openwrt/docs/imagebuilder-and-sdk
https://gunanovo.github.io/openwrt-tailscale/en/build/apk.html

`[استنتاج-طراحی]` کد ساخت نباید قالب بسته را حدس بزند:

1. قالب از `lock.env` خوانده می‌شود؛
2. اسکریپت پیش از ساخت، وجود ابزار متناظر در SDK/ImageBuilder را بررسی می‌کند؛
3. خروجی opkg و apk در پوشه‌های جدا نگه داشته می‌شوند؛
4. آزمون نصب، فرمان متناظر همان قالب را اجرا می‌کند؛
5. مستند کاربر برای هر نسخه، فقط فرمان همان نسخه را نشان می‌دهد.

## ۴. ساختار فید `homenet`

`[تأییدشده-منبع]` فید مجموعه‌ای از بسته‌هاست که سیستم ساخت آن را وارد می‌کند و
توصیه می‌شود نرم‌افزار اختصاصی در فید جدا با Makefile استاندارد باشد، نه با
ویرایش درخت OpenWrt.
منبع: https://www.cloudwrt.com/blog/openwrt-sdk-customization-explained/

ساختار پیشنهادی `[استنتاج-طراحی]`:

```text
feed/
  homenet-core/
    Makefile
    files/
      etc/config/homenet
      etc/init.d/homenet
      usr/libexec/homenet/
  homenet-agent/
    Makefile
    src/
    files/
  homenet-policy/
    Makefile
    files/
  luci-app-homenet/
    Makefile
    htdocs/luci-static/resources/view/homenet/
    root/usr/share/luci/menu.d/
    root/usr/share/rpcd/acl.d/
    po/fa/
  luci-i18n-homenet-fa/
    Makefile
  homenet-diagnostics/
    Makefile
    files/usr/sbin/homenet-diag
  homenet-board-d5h/
    Makefile
    files/
  homenet-board-x28/
    Makefile
    files/
```

قواعد ساختار:

- هر بسته فقط یک مسئولیت روشن دارد؛ بسته «همه‌کاره» ساخته نمی‌شود.
- بسته board فقط تفاوت اثبات‌شده همان دستگاه را نگه می‌دارد.
- منطق مشترک D5H/X28 در core است و با شرط نام دستگاه پخش نمی‌شود.
- فایل‌های LuCI از منطق شبکه جدا می‌مانند؛ حذف LuCI نباید gateway را بشکند.
- هیچ باینری آماده بدون منبع، مجوز و دستور بازسازی وارد فید نمی‌شود.
- اسکریپت نصب نباید در زمان build به شبکه، ساعت سیستم یا مسیر خانه وابسته باشد.
- نام بسته‌ها با پیشوند `homenet-` یا `luci-app-homenet` شروع می‌شود.
- تداخل نام با فید بالادستی باید در آزمون فید رد شود، مگر override مستند و موقت.

### ۴.۱ ثبت فید

`[تأییدشده-منبع]` در توسعه محلی می‌توان از `src-link` و برای انتشار از
`src-git` با commit/tag قفل‌شده استفاده کرد؛ سپس
`./scripts/feeds update -a` و `./scripts/feeds install -a` اجرا می‌شود.
منبع: https://www.cloudwrt.com/blog/openwrt-sdk-customization-explained/

نمونه توسعه محلی:

```text
src-link homenet /مسیر/محلی/feed
src-git packages https://git.openwrt.org/feed/packages.git^<commit>
src-git luci https://git.openwrt.org/project/luci.git^<commit>
src-git routing https://git.openwrt.org/feed/routing.git^<commit>
src-git telephony https://git.openwrt.org/feed/telephony.git^<commit>
```

نمونه ساخت قفل‌شده:

```text
src-git homenet <نشانی-مخزن-فید>^<commit-دقیق>
src-git packages https://git.openwrt.org/feed/packages.git^<commit-دقیق>
src-git luci https://git.openwrt.org/project/luci.git^<commit-دقیق>
src-git routing https://git.openwrt.org/feed/routing.git^<commit-دقیق>
src-git telephony https://git.openwrt.org/feed/telephony.git^<commit-دقیق>
```

- ترتیب فیدها معنادار است؛ اگر `homenet` باید بسته‌ای را override کند، دلیل،
  تاریخ حذف override و آزمون تفاوت باید ثبت شود.
- `feeds.conf` تولیدی از روی lock ساخته می‌شود و دستی ویرایش نمی‌شود.
- مسیر مطلق توسعه‌دهنده نباید وارد lock یا artifact شود.
- به‌روزرسانی فید بدون بازبینی diff commitها ممنوع است.

## ۵. قرارداد Makefile بسته‌ها

`[تأییدشده-منبع]` بسته OpenWrt معمولاً پوشه‌ای با `Makefile` و در صورت نیاز
`files/` و `patches/` است و با فرمانی مانند
`make package/<name>/compile V=s` در Buildroot یا SDK ساخته می‌شود.
منبع: https://www.cloudwrt.com/blog/openwrt-sdk-customization-explained/

قالب حداقلی بسته اسکریپتی/پیکربندی `[استنتاج-طراحی]`:

```make
include $(TOPDIR)/rules.mk

PKG_NAME:=homenet-core
PKG_VERSION:=0.1.0
PKG_RELEASE:=1
PKG_LICENSE:=نامشخص-تا-تعیین-مجوز
PKG_MAINTAINER:=HomeNet OS

include $(INCLUDE_DIR)/package.mk

define Package/homenet-core
  SECTION:=net
  CATEGORY:=HomeNet OS
  TITLE:=HomeNet OS core (LAB_ONLY)
  DEPENDS:=+uci +ubus +rpcd
  PKGARCH:=all
endef

define Package/homenet-core/description
  HomeNet OS laboratory core package for D5H and X28 only.
endef

define Package/homenet-core/conffiles
/etc/config/homenet
endef

define Build/Compile
endef

define Package/homenet-core/install
	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) ./files/etc/config/homenet $(1)/etc/config/homenet
	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/homenet $(1)/etc/init.d/homenet
endef

$(eval $(call BuildPackage,homenet-core))
```

الزامات هر Makefile:

1. `PKG_NAME`، `PKG_VERSION`، `PKG_RELEASE` و `PKG_LICENSE` صریح‌اند.
2. وابستگی‌ها حداقل‌اند؛ وابستگی «برای احتیاط» ممنوع است.
3. `conffiles` فقط فایل‌هایی است که کاربر واقعاً ویرایش می‌کند.
4. اسکریپت `postinst`/`prerm` اگر هست، idempotent و بدون شبکه است.
5. نصب فایل با مجوز صریح انجام می‌شود؛ فایل اجرایی `0755` و config `0600` یا `0644` مستند.
6. هیچ فایل تولیدی با timestamp جاری داخل بسته قرار نمی‌گیرد.
7. بسته معماری‌مستقل `PKGARCH:=all` دارد؛ بسته باینری چنین ادعایی نمی‌کند.
8. بسته LuCI از سازوکار استاندارد LuCI و i18n استفاده می‌کند، نه کپی دستی پراکنده.
9. patch بالادستی شماره، دلیل، لینک/ارجاع و شرط حذف دارد.
10. دانلود منبع خارجی با hash ثابت انجام می‌شود؛ URL بدون hash رد است.

`[نامشخص]` مجوز نهایی HomeNet OS در این سند تعیین نمی‌شود؛ تا تعیین آن،
`PKG_LICENSE` نباید با حدس پر شود و انتشار عمومی انجام نمی‌شود.

## ۶. پیکربندی ساخت و `.config`

- فایل `.config` کامل و دستی، منبع حقیقت نیست؛ fragmentهای کوچک نگه داشته می‌شوند.
- fragment مشترک، fragment D5H و fragment X28 جدا هستند.
- اسکریپت ساخت، fragmentها را اعمال و سپس `make defconfig` یا معادل SDK را اجرا می‌کند.
- diff پیکربندی مؤثر نسبت به ساخت قبلی در artifact ذخیره می‌شود.
- فعال‌کردن بسته با `=y` یعنی داخل ایمیج؛ `=m` یعنی بسته جدا؛ این تفاوت در مانیفست ثبت می‌شود.
- هر گزینه کرنل جدید نیازمند دلیل، اندازه اثر و آزمون روی هر دو دستگاه است.
- حذف بسته پیش‌فرض با `-package` در ImageBuilder باید دلیل امنیتی/حجمی داشته باشد.

نمونه fragment مفهومی:

```text
CONFIG_PACKAGE_homenet-core=y
CONFIG_PACKAGE_homenet-agent=y
CONFIG_PACKAGE_luci-app-homenet=y
CONFIG_PACKAGE_luci-i18n-homenet-fa=y
CONFIG_PACKAGE_homenet-diagnostics=y
# CONFIG_PACKAGE_homenet-board-d5h is not set
# CONFIG_PACKAGE_homenet-board-x28 is not set
```

در ساخت D5H فقط board متناظر فعال و در ساخت X28 فقط board متناظر فعال می‌شود.
فعال‌بودن هم‌زمان هر دو board باید خطای اعتبارسنجی باشد، مگر اثبات شود هر دو
فقط داده بی‌ضرر و بدون اسکریپت اجرایی‌اند.

## ۷. خط لوله ImageBuilder

`[تأییدشده-منبع]` ImageBuilder برای هر release/target منتشر می‌شود، از بسته‌های
آماده همان release ایمیج می‌سازد و انتخاب بسته، فایل‌های overlay و
`uci-defaults` را ممکن می‌کند؛ کامپایلر و درخت منبع ندارد.
منبع: https://exitzero.hd-baba.com/tutorials/openwrt-image-builder-x86-64-sysupgrade-uci-defaults/

`[تأییدشده-منبع]` در ImageBuilder می‌توان پروفایل را با `make info` دید و با
`make image PROFILE=... PACKAGES=... FILES=...` ایمیج ساخت؛ پیشوند `-`
بسته را حذف می‌کند.
منبع: https://forum.openwrt.org/t/how-to-integrate-openwrt-packages-on-top-of-openwrt-openwrt-repository/244668

### ۷.۱ ورودی‌های مجاز

- ImageBuilder دقیقاً هم‌نسخه با lock؛
- بسته‌های فید `homenet` ساخته‌شده با SDK هم‌خانواده؛
- فهرست بسته مشترک و فهرست اختصاصی دستگاه؛
- پوشه `files/` بازبینی‌شده؛
- `DISABLED_SERVICES` مستند؛
- پروفایل اثبات‌شده یا، در مرحله پیش از سخت‌افزار، خروجی صرفاً `dry-run`.

### ۷.۲ فرمان مفهومی

```sh
make image \
  PROFILE="<profile-قفل‌شده>" \
  PACKAGES="homenet-core homenet-agent luci-app-homenet luci-i18n-homenet-fa" \
  FILES="<overlay-بازبینی‌شده>" \
  DISABLED_SERVICES="<فهرست-مستند>"
```

این فرمان نمونه است و تا قفل‌شدن پروفایل، روی D5H/X28 اجرا نمی‌شود.

### ۷.۳ خروجی‌های اجباری

برای هر ساخت، پوشه artifact جدا ساخته می‌شود:

```text
artifacts/<تاریخ-UTC>-<commit-کوتاه>-<device>-LAB_ONLY/
  image/
    <firmware-image>
    sha256sums
  manifest/
    packages.manifest
    build-lock.env
    feeds.conf
    config.fragment
    config.effective.diff
    files-overlay.list
    disabled-services.txt
    sbom.json
    provenance.json
  logs/
    feeds-update.log
    package-build.log
    imagebuilder.log
    validation.log
  README-LAB_ONLY.fa.md
```

- نام ایمیج نباید واژه‌هایی مانند `stable`، `release` یا `official` داشته باشد.
- `README-LAB_ONLY.fa.md` دستگاه، پروفایل، commitها، روش بازیابی و هشدار فلش را دارد.
- اگر هر خروجی اجباری ساخته نشد، کل ساخت ناموفق است؛ ایمیج تنها منتشر نمی‌شود.
- چک‌سام پس از پایان ساخت و روی فایل نهایی محاسبه می‌شود، نه روی فایل موقت.

## ۸. Overlay فایل‌ها و `uci-defaults`

`[تأییدشده-منبع]` هرچه در `files/` یا مسیر `FILES=` باشد وارد rootfs می‌شود و
اسکریپت‌های `/etc/uci-defaults/` در نخستین بوت اجرا می‌شوند؛ خروج موفق باعث
حذف اسکریپت می‌شود و شکست باعث اجرای دوباره در بوت بعد می‌شود.
منابع:
https://www.cloudwrt.com/blog/openwrt-configuration-management-explained/
https://www.cloudwrt.com/blog/openwrt-sdk-customization-explained/

`[تأییدشده-منبع]` اسکریپت‌های `uci-defaults` پس از sysupgrade با حفظ تنظیمات هم
اجرا می‌شوند؛ پس نباید پیکربندی موجود کاربر را کورکورانه بازنویسی کنند.
منبع: https://www.cloudwrt.com/blog/openwrt-configuration-management-explained/

قواعد HomeNet OS:

1. overlay کامل `/etc/config/network` یا `wireless` ممنوع است، مگر اثبات board-specific.
2. پیش‌فرض‌ها با `uci-defaults` کوچک، شماره‌دار و idempotent اعمال می‌شوند.
3. هر اسکریپت پیش از `set`، مقدار موجود را بررسی می‌کند.
4. اسکریپت نباید LAN، SSH یا مسیر مدیریت را در نخستین بوت قطع کند.
5. رمز پیش‌فرض، کلید SSH توسعه‌دهنده و SSID شخصی در overlay ممنوع است.
6. فایل board-specific فقط در overlay همان دستگاه قرار می‌گیرد.
7. مجوز فایل‌ها در فهرست overlay ثبت و در آزمون بررسی می‌شود.
8. اسکریپت شکست‌خورده باید لاگ قابل خواندن بگذارد و حلقه بوت ایجاد نکند.

نمونه الگوی امن:

```sh
#!/bin/sh
# LAB_ONLY: فقط اگر مقدار هنوز تنظیم نشده است
if [ -z "$(uci -q get homenet.@main[0].lab_only)" ]; then
  uci -q set homenet.@main[0].lab_only='1'
  uci -q commit homenet
fi
exit 0
```

## ۹. حفظ تنظیمات و sysupgrade

`[تأییدشده-منبع]` به‌طور پیش‌فرض sysupgrade فایل‌های `/etc/config` و مسیرهای
شناخته‌شده را حفظ می‌کند؛ `sysupgrade -l` فهرست را نشان می‌دهد و مسیر اضافه
در `/etc/sysupgrade.conf` ثبت می‌شود.
منبع: https://www.cloudwrt.com/blog/openwrt-configuration-management-explained/

الزامات:

- هر مسیر اضافه در `sysupgrade.conf` دلیل و آزمون مهاجرت دارد.
- فایل موقت، لاگ حجیم، cache و کلید خصوصی نباید بی‌دلیل حفظ شوند.
- مهاجرت config نسخه‌دار است: `config_version` خوانده، تبدیل و ثبت می‌شود.
- downgrade یا مهاجرت معکوس بدون آزمون صریح پشتیبانی‌شده اعلام نمی‌شود.
- پیش از هر آزمون سخت‌افزاری، `sysupgrade -T <image>` و پشتیبان config لازم است.
- `[نیازمند-سخت‌افزار]` موفقیت `sysupgrade -T` به‌تنهایی اثبات بوت یا بازیابی نیست.

## ۱۰. امضا و اعتماد

`[ادعای-منبع]` در مدل opkg، ایندکس بسته با `usign` امضا و `Packages.sig`
تولید می‌شود و opkg با کلیدهای مورد اعتماد آن را بررسی می‌کند؛ در مدل apk،
ایندکس `packages.adb` و سازوکار امضای متناظر به کار می‌رود.
منابع:
https://deepwiki.com/chuanqi1997/MT76X8-OpenWrt-18.06/5.2-package-manager-(opkg)
https://deepwiki.com/nfqws/nfqws-keenetic/6.2-package-repository-hosting-and-signing-keys

`[استنتاج-طراحی]` سیاست مرحله آزمایشگاهی:

- کلید خصوصی امضا هرگز داخل مخزن، ایمیج، لاگ یا artifact قرار نمی‌گیرد.
- کلید عمومی آزمایشگاهی از کلید آینده انتشار جدا است.
- ساخت بدون امضا فقط با برچسب `UNSIGNED-LAB_ONLY` و برای آزمون محلی مجاز است.
- غیرفعال‌کردن بررسی امضا روی دستگاه، راه‌حل عادی نصب نیست.
- چرخش کلید، ابطال کلید و بازیابی از کلید گمشده پیش از انتشار عمومی مستند می‌شود.
- امضای ایمیج و امضای ایندکس بسته دو کنترل جدا هستند و جای هم را نمی‌گیرند.
- `[نامشخص]` قالب نهایی امضا تا قفل نسخه OpenWrt و مدیر بسته تعیین نمی‌شود.

## ۱۱. تکرارپذیری، SBOM و منشأ

`[استنتاج-طراحی]` هر ساخت باید تا حد عملی تکرارپذیر باشد:

- commit همه فیدها و درخت اصلی قفل است؛
- `SOURCE_DATE_EPOCH` از commit یا زمان انتشار تعیین‌شده می‌آید، نه ساعت ساخت؛
- مسیر مطلق میزبان از باینری و مانیفست حذف می‌شود؛
- ترتیب فایل‌ها و فهرست بسته‌ها مرتب و پایدار است؛
- نسخه toolchain، SDK و ImageBuilder ثبت می‌شود؛
- دانلودها با hash بررسی می‌شوند؛
- cache ساخت، ورودی پنهان محسوب نمی‌شود و کلید cache از lock ساخته می‌شود.

`sbom.json` دست‌کم شامل نام، نسخه، مجوز، منشأ و hash هر بسته است.
`provenance.json` دست‌کم شامل موارد زیر است:

```json
{
  "label": "LAB_ONLY",
  "device": "D5H-or-X28",
  "openwrt_commit": "قفل‌شده",
  "homenet_feed_commit": "قفل‌شده",
  "profile": "قفل‌شده",
  "package_manager": "opkg-or-apk",
  "builder": "شناسه-محیط-ساخت",
  "artifact_sha256": "محاسبه‌شده-پس-از-ساخت"
}
```

دو ساخت با lock یکسان اگر hash متفاوت دادند، اختلاف باید توضیح داده شود؛
«احتمالاً timestamp است» بدون diff پذیرفته نیست.

## ۱۲. بودجه حجم و عملکرد ساخت

- حجم هر بسته و مجموع rootfs در گزارش ساخت ثبت می‌شود.
- افزایش حجم ایمیج نسبت به ساخت مبنا، آستانه هشدار و آستانه رد دارد.
- بسته‌های debug، tcpdump و ابزار توسعه فقط در variant آزمایشگاهی جدا هستند.
- LuCI و ترجمه فارسی نباید بی‌صدا حذف شوند تا ایمیج جا شود؛ حذف، تصمیم محصولی است.
- اگر ایمیج از پارتیشن اثبات‌شده بزرگ‌تر شد، ساخت رد می‌شود؛ فشرده‌سازی حدسی ممنوع.
- `[نیازمند-سخت‌افزار]` اندازه پارتیشن D5H/X28 از روی حدس یا دستگاه مشابه تعیین نمی‌شود.
- زمان ساخت و حجم cache ثبت می‌شود تا رگرسیون CI دیده شود.

## ۱۳. وظایف کدنویس

### C-01: اسکلت فید و lock

- ساخت `feed/`، `build/lock.env.example` و اعتبارسنج lock.
- پذیرش: مقدار `نامشخص` در ساخت واقعی خطای روشن می‌دهد؛ ساخت نمونه dry-run می‌گذرد.

### C-02: بسته `homenet-core`

- Makefile، config پیش‌فرض، init script و `conffiles`.
- پذیرش: بسته در SDK ساخته می‌شود و فهرست فایل‌های آن با انتظار آزمون برابر است.

### C-03: بسته‌های board

- `homenet-board-d5h` و `homenet-board-x28` جدا و حداقلی.
- پذیرش: فعال‌شدن هم‌زمان هر دو در اعتبارسنجی رد می‌شود.

### C-04: بسته LuCI و فارسی‌سازی

- `luci-app-homenet`، ACL محدود، menu و `po/fa`.
- پذیرش: حذف LuCI، core را خراب نمی‌کند؛ متن فارسی کلیدی بدون ترجمه نمی‌ماند.

### C-05: تولید `feeds.conf`

- تولید از lock، پشتیبانی `src-link` محلی و `src-git` قفل‌شده.
- پذیرش: دو تولید پیاپی byte-for-byte یکسان‌اند؛ مسیر شخصی وارد خروجی قفل‌شده نمی‌شود.

### C-06: اسکریپت ساخت بسته‌ها

- اجرای feeds update/install، انتخاب بسته‌ها و compile با لاگ جدا.
- پذیرش: شکست هر بسته، کل خط لوله را با نام بسته متوقف می‌کند.

### C-07: اسکریپت ImageBuilder

- خواندن profile/packages/files/disabled services از پیکربندی دستگاه.
- پذیرش: پروفایل نامشخص یا بسته گمشده پیش از ساخت ایمیج خطا می‌دهد.

### C-08: overlay و uci-defaults

- overlay مشترک و اختصاصی، اسکریپت idempotent و بررسی مجوزها.
- پذیرش: اجرای دوباره اسکریپت مقدار کاربر را عوض نمی‌کند.

### C-09: مانیفست، SBOM و provenance

- تولید خودکار از خروجی واقعی ساخت، نه فهرست دستی.
- پذیرش: هر بسته داخل ایمیج در مانیفست و SBOM هست و hash ایمیج درست است.

### C-10: اعتبارسنج artifact

- بررسی نام `LAB_ONLY`، چک‌سام، حجم، فایل‌های ممنوع و secret scan.
- پذیرش: قرار دادن کلید نمونه یا رمز در overlay، ساخت را رد می‌کند.

### C-11: آزمون مهاجرت config

- fixture نسخه قدیم، اجرای مهاجرت و بررسی idempotency.
- پذیرش: اجرای دوم مهاجرت diff تازه نمی‌سازد.

### C-12: مستند اجرای محلی

- پیش‌نیاز، فرمان dry-run، ساخت بسته، ساخت ایمیج و خواندن لاگ.
- پذیرش: توسعه‌دهنده تازه بدون پرسش از نویسنده، dry-run را اجرا می‌کند.

## ۱۴. آزمون‌ها

### ۱۴.۱ آزمون ایستا

- [ ] قالب `feeds.conf` و lock معتبر است.
- [ ] هیچ commit شناور یا URL بدون hash وجود ندارد.
- [ ] نام بسته‌ها تکراری یا متداخل با بالادستی نیست.
- [ ] مجوز و maintainer هر بسته ثبت شده است.
- [ ] secret scan روی فید، overlay و artifact پاس می‌شود.
- [ ] shell scriptها با shellcheck یا معادل آن بررسی می‌شوند.
- [ ] فایل اجرایی مجوز درست و فایل config مجوز محدود دارد.

### ۱۴.۲ آزمون ساخت بسته

- [ ] هر بسته جدا با `make package/<name>/compile V=s` ساخته می‌شود.
- [ ] ساخت تمیز از صفر، بدون cache قبلی، پاس می‌شود.
- [ ] وابستگی گمشده خطای قابل فهم می‌دهد.
- [ ] فهرست فایل‌های `.ipk`/`.apk` با snapshot تأییدشده برابر است.
- [ ] بسته `PKGARCH=all` واقعاً باینری معماری‌خاص ندارد.
- [ ] kmod احتمالی فقط با SDK هم‌کرنل ساخته می‌شود.

### ۱۴.۳ آزمون ImageBuilder

- [ ] `make info` پروفایل قفل‌شده را نشان می‌دهد.
- [ ] بسته حذف‌شده با `-package` واقعاً در مانیفست نیست.
- [ ] سرویس غیرفعال‌شده در rootfs فعال نیست.
- [ ] overlay دقیقاً همان فایل‌های فهرست‌شده را دارد.
- [ ] حجم ایمیج از سقف اثبات‌شده کمتر است.
- [ ] چک‌سام و مانیفست با فایل نهایی سازگارند.
- [ ] ساخت دوم با همان lock یا hash یکسان می‌دهد یا diff مستند دارد.

### ۱۴.۴ آزمون شبیه‌سازی و آزمایشگاه نرم‌افزاری

- [ ] rootfs در محیط کنترل‌شده باز و فایل‌های کلیدی بررسی می‌شوند.
- [ ] `uci-defaults` دو بار اجرا و idempotent بودنش ثابت می‌شود.
- [ ] مهاجرت config با fixture قدیم و جدید پاس می‌شود.
- [ ] LuCI بدون دسترسی شبکه خارجی بارگذاری می‌شود.
- [ ] برچسب `LAB_ONLY` در رابط و فایل نسخه دیده می‌شود.
- [ ] QEMU/x86 فقط آزمون منطق است و در گزارش «اثبات سخت‌افزار» نامیده نمی‌شود.

### ۱۴.۵ آزمون سخت‌افزاری D5H و X28

این بخش `[نیازمند-سخت‌افزار]` است و برای هر دستگاه جدا انجام می‌شود:

- [ ] مدل، revision، حافظه، فلش و پارتیشن‌ها از دستگاه واقعی ثبت شده‌اند.
- [ ] پشتیبان کامل و مسیر بازیابی پیش از فلش آزموده شده‌اند.
- [ ] لاگ سریال بوت موفق و بوت ناموفق نگه داشته شده است.
- [ ] شبکه LAN/WAN، مودم سلولی و رابط مدیریت پس از بوت بررسی شده‌اند.
- [ ] sysupgrade با حفظ تنظیمات و بدون حفظ تنظیمات جدا آزموده شده‌اند.
- [ ] بازگشت به ایمیج قبلی یا firmware اصلی طبق روش مستند انجام شده است.
- [ ] قطع برق در نقطه‌های حساس، رفتار بازیابی را روشن کرده است.
- [ ] نتیجه D5H به X28 تعمیم داده نشده و برعکس.

تا وقتی این چک‌لیست برای دستگاهی کامل نشده، خروجی آن دستگاه `LAB_ONLY` می‌ماند.

## ۱۵. معیار پذیرش کلی

سند وقتی پیاده‌شده محسوب می‌شود که:

1. فید `homenet` بدون ویرایش درخت OpenWrt وارد SDK شود؛
2. همه بسته‌ها از lock قفل‌شده ساخته شوند؛
3. ImageBuilder برای هر پروفایل اثبات‌شده ایمیج و artifact کامل بسازد؛
4. مانیفست، SBOM، provenance و چک‌سام خودکار و سازگار باشند؛
5. آزمون‌های ایستا، ساخت، overlay و مهاجرت پاس شوند؛
6. هیچ secret یا فایل شخصی در ایمیج نباشد؛
7. محدودیت سخت‌افزاری و وضعیت `LAB_ONLY` در همه خروجی‌ها روشن باشد؛
8. هیچ ادعای بوت D5H/X28 بدون لاگ و آزمون همان دستگاه مطرح نشود.

## ۱۶. ریسک‌ها و پرسش‌های باز

- `[نامشخص]` target/subtarget/profile دقیق D5H و X28 چیست؟
- `[نامشخص]` نسخه OpenWrt مبنا و مدیر بسته نهایی کدام است؟
- `[نامشخص]` اندازه و چیدمان پارتیشن هر دستگاه چیست؟
- `[نامشخص]` درایور مودم و وابستگی‌های کرنلی هر دستگاه چیست؟
- `[نامشخص]` روش بازیابی مطمئن هر دستگاه چیست؟
- `[نامشخص]` مجوز انتشار کد و فید چیست؟
- `[نامشخص]` کلید امضای آزمایشگاهی کجا و با چه دسترسی نگه داشته می‌شود؟
- `[استنتاج-طراحی]` بزرگ‌ترین ریسک، ساختن ایمیج ظاهراً موفق برای پروفایل اشتباه است؛
  به همین دلیل اعتبارسنجی پروفایل پیش از ImageBuilder اجباری است.
- `[استنتاج-طراحی]` ریسک دوم، قاطی‌شدن overlay دو دستگاه است؛ جداسازی board و
  آزمون فعال‌نبودن هم‌زمان آن‌ها این ریسک را کم می‌کند.

## ۱۷. منابع

- CloudWRT، توضیح SDK/Buildroot/ImageBuilder و فید:
  https://www.cloudwrt.com/blog/openwrt-sdk-customization-explained/
- CloudWRT، UCI و `uci-defaults` و حفظ تنظیمات:
  https://www.cloudwrt.com/blog/openwrt-configuration-management-explained/
- آموزش ImageBuilder، بسته‌ها، فایل‌ها و sysupgrade:
  https://exitzero.hd-baba.com/tutorials/openwrt-image-builder-x86-64-sysupgrade-uci-defaults/
- بحث یکپارچه‌سازی فید و ImageBuilder:
  https://forum.openwrt.org/t/how-to-integrate-openwrt-packages-on-top-of-openwrt-openwrt-repository/244668
- اعلام OpenWrt 25.12 و ASU/owut:
  https://forum.openwrt.org/t/openwrt-25-12-0-stable-release/247228
- نمای ImageBuilder و SDK و تفاوت opkg/apk:
  https://www.greptile.com/grepository/openwrt/openwrt/docs/imagebuilder-and-sdk
- ساخت بسته apk و ایندکس `packages.adb`:
  https://gunanovo.github.io/openwrt-tailscale/en/build/apk.html
- مدیر بسته opkg و امضا:
  https://deepwiki.com/chuanqi1997/MT76X8-OpenWrt-18.06/5.2-package-manager-(opkg)
- میزبانی مخزن بسته و کلیدهای امضا:
  https://deepwiki.com/nfqws/nfqws-keenetic/6.2-package-repository-hosting-and-signing-keys

## ۱۸. یادداشت پایانی

این سند مسیر ساخت را مشخص می‌کند، نه آماده‌بودن firmware را.
خروجی موفق ImageBuilder فقط یعنی بسته‌ها و فایل‌ها طبق ورودی سرهم شده‌اند؛
بوت، پایداری مودم، ارتقا و بازیابی روی D5H و X28 ادعاهای جدا هستند و هرکدام
شاهد سخت‌افزاری جدا می‌خواهند. تا آن زمان، برچسب درست همه خروجی‌ها
`LAB_ONLY` است.
