#!/usr/bin/env python3
"""Validate HomeNet OS health/release reports with hard-fail gates (Backlog B18).

LAB_ONLY, pure offline validator. Refuses to report PASS if:
- any claim lacks a valid evidence label (CONFIRMED, STRONGLY_SUPPORTED, REPORTED, INFERRED, UNKNOWN)
- any required gate is missing, failed, or UNKNOWN
- a report claims `hardwareVerified: true` while `mode == 'LAB_ONLY'`
- a report marks `overall == 'PASS'` while any gate fails or any target is outside {d5h-ea62, zlt-x28}
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

VALID_LABELS = frozenset({'CONFIRMED', 'STRONGLY_SUPPORTED', 'REPORTED', 'INFERRED', 'UNKNOWN'})
VALID_TARGETS = frozenset({'d5h-ea62', 'zlt-x28'})
VALID_GATE_STATUS = frozenset({'PASS', 'FAIL', 'UNKNOWN', 'BLOCKED'})
REQUIRED_GATES = ('evidence_register', 'hygiene_check', 'recovery_readiness', 'unit_tests')


def validate_report(report: object) -> list[str]:
    """Return a list of validation error strings (empty means valid)."""
    errors: list[str] = []
    if not isinstance(report, dict):
        return ['INVALID_REPORT: expected JSON object']

    mode = report.get('mode')
    if mode not in ('LAB_ONLY', 'HARDWARE_APPROVED'):
        errors.append('INVALID_MODE')

    target = report.get('target')
    if target not in VALID_TARGETS:
        errors.append(f'INVALID_TARGET: {target!r} (only d5h-ea62 or zlt-x28 allowed)')

    if mode == 'LAB_ONLY' and report.get('hardwareVerified') is True:
        errors.append('LAB_ONLY_CANNOT_CLAIM_HARDWARE_VERIFIED')

    claims = report.get('claims')
    if not isinstance(claims, list) or not claims:
        errors.append('MISSING_CLAIMS')
    else:
        for idx, claim in enumerate(claims):
            if not isinstance(claim, dict):
                errors.append(f'INVALID_CLAIM[{idx}]')
                continue
            if not isinstance(claim.get('text'), str) or not claim['text'].strip():
                errors.append(f'EMPTY_CLAIM_TEXT[{idx}]')
            if claim.get('label') not in VALID_LABELS:
                errors.append(f'INVALID_EVIDENCE_LABEL[{idx}]: {claim.get("label")!r}')

    gates = report.get('gates')
    failed_or_unknown: list[str] = []
    if not isinstance(gates, dict):
        errors.append('MISSING_GATES')
    else:
        for req in REQUIRED_GATES:
            if req not in gates:
                errors.append(f'MISSING_REQUIRED_GATE: {req}')
                failed_or_unknown.append(req)
        for name, status in gates.items():
            if status not in VALID_GATE_STATUS:
                errors.append(f'INVALID_GATE_STATUS: {name}={status!r}')
                failed_or_unknown.append(name)
            elif status != 'PASS':
                failed_or_unknown.append(name)

    overall = report.get('overall')
    if overall not in ('PASS', 'FAIL', 'BLOCKED', 'INCONCLUSIVE'):
        errors.append(f'INVALID_OVERALL: {overall!r}')
    elif overall == 'PASS' and failed_or_unknown:
        errors.append(f'OVERALL_PASS_WITH_UNPASSED_GATES: {sorted(set(failed_or_unknown))}')

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report_json', type=Path)
    args = parser.parse_args(argv)
    try:
        data = json.loads(args.report_json.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError) as exc:
        print(f'ERROR: failed to read report: {exc}')
        return 1
    errs = validate_report(data)
    if errs:
        print('\n'.join(f'FAIL: {e}' for e in errs))
        return 1
    print('OK: release report gates and evidence labels valid')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
