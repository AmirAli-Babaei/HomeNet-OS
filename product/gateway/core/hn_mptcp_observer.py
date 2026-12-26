"""Read-only per-socket MPTCP observation; no network activity is initiated.

Linux MPTCP_SUBFLOW_ADDRS is queried on the caller's connected MPTCP socket,
not from global ``ss`` output. Addresses and socket cookies never leave this
module. A configured address-to-WAN resolver is needed for path labels.
Subflow addresses alone do not prove payload on each path: status remains
UNVERIFIED until a separate per-path payload observer is integrated.
"""
import ctypes
import ipaddress
import re
import socket
import struct
import sys

_SOL_MPTCP = 284
_MPTCP_SUBFLOW_ADDRS = 3
_TCP_IS_MPTCP = 43
_SO_COOKIE = 57
_HEADER = struct.Struct('=IIII')
_ENTRY = 256  # two sockaddr_storage structs in Linux UAPI
_MAX_SUBFLOWS = 32
_WAN = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$')


def _subflow_addresses(sock):
    """Return local addresses from one fd, rejecting truncation and unknown ABI."""
    if sys.platform != 'linux':
        raise OSError('Linux MPTCP socket API unavailable')
    size = _HEADER.size + _MAX_SUBFLOWS * _ENTRY
    buf = ctypes.create_string_buffer(size)
    buf.raw = _HEADER.pack(_HEADER.size, 0, 0, _ENTRY) + bytes(size - _HEADER.size)
    length = ctypes.c_uint(size)
    libc = ctypes.CDLL(None, use_errno=True)
    call = libc.getsockopt
    call.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int,
                     ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint)]
    call.restype = ctypes.c_int
    if call(sock.fileno(), _SOL_MPTCP, _MPTCP_SUBFLOW_ADDRS,
            ctypes.byref(buf), ctypes.byref(length)) != 0:
        code = ctypes.get_errno()
        raise OSError(code, 'MPTCP_SUBFLOW_ADDRS unavailable')
    header_len, count, kernel_size, user_size = _HEADER.unpack_from(buf.raw)
    if (header_len != _HEADER.size or user_size != _ENTRY or
            kernel_size != _ENTRY or count > _MAX_SUBFLOWS or
            length.value < header_len + count * _ENTRY):
        raise ValueError('incomplete or incompatible subflow data')
    addresses = []
    for i in range(count):
        entry = buf.raw[header_len + i * _ENTRY:header_len + (i + 1) * _ENTRY]
        family = struct.unpack_from('=H', entry)[0]
        if family == socket.AF_INET:
            addresses.append(str(ipaddress.ip_address(entry[4:8])))
        elif family == socket.AF_INET6:
            addresses.append(str(ipaddress.ip_address(entry[8:24])))
        else:
            raise ValueError('unsupported address family')
    return addresses


def observe_socket(sock, resolve_wan):
    """Observe an existing fd; resolver maps a local IP to a public-safe WAN id.

    Does not return raw addresses, ports, token, cookie, fd, or exception text.
    Callers must supply an unambiguous mapping from local IP to WAN identifier.
    This API never claims true bonding from configured paths or byte totals.
    """
    result = {'status': 'UNVERIFIED', 'mptcp': None, 'subflowCount': None,
              'paths': [], 'reason': 'SOCKET_UNAVAILABLE'}
    try:
        before = sock.getsockopt(socket.SOL_SOCKET, _SO_COOKIE, 8)
        if len(before) != 8:
            return result
        active = sock.getsockopt(socket.IPPROTO_TCP, _TCP_IS_MPTCP)
        if active not in (0, 1):
            result['reason'] = 'INVALID_PROTOCOL_STATE'
            return result
        if active == 0:
            result.update(mptcp=False, reason='TCP_FALLBACK')
            return result
        result['mptcp'] = True
        addresses = _subflow_addresses(sock)
        after = sock.getsockopt(socket.SOL_SOCKET, _SO_COOKIE, 8)
        if len(after) != 8 or before != after:
            result.update(mptcp=None, reason='SOCKET_CHANGED')
            return result
        paths = []
        for addr in addresses:
            wan = resolve_wan(addr)
            if not isinstance(wan, str) or not _WAN.fullmatch(wan):
                result.update(subflowCount=len(addresses), reason='WAN_MAPPING_UNAVAILABLE')
                return result
            try:
                ipaddress.ip_address(wan)
            except ValueError:
                pass
            else:
                result.update(subflowCount=len(addresses), reason='WAN_MAPPING_UNAVAILABLE')
                return result
            paths.append({'wanId': wan})
        result.update(subflowCount=len(addresses), paths=paths,
                      reason='NO_PER_PATH_PAYLOAD_PROOF')
        return result
    except (OSError, ValueError, TypeError, AttributeError):
        result['reason'] = 'SUBFLOW_EVIDENCE_UNAVAILABLE'
        return result
