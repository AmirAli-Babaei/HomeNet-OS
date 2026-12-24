# Reproducible installation

Official Debian stable 13.8 amd64 netinst: https://www.debian.org/download
Official SHA-256 manifest: https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/SHA256SUMS

SHA-256: `3770c7a54890f7574a68a8b402e553806a81d6bccfb379554caad3a9a857931e` (794820608 bytes). Initial direct HTTP transfer ended at 149999968 bytes (unexpected EOF); `download.py` resumed checked byte ranges and verified the assembled file against the official checksum.

Run from the existing project root. Node and Python are already available. `prepare.py` reads only verified ISO installer kernel/initrd, appends the preseed and the guest source; create refuses an existing disk. The installation erases only the new QEMU virtual disk. Physical host disks are never attached. The preseed uses a locked disposable guest account and a systemd automated test service. No network is permitted in the qualification boots.

```powershell
python lab/gateway-qemu/download.py
python lab/gateway-qemu/prepare.py
node lab/gateway-qemu/vm.cjs create
node lab/gateway-qemu/vm.cjs install whpx
node lab/gateway-qemu/vm.cjs boot whpx
```

Use the existing absolute Python executable if not on PATH. The already installed packages in the first Debian boot were: iproute2 6.15.0-1; nftables 1.1.3-1; conntrack 1:1.4.8-2; dnsmasq 2.91-1+deb13u2; iperf3 3.18-2+deb13u2; tcpdump 4.99.5-2; ethtool 1:6.14.2-1; Python 3 3.13.5-1. Node is on the host for existing Core and is not required inside the Python gateway. WHPX was used; TCG is an explicitly selectable fallback.

To update the test program after installation, `node lab/gateway-qemu/update-guest.cjs` uses the previously verified SystemRescue media in an offline temporary guest, verifies the Debian disk marker and writes only the designated project/service and V4 plan files inside that virtual disk. The Debian OS remains the persistent target. `node lab/gateway-qemu/update-guest.cjs --ledger` mounts the target read-only and independently reconciles persisted day/month totals against run counters. On a boot with QMP enabled, `node lab/gateway-qemu/shutdown.cjs` requests ACPI poweroff only after checking the exact VM name. Normal test service powers down by itself. `node lab/gateway-qemu/vm.cjs snapshot` creates an offline QCOW2 snapshot and refuses a running lock.
