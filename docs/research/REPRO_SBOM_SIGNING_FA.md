# HomeNet OS — مشخصات بیلد تکرارپذیر، SBOM و پایپ‌لاین امضا

> **برچسب دامنه: `LAB_ONLY`**
> **سخت‌افزار هدف: فقط D5H و X28**
> **وضعیت: مشخصات پژوهشی/آزمایشگاهی؛ نه فریمور محصولی، نه مجوز فلش، نه ادعای Secure Boot**
> **زبان سند: فارسی؛ نام ابزارها و فیلدها به انگلیسی نگه داشته شده‌اند تا قابل اجرا باشند.**

## ۰. قرارداد برچسب‌ها

در این سند هر ادعای مهم یکی از برچسب‌های زیر را دارد:

- `[مشاهده‌شده]` یعنی در منبع وبِ ذکرشده مستقیماً آمده است.
- `[استنباط]` یعنی نتیجه‌گیری مهندسی از منابع برای HomeNet OS است.
- `[پیشنهاد]` یعنی تصمیم طراحی پیشنهادی برای آزمایشگاه؛ هنوز پیاده‌سازی یا اعتبارسنجی نشده است.
- `[نامشخص]` یعنی بدون شواهد سخت‌افزاری/سورس واقعی نباید قطعی گفته شود.
- `[ممنوع-LAB]` یعنی در فاز آزمایشگاهی نباید انجام شود یا نباید به‌عنوان قابلیت محصولی ادعا شود.

قاعده: هیچ برچسبی جای تست را نمی‌گیرد. هر `[پیشنهاد]` باید به یک تسک کدنویس و یک تست قابل تکرار وصل شود.

---

## ۱. هدف و غیرهدف

### ۱.۱ هدف

`[پیشنهاد]` برای هر آرتیفکت آزمایشگاهی HomeNet OS روی D5H و X28 بتوانیم پاسخ دهیم:

1. دقیقاً از چه سورسی ساخته شد؟ (commit، درخت کثیف یا تمیز، زیرماژول‌ها)
2. با چه تول‌چینی ساخته شد؟ (نسخه و هش کامپایلر، linker، libc، ابزارهای ایمیج‌سازی)
3. ورودی‌ها چه بودند؟ (پکیج‌ها، blobهای مجاز، فایل‌های کانفیگ، seed)
4. خروجی چیست؟ (هش SHA-256 هر فایل، اندازه، نوع ایمیج)
5. آیا بیلد دوم با همان ورودی‌ها بیت‌به‌بیت همان خروجی را می‌دهد؟
6. اجزای نرم‌افزاری داخل ایمیج چیست؟ (SBOM)
7. چه کسی/چه پایپ‌لاینی خروجی و SBOM و provenance را امضا کرده است؟
8. مصرف‌کننده آزمایشگاهی چطور بدون اعتماد کورکورانه راستی‌آزمایی می‌کند؟

### ۱.۲ غیرهدف در LAB_ONLY

- `[ممنوع-LAB]` ادعای بوت امن سخت‌افزاری، eFuse، یا زنجیره اعتماد بوت‌لودر D5H/X28 بدون شواهد مستقل.
- `[ممنوع-LAB]` انتشار عمومی ایمیج قابل فلش برای کاربران نهایی.
- `[ممنوع-LAB]` جایگزینی مکانیزم آپدیت کارخانه‌ای یا دورزدن قفل سازنده.
- `[ممنوع-LAB]` نگه‌داری کلید خصوصی امضای «release» روی ماشین توسعه مشترک یا داخل ریپو.
- `[نامشخص]` اینکه بوت‌لودر هر دو دستگاه اصلاً امضای ما را بررسی می‌کند یا نه؛ این سند امضای *آرتیفکت در آزمایشگاه* را مشخص می‌کند، نه verified boot روی دستگاه.

### ۱.۳ اصل تفکیک سه مفهوم

`[استنباط]` این سه را نباید قاطی کرد:

| مفهوم | سؤال | خروجی |
|---|---|---|
| Reproducible build | آیا همان ورودی، همان بیت‌ها را می‌سازد؟ | هش یکسان در دو بیلد مستقل |
| SBOM | داخل خروجی چه اجزایی هست؟ | CycloneDX و/یا SPDX |
| Signing / provenance | چه کسی این هش و این ادعا را تأیید کرده؟ | امضا + attestation |

امضا به‌تنهایی تکرارپذیری را ثابت نمی‌کند.
SBOM به‌تنهایی اصالت را ثابت نمی‌کند.
تکرارپذیری به‌تنهایی امنیت سورس را ثابت نمی‌کند.

---

## ۲. تعریف عملیاتی تکرارپذیری

`[مشاهده‌شده]` تعریف رایج پروژه Reproducible Builds این است که با همان سورس، همان محیط بیلد و همان دستورالعمل، هر طرفی بتواند نسخه‌های بیت‌به‌بیت یکسان از آرتیفکت‌های مشخص‌شده بسازد؛ و `SOURCE_DATE_EPOCH` استاندارد تبادل timestamp برای حذف زمان جاری از خروجی است.

منبع: https://reproducible-builds.org/specs/source-date-epoch/
منبع: https://reproducible-builds.org/docs/source-date-epoch/

`[پیشنهاد]` تعریف HomeNet OS در آزمایشگاه:

```text
REPRODUCIBLE_LAB :=
  same(git_commit)
  AND same(build_recipe_hash)
  AND same(toolchain_lock_hash)
  AND same(input_manifest_hash)
  AND same(SOURCE_DATE_EPOCH)
  => same(sha256(artifact_i)) for every artifact_i in declared_set
```

نکته‌ها:

