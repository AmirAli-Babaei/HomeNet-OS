# Known issues and limits

- The guest is a persistent Debian VM with a repeatable qualification service. It powers off when the test ends. A long-running production gateway daemon, external network attachment, and continuous real-time accounting are not enabled.
- Core bridge consumes a fixed, validated V4 device/VPN plan. Arbitrary policy editing via dashboard, dynamic application classification, general device identity resolution and live policy deployment remain open.
- VPN-required traffic is dropped when no actual tunnel is available. VPN transport and encrypted tunnel throughput were not implemented.
- Weighted per-flow selection is probabilistic; the 40-flow sample demonstrates multiple independent paths but is not a statistical guarantee or true bonding. An established flow keeps its mark; survival through IP changes is not promised.
- Failover detection is local peer reachability in the lab. Actual Internet/probe diversity, hysteresis, latency policy, carrier billing, radio and physical devices were not exercised.
- Daily/monthly values are UTC totals of completed runs saved in guest-local JSON. Period boundary rotation under continuous traffic, crash loss, durability/fsync and production retention requirements remain unvalidated.
- Windows CIM access was denied during preflight. The OS kernel release returned by Node was 10.0.26300; exact Windows edition is unverified. WHPX worked despite CPUID/interrupt warnings. No host adapter/route/firewall change was executed; an independent before/after host configuration diff was not available.
- Historical browser runners exited 1 without a PASS marker. Current gateway evidence UI import was independently tested. Older Python tests requiring privileged network namespaces outside the dedicated Debian guest were not run on the Windows host.
- First Debian boot failed on nftables NAT statement formatting. Subsequent boots exposed IPv6 blackhole metric and link recovery issues. Corrections were applied offline and later runs passed the positive and negative controls. Historical failure logs are retained.
