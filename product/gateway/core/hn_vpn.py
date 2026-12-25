"""VPN profile import and Xray configuration. Pure, no system access."""
import base64
import ipaddress
import re
from urllib.parse import parse_qs, unquote, urlsplit
import uuid

from hn_config import DOMAIN, integer, need

TPROXY, DNS_IN, DNS_OUT = 12340, 5350, 5300
PUBLIC = ('type', 'name', 'host', 'port', 'dns', 'security', 'transport')


def host(value):
    # ipaddress accepts any text after "%" as an IPv6 scope.
    need(isinstance(value, str) and '%' not in value, 'INVALID_ENDPOINT')
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        need(DOMAIN.match(value.lower()) and '.' in value, 'INVALID_ENDPOINT')
        return value.lower()


def key(value):
    try:
        need(isinstance(value, str) and len(base64.b64decode(value, validate=True)) == 32, 'INVALID_KEY')
    except ValueError:
        raise ValueError('INVALID_KEY') from None
    return value


def parse_wireguard(text, name):
    """Accept a wg-quick file with one peer. Hooks are refused, never executed."""
    section, data, peers, interfaces = None, {}, 0, 0
    for line in text.splitlines():
        line = line.split('#', 1)[0].strip()
        if not line:
            continue
        if line.lower() in ('[interface]', '[peer]'):
            section = line[1:-1].lower()
            interfaces += section == 'interface'
            peers += section == 'peer'
            continue
        need(section and '=' in line, 'INVALID_WG_CONF')
        k, v = (x.strip() for x in line.split('=', 1))
        k = k.lower()
        need(k not in ('preup', 'postup', 'predown', 'postdown'), 'WG_HOOKS_REFUSED')
        if k in ('address', 'dns', 'allowedips'):
            data[(section, k)] = data[(section, k)] + ',' + v if (section, k) in data else v
        else:
            need((section, k) not in data, 'INVALID_WG_CONF')
            data[(section, k)] = v
    need(interfaces == 1 and peers == 1, 'WG_ONE_PEER_REQUIRED' if peers != 1 else 'INVALID_WG_CONF')
    get = lambda s, k: data.get((s, k))
    endpoint = get('peer', 'endpoint') or ''
    m = re.fullmatch(r'\[([^\]]+)\]:(\d{1,5})|([^:]+):(\d{1,5})', endpoint)
    need(m, 'INVALID_ENDPOINT')
    port = int(m[2] or m[4])
    need(integer(port, 1, 65535), 'INVALID_ENDPOINT')
    need(not any('%' in (get(*k) or '') for k in (('interface', 'address'), ('interface', 'dns'), ('peer', 'allowedips'))), 'INVALID_WG_ADDRESS')
    try:
        addresses = [str(ipaddress.ip_interface(x.strip())) for x in (get('interface', 'address') or '').split(',')]
        allowed = [ipaddress.ip_network(x.strip(), strict=False) for x in (get('peer', 'allowedips') or '').split(',')]
        dns = [str(ipaddress.ip_address(x.strip())) for x in (get('interface', 'dns') or '').split(',') if x.strip()]
    except ValueError:
        raise ValueError('INVALID_WG_ADDRESS') from None
    need(not any(ipaddress.ip_interface(a).ip.is_loopback or ipaddress.ip_interface(a).ip.is_unspecified for a in addresses), 'INVALID_WG_ADDRESS')
    # A split tunnel would silently blackhole the rest of a device's traffic.
    need(any(str(a) == '0.0.0.0/0' for a in allowed), 'WG_FULL_TUNNEL_REQUIRED')
    need(dns, 'VPN_DNS_REQUIRED')
    mtu = get('interface', 'mtu') or '1420'
    keep = get('peer', 'persistentkeepalive') or '25'
    need(mtu.isdigit() and 1280 <= int(mtu) <= 1500, 'INVALID_MTU')
    need(keep.isdigit() and int(keep) <= 65535, 'INVALID_KEEPALIVE')
    return {'type': 'wireguard', 'name': name, 'host': host(m[1] or m[3]), 'port': port, 'dns': dns,
            'privateKey': key(get('interface', 'privatekey')), 'publicKey': key(get('peer', 'publickey')),
            'presharedKey': key(get('peer', 'presharedkey')) if get('peer', 'presharedkey') else None,
            'addresses': addresses, 'ipv6': any(str(a) == '::/0' for a in allowed) and any(':' in a for a in addresses),
            'mtu': int(mtu), 'keepalive': int(keep)}


