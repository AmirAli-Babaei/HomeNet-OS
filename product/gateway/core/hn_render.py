"""Render nftables and tc input from validated configuration. Pure.

Connection marks: 1..3 select a WAN, 17..24 select a VPN tunnel (16 + id)."""
import ipaddress

from hn_config import in_hours
from hn_platform import LAB
import hn_shape
from hn_vpn import DNS_OUT, TPROXY

VPN = 16


def braces(items):
    return '{ ' + ', '.join(items) + ' }'


def quoted(items):
    return braces(f'"{x}"' for x in items)


def matches(device, direction):
    out = [f'ip {direction} {device["ipv4"]}']
    if device['ipv6']:
        out.append(f'ip6 {direction} {device["ipv6"]}')
    return out


def svc(row):
    if row['port'] is not None:
        return f'{row["protocol"]} dport {row["port"]} '
    return f'meta l4proto {row["protocol"]} ' if row['protocol'] else ''


def restricted(config):
    """Any per-device policy that an unlisted IPv6 address could sidestep."""
    return config['unknownDevices'] == 'block' or bool(config['rules']) or any(b['device'] for b in config['firewall']['blocks']) or any(
        d['blocked'] or d['hours'] != [0, 24] or d['group'] or any(d[k] for k in ('downKbit', 'upKbit', 'dailyBytes', 'monthlyBytes')) for d in config['devices'])


def ordered_rules(config):
    return sorted(config['rules'], key=lambda r: (r['device'] is None, r['port'] is None, r['protocol'] is None))


def dns_tunnel(config, device_id, up):
    """Tunnel for a device whose whole traffic requires VPN: id, None if down, False if not VPN."""
    for r in ordered_rules(config):
        if r['device'] in (device_id, None) and r['port'] is None and r['protocol'] is None:
            return next((t for t in r['tunnels'] if t in up), None) if r['action'] == 'vpn' else False
    return False


def forward_allowed(config, forward, alive, up):
    """Port forwards must not bypass device policy: no forward to a blocked or
    whole-traffic-VPN device (direct inbound + direct replies would leak around
    the tunnel), and none on a disabled or unhealthy WAN."""
    device = next(d for d in config['devices'] if d['id'] == forward['device'])
    return (not device['blocked'] and config['wan']['enabled'][forward['wan'] - 1]
            and forward['wan'] in (alive[4] if isinstance(alive, dict) else alive) and dns_tunnel(config, device['id'], up) is False)


def hairpins(forwards, addresses, platform):
    """(forward, zone, address of the uplink) for clients that reach a device of their own network by the
    address the world uses. Another network stays closed: a guest gets no way into the LAN by this."""
    for f in forwards:
        home = next((z for z in platform.zones if ipaddress.ip_address(addresses[f['device']]) in ipaddress.ip_network(z.net4)), None)
        if home and platform.wans[f['wan'] - 1].addr4:
            yield f, home, platform.wans[f['wan'] - 1].addr4


def proven6(platform):
    """[(device, address)]: masquerade takes any address of the device, an old prefix too while it is still there. The
    probes prove one address, so clients leave with that one. What is link-local (DHCPv6 of the router) stays so."""
    return [(w.dev, w.addr6) for w in platform.wans if w.addr6]


def reachable(alive, platform, fam):
    """alive: healthy uplinks, one list for both families or {4: [...], 6: [...]}. An uplink without an
    address in a family cannot carry it, and must not keep it from another uplink that can."""
    return [i for i in (alive[fam] if isinstance(alive, dict) else alive) if (platform.wans[i - 1].addr4 if fam == 4 else platform.wans[i - 1].addr6)]


def remaining(row, used_day, used_month):
    out = {}
    if row['dailyBytes']:
        out['day'] = max(0, row['dailyBytes'] - used_day)
    if row['monthlyBytes']:
        out['month'] = max(0, row['monthlyBytes'] - used_month)
    return out


NEW_TABLE = 'table inet hn_core\ndelete table inet hn_core\n'


