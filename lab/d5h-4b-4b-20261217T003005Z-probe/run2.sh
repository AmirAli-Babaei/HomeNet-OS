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

expected=json.loads('''[["strict_healthy",4,"DSL"],["strict_healthy",6,"DSL"],["strict_outage",4,null],["strict_outage",6,null],["strict_recovery",4,"DSL"],["strict_recovery",6,"DSL"],["preferred_healthy",4,"DSL"],["preferred_healthy",6,"DSL"],["preferred_outage",4,"FIBER"],["preferred_outage",6,"FIBER"],["preferred_recovery",4,"DSL"],["preferred_recovery",6,"DSL"]]''')
# Embedded only after the disposable guest guards and the fixed policy plan.
assert so.if_nameindex()==[(1,'lo')]
assert not cmd('ip','-4','route','show','default') and not cmd('ip','-6','route','show','default')
interfaces={'DSL':'wan1','FIBER':'wan2','CELLULAR':'wan3'}
active={4:True,6:True}
try:
    setup()
    add_meters(router,'egress','wan')
    add_meters(sink,'ingress','recv')
    for seq,(phase,f,wan) in enumerate(expected,1):
        ready=not phase.endswith('_outage')
        if ready!=active[f]:
            route(f,'add' if ready else 'del',1,100)
            active[f]=ready
        match='iifname "lan0" udp dport 45100-45200'
        block=match if wan is None else match + ' oifname != "' + interfaces[wan] + '"'
        rules=['flush chain inet hnlab hn_route',
               'add rule inet hnlab hn_route '+match+' counter',
               'add rule inet hnlab hn_route '+block+' counter drop']
        for path_name in interfaces:
            suffix=' accept' if path_name==wan else ''
            rules.append('add rule inet hnlab hn_route '+match+' oifname "'+interfaces[path_name]+'" counter'+suffix)
        body='\n'.join(rules)+'\n'
        with inside(router):
            cmd('nft','-c','-f','-',body=body)
            cmd('nft','-f','-',body=body)
        measure(f,phase,True,seq)
finally:
    teardown()
assert not made and so.if_nameindex()==[(1,'lo')]
emit({'kind':'done','nonce':token,'namespaces_removed':3})

HN_PY
