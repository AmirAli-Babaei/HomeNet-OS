"""Queues of the uplinks: configuration, commands, and a rate that settles on a line of changing capacity."""
import copy
import dataclasses
from pathlib import Path
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_config as cfg
import hn_shape
from test_backend import Controller  # the fake kernel
from test_core import base, only_own

ROW = {'downKbit': 20000, 'upKbit': 5000, 'downMinKbit': 0, 'upMinKbit': 0}


class Configuration(unittest.TestCase):
    def test_optional_and_strict(self):
        c = base()
        self.assertNotIn('shape', cfg.validate(c)['wan'], 'a configuration from before stays as it is')
        c['wan']['shape'] = [ROW, None, {**ROW, 'downMinKbit': 3000}]
        self.assertEqual(cfg.validate(c)['wan']['shape'], c['wan']['shape'])
        for bad in (None, [], [ROW], [ROW, None, {}], [ROW, None, {**ROW, 'x': 1}], [ROW, None, {**ROW, 'downKbit': 100}], [ROW, None, {**ROW, 'upKbit': True}],
                    [ROW, None, {**ROW, 'upMinKbit': 5001}], [ROW, None, {**ROW, 'upKbit': 0, 'upMinKbit': 300}], [ROW, None, 5], [ROW, None, False]):
            c['wan']['shape'] = bad
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, 'INVALID_SHAPE'):
                cfg.validate(c)


class Commands(unittest.TestCase):
    def test_same_rate_with_and_without_cake(self):
        for cake in (True, False):
            text = ' ; '.join(hn_shape.lines(2, 'ccmni1', ROW, cake))
            self.assertEqual('cake' in text, cake)
            self.assertIn('5000kbit', text)
            self.assertIn('20000kbit', text)
            self.assertIn('redirect dev hnifbw2', text)
        self.assertEqual(hn_shape.lines(1, 'x', {'downKbit': 0, 'upKbit': 0}, True), [])
        self.assertNotIn('clsact', ' '.join(hn_shape.lines(1, 'x', {'downKbit': 0, 'upKbit': 900}, True)))

    def test_handle_is_the_one_the_cleanup_looks_for(self):
        guard = (Path(__file__).resolve().parents[1] / 'openwrt' / 'hn-guard.sh').read_text(encoding='utf-8')
        self.assertIn(f"grep -q ' {hn_shape.HANDLE}: '", guard)
        self.assertTrue(all(hn_shape.ifb(i) in guard for i in range(1, 9)))


class Line:
    """A line with a long queue: what exceeds its capacity waits, and the probe waits with it."""
    def __init__(self, capacity, base_ms=40):
        self.capacity, self.base, self.queue = capacity, base_ms, 0.0

    def second(self, rate):
        self.queue = min(3000.0, max(0.0, self.queue + rate - self.capacity))  # kbit
        return self.base + self.queue / self.capacity * 1000, min(rate, self.capacity)


