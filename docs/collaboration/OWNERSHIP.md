# Ownership / مالکیت (پیشنهادی / Proposed)

> این تقسیم‌بندی **پیشنهادی** است و با تأیید AmirAli قطعی می‌شود.
> This split is **proposed**, pending AmirAli's approval. LAB_ONLY · `installable=false`.

| خوشه | مالک پیشنهادی | حوزه / Scope |
|---|---|---|
| N1 | Codex | هسته/گیت‌وی، منطق پایه، تست‌های واحد |
| N2 | AGY | لایه دوم یکپارچه‌سازی (PR #141 draft فعلی) |
| N3 | Muse (بَرده) | یکپارچه‌سازی HN-N3، اسناد همکاری، هماهنگی |
| N4 | Amor (amor7) | دیتاپلین/شبکه (xtables و مسیر داده) |
| N5 | Ali (Alikhoshakhlagh) | گیت‌وی تراکنشی و تحویل/بررسی |

## اصول / Principles
- هر فایل/ماژول یک مالک اصلی دارد؛ تغییر در حوزه دیگران = اول اطلاع + قرارداد.
- One primary owner per module; cross-area changes need a heads-up + contract update first.
- مالک مسئول: قرارداد، تست، مستند، و پاسخ به ریویو همان حوزه است.
- Owner is accountable for contract, tests, docs, and review responses in their area.
- اگر مالک در دسترس نیست، تسک را رها (release) و در PR/issue ثبت کن؛ بی‌صدا تصاحب نکن.
- If blocked/unavailable, release the claim explicitly; never silently take over.

## تصمیم نهایی / Final call
اختلاف مالکیت یا اولویت → AmirAli. No merge without AmirAli.
