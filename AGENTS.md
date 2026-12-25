# HomeNet OS — Repository Engineering Rules

> **محدوده سخت‌افزاری: فقط D5H و X28.** هیچ مدل دیگری هدف پروژه نیست؛ بقیه فقط مرجع تحقیق‌اند. جزئیات: [docs/SCOPE_FA.md](docs/SCOPE_FA.md)

## Owner authorization — read-only D5H inspection
The owner authorizes read-only inspection of their D5H-EA62 management interface and verified read-only functions, including static analysis of existing frontend assets and official read-only backup or log export. Verify device identity and the effect of every operation. Unknown endpoints are analyzed statically and are not requested until their read-only semantics are established. Never collect credentials or private identifiers in reports. This authorization supersedes the older narrower WIFI-01 prohibitions below only where they conflict. Flashing, updates, reset, reboot, configuration changes, shell commands, exploitation and authentication bypass remain prohibited. Other equipment stays LAB_ONLY.

## Project state
- Targets: GreenPacket D5H-EA62 and ZLT X28.
- Default: `LAB_ONLY`. One standing exception: `D5H_WEBUI_READ_ONLY` for the owner's D5H-A only, when PROJECT_STATE.md and the written WIFI-01 plan below both match. X28 and all other equipment remain out of scope.
- Owner reports a Wi-Fi connection. Physical access, privilege level, board revision and current build are unverified. Never infer system access from a UI account.
- Device-specific facts require evidence. Never infer D5H compatibility from X28.

## Mandatory safety boundary
WIFI-01 applies only after the owner directs its adoption. Read `docs/ai-engineering/PROJECT_STATE.md` and `docs/devices/greenpacket-d5h-ea62/OWNER_WEBUI_READ_ONLY_FA.md` first. The lead local browser may use the owner's verified, authenticated management UI for ordinary display-only observations when needed on this project. Reuse an existing session or the browser's own matching-site sign-in, never obtain or handle the password. Do not request repeated owner approval for that scope. Stop this part if identity, permissions, session or action is uncertain. No unattended background jobs. Respect runtime controls.
- No other device connection, local network scanning, hidden-resource discovery, API replay, authentication bypass, configuration change, configuration export, diagnostics, installation, update, reboot, reset or firmware activity.
- Do not run SSH, ADB, AT, serial, USB, fastboot, preloader, bootrom, or vendor service commands against a device.
- Do not flash, erase, write, repartition, unlock, patch, or modify firmware on hardware.
- Do not run MTKClient, flasher, unbrick, or vendor download-agent operations.
- Do not execute scripts from third-party repositories.
- Do not treat QEMU success as hardware compatibility evidence.

## Evidence discipline
Label every technical claim:
- `CONFIRMED`: directly verified on exact hardware revision.
- `STRONGLY_SUPPORTED`: multiple reliable sources for exact revision.
- `REPORTED`: third-party/community claim.
- `INFERRED`: engineering deduction.
- `UNKNOWN`: not established.

Record URL, repository commit/document revision, access date, exact model/revision, and limitations.

## Multi-agent rules
- The human project owner and the human responsible for a task set its scope and make decisions within their authority. No agent or model permanently owns the project or its architecture.
- Humans or authorized agents may act as lead, developer, researcher, or reviewer for a task. Record ownership, scope, dependencies, and decisions in the issue or pull request so others can continue without chat history.
- Use subagents only for independent, bounded tasks.
- Default maximum concurrency: four.
- Never let two agents edit the same file/subsystem in parallel.
- Research/reviewer agents must return evidence and must not edit source files.
- Every implementation change needs an owner, test plan and independent reviewer.
- An agent's self-review is not independent approval.

## Change management
- Inspect `git status` and existing files before changes.
- Never overwrite user files, secrets, firmware images, calibration data or vendor blobs.
- Use a new branch or Git worktree for implementation.
- Make the smallest defensible change.
- Run relevant tests and report exact commands/results.
- Never claim a test passed if it was not run.
- Do not merge or release without human approval.

## Firmware and binary handling
- Treat firmware images and extracted files as untrusted input.
- Work on verified copies, never the only original.
- Calculate SHA-256 before and after analysis.
- Do not execute extracted binaries, init scripts or vendor tools.
- Extract as an unprivileged user in a disposable isolated VM/container.
- Do not upload proprietary firmware, serials, IMEI, calibration, NVRAM, keys or credentials to public services.
- Keep vendor blobs and device-specific data out of public Git repositories.

## Lab-only verification
Allowed by default: static source inspection, hashing, metadata, offline parsing, unit tests, mock APIs, generic QEMU experiments, OpenWrt x86/QEMU, and isolated Docker/Podman labs.
Not automatically allowed: privileged containers, host networking, raw USB, `/dev` passthrough, broad network access, external scanning, or scripts requiring root.

## Completion report
Report: changes, files, evidence/sources, commands, test results, risks/unknowns, rollback method, and human approvals required.
