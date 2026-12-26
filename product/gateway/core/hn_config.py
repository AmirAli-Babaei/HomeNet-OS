"""Configuration schema 2: validation and migration. Pure, no system access."""
import copy
import ipaddress
import re

from hn_platform import LAB

MAX_BYTES = 1 << 50
MAX_KBIT = 10_000_000
DEFAULT = {
    'schema': 2,
    'wan': {'mode': 'failover', 'weights': [2, 1, 1], 'enabled': [True, True, True], 'order': [1, 2, 3]},
    'groups': [], 'devices': [], 'unknownDevices': 'allow', 'rules': [],
    'vpn': {'tunnels': []},
    'firewall': {'blocks': [], 'forwards': []},
    'dns': {'upstreams': ['198.18.9.53'], 'blocked': [], 'enforce': True},
    'time': {'utcOffsetMinutes': 210},
}
LIMITS = {'downKbit', 'upKbit', 'dailyBytes', 'monthlyBytes'}
DOMAIN = re.compile(r'(?=.{1,253}\Z)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\Z')


def default(platform=LAB):
    """The initial configuration for a router with this many uplinks."""
    c, n = copy.deepcopy(DEFAULT), len(platform.wans)
    c['wan'].update(weights=(c['wan']['weights'] + [1] * n)[:n], enabled=[True] * n, order=list(range(1, n + 1)))
    c['dns']['upstreams'] = list(platform.dns)
    if platform.dns6:
        c['dns']['upstreams6'] = list(platform.dns6)
    return c


def need(ok, code):
    if not ok:
        raise ValueError(code)


def integer(v, low, high):
    return type(v) is int and low <= v <= high


def keys(v, expected, code):
    need(isinstance(v, dict) and set(v) == set(expected), code)


def name(v, code):
    # Persian names need the zero-width non-joiner, which isprintable() refuses.
    need(isinstance(v, str) and v.strip() and len(v) <= 40 and v.replace('\u200c', '').isprintable(), code)


def unique(rows, code):
    ids = [r['id'] for r in rows]
    need(len(ids) == len(set(ids)), code)
    return set(ids)


def limits(row, code):
    for k in ('downKbit', 'upKbit'):
        need(row[k] == 0 and type(row[k]) is int or integer(row[k], 64, MAX_KBIT), code)
    for k in ('dailyBytes', 'monthlyBytes'):
        need(integer(row[k], 0, MAX_BYTES), code)


def service(row, code, optional=True):
    if row['port'] is None and optional:
        need(row['protocol'] in (None, 'tcp', 'udp'), code)
    else:
        need(integer(row['port'], 1, 65535) and row['protocol'] in ('tcp', 'udp'), code)


def address(value, version, platform, code):
    need(isinstance(value, str), code)
    try:
        ip = ipaddress.ip_address(value)
    except ValueError:
        raise ValueError(code) from None
    need(ip.version == version and getattr(ip, 'scope_id', None) is None, code)
    for z in platform.zones:
        nets = [ipaddress.ip_network(x) for x in ([z.net4] if version == 4 else z.nets6)]
        if any(ip in net for net in nets):
            reserved = {ipaddress.ip_address(x) for x in ([z.gw4] if version == 4 else z.gws6)} | {net.network_address for net in nets}
            if version == 4:
                reserved.add(nets[0].broadcast_address)
            need(ip not in reserved, code)
            return str(ip), z.name
    raise ValueError(code)


