# زنجیرهٔ تأمین، SBOM، امضا و انطباق مجوزها — HomeNet OS

> **وضعیت:** `LAB_ONLY` — سند پژوهشی و طراحی؛ مجوز انتشار، فلش، یا ادعای آماده‌بودن محصول نیست.
> **دامنهٔ سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28. هر دستگاه دیگر فقط مرجع پژوهشی است و هدف پشتیبانی نیست.
> **فرض معماری این سند:** فضای کاربری (userspace) مبتنی بر مؤلفه‌های OpenWrt و موتورهای sing-box/Xray روی کرنل فروشنده (vendor kernel) نسخهٔ 4.19 اجرا می‌شود. این فرض از تکلیف پژوهش آمده است؛ برای هر دستگاه جداگانه باید با مدرک دستگاهی اثبات شود.
> **تاریخ دسترسی به همهٔ منابع:** 2026-12-26
> **هشدار حقوقی:** این سند مشاورهٔ حقوقی نیست. پیش از هر توزیع عمومی/تجاری، بازبینی وکیل متخصص مجوزهای متن‌باز لازم است.

## ۱. روش و برچسب‌های اطمینان

هر ادعای factual در این سند یکی از برچسب‌های زیر را دارد و کنار آن URL و تاریخ دسترسی آمده است. توصیه‌های طراحی، حتی اگر منطقی باشند، `INFERRED` هستند و نباید به‌عنوان واقعیت بیرونی خوانده شوند.

| برچسب | معنا |
|---|---|
| `CONFIRMED` | مستقیماً در منبع اولیه/رسمی دیده شد. |
| `STRONGLY_SUPPORTED` | چند منبع معتبر هم‌جهت‌اند، ولی منبع اولیهٔ قطعی در دسترس این پژوهش نبود. |
| `REPORTED` | گزارش ثانویه؛ برای تصمیم نهایی نیازمند راستی‌آزمایی اولیه است. |
| `INFERRED` | استنتاج/توصیهٔ طراحی برای HomeNet OS؛ واقعیت اثبات‌شدهٔ بیرونی نیست. |
| `UNKNOWN` | در این پژوهش اثبات نشد؛ نباید در کد، مستندات کاربر یا ادعای انتشار فرض گرفته شود. |

### ۱.۱ آنچه دربارهٔ دو دستگاه نمی‌دانیم

- `UNKNOWN` — نسخهٔ دقیق کرنل، پچ‌های فروشنده، ماژول‌های باینری، زنجیرهٔ بوت و سازوکار به‌روزرسانی D5H-EA62 در این پژوهش اثبات نشد؛ منبع دستگاهی در دامنهٔ این تکلیف بررسی نشد. (بدون URL؛ نبودِ مدرک، نه مدرکِ نبودن — دسترسی: 2026-12-26)
- `UNKNOWN` — همین موارد برای ZLT X28 نیز در این پژوهش اثبات نشد. (بدون URL؛ دسترسی: 2026-12-26)
- `INFERRED` — بنابراین طراحی زنجیرهٔ تأمین باید «کرنل 4.19 فروشنده» را یک ورودی خارجیِ غیرقابل‌بازسازی (non-reproducible external input) با هش و منشأ ثبت‌شده بداند، نه بخشی از بیلد قابل‌تکرار HomeNet OS. اگر بعداً سورس کرنل و toolchain آن به دست آمد، این طبقه‌بندی باید بازبینی شود.
- `INFERRED` — هیچ نتیجهٔ این سند به‌تنهایی اجازهٔ فلش یا توزیع ایمیج برای D5H-EA62/X28 نمی‌دهد؛ گیت‌های بازیابی (recovery) و شواهد دستگاهی، پیش‌شرط جداگانه‌اند.

## ۲. خلاصهٔ تصمیم پیشنهادی

| موضوع | تصمیم پیشنهادی | برچسب |
|---|---|---|
| فرمت SBOM اصلی | CycloneDX JSON برای هر آرتیفکت منتشرشده + SPDX JSON به‌عنوان خروجی دوم از همان دادهٔ canonical | `INFERRED` |
| امضای روی دستگاه | Ed25519 آفلاین با قالب سازگار با usign/signify یا minisign؛ کلید عمومی پین‌شده در ایمیج/آپدیتر، fail-closed | `INFERRED` |
| امضای CI/شفافیت | Sigstore/cosign keyless فقط برای provenance و SBOM در CI؛ نه جایگزین امضای آفلاین روی دستگاه | `INFERRED` |
| بیلد قابل‌تکرار | دو بیلد مستقل از یک commit با `SOURCE_DATE_EPOCH` ثابت و مقایسهٔ هش‌به‌هش؛ اختلاف = شکست انتشار | `INFERRED` |
| پین‌کردن وابستگی | نسخهٔ دقیق + هش محتوا برای همه‌چیز: Go (`go.mod`/`go.sum`)، پکیج‌های OpenWrt (`PKG_HASH`)، toolchain و ایمیج CI با digest | `INFERRED` |
| مدل مجوز موتورها | sing-box و Xray به‌صورت فرایندهای جداگانه (aggregation) اجرا شوند، نه لینک ایستا به کد اختصاصی HomeNet OS، مگر با تصمیم حقوقی صریح | `INFERRED` |
| بستهٔ سورس متناظر | برای هر انتشار باینری، آرشیو Corresponding Source + اعلان‌ها (notices) + SBOM + هش‌ها هم‌زمان منتشر شود | `INFERRED` |

