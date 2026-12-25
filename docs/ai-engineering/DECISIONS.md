# Architecture Decision Records

## ADR-0001 — LAB_ONLY تا بازگشت دسترسی و اثبات Recovery
- Status: Accepted
- Date: 2026-12-06
- Context: دسترسی فیزیکی به D5H و X28 در حال حاضر وجود ندارد.
- Decision: همه توسعه و تست‌ها آزمایشگاهی بمانند.
- Consequence: Mock/QEMU/network tests رفتار عمومی را می‌سنجند، نه سازگاری سخت‌افزاری دقیق.
- Revisit: پس از بازگشت دسترسی و عبور کامل از Recovery Gate.

## ADR-0002 — مشاهدهٔ پنل عادی D5H-A در WIFI-01

پس از اعمال به دستور مالک در ۱۳ دسامبر ۲۰۲۶، مشاهدهٔ مجاز رابط معمولی فقط برای این دستگاه از قاعدهٔ منع تماس ADR-0001 مستثنا می‌شود. مجوز به وظایف همین پروژه محدود است. مشاهده نیازمند اثبات قبلی امکان فلش یا بازیابی نیست. تمام شرط‌های ورود به آزمایش سخت‌افزار در ADR-0001 و F048 باقی می‌مانند. طرح آزمایش F065 همچنان تصویب نشده است. در صورت لغو، بخش زنده فوراً متوقف شود.

## ADR-0003 — دو dataplane برای یک هسته
- Status: Proposed
- Date: 2026-12-25
- Context: پیکربندی گزارش‌شدهٔ هستهٔ 4.19.205 در X28 ‏nftables، namespace و MPTCP ندارد. پیکربندی هستهٔ D5H هنوز UNKNOWN است.
- Decision: سیاست و تراکنش مشترک بماند و نصب آن از دو راه انجام شود: `nftables` برای هستهٔ نو و `xtables` (iptables-legacy، ipset و tc u32) برای 4.19.
- Alternatives: دو هستهٔ جدا (رد شد، چون سیاست‌ها از هم فاصله می‌گیرند)؛ فقط iptables (رد شد، چون نصب اتمیک و MPTCP از دست می‌رود)؛ انتقال به هستهٔ 6.x (برای آینده، نیازمند سخت‌افزار و بازیابی).
- Risks: دو رندر باید با هم نگه داشته شوند؛ نصب xtables اتمیک نیست و LAN را لحظه‌ای می‌بندد.
- Evidence: `docs/devices/mt6890/PLATFORM_FA.md` و آزمون‌های QEMU در `lab/kernel419`. سازگاری با مودم اثبات نشده است.
- Revisit conditions: خواندن پیکربندی واقعی هستهٔ D5H یا اجرای پایدار هستهٔ 6.x روی این پلتفرم.

## Template
- ID:
- Title:
- Status:
- Date:
- Context:
- Decision:
- Alternatives:
- Risks:
- Evidence:
- Revisit conditions:
