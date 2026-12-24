---
name: firmware-static-analysis
description: Use for offline static inspection of authorized firmware images and extracted files.
---

1. Confirm LAB_ONLY and identify immutable copy.
2. Calculate SHA-256.
3. Use disposable VM/container and unprivileged user.
4. Begin with file identification; use Binwalk v3 and unblob as complementary tools.
5. Extract only into a new isolated output directory after reviewing tool options.
6. Never execute extracted binaries, scripts, init files, or vendor utilities.
7. Use Ghidra on selected binaries; document architecture guesses.
8. Use EMBA only in its recommended disposable VM/container mode; never Developer Mode on host.
9. Preserve offsets, logs, tool versions and hashes.
10. Static signatures do not prove exact hardware compatibility.
