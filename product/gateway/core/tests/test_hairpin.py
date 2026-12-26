"""Hairpin NAT: who gets the rules, in both engines. The packets are checked in the lab."""
import dataclasses
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_config
import hn_render
import hn_xtables
from hn_platform import LAB
from test_core import base

FORWARD = {'wan': 1, 'protocol': 'tcp', 'port': 8080, 'device': 1, 'toPort': 80}


def rules(platform=LAB, alive=(1, 2, 3), up=(), forward=None, **kw):
    """Every hairpin rule of both engines."""
    c = base(**kw)
    c['firewall'] = {'blocks': [], 'forwards': [{**FORWARD, **(forward or {})}]}
    c, profiles = hn_config.validate(c), {1: {'type': 'wireguard'}}
    args = (list(alive), list(up), profiles, lambda *_: 0, 12)
    nft = [x.strip() for x in hn_render.nft(c, *args, platform).splitlines() if 'hairpin' in x or 'ip daddr 10.101.1.1 ' in x]
    xt = [r for t in hn_xtables.tables(4, c, *args, {}, platform).values() for rows in t.values() for r in rows if '-o hnlan -d ' in r and '-i hnlan' in r or '-d 10.101.1.1' in r]
    return nft, xt, hn_xtables.tables(6, c, *args, {}, platform)


class Hairpin(unittest.TestCase):
    def test_both_engines_open_it_for_the_own_network_only(self):
        nft, xt, six = rules()
        self.assertIn('iifname "hnlan" ip daddr 10.101.1.1 tcp dport 8080 dnat ip to 10.200.0.10:80', nft)
        self.assertIn('-i hnlan -d 10.101.1.1 -p tcp --dport 8080 -j DNAT --to-destination 10.200.0.10:80', xt)
        self.assertFalse([x for x in (*nft, *xt) if 'hnguest' in x])
        self.assertNotIn('--dport 8080', str(six))

    def test_no_hairpin_where_there_is_no_forward(self):
        for name, kw in {'blocked': {'blocked': True}, 'wan down': {'alive': (2, 3)}}.items():
            with self.subTest(name):
                c = dict(kw)
                if c.pop('blocked', None):
                    c['devices'] = [{**base()['devices'][0], 'blocked': True}]
                self.assertEqual(rules(**c)[:2], ([], []))

    def test_no_hairpin_without_an_address_or_a_network(self):
        gone = dataclasses.replace(LAB, wans=(dataclasses.replace(LAB.wans[0], addr4=None), *LAB.wans[1:]))
        self.assertEqual(rules(gone)[:2], ([], []))

    def test_dns_enforcement_comes_first(self):
        c = base()
        c['firewall'] = {'blocks': [], 'forwards': [{**FORWARD, 'protocol': 'udp', 'port': 53}]}
        c = hn_config.validate(c)
        args = ([1, 2, 3], [], {}, lambda *_: 0, 12)
        nft = hn_render.nft(c, *args, LAB)
        self.assertLess(nft.index('redirect to :53'), nft.index('ip daddr 10.101.1.1 '))
        rows = hn_xtables.tables(4, c, *args, {}, LAB)['nat']['HN_DNAT']
        self.assertLess(rows.index('-i hnlan -p udp --dport 53 -j REDIRECT --to-ports 53'), next(n for n, r in enumerate(rows) if '-d 10.101.1.1' in r))

    def test_replies_need_an_established_translated_connection(self):
        c = base()
        c['firewall'] = {'blocks': [], 'forwards': [dict(FORWARD)]}
        rows = hn_xtables.tables(4, hn_config.validate(c), [1, 2, 3], [], {}, lambda *_: 0, 12, {}, LAB)['filter']['HN_FWD']
        same = [r for r in rows if '-i hnlan -o hnlan' in r]
        self.assertEqual(same, ['-i hnlan -o hnlan -d 10.200.0.10 -p tcp --dport 80 -m conntrack --ctstate DNAT -j ACCEPT',
                                '-i hnlan -o hnlan -m conntrack --ctstate RELATED,ESTABLISHED -m conntrack --ctstate DNAT -j ACCEPT'])


if __name__ == '__main__':
    unittest.main()