- مجموعه آرتیفکت‌ها باید از قبل اعلام شود؛ «بعضی فایل‌ها شبیه‌اند» کافی نیست.
- فایل‌های ذاتاً متغیر مثل لاگ بیلد، زمان اجرا، یا امضای جداگانه نباید داخل هش ایمیج اصلی قاطی شوند؛ یا جدا شوند یا نرمال‌سازی شوند.
- اگر امضا داخل ایمیج append شود، هشِ «ایمیج امضاشده» با هش «ایمیج خام» فرق دارد؛ هر دو باید در manifest بیایند.
- `[مشاهده‌شده]` در OpenWrt گزینه `SIGN_FIRMWARE` امضا را به ایمیج فریمور append می‌کند تا sysupgrade پیش از فلش اصالت را بررسی کند و زیرساخت بیلد با کلید موقت امضا می‌کند؛ همچنین `REPRODUCIBLE_DEBUG_INFO` مسیر بیلد محلی را از debug info حذف می‌کند.

منبع: https://raw.githubusercontent.com/openwrt/openwrt/main/config/Config-build.in

`[استنباط]` پس برای HomeNet OS باید دو لایه هش داشته باشیم:

```text
artifact.raw.sha256       # پیش از append امضا/متادیتای متغیر
artifact.signed.sha256    # پس از نهایی‌سازی، اگر چنین مرحله‌ای هست
artifact.manifest.sha256  # هش manifest که هر دو را نام می‌برد
```

---

## ۳. منابع عدم قطعیت (nondeterminism) و کنترل هرکدام

### ۳.۱ زمان

`[مشاهده‌شده]` `SOURCE_DATE_EPOCH` باید timestamp یونیکسی، قابل تکرار و وابسته فقط به سورس باشد؛ معمولاً زمان آخرین تغییر سورس؛ ابزارها باید آن را به‌جای زمان جاری برای timestampهای جاسازی‌شده به کار ببرند و نباید برای فرزندها unset شود.

منبع: https://reproducible-builds.org/specs/source-date-epoch/

`[پیشنهاد]` قانون HomeNet OS:

```bash
export SOURCE_DATE_EPOCH="$(git log -1 --format=%ct)"
export TZ=UTC
export LC_ALL=C.UTF-8
export ZERO_AR_DATE=1
```

- اگر درخت کثیف است، بیلد «release-lab» ممنوع؛ فقط بیلد `dirty` با برچسب صریح مجاز است و نباید امضای release-lab بگیرد.
- هیچ اسکریپتی حق ندارد `date +%s`، `date -Iseconds` یا `datetime.now()` را داخل ایمیج، نام فایل خروجی، یا هدر تولیدی بنویسد؛ مگر از `SOURCE_DATE_EPOCH` مشتق شود.
- timestamp فایل‌ها داخل rootfs/tar/zip/cpio باید clamp شود: نه بزرگ‌تر از `SOURCE_DATE_EPOCH`.
- زمان بیلد واقعی فقط در provenance بیرونی می‌آید، نه داخل ایمیج.

### ۳.۲ مسیر بیلد

`[استنباط]` مسیرهایی مثل `/home/alice/build` و `/tmp/runner-42` در debug info، `__FILE__`، RPATH، یا اسکریپت‌های تولیدی نشت می‌کنند.

`[پیشنهاد]` کنترل‌ها:

```text
-ffile-prefix-map=$PWD=/build/homenet
-fdebug-prefix-map=$PWD=/build/homenet
-fmacro-prefix-map=$PWD=/build/homenet
-Wdate-time
```

- بیلد در مسیر ثابت منطقی انجام شود؛ مثلاً container با workdir برابر `/build/homenet`.
- تست تکرارپذیری باید یک بار در مسیر A و یک بار در مسیر B اجرا شود تا نشت مسیر لو برود.
- `[مشاهده‌شده]` چک‌لیست‌های عملی تکرارپذیری دقیقاً همین را پیشنهاد می‌کنند: همان commit را دو بار در دو دایرکتوری متفاوت بساز و مقایسه کن؛ مسیر متفاوت نشت مسیر و زمان متفاوت نشت timestamp را آشکار می‌کند.

منبع: https://kettlebuild.org/articles/reproducible-builds-checklist.html

### ۳.۳ ترتیب فایل‌ها و ترتیب لینک

`[پیشنهاد]`

- هر `find`، `ls`، glob، یا پیمایش دایرکتوری که به خروجی می‌رسد باید `LC_ALL=C sort` شود.
- آرشیو tar با ترتیب نام، مالک صفر و mtime ثابت ساخته شود:

```bash
tar --sort=name \
    --mtime="@${SOURCE_DATE_EPOCH}" \
    --owner=0 --group=0 --numeric-owner \
    -cf out.tar -C staging .
```

`[مشاهده‌شده]` همین الگوی tar برای آرشیوهای تکرارپذیر در منابع آمده است.

منبع: https://kettlebuild.org/articles/reproducible-builds-checklist.html
منبع: https://sparkles-docs.pages.dev/research/content-addressing/reproducible-archives

- فهرست آبجکت‌ها برای linker نباید به ترتیب filesystem وابسته باشد.
- موازی‌سازی (`make -j`) نباید ترتیب درج در آرشیو/ایمیج را عوض کند؛ اگر عوض می‌کند، مرحله packaging باید سریال و مرتب باشد.

### ۳.۴ مالک، مجوز، xattr

`[پیشنهاد]`

- uid/gid داخل ایمیج از جدول ثابت بیاید، نه از کاربر ماشین بیلد.
- umask ثابت: `umask 022`.
- مجوز فایل‌ها از manifest بیاید؛ مخصوصاً فایل‌های اجرایی، setuid (در LAB ممنوع مگر توجیه کتبی)، و فایل‌های کانفیگ حساس.
- xattr و ACL اگر لازم نیستند حذف شوند؛ اگر لازم‌اند، در manifest ثبت و مرتب شوند.

### ۳.۵ تصادفی بودن

`[پیشنهاد]`

