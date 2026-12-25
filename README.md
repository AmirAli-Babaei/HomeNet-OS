# HomeNet OS

> **محدوده سخت‌افزاری: فقط D5H و X28.** هیچ مدل دیگری هدف پروژه نیست؛ بقیه فقط مرجع تحقیق‌اند. جزئیات: [docs/SCOPE_FA.md](docs/SCOPE_FA.md)

HomeNet OS is a hardware-independent network management and gateway project. The initial hardware target is GreenPacket D5H-EA62. Project goals include multi-WAN routing, failover, load balancing, true bonding, QoS, traffic accounting, VPN policy, cellular monitoring, firewall, DNS, and a Persian/English dashboard.

## Start here

- Project engineering rules: [AGENTS.md](AGENTS.md)
- Project overview: [START_HERE_FA.md](START_HERE_FA.md)
- Requirements and architecture: [docs/knowledge-base](docs/knowledge-base/00_MASTER_README.md)
- Existing software: [product](product/README_FA.md)
- Most recent gateway validation and limitations: [Phase 6C](reports/gateway/phase6c/PHASE6C_FINAL_FA.md)
- Earlier verified laboratory baseline: [Phase 6B](reports/gateway/phase6b/PHASE6B_FINAL_FA.md)

## Current status

A Debian/QEMU isolated Linux gateway prototype has exercised packet forwarding, failover, VPN tests, QoS, accounting, and MPTCP in a virtual laboratory. The Phase 6C report details exact evidence and remaining work. A production firmware for D5H has not been validated. Physical-device findings must be distinguished from virtual-lab results.

## Working together

Read AGENTS.md before modifying the project. Each change should have a clear owner, focused scope, reproducible tests, and independent review. Use branches and pull requests after the repository is established. Review the current reports and source rather than assuming old status files describe the latest work. Codex, Claude Code, and other assistants can use these same project files and requirements.

## مخزن تیمی

برای همکاری با Codex، Claude Code یا ابزارهای دیگر، ابتدا `AGENTS.md`، `CONTRIBUTING.md` و گزارش Phase 6C را بخوانید. هر کار را در شاخه جدا پیش ببرید و پیش از ادغام، نتیجه و آزمون‌ها را برای بازبینی مستقل ارائه کنید. هدف‌ها، نیازمندی‌ها و تحقیقات قبلی در `docs/`، `references/` و `reports/` قرار دارند. فایل‌های محلی حساس، لاگ‌های خام و دیسک‌های حجیم VM در `.gitignore` مستثنا شده‌اند و برای بازآفرینی آزمایشگاه به رسانه و دیسک محلی نیاز است.