دلیل کوتاه این انتخاب‌ها در بخش‌های بعدی با شواهد آمده است.

## ۳. SBOM: CycloneDX و SPDX

### ۳.۱ شواهد

- `CONFIRMED` — CycloneDX یک استاندارد Bill of Materials از OWASP است که به‌صورت ECMA-424 منتشر شده و SBOM، HBOM، CBOM و VEX را پشتیبانی می‌کند و در JSON/XML/Protocol Buffers ارائه می‌شود. https://owasp.github.io/www-project-cyclonedx/ (دسترسی: 2026-12-26)
- `CONFIRMED` — SPDX به‌عنوان ISO/IEC 5962:2021 منتشر و استاندارد بین‌المللی SBOM برای امنیت، انطباق مجوز و مصنوعات زنجیرهٔ تأمین شناخته شده است. https://www.linuxfoundation.org/press/featured/spdx-becomes-internationally-recognized-standard-for-software-bill-of-materials?hs_amp=true (دسترسی: 2026-12-26)
- `CONFIRMED` — ابزار Syft از Anchore می‌تواند از ایمیج کانتینر و فایل‌سیستم SBOM بسازد و خروجی SPDX و CycloneDX بدهد. https://oss.anchore.com/docs/guides/sbom/getting-started/ (دسترسی: 2026-12-26)
- `REPORTED` — نسخه‌های جاری مشخصات (مانند CycloneDX 1.7 یا SPDX 3.x) در منابع ثانویه گزارش شده‌اند؛ این پژوهش نسخهٔ دقیق را از متن هنجاری استاندارد راستی‌آزمایی نکرد، پس پین‌کردن نسخهٔ schema باید هنگام پیاده‌سازی از منبع رسمی انجام شود. https://owasp.github.io/www-project-cyclonedx/ (دسترسی: 2026-12-26)

### ۳.۲ طراحی برای HomeNet OS

- `INFERRED` — یک مدل دادهٔ canonical داخلی نگه دارید و هر دو فرمت را از آن تولید کنید؛ تولید مستقل دو SBOM با دو ابزار متفاوت، اختلاف خاموش (drift) می‌سازد.
- `INFERRED` — برای هر مؤلفه دست‌کم این فیلدها الزامی باشد: نام، نسخهٔ دقیق، `purl` یا شناسهٔ معادل، هش SHA-256 سورس و باینری، عبارت مجوز SPDX، URL منشأ، commit/tag دقیق، و رابطهٔ وابستگی (مستقیم/گذرا).
- `INFERRED` — مؤلفه‌های فروشنده (کرنل 4.19، ماژول‌ها، blobهای باینری، bootloader) حتی اگر سورس ندارند باید در SBOM با برچسب `vendor-binary`، هش، منشأ ادعایی و وضعیت مجوز `UNKNOWN` بیایند؛ حذف آن‌ها SBOM را دروغین می‌کند.
- `INFERRED` — SBOM باید به هش دقیق آرتیفکت نهایی گره بخورد (subject digest) و همراه آن امضا شود؛ SBOM بدون پیوند به باینری مشخص، فقط فهرست آرزوست.
- `INFERRED` — اسکن فایل‌سیستم نهایی (مانند Syft روی rootfs) مکمل است، نه جایگزین SBOM ساخته‌شده از lockfileها؛ اسکنر ممکن است مؤلفهٔ لینک‌شدهٔ ایستا در باینری Go را نبیند یا نسخه را حدس بزند.
- `INFERRED` — در CI، اختلاف بین SBOM و lockfileها (مؤلفهٔ اضافه/حذف‌شده/بدون مجوز) باید build را قرمز کند، نه فقط هشدار بدهد.

### ۳.۳ دام‌های رایج

- `INFERRED` — SBOM تولیدشده پس از انتشار، از روی حافظهٔ توسعه‌دهنده، ارزش اثباتی ندارد؛ باید در همان pipeline و از همان ورودی‌های پین‌شده ساخته شود.
- `INFERRED` — ثبت مجوز به‌صورت متن آزاد («GPL») کافی نیست؛ عبارت SPDX دقیق لازم است، چون تفاوت `GPL-2.0-only` با `GPL-2.0-or-later` نتیجهٔ حقوقی را عوض می‌کند.
- `UNKNOWN` — کامل‌بودن شناسایی همهٔ وابستگی‌های گذرای Go و پکیج‌های OpenWrt با یک ابزار واحد در این پژوهش اثبات نشد؛ اعتبارسنجی با نمونهٔ واقعی rootfs لازم است. (بدون URL؛ دسترسی: 2026-12-26)

## ۴. امضا: Ed25519 / minisign / Sigstore

### ۴.۱ شواهد

