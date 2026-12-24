# دستور ادامه از وضعیت معتبر

از D:\HomeNet OS و گزارش [فاز سوم](PHASE3_FINAL_FA.md) ادامه بده. [ماتریس](IMPLEMENTATION_MATRIX.csv)، [ردیابی](REQUIREMENTS_TRACEABILITY.csv)، [قرارداد](../../../lab/d5h-ui-v3-a31f/CONTRACT.md)، [دو](CHECKPOINT_02.md) [نقطهٔ ادامه](CHECKPOINT_01.md) و [محدودیت‌ها](KNOWN_ISSUES.md) را بخوان. ابتدا AGENTS.md، وضعیت رسمی و محدودهٔ مأموریت جدید را بررسی کن. نسخهٔ معتبر تحقیق در D5H_Research_03 است. نیازی به اجرای مجدد WIFI-01 یا اعمال وصلهٔ مستندات وجود ندارد.

از ریشهٔ پروژه، برای هر مسیر نسبی در [فهرست خروجی](SHA256SUMS.csv) و [فهرست مبنا](BASELINE.csv) ابتدا SHA-256 را کنترل کن. بررسی زیر فقط‌خواندنی است. مسیرها قبل از استفاده باید نسبی و در ریشهٔ معتبر پروژه باشند.

```powershell
$base = (Get-Location).Path
$folder = 'reports/d5h/20261213T151338Z-phase3-a31f'
foreach ($list in 'BASELINE.csv','SHA256SUMS.csv') {
  foreach ($entry in (Import-Csv -LiteralPath (Join-Path $folder $list))) {
    $file = [IO.Path]::GetFullPath((Join-Path $base $entry.path))
    if (-not $file.StartsWith($base + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Scope' }
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $entry.sha256) { Write-Output $entry.path }
  }
}
```

اختلاف جدید را متعلق به وضعیت کاربر فرض و حفظ کن. نمونه‌ها و گزارش‌های تاریخ‌دار را تغییر نده. اگر تغییر قابل اجرا مجاز بود، در مسیر آزمایشگاهی مستقل تازه با مالک و بازبین مجزا کار کن. مخزن Git در اجرای حاضر وجود نداشت. git init انجام نده. برای تغییر تولیدی قواعد شاخهٔ مستقل پروژه برقرارند.

برای بازتولید همهٔ آزمون‌ها از [فرمان‌های ثبت‌شده](TEST_OUTPUT.md) استفاده کن. آزمون --baseline برای C29 عمداً در نسخهٔ دوم شکست می‌خورد. دستگاه، شبکهٔ واقعی و دادهٔ واقعی وارد آزمایش نشوند. از [اولویت یک مرحلهٔ بعد](NEXT_STEPS_FA.md) شروع کن و تنها پیشرفت واقعاً آزموده‌شده را گزارش بده.
