# Prompt فاز بعدی — ساخت آزمایشگاه محلی (فقط پس از تأیید Phase 0)

فقط پس از بررسی گزارش Phase 0 و با مجوز `workspace-write` در Codex استفاده شود.

You may now create local-only lab scaffolding inside this repository.

Hard constraints:
- Keep project mode LAB_ONLY.
- Do not connect to, scan for, or send traffic to any physical modem.
- Do not modify host routes, DNS, firewall, or network interfaces.
- Do not use privileged containers, host networking, raw device mounts, USB/serial passthrough, or production endpoints.
- Do not install host packages or run third-party installers.
- Do not execute firmware binaries or extracted scripts.
- Do not overwrite existing project files.

Tasks:
1. Inspect repository and git status.
2. Review the supplied local mock modem API and tests.
3. Add unit tests for synthetic modem states and network policy parsing.
4. Add a local-only lab topology design for QEMU/OpenWrt x86 and isolated network namespaces.
5. Propose CI checks for Python tests, TOML/JSON/YAML validation, ShellCheck if available, and secret scanning.
6. Keep test services bound to 127.0.0.1 or internal-only networks.
7. Run only local tests and report exact commands.
8. Do not download/install QEMU, Docker images, Binwalk, EMBA, Ghidra, MTKClient or other external tools automatically.

Deliver:
- docs/ai-engineering/LAB_RUNBOOK.md updates
- tests for mock services
- CI proposal (do not enable external actions without approval)
- dependencies not installed and manual steps for owner

Stop before device-specific firmware build or flash workflow.
