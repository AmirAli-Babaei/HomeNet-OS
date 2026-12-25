"""LAB_ONLY: Guest, IoT, and unknown-device zone isolation policy (Backlog B11).

Pure policy validator and deterministic nftables snippet generator.
Zero network calls, zero subprocesses, zero hardware interaction.
"""
from __future__ import annotations

import ipaddress
import re

VALID_ZONES = ('lan', 'guest', 'iot', 'quarantine')
VALID_UNKNOWN_ACTIONS = ('block', 'quarantine', 'allow')
MGMT_PORTS = (22, 80, 443, 8080, 8443)
IFNAME_RE = re.compile(r'^[A-Za-z0-9_.-]{1,15}$')
DOMAIN_RE = re.compile(r'^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$')


def _validate_ifname(name: str, label: str) -> str:
    if not isinstance(name, str) or not IFNAME_RE.match(name):
        raise ValueError(f'INVALID_IFNAME_{label}')
    return name


def _validate_cidr(cidr: str, label: str) -> str:
    try:
        net = ipaddress.ip_network(cidr, strict=False)
    except Exception as exc:
        raise ValueError(f'INVALID_CIDR_{label}') from exc
    return str(net)


def validate_zone_policy(policy: dict) -> dict:
    """Validate Guest/IoT/Quarantine isolation policy (fail-closed defaults)."""
    if not isinstance(policy, dict):
        raise ValueError('INVALID_ZONE_POLICY')

    lan_if = _validate_ifname(policy.get('lan_if', 'hnlan'), 'LAN')
    guest_if = _validate_ifname(policy.get('guest_if', 'hnguest'), 'GUEST')
    iot_if = _validate_ifname(policy.get('iot_if', 'hniot'), 'IOT')
    if len({lan_if, guest_if, iot_if}) != 3:
        raise ValueError('DUPLICATE_ZONE_INTERFACE')

    lan_cidr = _validate_cidr(policy.get('lan_cidr', '10.200.0.0/24'), 'LAN')
    guest_cidr = _validate_cidr(policy.get('guest_cidr', '10.201.0.0/24'), 'GUEST')
    iot_cidr = _validate_cidr(policy.get('iot_cidr', '10.202.0.0/24'), 'IOT')

    # Ensure subnets never overlap (prevents accidental LAN leakage).
    nets = [ipaddress.ip_network(c) for c in (lan_cidr, guest_cidr, iot_cidr)]
    for i in range(len(nets)):
        for j in range(i + 1, len(nets)):
            if nets[i].version == nets[j].version and nets[i].overlaps(nets[j]):
                raise ValueError('OVERLAPPING_ZONE_SUBNET')

    unknown_action = policy.get('unknown_action', 'quarantine')
    if unknown_action not in VALID_UNKNOWN_ACTIONS:
        raise ValueError('INVALID_UNKNOWN_ACTION')

    guest_client_isolation = policy.get('guest_client_isolation', True)
    iot_client_isolation = policy.get('iot_client_isolation', True)
    if not isinstance(guest_client_isolation, bool) or not isinstance(iot_client_isolation, bool):
        raise ValueError('INVALID_ISOLATION_FLAG')

    allow_guest_to_lan = policy.get('allow_guest_to_lan', False)
    allow_iot_to_lan = policy.get('allow_iot_to_lan', False)
    if allow_guest_to_lan is not False or allow_iot_to_lan is not False:
        # Strict B11 invariant: Guest/IoT can never initiate routes into main LAN.
        raise ValueError('ZONE_ISOLATION_VIOLATION')

    raw_allowlist = policy.get('captive_allowlist', [])
    if not isinstance(raw_allowlist, list) or len(raw_allowlist) > 32:
        raise ValueError('INVALID_CAPTIVE_ALLOWLIST')
    captive_allowlist = []
    for entry in raw_allowlist:
        if not isinstance(entry, str):
            raise ValueError('INVALID_CAPTIVE_ENTRY')
        norm = entry.strip().lower()
        if not DOMAIN_RE.match(norm):
            raise ValueError('INVALID_CAPTIVE_ENTRY')
        if norm not in captive_allowlist:
            captive_allowlist.append(norm)

    return {
        'lan_if': lan_if,
        'guest_if': guest_if,
        'iot_if': iot_if,
        'lan_cidr': lan_cidr,
        'guest_cidr': guest_cidr,
        'iot_cidr': iot_cidr,
        'unknown_action': unknown_action,
        'guest_client_isolation': guest_client_isolation,
        'iot_client_isolation': iot_client_isolation,
        'allow_guest_to_lan': False,
        'allow_iot_to_lan': False,
        'captive_allowlist': captive_allowlist,
    }


