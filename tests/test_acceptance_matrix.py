"""The release gate says PASS only for what really ran, on the code as it is."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('acceptance_matrix', ROOT / 'scripts' / 'acceptance_matrix.py')
am = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(am)
GATE = ('g', ['a'], ('4.19',), 2, ('x',))


def run(status='PASS', commit='new', kernel='4.19.0-27', name='a'):
    return {'commit': commit, 'kernel': kernel, 'tests': [{'name': name, 'status': status, 'seconds': 1}]}


class Matrix(unittest.TestCase):
    def judge(self, *runs):
        with mock.patch.object(am, 'unchanged', lambda commit, _paths: commit == 'new'):
            return am.judge(GATE, runs)

    def test_only_enough_fresh_passes_pass(self):
        self.assertEqual(self.judge(run(), run())['status'], 'PASS')
        for name, runs in {'nothing ran': [], 'once is not twice': [run()], 'an older pass is no repeat': [run(), run(commit='old')], 'only older code': [run(commit='old')] * 3, 'another kernel': [run(kernel='6.12.1')] * 3, 'another check': [run(name='b')] * 3}.items():
            with self.subTest(name):
                self.assertEqual(self.judge(*runs)['status'], 'NOT_RUN')
        self.assertEqual(self.judge(run(), run(), run('FAIL'))['status'], 'FAIL')

    def test_an_unfinished_log_is_no_evidence(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.object(am, 'EVIDENCE', Path(d) / 'e'):
            log = Path(d) / 'log'
            log.write_text('HN_KERNEL 4.19.0\nHN_TEST {"name": "a", "status": "PASS", "seconds": 1}\n')
            with self.assertRaises(SystemExit):
                am.collect(log, 'x', 'c')
            log.write_text(log.read_text() + 'HN_RESULT {"passed": 1, "failed": []}\nHN_EXIT 0\n')
            am.collect(log, 'x', 'c')
            self.assertEqual(json.loads((Path(d) / 'e/x.json').read_text())['tests'][0]['status'], 'PASS')

    def test_what_needs_a_device_stays_blocked(self):
        register = json.loads((ROOT / 'docs/devices/greenpacket-d5h-ea62/EVIDENCE_REGISTER.json').read_text(encoding='utf-8'))
        rows = {r['gate']: r['status'] for r in am.matrix([], register)}
        self.assertEqual({rows[g] for g, _why in am.BLOCKED}, {'BLOCKED'})
        self.assertNotIn('PASS', rows.values())


if __name__ == '__main__':
    unittest.main()
