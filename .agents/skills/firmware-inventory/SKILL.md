---
name: firmware-inventory
description: Use when inventorying a local firmware file without modifying or executing it.
---

1. Confirm owner authorization and preserve original.
2. Record filename, size, SHA-256, source, date, claimed model/revision.
3. Use `scripts/firmware_inventory.py`.
4. Do not extract, execute, patch, or upload the image during inventory.
5. A filename is not proof of hardware compatibility.
