#!/bin/bash
# This file is a payload for the R2 runner, inside its disposable net namespace only.
set -euo pipefail
[[ $EUID -eq 0 && -r /proc/cmdline && -c /dev/ttyS1 ]]
grep -Eq '(^| )homenet4b=[a-f0-9]{24}( |$)' /proc/cmdline
[[ $(cat /sys/block/vda/ro) == 1 && $(cat /sys/block/sr0/ro) == 1 ]]
[[ $(readlink /proc/self/ns/net) != "$(readlink /proc/1/ns/net)" ]]
work=$(mktemp -d /run/hn-c19.XXXXXXXX)
trap 'rm -f "$work/base.py" "$work/c19.py" "$work/test_c19.py"; rmdir "$work"' EXIT
cd "$work"
cat > base.py <<'HN_FILE'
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
HN_FILE
cat > c19.py <<'HN_FILE'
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
HN_FILE
cat > test_c19.py <<'HN_FILE'
"""Independent C19 oracle tests (Fable).
Contract: c19.run() -> {'rows': [...16 rows...], 'cleanup': True}
Row order: phase(control,healthy,outage,recovery) x family(4,6) x device(tv,phone)
Row fields: phase, device, family, sport=35101+i, port=45101+i, route, sent, input,
denied, accept/tx/peer/sink = {DSL|T1|CELLULAR -> count}, rx = [[id,path,bytes],...]
(id 0..7, 512 bytes each). Verdicts: PASS | FAIL (leak/duplicate/contradiction)
| INCONCLUSIVE (missing evidence).
"""
import copy
import json
import unittest

import base
import c19

PATHS = ('DSL', 'T1', 'CELLULAR')
PHASES = ('control', 'healthy', 'outage', 'recovery')
FAMS = (4, 6)
DEVS = ('tv', 'phone')
N = 8          # messages per flow
PAYLOAD = 512  # bytes per message


def expected_order():
    return [(ph, fam, dev) for ph in PHASES for fam in FAMS for dev in DEVS]


