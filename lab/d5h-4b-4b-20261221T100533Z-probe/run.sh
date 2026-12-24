#!/bin/bash
# This file is a payload for the R2 runner, inside its disposable net namespace only.
set -euo pipefail
[[ $EUID -eq 0 && -r /proc/cmdline && -c /dev/ttyS1 ]]
grep -Eq '(^| )homenet4b=[a-f0-9]{24}( |$)' /proc/cmdline
[[ $(cat /sys/block/vda/ro) == 1 && $(cat /sys/block/sr0/ro) == 1 ]]
[[ $(readlink /proc/self/ns/net) != "$(readlink /proc/1/ns/net)" ]]

python3 -I -B -u - <<'HN_PY'
import os, sys, json, socket as so, struct, time, subprocess, contextlib, secrets, re
from pathlib import Path
assert sys.flags.optimize == 0
assert hasattr(os,'setns')
token=re.search(r'\bhomenet4b=([a-f0-9]{24})\b',Path('/proc/cmdline').read_text())[1]
prefix='ha'+token[:10]
phone,router,sink=(prefix+c for c in 'prs')
paths=['DSL','FIBER','CELLULAR']
made=[]
def emit(o):
    print('B2A '+json.dumps(o,separators=(',',':'),sort_keys=True),flush=True)
def cmd(*args,body=None):
    p=subprocess.run(args,text=True,input=body,capture_output=True,timeout=18)
    if p.returncode:
        raise RuntimeError([args,p.returncode,p.stderr[:600]])
    return p.stdout
def ip(ns,*args):
    return cmd('ip','-n',ns,*args)
@contextlib.contextmanager
def inside(ns):
    original=os.open('/proc/self/ns/net',os.O_RDONLY)
    fd=os.open('/run/netns/'+ns,os.O_RDONLY)
    try:
        os.setns(fd,os.CLONE_NEWNET)
        yield
    finally:
        os.setns(original,os.CLONE_NEWNET)
        os.close(fd)
        os.close(original)
def link(n,left,right,a,b):
    # Both ends are inside the private guest network. The parent stays disconnected.
    ip(left,'link','add',a,'type','veth','peer','name',b)
    ip(left,'link','set',b,'netns',right)
    for ns,dev,end in [(left,a,1),(right,b,2)]:
        ip(ns,'link','set',dev,'address',mac(n,end))
        ip(ns,'link','set',dev,'up')
        ip(ns,'-4','addr','add',addr(4,n,end)+'/30','dev',dev)
        ip(ns,'-6','addr','add',addr(6,n,end)+'/64','dev',dev,'nodad')
        for f in (4,6):
            ip(ns,'-'+str(f),'neigh','replace',addr(f,n,3-end),'lladdr',mac(n,3-end),'nud','permanent','dev',dev)
def mac(n,e):
    return '02:00:00:04:%02x:%02x'%(n,e)
def addr(f,n,e):
    return '192.0.2.'+str(n*4+e) if f==4 else '2001:db8:%x::%d'%(100+n,e)
def target(f):
    return '198.51.100.70' if f==4 else '2001:db8:ffff::70'
def prefix_for(f):
    return target(f)+('/32' if f==4 else '/128')
def route(f,op,n,metric):
    ip(router,'-'+str(f),'route',op,prefix_for(f),'via',addr(f,n,2),'dev','wan'+str(n),'metric',str(metric))
def sysflag(key,value):
    Path('/proc/sys/net/'+key).write_text(str(value)+'\n')
def setup():
    for ns in [phone,router,sink]:
        cmd('ip','netns','add',ns)
        made.append(ns)
        ip(ns,'link','set','lo','up')
        with inside(ns):
            sysflag('ipv6/conf/all/disable_ipv6',0)
            sysflag('ipv6/conf/default/disable_ipv6',0)
            if ns==router:
                sysflag('ipv4/ip_forward',1)
                sysflag('ipv6/conf/all/forwarding',1)
            if ns==sink:
                sysflag('ipv4/conf/all/rp_filter',0)
                sysflag('ipv4/conf/default/rp_filter',0)
    link(0,phone,router,'phone0','lan0')
    for n in (1,2,3):
        link(n,router,sink,'wan'+str(n),'recv'+str(n))
        with inside(sink):
            sysflag('ipv4/conf/recv%d/rp_filter'%n,0)
    for f in (4,6):
        opt='-'+str(f)
        ip(sink,opt,'addr','add',prefix_for(f),'dev','lo',*(['nodad'] if f==6 else []))
        ip(phone,opt,'route','add',prefix_for(f),'via',addr(f,0,2),'dev','phone0')
        for n in (1,2,3):
            route(f,'add',n,100*n)
    with inside(router):
        cmd('nft','add','table','inet','hnlab')
        cmd('nft','add chain inet hnlab hn_route { type filter hook forward priority 0; policy drop; }')
