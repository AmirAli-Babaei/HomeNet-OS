"""Unit tests for hn_ab_state.py (Backlog B24: A/B state machine & kmod checker)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_ab_state as ab

SAMPLE_PREFLIGHT = """
kernel                       4.19.205 aarch64
NF_TABLES                    off
IP_NF_MANGLE                 y
NETFILTER_XT_CONNMARK        m
WIREGUARD                    unknown
hw_nat                       loaded
mtk_warp                     not_loaded
"""


class ABStateAndKmodTests(unittest.TestCase):
    def test_ab_happy_path_and_strict_guards(self):
        sm = ab.ABSlotStateMachine(active='a', state_a='good', state_b='unverified', max_tries=2)
        with self.assertRaisesRegex(ValueError, '^NOT_IN_TESTING_STATE$'):
            sm.mark_good(health_checks_passed=True)
        sm.stage_candidate('b')
        sm.boot_candidate('b')
        with self.assertRaisesRegex(ValueError, '^HEALTH_CHECKS_REQUIRED$'):
            sm.mark_good(health_checks_passed=False)
        snap = sm.mark_good(health_checks_passed=True)
        self.assertEqual((snap['active'], snap['slots']['b']), ('b', 'good'))

    def test_ab_exhausted_tries_and_explicit_rollback(self):
        sm = ab.ABSlotStateMachine(active='a', state_a='good', state_b='unverified', max_tries=2)
        sm.boot_candidate('b')
        sm.boot_candidate('b')
        snap = sm.boot_candidate('b')  # 3rd try exceeds max_tries=2 -> auto-fallback to A
        self.assertEqual((snap['active'], snap['slots']['b']), ('a', 'failed'))

        sm.stage_candidate('b')
        sm.boot_candidate('b')
        rb = sm.mark_failed_and_rollback()
        self.assertEqual((rb['active'], rb['slots']['b']), ('a', 'failed'))

    def test_preflight_kmod_checker(self):
        kv = ab.parse_preflight_output(SAMPLE_PREFLIGHT)
        res = ab.check_required_options(kv, ('IP_NF_MANGLE', 'NETFILTER_XT_CONNMARK', 'NF_TABLES', 'WIREGUARD'))
        self.assertFalse(res['ok'])
        self.assertEqual(res['missing'], ['NF_TABLES'])
        self.assertEqual(res['unknown'], ['WIREGUARD'])
        self.assertEqual(res['offloadWarnings'], ['hw_nat:loaded-conflicts-with-sqm-and-quota'])
        self.assertTrue(ab.check_required_options(kv, ('IP_NF_MANGLE', 'NETFILTER_XT_CONNMARK'))['ok'])


if __name__ == '__main__':
    unittest.main()
