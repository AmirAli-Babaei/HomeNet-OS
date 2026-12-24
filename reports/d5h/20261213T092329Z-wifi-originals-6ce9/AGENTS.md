# HomeNet OS — Repository Engineering Rules

## Project state
- Targets: GreenPacket D5H-EA62 and ZLT X28.
- Current mode: `LAB_ONLY`.
- Owner currently has no physical access to either modem.
- Super Admin access was reported by the owner; it does not prove bootloader, diagnostic, flash, UART, JTAG, or recovery access.
- Device-specific facts require evidence. Never infer D5H compatibility from X28.

## Mandatory safety boundary
Until the owner explicitly changes `docs/ai-engineering/PROJECT_STATE.md` and approves a written hardware test plan:
- Do not connect to a physical modem or scan local networks for devices.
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
- Main Codex session is Lead Architect and owns scope, assignments, synthesis and decisions.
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