- `CONFIRMED` — minisign ابزاری ساده برای امضا و راستی‌آزمایی فایل است و کلیدهای Ed25519 را پشتیبانی می‌کند؛ در نسخه‌های جدیدتر SLH-DSA پیش‌فرض شده و Ed25519 با گزینهٔ `-E` ساخته می‌شود. https://jedisct1.github.io/minisign/ (دسترسی: 2026-12-26)
- `CONFIRMED` — مخزن رسمی minisign نیز پشتیبانی Ed25519 در کنار SLH-DSA و فایل امضای `.minisig` برای کلید Ed25519 را مستند می‌کند. https://github.com/jedisct1/minisign (دسترسی: 2026-12-26)
- `CONFIRMED` — usign در OpenWrt امضای کلید عمومی با الگوریتم Ed25519 ارائه می‌کند و کلیدها/امضاهایش با signify در OpenBSD سازگارند. https://github.com/openwrt/usign/blob/master/README (دسترسی: 2026-12-26)
- `CONFIRMED` — cosign از Sigstore می‌تواند کانتینرها را با کلیدهای ephemeral و احراز هویت OIDC (keyless) یا با کلید محلی/KMS امضا کند و برای blob نیز bundle امضا بسازد. https://docs.sigstore.dev/cosign/signing/signing_with_containers/ (دسترسی: 2026-12-26)
- `CONFIRMED` — راهنمای سریع Sigstore امضای blob و کانتینر با cosign و درخواست گواهی از Fulcio را شرح می‌دهد. https://docs.sigstore.dev/quickstart/quickstart-cosign/ (دسترسی: 2026-12-26)
- `REPORTED` — چارچوب SLSA برای provenance سطوح Build L0 تا L3 تعریف می‌کند و provenance آن یک attestation از نوع in-toto است؛ جزئیات نسخهٔ جاری در این پژوهش از منبع اولیهٔ SLSA راستی‌آزمایی نشد. https://patchpace.com/guides/slsa (دسترسی: 2026-12-26)

### ۴.۲ مقایسه و انتخاب

| معیار | Ed25519 آفلاین (usign/minisign) | Sigstore/cosign keyless |
|---|---|---|
| نیاز به شبکه هنگام راستی‌آزمایی روی مودم | `INFERRED` — ندارد؛ کلید عمومی پین‌شده کافی است. | `INFERRED` — برای بررسی زنجیرهٔ گواهی/لاگ شفافیت معمولاً به دادهٔ آنلاین یا bundle کامل نیاز دارد؛ روی مودم آفلاین شکننده است. |
| مدیریت کلید | `INFERRED` — کلید خصوصی بلندمدت باید آفلاین و با پشتیبان امن نگه داشته شود؛ نشت آن یعنی جعل به‌روزرسانی. | `INFERRED` — کلید بلندمدت ندارد؛ هویت OIDC و سیاست راستی‌آزمایی جای آن را می‌گیرد. |
| سازگاری با اکوسیستم OpenWrt | `CONFIRMED` — usign ابزار بومی OpenWrt با Ed25519 و سازگار با signify است. https://github.com/openwrt/usign/blob/master/README (دسترسی: 2026-12-26) | `INFERRED` — برای rootfs مودم، cosign روی دستگاه بار اضافی است؛ جای آن CI است. |
| شفافیت عمومی | `INFERRED` — ندارد، مگر هش/امضا جداگانه منتشر شود. | `CONFIRMED` — مدل cosign بر گواهی Fulcio و لاگ شفافیت Sigstore تکیه دارد. https://docs.sigstore.dev/quickstart/quickstart-cosign/ (دسترسی: 2026-12-26) |

- `INFERRED` — تصمیم: روی دستگاه فقط Ed25519 آفلاین (ترجیحاً قالب usign برای سازگاری OpenWrt، یا minisign اگر ابزار میزبان ساده‌تر باشد) با کلید عمومی پین‌شده در ایمیج و رفتار fail-closed؛ در CI علاوه بر آن، cosign/Sigstore برای امضای SBOM و provenance تا هر کسی بتواند منشأ بیلد را بررسی کند.
- `INFERRED` — هرگز هر دو قالب را بدون تست سازگاری متقابل فرض نکنید: امضای minisign و usign هر دو Ed25519 هستند، ولی قالب فایل و پیش‌هش (pre-hash) آن‌ها یکی نیست؛ راستی‌آزمای روی دستگاه باید دقیقاً همان قالبی را بپذیرد که pipeline تولید می‌کند.
- `INFERRED` — چرخش کلید (key rotation) باید از روز اول طراحی شود: دست‌کم دو کلید عمومی پین‌شده (فعلی + بعدی) یا سازوکار امضای کلید جدید با کلید قدیمی؛ وگرنه نشت کلید یعنی بن‌بست برای همهٔ دستگاه‌های نصب‌شده.
- `INFERRED` — امضا باید روی مانیفست انتشار باشد که هش همهٔ فایل‌ها (ایمیج، SBOM، بستهٔ سورس، متادیتای نسخه و مدل دستگاه) را شامل شود؛ امضای تک‌فایل بدون مانیفست، جابه‌جایی فایل‌های همراه را پوشش نمی‌دهد.
- `INFERRED` — مانیفست باید مدل دستگاه (D5H-EA62 یا X28)، نسخه، و حداقل نسخهٔ قابل‌قبول (anti-rollback) را در متن امضاشده داشته باشد تا ایمیج یک دستگاه روی دیگری نصب نشود و downgrade به نسخهٔ آسیب‌پذیر ممکن نباشد.
- `UNKNOWN` — وجود secure boot، قفل bootloader یا کلید پین‌شدهٔ فروشنده روی D5H-EA62/X28 در این پژوهش اثبات نشد؛ تا اثبات آن، امضای HomeNet OS فقط در لایهٔ آپدیتر فضای کاربری معنا دارد و نباید «زنجیرهٔ اعتماد سخت‌افزاری» ادعا شود. (بدون URL؛ دسترسی: 2026-12-26)

