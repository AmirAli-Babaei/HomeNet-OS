"""Unit tests for product/gateway/core/check_nft_syntax.py (runs without nft binary)."""
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check_nft_syntax as check  # noqa: E402


class CheckNftSyntaxTests(unittest.TestCase):
    def test_fixtures_render_all_key_security_and_routing_branches(self) -> None:
        fixtures = dict(check.build_fixtures())
        self.assertEqual(
            set(fixtures),
            {'global_vpn_up_mixed', 'global_vpn_down_killswitch', 'weighted_multi_wan', 'block_unknown_no_wan'},
        )
        up = fixtures['global_vpn_up_mixed']
        self.assertIn('link_local_egress', up)
        self.assertIn('ct status dnat meta l4proto { tcp, udp } th dport 5301-5308 accept', up)
        self.assertIn('tproxy ip to 127.0.0.1:12342', up)
        self.assertIn('redirect to :5301', up)
        self.assertIn('quota d1_day', up)
        self.assertIn('comment "schedule"', fixtures['global_vpn_down_killswitch'])
        self.assertIn('comment "vpn_dns_down_unknown"', fixtures['global_vpn_down_killswitch'])
        self.assertIn('numgen random mod', fixtures['weighted_multi_wan'])
        self.assertIn('comment "no_wan"', fixtures['block_unknown_no_wan'])
        self.assertIn('comment "unknown4"', fixtures['block_unknown_no_wan'])
        self.assertIn('comment "unknown6"', fixtures['block_unknown_no_wan'])

    def test_run_nft_requires_negative_control_failure(self) -> None:
        def ok_runner(cmd, text):
            rc = 1 if 'hn_neg_ctrl' in text else 0
            return subprocess.CompletedProcess(cmd, rc, '', 'syntax error' if rc else '')

        ok, msgs = check.check_all(run_nft=True, runner=ok_runner)
        self.assertTrue(ok)
        self.assertTrue(any('PASS negative_control' in m for m in msgs))

        def broken_neg_runner(cmd, _text):
            return subprocess.CompletedProcess(cmd, 0, '', '')

        ok, msgs = check.check_all(run_nft=True, runner=broken_neg_runner)
        self.assertFalse(ok)
        self.assertTrue(any('FAIL negative_control' in m for m in msgs))

    def test_run_nft_fails_on_invalid_fixture(self) -> None:
        def fail_first(cmd, text):
            bad = 'hn_neg_ctrl' in text or 'tproxy' in text
            return subprocess.CompletedProcess(cmd, 1 if bad else 0, '', 'err' if bad else '')

        ok, msgs = check.check_all(run_nft=True, runner=fail_first)
        self.assertFalse(ok)
        self.assertTrue(any('FAIL global_vpn_up_mixed' in m for m in msgs))


if __name__ == '__main__':
    unittest.main()
