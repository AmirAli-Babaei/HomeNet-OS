"""Independent C19 oracle tests (Fable).
Contract: c19.run() -> {'rows': [...16 rows...], 'cleanup': True}
Row order: phase(control,healthy,outage,recovery) x family(4,6) x device(tv,phone)
Row fields: phase, device, family, sport=35101+i, port=45101+i, route, sent, input,
denied, accept/tx/peer/sink = {DSL|T1|CELLULAR -> count}, rx = [[id,path,bytes],...]
(id 0..7, 512 bytes each). Verdicts: PASS | FAIL (leak/duplicate/contradiction)
| INCONCLUSIVE (missing evidence).
"""
import copy
import json
import unittest

import base
import c19

PATHS = ('DSL', 'T1', 'CELLULAR')
PHASES = ('control', 'healthy', 'outage', 'recovery')
FAMS = (4, 6)
DEVS = ('tv', 'phone')
N = 8          # messages per flow
PAYLOAD = 512  # bytes per message


def expected_order():
    return [(ph, fam, dev) for ph in PHASES for fam in FAMS for dev in DEVS]


class TestC19(unittest.TestCase):
    rep = None
    lo_only = False

    @classmethod
    def setUpClass(cls):
        cls.rep = c19.run()
        import socket
        cls.lo_only = socket.if_nameindex() == [(1, 'lo')]

    # -- helpers ---------------------------------------------------------
    def rows(self, phase=None, dev=None, fam=None):
        out = []
        for r in self.rep['rows']:
            if phase is not None and r['phase'] != phase:
                continue
            if dev is not None and r['device'] != dev:
                continue
            if fam is not None and r['family'] != fam:
                continue
            out.append(r)
        return out

    def one(self, phase, dev, fam):
        m = self.rows(phase, dev, fam)
        self.assertEqual(len(m), 1, (phase, dev, fam))
        return m[0]

    def assert_flow_ok(self, r, path):
        """Positive-flow proof: accept/tx/peer/sink on `path` only, rx complete."""
        self.assertEqual(r['route'], path)
        self.assertEqual(r['input'], N)
        self.assertEqual(r['denied'], 0)
        self.assertEqual(r['sent'], N)
        for k in ('accept', 'tx', 'peer', 'sink'):
            self.assertEqual(r[k].get(path, 0), N, (k, path))
            for other in PATHS:
                if other != path:
                    self.assertEqual(r[k].get(other, 0), 0, (k, other))
        rx = r['rx']
        self.assertEqual(len(rx), N)
        self.assertEqual(sorted(e[0] for e in rx), list(range(N)))
        for e in rx:
            self.assertEqual(e[1], path)
            self.assertEqual(e[2], PAYLOAD)

    def assert_zero_flow(self, r):
        """Denied device: nothing accepted, transmitted, peered or sunk."""
        self.assertEqual(r['input'], N)
        self.assertEqual(r['denied'], N)
        for k in ('accept', 'tx', 'peer', 'sink'):
            self.assertEqual(sum(r[k].values()), 0, k)
        self.assertEqual(r['rx'], [])

    def mutate(self, fn):
        r = copy.deepcopy(self.rep)
        fn(r)
        return c19.check(r)

    # -- positive evidence -------------------------------------------------
    def test_cleanup_and_shape(self):
        self.assertTrue(self.rep.get('cleanup'))
        self.assertTrue(self.lo_only)
        self.assertEqual(len(self.rep['rows']), 16)
        self.assertEqual([(r['phase'], r['family'], r['device'])
                          for r in self.rep['rows']], expected_order())
        for i, r in enumerate(self.rep['rows']):
            self.assertEqual(r['sport'], 35101 + i)
            self.assertEqual(r['port'], 45101 + i)
            self.assertIn(r['route'], PATHS)
            for k in ('sent', 'input', 'denied'):
                self.assertIsInstance(r[k], int)
            for k in ('accept', 'tx', 'peer', 'sink'):
                self.assertTrue(set(r[k]).issubset(PATHS), (k, r[k]))

    def test_control_healthy_isolation(self):
        for ph in ('control', 'healthy'):
            self.assert_flow_ok(self.one(ph, 'tv', 4), 'T1')
            self.assert_flow_ok(self.one(ph, 'tv', 6), 'T1')
            self.assert_flow_ok(self.one(ph, 'phone', 4), 'DSL')
            self.assert_flow_ok(self.one(ph, 'phone', 6), 'DSL')

    def test_outage_tv_denied_phone_stable(self):
        for fam in FAMS:
            tv = self.one('outage', 'tv', fam)
            self.assertEqual(tv['route'], 'DSL')  # rerouted before filter
            self.assert_zero_flow(tv)
            self.assert_flow_ok(self.one('outage', 'phone', fam), 'DSL')

    def test_recovery_restores_t1(self):
        for fam in FAMS:
            self.assert_flow_ok(self.one('recovery', 'tv', fam), 'T1')
            self.assert_flow_ok(self.one('recovery', 'phone', fam), 'DSL')

    def test_input_accounting(self):
        for r in self.rep['rows']:
            self.assertEqual(r['input'], r['denied'] + sum(r['accept'].values()))

    def test_report_serializable(self):
        self.assertGreater(len(json.dumps(self.rep, separators=(',', ':'))), 0)

    # -- verdict oracle -----------------------------------------------------
    def test_check_pass(self):
        self.assertEqual(c19.check(self.rep), 'PASS')

    def test_neg_outage_tv_t1_leak(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'outage' and x['device'] == 'tv')['tx']['T1'] = 1
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_outage_tv_sink_leak(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'outage' and x['device'] == 'tv'
                 and x['family'] == 4)['sink']['DSL'] = 3
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_phone_t1_cross_leak(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'healthy' and x['device'] == 'phone')['peer']['T1'] = 8
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_duplicate_rx_id(self):
        def m(r):
            row = next(x for x in r['rows']
                       if x['phase'] == 'control' and x['device'] == 'tv')
            row['rx'].append([0, row['rx'][0][1], PAYLOAD])
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_overcount_tx(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'control' and x['device'] == 'phone')['tx']['DSL'] = 9
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_contradiction_denied(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'outage' and x['device'] == 'tv')['denied'] = 7
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_missing_rows_inconclusive(self):
        r = copy.deepcopy(self.rep)
        r['rows'] = r['rows'][:-1]
        self.assertEqual(c19.check(r), 'INCONCLUSIVE')
        self.assertEqual(c19.check({'rows': []}), 'INCONCLUSIVE')


    def test_missing_zero_counter(self):
        self.assertEqual(self.mutate(lambda r: r['rows'][0]['peer'].pop('CELLULAR')), 'INCONCLUSIVE')

    def test_port_reuse(self):
        self.assertEqual(self.mutate(lambda r: r['rows'][1].update(port=45101)), 'FAIL')

    def test_cleanup_required(self):
        self.assertEqual(self.mutate(lambda r: r.update(cleanup=False)), 'FAIL')

if __name__ == '__main__':
    unittest.main(verbosity=2)
