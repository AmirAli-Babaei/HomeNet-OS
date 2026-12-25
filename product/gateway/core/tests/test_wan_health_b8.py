"""Unit tests for hn_wan_health.py (Backlog B8: k-of-n, anti-flap, link vs internet)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hn_wan_health import WanHealthMonitor, select_active_wan


class WanHealthTests(unittest.TestCase):
    def test_short_flap_does_not_fail_over(self):
        m = WanHealthMonitor(window=5, up_threshold=4, down_threshold=3, cooldown_rounds=3)
        for _ in range(5):
            r = m.observe(True, True, 20.0)
        self.assertEqual((r['state'], r['usable'], r['switches']), ('healthy', True, 0))

        # Single drop: degraded, still usable, zero switches.
        r1 = m.observe(True, False, None)
        self.assertEqual((r1['state'], r1['usable'], r1['switches']), ('degraded', True, 0))
        # Recovery right away: stays usable, zero switches.
        r2 = m.observe(True, True, 22.0)
        self.assertEqual((r2['state'], r2['usable'], r2['switches']), ('healthy', True, 0))

    def test_sustained_outage_switches_exactly_once_and_separates_link_state(self):
        m = WanHealthMonitor(window=5, up_threshold=4, down_threshold=3, cooldown_rounds=3)
        m.observe(True, True, 18.0)
        for _ in range(5):
            r = m.observe(True, False, None)
        self.assertEqual(r['state'], 'link_only_no_internet')
        self.assertFalse(r['usable'])
        self.assertEqual(r['switches'], 1)

        # Link actually drops while still unusable -> state='down', still only 1 switch.
        r_down = m.observe(False, False, None)
        self.assertEqual((r_down['state'], r_down['usable'], r_down['switches']), ('down', False, 1))

    def test_recovery_requires_k_of_n_and_cooldown(self):
        m = WanHealthMonitor(window=5, up_threshold=4, down_threshold=3, cooldown_rounds=2)
        m.observe(True, True, 15.0)
        for _ in range(3):
            m.observe(True, False, None)
        self.assertFalse(m.usable)
        # First 3 good samples stay recovering until threshold 4 is reached.
        for _ in range(3):
            r = m.observe(True, True, 16.0)
            self.assertEqual(r['state'], 'recovering')
            self.assertFalse(r['usable'])
        r4 = m.observe(True, True, 16.0)
        self.assertEqual((r4['state'], r4['usable'], r4['switches']), ('healthy', True, 2))

    def test_select_active_wan_follows_priority_order(self):
        w1 = WanHealthMonitor(window=3, up_threshold=2, down_threshold=2, cooldown_rounds=1)
        w2 = WanHealthMonitor(window=3, up_threshold=2, down_threshold=2, cooldown_rounds=1)
        w1.observe(True, False, None)
        w2.observe(True, True, 30.0)
        self.assertEqual(select_active_wan([1, 2, 3], {1: w1, 2: w2}), 2)
        w2.observe(False, False, None)
        w2.observe(False, False, None)
        self.assertIsNone(select_active_wan([1, 2], {1: w1, 2: w2}))

    def test_invalid_inputs_rejected(self):
        with self.assertRaisesRegex(ValueError, '^INVALID_HEALTH_PARAMS$'):
            WanHealthMonitor(window=3, up_threshold=4)
        m = WanHealthMonitor()
        with self.assertRaisesRegex(ValueError, '^INVALID_SAMPLE$'):
            m.observe(1, True)
        # Corrupt RTT ignored safely
        r = m.observe(True, True, float('nan'))
        self.assertIsNone(r['rttMs'])


if __name__ == '__main__':
    unittest.main()
