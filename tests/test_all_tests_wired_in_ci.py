"""CI guard: fail if any product/ or tests/ unit test file is orphaned from ci.yml."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
CI_FILE = ROOT / '.github' / 'workflows' / 'ci.yml'


class AllTestsWiredInCiTests(unittest.TestCase):
    def setUp(self):
        self.ci_text = CI_FILE.read_text(encoding='utf-8')

    def test_all_node_tests_under_product_are_wired(self):
        missing = []
        for path in sorted((ROOT / 'product').rglob('*.test.cjs')):
            rel = path.relative_to(ROOT).as_posix()
            if rel not in self.ci_text:
                missing.append(rel)
        self.assertEqual(missing, [], f'Node test files not referenced in ci.yml: {missing}')

    def test_all_python_tests_under_tests_and_product_are_wired(self):
        missing = []
        # product/gateway/core/tests/*.py is auto-discovered by unittest discover
        discovered_dir = ROOT / 'product' / 'gateway' / 'core' / 'tests'
        self.assertIn('unittest discover -s product/gateway/core/tests', self.ci_text)
        candidates = list((ROOT / 'tests').rglob('test_*.py')) + list((ROOT / 'product').rglob('test_*.py'))
        for path in sorted(candidates):
            if path.parent == discovered_dir:
                continue
            rel = path.relative_to(ROOT).as_posix()
            if rel not in self.ci_text:
                missing.append(rel)
        self.assertEqual(missing, [], f'Python test files not referenced in ci.yml: {missing}')


if __name__ == '__main__':
    unittest.main()
