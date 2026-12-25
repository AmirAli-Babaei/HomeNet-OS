"""Unit tests for hn_dns_policy.py (Backlog B12)."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_dns_policy as dp


class DnsPolicyTests(unittest.TestCase):
    def test_three_class_precedence(self):
        kw = {
            'blocked': ('ads.example.com', 'evil.bank.example.ir'),
            'bank': ('bank.example.ir',),
            'gov': ('gov.example.ir',),
            'geosite_ir': ('ir',),
        }
        self.assertEqual(dp.classify_dns_query('evil.bank.example.ir', **kw), ('block', 'blocked-list'))
        self.assertEqual(dp.classify_dns_query('portal.bank.example.ir', **kw), ('direct_ir', 'bank'))
        self.assertEqual(dp.classify_dns_query('id.gov.example.ir', **kw), ('direct_ir', 'gov'))
        self.assertEqual(dp.classify_dns_query('news.example.ir.', **kw), ('direct_ir', 'geosite-ir'))
        self.assertEqual(dp.classify_dns_query('api.example.org', **kw), ('tunnel', 'default-tunnel'))
        self.assertEqual(dp.classify_dns_query('', **kw), ('block', 'invalid-domain'))

    def test_rebinding_and_poison_detection(self):
        for bad, reason in (
            ('10.10.34.35', 'known-poison-ip'),
            ('127.0.0.1', 'loopback'),
            ('0.0.0.0', 'unspecified'),
            ('169.254.1.1', 'link-local'),
            ('192.168.1.1', 'private-rebinding'),
            ('100.64.0.10', 'cgnat-rebinding'),
            ('fe80::1', 'link-local'),
            ('::1', 'loopback'),
            ('fd00::1', 'private-rebinding'),
            ('fe80::1%eth0', 'invalid-ip'),
        ):
            with self.subTest(bad=bad):
                res = dp.assess_dns_answers([bad])
                self.assertFalse(res['ok'])
                self.assertEqual(res['reason'], reason)

        # Public documentation/test IPs (RFC 5737 / RFC 3849) when allow_private=True
        self.assertTrue(dp.assess_dns_answers(['1.1.1.1', '8.8.8.8'])['ok'])
        self.assertTrue(dp.assess_dns_answers(['192.168.1.10'], allow_private=True)['ok'])
        # Even with allow_private=True, known poison IP is still rejected.
        self.assertFalse(dp.assess_dns_answers(['10.10.34.34'], allow_private=True)['ok'])
        self.assertFalse(dp.assess_dns_answers([])['ok'])


if __name__ == '__main__':
    unittest.main()