## ۵. بیلد قابل‌تکرار (Reproducible Builds)

### ۵.۱ شواهد

- `CONFIRMED` — مشخصات `SOURCE_DATE_EPOCH` یک استاندارد مستقل از توزیع برای تبادل timestamp بیلد تعریف می‌کند؛ مقدار باید از سورس مشتق و در اجراهای مختلف بیلد قطعی (deterministic) باشد و ابزارها باید آن را برای زمان‌های جاسازی‌شده به کار ببرند. https://reproducible-builds.org/specs/source-date-epoch/ (دسترسی: 2026-12-26)
- `CONFIRMED` — مستندات Reproducible Builds می‌گوید `SOURCE_DATE_EPOCH` معمولاً زمان آخرین تغییر سورس بر حسب ثانیه از Unix epoch است و از commit گیت نیز قابل استخراج است. https://reproducible-builds.org/docs/source-date-epoch/ (دسترسی: 2026-12-26)

### ۵.۲ طراحی

- `INFERRED` — `SOURCE_DATE_EPOCH` از زمان commit انتشار گرفته و در همهٔ مراحل (کامپایل، بسته‌بندی، ساخت rootfs، آرشیوها) ثابت نگه داشته شود؛ زمان واقعی بیلد هرگز داخل آرتیفکت ننشیند.
- `INFERRED` — مسیرهای بیلد نرمال شوند (`-trimpath` در Go و معادل آن در C)، ترتیب فایل‌ها در آرشیو/ایمیج مرتب و قطعی باشد، مالک/مجوز فایل‌ها ثابت، و locale/timezone محیط بیلد پین شود (`LC_ALL=C`، `TZ=UTC`).
- `INFERRED` — معیار پذیرش: دو بیلد تمیز از یک commit روی دو محیط مستقل، هش SHA-256 یکسان برای هر آرتیفکت بدهند؛ هر اختلاف با ابزار diff (مانند diffoscope یا مقایسهٔ باینری) ریشه‌یابی و به‌عنوان باگ انتشار ثبت شود.
- `INFERRED` — کرنل و blobهای فروشنده از ادعای reproducibility مستثنا و در مانیفست با هش و برچسب `vendor-binary` مشخص شوند؛ ادعای «ایمیج کاملاً قابل‌تکرار» تا وقتی آن بخش‌ها باینری خارجی‌اند نادرست است.
- `INFERRED` — toolchain (کامپایلر، Go، ابزارهای میزبان OpenWrt) با نسخهٔ دقیق و هش پین شود؛ تغییر toolchain یعنی تغییر خروجی، حتی با سورس یکسان.
- `UNKNOWN` — قابل‌تکرار بودن بیلد فعلی HomeNet OS یا پکیج‌های منتخب OpenWrt روی toolchain موجود در این پژوهش اندازه‌گیری نشد. (بدون URL؛ دسترسی: 2026-12-26)

## ۶. پین‌کردن وابستگی‌ها (Dependency Pinning)

### ۶.۱ شواهد

- `CONFIRMED` — در Go، نسخهٔ هر وابستگیِ مؤثر در بیلد کاملاً توسط `go.mod` ماژول اصلی تعیین می‌شود و انتشار نسخهٔ جدید وابستگی به‌خودی‌خود بیلد را تغییر نمی‌دهد. https://go.dev/blog/supply-chain (دسترسی: 2026-12-26)
- `CONFIRMED` — فایل `go.sum` هش رمزنگارانهٔ هر وابستگی را نگه می‌دارد و پایگاه چک‌سام (sumdb) فهرست سراسری و فقط‌افزودنی از این هش‌هاست تا محتوای یک نسخه نتواند بی‌سروصدا عوض شود. https://go.dev/blog/supply-chain (دسترسی: 2026-12-26)
- `CONFIRMED` — در پکیج‌های OpenWrt نمونهٔ بررسی‌شده، نسخه و هش منبع با فیلدهایی مانند `PKG_VERSION` و `PKG_HASH` و مجوز با `PKG_LICENSE` در Makefile ثبت می‌شود. https://github.com/Openwrt-Passwall/openwrt-passwall-packages/blob/main/sing-box/Makefile (دسترسی: 2026-12-26)

