"""status() against status-contract.json, which the panel is written for."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_shape
from test_backend import Controller

CONTRACT = json.loads((Path(__file__).resolve().parents[1] / 'status-contract.json').read_text(encoding='utf-8'))
KINDS = {'int': lambda v: type(v) is int, 'bool': lambda v: type(v) is bool, 'str': lambda v: isinstance(v, str), 'dict': lambda v: isinstance(v, dict), 'list': lambda v: isinstance(v, list),
         'number': lambda v: type(v) in (int, float)}
CAKE = ' Sent 9 bytes 1 pkt (dropped 7, overlimits 9 requeues 0)\n backlog 3028b 2p requeues 0\n memory used: 9b of 4Mb\n'


class Contract(Controller):
    def follows(self, part, row):
        for field, kind in CONTRACT[part].items():
            with self.subTest(part=part, field=field):
                self.assertIn(field, row)
                self.assertTrue(row[field] is None and kind.endswith('?') or KINDS[kind.rstrip('?')](row[field]), (field, kind, row[field]))
                if field in CONTRACT['values']:
                    self.assertIn(row[field], CONTRACT['values'][field])

    def everything(self, status):
        self.follows('top', status)
        self.follows('bonding', status['bonding'])
        self.assertEqual(len(status['wans']), len(self.core.p.wans))
        for w in status['wans']:
            self.follows('wan', w)
            self.follows('family', w['ipv4'])
            self.follows('family', w['ipv6'])
            if w['shaping']:
                self.follows('shaping', w['shaping'])
                for d in ('down', 'up'):
                    if w['shaping'][d]:
                        self.follows('direction', w['shaping'][d])
        json.dumps(status)

    def test_as_it_starts_and_when_nothing_answers(self):
        self.everything(self.core.status())
        for k in list(self.rtt):
            self.rtt[k] = None
        for _ in range(4):
            self.core.tick()
        s = self.core.status()
        self.everything(s)
        self.assertEqual((s['selected'], s['uplink'], [w['healthy'] for w in s['wans']]), ([], None, [False] * 3))

    def test_shaped_uplink(self):
        c = json.loads(json.dumps(self.core.config))
        c['wan']['shape'] = [{'downKbit': 9000, 'upKbit': 3000, 'downMinKbit': 1000, 'upMinKbit': 0}, {'downKbit': 0, 'upKbit': 2000, 'downMinKbit': 0, 'upMinKbit': 0}, None]
        self.core.apply(c, self.core.revision)
        s = self.core.status()
        self.everything(s)
        one, two, three = (w['shaping'] for w in s['wans'])
        self.assertEqual((one['down']['adaptive'], one['up']['adaptive'], one['down']['minKbit'], one['up']['maxKbit']), (True, False, 1000, 3000))
        self.assertEqual((two['down'], three), (None, None))

    def test_queue_numbers(self):
        cake = f'qdisc cake {hn_shape.HANDLE}: root refcnt 2 bandwidth 5Mbit\n{CAKE}qdisc clsact ffff: parent ffff:fff1\n Sent 0 bytes 0 pkt (dropped 0, overlimits 0 requeues 0)\n backlog 0b 0p requeues 0\n'
        htb = f'qdisc htb {hn_shape.HANDLE}: root refcnt 2 r2q 10\n{CAKE.replace("dropped 7", "dropped 0")}qdisc fq_codel {hn_shape.LEAF}: parent {hn_shape.HANDLE}:1 limit 10240p\n{CAKE.replace("3028b 2p", "12Kb 8p")}'
        self.assertEqual(hn_shape.statistics(cake, True), {'waitingPackets': 2, 'droppedPackets': 7})
        self.assertEqual(hn_shape.statistics(htb, False), {'waitingPackets': 8, 'droppedPackets': 7})
        self.follows('queue', hn_shape.statistics(cake, True))
        self.assertIsNone(hn_shape.statistics('qdisc noqueue 0: root refcnt 2\n', True))


del Controller

if __name__ == '__main__':
    unittest.main()