def validate(config, platform=LAB, profiles=None):
    """Return a normalized copy or raise ValueError with a stable code.

    profiles: known tunnel ids, or None to skip the existence check."""
    keys(config, DEFAULT, 'INVALID_CONFIG')
    need(config['schema'] == 2, 'INVALID_SCHEMA')
    c = copy.deepcopy(config)
    wan, n = c['wan'], len(platform.wans)
    keys(wan, set(DEFAULT['wan']) | {'shape'} & set(wan) if isinstance(wan, dict) else DEFAULT['wan'], 'INVALID_WAN')
    need(wan['mode'] in ('failover', 'weighted', 'strict', 'latency'), 'INVALID_MODE')
    need(isinstance(wan['weights'], list) and len(wan['weights']) == n and all(integer(x, 1, 100) for x in wan['weights']), 'INVALID_WEIGHTS')
    need(isinstance(wan['enabled'], list) and len(wan['enabled']) == n and all(type(x) is bool for x in wan['enabled']), 'INVALID_WANS')
    need(isinstance(wan['order'], list) and all(type(x) is int for x in wan['order']) and sorted(wan['order']) == list(range(1, n + 1)), 'INVALID_ORDER')
    if 'shape' in wan:  # optional, so that configurations written before it stay valid
        need(isinstance(wan['shape'], list) and len(wan['shape']) == n, 'INVALID_SHAPE')
        for row in filter(lambda r: r is not None, wan['shape']):
            keys(row, {'downKbit', 'upKbit', 'downMinKbit', 'upMinKbit'}, 'INVALID_SHAPE')
            for k, low in (('downKbit', 'downMinKbit'), ('upKbit', 'upMinKbit')):
                need(row[k] == 0 and type(row[k]) is int or integer(row[k], 256, MAX_KBIT), 'INVALID_SHAPE')
                need(row[low] == 0 and type(row[low]) is int or integer(row[low], 256, row[k]), 'INVALID_SHAPE')

    need(isinstance(c['groups'], list) and len(c['groups']) <= 20, 'INVALID_GROUPS')
    for g in c['groups']:
        keys(g, {'id', 'name'} | LIMITS, 'INVALID_GROUP')
        need(integer(g['id'], 1, 50), 'INVALID_GROUP')
        name(g['name'], 'INVALID_NAME')
        limits(g, 'INVALID_LIMIT')
    groups = unique(c['groups'], 'DUPLICATE_GROUP')

    need(isinstance(c['devices'], list) and len(c['devices']) <= 100, 'INVALID_DEVICES')
    seen = set()
    for d in c['devices']:
        keys(d, {'id', 'name', 'ipv4', 'ipv6', 'group', 'hours', 'blocked'} | LIMITS, 'INVALID_DEVICE')
        need(integer(d['id'], 1, 200) and type(d['blocked']) is bool, 'INVALID_DEVICE')
        name(d['name'], 'INVALID_NAME')
        limits(d, 'INVALID_LIMIT')
        d['ipv4'], zone = address(d['ipv4'], 4, platform, 'INVALID_ADDRESS')
        if d['ipv6'] is not None:
            d['ipv6'], zone6 = address(d['ipv6'], 6, platform, 'INVALID_ADDRESS')
            need(zone == zone6, 'ZONE_MISMATCH')
        for ip in (d['ipv4'], d['ipv6']):
            need(ip is None or ip not in seen, 'DUPLICATE_ADDRESS')
            seen.add(ip)
        need(d['group'] is None or type(d['group']) is int and d['group'] in groups, 'UNKNOWN_GROUP')
        h = d['hours']
        need(isinstance(h, list) and len(h) == 2 and integer(h[0], 0, 23) and integer(h[1], 1, 24) and h[0] != h[1], 'INVALID_SCHEDULE')
    devices = unique(c['devices'], 'DUPLICATE_DEVICE')
    need(c['unknownDevices'] in ('allow', 'block'), 'INVALID_UNKNOWN_POLICY')

    keys(c['vpn'], {'tunnels'}, 'INVALID_VPN')
    need(isinstance(c['vpn']['tunnels'], list) and len(c['vpn']['tunnels']) <= 8, 'INVALID_VPN')
    for t in c['vpn']['tunnels']:
        keys(t, {'id', 'enabled', 'bond'}, 'INVALID_TUNNEL')
        need(integer(t['id'], 1, 8) and type(t['enabled']) is bool and type(t['bond']) is bool, 'INVALID_TUNNEL')
        need(profiles is None or t['id'] in profiles, 'UNKNOWN_PROFILE')
        need(profiles is None or not t['bond'] or profiles[t['id']]['type'] == 'vless', 'BOND_NEEDS_VLESS')
        need(platform.mptcp or not t['bond'], 'BOND_UNSUPPORTED')
    tunnels = unique(c['vpn']['tunnels'], 'DUPLICATE_TUNNEL')

    def device_ref(v):
        need(v is None or type(v) is int and v in devices, 'UNKNOWN_DEVICE')

    need(isinstance(c['rules'], list) and len(c['rules']) <= 100, 'INVALID_RULES')
    for r in c['rules']:
        keys(r, {'device', 'action', 'wan', 'tunnels', 'protocol', 'port'}, 'INVALID_RULE')
        device_ref(r['device'])
        service(r, 'INVALID_SERVICE')
        need(r['action'] in ('forced', 'preferred', 'vpn'), 'INVALID_RULE')
        if r['action'] == 'vpn':
            need(r['wan'] is None and isinstance(r['tunnels'], list) and r['tunnels'], 'INVALID_RULE')
            need(all(type(t) is int and t in tunnels for t in r['tunnels']) and len(set(r['tunnels'])) == len(r['tunnels']), 'UNKNOWN_TUNNEL')
        else:
            need(r['tunnels'] == [] and integer(r['wan'], 1, n), 'INVALID_RULE')

    fw = c['firewall']
    keys(fw, {'blocks', 'forwards'}, 'INVALID_FIREWALL')
    need(isinstance(fw['blocks'], list) and len(fw['blocks']) <= 100 and isinstance(fw['forwards'], list) and len(fw['forwards']) <= 32, 'INVALID_FIREWALL')
    for b in fw['blocks']:
        keys(b, {'device', 'protocol', 'port', 'destination'}, 'INVALID_BLOCK')
        device_ref(b['device'])
        service(b, 'INVALID_SERVICE')
        if b['destination'] is not None:
            # ipaddress accepts any text, even a line break, as an IPv6 scope after "%".
            need(isinstance(b['destination'], str) and '%' not in b['destination'], 'INVALID_DESTINATION')
            try:
                b['destination'] = str(ipaddress.ip_network(b['destination']))
            except ValueError:
                raise ValueError('INVALID_DESTINATION') from None
        need(any(b[k] is not None for k in ('device', 'port', 'destination')), 'INVALID_BLOCK')
    used = set()
    for f in fw['forwards']:
        keys(f, {'wan', 'protocol', 'port', 'device', 'toPort'}, 'INVALID_FORWARD')
        need(integer(f['wan'], 1, n) and f['device'] is not None and integer(f['toPort'], 1, 65535), 'INVALID_FORWARD')
        device_ref(f['device'])
        service(f, 'INVALID_SERVICE', optional=False)
        key = (f['wan'], f['protocol'], f['port'])
        need(key not in used, 'DUPLICATE_FORWARD')
        used.add(key)

    dns = c['dns']
    # upstreams6 is optional: without it the health of IPv6 is not measured.
    keys({k: v for k, v in dns.items() if k != 'upstreams6'} if isinstance(dns, dict) else dns, DEFAULT['dns'], 'INVALID_DNS')
    need(type(dns['enforce']) is bool and isinstance(dns['upstreams'], list) and 1 <= len(dns['upstreams']) <= 4, 'INVALID_DNS')
    six = dns.get('upstreams6', [])
    need(isinstance(six, list) and len(six) <= 4, 'INVALID_DNS')
    for servers, kind in ((dns['upstreams'], ipaddress.IPv4Address), (six, ipaddress.IPv6Address)):
        for i, u in enumerate(servers):
            need(isinstance(u, str) and '%' not in u, 'INVALID_DNS')
            try:
                servers[i] = str(kind(u))
            except ValueError:
                raise ValueError('INVALID_DNS') from None
    need(isinstance(dns['blocked'], list) and len(dns['blocked']) <= 500, 'INVALID_DOMAIN')
    need(all(isinstance(x, str) and DOMAIN.match(x) for x in dns['blocked']), 'INVALID_DOMAIN')
    keys(c['time'], {'utcOffsetMinutes'}, 'INVALID_TIME')
    need(integer(c['time']['utcOffsetMinutes'], -720, 840), 'INVALID_TIME')
    return c


