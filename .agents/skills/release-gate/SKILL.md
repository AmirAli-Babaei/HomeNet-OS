---
name: release-gate
description: Use before tagging, packaging, publishing, or proposing a firmware image for hardware testing.
---

A release candidate requires clean Git state, source revision, reproducible build metadata, toolchain/package versions, artifact SHA-256, SBOM, vulnerability report, static analysis, tests, target compatibility evidence, independent security/recovery reviews, limitations, rollback instructions and human approval. If target device is unavailable label artifact `LAB_ONLY / NOT FOR HARDWARE`. Never flash or publish automatically.
