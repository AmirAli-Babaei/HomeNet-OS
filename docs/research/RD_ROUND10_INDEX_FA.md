# ایندکس تحقیق دور دهم R&D — HomeNet OS

تاریخ: 2026-12-26 — شاهد-محور (Evidence-First)، `LAB_ONLY`، هدف سخت‌افزاری فقط GreenPacket D5H-EA62 و ZLT X28 است (`docs/SCOPE_FA.md`). هر ادعای فنی در اسناد این دور برچسب اطمینان (`CONFIRMED` / `STRONGLY_SUPPORTED` / `REPORTED` / `INFERRED` / `UNKNOWN`) همراه با URL و تاریخ دسترسی دارد.

## اسناد این دور (۲۶۱۱ خط + این ایندکس)

| سند | خط | موضوع |
|---|---|---|
| [GATE_RECONCILIATION_FA.md](GATE_RECONCILIATION_FA.md) | ۶۵۰ | آشتی GATE-01..09 با G1..G9 و بستن وظیفه T0 |
| [HARDWARE_PROBE_PLAN_FA.md](HARDWARE_PROBE_PLAN_FA.md) | ۳۸۶ | برنامه probe فقط‌خواندنی که مالک روی دستگاه خودش اجرا می‌کند |
| [KERNEL419_LIMITS_FA.md](KERNEL419_LIMITS_FA.md) | ۲۸۴ | ماتریس قابلیت کرنل فروشنده 4.19 |
| [USERSPACE_STACK_FA.md](USERSPACE_STACK_FA.md) | ۶۴۹ | طراحی OpenWrt userspace روی کرنل فروشنده |
| [FAILOVER_ALGORITHMS_FA.md](FAILOVER_ALGORITHMS_FA.md) | ۴۰۶ | الگوریتم‌های سلامت، failover و load-balance |
| [DOCS_CONSOLIDATION_FA.md](DOCS_CONSOLIDATION_FA.md) | ۲۳۶ | نقشه پیکره تحقیق، تکراری‌ها و ایندکس اصلی |

## جمع‌بندی راهبردی

۱. **گیت‌ها:** نگاشت GATE و G یک‌به‌یک نیست و شماره‌های هم‌نام تله‌اند؛ پیشنهاد canonical واحد GATE-01..12 با بازنشستگی G1..G9 به alias تاریخی است. بستن T0 هیچ گیتی را نمی‌بندد و مجوز اقدام نوشتنی نمی‌سازد.
۲. **probe سخت‌افزار:** فقط مشاهده و فقط توسط مالک؛ خروجی معتبر می‌تواند «چند دروازه تاریک ماند» باشد و `UNKNOWN` نتیجه‌ای معتبر است.
۳. **کرنل 4.19:** CAKE دقیقاً در همین نسخه mainline شد، ولی firewall4 (NAT در خانواده inet از 5.2)، WireGuard و MPTCP (از 5.6) و io_uring (از 5.1) نیستند؛ «در upstream هست» یعنی «در vendor فعال است» نیست و هر قابلیت تا probe ناموجود فرض می‌شود.
۴. **userspace:** خط مبنا 24.10.8 با فید نگهداری خودمان، musl تنها libc، procd مالک PID 1 و netifd تنها مالک شبکه؛ بودجه پروکسی دور چهارم در اسلات 64MiB جا نمی‌شود و معماری سه‌لایه لازم است.
۵. **failover:** پروب WAN-pinned، امتیازدهی با هیسترزیس، بودجه تشخیص پیش‌فرض حدود ۱۱ ثانیه، failback عمداً کند و حذف انتخابی conntrack به‌جای flush سراسری.
۶. **اسناد:** پیکره ۶۲ سند و ۱۷٬۰۱۶ خط در ۹ دور؛ ریپو دو خانه پژوهش دارد و ۱۸ خوشه هم‌پوشان با سند canonical پیشنهادی مشخص شده‌اند.

## نامشخص‌های مشترک

نقشه پارتیشن و لاگ بوت D5H، رجیستر رسمی X28، کانفیگ کرنل فروشنده هر دو دستگاه، رفتار ICMP/DNS اپراتورهای ایران و سازگاری ABI باینری‌های فروشنده — همه تا probe فقط‌خواندنی مالک `UNKNOWN` می‌مانند.
