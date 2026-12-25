"""Hardening tests for hn_vpn.py covering AUDIT F11 findings."""
import base64
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_vpn as vpn

KEY = base64.b64encode(bytes(range(32))).decode()
VALID_PBK = base64.urlsafe_b64encode(bytes(range(32))).decode().rstrip('=')
WG = (
    f'[Interface]\nPrivateKey={KEY}\nAddress=10.9.0.2/32\nDNS=9.9.9.9\n'
    f'[Peer]\nPublicKey={KEY}\nAllowedIPs=0.0.0.0/0\nEndpoint=vpn.example.com:51820\n'
)
VLESS = (
    'vless://6f9619ff-8b86-4011-b42d-00c04fc964ff@vpn.example.com:443'
    f'?type=tcp&security=reality&pbk={VALID_PBK}&sid=ab12&sni=example.com#ok'
)


class VpnHardeningTests(unittest.TestCase):
    def test_valid_wg_and_vless_still_accepted(self):
        self.assertEqual(vpn.parse_wireguard(WG, 'wg')['port'], 51820)
        self.assertEqual(vpn.parse_vless(VLESS, 'vl', ['9.9.9.9'])['publicKey'], VALID_PBK)

    def test_wireguard_rejects_duplicate_interface_and_duplicate_scalar_keys(self):
        dup_iface = '[Interface]\nPrivateKey=' + KEY + '\n' + WG
        with self.assertRaisesRegex(ValueError, '^INVALID_WG_CONF$'):
            vpn.parse_wireguard(dup_iface, 'wg')
        dup_key = WG.replace(f'PrivateKey={KEY}', f'PrivateKey={KEY}\nPrivateKey={KEY}')
        with self.assertRaisesRegex(ValueError, '^INVALID_WG_CONF$'):
            vpn.parse_wireguard(dup_key, 'wg')

    def test_wireguard_allows_repeated_list_keys(self):
        multi = WG.replace('DNS=9.9.9.9', 'DNS=9.9.9.9\nDNS=1.1.1.1')
        self.assertEqual(vpn.parse_wireguard(multi, 'wg')['dns'], ['9.9.9.9', '1.1.1.1'])

    def test_wireguard_rejects_loopback_and_unspecified_interface_address(self):
        for bad in ('127.0.0.1/32', '0.0.0.0/32', '::1/128'):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, '^INVALID_WG_ADDRESS$'):
                vpn.parse_wireguard(WG.replace('10.9.0.2/32', bad), 'wg')

    def test_vless_rejects_duplicate_query_params(self):
        for suffix in ('&sni=evil.example', '&SNI=evil.example', '&security=none'):
            with self.subTest(suffix=suffix), self.assertRaisesRegex(ValueError, '^INVALID_VLESS_LINK$'):
                vpn.parse_vless(VLESS.replace('#ok', suffix + '#ok'), 'vl', ['9.9.9.9'])

    def test_vless_rejects_non_canonical_reality_public_key(self):
        # Last base64url char 'B' leaves non-zero trailing padding bits for 32 bytes.
        bad_pbk = VALID_PBK[:-1] + 'B'
        with self.assertRaisesRegex(ValueError, '^INVALID_KEY$'):
            vpn.parse_vless(VLESS.replace(VALID_PBK, bad_pbk), 'vl', ['9.9.9.9'])


if __name__ == '__main__':
    unittest.main()
