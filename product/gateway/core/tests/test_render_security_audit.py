"""Regression tests for hn_render.py covering AUDIT F3, F4, F5, and F12."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import hn_config as cfg
import hn_render as render
from test_core import base


def render_nft(c, alive=(1, 2, 3), up=()):
    return render.nft(cfg.validate(c), list(alive), list(up), {1: {'type': 'wireguard'}}, lambda *_: 0, 12)


def chain(text, name):
    start = text.index(f'chain {name} ')
    return text[start:text.index('\n}', start)]


class RenderSecurityAuditTests(unittest.TestCase):
    def test_f3_dhcp_exception_requires_broadcast_and_sport_68(self):
        admit = chain(render_nft(base()), 'admit')
        self.assertIn('ip saddr 0.0.0.0 ip daddr 255.255.255.255 udp sport 68 udp dport 67 return', admit)
        self.assertNotIn('ip saddr 0.0.0.0 udp dport 67 return', admit)

    def test_f4_link_local_ipv6_cannot_reach_dns(self):
        t = render_nft(base())
        admit = chain(t, 'admit')
        local_in = chain(t, 'local_in')
        self.assertIn('ip6 saddr { fe80::/10, :: } meta l4proto { tcp, udp } th dport 53 counter drop comment "link_local_dns"', admit)
        self.assertIn('ip saddr { 10.200.0.0/24, 10.200.1.0/24 } meta l4proto { tcp, udp } th dport 53 accept', local_in)
        self.assertIn('ip6 saddr { fd42:6:200::/64, fd42:6:201::/64 } meta l4proto { tcp, udp } th dport 53 accept', local_in)
        self.assertNotIn('iifname { "hnlan", "hnguest" } meta l4proto { tcp, udp } th dport 53 accept', local_in)

    def test_f5_forwarding_dnat_accept_is_scoped_to_allowed_forwards(self):
        fwd_none = chain(render_nft(base()), 'forwarding')
        self.assertNotIn('ct status dnat', fwd_none)

        c = base()
        c['firewall'] = {'blocks': [], 'forwards': [{'wan': 1, 'protocol': 'tcp', 'port': 8443, 'device': 1, 'toPort': 443}]}
        fwd_allowed = chain(render_nft(c), 'forwarding')
        self.assertIn('ct status dnat ip daddr 10.200.0.10 tcp dport 443 accept comment "forward_dnat"', fwd_allowed)
        self.assertNotIn('oifname { "hnlan", "hnguest" } ct status dnat accept', fwd_allowed)

        # Blocked device: no DNAT accept rule either.
        c['devices'][0]['blocked'] = True
        fwd_blocked = chain(render_nft(c), 'forwarding')
        self.assertNotIn('forward_dnat', fwd_blocked)
        self.assertNotIn('ct status dnat', fwd_blocked)

    def test_f12_router_advert_only_accepted_on_wan(self):
        local_in = chain(render_nft(base()), 'local_in')
        self.assertIn('iifname { "hnlan", "hnguest" } icmpv6 type { nd-router-solicit, nd-neighbor-solicit, nd-neighbor-advert } accept', local_in)
        self.assertIn('iifname { "hnw1", "hnw2", "hnw3" } icmpv6 type { nd-router-advert, nd-neighbor-solicit, nd-neighbor-advert } accept', local_in)


if __name__ == '__main__':
    unittest.main()
