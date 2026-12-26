"""Clients leave an uplink with the IPv6 address that the probes prove, not with any other one of the device."""
import dataclasses
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_config
import hn_render
import hn_xtables
from hn_platform import LAB
from test_core import base


def rows(platform):
    c, args = hn_config.validate(base()), ([1, 2, 3], [], {}, lambda *_: 0, 12)
    nft = [x.strip() for x in hn_render.nft(c, *args, platform).splitlines() if 'snat ip' in x or 'oifname' in x and 'masquerade' in x]
    return nft, *(hn_xtables.tables(f, c, *args, {}, platform)['nat']['HN_SNAT'] for f in (4, 6))


class Source(unittest.TestCase):
    def test_the_proven_address_comes_before_masquerade(self):
        moved = dataclasses.replace(LAB, wans=(dataclasses.replace(LAB.wans[0], addr6='fd42:6:71::1'), *LAB.wans[1:]))
        nft, four, six = rows(moved)
        self.assertIn('oifname "hnw1" ip6 saddr != fe80::/10 snat ip6 to fd42:6:71::1', nft[0])
        self.assertEqual(six[0], '-o hnw1 ! -s fe80::/10 -j SNAT --to-source fd42:6:71::1')
        self.assertLess(six.index(six[0]), six.index('-o hnw1 -j MASQUERADE'), 'what is link-local still finds masquerade')
        self.assertFalse([r for r in four if 'SNAT' in r])

    def test_an_uplink_without_ipv6_keeps_masquerade_alone(self):
        nft, _four, six = rows(dataclasses.replace(LAB, wans=tuple(dataclasses.replace(w, addr6=None, via6=None) for w in LAB.wans)))
        self.assertFalse([r for r in (*nft, *six) if 'snat ip6' in r or 'SNAT' in r])
        self.assertIn('-o hnw1 -j MASQUERADE', six)


if __name__ == '__main__':
    unittest.main()
