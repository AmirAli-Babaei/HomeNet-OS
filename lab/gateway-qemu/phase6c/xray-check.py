"""Repeat the existing Xray tests with and without gateway policy, capturing headers."""
import gateway as g
import vpn_lab_diag as vpn_lab
import subprocess
import tempfile


def check(label, client, peer, interfaces):
    print('XRAY_SCOPE',label,flush=True)
    success=True
    for ns in (client,peer):
        for args in [('ip','route','show','table','all'),('ip','rule'),('ip','-br','link'),('nft','list','ruleset')]:
            r=g.cmd(*args,ns=ns,check=False);print(ns,args,r.stdout,flush=True)
    with tempfile.TemporaryDirectory(prefix='hn6c-capture-') as tmp:
        processes=[]
        try:
            for ns,dev in zip((client,peer),interfaces):
                dest=tmp+'/'+ns+'.pcap'
                processes.append((subprocess.Popen(['ip','netns','exec',ns,'tcpdump','-U','-nn','-s','96','-i','any','-w',dest,'tcp port 8443 or tcp port 8081 or tcp port 10808 or udp port 5353'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL),dest))
            for security,transport in [('reality','xhttp'),('tls','xhttp'),('tls','raw')]:
                try:
                    result=vpn_lab.xray(None,security,transport);print('XRAY_RESULT',label,security,transport,result,flush=True)
                    success=success and result['payloadVerified'] and result['udpDnsVerified']
                except Exception as e:
                    success=False;print('XRAY_RESULT',label,security,transport,'FAIL',type(e).__name__,str(e)[:100],flush=True)
        finally:
            for proc,dest in processes:
                if proc.poll() is None:proc.terminate();proc.wait(timeout=3)
                r=g.cmd('tcpdump','-nn','-r',dest,check=False);print('PACKET_HEADERS',dest,r.stdout,flush=True)
    return success


def main():
    old=(g.G,g.UP);created=[]
    try:
        for name in ('hn6c_xc','hn6c_xs'):
            g.cmd('ip','netns','add',name);created.append(name);g.cmd('ip','link','set','lo','up',ns=name)
        g.pair('hn6c_xc','hn6cxc','hn6c_xs','hn6cxs');g.addr('hn6c_xc','hn6cxc','10.101.1.1/24');g.addr('hn6c_xs','hn6cxs','10.101.1.2/24')
        g.G='hn6c_xc';g.UP=['hn6c_xs'];independent=check('independent',g.G,g.UP[0],('hn6cxc','hn6cxs'))
    finally:
        g.G,g.UP=old
        for name in reversed(created):g.cmd('ip','netns','del',name,check=False)
    gateway=check('gateway',g.G,g.UP[0],('hnw1','hnu1'))
    if not independent or not gateway:raise SystemExit(1)


if __name__=='__main__':main()