def nft(config, alive, up, profiles, usage, hour, platform=LAB):
    """alive: healthy WANs in preference order, see reachable(). up: healthy tunnel ids.
    usage(key, period) returns the bytes already used, e.g. usage('d1', 'day')."""
    c, L = config, []
    lans = quoted(z.dev for z in platform.zones)
    wans = quoted(w.dev for w in platform.wans)
    wg = [t for t in up if profiles[t]['type'] == 'wireguard']
    xr = [t for t in up if profiles[t]['type'] == 'vless']
    devices = {d['id']: d for d in c['devices']}

    def chain(name, hook, rows):
        L.append(f'chain {name} {{ {hook}')
        L.extend('  ' + r for r in rows)
        L.append('}')

    L.append(NEW_TABLE + 'table inet hn_core {')
    entities = [('d', d) for d in c['devices']] + [('g', g) for g in c['groups']]
    for kind, row in entities:
        k = f'{kind}{row["id"]}'
        L += [f'counter {k}_up {{ }}', f'counter {k}_down {{ }}']
        for period, left in remaining(row, usage(k, 'day'), usage(k, 'month')).items():
            if left:
                L.append(f'quota {k}_{period} {{ over {left} bytes }}')

    # 1. Admission: spoofing, blocked devices, firewall blocks, DNS of a dead tunnel.
    rows = [f'iifname != {lans} return']
    for z in platform.zones:
        rows += [f'iifname "{z.dev}" ip saddr 0.0.0.0 ip daddr 255.255.255.255 udp sport 68 udp dport 67 return',
                 f'iifname "{z.dev}" ip saddr != {z.net4} counter drop comment "spoof4"',
                 f'iifname "{z.dev}" ip6 saddr != {braces([*z.nets6, "fe80::/10", "::"])} counter drop comment "spoof6"']
    # Link-local/unspecified IPv6 sources are only for ND/DHCPv6, never DNS (AUDIT F4).
    rows.append('ip6 saddr { fe80::/10, :: } meta l4proto { tcp, udp } th dport 53 counter drop comment "link_local_dns"')
    known4 = [d['ipv4'] for d in c['devices']]
    known6 = [d['ipv6'] for d in c['devices'] if d['ipv6']] + ['fe80::/10', '::']
    if c['unknownDevices'] == 'block':
        rows.append((f'ip saddr != {braces(known4)} ' if known4 else 'meta nfproto ipv4 ') + 'counter drop comment "unknown4"')
    if restricted(c):
        rows.append(f'ip6 saddr != {braces(known6)} counter drop comment "unknown6"')
    for d in c['devices']:
        for m in matches(d, 'saddr'):
            if d['blocked']:
                rows.append(m + ' counter drop comment "blocked"')
            elif dns_tunnel(c, d['id'], up) is None:
                rows.append(m + ' meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down"')
    if dns_tunnel(c, None, up) is None:
        # Global VPN kill switch: unregistered clients must not leak DNS direct.
        # Registered devices are handled above (or explicitly exempt by their own rule).
        known6_real = [d['ipv6'] for d in c['devices'] if d['ipv6']]
        rows.append((f'ip saddr != {braces(known4)} ' if known4 else 'meta nfproto ipv4 ') +
                    'meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down_unknown"')
        rows.append((f'ip6 saddr != {braces(known6_real)} ' if known6_real else 'meta nfproto ipv6 ') +
                    'meta l4proto { tcp, udp } th dport 53 counter drop comment "vpn_dns_down_unknown"')
    for b in c['firewall']['blocks']:
        dest = b['destination']
        for m in matches(devices[b['device']], 'saddr') if b['device'] else ['']:
            if dest:
                family = 'ip6' if ':' in dest else 'ip'
                if m and not m.startswith(family + ' '):
                    continue
                m += f' {family} daddr {dest}'
            rows.append(f'{m} {svc(b)}counter drop comment "firewall"'.strip())
    chain('admit', 'type filter hook prerouting priority -155; policy accept;', rows)

    # 2. Route selection, pinned to the connection.
    rows = [f'iifname "{w.dev}" ct mark 0 ct mark set {i}' for i, w in enumerate(platform.wans, 1)]
    rows += [f'iifname != {lans} return', 'fib daddr type { local, broadcast, multicast } return',
             # Link-local/unspecified sources are for ND/DHCPv6/local only (handled by the
             # fib return above); they must never be routed to a WAN/VPN, or a crafted
             # fe80 source would sidestep blocked/quota/VPN-only/unknown-device policy.
             'ip6 saddr fe80::/10 counter drop comment "link_local_egress"',
             'ip6 saddr :: counter drop comment "link_local_egress"',
             'ct mark != 0 goto steer']
    paths4, paths6 = (reachable(alive, platform, fam) for fam in (4, 6))
    families = [('', paths4)] if paths4 == paths6 else [('meta nfproto ipv4 ', paths4), ('meta nfproto ipv6 ', paths6)]
    for r in ordered_rules(c):
        if r['device']:
            heads = [(m, paths6 if m.startswith('ip6') else paths4) for m in matches(devices[r['device']], 'saddr')]
        else:
            heads = families
        for m, usable in heads:
            head = f'{m.strip()} {svc(r)}'.strip()
            if r['action'] == 'vpn':
                t = next((t for t in r['tunnels'] if t in up), None)
                rows.append(f'{head} ct mark set {VPN + t} goto steer' if t else f'{head} counter drop comment "kill_switch"')
            elif r['wan'] in usable:
                rows.append(f'{head} ct mark set {r["wan"]} goto steer')
            elif r['action'] == 'forced':
                rows.append(f'{head} counter drop comment "forced_wan_down"')
    for family, usable in families:
        pool = usable if c['wan']['mode'] != 'strict' else [i for i in usable if i == c['wan']['order'][0]]
        if not pool:
            rows.append(f'{family}counter drop comment "no_wan"')
        elif c['wan']['mode'] == 'weighted' and len(pool) > 1:
            parts, at = [], 0
            for i in pool:
                w = c['wan']['weights'][i - 1]
                parts.append(f'{at}-{at + w - 1} : {i}' if w > 1 else f'{at} : {i}')
                at += w
            rows.append(f'{family}ct mark set numgen random mod {at} map {braces(parts)} goto steer')
        else:
            rows.append(f'{family}ct mark set {pool[0]} goto steer')
    steer = ['meta mark set ct mark']
    for t in xr:
        steer += [f'ct mark {VPN + t} meta nfproto ipv4 meta l4proto {{ tcp, udp }} tproxy ip to 127.0.0.1:{TPROXY + t} accept',
                  f'ct mark {VPN + t} meta nfproto ipv6 meta l4proto {{ tcp, udp }} tproxy ip6 to [::1]:{TPROXY + t} accept',
                  f'ct mark {VPN + t} counter drop comment "xray_other_protocol"']
    chain('steer', '', steer)
    chain('select', 'type filter hook prerouting priority -150; policy accept;', rows)

    # 3. Accounting, quota and schedule. Hooks chosen so proxied traffic counts too.
    for direction in ('up', 'down'):
        for kind, row in reversed(entities):
            k, body = f'{kind}{row["id"]}', []
            if kind == 'd' and not in_hours(row['hours'], hour):
                body.append('counter drop comment "schedule"')
            for period, left in remaining(row, usage(k, 'day'), usage(k, 'month')).items():
                body.append(f'quota name "{k}_{period}" counter drop comment "quota"' if left else 'counter drop comment "quota"')
            if kind == 'd' and row['group']:
                body.append(f'jump g{row["group"]}_{direction}_chain')
            body.append(f'counter name "{k}_{direction}"')
            chain(f'{k}_{direction}_chain', '', body)
    up_rows = [f'iifname != {lans} return', 'fib daddr type { local, broadcast, multicast } return']
    # From LAN to LAN (a hairpin) is no internet traffic, as between two devices on the switch.
    down_rows = [f'oifname != {lans} return', f'iifname {lans} return', f'ip saddr {braces(z.gw4 for z in platform.zones)} return',
                 f'ip6 saddr {braces([g for z in platform.zones for g in z.gws6] + ["fe80::/10"])} return']
    # One lookup per packet, however many devices there are.
    for family, key in (('ip', 'ipv4'), ('ip6', 'ipv6')):
        for rows, side, way in ((up_rows, 'saddr', 'up'), (down_rows, 'daddr', 'down')):
            jumps = [f'{d[key]} : jump d{d["id"]}_{way}_chain' for d in c['devices'] if d[key]]
            if jumps:
                rows.append(f'{family} {side} vmap {braces(jumps)}')
    chain('account_up', 'type filter hook prerouting priority -145; policy accept;', up_rows)
    chain('account_down', 'type filter hook postrouting priority -145; policy accept;', down_rows)

    # 4. DNS steering and port forwards.
    rows = []
    allowed_forwards = [f for f in c['firewall']['forwards'] if forward_allowed(c, f, alive, up)]
    for f in allowed_forwards:
        rows.append(f'iifname "{platform.wans[f["wan"] - 1].dev}" {f["protocol"]} dport {f["port"]} dnat ip to {devices[f["device"]]["ipv4"]}:{f["toPort"]}')
    for d in c['devices']:
        t = dns_tunnel(c, d['id'], up)
        if t:
            rows += [f'iifname {lans} {m} meta l4proto {{ tcp, udp }} th dport 53 redirect to :{DNS_OUT + t}' for m in matches(d, 'saddr')]
    gt = dns_tunnel(c, None, up)
    if gt:
        # Global VPN: catch unregistered clients too. Restricting to non-registered
        # sources keeps explicitly exempt devices (own non-VPN whole-traffic rule) out
        # of the tunnel and leaves them to the enforce rule below.
        known6_real = [d['ipv6'] for d in c['devices'] if d['ipv6']]
        rows.append(f'iifname {lans} ' + (f'ip saddr != {braces(known4)} ' if known4 else 'meta nfproto ipv4 ') +
                    f'meta l4proto {{ tcp, udp }} th dport 53 redirect to :{DNS_OUT + gt}')
        rows.append(f'iifname {lans} ' + (f'ip6 saddr != {braces(known6_real)} ' if known6_real else 'meta nfproto ipv6 ') +
                    f'meta l4proto {{ tcp, udp }} th dport 53 redirect to :{DNS_OUT + gt}')
    if c['dns']['enforce']:
        rows.append(f'iifname {lans} meta l4proto {{ tcp, udp }} th dport 53 redirect to :53')
    # After the DNS rows: a forward of port 53 gives nobody at home another resolver.
    pins = list(hairpins(allowed_forwards, {i: d['ipv4'] for i, d in devices.items()}, platform))
    rows += [f'iifname "{z.dev}" ip daddr {a} {f["protocol"]} dport {f["port"]} dnat ip to {devices[f["device"]]["ipv4"]}:{f["toPort"]}' for f, z, a in pins]
    chain('nat_in', 'type nat hook prerouting priority dstnat; policy accept;', rows)
    outside = quoted([w.dev for w in platform.wans] + [f'hnwg{t}' for t in wg])
    chain('nat_out', 'type nat hook postrouting priority srcnat; policy accept;', [*(f'oifname "{d}" ip6 saddr != fe80::/10 snat ip6 to {a}' for d, a in proven6(platform)), f'oifname {outside} masquerade',
          # The device must answer through the router, which alone knows the translation. So it sees the router's address.
          *(f'iifname "{z.dev}" oifname "{z.dev}" ct status dnat ip daddr {devices[f["device"]]["ipv4"]} {f["protocol"]} dport {f["toPort"]} masquerade' for f, z, _ in pins)])

    # 5. Default-deny forwarding: the egress must equal the selected path.
    rows = ['ct state invalid drop', 'tcp flags syn tcp option maxseg size set rt mtu',
            'ip6 saddr fe80::/10 counter drop comment "link_local_egress"',
            'ip6 saddr :: counter drop comment "link_local_egress"']
    paths = [(w.dev, i) for i, w in enumerate(platform.wans, 1)] + [(f'hnwg{t}', VPN + t) for t in wg]
    for dev, mark in paths:
        rows += [f'iifname {lans} oifname "{dev}" ct mark {mark} counter accept comment "up_{dev}"',
                 f'iifname "{dev}" oifname {lans} ct state established,related ct mark {mark} counter accept comment "down_{dev}"']
    for f in allowed_forwards:
        rows.append(f'iifname "{platform.wans[f["wan"] - 1].dev}" oifname {lans} ct status dnat ip daddr {devices[f["device"]]["ipv4"]} {f["protocol"]} dport {f["toPort"]} accept comment "forward_dnat"')
    for f, z, _ in pins:
        rows.append(f'iifname "{z.dev}" oifname "{z.dev}" ct status dnat ip daddr {devices[f["device"]]["ipv4"]} {f["protocol"]} dport {f["toPort"]} accept comment "hairpin"')
    for dev in dict.fromkeys(z.dev for _, z, _ in pins):
        rows.append(f'iifname "{dev}" oifname "{dev}" ct state established,related ct status dnat accept comment "hairpin_reply"')
    rows.append('counter drop comment "forward_denied"')
    chain('forwarding', 'type filter hook forward priority filter; policy drop;', rows)
    lan4 = braces(z.net4 for z in platform.zones)
    lan6 = braces(g for z in platform.zones for g in z.nets6)
    rows = ['iifname "lo" accept', 'ct state established,related accept', 'ct state invalid drop']
    if xr:
        rows.append(f'iifname {lans} meta mark {braces(str(VPN + t) for t in xr)} accept')
    rows += [f'iifname {lans} ip saddr {lan4} meta l4proto {{ tcp, udp }} th dport 53 accept',
             f'iifname {lans} ip6 saddr {lan6} meta l4proto {{ tcp, udp }} th dport 53 accept',
             f'iifname {lans} ct status dnat meta l4proto {{ tcp, udp }} th dport {DNS_OUT + 1}-{DNS_OUT + 8} accept',
             f'iifname {lans} icmp type echo-request limit rate 20/second accept',
             *(f'iifname "{x.dev}" {p} dport {port} accept' for x in (*platform.zones, *platform.wans) for p, port in x.services),
             f'iifname {lans} icmpv6 type {{ nd-router-solicit, nd-neighbor-solicit, nd-neighbor-advert }} accept',
             f'iifname {wans} icmpv6 type {{ nd-router-advert, nd-neighbor-solicit, nd-neighbor-advert }} accept',
             f'iifname {lans} icmpv6 type echo-request limit rate 20/second accept', 'counter drop comment "input_denied"']
    chain('local_in', 'type filter hook input priority filter; policy drop;', rows)
    L.append('}')
    return '\n'.join(L) + '\n'


