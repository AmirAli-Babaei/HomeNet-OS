"""Unit tests for hn_service.dispatch() and hn_service.tick() (LAB_ONLY, pure fakes)."""
from io import StringIO
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_service as svc
from hn_core import DataplaneError


class FakeCore:
    def __init__(self, fail_tick=False):
        self.calls = []
        self.fail_tick = fail_tick

    def status(self):
        return {'revision': 7}

    def apply(self, config, revision, confirm_seconds):
        self.calls.append(('apply', config, revision, confirm_seconds))

    def confirm(self, revision):
        self.calls.append(('confirm', revision))

    def revert(self):
        self.calls.append(('revert',))

    def restore(self, target, revision, confirm_seconds):
        self.calls.append(('restore', target, revision, confirm_seconds))

    def profile_import(self, tid, name, text, dns):
        self.calls.append(('profile_import', tid, name, text, dns))

    def profile_remove(self, tid):
        self.calls.append(('profile_remove', tid))

    def tick(self):
        self.calls.append(('tick',))
        if self.fail_tick:
            raise DataplaneError('simulated-failure')


class FakeLab:
    def __init__(self):
        self.issued = set()
        self.calls = []

    def ask(self, source):
        self.calls.append(('ask', source))
        return f'reply:{source}'

    def outage(self, wan, on):
        self.calls.append(('outage', wan, on))

    def wireguard(self, i):
        return f'wg-{i}'

    def xray(self, i, transport):
        return f'xray-{i}-{transport}'


class ServiceDispatchTests(unittest.TestCase):
    def setUp(self):
        self.core = FakeCore()
        self.lab = FakeLab()

    def test_mutating_and_status_operations(self):
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'status'}), {'revision': 7})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'apply', 'config': {'a': 1}, 'revision': 2}), {'revision': 7})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'apply', 'config': {}, 'revision': 3, 'confirmSeconds': 60}), {'revision': 7})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'confirm', 'revision': 3}), {'revision': 7})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'revert'}), {'revision': 7})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'restore', 'target': 1, 'revision': 3, 'confirmSeconds': 30}), {'revision': 7})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'profile-import', 'id': 1, 'name': 't1', 'text': 'cfg'}), {'revision': 7})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'profile-remove', 'id': 1}), {'revision': 7})
        self.assertEqual(self.core.calls, [
            ('apply', {'a': 1}, 2, 0),
            ('apply', {}, 3, 60),
            ('confirm', 3),
            ('revert',),
            ('restore', 1, 3, 30),
            ('profile_import', 1, 't1', 'cfg', []),
            ('profile_remove', 1),
        ])

    def test_unknown_operation_rejected(self):
        for bad in (None, '', 'shutdown', 'exec'):
            with self.subTest(op=bad), self.assertRaisesRegex(ValueError, '^UNKNOWN_OPERATION$'):
                svc.dispatch(self.core, self.lab, {'op': bad})

    def test_probe_allowlist(self):
        for src in ('10.200.0.10', '10.200.0.11', 'fd42:6:200::10', 'fd42:6:200::11'):
            self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'probe', 'source': src}), {'reply': f'reply:{src}'})
        for bad in (None, '127.0.0.1', '8.8.8.8', '10.200.0.12'):
            with self.subTest(source=bad), self.assertRaisesRegex(ValueError, '^INVALID_SOURCE$'):
                svc.dispatch(self.core, self.lab, {'op': 'probe', 'source': bad})

    def test_lab_outage_validation(self):
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'lab-outage', 'wan': 2, 'on': True}), {'accepted': True})
        self.assertEqual(self.lab.calls, [('outage', 2, True)])
        for payload in (
            {'op': 'lab-outage', 'wan': 0, 'on': True},
            {'op': 'lab-outage', 'wan': 4, 'on': False},
            {'op': 'lab-outage', 'wan': True, 'on': True},
            {'op': 'lab-outage', 'wan': 1, 'on': 1},
        ):
            with self.subTest(payload=payload), self.assertRaisesRegex(ValueError, '^INVALID_WAN$'):
                svc.dispatch(self.core, self.lab, payload)

    def test_lab_profile_once_per_id_and_bounds(self):
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'lab-profile', 'id': 1, 'type': 'wireguard'}), {'text': 'wg-1'})
        self.assertEqual(svc.dispatch(self.core, self.lab, {'op': 'lab-profile', 'id': 2, 'type': 'vless'}), {'text': 'xray-2-raw'})
        for bad_id in (1, 0, 9, True, '3', None):
            with self.subTest(bad_id=bad_id), self.assertRaisesRegex(ValueError, '^INVALID_ID$'):
                svc.dispatch(self.core, self.lab, {'op': 'lab-profile', 'id': bad_id, 'type': 'vless'})

    def test_tick_handles_dataplane_error(self):
        failing = FakeCore(fail_tick=True)
        buf = StringIO()
        with patch('sys.stdout', buf):
            svc.tick(failing)
        self.assertEqual(failing.calls, [('tick',)])
        self.assertIn('HN_ERROR DataplaneError simulated-failure', buf.getvalue())


if __name__ == '__main__':
    unittest.main()
