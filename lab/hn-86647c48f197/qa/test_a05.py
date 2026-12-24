"""LAB_ONLY real-guest tests for A05 schedule-boundary isolation.
Single live run in setUpClass; negative oracles use deep copies of one report.
"""
import copy
import unittest

import a05


class A05Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = a05.run()
        a05.check(cls.report)
        for phase in a05.PHASES:
            p = cls.report[phase]
            if p['duplicates'] != 0 or p['sent'] != p['input']:
                raise AssertionError('positive control failed in %s' % phase)

    def test_live_pass(self):
        a05.check(self.report)

    # Real leak: one message crosses the boundary undocumented.
    def test_post_boundary_leak_rejected(self):
        bad = copy.deepcopy(self.report)
        bad['post']['input'] = bad['post']['sent']
        bad['post']['denied'] = bad['post']['sent'] - 1
        bad['post']['accept'] = 1
        bad['post']['tx'] = 1
        bad['post']['peer'] = 1
        bad['post']['sink'] = 1
        with self.assertRaises(AssertionError):
            a05.check(bad)

    # Silence without a denial record: input/denied zero, sent unchanged.
    def test_post_silence_receiver_rejected(self):
        bad = copy.deepcopy(self.report)
        bad['post']['input'] = 0
        bad['post']['denied'] = 0
        with self.assertRaises(AssertionError):
            a05.check(bad)

    def test_missing_denied_key_rejected(self):
        bad = copy.deepcopy(self.report)
        del bad['post']['denied']
        with self.assertRaises(AssertionError):
            a05.check(bad)

    def test_duplicate_rejected(self):
        bad = copy.deepcopy(self.report)
        bad['post']['duplicates'] = 3
        with self.assertRaises(AssertionError):
            a05.check(bad)

    def test_early_post_phase_rejected(self):
        bad = copy.deepcopy(self.report)
        bad['first_post_ns'] = a05.EDGE - a05.MS
        with self.assertRaises(AssertionError):
            a05.check(bad)


if __name__ == '__main__':
    unittest.main()
