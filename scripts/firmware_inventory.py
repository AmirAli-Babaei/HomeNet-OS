#!/usr/bin/env python3
"""Read-only metadata and SHA-256 inventory for an authorized local firmware file."""
import argparse
import hashlib
import json
from pathlib import Path
from datetime import datetime, timezone

def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("firmware", type=Path)
    parser.add_argument("--output", type=Path, help="Optional JSON report path")
    args = parser.parse_args()
    path = args.firmware.expanduser().resolve(strict=True)
    if not path.is_file():
        raise SystemExit("Input must be a regular file.")
    report = {
        "file_name": path.name,
        "size_bytes": path.stat().st_size,
        "sha256": sha256_file(path),
        "inventory_utc": datetime.now(timezone.utc).isoformat(),
        "analysis_mode": "READ_ONLY_METADATA_ONLY",
        "executed": False,
        "extracted": False,
        "device_compatibility": "NOT_ASSESSED"
    }
    rendered = json.dumps(report, indent=2)
    print(rendered)
    if args.output:
        out = args.output.expanduser().resolve()
        if out == path:
            raise SystemExit("Output report must not overwrite input firmware.")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(rendered + "\n", encoding="utf-8")
        print(f"\nReport written to: {out}")

if __name__ == "__main__":
    main()
