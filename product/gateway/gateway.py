"""HomeNet gateway dataplane. Requires the dedicated offline Debian guest."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import socket
import uuid
import struct
import datetime

G='hn_gateway'
UP=['hn_wan_d5h','hn_wan_fiber','hn_wan_dsl']
CLIENT='hn_lan_client'
NAMES=[G,*UP,CLIENT]
WAN=['d5h','fiber','dsl']
PREFIX=['10.101.1','10.102.1','10.103.1']
LAN='10.200.0'
TARGET='198.18.6.10'
TARGET6='fd42:6:ffff::10'
STATE=Path('/var/lib/homenet-gateway')
OWNED=Path('/run/homenet-gateway-owned')
PLAN=Path('/opt/homenet-gateway/policy.json')


def cmd(*args, ns=None, input=None, check=True, timeout=15):
    argv=(['ip','netns','exec',ns] if ns else [])+list(args)
    p=subprocess.run(argv,input=input,text=True,capture_output=True,timeout=timeout)
    if check and p.returncode:
        raise RuntimeError(f'{argv}: {p.stderr.strip()}')
    return p.stdout if check else p


def guard():
    assert __debug__
    assert os.geteuid()==0 and Path('/etc/homenet-gateway-lab').is_file()
    assert 'QEMU' in Path('/sys/class/dmi/id/sys_vendor').read_text() or 'QEMU' in Path('/sys/class/dmi/id/product_name').read_text()
    assert [r['ifname'] for r in json.loads(cmd('ip','-j','link'))]==['lo']
    assert not cmd('ip','-4','route','show','default').strip()
    assert not cmd('ip','-6','route','show','default').strip()
    assert not cmd('ip','netns','list').strip()
    assert not OWNED.exists()


def nft(text):
    cmd('nft','-c','-f','-',ns=G,input=text)
    cmd('nft','-f','-',ns=G,input=text)


def addr(ns, dev, address):
    cmd('ip','address','add',address,'dev',dev,*(['nodad'] if ':' in address else []),ns=ns)


def pair(left,leftdev,right,rightdev):
    cmd('ip','link','add',leftdev,'type','veth','peer','name',rightdev)
    try:
        cmd('ip','link','set',leftdev,'netns',left)
        cmd('ip','link','set',rightdev,'netns',right)
    except Exception:
        for dev in (leftdev,rightdev):cmd('ip','link','del',dev,check=False)
        raise
    for ns,d in [(left,leftdev),(right,rightdev)]:cmd('ip','link','set',d,'up',ns=ns)


def setup(created):
    for n in NAMES:
        cmd('ip','netns','add',n);created.append(n);OWNED.write_text('\n'.join(created)+'\n');cmd('ip','link','set','lo','up',ns=n)
    pair(G,'hnlan',CLIENT,'hncli')
    addr(G,'hnlan',LAN+'.1/24');addr(CLIENT,'hncli',LAN+'.10/24');addr(CLIENT,'hncli',LAN+'.11/24')
    addr(G,'hnlan','fd42:6:200::1/64');addr(CLIENT,'hncli','fd42:6:200::10/64')
    for fam,via in [('-4',LAN+'.1'),('-6','fd42:6:200::1')]:cmd('ip',fam,'route','add','default','via',via,ns=CLIENT)
    cmd('sysctl','-qw','net.ipv4.ip_forward=1','net.ipv6.conf.all.forwarding=1','net.ipv6.conf.default.forwarding=1','net.ipv4.conf.all.rp_filter=0','net.ipv4.conf.default.rp_filter=0','net.ipv4.conf.all.src_valid_mark=1','net.ipv4.conf.hnlan.rp_filter=0',ns=G)
    for i,ns in enumerate(UP,1):
        w='hnw'+str(i);r='hnu'+str(i);p=PREFIX[i-1];v=f'fd42:6:{i}'
        pair(G,w,ns,r);addr(G,w,p+'.1/24');addr(ns,r,p+'.2/24');addr(G,w,v+'::1/64');addr(ns,r,v+'::2/64')
        cmd('sysctl','-qw',f'net.ipv4.conf.{w}.rp_filter=0',f'net.ipv6.conf.{w}.keep_addr_on_down=1',ns=G)
        addr(ns,'lo',TARGET+'/32');addr(ns,'lo',TARGET6+'/128')
        cmd('ip','-6','route','add','fd42:6:200::/64','via',v+'::1',ns=ns)
        for fam,lan,via in [('-4',LAN+'.0/24',p+'.2'),('-6','fd42:6:200::/64',v+'::2')]:
            table=str(100+i);cmd('ip',fam,'rule','add','pref',str(100+i),'fwmark',str(i),'lookup',table,ns=G)
            cmd('ip',fam,'route','add',lan,'dev','hnlan','table',table,ns=G)
            cmd('ip',fam,'route','add','default','via',via,'dev',w,'metric','100','table',table,ns=G)
            cmd('ip',fam,'route','add','blackhole','default','metric','999','table',table,ns=G)
    rules=['table inet hn_gateway {','chain hn_mark { type filter hook prerouting priority mangle; policy accept; }',
           'chain input { type filter hook input priority filter; policy drop; iifname "lo" accept; ct state established,related accept; iifname "hnlan" udp dport 53 accept; iifname "hnlan" tcp dport 53 accept; ip6 nexthdr icmpv6 accept; }',
           'chain forward { type filter hook forward priority filter; policy drop; ct state invalid drop;']
    for i in range(1,4):
        for dev in (10,11):
            rules += [f'iifname "hnlan" oifname "hnw{i}" ct mark {i} ip saddr {LAN}.{dev} counter comment "device{dev}_up{i}"',f'iifname "hnw{i}" oifname "hnlan" ct state established,related ct mark {i} ip daddr {LAN}.{dev} counter comment "device{dev}_down{i}"']
        rules += [f'iifname "hnlan" oifname "hnw{i}" ct mark {i} ip6 saddr fd42:6:200::10 counter comment "device10_v6up{i}"',f'iifname "hnw{i}" oifname "hnlan" ct state established,related ct mark {i} ip6 daddr fd42:6:200::10 counter comment "device10_v6down{i}"']
        rules += [f'iifname "hnlan" oifname "hnw{i}" ct mark {i} counter accept comment "up{i}"',f'iifname "hnw{i}" oifname "hnlan" ct state established,related ct mark {i} counter accept comment "down{i}"']
    rules+=['counter drop comment "forward_denied"','}','}', 'table ip hn_nat {','chain post { type nat hook postrouting priority srcnat; policy accept;','oifname { "hnw1", "hnw2", "hnw3" } masquerade','}','}']
    nft('\n'.join(rules)+'\n')


def health():
    return [i for i,p in enumerate(PREFIX,1) if cmd('ping','-c','1','-W','1',p+'.2',ns=G,check=False).returncode==0]


def load_plan():
    plan=json.loads(PLAN.read_text());d=plan.get('device',{});v=plan.get('vpn',{})
    if plan.get('schema')!=1 or d!={'source':'HomeNet V4','sourceAddress':'10.200.0.11','action':'forward','mark':2,'labWAN':'fiber','applied':False} or v!={'action':'drop','mark':None,'labWAN':None,'applied':False,'destination':'198.18.6.10','protocol':'tcp','port':46099}:raise ValueError('invalid core plan')
    return plan


def policy(mode, weights=(2,1,1), managed=None):
    if mode not in ('failover','weighted','strict') or len(weights)!=3 or any(type(w) is not int or not 1<=w<=100 for w in weights):raise ValueError('invalid policy')
    plan=load_plan();device=plan['device'];vpn=plan['vpn'];alive=health() if managed is None else managed['healthy']; rules=['flush chain inet hn_gateway hn_mark','add rule inet hn_gateway hn_mark ct mark != 0 meta mark set ct mark']
    # Explicit device .11 uses only WAN2, and VPN-required port has no tunnel so deny.
    rules += [f'add rule inet hn_gateway hn_mark iifname "hnlan" ip daddr {vpn["destination"]} {vpn["protocol"]} dport {vpn["port"]} counter drop comment "vpn_denied"']
    if managed is None:
        rules.append(f'add rule inet hn_gateway hn_mark iifname "hnlan" ip saddr {device["sourceAddress"]} ct mark 0 '+(f'ct mark set {device["mark"]}' if device['mark'] in alive else 'drop'))
    else:
        for row in managed['rules']:
            # Only the validated local contract's known addresses, protocol and marks are emitted.
            assert row['ip'] in (LAN+'.10',LAN+'.11') and row['mode'] in ('forced','preferred','vpn') and row['wan'] in (1,2,3)
            match=f'add rule inet hn_gateway hn_mark iifname "hnlan" ip saddr {row["ip"]} '
            if row['port'] is not None:
                assert row['protocol'] in ('tcp','udp') and type(row['port']) is int and 1<=row['port']<=65535
                match+=f'{row["protocol"]} dport {row["port"]} '
            if row['mode']=='vpn':
                rules.append(match+'counter drop')
                if row['ip']==LAN+'.10':rules.append(match.replace('ip saddr '+row['ip'],'ip6 saddr fd42:6:200::10')+'counter drop')
                continue
            if row['wan'] in alive:rules.append(match+f'ct mark 0 ct mark set {row["wan"]}')
            elif row['mode']=='forced':rules.append(match+'ct mark 0 counter drop')
    if mode=='strict':alive=[i for i in alive if i==1]
    if not alive:rules.append('add rule inet hn_gateway hn_mark iifname "hnlan" ct mark 0 drop')
    elif mode=='weighted':
        entries=[];position=0
        for i in alive:
            size=weights[i-1];entries.append(f'{position}-{position+size-1} : {i}' if size>1 else f'{position} : {i}');position+=size
        rules.append('add rule inet hn_gateway hn_mark iifname "hnlan" ct mark 0 ct mark set numgen random mod '+str(position)+' map { '+', '.join(entries)+' }')
    else:rules.append(f'add rule inet hn_gateway hn_mark iifname "hnlan" ct mark 0 ct mark set {alive[0]}')
    rules.append('add rule inet hn_gateway hn_mark ct mark != 0 meta mark set ct mark');nft('\n'.join(rules)+'\n');return alive


def link(i,up):
    dev=f'hnw{i}';p=PREFIX[i-1];table=str(100+i)
    if up:
        cmd('ip','link','set',dev,'up',ns=G)
        cmd('ip','-6','address','replace',f'fd42:6:{i}::1/64','dev',dev,'nodad',ns=G)
    for fam,via in [('-4',p+'.2'),('-6',f'fd42:6:{i}::2')]:
        cmd('ip',fam,'route','replace' if up else 'del','default','via',via,'dev',dev,'metric','100','table',table,ns=G,check=up)
    if not up:cmd('ip','link','set',dev,'down',ns=G)


ECHO='''import socket,sys
s=socket.socket(socket.AF_INET6 if ':' in sys.argv[1] else socket.AF_INET,socket.SOCK_DGRAM);s.bind((sys.argv[1],46000))
while True:
 d,a=s.recvfrom(1024);s.sendto((sys.argv[2]+' '+a[0]).encode(),a)
'''
CLIENT_CODE='''import socket,sys
s=socket.socket(socket.AF_INET6 if ':' in sys.argv[1] else socket.AF_INET,socket.SOCK_DGRAM);s.bind((sys.argv[2],0));s.settimeout(1);s.sendto(b'HomeNet', (sys.argv[1],46000));print(s.recv(1024).decode())
'''


def echo(target=TARGET,source=LAN+'.10',allow=True):
    p=cmd('python3','-c',CLIENT_CODE,target,source,ns=CLIENT,check=False,timeout=3)
    if allow:assert p.returncode==0,p.stderr
    else:assert p.returncode!=0 and 'TimeoutError' in p.stderr,p
    return p.stdout.strip()


def counters(chain='forward'):
    data=json.loads(cmd('nft','-j','list','chain','inet','hn_gateway',chain,ns=G));out={}
    for item in data['nftables']:
        rule=item.get('rule',{});name=rule.get('comment')
        for e in rule.get('expr',[]):
            if name and 'counter' in e:out[name]=e['counter']
    return out


def persist(evidence):
    STATE.mkdir(parents=True,exist_ok=True);target=STATE/'accounting.json';previous=json.loads(target.read_text()) if target.exists() else {'runs':[],'days':{},'months':{}};runs=previous['runs'];evidence['previousRuns']=len(runs);sample=counters();runs.append({'generation':str(uuid.uuid4()),'at':time.time(),'counters':sample});
    now=datetime.datetime.now(datetime.timezone.utc);totals={direction:sum(sample.get(direction+str(i),{}).get('bytes',0) for i in range(1,4)) for direction in ('up','down')}
    days=previous.get('days',{});months=previous.get('months',{})
    for buckets,key in [(days,now.date().isoformat()),(months,now.strftime('%Y-%m'))]:
        bucket=buckets.setdefault(key,{'up':0,'down':0})
        for direction,total in totals.items():bucket[direction]+=total
    temp=target.with_suffix('.tmp')
    with temp.open('w',encoding='utf-8') as f:
        json.dump({'runs':runs[-100:],'days':dict(sorted(days.items())[-366:]),'months':dict(sorted(months.items())[-36:])},f)
        f.flush();os.fsync(f.fileno())
    os.replace(temp,target);assert json.loads(target.read_text())['runs'][-1]==runs[-1]


def launch(processes,ns,*args):
    p=subprocess.Popen(['ip','netns','exec',ns,*args],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);processes.append(p);return p


def dns_test(processes):
    launch(processes,UP[0],'dnsmasq','--conf-file=/dev/null','--no-daemon','--no-resolv','--no-hosts','--bind-interfaces','--listen-address=10.101.1.2','--address=/gateway.lab/198.18.6.10','--pid-file=/run/hn-up-dns.pid')
    launch(processes,G,'dnsmasq','--conf-file=/dev/null','--no-daemon','--no-resolv','--no-hosts','--bind-interfaces','--listen-address=10.200.0.1','--server=10.101.1.2','--pid-file=/run/hn-gw-dns.pid')
    time.sleep(.5)
    script="import socket; s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(3);s.sendto(bytes.fromhex('1234010000010000000000000767617465776179036c61620000010001'),('10.200.0.1',53)); d=s.recv(512);assert d[:2]==bytes.fromhex('1234') and bytes([198,18,6,10]) in d;print('DNS forwarded')"
    return cmd('python3','-c',script,ns=CLIENT)


def run():
    guard();created=[];processes=[];results={};evidence={'source':'isolated-linux-namespaces','applied':False,'results':results}
    print('HN_PACKAGES',cmd('dpkg-query','-W','-f=${Package} ${Version}\n','iproute2','nftables','conntrack','dnsmasq','iperf3','tcpdump','ethtool','python3'),flush=True)
    def record(name,value):results[name]={'status':'PASS','evidence':value};print('HN_TEST',name,json.dumps(value),flush=True)
    def failed(name,value):results[name]={'status':'FAIL','evidence':value};print('HN_TEST_FAIL',name,json.dumps(value),flush=True)
    try:
        setup(created);record('namespaces',created[:]);
        for i,ns in enumerate(UP):
            for target in [TARGET,TARGET6]:processes.append(subprocess.Popen(['ip','netns','exec',ns,'python3','-u','-c',ECHO,target,WAN[i]],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL))
        time.sleep(.5);policy('failover');v=echo();assert v.startswith('d5h 10.101.1.1');record('WAN1_and_NAT',v)
        try:
            time.sleep(2);v=echo(TARGET6,'fd42:6:200::10');assert v.startswith('d5h ');record('IPv6',v)
        except Exception as error:
            failed('IPv6',{'error':str(error),'gatewayRoutes':cmd('ip','-6','route','show','table','all',ns=G),'upstreamRoutes':cmd('ip','-6','route','show',ns=UP[0]),'conntrack':cmd('conntrack','-L','-f','ipv6',ns=G,check=False).stdout,'counters':counters()})
        link(1,False);assert policy('failover')==[2,3];v=echo();assert v.startswith('fiber ');record('WAN1_failure_WAN2',v)
        link(2,False);assert policy('failover')==[3];v=echo();assert v.startswith('dsl ');record('WAN2_failure_WAN3',v)
        link(3,False);assert not policy('failover');echo(allow=False);record('all_WAN_failure','positive controls before outage; timeout on all-down')
        for i in range(1,4):link(i,True)
        assert policy('failover')==[1,2,3];v=echo();assert v.startswith('d5h ');record('recovery',v)
        v=echo(source=LAN+'.11');assert v.startswith('fiber ');record('device_policy',v)
        link(2,False);policy('failover');assert echo().startswith('d5h ');echo(source=LAN+'.11',allow=False);record('strict_device_outage','other client positive; strict fiber device blocked');link(2,True)
        policy('weighted');counts={k:0 for k in WAN}
        for _ in range(40):counts[echo().split()[0]]+=1
        assert all(counts.values()),counts;record('weighted_distribution',counts)
        sticky="import socket,json;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind(('10.200.0.10',0));s.settimeout(2);a=[]\nfor _ in range(5):\n s.sendto(b'HomeNet',('198.18.6.10',46000));a.append(s.recv(1024).decode().split()[0])\nprint(json.dumps(a))"
        labels=json.loads(cmd('python3','-c',sticky,ns=CLIENT));assert len(set(labels))==1;record('connection_persistence',labels)
        link(1,False);assert policy('weighted')==[2,3];labels=[echo().split()[0] for _ in range(12)];assert 'd5h' not in labels;record('failure_aware_weight',labels);link(1,True)
        policy('failover');assert echo().startswith('d5h ')
        record('DNS',dns_test(processes))
        # Capture one real forwarded packet on the selected interface.
        capture=subprocess.Popen(['ip','netns','exec',G,'tcpdump','-nn','-l','-i','hnw1','-c','1','udp','port','46000'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True);processes.append(capture);time.sleep(.4);assert echo().startswith('d5h ');out,err=capture.communicate(timeout=5);assert capture.returncode==0 and '46000' in out;record('tcpdump_path',out.strip())
        # TCP throughput bounded to 10 Mbps, entirely within namespaces.
        launch(processes,UP[0],'iperf3','-s','-B',TARGET,'-1');time.sleep(.5);before=counters();result=json.loads(cmd('iperf3','-c',TARGET,'-B',LAN+'.10','-t','1','-b','10M','-J',ns=CLIENT,timeout=10));after=counters();payload=result['end']['sum_received']['bytes'];wire=after['up1']['bytes']-before['up1']['bytes'];assert payload>0 and wire>=payload;record('iperf3_accounting',{'payloadBytes':payload,'forwardedL3Bytes':wire})
        assert after['up1']['packets']>0 and after['device10_up1']['packets']>0;record('actual_forward_counters',after)
        launch(processes,UP[0],'iperf3','-s','-B',TARGET,'-p','46099');time.sleep(.4);control=json.loads(cmd('iperf3','-c',TARGET,'-p','46099','-t','1','-b','1M','-J',ns=UP[0],timeout=10));assert control['end']['sum_received']['bytes']>0
        vbefore=counters('hn_mark')['vpn_denied']['packets'];negative=cmd('iperf3','-c',TARGET,'-p','46099','--connect-timeout','1000','-J',ns=CLIENT,check=False,timeout=4);vafter=counters('hn_mark')['vpn_denied']['packets'];assert negative.returncode!=0 and vafter>vbefore;record('vpn_required_policy',{'positiveBytes':control['end']['sum_received']['bytes'],'deniedPackets':vafter-vbefore})
        netdev={}
        for i in range(1,4):
            row=json.loads(cmd('ip','-j','-s','link','show','dev',f'hnw{i}',ns=G))[0];stats=row.get('stats64') or row.get('stats');assert stats and 'rx' in stats and 'tx' in stats;netdev[WAN[i-1]]={'rxBytes':stats['rx']['bytes'],'txBytes':stats['tx']['bytes'],'rxPackets':stats['rx']['packets'],'txPackets':stats['tx']['packets']}
        record('netdev_counters_separate',netdev)
        ping=cmd('ping','-c','1','-W','1',TARGET,ns=CLIENT);assert '1 received' in ping;ttl=cmd('ping','-c','1','-W','1','-t','1',TARGET,ns=CLIENT,check=False);assert ttl.returncode!=0 and 'Time to live exceeded' in ttl.stdout;record('loop_prevention',{'positive':'target ping received','ttl1':'gateway expired TTL'})
        # Negative inbound test with a listening LAN socket and positive LAN control.
        lan_server=launch(processes,CLIENT,'python3','-u','-c',ECHO,LAN+'.10','LAN');time.sleep(.3);assert cmd('python3','-c',CLIENT_CODE,LAN+'.10',LAN+'.11',ns=CLIENT).startswith('LAN ')
        cmd('ip','route','add',LAN+'.0/24','via',PREFIX[0]+'.1',ns=UP[0]);blocked_before=counters()['forward_denied']['packets'];negative=cmd('python3','-c',CLIENT_CODE,LAN+'.10',PREFIX[0]+'.2',ns=UP[0],check=False,timeout=3);assert negative.returncode!=0 and 'TimeoutError' in negative.stderr;blocked_after=counters()['forward_denied']['packets'];assert blocked_after>blocked_before;record('firewall_isolation',{'positive':'LAN listener reachable locally','deniedPackets':blocked_after-blocked_before})
        try:policy('invalid');raise AssertionError('invalid accepted')
        except ValueError:record('invalid_policy_rejection','rejected')
        persist(evidence);record('persistent_accounting',{'previousRuns':evidence['previousRuns']})
        record('route_inspection',cmd('ip','-4','rule','show',ns=G).splitlines())
        evidence['status']='PARTIAL';print('HN_RESULT',json.dumps(evidence),flush=True)
    finally:
        for p in processes:
            try:p.terminate()
            except ProcessLookupError:pass
            try:p.wait(timeout=2)
            except subprocess.TimeoutExpired:
                try:p.kill()
                except ProcessLookupError:pass
                p.wait()
        for n in reversed(created):cmd('ip','netns','del',n,check=False)
        remaining=cmd('ip','netns','list').strip()
        if not remaining:OWNED.unlink(missing_ok=True)
        print('HN_CLEANUP',remaining or 'EMPTY',flush=True)


if __name__=='__main__':
    run()
