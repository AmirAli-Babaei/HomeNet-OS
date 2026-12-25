#!/usr/bin/env python3
"""Validate the D5H-EA62 evidence register (stdlib only).

Usage: python3 -B scripts/check_device_evidence.py [--root REPO_ROOT] [--register PATH]
Exit 0 = valid, 1 = validation errors (printed), 2 = usage/IO error.
"""
import argparse
import json
import ntpath
import os
import sys

FACT_STATUSES = {"CONFIRMED", "STRONGLY_SUPPORTED", "REPORTED", "INFERRED", "UNKNOWN"}
GATE_STATUSES = {"BLOCKED", "PARTIAL", "SATISFIED"}
DEFAULT_REGISTER = os.path.join(
    "docs", "devices", "greenpacket-d5h-ea62", "EVIDENCE_REGISTER.json")


def source_within_root(root, src):
    """Accept portable repository-relative paths that resolve inside root."""
    if ('\\' in src or '\0' in src or ntpath.splitdrive(src)[0]
            or src.startswith('/') or '..' in src.split('/')):
        return False
    base = os.path.realpath(root)
    target = os.path.realpath(os.path.join(base, src))
    try:
        return os.path.commonpath((base, target)) == base
    except ValueError:  # Different Windows drives.
        return False


def validate(register, root):
    """Return a list of error strings (empty = valid)."""
    errors = []
    if not isinstance(register, dict):
        return ["register root must be a JSON object"]
    facts = register.get("facts")
    gates = register.get("recovery_gates")
    if not isinstance(facts, list) or not facts:
        errors.append("'facts' must be a non-empty list")
        facts = []
    if not isinstance(gates, list) or not gates:
        errors.append("'recovery_gates' must be a non-empty list")
        gates = []

    fact_by_id = {}
    for i, fact in enumerate(facts):
        where = "facts[%d]" % i
        if not isinstance(fact, dict):
            errors.append("%s: must be an object" % where)
            continue
        fid = fact.get("id")
        if not isinstance(fid, str) or not fid.strip():
            errors.append("%s: missing non-empty string 'id'" % where)
            continue
        where = "fact %s" % fid
        if fid in fact_by_id:
            errors.append("%s: duplicate id" % where)
        fact_by_id[fid] = fact
        if not isinstance(fact.get("claim"), str) or not fact["claim"].strip():
            errors.append("%s: missing non-empty 'claim'" % where)
        status = fact.get("status")
        if status not in FACT_STATUSES:
            errors.append("%s: unknown status %r (allowed: %s)"
                          % (where, status, ", ".join(sorted(FACT_STATUSES))))
        sources = fact.get("sources")
        if sources is None:
            sources = []
        if not isinstance(sources, list) or not all(
                isinstance(s, str) and s.strip() for s in sources):
            errors.append("%s: 'sources' must be a list of path strings" % where)
            sources = []
        if status in ("CONFIRMED", "STRONGLY_SUPPORTED") and not sources:
            errors.append("%s: status %s requires at least one source"
                          % (where, status))
        for src in sources:
            if not source_within_root(root, src):
                errors.append("%s: source %r must be repo-relative" % (where, src))
            elif not os.path.isfile(os.path.join(root, src)):
                errors.append("%s: source file not found under root: %s"
                              % (where, src))
        obs = fact.get("observed_at")
        if obs is not None and not isinstance(obs, str):
            errors.append("%s: 'observed_at' must be a string or null" % where)

    gate_ids = set()
    for i, gate in enumerate(gates):
        where = "recovery_gates[%d]" % i
        if not isinstance(gate, dict):
            errors.append("%s: must be an object" % where)
            continue
        gid = gate.get("id")
        if not isinstance(gid, str) or not gid.strip():
            errors.append("%s: missing non-empty string 'id'" % where)
            continue
        where = "gate %s" % gid
        if gid in gate_ids:
            errors.append("%s: duplicate id" % where)
        gate_ids.add(gid)
        if not isinstance(gate.get("gate"), str) or not gate["gate"].strip():
            errors.append("%s: missing non-empty 'gate'" % where)
        status = gate.get("status")
        if status not in GATE_STATUSES:
            errors.append("%s: unknown status %r (allowed: %s)"
                          % (where, status, ", ".join(sorted(GATE_STATUSES))))
        if not isinstance(gate.get("next_step"), str) \
                or not gate["next_step"].strip():
            errors.append("%s: missing non-empty 'next_step'" % where)
        evidence = gate.get("evidence")
        if evidence is None:
            evidence = []
        if not isinstance(evidence, list) or not all(
                isinstance(e, str) for e in evidence):
            errors.append("%s: 'evidence' must be a list of fact ids" % where)
            evidence = []
        for eid in evidence:
            if eid not in fact_by_id:
                errors.append("%s: evidence references unknown fact id %r"
                              % (where, eid))
        if status == "BLOCKED" and any(
                isinstance(e, str) and e.strip().upper() == "SATISFIED"
                for e in evidence):
            errors.append("%s: BLOCKED gate must not claim SATISFIED evidence"
                          % where)
        if status == "SATISFIED":
            confirmed = [e for e in evidence
                         if fact_by_id.get(e, {}).get("status") == "CONFIRMED"]
            if not confirmed:
                errors.append(
                    "%s: SATISFIED gate requires at least one CONFIRMED "
                    "evidence fact" % where)
    return errors


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=None,
                        help="repo root (default: parent of scripts/)")
    parser.add_argument("--register", default=None,
                        help="register path (default: <root>/%s)"
                             % DEFAULT_REGISTER)
    args = parser.parse_args(argv)
    root = args.root or os.path.dirname(
        os.path.dirname(os.path.abspath(__file__)))
    register_path = args.register or os.path.join(root, DEFAULT_REGISTER)
    try:
        with open(register_path, encoding="utf-8") as fh:
            register = json.load(fh)
    except (OSError, ValueError) as exc:
        print("ERROR: cannot read register %s: %s" % (register_path, exc),
              file=sys.stderr)
        return 2
    errors = validate(register, root)
    if errors:
        for err in errors:
            print("ERROR: %s" % err, file=sys.stderr)
        print("FAIL: %d error(s) in %s" % (len(errors), register_path),
              file=sys.stderr)
        return 1
    print("OK: %d facts, %d recovery gates validated in %s"
          % (len(register["facts"]), len(register["recovery_gates"]),
             register_path))
    return 0


if __name__ == "__main__":
    sys.exit(main())
