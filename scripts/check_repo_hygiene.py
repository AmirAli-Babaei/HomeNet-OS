#!/usr/bin/env python3
"""Offline repository hygiene, secret-pattern, and artifact-manifest check.

LAB_ONLY, read-only, zero external dependencies. Never prints matched secret values.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
MANIFEST_REL = Path("docs/ai-engineering/THIRD_PARTY_ARTIFACTS.json")
MAX_TEXT_BYTES = 2_000_000
TEXT_EXTS = {
    ".md", ".txt", ".json", ".js", ".cjs", ".mjs", ".py", ".sh",
    ".ps1", ".csv", ".html", ".css", ".yml", ".yaml", ".toml", ".cfg", ".ini",
}

SCHEMA_TYPES = {"string", "number", "integer", "boolean", "object", "array", "null"}
PLACEHOLDER_HINTS = (
    "redacted", "example", "sample", "mock", "test", "lab", "synthetic",
    "dummy", "placeholder", "unknown", "none", "fake", "demo", "changeme",
)

SECRET_PATTERNS: list[tuple[str, re.Pattern[str], bool]] = [
    ("private_key_header", re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----"), False),
    ("github_token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b"), False),
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b"), False),
    ("openai_key", re.compile(r"\bsk-[A-Za-z0-9]{32,}\b"), False),
    ("bearer_jwt", re.compile(r"\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b"), False),
    ("imei_field", re.compile(r'(?i)"imei"\s*:\s*"([0-9]{14,16})"'), False),
    ("serial_field", re.compile(r'(?i)"(?:serial|serialNumber|serial_number|sn)"\s*:\s*"([^"]{6,})"'), True),
    ("password_field", re.compile(r'(?i)"(?:password|passwd|psk|wpa_psk|auth_token|session_id|cookie)"\s*:\s*"([^"]{4,})"'), True),
]


def _is_benign_value(value: str) -> bool:
    low = value.strip().lower()
    if low in SCHEMA_TYPES:
        return True
    if any(hint in low for hint in PLACEHOLDER_HINTS):
        return True
    if set(low) <= {"x", "0", "*", "-", "_"}:
        return True
    return False


def scan_text_for_secrets(text: str, rel_path: str) -> list[dict[str, object]]:
    findings: list[dict[str, object]] = []
    for rule, pattern, check_benign in SECRET_PATTERNS:
        for match in pattern.finditer(text):
            if check_benign and match.lastindex:
                if _is_benign_value(match.group(1)):
                    continue
            line = text.count("\n", 0, match.start()) + 1
            findings.append({"rule": rule, "path": rel_path, "line": line})
    return findings


def _git_ls_files(root: Path, *extra_args: str) -> list[str]:
    out = subprocess.check_output(
        ["git", "-C", str(root), "ls-files", "-z", *extra_args],
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return [path for path in out.split("\0") if path]


def scan_tracked_secrets(root: Path) -> list[dict[str, object]]:
    findings: list[dict[str, object]] = []
    for rel in _git_ls_files(root):
        path = root / rel
        if not path.is_file() or path.suffix.lower() not in TEXT_EXTS:
            continue
        try:
            if path.stat().st_size > MAX_TEXT_BYTES:
                continue
            data = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        findings.extend(scan_text_for_secrets(data, rel))
    return findings


def scan_staged_secrets(root: Path) -> list[dict[str, object]]:
    """Scan changed stage-0 blobs as well as the separate working copy."""
    paths = subprocess.check_output(
        ["git", "-C", str(root), "diff", "--cached", "--name-only", "-z",
         "--diff-filter=ACMRT", "--"], encoding="utf-8", errors="replace")
    findings: list[dict[str, object]] = []
    for rel in filter(None, paths.split("\0")):
        if Path(rel).suffix.lower() not in TEXT_EXTS:
            continue
        blob = ":0:" + rel
        size = int(subprocess.check_output(["git", "-C", str(root), "cat-file", "-s", blob]))
        if size > MAX_TEXT_BYTES:
            continue
        data = subprocess.check_output(["git", "-C", str(root), "cat-file", "blob", blob])
        for finding in scan_text_for_secrets(data.decode("utf-8", errors="ignore"), rel):
            finding["source"] = "index"
            findings.append(finding)
    return findings


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_artifact_manifest(root: Path, manifest_path: Path | None = None) -> list[dict[str, object]]:
    target = manifest_path or (root / MANIFEST_REL)
    if not target.exists():
        return [{"path": str(target), "error": "manifest missing"}]
    manifest = json.loads(target.read_text(encoding="utf-8"))
    errors: list[dict[str, object]] = []
    for entry in manifest.get("artifacts", []):
        rel = entry["path"]
        artifact = root / rel
        if not artifact.is_file():
            errors.append({"path": rel, "error": "artifact missing"})
            continue
        actual_size = artifact.stat().st_size
        if actual_size != entry["bytes"]:
            errors.append({
                "path": rel,
                "error": f"size mismatch (expected {entry['bytes']}, got {actual_size})",
            })
            continue
        actual_sha = sha256_file(artifact)
        if actual_sha.lower() != entry["sha256"].lower():
            errors.append({
                "path": rel,
                "error": f"sha256 mismatch (expected {entry['sha256']}, got {actual_sha})",
            })
    return errors


def find_tracked_ignored_files(root: Path) -> list[str]:
    try:
        return sorted(_git_ls_files(root, "-ci", "--exclude-standard"))
    except subprocess.CalledProcessError:
        return []


def format_report(report: dict[str, object]) -> str:
    lines = ["HomeNet OS repository hygiene check (LAB_ONLY, read-only)"]
    secrets = report["secret_findings"]
    artifacts = report["artifact_errors"]
    ignored = report["tracked_ignored_warnings"]
    lines.append(f"Secret/PII findings: {len(secrets)}")
    for item in secrets:
        source = " [index]" if item.get("source") == "index" else ""
        lines.append(f"  - {item['rule']}: {item['path']}:{item['line']}{source}")
    if not report["artifacts_skipped"]:
        lines.append(f"Artifact manifest errors: {len(artifacts)}")
        for item in artifacts:
            lines.append(f"  - {item['path']}: {item['error']}")
    lines.append(f"Tracked files matching .gitignore (warning only): {len(ignored)}")
    for rel in ignored[:25]:
        lines.append(f"  - {rel}")
    if len(ignored) > 25:
        lines.append(f"  - ... and {len(ignored) - 25} more")
    lines.append("RESULT: PASS" if report["ok"] else "RESULT: FAIL")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--skip-artifacts", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    root = args.root.resolve()
    secret_findings = scan_tracked_secrets(root) + scan_staged_secrets(root)
    artifact_errors = [] if args.skip_artifacts else verify_artifact_manifest(root)
    tracked_ignored = find_tracked_ignored_files(root)

    report = {
        "ok": not secret_findings and not artifact_errors,
        "secret_findings": secret_findings,
        "artifact_errors": artifact_errors,
        "artifacts_skipped": args.skip_artifacts,
        "tracked_ignored_warnings": tracked_ignored,
    }
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(format_report(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
