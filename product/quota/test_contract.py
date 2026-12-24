"""Offline regression tests for the saved C24 quota checker."""
import ast
import copy
from pathlib import Path
import unittest

source = Path(__file__).parents[2] / 'lab/hn-86647c48f197/src/c24.py'
tree = ast.parse(source.read_text(encoding='utf-8'))
checker = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'check')
namespace = {'PHASES': ('first', 'rest'), 'DIRS': ('down', 'up'),
             'FLOWS': [('first', 'down'), ('first', 'up'), ('rest', 'down'), ('rest', 'up')],
             'PORT': {('first','down'):45310,('first','up'):45311,('rest','down'):45312,('rest','up'):45313},
             'LIMIT': 5000000, 'L3': 1028, 'PAYLOAD': 1000, 'SECOND': 1000000000}
exec(compile(ast.Module(body=[checker], type_ignores=[]), str(source), 'exec'), namespace)
check = namespace['check']


def example():
    report = dict(cleanup=True, basis='IPv4 L3 accepted', limit=5000000,
                  first_end_ns=999900000, rest_start_ns=1000000000,
                  send_end_ns=59999900000, max_slot_completion_ns=1000000,
                  charged_bytes=4863*1028, undershoot=5000000-4863*1028)
    for phase in ('first','rest'):
        report[phase] = {}
        for direction in ('down','up'):
            sent = (6250 if direction == 'down' else 1250)*(1 if phase == 'first' else 59)
            accepted = (4000 if direction == 'down' else 863) if phase == 'first' else 0
            row = dict(sent=sent, input=sent, accept=accepted, denied=sent-accepted,
                       tx=accepted, peer=accepted, sink=accepted, duplicate_marks=0,
                       delivered_bytes=accepted*1000, charged_bytes=accepted*1028,
                       port=namespace['PORT'][phase,direction])
            for k in ('input','accept','denied'):
                row[k+'_bytes']=row[k]*1028
            report[phase][direction]=row
    return report


class QuotaContract(unittest.TestCase):
    def test_valid(self):
        self.assertTrue(check(example()))

    def test_counter_and_safety_failures(self):
        for mutate in (
            lambda r:r['rest']['up'].update(accept=1),
            lambda r:r['first']['down'].update(tx=0),
            lambda r:r.update(cleanup=False),
            lambda r:r.update(charged_bytes=5000001),
            lambda r:r.update(max_slot_completion_ns=10000001),
            lambda r:r['first']['up'].pop('input'),
        ):
            item=copy.deepcopy(example())
            mutate(item)
            with self.assertRaises((AssertionError, KeyError)):
                check(item)


if __name__ == '__main__':
    unittest.main(verbosity=2)
