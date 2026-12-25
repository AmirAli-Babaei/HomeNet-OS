"""Unit tests for hn_band_lock.py (Backlog B14: user-configurable, Auto default, rollback)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_band_lock as bl

CAPS = {'lte': ['B1', 'B3', 'B7', 'B20', 'B28'], 'nr': ['N78'], 'cellLock': True}


class BandLockTests(unittest.TestCase):
    def test_auto_is_default_and_never_hardcoded(self):
        p = bl.default_profile(1)
        self.assertEqual(p, {'sim': 1, 'mode': 'auto', 'lte': [], 'nr': [], 'cell': None})
        self.assertEqual(bl.validate_band_lock(p, {})['mode'], 'auto')
        # Auto with bands attached is rejected.
        with self.assertRaisesRegex(ValueError, '^AUTO_MUST_BE_EMPTY$'):
            bl.validate_band_lock({**p, 'lte': ['B3']}, CAPS)

    def test_optional_preset_and_capability_checks(self):
        p = bl.apply_preset(1, 'lte_b3_b7', CAPS)
        self.assertEqual((p['mode'], p['lte']), ('manual', ['B3', 'B7']))
        # Unknown/missing device capabilities fail closed.
        with self.assertRaisesRegex(ValueError, '^CAPABILITIES_UNKNOWN$'):
            bl.apply_preset(1, 'lte_b3_b7', {})
        # Unsupported band rejected.
        with self.assertRaisesRegex(ValueError, '^UNSUPPORTED_LTE_BAND$'):
            bl.validate_band_lock({'sim': 1, 'mode': 'manual', 'lte': ['B99'], 'nr': [], 'cell': None}, CAPS)
        with self.assertRaisesRegex(ValueError, '^UNSUPPORTED_NR_BAND$'):
            bl.validate_band_lock({'sim': 1, 'mode': 'manual', 'lte': [], 'nr': ['N77'], 'cell': None}, CAPS)
        # Cell lock rejected when unsupported or invalid PCI.
        with self.assertRaisesRegex(ValueError, '^CELL_LOCK_UNSUPPORTED$'):
            bl.validate_band_lock({'sim': 1, 'mode': 'manual', 'lte': [], 'nr': [], 'cell': {'earfcn': 1500, 'pci': 12}}, {'lte': ['B3']})
        with self.assertRaisesRegex(ValueError, '^INVALID_CELL$'):
            bl.validate_band_lock({'sim': 1, 'mode': 'manual', 'lte': [], 'nr': [], 'cell': {'earfcn': 1500, 'pci': 2000}}, CAPS)

    def test_transaction_stage_rollback_confirm_and_one_click_auto(self):
        tx = bl.BandLockTransaction(sim=1)
        manual = {'sim': 1, 'mode': 'manual', 'lte': ['B7', 'B3'], 'nr': ['N78'], 'cell': {'earfcn': 1500, 'pci': 42}}
        staged = tx.stage(manual, CAPS)
        self.assertEqual(staged['lte'], ['B3', 'B7'])
        # Double stage blocked until confirm/rollback.
        with self.assertRaisesRegex(ValueError, '^CONFIRM_PENDING$'):
            tx.stage(bl.default_profile(1), CAPS)
        # Rollback restores Auto cleanly.
        self.assertEqual(tx.rollback()['mode'], 'auto')
        # Stage again and confirm.
        tx.stage(manual, CAPS)
        self.assertEqual(tx.confirm()['mode'], 'manual')
        # One-click reset returns to Auto immediately.
        self.assertEqual(tx.reset_to_auto()['mode'], 'auto')


if __name__ == '__main__':
    unittest.main()