def tc(config, platform=LAB):
    """Per-device leaves inside group classes, on one IFB per direction."""
    if not any(r[k] for r in config['devices'] + config['groups'] for k in ('downKbit', 'upKbit')):
        return []
    ceiling, out = 10_000_000, []
    for ifb, key, match in (('hnifbd', 'downKbit', 'dst_ip'), ('hnifbu', 'upKbit', 'src_ip')):
        out.append(f'qdisc add dev {ifb} root handle 1: htb default fff')

        def klass(parent, ident, rate, leaf):
            # quantum bounds keep HTB fair and quiet across 64 kbit .. 10 Gbit.
            quantum = min(60000, max(1514, rate * 125 // 10 // 8))
            floor = rate if not leaf else max(64, rate // 10)
            out.append(f'class add dev {ifb} parent {parent} classid {ident} htb rate {floor}kbit ceil {rate}kbit quantum {quantum}')
            if leaf:
                out.append(f'qdisc add dev {ifb} parent {ident} {hn_shape.leaf(rate)}')
        klass('1:', '1:1', ceiling, False)
        klass('1:1', '1:fff', ceiling, True)
        caps = {g['id']: g[key] or ceiling for g in config['groups']}
        for g, rate in caps.items():
            klass('1:1', f'1:{0x200 + g:x}', rate, False)
        for d in config['devices']:
            cap = min(d[key] or ceiling, caps.get(d['group'], ceiling))
            ident = f'1:{0x300 + d["id"]:x}'
            klass(f'1:{0x200 + d["group"]:x}' if d['group'] else '1:1', ident, cap, True)
            for proto, ip in (('ip', d['ipv4']), ('ipv6', d['ipv6'])):
                if ip:
                    out.append(f'filter add dev {ifb} parent 1: protocol {proto} prio {1 if proto == "ip" else 2} flower {match} {ip} classid {ident}')
    for z in platform.zones:
        out += [f'qdisc add dev {z.dev} clsact',
                f'filter add dev {z.dev} egress matchall action mirred egress redirect dev hnifbd',
                f'filter add dev {z.dev} ingress matchall action mirred egress redirect dev hnifbu']
    return out
