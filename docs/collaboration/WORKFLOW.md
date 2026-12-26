# Workflow / گردش‌کار

LAB_ONLY · `installable=false` · No merge without AmirAli.

## ۱) ادعای تسک / Task Claiming
1. قبل از شروع، در issue/PR بنویس: `CLAIM: <task> — <owner> — <branch>`.
2. یک تسک = یک مالک فعال. اگر قبلاً ادعا شده، یا صبر کن یا با مالک هماهنگ کن.
3. پایان/انسداد: `RELEASE` یا `BLOCKED: <دلیل>` را همان‌جا ثبت کن.
4. Claim before coding; one active owner per task; release explicitly when done/blocked.

## ۲) شاخه و PR / Branch & PR
- شاخه: `hn-n<cluster>/<short-task>` (مثال: `hn-n3/collab-docs`).
- PR کوچک و تک‌هدف؛ توضیح فارسی/انگلیسی کوتاه + لینک قرارداد مرتبط.
- Draft بماند تا چک‌لیست ادغام کامل شود؛ آماده‌سازی ≠ اجازه مرج.
- Keep PRs small, single-purpose, draft until the integration checklist passes.

## ۳) قرارداد-اول / Contract-First
قبل از پیاده‌سازی، ورودی/خروجی/خطا را در `API_CONTRACTS.md` یا فایل قرارداد ماژول ثبت کن؛
تغییر قرارداد = اطلاع به مصرف‌کننده‌ها قبل از کد. See API_CONTRACTS.md.

## ۴) ریویو و مرج / Review & Merge
- حداقل یک ریویو از مالک حوزه مجاور برای تغییرات بین‌خوشه‌ای.
- تست‌های main بعد از هر مرج اجرا شوند؛ main قرمز = توقف مرج‌های بعدی.
- **مرج فقط با تأیید AmirAli.** ایجنت‌ها PR را آماده می‌کنند، مرج نمی‌کنند.
- Merge only with AmirAli's approval; red main stops further merges.

## ۵) گزارش / Reporting
گزارش کوتاه و قابل بررسی: چه شد، چه تستی پاس شد، چه چیزی هنوز LAB_ONLY/مسدود است.
Short, checkable reports: what changed, tests passed, what remains blocked.
