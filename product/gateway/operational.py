"""Persistent, guest-only gateway service and bounded serial control protocol."""
import datetime
import json
import os
from pathlib import Path
import re
import select
import signal
import socket
import termios
import time
import tty
import uuid

import gateway as g

STATE = Path('/var/lib/homenet-gateway/operational.json')
DEFAULT = {'mode':'failover','weights':[2,1,1],'enabled':[True,True,True],'order':[1,2,3],
           'rules':[{'ip':'10.200.0.11','mode':'forced','wan':2,'protocol':None,'port':None}],
           'qosKbit':0,'uploadKbit':0,'groupKbit':0,'quotaBytes':0,'monthlyQuotaBytes':0,'startHour':0,'endHour':24}


def validate(config):
    if not isinstance(config,dict) or set(config)!=set(DEFAULT):raise ValueError('INVALID_CONFIG')
    if config['mode'] not in ('failover','weighted','strict','latency'):raise ValueError('INVALID_MODE')
    if not isinstance(config['weights'],list) or len(config['weights'])!=3 or any(type(x)!=int or not 1<=x<=100 for x in config['weights']):raise ValueError('INVALID_WEIGHTS')
    if not isinstance(config['enabled'],list) or len(config['enabled'])!=3 or any(type(x)!=bool for x in config['enabled']):raise ValueError('INVALID_WANS')
    if not isinstance(config['order'],list) or any(type(x)!=int for x in config['order']) or sorted(config['order'])!=[1,2,3]:raise ValueError('INVALID_ORDER')
    if not isinstance(config['rules'],list) or len(config['rules'])>12:raise ValueError('INVALID_RULES')
    for r in config['rules']:
        if not isinstance(r,dict) or set(r)!={'ip','mode','wan','protocol','port'} or r['ip'] not in ('10.200.0.10','10.200.0.11') or r['mode'] not in ('forced','preferred','vpn') or type(r['wan'])!=int or r['wan'] not in (1,2,3):raise ValueError('INVALID_RULE')
        if r['port'] is None:
            if r['protocol'] is not None:raise ValueError('INVALID_PROTOCOL')
        elif type(r['port'])!=int or not 1<=r['port']<=65535 or r['protocol'] not in ('tcp','udp'):raise ValueError('INVALID_PORT')
    for key,max_value in [('qosKbit',100000),('uploadKbit',100000),('groupKbit',100000),('quotaBytes',1000000000),('monthlyQuotaBytes',10000000000)]:
        if type(config[key])!=int or not 0<=config[key]<=max_value:raise ValueError('INVALID_LIMIT')
    if any(0<config[k]<64 for k in ('qosKbit','uploadKbit','groupKbit')):raise ValueError('INVALID_RATE')
    if type(config['startHour'])!=int or type(config['endHour'])!=int or not 0<=config['startHour']<config['endHour']<=24:raise ValueError('INVALID_SCHEDULE')
    # service-specific rules precede all-service rules
    return json.loads(json.dumps(config))


def atomic(file,data):
    file.parent.mkdir(parents=True,exist_ok=True);tmp=file.with_suffix('.'+uuid.uuid4().hex+'.tmp')
    try:
        with tmp.open('x') as f:json.dump(data,f);f.flush();os.fsync(f.fileno())
        os.replace(tmp,file);fd=os.open(file.parent,os.O_DIRECTORY);os.fsync(fd);os.close(fd)
    finally:tmp.unlink(missing_ok=True)


def notify(message):
    addr=os.environ.get('NOTIFY_SOCKET')
    if addr:
        with socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM) as s:s.sendto(message.encode(),('\0'+addr[1:]) if addr.startswith('@') else addr)


