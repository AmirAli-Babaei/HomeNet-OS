"""Regression tests: link-local IPv6 egress bypass and global-VPN DNS leak."""
import dataclasses
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import hn_config as cfg
import hn_platform
import hn_render as render
import hn_xtables as xt
from test_core import base

P = dataclasses.replace(hn_platform.LAB, dataplane='xtables', mptcp=False)
GLOBAL_VPN = [{'device': None, 'action': 'vpn', 'wan': None, 'tunnels': [1], 'protocol': None, 'port': None}]
EXEMPT = [{'device': 1, 'action': 'preferred', 'wan': 1, 'tunnels': [], 'protocol': None, 'port': None}] + GLOBAL_VPN


def nft(c, up=(), alive=(1, 2, 3)):
    return render.nft(cfg.validate(c), list(alive), list(up), {1: {'type': 'wireguard'}}, lambda *_: 0, 12)


def chain(text, name):
    start = text.index(f'chain {name} ')
    return text[start:text.index('\n}', start)]


def xt_rules(c, fam=4, up=(), alive=(1, 2, 3)):
    t = xt.tables(fam, cfg.validate(c), list(alive), list(up), {1: {'type': 'wireguard'}}, lambda *_: 0, 12, {}, P)
    return {name: rows for table in t.values() for name, rows in table.items()}


class LinkLocalEgress(unittest.TestCase):
    def test_nft_select_drops_link_local_after_local_return(self):
        select = chain(nft(base()), 'select')
        self.assertIn('ip6 saddr fe80::/10 counter drop comment "link_local_egress"', select)
        self.assertIn('ip6 saddr :: counter drop comment "link_local_egress"', select)
        # ND/DHCPv6/local destinations return before the drop, so they keep working.
        self.assertLess(select.index('fib daddr type { local, broadcast, multicast } return'),
                        select.index('link_local_egress'))
        self.assertLess(select.index('link_local_egress'), select.index('ct mark != 0 goto steer'))

    def test_nft_forwarding_defense_in_depth_and_nd_input(self):
        t = nft(base())
        fwd = chain(t, 'forwarding')
        self.assertIn('ip6 saddr fe80::/10 counter drop comment "link_local_egress"', fwd)
        self.assertLess(fwd.index('link_local_egress'), fwd.index('comment "up_'))
        self.assertIn('nd-neighbor-solicit', chain(t, 'local_in'))

    def test_xtables_drops_link_local_after_local_return(self):
        r = xt_rules(base(), fam=6)
        lan = r['HN_LAN']
        self.assertLess(lan.index('-m addrtype --dst-type LOCAL,MULTICAST -j RETURN'), lan.index('-s fe80::/10 -j DROP'))
        self.assertIn('-s ::/128 -j DROP', lan)
        self.assertLess(lan.index('-s fe80::/10 -j DROP'), lan.index('-j HN_SELECT'))
        self.assertIn('-s fe80::/10 -j DROP', r['HN_FWD'])
        self.assertTrue(any('ipv6-icmp' in x and '135' in x for x in r['HN_IN']))
        self.assertNotIn('-s fe80::/10 -j DROP', xt_rules(base(), fam=4)['HN_LAN'])


