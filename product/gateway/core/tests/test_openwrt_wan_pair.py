"""Offline checks for OpenWrt WAN-pair topology validation."""
import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_openwrt


DUMP = {'interface': [
    {'interface': 'lan', 'up': True, 'l3_device': 'br-lan',
     'ipv4-address': [{'address': '192.168.1.1', 'mask': 24}]},
    {'interface': 'wan', 'up': True, 'l3_device': 'eth0',
     'ipv4-address': [{'address': '192.0.2.2', 'mask': 24}], 'dns-server': ['9.9.9.9']},
    {'interface': 'wan6', 'up': True, 'l3_device': 'eth0',
     'ipv6-address': [{'address': '2001:db8::2', 'mask': 64}],
     'route': [{'target': '::', 'mask': 0, 'nexthop': 'fe80::1'}]},
]}


class WanPairDevice(unittest.TestCase):
    def test_same_device_and_down_secondary(self):
        profile = hn_openwrt.platform('zlt-x28', DUMP, [('wan', 'wan6')])
        self.assertEqual((profile.wans[0].dev, profile.wans[0].addr6), ('eth0', '2001:db8::2'))
        dump = copy.deepcopy(DUMP)
        dump['interface'][2]['up'] = False
        self.assertIsNone(hn_openwrt.platform('zlt-x28', dump, [('wan', 'wan6')]).wans[0].addr6)

    def test_up_secondary_must_use_the_primary_device(self):
        for target in ('zlt-x28', 'd5h-ea62'):
            for dev in ('eth1', None, ''):
                dump = copy.deepcopy(DUMP)
                dump['interface'][2]['l3_device'] = dev
                with self.subTest(target=target, dev=dev), self.assertRaisesRegex(ValueError, '^WAN_DEVICE_MISMATCH$'):
                    hn_openwrt.platform(target, dump, [('wan', 'wan6')])


if __name__ == '__main__':
    unittest.main()