class Controller:
    def __init__(self):
        self.config=validate(DEFAULT);self.revision=0;self.totals={'up':0,'down':0};self.days={};self.months={};self.events=[];self.previous={};self.health=[];self.selected=[];self.last_signature=None;self.created=[];self.children=[];self.quota_period=None;self.fatal=False
        if STATE.exists():
            state=json.loads(STATE.read_text());stored=state['config'];legacy=set(DEFAULT)-{'uploadKbit','groupKbit','monthlyQuotaBytes','startHour','endHour'};self.config=validate({**DEFAULT,**stored} if set(stored)==legacy else stored);self.revision=state['revision'];self.totals=state['totals'];self.days=state['days'];self.months=state['months']
            if type(self.revision)!=int or self.revision<0 or any(type(self.totals.get(k))!=int or self.totals[k]<0 for k in ('up','down')):raise ValueError('INVALID_STATE')
        self.started=time.monotonic();self.boot_id=Path('/proc/sys/kernel/random/boot_id').read_text().strip()

    def event(self,name):
        self.events.append({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'event':name});self.events=self.events[-50:]

    def save(self):atomic(STATE,{'schema':1,'revision':self.revision,'config':self.config,'totals':self.totals,'days':self.days,'months':self.months})

    def account(self):
        now=g.counters();day=datetime.datetime.now(datetime.timezone.utc).date().isoformat();month=day[:7]
        for direction in ('up','down'):
            value=sum(now.get(direction+str(i),{}).get('bytes',0) for i in (1,2,3));prev=self.previous.get(direction,0)
            if value<prev:raise RuntimeError('COUNTER_RESET')
            delta=value-prev;self.previous[direction]=value;self.totals[direction]+=delta
            for buckets,key in ((self.days,day),(self.months,month)):
                bucket=buckets.setdefault(key,{'up':0,'down':0});bucket[direction]+=delta
        self.days=dict(sorted(self.days.items())[-366:]);self.months=dict(sorted(self.months.items())[-36:]);self.save();return now

    def healthcheck(self,config):
        rows=[]
        for i,prefix in enumerate(g.PREFIX,1):
            if not config['enabled'][i-1]:rows.append({'wan':i,'healthy':False,'rttMs':None,'loss':None,'score':0});continue
            r=g.cmd('ping','-c','1','-W','1',prefix+'.2',ns=g.G,check=False,timeout=3)
            match=re.search(r'time[=<]([\d.]+)',r.stdout);rtt=float(match.group(1)) if match else None
            rows.append({'wan':i,'healthy':r.returncode==0,'rttMs':rtt,'loss':0 if r.returncode==0 else 100,'score':max(0,100-rtt) if rtt is not None else 0})
        return rows

    def routes(self,config,force=False):
        health=self.healthcheck(config);alive=[i for i in config['order'] if health[i-1]['healthy']]
        if config['mode']=='latency':alive.sort(key=lambda i:health[i-1]['rttMs'] if health[i-1]['rttMs'] is not None else 1e9)
        signature=(tuple(alive),json.dumps(config,sort_keys=True));self.health=health
        if force or signature!=self.last_signature:
            mode='weighted' if config['mode']=='weighted' else 'strict' if config['mode']=='strict' else 'failover'
            rules=sorted(config['rules'],key=lambda r:r['port'] is None)
            self.selected=g.policy(mode,tuple(config['weights']),{'healthy':alive,'rules':rules});self.last_signature=signature;self.event('ROUTES_APPLIED')

    def qos(self,config):
        g.cmd('tc','qdisc','del','dev','hnlan','root',ns=g.G,check=False)
        g.cmd('tc','qdisc','del','dev','hnlan','clsact',ns=g.G,check=False)
        rate=config['qosKbit'];group=config['groupKbit'] or 100000
        if rate or config['groupKbit']:
            g.cmd('tc','qdisc','add','dev','hnlan','root','handle','1:','htb','default','30',ns=g.G)
            g.cmd('tc','class','add','dev','hnlan','parent','1:','classid','1:1','htb','rate',f'{group}kbit','ceil',f'{group}kbit',ns=g.G)
            for cls,limit in [('10',min(rate or group,group)),('30',group)]:
                g.cmd('tc','class','add','dev','hnlan','parent','1:1','classid','1:'+cls,'htb','rate',f'{min(limit,max(1,group//2))}kbit','ceil',f'{limit}kbit',ns=g.G)
                g.cmd('tc','qdisc','add','dev','hnlan','parent','1:'+cls,'fq_codel',ns=g.G)
            g.cmd('tc','filter','add','dev','hnlan','protocol','ip','parent','1:','prio','1','u32','match','ip','dst','10.200.0.10/32','flowid','1:10',ns=g.G)
            g.cmd('tc','filter','add','dev','hnlan','protocol','ipv6','parent','1:','prio','2','u32','match','ip6','dst','fd42:6:200::10/128','flowid','1:10',ns=g.G)
        if config['uploadKbit']:
            g.cmd('tc','qdisc','add','dev','hnlan','clsact',ns=g.G)
            g.cmd('tc','filter','add','dev','hnlan','ingress','protocol','ip','prio','1','u32','match','ip','src','10.200.0.10/32','police','rate',f"{config['uploadKbit']}kbit",'burst','16k','conform-exceed','drop',ns=g.G)

    def quota(self,config):
        # A shared bounded quota prevents packets after the configured allowance.
        exists=g.cmd('nft','list','table','inet','hn_operational',ns=g.G,check=False).returncode==0
        now=datetime.datetime.now(datetime.timezone.utc);day=now.date().isoformat();month=day[:7];self.quota_period=(day,now.hour)
        daily=config['quotaBytes'];monthly=config['monthlyQuotaBytes'];closed=not config['startHour']<=now.hour<config['endHour']
        prefix='delete table inet hn_operational\n' if exists else ''
        if not daily and not monthly and not closed:
            if exists:g.nft(prefix)
            return
        allowances=[]
        if daily:allowances.append(max(0,daily-sum(self.days.get(day,{}).values())))
        if monthly:allowances.append(max(0,monthly-sum(self.months.get(month,{}).values())))
        remaining=0 if closed else min(allowances)
        text='table inet hn_operational {\n'
        if remaining:text+=f'quota allowance {{ over {remaining} bytes; }}\n'
        text+='chain cap { type filter hook forward priority -5; policy accept;\n'
        suffix='quota name allowance counter drop' if remaining else 'counter drop'
        text+=f'iifname "hnlan" oifname {{ "hnw1", "hnw2", "hnw3" }} ct mark {{ 1, 2, 3 }} {suffix}\niifname {{ "hnw1", "hnw2", "hnw3" }} oifname "hnlan" ct state established,related ct mark {{ 1, 2, 3 }} {suffix}\n}}\n}}\n';g.nft(prefix+text)

    def apply(self,config,revision,inject_failure=False):
        new=validate(config)
        if revision!=self.revision:raise ValueError('REVISION_CONFLICT')
        old=self.config;oldrev=self.revision;self.account()
        try:
            for i in (1,2,3):
                if old['enabled'][i-1]!=new['enabled'][i-1]:g.link(i,new['enabled'][i-1])
            self.routes(new,True)
            if inject_failure:raise RuntimeError('LAB_INJECTED_FAILURE')
            self.qos(new);self.quota(new);self.config=new;self.revision+=1;self.save();self.event('CONFIG_COMMITTED')
        except Exception:
            self.config=old;self.revision=oldrev
            try:
                for i in (1,2,3):g.link(i,old['enabled'][i-1])
                self.routes(old,True);self.qos(old);self.quota(old);self.event('CONFIG_ROLLBACK');self.save()
            except Exception:self.fatal=True
            raise

    def start(self):
        # systemd kills the previous service cgroup on failure. Reclaim only the
        # exact namespaces recorded by that run, and only inside the marked VM.
        if g.OWNED.exists():
            assert os.geteuid()==0 and Path('/etc/homenet-gateway-lab').is_file() and 'QEMU' in Path('/sys/class/dmi/id/sys_vendor').read_text()
            assert [r['ifname'] for r in json.loads(g.cmd('ip','-j','link'))]==['lo'] and not g.cmd('ip','-4','route','show','default').strip() and not g.cmd('ip','-6','route','show','default').strip()
            owned=g.OWNED.read_text().splitlines();assert set(owned)<=set(g.NAMES)
            present=[x.split()[0] for x in g.cmd('ip','netns','list').splitlines() if x];assert set(present)<=set(owned)
            for ns in reversed(owned):
                if ns in present:assert not g.cmd('ip','netns','pids',ns).strip();g.cmd('ip','netns','del',ns)
            g.OWNED.unlink()
        g.guard();g.setup(self.created)
        for i,ns in enumerate(g.UP):
            for target in (g.TARGET,g.TARGET6):g.launch(self.children,ns,'python3','-u','-c',g.ECHO,target,g.WAN[i])
        time.sleep(.6)
        g.dns_test(self.children)
        for i in (1,2,3):
            if not self.config['enabled'][i-1]:g.link(i,False)
        self.routes(self.config,True);self.qos(self.config);self.quota(self.config);self.event('SERVICE_READY');self.save()

    def status(self):
        counters=self.account();return {'schema':1,'source':'isolated-linux-namespaces','status':'SIMULATED','applied':False,'revision':self.revision,'config':self.config,'health':self.health,'selected':self.selected,'counters':counters,'totals':self.totals,'days':self.days,'months':self.months,'events':self.events,'bootId':self.boot_id,'uptimeSeconds':int(time.monotonic()-self.started)}

    def speed_test(self,upload=False):
        servers=[]
        try:
            for ns in g.UP:servers.append(g.launch([],ns,'iperf3','-s','-B',g.TARGET,'-p','5202','-1'))
            time.sleep(.4);result=json.loads(g.cmd('iperf3','-c',g.TARGET,'-B','10.200.0.10','-p','5202',*([] if upload else ['-R']),'-t','3','-l','16K','-b','5M','-J',ns=g.CLIENT,timeout=12));return {'bytes':result['end']['sum_received']['bytes'],'bps':result['end']['sum_received']['bits_per_second'],'scope':'isolated LAN '+('upload' if upload else 'download')}
        finally:
            for p in servers:
                if p.poll() is None:p.terminate();p.wait(timeout=2)

    def close(self):
        if self.created:
            try:self.account()
            except Exception:pass
        for p in self.children:
            p.terminate()
            try:p.wait(timeout=2)
            except Exception:p.kill();p.wait()
        for ns in reversed(self.created):g.cmd('ip','netns','del',ns,check=False)
        if not g.cmd('ip','netns','list').strip():g.OWNED.unlink(missing_ok=True)