- seed هر تولیدکننده تصادفی در بیلد ثابت و ثبت‌شده باشد؛ یا اصلاً در بیلد تولید نشود.
- کلید SSH host، شناسه دستگاه، UUID، و رمز پیش‌فرض نباید هنگام بیلد داخل ایمیج حک شوند؛ تولید در first-boot آزمایشگاهی یا تزریق کنترل‌شده جدا از ایمیج.
- هش‌جدول‌های زبان‌ها: `PYTHONHASHSEED=0` برای اسکریپت‌های پایتونِ مؤثر بر خروجی.
- ترتیب dict/set در خروجی JSON باید sort_keys باشد.

### ۳.۶ فشرده‌سازی

`[استنباط]` gzip/xz/zstd/squashfs می‌توانند timestamp، نام فایل اصلی، سطح فشرده‌سازی، اندازه بلاک، و تعداد thread را در خروجی منعکس کنند.

`[پیشنهاد]`

- نسخه ابزار فشرده‌سازی در toolchain lock ثبت شود.
- پارامترها صریح باشند: سطح، بلاک‌سایز، فیلتر، تعداد thread ثابت (ترجیحاً ۱ برای packaging نهایی در LAB تا وقتی تکرارپذیری چندنخی ثابت نشده).
- برای gzip: `gzip -n` تا نام و timestamp ذخیره نشود.
- برای squashfs: ترتیب فایل، uid/gid، mtime، و گزینه‌های pseudo-file صریح و نسخه‌دار باشند.

### ۳.۷ نام میزبان و کاربر

`[مشاهده‌شده]` وقتی `SOURCE_DATE_EPOCH` ست است، فرایند بیلد می‌تواند hostname و username ماشین بیلد را حذف یا ثابت کند.

منبع: https://reproducible-builds.org/specs/source-date-epoch/

`[پیشنهاد]` `BUILD_USER=homenet-lab` و `BUILD_HOST=homenet-lab` ثابت؛ هیچ `whoami`/`hostname` در خروجی.

### ۳.۸ شبکه هنگام بیلد

`[پیشنهاد]` بیلد نهایی LAB باید offline یا با cache قفل‌شده باشد:

- دانلود پکیج هنگام بیلد نهایی ممنوع مگر از mirror داخلی با هش ثابت.
- هر ورودی خارجی باید در `inputs.lock` با URL، نسخه، اندازه و SHA-256 ثبت شود.
- اگر ابزاری «latest» می‌گیرد، بیلد رد است.
- DNS، زمان شبکه، و پاسخ API نباید داخل خروجی بنشیند.

### ۳.۹ تول‌چین

`[پیشنهاد]` toolchain lock شامل:

```yaml
toolchain:
  container_image_digest: sha256:...
  gcc: {version: "...", sha256: "..."}
  binutils: {version: "...", sha256: "..."}
  python: {version: "..."}
  squashfs_tools: {version: "..."}
  tar: {version: "..."}
  target: d5h | x28
  libc: "..."
  kernel_config_hash: sha256:...
  busybox_config_hash: sha256:...
```

- `[نامشخص]` تول‌چین دقیق D5H و X28 در این سند فرض نمی‌شود؛ کدنویس باید از شواهد واقعی پروژه پر کند، نه حدس.
- تغییر تول‌چین = تغییر `toolchain_lock_hash` = بیلد جدید، حتی اگر سورس عوض نشده باشد.

---

## ۴. معماری پایپ‌لاین پیشنهادی

```text
[سورس تمیز + commit]
        |
        v
[قفل ورودی‌ها inputs.lock + toolchain.lock]
        |
        v
[بیلد A در محیط ایزوله] ----> [آرتیفکت‌های خام A + هش]
        |
        v
[بیلد B مستقل: مسیر/زمان/میزبان متفاوت ظاهری]
        |
        v
[مقایسه بیت‌به‌بیت + diffoscope در صورت اختلاف]
        |
        +-- اختلاف --> [توقف؛ گزارش diff؛ بدون امضا]
        |
        v
[SBOM از rootfs/پکیج‌ها + نرمال‌سازی]
        |
        v
[manifest.json: هش‌ها، commit، epoch، تول‌چین، هدف D5H/X28]
        |
        v
[provenance: چه کسی، با چه دستوری، از چه ورودی‌هایی]
        |
        v
[امضای manifest و/یا آرتیفکت با کلید LAB]
        |
        v
[بسته انتشار آزمایشگاهی + دستور راستی‌آزمایی آفلاین]
```

`[پیشنهاد]` جداسازی نقش‌ها:

- job بیلد حق دسترسی به کلید امضا ندارد.
- job امضا سورس را دوباره کامپایل نمی‌کند؛ فقط هش و manifest تأییدشده را امضا می‌کند.
- job راستی‌آزمایی مستقل است و فقط با کلید عمومی و فایل‌ها کار می‌کند.
- `[مشاهده‌شده]` در SLSA سطح ۳، provenance باید توسط پلتفرم بیلد تولید و امضا شود، بیرون از دسترس گام‌های خود بیلد، تا حتی Makefile مخرب نتواند منشأ آرتیفکت را جعل کند؛ و بیلدها باید ایزوله و ephemeral باشند.

منبع: https://safeguard.sh/resources/blog/slsa-level-3-in-practice-what-it-takes
منبع: https://slsa.dev/spec/v1.0-rc1/requirements

`[استنباط]` در LAB شاید SLSA L3 کامل دست‌یافتنی نباشد؛ اما اصل جداسازی بیلد از امضا از روز اول رعایت شود تا بعداً مجبور به بازطراحی نشویم. ادعای سطح SLSA فقط وقتی مجاز است که شواهدش هست؛ برچسب پیش‌فرض: `SLSA: unclaimed / LAB_ONLY`.

---

## ۵. SBOM: انتخاب فرمت و محتوا

