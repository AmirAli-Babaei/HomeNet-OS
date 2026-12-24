# راهبرد آزمایشگاه بدون دسترسی به مودم

## لایه 1 — Unit / Static
Python unit tests، ShellCheck، Ruff، Semgrep، اعتبارسنجی JSON/TOML/YAML، SBOM و vulnerability scan.

## لایه 2 — Mock Services
Mock Modem API روی `127.0.0.1`، داده ساختگی signal/registration/APN/SIM/band/cell و تست UI/Backend با پاسخ deterministic. هیچ IMEI یا ICCID واقعی استفاده نشود.

## لایه 3 — Containers
شبکه داخلی Docker/Podman، عدم استفاده از `network_mode: host`، `privileged: true`، mount کردن `/dev` یا کل فایل‌سیستم میزبان. پورت فقط روی loopback منتشر شود.

## لایه 4 — QEMU
OpenWrt x86-64/QEMU برای تست عمومی LuCI، package، firewall، routing و user-space. ARM/AArch64 فقط وقتی image، ABI و machine model سازگار باشند. از شبکه مجازی ایزوله استفاده شود و USB/serial/flash passthrough ممنوع است.

## لایه 5 — Network Simulation
Linux network namespaces، `tc netem`، Mininet یا containerlab، iperf3، dnsmasq و nftables. همه IPها synthetic؛ هیچ تغییری روی default route، DNS یا firewall میزبان.

## لایه 6 — Firmware Emulation
FirmAE/Firmadyne ممکن است بعضی Linux firmwareها را اجرا کنند؛ موفقیت به معماری CPU، Kernel، peripheral، NVRAM و vendor assumptions وابسته است. برای مودم 5G با درایور بسته احتمال emulation کامل محدود است.

## مواردی که فعلاً قابل اثبات نیستند
RF و اتصال واقعی 4G/5G، CA/EN-DC/SA/NSA، آنتن/MIMO، Calibration/NV، CCCI، شتاب‌دهنده سخت‌افزاری، حرارت/مصرف برق، Bootloader/Flash/Partition و Recovery برد واقعی.

## مشاهدهٔ رابط کاربری خارج از Hardware Lab

طبق ADR-0002 فقط مرور معمولی نمای قابل دسترس D5H-A در طرح WIFI-01 نیازمند عبور از Gate زیر نیست. هیچ آزمون دستگاه، دسترسی مستقیم به سرویس، تهیهٔ خروجی یا تغییری مشمول این استثنا نیست.

## Gate انتقال به Hardware Lab
بازگشت دسترسی فیزیکی، ثبت مدل/revision دقیق، Stock firmware معتبر، backup قابل راستی‌آزمایی، Recovery مستقل اثبات‌شده، گزارش مستقل Security و Recovery و تأیید کتبی مالک.