### ۶.۲ قواعد پیشنهادی

- `INFERRED` — هیچ وابستگی با برچسب شناور (`latest`، شاخهٔ `main`، تگ متحرک ایمیج CI) وارد انتشار نشود؛ فقط نسخهٔ دقیق + هش محتوا.
- `INFERRED` — برای Go: `go.mod` و `go.sum` هر دو commit شوند، در CI دستور `go mod verify` اجرا شود و `GOPROXY`/`GOSUMDB` به مقادیر صریح پین شوند؛ استثنای `GOPRIVATE`/`GONOSUMDB` فقط با توجیه کتبی در PR.
- `INFERRED` — برای OpenWrt: هر پکیج `PKG_HASH` (یا `PKG_MIRROR_HASH`) داشته باشد و feedها به commit دقیق پین شوند، نه شاخه.
- `INFERRED` — ایمیج‌های CI و ابزارهای دانلودی (Syft، cosign، minisign) با digest یا هش فایل راستی‌آزمایی شوند؛ اجرای `curl | sh` در pipeline انتشار ممنوع باشد.
- `INFERRED` — به‌روزرسانی وابستگی فقط با PR جداگانه، diff قابل‌مشاهدهٔ lockfile و SBOM، و اجرای تست‌ها انجام شود؛ به‌روزرسانی خودکار بدون بازبینی انسانی برای موتورهای پروکسی ممنوع باشد.
- `INFERRED` — یک فایل قفل مرکزی (مانند `deps.lock.json`) منشأ، نسخه، هش و مجوز همهٔ ورودی‌های غیر-Go/non-OpenWrt (blob فروشنده، فایل‌های دانلودی، داده‌های GeoIP و مانند آن) را نگه دارد تا SBOM از روی آن کامل شود.

## ۷. انطباق GPL/MPL: sing-box، Xray، OpenWrt و کرنل 4.19

### ۷.۱ شواهد مجوز هر مؤلفه

- `STRONGLY_SUPPORTED` — sing-box تحت GPL-3.0-or-later با یک شرط اضافی دربارهٔ استفاده از نام/القای وابستگی منتشر می‌شود؛ متن مجوز در README رسمی پروژه همین را نشان می‌دهد. https://pkg.go.dev/github.com/sagernet/sing-box (دسترسی: 2026-12-26)
- `CONFIRMED` — Makefile پکیج sing-box در یک feed جامعهٔ OpenWrt مقدار `PKG_LICENSE:=GPL-3.0-or-later` را ثبت کرده است. https://github.com/Openwrt-Passwall/openwrt-passwall-packages/blob/main/sing-box/Makefile (دسترسی: 2026-12-26)
- `CONFIRMED` — مخزن رسمی Xray-core مجوز Mozilla Public License 2.0 (MPL-2.0) را اعلام می‌کند. https://github.com/XTLS/Xray-core (دسترسی: 2026-12-26)
- `CONFIRMED` — کرنل لینوکس تحت GPL-2.0-only با استثنای صریح syscall ارائه می‌شود و مرز syscall الزامات GPL را به نرم‌افزاری که از آن برای ارتباط با کرنل استفاده می‌کند گسترش نمی‌دهد. https://docs.kernel.org/process/license-rules.html (دسترسی: 2026-12-26)
- `CONFIRMED` — در فهرست پکیج‌های رسمی OpenWrt، پکیج‌های پایه‌ای مانند base-files و fstools با مجوز GPL-2.0 ثبت شده‌اند و برخی پکیج‌ها مجوزهای دیگری مانند MIT دارند؛ یعنی مجوز OpenWrt یکدست نیست و باید پکیج‌به‌پکیج ثبت شود. https://downloads.openwrt.org/releases/19.07.1/targets/brcm63xx/smp/packages/Packages (دسترسی: 2026-12-26)
- `CONFIRMED` — نمونهٔ Makefile در feed رسمی پکیج‌های OpenWrt مجوز را با `PKG_LICENSE` (در آن نمونه GPL-2.0-only) و هش منبع را با `PKG_MIRROR_HASH` ثبت می‌کند. https://github.com/openwrt/packages/blob/openwrt-23.05/utils/mmc-utils/Makefile (دسترسی: 2026-12-26)
- `CONFIRMED` — GPLv3 برای توزیع فرم شیئی (باینری) الزام می‌کند Corresponding Source ماشین‌خوانا نیز با یکی از روش‌های بخش ۶ (همراه محصول، پیشنهاد کتبی، یا دسترسی شبکه‌ای معادل) ارائه شود. https://www.gnu.org/licenses/gpl-3.0.dbk (دسترسی: 2026-12-26)
- `CONFIRMED` — MPL-2.0 یک copyleft ضعیف در سطح فایل است: سورس فایل‌های تحت MPL و تغییراتشان باید با همان مجوز در دسترس باشد و اعلان‌های کپی‌رایت/مجوز حفظ شوند، ولی اثر بزرگ‌تر (Larger Work) می‌تواند با شرایط دیگر توزیع شود. https://choosealicense.com/licenses/mozilla/ (دسترسی: 2026-12-26)