### ۵.۱ CycloneDX و SPDX

`[مشاهده‌شده]` CycloneDX از OWASP/Ecma TC54 است، نسخه جاریِ گزارش‌شده 1.7 و استاندارد ECMA-424 است و برای امنیت/VEX شناخته می‌شود؛ SPDX از Linux Foundation است، نسخه 3.0.1 گزارش شده و برای انطباق لایسنس شناخته می‌شود. هر دو فرمت اصلی SBOM هستند.

منبع: https://craci.com/sbom-formats
منبع: https://softwsp.com/guides/cyclonedx-vs-spdx-sbom-formats/

`[مشاهده‌شده]` برای فریمور، CycloneDX نوع کامپوننت‌هایی مثل `firmware` و `device` دارد و VEX بومی دارد؛ SPDX در اکوسیستم‌هایی مثل Yocto بومی‌تر است.

منبع: https://iotbastion.com/posts/cyclonedx-vs-spdx-firmware/

`[پیشنهاد]` تصمیم LAB:

- فرمت اصلی: **CycloneDX JSON** با نسخه schema صریح و قفل‌شده در recipe (مثلاً `1.6` یا `1.7`؛ انتخاب نهایی با تست ابزار مصرف‌کننده).
- فرمت دوم اختیاری: **SPDX JSON 2.3** برای سازگاری ابزاری، اگر تولیدش بدون ابهام ممکن است.
- `[ممنوع-LAB]` ادعای SPDX 3.0 اگر ابزار واقعاً 2.3 تولید می‌کند.
- `[مشاهده‌شده]` Syft می‌تواند از ایمیج/فایل‌سیستم SBOM در هر دو قالب SPDX و CycloneDX بنویسد و نسخه schema با پسوند `@` قابل قفل‌کردن است؛ در نسخه‌های گزارش‌شده خروجی پیش‌فرض SPDX همان 2.3 و CycloneDX تا 1.7 است.

منبع: https://oss.anchore.com/docs/guides/sbom/getting-started/
منبع: https://craci.com/syft-sbom

### ۵.۲ SBOM باید از چه چیزی ساخته شود؟

`[استنباط]` SBOM از روی حدس سورس کافی نیست؛ باید به خروجی واقعی وصل باشد. سه لایه:

1. **لایه پکیج**: پکیج‌های نصب‌شده در rootfs (نام، نسخه، معماری، لایسنس، هش فایل پکیج اگر هست).
2. **لایه فایل حساس**: باینری‌های HomeNet OS، اسکریپت‌های init، ماژول‌های کرنل، blobهای مجاز؛ با SHA-256 هر فایل.
3. **لایه ساخت**: کامپوننت‌های فقط-بیلد (کامپایلر و ابزارها) جدا از کامپوننت‌های runtime علامت بخورند؛ قاطی‌کردنشان آسیب‌پذیری runtime را غلط نشان می‌دهد.

`[پیشنهاد]` هر کامپوننت حداقل:

```json
{
  "type": "library | application | firmware | operating-system | file",
  "name": "...",
  "version": "...",
  "purl": "pkg:...",
  "licenses": [{"license": {"id": "MIT"}}],
  "hashes": [{"alg": "SHA-256", "content": "..."}],
  "properties": [
    {"name": "homenet:target", "value": "d5h"},
    {"name": "homenet:scope", "value": "runtime"},
    {"name": "homenet:source", "value": "package-db | file-scan | manual"}
  ]
}
```

- اگر نسخه نامشخص است: `version: "UNKNOWN"` با property توضیح؛ خالی گذاشتن ممنوع چون ابزارها ساکت رد می‌شوند.
- اگر لایسنس نامشخص است: `NOASSERTION` و تسک پیگیری؛ حدس لایسنس ممنوع.
- blob باینری بدون سورس: کامپوننت جدا با هش، منشأ، دلیل حضور، و برچسب `homenet:blob=true`. `[نامشخص]` وجود/مجازبودن هر blob برای D5H/X28 باید از شواهد پروژه بیاید.

### ۵.۳ نرمال‌سازی SBOM برای تکرارپذیری

`[استنباط]` خود SBOM هم می‌تواند nondeterministic باشد: `serialNumber` تصادفی، timestamp تولید، ترتیب کامپوننت‌ها، مسیرهای مطلق.

`[پیشنهاد]`

- `metadata.timestamp` از `SOURCE_DATE_EPOCH` مشتق شود یا حذف شود اگر schema اجازه می‌دهد.
- `serialNumber` یا حذف شود یا از هش manifest مشتق شود (UUIDv5 با namespace ثابت پروژه).
- کامپوننت‌ها و وابستگی‌ها با کلید پایدار sort شوند: `(type, name, version, purl)`.
- مسیرها نسبی به rootfs باشند: `/usr/bin/...` نه `/home/runner/.../rootfs/usr/bin/...`.
- JSON خروجی با `sort_keys=true` و indent ثابت بازنویسی شود؛ سپس هش SBOM در manifest بیاید.
- نسخه ابزار SBOM (مثلاً Syft) در provenance ثبت شود؛ تغییر ابزار می‌تواند SBOM را عوض کند حتی اگر ایمیج ثابت باشد.

### ۵.۴ VEX و آسیب‌پذیری

`[پیشنهاد]` در LAB:

- اسکن آسیب‌پذیری روی SBOM اجرا شود ولی نتیجه‌اش «گزارش» است، نه دروازه انتشار محصولی.
- هر یافته بحرانی باید یا اصلاح شود، یا VEX با دلیل (`not_affected` با justification) داشته باشد، یا صریحاً به‌عنوان ریسک LAB پذیرفته شود.
- `[ممنوع-LAB]` حذف ساکت یافته‌ها از گزارش برای سبز نشان‌دادن پایپ‌لاین.

---

## ۶. Manifest و Provenance

