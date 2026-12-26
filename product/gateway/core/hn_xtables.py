"""Render the same policy as hn_render for kernels without nftables. Pure.

Linux 4.19 vendor kernels (MT6890 / T750 routers) have legacy iptables and ipset only.
Chains owned by HomeNet start with HN; everything else in the tables is left alone.

  HN_*    rewritten by every install
  HNC_*   byte counters, created once per entity so that no install loses a count
  HNQ_*   ipsets whose one shared byte counter enforces a quota in both directions and
          both address families (xt_quota has one budget per rule, and refills when any
          program replaces the table)"""
from ipaddress import ip_address, ip_network
import re

import hn_render
from hn_config import in_hours, need
from hn_platform import LAB
from hn_render import VPN, dns_tunnel, forward_allowed, hairpins, ordered_rules, proven6, reachable, remaining, restricted
from hn_vpn import DNS_OUT, TPROXY

HOOKS = {'mangle': (('PREROUTING', 'HN_PRE'), ('POSTROUTING', 'HN_POST')),
         'nat': (('PREROUTING', 'HN_DNAT'), ('POSTROUTING', 'HN_SNAT')),
         'filter': (('FORWARD', 'HN_FWD'), ('INPUT', 'HN_IN'))}
PORTS = 'HN_PORTS'
# A packet that crosses the limit still passes, and may be a 64 KiB aggregate.
MARGIN = 1 << 16


def entities(config):
    return [('d', d) for d in config['devices']] + [('g', g) for g in config['groups']]


def quota_sets(config):
    return [f'HNQ_{k}{r["id"]}_{p}' for k, r in entities(config) for p, f in (('day', 'dailyBytes'), ('month', 'monthlyBytes')) if r[f]]


def counters(config):
    return [f'HNC_{k}{r["id"]}{d}' for k, r in entities(config) for d in 'ud']


def spent(config, usage):
    """Quotas that are closed for every protocol, not only for TCP and UDP."""
    return {(k, period) for kind, r in entities(config) for k in [f'{kind}{r["id"]}']
            for period, left in remaining(r, usage(k, 'day'), usage(k, 'month')).items() if left <= MARGIN}


def own_services(platform):
    return [f'-i {x.dev} -p {p} --dport {port} -j ACCEPT' for x in (*platform.zones, *platform.wans) for p, port in x.services]


def services(row):
    """Match text for a protocol/port selector."""
    if row['port'] is not None:
        return f'-p {row["protocol"]} --dport {row["port"]} '
    return f'-p {row["protocol"]} ' if row['protocol'] else ''


def per_device(chain, flag, way, ip):
    """{chain: rules} that lead each device's packets to its own chain. Every packet passes here, so many
    devices are split by neighbourhood (16 addresses each); a packet then reads the list of one of them."""
    rules = {ip_address(a): f'{flag} {a} -j HN_d{i}{way}' for i, a in ip.items() if a}
    nets = {}
    for a in rules:
        nets.setdefault(ip_network((a, a.max_prefixlen - 4), strict=False), []).append(a)
    # Scattered IPv6 addresses would only add a step.
    if len(rules) <= 16 or len(nets) > len(rules) // 2:
        return {chain: list(rules.values())}
    return {chain: [f'{flag} {net} -j {chain}_{n}' for n, net in enumerate(nets)],
            **{f'{chain}_{n}': [rules[a] for a in addresses] for n, addresses in enumerate(nets.values())}}


def dns(prefix, target):
    return [f'{prefix}-p {p} --dport 53 -j {target}' for p in ('udp', 'tcp')]


