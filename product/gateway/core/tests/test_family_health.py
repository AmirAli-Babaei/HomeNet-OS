"""IPv4 and IPv6 of one uplink fail, return and move on their own. The packets are checked in the lab."""
import copy
import dataclasses
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_config
import hn_core
import hn_openwrt
import hn_render
import hn_xtables
from hn_platform import LAB
from test_backend import Controller
from test_core import only_own
from test_openwrt_wan_pair import DUMP

SIX = {'w1v6': 11, 'w2v6': 21, 'w3v6': 31}


class Families(Controller):
    def setUp(self):
        super().setUp()
        self.rtt.update(SIX)
        self.ticks(2)
        self.assertEqual((self.core.alive, self.core.alive6), ([1, 2, 3], [1, 2, 3]))

    def ticks(self, n):
        for _ in range(n):
            self.core.tick()

    def deleted(self):
        return [a[1:] for a, _t in self.k.log if a[:2] == ['conntrack', '-D']]

    def test_every_combination_uses_what_works(self):
        for four in (True, False):
            for six in (True, False):
                with self.subTest(four=four, six=six):
                    self.rtt.update(w1=10 if four else None, w1v6=11 if six else None)
                    self.ticks(3)
                    self.assertEqual((1 in self.core.alive, 1 in self.core.alive6), (four, six))
                    self.assertEqual((self.core.uplink, self.core.uplink6), (1 if four else 2, 1 if six else 2))
                    s = self.core.status()['wans'][0]
                    self.assertEqual((s['healthy'], s['ipv4']['healthy'], s['ipv6']['healthy']), (four or six, four, six))

    def test_lost_family_cuts_only_its_own_connections(self):
        self.k.log.clear()
        self.rtt['w1v6'] = None
        self.ticks(3)
        self.assertEqual(self.deleted(), [['-D', '-f', 'ipv6', '--mark', '1']])
        self.k.log.clear()
        self.rtt.update(w1v6=11, w2=None)
        self.ticks(3)
        self.assertEqual(self.deleted(), [['-D', '-f', 'ipv4', '--mark', '2']])

    def test_a_path_without_a_substitute_keeps_its_connections(self):
        c = copy.deepcopy(self.core.config)
        c['wan']['enabled'] = [True, True, False]
        self.core.apply(c, self.core.revision)
        self.k.log.clear()
        self.rtt.update(w1=None, w2=None)
        self.ticks(4)
        self.assertEqual((self.core.alive, [x for x in self.deleted() if 'ipv4' in x and '2' in x]), ([], []), 'nobody could take over')
        self.rtt['w1'] = 10
        self.ticks(4)
        self.assertEqual([x for x in self.deleted() if 'ipv4' in x], [['-D', '-f', 'ipv4', '--mark', '2']], 'the first one goes on, the other one now has a substitute')

    def test_strict_mode_has_no_substitute(self):
        c = copy.deepcopy(self.core.config)
        c['wan']['mode'] = 'strict'
        self.core.apply(c, self.core.revision)
        self.k.log.clear()
        self.rtt['w1'] = None
        self.ticks(4)
        self.rtt['w1'] = 10
        self.ticks(4)
        self.assertEqual((self.core.alive, self.deleted()), ([1, 2, 3], []))

    def test_the_only_uplink_with_a_new_address_starts_over(self):
        c = copy.deepcopy(self.core.config)
        c['wan']['enabled'] = [True, False, False]
        self.core.apply(c, self.core.revision)
        self.k.log.clear()
        w = self.core.p.wans
        self.core.move_wans(dataclasses.replace(self.core.p, wans=(dataclasses.replace(w[0], addr4='10.101.1.77'), *w[1:])))
        self.assertEqual(self.deleted(), [['-D', '-f', 'ipv4', '--mark', '1']])

    def test_own_traffic_leaves_only_in_the_family_that_failed(self):
        self.k.log.clear()
        self.rtt['w1v6'] = None
        self.ticks(3)
        added = {(a[1], a[-1]) for a, _t in self.k.log if a[0] == 'ip' and a[2:4] == ['rule', 'add'] and '80' in a}
        self.assertEqual(added, {('-4', '101'), ('-6', '102')})

    def test_without_an_ipv6_resolver_ipv6_follows_ipv4(self):
        c = copy.deepcopy(self.core.config)
        del c['dns']['upstreams6']
        self.core.apply(c, self.core.revision)
        for k in SIX:
            del self.rtt[k]
        self.ticks(3)
        self.assertEqual(self.core.alive6, [1, 2, 3])
        self.assertEqual(self.core.status()['wans'][0]['ipv6'], {'present': True, 'measured': False, 'healthy': True, 'rttMs': None})
        self.rtt['w1'] = None
        self.ticks(3)
        self.assertEqual((self.core.alive, self.core.alive6), ([2, 3], [2, 3]))

    def test_uplink_without_an_ipv6_address_is_never_chosen_for_it(self):
        w = self.core.p.wans
        self.core.move_wans(dataclasses.replace(self.core.p, wans=(dataclasses.replace(w[0], addr6=None, via6=None), *w[1:])))
        self.ticks(3)
        self.assertEqual((self.core.alive, self.core.alive6), ([1, 2, 3], [2, 3]))
        self.assertFalse(self.core.status()['wans'][0]['ipv6']['present'])

    def test_new_prefix_keeps_ipv4_and_the_queue(self):
        w = self.core.p.wans
        self.core.shapers[1] = shaper = object()
        self.k.log.clear()
        self.core.move_wans(dataclasses.replace(self.core.p, wans=(dataclasses.replace(w[0], addr6='fd42:6:71::1', via6='fd42:6:71::9'), *w[1:])))
        self.assertIs(self.core.shapers.pop(1), shaper)
        self.assertEqual((self.core.alive, self.core.alive6), ([1, 2, 3], [2, 3]))
        self.assertEqual(self.deleted(), [['-D', '-f', 'ipv6', '--mark', '1']])
        self.assertFalse([a for a, _t in self.k.log if a[:2] == ['ip', '-4'] and ('60' in a or 'route' in a)])
        self.ticks(1)
        self.assertEqual(self.core.alive6, [1, 2, 3])

    def test_each_family_has_its_own_fastest_uplink(self):
        c = copy.deepcopy(self.core.config)  # with its IPv6 resolver
        c['wan']['mode'] = 'latency'
        self.core.apply(c, self.core.revision)
        self.rtt.update(w1=80, w2=20, w3=90, w1v6=80, w2v6=90, w3v6=20)
        self.ticks(12)
        self.assertEqual((self.core.alive[0], self.core.alive6[0]), (2, 3))

    def test_delay_of_the_line_when_only_ipv6_answers(self):
        c = self.core
        c.least, c.least6 = {1: 20.0}, {1: 35.0}
        for rtt, six, want in ((25, 40, (25, 20.0)), (None, 95, (80.0, 20.0)), (None, None, (None, 20.0))):
            with self.subTest(rtt=rtt, six=six):
                c.rtt = {'w1': rtt, 'w1v6': six}
                self.assertEqual(c.line_delay(1), want)
        c.least = {}
        c.rtt = {'w1': None, 'w1v6': 95}
        self.assertEqual(c.line_delay(1), (95, 35.0))


