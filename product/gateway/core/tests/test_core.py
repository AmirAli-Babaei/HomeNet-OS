"""Host-side tests of the pure modules: python -m unittest discover -s product/gateway/core/tests"""
import base64
import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_config as cfg
import hn_health as health
import hn_render as render
import hn_vpn as vpn

KEY = base64.b64encode(bytes(range(32))).decode()
WG = f'[Interface]\nPrivateKey={KEY}\nAddress=10.9.0.2/32\nDNS=9.9.9.9\n[Peer]\nPublicKey={KEY}\nAllowedIPs=0.0.0.0/0\nEndpoint=vpn.example.com:51820\n'
LINK = 'vless://6f9619ff-8b86-4011-b42d-00c04fc964ff@vpn.example.com:443?type=tcp&security=reality&pbk=' + 'A' * 43 + '&sid=ab12&sni=example.com&flow=xtls-rprx-vision#x'


def base(**kw):
    c = copy.deepcopy(cfg.DEFAULT)
    c['devices'] = [{'id': 1, 'name': 'گوشی', 'ipv4': '10.200.0.10', 'ipv6': 'fd42:6:200::10', 'group': None, 'downKbit': 0, 'upKbit': 0,
                     'dailyBytes': 0, 'monthlyBytes': 0, 'hours': [0, 24], 'blocked': False}]
    c['vpn']['tunnels'] = [{'id': 1, 'enabled': True, 'bond': False}]
    c.update(kw)
    return c


def nft(c, alive=(1, 2, 3), up=(), used=0, hour=12, kind='wireguard'):
    return render.nft(cfg.validate(c), list(alive), list(up), {1: {'type': kind}}, lambda *_: used, hour)


VPN_RULE = [{'device': 1, 'action': 'vpn', 'wan': None, 'tunnels': [1], 'protocol': None, 'port': None}]


class Config(unittest.TestCase):
    def rejects(self, code, change):
        c = base()
        change(c)
        with self.assertRaisesRegex(ValueError, f'^{code}$'):
            cfg.validate(c, profiles={1: {'type': 'wireguard'}})

    def test_valid_and_not_mutated(self):
        c = base()
        before = copy.deepcopy(c)
        cfg.validate(c)
        self.assertEqual(c, before)

    def test_rejections(self):
        d = lambda **kw: (lambda c: c['devices'][0].update(kw))
        for code, change in [
                ('INVALID_CONFIG', lambda c: c.update(extra=1)), ('INVALID_WEIGHTS', lambda c: c['wan'].update(weights=[True, 1, 1])),
                ('INVALID_ORDER', lambda c: c['wan'].update(order=[1, 1, 2])), ('INVALID_ADDRESS', d(ipv4='10.200.0.1')),
                ('INVALID_ADDRESS', d(ipv4='10.200.0.10; drop')), ('INVALID_ADDRESS', d(ipv4='8.8.8.8')), ('INVALID_ADDRESS', d(ipv6='fd42:6:200::10%x')),
                ('ZONE_MISMATCH', d(ipv6='fd42:6:201::10')), ('INVALID_LIMIT', d(downKbit=1)), ('INVALID_LIMIT', d(downKbit=False)),
                ('INVALID_LIMIT', d(dailyBytes=-1)), ('UNKNOWN_GROUP', d(group=3)), ('INVALID_SCHEDULE', d(hours=[5, 5])), ('INVALID_NAME', d(name='a\nb')),
                ('DUPLICATE_ADDRESS', lambda c: c['devices'].append({**c['devices'][0], 'id': 2})),
                ('DUPLICATE_DEVICE', lambda c: c['devices'].append({**c['devices'][0], 'ipv4': '10.200.0.12', 'ipv6': None})),
                ('INVALID_DOMAIN', lambda c: c['dns'].update(blocked=['a/b'])), ('INVALID_DOMAIN', lambda c: c['dns'].update(blocked=['x\nserver=1.1.1.1'])),
                ('UNKNOWN_PROFILE', lambda c: c['vpn']['tunnels'].append({'id': 2, 'enabled': True, 'bond': False})),
                ('BOND_NEEDS_VLESS', lambda c: c['vpn']['tunnels'][0].update(bond=True)),
                ('UNKNOWN_TUNNEL', lambda c: c.update(rules=[{**VPN_RULE[0], 'tunnels': [5]}])),
                ('INVALID_BLOCK', lambda c: c['firewall']['blocks'].append({'device': None, 'protocol': None, 'port': None, 'destination': None}))]:
            with self.subTest(code=code):
                self.rejects(code, change)

    def test_migration_keeps_limits_and_denials(self):
        old = {'mode': 'weighted', 'weights': [2, 1, 1], 'enabled': [True, False, True], 'order': [3, 1, 2], 'qosKbit': 512, 'uploadKbit': 0, 'groupKbit': 900,
               'quotaBytes': 1000, 'monthlyQuotaBytes': 0, 'startHour': 8, 'endHour': 22,
               'rules': [{'ip': '10.200.0.11', 'mode': 'forced', 'wan': 2, 'protocol': None, 'port': None}, {'ip': '10.200.0.10', 'mode': 'vpn', 'wan': 1, 'protocol': 'tcp', 'port': 443}]}
        c = cfg.validate(cfg.migrate(old))
        self.assertEqual((c['wan']['order'], c['groups'][0]['dailyBytes'], c['devices'][0]['downKbit'], c['devices'][1]['hours']), ([3, 1, 2], 1000, 512, [8, 22]))
        self.assertEqual(c['firewall']['blocks'], [{'device': 1, 'protocol': 'tcp', 'port': 443, 'destination': None}])

    def test_migration_rejects_unknown_legacy_rule_address(self):
        old = {'mode': 'failover', 'weights': [2, 1, 1], 'enabled': [True, True, True], 'order': [1, 2, 3],
               'rules': [{'ip': '192.0.2.10', 'mode': 'vpn', 'wan': 1, 'protocol': None, 'port': None}]}
        for address in ('192.0.2.10', '10.200.0.12', None):
            old['rules'][0]['ip'] = address
            with self.subTest(address=address), self.assertRaisesRegex(ValueError, '^INVALID_RULE$'):
                cfg.migrate(old)

    def test_persian_name(self):
        c = base()
        c['devices'][0]['name'] = 'لپ\u200cتاپ'
        self.assertEqual(cfg.validate(c)['devices'][0]['name'], 'لپ\u200cتاپ')

    def test_hours_wrap(self):
        self.assertEqual([cfg.in_hours([22, 6], h) for h in (21, 22, 0, 5, 6)], [False, True, True, True, False])