def tables(fam, config, alive, up, profiles, usage, hour, seen, platform=LAB):
    """{table: {chain: [rule, ...]}} for one address family (4 or 6).

    seen: current byte count of each quota set, read before usage was."""
    c, v4 = config, fam == 4
    zones, wans = platform.zones, platform.wans
    wg, healthy = [t for t in up if profiles[t]['type'] == 'wireguard'], alive
    xr = [t for t in up if profiles[t]['type'] == 'vless']
    ip = {d['id']: d['ipv4'] if v4 else d['ipv6'] for d in c['devices']}
    M = {}

    def match(device, flag='-s'):
        """Match text for a device, or None if it has no address in this family."""
        if device is None:
            return ''
        return f'{flag} {ip[device]} ' if ip[device] else None

    # 1. Admission: spoofing, blocked devices, firewall blocks, DNS of a dead tunnel.
    rows = []
    for z in zones:
        if v4:
            rows += [f'-i {z.dev} -s 0.0.0.0/32 -d 255.255.255.255/32 -p udp --sport 68 --dport 67 -j RETURN', f'-i {z.dev} ! -s {z.net4} -j DROP']
        else:
            M[f'HN_SRC_{z.name}'] = [f'-s {s} -j RETURN' for s in (*z.nets6, 'fe80::/10', '::/128')] + ['-j DROP']
            rows.append(f'-i {z.dev} -j HN_SRC_{z.name}')
    if not v4:
        # Link-local and unspecified sources are for ND and DHCPv6, never for DNS (AUDIT F4): such
        # a source hides which device asks, so it could be the VPN-only one.
        rows += [r for a in ('fe80::/10', '::/128') for r in dns(f'-s {a} ', 'DROP')]
    if c['unknownDevices'] == 'block' or not v4 and restricted(c):
        M['HN_KNOWN'] = [f'-s {a} -j RETURN' for a in [x for x in ip.values() if x] + ([] if v4 else ['fe80::/10', '::/128'])] + ['-j DROP']
        rows.append('-j HN_KNOWN')
    for d in c['devices']:
        m = match(d['id'])
        if m and d['blocked']:
            rows.append(m + '-j DROP')
        elif m and dns_tunnel(c, d['id'], up) is None:
            rows += dns(m, 'DROP')
    if dns_tunnel(c, None, up) is None:
        # Global VPN kill switch for unregistered clients; registered/exempt return.
        M['HN_DNS_DOWN'] = [f'-s {a} -j RETURN' for a in ip.values() if a] + dns('', 'DROP')
        rows.append('-j HN_DNS_DOWN')
    for b in c['firewall']['blocks']:
        m, dest = match(b['device']), b['destination']
        if m is not None and not (dest and (':' in dest) == v4):
            rows.append(f'{m}{f"-d {dest} " if dest else ""}{services(b)}-j DROP')
    M['HN_ADMIT'] = rows

    # 2. Route selection, pinned to the connection. "-g HN_M<mark>" sets the mark and
    # returns to HN_LAN.
    alive = reachable(alive, platform, fam)
    rows = ['-m connmark ! --mark 0 -j RETURN']
    for r in ordered_rules(c):
        m = match(r['device'])
        if m is None:
            continue
        head = m + services(r)
        if r['action'] == 'vpn':
            t = next((t for t in r['tunnels'] if t in up), None)
            rows.append(f'{head}-g HN_M{VPN + t}' if t else f'{head}-j DROP')
        elif r['wan'] in alive:
            rows.append(f'{head}-g HN_M{r["wan"]}')
        elif r['action'] == 'forced':
            rows.append(f'{head}-j DROP')
    pool = alive if c['wan']['mode'] != 'strict' else [i for i in alive if i == c['wan']['order'][0]]
    if not pool:
        rows.append('-j DROP')
    elif c['wan']['mode'] == 'weighted':
        left = sum(c['wan']['weights'][i - 1] for i in pool)
        for i in pool[:-1]:
            w = c['wan']['weights'][i - 1]
            rows.append(f'-m statistic --mode random --probability {w / left:.8f} -g HN_M{i}')
            left -= w
        rows.append(f'-g HN_M{pool[-1]}')
    else:
        rows.append(f'-g HN_M{pool[0]}')
    M['HN_SELECT'] = rows
    for mark in [*range(1, len(wans) + 1), *(VPN + t for t in up)]:
        M[f'HN_M{mark}'] = [f'-j CONNMARK --set-mark {mark}']
    steer = ['-j CONNMARK --restore-mark']
    for t in xr:
        steer += [f'-p {p} -m connmark --mark {VPN + t} -j TPROXY --on-ip {"127.0.0.1" if v4 else "::1"} --on-port {TPROXY + t}' for p in ('tcp', 'udp')]
        steer.append(f'-m connmark --mark {VPN + t} -j DROP')
    M['HN_STEER'] = steer

    # 3. Accounting, quota and schedule. TPROXY ends the table, so this comes before it.
    for d, _word in (('u', 'up'), ('d', 'down')):
        for kind, row in entities(c):
            k, body = f'{kind}{row["id"]}', []
            if kind == 'd' and not in_hours(row['hours'], hour):
                body.append('-j DROP')
            for period, left in remaining(row, usage(k, 'day'), usage(k, 'month')).items():
                name = f'HNQ_{k}_{period}'
                if left <= MARGIN:
                    body.append('-j DROP')
                else:
                    # Other protocols are counted too; the core reinstalls once when MARGIN is reached.
                    limit = seen.get(name, 0) + left - MARGIN
                    body += [f'-p {p} -m set ! --match-set {name} src --bytes-lt {limit} -j DROP' for p in ('tcp', 'udp')]
            if kind == 'd' and row['group']:
                body.append(f'-j HN_g{row["group"]}{d}')
            M[f'HN_{k}{d}'] = body + [f'-j HNC_{k}{d}']
    M |= per_device('HN_UP', '-s', 'u', ip) | per_device('HN_DOWN', '-d', 'd', ip)
    M['HN_DOWN'] = [f'-s {a} -j RETURN' for a in ([z.gw4 for z in zones] if v4 else [g for z in zones for g in z.gws6] + ['fe80::/10'])] + M['HN_DOWN']
    local = [f'-m addrtype --dst-type {x} -j RETURN' for x in (['LOCAL,BROADCAST,MULTICAST'] if v4 else ['LOCAL', 'MULTICAST', 'LOCAL,MULTICAST'])]
    # For IPv6 the kernel wants every listed type at once (match_type6 in xt_addrtype.c), so each
    # needs its own rule. The third one adds nothing; test_render_security.py still looks for it.
    # Link-local/unspecified sources are ND/DHCPv6/local only (addrtype return above);
    # never route them to a WAN/VPN or policy (blocked/quota/VPN-only/unknown) is bypassed.
    M['HN_LAN'] = ['-j HN_ADMIT', *local] + \
        ([] if v4 else ['-s fe80::/10 -j DROP', '-s ::/128 -j DROP']) + ['-j HN_SELECT', '-j HN_UP', '-j HN_STEER']
    M['HN_PRE'] = ['-j HN_GUARD'] + [f'-i {w.dev} -m connmark --mark 0 -j CONNMARK --set-mark {i}' for i, w in enumerate(wans, 1)]
    M['HN_PRE'] += [f'-i {z.dev} -j HN_LAN' for z in zones]
    M['HN_POST'] = [f'-o {z.dev} -j HN_DOWN' for z in zones]

    # 4. DNS steering and port forwards.
    rows = []
    forwards = [f for f in c['firewall']['forwards'] if v4 and forward_allowed(c, f, healthy, up)]
    for f in forwards:
        rows.append(f'-i {wans[f["wan"] - 1].dev} -p {f["protocol"]} --dport {f["port"]} -j DNAT --to-destination {ip[f["device"]]}:{f["toPort"]}')
    gt = dns_tunnel(c, None, up)
    for z in zones:
        for d in c['devices']:
            t, m = dns_tunnel(c, d['id'], up), match(d['id'])
            if t and m:
                rows += dns(f'-i {z.dev} {m}', f'REDIRECT --to-ports {DNS_OUT + t}')
        if gt:
            # Global VPN catch-all for unregistered clients; registered/exempt return
            # from HN_DNS_GLOBAL and fall through to the enforce rule below.
            rows.append(f'-i {z.dev} -j HN_DNS_GLOBAL')
        if c['dns']['enforce']:
            rows += dns(f'-i {z.dev} ', 'REDIRECT --to-ports 53')
    # After the DNS rows: a forward of port 53 gives nobody at home another resolver.
    pins = list(hairpins(forwards, ip, platform))
    rows += [f'-i {z.dev} -d {a} -p {f["protocol"]} --dport {f["port"]} -j DNAT --to-destination {ip[f["device"]]}:{f["toPort"]}' for f, z, a in pins]
    N = {'HN_DNAT': rows, 'HN_SNAT': [f'-o {d} ! -s fe80::/10 -j SNAT --to-source {a}' for d, a in proven6(platform) if not v4] + [f'-o {x} -j MASQUERADE' for x in [w.dev for w in wans] + [f'hnwg{t}' for t in wg]]
         # The device must answer through the router, which alone knows the translation. So it sees the router's address.
         + [f'-o {z.dev} -s {z.net4} -d {ip[f["device"]]} -p {f["protocol"]} --dport {f["toPort"]} -m conntrack --ctstate DNAT -j MASQUERADE' for f, z, _ in pins]}
    if pins:
        # From LAN to LAN is no internet traffic, as between two devices on the switch.
        M['HN_DOWN'] = [f'-s {n} -m conntrack --ctstate DNAT -j RETURN' for n in dict.fromkeys(z.net4 for _, z, _ in pins)] + M['HN_DOWN']
    if gt:
        N['HN_DNS_GLOBAL'] = [f'-s {a} -j RETURN' for a in ip.values() if a] + dns('', f'REDIRECT --to-ports {DNS_OUT + gt}')

    # 5. Default-deny forwarding: the egress must equal the selected path.
    rows = ['-m conntrack --ctstate INVALID -j DROP', '-p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu'] + \
        ([] if v4 else ['-s fe80::/10 -j DROP', '-s ::/128 -j DROP'])
    for dev, mark in [(w.dev, i) for i, w in enumerate(wans, 1)] + [(f'hnwg{t}', VPN + t) for t in wg]:
        for z in zones:
            rows += [f'-i {z.dev} -o {dev} -m connmark --mark {mark} -j ACCEPT',
                     f'-i {dev} -o {z.dev} -m conntrack --ctstate RELATED,ESTABLISHED -m connmark --mark {mark} -j ACCEPT']
    # Only what a forward of this policy names: other programs may translate addresses as well.
    rows += [f'-i {wans[f["wan"] - 1].dev} -d {ip[f["device"]]} -p {f["protocol"]} --dport {f["toPort"]} -m conntrack --ctstate DNAT -j ACCEPT' for f in forwards]
    rows += [f'-i {z.dev} -o {z.dev} -d {ip[f["device"]]} -p {f["protocol"]} --dport {f["toPort"]} -m conntrack --ctstate DNAT -j ACCEPT' for f, z, _ in pins]
    # Two matches: in one, "DNAT" and the states are alternatives.
    rows += [f'-i {d} -o {d} -m conntrack --ctstate RELATED,ESTABLISHED -m conntrack --ctstate DNAT -j ACCEPT' for d in dict.fromkeys(z.dev for _, z, _ in pins)]
    F = {'HN_FWD': rows + ['-j DROP']}
    rows = ['-i lo -j ACCEPT', '-m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT', '-m conntrack --ctstate INVALID -j DROP']
    for z in zones:
        rows += [f'-i {z.dev} -m mark --mark {VPN + t} -j ACCEPT' for t in xr]
        rows += [f'-i {z.dev} -s {net} -p {p} --dport 53 -j ACCEPT' for net in ([z.net4] if v4 else z.nets6) for p in ('udp', 'tcp')]
        rows += [f'-i {z.dev} -m conntrack --ctstate DNAT -p {p} --dport {DNS_OUT + 1}:{DNS_OUT + 8} -j ACCEPT' for p in ('udp', 'tcp')]
        rows.append(f'-i {z.dev} -p {"icmp --icmp-type" if v4 else "ipv6-icmp --icmpv6-type"} echo-request -m limit --limit 20/second -j ACCEPT')
    rows += own_services(platform)
    if not v4:
        # Solicitations and advertisements of neighbours; routers are asked from a LAN and answer from a WAN.
        rows += [f'-i {x.dev} -p ipv6-icmp --icmpv6-type {t} -j ACCEPT' for xs, first in ((zones, 133), (wans, 134)) for x in xs for t in (first, 135, 136)]
    F['HN_IN'] = rows + ['-j DROP']
    return {'mangle': M, 'nat': N, 'filter': F}


