#!/usr/bin/env python3
"""Unit tests for HNET-06 repository verification and hygiene scripts."""
from __future__ import annotations

import hashlib
import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import check_repo_hygiene as hygiene  # noqa: E402
import verify_kit  # noqa: E402


def _seed_required(root: Path) -> None:
    for rel in verify_kit.REQUIRED:
        target = root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("ok\n", encoding="utf-8")


class VerifyKitTests(unittest.TestCase):
    def test_clean_clone_without_local_codex_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_required(root)
            errors, info = verify_kit.validate_kit(root)
            self.assertEqual(errors, [])
            self.assertIn("absent", str(info["codex_config"]))
            self.assertEqual(info["agents"], 0)

    def test_missing_required_file_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_required(root)
            (root / "AGENTS.md").unlink()
            errors, _ = verify_kit.validate_kit(root)
            self.assertTrue(any("AGENTS.md" in e for e in errors))

    def test_present_valid_and_invalid_codex_toml(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_required(root)
            cfg = root / ".codex" / "config.toml"
            cfg.parent.mkdir(parents=True)
            cfg.write_text('model = "test"\n', encoding="utf-8")
            agent = root / ".codex" / "agents" / "reviewer.toml"
            agent.parent.mkdir(parents=True)
            agent.write_text(
                'name = "r"\ndescription = "d"\ndeveloper_instructions = "i"\n',
                encoding="utf-8",
            )
            errors, info = verify_kit.validate_kit(root)
            self.assertEqual(errors, [])
            self.assertEqual(info["codex_config"], "validated")
            self.assertEqual(info["agents"], 1)

            cfg.write_text("broken = [\n", encoding="utf-8")
            errors, _ = verify_kit.validate_kit(root)
            self.assertTrue(any("Invalid TOML config" in e for e in errors))

            cfg.write_text('ok = true\n', encoding="utf-8")
            agent.write_text('name = "only-name"\n', encoding="utf-8")
            errors, _ = verify_kit.validate_kit(root)
            self.assertTrue(any("missing description" in e for e in errors))

    def test_skill_frontmatter_lf_and_crlf(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_required(root)
            s1 = root / ".agents" / "skills" / "crlf-skill" / "SKILL.md"
            s1.parent.mkdir(parents=True)
            s1.write_bytes(b"---\r\nname: a\r\ndescription: b\r\n---\r\nbody\r\n")
            s2 = root / ".agents" / "skills" / "lf-skill" / "SKILL.md"
            s2.parent.mkdir(parents=True)
            s2.write_bytes(b"---\nname: c\ndescription: d\n---\nbody\n")
            errors, info = verify_kit.validate_kit(root)
            self.assertEqual(errors, [])
            self.assertEqual(info["skills"], 2)

            s2.write_text("no frontmatter\n", encoding="utf-8")
            errors, _ = verify_kit.validate_kit(root)
            self.assertTrue(any("missing YAML frontmatter" in e for e in errors))


class HygieneTests(unittest.TestCase):
    def test_scans_staged_content_when_worktree_is_cleaned(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            name = 'گزارش.json'
            fake_password = 'Secret' + 'Value987'
            path = root / name
            path.write_text(json.dumps({'password': fake_password}), encoding='utf-8')
            subprocess.run(['git', '-C', str(root), 'add', '--', name], check=True)
            path.write_text('{}', encoding='utf-8')
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                result = hygiene.main(['--root', str(root), '--skip-artifacts', '--json'])
            report = json.loads(output.getvalue())
            self.assertEqual(result, 1)
            self.assertTrue(any(f['path'] == name and f['rule'] == 'password_field'
                                and f.get('source') == 'index' for f in report['secret_findings']))
            self.assertNotIn(fake_password, output.getvalue())

    def test_scans_tracked_unicode_filename(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            name = 'گزارش.json'
            fake_password = 'Secret' + 'Value987'
            (root / name).write_text(json.dumps({'password': fake_password}), encoding='utf-8')
            subprocess.run(['git', '-C', str(root), 'add', '--', name], check=True)
            findings = hygiene.scan_tracked_secrets(root)
            self.assertTrue(any(f['path'] == name and f['rule'] == 'password_field' for f in findings), findings)

    def test_secret_scanner_detects_synthetic_patterns_without_leaking_values(self) -> None:
        # Construct synthetic test fixtures dynamically so this file stays clean.
        fake_gh = "gh" + "p_" + ("A" * 36)
        fake_key = "-----BEGIN " + "PRIVATE KEY-----"
        fake_imei = "12345" + "67890" + "12345"
        fake_serial = "AB" + "987654321"
        fake_pass = "MySecret" + "Value123"
        sample = "\n".join([
            fake_key,
            fake_gh,
            json.dumps({"imei": fake_imei}),
            json.dumps({"SerialNumber": fake_serial}),
            json.dumps({"password": fake_pass}),
        ])
        findings = hygiene.scan_text_for_secrets(sample, "synthetic.json")
        rules = {f["rule"] for f in findings}
        self.assertEqual(
            rules,
            {"private_key_header", "github_token", "imei_field", "serial_field", "password_field"},
        )
        rendered = hygiene.format_report({
            "ok": False,
            "secret_findings": findings,
            "artifact_errors": [],
            "artifacts_skipped": True,
            "tracked_ignored_warnings": [],
        })
        for secret in (fake_gh, fake_imei, fake_serial, fake_pass):
            self.assertNotIn(secret, rendered)

    def test_schema_types_and_placeholders_are_not_flagged(self) -> None:
        sample = json.dumps({
            "SerialNumber": "string",
            "password": "REDACTED",
            "session_id": "example_value",
            "auth_token": "00000000",
        })
        self.assertEqual(hygiene.scan_text_for_secrets(sample, "schema.json"), [])

    def test_artifact_manifest_validation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            blob = root / "sample.bin"
            payload = b"homenet-artifact-check"
            blob.write_bytes(payload)
            digest = hashlib.sha256(payload).hexdigest()
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps({
                "artifacts": [{"path": "sample.bin", "bytes": len(payload), "sha256": digest}]
            }), encoding="utf-8")
            self.assertEqual(hygiene.verify_artifact_manifest(root, manifest), [])

            blob.write_bytes(b"homenet-artifact-TAMPR")
            errs = hygiene.verify_artifact_manifest(root, manifest)
            self.assertEqual(len(errs), 1)
            self.assertIn("sha256 mismatch", errs[0]["error"])

            blob.write_bytes(b"short")
            errs = hygiene.verify_artifact_manifest(root, manifest)
            self.assertIn("size mismatch", errs[0]["error"])

            blob.unlink()
            errs = hygiene.verify_artifact_manifest(root, manifest)
            self.assertIn("artifact missing", errs[0]["error"])


if __name__ == "__main__":
    unittest.main()
