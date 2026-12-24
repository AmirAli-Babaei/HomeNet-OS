# Executed commands and observed output

## Preflight and installation

- `qemu-system-x86_64.exe --version`: 11.1.0, build v11.1.0-12130-ge470268ff4.
- `qemu-system-x86_64.exe -accel help`: tcg, whpx. WHPX actual install and boots succeeded; warnings CPUID svm unsupported and interrupt vector 0 ignored.
- Node `os`: x64, kernel 10.0.26300, total memory 34158272512 and free memory 24615493632 bytes at preflight. D free 30635888640 bytes. CIM OS/CPU queries returned Access denied. `git status --short`: not a Git repository.
- Official ISO public SHA256SUMS HTTP 200: 3770c7a54890f7574a68a8b402e553806a81d6bccfb379554caad3a9a857931e. Direct download EOF at 149999968 bytes, HEAD 200 length 794820608 Accept-Ranges bytes. `python -B lab/gateway-qemu/download.py` verified assembled ISO using SHA256.
- `python -B lab/gateway-qemu/prepare.py`: vmlinuz 12171200 bytes, original installation initrd 24661572 bytes. First extraction failed on ISO9660 name `VMLINUZ.;1`; parser corrected trailing dot. `node lab/gateway-qemu/vm.cjs create`: 32 GiB qcow2.
- `node lab/gateway-qemu/vm.cjs install whpx`: exit 0. `install-1797870654471.serial.log` records DHCP in temporary user network, installation of Debian-supported packages, finishing installation, unmount and requested reboot at guest 365.72 s. No production bridge or host sharing. Exact command `install-1797870654471.launch.json`.
- `node lab/gateway-qemu/update-guest.cjs` offline corrections: HN_UPDATE_OK and HN_UPDATE_EXIT 0 in update serial logs. First boots had NAT syntax failure and IPv6/route recovery failure. All historical logs retained; final source fixed and verified by SHA256 in update log.

## Actual qualification boots

- `node lab/gateway-qemu/vm.cjs boot whpx` uses `-nic none`, no installation ISO, Debian disk only. `boot-1797871866654.serial.log`: 22 PASS, previousRuns=0, cleanup empty, power down. Application payload 1310720 B, forwarded L3 bytes 1314025 B. Weighted 17/14/9 among 40 flows.
- `boot-1797871945962.serial.log`: same disk restarted, 22 PASS, previousRuns=1, cleanup empty, power down. Payload 1310720 B, L3 bytes 1314026 B, weighted 18/9/13.
- `boot-1797872207071.serial.log`: 23 PASS, previousRuns=2, all five namespaces, 24/9/7 weighted independent flows, same WAN on five packets of one flow, surviving WAN2/3 after WAN1 failure, NAT source confirmed by echo and tcpdump, DNS forwarded, IPv6 routed, TTL expired at gateway, unsolicited inbound denied with positive control, strict per-device path and all-WAN negative controls. VPN-required Core intent is a fail-closed drop: upstream positive 131072 B, denied packet counter delta 1. Application payload 1310720 B, forwarded L3 bytes 1314026 B; difference 3306 B (header/control/retransmission layer effects are not independently decomposed). `HN_CLEANUP EMPTY`, guest power down at 22.87 s.
- `node product/gateway/export.cjs <final serial> GATEWAY_EVIDENCE_FINAL.json`: PASS. `core-bridge.compareDeviceEvidence` matched V4 strict Fiber mark 2 against actual guest Fiber response. Dashboard gateway import in independent offline Edge: PASS, SIMULATED label and 23 rows, no observed JavaScript error.
- `node lab/gateway-qemu/update-guest.cjs --ledger`: mounted the dedicated disk read-only, verified 3 runs, summed forwarded L3 counters and reconciled both stored UTC day and month buckets exactly: up 3949319 B, down 17450 B. `GATEWAY_ACCOUNTING_VERIFIED.json` is actual persisted data. `update-1797872370380.serial.log` includes HN_LEDGER_OK and exit 0.
- `node lab/gateway-qemu/vm.cjs snapshot`: two offline snapshots, IDs 1 and 2. Latest tag `phase6a-1797872273677` (after 23-test run). `qemu-img check`: no errors found, virtual size 32 GiB, disk size 1.69 GiB. The disk is offline and no run lock remains.

## Existing and new tests

- `node --test` all non-browser JS/CJS test files excluding legacy device.test.js from root: 195 PASS; `node --test device.test.js` from `lab/d5h-ui-6ce9`: 16 PASS. Total 211 Node tests. New `product/gateway/gateway.test.cjs` 6 PASS, included in total.
- Python `product/quota/test_contract.py` (2), `tests/test_mock_modem_api.py` (4), V3/V4 `mock-memory.test.py` (4 each) with `-B`: 14 PASS. Four guest-only Linux network suites not executed on Windows host, to avoid privileged host network operations.
- Each of the historical three `browser.test.js` runners printed Edge 159.0.4402.72 and exited 1 without PASS; result INCONCLUSIVE. Current product gateway import separately PASS, including final 23 rows. No changes were made to historical browser runners.
- Independent security review identified IPv6 readiness/rp_filter, ownership and negative-control gaps. Those applicable to the lab were corrected and the final runs verified; remaining continuous operation and device-specific limitations are recorded in KNOWN_ISSUES.md.