only_own(Families)


class Layout(unittest.TestCase):
    def platform(self, change):
        d = copy.deepcopy(DUMP)
        change({r['interface']: r for r in d['interface']})
        return hn_openwrt.platform('zlt-x28', d, [('wan', 'wan6')], resolvers=['9.9.9.9'])

    def test_ipv6_goes_on_when_only_the_ipv4_interface_is_down(self):
        w = self.platform(lambda r: r['wan'].update(up=False)).wans[0]
        self.assertEqual((w.dev, w.addr4, w.addr6, w.via6), ('eth0', None, '2001:db8::2', 'fe80::1'))

    def test_ipv6_resolvers_are_kept_apart_and_link_local_ones_left_out(self):
        p = self.platform(lambda r: r['wan6'].update({'dns-server': ['2620:fe::9', 'fe80::1', '2620:fe::9']}))
        self.assertEqual((p.dns, p.dns6), (('9.9.9.9',), ('2620:fe::9',)))
        c = hn_config.validate(hn_config.default(p), p)
        self.assertEqual(c['dns']['upstreams6'], ['2620:fe::9'])

    def test_wrong_ipv6_resolvers_are_refused(self):
        for bad in ('::1', ['9.9.9.9'], ['fe80::1%eth0'], [6], ['2620:fe::9'] * 5):
            c = copy.deepcopy(hn_config.DEFAULT)
            c['dns']['upstreams6'] = bad
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, 'INVALID_DNS'):
                hn_config.validate(c)

    def test_both_engines_choose_per_family(self):
        c, alive = hn_config.validate(copy.deepcopy(hn_config.DEFAULT)), {4: [2, 3], 6: [1, 3]}
        self.assertEqual([hn_render.reachable(alive, LAB, f) for f in (4, 6)], [[2, 3], [1, 3]])
        for fam, first in ((4, 2), (6, 1)):
            t = hn_xtables.tables(fam, c, alive, [], {}, lambda *_: 0, 12, {}, LAB)
            self.assertEqual(t['mangle']['HN_SELECT'][-1], f'-g HN_M{first}')
        self.assertNotEqual(hn_render.nft(c, alive, [], {}, lambda *_: 0, 12, LAB), hn_render.nft(c, [2, 3], [], {}, lambda *_: 0, 12, LAB))


del Controller

if __name__ == '__main__':
    unittest.main()
