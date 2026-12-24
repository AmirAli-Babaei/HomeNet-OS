# Isolated topology

| Namespace | Gateway interface | IPv4 | IPv6 |
|---|---|---|---|
| hn_wan_d5h | hnw1 | 10.101.1.1/24 ↔ .2 | fd42:6:1::1/64 ↔ ::2 |
| hn_wan_fiber | hnw2 | 10.102.1.1/24 ↔ .2 | fd42:6:2::1/64 ↔ ::2 |
| hn_wan_dsl | hnw3 | 10.103.1.1/24 ↔ .2 | fd42:6:3::1/64 ↔ ::2 |
| hn_lan_client | hnlan | 10.200.0.1/24 ↔ .10 / .11 | fd42:6:200::1/64 ↔ ::10 |

Each peer owns an independent local service endpoint at 198.18.6.10 and fd42:6:ffff::10 in its own routing domain. No shared WAN bridge. The client default routes point only to hn_gateway; each WAN routing table includes its LAN route and a blackhole default fallback. The upstreams route IPv6 LAN replies via the respective gateway. Outbound IPv4 is masqueraded on the chosen WAN. `gateway.py` verifies root, the explicit guest marker, QEMU DMI, loopback-only outer network, no default route and empty namespace inventory before creating links.

The names D5H, Fiber and DSL denote virtual peers. Traffic uses test networks and never touches production equipment. `cleanup.sh` requires a guest ownership manifest and refuses a live namespace; normal cleanup uses the in-memory list of resources created by this run.
