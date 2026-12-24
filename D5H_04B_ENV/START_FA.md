# HomeNet OS • آماده‌سازی 4B روی ویندوز ۶۴ بیتی

در مأموریت B1 راه‌اندازی مهمان مجاز نبود. این بستهٔ مستقل برای رفع همان پیش‌نیاز است. هیچ فایل قبلی را جایگزین نکن. فقط پوشهٔ D5H_04B_ENV را کنار D5H_04B در ریشهٔ اصلی پروژه بگذار.

## یک بار با حساب معمولی ویندوز

Node 24، نسخهٔ اصلی فایل‌های 4B و V4، حدود ۴ گیگابایت فضای آزاد روی درایو کاربر و ۴ گیگابایت حافظه برای مهمان لازم است. ISO نسخهٔ پیشنهادی حدود ۱۳۶۸ MiB است. هزینهٔ دانلود QEMU جداست. فقط QEMU روی ویندوز نصب می‌شود. لینوکس از روی تصویر زنده اجرا می‌شود. این بسته فایل اجرایی QEMU یا ISO را توزیع نمی‌کند.

بلوک زیر را در PowerShell معمولی اجرا کن. اگر نصب سفارشی قبلی داری مسیر آن را بررسی کن و نصب دوم انجام نده. درخواست UAC ممکن است برای نصب ظاهر شود. برای اجرای پروژه و QEMU دسترسی Administrator لازم نیست.

    Set-Location -LiteralPath 'D:\HomeNet OS' -ErrorAction Stop
    node .\D5H_04B_ENV\lab.cjs verify
    if ($LASTEXITCODE -ne 0) { throw 'V4 verification failed' }
    $qemuPath = Join-Path $env:ProgramFiles 'qemu\qemu-system-x86_64.exe'
    if (-not (Test-Path -LiteralPath $qemuPath -PathType Leaf)) {
        winget install --id SoftwareFreedomConservancy.QEMU --exact --source winget
    }
    if (-not (Test-Path -LiteralPath $qemuPath -PathType Leaf)) { throw 'QEMU missing at default path' }
    node .\D5H_04B_ENV\lab.cjs prepare
    if ($LASTEXITCODE -ne 0) { throw 'Media preparation failed' }

با پیام Boot media read آماده‌سازی فایل‌ها تمام شده است. این پیام به تنهایی حکم READY نیست. اگر Windows Terminal دستور node را نمی‌شناسد ولی Codex آن را دارد، نصب QEMU را خودت انجام بده و فرمان‌های Node را در ترمینالی اجرا کن که Node 24 در دسترس دارد.

## رفع مشکل دانلود

- اگر WinGet موجود نیست از صفحهٔ رسمی QEMU بخش Windows و پیوند 64-bit استفاده کن. مسیر نصب پیش‌فرض را نگه دار. فایل اجرایی ناشناس یا نسخهٔ آزمایشی را جایگزین نکن.
- prepare فقط ISO و فایل SHA-256 همان نسخه را از دامنهٔ پروژه دریافت می‌کند. مسیر پیش‌فرض در ویندوز %LOCALAPPDATA%\HomeNet4B\13.03 است. دانلود ناقص با پسوند partial باقی می‌ماند و هرگز به عنوان ISO استفاده نمی‌شود.
- اگر دانلود مستقیم قطع است، از صفحهٔ رسمی SystemRescue فایل systemrescue-13.03-amd64.iso و systemrescue-13.03-amd64.iso.sha256 را در همان پوشه بگذار. با اختلاف هش اجرا را متوقف کن. هش محلی دست‌ساز نساز. SHA-256 تطابق با مرجع دانلود را می‌سنجد. اعتبار امضای GPG جداگانه است و این برنامه آن را بررسی نمی‌کند.
- اگر نسخه در دسترس نیست نسخهٔ پایدار موجود را از منبع رسمی انتخاب کن و شماره را صراحتاً به prepare و probe و task بده. مثال ساختاری «node D5H_04B_ENV/lab.cjs prepare X.YY». تطابق مسیر بوت و ابزارهای نسخه دیگر باید دوباره بررسی شود.
- اگر امکان نصب روی ویندوز نداری، دستور را اجرا نکن. محدودیت واقعی را اعلام کن تا مسیر دیگری برای آزمایش انتخاب شود.

## تقسیم کار

۱. یک چت تازه Terra در همین پروژه باز کن. متن زیر را بفرست. ارسال این درخواست مجوز همین بررسی داخل مهمان موقت است.

    فقط D5H_04B_ENV/TERRA_B1R_FA.md را طبق محدودهٔ خودش اجرا کن. نصب و دانلود با خودم انجام شده است. اجرای probe و دسترسی root فقط داخل مهمان موقت QEMU بدون کارت شبکه را برای B1R مجاز می‌دانم. به B2 نرو.

اگر می‌خواهی خودت probe را اجرا کنی، از ریشه «node D5H_04B_ENV/lab.cjs probe» را بزن. برای بررسی همان خروجی، مسیر پوشهٔ تازه را هم به Terra بده. نیازی به دو بار اجرای موفق نیست. ماشین با شبیه‌سازی نرم‌افزاری، دو vCPU و ۴ گیگ حافظه بالا می‌آید. پنجره گرافیکی ندارد. حداکثر زمان probe ده دقیقه است. فایل boot.log مربوط به بوت و guest.log مربوط به بررسی مهمان است. دو درگاه سریال کاملاً مجازی‌اند و به هیچ درگاه سخت‌افزاری وصل نمی‌شوند. لاگ‌ها در پوشهٔ جدید زیر reports/d5h می‌مانند. برنامه فقط فایل‌های موقت خودش را جمع می‌کند.

۲. فقط با B1R=READY و بررسی شواهد، Astra را در چت تازه برای D5H_04B_ENV/ASTRA_B2_FA.md و دستور اصلی B2 به کار بگیر. اگر B1R مسدود بود اولین خطای واقعی را ارسال کن. تغییر تنظیمات ویندوز یا افزودن NAT برای رفع خطای بوت مجاز نیست.

۳. پس از تولید شواهد B2 در چت جداگانه Terra را برای D5H_04B/03_TERRA.md به کار بگیر. در این مرحله فقط شواهد همان اجرا بازبینی می‌شوند. اجرای ترافیک آزمایشی در این بسته از قبل انجام نشده است. آزمایش در QEMU هیچ ادعایی دربارهٔ سرعت D5H، نصب Firmware، عملکرد رادیو یا تجمیع واقعی سه خط ایجاد نمی‌کند.

## برگشت و منابع

برای برگشت از این مرحله کافی است دیگر ابزار را اجرا نکنی. گزارش‌ها و کش رسانه تا انتخاب خودت باقی می‌مانند. اگر QEMU را فقط برای این پروژه نصب کرده‌ای، می‌توانی بعداً از Installed apps ویندوز حذفش کنی. فایل‌های پروژهٔ قبلی و تنظیمات WSL تغییر داده نمی‌شوند.

- https://www.qemu.org/download/#windows
- https://learn.microsoft.com/windows/package-manager/winget/install
- https://www.qemu.org/docs/master/system/invocation.html
- https://www.system-rescue.org/Download/
- https://www.system-rescue.org/Detailed-packages-list/
- https://www.system-rescue.org/manual/Run_your_own_scripts_with_autorun/
- https://www.system-rescue.org/manual/Booting_SystemRescue/
