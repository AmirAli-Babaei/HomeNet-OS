# Contributor Onboarding / شروع سریع همکار جدید

خوش آمدی! / Welcome. HomeNet OS یک گیت‌وی چند-WAN برای مودم‌های
GreenPacket D5H-EA62 و ZLT X28 است (داشبورد فارسی/انگلیسی).

## اول این‌ها را بخوان / Read First
1. [README.md](README.md) — قواعد طلایی
2. [OWNERSHIP.md](OWNERSHIP.md) — خوشه‌ات را پیدا کن (N1–N5، پیشنهادی)
3. [WORKFLOW.md](WORKFLOW.md) — ادعای تسک و PR
4. [API_CONTRACTS.md](API_CONTRACTS.md) — قرارداد-اول

## وضعیت پروژه / Project State
- مرحله آزمایشگاهی (LAB_ONLY)، `installable=false`؛ روی مودم واقعی چیزی نصب/اجرا نمی‌شود.
- Main: `6646287` (PR 120, 130, 131–138)؛ draft باز: PR #141 (AGY).
- Lab-stage prototype; nothing runs on physical modems yet.

## اولین قدم‌ها / First Steps
1. یک تسک کوچک انتخاب و `CLAIM` کن (یک مالک برای هر تسک).
2. قرارداد را قبل از کد بنویس؛ اگر قرارداد هست، از آن پیروی کن.
3. شاخه `hn-n<cluster>/<task>` بساز، PR کوچک و draft باز کن.
4. چک‌لیست [INTEGRATION_CHECKLIST.md](INTEGRATION_CHECKLIST.md) را کامل کن.
5. **مرج نکن** — منتظر تأیید AmirAli بمان.

## ممنوع‌ها / Never
فلش، کانفیگ، ری‌بوت، شل یا اکسپلویت روی مودم واقعی؛ ادعای سازگاری سخت‌افزاری بدون شواهد؛
مرج بدون تأیید AmirAli؛ قفل‌کردن تنظیمات کاربر (مثل band lock) روی یک مقدار ثابت.
