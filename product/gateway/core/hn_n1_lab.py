"""HN-N1 actual MPTCP transfer qualification in disposable, offline QEMU namespaces."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import select
import shutil
import socket
import subprocess
import sys
import time

CLIENT, SERVER = 'hnn1_client', 'hnn1_remote'
RATES = (2, 3, 4)
IPPROTO_MPTCP = 262
CHUNK = b'HomeNet-N1-integrity-' * 512
COMMANDS = []

SERVER_PROGRAM = r'''import hashlib,json,socket,sys,time
s=socket.socket(socket.AF_INET,socket.SOCK_STREAM,int(sys.argv[1]));s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind(('0.0.0.0',49001));s.listen(1);print('READY',flush=True)
c,peer=s.accept();h=hashlib.sha256();n=0;last=0
while True:
 b=c.recv(65536)
 if not b:break
 h.update(b);n+=len(b);now=time.monotonic()
 if now-last>=0.5:print('RX '+json.dumps({'at':now,'bytes':n}),flush=True);last=now
c.sendall((json.dumps({'bytes':n,'sha256':h.hexdigest(),'peer':peer})+'\n').encode());c.close();s.close()
'''
CLIENT_PROGRAM = r'''import hashlib,json,socket,sys,time
chunk=b'HomeNet-N1-integrity-'*512;s=socket.socket(socket.AF_INET,socket.SOCK_STREAM,int(sys.argv[1]));s.settimeout(20);s.connect((sys.argv[2],49001));identity=[s.getsockname(),s.getpeername()];cookie=s.getsockopt(socket.SOL_SOCKET,57,8).hex();is_mptcp=s.getsockopt(socket.IPPROTO_TCP,43);print('CONNECTED '+json.dumps({'identity':identity,'socketCookie':cookie,'isMptcp':is_mptcp}),flush=True)
h=hashlib.sha256();n=0;sequence=0;start=time.monotonic();last=start
while time.monotonic()-start<float(sys.argv[3]):
 data=sequence.to_bytes(8,'big')+chunk;sequence+=1;s.sendall(data);h.update(data);n+=len(data);now=time.monotonic()
 if now-last>=1:print('PROGRESS '+json.dumps({'elapsed':now-start,'bytes':n,'socketCookie':s.getsockopt(socket.SOL_SOCKET,57,8).hex()}),flush=True);last=now
s.shutdown(socket.SHUT_WR);reply=b''
while not reply.endswith(b'\n'):
 part=s.recv(4096)
 if not part:raise RuntimeError('missing server digest')
 reply+=part
remote=json.loads(reply);print('RESULT '+json.dumps({'bytes':n,'sha256':h.hexdigest(),'remote':remote,'seconds':time.monotonic()-start,'identity':identity,'socketCookie':cookie}),flush=True);s.close()
'''


def command(*args, ns=None, check=True, timeout=15):
    argv=(['ip','netns','exec',ns] if ns else [])+list(map(str,args))
    result=subprocess.run(argv,capture_output=True,text=True,timeout=timeout)
    row={'argv':argv,'exit':result.returncode,'stderr':result.stderr[-500:]}
    COMMANDS.append(row)
    print('HN_N1_COMMAND',json.dumps(row),flush=True)
    if check and result.returncode:raise RuntimeError('command failed: '+repr(argv)+' '+result.stderr[-300:])
    return result


def guard():
    if os.geteuid()!=0 or not Path('/etc/homenet-gateway-lab').is_file():raise RuntimeError('LAB_MARKER_REQUIRED')
    if 'QEMU' not in Path('/sys/class/dmi/id/sys_vendor').read_text():raise RuntimeError('QEMU_REQUIRED')
    links=json.loads(command('ip','-j','link').stdout)
    if [row['ifname'] for row in links]!=['lo']:raise RuntimeError('HOST_INTERFACES_PRESENT')
    for family in ('-4','-6'):
        if command('ip',family,'route','show','default').stdout.strip():raise RuntimeError('HOST_DEFAULT_ROUTE_PRESENT')
    if command('ip','netns','list').stdout.strip():raise RuntimeError('EXISTING_NAMESPACE')


def preflight():
    for binary in ('ip','tc','ss','sysctl','python3','nft'):
        if not shutil.which(binary):raise RuntimeError('MISSING_'+binary.upper())
    if not Path('/proc/sys/net/mptcp/enabled').exists():raise RuntimeError('MPTCP_KERNEL_UNAVAILABLE')
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM,IPPROTO_MPTCP):pass
    result=command('ip','mptcp','help',check=False)
    if 'endpoint' not in result.stderr+result.stdout:raise RuntimeError('IPROUTE2_MPTCP_UNAVAILABLE')
    print('HN_N1_PREFLIGHT',json.dumps({'kernel':os.uname().release,'uid':os.geteuid(),'mptcpSocket':True}),flush=True)


def counters():
    rows=json.loads(command('ip','-j','-s','link',ns=CLIENT).stdout)
    return {r['ifname']:r.get('stats64',r.get('stats',{})).get('tx',{}).get('bytes',0) for r in rows if r['ifname'].startswith('hnn1c')}


def resources():
    cpu=[int(x) for x in Path('/proc/stat').read_text().splitlines()[0].split()[1:]]
    memory={line.split(':',1)[0]:int(line.split()[1]) for line in Path('/proc/meminfo').read_text().splitlines() if line.startswith(('MemTotal:','MemAvailable:'))}
    return {'cpuTotal':sum(cpu),'cpuIdle':cpu[3]+cpu[4],'memoryKiB':memory}


def setup(created):
    for ns in (CLIENT,SERVER):
        command('ip','netns','add',ns);created.append(ns);command('ip','link','set','lo','up',ns=ns)
        command('sysctl','-qw','net.mptcp.enabled=1',ns=ns)
        command('ip','mptcp','limits','set','subflows','3','add_addr_accepted','3',ns=ns)
    for i,rate in enumerate(RATES,1):
        c,s='hnn1c'+str(i),'hnn1s'+str(i)
        command('ip','link','add',c,'netns',CLIENT,'type','veth','peer','name',s,'netns',SERVER)
        for ns,dev,last in ((CLIENT,c,1),(SERVER,s,2)):
            command('ip','address','add',f'10.253.{i}.{last}/24','dev',dev,ns=ns);command('ip','link','set',dev,'up',ns=ns)
        command('tc','qdisc','add','dev',c,'root','handle','1:','tbf','rate',f'{rate}mbit','burst','16kb','latency','100ms',ns=CLIENT)
    for i in (2,3):command('ip','mptcp','endpoint','add',f'10.253.{i}.2','dev','hnn1s'+str(i),'signal',ns=SERVER)


def parse_ss(output):
    paths={};total=0;header=None
    for line in output.splitlines():
        if line.startswith(('tcp ','mptcp ')):
            header=line.split()
        elif header and 'tcp-ulp-mptcp' in line and header[0]=='tcp':
            addr=re.search(r'10\.253\.([123])\.1:(\d+)',header[-2]);acked=re.search(r'bytes_acked:(\d+)',line)
            if addr and acked:
                rtt=re.search(r'rtt:([\d.]+)/',line);retrans=re.search(r'bytes_retrans:(\d+)',line)
                paths[addr.group(1)]={'localPort':int(addr.group(2)),'acked':int(acked.group(1)),'rttMs':float(rtt.group(1)) if rtt else None,'retransmittedBytes':int(retrans.group(1)) if retrans else 0}
        elif header and header[0]=='mptcp':
            match=re.search(r'subflows_total:(\d+)',line)
            if match:total=max(total,int(match.group(1)))
    return {'subflowsTotal':total,'paths':paths}


def snapshot():
    return parse_ss(command('ss','-Mti',ns=CLIENT).stdout)


def assess_recovery(received,samples,events,path):
    """Require forward progress during outage and payload on the restored path."""
    down=next(e['mono'] for e in events if e['event']=='down' and path in e['paths'])
    up=next(e['mono'] for e in events if e['event']=='up' and path in e['paths'])
    before=[p for p in received if p['at']<down]
    during=[p for p in received if down+0.5<p['at']<up]
    if not before or not during or during[-1]['bytes']<=before[-1]['bytes']:
        raise RuntimeError('OUTAGE_PROGRESS_NOT_PROVEN')
    key='hnn1c'+str(path)
    prior=[s for s in samples if s['mono']<=up]
    after=[s for s in samples if s['mono']>up]
    if not prior or not after:raise RuntimeError('RECOVERY_NOT_OBSERVED')
    baseline=prior[-1]['counters'].get(key,0)
    resumed=[s for s in after if s['counters'].get(key,0)-baseline>=32768]
    if not resumed:raise RuntimeError('PATH_RECOVERY_NOT_PROVEN')
    recovered=[s for s in after if str(path) in s['sockets']['paths']]
    for first,last in zip(recovered,recovered[1:]):
        a=first['sockets']['paths'][str(path)];b=last['sockets']['paths'][str(path)]
        if a['localPort']==b['localPort'] and b['acked']-a['acked']>=16384:
            return {'outageBytesReceived':during[-1]['bytes']-before[-1]['bytes'],'pathRecoverySeconds':round(last['mono']-up,2),'recoveredPathAckedBytes':b['acked']-a['acked'],'recoveredPathBytes':resumed[-1]['counters'][key]-baseline}
    raise RuntimeError('RECOVERED_SUBFLOW_ACK_NOT_PROVEN')


def transfer(name, paths, duration=5, fault=None, fallback=False):
    for i in (1,2,3):command('ip','link','set','hnn1c'+str(i),'up' if i in paths else 'down',ns=CLIENT)
    initial=counters();resource_start=resources();server=client=None;records=[];samples=[];received=[];pending=b'';started=time.monotonic();outcome='FAIL'
    try:
        server=subprocess.Popen(['ip','netns','exec',SERVER,'python3','-u','-c',SERVER_PROGRAM,str(6 if fallback else IPPROTO_MPTCP)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        if not select.select([server.stdout],[],[],8)[0] or server.stdout.readline().strip()!='READY':raise RuntimeError('SERVER_NOT_READY')
        os.set_blocking(server.stdout.fileno(),False)
        first=paths[0];client=subprocess.Popen(['ip','netns','exec',CLIENT,'python3','-u','-c',CLIENT_PROGRAM,str(IPPROTO_MPTCP),f'10.253.{first}.2',str(duration)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        down=up=False
        while client.poll() is None:
            elapsed=time.monotonic()-started
            if elapsed>duration+35:raise TimeoutError('TRANSFER_TIMEOUT')
            if fault and elapsed>=4 and not down:
                failed=list(fault) if isinstance(fault,tuple) else [fault]
                for i in failed:command('ip','link','set','hnn1c'+str(i),'down',ns=CLIENT)
                down=True;records.append({'event':'down','paths':failed,'at':elapsed,'mono':time.monotonic()})
            if fault and elapsed>=8 and not up:
                failed=list(fault) if isinstance(fault,tuple) else [fault]
                for i in failed:command('ip','link','set','hnn1c'+str(i),'up',ns=CLIENT)
                up=True;records.append({'event':'up','paths':failed,'at':elapsed,'mono':time.monotonic()})
            try:pending+=os.read(server.stdout.fileno(),65536)
            except BlockingIOError:pass
            while b'\n' in pending:
                line,pending=pending.split(b'\n',1)
                if line.startswith(b'RX '):received.append(json.loads(line[3:]))
            samples.append({'at':round(elapsed,2),'mono':time.monotonic(),'counters':counters(),'sockets':snapshot()});time.sleep(1)
        stdout,stderr=client.communicate(timeout=3)
        if client.returncode:raise RuntimeError('CLIENT_FAILED '+stderr[-500:])
        lines=stdout.splitlines();connection=json.loads(next(x[10:] for x in lines if x.startswith('CONNECTED ')))
        progress=[json.loads(x[9:]) for x in lines if x.startswith('PROGRESS ')]
        result=json.loads(next(x[7:] for x in lines if x.startswith('RESULT ')))
        if result['bytes']!=result['remote']['bytes'] or result['sha256']!=result['remote']['sha256'] or result['bytes']<=0:raise RuntimeError('INTEGRITY_MISMATCH')
        if any(p['socketCookie']!=connection['socketCookie'] for p in progress) or result['socketCookie']!=connection['socketCookie']:raise RuntimeError('CONNECTION_ID_CHANGED')
        after=counters();deltas={k:after[k]-initial[k] for k in initial};max_subflows=max([sample['sockets']['subflowsTotal'] for sample in samples] or [0])
        if fallback:
            if connection['isMptcp']!=0:raise RuntimeError('FALLBACK_MISCLASSIFIED')
        elif connection['isMptcp']!=1:raise RuntimeError('MPTCP_NOT_NEGOTIATED')
        elif len(paths)>1:
            if max_subflows<len(paths) or any(deltas.get('hnn1c'+str(i),0)<32768 for i in paths):raise RuntimeError('MULTIPATH_NOT_PROVEN')
        recovery=None
        if fault:
            failed=list(fault) if isinstance(fault,tuple) else [fault]
            if len(failed)<len(paths):recovery={str(i):assess_recovery(received,samples,records,i) for i in failed}
            else:
                down_at=records[0]['mono'];up_at=records[1]['mono']
                before=[p for p in received if p['at']<down_at];after=[p for p in received if p['at']>up_at+0.5]
                if not before or not after or after[-1]['bytes']<=before[-1]['bytes']:raise RuntimeError('ALL_PATHS_RECOVERY_NOT_PROVEN')
                recovery={'outageSeconds':round(up_at-down_at,2),'resumedReceiverBytes':after[-1]['bytes']-before[-1]['bytes'],'receiverObservationsDuringOutage':len([p for p in received if down_at+0.5<p['at']<up_at])}
        resource_end=resources();ticks=resource_end['cpuTotal']-resource_start['cpuTotal'];idle=resource_end['cpuIdle']-resource_start['cpuIdle']
        usage={'guestCpuBusyPercent':round(100*(ticks-idle)/ticks,2) if ticks else None,'memoryStartKiB':resource_start['memoryKiB'],'memoryEndKiB':resource_end['memoryKiB']}
        outcome='PASS'
        return {'test':name,'status':outcome,'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'kernel':os.uname().release,'topology':'two QEMU guest namespaces, three direct veth paths','paths':paths,'ratesMbps':RATES,'fault':fault,'events':records,'samples':samples,'progress':progress,'received':received,'recovery':recovery,'connection':connection,'result':result,'txBytes':deltas,'maxSubflows':max_subflows,'resources':usage,'Mbps':round(result['bytes']*8/result['seconds']/1e6,3)}
    except Exception as error:
        error.n1_evidence={'events':records,'samples':samples[-5:],'received':received[-8:]}
        raise
    finally:
        for proc in (client,server):
            if proc and proc.poll() is None:proc.kill();proc.wait(timeout=3)
        for i in (1,2,3):command('ip','link','set','hnn1c'+str(i),'up',ns=CLIENT,check=False)


def main():
    created=[];rows=[]
    try:
        guard();preflight();setup(created)
        cases=[('single-'+str(i),[i],5,None,False) for i in (1,2,3)]+[('dual-'+str(a)+str(b),[a,b],7,None,False) for a,b in ((1,2),(1,3),(2,3))]+[('triple',[1,2,3],7,None,False),('tcp-fallback',[1,2,3],5,None,True)]+[('continuity-'+str(i),[1,2,3],14,i,False) for i in (1,2,3)]+[('two-path-failure-'+str(i),[1,2,3],16,tuple(x for x in (1,2,3) if x!=i),False) for i in (1,2,3)]+[('all-paths-outage',[1,2,3],16,(1,2,3),False),('degraded-path-3',[1,2,3],12,None,False)]
        for name,paths,duration,fault,fallback in cases:
            offset=len(COMMANDS)
            try:
                if name=='degraded-path-3':command('tc','qdisc','replace','dev','hnn1c3','parent','1:1','handle','10:','netem','delay','60ms','15ms','loss','2%',ns=CLIENT)
                row=transfer(name,paths,duration,fault,fallback)
                if name=='degraded-path-3':row['impairment']={'path':3,'delayMs':60,'jitterMs':15,'packetLossPercent':2}
            except Exception as e:row={'test':name,'status':'FAIL','error':type(e).__name__+': '+str(e)[:500],'evidence':getattr(e,'n1_evidence',{})}
            finally:
                if name=='degraded-path-3':command('tc','qdisc','del','dev','hnn1c3','parent','1:1','handle','10:',ns=CLIENT,check=False)
            row['commands']=COMMANDS[offset:]
            rows.append(row);print('HN_N1_TEST',json.dumps(row),flush=True)
    except Exception as e:
        print('HN_N1_BLOCKED',type(e).__name__,str(e)[:500],flush=True);return 2
    finally:
        for ns in reversed(created):command('ip','netns','del',ns,check=False)
        print('HN_N1_CLEANUP',json.dumps({'remaining':command('ip','netns','list',check=False).stdout.strip()}),flush=True)
    print('HN_N1_RESULT',json.dumps({'passed':sum(x['status']=='PASS' for x in rows),'failed':[x['test'] for x in rows if x['status']!='PASS']}),flush=True)
    return 0 if all(x['status']=='PASS' for x in rows) else 1


if __name__=='__main__':sys.exit(main())
