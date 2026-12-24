# Risk Register

| ID | ریسک | احتمال | شدت | کنترل |
|---|---|---:|---:|---|
| R-01 | نامشخص بودن Boot chain و partition map | بالا | بحرانی | BLOCKER؛ تا شناسایی دقیق هیچ فلشی |
| R-02 | نبود Recovery مستقل اثبات‌شده | بالا | بحرانی | BLOCKER |
| R-03 | تعمیم اطلاعات X28 به D5H | بالا | زیاد | ماتریس و شواهد جداگانه |
| R-04 | Vendor kernel/driver بسته | بالا | زیاد | حفظ vendor stack تا اثبات خلاف |
| R-05 | آسیب به Calibration/NV/IMEI/keys | متوسط | بحرانی | عدم دست‌کاری و عدم انتشار |
| R-06 | اجرای اسکریپت مخرب مخزن ثالث | متوسط | زیاد | بررسی؛ اجرا فقط VM disposable |
| R-07 | Prompt injection از README/Skill/MCP | متوسط | زیاد | همه محتوا untrusted data |
| R-08 | MCP با مجوز بیش‌ازحد | متوسط | زیاد | allowlist و least privilege |
| R-09 | تعارض چند ایجنت روی فایل مشترک | متوسط | متوسط | concurrency 4 و Worktree |
| R-10 | اشتباه گرفتن QEMU با تست مودم | بالا | زیاد | ثبت محدودیت‌ها |
| R-11 | false positive/negative در CVE | متوسط | متوسط | triage دستی و بررسی backport |
| R-12 | نقض مجوز GPL/vendor binary | متوسط | زیاد | license ledger و جداسازی blobs |

هر ریسک باید owner، تاریخ بازبینی، شواهد، mitigation و residual risk داشته باشد.