class Settling(unittest.TestCase):
    def run_line(self, s, line, seconds):
        rates, delays, load = [], [], {'downKbit': 0, 'upKbit': 0}
        for _ in range(seconds):
            rtt, load['downKbit'] = line.second(s.now()['downKbit'])
            s.step(rtt if rtt < 1000 else None, load)
            rates.append(s.now()['downKbit'])
            delays.append(rtt)
        return rates, delays

    def test_follows_a_mobile_link_without_oscillation(self):
        s, line = hn_shape.Rates({**ROW, 'downKbit': 50000, 'downMinKbit': 2000, 'upKbit': 0}), Line(18000)
        s.step(40, {'downKbit': 0, 'upKbit': 0})
        for capacity in (18000, 6000, 30000):
            line.capacity = capacity
            rates, delays = self.run_line(s, line, 200)
            tail = rates[80:]
            self.assertGreater(min(tail), .6 * capacity, (capacity, tail))
            self.assertLess(max(tail), 1.15 * capacity)
            turns = sum((b - a) * (c - b) < 0 for a, b, c in zip(tail, tail[1:], tail[2:]))
            self.assertLess(turns, 24, (capacity, turns))
            self.assertLess(sorted(delays[80:])[60], 60, 'the usual delay stays near the empty line')

    def test_idle_or_dead_line_keeps_its_rate(self):
        s = hn_shape.Rates({**ROW, 'downMinKbit': 2000, 'upMinKbit': 1000})
        before = s.now()
        for rtt in (None, 40, 400, None):
            self.assertEqual(s.step(rtt, {'downKbit': 0, 'upKbit': 0}), [])
        self.assertEqual(s.now(), before)
        self.assertEqual(s.step(None, {'downKbit': before['downKbit'], 'upKbit': 0}), ['downKbit'], 'busy and silent: the queue is full')

    def test_lost_answers_do_not_move_the_normal_delay(self):
        s = hn_shape.Rates({**ROW, 'downMinKbit': 2000})
        a = s.auto['downKbit']
        s.step(None, {'downKbit': 20000, 'upKbit': 0})
        self.assertIsNone(a.baseline_rtt_ms, 'the first sample was lost')
        s.step(30, {'downKbit': 100, 'upKbit': 0})
        for _ in range(30):
            s.step(None, {'downKbit': 20000, 'upKbit': 0})
        self.assertEqual(a.baseline_rtt_ms, 30)
        self.assertEqual(a.rate_kbit, 2000)
        s.step(130, {'downKbit': 2000, 'upKbit': 0})
        self.assertEqual(a.rate_kbit, 2000, 'a long queue is still a long queue')

    def test_a_line_that_was_full_at_the_start_is_not_taken_for_a_slow_one(self):
        # Without a memory of the empty line, 560 ms would be its normal delay and the rate would even grow.
        s = hn_shape.Rates({**ROW, 'downMinKbit': 1000})
        first = s.now()['downKbit']
        s.step(560, {'downKbit': 20000, 'upKbit': 0}, 24)
        self.assertLess(s.now()['downKbit'], first)
        self.assertLess(s.auto['downKbit'].baseline_rtt_ms, 40)

    def test_a_slow_line_is_not_taken_for_a_full_one(self):
        # At 1.5 Mbit two packets that wait before the question take 16 ms. That is no queue.
        s = hn_shape.Rates({**ROW, 'downKbit': 2000, 'downMinKbit': 1000})
        s.step(24, {'downKbit': 0, 'upKbit': 0})
        for _ in range(40):
            s.step(54, {'downKbit': 1900, 'upKbit': 0})
        self.assertGreater(s.now()['downKbit'], 1400)
        s.step(110, {'downKbit': 1900, 'upKbit': 0})
        self.assertLess(s.now()['downKbit'], 1400, 'a real queue still counts')
        fast = hn_shape.Rates({**ROW, 'downKbit': 100000, 'downMinKbit': 50000})
        fast.step(24, {'downKbit': 0, 'upKbit': 0})
        fast.step(50, {'downKbit': 90000, 'upKbit': 0})
        self.assertLess(fast.now()['downKbit'], 75000, 'on a fast line 26 ms is a queue')

    def test_a_line_that_became_slower_for_good_is_not_held_at_the_minimum(self):
        # Another cell, another path: 100 ms is the empty line now. Nothing is queued, whatever the rate.
        s = hn_shape.Rates({**ROW, 'downKbit': 20000, 'downMinKbit': 1000, 'upKbit': 0})
        s.step(30, {'downKbit': 0, 'upKbit': 0})
        for _ in range(500):
            s.step(100, {'downKbit': s.now()['downKbit'], 'upKbit': 0})
        self.assertGreater(s.now()['downKbit'], 15000)

    def test_a_slow_upload_does_not_shrink_the_download(self):
        # Two packets in front of the question on 1 Mbit of upload are 24 ms, for both directions.
        row = {'downKbit': 50000, 'upKbit': 1000, 'downMinKbit': 5000, 'upMinKbit': 500}
        s = hn_shape.Rates(row)
        s.step(30, {'downKbit': 0, 'upKbit': 0})
        before = s.now()
        for _ in range(20):
            s.step(58, {'downKbit': 20000, 'upKbit': 700})
        self.assertGreaterEqual(s.now()['downKbit'], before['downKbit'])
        s = hn_shape.Rates(row)
        s.step(30, {'downKbit': 0, 'upKbit': 0})
        s.step(58, {'downKbit': 20000, 'upKbit': 0})
        self.assertLess(s.now()['downKbit'], before['downKbit'], 'an idle upload explains nothing')

    def test_a_slow_line_may_grow_beside_its_own_packets(self):
        s = hn_shape.Rates({**ROW, 'downKbit': 2000, 'downMinKbit': 1000, 'upKbit': 0})
        s.step(24, {'downKbit': 0, 'upKbit': 0})
        s.step(24 + 14, {'downKbit': 1500, 'upKbit': 0})
        self.assertGreater(s.now()['downKbit'], 1500)

    def test_the_leaf_follows_a_changed_rate(self):
        made = [x for x in hn_shape.queue('eth1', 25000, False, True) if 'fq_codel' in x][0]
        changed = hn_shape.change('eth1', 1000, False)
        self.assertEqual(len(changed), 2)
        handle = made.split(' handle ')[1].split()[0]
        self.assertIn(f' handle {handle} ', changed[1])
        self.assertTrue(changed[1].startswith('qdisc change ') and changed[1].endswith(hn_shape.leaf(1000)), changed[1])
        self.assertEqual(len(hn_shape.change('eth1', 1000, True)), 1, 'CAKE does this itself')

    def test_single_packets_are_not_dropped_as_a_standing_queue(self):
        # CoDel looks at the wait of a packet and at the backlog of all flows together. A lone ping or DNS answer waits
        # for the packet on the wire and the next one, often two frames each; that alone must stay below the target.
        for rate in (500, 1000, 5100, 20000, 100000):
            target = int(hn_shape.leaf(rate).split('target ')[1].split('us')[0])
            self.assertGreaterEqual(target, max(5000, 4 * 1514 * 8 * 1000 // rate), rate)
        self.assertEqual(hn_shape.leaf(100000), 'fq_codel target 5000us interval 100000us')

    def test_a_full_upload_leaves_the_download_alone(self):
        s = hn_shape.Rates({'downKbit': 20000, 'upKbit': 8000, 'downMinKbit': 1000, 'upMinKbit': 500})
        s.step(30, {'downKbit': 0, 'upKbit': 0}, 30)
        down, delay = s.now()['downKbit'], 900.0
        for _ in range(8):  # the line takes 1 Mbit upwards; the queue there gets shorter as the rate falls
            s.step(delay, {'downKbit': down, 'upKbit': min(1000, s.now()['upKbit'])}, 30)
            delay = max(60.0, delay * .7)
        self.assertEqual(s.now()['downKbit'], down)
        self.assertLess(s.now()['upKbit'], 1000)
        for _ in range(20):  # but a queue that stays although the upload gave way is not of the upload
            s.step(900, {'downKbit': down, 'upKbit': s.now()['upKbit']}, 30)
        self.assertLess(s.now()['downKbit'], down * .8)

    def test_fixed_rate_never_moves(self):
        s = hn_shape.Rates(ROW)
        self.assertEqual(s.step(900, {'downKbit': 20000, 'upKbit': 5000}), [])


class Core(Controller):
    def tc(self):
        return [(a, t) for a, t in self.k.log if a[0] == 'tc']

    def shape(self, *rows):
        c = base(vpn={'tunnels': []})
        c['wan']['shape'] = list(rows)
        self.core.apply(c, self.core.revision)

    def test_queue_follows_configuration_and_failure_leaves_none(self):
        self.shape(None, ROW, None)
        self.assertEqual((list(self.core.shapers), 'hnifbw2' in self.k.links), ([2], True))
        old = copy.deepcopy(self.core.config)
        self.k.fail = lambda argv, text: argv[:2] == ['tc', '-batch'] and '7000kbit' in text
        with self.assertRaises(RuntimeError):
            self.shape({**ROW, 'upKbit': 7000}, {**ROW, 'upKbit': 4000}, None)
        self.k.fail = lambda *_: False
        self.assertEqual((self.core.config, self.core.shapers[2].row, list(self.core.shapers)), (old, ROW, [2]))
        self.assertNotIn('hnifbw1', self.k.links)
        self.shape(None, None, None)
        self.assertEqual((self.core.shapers, [x for x in self.k.links if 'hnifbw' in x]), ({}, []))

    def test_new_queue_knows_the_delay_of_the_empty_line(self):
        self.shape(None, None, None)
        self.core.measure = lambda: {'w1': 9, 'w2': 24, 'w3': 9}
        self.core.tick()
        self.core.measure = lambda: {'w1': 9, 'w2': 560, 'w3': 9}
        for _ in range(100):
            self.core.tick()
        self.assertLess(self.core.least[2], 30, 'a long download does not wipe it out')
        self.shape(None, {**ROW, 'downMinKbit': 1000}, None)
        seen = []
        with mock.patch.object(hn_shape.Rates, 'step', lambda _s, *a: seen.append(a) or []):
            self.core.tick()
            self.core.tick()
        self.assertLess(seen[-1][2], 30)
        wans = list(self.core.p.wans)
        wans[1] = dataclasses.replace(wans[1], addr4='10.102.1.9')
        self.core.move_wans(dataclasses.replace(self.core.p, wans=tuple(wans)))
        self.assertNotIn(2, self.core.least, 'another line, another delay')
        self.assertNotIn(2, self.core.shapers, 'nor does its queue remember the old line')
        self.core.measure = lambda: {'w1': 9, 'w2': 80, 'w3': 9}
        for _ in range(3):
            self.core.tick()
        self.assertGreaterEqual(self.core.shapers[2].auto['downKbit'].baseline_rtt_ms, 80)
        self.core.measure = lambda: {'w1': 9, 'w2': 200, 'w3': 9}
        for _ in range(1100):
            self.core.tick()
        self.assertGreater(self.core.least[2], 115, 'a slower line is believed in the end')

    def test_moved_uplink_gets_its_queue_on_the_new_device(self):
        self.shape(None, ROW, None)
        wans = list(self.core.p.wans)
        wans[1] = dataclasses.replace(wans[1], dev='eth9', addr4='10.102.1.9')
        self.k.log.clear()
        self.core.move_wans(dataclasses.replace(self.core.p, wans=tuple(wans)))
        for _ in range(3):
            self.core.tick()
        batches = [t for a, t in self.tc() if t and 'hnifbw2' in t]
        self.assertEqual((len(batches), 'dev eth9' in batches[-1], 'hnw2' in batches[-1]), (1, True, False))

    def test_device_made_anew_gets_its_queue_again(self):
        self.shape(None, ROW, None)
        real = self.k.__class__.__call__
        for there in (True, False):
            shown = lambda k, *argv, **kw: mock.Mock(returncode=0, stdout='qdisc cake 4e1: root hnifbw2' if there else 'qdisc noqueue 0: root') if argv[:3] in (('tc', 'qdisc', 'show'), ('tc', 'filter', 'show')) else real(k, *argv, **kw)
            with mock.patch.object(self.k.__class__, '__call__', shown):
                self.core.check_queues()
            self.assertEqual(self.core.reshape, set() if there else {2})

    def test_uplink_that_returns_gets_its_queue_again(self):
        self.shape(None, ROW, None)
        self.rtt['w2'] = None
        for _ in range(3):
            self.core.tick()
        self.k.log.clear()
        self.rtt['w2'] = 5.0
        for _ in range(3):
            self.core.tick()
        self.assertEqual(sum('hnifbw2' in (t or '') for _, t in self.tc()), 1)


only_own(Core)
del Controller  # its own tests run where they live

if __name__ == '__main__':
    unittest.main()
