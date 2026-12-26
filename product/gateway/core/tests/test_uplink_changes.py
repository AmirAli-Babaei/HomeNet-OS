"""Uplinks that are absent, return or change: which commands the core gives. The packets are checked in the lab."""
import copy
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
try:
    import pwd  # noqa: F401
except ImportError:  # not on Windows
    sys.modules['pwd'] = types.ModuleType('pwd')
import hn_core
import hn_openwrt
import hn_xtables
from test_backend import Controller
from test_core import only_own
from test_xtables import DUMP


def dump(**fiber):
    d = copy.deepcopy(DUMP)
    next(r for r in d['interface'] if r['interface'] == 'fiber').update(fiber)
    return d


class Busy(Controller):
    def rounds(self, growth, most=12):
        """How many unanswered questions until the first uplink counts as down."""
        self.rtt['w1'] = 5.0
        for _ in range(3):
            self.core.tick()
        self.assertIn(1, self.core.alive)
        self.rtt['w1'] = None
        for n in range(1, most):
            self.k.bytes['hnw1'] += growth
            self.core.tick()
            if 1 not in self.core.alive:
                return n
        return None

    def test_full_line_gets_a_little_more_time_but_not_forever(self):
        self.assertEqual(self.rounds(0), 2, 'a dead line is left as fast as before')
        self.assertEqual(self.rounds(20000), 2, 'handshakes are no proof')
        self.assertEqual(self.rounds(40000), 2 + hn_core.Core.WAN_EXCUSES, 'data comes, but its resolver never answers')
        self.assertEqual(self.rounds(0), 2, 'old excuses do not count')


only_own(Busy)


class Uplinks(unittest.TestCase):
    def setUp(self):
        self.log, self.refuse = [], ()
        test = self

        def cmd(*args, check=True, **_):
            line = ' '.join(map(str, args))
            test.log.append(line)
            bad = any(x in line for x in test.refuse)
            if bad and check:
                raise RuntimeError('LAB')
            return types.SimpleNamespace(returncode=int(bad), stdout='') if not check else ''
        p = mock.patch.object(hn_core, 'cmd', cmd)
        p.start()
        self.addCleanup(p.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name)

    def core(self, d):
        c = hn_core.Core(hn_openwrt.platform('zlt-x28', d, ['wan', 'fiber']), self.state)
        c.install = lambda config: self.log.append('install')
        return c

    def test_absent_uplink_keeps_its_number_and_matches_nothing(self):
        c = self.core(dump(up=False))
        self.assertEqual([(w.dev, w.present) for w in c.p.wans], [('ccmni1', True), ('hn-down2', False)])
        self.assertEqual(c.config['wan']['order'], [1, 2])
        rules = str(hn_xtables.tables(4, c.config, [1], [], {}, lambda *_: 0, 12, {}, c.p))
        self.assertIn('-i ccmni1', rules)
        self.assertNotIn('None', rules)
        c.attach(2)
        self.assertEqual(self.log, [])
        with self.assertRaisesRegex(ValueError, 'INTERFACE_NOT_READY'):
            hn_openwrt.platform('zlt-x28', {'interface': [{**r, 'up': r['interface'] == 'lan'} for r in DUMP['interface']]}, ['wan', 'fiber'])

    def test_move_touches_only_the_changed_uplink(self):
        c = self.core(dump())
        c.wan_health[0].update(True)
        c.wan_health[1].update(True)
        c.move_wans(hn_openwrt.platform('zlt-x28', dump(l3_device='eth0.7'), ['wan', 'fiber']))
        self.assertEqual([h.ok for h in c.wan_health], [True, False])
        self.assertEqual((self.log[0], self.log[-1]), ('install', 'install'))
        self.assertTrue(self.log[1:-1] and not any('ccmni1' in x or 'lookup 101' in x for x in self.log))
        self.assertTrue(any('oif eth0.5' in x and 'del' in x for x in self.log) and any('oif eth0.7' in x and 'add' in x for x in self.log))
        self.assertEqual(c.dataplane.p, c.p)
        with self.assertRaisesRegex(RuntimeError, 'NOT_ONLY_UPLINKS'):
            c.move_wans(hn_openwrt.platform('zlt-x28', dump(), ['wan']))

    def test_uplink_that_vanishes_meanwhile_counts_as_down(self):
        c = self.core(dump())
        self.refuse = ('dev eth0.5',)
        c.attach(1)
        c.attach(2)
        self.assertEqual([w.present for w in c.p.wans], [True, False])
        self.assertEqual(c.events[-1]['event'], 'WAN_NOT_ATTACHED')

    def test_routes_return_until_the_uplink_answers(self):
        c = self.core(dump())
        routes = lambda: [x for x in self.log if 'route replace' in x]
        c.rtt = {'w1': 5.0, 'w2': 5.0}
        c.reroute()
        self.assertEqual(routes(), [])
        c.rtt['w2'] = None
        c.reroute()
        self.assertEqual(routes(), ['ip -4 route replace default via 192.168.1.1 onlink dev eth0.5 table 102'])
        self.refuse = ('route replace',)
        c.rtt['w2'] = 5.0
        c.reroute()
        self.assertTrue(c.unrouted, 'refused: try again')
        self.refuse = ()
        c.reroute()
        self.log.clear()
        c.reroute()
        self.assertEqual((self.log, c.unrouted), ([], set()))

    def test_only_rules_of_our_shape_are_reclaimed(self):
        own = ['50:\tfrom all oif eth9 [detached] lookup 102', '60:\tfrom 192.0.2.77 lookup 101', '70:\tfrom all fwmark 0x1 lookup 101', '80:\tfrom all uidrange 453-453 lookup 101']
        other = ['0:\tfrom all lookup local', '32766:\tfrom all lookup main', '50:\tfrom all oif eth9 lookup 201', '60:\tfrom all lookup 101',
                 '60:\tfrom 192.0.2.77 to 192.0.2.1 lookup 101', '70:\tfrom all fwmark 0x100/0xf00 lookup 101', '71:\tfrom all fwmark 0x1 lookup 101', '70:\tfrom all fwmark 0x1 unreachable']
        self.assertEqual([hn_core.own_rule(x, [101, 102]) for x in own + other], [True] * 4 + [False] * 8)


del Controller  # its own tests run where they live

if __name__ == '__main__':
    unittest.main()
