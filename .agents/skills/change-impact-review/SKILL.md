---
name: change-impact-review
description: Use before changing shared core, device target, build scripts, or firmware packaging.
---

Inspect Git diff, ownership, architecture boundaries, tests and dependency graph. If Graphify is installed locally, query affected files/symbols and inspect subgraph. Identify D5H and X28 impacts separately. Require focused branch/worktree, unit tests, independent security review for sensitive changes, and recovery review for boot/update changes. Do not edit during review.
