import errno
import ctypes
import struct
import pathlib
import socket
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import hn_mptcp_observer as observer


class SocketFixture:
    def __init__(self, active=1, cookies=None):
        self.active = active
        self.cookies = iter(cookies or [b'cookie01', b'cookie01'])

    def getsockopt(self, level, name, *_):
        if level == socket.SOL_SOCKET:
            return next(self.cookies)
        return self.active


class ObserverTests(unittest.TestCase):
    def test_linux_abi_parsing_and_truncation(self):
        class FakeCall:
            def __init__(self, truncated=False):
                self.truncated = truncated

            def __call__(self, fd, level, option, buffer, length):
                self.args = (fd, level, option)
                hdr = struct.pack('=IIII', 16, 1, 256, 256)
                addr = struct.pack('=H', socket.AF_INET) + b'\x00\x00' + socket.inet_pton(socket.AF_INET, '192.0.2.1') + bytes(248)
                ctypes.memmove(buffer, hdr + addr, len(hdr + addr))
                length._obj.value = 16 if self.truncated else 272
                return 0

        sock = type('Fd', (), {'fileno': lambda _: 10})()
        call = FakeCall()
        with patch.object(observer.sys, 'platform', 'linux'), patch.object(observer.ctypes, 'CDLL', return_value=type('Lib', (), {'getsockopt': call})()):
            self.assertEqual(observer._subflow_addresses(sock), ['192.0.2.1'])
        self.assertEqual(call.args, (10, 284, 3))
        with patch.object(observer.sys, 'platform', 'linux'), patch.object(observer.ctypes, 'CDLL', return_value=type('Lib', (), {'getsockopt': FakeCall(True)})()):
            with self.assertRaises(ValueError):
                observer._subflow_addresses(sock)

    def test_subflows_are_bounded_to_requested_socket_and_sanitized(self):
        sock = SocketFixture()
        with patch.object(observer, '_subflow_addresses', return_value=['192.0.2.1', '192.0.2.2']) as read:
            result = observer.observe_socket(sock, {'192.0.2.1': 'fiber', '192.0.2.2': 'dsl'}.get)
        read.assert_called_once_with(sock)
        self.assertEqual(result['subflowCount'], 2)
        self.assertEqual(result['paths'], [{'wanId': 'fiber'}, {'wanId': 'dsl'}])
        self.assertEqual(result['status'], 'UNVERIFIED')
        self.assertNotIn('192.0.2', str(result))
        self.assertNotIn('cookie', str(result).lower())

    def test_separate_connections_are_never_combined(self):
        with patch.object(observer, '_subflow_addresses', side_effect=[['192.0.2.1'], ['192.0.2.2']]):
            left = observer.observe_socket(SocketFixture(), lambda _: 'fiber')
            right = observer.observe_socket(SocketFixture(), lambda _: 'dsl')
        self.assertEqual([left['subflowCount'], right['subflowCount']], [1, 1])
        self.assertEqual([left['status'], right['status']], ['UNVERIFIED', 'UNVERIFIED'])

    def test_tcp_fallback_does_not_read_mptcp_subflows(self):
        with patch.object(observer, '_subflow_addresses') as read:
            result = observer.observe_socket(SocketFixture(active=0), lambda _: 'fiber')
        read.assert_not_called()
        self.assertEqual(result['reason'], 'TCP_FALLBACK')
        self.assertFalse(result['mptcp'])

    def test_changed_socket_never_returns_paths(self):
        sock = SocketFixture(cookies=[b'cookie01', b'cookie02'])
        with patch.object(observer, '_subflow_addresses', return_value=['192.0.2.1']):
            result = observer.observe_socket(sock, lambda _: 'fiber')
        self.assertEqual(result['reason'], 'SOCKET_CHANGED')
        self.assertEqual(result['paths'], [])

    def test_absent_api_or_mapping_fails_closed(self):
        with patch.object(observer, '_subflow_addresses', side_effect=OSError(errno.ENOPROTOOPT, 'private')):
            result = observer.observe_socket(SocketFixture(), lambda _: 'fiber')
        self.assertEqual(result['reason'], 'SUBFLOW_EVIDENCE_UNAVAILABLE')
        self.assertNotIn('private', str(result))
        with patch.object(observer, '_subflow_addresses', return_value=['192.0.2.1']):
            result = observer.observe_socket(SocketFixture(), lambda _: None)
        self.assertEqual(result['reason'], 'WAN_MAPPING_UNAVAILABLE')
        self.assertEqual(result['paths'], [])

    def test_resolver_cannot_leak_ip_as_a_wan_identifier(self):
        with patch.object(observer, '_subflow_addresses', return_value=['192.0.2.1']):
            result = observer.observe_socket(SocketFixture(), lambda _: '192.0.2.1')
        self.assertEqual(result['reason'], 'WAN_MAPPING_UNAVAILABLE')
        self.assertNotIn('192.0.2.1', str(result))


if __name__ == '__main__':
    unittest.main()
