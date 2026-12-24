---
name: lab-only-test-design
description: Use when designing tests while physical modems are unavailable.
---

Design tests with synthetic inputs, local mock services, QEMU, containers, and isolated virtual networks. For each test define objective, hypothesis, environment, inputs, steps, expected result, cleanup, evidence, and limitations. Bind mocks to loopback; use internal-only Docker networks. No host networking, privileged mode, raw device passthrough, physical devices, or production endpoints. State exactly what behavior is tested.
