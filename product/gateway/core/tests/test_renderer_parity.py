"""Read-only parity audit comparing hn_render.py (nftables) vs hn_xtables.py (iptables-legacy).

Verifies shared security invariants, among them three gaps that hn_xtables.py had and that are closed:
  - F4: DNS to the router only from the zone's own networks.
  - F12: router advertisements only from a WAN, solicitations only from a LAN.
  - F5: a translated connection is accepted only if a forward of this policy names it.
"""
import dataclasses
import json
from pathlib import Path
import sys
import unittest

CORE = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(CORE), str(Path(__file__).resolve().parent)]

import hn_config as cfg
import hn_render as nft_render
import hn_xtables as xt_render
from hn_platform import LAB
from test_core import base


class RendererParityAuditTests(unittest.TestCase):
    def _both(self, config, alive=(1, 2, 3), up=(), profiles=None, hour=12):
        c = cfg.validate(config)
        prof = profiles if profiles is not None else {1: {'type': 'wireguard'}}
        nft_txt = nft_render.nft(c, list(alive), list(up), prof, lambda *_: 0, hour)
        xt_v4 = xt_render.tables(4, c, list(alive), list(up), prof, lambda *_: 0, hour, {})
        xt_v6 = xt_render.tables(6, c, list(alive), list(up), prof, lambda *_: 0, hour, {})
        return nft_txt, xt_v4, xt_v6

    def test_both_renderers_produce_nonempty_rules_and_drop_invalid(self):
        nft_txt, xt_v4, xt_v6 = self._both(base())
        self.assertIn('chain forwarding', nft_txt)
        self.assertIn('ct state invalid drop', nft_txt)
        self.assertIn('-m conntrack --ctstate INVALID -j DROP', json.dumps(xt_v4))
        self.assertIn('-m conntrack --ctstate INVALID -j DROP', json.dumps(xt_v6))

    def test_both_renderers_block_dnat_translation_for_blocked_device(self):
        c = base()
        c['firewall'] = {'blocks': [], 'forwards': [{'wan': 1, 'protocol': 'tcp', 'port': 8443, 'device': 1, 'toPort': 443}]}
        c['devices'][0]['blocked'] = True
        nft_txt, xt_v4, _ = self._both(c)
        self.assertNotIn('forward_dnat', nft_txt)
        self.assertNotIn('--to-destination 10.200.0.10:443', json.dumps(xt_v4))

    def test_both_renderers_enforce_vpn_fail_closed_when_tunnel_down(self):
        c = base()
        c['vpn'] = {'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}
        c['rules'] = [{'device': 1, 'action': 'vpn', 'wan': None, 'tunnels': [1], 'protocol': None, 'port': None}]
        nft_txt, xt_v4, xt_v6 = self._both(c, alive=(1, 2, 3), up=())
        self.assertIn('drop', nft_txt)
        self.assertIn('-s 10.200.0.10 -j DROP', xt_v4['mangle']['HN_SELECT'])
        self.assertIn('-s fd42:6:200::10 -j DROP', xt_v6['mangle']['HN_SELECT'])

    def test_hardened_invariants_hold_in_both(self):
        nft_txt, xt_v4, xt_v6 = self._both(base())
        # nftables already enforces all 3 hardened invariants:
        self.assertIn('link_local_dns', nft_txt)
        self.assertIn('iifname { "hnw1", "hnw2", "hnw3" } icmpv6 type { nd-router-advert', nft_txt)
        nft_fwd = nft_txt[nft_txt.index('chain forwarding '):nft_txt.index('\n}', nft_txt.index('chain forwarding '))]
        self.assertNotIn('ct status dnat', nft_fwd)
        for t in (xt_v4, xt_v6):
            dns = [r for r in t['filter']['HN_IN'] if '--dport 53 ' in r]
            self.assertTrue(dns and all(' -s 10.200.' in r or ' -s fd42:6:20' in r for r in dns), dns)
            self.assertNotIn('ctstate DNAT', json.dumps(t['filter']['HN_FWD']))
        advert = [r for r in xt_v6['filter']['HN_IN'] if '--icmpv6-type 134' in r]
        self.assertEqual(advert, [f'-i hnw{i} -p ipv6-icmp --icmpv6-type 134 -j ACCEPT' for i in (1, 2, 3)])
        self.assertFalse([r for r in xt_v6['filter']['HN_IN'] if '--icmpv6-type 133' in r and '-i hnw' in r])

    def test_an_open_forward_is_accepted_by_name(self):
        c = base()
        c['firewall'] = {'blocks': [], 'forwards': [{'wan': 1, 'protocol': 'tcp', 'port': 8443, 'device': 1, 'toPort': 443}]}
        nft_txt, xt_v4, xt_v6 = self._both(c)
        self.assertIn('iifname "hnw1" oifname { "hnlan", "hnguest" } ct status dnat ip daddr 10.200.0.10 tcp dport 443 accept', nft_txt)
        self.assertIn('-i hnw1 -d 10.200.0.10 -p tcp --dport 443 -m conntrack --ctstate DNAT -j ACCEPT', xt_v4['filter']['HN_FWD'])
        self.assertNotIn('DNAT', json.dumps(xt_v6['filter']['HN_FWD']))

    def test_ipv6_uses_an_uplink_that_has_it(self):
        """Health is measured over IPv4, so a healthy first uplink may have no IPv6 at all."""
        w = LAB.wans
        p = dataclasses.replace(LAB, wans=(dataclasses.replace(w[0], addr6=None, via6=None), *w[1:]))
        for mode, want in (('failover', 2), ('strict', None)):
            c = base(rules=[{'device': 1, 'action': 'forced', 'wan': 1, 'tunnels': [], 'protocol': None, 'port': None}])
            c['wan']['mode'] = mode
            c = cfg.validate(c)
            txt = nft_render.nft(c, [1, 2, 3], [], {}, lambda *_: 0, 12, p)
            four, six = (xt_render.tables(f, c, [1, 2, 3], [], {}, lambda *_: 0, 12, {}, p)['mangle']['HN_SELECT'] for f in (4, 6))
            self.assertIn('meta nfproto ipv4 ct mark set 1 goto steer', txt)
            self.assertIn('meta nfproto ipv6 ' + (f'ct mark set {want} goto steer' if want else 'counter drop comment "no_wan"'), txt)
            self.assertIn('ip6 saddr fd42:6:200::10 counter drop comment "forced_wan_down"', txt)
            self.assertEqual(four[-1], '-g HN_M1')
            self.assertEqual(six[-1], f'-g HN_M{want}' if want else '-j DROP')
            self.assertIn('-s fd42:6:200::10 -j DROP', six)


if __name__ == '__main__':
    unittest.main()
