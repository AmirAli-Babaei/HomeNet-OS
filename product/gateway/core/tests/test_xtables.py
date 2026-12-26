"""The xtables renderer must express the same policy as the nftables one."""
import copy
import dataclasses
from ipaddress import ip_address, ip_network
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import hn_backend
import hn_config as cfg
import hn_openwrt as openwrt
import hn_platform
import hn_render as render
import hn_vpn as vpn
import hn_xtables as xt
from test_core import LINK, VPN_RULE, WG, base

P = dataclasses.replace(hn_platform.LAB, dataplane='xtables', mptcp=False)
DUMP = {'interface': [
    {'interface': 'lan', 'up': True, 'l3_device': 'br-lan', 'ipv4-address': [{'address': '192.168.70.1', 'mask': 24}], 'route': []},
    {'interface': 'wan', 'up': True, 'l3_device': 'ccmni1', 'ipv4-address': [{'address': '10.20.30.40', 'mask': 32}],
     'route': [{'target': '0.0.0.0', 'mask': 0, 'nexthop': '0.0.0.0'}], 'dns-server': ['9.9.9.9', '2620:fe::9']},
    {'interface': 'fiber', 'up': True, 'l3_device': 'eth0.5', 'ipv4-address': [{'address': '192.168.1.20', 'mask': 24}],
     'route': [{'target': '0.0.0.0', 'mask': 0, 'nexthop': '192.168.1.1'}], 'dns-server': ['9.9.9.9']},
    {'interface': 'dsl', 'up': False}]}


def rules(c, fam=4, alive=(1, 2, 3), up=(), used=0, hour=12, kind='wireguard', seen=None):
    t = xt.tables(fam, cfg.validate(c), list(alive), list(up), {1: {'type': kind}}, lambda *_: used, hour, seen or {}, P)
    return {chain: rows for table in t.values() for chain, rows in table.items()}


