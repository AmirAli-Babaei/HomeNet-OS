"""Unit tests for product/gateway/core/hn_guest_policy.py (Backlog B11)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_guest_policy as gp


class GuestPolicyTests(unittest.TestCase):
    def test_defaults_isolate_guest_iot_and_quarantine(self):
        p = gp.validate_zone_policy({})
        self.assertEqual(p['unknown_action'], 'quarantine')
        self.assertFalse(p['allow_guest_to_lan'])
        self.assertFalse(p['allow_iot_to_lan'])
        self.assertFalse(gp.evaluate_zone_access(p, 'guest', 'lan')['allow'])
        self.assertFalse(gp.evaluate_zone_access(p, 'iot', 'lan')['allow'])
        self.assertFalse(gp.evaluate_zone_access(p, 'guest', 'guest')['allow'])
        self.assertFalse(gp.evaluate_zone_access(p, 'iot', 'iot')['allow'])
        self.assertFalse(gp.evaluate_zone_access(p, 'guest', 'iot')['allow'])
        self.assertFalse(gp.evaluate_zone_access(p, 'guest', 'router', dst_port=443, protocol='tcp')['allow'])
        self.assertTrue(gp.evaluate_zone_access(p, 'guest', 'router', dst_port=53, protocol='udp')['allow'])
        self.assertTrue(gp.evaluate_zone_access(p, 'guest', 'wan')['allow'])
        self.assertFalse(gp.evaluate_zone_access(p, 'quarantine', 'wan')['allow'])
        self.assertTrue(gp.evaluate_zone_access(p, 'quarantine', 'router', dst_port=67, protocol='udp')['allow'])

    def test_rejects_lan_leak_overlap_and_bad_allowlist(self):
        with self.assertRaisesRegex(ValueError, 'ZONE_ISOLATION_VIOLATION'):
            gp.validate_zone_policy({'allow_guest_to_lan': True})
        with self.assertRaisesRegex(ValueError, 'OVERLAPPING_ZONE_SUBNET'):
            gp.validate_zone_policy({'lan_cidr': '10.200.0.0/24', 'guest_cidr': '10.200.0.128/25'})
        with self.assertRaisesRegex(ValueError, 'DUPLICATE_ZONE_INTERFACE'):
            gp.validate_zone_policy({'lan_if': 'br0', 'guest_if': 'br0'})
        with self.assertRaisesRegex(ValueError, 'INVALID_CAPTIVE_ENTRY'):
            gp.validate_zone_policy({'captive_allowlist': ['http://evil.example/x']})

    def test_renders_deterministic_nft_fragment(self):
        text = gp.render_zone_nft_fragment({'captive_allowlist': ['portal.example.ir']})
        self.assertIn('table inet hn_zones', text)
        self.assertIn('zone_no_lan', text)
        self.assertIn('zone_mgmt_block', text)
        self.assertIn('guest_client_isolate', text)
        self.assertIn('iot_client_isolate', text)


if __name__ == '__main__':
    unittest.main()
