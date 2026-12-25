"""Unit tests for product/gateway/core/check_xtables_syntax.py (runs without iptables)."""
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check_xtables_syntax as check  # noqa: E402


class CheckXtablesSyntaxTests(unittest.TestCase):
    def test_fixtures_cover_both_families_and_balanced_tables(self) -> None:
        fixtures = check.build_fixtures()
        self.assertEqual(len(fixtures), 8)
        by_name = {name: text for name, _fam, text, _q in fixtures}
        self.assertIn('HN_DNS_DOWN', by_name['global_vpn_down_killswitch_v4'])
        self.assertIn('HN_DNS_DOWN', by_name['global_vpn_down_killswitch_v6'])
        self.assertIn('HN_DNS_GLOBAL', by_name['global_vpn_up_mixed_v4'])
        self.assertIn('-m conntrack --ctstate DNAT -p udp --dport 5301:5308 -j ACCEPT', by_name['global_vpn_up_mixed_v4'])
        self.assertIn('-s fe80::/10 -j DROP', by_name['global_vpn_up_mixed_v6'])
        for name, text in by_name.items():
            self.assertEqual(check._structure_errors(name, text), [])

    def test_run_iptables_checks_negative_control_and_cleans_netns(self) -> None:
        calls = []

        def fake_runner(args, stdin_text=None):
            calls.append(args)
            if stdin_text and '--not-a-real-flag' in stdin_text:
                return subprocess.CompletedProcess(args, 2, '', 'bad arg')
            return subprocess.CompletedProcess(args, 0, '', '')

        ok, msgs = check.check_all(run_iptables=True, runner=fake_runner)
        self.assertTrue(ok)
        self.assertTrue(any('PASS negative_control' in m for m in msgs))
        self.assertEqual(calls[0][:4], ['ip', 'netns', 'add', check.NETNS])
        self.assertEqual(calls[-1][:4], ['ip', 'netns', 'del', check.NETNS])

        def broken_neg(args, _stdin_text=None):
            return subprocess.CompletedProcess(args, 0, '', '')

        ok, msgs = check.check_all(run_iptables=True, runner=broken_neg)
        self.assertFalse(ok)
        self.assertTrue(any('FAIL negative_control' in m for m in msgs))


if __name__ == '__main__':
    unittest.main()
