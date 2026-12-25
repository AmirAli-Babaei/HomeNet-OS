"""Unit tests for scripts/generate_sbom.py."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'scripts'))
import generate_sbom as sbom


class SbomTests(unittest.TestCase):
    def test_sbom_is_deterministic_and_tracks_license_boundaries(self):
        s1 = sbom.build_sbom(ROOT)
        s2 = sbom.build_sbom(ROOT)
        self.assertEqual(s1, s2)
        self.assertEqual(s1['bomFormat'], 'CycloneDX')
        self.assertEqual(s1['specVersion'], '1.5')

        names = {c['name'] for c in s1['components']}
        self.assertIn('scripts/generate_sbom.py', names)
        self.assertIn('mwan4', names)
        self.assertIn('Xray-core', names)
        self.assertIn('sing-box', names)

        mwan4 = next(c for c in s1['components'] if c['name'] == 'mwan4')
        self.assertEqual(mwan4['licenses'][0]['license']['id'], 'AGPL-3.0-only')
        props = {p['name']: p['value'] for p in mwan4['properties']}
        self.assertEqual(props['homenet:boundary'], 'strict-isolation-no-copy')
        self.assertEqual(props['homenet:vendored'], 'false')


if __name__ == '__main__':
    unittest.main()