### ۷.۲ تفسیر برای معماری HomeNet OS

- `INFERRED` — اجرای sing-box و Xray به‌صورت فرایند جداگانه با ارتباط از راه سوکت/فایل پیکربندی (aggregation) مرز مجوز را روشن نگه می‌دارد؛ لینک ایستا یا جاسازی کتابخانهٔ sing-box (مانند libbox) در باینری HomeNet OS می‌تواند کل اثر ترکیبی را مشمول GPL-3.0-or-later کند و نیازمند تصمیم حقوقی صریح است.
- `INFERRED` — حتی در مدل aggregation، توزیع باینری sing-box الزام Corresponding Source برای خود sing-box و وابستگی‌های GPL آن را از بین نمی‌برد؛ «فقط یک باینری آماده دانلود کردیم» دفاع محسوب نمی‌شود.
- `INFERRED` — برای Xray تحت MPL-2.0، اگر سورس آن تغییر نکرده باشد، دست‌کم باید اعلان مجوز حفظ و راه دسترسی به سورس همان نسخه به گیرنده اعلام شود؛ اگر فایل‌های MPL تغییر کردند، همان فایل‌ها باید تحت MPL منتشر شوند.
- `INFERRED` — ترکیب GPL-3.0-or-later (sing-box) با مؤلفه‌های GPL-2.0-only در یک باینری واحد می‌تواند ناسازگار باشد؛ جداسازی فرایندی این ریسک را کم می‌کند، ولی هم‌نشینی در یک ایمیج همچنان نیازمند فهرست دقیق مجوز هر پکیج است.
- `INFERRED` — فضای کاربری روی کرنل فروشنده 4.19، تا وقتی فقط از syscall و UAPI استفاده می‌کند، طبق استثنای syscall کرنل مشمول GPL کرنل نمی‌شود؛ اما ماژول کرنلیِ مشتق یا لینک‌شده با کد داخلی کرنل داستان دیگری است و در این سند مجاز فرض نشده است.
- `UNKNOWN` — وضعیت مجوز و سورس کرنل و ماژول‌های فروشندهٔ D5H-EA62/X28 (از جمله اینکه فروشنده تعهد GPL-2.0 خود را چگونه انجام داده) در این پژوهش اثبات نشد؛ HomeNet OS نباید آن باینری‌ها را بدون بررسی حقوقی بازتوزیع کند. (بدون URL؛ دسترسی: 2026-12-26)
- `INFERRED` — نام و نشان sing-box/SagerNet و Xray/XTLS نباید طوری استفاده شود که القای تأیید رسمی کند؛ شرط اضافی sing-box دربارهٔ نام، این احتیاط را برای آن پروژه الزامی‌تر می‌کند.
- `INFERRED` — داشبورد و کد اختصاصی HomeNet OS اگر جدا از موتورها و بدون لینک به کد GPL نگه داشته شود، می‌تواند مجوز خودش را داشته باشد؛ این جدایی باید در معماری و SBOM قابل اثبات باشد، نه فقط در ادعا.

### ۷.۳ بستهٔ انطباق هر انتشار (Compliance Bundle)

- `INFERRED` — هر انتشار باینری باید هم‌زمان این‌ها را داشته باشد: (۱) SBOM در دو فرمت، (۲) آرشیو Corresponding Source دقیقاً متناظر با باینری‌ها، (۳) فایل `THIRD_PARTY_NOTICES` با متن کامل مجوزها و اعلان‌های کپی‌رایت، (۴) مانیفست هش‌ها و امضا، (۵) راهنمای بازسازی (build instructions) شامل نسخهٔ toolchain.
- `INFERRED` — پیشنهاد کتبی سورس (written offer) اگر استفاده شود، باید مدت و دامنه‌اش مطابق متن GPL باشد و مسئول پاسخ‌گویی آن مشخص باشد؛ انتشار مستقیم سورس کنار باینری ساده‌تر و کم‌ریسک‌تر است.
- `INFERRED` — اسکریپت‌های نصب/به‌روزرسانی که برای اجرای باینری GPL لازم‌اند جزو Corresponding Source محسوب می‌شوند و باید در بستهٔ سورس بیایند، نه فقط کد موتور.
- `INFERRED` — پیش از نخستین توزیع عمومی، یک بازبینی حقوقی مستقل روی همین بسته و مدل aggregation انجام و نتیجه‌اش ثبت شود؛ این سند جای آن را نمی‌گیرد.

## ۸. مدل تهدید خلاصه

