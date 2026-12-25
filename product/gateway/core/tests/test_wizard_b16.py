"""Unit tests for hn_wizard.py (Backlog B16: numbered migration & atomic wizard)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_wizard as wz


class WizardAndMigrationTests(unittest.TestCase):
    def test_numbered_migration_chain_and_future_schema_refusal(self):
        v0 = {'wanMode': 'weighted', 'devices': []}
        v2 = wz.migrate_chain(v0)
        self.assertEqual(v2['schema_version'], 2)
        self.assertEqual(v2['wan']['mode'], 'weighted')
        self.assertEqual(v2['time']['utcOffsetMinutes'], 210)
        self.assertEqual(v2['ipv6Mode'], 'slaac_ula')

        for bad in ({'schema_version': 99}, {'schema_version': -1}, 'not-a-dict'):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                wz.migrate_chain(bad)

    def test_atomic_first_run_wizard_keeps_wan_closed_on_failure(self):
        w = wz.FirstRunWizard()
        self.assertFalse(w.wan_open)
        with self.assertRaisesRegex(ValueError, '^WEAK_ADMIN_PASSWORD$'):
            w.commit(admin_password='short', salt='synthetic-salt')
        self.assertFalse(w.completed)
        self.assertFalse(w.wan_open)
        self.assertIsNone(w.committed)

        with self.assertRaisesRegex(ValueError, '^INVALID_WAN_MODE$'):
            w.commit(admin_password='StrongLabPass#2026', salt='synthetic-salt', wan_mode='bogus')
        self.assertFalse(w.wan_open)

        res = w.commit(admin_password='StrongLabPass#2026', salt='synthetic-salt', utc_offset_minutes=210, wan_mode='failover')
        self.assertTrue(res['completed'])
        self.assertTrue(res['wanOpen'])
        self.assertNotIn('StrongLabPass#2026', str(w.committed))
        with self.assertRaisesRegex(ValueError, '^ALREADY_INITIALIZED$'):
            w.commit(admin_password='StrongLabPass#2026', salt='synthetic-salt')


if __name__ == '__main__':
    unittest.main()
