"""Unit tests for product/gateway/core/hn_path_sim.py."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_path_sim as ps


class PathSimTests(unittest.TestCase):
    def test_full_trace_drops_on_isolation_quarantine_quota_and_vpn_outage(self):
        state = {
            'zone_policy': {'unknown_action': 'quarantine'},
            'healthy_wans': [2, 3],
            'healthy_tunnels': [],
            'wan_order': [1, 2, 3],
            'wan_mode': 'failover',
        }
        # Guest -> LAN dropped at stage 1
        r1 = ps.simulate_packet_path({'src_zone': 'guest', 'dst_zone': 'lan'}, state)
        self.assertEqual((r1['action'], r1['reason']), ('drop', 'ISOLATED_FROM_LAN'))

        # Unknown device quarantined
        r2 = ps.simulate_packet_path({'src_zone': 'lan', 'dst_zone': 'wan', 'unknown_device': True}, state)
        self.assertEqual((r2['action'], r2['reason']), ('drop', 'UNKNOWN_DEVICE_QUARANTINE'))

        # Quota exceeded
        r3 = ps.simulate_packet_path({'src_zone': 'lan', 'dst_zone': 'wan', 'quota_state': 'quota_exceeded'}, state)
        self.assertEqual((r3['action'], r3['reason']), ('drop', 'QUOTA_EXCEEDED'))

        # VPN required rule fails closed when tunnel is down
        r4 = ps.simulate_packet_path({'src_zone': 'lan', 'dst_zone': 'wan', 'matched_rule': {'action': 'vpn', 'tunnels': [1]}}, state)
        self.assertEqual((r4['action'], r4['reason']), ('drop', 'VPN_DOWN_NO_DIRECT_FALLBACK'))

    def test_failover_latency_strict_and_soft_throttle(self):
        state = {
            'healthy_wans': [2, 3],
            'wan_order': [1, 2, 3],
            'wan_mode': 'failover',
            'wan_rtt_ms': {2: 80.0, 3: 25.0},
        }
        r1 = ps.simulate_packet_path({'src_zone': 'lan', 'dst_zone': 'wan', 'quota_state': 'soft_throttle'}, state)
        self.assertEqual((r1['action'], r1['egress'], r1['throttled']), ('forward_wan', 'wan:2', True))

        state_lat = dict(state, wan_mode='latency')
        r2 = ps.simulate_packet_path({'src_zone': 'lan', 'dst_zone': 'wan'}, state_lat)
        self.assertEqual((r2['action'], r2['egress']), ('forward_wan', 'wan:3'))

        state_strict = dict(state, wan_mode='strict')
        r3 = ps.simulate_packet_path({'src_zone': 'lan', 'dst_zone': 'wan'}, state_strict)
        self.assertEqual((r3['action'], r3['reason']), ('drop', 'ALL_WANS_DOWN'))


if __name__ == '__main__':
    unittest.main()
