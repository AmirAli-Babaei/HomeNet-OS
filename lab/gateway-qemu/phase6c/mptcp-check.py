"""Measure three real virtual paths and MPTCP application goodput in an owned lab."""
import gateway as g
import json
import subprocess
import time

C='hn6c_mc';S='hn6c_ms'
RATES=(2,3,4)
SERVER='''import socket,sys,struct
proto=int(sys.argv[1]);addr=sys.argv[2];s=socket.socket(socket.AF_INET,socket.SOCK_STREAM,proto);s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind((addr,49000));s.listen(1);print('READY',flush=True);c,_=s.accept();n=0
while True:
 b=c.recv(65536)
 if not b:break
 n+=len(b)
c.sendall(struct.pack('!Q',n));c.close();s.close()
'''
CLIENT='''import socket,sys,time,struct
proto=int(sys.argv[1]);addr=sys.argv[2];s=socket.socket(socket.AF_INET,socket.SOCK_STREAM,proto);s.settimeout(12);s.connect((addr,49000));start=time.monotonic();n=0
while time.monotonic()-start<4:
 s.sendall(b'X'*16384);n+=16384
s.shutdown(socket.SHUT_WR);data=b''
while len(data)<8:
 b=s.recv(8-len(data))
 if not b:break
 data+=b
received=struct.unpack('!Q',data)[0];assert received==n;print(received,time.monotonic()-start,flush=True)
'''


def counters():
    rows=json.loads(g.cmd('ip','-j','-s','link',ns=C))
    return {x['ifname']:x.get('stats64',x.get('stats',{})).get('tx',{}).get('bytes',0) for x in rows if x['ifname'].startswith('hnmc')}


def measure(name,proto,target):
    server=subprocess.Popen(['ip','netns','exec',S,'python3','-u','-c',SERVER,str(proto),'0.0.0.0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    try:
        assert server.stdout.readline().strip()=='READY'
        before=counters();client=subprocess.Popen(['ip','netns','exec',C,'python3','-u','-c',CLIENT,str(proto),target],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        try:
            time.sleep(2);sockets=g.cmd('ss','-Mti',ns=C,check=False).stdout
            out,err=client.communicate(timeout=20);assert client.returncode==0,err
        finally:
            if client.poll() is None:client.kill();client.wait()
        received,seconds=out.split();after=counters();delta={k:after[k]-before[k] for k in before};result={'name':name,'bytes':int(received),'seconds':float(seconds),'Mbps':int(received)*8/float(seconds)/1e6,'txBytesByLink':delta,'mptcpSockets':sockets};print('MPTCP_MEASUREMENT',json.dumps(result),flush=True);return result
    finally:
        if server.poll() is None:server.terminate();server.wait(timeout=3)


def main():
    created=[]
    try:
        for ns in (C,S):
            g.cmd('ip','netns','add',ns);created.append(ns);g.cmd('ip','link','set','lo','up',ns=ns);g.cmd('sysctl','-qw','net.mptcp.enabled=1',ns=ns);g.cmd('ip','mptcp','limits','set','subflows','3','add_addr_accepted','3',ns=ns)
        baselines=[]
        for i,rate in enumerate(RATES,1):
            g.pair(C,'hnmc'+str(i),S,'hnms'+str(i));g.addr(C,'hnmc'+str(i),f'10.253.{i}.1/24');g.addr(S,'hnms'+str(i),f'10.253.{i}.2/24')
            g.cmd('tc','qdisc','add','dev','hnmc'+str(i),'root','tbf','rate',f'{rate}mbit','burst','16kb','latency','100ms',ns=C)
            baselines.append(measure(f'WAN{i}-TCP',6,f'10.253.{i}.2'))
        for i in (2,3):g.cmd('ip','mptcp','endpoint','add',f'10.253.{i}.2','dev','hnms'+str(i),'signal',ns=S)
        aggregate=measure('three-WAN-MPTCP',262,'10.253.1.2')
        assert 'subflows_total:3' in aggregate['mptcpSockets'] and all(v>65536 for v in aggregate['txBytesByLink'].values()) and aggregate['Mbps']>max(x['Mbps'] for x in baselines)
        print('MPTCP_AGGREGATION_VERIFIED',flush=True)
    finally:
        for ns in reversed(created):g.cmd('ip','netns','del',ns,check=False)


if __name__=='__main__':main()
