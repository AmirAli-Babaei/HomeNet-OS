# API Contracts / قراردادهای API (Contract-First)

LAB_ONLY · `installable=false` · قرارداد قبل از کد نوشته می‌شود، نه بعد از آن.

## اصل / Principle
هر ماژول قبل از پیاده‌سازی مشخص می‌کند: ورودی، خروجی، خطاها، و اثرات جانبی.
Define inputs, outputs, errors, and side effects **before** implementation.

## قالب قرارداد / Contract Template
```md
### <module>.<operation>
- Owner: N? / <name>   Status: draft|agreed|deprecated
- Input:  { field: type, ... }   (required/optional مشخص شود)
- Output: { field: type, ... }
- Errors: <code> = <معنی / meaning>
- Side effects: none | <توضیح>   (در LAB_ONLY: هیچ اثر روی مودم واقعی)
- Example: <یک مثال کوتاه>
```

## قواعد / Rules
1. تغییر ناسازگار (breaking) = نسخه جدید + اطلاع به همه مصرف‌کننده‌ها قبل از مرج.
2. فیلد جدید اختیاری اشکالی ندارد؛ حذف/تغییر معنای فیلد = breaking.
3. خطا هرگز بی‌صدا بلعیده نمی‌شود؛ کد خطای صریح برگردان.
4. هیچ قراردادی نباید فلش/کانفیگ/ری‌بوت/شل روی مودم واقعی را مجاز کند (LAB_ONLY).
5. تنظیماتی مثل band lock انتخاب آزاد کاربر در پنل‌اند، نه مقدار ثابت تحمیلی.
   User settings (e.g. band lock) stay free panel choices, never hard-locked defaults.
6. قرارداد توافق‌شده در PR لینک شود؛ اختلاف کد و قرارداد = باگ.

## وضعیت فعلی / Current State
قراردادهای N1–N5 در حال تدوین‌اند (proposed)؛ مرجع قطعی پس از تأیید AmirAli.
No merge without AmirAli.
