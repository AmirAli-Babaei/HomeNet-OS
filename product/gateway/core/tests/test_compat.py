"""The compatibility verdict must never call a missing or unknown capability present."""
from pathlib import Path
import re
import sys
import unittest

CORE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(CORE))
import hn_compat as compat

OPTIONS = sorted({o for c in compat.CAPABILITIES.values() for o in c.options})
PROGRAMS = sorted({p for c in compat.CAPABILITIES.values() for x in c.programs for p in ((x,) if isinstance(x, str) else x)})


def report(kernel='4.19.205', off=(), unknown=(), modules=(), without=(), extra=()):
    rows = [f'kernel {kernel} aarch64']
    rows += [f'{o} {"off" if o in off else "unknown" if o in unknown else "m" if o in modules else "y"}' for o in OPTIONS]
    rows += [f'{p} {"no" if p in without else "yes"}' for p in PROGRAMS]
    return '\n'.join([*rows, 'hw_nat not_loaded', 'mtk_warp not_loaded', *extra])


VENDOR = ('NF_TABLES', 'NF_TABLES_INET', 'NFT_TPROXY', 'NFT_QUOTA', 'NET_NS', 'MPTCP')  # REPORTED for the X28 kernel


class Compat(unittest.TestCase):
    def status(self, text, name):
        return compat.assess(text)['capabilities'][name]['status']

    def test_reported_x28_kernel_runs_on_fallbacks_without_bonding(self):
        got = compat.assess(report(off=(*VENDOR, 'NET_CLS_FLOWER', 'NET_SCH_CAKE')))
        self.assertEqual((got['dataplane'], got['trueBonding'], got['coreRuns'], got['blockers']), ('xtables', False, True, []))
        for name in ('nftables', 'namespaces', 'mptcp', 'cls_flower', 'cake'):
            self.assertEqual(got['capabilities'][name]['status'], 'FALLBACK_AVAILABLE', name)
            self.assertTrue(got['capabilities'][name]['fallback'])
        self.assertEqual(got['capabilities']['mptcp']['native'], 'REQUIRES_BACKPORT')
        self.assertIn('NOT bonding', got['capabilities']['mptcp']['fallback'])

    def test_unknown_is_never_present(self):
        got = compat.assess('')
        self.assertFalse(got['coreRuns'] or got['trueBonding'] or got['dataplane'])
        self.assertNotIn('SUPPORTED', {r['status'] for r in got['capabilities'].values()})
        for o in OPTIONS:
            got = compat.assess(report(unknown=[o]))
            hit = [n for n, c in compat.CAPABILITIES.items() if o in c.options]
            self.assertTrue(all(got['capabilities'][n]['status'] not in ('SUPPORTED', 'REQUIRES_MODULE') for n in hit), o)

    def test_each_missing_core_option_blocks_or_has_a_named_fallback(self):
        nf = ('NF_TABLES', 'NF_TABLES_INET', 'NFT_TPROXY', 'NFT_QUOTA')
        for name, cap in compat.CAPABILITIES.items():
            for o in cap.options:
                if cap.core:
                    got = compat.assess(report(off=(*nf, o)))
                    self.assertFalse(got['coreRuns'], o)
                    self.assertTrue(any(b.startswith(name) for b in got['blockers']), o)
        self.assertTrue(compat.assess(report('6.12.1', off=['IP_NF_MANGLE'])).get('coreRuns'), 'nftables replaces it')

    def test_modules_programs_and_offload(self):
        self.assertEqual(self.status(report(modules=['WIREGUARD']), 'wireguard'), 'REQUIRES_MODULE')
        self.assertEqual(self.status(report(off=['WIREGUARD']), 'wireguard'), 'REQUIRES_MODULE')
        self.assertEqual(self.status(report(off=['WIREGUARD'], extra=['wireguard loaded']), 'wireguard'), 'SUPPORTED')
        self.assertEqual(self.status(report(without=['wg']), 'wireguard'), 'UNSUPPORTED')
        self.assertEqual(self.status(report(without=['iptables-legacy']), 'iptables'), 'SUPPORTED')
        self.assertEqual(self.status(report(without=['iptables-legacy', 'iptables'], off=VENDOR), 'iptables'), 'UNSUPPORTED')
        for m in ('hw_nat', 'mtk_warp'):
            for value in ('loaded', 'unknown'):
                self.assertFalse(compat.assess(report().replace(f'{m} not_loaded', f'{m} {value}'))['coreRuns'], (m, value))

    def test_bonding_needs_a_new_kernel(self):
        self.assertTrue(compat.assess(report('6.12.1'))['trueBonding'])
        self.assertFalse(compat.assess(report('6.12.1', off=['MPTCP']))['trueBonding'])
        self.assertFalse(compat.assess(report('4.19.205', unknown=['MPTCP']))['trueBonding'])

    def test_preflight_script_and_setup_ask_for_everything(self):
        script = (CORE / 'hn-preflight.sh').read_text(encoding='utf-8')
        words = set(re.findall(r'[A-Za-z0-9_-]+', script))
        self.assertEqual([x for x in (*OPTIONS, *PROGRAMS) if x not in words], [])
        needed = re.search(r'split\("([A-Z0-9_ ]+)", k', (CORE / 'openwrt' / 'homenet-setup').read_text(encoding='utf-8'))[1].split()
        wanted = {o for c in compat.CAPABILITIES.values() if c.core for o in c.options} | {'NET_CLS_U32'}
        self.assertEqual(set(needed), wanted, 'the gate on the router and this matrix must agree, in both directions')

    def test_switched_on_in_an_old_kernel_is_not_the_whole_feature(self):
        # The options of 4.19 say y while it refuses NAT in an inet table (measured in lab/kernel419).
        got = compat.assess(report('4.19.205'))
        self.assertEqual((got['capabilities']['nftables']['status'], got['dataplane'], got['coreRuns']), ('FALLBACK_AVAILABLE', 'xtables', True))
        self.assertFalse(compat.assess(report('4.19.205', without=['iptables-legacy', 'iptables']))['coreRuns'])

    def test_the_wanted_dataplane_must_be_there_itself(self):
        only_nft = report('6.12.1', without=['iptables-legacy', 'iptables'])
        self.assertTrue(compat.assess(only_nft)['coreRuns'])
        got = compat.assess(only_nft, 'xtables')
        self.assertFalse(got['coreRuns'])
        self.assertIn('iptables: UNSUPPORTED', got['blockers'])
        self.assertFalse(compat.assess(report('4.19.205'), 'nftables')['coreRuns'])


if __name__ == '__main__':
    unittest.main()