### ۶.۱ manifest.json

`[پیشنهاد]` فایل مرکزی که امضا روی آن می‌نشیند:

```json
{
  "schema": "homenet.lab.manifest/v1",
  "lab_only": true,
  "target": "d5h",
  "git_commit": "<40-hex>",
  "git_dirty": false,
  "source_date_epoch": 0,
  "build_recipe_hash": "sha256:...",
  "toolchain_lock_hash": "sha256:...",
  "input_manifest_hash": "sha256:...",
  "artifacts": [
    {"path": "homenet-d5h-lab.img", "sha256": "...", "size": 0, "kind": "raw-image"}
  ],
  "sbom": {"path": "sbom.cdx.json", "sha256": "...", "format": "CycloneDX", "spec_version": "1.6"},
  "reproducibility": {"builds_compared": 2, "identical": true, "diffoscope_report": null}
}
```

قوانین:

- مسیرها نسبی و بدون `..`.
- هیچ timestamp جاری؛ فقط epoch.
- ترتیب کلیدها و آرایه‌ها پایدار.
- `target` فقط `d5h` یا `x28`؛ هر مقدار دیگر خطای سخت.
- اگر `git_dirty=true` باشد، فیلد `release_lab_eligible=false` اجباری است.

### ۶.۲ provenance

`[مشاهده‌شده]` provenance در SLSA سندی ساخت‌یافته است که subject و digest آرتیفکت، builder، نوع بیلد، invocation و materials/ورودی‌ها را نام می‌برد.

منبع: https://runbook.academy/courses/kubernetes/lessons/kubernetes-lxiv-06-slsa-provenance/
منبع: https://slsa.dev/spec/v1.0-rc1/requirements

`[پیشنهاد]` provenance آزمایشگاهی HomeNet OS (in-toto/SLSA-شکل، بدون ادعای سطح):

```json
{
  "_type": "https://in-toto.io/Statement/v1",
  "subject": [{"name": "manifest.json", "digest": {"sha256": "..."}}],
  "predicateType": "https://slsa.dev/provenance/v1",
  "predicate": {
    "buildDefinition": {
      "buildType": "homenet/lab-build/v1",
      "externalParameters": {"target": "x28"},
      "resolvedDependencies": [
        {"uri": "git+...", "digest": {"gitCommit": "..."}}
      ]
    },
    "runDetails": {
      "builder": {"id": "homenet-lab-builder/v1"},
      "metadata": {"invocationId": "..."}
    }
  }
}
```

- `invocationId` اگر تصادفی است، بیرون از ایمیج و manifest می‌ماند؛ تکرارپذیری ایمیج را خراب نمی‌کند ولی provenance دو بیلد را متفاوت می‌کند؛ این تفاوت باید آگاهانه باشد.
- materials باید inputs.lock و toolchain.lock را با هش شامل شود.

---

## ۷. امضا: گزینه‌ها و تصمیم LAB

### ۷.۱ usign (الگوی OpenWrt)

`[مشاهده‌شده]` usign ابزار امضای Ed25519 در اکوسیستم OpenWrt است: ساخت جفت‌کلید با `usign -G`، امضا با `usign -S -m file -s sec -x file.sig` و راستی‌آزمایی با `usign -V -m file -x file.sig -p pub`؛ امضا روی کل فایل نهایی است و هر تغییر پس از امضا، حتی padding، آن را باطل می‌کند.

منبع: https://hermetry.com/docs/devices/build-and-sign-firmware/

`[استنباط]` مزیت: هم‌خانواده با OpenWrt و کوچک. عیب: اکوسیستم عمومی کوچک‌تر از Sigstore و مدیریت کلید کاملاً با خودمان است.

### ۷.۲ minisign

`[مشاهده‌شده]` minisign ابزار ساده امضای فایل با Ed25519 (و در نسخه‌های جدیدتر SLH-DSA) است؛ `minisign -G -E` جفت‌کلید Ed25519 می‌سازد، `-S -m file` امضا و `-V -m file -p pub` راستی‌آزمایی می‌کند؛ trusted comment امضاشده می‌تواند نام فایل/نسخه را برای جلوگیری از downgrade حمل کند.

منبع: https://jedisct1.github.io/minisign/

`[استنباط]` مزیت: تجربه کاربری ساده، trusted comment. عیب: روی دستگاه/بوت‌لودر به‌صورت بومی فرض نمی‌شود.

### ۷.۳ Sigstore / cosign

`[مشاهده‌شده]` در cosign حالت keyless با OIDC: Fulcio گواهی کوتاه‌عمر (حدود ۱۰ دقیقه) صادر می‌کند، cosign digest را امضا می‌کند، امضا به‌صورت آرتیفکت OCI کنار ایمیج ذخیره و رویداد در Rekor (لاگ شفافیت) ثبت می‌شود؛ راستی‌آزمایی keyless باید `--certificate-identity` و `--certificate-oidc-issuer` را بررسی کند، وگرنه فقط ثابت می‌شود «کسی» امضا کرده است. همچنین باید digest امضا شود نه tag متغیر.

منبع: https://www.linuxlab.io/en/p/linux/kb/image-signing-cosign
منبع: https://stackharbor.com/en/knowledge-base/cosign-container-image-signing-verification/

`[استنباط]` مزیت: بدون کلید بلندعمر، هویت پایپ‌لاین، لاگ عمومی. عیب برای LAB آفلاین/خصوصی: وابستگی به سرویس‌های عمومی و افشای متادیتا در لاگ شفافیت؛ برای پروژه خصوصی آزمایشگاهی شاید نامطلوب باشد.

### ۷.۴ تصمیم پیشنهادی

`[پیشنهاد]` دو لایه، با نقش روشن:

