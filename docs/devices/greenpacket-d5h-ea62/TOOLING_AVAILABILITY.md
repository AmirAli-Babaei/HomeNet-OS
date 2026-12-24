# Tooling and environment availability

Checked 2026-12-12 by local command discovery, with no installation or device/network test. D:\HomeNet OS contains AGENTS.md and docs/ai-engineering/PROJECT_STATE.md. git rev-parse --show-toplevel and git status --short --branch both report not a Git repository; D:\HomeNet OS\.git and D:\.git are absent. It is the provided workspace root, but whether a separate actual checkout exists is UNKNOWN. No repository was initialized. Uncommitted changes and branches cannot be determined here.

| Tool | Local finding |
|---|---|
| Windows PowerShell | powershell.exe found in Windows System32 |
| PowerShell 7 | pwsh found; active version 7.7.0 |
| Node.js | found; v24.24.0 |
| Python | python/python3 absent on PATH; py launcher found, py -0p reports no installed Pythons |
| curl | curl.exe found; 8.23.0; no HTTP request made |
| Git | found; 2.56.0.windows.4 |
| ripgrep | rg found on PATH |
| binwalk, 7z, file, tshark, wireshark, ghidra, prettier | not found via Get-Command; installation elsewhere is not ruled out |

Browser availability and authenticated device session were not investigated, since this preparation does not interact with the modem. No tool was installed. Availability does not imply authorization to run hardware or third-party tools.
