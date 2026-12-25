#!/usr/bin/env python3
"""LAB_ONLY: Deterministic CycloneDX 1.5 JSON SBOM & license-boundary generator.

Pure offline inventory using only Python stdlib. Never installs packages, runs
binaries, or accesses network/hardware. Documents verified third-party reference
licenses and copyleft isolation boundaries (GPL-2.0, GPL-3.0, AGPL-3.0, MPL-2.0, BSL-1.1).
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Verified external ecosystem components referenced by HomeNet OS specs.
# These are NOT vendored into HomeNet OS unless explicitly noted and license-reviewed.
REFERENCE_COMPONENTS = [
    {'name': 'OpenWrt', 'license': 'GPL-2.0-only', 'boundary': 'external-firmware-base', 'vendored': False},
    {'name': 'Xray-core', 'license': 'MPL-2.0', 'boundary': 'standalone-binary-aggregate', 'vendored': False},
    {'name': 'sing-box', 'license': 'GPL-3.0-or-later', 'boundary': 'standalone-binary-aggregate', 'vendored': False},
    {'name': 'OpenWrt-nikki', 'license': 'GPL-3.0-only', 'boundary': 'reference-only', 'vendored': False},
    {'name': 'podkop', 'license': 'GPL-2.0-only', 'boundary': 'reference-only', 'vendored': False},
    {'name': 'mwan3-nft', 'license': 'GPL-2.0-only', 'boundary': 'reference-only', 'vendored': False},
    {'name': 'mwan4', 'license': 'AGPL-3.0-only', 'boundary': 'strict-isolation-no-copy', 'vendored': False},
    {'name': 'qosmate', 'license': 'GPL-3.0-only', 'boundary': 'reference-only', 'vendored': False},
    {'name': 'cake-autorate', 'license': 'GPL-2.0-only', 'boundary': 'clean-room-inspired', 'vendored': False},
    {'name': 'bandix', 'license': 'Apache-2.0', 'boundary': 'reference-only', 'vendored': False},
    {'name': 'ZeroTier', 'license': 'BSL-1.1', 'boundary': 'commercial-review-required', 'vendored': False},
]


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as fh:
        for chunk in iter(lambda: fh.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()


def build_sbom(root: Path = ROOT) -> dict:
    """Build deterministic CycloneDX-1.5-compatible JSON inventory of tracked product modules."""
    components = []
    scan_dirs = ('product', 'scripts')
    allowed_suffixes = {'.py', '.cjs', '.js', '.sh'}

    files: list[Path] = []
    for rel_dir in scan_dirs:
        base = root / rel_dir
        if not base.is_dir():
            continue
        for item in base.rglob('*'):
            if not item.is_file():
                continue
            if item.suffix not in allowed_suffixes:
                continue
            if '__pycache__' in item.parts or 'node_modules' in item.parts:
                continue
            files.append(item)

    for path in sorted(files, key=lambda p: p.relative_to(root).as_posix()):
        rel = path.relative_to(root).as_posix()
        components.append({
            'type': 'file',
            'name': rel,
            'hashes': [{'alg': 'SHA-256', 'content': _sha256_file(path)}],
            'properties': [
                {'name': 'homenet:origin', 'value': 'first-party'},
                {'name': 'homenet:mode', 'value': 'LAB_ONLY'},
            ],
        })

    for ref in sorted(REFERENCE_COMPONENTS, key=lambda r: r['name'].lower()):
        components.append({
            'type': 'library',
            'name': ref['name'],
            'licenses': [{'license': {'id': ref['license']}}],
            'properties': [
                {'name': 'homenet:boundary', 'value': ref['boundary']},
                {'name': 'homenet:vendored', 'value': str(ref['vendored']).lower()},
            ],
        })

    return {
        'bomFormat': 'CycloneDX',
        'specVersion': '1.5',
        'version': 1,
        'metadata': {
            'component': {
                'type': 'application',
                'name': 'HomeNet-OS',
                'version': '0.1.0-lab',
            },
            'properties': [
                {'name': 'homenet:hardwareScope', 'value': 'D5H-EA62,ZLT-X28'},
                {'name': 'homenet:safetyMode', 'value': 'LAB_ONLY'},
            ],
        },
        'components': components,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='Optional output JSON path')
    args = parser.parse_args()
    sbom = build_sbom(ROOT)
    rendered = json.dumps(sbom, indent=2, sort_keys=True) + '\n'
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding='utf-8')
    else:
        print(rendered, end='')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