def restore(rendered, existing, wanted_counters, empty=()):
    """iptables-restore --noflush input. existing: {table: set of HN chains present}.
    empty: chains whose rules another program flushed, so their counters are gone."""
    # Validation already refuses such text; a line break here would be a rule of its own.
    need(all(r.isprintable() for chains in rendered.values() for rules in chains.values() for r in rules), 'UNSAFE_RULE')
    out = []
    for table, chains in rendered.items():
        have = existing.get(table, set())
        old = {x for x in have if x.startswith('HNC_')}
        new = [x for x in wanted_counters if x not in old or x in empty] if table == 'mangle' else []
        gone = sorted(old - set(wanted_counters)) + sorted(have - old - set(chains) - {'HN_GUARD'})
        out.append(f'*{table}')
        # Declaring a chain creates or empties it. Live counters are never declared.
        out += [f':{x} - [0:0]' for x in [*chains, *new, *gone]]
        out += [f'-A {x} -j RETURN' for x in new]
        out += [f'-A {chain} {rule}' for chain, rules in chains.items() for rule in rules]
        out += [f'-X {x}' for x in gone]
        out.append('COMMIT')
    return '\n'.join(out) + '\n'


def tc(config, platform=LAB):
    """The same tree; u32 replaces the flower classifier that 4.19 vendor kernels lack."""
    def u32(line):
        line = re.sub(r'flower (dst|src)_ip (\S+:\S*)', r'u32 match ip6 \1 \2/128', line)
        return re.sub(r'flower (dst|src)_ip (\S+)', r'u32 match ip \1 \2/32', line)
    return [u32(x) for x in hn_render.tc(config, platform)]
