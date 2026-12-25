# Working together

> **محدوده سخت‌افزاری: فقط D5H و X28.** هیچ مدل دیگری هدف پروژه نیست؛ بقیه فقط مرجع تحقیق‌اند. جزئیات: [docs/SCOPE_FA.md](docs/SCOPE_FA.md)

Read [AGENTS.md](AGENTS.md) and [README.md](README.md) before starting. The latest validated gateway results and current limitations are in [Phase 6C](reports/gateway/phase6c/PHASE6C_FINAL_FA.md). For requirements and prior architecture use [knowledge base](docs/knowledge-base/00_MASTER_README.md). Source code and laboratory scripts live in `product/` and `lab/`.

## Team workflow

1. Open an issue describing the goal, evidence and acceptance criteria.
2. Create a separate branch for each change. Assign ownership of overlapping files and coordinate before editing.
3. Keep each pull request focused. Describe behavioral changes, exact test commands, results and remaining limitations.
4. Request an independent human or agent review. Resolve findings before merging with owner approval.
5. Keep facts from physical devices separate from laboratory simulation. Do not treat QEMU tests as proof of hardware compatibility.

All coding agents, including Codex and Claude Code, should follow the same repository instructions. Consult the current code and evidence before treating old status documents as authoritative. Never commit credentials or secrets. Device backup exports and raw evidence stay in the local private evidence folder.

## Assets and reproducibility

Generated QEMU disks, installation media, and boot images are maintained locally. Lab disk images can contain local configuration and have a backing-chain dependency. Verify hashes and licenses before use. Hardware operations remain subject to AGENTS.md and owner authorization.