class Render(unittest.TestCase):
    def test_kill_switch(self):
        down, up = nft(base(rules=VPN_RULE)), nft(base(rules=VPN_RULE), up=[1])
        self.assertIn('ip saddr 10.200.0.10 counter drop comment "kill_switch"', down)
        self.assertIn('ip6 saddr fd42:6:200::10 counter drop comment "kill_switch"', down)
        self.assertIn('th dport 53 counter drop comment "vpn_dns_down"', down)
        self.assertNotIn('kill_switch', up)
        self.assertIn('ip saddr 10.200.0.10 ct mark set 17 goto steer', up)
        self.assertIn('redirect to :5301', up)
        self.assertIn('ct status dnat meta l4proto { tcp, udp } th dport 5301-5308 accept', up)
        for text in (up, down):
            self.assertIn('comment "unknown6"', text)

    def test_global_vpn_dns_covers_unlisted_and_respects_exemptions(self):
        global_vpn = [{'device': None, 'action': 'vpn', 'wan': None, 'tunnels': [1], 'protocol': None, 'port': None}]
        exempt_wan = {'device': 1, 'action': 'forced', 'wan': 1, 'tunnels': [], 'protocol': None, 'port': None}
        c_down = base(rules=global_vpn, unknownDevices='allow')
        down = nft(c_down, up=[])
        self.assertIn('meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down"', down)
        up = nft(c_down, up=[1])
        self.assertIn('iifname { "hnlan", "hnguest" } meta l4proto { tcp, udp } th dport 53 redirect to :5301', up)
        self.assertNotIn('redirect to :53\n', up)

        c_mixed = base(rules=[exempt_wan, *global_vpn], unknownDevices='allow')
        mixed_down = nft(c_mixed, up=[])
        self.assertIn('ip saddr != { 10.200.0.10 } meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down"', mixed_down)
        self.assertIn('ip6 saddr != { fd42:6:200::10 } meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down"', mixed_down)
        mixed_up = nft(c_mixed, up=[1])
        self.assertLess(
            mixed_up.index('ip saddr 10.200.0.10 meta l4proto { tcp, udp } th dport 53 redirect to :53'),
            mixed_up.index('iifname { "hnlan", "hnguest" } meta l4proto { tcp, udp } th dport 53 redirect to :5301'),
        )
        c_mixed['dns']['enforce'] = False
        mixed_open = nft(c_mixed, up=[1])
        self.assertLess(
            mixed_open.index('ip saddr 10.200.0.10 meta l4proto { tcp, udp } th dport 53 return'),
            mixed_open.index('iifname { "hnlan", "hnguest" } meta l4proto { tcp, udp } th dport 53 redirect to :5301'),
        )

    def test_specific_rule_first(self):
        c = base(rules=[{'device': None, 'action': 'forced', 'wan': 3, 'tunnels': [], 'protocol': None, 'port': None},
                        {'device': 1, 'action': 'forced', 'wan': 2, 'tunnels': [], 'protocol': None, 'port': None},
                        {'device': 1, 'action': 'preferred', 'wan': 1, 'tunnels': [], 'protocol': 'tcp', 'port': 443}])
        t = nft(c)
        self.assertLess(t.index('tcp dport 443 ct mark set 1'), t.index('ip saddr 10.200.0.10 ct mark set 2'))
        self.assertLess(t.index('ip saddr 10.200.0.10 ct mark set 2'), t.index('ct mark set 3 goto steer'))

    def test_quota(self):
        c = base()
        c['devices'][0]['dailyBytes'] = 1000
        self.assertIn('quota d1_day { over 400 bytes }', nft(c, used=600))
        self.assertNotIn('quota d1_day', nft(c, used=1000))
        self.assertIn('counter drop comment "quota"', nft(c, used=1000))

    def test_neighbour_discovery_is_not_policy_traffic(self):
        t = nft(base(rules=VPN_RULE))
        self.assertLess(t.index('fib daddr type { local, broadcast, multicast } return'), t.index('kill_switch'))

    def test_no_wan_denies(self):
        self.assertIn('counter drop comment "no_wan"', nft(base(), alive=()))

    def test_tc(self):
        c = base()
        self.assertEqual(render.tc(c), [])
        c['devices'][0]['upKbit'] = 1000
        self.assertTrue(any('hnifbu' in x and 'ceil 1000kbit' in x for x in render.tc(c)))


