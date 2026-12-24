# HomeNet OS — Deep Research, Product Specification & Codex Handoff

> **Document type:** Deep Research Report / Product Requirements / Hardware Feasibility / Architecture Decision Record / Codex Execution Handoff  
> **Project name:** HomeNet OS  
> **Version:** 1.0.0 — consolidated final handoff  
> **Research snapshot:** 2026-12-06  
> **Prepared:** 2026-12-06\
> **Status:** Research, feasibility assessment, architecture and
> requirements definition\
> **Primary language:** Persian for user-facing documentation; English
> identifiers and technical terminology in code\
> **Target devices:** Greenpacket D5H-EA62 and ZLT X28 (with X28 Pro
> treated as a separate hardware profile)\
> **Current authorization:** Research, source-code inspection, local
> development and read-only inventory planning only. No router flashing,
> partition writes, firmware installation, factory reset, boot-slot
> changes or other destructive device operations are authorized.

------------------------------------------------------------------------

## Executive summary — decisions before implementation

**Project objective.** Build HomeNet OS: a maintainable, bilingual Persian/English custom firmware product for the Greenpacket D5H-EA62 and ZLT X28, with X28 PRO tracked as a third, separate hardware profile. The product should combine a modern OpenWrt-based networking stack, cellular controls where supported, local Multi-WAN policy routing, VPN/Xray management, QoS, segmentation, monitoring and a polished RTL/LTR interface.

**Important definition of “Full Custom Firmware”.** The product can be fully custom at the firmware-image, root filesystem, service, configuration, API and UI layers while deliberately retaining a vendor Linux kernel, modem firmware and proprietary Wi-Fi/Ethernet drivers. Replacing the kernel is not a requirement for calling the product custom firmware. On these 5G CPEs, preserving the vendor kernel may be the only realistic first path to working modem, RF calibration, hardware acceleration and Wi-Fi.

## Decision summary

| Decision | Current recommendation | Why |
|---|---|---|
| Product architecture | Shared HomeNet core + independent target adapters + separate images | Common policy/UI code must not imply identical boards, partitions or drivers |
| First engineering target | ZLT X28 | A current community OpenWrt port and detailed testing/recovery notes exist |
| X28 PRO | Separate target profile/image | Project reports different Wi-Fi radio topology; testing coverage is not identical |
| D5H-EA62 | Feasibility/reverse-engineering track; no image work until facts exist | Only Superadmin web UI access is confirmed; no exact kernel/partition/recovery evidence is available |
| Kernel strategy | Compare vendor-kernel/OpenWrt-userspace first; full kernel replacement is long-term research only | A sibling MT6890 port demonstrates a modern userspace can coexist with vendor 4.19.205, but the result is board-specific |
| Multi-WAN | Local policy routing, per-flow balancing, sticky sessions, failover/failback | No VPS/remote aggregation in current scope; no true single-flow bonding claim |
| Recovery | Hard release blocker | A/B slots alone do not prove a recoverable device; exact raw backup and independent recovery must be demonstrated |
| D5H thermal issue | Treat as a hardware/power/thermal risk until measured | A firmware update cannot be assumed to fix sustained-load shutdowns |
| Initial implementation | Host-side policy model, tests, source audit and reproducible build analysis | These are valuable and safe without touching either router |

## Evidence snapshot as of 2026-12-06

