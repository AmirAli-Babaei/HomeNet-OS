# Gaps, integration and next steps

- High: identify exact board revision and firmware; obtain authorized, redacted evidence with timestamps and hashes.
- High: obtain frontend bundles and suitable redacted captures for offline API, route and component analysis. Existing endpoint inventory is incomplete.
- High: examine an authorized firmware copy in an isolated unprivileged environment, with SHA-256 before and after; independently investigate the SSH discrepancy.
- Research required: OS, chipset, RF bands and combinations, Wi-Fi, network settings, hidden pages, operator restrictions, API schemas, boot chain, drivers and recovery. Hardware support and backend availability are UNKNOWN.
- Medium: after valid fixtures exist, design a mock-based adapter with explicit capabilities and version detection. Multi-WAN and policy routing may require a separate router, but the actual need is UNKNOWN.
- Low: optimization before valid capability evidence. Not proven: custom firmware and OpenWrt support; no compatibility or installability claim is justified.

LAB_ONLY remains in force. Physical modem access, including GET requests and port checks, requires the owner to explicitly change docs/ai-engineering/PROJECT_STATE.md and approve a written hardware test plan. Do not retain tokens, identifying subscriber data, secrets, private configuration or vendor blobs in public Git. No network collector was provided while the boundary remains active.

The project is incomplete: no device verification, firmware reverse engineering, exhaustive frontend discovery, API schemas, or integration testing has been performed.