class Health(unittest.TestCase):
    def test_hysteresis(self):
        h = health.Hysteresis()
        self.assertEqual([h.update(x) for x in (True, False, True, False, False, True, True)], [True, True, True, True, False, False, True])

    def test_latency_does_not_flap(self):
        s = health.LatencyOrder()
        for i, r in ((1, 20), (2, 22), (3, None)):
            s.observe(i, r)
        self.assertEqual(s.order([1, 2, 3])[0], 1)
        s.rtt = {1: 22, 2: 20}
        self.assertEqual([s.order([1, 2])[0] for _ in range(5)], [1] * 5)
        s.rtt = {1: 80, 2: 20}
        self.assertEqual([s.order([1, 2])[0] for _ in range(3)], [1, 1, 2])
        self.assertEqual(s.order([1]), [1])


class Vpn(unittest.TestCase):
    def test_wireguard(self):
        p = vpn.parse_wireguard(WG, 'a')
        self.assertEqual((p['host'], p['port'], p['ipv6']), ('vpn.example.com', 51820, False))
        self.assertNotIn(KEY, str(vpn.public(p)))
        for old, new, code in [('DNS=9.9.9.9', 'PostUp=rm -rf /', 'WG_HOOKS_REFUSED'), ('0.0.0.0/0', '10.0.0.0/8', 'WG_FULL_TUNNEL_REQUIRED'),
                               ('DNS=9.9.9.9', '', 'VPN_DNS_REQUIRED'), ('vpn.example.com', '-x', 'INVALID_ENDPOINT'), (KEY, 'AAAA', 'INVALID_KEY')]:
            with self.subTest(code=code), self.assertRaisesRegex(ValueError, code):
                vpn.parse_wireguard(WG.replace(old, new), 'a')

    def test_vless(self):
        p = vpn.parse_vless(LINK, 'a', ['9.9.9.9'])
        self.assertEqual((p['transport'], p['flow'], p['shortId']), ('raw', 'xtls-rprx-vision', 'ab12'))
        self.assertNotIn(p['uuid'], str(vpn.public(p)))
        self.assertTrue(vpn.xray_config(1, p, True)['outbounds'][0]['streamSettings']['sockopt']['tcpMptcp'])
        for old, new, code in [('security=reality', 'security=none', 'ENCRYPTION_REQUIRED'), ('type=tcp', 'type=ws', 'UNSUPPORTED_TRANSPORT'),
                               ('sid=ab12', 'allowInsecure=1', 'INSECURE_TLS_REFUSED'), ('A' * 43, 'A', 'INVALID_KEY'), ('6f9619ff', 'zz', 'INVALID_VLESS_LINK')]:
            with self.subTest(code=code), self.assertRaisesRegex(ValueError, code):
                vpn.parse_vless(LINK.replace(old, new), 'a', ['9.9.9.9'])


if __name__ == '__main__':
    unittest.main()
