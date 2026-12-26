"""Describe an OpenWrt-based modem router to the core from live netifd state. Pure.

Both targets keep their vendor 4.19.205 kernel. The X28 kernel is REPORTED to lack
nftables, namespaces and MPTCP; the D5H kernel configuration is UNKNOWN, so xtables is
the cautious choice there until hn-preflight.sh has been read.
Nothing here configures a device; "facts" says where each value comes from."""
import ipaddress

from hn_platform import Platform, Wan, Zone

COMMON = {'kernel': '4.19.205', 'dataplane': 'xtables', 'mptcp': False, 'lan': 'br-lan', 'cellular': 'ccmni',
          'switch': 'MT7531AE', 'wifi': 'MT7915', 'flashMiB': 1022.5,
          # Vendor hardware NAT forwards established flows past netfilter and tc:
          # quotas, accounting, speed limits and the kill switch need it off.
          'offload': ('hw_nat', 'mtk_warp')}
PROFILES = {
    'zlt-x28': {**COMMON, 'soc': 'MT6890', 'board': 'Tozed,X28', 'installable': False,
                'facts': 'REPORTED: mralinp/zlt-x28-openwrt docs and kernel config (no nftables, namespaces or MPTCP); not measured by this project'},
    'd5h-ea62': {**COMMON, 'soc': None, 'board': None, 'installable': False,
                 'facts': "Owner's D5H syslog and backup of 2026-12-21. Only the kernel version is known: kernel configuration, SoC, RAM, board wiring, boot lock and recovery UNKNOWN"},
}
MANAGEMENT = (('tcp', 22), ('tcp', 80), ('tcp', 443), ('udp', 67), ('udp', 547))
CLIENT = (('udp', 68), ('udp', 546))


def _addresses(row, version):
    rows = list(row.get(f'ipv{version}-address') or [])
    if version == 6:
        # A LAN usually has two: the ULA and the prefix delegated by the operator.
        rows += [{'mask': x.get('mask'), **x['local-address']} for x in row.get('ipv6-prefix-assignment') or [] if x.get('local-address')]
    found = [ipaddress.ip_interface(f'{x["address"]}/{x["mask"]}') for x in rows]
    return [a for a in dict.fromkeys(found) if not (version == 6 and a.is_link_local)]


def _gateway(row, version):
    default = '0.0.0.0' if version == 4 else '::'
    for r in row.get('route') or []:
        if r.get('target') == default and r.get('mask') == 0:
            hop = r.get('nexthop')
            return None if hop in (None, default) else hop
    return None


def platform(name, dump, wans, lans=('lan',), resolvers=()):
    """dump: "ubus call network.interface dump". wans, lans: netifd interface names in
    order; a WAN may be a pair such as ('wan', 'wan6'). An uplink that is down keeps its
    number: it gets a device name that does not exist, so nothing matches it. One must be up.
    resolvers: used when no uplink offers any."""
    if not lans:
        raise ValueError('NO_LAN_INTERFACE')
    if not wans:
        raise ValueError('NO_WAN_INTERFACE')
    if name not in PROFILES:
        raise ValueError('UNKNOWN_PLATFORM')
    profile, rows = PROFILES[name], {r['interface']: r for r in dump['interface']}

    def live(interface):
        r = rows.get(interface)
        if not r or not r.get('up') or not r.get('l3_device'):
            raise ValueError('INTERFACE_NOT_READY')
        return r
    zones, links, dns, dns6 = [], [], [], []
    for n in lans:
        r = live(n)
        v4, v6 = _addresses(r, 4), _addresses(r, 6)
        if not v4:
            raise ValueError('LAN_WITHOUT_IPV4')
        six = [(str(a.ip), str(a.network)) for a in v6] or [(None, None)]
        zones.append(Zone(n, r['l3_device'], str(v4[0].ip), str(v4[0].network), *six[0],
                          MANAGEMENT if n == lans[0] else (('udp', 67), ('udp', 547)), tuple(six[1:])))
    for number, pair in enumerate(wans, 1):
        names = (pair,) if isinstance(pair, str) else tuple(pair)
        # Either family may be there alone: IPv6 goes on when only the IPv4 interface went down.
        parts = [rows[n] for n in names if rows.get(n, {}).get('up') and (n != names[0] or rows[n].get('l3_device'))]
        if not any(r.get('l3_device') for r in parts):
            links.append(Wan(f'hn-down{number}', None, None, None, None))
            continue
        # Wan has a single device for both address families and all policy routes.
        if any(r.get('l3_device') != parts[0]['l3_device'] for r in parts[1:]):
            raise ValueError('WAN_DEVICE_MISMATCH')
        found = {}
        for version in (4, 6):
            for r in parts:
                a = _addresses(r, version)
                if a and version not in found:
                    found[version] = (str(a[0].ip), _gateway(r, version))
        offered = [x for r in parts for x in r.get('dns-server') or []]
        dns += [x for x in dict.fromkeys(offered) if ':' not in x and x not in dns]
        # A link-local resolver answers only with its device, which neither the probe nor a setting knows.
        dns6 += [x for x in dict.fromkeys(offered) if ':' in x and x not in dns6 and not ipaddress.ip_address(x).is_link_local]
        if 4 not in found and 6 not in found:
            raise ValueError('WAN_WITHOUT_ADDRESS')
        links.append(Wan(parts[0]['l3_device'], *found.get(4, (None, None)), *found.get(6, (None, None)), CLIENT))
    if not any(w.present for w in links):
        raise ValueError('INTERFACE_NOT_READY')
    if len({x.dev for x in (*zones, *links)}) != len(zones) + len(links):
        raise ValueError('INTERFACE_SHARED')
    dns = dns or list(resolvers)
    if not dns:
        raise ValueError('NO_DNS_SERVER')
    return Platform(None, tuple(zones), tuple(links), profile['dataplane'], profile['mptcp'], tuple(dns[:4]), tuple(dns6[:4]), profile['offload'])
