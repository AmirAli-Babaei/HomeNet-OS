"""Unit tests for hn_policy.py (Backlog B1: unified Device -> Egress policy)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_policy as pol


class PolicyModelTests(unittest.TestCase):
    def test_validation_rejects_ambiguous_or_incomplete_policies(self):
        for bad in (
            {'deviceId': 1, 'egress': 'unknown', 'onFailure': 'drop'},
            {'deviceId': 1, 'egress': 'wan', 'wanId': None, 'onFailure': 'drop'},
            {'deviceId': 1, 'egress': 'wan', 'wanId': 1, 'onFailure': 'next_tunnel'},
            {'deviceId': 1, 'egress': 'vpn', 'tunnels': [], 'onFailure': 'drop'},
            {'deviceId': 1, 'egress': 'vpn', 'tunnels': [1, 1], 'onFailure': 'next_tunnel'},
            {'deviceId': 1, 'egress': 'block', 'onFailure': 'fallback_wan'},
            {'deviceId': 1, 'egress': 'direct', 'onFailure': 'drop', 'qosKbit': 32},
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                pol.validate_policy_entry(bad)

        dup = [
            {'deviceId': 1, 'egress': 'direct', 'onFailure': 'drop'},
            {'deviceId': 1, 'egress': 'block', 'onFailure': 'drop'},
        ]
        with self.assertRaisesRegex(ValueError, '^DUPLICATE_POLICY_TARGET$'):
            pol.validate_policy_table(dup)

    def test_vpn_kill_switch_and_backup_tunnel(self):
        table = [
            {'deviceId': 1, 'egress': 'vpn', 'tunnels': [1, 2], 'onFailure': 'next_tunnel', 'qosKbit': 5000},
            {'deviceId': 2, 'egress': 'vpn', 'tunnels': [1], 'onFailure': 'drop', 'qosKbit': 0},
        ]
        self.assertEqual(pol.resolve_device_egress(1, table, healthy_wans=[1], healthy_tunnels=[1, 2])['target'], 1)
        self.assertEqual(pol.resolve_device_egress(1, table, healthy_wans=[1], healthy_tunnels=[2])['reason'], 'backup-tunnel')
        self.assertEqual(pol.resolve_device_egress(1, table, healthy_wans=[1], healthy_tunnels=[])['action'], 'block')
        self.assertEqual(pol.resolve_device_egress(2, table, healthy_wans=[1], healthy_tunnels=[])['reason'], 'vpn-down-drop')

    def test_wan_fail_closed_fallback_and_missing_policy(self):
        table = [
            {'deviceId': 1, 'egress': 'wan', 'wanId': 1, 'onFailure': 'drop'},
            {'deviceId': 2, 'egress': 'wan', 'wanId': 1, 'onFailure': 'fallback_wan'},
        ]
        self.assertEqual(pol.resolve_device_egress(1, table, healthy_wans=[2])['action'], 'block')
        self.assertEqual(pol.resolve_device_egress(2, table, healthy_wans=[2])['target'], 2)
        # Missing device policy fails closed.
        self.assertEqual(pol.resolve_device_egress(99, table, healthy_wans=[1])['reason'], 'no-policy-fail-closed')
        # Blocked flag always wins.
        self.assertEqual(pol.resolve_device_egress(2, table, healthy_wans=[1], blocked=True)['reason'], 'device-blocked')


if __name__ == '__main__':
    unittest.main()