class TestC19(unittest.TestCase):
    rep = None
    lo_only = False

    @classmethod
    def setUpClass(cls):
        cls.rep = c19.run()
        import socket
        cls.lo_only = socket.if_nameindex() == [(1, 'lo')]

    # -- helpers ---------------------------------------------------------
    def rows(self, phase=None, dev=None, fam=None):
        out = []
        for r in self.rep['rows']:
            if phase is not None and r['phase'] != phase:
                continue
            if dev is not None and r['device'] != dev:
                continue
            if fam is not None and r['family'] != fam:
                continue
            out.append(r)
        return out

    def one(self, phase, dev, fam):
        m = self.rows(phase, dev, fam)
        self.assertEqual(len(m), 1, (phase, dev, fam))
        return m[0]

    def assert_flow_ok(self, r, path):
        """Positive-flow proof: accept/tx/peer/sink on `path` only, rx complete."""
        self.assertEqual(r['route'], path)
        self.assertEqual(r['input'], N)
        self.assertEqual(r['denied'], 0)
        self.assertEqual(r['sent'], N)
        for k in ('accept', 'tx', 'peer', 'sink'):
            self.assertEqual(r[k].get(path, 0), N, (k, path))
            for other in PATHS:
                if other != path:
                    self.assertEqual(r[k].get(other, 0), 0, (k, other))
        rx = r['rx']
        self.assertEqual(len(rx), N)
        self.assertEqual(sorted(e[0] for e in rx), list(range(N)))
        for e in rx:
            self.assertEqual(e[1], path)
            self.assertEqual(e[2], PAYLOAD)

    def assert_zero_flow(self, r):
        """Denied device: nothing accepted, transmitted, peered or sunk."""
        self.assertEqual(r['input'], N)
        self.assertEqual(r['denied'], N)
        for k in ('accept', 'tx', 'peer', 'sink'):
            self.assertEqual(sum(r[k].values()), 0, k)
        self.assertEqual(r['rx'], [])

    def mutate(self, fn):
        r = copy.deepcopy(self.rep)
        fn(r)
        return c19.check(r)

    # -- positive evidence -------------------------------------------------
    def test_cleanup_and_shape(self):
        self.assertTrue(self.rep.get('cleanup'))
        self.assertTrue(self.lo_only)
        self.assertEqual(len(self.rep['rows']), 16)
        self.assertEqual([(r['phase'], r['family'], r['device'])
                          for r in self.rep['rows']], expected_order())
        for i, r in enumerate(self.rep['rows']):
            self.assertEqual(r['sport'], 35101 + i)
            self.assertEqual(r['port'], 45101 + i)
            self.assertIn(r['route'], PATHS)
            for k in ('sent', 'input', 'denied'):
                self.assertIsInstance(r[k], int)
            for k in ('accept', 'tx', 'peer', 'sink'):
                self.assertTrue(set(r[k]).issubset(PATHS), (k, r[k]))

    def test_control_healthy_isolation(self):
        for ph in ('control', 'healthy'):
            self.assert_flow_ok(self.one(ph, 'tv', 4), 'T1')
            self.assert_flow_ok(self.one(ph, 'tv', 6), 'T1')
            self.assert_flow_ok(self.one(ph, 'phone', 4), 'DSL')
            self.assert_flow_ok(self.one(ph, 'phone', 6), 'DSL')

    def test_outage_tv_denied_phone_stable(self):
        for fam in FAMS:
            tv = self.one('outage', 'tv', fam)
            self.assertEqual(tv['route'], 'DSL')  # rerouted before filter
            self.assert_zero_flow(tv)
            self.assert_flow_ok(self.one('outage', 'phone', fam), 'DSL')

    def test_recovery_restores_t1(self):
        for fam in FAMS:
            self.assert_flow_ok(self.one('recovery', 'tv', fam), 'T1')
            self.assert_flow_ok(self.one('recovery', 'phone', fam), 'DSL')

    def test_input_accounting(self):
        for r in self.rep['rows']:
            self.assertEqual(r['input'], r['denied'] + sum(r['accept'].values()))

    def test_report_serializable(self):
        self.assertGreater(len(json.dumps(self.rep, separators=(',', ':'))), 0)

    # -- verdict oracle -----------------------------------------------------
    def test_check_pass(self):
        self.assertEqual(c19.check(self.rep), 'PASS')

    def test_neg_outage_tv_t1_leak(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'outage' and x['device'] == 'tv')['tx']['T1'] = 1
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_outage_tv_sink_leak(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'outage' and x['device'] == 'tv'
                 and x['family'] == 4)['sink']['DSL'] = 3
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_phone_t1_cross_leak(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'healthy' and x['device'] == 'phone')['peer']['T1'] = 8
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_duplicate_rx_id(self):
        def m(r):
            row = next(x for x in r['rows']
                       if x['phase'] == 'control' and x['device'] == 'tv')
            row['rx'].append([0, row['rx'][0][1], PAYLOAD])
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_overcount_tx(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'control' and x['device'] == 'phone')['tx']['DSL'] = 9
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_contradiction_denied(self):
        def m(r):
            next(x for x in r['rows']
                 if x['phase'] == 'outage' and x['device'] == 'tv')['denied'] = 7
        self.assertEqual(self.mutate(m), 'FAIL')

    def test_neg_missing_rows_inconclusive(self):
        r = copy.deepcopy(self.rep)
        r['rows'] = r['rows'][:-1]
        self.assertEqual(c19.check(r), 'INCONCLUSIVE')
        self.assertEqual(c19.check({'rows': []}), 'INCONCLUSIVE')


    def test_missing_zero_counter(self):
        self.assertEqual(self.mutate(lambda r: r['rows'][0]['peer'].pop('CELLULAR')), 'INCONCLUSIVE')

    def test_port_reuse(self):
        self.assertEqual(self.mutate(lambda r: r['rows'][1].update(port=45101)), 'FAIL')

    def test_cleanup_required(self):
        self.assertEqual(self.mutate(lambda r: r.update(cleanup=False)), 'FAIL')

if __name__ == '__main__':
    unittest.main(verbosity=2)
HN_FILE
python3 -I -B -u - <<'PY'
import os, sys, unittest
sys.path.insert(0, os.getcwd())
import test_c19
suite = unittest.defaultTestLoader.loadTestsFromModule(test_c19)
assert suite.countTestCases() == 17, suite.countTestCases()
result = unittest.TextTestRunner(verbosity=2).run(suite)
assert result.wasSuccessful() and not result.skipped
print("C19_QA_OK", result.testsRun)
PY