def migrate(old):
    """Convert the phase 6B schema-less configuration to schema 2."""
    need(isinstance(old, dict), 'INVALID_CONFIG')
    if old.get('schema') == 2:
        return old
    c = copy.deepcopy(DEFAULT)
    need(all(k in old for k in ('mode', 'weights', 'enabled', 'order', 'rules')), 'INVALID_CONFIG')
    c['wan'] = {k: old[k] for k in ('mode', 'weights', 'enabled', 'order')}
    c['time']['utcOffsetMinutes'] = 0
    hours = [old.get('startHour', 0), old.get('endHour', 24)]
    # The prototype quota was shared by both clients: keep that as a group quota.
    c['groups'] = [{'id': 1, 'name': 'phase6b', 'downKbit': old.get('groupKbit', 0), 'upKbit': 0,
                    'dailyBytes': old.get('quotaBytes', 0), 'monthlyBytes': old.get('monthlyQuotaBytes', 0)}]
    for i, host in ((1, 10), (2, 11)):
        c['devices'].append({'id': i, 'name': f'client-{host}', 'ipv4': f'10.200.0.{host}', 'ipv6': f'fd42:6:200::{host}',
                             'group': 1, 'hours': hours, 'blocked': False, 'dailyBytes': 0, 'monthlyBytes': 0,
                             'downKbit': old.get('qosKbit', 0) if i == 1 else 0, 'upKbit': old.get('uploadKbit', 0) if i == 1 else 0})
    need(isinstance(old['rules'], list), 'INVALID_CONFIG')
    for r in old['rules']:
        need(isinstance(r, dict), 'INVALID_RULE')
        # The prototype's "vpn" rule had no tunnel and always dropped: preserve as a block.
        need(isinstance(r.get('ip'), str) and r['ip'] in ('10.200.0.10', '10.200.0.11'), 'INVALID_RULE')
        need(all(k in r for k in ('mode', 'protocol', 'port')) and (r['mode'] == 'vpn' or 'wan' in r), 'INVALID_RULE')
        device = 1 if r['ip'] == '10.200.0.10' else 2
        if r['mode'] == 'vpn':
            c['firewall']['blocks'].append({'device': device, 'protocol': r['protocol'], 'port': r['port'], 'destination': None})
        else:
            c['rules'].append({'device': device, 'action': r['mode'], 'wan': r['wan'], 'tunnels': [], 'protocol': r['protocol'], 'port': r['port']})
    return c


def in_hours(hours, hour):
    if hour is None:  # the time is not known: only a device without a schedule passes
        return hours == [0, 24]
    start, end = hours
    return start <= hour < end if start < end else hour >= start or hour < end
