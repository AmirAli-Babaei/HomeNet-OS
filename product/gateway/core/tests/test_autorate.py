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

    def busy(self, c, rtt, share=1.0, **kw):
        return c.step(rtt_ms=rtt, load_kbit=c.rate_kbit * share, **kw)

    def test_the_minimum_is_not_taken_for_the_capacity(self):
        # 2 Mbit carried while something waited. At the minimum of 1 Mbit the queue drains; then back, not 15 samples later.
        c = CakeAutorate(min_kbit=1000, max_kbit=10000, initial_kbit=5000, hold_rounds=15)
        c.step(rtt_ms=30, load_kbit=0)
        for _ in range(4):
            c.step(rtt_ms=800, load_kbit=2000)
        self.assertLess(c.rate_kbit, 1500)
        self.busy(c, 32)
        self.assertEqual(c.rate_kbit, 1900)
        for _ in range(3):
            self.assertLessEqual(self.busy(c, 32)['rateKbit'], 2000, 'held just below what filled the queue')

    def test_one_late_answer_costs_one_sample(self):
        c = CakeAutorate(min_kbit=1000, max_kbit=10000, initial_kbit=9000, hold_rounds=15)
        c.step(rtt_ms=30, load_kbit=0)
        for _ in range(5):
            self.busy(c, 200)
            self.busy(c, 31)
            for _ in range(12):
                self.busy(c, 31)
        self.assertGreater(c.rate_kbit, 7500)

    def test_a_known_capacity_is_tested_ever_more_rarely(self):
        c, waits = CakeAutorate(min_kbit=1000, max_kbit=20000, initial_kbit=10000, hold_rounds=16), []
        c.step(rtt_ms=30, load_kbit=0)
        for _ in range(4):
            n = 0
            while c.rate_kbit <= 10000:
                self.busy(c, 31)
                n += 1
            waits.append(n)
            self.busy(c, 120)
            self.busy(c, 31)
        self.assertEqual(waits, sorted(waits), waits)
        self.assertGreater(waits[-1], 2 * waits[1], waits)

    def test_queue_of_the_other_direction_changes_nothing(self):
        c = CakeAutorate(min_kbit=1000, max_kbit=10000, initial_kbit=8000)
        c.step(rtt_ms=30, load_kbit=0)
        r = self.busy(c, 900, mine=False)
        self.assertEqual((r['action'], r['rateKbit']), ('other_direction', 8000))


if __name__ == '__main__':
    unittest.main()