- `INFERRED` — تهدید اصلی: جایگزینی ایمیج/بسته در مسیر دانلود یا آینهٔ آلوده؛ پاسخ: امضای Ed25519 آفلاین + هش در مانیفست امضاشده + fail-closed در آپدیتر.
- `INFERRED` — تهدید: وابستگی گذرای آلوده یا نسخهٔ جابه‌جاشده؛ پاسخ: پین نسخه+هش، `go.sum`/sumdb، `PKG_HASH` و diff اجباری SBOM در PR.
- `INFERRED` — تهدید: بیلد آلوده در CI؛ پاسخ: provenance امضاشده با Sigstore، بیلد قابل‌تکرار و مقایسهٔ دو بیلد مستقل پیش از امضای نهایی آفلاین.
- `INFERRED` — تهدید: نشت کلید امضای آفلاین؛ پاسخ: نگهداری آفلاین، چرخش کلید طراحی‌شده، و انتشار عمومی هش کلیدها برای راستی‌آزمایی خارج از باند.
- `INFERRED` — تهدید: ادعای نادرست انطباق مجوز و توقف توزیع؛ پاسخ: بستهٔ انطباق خودکار در pipeline و گیت CI برای مؤلفهٔ بدون مجوز/سورس.
- `UNKNOWN` — سطح دسترسی مهاجم به bootloader و ذخیره‌سازی D5H-EA62/X28 در این پژوهش اثبات نشد؛ مدل تهدید سخت‌افزاری باید پس از شواهد دستگاهی تکمیل شود. (بدون URL؛ دسترسی: 2026-12-26)

## ۹. وظایف کدنویس (Coder Tasks) و معیار پذیرش

همهٔ وظایف زیر `LAB_ONLY` هستند: بدون نوشتن روی GitHub در این پژوهش، بدون فلش و بدون تماس با سخت‌افزار واقعی؛ تست‌ها روی فایل/ایمیج نمونه و محیط شبیه‌سازی‌شده انجام شوند.

### T1 — تولید SBOM دوفرمتی از دادهٔ canonical

- کار: اسکریپت تولید CycloneDX JSON و SPDX JSON از lockfileهای Go/OpenWrt و فایل قفل مرکزی؛ شامل مؤلفه‌های `vendor-binary` با مجوز `UNKNOWN`.
- پذیرش: (۱) هر دو فایل با schema نسخهٔ پین‌شده اعتبارسنجی شوند؛ (۲) شمار مؤلفه‌ها در دو فرمت برابر باشد؛ (۳) هیچ مؤلفه‌ای بدون نسخه/هش/عبارت مجوز نماند، جز vendor با برچسب صریح؛ (۴) تست منفی: حذف یک وابستگی از lockfile بدون به‌روزرسانی SBOM، CI را قرمز کند.

### T2 — گیت پین‌کردن وابستگی

- کار: بررسی خودکار ممنوعیت `latest`/شاخهٔ شناور، اجرای `go mod verify`، وجود `PKG_HASH` برای هر پکیج OpenWrt و digest برای ایمیج‌های CI.
- پذیرش: (۱) نمونهٔ عمداً شناور در تست، build را متوقف کند؛ (۲) گزارش گیت فهرست همهٔ ورودی‌ها با نسخه+هش را چاپ کند؛ (۳) هیچ `curl | sh` در pipeline انتشار نباشد (بررسی متنی خودکار).

### T3 — امضا و راستی‌آزمایی Ed25519 آفلاین

- کار: ساخت مانیفست انتشار (مدل دستگاه، نسخه، anti-rollback، هش همهٔ فایل‌ها)، امضا با کلید آزمایشی usign/minisign و راستی‌آزمای fail-closed برای آپدیتر.
- پذیرش: (۱) تغییر یک بایت در هر فایل، راستی‌آزمایی را رد کند؛ (۲) مانیفست D5H-EA62 برای X28 و برعکس رد شود؛ (۳) نسخهٔ پایین‌تر از حداقل مجاز رد شود؛ (۴) کلید ناشناخته/امضای گمشده هرگز به «ادامه» منجر نشود؛ (۵) تست چرخش کلید: مانیفست امضاشده با کلید بعدیِ پین‌شده پذیرفته شود.

### T4 — provenance و امضای CI با Sigstore

- کار: در CI، SBOM و مانیفست با cosign (keyless یا کلید CI) امضا و bundle آن‌ها کنار آرتیفکت ذخیره شود.
- پذیرش: (۱) راستی‌آزمایی bundle آفلاین از روی فایل‌های ذخیره‌شده ممکن باشد؛ (۲) هویت امضاکننده در سیاست راستی‌آزمایی پین شده باشد، نه هر هویت OIDC؛ (۳) شکست این مرحله انتشار را متوقف کند، ولی جای امضای آفلاین T3 را نگیرد.

### T5 — بیلد قابل‌تکرار

- کار: ثابت‌کردن `SOURCE_DATE_EPOCH` از commit، نرمال‌سازی مسیر/ترتیب/مالکیت و اجرای دو بیلد تمیز مستقل در CI.
- پذیرش: (۱) هش SHA-256 همهٔ آرتیفکت‌های فضای کاربری در دو بیلد یکسان باشد؛ (۲) اختلاف عمدیِ تزریق‌شده (timestamp) توسط مقایسه‌گر گرفته شود؛ (۳) مؤلفه‌های vendor در گزارش با برچسب مستثنا از reproducibility فهرست شوند.

### T6 — بستهٔ انطباق مجوزها

