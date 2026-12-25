"""Unit tests for hn_time_ipv6.py (Backlog B22 & B23)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_time_ipv6 as m

FLOOR = 1_760_000_000  # 2025-10-09 UTC


class TimeIpv6ObsTests(unittest.TestCase):
    def test_ipv6_three_mode_allowlist(self):
        for ok in ('disabled', 'slaac_ula', 'dual_stack_pd'):
            self.assertEqual(m.validate_ipv6_mode(ok), ok)
        for bad in ('auto', 'nat66', 'relay', None, ''):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, '^INVALID_IPV6_MODE$'):
                m.validate_ipv6_mode(bad)

    def test_clock_gate_fails_closed(self):
        self.assertEqual(m.assess_clock_trust(1000, min_valid_epoch_s=FLOOR)['tlsAllowed'], False)
        self.assertEqual(m.assess_clock_trust(FLOOR + 10, min_valid_epoch_s=FLOOR, drift_s=90.0)['reason'], 'excessive-drift')
        self.assertEqual(m.assess_clock_trust(float('nan'), min_valid_epoch_s=FLOOR)['reason'], 'invalid-clock')
        self.assertEqual(m.assess_clock_trust(FLOOR + 10, min_valid_epoch_s=FLOOR, nts_verified=True), {
            'trusted': True, 'tlsAllowed': True, 'source': 'nts', 'reason': 'ok',
        })

    def test_local_observability_schema_blocks_secrets_and_pii(self):
        ev = m.sanitize_local_event({'ts': FLOOR, 'event': 'wan_state_change', 'wanId': 1, 'state': 'healthy', 'rttMs': 18.5})
        self.assertEqual(ev['state'], 'healthy')
        for bad in (
            {'ts': FLOOR, 'event': 'wan_state_change', 'imei': '123456789012345'},
            {'ts': FLOOR, 'event': 'wan_state_change', 'url': 'https://secret.example'},
            {'ts': FLOOR, 'event': 'unknown_event'},
            {'ts': FLOOR, 'event': 'wan_state_change', 'extra': 1},
            {'ts': -1, 'event': 'service_start'},
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                m.sanitize_local_event(bad)


if __name__ == '__main__':
    unittest.main()
