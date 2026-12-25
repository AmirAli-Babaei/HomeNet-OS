"""Hardening tests for hn_config.migrate() malformed legacy payloads."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_config as cfg


class MigrateHardeningTests(unittest.TestCase):
    def base_old(self):
        return {
            'mode': 'failover',
            'weights': [2, 1, 1],
            'enabled': [True, True, True],
            'order': [1, 2, 3],
            'rules': [],
        }

    def test_missing_top_level_keys_raise_invalid_config(self):
        for key in ('mode', 'weights', 'enabled', 'order', 'rules'):
            old = self.base_old()
            del old[key]
            with self.subTest(missing=key), self.assertRaisesRegex(ValueError, '^INVALID_CONFIG$'):
                cfg.migrate(old)

    def test_non_list_rules_raises_invalid_config(self):
        for bad_rules in (None, {}, 'none', 123):
            old = self.base_old()
            old['rules'] = bad_rules
            with self.subTest(rules=bad_rules), self.assertRaisesRegex(ValueError, '^INVALID_CONFIG$'):
                cfg.migrate(old)

    def test_non_dict_or_incomplete_rule_raises_invalid_rule(self):
        for bad_rule in (
            None,
            'bad',
            {'ip': '10.200.0.10'},
            {'ip': '10.200.0.10', 'mode': 'forced', 'protocol': None, 'port': None},
        ):
            old = self.base_old()
            old['rules'] = [bad_rule]
            with self.subTest(rule=bad_rule), self.assertRaisesRegex(ValueError, '^INVALID_RULE$'):
                cfg.migrate(old)


if __name__ == '__main__':
    unittest.main()