- کار: تولید خودکار `THIRD_PARTY_NOTICES`، آرشیو Corresponding Source و فهرست مجوز پکیج‌به‌پکیج از روی SBOM؛ جداسازی فرایندی sing-box/Xray در معماری مستند و تست شود.
- پذیرش: (۱) هر مؤلفهٔ GPL/MPL در SBOM، ورودی متناظر در notices و سورس داشته باشد؛ (۲) مؤلفهٔ بدون مجوز یا بدون سورس، انتشار را متوقف کند؛ (۳) هیچ لینک ایستای sing-box/libbox به باینری HomeNet OS در خروجی بیلد دیده نشود (بررسی نمادها/وابستگی‌ها)؛ (۴) نام/نشان بالادستی‌ها بدون القای تأیید استفاده شده باشد (بازبینی متنی).

### T7 — سیاست کلید و انتشار

- کار: سند عملیاتی نگهداری کلید آفلاین، پشتیبان، چرخش و ابطال؛ انتشار هش کلیدهای عمومی در چند کانال.
- پذیرش: (۱) کلید خصوصی آزمایشی هرگز در مخزن/CI نباشد (اسکن راز در CI)؛ (۲) تمرین چرخش کلید روی ایمیج نمونه از ابتدا تا انتها انجام و ثبت شود؛ (۳) رویهٔ ابطال، دستگاه‌های نصب‌شده را بدون مسیر به‌روزرسانی رها نکند.

## ۱۰. ریسک‌ها و پرسش‌های باز

- `UNKNOWN` — سورس و مجوز کرنل/ماژول‌های فروشندهٔ هر دو دستگاه؛ تا روشن‌شدن، بازتوزیع آن باینری‌ها ریسک حقوقی دارد. (بدون URL؛ دسترسی: 2026-12-26)
- `UNKNOWN` — امکان secure boot و پین‌کردن کلید در سطح bootloader روی D5H-EA62/X28. (بدون URL؛ دسترسی: 2026-12-26)
- `UNKNOWN` — حجم واقعی rootfs و هزینهٔ اجرای راستی‌آزمای Ed25519 و نگهداری SBOM روی فلش محدود هر دو دستگاه؛ نیازمند اندازه‌گیری آزمایشگاهی است. (بدون URL؛ دسترسی: 2026-12-26)
- `INFERRED` — اگر در آینده لینک ایستا به sing-box لازم شود، کل مدل مجوز محصول باید از نو و با نظر حقوقی طراحی شود؛ این تصمیم نباید ضمنی و در یک PR معمولی گرفته شود.
- `INFERRED` — SBOM و امضا بدون گیت اجباری در CI به‌سرعت به تشریفات بی‌اثر تبدیل می‌شوند؛ هر سه (SBOM، امضا، reproducibility) باید شرط انتشار باشند، نه خروجی اختیاری.

## ۱۱. منابع

همهٔ منابع در 2026-12-26 دسترسی شدند:

1. OWASP CycloneDX (ECMA-424) — https://owasp.github.io/www-project-cyclonedx/
2. Linux Foundation, SPDX as ISO/IEC 5962:2021 — https://www.linuxfoundation.org/press/featured/spdx-becomes-internationally-recognized-standard-for-software-bill-of-materials?hs_amp=true
3. Anchore Syft, Getting Started — https://oss.anchore.com/docs/guides/sbom/getting-started/
4. Minisign documentation — https://jedisct1.github.io/minisign/
5. Minisign repository — https://github.com/jedisct1/minisign
6. OpenWrt usign README — https://github.com/openwrt/usign/blob/master/README
7. Sigstore, Signing Containers — https://docs.sigstore.dev/cosign/signing/signing_with_containers/
8. Sigstore, Cosign Quickstart — https://docs.sigstore.dev/quickstart/quickstart-cosign/
9. Reproducible Builds, SOURCE_DATE_EPOCH specification — https://reproducible-builds.org/specs/source-date-epoch/
10. Reproducible Builds, SOURCE_DATE_EPOCH docs — https://reproducible-builds.org/docs/source-date-epoch/
11. Go, How Go Mitigates Supply Chain Attacks — https://go.dev/blog/supply-chain
12. sing-box package/license (pkg.go.dev) — https://pkg.go.dev/github.com/sagernet/sing-box
13. sing-box OpenWrt feed Makefile (PKG_LICENSE/PKG_HASH) — https://github.com/Openwrt-Passwall/openwrt-passwall-packages/blob/main/sing-box/Makefile
14. Xray-core repository (MPL-2.0) — https://github.com/XTLS/Xray-core
15. Linux kernel licensing rules (GPL-2.0-only + syscall exception) — https://docs.kernel.org/process/license-rules.html
16. OpenWrt packages index (نمونهٔ مجوز پکیج‌به‌پکیج) — https://downloads.openwrt.org/releases/19.07.1/targets/brcm63xx/smp/packages/Packages
17. OpenWrt packages feed, mmc-utils Makefile — https://github.com/openwrt/packages/blob/openwrt-23.05/utils/mmc-utils/Makefile
18. GNU GPLv3 text — https://www.gnu.org/licenses/gpl-3.0.dbk
19. Mozilla Public License 2.0 summary/text — https://choosealicense.com/licenses/mozilla/
20. SLSA explained (منبع ثانویه، REPORTED) — https://patchpace.com/guides/slsa