class Xtables(unittest.TestCase):
    def test_kill_switch_both_families(self):
        for fam, ip, net in ((4, '10.200.0.10', '10.200.0.0/24'), (6, 'fd42:6:200::10', 'fd42:6:200::/64')):
            down, up = rules(base(rules=VPN_RULE), fam), rules(base(rules=VPN_RULE), fam, up=[1])
            self.assertIn(f'-s {ip} -j DROP', down['HN_SELECT'])
            self.assertIn(f'-s {ip} -p udp --dport 53 -j DROP', down['HN_ADMIT'])
            self.assertIn(f'-s {ip} -g HN_M17', up['HN_SELECT'])
            self.assertTrue(any('--to-ports 5301' in r for r in up['HN_DNAT']))
            for proto in ('udp', 'tcp'):
                self.assertIn(f'-i hnlan -s {net} -p {proto} --dport 53 -j ACCEPT', up['HN_IN'])
                self.assertIn(f'-i hnlan -m conntrack --ctstate DNAT -p {proto} --dport 5301:5308 -j ACCEPT', up['HN_IN'])
                self.assertNotIn(f'-i hnlan -p {proto} --dport 5301:5308 -j ACCEPT', up['HN_IN'])
        self.assertIn('HN_KNOWN', down)

    def test_accounting_precedes_tproxy(self):
        lan = rules(base(rules=VPN_RULE), up=[1], kind='vless')['HN_LAN']
        self.assertLess(lan.index('-j HN_UP'), lan.index('-j HN_STEER'))

    def test_a_packet_reads_few_rules_however_many_devices(self):
        one = base()['devices'][0]
        for n in (1, 16, 17, 100):
            c = base(devices=[{**one, 'id': i, 'ipv4': f'10.200.0.{i + 9}', 'ipv6': f'fd42:6:200::{i * 600:x}'} for i in range(1, n + 1)])
            for chain, flag, way in (('HN_UP', '-s', 'u'), ('HN_DOWN', '-d', 'd')):
                r = rules(c)
                for i in range(1, n + 1):  # follow the packet of each device
                    a, read, hits = ip_address(f'10.200.0.{i + 9}'), 0, []
                    todo = list(r[chain])
                    while todo:
                        words, read = todo.pop(0).split(), read + 1
                        if words[0] == flag and a in ip_network(words[1]):
                            hits.append(words[3])
                            todo = r[words[3]] + todo if words[3].startswith(chain) else todo
                    self.assertEqual([h for h in hits if not h.startswith(chain)], [f'HN_d{i}{way}'])
                    self.assertLessEqual(read, 26)
                six = [x for x in rules(c, 6)[chain] if '-j HN_d' in x]
                self.assertEqual(len(six), n, 'scattered addresses stay in one list')
            table = render.nft(cfg.validate(c), [1], [], {}, lambda *_: 0, 12)
            self.assertEqual(table.count(' vmap '), 4)
            self.assertEqual(table.count(' : jump '), 4 * n)

    def test_ipv6_local_and_multicast_each_have_a_rule(self):
        """ip6tables matches a combined list only if all of its types apply at once."""
        lan = rules(base(), 6)['HN_LAN']
        for kind in ('LOCAL', 'MULTICAST'):
            self.assertLess(lan.index(f'-m addrtype --dst-type {kind} -j RETURN'), lan.index('-s fe80::/10 -j DROP'))

    def test_dns_from_a_link_local_source_is_never_answered(self):
        """As in the nftables renderer (AUDIT F4), with and without a policy."""
        everyone = [{**VPN_RULE[0], 'device': None}]
        for c in (base(vpn={'tunnels': []}, rules=[]), base(rules=VPN_RULE), base(rules=everyone)):
            for up in ([], [1]):
                admit = rules(c, 6, up=up)['HN_ADMIT']
                for source in ('fe80::/10', '::/128'):
                    for proto in ('udp', 'tcp'):
                        self.assertIn(f'-s {source} -p {proto} --dport 53 -j DROP', admit)

    def test_forwarding_ends_closed(self):
        for fam in (4, 6):
            r = rules(base(), fam)
            self.assertEqual((r['HN_FWD'][-1], r['HN_IN'][-1]), ('-j DROP', '-j DROP'))

    def test_quota_is_shared_and_absolute(self):
        c = base()
        c['devices'][0]['dailyBytes'] = 1_000_000
        want = f'--match-set HNQ_d1_day src --bytes-lt {5000 + 400_000 - xt.MARGIN} -j DROP'
        for fam in (4, 6):
            r = rules(c, fam, used=600_000, seen={'HNQ_d1_day': 5000})
            for chain in ('HN_d1u', 'HN_d1d'):
                self.assertTrue(any(want in x for x in r[chain]))
        self.assertIn('-j DROP', rules(c, used=1_000_000)['HN_d1u'])

    def test_every_jump_has_a_target(self):
        c = base(rules=VPN_RULE, unknownDevices='block')
        c['groups'] = [{'id': 4, 'name': 'g', 'downKbit': 0, 'upKbit': 0, 'dailyBytes': 0, 'monthlyBytes': 5}]
        c['devices'][0]['group'] = 4
        for fam in (4, 6):
            r = rules(c, fam, up=[1])
            for rows in r.values():
                for row in rows:
                    target = row.split()[-1] if row.split()[-2] in ('-j', '-g') else ''
                    if target.startswith('HN_') and target != 'HN_GUARD':
                        self.assertIn(target, r)

    def test_restore_never_touches_live_counters(self):
        t = xt.tables(4, cfg.validate(base()), [1], [], {}, lambda *_: 0, 12, {}, P)
        text = xt.restore(t, {'mangle': {'HNC_d1u', 'HNC_d7u', 'HN_d7u', 'HN_GUARD'}}, ['HNC_d1u', 'HNC_d1d'])
        self.assertNotIn(':HNC_d1u', text)
        self.assertIn('-A HNC_d1d -j RETURN', text)
        self.assertTrue('-X HNC_d7u' in text and '-X HN_d7u' in text and ':HN_GUARD' not in text)

    def test_tc_uses_u32(self):
        c = base()
        c['devices'][0]['upKbit'] = 1000
        text = '\n'.join(xt.tc(cfg.validate(c), P))
        self.assertIn('u32 match ip src 10.200.0.10/32 classid', text)
        self.assertIn('u32 match ip6 src fd42:6:200::10/128 classid', text)
        self.assertNotIn('flower', text)

    def test_line_breaks_cannot_become_rules(self):
        evil = 'fd00::%a\n-A HN_FWD -j ACCEPT/128'
        c = base()
        for dest in (evil, 'fe80::1%eth0', 'fd00::%x/64'):
            c['firewall']['blocks'] = [{'device': None, 'protocol': None, 'port': None, 'destination': dest}]
            with self.subTest(dest=dest), self.assertRaisesRegex(ValueError, '^INVALID_DESTINATION$'):
                cfg.validate(c)
        for change in (lambda c: c['devices'][0].update(ipv6='fd42:6:200::10%a\nb'), lambda c: c['devices'][0].update(ipv4='10.200.0.10%a'),
                       lambda c: c['dns'].update(upstreams=['9.9.9.9%a\nb'])):
            c = base()
            change(c)
            with self.assertRaises(ValueError):
                cfg.validate(c)
        with self.assertRaisesRegex(ValueError, '^UNSAFE_RULE$'):
            xt.restore({'filter': {'HN_FWD': [f'-d {evil} -j DROP']}}, {}, [])

    def test_profiles_refuse_scopes(self):
        for old, new in (('9.9.9.9', 'fe80::1%eth0'), ('10.9.0.2/32', 'fe80::2%a b/64'), ('0.0.0.0/0', '0.0.0.0/0,fd00::%x/64'), ('vpn.example.com', '[fe80::1%x]')):
            with self.subTest(new=new), self.assertRaisesRegex(ValueError, '^INVALID_(WG_ADDRESS|ENDPOINT)$'):
                vpn.parse_wireguard(WG.replace(old, new), 'a')
        for old, new in (('sni=example.com', 'sni=fe80::1%25a%0Ab'), ('@vpn.example.com', '@[fe80::1%25a]')):
            with self.subTest(new=new), self.assertRaisesRegex(ValueError, '^INVALID_ENDPOINT$'):
                vpn.parse_vless(LINK.replace(old, new), 'a', ['9.9.9.9'])

    def test_bond_needs_mptcp(self):
        c = base()
        c['vpn']['tunnels'][0]['bond'] = True
        with self.assertRaisesRegex(ValueError, '^BOND_UNSUPPORTED$'):
            cfg.validate(c, P, {1: {'type': 'vless'}})


