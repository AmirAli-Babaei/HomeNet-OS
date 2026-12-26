# HN-N3 — پذیرش واقعی محصول (PR #148)

LAB_ONLY، `installable=false`، بدون merge بدون تأیید مالک. workflow دست نخورد (Codex).

## شواهد واقعی
- Xray رسمی v26.12.22 با SHA-256 منطبق بر `.dgst` رسمی و pin CI تأیید شد.
- Payload واقعی loopback: VMess دستی PASS؛ مسیر محصول `core-lab-backend-e2e.cjs` با Xray واقعی PASS (unauth 401، viewer 403، refresh، payload، crash recovery با PID جدید، graceful stop).
- Browser E2E واقعی (Playwright Chromium headless): ورود admin/viewer، توکن غلط با خطای فارسی، پنل RTL و برچسب UNAVAILABLE صادقانه؛ ۳۰/۳۰ بررسی HTTP+Browser PASS. مهمان QEMU در این درخت نیست (`lab/gateway-qemu/core/vm.cjs` غایب) پس startup عادی کامل اثبات نشد و ادعا نمی‌شود.
- پذیرش startup/shutdown/persistence: ۱۰/۱۰؛ SIGTERM/SIGINT تا پایان stopAll صبر می‌کند، سیگنال دوم 130 بعد از اتمام shutdown، Restart دفتر بدون دوباره‌شماری.

## نقص‌های اصلاح‌شده
- نبود باینری: `binary-missing` به‌جای config-invalid/crash؛ `checkPrerequisites()` با وضعیت UNAVAILABLE.
- حالت real با باینری غایب → UNAVAILABLE/503، نه موفقیت جعلی.
- `stop()` هم‌زمانی و retry؛ runtime خالی UNAVAILABLE نه LAB؛ ترتیب resolve در core-host؛ سیگنال دوم lab-start.

## باقی‌مانده
- startup عادی با مهمان QEMU، ci.yml (Codex/مالک)، Bonding فقط Observer و UNVERIFIED.
