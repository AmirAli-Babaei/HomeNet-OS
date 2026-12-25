"""Unit tests for hn_probe, hn_health edge cases, and hn_openwrt guardrails."""
import math
from pathlib import Path
import socket
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_health as health
import hn_openwrt
import hn_probe as hp


def dns_reply(ident=b'\x12\x34', f1=0x81, f2=0x80, qdcount=b'\x00\x01', question=hp.QUESTION):
    return ident + bytes([f1, f2]) + qdcount + b'\x00\x00\x00\x00\x00\x00' + question


class FakeClock:
    def __init__(self, step=0.01):
        self.t = 0.0
        self.step = step

    def __call__(self):
        self.t += self.step
        return self.t


class FakeSock:
    def __init__(self, behavior):
        self.behavior = list(behavior)
        self.sockopts = []
        self.timeouts = []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def setsockopt(self, level, opt, val):
        self.sockopts.append((level, opt, val))

    def settimeout(self, t):
        self.timeouts.append(t)

    def connect(self, addr):
        self.addr = addr

    def send(self, data):
        self.sent = data

    def recv(self, _n):
        item = self.behavior.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


class ProbeTests(unittest.TestCase):
    def test_matches_response_checks_header_and_question(self):
        ident = b'\xab\xcd'
        self.assertTrue(hp.matches_response(dns_reply(ident), ident))
        # Wrong id
        self.assertFalse(hp.matches_response(dns_reply(b'\x00\x00'), ident))
        # Not a response (QR=0)
        self.assertFalse(hp.matches_response(dns_reply(ident, f1=0x01), ident))
        # Truncated (TC=1)
        self.assertFalse(hp.matches_response(dns_reply(ident, f1=0x83), ident))
        # Error RCODEs: SERVFAIL (2), NXDOMAIN (3), REFUSED (5)
        for rcode in (1, 2, 3, 5):
            with self.subTest(rcode=rcode):
                self.assertFalse(hp.matches_response(dns_reply(ident, f2=0x80 | rcode), ident))
        # Wrong question / short reply / wrong qdcount
        self.assertFalse(hp.matches_response(dns_reply(ident, question=b'\x00\x00\x01\x00\x01'), ident))
        self.assertFalse(hp.matches_response(dns_reply(ident, qdcount=b'\x00\x02'), ident))
        self.assertFalse(hp.matches_response(b'\xab\xcd\x81\x80', ident))

    def test_empty_servers_returns_none(self):
        self.assertIsNone(hp.probe({'servers': []}))
        self.assertIsNone(hp.probe({}))

    def test_probe_ignores_spoofed_reply_and_falls_back_on_error(self):
        ident = b'\x12\x34'
        socks = [
            FakeSock([OSError('unreachable')]),
            FakeSock([dns_reply(b'\xff\xff'), dns_reply(ident)]),
        ]
        clock = FakeClock(step=0.005)
        with patch.object(socket, 'SO_BINDTODEVICE', getattr(socket, 'SO_BINDTODEVICE', 25), create=True):
            rtt = hp.probe(
                {'servers': ['192.0.2.1', '192.0.2.2'], 'dev': 'hnw1'},
                sock_factory=lambda *_: socks.pop(0),
                clock=clock,
                urandom=lambda _n: ident,
            )
        self.assertIsNotNone(rtt)
        self.assertGreater(rtt, 0)
        self.assertEqual(socks, [])

    def test_probe_binds_device_when_specified(self):
        ident = b'\x12\x34'
        s = FakeSock([dns_reply(ident)])
        bind_opt = getattr(socket, 'SO_BINDTODEVICE', 25)
        with patch.object(socket, 'SO_BINDTODEVICE', bind_opt, create=True):
            hp.probe(
                {'servers': ['192.0.2.1'], 'dev': 'hnw2'},
                sock_factory=lambda *_: s,
                clock=FakeClock(),
                urandom=lambda _n: ident,
            )
        self.assertEqual(s.sockopts, [(socket.SOL_SOCKET, bind_opt, b'hnw2')])


class HealthEdgeTests(unittest.TestCase):
    def test_latency_order_ignores_invalid_rtt_samples(self):
        lo = health.LatencyOrder()
        lo.observe(1, 20.0)
        for bad in (None, -5.0, float('nan'), float('inf'), float('-inf'), True, '10'):
            with self.subTest(bad=bad):
                lo.observe(1, bad)
        self.assertEqual(lo.rtt[1], 20.0)
        self.assertTrue(math.isfinite(lo.rtt[1]))


class OpenWrtGuardTests(unittest.TestCase):
    def test_unknown_platform_raises_stable_error(self):
        with self.assertRaisesRegex(ValueError, '^UNKNOWN_PLATFORM$'):
            hn_openwrt.platform('unknown-modem', {'interface': []}, ['wan'])


if __name__ == '__main__':
    unittest.main()