class OpenWrt(unittest.TestCase):
    def test_both_modems_from_netifd(self):
        for name in openwrt.PROFILES:
            p = openwrt.platform(name, DUMP, ['wan', 'fiber'])
            self.assertEqual([(w.dev, w.via4) for w in p.wans], [('ccmni1', None), ('eth0.5', '192.168.1.1')])
            self.assertEqual((p.ns, p.dataplane, p.mptcp, p.dns, p.zones[0].net4), (None, 'xtables', False, ('9.9.9.9',), '192.168.70.0/24'))
            c = cfg.validate(cfg.default(p), p)
            self.assertEqual(c['wan']['order'], [1, 2])
            t = xt.tables(4, c, [1, 2], [], {}, lambda *_: 0, 12, {}, p)
            self.assertIn('-i br-lan -p tcp --dport 22 -j ACCEPT', t['filter']['HN_IN'])
            self.assertFalse(any('-i ccmni1 -p tcp' in r for r in t['filter']['HN_IN']))
            self.assertIsInstance(hn_backend.create(p, None), hn_backend.Xtables)

    def test_refusals(self):
        for code, wans in (('INTERFACE_NOT_READY', ['dsl']), ('INTERFACE_NOT_READY', ['nope']), ('INTERFACE_SHARED', ['wan', 'wan'])):
            with self.subTest(wans=wans), self.assertRaisesRegex(ValueError, code):
                openwrt.platform('zlt-x28', DUMP, wans)
        with self.assertRaisesRegex(ValueError, '^NO_LAN_INTERFACE$'):
            openwrt.platform('zlt-x28', DUMP, ['wan'], lans=())
        with self.assertRaisesRegex(ValueError, '^NO_WAN_INTERFACE$'):
            openwrt.platform('zlt-x28', DUMP, [])

    def dump(self, lan=(), **wan6):
        d = copy.deepcopy(DUMP)
        d['interface'][0].update(lan)
        if wan6:
            d['interface'].append({'interface': 'wan6', 'up': True, 'l3_device': 'ccmni1', **wan6})
        return d

    def test_ula_and_delegated_prefix(self):
        prefix = lambda a: {'address': a + '::', 'mask': 60, 'local-address': {'address': a + '::1', 'mask': 60}}
        p = openwrt.platform('zlt-x28', self.dump({'ipv6-address': [{'address': 'fe80::1', 'mask': 64}],
                                                   'ipv6-prefix-assignment': [prefix('fd12:3:4'), prefix('2001:db8:5'), {'address': '2001:db8:9::', 'mask': 64}]}), ['wan'])
        z = p.zones[0]
        self.assertEqual((z.gws6, z.nets6), (['fd12:3:4::1', '2001:db8:5::1'], ['fd12:3:4::/60', '2001:db8:5::/60']))
        c = cfg.default(p)
        c['devices'] = [{**base()['devices'][0], 'ipv4': '192.168.70.9', 'ipv6': '2001:db8:5:3::9'}]
        c = cfg.validate(c, p)
        t = xt.tables(6, c, [1], [], {}, lambda *_: 0, 12, {}, p)['mangle']
        self.assertEqual(t['HN_SRC_lan'], [f'-s {n} -j RETURN' for n in ('fd12:3:4::/60', '2001:db8:5::/60', 'fe80::/10', '::/128')] + ['-j DROP'])
        self.assertIn('-s 2001:db8:5::1 -j RETURN', t['HN_DOWN'])
        self.assertIn('ip6 saddr != { fd12:3:4::/60, 2001:db8:5::/60, fe80::/10, :: }', render.nft(c, [1], [], {}, lambda *_: 0, 12, p))
        for taken in ('2001:db8:5::1', 'fd12:3:4::', '2001:db8:6::9'):
            c['devices'][0]['ipv6'] = taken
            with self.subTest(taken=taken), self.assertRaisesRegex(ValueError, '^INVALID_ADDRESS$'):
                cfg.validate(c, p)

    def test_lan_without_ipv6_stays_closed(self):
        p = openwrt.platform('d5h-ea62', DUMP, ['wan'])
        self.assertEqual((p.zones[0].gw6, p.zones[0].net6, p.zones[0].gws6, p.zones[0].nets6), (None, None, [], []))
        c = cfg.validate(cfg.default(p), p)
        t = xt.tables(6, c, [1], [], {}, lambda *_: 0, 12, {}, p)
        self.assertEqual(t['mangle']['HN_SRC_lan'], ['-s fe80::/10 -j RETURN', '-s ::/128 -j RETURN', '-j DROP'])
        self.assertNotIn('None', str(t) + render.nft(c, [1], [], {}, lambda *_: 0, 12, p))
        c['devices'] = [{**base()['devices'][0], 'ipv4': '192.168.70.9', 'ipv6': 'fd48:4e00::9'}]
        with self.assertRaisesRegex(ValueError, '^INVALID_ADDRESS$'):
            cfg.validate(c, p)

    def test_wan_pair(self):
        six = {'ipv6-address': [{'address': '2001:db8:1::2', 'mask': 64}], 'route': [{'target': '::', 'mask': 0, 'nexthop': 'fe80::1'}]}
        w = openwrt.platform('zlt-x28', self.dump(**six), [('wan', 'wan6')]).wans[0]
        self.assertEqual((w.dev, w.addr4, w.via4, w.addr6, w.via6), ('ccmni1', '10.20.30.40', None, '2001:db8:1::2', 'fe80::1'))
        self.assertIsNone(openwrt.platform('zlt-x28', DUMP, [('wan', 'wan6')]).wans[0].addr6)

    def test_incomplete_state_is_refused(self):
        for code, change in (('LAN_WITHOUT_IPV4', lambda r: r[0].update({'ipv4-address': []})), ('WAN_WITHOUT_ADDRESS', lambda r: r[1].update({'ipv4-address': []})),
                             ('NO_DNS_SERVER', lambda r: r[1].update({'dns-server': ['2620:fe::9']}))):
            d = self.dump()
            change(d['interface'])
            with self.subTest(code=code), self.assertRaisesRegex(ValueError, f'^{code}$'):
                openwrt.platform('zlt-x28', d, ['wan'])

    def test_nothing_claims_to_be_installable(self):
        self.assertFalse(any(p['installable'] for p in openwrt.PROFILES.values()))


if __name__ == '__main__':
    unittest.main()
