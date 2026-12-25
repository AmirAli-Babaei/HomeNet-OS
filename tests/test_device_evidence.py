"""Tests for scripts/check_device_evidence.py (stdlib unittest).

Run from repo root: python3 -B -m unittest discover -s tests -v
"""
import copy
import importlib.util
import json
import os
import tempfile
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REGISTER = os.path.join(REPO_ROOT, "docs", "devices",
                        "greenpacket-d5h-ea62", "EVIDENCE_REGISTER.json")

_spec = importlib.util.spec_from_file_location(
    "check_device_evidence",
    os.path.join(REPO_ROOT, "scripts", "check_device_evidence.py"))
validator = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(validator)


def load_register():
    with open(REGISTER, encoding="utf-8") as fh:
        return json.load(fh)


def make_root(register):
    """Temp repo root with an empty file for every cited source path."""
    tmp = tempfile.TemporaryDirectory()
    for fact in register["facts"]:
        for src in fact.get("sources") or []:
            path = os.path.join(tmp.name, src)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            open(path, "w").close()
    return tmp


class TestShippedRegister(unittest.TestCase):
    def test_shipped_register_is_valid(self):
        register = load_register()
        with make_root(register) as root:
            self.assertEqual(validator.validate(register, root), [])

    def test_no_gate_is_satisfied_without_confirmed_evidence(self):
        register = load_register()
        by_id = {f["id"]: f for f in register["facts"]}
        for gate in register["recovery_gates"]:
            if gate["status"] == "SATISFIED":
                self.assertTrue(any(
                    by_id[e]["status"] == "CONFIRMED"
                    for e in gate["evidence"]))


class TestRejections(unittest.TestCase):
    def setUp(self):
        self.register = load_register()
        self.tmp = make_root(self.register)
        self.root = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def errors_for(self, mutate):
        register = copy.deepcopy(self.register)
        mutate(register)
        return validator.validate(register, self.root)

    def test_duplicate_fact_id_rejected(self):
        errors = self.errors_for(
            lambda r: r["facts"].append(dict(r["facts"][0])))
        self.assertTrue(any("duplicate id" in e for e in errors), errors)

    def test_confirmed_without_source_rejected(self):
        def mutate(r):
            r["facts"][0]["status"] = "CONFIRMED"
            r["facts"][0]["sources"] = []
        errors = self.errors_for(mutate)
        self.assertTrue(any("requires at least one source" in e
                            for e in errors), errors)

    def test_unknown_status_rejected(self):
        errors = self.errors_for(
            lambda r: r["facts"][0].update(status="PROBABLY"))
        self.assertTrue(any("unknown status" in e for e in errors), errors)

    def test_missing_source_file_rejected(self):
        errors = self.errors_for(
            lambda r: r["facts"][0].update(
                sources=["docs/does/not/exist.md"]))
        self.assertTrue(any("source file not found" in e for e in errors),
                        errors)

    def test_external_source_paths_are_rejected(self):
        # A Windows separator must not allow '..' to escape the root.
        with tempfile.TemporaryDirectory() as external:
            path = os.path.join(external, 'evidence.txt')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write('outside')
            relative = os.path.relpath(path, self.root).replace('/', '\\')
            for source in (relative, 'C:outside.txt', '/outside.txt'):
                with self.subTest(source=source):
                    errors = self.errors_for(lambda r: r['facts'][0].update(sources=[source]))
                    self.assertTrue(any('repo-relative' in e for e in errors), errors)

    def test_symlink_to_external_source_is_rejected(self):
        with tempfile.TemporaryDirectory() as external:
            path = os.path.join(external, 'evidence.txt')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write('outside')
            link = os.path.join(self.root, 'outside-link.txt')
            try:
                os.symlink(path, link)
            except (OSError, NotImplementedError) as exc:
                self.skipTest('symlinks unavailable: %s' % exc)
            errors = self.errors_for(lambda r: r['facts'][0].update(sources=['outside-link.txt']))
            self.assertTrue(any('repo-relative' in e for e in errors), errors)

    def test_gate_without_next_step_rejected(self):
        errors = self.errors_for(
            lambda r: r["recovery_gates"][0].update(next_step=""))
        self.assertTrue(any("next_step" in e for e in errors), errors)

    def test_gate_with_unknown_evidence_rejected(self):
        errors = self.errors_for(
            lambda r: r["recovery_gates"][0].update(evidence=["D5H-F99"]))
        self.assertTrue(any("unknown fact id" in e for e in errors), errors)

    def test_satisfied_gate_without_confirmed_evidence_rejected(self):
        def mutate(r):
            gate = r["recovery_gates"][0]
            gate["status"] = "SATISFIED"
            gate["evidence"] = [f["id"] for f in r["facts"]
                                if f["status"] == "UNKNOWN"][:1]
        errors = self.errors_for(mutate)
        self.assertTrue(any("SATISFIED gate requires" in e for e in errors),
                        errors)


if __name__ == "__main__":
    unittest.main()
