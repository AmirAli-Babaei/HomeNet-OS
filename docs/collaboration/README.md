# Collaboration / همکاری — HomeNet OS HN-N3 Integration

> وضعیت: LAB_ONLY · `installable=false` · هیچ فلش/کانفیگ/ری‌بوت/شل روی مودم واقعی نیست.
> Status: LAB_ONLY · `installable=false` · No flashing/config/reboot/shell on real modems.
> Main: `6646287` (PR 120, 130, 131–138) · Open draft: PR #141 (AGY)

## هدف / Purpose
هماهنگی سبک بین ایجنت‌ها و همکاران برای یکپارچه‌سازی HN-N3، بدون تداخل فایل و بدون مرج خودسرانه.
Lightweight coordination for HN-N3 integration: no file collisions, no unauthorized merges.

## اسناد / Docs
| فایل | موضوع |
|---|---|
| [OWNERSHIP.md](OWNERSHIP.md) | مالکیت پیشنهادی N1–N5 |
| [WORKFLOW.md](WORKFLOW.md) | ادعای تسک، شاخه، PR |
| [API_CONTRACTS.md](API_CONTRACTS.md) | قرارداد-اول (contract-first) |
| [INTEGRATION_CHECKLIST.md](INTEGRATION_CHECKLIST.md) | چک‌لیست ادغام و DoD |
| [CONTRIBUTOR_ONBOARDING.md](CONTRIBUTOR_ONBOARDING.md) | شروع سریع همکار جدید |
| [CAPABILITY_MATRIX_FA.md](CAPABILITY_MATRIX_FA.md) | ماتریس قابلیت (فارسی) |
| [HANDOFF_ALI_FA.md](HANDOFF_ALI_FA.md) | تحویل به علی (فارسی) |

## قواعد طلایی / Golden Rules
1. **بدون تأیید AmirAli مرج نکن** — No merge without AmirAli.
2. **LAB_ONLY** همیشه؛ `installable=false` تا اطلاع ثانوی.
3. فقط سخت‌افزار هدف: GreenPacket D5H-EA62 و ZLT X28؛ بقیه فقط مرجع تحقیقاتی.
4. قبل از کد، قرارداد را ثبت کن (contract-first).
5. هر تسک یک مالک دارد؛ قبل از شروع، ادعا کن (claim).