def main():
    controller=Controller();stop=False
    def stopping(*_):
        nonlocal stop;stop=True
    signal.signal(signal.SIGTERM,stopping);signal.signal(signal.SIGINT,stopping)
    serial=None
    try:
        controller.start();serial=os.open('/dev/ttyS1',os.O_RDWR|os.O_NOCTTY|os.O_NONBLOCK);tty.setraw(serial);tty_attrs=termios.tcgetattr(serial);termios.tcsetattr(serial,termios.TCSANOW,tty_attrs)
        notify('READY=1');print('HN6B_READY',flush=True);pending=b'';last=0
        while not stop:
            if time.monotonic()-last>=2:
                controller.routes(controller.config);controller.account();now=datetime.datetime.now(datetime.timezone.utc)
                if controller.quota_period!=(now.date().isoformat(),now.hour):controller.quota(controller.config)
                notify('WATCHDOG=1');last=time.monotonic()
            ready,_,_=select.select([serial],[],[],.2)
            if not ready:continue
            try:chunk=os.read(serial,65536)
            except BlockingIOError:continue
            if not chunk:stop=True;break
            pending+=chunk
            if len(pending)>65536:pending=b'';continue
            while b'\n' in pending:
                raw,pending=pending.split(b'\n',1);request=None
                try:
                    request=json.loads(raw);op=request.get('op');ident=request.get('id')
                    if op=='status':result=controller.status()
                    elif op=='apply':controller.apply(request['config'],request['revision']);result=controller.status()
                    elif op=='probe':
                        src=request.get('source','10.200.0.10');assert src in ('10.200.0.10','10.200.0.11');p=g.cmd('python3','-c',g.CLIENT_CODE,g.TARGET,src,ns=g.CLIENT,check=False,timeout=4);result={'received':p.returncode==0,'reply':p.stdout.strip() if p.returncode==0 else None}
                    elif op=='vpn-test':from vpn_lab import test_vpn;result=test_vpn(controller)
                    elif op=='speed-test':result=controller.speed_test(request.get('upload') is True)
                    elif op=='lab-rollback':controller.apply(request['config'],request['revision'],True);result=controller.status()
                    elif op=='lab-fault':
                        i=request.get('wan');up=request.get('up');assert type(i)==int and i in (1,2,3) and type(up)==bool
                        g.cmd('ip','link','set','hnu'+str(i),'up' if up else 'down',ns=g.UP[i-1])
                        if up:
                            g.cmd('ip','-6','address','replace',f'fd42:6:{i}::2/64','dev',f'hnu{i}','nodad',ns=g.UP[i-1])
                            g.cmd('ip','-6','route','replace','fd42:6:200::/64','via',f'fd42:6:{i}::1','dev',f'hnu{i}',ns=g.UP[i-1])
                        result={'accepted':True}
                    elif op=='shutdown':stop=True;result={'accepted':True}
                    else:raise ValueError('UNKNOWN_OPERATION')
                    response={'id':ident,'ok':True,'result':result}
                except Exception as error:response={'id':request.get('id') if isinstance(request,dict) else None,'ok':False,'error':str(error)[:180] if isinstance(error,ValueError) else type(error).__name__};print('HN6B_ERROR',type(error).__name__,str(error)[:200],flush=True)
                os.set_blocking(serial,True);os.write(serial,(json.dumps(response,separators=(',',':'))+'\n').encode());os.set_blocking(serial,False);notify('WATCHDOG=1')
                if controller.fatal:raise RuntimeError('ROLLBACK_FAILED')
    finally:
        if serial is not None:os.close(serial)
        controller.close();print('HN6B_CLEANUP',flush=True)
    if stop:g.cmd('systemctl','--no-block','poweroff',check=False)


if __name__=='__main__':main()
