DIRECTION_DOWN=3749116
DIRECTION_UP=1250048
"""LAB_ONLY C24. One IPv4 L3 budget, both directions, cellular only."""
if not __debug__:
    raise RuntimeError('LAB_ONLY requires enabled Python assertions')

import sys
b = sys.modules[__name__]
import json
import socket
import struct
import time
from contextlib import ExitStack

PHASES = ('first', 'rest')
DIRS = ('down', 'up')
FLOWS = [(p,d) for p in PHASES for d in DIRS]
PORT = {k: 45310+i for i,k in enumerate(FLOWS)}
LIMIT = 5_000_000
PAYLOAD = 1000
L3 = PAYLOAD + 28
SECOND = 10**9
# sender namespace, receiver namespace, src/dst, router iif/oif, receiver ingress
END = {
    'up': (b.phone,b.sink,b.addr(4,0,1),b.target(4),'lan0','wan3','recv3'),
    'down': (b.sink,b.phone,b.target(4),b.addr(4,0,1),'wan3','lan0','phone0'),
}


def install(ns, lines):
    with b.inside(ns):
        text = '\n'.join(lines)+'\n'
        b.cmd('nft','-c','-f','-',body=text)
        b.cmd('nft','-f','-',body=text)


def prepare():
    b.setup()
    for n in (1,2):
        b.route(4,'del',n,100*n)
    b.ip(b.sink,'-4','route','add',b.addr(4,0,1)+'/32',
         'via',b.addr(4,3,1),'dev','recv3')
    # Both directions jump to the SAME anonymous quota expression.
    lines = ['add chain inet hnlab shared','add chain inet hnlab blocked']
    for k in FLOWS:
        _,_,src,dst,iif,oif,_ = END[k[1]]
        lines.append(f'add rule inet hnlab hn_route iifname "{iif}" oifname "{oif}" '
                     f'ip saddr {src} ip daddr {dst} udp dport {PORT[k]} counter jump shared')
    # Separate directional allowances consume no more than the joint budget.
    for direction, budget in [('down', DIRECTION_DOWN), ('up', DIRECTION_UP)]:
        ports = ', '.join(str(PORT[phase,direction]) for phase in PHASES)
        lines.append(f'add rule inet hnlab shared udp dport {{ {ports} }} quota over {budget} bytes jump blocked')
    for k in FLOWS:
        lines.append(f'add rule inet hnlab blocked udp dport {PORT[k]} counter drop')
        lines.append(f'add rule inet hnlab shared udp dport {PORT[k]} counter accept')
    install(b.router,lines)
    for ns in (b.router,b.phone,b.sink):
        lines = ['add table netdev observe']
        for d in DIRS:
            _,receiver,_,_,_,oif,ingress = END[d]
            if ns == b.router:
                hook,dev = 'egress',oif
            elif ns == receiver:
                hook,dev = 'ingress',ingress
            else:
                continue
            lines.append(f'add chain netdev observe {d} '
                         f'{{ type filter hook {hook} device "{dev}" priority 0; policy accept; }}')
            for p in PHASES:
                lines.append(f'add rule netdev observe {d} udp dport {PORT[p,d]} counter')
        install(ns,lines)


def counts(ns,family,table,chain,n):
    with b.inside(ns):
        rows = json.loads(b.cmd('nft','-j','list','chain',family,table,chain))['nftables']
    cs = [x['counter'] for r in rows if 'rule' in r
          for x in r['rule']['expr'] if 'counter' in x]
    assert len(cs) == n
    return cs


def collect(report):
    for chain,name in [('hn_route','input'),('shared','accept'),('blocked','denied')]:
        for (p,d),c in zip(FLOWS,counts(b.router,'inet','hnlab',chain,len(FLOWS))):
            f = report[p][d]
            f[name] = c['packets']
            f[name+'_bytes'] = c['bytes']
            if name == 'accept':
                f['charged_bytes'] = c['bytes']
    for d in DIRS:
        for ns,name in [(b.router,'tx'),(END[d][1],'peer')]:
            for p,c in zip(PHASES,counts(ns,'netdev','observe',d,2)):
                report[p][d][name] = c['packets']
    report['charged_bytes'] = sum(report[p][d]['charged_bytes'] for p,d in FLOWS)
    report['undershoot'] = LIMIT-report['charged_bytes']


def sockets(stack):
    pairs = {}
    for k in FLOWS:
        sender,receiver,src,dst,*_ = END[k[1]]
        with b.inside(receiver):
            rx = stack.enter_context(socket.socket(socket.AF_INET,socket.SOCK_DGRAM))
            rx.bind((dst,PORT[k]))
            rx.setblocking(False)
        with b.inside(sender):
            tx = stack.enter_context(socket.socket(socket.AF_INET,socket.SOCK_DGRAM))
            tx.bind((src,PORT[k]+100))
            tx.connect((dst,PORT[k]))
        pairs[k] = tx,rx
    return pairs


