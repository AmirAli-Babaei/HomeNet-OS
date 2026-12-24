---
name: recovery-readiness-gate
description: Use before proposing any operation that could make a router unbootable or inaccessible.
---

Default result is BLOCKED. Do not authorize flash/partition operation unless independently evidenced: exact model/revision; verified matching stock firmware; complete partition/boot-chain understanding; backups with hashes and verified readback; proven restore mechanism/tools; recovery access independent of normal OS; stable power/interruption plan; rollback tested on identical sacrificial hardware or vendor-documented equivalent; written risk analysis; explicit human approval. Super Admin, UI backup, QEMU boot, or successful build is insufficient.