# Separate passive counters. No drop/accept rules here and no policy reload.
def add_meters(ns,hook,dev):
    with inside(ns):
        lines=['add table netdev hnmeter']
        for n in (1,2,3):
            lines.append('add chain netdev hnmeter hn_m%d { type filter hook %s device "%s%d" priority 0; policy accept; }'%(n,hook,dev,n))
            lines.append('add rule netdev hnmeter hn_m%d meta l4proto udp udp dport 45100-45200 counter'%n)
        rules='\n'.join(lines)+'\n'
        cmd('nft','-c','-f','-',body=rules)
        cmd('nft','-f','-',body=rules)
def meter_counts(ns,hook,dev,key):
    with inside(ns):
        entries=json.loads(cmd('nft','-j','list','table','netdev','hnmeter'))['nftables']
    out={}
    for n,path in enumerate(paths,1):
        name='hn_m%d'%n
        chain,=[e['chain'] for e in entries if 'chain' in e and e['chain']['name']==name]
        assert chain['hook']==hook and chain['policy']=='accept'
        if 'dev' in chain:
            assert chain['dev'] in (dev+str(n),[dev+str(n)])
        rule,=[e['rule'] for e in entries if 'rule' in e and e['rule']['chain']==name]
        c,=[x['counter'] for x in rule['expr'] if 'counter' in x]
        out[key+path]=[c['packets'],c['bytes']]
    return out
def install_policy(strict):
    # Rule order also defines the anonymous counter names in counters().
    expressions=['iifname "lan0" udp dport 45100-45200 counter']
    if strict:
        expressions.append('iifname "lan0" udp dport 45100-45200 oifname != "wan1" counter drop')
    expressions += ['iifname "lan0" udp dport 45100-45200 oifname "wan%d" counter accept'%n for n in (1,2,3)]
    rules='flush chain inet hnlab hn_route\n'+''.join('add rule inet hnlab hn_route '+x+'\n' for x in expressions)
    with inside(router):
        cmd('nft','-c','-f','-',body=rules)
        cmd('nft','-f','-',body=rules)
def counters(strict):
    with inside(router):
        out=json.loads(cmd('nft','-j','list','chain','inet','hnlab','hn_route'))['nftables']
    cs=[v['counter'] for el in out if 'rule' in el for v in el['rule']['expr'] if 'counter' in v]
    keys=['input']+(['denied'] if strict else [])+paths
    assert len(cs)==len(keys)
    # Original WAN keys count ACCEPT in forward. tx_ and peer_ observe separate hooks.
    out={k:[v['packets'],v['bytes']] for k,v in zip(keys,cs)}
    out.update(meter_counts(router,'egress','wan','tx_'))
    out.update(meter_counts(sink,'ingress','recv','peer_'))
    return out
def measure(f,case,strict,seq):
    af=so.AF_INET if f==4 else so.AF_INET6
    level=so.IPPROTO_IP if f==4 else so.IPPROTO_IPV6
    info=so.IP_PKTINFO if f==4 else so.IPV6_PKTINFO
    enable=info if f==4 else so.IPV6_RECVPKTINFO
    sport,dport=35100+seq,45100+seq
    with inside(sink):
        ifmap={so.if_nametoindex('recv'+str(n)):paths[n-1] for n in (1,2,3)}
        rx=so.socket(af,so.SOCK_DGRAM)
        rx.setsockopt(level,enable,1)
        rx.bind((target(f),dport))
    with inside(phone):
        tx=so.socket(af,so.SOCK_DGRAM)
        tx.bind((addr(f,0,1),sport))
    with rx,tx:
        route_state=ip(router,'-'+str(f),'-j','route','show',prefix_for(f))
        observed_routes=sorted((r['metric'],r['dev']) for r in json.loads(route_state))
        before=counters(strict)
        tag=secrets.token_bytes(12)
        payload=[tag+struct.pack('!I',i)+bytes(496) for i in range(8)]
        start=time.monotonic_ns()
        sent=[tx.sendto(b,(target(f),dport)) for b in payload]
        deadline=time.monotonic()+1.0
        data=[]
        while time.monotonic()<deadline:
            rx.settimeout(max(.001,deadline-time.monotonic()))
            try:
                b,aux,flags,src=rx.recvmsg(1024,256)
            except TimeoutError:
                break
            assert not flags and src[0]==addr(f,0,1) and src[1]==sport and b in payload
            idx,=[struct.unpack_from('=I',v,0 if f==4 else 16)[0] for l,t,v in aux if (l,t)==(level,info)]
            data.append([payload.index(b),ifmap[idx],len(b)])
        end=time.monotonic_ns()
        after=counters(strict)
    emit(dict(kind='flow',ip='v'+str(f),case=case,strict=strict,device='phone',direction='up',
              sport=sport,dport=dport,start_ns=start,elapsed_ns=end-start,tx=sent,rx=data,
              routes=observed_routes,before=before,after=after))

def teardown():
    for ns in reversed(made):
        cmd('ip','netns','del',ns)
        assert not Path('/run/netns/'+ns).exists()
    made.clear()
    assert so.if_nameindex()==[(1,'lo')]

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

report=run()
check(report)
print('C24_CHECK_OK',flush=True)
HN_PY