def evaluate_zone_access(policy: dict, src_zone: str, dst_zone: str, dst_port: int | None = None, protocol: str | None = None) -> dict:
    """Pure access-control decision between zones (never relies on MAC identity)."""
    p = validate_zone_policy(policy)
    if src_zone not in VALID_ZONES:
        return {'allow': False, 'reason': 'UNKNOWN_SRC_ZONE'}
    if dst_zone not in (*VALID_ZONES, 'router', 'wan'):
        return {'allow': False, 'reason': 'UNKNOWN_DST_ZONE'}

    if src_zone == 'quarantine':
        if dst_zone == 'router' and protocol == 'udp' and dst_port in (67, 68):
            return {'allow': True, 'reason': 'QUARANTINE_DHCP_ONLY'}
        if dst_zone == 'router' and protocol in ('udp', 'tcp') and dst_port == 53:
            return {'allow': True, 'reason': 'QUARANTINE_DNS_ONLY'}
        return {'allow': False, 'reason': 'QUARANTINE_BLOCKED'}

    if src_zone in ('guest', 'iot'):
        if dst_zone == 'lan':
            return {'allow': False, 'reason': 'ISOLATED_FROM_LAN'}
        if dst_zone == 'guest' and src_zone == 'guest' and p['guest_client_isolation']:
            return {'allow': False, 'reason': 'CLIENT_ISOLATED'}
        if dst_zone == 'iot' and src_zone == 'iot' and p['iot_client_isolation']:
            return {'allow': False, 'reason': 'CLIENT_ISOLATED'}
        if dst_zone == 'guest' and src_zone == 'iot':
            return {'allow': False, 'reason': 'CROSS_ZONE_BLOCKED'}
        if dst_zone == 'iot' and src_zone == 'guest':
            return {'allow': False, 'reason': 'CROSS_ZONE_BLOCKED'}
        if dst_zone == 'router':
            if protocol == 'udp' and dst_port in (67, 68):
                return {'allow': True, 'reason': 'ZONE_DHCP_ALLOWED'}
            if protocol in ('udp', 'tcp') and dst_port == 53:
                return {'allow': True, 'reason': 'ZONE_DNS_ALLOWED'}
            if dst_port in MGMT_PORTS:
                return {'allow': False, 'reason': 'MGMT_PORT_BLOCKED'}
            return {'allow': False, 'reason': 'ROUTER_INPUT_DENIED'}
        return {'allow': True, 'reason': 'ZONE_TO_WAN_ALLOWED'}

    # Main LAN
    if dst_zone == 'quarantine':
        return {'allow': False, 'reason': 'LAN_TO_QUARANTINE_BLOCKED'}
    return {'allow': True, 'reason': 'LAN_ALLOWED'}


def render_zone_nft_fragment(policy: dict) -> str:
    """Render deterministic nftables rules enforcing Guest/IoT isolation."""
    p = validate_zone_policy(policy)
    ports = ', '.join(str(port) for port in MGMT_PORTS)
    lines = [
        'table inet hn_zones {',
        '  chain input {',
        '    type filter hook input priority 0; policy drop;',
        f'    iifname {{ "{p["guest_if"]}", "{p["iot_if"]}" }} udp dport {{ 67, 68 }} accept',
        f'    iifname {{ "{p["guest_if"]}", "{p["iot_if"]}" }} meta l4proto {{ tcp, udp }} th dport 53 accept',
        f'    iifname {{ "{p["guest_if"]}", "{p["iot_if"]}" }} tcp dport {{ {ports} }} counter drop comment "zone_mgmt_block"',
        f'    iifname "{p["lan_if"]}" accept',
        '  }',
        '  chain forward {',
        '    type filter hook forward priority 0; policy drop;',
        '    ct state established,related accept',
        '    ct state invalid drop',
        f'    iifname {{ "{p["guest_if"]}", "{p["iot_if"]}" }} oifname "{p["lan_if"]}" counter drop comment "zone_no_lan"',
        f'    iifname "{p["guest_if"]}" oifname "{p["iot_if"]}" counter drop comment "guest_no_iot"',
        f'    iifname "{p["iot_if"]}" oifname "{p["guest_if"]}" counter drop comment "iot_no_guest"',
    ]
    if p['guest_client_isolation']:
        lines.append(f'    iifname "{p["guest_if"]}" oifname "{p["guest_if"]}" counter drop comment "guest_client_isolate"')
    if p['iot_client_isolation']:
        lines.append(f'    iifname "{p["iot_if"]}" oifname "{p["iot_if"]}" counter drop comment "iot_client_isolate"')
    lines.extend([
        f'    iifname "{p["guest_if"]}" ip daddr {p["lan_cidr"]} counter drop comment "guest_no_lan_cidr"',
        f'    iifname "{p["iot_if"]}" ip daddr {p["lan_cidr"]} counter drop comment "iot_no_lan_cidr"',
        '  }',
        '}',
    ])
    return '\n'.join(lines) + '\n'