1. **امضای اصلی LAB روی manifest**: Ed25519 با usign یا minisign (انتخاب با تست روی محیط واقعی؛ هر دو را هم‌زمان به‌عنوان «اصلی» اعلام نکنید).
2. **attestation اختیاری پایپ‌لاین**: cosign روی digest بسته انتشار/کانتینر بیلد، فقط اگر انتشار از مسیر OCI/CI عمومی می‌گذرد و افشای Rekor پذیرفته شده است.

قوانین سخت:

- امضا روی `manifest.json` نهایی + در صورت نیاز امضای جداگانه روی هر آرتیفکت؛ manifest هش همه را دارد، پس امضای manifest به‌صورت غیرمستقیم همه را پوشش می‌دهد.
- trusted comment / پیام امضا باید شامل `target`، `git_commit` کوتاه، و `LAB_ONLY` باشد تا امضای D5H برای X28 یا برعکس بازپخش نشود.
- کلید خصوصی LAB: رمزدار، بیرون از ریپو، با پشتیبان آفلاین و فهرست دارندگان. کلید LAB هرگز کلید release آینده نیست؛ از ابتدا با نام `lab` ساخته شود.
- چرخش کلید: کلید عمومی قدیم برای راستی‌آزمایی آرشیو نگه داشته شود؛ manifest نام/اثرانگشت کلید را ثبت کند.
- ابطال: فایل `revoked-keys.txt` امضاشده با کلید نگه‌دارنده جدا؛ در LAB ساده ولی از روز اول موجود باشد.
- `[ممنوع-LAB]` امضای خودکار هر بیلدی که تست تکرارپذیری یا SBOM را رد کرده است.

### ۷.۵ راستی‌آزمایی سمت مصرف‌کننده آزمایشگاهی

```bash
# 1) هش‌ها
sha256sum -c SHA256SUMS
# 2) امضای manifest (نمونه usign)
usign -V -m manifest.json -x manifest.json.sig -p homenet-lab.pub
# 3) تطابق target و commit داخل manifest با انتظار
jq -e '.lab_only==true and (.target=="d5h" or .target=="x28")' manifest.json
# 4) هش SBOM داخل manifest با فایل SBOM
# 5) در صورت cosign: بررسی هویت و issuer، نه فقط وجود امضا
```

`[پیشنهاد]` اسکریپت `verify-lab-bundle.sh` باید آفلاین کار کند، خروجی خوانا بدهد، و با اولین خطا متوقف شود (`set -eu` و کد خروج غیرصفر).

---

## ۸. مقایسه دو بیلد و diffoscope

`[مشاهده‌شده]` diffoscope فایل‌ها/آرشیوها/دایرکتوری‌ها را عمیق مقایسه می‌کند، آرشیوها را باز می‌کند و فرمت‌های باینری را به شکل خواناتر تبدیل می‌کند؛ برای فهمیدن اینکه چرا دو بیلد یک پکیج خروجی متفاوت داده‌اند ساخته شده و کد خروجش ۰ برای یکسان، ۱ برای متفاوت و ۲ برای مشکل است. از جمله SquashFS، tar، zip و پکیج‌های OpenWrt `.ipk` را می‌شناسد.

منبع: https://manpages.debian.org/unstable/diffoscope-minimal/diffoscope.1.en.html

`[پیشنهاد]` رویه:

1. بیلد A و B در محیط تمیز جدا؛ مسیر، hostname ظاهری و زمان شروع متفاوت.
2. اول `sha256sum` همه آرتیفکت‌های اعلام‌شده مقایسه شود.
3. اگر یکسان: گزارش `identical: true` در manifest.
4. اگر متفاوت: diffoscope روی جفت فایل‌ها، گزارش HTML/JSON به‌عنوان آرتیفکت CI نگه داشته شود، پایپ‌لاین قرمز شود، امضا انجام نشود.
5. اختلاف مجاز فقط با allowlist کتبیِ دلیل‌دار ممکن است؛ مثلاً فایل امضای appendشده که عمداً جدا شده. Allowlist بدون تاریخ انقضا و مالک ممنوع.

---

## ۹. ساختار بسته انتشار آزمایشگاهی

```text
homenet-<target>-lab-<commit7>/
  manifest.json
  manifest.json.sig
  homenet-lab.pub
  SHA256SUMS
  sbom.cdx.json
  sbom.spdx.json            # اختیاری
  provenance.intoto.json    # اختیاری ولی توصیه‌شده
  artifacts/
    homenet-<target>-lab.img
    ...                      # فقط آرتیفکت‌های اعلام‌شده در manifest
  VERIFY_FA.md               # دستور راستی‌آزمایی فارسی، آفلاین
  REPRODUCE_FA.md            # دستور بازبیلد با همان commit و lockها
```

- نام دایرکتوری شامل commit کوتاه و target است؛ تاریخ جاری در نام نیست.
- `SHA256SUMS` مرتب و با مسیر نسبی.
- هیچ فایل اضافه‌ای بیرون از manifest در بسته نیست؛ فایل اضافه = خطای تست بسته‌بندی.

---

## ۱۰. تهدیدها و پاسخ طراحی

| تهدید | پاسخ `[پیشنهاد]` |
|---|---|
| تعویض ایمیج در مسیر انتقال | هش در manifest + امضای manifest |
| امضای معتبر ولی برای دستگاه اشتباه | `target` داخل manifest و trusted comment؛ تست منفی D5H/X28 |
| downgrade به بیلد قدیمی امضاشده | commit و epoch در manifest؛ سیاست حداقل نسخه در ابزار LAB؛ trusted comment نسخه‌دار |
| آلودگی cache بیلد | بیلد نهایی بدون cache مشترک یا با cache قفل‌شده به هش ورودی؛ بیلد B بدون cache A |
| وابستگی «latest» | inputs.lock با هش؛ رد بیلد در صورت URL بدون هش |
| نشت کلید LAB | کلید جدا از release آینده، رمزدار، دسترسی محدود، رویه ابطال و چرخش |
| SBOM ناقص ولی سبز | تست پوشش: هر پکیج rootfs یا در SBOM هست یا در فهرست استثنای دلیل‌دار |
| provenance جعلی توسط گام بیلد | جداسازی job امضا از job بیلد؛ در مسیر SLSA، تولید provenance بیرون از گام‌های کاربر |
| زمان/مسیر نشت‌کرده در ایمیج | تست دو بیلد با مسیر و زمان متفاوت + diffoscope |

