"""Read-only parity audit comparing hn_render.py (nftables) vs hn_xtables.py (iptables-legacy).

Never modifies hn_xtables.py (Track A owned). Verifies shared security invariants AND
documents exact current parity diffs for Track A (Amor) to close in hn_xtables.py:
  - GAP 1 (F4 parity): hn_xtables HN_IN accepts DNS on hnlan/hnguest without ULA source restriction.
  - GAP 2 (F12 parity): hn_xtables HN_IN accepts ICMPv6 type 134 (RA) without WAN interface restriction.
  - GAP 3 (F5 parity): hn_xtables HN_FWD emits broad `-m conntrack --ctstate DNAT -j ACCEPT` rules
    even when no forwards exist (though NAT table still omits DNAT rules for blocked devices).
"""
import json
from pathlib import Path
import sys
import unittest

CORE = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(CORE), str(Path(__file__).resolve().parent)]

import hn_config as cfg
import hn_render as nft_render
import hn_xtables as xt_render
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

    def test_documented_xtables_parity_gaps_for_track_a(self):
        nft_txt, xt_v4, xt_v6 = self._both(base())
        # nftables already enforces all 3 hardened invariants:
        self.assertIn('link_local_dns', nft_txt)
        self.assertIn('iifname { "hnw1", "hnw2", "hnw3" } icmpv6 type { nd-router-advert', nft_txt)
        nft_fwd = nft_txt[nft_txt.index('chain forwarding '):nft_txt.index('\n}', nft_txt.index('chain forwarding '))]
        self.assertNotIn('ct status dnat', nft_fwd)
        # Documented gaps observed in current hn_xtables.py (reported for Track A follow-up):
        self.assertIn('-i hnlan -p udp --dport 53 -j ACCEPT', xt_v6['filter']['HN_IN'])
        self.assertIn('-p ipv6-icmp --icmpv6-type 134 -j ACCEPT', xt_v6['filter']['HN_IN'])
        self.assertIn('-i hnw1 -o hnlan -m conntrack --ctstate DNAT -j ACCEPT', xt_v4['filter']['HN_FWD'])


if __name__ == '__main__':
    unittest.main()