def drain(pairs,seen,report):
    for k,(_,rx) in pairs.items():
        p,d = k
        f = report[p][d]
        while True:
            try:
                data,src = rx.recvfrom(2048)
            except BlockingIOError:
                break
            assert src == (END[d][2],PORT[k]+100)
            port,seq = struct.unpack('!HI',data[:6])
            assert port == PORT[k] and seq < f['sent']
            assert len(data) == PAYLOAD and data[6:] == bytes(PAYLOAD-6)
            if seq in seen[k]:
                f['duplicate_marks'] += 1
            seen[k].add(seq)
            f['sink'] += 1
            f['delivered_bytes'] += len(data)


def run():
    assert socket.if_nameindex() == [(1, 'lo')] and not b.made
    report = {'basis': 'IPv4 L3 accepted', 'limit': LIMIT}
    for p in PHASES:
        report[p] = {d: dict(sent=0, sink=0, duplicate_marks=0,
                             delivered_bytes=0, port=PORT[p,d]) for d in DIRS}
    seen = {k: set() for k in FLOWS}
    try:
        prepare()
        with ExitStack() as stack:
            pairs = sockets(stack)
            # 5:1 interleaved offers per 800 us slot: 50/10 Mbit/s payload.
            # Keep absolute deadlines; record actual send boundaries, not just targets.
            start = time.monotonic_ns()
            worst = 0
            for slot in range(60*1250):
                due = start + slot*800_000
                wait = due-time.monotonic_ns()
                if wait > 0:
                    time.sleep(wait/SECOND)
                p = 'first' if slot < 1250 else 'rest'
                if slot == 1250:
                    report['rest_start_ns'] = time.monotonic_ns()-start
                for d in ('down','up','down','down','down','down'):
                    k = (p,d)
                    f = report[p][d]
                    packet = struct.pack('!HI',PORT[k],f['sent']).ljust(PAYLOAD,b'\0')
                    n = pairs[k][0].send(packet)
                    assert n == PAYLOAD
                    f['sent'] += 1
                now = time.monotonic_ns()
                worst = max(worst, now-due)
                if slot == 1249:
                    report['first_end_ns'] = now-start
                drain(pairs,seen,report)
            report['send_end_ns'] = now-start
            report['max_slot_completion_ns'] = worst
            for _ in range(10):
                time.sleep(0.02)
                drain(pairs,seen,report)
            collect(report)
            drain(pairs,seen,report)
    finally:
        b.teardown()
    report['cleanup'] = not b.made and socket.if_nameindex() == [(1, 'lo')]
    print('C24 ' + json.dumps(report, sort_keys=True), flush=True)
    return report


def check(report):
    assert type(report) is dict and report.get('cleanup') is True
    assert report['basis'] == 'IPv4 L3 accepted' and report['limit'] == LIMIT
    for key in ('first_end_ns','rest_start_ns','send_end_ns','max_slot_completion_ns',
                'charged_bytes','undershoot'):
        assert type(report.get(key)) is int and report[key] >= 0, key
    # Slots define cohorts. Permit at most 1% of a second of scheduler lag;
    # a slow guest cannot provide valid timed evidence.
    assert report['max_slot_completion_ns'] <= 10_000_000
    assert SECOND-800_000 <= report['first_end_ns'] <= report['rest_start_ns']
    assert SECOND <= report['rest_start_ns'] <= SECOND+10_000_000
    assert 60*SECOND-800_000 <= report['send_end_ns'] <= 60*SECOND+10_000_000
    charged = 0
    for p,d in FLOWS:
        f = report[p][d]
        for key in ('sent','input','accept','denied','tx','peer','sink','duplicate_marks',
                    'delivered_bytes','charged_bytes','input_bytes','accept_bytes','denied_bytes'):
            assert type(f.get(key)) is int and f[key] >= 0, (p,d,key)
        assert f['port'] == PORT[p,d]
        expected = (6250 if d == 'down' else 1250)*(1 if p == 'first' else 59)
        assert f['sent'] == expected == f['input'] == f['accept']+f['denied']
        for key in ('input','accept','denied'):
            assert f[key+'_bytes'] == f[key]*L3
        assert f['charged_bytes'] == f['accept_bytes']
        assert f['accept'] == f['tx'] == f['peer'] == f['sink']
        assert f['delivered_bytes'] == f['sink']*PAYLOAD and f['duplicate_marks'] == 0
        if p == 'first':
            assert f['accept'] > 0 and f['denied'] > 0
        else:
            assert f['accept'] == 0
        charged += f['charged_bytes']
    assert charged == report['charged_bytes']
    assert 0 <= LIMIT-charged == report['undershoot'] < L3
    return True