`[مشاهده‌شده]` درس SLSA این است که provenance بدون راستی‌آزمایی مصرف‌کننده فقط برچسب است؛ سمت مصرف باید با ابزاری مثل `slsa-verifier` هش، هویت امضاکننده و منبع را بررسی کند.

منبع: https://safeguard.sh/resources/blog/slsa-level-3-in-practice-what-it-takes

---

## ۱۱. تسک‌های کدنویس (Coder Tasks)

هر تسک: خروجی مشخص + تست پذیرش. ترتیب پیشنهادی اجرا از بالا به پایین است.

### T1 — قفل محیط بیلد

- `[پیشنهاد]` ساخت `build/toolchain.lock.yaml` و `build/inputs.lock.yaml` با نسخه و SHA-256 هر ورودی.
- اسکریپت `build/check-locks.sh` که ورودی بدون هش یا «latest» را رد کند.
- پذیرش: حذف هش یک ورودی در تست، بیلد را قرمز کند.

### T2 — نرمال‌سازی محیط

- `[پیشنهاد]` `build/env.sh` شامل `SOURCE_DATE_EPOCH` از commit، `TZ=UTC`، `LC_ALL=C.UTF-8`، `umask 022`، `PYTHONHASHSEED=0`، پرچم‌های prefix-map و `-Wdate-time`.
- پذیرش: grep در خروجی ایمیج برای مسیر خانه کاربر و تاریخ جاری نتیجه نداشته باشد.

### T3 — packaging قطعی

- `[پیشنهاد]` tar/zip/cpio/squashfs با ترتیب، مالک، mtime و پارامتر فشرده‌سازی صریح؛ `gzip -n`.
- پذیرش: دو packaging از یک staging با ترتیب ساخت فایل متفاوت، هش یکسان بدهند.

### T4 — manifest ساز

- `[پیشنهاد]` `tools/make_manifest.py` با schema بخش ۶.۱، sort پایدار، رد target غیر از `d5h`/`x28`، رد درخت کثیف برای release-lab.
- پذیرش: تست واحد برای target نامعتبر، مسیر `..`، و dirty بودن.

### T5 — SBOM ساز و نرمال‌ساز

- `[پیشنهاد]` تولید CycloneDX از rootfs (ابزار انتخابی با نسخه قفل‌شده؛ مثلاً Syft) + `tools/normalize_sbom.py` برای timestamp/serialNumber/ترتیب/مسیر.
- پذیرش: دو اجرای SBOM از یک rootfs، پس از نرمال‌سازی، هش یکسان بدهند؛ schema validation سبز باشد.

### T5b — پوشش SBOM

- `[پیشنهاد]` `tools/check_sbom_coverage.py`: مقایسه فهرست پکیج‌های rootfs با کامپوننت‌های SBOM و فهرست استثناها.
- پذیرش: حذف مصنوعی یک کامپوننت در تست، چک را قرمز کند.

### T6 — بیلد دوتایی و مقایسه

- `[پیشنهاد]` `tools/repro_check.sh`: بیلد A/B با مسیر و hostname ظاهری متفاوت، مقایسه هش، اجرای diffoscope هنگام اختلاف و نگه‌داری گزارش.
- پذیرش: تزریق timestamp جاری در یک فایل آزمایشی، repro_check را قرمز و گزارش diffoscope تولید کند.

### T7 — امضا و راستی‌آزمایی LAB

- `[پیشنهاد]` انتخاب usign یا minisign با سند تصمیم کوتاه؛ `tools/sign_lab.sh` و `tools/verify_lab_bundle.sh` آفلاین.
- کلید LAB با نام صریح `homenet-lab`؛ هیچ کلید خصوصی در ریپو یا لاگ.
- پذیرش: تغییر یک بایت ایمیج یا manifest، راستی‌آزمایی را رد کند؛ امضای D5H برای بسته X28 رد شود.

### T8 — provenance

- `[پیشنهاد]` `tools/make_provenance.py` مطابق بخش ۶.۲؛ materials شامل commit، inputs.lock و toolchain.lock با هش.
- پذیرش: تغییر inputs.lock بدون تغییر provenance در تست آشکار شود (هش materials ناهمخوان).

### T9 — بسته‌بندی انتشار LAB

- `[پیشنهاد]` `tools/package_lab.sh` مطابق بخش ۹؛ فایل اضافه بیرون از manifest خطاست.
- پذیرش: افزودن فایل دستی به بسته در تست، verify را قرمز کند.

### T10 — مستندات فارسی مصرف‌کننده

- `[پیشنهاد]` `VERIFY_FA.md` و `REPRODUCE_FA.md` داخل هر بسته؛ بدون فرض اینترنت.
- پذیرش: فردی غیر از سازنده، فقط با این دو فایل، بسته را راستی‌آزمایی و بازبیلد آزمایشی کند و نتیجه را ثبت کند.

### T11 — دروازه CI آزمایشگاهی

- `[پیشنهاد]` ترتیب دروازه‌ها: locks → build A → build B → compare → SBOM → coverage → manifest → sign (فقط اگر همه سبز) → verify مستقل.
- پذیرش: قرمز شدن هر دروازه، امضا را متوقف کند؛ لاگ CI هیچ رازی چاپ نکند.

---

## ۱۲. تست‌ها (Tests)

### ۱۲.۱ تست واحد

