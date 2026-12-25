"""Unit tests for hn_parental.py (Backlog B10: pause, sleep, weekly, quarantine)."""
from datetime import datetime, timezone
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_parental as pr


def ts(y, m, d, hh, mm):
    return int(datetime(y, m, d, hh, mm, tzinfo=timezone.utc).timestamp())


class ParentalTests(unittest.TestCase):
    def test_quarantine_and_pause_take_precedence(self):
        pol = {'paused': False, 'quarantineUnknown': True, 'sleep': None, 'weeklyAllowed': {}}
        # 2026-12-26 is Saturday.
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 26, 10, 0), known_device=False), ('block', 'quarantined'))
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 26, 10, 0), known_device=True), ('allow', 'allowed'))
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 26, 10, 0), group_paused=True), ('block', 'paused'))
        self.assertEqual(pr.evaluate_access({**pol, 'paused': True}, now_epoch_s=ts(2026, 12, 26, 10, 0)), ('block', 'paused'))

    def test_sleep_window_wraps_midnight_in_tehran_time(self):
        # Sleep 22:00..06:30 local (Tehran +03:30)
        pol = {'sleep': {'startMin': 22 * 60, 'endMin': 6 * 60 + 30}}
        # 20:00 UTC = 23:30 Tehran -> sleep-window
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 26, 20, 0)), ('block', 'sleep-window'))
        # 02:00 UTC = 05:30 Tehran -> sleep-window
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 27, 2, 0)), ('block', 'sleep-window'))
        # 04:00 UTC = 07:30 Tehran -> allowed
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 27, 4, 0)), ('allow', 'allowed'))

    def test_weekly_allowed_windows_and_blocked_day(self):
        pol = {'weeklyAllowed': {'sat': {'startMin': 14 * 60, 'endMin': 20 * 60}, 'sun': None}}
        # 12:00 UTC = 15:30 Tehran (Saturday) -> allowed
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 26, 12, 0)), ('allow', 'allowed'))
        # 08:00 UTC = 11:30 Tehran (Saturday) -> outside
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 26, 8, 0)), ('block', 'outside-allowed-window'))
        # 12:00 UTC = 15:30 Tehran (Sunday) -> None means blocked all day
        self.assertEqual(pr.evaluate_access(pol, now_epoch_s=ts(2026, 12, 27, 12, 0)), ('block', 'outside-allowed-window'))

    def test_invalid_policy_rejected(self):
        with self.assertRaisesRegex(ValueError, '^INVALID_WINDOW$'):
            pr.validate_policy({'sleep': {'startMin': 100, 'endMin': 100}})
        with self.assertRaisesRegex(ValueError, '^INVALID_DAY$'):
            pr.validate_policy({'weeklyAllowed': {'funday': None}})


if __name__ == '__main__':
    unittest.main()
