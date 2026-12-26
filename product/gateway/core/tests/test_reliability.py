"""Reliability regressions: partial tunnel start rollback, probe deadline,
Xray health-down restart. Run: python -m unittest discover -s product/gateway/core/tests"""
from pathlib import Path
import socket
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_core
import hn_health
import hn_probe

# CI discovers this directory only; the OpenWrt package keeps its tests beside its files.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'openwrt' / 'tests'))
from test_openwrt import Package, Service, Settings, Setup  # noqa: E402,F401


def bare_core():
    core = object.__new__(hn_core.Core)
    core.tunnels, core.tunnel_health, core.dns = {}, {}, {}
    core.profiles = {1: {'type': 'vless'}}
    core.active, core.unfinished, core.shaped = None, False, None
    core.events = []
    core.ns, core.p, core.shapers = None, hn_core.LAB, {}
    core.event = lambda name, **kw: core.events.append((name, kw))
    return core


CONFIG = {'wan': {'mode': 'failover', 'order': [1, 2, 3]}, 'rules': [], 'vpn': {'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]},
          'dns': {'upstreams': ['9.9.9.9'], 'blocked': [], 'enforce': True}}


class Rollback(unittest.TestCase):
    def test_install_tolerates_tunnel_without_health(self):
        core = bare_core()
        core.tunnels[1] = {'type': 'vless', 'process': None, 'spec': ('{}', False)}
        # tunnel_health deliberately empty: the pre-fix KeyError state.
        core.periods = lambda: ('2026-12-25', '2026-12', 12)
        core.paths = lambda config: {4: [1], 6: [1]}
        core.usage = lambda *a: 0
        core.account = lambda: None
        core.follow = lambda uplink, uplink6: None
        core.alive, core.alive6, core.up = [], [], []
        core.cut = {'ipv4': set(), 'ipv6': set(), 'vpn': set()}
        core.dataplane = mock.Mock()
        core.dataplane.spent.return_value = set()
        core.install(CONFIG)
        self.assertEqual(core.up, [])

    def test_partial_tunnel_start_rolls_back_cleanly(self):
        core = bare_core()
        core.install = mock.Mock()
        core.dns_start = mock.Mock()
        core.dataplane = mock.Mock()
        core.dataplane.tc.return_value = None

        def half_start(t):
            # Registers the tunnel, then fails before health/DNS exist.
            core.tunnels[t['id']] = {'type': 'vless', 'process': None, 'spec': ('{}', False)}
            raise RuntimeError('boom')

        core.tunnel_start = half_start
        core.tunnel_stop = mock.Mock(side_effect=RuntimeError('cleanup boom'))
        with self.assertRaisesRegex(RuntimeError, '^boom$'):
            core.activate(CONFIG)
        # No half-built state survives to break the rollback install.
        self.assertEqual(core.tunnels, {})
        self.assertEqual(core.tunnel_health, {})
        self.assertEqual(core.dns, {})

    def test_tunnel_stop_is_idempotent(self):
        core = bare_core()
        core.tunnel_stop(7)  # never started: no KeyError
        core.tunnels[1] = {'type': 'vless', 'process': None, 'spec': ('{}', False)}
        core.tunnel_health[1] = hn_health.Hysteresis()
        with mock.patch.object(hn_core, 'cmd', return_value=None):
            core.tunnel_stop(1)
            core.tunnel_stop(1)
        self.assertEqual((core.tunnels, core.tunnel_health), ({}, {}))


class FakeSocket:
    def __init__(self, clock, replies):
        self.clock, self.replies, self.timeouts = clock, list(replies), []

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def setsockopt(self, *a):
        pass

    def settimeout(self, value):
        self.timeouts.append(value)

    def connect(self, addr):
        pass

    def send(self, data):
        self.sent = data

    def recv(self, n):
        self.clock[0] += 0.4  # every reply arrives late in the budget
        if self.replies:
            return self.replies.pop(0)
        raise socket.timeout()


class ProbeDeadline(unittest.TestCase):
    def run_probe(self, replies, servers=('9.9.9.9',)):
        clock = [100.0]
        made = []

        def factory(*a):
            s = FakeSocket(clock, replies)
            made.append(s)
            return s

        result = hn_probe.probe({'servers': list(servers)}, sock_factory=factory,
                                clock=lambda: clock[0], urandom=lambda n: b'\x12\x34')
        return result, clock[0] - 100.0, made

    def test_mismatched_replies_do_not_extend_deadline(self):
        junk = b'\x99\x99\x81\x80' + b'\x00' * 8
        result, elapsed, made = self.run_probe([junk] * 50)
        self.assertIsNone(result)
        self.assertLessEqual(elapsed, 1.21)  # one budget, not 50 timeouts
        self.assertTrue(all(t <= 1.0 for t in made[0].timeouts))

    def test_matching_reply_still_measured(self):
        good = b'\x12\x34\x81\x80\x00\x01' + b'\x00' * 6 + b'\x00\x00\x02\x00\x01'
        result, elapsed, _ = self.run_probe([b'\x99\x99\x81\x80', good])
        self.assertIsNotNone(result)
        self.assertLessEqual(elapsed, 1.0)

    def test_truncated_or_mismatched_response_is_not_healthy(self):
        good = b'\x12\x34\x81\x80\x00\x01' + b'\x00' * 6 + b'\x00\x00\x02\x00\x01'
        for reply in (good[:3], good[:12], good[:4] + b'\x00\x00' + good[6:],
                      good[:12] + b'\x00\x00\x01\x00\x01', good[:2] + b'\x89' + good[3:]):
            with self.subTest(reply=reply):
                result, _, _ = self.run_probe([reply])
                self.assertIsNone(result)

    def test_error_rcode_is_not_healthy(self):
        # SERVFAIL/REFUSED/FORMERR echo the question but prove no resolution.
        good = b'\x12\x34\x81\x80\x00\x01' + b'\x00' * 6 + b'\x00\x00\x02\x00\x01'
        for rcode in (1, 2, 5):
            reply = good[:3] + bytes([0x80 | rcode]) + good[4:]
            with self.subTest(rcode=rcode):
                result, _, _ = self.run_probe([reply])
                self.assertIsNone(result)

    def test_noerror_without_ra_still_healthy(self):
        reply = b'\x12\x34\x81\x00\x00\x01' + b'\x00' * 6 + b'\x00\x00\x02\x00\x01'
        result, _, _ = self.run_probe([reply])
        self.assertIsNotNone(result)

    def test_error_reply_does_not_prevent_later_valid_reply(self):
        good = b'\x12\x34\x81\x80\x00\x01' + b'\x00' * 6 + b'\x00\x00\x02\x00\x01'
        servfail = good[:3] + b'\x82' + good[4:]
        result, elapsed, _ = self.run_probe([servfail, good])
        self.assertIsNotNone(result)
        self.assertLessEqual(elapsed, 1.0)

    def test_invalid_reply_does_not_prevent_later_valid_reply(self):
        good = b'\x12\x34\x81\x80\x00\x01' + b'\x00' * 6 + b'\x00\x00\x02\x00\x01'
        result, elapsed, _ = self.run_probe([good[:3], good])
        self.assertIsNotNone(result)
        self.assertLessEqual(elapsed, 1.0)


class XrayRestart(unittest.TestCase):
    def test_unhealthy_xray_restarts_once_per_cooldown(self):
        core = bare_core()
        core.tunnels[1] = {'type': 'vless', 'process': None, 'spec': ('{}', False)}
        core.xray = mock.Mock()
        core.tunnel_unhealthy(1, now=1000.0)
        core.tunnel_unhealthy(1, now=1001.0)  # inside cooldown: no thrash
        self.assertEqual(core.xray.call_count, 1)
        core.tunnel_unhealthy(1, now=1031.0)
        self.assertEqual(core.xray.call_count, 2)

    def test_bonded_xray_and_missing_tunnel_untouched(self):
        core = bare_core()
        core.tunnels[1] = {'type': 'vless', 'process': None, 'spec': ('{}', True)}
        core.xray = mock.Mock()
        core.tunnel_unhealthy(1, now=1000.0)
        core.tunnel_unhealthy(9, now=1000.0)
        core.xray.assert_not_called()


if __name__ == '__main__':
    unittest.main()