- `test_manifest_rejects_unknown_target`
- `test_manifest_rejects_dirty_release_lab`
- `test_manifest_stable_key_order`
- `test_sbom_normalize_idempotent` — نرمال‌سازی دوباره، خروجی را عوض نکند.
- `test_sbom_serial_derived_from_manifest_hash`
- `test_inputs_lock_requires_sha256`

### ۱۲.۲ تست یکپارچگی

- `test_two_builds_identical_hashes` — قلب سند؛ برای هر target جدا: D5H و X28.
- `test_build_path_leak_absent` — بیلد در دو مسیر متفاوت.
- `test_build_time_leak_absent` — دست‌کاری زمان شروع ظاهری (faketime در صورت امکان) بدون تغییر خروجی.
- `test_tar_packaging_order_independent`
- `test_sbom_covers_rootfs_packages`
- `test_sign_verify_roundtrip`
- `test_verify_rejects_tampered_artifact`
- `test_verify_rejects_wrong_target_signature`
- `test_verify_rejects_extra_file_in_bundle`
- `test_provenance_materials_match_locks`

### ۱۲.۳ تست منفی امنیتی

- امضا با کلید عمومی اشتباه رد شود.
- manifest با `lab_only=false` در ابزار LAB رد شود.
- SBOM با schema نامعتبر رد شود، نه اینکه ساکت نادیده گرفته شود.
- ورودی دانلودی با هش ناهمخوان، پیش از کامپایل متوقف شود.
- کلید خصوصی در خروجی بیلد/بسته/لاگ پیدا نشود (اسکن الگو + فهرست فایل‌ها).

### ۱۲.۴ معیار خروج از LAB برای این زیرسیستم

`[پیشنهاد]` فقط وقتی همه برقرار است می‌توان از «پایپ‌لاین LAB» به بحث انتشار جدی رفت:

1. سه بیلد متوالیِ تمیز برای هر target با هش یکسان.
2. بازبیلد توسط شخص/ماشین دوم فقط با مستندات بسته.
3. SBOM با پوشش کامل پکیج‌ها و بدون `UNKNOWN` بی‌توضیح.
4. رویه چرخش و ابطال کلید یک بار در تمرین اجرا شده باشد.
5. تصمیم کتبی درباره cosign/Rekor و افشای متادیتا، یا رد آگاهانه آن.

تا آن زمان برچسب همه خروجی‌ها `LAB_ONLY` می‌ماند.

---

## ۱۳. پرسش‌های باز

- `[نامشخص]` تول‌چین و قالب ایمیج واقعی D5H و X28 در این سند فرض نشده‌اند؛ T1 باید با شواهد پروژه پر شود.
- `[نامشخص]` آیا sysupgrade/مکانیزم آپدیت هر دستگاه امضای usign را می‌شناسد یا نه؛ پاسخش روی انتخاب T7 اثر می‌گذارد ولی جلوی امضای manifest در آزمایشگاه را نمی‌گیرد.
- `[نامشخص]` blobهای مجاز و لایسنس‌هایشان؛ تا روشن نشود SBOM آن‌ها را صریح و با `NOASSERTION` نشان می‌دهد.
- `[پیشنهاد]` انتخاب نهایی CycloneDX 1.6 در برابر 1.7 با تست ابزار مصرف‌کننده SBOM انجام شود، نه با سلیقه.

---

## ۱۴. منابع

- مشخصات `SOURCE_DATE_EPOCH`: https://reproducible-builds.org/specs/source-date-epoch/
- راهنمای `SOURCE_DATE_EPOCH`: https://reproducible-builds.org/docs/source-date-epoch/
- چک‌لیست عملی تکرارپذیری: https://kettlebuild.org/articles/reproducible-builds-checklist.html
- آرشیوهای تکرارپذیر: https://sparkles-docs.pages.dev/research/content-addressing/reproducible-archives
- فرمت‌های SBOM: https://craci.com/sbom-formats
- مقایسه CycloneDX و SPDX: https://softwsp.com/guides/cyclonedx-vs-spdx-sbom-formats/
- CycloneDX و SPDX برای فریمور: https://iotbastion.com/posts/cyclonedx-vs-spdx-firmware/
- شروع Syft: https://oss.anchore.com/docs/guides/sbom/getting-started/
- راهنمای Syft: https://craci.com/syft-sbom
- امضای usign در OpenWrt: https://hermetry.com/docs/devices/build-and-sign-firmware/
- کانفیگ بیلد OpenWrt (`SIGN_FIRMWARE` و `REPRODUCIBLE_DEBUG_INFO`): https://raw.githubusercontent.com/openwrt/openwrt/main/config/Config-build.in
- minisign: https://jedisct1.github.io/minisign/
- cosign و Sigstore: https://www.linuxlab.io/en/p/linux/kb/image-signing-cosign
- راستی‌آزمایی cosign: https://stackharbor.com/en/knowledge-base/cosign-container-image-signing-verification/
- SLSA سطح ۳ در عمل: https://safeguard.sh/resources/blog/slsa-level-3-in-practice-what-it-takes
- الزامات SLSA: https://slsa.dev/spec/v1.0-rc1/requirements
- provenance در SLSA: https://runbook.academy/courses/kubernetes/lessons/kubernetes-lxiv-06-slsa-provenance/
- diffoscope: https://manpages.debian.org/unstable/diffoscope-minimal/diffoscope.1.en.html

---

## ۱۵. جمله پایانی برای مجری

`[پیشنهاد]` اگر فقط یک جمله از این سند اجرا شود، این باشد:

> **بدون دو بیلد یکسان، SBOM نرمال‌شده و manifest امضاشده، هیچ آرتیفکت D5H/X28 حتی در آزمایشگاه «قابل اعتماد» نامیده نمی‌شود؛ و با هر سه هم هنوز فقط `LAB_ONLY` است.**