def parse_vless(link, name, dns):
    try:
        u = urlsplit(link.strip())
        port = u.port
        raw_q = parse_qs(u.query, strict_parsing=True)
        q = {k: v[-1] for k, v in raw_q.items()}
    except ValueError:
        raise ValueError('INVALID_VLESS_LINK') from None
    need(u.scheme == 'vless' and u.username and integer(port, 1, 65535), 'INVALID_VLESS_LINK')
    try:
        ident = str(uuid.UUID(unquote(u.username)))
        dns = [str(ipaddress.IPv4Address(x)) for x in dns]
    except ValueError:
        raise ValueError('INVALID_VLESS_LINK') from None
    need(dns, 'VPN_DNS_REQUIRED')
    # Old links disable certificate checks this way; reject any insecure value case-insensitively.
    insecure_vals = [v for k, vals in raw_q.items() if k.lower() == 'allowinsecure' for v in vals]
    need(all(v.lower() in ('0', 'false') for v in insecure_vals), 'INSECURE_TLS_REFUSED')
    # Reject duplicate query parameters (case-insensitively) to prevent parameter pollution.
    lower_counts = {}
    for k, vals in raw_q.items():
        lk = k.lower()
        lower_counts[lk] = lower_counts.get(lk, 0) + len(vals)
    need(all(c == 1 for c in lower_counts.values()), 'INVALID_VLESS_LINK')
    transport = {'tcp': 'raw', 'raw': 'raw', 'xhttp': 'xhttp'}.get(q.get('type', 'tcp'))
    security = q.get('security', 'none')
    need(transport and q.get('headerType', 'none') == 'none', 'UNSUPPORTED_TRANSPORT')
    need(security in ('reality', 'tls'), 'ENCRYPTION_REQUIRED')
    flow = q.get('flow', '')
    need(flow in ('', 'xtls-rprx-vision') and (not flow or transport == 'raw'), 'UNSUPPORTED_FLOW')
    p = {'type': 'vless', 'name': name, 'host': host(u.hostname), 'port': port, 'dns': dns, 'uuid': ident,
         'transport': transport, 'security': security, 'flow': flow, 'sni': host(q.get('sni') or u.hostname),
         'fingerprint': q.get('fp', 'chrome'), 'path': q.get('path', '/'), 'httpHost': q.get('host', ''),
         'publicKey': q.get('pbk', ''), 'shortId': q.get('sid', ''), 'spiderX': q.get('spx', '/'),
         'alpn': [x for x in q.get('alpn', '').split(',') if x]}
    need(re.fullmatch(r'[a-z0-9]{1,20}', p['fingerprint']) and re.fullmatch(r'([0-9a-f]{2}){0,8}', p['shortId']), 'INVALID_VLESS_LINK')
    need(all(x in ('h2', 'http/1.1', 'h3') for x in p['alpn']) and all(len(p[k]) <= 200 and p[k].isprintable() for k in ('path', 'httpHost', 'spiderX')), 'INVALID_VLESS_LINK')
    if security == 'reality':
        need(re.fullmatch(r'[A-Za-z0-9_-]{43}', p['publicKey']), 'INVALID_KEY')
        try:
            decoded_pk = base64.urlsafe_b64decode(p['publicKey'] + '=')
        except ValueError:
            raise ValueError('INVALID_KEY') from None
        need(len(decoded_pk) == 32 and base64.urlsafe_b64encode(decoded_pk).decode().rstrip('=') == p['publicKey'], 'INVALID_KEY')
    return p


def public(profile):
    """The only view of a profile that may leave the gateway."""
    return {k: profile[k] for k in PUBLIC if k in profile}


def xray_config(tid, p, bond=False):
    stream = {'network': p['transport'], 'security': p['security'], 'sockopt': {'tcpMptcp': bond}}
    if p['transport'] == 'xhttp':
        stream['xhttpSettings'] = {'path': p['path'], 'mode': 'auto', **({'host': p['httpHost']} if p['httpHost'] else {})}
    if p['security'] == 'reality':
        stream['realitySettings'] = {'fingerprint': p['fingerprint'], 'serverName': p['sni'], 'password': p['publicKey'],
                                     'shortId': p['shortId'], 'spiderX': p['spiderX']}
    else:
        stream['tlsSettings'] = {'serverName': p['sni'], 'fingerprint': p['fingerprint'], **({'alpn': p['alpn']} if p['alpn'] else {})}
    user = {'id': p['uuid'], 'encryption': 'none', **({'flow': p['flow']} if p['flow'] else {})}
    tproxy = {'protocol': 'dokodemo-door', 'port': TPROXY + tid, 'settings': {'network': 'tcp,udp', 'followRedirect': True},
              'streamSettings': {'sockopt': {'tproxy': 'tproxy'}}}
    return {'log': {'loglevel': 'warning'},
            'inbounds': [{**tproxy, 'listen': '127.0.0.1'}, {**tproxy, 'listen': '::1'},
                         {'protocol': 'dokodemo-door', 'listen': '127.0.0.1', 'port': DNS_IN + tid,
                          'settings': {'network': 'tcp,udp', 'address': p['dns'][0], 'port': 53}}],
            'outbounds': [{'protocol': 'vless', 'streamSettings': stream,
                           'settings': {'vnext': [{'address': p['host'], 'port': p['port'], 'users': [user]}]}}]}