class GlobalVpnDns(unittest.TestCase):
    def test_nft_catch_all_after_per_device(self):
        nat = chain(nft(base(rules=GLOBAL_VPN), up=[1]), 'nat_in')
        per_device = nat.index('ip saddr 10.200.0.10 meta l4proto { tcp, udp } th dport 53 redirect to :5301')
        catch4 = nat.index('ip saddr != { 10.200.0.10 } meta l4proto { tcp, udp } th dport 53 redirect to :5301')
        catch6 = nat.index('ip6 saddr != { fd42:6:200::10 } meta l4proto { tcp, udp } th dport 53 redirect to :5301')
        self.assertLess(per_device, catch4)
        self.assertLess(per_device, catch6)

    def test_nft_exempt_device_not_forced(self):
        c = base(rules=EXEMPT)
        c['dns']['enforce'] = True
        nat = chain(nft(c, up=[1]), 'nat_in')
        # No per-device tunnel redirect for the exempt device, and the catch-all
        # excludes registered sources, so it falls through to local enforce.
        self.assertNotIn('ip saddr 10.200.0.10 meta l4proto', nat)
        self.assertIn('ip saddr != { 10.200.0.10 }', nat)
        self.assertTrue(nat.rstrip().endswith('redirect to :53'))
        self.assertLess(nat.index('redirect to :5301'), nat.rindex('redirect to :53'))

    def test_nft_tunnel_down_drops_unknown_dns(self):
        admit = chain(nft(base(rules=GLOBAL_VPN)), 'admit')
        self.assertIn('ip saddr != { 10.200.0.10 } meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down_unknown"', admit)
        self.assertIn('ip6 saddr != { fd42:6:200::10 } meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down_unknown"', admit)
        # Exempt registered device keeps DNS while the global tunnel is down.
        admit = chain(nft(base(rules=EXEMPT)), 'admit')
        self.assertIn('vpn_dns_down_unknown', admit)
        self.assertNotIn('ip saddr 10.200.0.10 meta l4proto { tcp, udp } th dport 53 counter drop', admit)

    def test_nft_no_global_rule_no_catch_all(self):
        t = nft(base(), up=[1])
        self.assertNotIn('saddr != { 10.200.0.10 } meta l4proto', t)
        self.assertNotIn('vpn_dns_down_unknown', nft(base()))

    def test_xtables_catch_all_and_exempt(self):
        for fam, ip in ((4, '10.200.0.10'), (6, 'fd42:6:200::10')):
            r = xt_rules(base(rules=GLOBAL_VPN), fam=fam, up=[1])
            self.assertIn(f'-s {ip} -j RETURN', r['HN_DNS_GLOBAL'])
            self.assertTrue(any('--to-ports 5301' in x for x in r['HN_DNS_GLOBAL']))
            dnat = r['HN_DNAT']
            self.assertLess(min(i for i, x in enumerate(dnat) if f'-s {ip}' in x),
                            min(i for i, x in enumerate(dnat) if 'HN_DNS_GLOBAL' in x))
            r = xt_rules(base(rules=EXEMPT), fam=fam, up=[1])
            self.assertFalse(any(f'-s {ip}' in x and '5301' in x for x in r['HN_DNAT']))
            self.assertIn(f'-s {ip} -j RETURN', r['HN_DNS_GLOBAL'])

    def test_xtables_tunnel_down_drops_unknown_dns(self):
        for fam, ip in ((4, '10.200.0.10'), (6, 'fd42:6:200::10')):
            r = xt_rules(base(rules=GLOBAL_VPN), fam=fam)
            self.assertIn('-j HN_DNS_DOWN', r['HN_ADMIT'])
            self.assertIn(f'-s {ip} -j RETURN', r['HN_DNS_DOWN'])
            self.assertIn('-p udp --dport 53 -j DROP', r['HN_DNS_DOWN'])
            self.assertIn('-p tcp --dport 53 -j DROP', r['HN_DNS_DOWN'])
        self.assertNotIn('HN_DNS_DOWN', xt_rules(base()))
        self.assertNotIn('HN_DNS_GLOBAL', xt_rules(base(), up=[1]))


FWD = [{'wan': 1, 'protocol': 'udp', 'port': 51820, 'device': 1, 'toPort': 51820}]
VPN_ONLY = [{'device': 1, 'action': 'vpn', 'wan': None, 'tunnels': [1], 'protocol': None, 'port': None}]


def with_forward(**kw):
    c = base(**kw)
    c['firewall'] = {'blocks': [], 'forwards': [dict(FWD[0])]}
    return c


class PortForwardPolicy(unittest.TestCase):
    def test_allowed_forward_renders_both_backends(self):
        self.assertIn('dnat ip to 10.200.0.10:51820', chain(nft(with_forward()), 'nat_in'))
        self.assertTrue(any('DNAT --to-destination 10.200.0.10:51820' in x
                            for x in xt_rules(with_forward())['HN_DNAT']))

    def test_blocked_device_gets_no_forward(self):
        c = with_forward(); c['devices'][0]['blocked'] = True
        self.assertNotIn('51820', chain(nft(c), 'nat_in'))
        self.assertFalse(any('51820' in x for x in xt_rules(c)['HN_DNAT']))

    def test_vpn_only_device_gets_no_direct_forward(self):
        for up in ([1], []):  # tunnel up or down: never direct inbound
            c = with_forward(rules=VPN_ONLY)
            self.assertNotIn('dnat ip to 10.200.0.10:51820', chain(nft(c, up=up), 'nat_in'))
            self.assertFalse(any('51820' in x for x in xt_rules(c, up=up)['HN_DNAT']))
        c = with_forward(rules=GLOBAL_VPN)  # global VPN covers device too
        self.assertNotIn('dnat ip to 10.200.0.10:51820', chain(nft(c, up=[1]), 'nat_in'))

    def test_disabled_or_down_wan_gets_no_forward(self):
        c = with_forward(); c['wan']['enabled'] = [False, True, True]
        self.assertNotIn('51820', chain(nft(c), 'nat_in'))
        self.assertFalse(any('51820' in x for x in xt_rules(c)['HN_DNAT']))
        c = with_forward()
        self.assertNotIn('51820', chain(nft(c, alive=(2, 3)), 'nat_in'))
        self.assertFalse(any('51820' in x for x in xt_rules(c, alive=(2, 3))['HN_DNAT']))


if __name__ == '__main__':
    unittest.main()
