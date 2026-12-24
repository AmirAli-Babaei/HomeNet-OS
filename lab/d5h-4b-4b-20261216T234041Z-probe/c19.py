"""C19, disposable B2A guest only. T1 is a labelled veth, not a VPN."""
import contextlib
import json
import secrets
import select
import socket as so
import struct
import time

import base as b

TV = b.prefix + 't'
PATHS = ('DSL', 'T1', 'CELLULAR')
PHASES = ('control', 'healthy', 'outage', 'recovery')
LAN = {'tv': 4, 'phone': 0}


def flows():
    i = 0
    for phase in PHASES:
        for family in (4, 6):
            for device in ('tv', 'phone'):
                yield dict(phase=phase, family=family, device=device,
                           sport=35101+i, port=45101+i)
                i += 1


def t1(op):
    for f in (4, 6):
        b.ip(b.router, '-'+str(f), 'route', op, b.prefix_for(f),
             'via', b.addr(f, 2, 2), 'dev', 'wan2', 'table', '119')


def topology():
    b.setup()
    b.cmd('ip', 'netns', 'add', TV)
    b.made.append(TV)
    b.ip(TV, 'link', 'set', 'lo', 'up')
    with b.inside(TV):
        for which in ('all', 'default'):
            b.sysflag('ipv6/conf/'+which+'/disable_ipv6', 0)
    b.link(4, TV, b.router, 'tv0', 'lan4')
    for f in (4, 6):
        opt = '-'+str(f)
        b.ip(TV, opt, 'route', 'add', b.prefix_for(f), 'via',
             b.addr(f, 4, 2), 'dev', 'tv0')
        # No main-table route to T1. An empty 119 falls through to DSL.
        b.route(f, 'del', 2, 200)
        b.ip(b.router, opt, 'rule', 'add', 'priority', '119',
             'iif', 'lan4', 'lookup', '119')
    t1('add')


def selected(row):
    f, n = row['family'], LAN[row['device']]
    route, = json.loads(b.ip(b.router, '-'+str(f), '-j', 'route', 'get',
                             b.target(f), 'from', b.addr(f, n, 1),
                             'iif', 'lan'+str(n)))
    return dict(zip(('wan1', 'wan2', 'wan3'), PATHS))[route['dev']]


def install(ns, lines):
    body = '\n'.join(lines)+'\n'
    with b.inside(ns):
        b.cmd('nft', '-c', '-f', '-', body=body)
        b.cmd('nft', '-f', '-', body=body)


def policy():
    # Counters tagged by unique destination port; policy fixed across phases.
    lines = []
    for row in flows():
        n = LAN[row['device']]
        f, port = row['family'], row['port']
        proto = 'ip' if f == 4 else 'ip6'
        allowed = 'wan2' if n == 4 else 'wan1'
        match = (f'add rule inet hnlab hn_route iifname "lan{n}" '
                 f'{proto} saddr {b.addr(f,n,1)} udp dport {port} ')
        lines.append(match + f'counter comment "{port}_input"')
        lines.append(match + f'oifname != "{allowed}" counter drop comment "{port}_denied"')
        for k, path in enumerate(PATHS, 1):
            lines.append(match + f'oifname "wan{k}" counter accept comment "{port}_{path}"')
    install(b.router, lines)
    for ns, hook, dev in ((b.router, 'egress', 'wan'), (b.sink, 'ingress', 'recv')):
        lines = ['add table netdev c19']
        for k, path in enumerate(PATHS, 1):
            lines.append(f'add chain netdev c19 m{k} {{ type filter hook {hook} '
                         f'device "{dev}{k}" priority 0; policy accept; }}')
            for row in flows():
                port = row['port']
                lines.append(f'add rule netdev c19 m{k} meta l4proto udp udp dport '
                             f'{port} counter comment "{port}_{path}"')
        install(ns, lines)


def snapshot(ns, family, table):
    with b.inside(ns):
        entries = json.loads(b.cmd('nft', '-j', 'list', 'table', family, table))['nftables']
    result = {}
    handles = {}
    for entry in entries:
        if 'rule' not in entry:
            continue
        rule = entry['rule']
        key = rule['comment']
        assert key not in result
        counter, = [x['counter'] for x in rule['expr'] if 'counter' in x]
        result[key] = counter['packets']
        handles[key] = rule['handle']
    return result, handles


def meters():
    return dict(accept=snapshot(b.router, 'inet', 'hnlab'),
                tx=snapshot(b.router, 'netdev', 'c19'),
                peer=snapshot(b.sink, 'netdev', 'c19'))


def record(rows, before, after):
    for stage, (counts, handles) in after.items():
        prev, old_handles = before[stage]
        assert handles == old_handles
        for row in rows:
            prefix = str(row['port'])+'_'
            values = {key[len(prefix):]: value-prev[key] for key, value in counts.items()
                      if key.startswith(prefix)}
            # Each port is used in one interval only.
            assert all(prev[prefix+key] == 0 for key in values)
            if stage == 'accept':
                for key in ('input', 'denied'):
                    row[key] = values.pop(key)
            assert set(values) == set(PATHS)
            row[stage] = values


