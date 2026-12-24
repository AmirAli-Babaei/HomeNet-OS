#!/bin/bash
# This file is a payload for the R2 runner, inside its disposable net namespace only.
set -euo pipefail
[[ $EUID -eq 0 && -r /proc/cmdline && -c /dev/ttyS1 ]]
grep -Eq '(^| )homenet4b=[a-f0-9]{24}( |$)' /proc/cmdline
[[ $(cat /sys/block/vda/ro) == 1 && $(cat /sys/block/sr0/ro) == 1 ]]
[[ $(readlink /proc/self/ns/net) != "$(readlink /proc/1/ns/net)" ]]


python3 -I -B -u - <<'HN_PY'
import json
plan=json.loads('''[{"id":"C17","dir":"down","limits":[10,10],"groupMbps":20},{"id":"C17","dir":"up","limits":[2.5,2.5],"groupMbps":5},{"id":"C18","dir":"down","limits":[20,20],"groupMbps":40},{"id":"C18","dir":"up","limits":[5,5],"groupMbps":10}]''')
import subprocess as sp
import socket
import os
import re
import json
import time

assert socket.if_nameindex()==[(1,'lo')]
nonce=re.search(r'\bhomenet4b=([a-f0-9]{24})\b',open('/proc/cmdline').read())[1]
left,right='q'+nonce[:10]+'a','q'+nonce[:10]+'b'
names=[]

def cmd(*args):
    return sp.check_output(args,timeout=10,text=True)

def ns(name,*args):
    return cmd('ip','netns','exec',name,*args)

def tc(name,*args):
    return ns(name,'tc',*args)

def run_pair(sender,receiver,destination,rate):
    processes=[]
    try:
        for port in (5201,5202):
            processes.append(sp.Popen(['ip','netns','exec',receiver,'iperf3','-s','-1','-J','-p',str(port)],
                stdout=sp.PIPE,stderr=sp.PIPE,text=True))
        time.sleep(.5)
        for port in (5201,5202):
            processes.append(sp.Popen(['ip','netns','exec',sender,'iperf3','-c',destination,'-p',str(port),
                '-u','-b',str(rate)+'M','-l','1200','-O','1','-t','6','-J'],
                stdout=sp.PIPE,stderr=sp.PIPE,text=True))
        results=[]
        for p in processes[2:]:
            out,err=p.communicate(timeout=20)
            assert p.returncode==0,(err,out[-500:])
            x=json.loads(out)
            assert not x.get('error'),x.get('error')
            results.append(x)
        receivers=[]
        for p in processes[:2]:
            out,err=p.communicate(timeout=10)
            assert p.returncode==0,(err,out[-500:])
            report=json.loads(out)
            assert not report.get('error')
            receivers.append(report)
        return {'client':results,'server':receivers}
    finally:
        for p in processes:
            if p.poll() is None:p.kill()
            p.communicate(timeout=5)

def shape(sender,dev,row):
    total=str(int(row['groupMbps']*1000))+'kbit'
    tc(sender,'qdisc','add','dev',dev,'root','handle','1:','htb','default','99','r2q','100')
    tc(sender,'class','add','dev',dev,'parent','1:','classid','1:1','htb','rate',total,'ceil',total,'burst','32k','cburst','32k')
    for i,rate in enumerate(row['limits'],1):
        cap=str(int(rate*1000))+'kbit'
        child='1:'+str(10*i)
        tc(sender,'class','add','dev',dev,'parent','1:1','classid',child,'htb','rate',cap,'ceil',cap,'burst','32k','cburst','32k')
        tc(sender,'filter','add','dev',dev,'parent','1:','protocol','ip','prio',str(i),'u32',
           'match','ip','protocol','17','0xff','match','ip','dport',str(5200+i),'0xffff','flowid',child)
    # iperf TCP control traffic has a separate class under the same aggregate cap.
    tc(sender,'class','add','dev',dev,'parent','1:','classid','1:99','htb','rate','1mbit','ceil','1mbit')

def emit(row):
    print('HN_QOS '+json.dumps(row,separators=(',',':')),flush=True)

try:
    for name in (left,right):
        cmd('ip','netns','add',name)
        names.append(name)
        cmd('ip','-n',name,'link','set','lo','up')
    cmd('ip','-n',left,'link','add','tx0','type','veth','peer','name','rx0')
    cmd('ip','-n',left,'link','set','rx0','netns',right)
    for name,dev,addr in [(left,'tx0','192.0.2.1/30'),(right,'rx0','192.0.2.2/30')]:
        cmd('ip','-n',name,'addr','add',addr,'dev',dev)
        cmd('ip','-n',name,'link','set',dev,'up')
    for direction in ('down','up'):
        sender,receiver,dev,addr=(left,right,'tx0','192.0.2.2') if direction=='down' else (right,left,'rx0','192.0.2.1')
        for row in [{'id':'baseline','dir':direction,'limits':None}]+[r for r in plan if r['dir']==direction]:
            shaped=row['id']!='baseline'
            if shaped:shape(sender,dev,row)
            rate=30 if direction=='down' else 8
            result=run_pair(sender,receiver,addr,rate)
            stats=json.loads(tc(sender,'-s','-j','class','show','dev',dev)) if shaped else None
            if shaped:tc(sender,'qdisc','del','dev',dev,'root')
            emit(dict(id=row['id'],direction=direction,demandMbps=rate,results=result,classes=stats))
finally:
    for name in reversed(names):
        cmd('ip','netns','del',name)
    assert socket.if_nameindex()==[(1,'lo')]
emit({'done':True,'nonce':nonce,'namespaces_removed':len(names)})

HN_PY
