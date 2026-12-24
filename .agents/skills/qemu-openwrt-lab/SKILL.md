---
name: qemu-openwrt-lab
description: Use for generic OpenWrt/Linux user-space testing in QEMU.
---

1. Verify guest architecture, image format and supported QEMU machine.
2. Prefer OpenWrt x86-64/QEMU for generic LuCI, package, firewall and networking tests.
3. Use ARM/AArch64 only when image ABI and machine model are supported.
4. Use user-mode or isolated virtual networking; no home-LAN bridge.
5. No USB, serial, flash, or host block-device passthrough.
6. Record QEMU version, machine type, image hash, command line and logs.
7. QEMU does not validate 5G radio, vendor CCCI, RF calibration, hardware acceleration or exact board compatibility.
