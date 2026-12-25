"""Unit tests for scripts/check_release_report.py (Backlog B18)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import check_release_report as crr


def valid_report(**over):
    base = {
        'mode': 'LAB_ONLY',
        'target': 'd5h-ea62',
        'hardwareVerified': False,
        'overall': 'PASS',
        'claims': [{'text': 'Offline unit tests passed', 'label': 'CONFIRMED'}],
        'gates': {
            'evidence_register': 'PASS',
            'hygiene_check': 'PASS',
            'recovery_readiness': 'PASS',
            'unit_tests': 'PASS',
        },
    }
    base.update(over)
    return base


class ReleaseReportTests(unittest.TestCase):
    def test_valid_report_passes(self):
        self.assertEqual(crr.validate_report(valid_report()), [])

    def test_hard_fails_on_missing_labels_failed_gates_and_scope_violations(self):
        self.assertTrue(any('INVALID_EVIDENCE_LABEL' in e for e in crr.validate_report(valid_report(claims=[{'text': 'x', 'label': 'MAYBE'}]))))
        self.assertTrue(any('INVALID_TARGET' in e for e in crr.validate_report(valid_report(target='other-router'))))
        self.assertTrue(any('LAB_ONLY_CANNOT_CLAIM_HARDWARE_VERIFIED' in e for e in crr.validate_report(valid_report(hardwareVerified=True))))
        bad_gates = dict(valid_report()['gates'], recovery_readiness='BLOCKED')
        self.assertTrue(any('OVERALL_PASS_WITH_UNPASSED_GATES' in e for e in crr.validate_report(valid_report(gates=bad_gates, overall='PASS'))))
        self.assertEqual(crr.validate_report(valid_report(gates=bad_gates, overall='BLOCKED')), [])
        incomplete = dict(valid_report()['gates'])
        del incomplete['hygiene_check']
        self.assertTrue(any('MISSING_REQUIRED_GATE' in e for e in crr.validate_report(valid_report(gates=incomplete, overall='BLOCKED'))))


if __name__ == '__main__':
    unittest.main()