def endpoints(stack, row):
    f, dev = row['family'], row['device']
    af = so.AF_INET if f == 4 else so.AF_INET6
    level = so.IPPROTO_IP if f == 4 else so.IPPROTO_IPV6
    info = so.IP_PKTINFO if f == 4 else so.IPV6_PKTINFO
    enable = info if f == 4 else so.IPV6_RECVPKTINFO
    with b.inside(b.sink):
        names = {so.if_nametoindex('recv'+str(n)): path
                 for n, path in enumerate(PATHS, 1)}
        rx = stack.enter_context(so.socket(af, so.SOCK_DGRAM))
        rx.setsockopt(level, enable, 1)
        rx.bind((b.target(f), row['port']))
        rx.setblocking(False)
    source = (b.addr(f, LAN[dev], 1), row['sport'])
    with b.inside(TV if dev == 'tv' else b.phone):
        tx = stack.enter_context(so.socket(af, so.SOCK_DGRAM))
        tx.bind(source)
    tag = secrets.token_bytes(12)
    packets = [tag + struct.pack('!I', i) + bytes(496) for i in range(8)]
    row.update(route=selected(row), sent=0, rx=[], sink=dict.fromkeys(PATHS, 0))

    def send(i):
        length = tx.sendto(packets[i], (b.target(f), row['port']))
        assert length == 512
        row['sent'] += 1

    def receive():
        data, aux, flags, src = rx.recvmsg(1024, 256)
        assert not flags and src[:2] == source and data in packets
        idx, = [struct.unpack_from('=I', v, 0 if f == 4 else 16)[0]
                for l, t, v in aux if (l, t) == (level, info)]
        path = names[idx]
        row['rx'].append([packets.index(data), path, len(data)])
        row['sink'][path] += 1

    return rx, send, receive


def measure(rows):
    with contextlib.ExitStack() as stack:
        streams = [endpoints(stack, row) for row in rows]
        readers = {rx: receive for rx, _, receive in streams}
        before = meters()
        start = time.monotonic_ns()
        for i in range(8):
            for _, send, _ in streams:
                send(i)
        # Keep reading after the eighth datagram to expose duplicates.
        deadline = time.monotonic() + 0.4
        while (remaining := deadline - time.monotonic()) > 0:
            ready, _, _ = select.select(list(readers), [], [], remaining)
            if not ready:
                break
            for rx in ready:
                readers[rx]()
        record(rows, before, meters())
        end = time.monotonic_ns()
        for row in rows:
            row.update(start_ns=start, end_ns=end)


def verdict(row, expected):
    if not isinstance(row, dict):
        return 'INCONCLUSIVE'
    missing = False
    blocked = expected['device'] == 'tv' and expected['phase'] == 'outage'
    path = 'T1' if expected['device'] == 'tv' and not blocked else 'DSL'
    fields = dict(expected, route=path, sent=8, input=8, denied=8 if blocked else 0)
    for key, value in fields.items():
        if key not in row:
            missing = True
        elif type(row[key]) is not type(value) or row[key] != value:
            return 'FAIL'
    for stage in ('accept', 'tx', 'peer', 'sink'):
        counts = row.get(stage)
        if not isinstance(counts, dict):
            missing = True
            continue
        if set(counts) - set(PATHS):
            return 'FAIL'
        for name in PATHS:
            want = 8 if name == path and not blocked else 0
            if name not in counts:
                missing = True
            elif type(counts[name]) is not int or counts[name] != want:
                return 'FAIL'
    receipts = row.get('rx')
    if not isinstance(receipts, list):
        missing = True
    else:
        ids = []
        for receipt in receipts:
            if not isinstance(receipt, list) or len(receipt) != 3:
                return 'FAIL'
            seq, ingress, size = receipt
            if type(seq) is not int or ingress != path or type(size) is not int or size != 512:
                return 'FAIL'
            ids.append(seq)
        if sorted(ids) != ([] if blocked else list(range(8))):
            return 'FAIL'
    return 'INCONCLUSIVE' if missing else 'PASS'


def check(report):
    if not isinstance(report, dict) or not isinstance(report.get('rows'), list):
        return 'INCONCLUSIVE'
    rows = report['rows']
    expected = list(flows())
    if len(rows) > len(expected) or report.get('cleanup') is False:
        return 'FAIL'
    incomplete = len(rows) < len(expected) or report.get('cleanup') is not True
    by_port = {r['port']: r for r in expected}
    seen = set()
    for i, row in enumerate(rows):
        if not isinstance(row, dict) or 'port' not in row:
            incomplete = True
            continue
        port = row['port']
        if type(port) is not int or port not in by_port or port in seen:
            return 'FAIL'
        if len(rows) == len(expected) and port != expected[i]['port']:
            return 'FAIL'
        seen.add(port)
        result = verdict(row, by_port[port])
        if result == 'FAIL':
            return result
        incomplete |= result == 'INCONCLUSIVE'
    return 'INCONCLUSIVE' if incomplete else 'PASS'


def run():
    if not __debug__:
        raise RuntimeError('LAB_ONLY requires enabled Python assertions')
    report = dict(rows=[], cleanup=False)
    assert not b.made and so.if_nameindex() == [(1, 'lo')]
    try:
        topology()
        policy()
        for phase in PHASES:
            if phase == 'outage':
                t1('del')
            if phase == 'recovery':
                t1('add')
            expected = [r for r in flows() if r['phase'] == phase]
            rows = [r.copy() for r in expected]
            measure(rows)
            report['rows'].extend(rows)
            if any(verdict(r, e) != 'PASS' for r, e in zip(rows, expected)):
                break
    finally:
        b.teardown()
        report['cleanup'] = not b.made and so.if_nameindex() == [(1, 'lo')]
    report['status'] = check(report)
    print('C19 ' + json.dumps(report, separators=(',', ':')), flush=True)
    return report
