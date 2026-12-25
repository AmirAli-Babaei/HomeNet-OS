"""Unit tests for hn_autorate.py (adaptive 5G/LTE CAKE controller)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hn_autorate import CakeAutorate


class AutorateTests(unittest.TestCase):
    def test_shrinks_under_bufferbloat_and_grows_when_clean(self):
        c = CakeAutorate(min_kbit=5000, max_kbit=50000, initial_kbit=20000, delay_threshold_ms=20.0)
        self.assertEqual(c.step(rtt_ms=25.0, load_kbit=1000)['action'], 'hold')
        # Bufferbloat under load: RTT jumps from 25 to 95 ms -> shrink
        s1 = c.step(rtt_ms=95.0, load_kbit=15000)
        self.assertEqual(s1['action'], 'shrink')
        self.assertEqual(s1['rateKbit'], 16000)
        # Clean high load: RTT stays near baseline -> cautious grow
        s2 = c.step(rtt_ms=26.0, load_kbit=12000)
        self.assertEqual(s2['action'], 'grow')
        self.assertGreater(s2['rateKbit'], 16000)

    def test_clamps_bounds_and_refuses_when_offload_active(self):
        c = CakeAutorate(min_kbit=1000, max_kbit=1200, initial_kbit=1050)
        c.step(rtt_ms=20.0, load_kbit=0)  # establish idle baseline
        for _ in range(5):
            r = c.step(rtt_ms=200.0, load_kbit=1000)
        self.assertEqual(r['rateKbit'], 1000)
        for _ in range(5):
            r = c.step(rtt_ms=10.0, load_kbit=1000)
        self.assertEqual(r['rateKbit'], 1200)

        off = CakeAutorate(min_kbit=1000, max_kbit=5000, offload_active=True)
        self.assertEqual(off.step(rtt_ms=200.0, load_kbit=4000)['action'], 'disabled_offload_conflict')

    def test_ignores_invalid_metrics(self):
        c = CakeAutorate(min_kbit=1000, max_kbit=5000, initial_kbit=2000)
        self.assertEqual(c.step(rtt_ms=float('nan'), load_kbit=1000)['action'], 'ignored_invalid_rtt')
        self.assertEqual(c.step(rtt_ms=20.0, load_kbit=-1)['action'], 'ignored_invalid_load')
        self.assertEqual(c.rate_kbit, 2000)


if __name__ == '__main__':
    unittest.main()