- **MediaTek T750 / MT6890 platform:** MediaTek's own page documents a quad-core Cortex-A55 up to 2 GHz, integrated 5G NR modem, hardware router acceleration, two 2.5Gbps SGMII interfaces, four PCIe Gen3 controllers, USB 3 and optional connectivity devices such as MT7915-series Wi-Fi. This is SoC-level evidence only; it does not identify either router's exact board configuration. [MediaTek T750](https://www.mediatek.com/products/5g-broadband/mediatek-t750)
- **ZLT X28:** The community project site currently advertises Stable v1.1.1, OpenWrt 23.05.5 userspace on vendor kernel 4.19.205, cellular controls, SMS, VPN packages and signed A/B upgrades. The project says most testing is on X28 and not every feature has been verified on X28 PRO. [Project site](https://mralinp.github.io/zlt-x28-openwrt/) · [GitHub](https://github.com/mralinp/zlt-x28-openwrt) · [testing log](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/TESTING.md)
- **D-Link DWR-2000M A3:** A separate community port reports OpenWrt 24.10.8 userspace on its own vendor 4.19.205 kernel, retaining its modem and Wi-Fi stack. Its v3.2.3 (2026-12-01) notes report on-device tests on that D-Link model. This is an engineering reference, not an image or board definition for X28 or D5H. [Repository](https://github.com/Mr-JoE1/openwrt-mt6890)
- **D5H-EA62:** Retailer listings report MTK T750 and several physical features, but no exact D5H board dump, kernel, partition map, modem protocol, driver inventory or independently validated recovery method was established. Treat the SoC claim as reseller-reported until confirmed on the owner's unit.
- **OpenWrt upstream:** At this snapshot, 25.12.6 is the current stable release (released 2026-10-18; Linux 6.12.112 in the service-release announcement); 24.10.8 is the old stable series. Neither version number alone makes its kernel modules compatible with a vendor 4.19.205 kernel. [25.12.6 announcement](https://lists.openwrt.org/pipermail/openwrt-announce/2026-October/000090.html) · [downloads](https://downloads.openwrt.org/)
- **WRTPro / ActiveNet:** Public marketing/product material may exist, but no auditable source tree, detailed reproducible test report or independent implementation evidence was established in this research pass. Do not infer its internals or use it as technical proof.

## Non-negotiable safety state

The owner has confirmed **Superadmin access to the web interface** on D5H and X28. That does **not** establish root shell, SSH, UART, USB Download Mode, BootROM/Preloader access, raw backup, bootloader unlock, or restore capability. No device has been physically inspected by this research. No firmware has been installed, flashed or modified.

Until the owner separately authorizes a precisely described operation, Codex may only perform local workspace inspection, public-source analysis, offline analysis of files already supplied, host-side development and simulation. No live-router changes, partition reads/writes, unlocks, factory resets, shell injection, firmware installation or flashing.

## First two weeks — required outcome

1. Pin and audit the current X28 project release, source commit, license, tests, recovery design and known issues.
2. Audit the D-Link MT6890 reference port and extract only reusable architectural ideas, never its board data.
3. Create evidence-backed device matrices for X28, X28 PRO and D5H; mark unknowns as unknown.
4. Define the shared HomeNet policy schema, target adapter interfaces and a formal no-flash gate.
5. Implement a host-only policy decision engine and simulated Multi-WAN tests in network namespaces.
6. Produce a D5H feasibility report and a read-only inventory plan that can be used only after explicit owner authorization.
7. Deliver an ADR comparing stock overlay, OpenWrt userspace + vendor kernel, and full kernel replacement.

**The first milestone is not an image to flash. It is an evidence-backed, reproducible X28 development baseline, a truthful D5H feasibility assessment and a tested shared core that cannot accidentally write to a router.**

---

# 0. Instructions to Codex --- read before doing anything

You are joining an existing router-firmware project. Do not treat this
document as a generic request to build a router UI. The intended product
is a complete, reliable and resource-efficient custom firmware platform
for the ZLT X28 and Greenpacket D5H-EA62 candidate 5G CPE devices, with
X28 PRO treated as a separate target, one shared software core and
hardware-specific builds. Do not assume D5H uses the T750 until the
owner's exact unit is independently identified.

### 0.1 Your first job is to establish the facts, not to flash a router

1.  Inspect the current workspace and identify any existing source tree,
    notes, firmware dumps, logs, backups, build scripts or prior work.
2.  Read this entire document before editing anything.
3.  Audit the public projects listed in the Research Ledger. Pin the
    exact commit/release you inspect and record the date.
4.  Start from the existing ZLT X28 OpenWrt work. Do not rebuild its
    functionality from scratch before understanding its source, tests,
    limitations, licensing and release status.
5.  Produce a factual device-support matrix for:
    -   ZLT X28 standard
    -   ZLT X28 Pro
    -   Greenpacket D5H-EA62
6.  Create a technical feasibility report for D5H-EA62. The fact that it
    uses the MediaTek T750/MT6890 family does **not** prove that an X28
    image, kernel, device tree, modem integration, Wi-Fi driver,
    calibration data or flash layout will work on it.
7.  Design the common core and per-device adapters/build targets.
8.  Build and test locally only where safe and reproducible. A local
    build is allowed; flashing the device is not.
9.  Keep an evidence ledger. Every claim must be labelled as one of:
    -   **Verified on the exact device**
    -   **Documented by a project/vendor**
    -   **Observed on a related device**
    -   **Technically plausible but unverified**
    -   **Unknown / requires device inventory**
    -   **Unsupported / blocked by current evidence**
10. Never convert an assumption into a feature promise.

### 0.2 Strict safety rules

**Do not perform any of the following unless the owner explicitly
authorizes that exact operation in a later instruction:**

-   Flash any firmware or image.
-   Write, erase, clone, resize, repartition or otherwise modify
    NAND/eMMC/SPI flash.
-   Change active boot slot, boot counters, boot records, preloader, LK,
    TEE, modem firmware or calibration partitions.
-   Run a factory reset, unlock procedure, command injection, exploit,
    downgrade, bootloader modification or recovery write.
-   Disable vendor services on a live router.
-   Change LAN IP, DHCP, firewall, WAN, Wi-Fi, APN, band lock, cell
    lock, routing or modem state on a live router.
-   Install kernel modules on a live router.
-   Execute an installer or flash utility against a connected device.
-   Upload device secrets, serial numbers, IMEI, SIM identifiers, Wi-Fi
    keys, passwords, private keys or subscription URLs to a public
    repository or issue tracker.

Read-only collection is the only permitted device interaction at this
stage, and even that must not be initiated remotely unless the owner
explicitly provides access and authorizes the inventory session.

### 0.3 Do not ask the user to repeat facts already in this document

The project owner has already specified the intended product, primary
devices, feature goals, key routing scenarios and current scope
exclusions. Continue from this handoff. Ask only for a genuinely
missing, device-specific fact when it blocks a decision.

### 0.4 Required first deliverables

Before attempting major implementation, create:

-   `docs/research/source-audit.md`
-   `docs/hardware/device-matrix.md`
-   `docs/hardware/read-only-inventory-plan.md`
-   `docs/architecture/homenet-architecture.md`
-   `docs/requirements/feature-catalog.md`
-   `docs/requirements/routing-policy-model.md`
-   `docs/security/threat-model.md`
-   `docs/roadmap/implementation-roadmap.md`
-   `docs/decisions/ADR-0001-shared-core-separate-images.md`
-   `AGENTS.md` with the safety rules and repository-specific
    development workflow

Then report what is confirmed, what is unknown, what code can be reused,
and what the next safe task is.

------------------------------------------------------------------------

# 1. Product vision

## 1.1 What HomeNet OS is

HomeNet OS is a custom, advanced, bilingual firmware platform for
high-end 5G home routers. It should combine the strongest practical
features of OpenWrt-based firmware, multi-WAN routers, VPN/proxy
management platforms and polished commercial router interfaces.

The firmware must turn the target devices into configurable network
gateways that can manage multiple upstream internet connections and
decide, using user-defined rules, which device, destination, service or
traffic class should use which WAN or VPN path.

The product must expose the important network and cellular controls in a
clear graphical interface. The UI should be simple enough for everyday
use while still allowing advanced users to create detailed routing,
firewall, DNS, VPN and QoS rules.

The goal is not merely to install LuCI or add a proxy package. The goal
is to create a maintainable firmware product with:

-   A shared software core.
-   Device-specific hardware abstraction and integration layers.
-   Separate firmware images for each hardware target/revision.
-   A unified configuration model and UI.
-   Reliable recovery and update mechanisms.
-   Strict compatibility control for kernel modules.
-   Performance and thermal safeguards.
-   Comprehensive diagnostics, logs and per-device traffic accounting.

## 1.2 Primary hardware

  -----------------------------------------------------------------------
  Device                  Owner / role            Current project status
  ----------------------- ----------------------- -----------------------
  Greenpacket D5H-EA62    Owner's router          Owned and previously
                                                  used; no confirmed
                                                  public OpenWrt port for
                                                  this exact model has
                                                  been established in the
                                                  research available
                                                  here. Feasibility is
                                                  open.

  ZLT X28                 Friend's router /       Existing community
                          second target           OpenWrt port and
                                                  documentation are
                                                  available. This is the
                                                  best initial reference
                                                  target.

  ZLT X28 Pro             Related but distinct    Public X28 project
                          target                  advertises support for
                                                  X28 and X28 Pro, but
                                                  not every feature is
                                                  necessarily verified on
                                                  both. Treat it as its
                                                  own hardware profile.
  -----------------------------------------------------------------------

## 1.3 Main user goals

The owner wants:

1.  Full control over the 5G modem: APN, operator selection, LTE/5G
    modes, band lock, cell lock and signal diagnostics.
2.  Flexible Ethernet/WAN roles: use external internet sources such as
    fiber ONT and ADSL modem, alongside the router's internal cellular
    WAN.
3.  Multi-WAN routing: select which connection each device, destination
    or class of traffic uses.
4.  Fast and reliable failure detection, failover and controlled
    failback.
5.  VPN/proxy management with Xray and subscription import/update.
6.  Per-device, per-domain, per-IP, per-port and other useful policy
    rules.
7.  Guest Wi-Fi and segmented networks.
8.  Static DHCP leases and clear device inventory.
9.  Firewall, DNS, IPv4/IPv6, port forwarding and security controls.
10. Per-device and per-WAN traffic statistics, logs and diagnostics.
11. SMS management through the cellular modem where supported.
12. A polished, responsive Persian/English interface with correct
    RTL/LTR behaviour.
13. Efficient CPU/RAM/storage usage and strong thermal discipline.
14. Safe firmware updates, backups and recovery.
15. A common project and common UI across both devices, without
    pretending that their hardware is identical.

## 1.4 Product quality bar

The desired result is a highly capable and reliable router firmware, not
a feature checklist that merely looks impressive.

A feature is not complete because a menu exists. It is complete only
when:

-   The hardware capability exists.
-   The backend can configure it.
-   Invalid configurations are rejected safely.
-   The state shown in the UI reflects the real device state.
-   It survives reboot when persistence is intended.
-   Failure and recovery behaviour are tested.
-   It does not silently break other network features.
-   Resource use and thermal impact are measured.
-   The feature is documented and included in automated tests where
    practical.

A literally flawless firmware cannot be guaranteed. The project must
instead use explicit compatibility matrices, test evidence, rollback
paths and staged releases.

------------------------------------------------------------------------

# 2. Scope and exclusions

## 2.1 Current scope --- in

-   Local multi-WAN using the built-in 5G modem plus Ethernet WAN
    connections.
-   Policy-based routing.
-   Per-flow/per-connection load balancing.
-   Weighted WAN selection.
-   Sticky sessions.
-   Health checks.
-   Failover and failback.
-   Per-device, per-IP, per-domain, per-port and protocol-based policies
    where technically dependable.
-   VPN/proxy routing and kill-switch behaviour.
-   Local network segmentation and Wi-Fi.
-   Device-level traffic accounting.
-   Local firmware management and diagnostics.
-   Shared codebase and device-specific firmware builds.

## 2.2 Explicitly out of scope for the current phase

-   VPS-based traffic aggregation.
-   Remote aggregation servers.
-   Server-dependent bonding.
-   MPTCP aggregation requiring a remote peer.
-   Cloud control planes.
-   Purchases or price comparisons.
-   Flashing either router now.
-   Any assumption that the fiber connection is already installed and
    working.

The owner has explicitly excluded VPS/server-dependent bonding for now.
Do not reintroduce it as a prerequisite or design the current system
around it.

## 2.3 Multi-WAN is not true bonding

This distinction is fundamental.

### Multi-WAN policy routing / load balancing

The router can distribute **different flows or connections** over
different WANs.

Example:

-   A download application opens 12 TCP connections: some may use fiber
    and others may use another WAN, depending on policy.
-   A game console uses ADSL.
-   A phone uses 5G.
-   A device's selected domains use a VPN tunnel.

This can increase aggregate network utilization across multiple clients
or multiple connections.

### True bonding

A single logical connection is split across multiple physical WANs and
reassembled at the other end. This normally requires an aggregation
endpoint, a compatible remote server, MPTCP support or another
coordinated tunnel architecture.

That is not part of the current scope.

### Consequences

-   A single TCP flow normally remains on one WAN.
-   A single-flow speed test does not automatically equal the sum of all
    WAN speeds.
-   If a WAN fails, existing sessions may break because NAT and public
    source IP change.
-   Sticky routing can keep a host/session on the same WAN while the
    link is healthy.
-   Failover mainly protects new sessions; it cannot promise transparent
    migration of every established connection.
-   Carrier CGNAT, ISP restrictions, bridge mode and upstream router NAT
    can affect inbound connectivity and some VPN/server use cases.

Never advertise the current system as combining all WAN speeds into one
single-connection speed.

------------------------------------------------------------------------

# 3. Current network scenarios and desired behaviour

The intended physical topology is:

``` text
                    ┌─────────────────────────┐
                    │       HomeNet OS        │
                    │  D5H / X28 / X28 Pro    │
                    │                         │
                    │  Internal 5G modem      │──── 5G SIM WAN
                    │  Ethernet WAN A         │──── Fiber ONT / Fiber router
                    │  Ethernet WAN B         │──── ADSL modem/router
                    │                         │
                    │  LAN / Wi-Fi / Guest    │
                    └────────────┬────────────┘
                                 │
                  ┌──────────────┼────────────────┐
                  │              │                │
                PC/TV          Phones           Console
```

This diagram is logical, not proof that every device has enough physical
WAN ports. The exact port mapping and switch architecture must be
confirmed for each board.

## 3.1 Priority example requested by the owner

  -----------------------------------------------------------------------
  Traffic                 Preferred route         Backup
  ----------------------- ----------------------- -----------------------
  Large downloads         Fiber                   ADSL, then 5G

  Online gaming           ADSL                    Fiber, then 5G

  General household       Weighted balance or     Remaining WANs
  traffic                 best healthy WAN        

  Selected devices        User-selected WAN       User-defined fallback

  Selected domains/apps   Selected VPN or direct  Explicitly configured
                          WAN                     alternate

  5G SIM                  Emergency backup        Not necessarily active
                                                  for ordinary traffic
  -----------------------------------------------------------------------

The above is an example profile, not a hard-coded global policy. The UI
must let the owner change priorities and rules.

## 3.2 Other scenarios the policy engine should support

-   Device A always uses fiber.
-   Device B always uses ADSL.
-   Device C uses 5G only.
-   Gaming console uses ADSL for all traffic.
-   Gaming console uses fiber for downloads but ADSL for game traffic,
    if classification is reliable.
-   A specific domain list uses a selected Xray node.
-   A specific device uses a VPN, while all other devices use direct
    WAN.
-   Guest Wi-Fi uses only fiber and cannot access LAN devices.
-   IoT devices use a restricted WAN and restricted DNS.
-   A device is blocked from the internet but can still access local
    services.
-   A device has a daily/monthly quota.
-   A device is rate-limited to a defined download/upload speed.
-   A selected WAN is used only when all preferred WANs fail.
-   Load balance between two WANs with a configurable ratio.
-   Sticky sessions keep a client on one WAN.
-   A WAN can be disabled from the policy engine without changing its
    physical link configuration.
-   VPN traffic can use a specific WAN, while the VPN's own endpoint
    traffic must bypass the VPN to avoid a routing loop.
-   Local subnets, management traffic and local DNS remain reachable
    when VPN kill switch is active.

## 3.3 Policy precedence

Implement and document a deterministic order. Suggested baseline:

1.  Local/connected destinations and management-plane traffic.
2.  Explicit emergency/recovery rules.
3.  Explicit per-device rules.
4.  Explicit application/service rules where reliable.
5.  Explicit domain/IP sets.
6.  Protocol, destination port, source port and DSCP rules.
7.  Network/subnet rules.
8.  Default WAN policy.

The exact order should be configurable only if the resulting rule engine
remains understandable. Avoid ambiguous rule conflicts.

------------------------------------------------------------------------

# 4. Hardware and platform research

## 4.1 MediaTek T750 / MT6890

The official MediaTek T750 description identifies the platform as a 7 nm
integrated 5G CPE SoC with:

-   MT6890 5G-integrated SoC.
-   Quad-core Arm Cortex-A55 CPU, up to 2 GHz.
-   Integrated 5G NR modem.
-   Hardware network-router acceleration engine.
-   5G SA/NSA.
-   5G NR 2CC carrier aggregation capability.
-   LTE carrier aggregation.
-   Wi-Fi 6 connectivity through external MediaTek connectivity devices.
-   Four PCIe Gen 3 controllers.
-   Two 2.5 Gbps SGMII Ethernet interfaces.
-   USB 3.
-   PCM/SPI interface for an external RJ11/SLIC phone interface.

Official source:
https://www.mediatek.com/products/5g-broadband/mediatek-t750

**Important:** a common SoC is not a common board. OEMs choose different
memory reservations, flash layouts, Wi-Fi chips, RF paths, switch chips,
calibration storage, bootloaders, modem software and kernel
configurations.

The T750 hardware acceleration engine may improve throughput, but its
vendor driver and fast path may bypass some Linux packet-processing
hooks. The project must test its interaction with firewall marks, PBR,
QoS, counters and transparent proxying.

## 4.2 Greenpacket D5H-EA62 --- known information

The owner owns this device.

### Publicly reported hardware specifications — low-confidence reseller evidence only

Third-party retailer and product-listing pages report the following. These are **not** an official Greenpacket engineering datasheet and do not establish the PCB revision in the owner's unit:

-   MediaTek T750 platform.
-   5G SA/NSA and LTE/TD-LTE support.
-   Wi-Fi 6 dual-band.
-   4×4 MIMO cellular/Wi-Fi claims depending on subsystem.
-   Six external cellular antennas, often advertised as 9 dBi.
-   One 2.5 Gbps WAN interface and two Gigabit Ethernet ports on some
    EA62 descriptions; listings differ on whether the 2.5G port is
    optional or standard and on the precise port labelling.
-   RJ11/VoIP capability on some variants.
-   SIM, SMS and Ethernet/Wi-Fi connectivity.

Potential reference sources:

-   https://routers.pk/index.php/product/greenpacket-d5h-ea62-4g-5g-sim-router/
-   https://hedyar.com/product/مودم-5g-td-lte-گرین-پکت-مدل-d5h-ea62/
-   https://www.shahrsakhtafzar.com/fa/buyer-guide/52259-best-tdlte-4g-5g-modems-with-price
-   https://www.greenpacket.com/smart-devices/5g

These are not substitutes for the exact board's official datasheet or a
read-only inventory. Retail listings contain inconsistent port
descriptions. The physical unit and its actual PCB revision take
precedence.

### Prior owner observations --- historical, not current live state

-   Default management address previously observed: `192.168.0.1`.
-   SSH and Telnet were not available through the normal exposed
    interfaces during an earlier inspection.
-   A system log archive named `cpe_syslog.tar.gz` was exported in an
    earlier conversation, but its contents are not available in this
    handoff.
-   Earlier signal observation: LTE RSRP approximately `-85 dBm`, SINR
    approximately `6 dB`.
-   Earlier LED observations: SIM green, 4G green, 5G blue, Wi-Fi 6
    green, system blue.
-   An earlier test showed the local panel/Wi-Fi worked while internet
    ping failed. This was a historical incident, not proof of the
    current state.
-   The owner reported severe overheating during heavy downloads, with
    the device becoming extremely hot and shutting down after roughly
    five minutes in a prior test.

### D5H unknowns that block firmware work

-   Exact hardware/PCB revision.
-   Exact Linux kernel version and vendor OpenWrt base.
-   Whether the board uses MT7915, another Wi-Fi chip or a different RF
    topology.
-   Exact Ethernet MAC/switch/PHY layout and port roles.
-   Exact RAM size and memory carve-outs.
-   Flash type, size, partition table and boot-slot design.
-   Bootloader chain and recovery mechanism.
-   Modem control transport and vendor daemon names.
-   Whether the modem is controlled through MIPC/CCCI, AT serial, RPC,
    proprietary APIs or another path.
-   Whether SSH/root shell can be obtained safely and legitimately on
    the exact firmware revision.
-   Availability and accuracy of temperature sensors.
-   Whether hardware NAT/WED/PPE is enabled and how it interacts with
    netfilter.
-   Availability of a verified full backup and restore path.

### D5H feasibility status

**No public evidence retrieved in this research establishes that the ZLT
X28 firmware image can be installed on D5H-EA62.**

The GreenPacket-Jailbreak project below concerns other GreenPacket
products (H5-200Q1/O5A/D2U) and is not proof of D5H-EA62 compatibility:

https://github.com/Troll338cz/GreenPacket-Jailbreak

Do not use its firmware, exploit assumptions, credentials, partition
maps or scripts on D5H unless exact device/firmware compatibility is
independently demonstrated.

## 4.3 ZLT X28 --- known public platform information

The current community OpenWrt project reports:

-   MediaTek MT6890 / T750.
-   Four Cortex-A55 cores, up to 2 GHz.
-   Quectel RG500L-EU modem platform / integrated modem path.
-   Vendor Linux kernel `4.19.205`.
-   OpenWrt 23.05.5 userspace in the current public project
    documentation.
-   1 GiB physical DRAM, with approximately 628 MiB available to Linux
    in the documented unit because modem and hardware reservations
    consume the remainder.
-   Approximately 1 GiB NAND.
-   A/B boot/rootfs arrangement.
-   Around 51 NAND partitions in the project documentation.
-   Four Ethernet sockets: one 2.5 G and three 1 G, as documented for
    the target.
-   MT7915 dual-band Wi-Fi subsystem.
-   USB-C MediaTek preloader/recovery interface.
-   UART footprint described as 1.8 V logic, 921600 8N1 on the
    documented unit.

These details are from the X28 community project and must still be
checked against the exact physical unit and hardware revision.

Main project: https://github.com/mralinp/zlt-x28-openwrt

Project site: https://mralinp.github.io/zlt-x28-openwrt/

## 4.4 ZLT X28 Pro --- distinct profile

The X28 project documentation reports a Wi-Fi hardware difference:

-   X28: one MT7915D chip.
-   X28 Pro: two MT7915 chips.

The project advertises X28 and X28 Pro support, but its README cautions
that most testing was done on X28 and not every feature has been
verified on both models.

Do not assume identical:

-   Wi-Fi radio topology.
-   RF calibration.
-   antenna routing.
-   PCIe enumeration.
-   power/thermal profile.
-   device tree.
-   flash partition map.
-   stock firmware revision.
-   Ethernet mapping.

Treat X28 Pro as a separate target profile and image until hardware
evidence proves that a single image is safe.

## 4.5 Related device: D-Link DWR-2000M A3

A recent public project ports OpenWrt 24.10 userspace to D-Link
DWR-2000M A3, another MediaTek MT6890/T750 5G CPE.

Repository: https://github.com/Mr-JoE1/openwrt-mt6890

This project is highly relevant as an engineering reference, not as a
ready-made image for D5H or X28.

Its reported architecture includes:

-   Stock vendor kernel `4.19.205` retained.
-   OpenWrt 24.10.8 userspace.
-   Stock modem and Wi-Fi drivers retained.
-   `mtkmipc` netifd protocol for cellular.
-   Custom `mtwifi` wireless handler.
-   Legacy firewall3/iptables because the vendor kernel reportedly lacks
    `NF_TABLES`.
-   Vendor module import with SHA256 pinning.
-   A/B rootfs-only upgrade design.
-   Host-side mocked tests for modem, Wi-Fi and sysupgrade logic.
-   1 GiB DRAM and NAND/PMT partitioning.
-   Custom compatibility package metadata for the vendor kernel.

The project reports 1,398 mocked test cases and on-device validation for
its own D-Link hardware. Those results do not transfer automatically to
the other devices.

The most important lesson is architectural: a modern OpenWrt userspace
can sometimes run on a vendor 4.19 kernel while the modem and Wi-Fi
stacks remain vendor-provided. This avoids an extremely risky full
kernel port, but it creates kernel-module, firewall and feature
constraints.

------------------------------------------------------------------------

# 5. Research findings --- existing projects and firmware

## 5.1 Primary project: ZLT X28 OpenWrt

**Repository:** https://github.com/mralinp/zlt-x28-openwrt\
**Project site:** https://mralinp.github.io/zlt-x28-openwrt/

This is the most important starting point for HomeNet OS.

The project reports:

-   Native OpenWrt userspace replacing the stock UI.
-   Vendor 4.19.205 kernel and vendor modem backend retained.
-   LuCI over HTTPS, UCI, netifd, SSH.
-   5G data, APN, operator selection, band/cell lock and signal status.
-   Dual-band Wi-Fi, LAN, DHCP/DNS, firewall, NAT and IPv6 on LAN.
-   Passwall2, WireGuard and OpenVPN integration.
-   SMS management through `x28-telephony` and a local HTTP API.
-   Signed firmware upgrades and a kernel-compatible signed package
    feed.
-   A/B update mechanism.
-   A desktop flasher for backup/install/recovery.
-   A reported idle SoC temperature around 40 °C on the test unit.

### Current status snapshot — 2026-12-06

The project's public site currently labels the firmware **Stable v1.1.1** and describes it as OpenWrt 23.05.5 userspace on the vendor Linux 4.19.205 kernel. The site advertises support for ZLT X28 and X28 PRO, SMS management, band/cell locking, Passwall2, WireGuard/OpenVPN and signed A/B updates. The GitHub repository is GPL-3.0-or-later. See the [project site](https://mralinp.github.io/zlt-x28-openwrt/), [repository](https://github.com/mralinp/zlt-x28-openwrt), [status snapshot](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/STATUS.md), [testing log](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/TESTING.md), and [Passwall2 notes](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/PASSWALL2.md).

The repository's `docs/STATUS.md` is explicitly dated **2026-11-10** and still describes `v0.78.0` as a pre-release. It is an older snapshot, not evidence that the later public v1.1.1 label is false. Later testing notes include v1.1.1 activities in November. Therefore, use the public site's v1.1.1 label as the latest advertised stable release at this research snapshot, but have Codex clone the repository and pin the exact release tag, commit SHA, release assets and manifest before relying on it. This research pass did not independently clone the repository or establish a reproducible current SHA.

### Important limitations and qualifications

-   It is community firmware, not an official upstream OpenWrt device image.
-   It retains the vendor 4.19.205 kernel and vendor modem backend; it is a custom OpenWrt userspace, not a fully replaced Linux kernel.
-   The project itself says most testing has been on X28 and not every feature is verified on X28 PRO. The site advertises both models, but their Wi-Fi topology differs; keep separate target profiles and images.
-   SMS is reported working. Voice calling/VoIP is not ready in the current release.
-   The project documents signed A/B updates, but this does not equal a fully independent recovery path. Its testing notes report that an off-device rewrite of the `misc` boot-record area was not proven; the tested path uses the stock NAND helper while the device is running. Recovery is described around USB download mode and a device-specific Download Agent, not a dedicated recovery OS slot.
-   The project references `x28-flasher`; a dated status snapshot said the flasher repository was private at that time. Confirm availability and inspect its source before depending on it.
-   Some Passwall2 notes explicitly limit the kill-switch guarantee: ICMP and router-originated traffic may bypass the forwarding guard; clean-image/upgrade boundaries and long-duration module stability need their own tests. Do not market this as a universal all-protocol leak-proof guarantee.
-   A project test recorded serious RAM pressure from a torrent workload: thousands of UDP sessions led to Xray memory growth and temporary loss of LuCI/SSH responsiveness. Treat proxy session-count and memory-pressure tests as release criteria.
-   None of the X28 recovery, firmware or partition assumptions may be transferred to D5H-EA62.

### What Codex must inspect

Read, do not merely skim:

-   `README.md`
-   `docs/`
-   `package/`
-   `router/`
-   `patches/`
-   `scripts/`
-   `tests/`
-   `examples/`
-   `tasks/`
-   `CHANGELOG.md`
-   `CLAUDE.md`
-   `docs/CLEAN-ROOM.md`
-   `docs/PASSWALL2.md`
-   all hardware/recovery/build/upgrade documentation
-   open and closed issues relevant to risk, kernel modules, device
    differences and recovery

Record the current commit SHA and release manifest.

## 5.2 Earlier ZLT X28 OpenWrt port

Repository: https://github.com/gaglians/zlt-x28-openwrt2305

Important engineering findings:

-   OpenWrt 23.05 userspace was used with the vendor `ext_kernel-4.19`
    tree.
-   The modem depended on MediaTek's vendor CCCI stack.
-   The project had to reintroduce 4.19 compatibility and patch
    userspace/kernel build assumptions.
-   Vendor prebuilt objects depend on exact kernel config symbols and
    vendor symbols.
-   A clean rebuild of the wrong kernel tree can break the build.
-   The project separates vendor components from OpenWrt userspace.
-   It explicitly warns that the device can be bricked and that recovery
    must be established before flashing.

This is valuable historical engineering context. Prefer the newer
primary X28 project where its current work supersedes this earlier port.

## 5.3 X28 recovery/unbrick toolkit

Repository: https://github.com/safuapy/zlt-x28-unbrick

The project reports that X28 recovery is complicated by:

-   NAND rather than ordinary GPT/eMMC assumptions.
-   PMT partition table.
-   A custom Download Agent.
-   A limited DA read batch size.
-   ARM Thumb instruction handling in the DA.
-   Specific NAND/partition image geometry.

It includes stock images and device-specific recovery patches. The
existence of this toolkit is evidence that X28 recovery can be
engineered; it is not permission to use it on another board.

**Never copy the X28 partition map, DA loader, stock images or flash
offsets to D5H.**

## 5.4 Older LuCI-on-stock-firmware project

Repository: https://github.com/EngineerMazeed/ZLT-X28

This project adds a LuCI interface alongside the vendor web UI,
reportedly using a separate port while leaving the vendor UI on ports
80/443.

It is useful as historical evidence of:

-   LuCI integration.
-   Stock vendor web UI coexistence.
-   Early shell-access assumptions.
-   The risks of running OpenWrt UI components without transferring
    network ownership to netifd.

It is not the preferred base for HomeNet OS because a more complete
native userspace port exists.

## 5.5 D-Link DWR-2000M A3 MT6890 port

Repository: https://github.com/Mr-JoE1/openwrt-mt6890

This is a valuable second MT6890 reference.

Its README describes a rootfs-only OpenWrt 24.10 userspace port on the
vendor kernel, a custom netifd cellular protocol, a custom Wi-Fi
handler, A/B upgrade logic and compatibility handling for vendor
modules.

Important constraints reported by that project:

-   Kernel is not rebuilt.
-   Vendor modules must match the exact kernel and symbols.
-   `NF_TABLES` is reportedly unavailable; firewall3/iptables-legacy is
    used.
-   `nl80211`/standard `iw`/hostapd assumptions do not apply to the
    proprietary MediaTek Wi-Fi driver.
-   Hardware flow acceleration, proprietary switch handling and modem
    daemons require vendor integration.
-   Several VPN/SQM-related kernel module packages are listed as future
    work in that project version.

Do not transplant its D-Link device tree, port map, partitions, image
recipe or boot logic to X28/D5H without proof.

## 5.6 Sisoog / Ali Naderi engineering articles

Article:
https://alinaderiparizi.com/blog/embedded/network/openwrt/2026/11/03/zlt-x28-openwrt.html

Follow-up: https://alinaderiparizi.com/blog/x28-custom-firmware/

These articles describe the engineering path for X28, including:

-   Shell access and inspection.
-   LuCI repair.
-   UART discovery.
-   NAND backup and recovery.
-   Bootloader/boot-flow reverse engineering.
-   Vendor kernel retention.
-   Cellular integration through netifd.
-   Wi-Fi handler integration.
-   WireGuard and Passwall2.
-   Benchmarking and release work.

Use the article as a learning resource and cross-check its statements
against the current repository. The public article's benchmark and
feature claims apply to the specific test unit/configuration described,
not automatically to every X28, X28 Pro or D5H.

## 5.7 GreenPacket jailbreak project

Repository: https://github.com/Troll338cz/GreenPacket-Jailbreak

This project is about other GreenPacket models, including
H5-200Q1/O5A/D2U. It discusses firmware versions, superadmin and Linux
shell access.

**It is not verified for D5H-EA62.** Do not reuse its unlock steps,
firmware, credentials or binaries on D5H.

## 5.8 MediaTek official platform documentation

https://www.mediatek.com/products/5g-broadband/mediatek-t750

Use this for platform-level capabilities only. It does not prove a
specific OEM's board design, kernel version, partition map or feature
implementation.

## 5.9 OpenWrt, ImmortalWrt and other bases

  -----------------------------------------------------------------------
  Project                 Strength                Fit for HomeNet OS
  ----------------------- ----------------------- -----------------------
  Upstream OpenWrt        Stable core, UCI,       Preferred architectural
                          netifd, LuCI, package   foundation, but target
                          system, broad ecosystem kernel/board
                                                  constraints decide
                                                  which release/userspace
                                                  can be used.

  ImmortalWrt             OpenWrt fork with extra Useful package/UI
                          packages, localization  reference. Do not
                          and community           switch base only to
                          modifications           obtain a package.

  iStoreOS                User-friendly           UI/UX inspiration; not
                          router/NAS-oriented UI  a device port for these
                          and packaged features   boards.

  GL.iNet firmware        Polished UI patterns    Strong product UX
                          for Multi-WAN, VPN      reference; not directly
                          policies, kill switch   reusable firmware for
                          and client-specific     these devices.
                          routing                 

  WRTPro / ActiveNet      Potential local-market  No sufficiently
  offerings               UX/feature reference    auditable public source
                                                  code or reproducible
                                                  technical documentation
                                                  was established in this
                                                  research. Treat
                                                  marketing/video
                                                  demonstrations as
                                                  low-confidence
                                                  evidence.
  -----------------------------------------------------------------------

ImmortalWrt: https://github.com/immortalwrt/immortalwrt

ImmortalWrt HomeProxy: https://github.com/immortalwrt/homeproxy

GL.iNet Multi-WAN documentation:
https://docs.gl-inet.com/router/en/4/interface_guide/multi-wan/

GL.iNet VPN policy documentation:
https://docs.gl-inet.com/en/3/app/vpn_policies/

GL.iNet VPN dashboard:
https://docs.gl-inet.com/router/en/4/interface_guide/vpn_dashboard_v4.8/

ActiveNet D5H video reference:
https://www.youtube.com/watch?v=vh2h6rG18D4

The ActiveNet video is a demonstration/marketing source, not a
source-code or board-support proof.

------------------------------------------------------------------------

# 6. Recommended architecture

## 6.1 Main decision

**Use one shared codebase and separate firmware images per
device/hardware revision.**

Do not attempt one universal flashable image for D5H, X28 and X28 Pro
unless later hardware evidence proves identical boot, flash, kernel,
board and radio compatibility. Current evidence does not justify a
universal image.

### Shared

-   Product requirements.
-   Configuration schema.
-   Routing policy model.
-   User interface and translations.
-   Common service orchestration.
-   DNS policy model.
-   Device inventory model.
-   Logging/monitoring interfaces.
-   Backup metadata format.
-   Update manifest/signature model.
-   Tests for generic logic.
-   Documentation and release process.

### Device-specific

-   Kernel and module ABI.
-   Device tree / board data.
-   Boot chain and image format.
-   NAND/eMMC/SPI layout.
-   Recovery mechanism.
-   Ethernet switch/PHY/port map.
-   Wi-Fi chipset, firmware, driver, calibration and radio setup.
-   Modem backend and daemon lifecycle.
-   Cellular control API/transport.
-   LEDs and buttons.
-   Temperature sensors and thermal limits.
-   Hardware offload integration.
-   Board-specific default network layout.

## 6.2 Architecture diagram

``` mermaid
flowchart TB
    UI[HomeNet UI<br/>Persian / English / RTL / LTR]
    API[Local API / ubus / rpcd]
    CORE[HomeNet Common Core]
    CFG[Unified Config Schema<br/>Validation / Migration]
    POLICY[Policy Engine<br/>WAN + VPN + DNS + QoS]
    WAN[WAN Manager]
    VPN[VPN / Xray Manager]
    DNS[DNS Policy Manager]
    FW[Firewall Adapter]
    MON[Monitoring / Logs / Accounting]
    HAL[Hardware Abstraction Layer]
    X28[ZLT X28 Adapter]
    X28P[ZLT X28 Pro Adapter]
    D5H[Greenpacket D5H Adapter]
    K1[Target Kernel / Vendor Modules]
    M1[Vendor Modem Stack]
    W1[Vendor Wi-Fi Stack]
    E1[Ethernet / Switch / PHY]
    R1[Flash / Boot / Recovery]

    UI --> API
    API --> CORE
    CORE --> CFG
    CORE --> POLICY
    POLICY --> WAN
    POLICY --> VPN
    POLICY --> DNS
    POLICY --> FW
    CORE --> MON
    CORE --> HAL
    HAL --> X28
    HAL --> X28P
    HAL --> D5H
    X28 --> K1
    X28 --> M1
    X28 --> W1
    X28 --> E1
    X28 --> R1
    X28P --> K1
    X28P --> M1
    X28P --> W1
    X28P --> E1
    X28P --> R1
    D5H --> K1
    D5H --> M1
    D5H --> W1
    D5H --> E1
    D5H --> R1
```

## 6.3 Suggested repository layout

``` text
homenet-os/
├── AGENTS.md
├── README.md
├── LICENSES/
├── docs/
│   ├── research/
│   ├── hardware/
│   ├── architecture/
│   ├── requirements/
│   ├── security/
│   ├── testing/
│   ├── roadmap/
│   └── decisions/
├── core/
│   ├── config-schema/
│   ├── policy-model/
│   ├── validation/
│   ├── migrations/
│   ├── service-orchestration/
│   ├── monitoring/
│   └── api/
├── ui/
│   ├── luci-app-homenet/
│   ├── i18n/
│   ├── styles/
│   └── assets/
├── targets/
│   ├── zlt-x28/
│   │   ├── board-profile/
│   │   ├── kernel/
│   │   ├── modules/
│   │   ├── modem/
│   │   ├── wifi/
│   │   ├── ethernet/
│   │   ├── flash/
│   │   └── recovery/
│   ├── zlt-x28-pro/
│   │   └── ...
│   └── greenpacket-d5h-ea62/
│       └── ...
├── packages/
│   ├── homenet-policy/
│   ├── homenet-wan/
│   ├── homenet-device/
│   ├── homenet-telemetry/
│   └── ...
├── profiles/
│   ├── default/
│   ├── gaming/
│   ├── download/
│   ├── failover/
│   └── guest/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── simulated/
│   ├── hardware/
│   └── safety/
├── build/
│   ├── feeds/
│   ├── configs/
│   ├── scripts/
│   └── manifests/
└── vendor-local/
    └── README.md
```

`vendor-local/` must be ignored by Git. It may contain owner-supplied
backups, proprietary modules, calibration files or firmware. Never
publish vendor blobs unless their redistribution rights are clear.

## 6.4 Hardware abstraction contract

The common core must not directly invoke a specific modem binary, Wi-Fi
script, GPIO or partition tool.

Define a stable interface such as:

``` text
cellular.status()
cellular.signal()
cellular.get_apn()
cellular.set_apn(config)
cellular.scan_operators()
cellular.select_operator(operator_id)
cellular.get_network_mode()
cellular.set_network_mode(mode)
cellular.get_band_lock()
cellular.set_band_lock(mask)
cellular.get_cell_lock()
cellular.set_cell_lock(cell_id)
cellular.sms.list()
cellular.sms.send(number, text)
cellular.sms.delete(message_id)

wifi.status()
wifi.radios()
wifi.configure_radio(config)
wifi.configure_ssid(config)
wifi.clients()

ethernet.ports()
ethernet.set_role(port, role)
ethernet.link_status(port)

thermal.sensors()
thermal.status()

device.inventory()
device.leds()
device.reboot(reason)

recovery.status()
recovery.backup_status()
```

Each adapter must report unsupported methods explicitly. Never fake
success or display a control that cannot be implemented.

------------------------------------------------------------------------

# 7. Operating-system and kernel strategy

## 7.1 Do not select the newest OpenWrt release blindly

A newer OpenWrt userspace is not automatically compatible with an old
vendor kernel and proprietary drivers.

Relevant version context:

-   OpenWrt 23.05 normally targets Linux 5.15.
-   OpenWrt 24.10 normally targets Linux 6.6.
-   OpenWrt 25.12 normally targets Linux 6.12 and changes the package
    manager from `opkg` to `apk`.

Official release information:
https://github.com/openwrt/openwrt/releases\
https://openwrt.org/about/history

The X28 public project uses OpenWrt 23.05.5 userspace with vendor Linux
4.19.205. The D-Link MT6890 project demonstrates a separate 24.10
userspace approach with the same nominal vendor kernel version, but with
its own board and compatibility work.

## 7.2 Kernel compatibility is the critical boundary

Kernel modules are not interchangeable just because two devices report:

-   MediaTek T750.
-   MT6890.
-   Linux 4.19.205.

Compatibility can depend on:

-   Exact kernel source tree and vendor patches.
-   `.config`.
-   `CONFIG_MODVERSIONS`.
-   Symbol CRCs.
-   `vermagic`.
-   Vendor-exported symbols.
-   Proprietary modem/Wi-Fi/HNAT hooks.
-   Compiler/toolchain and ABI.
-   Module load order.
-   Device-tree and memory carve-outs.

Never install an official OpenWrt 5.15/6.6/6.12 kernel module into a
vendor 4.19.205 kernel.

Never bypass module compatibility checks merely to make `opkg` accept a
package. If a compatibility shim is unavoidable, document the exact
symbols, offsets, source revision, ABI assumptions and hardware test
evidence.

## 7.3 Firewall backend

Do not assume `firewall4`/nftables is available.

The D-Link MT6890 project reports that its vendor kernel lacks
`NF_TABLES`, requiring:

-   firewall3
-   iptables-legacy
-   compatible ipset/conntrack modules

The X28 public project also documents a firewall3 path in its current
configuration.

Therefore:

-   Baseline target compatibility must support the actual firewall
    backend present on the device.
-   `nftables`/`firewall4` may be a future option only if the kernel
    supports the necessary netfilter features and all required modules.
-   Do not design the core policy model around nftables-specific syntax.
-   Implement a firewall backend abstraction: `iptables-legacy` first
    where required; nftables only where verified.
-   Keep generated rules deterministic and test them against the exact
    backend.

## 7.4 Wi-Fi backend

The MT6890 family may use MediaTek's proprietary `mt_wifi` stack rather
than the standard `mac80211`/`nl80211` path.

The D-Link project documents a custom `mtwifi` handler that translates
UCI configuration into vendor `.dat` profiles and uses vendor Wi-Fi
tools.

Consequences:

-   Do not assume `iw`, `hostapd`, `nl80211`, or standard mac80211
    behaviour.
-   Reuse the X28 custom handler only after verifying the exact target
    and license.
-   Keep radio-specific settings and calibration in the target adapter.
-   A UI control must be hidden/disabled if the hardware backend does
    not support it.

------------------------------------------------------------------------

# 8. Feature catalogue and priorities

Priority labels:

-   **MUST:** required for a useful first production release.
-   **SHOULD:** important, but can follow the stable base.
-   **COULD:** advanced or optional; implement only if
    hardware/resources permit.
-   **UNKNOWN:** depends on exact hardware or kernel support.

## 8.1 Cellular / 5G

  -----------------------------------------------------------------------
  Feature                 Priority                Notes
  ----------------------- ----------------------- -----------------------
  SIM status and          MUST                    Read-only status first.
  registration                                    

  APN profiles            MUST                    Manual, automatic and
                                                  multiple profiles if
                                                  modem supports them.

  LTE/5G signal dashboard MUST                    RSRP, RSRQ, SINR, RSSI,
                                                  band, PCI/cell,
                                                  operator, RAT.

  Operator selection      SHOULD                  Manual/automatic and
                                                  scan; scan can
                                                  temporarily interrupt
                                                  service.

  SA/NSA/LTE mode         SHOULD                  Only expose modes
  selection                                       supported by modem
                                                  firmware.

  LTE band lock           SHOULD                  Must read current mask
                                                  and support reset to
                                                  automatic.

  NR band lock            SHOULD                  Same safety
                                                  requirement.

  Cell/PCI lock           SHOULD                  Must verify modem API
                                                  and recovery behaviour.

  Carrier aggregation     SHOULD                  Display actual modem
  status                                          report; do not infer.

  SIM PIN/PUK             COULD                   Sensitive operation;
                                                  avoid accidental
                                                  lockout.

  Roaming control         SHOULD                  Depends on modem
                                                  backend and operator.

  SMS send/receive/delete SHOULD                  Store locally with
                                                  access controls.

  SMS contacts and search COULD                   UI feature.

  USSD                    UNKNOWN                 Verify modem support
                                                  and carrier behaviour.

  Modem restart           COULD                   Dangerous to
                                                  connectivity; require
                                                  confirmation and
                                                  fallback.

  Voice/VoLTE             COULD/UNKNOWN           Not required for first
                                                  release.

  Antenna                 UNKNOWN                 Only if the hardware
  selection/control                               actually exposes
                                                  controllable RF paths.
  -----------------------------------------------------------------------

Do not promise a feature based on the chipset datasheet alone. The modem
firmware and vendor control API decide what is exposed.

## 8.2 Ethernet / LAN / WAN

  -----------------------------------------------------------------------
  Feature                 Priority                Notes
  ----------------------- ----------------------- -----------------------
  WAN via DHCP client     MUST                    Ethernet WAN input.

  WAN via PPPoE           MUST                    For bridged fiber
                                                  ONT/ISP setups.

  Static IPv4 WAN         MUST                    Address, gateway, DNS.

  IPv6 WAN                SHOULD                  DHCPv6/PD and RA where
                                                  supported.

  WAN via Ethernet port   MUST/UNKNOWN            Depends on switch/PHY
  reassignment                                    mapping.

  VLAN tagging            SHOULD                  ISP VLAN, LAN
                                                  segmentation.

  MTU/MRU                 SHOULD                  PPPoE and tunnel
                                                  support.

  MAC clone               COULD                   Must be user-controlled
                                                  and documented.

  Bridge mode             SHOULD                  Only if modem and
                                                  firmware support it
                                                  safely.

  DHCP server             MUST                    Per LAN/SSID/VLAN.

  Static DHCP leases      MUST                    Device name, MAC, IP,
                                                  notes.

  Static routes           SHOULD                  IPv4/IPv6.

  Port forwarding         SHOULD                  With firewall zone
                                                  validation.

  DMZ                     COULD                   Disabled by default and
                                                  clearly warned.

  UPnP                    COULD                   Disabled by default;
                                                  opt-in.

  Ethernet port status    MUST                    Link, speed, duplex,
                                                  errors if available.
  -----------------------------------------------------------------------

### Physical WAN constraint

To use fiber + ADSL + internal 5G simultaneously, the router needs:

-   Two independent external Ethernet WAN paths, or
-   One Ethernet WAN plus another genuinely supported input mechanism,
    or
-   A managed external switch/VLAN design that the board's switch/PHY
    and drivers can support.

Do not assume the T750's two 2.5 Gbps SGMII interfaces automatically
mean two user-accessible WAN ports. The board may connect them to a
switch, Wi-Fi or other components.

On the X28, public documentation describes four LAN sockets. Reassigning
one or more as WAN requires switch/driver/board validation.

On D5H, public descriptions vary between one 2.5G WAN plus two Gigabit
LAN and other simplified port listings. Confirm the exact unit.

## 8.3 Multi-WAN and routing

  -----------------------------------------------------------------------
  Feature                 Priority                Notes
  ----------------------- ----------------------- -----------------------
  Multiple active WANs    MUST                    5G + Ethernet WAN(s).

  WAN health monitoring   MUST                    Link state is not
                                                  enough; verify actual
                                                  internet reachability.

  Failover                MUST                    Priority-based.

  Failback                MUST                    Configurable
                                                  hold-down/hysteresis.

  Weighted load balancing SHOULD                  Per-flow/new
                                                  connection.

  Sticky sessions         MUST                    Avoid source IP changes
                                                  between related
                                                  connections.

  Per-device routing      MUST                    MAC/IP/subnet.

  Per-domain routing      SHOULD                  DNS-set-based, with
                                                  limitations documented.

  Per-IP/subnet routing   MUST                    IPv4/IPv6.

  Per-port/protocol       SHOULD                  TCP/UDP/ICMP etc.
  routing                                         

  DSCP-based routing      COULD                   Only if useful and
                                                  validated.

  Application detection   COULD/UNKNOWN           DPI is
                                                  resource-intensive and
                                                  imperfect.

  WAN latency/loss        SHOULD                  Use multiple
  scoring                                         independent probes.

  Per-WAN traffic         MUST                    RX/TX, uptime, outages.
  accounting                                      

  Route pinning           SHOULD                  Ensure return path
                                                  symmetry.

  Policy preview /        MUST                    Show which rule will
  dry-run                                         match before applying.

  Policy conflict         MUST                    Explain precedence and
  detection                                       conflicts.
  -----------------------------------------------------------------------

### Health-check design

Use multiple independent targets and multiple probe methods where
possible:

-   ICMP to a stable public IP.
-   TCP connect to a known endpoint.
-   DNS query through the WAN.
-   Optional HTTPS endpoint check.

Do not mark a WAN dead based on a single ICMP target. Some networks
block ICMP.

Health states should include:

-   `UP`
-   `DEGRADED`
-   `DOWN`
-   `UNKNOWN`
-   `PROBING`

A degraded WAN can remain available at lower preference instead of being
removed immediately.

Use configurable:

-   Probe interval.
-   Timeout.
-   Failure threshold.
-   Recovery threshold.
-   Failback hold-down.
-   Probe targets.
-   Per-WAN quality thresholds.

Never hard-code a very aggressive probe interval that increases CPU use
or causes false failovers.

## 8.4 VPN / proxy

  -----------------------------------------------------------------------
  Feature                 Priority                Notes
  ----------------------- ----------------------- -----------------------
  Xray core               MUST                    Main proxy runtime
                                                  requested by owner.

  VLESS                   MUST                    Actual
                                                  protocol/transport
                                                  depends on Xray
                                                  version.

  VMess                   SHOULD                  Legacy compatibility.

  Trojan                  SHOULD                  If included in selected
                                                  core.

  Shadowsocks             SHOULD                  If included in selected
                                                  core.

  SOCKS/HTTP outbound     SHOULD                  Useful generic proxy
                                                  types.

  Subscription import     MUST                    URL import, parse,
                                                  validate.

  Subscription update     MUST                    Scheduled/manual
                                                  update, preserve local
                                                  labels.

  Multiple subscriptions  SHOULD                  Deduplicate and
                                                  identify source.

  Multiple nodes          MUST                    Node inventory and
                                                  tags.

  Latency/connectivity    SHOULD                  Distinguish TCP
  test                                            handshake from real
                                                  throughput.

  Node groups             SHOULD                  Manual, fallback,
                                                  url-test where
                                                  supported.

  Per-device proxy rules  MUST                    MAC/IP/subnet.

  Per-domain proxy rules  SHOULD                  Domain sets with DNS
                                                  limitations.

  Direct/bypass rules     MUST                    LAN/local/private
                                                  networks and user
                                                  exceptions.

  TPROXY/redirect         SHOULD                  Kernel compatibility
                                                  required.

  TUN mode                SHOULD/UNKNOWN          Requires `/dev/net/tun`
                                                  and kernel support.

  WireGuard               SHOULD                  Strong candidate for
                                                  performance.

  OpenVPN                 SHOULD                  Compatibility and CPU
                                                  cost.

  IPsec                   COULD/UNKNOWN           Depends on XFRM/kernel
                                                  modules.

  Kill switch             MUST                    Fail-closed for
                                                  selected policy groups.

  IPv6 leak prevention    MUST                    Test separately from
                                                  IPv4.

  DNS leak prevention     MUST                    Per policy group.

  VPN endpoint WAN        MUST                    Prevent tunnel
  selection                                       recursion and pin
                                                  endpoint to chosen WAN.

  VPN fallback            SHOULD                  Explicit, tested order.
  -----------------------------------------------------------------------

### Proxy manager strategy

Do not install multiple competing transparent-proxy managers and let
them independently modify firewall rules.

Potential projects:

-   PassWall2: https://github.com/Openwrt-Passwall/openwrt-passwall2
-   HomeProxy: https://github.com/immortalwrt/homeproxy
-   Nikki/Mihomo: https://github.com/nikkinikki-org/OpenWrt-nikki
-   Xray-core: https://github.com/XTLS/Xray-core
-   sing-box: https://github.com/SagerNet/sing-box

The X28 project documents PassWall2 working on its test unit with custom
kernel support. This makes PassWall2 the first candidate for X28, not
necessarily the final common abstraction.

Nikki's published requirements include OpenWrt 24.10+ and Linux kernel
5.13+ in the current repository documentation. That makes it a poor
direct fit for a vendor 4.19 kernel unless substantial compatibility
work is proven.

HomeProxy is powered by sing-box and is a useful modern UI/configuration
reference, but check its exact firewall and kernel dependencies before
selecting it.

The common HomeNet OS API should abstract the proxy engine so a
different backend can be used on another device without changing the
user-facing policy model.

### Subscription security

-   Never log full subscription URLs or credentials.
-   Encrypt or tightly restrict stored secrets.
-   Validate URL schemes and block local/private address fetches unless
    explicitly needed.
-   Protect against SSRF and malicious subscription content.
-   Set download size and timeout limits.
-   Parse into a temporary candidate profile.
-   Validate all nodes before activation.
-   Preserve the last known-good subscription if update fails.
-   Never auto-apply a malformed or empty subscription.
-   Provide a preview of added/removed/changed nodes.
-   Avoid exposing API keys in browser logs or URLs.
-   Allow user-controlled update intervals and disable updates by
    default until configured.

## 8.5 Firewall and security

  -----------------------------------------------------------------------
  Feature                 Priority                Notes
  ----------------------- ----------------------- -----------------------
  Firewall zones          MUST                    LAN, WAN, guest, IoT,
                                                  VPN.

  Stateful firewall       MUST                    IPv4 and IPv6.

  Port forwarding         SHOULD                  Per-zone validation.

  NAT masquerading        MUST                    Per WAN.

  UPnP                    COULD                   Off by default.

  Basic flood/scan        SHOULD                  Conservative rules.
  protection                                      

  Remote admin            SHOULD                  Off by default on WAN.

  SSH keys                MUST                    Prefer keys; no default
                                                  password.

  User roles              SHOULD                  Admin/read-only.

  Secure secret storage   MUST                    Protect credentials.

  Signed firmware update  MUST                    Verify signature before
                                                  writing.

  Rollback                MUST                    A/B only where proven.

  Backup/restore          MUST                    Encrypted option for
                                                  secrets.

  Audit log               SHOULD                  Who changed what and
                                                  when.

  Config validation       MUST                    Prevent lockouts.

  Safe apply/rollback     MUST                    Revert network config
  timer                                           if confirmation is not
                                                  received.
  -----------------------------------------------------------------------

## 8.6 DNS

-   dnsmasq/odhcpd baseline.
-   Local hostnames and static leases.
-   Per-device DNS policy where feasible.
-   DNS cache.
-   DNS forwarding by WAN or VPN policy.
-   DoH/DoT upstream options.
-   Split-horizon/local DNS.
-   DNS leak prevention.
-   Domain-to-IP set updates for routing.
-   Optional AdGuard Home only if RAM/CPU/storage allow.
-   Ad blocking should be optional and lightweight.

AdGuard Home reference: https://github.com/AdguardTeam/AdGuardHome

Do not run two DNS services on the same listener/port without a
deliberate architecture. dnsmasq is usually required for DHCP
integration; AdGuard Home may sit upstream or take the client-facing
listener with dnsmasq adjusted.

Domain-based routing has limitations:

-   Domains can resolve to many CDN IPs.
-   Multiple domains may share one IP.
-   DNS-over-HTTPS/DoT from clients can bypass local DNS policy.
-   QUIC uses UDP and may complicate app classification.
-   DNS TTL and cache behaviour affect rule updates.
-   Some applications use hard-coded IPs or encrypted DNS.

Explain these limitations in the UI rather than promising perfect
application detection.

## 8.7 Wi-Fi

-   2.4 GHz and 5 GHz.
-   Multiple SSIDs.
-   Guest SSID.
-   Client isolation.
-   WPA2/WPA3 where driver supports.
-   SSID schedule.
-   Radio schedule.
-   Channel, width and transmit power controls where supported.
-   Connected client list.
-   Per-SSID VLAN/zone mapping where supported.
-   Per-SSID WAN/VPN policy.
-   Optional band steering only if driver supports it.
-   Optional mesh only if actual hardware/driver interoperability is
    proven.
-   Airtime fairness only if driver exposes it and tests show benefit.

Do not expose unsupported options just because other routers have them.

## 8.8 QoS / SQM / limits

Desired features:

-   Per-device speed caps.
-   Per-device priority.
-   Gaming/voice priority.
-   Upload/download shaping.
-   SQM for bufferbloat reduction.
-   CAKE/fq_codel where kernel modules are available.
-   DSCP marking.
-   WAN-specific shaping rates.
-   Per-network quotas.

Important constraints:

-   SQM generally runs on the CPU.
-   Hardware flow offload can bypass SQM.
-   Hardware NAT may bypass policy/firewall counters.
-   CAKE/fq_codel availability depends on the exact kernel and modules.
-   A 4.19 vendor kernel may require custom-built modules or may lack
    the necessary support.
-   Do not promise full gigabit SQM without measurement.

OpenWrt SQM documentation:
https://openwrt.org/docs/guide-user/network/traffic-shaping/sqm

## 8.9 Monitoring and logs

Required dashboard information:

-   WAN status and selected route.
-   Current download/upload rate per WAN.
-   Total RX/TX per WAN.
-   Uptime and last outage.
-   Failover events.
-   Cellular operator, RAT, band, cell, signal values.
-   CPU load and per-core use.
-   RAM and memory pressure.
-   Flash/storage use.
-   Temperature sensors if available.
-   Wi-Fi clients and radio state.
-   VPN/proxy node and tunnel state.
-   Per-device usage.
-   DNS query/error statistics where feasible.
-   Recent system and firewall events.

Potential lightweight tools:

-   `vnstat` for interface traffic history.
-   `nlbwmon` for per-device accounting.
-   `collectd` or other telemetry only if resource budget allows.
-   `logread`/syslog with bounded storage.
-   Custom lightweight status collectors.

Avoid a heavy metrics stack by default. A router is a packet-forwarding
appliance, not a general-purpose server.

------------------------------------------------------------------------

# 9. Multi-WAN policy model

## 9.1 WAN object model

Each WAN should have a normalized object:

``` yaml
wan:
  id: fiber
  enabled: true
  type: ethernet
  interface: wan_fiber
  role: primary
  priority: 10
  weight: 70
  health:
    enabled: true
    interval_seconds: 5
    timeout_ms: 1500
    failure_threshold: 3
    recovery_threshold: 3
    hold_down_seconds: 30
    probes:
      - type: icmp
        target: 1.1.1.1
      - type: tcp
        target: 8.8.8.8
        port: 443
  ipv4:
    mode: dhcp
  ipv6:
    mode: auto
```

This is a conceptual schema, not a ready-to-apply router configuration.
Adapt it to UCI/netifd and the actual hardware.

## 9.2 Policy object model

``` yaml
policy:
  id: gaming-console
  enabled: true
  match:
    source_devices:
      - gaming-console
    protocols:
      - tcp
      - udp
  action:
    type: wan
    preferred: adsl
    fallback:
      - fiber
      - cellular
    sticky: true
  failure:
    mode: failover
    preserve_existing_sessions: best_effort
```

## 9.3 Example profiles

### Profile A --- gaming on ADSL, downloads on fiber, 5G backup

``` yaml
profile:
  name: balanced-home

  defaults:
    mode: failover
    order:
      - fiber
      - adsl
      - cellular

  policies:
    - name: gaming
      match:
        device_group: gaming
      action:
        wan: adsl
        fallback: [fiber, cellular]
        sticky: true

    - name: large-downloads
      match:
        device_group: download-pcs
      action:
        wan: fiber
        fallback: [adsl, cellular]
        sticky: true

    - name: emergency-cellular
      match:
        any: true
      action:
        wan: cellular
      condition:
        only_if:
          - fiber.down
          - adsl.down
```

### Profile B --- weighted load balancing

``` yaml
load_balance:
  enabled: true
  algorithm: per_flow
  members:
    - wan: fiber
      weight: 70
    - wan: adsl
      weight: 25
    - wan: cellular
      weight: 5
  sticky_sessions: true
  failover: true
```

The weights are illustrative only. Do not use a fixed 70/25/5 ratio
without knowing the actual link capacities, data caps, latency and cost.

### Profile C --- VPN only for selected device group

``` yaml
policies:
  - name: work-devices-vpn
    match:
      device_group: work-devices
    action:
      proxy_group: selected-xray-group
      vpn_endpoint_wan: fiber
      kill_switch: true
      dns_policy: vpn-dns

  - name: all-other-devices
    match:
      any: true
    action:
      wan_policy: default-home-wan
      proxy: direct
```

## 9.4 Routing implementation strategy

-   Use netifd for interface lifecycle.
-   Evaluate `mwan3` as the first multi-WAN implementation candidate on
    legacy iptables targets.
-   Evaluate `pbr` for policy routing only after its exact
    version/backend compatibility is proven.
-   Keep one authoritative HomeNet policy model.
-   Do not let multiple managers independently own marks, ip rules,
    ipsets or firewall chains.
-   If `mwan3` and `pbr` are combined, define mark masks, chain ordering
    and table ownership explicitly and test conflict cases.
-   Maintain separate IPv4 and IPv6 policy behaviour.
-   Handle DNS-derived domain sets as a best-effort classifier, not an
    infallible application identity.
-   Test inbound and return-path routing to prevent asymmetric routing.
-   Ensure tunnel endpoint traffic bypasses its own tunnel.

References:

-   mwan3 package: https://openwrt.org/packages/pkgdata/mwan3
-   mwan3 source:
    https://github.com/openwrt/packages/tree/master/net/mwan3
-   mwan3 sticky-session documentation:
    https://openwrt.org/docs/guide-user/network/wan/multiwan/mwan3-nft
-   PBR package: https://openwrt.org/packages/pkgdata/pbr
-   PBR source: https://github.com/mossdef-org/pbr

------------------------------------------------------------------------

# 10. VPN performance and compatibility

## 10.1 X28 published measurements

The X28 engineering article and PassWall2 notes report measurements on a
particular X28 test unit.

Examples reported:

-   WireGuard around 715 Mbit/s in a router-originated test, with CPU
    headroom.
-   PassWall2/Xray LAN-client test around 206 Mbit/s down and 40 Mbit/s
    up in the described setup.
-   Xray tunnel CPU consumption was material but not saturating all
    cores in the described test.
-   The notes describe a custom TPROXY/socket-module compatibility path
    for the vendor kernel.
-   A reported SoC temperature around 42.8 °C during one PassWall2 test.

Sources:

-   https://alinaderiparizi.com/blog/embedded/network/openwrt/2026/11/03/zlt-x28-openwrt.html
-   https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/PASSWALL2.md

Treat these as project-reported measurements, not guaranteed HomeNet OS
performance. Reproduce the tests on the exact hardware, firmware, core
version, link and traffic profile.

## 10.2 VPN test matrix

For each device, test:

  ---------------------------------------------------------------------------------
  Test                        Direct      WireGuard        OpenVPN   Xray/PassWall2
  ------------------- -------------- -------------- -------------- ----------------
  Router-originated         Required       Required       Required         Required
  download                                                         

  Router-originated         Required       Required       Required         Required
  upload                                                           

  LAN client download       Required       Required       Required         Required

  LAN client upload         Required       Required       Required         Required

  One TCP stream            Required       Required       Required         Required

  Multiple TCP              Required       Required       Required         Required
  streams                                                          

  UDP traffic               Required       Required       Required         Required

  IPv6                   Required if       Required       Required         Required
                             enabled                               

  CPU per core              Required       Required       Required         Required

  RAM peak                  Required       Required       Required         Required

  Temperature            Required if       Required       Required         Required
                       sensor exists                               

  30-minute soak            Required       Required       Required         Required

  Reconnect after WAN       Required       Required       Required         Required
  failure                                                          
  ---------------------------------------------------------------------------------

Record the test environment. Do not compare tests that use different
remote endpoints, protocols, stream counts or ISP limits.

------------------------------------------------------------------------

# 11. UI / UX specification

## 11.1 Design goals

-   Modern, clean, responsive and visually polished.
-   Fast on low-resource hardware.
-   Persian and English language toggle.
-   Correct RTL and LTR layouts.
-   Simple default mode and advanced mode.
-   Clear status indicators.
-   No fake or stale telemetry.
-   Every setting has a short explanation.
-   Destructive or connectivity-breaking actions require confirmation.
-   Show a preview of the routing effect before applying rules.
-   Support mobile and desktop screens.

## 11.2 Recommended approach

Start with LuCI and a custom HomeNet LuCI application/theme rather than
running a heavyweight frontend runtime on the router.

The X28 project already uses LuCI and documents Argon/Bootstrap options.
Reuse this ecosystem where possible.

UI components should call a local API/ubus/rpcd service. They should not
execute arbitrary shell commands directly from browser input.

Suggested top-level navigation:

1.  Dashboard
2.  Internet / WAN
3.  Cellular / 5G
4.  Multi-WAN & Routing
5.  VPN / Xray
6.  Wi-Fi
7.  LAN & Devices
8.  Guest / IoT Networks
9.  Firewall & Security
10. DNS & Filtering
11. QoS & Speed Limits
12. SMS
13. Traffic & Usage
14. Logs & Diagnostics
15. System / Updates / Backup
16. Settings / Language

## 11.3 Dashboard layout

The dashboard should show:

-   Internet status.
-   Active WAN and backup WANs.
-   Live traffic graph per WAN.
-   5G signal and operator card.
-   Connected device count.
-   Wi-Fi status.
-   VPN/proxy status.
-   CPU/RAM/temperature.
-   Last failover event.
-   Quick actions for safe common operations.

Do not poll every service every second. Use event-driven updates where
available and modest polling intervals.

## 11.4 Rule editor

The rule editor should support:

-   Rule name and description.
-   Enable/disable.
-   Match criteria.
-   Source device/group.
-   Source IP/MAC/subnet.
-   Destination domain/IP/subnet.
-   Protocol and ports.
-   Time schedule.
-   DSCP, if supported.
-   Action: WAN, WAN group, VPN group, direct, block, rate limit.
-   Fallback behaviour.
-   Sticky session.
-   Kill switch.
-   DNS policy.
-   Rule priority.
-   Validation and conflict warnings.
-   Dry-run/policy preview.

The UI must explain why a particular device/flow matched a rule. This is
essential for troubleshooting.

------------------------------------------------------------------------

# 12. Performance, resource and thermal requirements

## 12.1 Known thermal concern

The owner's D5H-EA62 has a historical report of severe heating and
shutdown during sustained heavy downloads after roughly five minutes.

This is a high-priority risk. Do not assume that installing a different
userspace will fix it. The cause could be:

-   Thermal design or airflow.
-   Modem/RF transmit load.
-   CPU load.
-   Hardware NAT/Wi-Fi load.
-   Power supply or voltage instability.
-   A firmware/driver issue.
-   A faulty thermal sensor or thermal policy.
-   Environmental temperature.

The firmware must measure before making changes.

## 12.2 Resource budget principles

-   Keep background daemons minimal.
-   Avoid running multiple proxy cores simultaneously unless explicitly
    configured.
-   Avoid duplicate firewall/routing managers.
-   Avoid large in-memory telemetry databases.
-   Bound log size and retention.
-   Avoid frequent modem scans.
-   Avoid continuous cell/operator scanning.
-   Cache DNS and modem status.
-   Use event-driven updates where possible.
-   Keep subscription parsing out of the hot packet path.
-   Use low-frequency status refreshes.
-   Use `procd` supervision with sensible restart limits.
-   Prevent log storms and crash loops.
-   Avoid unnecessary writes to NAND.
-   Prefer volatile runtime logs plus bounded persistent summaries.

## 12.3 Thermal monitoring and safety

-   Discover sensors using read-only inspection.
-   Do not assume a sensor exists.
-   Record CPU/SoC/modem temperatures separately if exposed.
-   Record throttling and thermal events if exposed.
-   Run sustained traffic tests at multiple ambient temperatures.
-   Test direct WAN, VPN, Wi-Fi and multi-WAN separately.
-   Establish a baseline before changing cooling or driver settings.
-   Do not alter thermal thresholds or disable thermal protection.
-   Do not overclock or undervolt.
-   If thermal protection is triggered, report it and stop the test
    safely.

## 12.4 Hardware acceleration trade-offs

Measure all of the following combinations:

-   Hardware NAT off / on.
-   Software flow offload off / on.
-   SQM off / on.
-   Transparent proxy off / on.
-   Multi-WAN off / on.
-   Per-device accounting off / on.

A feature that bypasses netfilter may break:

-   Per-device accounting.
-   Firewall rules.
-   Policy routing marks.
-   QoS shaping.
-   Transparent proxy redirection.

Do not enable offload by default until its interaction with the complete
policy pipeline is understood.

------------------------------------------------------------------------

# 13. Device compatibility matrix --- current evidence

Status meanings:

-   **Available / documented:** public project documents the feature;
    verify the exact revision.
-   **Proven on test unit:** project reports actual device testing.
-   **Likely with porting:** related platform evidence exists, but this
    exact board is unverified.
-   **Unknown:** requires read-only inventory or hardware testing.
-   **Unsupported / blocked:** current evidence indicates a blocker or
    no viable implementation.

  ------------------------------------------------------------------------------
  Capability           ZLT X28             ZLT X28 Pro         Greenpacket
                                                               D5H-EA62
  -------------------- ------------------- ------------------- -----------------
  T750/MT6890 platform Documented          Documented          Reported by
                                                               product
                                                               specifications;
                                                               confirm exact
                                                               revision

  OpenWrt userspace    Proven/documented   Advertised and      No exact-model
  port                                     partially tested;   port verified
                                           not all features    
                                           verified            

  Vendor kernel        4.19.205 documented Same project        Unknown
  retained                                 family; verify      
                                           exact build         

  Cellular 5G data     Proven on project   Advertised; test    Stock modem works
                       test unit           coverage must be    historically;
                                           checked             OpenWrt
                                                               integration
                                                               unknown

  APN                  Documented          Documented in       Stock UI
                                           project target      reported; backend
                                                               API unknown

  Operator             Documented          Verify feature      Stock UI/backend
  scan/selection                           coverage            unknown

  LTE/NR band lock     Documented          Verify exact        Stock UI
                                           hardware/firmware   reported; backend
                                                               unknown

  Cell lock            Documented          Verify exact        Stock UI
                                           hardware/firmware   reported; backend
                                                               unknown

  Signal dashboard     Documented          Verify all metrics  Stock status
                                                               available; exact
                                                               API unknown

  SMS                  Project package     Verify exact unit   Stock SMS
                       documented                              reported;
                                                               integration
                                                               unknown

  Wi-Fi                Proven on X28 test  Separate            Wi-Fi 6 reported;
                       unit                dual-MT7915         chipset/driver
                                           topology; verify    unknown

  LAN/DHCP/DNS/NAT     Documented          Verify              Stock features;
                                                               OpenWrt port
                                                               unknown

  Ethernet WAN         Requires            Requires            Port role needs
  reassignment         board/switch        board/switch        exact
                       validation          validation          verification

  Multi-WAN            Implementable in    Same caveat         Same caveat plus
                       userspace if                            unknown board
                       interfaces exist;                       support
                       not yet a HomeNet                       
                       feature                                 

  mwan3                Likely with         Likely after exact  Unknown until
                       matching iptables   validation          kernel/backend
                       modules/feed                            inventory

  PBR                  Version/backend     Version/backend     Unknown
                       dependent           dependent           

  WireGuard            X28 project         Verify              Unknown
                       documents support;                      
                       verify current                          
                       image and module                        
                       build                                   

  OpenVPN              Project documents   Verify              Unknown
                       support                                 

  PassWall2/Xray       X28-specific work   Verify              Unknown
                       documented; test                        
                       details available                       

  Nikki/Mihomo         Current project     Same                Unknown
                       requirements                            
                       conflict with 4.19                      
                       baseline; not a                         
                       direct fit                              

  firewall4/nftables   Do not assume;      Do not assume       Unknown
                       verify actual                           
                       kernel support                          

  firewall3/iptables   Documented in       Verify              Unknown
                       project ecosystem                       

  SQM/CAKE             Kernel module and   Same                Unknown
                       offload                                 
                       compatibility must                      
                       be proven                               

  Guest Wi-Fi          Likely via          Verify dual-radio   Unknown
                       supported           topology            
                       multi-SSID driver;                      
                       test isolation/VLAN                     

  Temperature          Project reports SoC Verify              Owner has
  monitoring           temperature on test                     overheating
                       unit                                    concern; sensor
                                                               availability
                                                               unknown

  Signed A/B updates   Project documents   Project documents;  Unknown
                                           verify              

  Verified recovery    X28-specific        Verify exact        Unknown
                       tools/process       revision            
                       documented                              

  Single shared flash  Not recommended     Not recommended     Not recommended
  image                                                        
  ------------------------------------------------------------------------------

**Current architecture recommendation:** shared core, three target
profiles, separate images. X28 is the initial working reference; D5H
requires a separate feasibility/porting phase.

------------------------------------------------------------------------

# 14. Backup, recovery and update design

## 14.1 Recovery is a release blocker

No target is ready for firmware installation until:

-   Full stock backup exists.
-   Backup hashes are recorded.
-   Backup is stored in at least two safe locations.
-   Restore has been tested on the exact device or a documented recovery
    path has been independently validated.
-   The recovery procedure does not rely solely on the firmware being
    bootable.
-   The user understands which partitions are touched and which remain
    untouched.
-   The update process has a verified rollback strategy.

## 14.2 A/B strategy

Where the hardware actually supports A/B:

1.  Detect the currently booted slot.
2.  Refuse to proceed if the slot cannot be identified confidently.
3.  Verify image signature and target compatibility.
4.  Verify image size and partition geometry.
5.  Write only the inactive slot.
6.  Read back/verify the written image.
7.  Change boot metadata only after the new image is verified.
8.  Keep boot-attempt counters and rollback logic safe.
9.  Mark the new slot healthy only after meaningful system checks.
10. Preserve the stock fallback until the owner explicitly chooses
    otherwise.

Do not assume D5H has A/B slots.

## 14.3 Signed update requirements

-   Signed manifest.
-   Firmware hash.
-   Target ID and hardware revision.
-   Minimum compatible bootloader/kernel metadata.
-   Package ABI metadata.
-   Release notes.
-   Rollback compatibility.
-   Anti-downgrade policy only where it will not block recovery.
-   Local verification before any flash operation.
-   Explicit user confirmation.

------------------------------------------------------------------------

# 15. Read-only hardware inventory plan

Codex must first determine what information is available from the source
repository and previously collected backups. Only after explicit
authorization may it collect live device information.

## 15.1 Information required from every exact unit

### Identity and software

-   Manufacturer/model string.
-   PCB/hardware revision.
-   Firmware version/build date.
-   Kernel version.
-   OpenWrt/vendor distribution release.
-   Architecture and CPU.
-   Bootloader version if safely observable.
-   Active slot if safely observable.
-   Device tree compatible strings.
-   Installed package list.
-   Running services and processes.

### Memory and storage

-   Physical RAM and Linux-visible RAM.
-   Memory carve-outs.
-   `/proc/mtd` and MTD names/sizes.
-   UBI devices/volumes.
-   eMMC/SPI/NAND identification.
-   Partition table metadata.
-   Kernel command line.
-   Filesystem types and mount layout.
-   Free overlay/storage.
-   Kernel module list and module hashes.
-   Kernel config if available.

### Cellular

-   Modem backend/daemon names.
-   Modem firmware version.
-   Control ports/sockets.
-   Cellular network interfaces.
-   Current RAT, operator, APN and band.
-   Signal metrics.
-   Current cell/PCI.
-   Supported band masks.
-   SMS API and message interface.
-   Modem restart/control methods (inventory only; do not invoke
    state-changing methods).

### Wi-Fi

-   Chipset and PCIe enumeration.
-   Driver/module names and hashes.
-   Radio count.
-   Band support.
-   Firmware files.
-   Calibration/config locations.
-   Existing SSID profile format.
-   Vendor Wi-Fi commands.
-   Supported security modes.
-   Client information source.

### Ethernet

-   MAC devices.
-   Switch driver.
-   PHYs and port map.
-   Port speeds.
-   VLAN support.
-   WAN/LAN roles.
-   Hardware NAT/PPE/WED status.
-   Link-state interface.

### Thermal and power

-   Available thermal zones.
-   hwmon devices.
-   CPU frequency and throttling indicators.
-   Modem thermal data if exposed.
-   Voltage/power information if exposed.
-   System logs around thermal shutdown.

### Boot/recovery

-   Boot chain.
-   UART availability and voltage.
-   USB preloader/download mode.
-   Recovery software and exact version.
-   A/B support.
-   Partition write permissions.
-   Verified backup/restore capability.

## 15.2 Read-only commands to consider after authorization

These are examples of inspection commands only. Do not execute
automatically or remotely without the owner's explicit approval.

``` sh
uname -a
cat /etc/openwrt_release 2>/dev/null
cat /proc/cmdline
cat /proc/cpuinfo
cat /proc/meminfo
cat /proc/mtd
cat /proc/partitions
mount
df -h
ip -br link
ip -br addr
ip route
ip -6 route
cat /proc/modules
dmesg
logread
ps w
ubus list
ubus call system board
find /sys/class/thermal -maxdepth 2 -type f 2>/dev/null
find /sys/class/hwmon -maxdepth 3 -type f 2>/dev/null
```

Avoid dumping secrets or unique identifiers into logs. Redact IMEI,
IMSI, ICCID, serial, MAC addresses, Wi-Fi keys, subscription URLs and
tokens before sharing.

## 15.3 Missing historical artifact

The earlier D5H conversation mentioned `cpe_syslog.tar.gz`, but its
content is not present in this handoff. If the owner supplies it or it
exists in the workspace, inspect it without assuming it contains a
complete firmware dump.

------------------------------------------------------------------------

# 16. Security and reliability threat model

Threats to consider:

-   Malformed configuration causing LAN lockout.
-   Bad WAN rule causing all traffic to blackhole.
-   VPN kill switch blocking all internet and management.
-   IPv6 bypassing IPv4-only policy.
-   DNS leak.
-   Subscription URL compromise or malicious node data.
-   SSRF through URL import.
-   Exposed management interface.
-   Weak default credentials.
-   Unsigned or wrong-target firmware.
-   Kernel module ABI mismatch.
-   Failed flash or interrupted power.
-   Boot metadata corruption.
-   Unbounded logs filling flash.
-   Excessive polling causing CPU/thermal load.
-   Conflicting routing/firewall services.
-   Hardware offload bypassing security controls.
-   Stale domain IP sets.
-   Asymmetric routing.
-   SIM/APN/operator lockout.
-   Accidental SIM PIN/PUK lockout.

Required safeguards:

-   Validate config before applying.
-   Use transactional config changes where possible.
-   Provide timed rollback for LAN/WAN/firewall changes.
-   Preserve local management access.
-   Keep an explicit emergency direct path.
-   Use least-privilege service accounts where practical.
-   Restrict local APIs to LAN/localhost and authenticate sensitive
    actions.
-   Never expose SMS or modem-control APIs to the WAN by default.
-   Rate-limit API calls and logs.
-   Verify signatures and hashes.
-   Keep a clear recovery procedure.
-   Redact secrets from logs and diagnostics.

------------------------------------------------------------------------

# 17. Test and acceptance plan

## 17.1 General rule

A feature is accepted only when its acceptance test passes on the exact
target hardware profile. A passing mock test is useful but does not
replace hardware validation.

## 17.2 Build and package tests

-   Reproducible build from pinned source revisions.
-   Package dependency resolution.
-   Kernel module ABI validation.
-   Firmware manifest generation.
-   Image hash generation.
-   Image size and partition fit validation.
-   No accidental vendor blob publication.
-   No untracked secrets.
-   Package feed signature validation.

## 17.3 Network tests

-   DHCP WAN.
-   PPPoE WAN.
-   Static WAN.
-   IPv4.
-   IPv6.
-   VLAN.
-   DHCP server.
-   Static leases.
-   Guest isolation.
-   NAT.
-   Port forwarding.
-   WAN link loss.
-   WAN internet loss while link remains up.
-   WAN recovery.
-   Failover and failback.
-   Sticky session behaviour.
-   Multi-WAN load balance.
-   Return-path symmetry.
-   DNS policy.
-   Local subnet bypass.
-   Per-device policy.
-   Per-domain policy.
-   VPN endpoint pinning.

## 17.4 VPN tests

-   Each selected protocol separately.
-   Router-originated traffic.
-   LAN-client traffic.
-   TCP and UDP.
-   IPv4 and IPv6.
-   DNS leak.
-   Kill switch on tunnel loss.
-   Direct path blocked when kill switch is enabled.
-   Local LAN remains reachable.
-   VPN endpoint does not recurse into the tunnel.
-   Subscription import/update failure.
-   Invalid subscription rollback.
-   Node unavailable fallback.
-   Reboot persistence.

## 17.5 Performance tests

Record:

-   One-stream and multi-stream throughput.
-   Latency idle and loaded.
-   Packet loss.
-   CPU per core.
-   Softirq.
-   RAM peak and long-run memory.
-   Temperature.
-   Interface errors/drops.
-   Power/thermal behaviour if measurable.

Test direct, VPN, Xray, SQM, Multi-WAN and Wi-Fi separately and in
combinations.

## 17.6 Reliability tests

-   24-hour idle.
-   24-hour traffic soak.
-   72-hour soak before stable release.
-   Reboot.
-   Power loss simulation only in a controlled test environment.
-   WAN unplug/replug.
-   Modem registration loss/recovery.
-   Wi-Fi radio reload.
-   VPN service restart.
-   Failed configuration rollback.
-   Full storage/log pressure.
-   Subscription endpoint unavailable.
-   Time synchronization failure.

## 17.7 UI tests

-   Persian RTL.
-   English LTR.
-   Mobile and desktop.
-   Keyboard navigation.
-   Form validation.
-   Policy conflict messages.
-   Live status refresh.
-   No stale data shown as live.
-   Safe apply and rollback.
-   No secret leakage in browser console/network logs.

------------------------------------------------------------------------

# 18. Roadmap

## Phase 0 --- Research and source audit

**Goal:** establish exact evidence and avoid duplicating existing work.

Tasks:

-   Pin and audit the current X28 OpenWrt repository.
-   Audit the D-Link MT6890 port.
-   Audit the early X28 port and recovery tooling.
-   Read Sisoog articles.
-   Inspect licenses and clean-room constraints.
-   Record feature status and known bugs.
-   Produce exact source/commit ledger.

Acceptance:

-   All important sources listed.
-   No unsupported claim presented as fact.
-   X28/X28 Pro/D5H differences documented.
-   Reuse strategy approved.

## Phase 1 --- Hardware inventory and recovery feasibility

**Goal:** obtain read-only facts for all exact devices.

Tasks:

-   Collect stock firmware version and board revision.
-   Collect kernel, memory, flash and device-tree information.
-   Identify modem and Wi-Fi backends.
-   Identify Ethernet port mapping.
-   Identify thermal sensors.
-   Identify recovery path and backup status.
-   Do not write to devices.

Acceptance:

-   Hardware matrix complete.
-   D5H feasibility report complete.
-   Recovery plan exists for each target.
-   No destructive action performed.

## Phase 2 --- X28 baseline and build reproducibility

**Goal:** establish a reproducible local X28 build based on the existing
project.

Tasks:

-   Clone and pin upstream/reference source.
-   Reproduce documented build in an isolated environment.
-   Verify build outputs and hashes.
-   Run host tests.
-   Audit kernel modules and feeds.
-   Document target-specific proprietary components.

Acceptance:

-   Reproducible local build.
-   Test results recorded.
-   No firmware flashed.

## Phase 3 --- HomeNet common core

**Goal:** implement the common schema and service contracts.

Tasks:

-   Unified config schema.
-   Config validation.
-   Device registry.
-   WAN abstraction.
-   Policy model.
-   API/ubus contract.
-   Logging and event model.
-   Migration strategy.

Acceptance:

-   Unit tests for policy evaluation.
-   Invalid config rejected.
-   Schema independent of target-specific binaries.

## Phase 4 --- Multi-WAN engine

**Goal:** implement local multi-WAN control.

Tasks:

-   Ethernet WAN abstraction.
-   Cellular WAN abstraction.
-   WAN health state machine.
-   Failover/failback.
-   Sticky sessions.
-   Weighted per-flow balancing.
-   Per-device rules.
-   Policy preview.
-   IPv4/IPv6 behaviour.

Acceptance:

-   Simulated WAN loss/recovery tests.
-   Per-device policies work.
-   No claim of true bonding.
-   No routing/firewall manager conflict.

## Phase 5 --- VPN / Xray integration

**Goal:** deliver secure proxy subscription and routing.

Tasks:

-   Select one initial proxy manager/backend.
-   Integrate Xray and required kernel support.
-   Subscription parser and validator.
-   Node groups.
-   Per-device and per-domain rules.
-   Kill switch.
-   DNS leak prevention.
-   IPv6 leak tests.
-   WAN pinning for tunnel endpoints.

Acceptance:

-   All test traffic behaves as configured.
-   Kill switch is fail-closed.
-   Invalid subscription cannot replace last known-good config.
-   Resource usage is measured.

## Phase 6 --- UI and user experience

**Goal:** create the bilingual HomeNet UI.

Tasks:

-   Dashboard.
-   WAN management.
-   Cellular page.
-   Multi-WAN rule editor.
-   VPN/Xray page.
-   Device list.
-   Guest network.
-   Firewall/DNS.
-   Traffic/usage.
-   SMS.
-   Logs/diagnostics.
-   Persian/English and RTL/LTR.

Acceptance:

-   Responsive and usable.
-   No unsupported controls.
-   UI state matches actual backend state.
-   Safe apply/rollback works.

## Phase 7 --- D5H feasibility and port

**Goal:** determine whether D5H can run the common core and what
target-specific work is required.

Tasks:

-   Compare its vendor kernel and board data with X28.
-   Identify modem backend.
-   Identify Wi-Fi stack and calibration.
-   Identify flash and recovery.
-   Reuse only common userspace and proven independent modules.
-   Implement D5H HAL only after evidence.

Acceptance:

-   Separate D5H target profile.
-   No X28 image reused.
-   Backup/recovery proven before any installation proposal.
-   Thermal behaviour characterized.

## Phase 8 --- Performance, thermal and security hardening

Tasks:

-   Benchmark direct and tunneled throughput.
-   Measure bufferbloat.
-   Test hardware offload combinations.
-   Tune polling and logging.
-   Test thermal behaviour.
-   Review API authentication and secret storage.
-   Review firewall defaults.
-   Test update signatures and rollback.

Acceptance:

-   Resource budgets published.
-   No unexplained thermal shutdown.
-   No high-severity security issue.
-   Recovery remains available.

## Phase 9 --- Release candidate

Tasks:

-   Release manifests.
-   Signed packages and images.
-   Device compatibility table.
-   User guide.
-   Recovery guide.
-   Known issues.
-   Test reports.
-   Versioned upgrade path.

Acceptance:

-   All MUST features verified for that target.
-   No unresolved brick-risk blocker.
-   Owner approves the exact release and installation plan.

------------------------------------------------------------------------

# 19. Decisions and constraints that must not be silently changed

  -----------------------------------------------------------------------
  ID                      Decision / constraint   Status
  ----------------------- ----------------------- -----------------------
  ADR-0001                Shared codebase,        Accepted
                          separate firmware       
                          images                  

  ADR-0002                No VPS/server-dependent Accepted
                          bonding in current      
                          scope                   

  ADR-0003                Local multi-WAN and     Accepted
                          per-flow routing are    
                          current focus           

  ADR-0004                X28 is the first        Recommended, to be
                          reference target        confirmed after source
                          because a public port   audit
                          exists                  

  ADR-0005                D5H needs separate      Mandatory
                          feasibility work; no    
                          X28 image assumption    

  ADR-0006                No flashing or          Mandatory
                          destructive router      
                          changes in current      
                          phase                   

  ADR-0007                Resource and thermal    Mandatory
                          efficiency are core     
                          requirements            

  ADR-0008                Persian/English UI      Mandatory

  ADR-0009                Xray subscription       Mandatory product goal;
                          import and policy       backend compatibility
                          routing                 must be proven

  ADR-0010                Feature completeness    Mandatory
                          must be evidenced by    
                          tests, not UI controls  
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 20. Open questions and unknowns

Codex should resolve these through source audit and read-only inventory,
not by guessing:

1.  What exact hardware revision is the owner's D5H-EA62?
2.  What exact firmware build runs on it?
3.  Is its Linux kernel 4.19.205 or a different vendor kernel?
4.  Is D5H based on the same Quectel RG500L/CCCI/MIPC stack as X28?
5.  What are its exact Wi-Fi chips and driver interfaces?
6.  What is its flash layout and recovery path?
7.  Does it have A/B slots?
8.  Can one or more LAN ports be repurposed as WAN?
9.  Does the X28 standard unit have all four physical ports configurable
    in the same way as the X28 Pro?
10. Which X28 features are verified on X28 Pro, not merely advertised?
11. Does each target expose thermal sensors?
12. Which kernel modules required by mwan3, PBR, WireGuard, Xray/TPROXY,
    SQM and CAKE exist or can safely be built?
13. Does hardware NAT/PPE bypass policy routing, accounting or QoS?
14. What are the actual maximum sustainable VPN/Xray throughput and
    thermal behaviour on each target?
15. Which firmware/project release is the latest stable and which commit
    is reproducible?
16. What are the exact redistribution requirements for each source and
    vendor component?

------------------------------------------------------------------------

# 21. Research source ledger

The following sources were found or identified during the research
available for this handoff. Links are direct. The source quality varies;
Codex must inspect the current content, pin commits and distinguish
official documentation from community claims.

## 21.1 Device and platform

  -----------------------------------------------------------------------------------------------------------------------------------------
  Source                                                                                    Use                     Evidence quality
  ----------------------------------------------------------------------------------------- ----------------------- -----------------------
  https://www.mediatek.com/products/5g-broadband/mediatek-t750                              Official T750/MT6890    High for SoC
                                                                                            platform capabilities   capability; not
                                                                                                                    board-specific

  https://www.greenpacket.com/smart-devices/5g                                              Greenpacket product     Vendor source; exact
                                                                                            family reference        D5H board data still
                                                                                                                    required

  https://routers.pk/index.php/product/greenpacket-d5h-ea62-4g-5g-sim-router/               D5H-EA62                Retailer/third-party;
                                                                                            feature/port/software   verify physically
                                                                                            claims                  

  https://hedyar.com/product/مودم-5g-td-lte-گرین-پکت-مدل-d5h-ea62/                          D5H-EA62 specifications Retailer/third-party;
                                                                                                                    verify physically

  https://www.shahrsakhtafzar.com/fa/buyer-guide/52259-best-tdlte-4g-5g-modems-with-price   Persian product         Secondary source
                                                                                            overview                
  -----------------------------------------------------------------------------------------------------------------------------------------

## 21.2 X28 OpenWrt and recovery

  -------------------------------------------------------------------------------------------------------------------------------------------
  Source                                                                                      Use                     Evidence quality
  ------------------------------------------------------------------------------------------- ----------------------- -----------------------
  https://github.com/mralinp/zlt-x28-openwrt                                                  Main X28/X28 Pro        Primary project source
                                                                                              OpenWrt source          

  https://mralinp.github.io/zlt-x28-openwrt/                                                  Feature list, hardware  Primary project
                                                                                              notes, install/recovery documentation
                                                                                              docs                    

  https://github.com/gaglians/zlt-x28-openwrt2305                                             Early OpenWrt           Primary historical
                                                                                              23.05/vendor 4.19 port  source

  https://github.com/safuapy/zlt-x28-unbrick                                                  X28 NAND/PMT recovery   Community recovery
                                                                                              toolkit                 source; device-specific

  https://github.com/EngineerMazeed/ZLT-X28                                                   Early LuCI overlay on   Community project;
                                                                                              stock firmware          older approach

  https://alinaderiparizi.com/blog/embedded/network/openwrt/2026/11/03/zlt-x28-openwrt.html   X28 reverse engineering First-person
                                                                                              and performance article engineering report

  https://alinaderiparizi.com/blog/x28-custom-firmware/                                       Published               First-person project
                                                                                              firmware/release        update
                                                                                              evolution               

  https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/PASSWALL2.md                      PassWall2/kernel        Primary project test
                                                                                              compatibility and       notes
                                                                                              performance notes       
  -------------------------------------------------------------------------------------------------------------------------------------------

## 21.3 Related MT6890 port

  -------------------------------------------------------------------------------------------
  Source                                      Use                     Evidence quality
  ------------------------------------------- ----------------------- -----------------------
  https://github.com/Mr-JoE1/openwrt-mt6890   D-Link DWR-2000M A3     Primary project source
                                              MT6890 OpenWrt 24.10    
                                              port                    

  -------------------------------------------------------------------------------------------

## 21.4 GreenPacket jailbreak caution

  -----------------------------------------------------------------------------------------------------
  Source                                                Use                     Evidence quality
  ----------------------------------------------------- ----------------------- -----------------------
  https://github.com/Troll338cz/GreenPacket-Jailbreak   Shell/unlock research   Primary project, but
                                                        for other GreenPacket   not D5H proof
                                                        models                  

  -----------------------------------------------------------------------------------------------------

## 21.5 OpenWrt routing and QoS

  --------------------------------------------------------------------------------------------------------------------
  Source                                                               Use                     Evidence quality
  -------------------------------------------------------------------- ----------------------- -----------------------
  https://openwrt.org/packages/pkgdata/mwan3                           mwan3 package and       OpenWrt package docs
                                                                       dependency summary      

  https://github.com/openwrt/packages/tree/master/net/mwan3            mwan3 source            Primary source

  https://openwrt.org/packages/pkgdata/pbr                             PBR package summary     OpenWrt package docs

  https://github.com/mossdef-org/pbr                                   PBR source              Primary source

  https://openwrt.org/docs/guide-user/network/wan/multiwan/mwan3-nft   Sticky session and      OpenWrt documentation
                                                                       mwan3 routing concepts  

  https://openwrt.org/docs/guide-user/network/traffic-shaping/sqm      SQM/CAKE concepts and   OpenWrt documentation
                                                                       offload limitations     

  https://github.com/openwrt/openwrt/releases                          Release and             Primary upstream source
                                                                       kernel-version          
                                                                       information             

  https://openwrt.org/about/history                                    OpenWrt release history Upstream documentation
  --------------------------------------------------------------------------------------------------------------------

## 21.6 VPN / DNS / UI references

  --------------------------------------------------------------------------------------------------------------------------
  Source                                                                     Use                     Evidence quality
  -------------------------------------------------------------------------- ----------------------- -----------------------
  https://github.com/Openwrt-Passwall/openwrt-passwall2                      PassWall2               Primary project

  https://github.com/nikkinikki-org/OpenWrt-nikki                            Nikki/Mihomo            Primary project

  https://github.com/immortalwrt/homeproxy                                   HomeProxy/sing-box UI   Primary project

  https://github.com/XTLS/Xray-core                                          Xray core               Primary project

  https://github.com/SagerNet/sing-box                                       sing-box                Primary project

  https://github.com/AdguardTeam/AdGuardHome                                 AdGuard Home            Primary project

  https://github.com/immortalwrt/immortalwrt                                 ImmortalWrt             Primary project

  https://docs.gl-inet.com/router/en/4/interface_guide/multi-wan/            Multi-WAN UX patterns   Vendor documentation

  https://docs.gl-inet.com/en/3/app/vpn_policies/                            VPN policy UX patterns  Vendor documentation

  https://docs.gl-inet.com/router/en/4/interface_guide/vpn_dashboard_v4.8/   VPN groups and policy   Vendor documentation
                                                                             UI                      
  --------------------------------------------------------------------------------------------------------------------------

## 21.7 Commercial/local examples

  ---------------------------------------------------------------------------------------------
  Source                                        Use                     Evidence quality
  --------------------------------------------- ----------------------- -----------------------
  https://www.youtube.com/watch?v=vh2h6rG18D4   ActiveNet D5H-EA62      Marketing/demo; not
                                                superadmin/firmware     source-code proof
                                                demonstration           

  WRTPro                                        Potential commercial    No auditable public
                                                UI/feature reference    implementation source
                                                                        was established in this
                                                                        research
  ---------------------------------------------------------------------------------------------

------------------------------------------------------------------------

# 22. Immediate Codex work queue

Do these in order. Do not skip ahead to flashing.

## Task 1 --- inspect workspace

-   List files and existing Git repositories.
-   Find any previous firmware dumps, device logs, backup files or
    notes.
-   Do not upload secrets or firmware blobs to public services.
-   Report what exists and what is missing.

## Task 2 --- audit the X28 reference project

-   Clone the main repository.
-   Record commit SHA, release tags and current branch.
-   Read the full docs and test layout.
-   Inspect the package list and kernel modules.
-   Inspect the modem protocol implementation.
-   Inspect the Wi-Fi handler.
-   Inspect the firewall backend.
-   Inspect PassWall2 integration.
-   Inspect update and recovery scripts.
-   Inspect open issues and known limitations.
-   Review license and clean-room rules.
-   Run safe host-side tests if build prerequisites are available.
-   Do not connect to or flash a router.

## Task 3 --- audit the D-Link MT6890 reference project

-   Read its target and package structure.
-   Compare kernel compatibility strategy with X28.
-   Compare modem protocol lifecycle.
-   Compare Wi-Fi handler.
-   Compare flash/update safety.
-   Identify reusable concepts versus device-specific code.
-   Do not copy its board data or image recipe to another target.

## Task 4 --- create hardware evidence matrix

Produce a table with evidence links and confidence labels for:

-   X28.
-   X28 Pro.
-   D5H-EA62.

Any missing fact must remain `UNKNOWN`.

## Task 5 --- decide the initial software base

Prepare an ADR comparing:

-   X28 project's existing OpenWrt 23.05.5 userspace.
-   D-Link MT6890 project's 24.10 userspace.
-   Upstream OpenWrt newer releases.
-   ImmortalWrt.

The decision must account for the actual vendor kernel and package ABI.
Do not choose the newest release solely because it is newer.

## Task 6 --- write common policy schema and tests

Implement only target-independent policy logic first:

-   Rule parser.
-   Rule validation.
-   Precedence.
-   Device groups.
-   WAN groups.
-   VPN groups.
-   Fallback.
-   Sticky-session intent.
-   IPv4/IPv6 representation.
-   Conflict reporting.
-   Dry-run decision explanation.

Use simulated interfaces. No live router changes.

## Task 7 --- define target adapters

Create interface contracts and stub implementations for:

-   `zlt-x28`
-   `zlt-x28-pro`
-   `greenpacket-d5h-ea62`

A stub must report `unsupported` or `unknown`, not fake hardware
support.

## Task 8 --- report back

The first report must contain:

1.  What is confirmed.
2.  What is uncertain.
3.  What can be reused.
4.  What cannot safely be reused.
5.  What the local build environment supports.
6.  Which MUST features are blocked by hardware/kernel gaps.
7.  The next safe implementation task.
8.  Any information required from the owner, asked as one concise list.

------------------------------------------------------------------------

# 23. Final product definition

HomeNet OS should ultimately provide:

-   A shared core and UI.
-   Separate, hardware-specific firmware images.
-   Full cellular controls where the modem backend supports them.
-   Ethernet WAN input and multiple active WANs where physical ports
    permit.
-   Policy routing and per-flow balancing.
-   Fast, measured failover and controlled failback.
-   Xray subscription/node management.
-   Per-device and per-domain routing.
-   VPN kill switch and leak prevention.
-   Guest/IoT segmentation.
-   Static DHCP and device inventory.
-   Firewall, DNS, IPv4/IPv6 and QoS.
-   SMS management where supported.
-   Per-device/WAN traffic accounting.
-   Logs and diagnostics.
-   Persian/English UI.
-   Signed updates and tested recovery.
-   Low CPU/RAM/storage overhead and careful thermal behaviour.

The most important engineering principle is:

> **Build one product, not one universal binary. Share the policy model,
> services, UI and tests; isolate every board-specific kernel, modem,
> Wi-Fi, Ethernet, boot and recovery detail behind a target adapter.**

The first milestone is not a flashy interface or a giant feature list.
It is a reproducible, well-understood X28 baseline, an evidence-based
D5H feasibility report, and a safe architecture that can support both
without risking either device.

# 24. Research update and source audit — authoritative delta (2026-12-06)

This section is the current research snapshot and supersedes older release-status statements elsewhere in this document when they conflict. It does not claim that the physical owner devices were inspected.

## 24.1 Current project and release observations

### ZLT X28 OpenWrt — primary reference

- Public project page: **Stable v1.1.1**, described as OpenWrt 23.05.5 userspace on vendor Linux 4.19.205.
- Main repository: `mralinp/zlt-x28-openwrt`; public page reports GPL-3.0-or-later.
- Public feature claims include cellular WAN, APN/operator selection, LTE/5G band and cell lock, signal metrics, SMS through `x28-telephony`, local HTTP API, LuCI/HTTPS, Passwall2, WireGuard/OpenVPN, signed package feed and signed A/B upgrades.
- The site says X28 and X28 PRO are supported, but most tests were performed on X28. The older `docs/STATUS.md` snapshot dated 2026-11-10 calls v0.78.0 a pre-release; later test notes and the current site show subsequent development. Codex must use Git history and release assets to establish the exact chronology.
- `docs/TESTING.md` contains hardware-test evidence, including signed-image checks and upgrade/restore testing on a particular test unit. This is project evidence, not independent third-party replication.
- `docs/PASSWALL2.md` records that transparent proxying on the vendor kernel required custom kernel modules and compatibility handling. It also documents a limited kill-switch scope and memory pressure under a torrent-like high-session workload. These are important design warnings, not generic guarantees for every unit.
- The flasher repository was described as private in an older project status note. The public website references the flasher, but Codex must verify whether the exact version and source are accessible before depending on it.

**Assessment:** This is the best source tree to study first for X28. Do not fork it blindly, assume every feature is complete, or treat a signed A/B update as proof of a safe independent recovery path. Audit its current release, `TESTING.md`, `STATUS.md`, `CHANGELOG.md`, `CLEAN-ROOM.md`, package recipes, feed metadata, update logic and issues.

### D-Link DWR-2000M A3 — second MT6890 reference

The `Mr-JoE1/openwrt-mt6890` project reports v3.2.3 dated 2026-12-01, OpenWrt 24.10.8 userspace with the D-Link's vendor 4.19.205 kernel, and a rootfs-only UBI image design. Its documentation reports:

- MT6890/T750, four Cortex-A55 cores, 1 GiB DRAM with carve-outs, NAND/PMT and a 49-partition layout on that exact D-Link unit.
- Integrated modem path using CCCI/CCMNI and vendor MIPC/Quectel-derived services.
- MT7915 DBDC Wi-Fi using proprietary `mt_wifi.ko`, with WED/WO offload.
- `NF_TABLES` absent in the reported vendor kernel; therefore fw3/iptables-legacy rather than fw4/nftables.
- No kernel namespaces/seccomp support in the documented image, limiting `ujail`/sandbox assumptions.
- Kernel `CONFIG_MODVERSIONS` and vendor-only symbols make arbitrary stock-kernel module loading unsafe or incompatible.
- A/B rootfs-only updates and extensive mocked tests; v3.2.3 reports 1,426 mocked cases plus 102 device checks (99 pass, 0 fail, 3 skip) on that D-Link device.

This project is particularly useful for understanding how to keep a vendor kernel and integrate modem/Wi-Fi backends. It is **not** proof that X28 or D5H uses the same partition layout, modem services, Wi-Fi driver, A/B boot metadata, RAM reservations or Ethernet mapping. Do not transplant its D-Link `device tree`, boot-control code or image layout.

### X28 recovery/unbrick repository

The `safuapy/zlt-x28-unbrick` repository describes X28-specific NAND/PMT recovery, custom Download Agent use, and patched `mtkclient` behaviour. It includes stock images and proprietary/vendor-origin components. Its README also describes authentication-bypass/command-injection and unlocking procedures. **HomeNet OS must not use those bypass/exploit instructions.** For this project, the repository is a source of cautionary evidence about X28 recovery complexity and exact image geometry only. It is not a generic recovery recipe and is not applicable to D5H.

### GreenPacket-Jailbreak

The current repository description says tested devices include H5-200Q1, O5A and a “Yes 5G” gateway. It speculates that other GreenPacket devices such as D5H may share a codebase, but D5H is not listed as tested. Therefore:

- Label D5H compatibility **plausible-unverified**, not supported.
- Do not use its firmware, credentials, scripts, command injection, unlock logic or partition assumptions on D5H.
- The fact that the owner already has Superadmin web access does not justify bypassing any further security boundary.

### MediaTek T750 official facts

MediaTek's product page describes the T750 as a 7 nm platform with an integrated MT6890 5G SoC, quad-core Cortex-A55 up to 2 GHz, hardware router acceleration, two 2.5 Gbps SGMII interfaces, four PCIe Gen3 controllers, USB 3, and connectivity options including MT7915-series Wi-Fi. The page also lists possible storage types including SPI, eMMC 5.1 and ONFI NAND. These are platform capabilities/options, **not** a device-specific bill of materials.

### OpenWrt current upstream

At the research snapshot, OpenWrt 25.12.6 is the current stable release. Its October 18, 2026 service announcement reports Linux 6.12.112. OpenWrt 24.10.8 is listed as the old stable series. This does not imply that either release can use its official kernel modules on a 4.19.205 vendor kernel. For HomeNet, the upstream release is a userspace/source baseline candidate only after compatibility analysis.

## 24.2 Evidence classification rules

Use these labels in every device and feature matrix:

| Label | Meaning | Minimum evidence |
|---|---|---|
| `verified-on-exact-model` | Demonstrated on the exact model and relevant hardware revision | Reproducible test log, exact version, test conditions, preferably independent repeat |
| `project-documented` | Claimed or tested by the project maintainer on a named device | Primary project docs, release notes, test log or code |
| `related-model-only` | Demonstrated on a sibling board or SoC family | Exact related model named; never generalize automatically |
| `plausible-unverified` | Technically plausible but not demonstrated | Similarity or vendor platform capability only |
| `unknown` | Evidence absent or conflicting | Must remain blocked until inventory |
| `unsupported` | Known incompatibility or explicitly absent feature | Source or reproducible test establishes non-support |

Important nuance: a project-maintainer's test report on an exact model is `project-documented` unless the HomeNet team independently reproduces it. Do not upgrade evidence labels because a feature is described as “stable” or because a GitHub repository has stars.

## 24.3 Device evidence matrix

| Fact | ZLT X28 | ZLT X28 PRO | Greenpacket D5H-EA62 |
|---|---|---|---|
| MT6890/T750 | `project-documented` | `project-documented` | `plausible-unverified` from retailer listings; verify locally |
| CPU 4× Cortex-A55 up to 2 GHz | `project-documented` | likely same platform, still board-specific | `plausible-unverified` via T750 listing |
| Vendor kernel 4.19.205 | `project-documented` | `project-documented` for project test units | `unknown` |
| 1 GiB RAM / Linux-visible memory | `project-documented` | `project-documented` with exact-unit variation risk | `unknown` |
| NAND, PMT and ~1 GiB capacity | `project-documented` | do not assume identical partitioning | `unknown` |
| A/B slots | `project-documented`; upgrade tests exist | `project-documented` for project units, verify exact revision | `unknown` |
| MT7915 Wi-Fi | `project-documented` (one MT7915D in project docs) | `project-documented` (two MT7915 chips reported) | `unknown` |
| Quectel RG500L/MIPC backend | `project-documented` | `project-documented` | `unknown` |
| SMS | `project-documented` | `project-documented` but test coverage may differ | `unknown` |
| Band/cell lock | `project-documented` | project-documented with coverage caveat | `unknown` |
| Ethernet map / WAN reassignment | project-documented for community port; exact physical mapping still verify | verify separately | reseller claims only; exact map unknown |
| Raw full backup / restore | project-specific flasher/recovery documentation; HomeNet has not validated | verify exact hardware revision | `unknown` |
| Recovery independent of booted OS | USB download/DA path documented; details and exact recovery proof must be audited | verify separately | `unknown` |
| D5H-style thermal shutdown | not reported as same issue | not reported as same issue | owner-reported risk; cause unknown |

No value in this table is permission to write to flash.

---

# 25. Reverse-engineering and feasibility workflow

## 25.1 Rules of engagement

The goal is to understand a device the owner owns, preserve its original operation and determine whether a custom image is technically feasible. Work must stay within authorized, non-destructive analysis.

Allowed at this stage:

- Public documentation and source-code review.
- Analysis of firmware files already legally obtained or supplied by the owner.
- Hashing, file identification, archive listing and offline extraction.
- Static analysis of binaries and device-tree files.
- Read-only inventory only after the owner separately authorizes a specific session and provides a supported access method.
- Local emulation, unit tests, network namespaces and synthetic test fixtures.

Not allowed without a separate explicit authorization and safety review:

- Credential bypass, command injection, exploit chains or privilege escalation.
- BootROM/preloader exploit attempts, security-auth bypass or secret/key extraction.
- Firmware downgrade intended to bypass protections.
- Factory reset, config mutation, service disablement or network-setting changes on a live router.
- Partition reads or writes over USB/DA/UART.
- Bootloader, modem, RF calibration or NVRAM changes.
- Any firmware installation or flashing.

Do not treat “I own it” or “I have Superadmin” as permission for every low-level operation. The owner must approve the exact operation, target, tool, expected effect and rollback path.

## 25.2 Reverse-engineering stages

### Stage A — public source audit (no device contact)

1. Clone the named public repositories into separate directories.
2. Record repository URL, branch, exact commit SHA, tag, release asset hashes, license and audit date.
3. Read source, issues, pull requests, test reports, changelogs, release manifests and recovery notes.
4. Create a claim ledger: claim, exact model, exact revision, firmware version, source, evidence label, reproducibility and HomeNet decision.
5. Compare X28 code with the D-Link MT6890 project. Reuse concepts, not board-specific data.

### Stage B — firmware-package analysis (offline)

1. Obtain only an official/owner-provided firmware package or authorized export.
2. Preserve the original file read-only; calculate SHA-256 and store a second copy.
3. Identify container format, signatures, compression and embedded filesystem images.
4. Extract to a disposable analysis directory; never overwrite the source package.
5. Enumerate files, init scripts, services, package manifests, kernel modules, device trees, config schemas and web APIs.
6. Record proprietary binaries separately with provenance and hashes. Do not upload secrets or vendor blobs to public repos.
7. If encrypted or signed content cannot be unpacked normally, record that fact. Do not attempt key extraction or protection bypass.

### Stage C — read-only device inventory (only after explicit approval)

The only confirmed access method is Superadmin web UI on both routers. Before any live collection, the owner must approve the exact method. Do not assume SSH, shell, UART or USB download access. Start with information already visible in the UI and vendor-exported diagnostic reports. If a shell becomes legitimately available, run a small, reviewed, read-only command list and redact unique identifiers.

Inventory goals:

- Model, PCB revision, firmware build, kernel version, CPU, RAM and Linux-visible memory.
- `/proc/mtd`, UBI, partition names/sizes and boot slot **only if read-only access is proven**.
- Kernel config, module list, module hashes and `vermagic`.
- Device tree compatible strings and reserved-memory regions.
- Ethernet MACs, switch/PHY map, VLANs, link speed and offload status.
- Wi-Fi PCIe/USB enumeration, driver, radio count and calibration/config paths.
- Modem daemon names, network interfaces, control sockets/ports and signal metric source.
- Thermal zones, hwmon, CPU throttling and logs around unexpected shutdown.
- Boot chain and recovery options, but do not enter recovery mode during inventory.

### Stage D — static analysis

- Compare binaries across firmware versions with hashes and `radiff2`/BinDiff-like tools.
- Inspect ELF architecture, dynamic libraries, symbols, relocations and dependencies.
- Map init scripts to daemons and configuration files.
- Identify netifd/ubus/UCI integration points, if present.
- Inspect device trees for CPU, memory, PCIe, Ethernet, Wi-Fi, LEDs, keys, thermal and reserved memory.
- Inspect kernel config and module metadata for ABI constraints.
- Identify modem control interfaces without sending state-changing commands.

### Stage E — controlled dynamic analysis

Only use a lab device or a specifically approved session. Prefer mocks and offline traces. `strace`, `ltrace`, `gdb`, `perf` and `bpftrace` can perturb timing, consume RAM/CPU or fail because the vendor kernel lacks required features. Do not attach debuggers to live modem/radio/thermal processes on the owner's production router during the current phase.

## 25.3 Safe offline command examples

The following examples operate on **local copies of firmware files**, not on a connected router. Replace paths with actual files; do not run them against a block device or `/dev/mtd*`.

```sh
# Preserve and identify an input package
sha256sum vendor-firmware.bin
file vendor-firmware.bin
stat vendor-firmware.bin

# Identify embedded containers/filesystems
binwalk vendor-firmware.bin
binwalk -E vendor-firmware.bin

# Extract only into a new analysis directory (offline copy)
mkdir -p analysis/extracted
binwalk -e -C analysis/extracted vendor-firmware.bin

# Inspect a SquashFS image, if one is identified
unsquashfs -s rootfs.squashfs
unsquashfs -d analysis/rootfs rootfs.squashfs

# Inspect a UBI image (offline)
ubireader_display_info rootfs.ubi
ubireader_extract_images -o analysis/ubi-images rootfs.ubi
ubireader_extract_files -o analysis/ubi-files rootfs.ubi

# Inspect a DTB extracted from the package
file board.dtb
dtc -I dtb -O dts -o analysis/board.dts board.dtb
fdtget board.dtb / compatible

# Inspect boot image metadata and ELF binaries
dumpimage -l boot.img
readelf -h modem-daemon
readelf -d modem-daemon
strings -a modem-daemon | head -n 100

# Record module metadata without loading it
modinfo vendor-driver.ko
sha256sum vendor-driver.ko
```

**Do not run** `nandwrite`, `flash_erase`, `mtd write`, `dd` to `/dev/mtd*`, `ubiformat`, `fw_setenv`, boot-control tools, `mtk.py w`, or any script with a flash/write option as part of research.

## 25.4 What to look for in firmware and source

| Area | Evidence to locate | Why it matters |
|---|---|---|
| Boot chain | preloader/LK/U-Boot/Android boot image metadata, boot arguments, slot logic | Determines whether a rootfs-only image is even possible |
| Flash | MTD names, PMT/GPT, NAND geometry, UBI volumes, ECC/OOB | Wrong geometry or partition map can brick the unit |
| Kernel | version, config, compiler, symbol CRCs, vermagic, exported symbols | Determines module compatibility and available netfilter/tc features |
| Modem | CCCI/CCMNI/MIPC/QMI/MBIM/AT/RPC daemon and API evidence | Determines whether cellular WAN and telemetry can be integrated |
| Wi-Fi | `mt_wifi`, `mac80211`, cfg80211, firmware and calibration files | Determines if standard LuCI Wi-Fi controls are possible |
| Ethernet | MAC/switch/PHY driver, port map, VLAN, SGMII/2.5G | Determines how many external WANs can exist |
| Hardware acceleration | HNAT/PPE/WED, vendor hooks, fast-path rules | May bypass policy routing, counters or SQM |
| Thermal | thermal zones, hwmon, modem temp APIs, trip points | Required for sustained-load safety |
| Services | procd/systemd scripts, init, ubus, rpcd, UCI, web server | Defines clean ownership boundaries for HomeNet services |
| Calibration | Wi-Fi EEPROM/efuse, RF data, NVRAM, factory partitions | Must be preserved; never copy across units |
| Security | secure boot flags, signatures, update verification, keys | Defines safe update/recovery constraints; do not bypass |

---

# 26. Reverse-engineering and development tool catalogue

Tool selection should be driven by evidence and exact task. Pin versions in the project toolchain file; do not install a dozen overlapping tools without a use case.

| Tool | Primary use | Risk / limitation | HomeNet recommendation |
|---|---|---|---|
| `sha256sum`, `b3sum`, `file`, `xxd`, `hexdump` | Hash, identify and inspect binary data | Low; manual interpretation can still be wrong | Mandatory baseline tools |
| `7z`, `tar`, `gzip`, `xz`, `lz4`, `zstd` | List/extract common containers | Low when operating on copies | Use in isolated extraction directories |
| Binwalk 3 | Firmware signature scan, entropy analysis and extraction | False positives; extractors parse untrusted data | Primary firmware triage tool; pin release |
| `unsquashfs` / squashfs-tools | Inspect/extract SquashFS | Must match compression/features | Primary rootfs tool |
| `ubi_reader` | Inspect/extract UBI/UBIFS images and derive geometry | Offline image parser; does not prove a restore method | Strongly recommended for NAND/UBI analysis |
| `mtd-utils` (`ubinfo`, `ubinize`, etc.) | UBI/MTD image metadata and build tools | Some tools write when pointed at devices | Use offline image modes only in current phase |
| `dtc`, `fdtget`, `fdtdump` | Decompile/query device trees | DTB may be stripped or vendor-patched | Mandatory for board comparison |
| `dumpimage`, `mkimage` | Inspect/build U-Boot/FIT/legacy images | Build commands can create malformed images | Inspect metadata only until target format is proven |
| `fwtool` | OpenWrt firmware metadata/signature handling | Exact version/format matters | Use for offline validation, never flash |
| `readelf`, `objdump`, `nm`, `strings` | ELF, symbols, imports, strings and disassembly | Stripped binaries limit insight | First-line binary triage |
| Ghidra | Static disassembly/decompilation, ARM64 analysis | Analyst interpretation required; untrusted binaries | Main GUI reverse-engineering tool |
| radare2 / `rabin2` / `radiff2` | CLI disassembly, symbol listing and binary diff | Steeper learning curve; read/write features exist | Useful for automated comparisons; open files read-only |
| Firmware-mod-kit | Legacy firmware unpack/repack | Aging, format-specific, can corrupt signatures/headers | Use only as a secondary parser in disposable VM |
| `mipsel-linux-*`, `aarch64-linux-*` toolchains | Inspect/build architecture-specific binaries | Wrong ABI/libc/toolchain creates unusable binaries | Pin exact vendor/OpenWrt toolchain per target |
| `modinfo`, `depmod` | Inspect module metadata/dependencies | Does not prove module can load | Never load a module just to test compatibility |
| `strace`, `ltrace` | Observe syscall/library calls | Runtime overhead; incomplete with static binaries | Lab only; not on production router in current phase |
| `gdb`, `gdbserver` | Controlled runtime debugging | Can crash/stop critical daemons | Lab device only, explicit approval |
| `perf`, `bpftrace` | CPU/trace profiling | Kernel config/tracepoints/BPF support may be absent; overhead | Optional; check support first |
| QEMU user/system emulation | Run some ARM64 user-space binaries; emulate generic systems | Cannot emulate proprietary T750 modem, RF, MT7915 driver or board boot flow | Use for unit tests and selected binary compatibility only |
| Renode | MCU/peripheral simulation | Not a realistic full MT6890/T750 CPE emulator | Low priority; use only for a separately identified MCU |
| Linux network namespaces, `veth`, `iproute2` | Simulate LAN/WAN routing and policy rules | Does not emulate modem firmware/hardware offload | Mandatory for routing engine tests |
| `tc`, `tc netem` | Inject delay, loss, jitter, rate limits | Local simulation, not real carrier behaviour | Mandatory for failover/QoS tests |
| `nft`, `iptables`, `ipset`, `conntrack` | Validate packet marks, firewall and route policy | Backend depends on kernel and firewall version | Test both legacy and nft backends separately |
| `tcpdump`, Wireshark, `mtr`, `iperf3` | Packet capture, path/throughput diagnosis | Captures may contain sensitive metadata | Use in lab; redact PCAPs before sharing |
| `pytest`, `bats`, `shellcheck`, `shfmt` | Unit/integration tests and shell lint | Mocks can diverge from hardware | Mandatory CI baseline |
| OpenWrt Buildroot / SDK / ImageBuilder | Reproducible package and image builds | Vendor kernel requires custom target/feeds and may be unsupported | Preferred build foundation after audit |
| Syft / CycloneDX tooling | SBOM generation | Proprietary firmware blobs may be opaque | Generate SBOM for all redistributable components |
| `usign`, `ucert` | OpenWrt package/image signature workflow | Key management is critical | Keep signing keys offline; test verification paths |

Useful upstreams: [Binwalk](https://github.com/ReFirmLabs/binwalk), [ubi_reader](https://github.com/onekey-sec/ubi_reader), [Ghidra](https://github.com/NationalSecurityAgency/ghidra), [radare2](https://github.com/radareorg/radare2), [mtkclient](https://github.com/bkerler/mtkclient), [OpenWrt](https://github.com/openwrt/openwrt), [Buildroot](https://buildroot.org/).

### Specific warning about mtkclient

`mtkclient` is a low-level MediaTek utility that can interact with BootROM/Preloader and supports read/write/repair/exploitation functions depending on chipset, security state, DA and version. It is **not** a harmless “backup app”. Do not run it against D5H or X28 in the current phase. Do not attempt authentication bypass or exploit paths. Even a nominal read may fail, hang, trigger watchdog behaviour or select the wrong storage layout. A future use requires exact model/revision identification, a verified device-specific DA, a reviewed read-only procedure, independent backup storage and explicit owner approval.

---

# 27. Architecture decision record — shared core, separate targets

## ADR-0001: One product architecture, multiple hardware targets

**Status:** Accepted for design and host-side implementation; device feasibility remains open.  
**Date:** 2026-12-06

### Context

The two primary devices may share MediaTek T750/MT6890 ancestry, but OEM board design, memory carve-outs, NAND layout, modem daemon stack, Wi-Fi radio count, switch/PHY wiring, calibration and recovery can differ. The X28 PRO is already reported to have a different Wi-Fi arrangement from X28. A universal image is unsafe without proof.

### Options

| Option | Description | Advantages | Risks | Decision |
|---|---|---|---|---|
| A. Stock firmware + overlay | Keep vendor network manager and web UI; add packages/UI overlay | Lowest change surface; fast prototype | Split-brain network ownership; limited control; vendor UI remains; harder to build coherent product | Retain only as diagnostic/prototype fallback |
| B. OpenWrt userspace + vendor kernel/drivers | Replace rootfs/userspace and UI; retain kernel, modem firmware and proprietary hardware drivers | Modern UCI/netifd/LuCI; preserves working modem and Wi-Fi; proven by X28 and sibling MT6890 community ports | Old kernel ABI; no nftables/namespaces on some boards; proprietary daemons; custom package compatibility | **Preferred initial architecture** |
| C. Full kernel and hardware-stack replacement | Mainline/new kernel, open drivers and full boot chain control | Maximum long-term independence and upstreamability | Very high risk; modem, RF, Wi-Fi, PPE/HNAT and calibration may be unsupported; recovery burden | Research only; not initial milestone |

### Decision

Choose **B** as the first candidate where exact-device evidence supports it. The product remains “Full Custom Firmware” at the product/image/userspace/API/UI level. Keep kernel replacement as a future optional project only if the hardware support and recovery evidence justify it.

### Consequences

- Shared HomeNet code must not directly call board-specific commands.
- Each target adapter owns modem, Wi-Fi, Ethernet, LEDs, thermal, storage and update operations.
- A target may expose a feature as `unsupported` or `unknown`; it must never simulate success.
- Kernel ABI is part of the target identity. Package feeds must be target-specific and kernel-aware.
- Build outputs are separate images, with distinct compatibility IDs and signatures.
- D5H remains blocked until its own board and recovery feasibility are known.

## 27.1 Target abstraction contract

Proposed interface (conceptual; adapt to implementation language):

```text
TargetCapabilities
  target_id
  board_revision
  firmware_base
  kernel_release
  kernel_abi_fingerprint
  modem_backend
  wifi_backend
  ethernet_backend
  storage_backend
  update_backend
  recovery_capability
  thermal_sensors[]
  wan_ports[]
  radios[]

TargetAdapter
  probe_readonly() -> DeviceFacts
  get_capabilities() -> TargetCapabilities
  modem.read_status() -> Status | Unsupported
  modem.list_bands() -> List | Unsupported
  modem.set_band_lock() -> Result | Unsupported
  modem.read_sms() -> List | Unsupported
  wifi.read_status() -> Status | Unsupported
  ethernet.read_ports() -> List | Unsupported
  thermal.read_status() -> Status | Unsupported
  update.verify_image() -> Result
  update.install() -> BLOCKED until explicit release gate
```

Never expose `update.install()` to the normal UI until the recovery and signing gates pass for that exact target.

## 27.2 Repository structure

```text
homenet-os/
├── AGENTS.md
├── README.md
├── LICENSES.md
├── Makefile
├── docs/
│   ├── research/{source-ledger.md,claims.md,repo-audits/}
│   ├── hardware/{device-matrix.md,d5h-feasibility.md,inventory-plan.md}
│   ├── architecture/{overview.md,interfaces.md,data-model.md}
│   ├── adr/{ADR-0001-shared-core.md,ADR-0002-kernel-strategy.md}
│   ├── requirements/{product.md,features.md,policy-routing.md}
│   ├── security/{threat-model.md,secrets.md,update-chain.md}
│   ├── recovery/{backup-model.md,release-gates.md}
│   ├── testing/{test-plan.md,hardware-matrix.md}
│   └── roadmap/{two-week-plan.md,milestones.md}
├── core/
│   ├── config-schema/
│   ├── policy-engine/
│   ├── wan-manager/
│   ├── vpn-manager/
│   ├── telemetry/
│   ├── secrets/
│   └── api/
├── targets/
│   ├── zlt-x28/
│   ├── zlt-x28-pro/
│   └── greenpacket-d5h-ea62/
├── packages/
│   ├── homenet-core/
│   ├── homenet-mwan/
│   ├── homenet-xray/
│   └── luci-app-homenet/
├── ui/
│   ├── luci/
│   ├── themes/
│   └── translations/{fa,en}/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── network-ns/
│   ├── fixtures/
│   └── hardware/  # test definitions only until hardware access approved
├── tools/{firmware-analysis,build,release}/
└── build/{profiles,feeds,keys-public}/
```

Do not commit stock firmware images, proprietary modem binaries, DA loaders, raw NAND dumps, factory calibration or private signing keys. Use `.gitignore`, a local evidence vault and a manifest of hashes/provenance.

---

# 28. Multi-WAN and routing engineering specification

## 28.1 Product model

WAN objects should be independent of hardware interface names:

```yaml
wan:
  id: fiber
  type: ethernet
  enabled: true
  role: primary
  metric: 10
  health:
    method: [icmp, tcp, dns]
    targets: ["operator-gateway", "1.1.1.1", "9.9.9.9"]
    fail_after: 3
    recover_after: 5
    interval_seconds: 3
    timeout_ms: 1200
  policy:
    weight: 100
    sticky: true
```

The schema is illustrative, not a final UCI contract. It must support `fiber`, `adsl`, and `cellular-5g` without hardcoding physical device names.

## 28.2 Candidate components

| Component | Best role | Strength | Caution |
|---|---|---|---|
| `mwan3` | WAN tracking, failover and per-flow load distribution | Mature OpenWrt multi-WAN component; connection tracking and weighted members | Legacy firewall/kernel dependencies; interface-level manager; inspect exact version and mark handling |
| `pbr` | Policy routing by source/destination, ports, protocols and domains | Convenient policy model and DNS-set integration | Current package metadata may pull fw4/nftables; verify exact branch/feed and fw3 support on 4.19 target |
| HomeNet orchestrator | UI/API, policy validation, intent and health-state coordination | One user-facing model across targets | Do not rewrite Linux routing stack unless a concrete incompatibility requires it |
| `ip rule` / `ip route` / conntrack marks | Low-level implementation substrate | Transparent, testable and flexible | Must allocate mark masks/table IDs and avoid collisions with VPN/firewall packages |

**Recommendation:** begin by testing `mwan3` and `pbr` independently against the actual target firewall. Select one component as owner of each routing/firewall responsibility. Do not allow two managers to rewrite marks, ip rules or firewall chains concurrently. HomeNet should initially orchestrate/configure a proven engine, not fork it.

## 28.3 Per-flow balancing is not bonding

- A flow/connection is assigned to one WAN. Multiple flows may be distributed over multiple WANs.
- A single TCP connection does not become the sum of ADSL + fiber + 5G speeds.
- Different WANs generally have different public source IPs and NAT state.
- When the active WAN fails, existing sessions may reset because their NAT/source address changes. Applications may reconnect; transparent session migration is not guaranteed.
- “Sticky” means keep a flow/client on a chosen WAN while the relevant state exists; it does not preserve sessions across all failovers.
- True single-flow bonding requires a remote aggregation endpoint or a protocol/service that coordinates both ends. This is out of current scope.

## 28.4 Domain-based policy limitations

Domain routing is best-effort IP-set mapping, not perfect application recognition:

- DNS answers can change and be cached.
- CDN IPs can be shared by unrelated domains.
- DoH/DoT, hard-coded IPs, QUIC and encrypted client DNS can bypass router DNS observation.
- IPv4 and IPv6 answers must be handled separately.
- Domain-based policies may classify a shared destination IP incorrectly.

Prefer, in order of reliability: per-device/subnet, explicit destination IP/CIDR, destination port/protocol, DNS-derived domain set, then application inference. Do not promise per-app routing for arbitrary applications without a reliable classification source.

## 28.5 Health checks and failback

Use multiple independent probe types and hysteresis:

- Check link state, gateway reachability, one or more external IPs and DNS/TCP reachability.
- Avoid using only a single public resolver as the health oracle.
- Use configurable failure/recovery thresholds (e.g. 3 consecutive failures to mark down, 5 successes to recover) and a cooldown before failback.
- Do not flap between WANs due to one lost ICMP packet.
- Pin health probes to the WAN being tested; do not let the probe itself follow the default route.
- Log reason, timestamp, WAN, probe result and transition.
- Avoid recursive VPN endpoint routing: a VPN node's outer connection must be pinned to a physical WAN, not routed back into the same tunnel.

## 28.6 Requested routing profiles

| Traffic | Preferred path | Fallback | Notes |
|---|---|---|---|
| Gaming PC/console | ADSL | Fiber, then 5G if explicitly enabled | Select by device IP/MAC; measure loaded latency and jitter, not raw bandwidth |
| Large downloads | Fiber | 5G, then ADSL | Per-flow load balancing may spread parallel downloads; one stream remains on one WAN |
| General browsing | Fiber | ADSL then 5G (configurable) | Keep DNS and IPv6 consistent with selected path |
| Cellular 5G | Backup WAN | None by default | Keep link registered if power/thermal budget permits; route only when policy requires |
| Selected VPN devices | VPN group pinned to fiber or selected WAN | Secondary VPN node / explicit fail-closed | Outer tunnel path and kill switch must be tested separately |
| Local LAN / router management | Local route | Never send through VPN/WAN | Prevent lockout and routing loops |

## 28.7 Firewall mark ownership contract

Before implementation, reserve a mark bit layout and document it. Example only:

- Bits 0–7: HomeNet WAN ID.
- Bits 8–11: VPN/policy group.
- Bits 12–15: reserved for QoS/DSCP/other packages.
- Higher bits: reserved; no package may overwrite without a registry update.

The exact masks must be derived from the chosen `mwan3`/`pbr` version, kernel conntrack capabilities and existing vendor fast-path. Every rule must preserve unrelated mark bits. Unit tests must detect mark collisions and priority conflicts.

---

# 29. Kernel, modem, Wi-Fi and Ethernet compatibility

## 29.1 Kernel and package ABI

Never treat “same CPU architecture” as “same kernel module ABI”. Validate:

- `uname -r`, compiler version and configuration.
- `vermagic` and `CONFIG_MODVERSIONS`.
- Symbol CRCs and exported symbols.
- Module dependencies and built-in versus loadable features.
- Kernel config for netfilter, TPROXY, socket matching, TUN, WireGuard, XFRM, nftables, namespaces, seccomp, traffic control, CAKE/fq_codel, IFB, bridge VLAN and conntrack.
- Whether hardware fast path bypasses Linux hooks.

For X28 and the D-Link reference, the vendor 4.19.205 kernel is reported. The D-Link port explicitly documents `CONFIG_MODVERSIONS`, vendor-only symbols and absent `NF_TABLES`/namespace support. That does not automatically prove the exact same config on every X28 or D5H. Obtain exact-device evidence.

## 29.2 Firewall backend

- `fw4` uses nftables and is the normal direction for modern OpenWrt releases.
- `fw3` uses iptables and may be required by a vendor kernel without `NF_TABLES`.
- Do not mix fw3 and fw4 scripts or packages in one target.
- Some packages advertise support for both backends while their package dependencies/feed build still assume `firewall4` or nftables. Inspect the exact Makefile, dependency graph and runtime scripts.
- The `pbr` package's current package metadata should be checked against the exact target; its high-level description mentions fw3/ipset/iptables and fw4/nft, but package feed dependencies can differ.

## 29.3 Wi-Fi backend

- Standard OpenWrt `mac80211`/`nl80211` assumptions may not apply to a proprietary `mt_wifi` stack.
- The X28 project reports a custom `mtwifi` netifd handler and `libiwinfo` integration.
- Do not assume `hostapd`, `iw`, cfg80211, WPA3, 802.11r, mesh, multiple SSIDs or per-radio controls work merely because the chip is Wi-Fi 6.
- Wi-Fi calibration data is unit-specific. Never copy a calibration partition or EEPROM from another router.

## 29.4 Cellular modem control

Possible control stacks include AT serial, QMI, MBIM, ModemManager, `uqmi`, `umbim`, CCCI/CCMNI, MIPC, vendor RPC and daemon-specific Unix sockets. Do not choose one before observing evidence.

The X28 project reports an `x28_mipc` netifd protocol. The D-Link MT6890 project reports `mtkmipc` plus vendor daemons. This is evidence that vendor MIPC-style paths are relevant to some MT6890 products, not proof for D5H.

Implement a modem adapter with separate read-only status methods and state-changing methods. Every state-changing method must have explicit capability checks, input validation, audit logging and a safe timeout/rollback strategy.

## 29.5 Ethernet WAN feasibility

A router cannot create a new physical WAN port from software alone. Confirm:

- Which physical sockets are connected to which switch/PHY ports.
- Whether a LAN port can be reassigned to WAN through supported VLAN/switch configuration.
- Whether the CPU link and switch have sufficient bandwidth.
- Whether the 2.5G PHY is actually exposed and stable.
- PPPoE, DHCP, static addressing, VLAN tags, MTU, IPv6 prefix delegation and hardware offload behaviour.

For X28, the project site describes four Ethernet sockets (one 2.5G and three 1G). For D5H, reseller listings describe one 2.5G port and two Gigabit ports, but exact WAN/LAN roles and revisions require verification. Fiber is not yet installed; test with simulated DHCP/PPPoE first, then validate with the real ONT after installation.

---

# 30. QoS, thermal and performance engineering

## 30.1 QoS/SQM

- SQM is CPU-based and can reduce maximum throughput, especially on 5G links.
- CAKE is a candidate, not an assumed feature. The kernel must provide a compatible `sch_cake` module and required qdisc support.
- `fq_codel` may be a more realistic first candidate if it exists in the exact vendor kernel; verify rather than infer.
- `ifb` and ingress shaping may require modules or kernel config options that are absent.
- Hardware NAT/PPE/WED/flow offload can bypass `tc`, firewall marks or counters. Benchmark with offload on and off, and document the trade-off.
- Use per-WAN bandwidth ceilings measured under repeatable conditions. Do not shape at advertised line rate; use a calibration run to avoid bufferbloat.
- Gaming prioritization should be based on latency/jitter and queue management, not arbitrary “high priority” labels alone.

## 30.2 D5H thermal risk

The owner previously reported the D5H becoming extremely hot and shutting down during a sustained heavy download after a short period. Treat this as a stop-ship hardware reliability issue until understood.

Possible causes include SoC/modem thermal load, RF power, poor heat transfer, blocked ventilation, power-adapter droop, high ambient temperature, hardware fault or a combination. No cause has been established.

Required process, once the owner approves a hardware test:

1. Record ambient temperature, power adapter label and physical orientation.
2. Record idle temperatures and CPU/modem metrics if exposed.
3. Run a low-rate short-duration baseline, then increase load in controlled steps.
4. Use an external thermometer/thermal camera where available; do not rely solely on a potentially incomplete software sensor.
5. Capture kernel/system logs before and after each run.
6. Stop immediately for repeated unexpected shutdown, smell, deformation, unstable power, or unsafe surface temperature.
7. Do not disable thermal trip points, watchdogs or vendor thermal daemons.
8. Do not force a performance governor or increase clocks as a “fix”.
9. Compare stock firmware behaviour before attributing the issue to HomeNet.
10. A cooling modification is a hardware change and requires separate owner approval.

A firmware feature that displays temperature is useful only if the sensor is valid and calibrated. Never fabricate a temperature value from CPU load or guessed thresholds.

## 30.3 Performance budgets

Set budgets only after inventory. Initial target constraints:

- Preserve at least 20% RAM headroom under normal multi-WAN + VPN + Wi-Fi load.
- No OOM kills, modem restarts or web UI hangs during soak tests.
- Keep persistent logs bounded and rotate them.
- Do not run expensive DPI or per-packet user-space processing on every flow.
- Prefer kernel forwarding and existing hardware acceleration when compatible with the selected policies.
- Record CPU by core, softirq, IRQ affinity, memory, conntrack count, Xray session count, thermal values and throughput.
- Include worst-case many-small-flow tests, not only one large speed test.

The X28 Passwall2 notes report Xray RAM pressure under a high-count torrent workload. This is a useful stress scenario; it does not mean every Xray setup will fail, but it makes session caps, memory alarms and load testing mandatory.

---

# 31. Security, privacy, licensing and supply chain

## 31.1 Threat model

Protect against:

- Remote compromise of LuCI/uhttpd/rpcd/API endpoints.
- Weak/default passwords and exposed SSH.
- Malicious or malformed VPN subscriptions.
- SSRF via user-provided subscription URLs.
- DNS and IPv6 leaks across policy groups.
- Routing loops or accidental bypass of a VPN kill switch.
- Cross-device leakage of Wi-Fi keys, IMEI, serials, SIM identifiers or RF calibration.
- Unsigned/tampered firmware and package feeds.
- Malicious build dependencies or unreviewed vendor binaries.
- Configuration corruption or update-induced boot failure.

## 31.2 Security controls

- Management UI listens on LAN/management VLAN only by default.
- HTTPS with a clear first-run certificate workflow; no insecure remote admin default.
- Force setting a non-empty administrator password on first boot; no known shared default credentials.
- SSH disabled or key-only until explicitly enabled; never expose SSH on WAN by default.
- rpcd/ubus ACLs scoped to the minimum required methods.
- CSRF protection, secure cookies, rate limits and strict input validation.
- Avoid shell interpolation; use structured APIs and argument arrays.
- Store secrets outside normal config exports where possible; redact logs.
- Subscription fetcher blocks loopback, RFC1918, link-local, metadata-service and router-management destinations unless explicitly allow-listed; validate redirects and DNS rebinding.
- Parse subscriptions into a temporary candidate; validate schema and engine compatibility; keep last-known-good state on failure.
- Separate control-plane access from data-plane policy.
- Default fail-closed for VPN-only groups when tunnel state is unavailable; make fallback an explicit user choice.
- Test IPv4 and IPv6 independently, including DNS, QUIC and router-originated traffic.
- Signed image manifest and package feed; offline signing key; public verification key baked into target.
- Update process validates model, board revision, kernel ABI, image hash, signature, image size and rollback metadata before any write.

## 31.3 Data classification

| Data | Classification | Handling |
|---|---|---|
| IMEI/IMSI/ICCID, serial, MAC | Sensitive identifier | Redact in logs/issues; never commit |
| Wi-Fi PSK, admin password, SSH key | Secret | Never log; never commit; encrypted backup |
| Subscription URL, VLESS UUID, Reality private material | Secret | Encrypt or permission-restrict; never paste into public logs |
| Calibration/NVRAM/RF partitions | Critical unique device data | Local encrypted offline backup; never share or cross-flash |
| Public source code and build scripts | Public/project | Commit with provenance and license metadata |
| Vendor firmware binaries and DA | Restricted/proprietary unless license proves otherwise | Keep local; do not redistribute by default |

## 31.4 Licensing and vendor components

- Audit each repository's root license and per-file SPDX headers.
- The current X28 project reports GPL-3.0-or-later; comply with its license and preserve notices if code is reused.
- The D-Link MT6890 reference describes MIT-licensed project code plus GPL-2.0-only portions and separately licensed vendor binaries. Inspect actual files, not only README summaries.
- The X28 recovery toolkit includes vendor-origin DA/firmware assets; do not redistribute without clear permission.
- Do not assume that “available on GitHub” means redistributable.
- Keep a `THIRD_PARTY_NOTICES.md`, source URL, version, SHA-256, license and modification record for every component.
- Generate an SBOM for each image and package feed.

---

# 32. Build, CI and release engineering

## 32.1 Build principles

- Reproducible build container/VM with pinned distro, compiler, Python/Rust/Go versions and package feeds.
- Pin upstream OpenWrt tag/commit and all feeds; do not use moving `main` for release builds.
- Separate `build-config` per target and revision.
- Vendor binary import must be local-only, hash-pinned and documented; never fetch proprietary blobs from an unknown third party.
- Use a clean build directory for each target.
- Record build environment, commit, config diff, source manifest and output hashes.
- Build the same commit twice and compare outputs where reproducibility permits; document nondeterministic metadata.

## 32.2 CI pipeline

1. Format/lint: `shellcheck`, `shfmt`, `ruff`/`mypy` if Python, `cargo fmt`/`clippy` if Rust.
2. Unit tests for schemas, policy precedence, WAN state machine, mark allocation and secrets handling.
3. Shell tests with Bats and mocked `uci`, `ubus`, netifd and target adapters.
4. Build packages in a pinned OpenWrt SDK/Buildroot environment.
5. Build target images only when required vendor inputs exist and are hash-verified.
6. Inspect image structure offline: image metadata, partition geometry, rootfs filesystem, package manifest, module ABI, signatures and size.
7. SBOM and license report.
8. Sign release artifacts using an offline signing workflow.
9. Publish checksums, manifest, source commit and release notes.
10. Hardware deployment stage remains disabled until the per-target release gate is explicitly approved.

## 32.3 Release artifacts

Each target release should contain:

- `firmware.bin` or the target's correct image extension.
- `manifest.json` with target ID, board revisions, base OpenWrt tag, vendor kernel, image format, partition expectations, SHA-256 and release ID.
- `SHA256SUMS`.
- Detached signature.
- SBOM.
- Package manifest and license report.
- Build provenance.
- Upgrade/recovery documentation.
- Known issues and exact test matrix.

No image is “stable” merely because the build succeeds. It must pass the acceptance criteria in Section 34.

---

# 33. UI and API implementation requirements

## 33.1 UX direction

Start with LuCI and a custom HomeNet app/theme rather than a heavyweight independent SPA. LuCI already integrates with UCI, rpcd, uhttpd and the OpenWrt ecosystem. A separate frontend can be considered later if the device has enough RAM/CPU and there is a clear maintenance benefit.

Design requirements:

- Persian and English language packs.
- Real RTL layout for Persian, not merely right-aligned text.
- Correct LTR handling for IPs, MACs, URLs, UUIDs, ports, shell commands and technical values.
- Responsive desktop/mobile layout.
- Accessible contrast, keyboard navigation and readable status labels.
- Distinguish configuration from observed live state.
- Show unsupported/unknown hardware capabilities honestly.
- Explain policy decisions: “this device uses ADSL because rule X matched; failover to fiber is enabled”.
- Preview changes before applying firewall/routing changes.
- Warn when a rule may interrupt active sessions.
- Provide safe rollback timer for network-management changes to prevent lockout.

## 33.2 API design

- Prefer local RPC/ubus or a narrowly scoped service API with strict ACLs.
- Version all API schemas.
- Validate input on the backend, not only in UI JavaScript.
- Return structured errors (`unsupported`, `invalid`, `conflict`, `busy`, `permission-denied`, `timeout`, `hardware-error`).
- Never return credentials in status endpoints.
- Do not implement arbitrary command execution endpoints.
- Audit state-changing operations with actor, timestamp, target, redacted parameters and result.

## 33.3 Dashboard minimum

- Overall WAN status and preferred route.
- Per-WAN link, gateway, public/private address where safe, latency, packet loss and health state.
- Cellular registration/RAT/signal metrics only when the modem adapter provides valid data.
- Active policy summary and per-device route decisions.
- VPN/Xray status, selected node and kill-switch state.
- CPU, memory, storage, temperature and uptime.
- Traffic counters per WAN and device.
- Warnings for unknown sensor readings, insufficient RAM, route flapping or high conntrack count.

---

# 34. Test strategy and acceptance criteria

## 34.1 Test layers

| Layer | What it proves | What it does not prove |
|---|---|---|
| Unit tests | Schema, parser, precedence, state machines, validators | Kernel/hardware behaviour |
| Mocked target tests | Correct orchestration against known command/API contracts | Actual vendor daemon behaviour |
| QEMU/user-mode | Selected userspace binaries and generic boot/system paths | T750 modem, RF, MT7915 or board power/thermal |
| Network namespaces | PBR, conntrack marks, NAT, failover, IPv4/IPv6, simulated WANs | Carrier NAT/real modem timing |
| `tc netem` | Loss, latency, jitter and rate-change resilience | Real radio fading/interference |
| Lab integration | Real kernel modules, firewall, drivers and daemons | Long-term field reliability by itself |
| Hardware pilot | Exact model/revision, thermal, radio and port behaviour | Other revisions or sibling models |
| Soak testing | Leaks, memory growth, reboots, route stability | Every future firmware/carrier combination |

## 34.2 Multi-WAN acceptance

- Three logical WANs can be represented: internal cellular, Ethernet fiber, Ethernet ADSL; unavailable physical WANs must remain disabled/unsupported, not faked.
- Device-based rule chooses the configured WAN deterministically.
- Destination/port/protocol policies behave as documented.
- DNS-derived domain policies handle IPv4 and IPv6 sets and report limitations.
- Sticky connections retain their WAN until flow expiry or explicit reset.
- New flows use the fallback WAN after failure threshold.
- Recovery requires configured success threshold and cooldown.
- Existing sessions may reset; UI/docs explain this honestly.
- No routing loop when a VPN node's outer transport is pinned to one WAN.
- LAN management, local DNS and local services remain reachable during WAN failure.
- No packet leaks from VPN-only groups when fail-closed is configured.

## 34.3 Security acceptance

- Invalid image, wrong target ID, wrong board revision, wrong kernel ABI, bad signature and altered checksum are rejected offline.
- No default shared credentials.
- WAN-side management ports are closed by default.
- IPv4 and IPv6 firewall policies are independently tested.
- VPN subscription SSRF test cases are blocked.
- Secret values do not appear in logs, crash reports, UI source maps or exports.
- Untrusted config cannot invoke arbitrary shell commands.

## 34.4 Performance and reliability acceptance

- No OOM, daemon restart or web UI hang during defined multi-hour normal-load soak.
- At least 20% RAM headroom under the declared reference workload.
- No unexplained thermal shutdown or sustained throttling during the declared stress test.
- WAN health checks do not flap during isolated probe loss.
- CPU, memory, softirq, conntrack and Xray sessions remain within documented budgets.
- Offload-on/off tests document throughput, policy correctness and QoS effects.
- All known failures have reproducible test cases or explicit unresolved status.

## 34.5 Hardware test matrix

Run only after recovery gates and owner authorization:

- Cold boot and warm reboot.
- Cellular registration, APN, data call, IPv4/IPv6, signal metrics and SIM reinsertion.
- Band/cell lock apply/release and recovery.
- SMS send/receive, storage and API authentication.
- Every Ethernet port at 100M/1G/2.5G where supported.
- DHCP, static, PPPoE, VLAN and IPv6 PD.
- Each Wi-Fi radio, channel, width, WPA mode, clients, reboot persistence and coexistence.
- Multi-WAN failover/failback with live sessions and new sessions.
- VPN kill switch and leak tests.
- SQM under load with latency measurements.
- Thermal soak at stepped load.
- Backup, restore and recovery from a known-good stock state.

---

# 35. Consolidated requirements priority matrix

Priority definitions: **MUST** = required for a useful and safe product; **SHOULD** = expected unless hardware or kernel blocks it; **COULD** = optional enhancement; **UNKNOWN** = requirement cannot be promised until target evidence exists.

| Requirement | Priority | Dependency / acceptance |
|---|---|---|
| Shared configuration model and common UI | MUST | Same schema and behaviour across target adapters; per-target capabilities visible |
| Separate images per hardware target/revision | MUST | No universal image without proven identical board and flash layout |
| Safe boot/update/recovery design | MUST | Independent restore path and signed image checks before deployment |
| LAN bridge, DHCP, DNS, firewall and NAT | MUST | Exact board/driver support and reboot persistence |
| Ethernet WAN with DHCP/static | MUST | At least one reassigned or dedicated physical port per external WAN |
| PPPoE/VLAN/IPv6 PD | SHOULD | Verify switch, netifd and ISP compatibility |
| Internal cellular WAN | MUST for D5H/X28 product value | Modem backend and vendor daemon integration |
| Three simultaneous WANs (5G + fiber + ADSL) | MUST as product goal, hardware-dependent | Enough physical/virtual interfaces and switch resources; fiber not yet installed |
| Policy routing by device/IP/subnet | MUST | Deterministic precedence and IPv4/IPv6 tests |
| Per-domain routing | SHOULD | DNS-set approach with explicit limitations and encrypted-DNS caveat |
| Per-port/protocol routing | MUST | Kernel/firewall mark support |
| Per-app routing | UNKNOWN | Cannot promise without reliable traffic classification |
| Per-flow load balancing and sticky sessions | MUST | One flow stays on one WAN; no single-flow bonding claim |
| Failover/failback with hysteresis | MUST | Pinned probes, thresholds, logs and tests |
| True single-flow bonding | OUT OF SCOPE | Requires remote aggregation endpoint or cooperating peer |
| VPN/Xray/VLESS manager | MUST | Compatible engine, TUN/TPROXY or redirect support, endpoint WAN pinning |
| VPN kill switch | MUST | Explicit fail-closed policy; IPv4/IPv6/DNS/ICMP/router-originated scope documented |
| Subscription import/update | SHOULD | SSRF-safe fetch, schema validation, last-known-good rollback |
| WireGuard | SHOULD | Compatible kernel module or proven userspace implementation |
| OpenVPN | SHOULD | Kernel tun and CPU budget |
| SMS management | SHOULD | Exact modem API, message storage and auth |
| Band/cell lock and operator scan | SHOULD | Vendor modem control support and safe rollback |
| SIM PIN/PUK and USSD | COULD/UNKNOWN | Depends on modem API and safe input validation |
| Guest/IoT VLAN isolation | SHOULD | Switch/VLAN/bridge support and Wi-Fi driver capability |
| WPA3/802.11r/mesh | UNKNOWN | Must be verified on proprietary Wi-Fi driver |
| QoS/SQM | SHOULD | Compatible qdisc/modules; throughput and offload trade-off measured |
| Per-device traffic accounting | SHOULD | Reliable bridge/conntrack counters with bounded storage |
| Logs/diagnostics/alerts | MUST | Redaction, rotation and resource limits |
| Temperature dashboard | SHOULD | Valid sensors; unknown readings shown as unavailable |
| Automatic fan control | COULD/UNKNOWN | Only if fan header/controller exists and can be controlled safely |
| Persian/English RTL/LTR | MUST | UI layout and technical strings tested in both directions |
| Secure API and role model | MUST | Least privilege, ACL, CSRF, audit and no arbitrary command endpoint |
| Signed updates and package feed | MUST | Offline key custody, target binding and signature verification |
| D5H kernel/partition/recovery facts | UNKNOWN | Must be established before target implementation |
| X28 PRO exact feature parity | UNKNOWN | Separate test matrix; no inherited assumptions |

---

# 36. Risk register and stop conditions

| Risk | Severity | Current status | Mitigation / stop condition |
|---|---|---|---|
| Wrong image/partition layout | Critical | Unknown for D5H; target-specific for X28 | No write until exact layout, full backup and recovery verified |
| No independent recovery | Critical | X28 recovery depends on device-specific USB/DA path; D5H unknown | Treat as release blocker |
| D5H thermal shutdown | High | Owner-reported, cause unknown | Stock baseline and controlled thermal tests; stop on unsafe behaviour |
| Vendor kernel module mismatch | Critical | 4.19.205 reported on X28 and D-Link reference | Fingerprint ABI, pin modules, reject mismatched kmods |
| Proprietary modem stack dependency | High | Project-documented on X28/D-Link | Isolate modem backend; preserve vendor daemons initially |
| Proprietary Wi-Fi driver | High | Project-documented for X28 | Custom adapter; do not assume mac80211 features |
| PBR/TPROXY conflicts | High | Kernel/firewall-dependent | One routing manager; mark registry; automated tests |
| HNAT/PPE bypasses rules | High | Plausible; exact device behaviour unknown | Compare acceleration on/off; do not promise PBR/QoS without test |
| Memory exhaustion under many proxy flows | High | X28 project test warning | Session caps, memory telemetry, stress tests, safe restart policy |
| Vendor binary licensing | High | Mixed/proprietary components | Keep local; provenance and license review |
| API/subscription SSRF | High | Design risk | URL validation, private IP denylist, redirect/DNS-rebind checks |
| Wrong D5H model assumptions | Critical | No exact board inventory | Treat D5H as independent target; no X28 reuse beyond generic code |
| Flasher unavailable/private | Medium/High | Historical status says private | Do not base release plan on inaccessible tool |
| UI becomes too heavy | Medium | Not yet measured | LuCI app first; profile memory and page latency |

Stop all work that would touch hardware if any of the following occurs: unknown target revision, uncertain power, missing backup, unverified restore path, unexpected device reboot, thermal warning, missing owner approval, unexplained signature mismatch or a tool proposing a write operation.

---

# 37. Two-week execution plan for Codex

This plan is deliberately host-side and non-destructive. It does not require the owner to provide SSH or physical access during the first two weeks.

| Day | Work | Output / definition of done |
|---|---|---|
| 1 | Workspace audit | Inventory all files/repos/artifacts; preserve existing work; identify secrets without printing them |
| 2 | X28 repository audit | Clone current source; record exact SHA/tag/license; read README, status, changelog, testing, recovery and package docs |
| 3 | X28 code map | Document modem, Wi-Fi, LEDs, update, firewall, package-feed and UI ownership; list custom kernel modules |
| 4 | X28 issue/test review | Risk matrix; identify tests not run on X28 PRO; identify flasher/recovery dependencies |
| 5 | D-Link MT6890 reference audit | Compare architecture, vendor kernel, modem, Wi-Fi, firewall and build system; extract reusable patterns only |
| 6 | Other project audit | Review early X28 port, stock-overlay project, unbrick toolkit and GreenPacket-Jailbreak with security/legal boundaries |
| 7 | Device evidence matrix | One row per hardware fact and feature; labels and source URLs; D5H unknowns clearly listed |
| 8 | Architecture ADR | Decide initial vendor-kernel/OpenWrt-userspace candidate and separate target contracts |
| 9 | Build environment | Create pinned build container/VM and toolchain manifest; no firmware output intended for device |
| 10 | Requirements/config schema | Versioned YAML/UCI-like model for WANs, policies, VPN groups, DNS and device groups |
| 11 | Policy engine tests | Unit tests for precedence, mark allocation, IPv4/IPv6, fallback and conflicts |
| 12 | Network namespace lab | Simulate three WANs, per-device rules, weighted flows, sticky conntrack and failover using `veth`/`tc netem` |
| 13 | UI/API skeleton | LuCI mock pages or local prototype showing WAN state, rules and capability/unknown states |
| 14 | Review and handoff | Architecture report, D5H feasibility memo, two-week test report, next safe tasks and blocked items |

### Day-14 acceptance

Codex must provide:

1. Exact upstream repository SHAs/tags audited.
2. A table of what can be reused, what is board-specific and what is legally/proprietarily restricted.
3. An evidence matrix for X28, X28 PRO and D5H.
4. A tested host-side policy engine with reproducible commands.
5. A network namespace test report including failure and failback cases.
6. A documented target adapter API.
7. A no-flash gate and a list of facts still needed from the owner.
8. A clear statement that no router was modified.

---

# 38. Codex operating contract and AGENTS.md starter

Place the following in the repository root as `AGENTS.md` before asking Codex to implement features.

```text
# HomeNet OS — Agent Operating Rules

## Mission
Build a safe, maintainable, bilingual custom firmware platform for ZLT X28,
ZLT X28 PRO and Greenpacket D5H-EA62. Share product logic; isolate all
hardware-specific behaviour and firmware images.

## Read first
1. Read the complete HomeNet_OS_Deep_Research_and_Codex_Handoff.md.
2. Read docs/research/source-ledger.md and all target-specific notes.
3. Inspect the current workspace before creating or replacing files.
4. Preserve existing work. Do not overwrite an existing implementation
   without first explaining why and recording a diff/backup.

## Absolute safety restrictions
- NO router flashing, firmware installation, factory reset or partition write.
- NO mtd, nandwrite, flash_erase, ubiformat, fw_setenv, bootctl write,
  mtkclient write, Download-Agent write, or equivalent operations.
- NO exploit, command injection, credential bypass, security-auth bypass,
  bootloader exploit, secret extraction or privilege escalation.
- NO live router configuration changes: no WAN/LAN/DHCP/firewall/Wi-Fi/APN,
  band lock, cell lock, service restart/disable or modem reset.
- NO live-device command execution unless the owner explicitly approves the
  exact read-only session and command list in a separate instruction.
- Superadmin web UI access does NOT imply SSH/root/UART/BootROM/Preloader access.
- Never infer a flash layout, boot slot, DA, kernel or recovery method from a
  sibling model.
- Never copy calibration/NVRAM/IMEI/serial/keys between devices.
- If a tool proposes a write, stop and ask for review.

## Evidence rules
Every hardware or feature claim must use one of:
verified-on-exact-model, project-documented, related-model-only,
plausible-unverified, unknown, unsupported.
Record model, board revision, firmware version, source URL, source date,
commit/tag, evidence and confidence. Unknown remains unknown.
Do not treat marketing claims, GitHub stars or a successful build as
hardware verification.

## Architecture rules
- Shared core: schemas, policy engine, orchestration, API, UI, tests.
- Separate targets: zlt-x28, zlt-x28-pro, greenpacket-d5h-ea62.
- Separate image per target/revision until proven otherwise.
- Target adapters must report unsupported/unknown honestly.
- Do not assume a common SoC means common board, drivers, partitions or RF.
- Vendor kernel + OpenWrt userspace is the preferred initial candidate where
  exact-device evidence supports it; kernel replacement is not mandatory.

## Routing rules
- Current scope is local Multi-WAN, PBR, per-flow balancing, sticky sessions,
  failover and failback. No VPS/remote aggregation.
- Never claim single-flow bonding without a remote aggregation endpoint.
- Define one owner for firewall marks, routing tables and ip rules.
- Test IPv4 and IPv6 separately; test DNS leaks and VPN endpoint recursion.
- Failover may reset existing NAT sessions; document this.

## Development rules
- Work offline/host-side first.
- Pin source commits, OpenWrt tags, feeds and tool versions.
- Keep vendor blobs and unique device data out of Git.
- Hash all firmware inputs and imported modules.
- Write unit tests before target integration.
- Use network namespaces and tc netem for routing simulation.
- Use QEMU only for the parts it can actually emulate; do not claim it emulates
  proprietary 5G or Wi-Fi hardware.
- Generate SBOM, license inventory and release manifest.

## Definition of done
A feature is done only when the backend, UI state, validation, error handling,
persistence, reboot behaviour, tests, resource use and documentation agree.
A menu item or successful compilation is not feature completion.

## Required report format after each milestone
- Changes made
- Files changed
- Tests executed and exact results
- Evidence added/updated
- Known limitations
- Security and recovery impact
- What remains unknown
- Next safe task
- Explicit confirmation: no live router changes or flashing occurred
```

---

# 39. Expanded source catalogue and evidence references

The links below are the primary research references used to prepare this handoff. Public repositories and documentation can change; Codex must record the exact commit/release it audits. “Current page” means the page was visible in the 2026-12-06 research snapshot, not that every claim has been independently reproduced.

| Source | Type / date visible | Claim or use | Evidence label / caution |
|---|---|---|---|
| [MediaTek T750](https://www.mediatek.com/products/5g-broadband/mediatek-t750) | Vendor product page; accessed 2026-12-06 | T750/MT6890 platform capabilities, CPU, modem, PCIe, Ethernet, storage options | Vendor platform facts; not device-specific |
| [ZLT X28 OpenWrt site](https://mralinp.github.io/zlt-x28-openwrt/) | Community firmware site; current page says Stable v1.1.1 | X28/X28 PRO advertised feature set, OpenWrt 23.05.5 + vendor 4.19.205, SMS, band/cell lock, A/B updates | Project-documented; X28 PRO coverage caveat |
| [ZLT X28 repository](https://github.com/mralinp/zlt-x28-openwrt) | GitHub repo; accessed 2026-12-06 | Source, license (GPL-3.0-or-later), issues, tags and code | Pin SHA/tag during local audit |
| [X28 STATUS.md](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/STATUS.md) | Dated 2026-11-10 | Historical pre-release status v0.78.0, architecture and limitations | Older snapshot; superseded by later site/release evidence |
| [X28 TESTING.md](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/TESTING.md) | Current repository testing log; includes November 2026 tests | Hardware testing, update and recovery observations, exact test limitations | Project-documented; audit entire file and pin commit |
| [X28 PASSWALL2.md](https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/PASSWALL2.md) | Test notes dated 2026-11-01 onward | TPROXY/module constraints, kill-switch caveats, performance and memory stress | Project-documented on test unit; not universal |
| [X28 earlier OpenWrt port](https://github.com/gaglians/zlt-x28-openwrt2305) | Historical community source | Vendor kernel 4.19 build history, feeds, kernel module constraints | Historical reference; audit current tree and license |
| [X28 unbrick toolkit](https://github.com/safuapy/zlt-x28-unbrick) | Community recovery toolkit | X28 NAND/PMT recovery complexity, custom DA and partition-specific images | Exact-model project evidence; contains unsafe bypass instructions and proprietary assets; do not execute those instructions |
| [EngineerMazeed ZLT-X28](https://github.com/EngineerMazeed/ZLT-X28) | Older community overlay project | LuCI alongside stock firmware | Historical reference, not preferred base |
| [D-Link MT6890 port](https://github.com/Mr-JoE1/openwrt-mt6890) | Community port; v3.2.3 dated 2026-12-01 | Vendor kernel 4.19.205 + OpenWrt 24.10.8 userspace, CCCI/MIPC, MT7915, UBI/PMT, tests | Related model only; never transplant board data |
| [D-Link engineering README](https://github.com/Mr-JoE1/openwrt-mt6890/blob/main/docs/README-engineering.md) | Current project docs | Detailed hardware and kernel constraints for DWR-2000M A3 | Related model only |
| [GreenPacket-Jailbreak](https://github.com/Troll338cz/GreenPacket-Jailbreak) | Community tool; accessed 2026-12-06 | Tested H5-200Q1/O5A/Yes 5G models; D5H is only speculative | Related model only; no D5H proof; do not use bypass procedures |
| [D5H retailer listing — Routers.pk](https://routers.pk/index.php/product/greenpacket-d5h-ea62-4g-5g-sim-router/) | Retailer listing | Reports T750, Wi-Fi 6, six antenna ports, Ethernet and software feature claims | Low confidence; not OEM datasheet |
| [D5H product listing — Shahrsakhtafzar](https://www.shahrsakhtafzar.com/fa/buyer-guide/52259-best-tdlte-4g-5g-modems-with-price) | Persian retail/editorial listing; 2026 | Reports 2.5G + two 1G ports, T750, six external antennas and Wi-Fi 6 | Secondary source; exact revision unverified |
| [OpenWrt downloads](https://downloads.openwrt.org/) | Official; accessed 2026-12-06 | 25.12.6 current stable, 24.10.8 old stable | Upstream release facts |
| [OpenWrt 25.12.6 announcement](https://lists.openwrt.org/pipermail/openwrt-announce/2026-October/000090.html) | 2026-10-18 | Kernel 6.12.112 and security/service changes | Official upstream |
| [mwan3 package](https://openwrt.org/packages/pkgdata/mwan3) | OpenWrt package metadata | WAN load balancing/failover and connection tracking; package dependencies | Exact target package feed must be checked |
| [mwan3 docs](https://openwrt.org/docs/guide-user/network/wan/multiwan/mwan3-nft) | OpenWrt docs | Traffic rules → policies → members → interfaces; weighted load balancing | Verify firewall backend and package version |
| [PBR package](https://openwrt.org/packages/pkgdata/pbr) | OpenWrt package metadata | Policy routing for WAN and VPN; fw3/fw4 claims | Check actual package dependencies and exact target build |
| [SQM docs](https://openwrt.org/docs/guide-user/network/traffic-shaping/sqm) | OpenWrt docs | SQM/CAKE/fq_codel concepts and CPU cost | Hardware/kernel support required |
| [GL.iNet Multi-WAN UX](https://docs.gl-inet.com/router/en/4/interface_guide/multi-wan/) | Vendor docs | UI patterns for WAN priority/failover | UX inspiration only |
| [GL.iNet VPN policy UX](https://docs.gl-inet.com/en/3/app/vpn_policies/) | Vendor docs | VPN group/client policy UX | UX inspiration only |
| [PassWall2](https://github.com/Openwrt-Passwall/openwrt-passwall2) | Open-source project | Proxy manager reference | Kernel/firewall compatibility required |
| [HomeProxy](https://github.com/immortalwrt/homeproxy) | Open-source project | sing-box UI/orchestration reference | Check exact kernel/firewall dependencies |
| [Nikki](https://github.com/nikkinikki-org/OpenWrt-nikki) | Open-source project | Mihomo-based router UI | Kernel and OpenWrt release requirements may exclude vendor 4.19 |
| [Xray-core](https://github.com/XTLS/Xray-core) | Open-source project | VLESS and transport engine | Pin version; validate CPU and TPROXY/TUN path |
| [sing-box](https://github.com/SagerNet/sing-box) | Open-source project | Alternative proxy engine | Pin version and dependencies |
| [AdGuard Home](https://github.com/AdguardTeam/AdGuardHome) | Open-source project | DNS filtering UI/service | RAM/flash budget and DNS architecture required |
| [Binwalk](https://github.com/ReFirmLabs/binwalk) | Open-source firmware tool; v3 Rust rewrite | Firmware signature detection/extraction | Run in sandbox on local copies |
| [ubi_reader](https://github.com/onekey-sec/ubi_reader) | Open-source firmware tool | UBI/UBIFS image inspection | Offline only; does not validate restore |
| [Ghidra](https://github.com/NationalSecurityAgency/ghidra) | Open-source reverse-engineering framework | Static binary analysis/decompilation | Analyst interpretation required |
| [radare2](https://github.com/radareorg/radare2) | Open-source reverse-engineering framework | Disassembly, symbol analysis and binary diff | Open files read-only |
| [mtkclient](https://github.com/bkerler/mtkclient) | Open-source MediaTek low-level utility | Shows low-level chipset/DA tooling exists | High-risk read/write/exploitation tool; do not use in current phase |
| [ActiveNet WRTPro](https://activenetco.ir/product/wrtpro-license/) | Commercial product page URL supplied by owner; page not independently retrievable in this research pass | Possible commercial feature/UI reference | `unknown`; request vendor technical documentation before comparing implementation |

## 39.1 Repository audit fields Codex must fill

For every repository, record:

```yaml
repository:
  url: ""
  branch: ""
  commit_sha: ""
  tag: ""
  release_date: ""
  license: ""
  source_audit_date: ""
  exact_target_model: ""
  board_revision: ""
  kernel_release: ""
  userspace_release: ""
  tested_features: []
  untested_features: []
  known_issues: []
  vendor_binary_dependencies: []
  recovery_dependency: ""
  reusable_code: []
  non_reusable_board_data: []
  evidence_links: []
```

Do not fill unknown fields with guesses. Use `null` or `unknown`.

---

# 40. Final implementation posture

HomeNet OS should be built as a real product, not as a pile of packages or a theme over a vendor interface. But the product must earn its hardware support claim one exact board at a time.

The immediate order is:

1. Audit the latest X28 source and prove what its current release actually contains.
2. Use the D-Link MT6890 project to learn from a second vendor-kernel/OpenWrt-userspace implementation, without copying its board data.
3. Build the shared configuration and policy engine on a host machine with mocks and network namespaces.
4. Keep X28 PRO and D5H as separate target adapters.
5. Establish the exact D5H board, kernel, modem, Wi-Fi, flash and recovery facts before building an image for it.
6. Treat backup and independent recovery as mandatory release gates.
7. Only then consider a hardware pilot, with explicit owner approval for each operation.

**The engineering standard:** a feature is supported only when the exact target can perform it, the backend reports the true state, the UI describes it honestly, failures are safe, tests are repeatable and the recovery plan is credible. If any one of those is missing, the feature remains experimental, unknown or unsupported.

