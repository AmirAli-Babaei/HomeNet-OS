"""Encrypted WireGuard and Xray qualification, only in the owned Linux namespaces."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import uuid
import re

import gateway as g


def wireguard(controller):
    # Separate overlay, underlay is entirely within the existing gateway/WAN peer.
    if not controller.config['enabled'][0]:raise ValueError('WAN1_REQUIRED')
    peer=g.UP[0];child=None;capture=None
    dns="import socket;s=socket.socket();s.close();s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(2);s.sendto(bytes.fromhex('1234010000010000000000000767617465776179036c61620000010001'),('10.200.0.1',53));assert bytes([198,18,6,10]) in s.recv(512)"
    if g.cmd('python3','-c',dns,ns=g.CLIENT,check=False).returncode!=0:raise ValueError('WG_DNS_POSITIVE_CONTROL')
    if not g.echo(g.TARGET6,'fd42:6:200::10').startswith(('d5h ','fiber ','dsl ')):raise ValueError('WG_IPV6_POSITIVE_CONTROL')
    with tempfile.TemporaryDirectory(prefix='hn-wg-',dir='/run') as tmp:
        keys=[];pub=[]
        for i in range(2):
            key=g.cmd('wg','genkey').strip();p=Path(tmp)/str(i);p.write_text(key);p.chmod(0o600);keys.append(p);pub.append(g.cmd('wg','pubkey',input=key+'\n').strip())
        try:
            for ns,dev in [(g.G,'hnwg'),(peer,'hnwgpeer')]:g.cmd('ip','link','add',dev,'type','wireguard',ns=ns)
            g.cmd('wg','set','hnwg','private-key',str(keys[0]),'listen-port','51821','peer',pub[1],'allowed-ips','10.250.0.2/32','endpoint','10.101.1.2:51820',ns=g.G)
            g.cmd('wg','set','hnwgpeer','private-key',str(keys[1]),'listen-port','51820','peer',pub[0],'allowed-ips','10.250.0.1/32,10.200.0.0/24',ns=peer)
            for ns,dev,addr in [(g.G,'hnwg','10.250.0.1/30'),(peer,'hnwgpeer','10.250.0.2/30')]:g.cmd('ip','address','add',addr,'dev',dev,ns=ns);g.cmd('ip','link','set',dev,'up',ns=ns)
            g.cmd('ip','route','add','10.200.0.0/24','dev','hnwgpeer',ns=peer)
            g.cmd('ip','rule','add','pref','104','fwmark','4','lookup','104',ns=g.G)
            g.cmd('ip','route','add','10.250.0.2/32','dev','hnwg','table','104',ns=g.G);g.cmd('ip','route','add','10.200.0.0/24','dev','hnlan','table','104',ns=g.G);g.cmd('ip','route','add','blackhole','default','table','104',ns=g.G)
            rules=['insert rule inet hn_gateway forward iifname "hnlan" oifname "hnwg" ct mark 4 counter accept','insert rule inet hn_gateway forward iifname "hnwg" oifname "hnlan" ct state established,related ct mark 4 counter accept',
                   'insert rule inet hn_gateway hn_mark iifname "hnlan" ip saddr 10.200.0.10 ip daddr != 10.250.0.2 counter drop','insert rule inet hn_gateway hn_mark iifname "hnlan" ip6 saddr fd42:6:200::10 counter drop','insert rule inet hn_gateway hn_mark iifname "hnlan" ip saddr 10.200.0.10 ip daddr 10.250.0.2 ct mark set 4 meta mark set 4']
            g.nft('\n'.join(rules)+'\n')
            child=subprocess.Popen(['ip','netns','exec',peer,'python3','-u','-c',g.ECHO,'10.250.0.2','wireguard'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            capture=subprocess.Popen(['ip','netns','exec',g.G,'tcpdump','-nn','-l','-i','hnw1','-c','1','udp','port','51820'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
            time.sleep(.4);reply=g.echo('10.250.0.2');assert reply.startswith('wireguard '),reply
            out,_=capture.communicate(timeout=5);assert capture.returncode==0 and '51820' in out
            handshake=int(g.cmd('wg','show','hnwg','latest-handshakes',ns=g.G).split()[-1]);transfer=g.cmd('wg','show','hnwg','transfer',ns=g.G).split();rx,tx=map(int,transfer[-2:]);assert handshake>0 and rx>0 and tx>0
            assert g.echo(source='10.200.0.11').startswith(('d5h ','fiber ','dsl '))
            g.echo(allow=False);g.echo(g.TARGET6,'fd42:6:200::10',allow=False);assert g.cmd('python3','-c',dns,ns=g.CLIENT,check=False).returncode!=0
            g.cmd('ip','link','set','hnwg','down',ns=g.G);g.echo('10.250.0.2',allow=False)
            return {'status':'PASS','rxEncryptedBytes':rx,'txEncryptedBytes':tx,'handshake':True,'underlayUdpObserved':True,'clientTunnelReply':True,'killSwitch':True,'dnsLeakBlocked':True,'ipv6LeakBlocked':True}
        finally:
            for p in (capture,child):
                if p and p.poll() is None:p.terminate();p.wait(timeout=3)
            g.cmd('ip','rule','del','pref','104',ns=g.G,check=False);g.cmd('ip','route','flush','table','104',ns=g.G,check=False)
            for ns,dev in [(g.G,'hnwg'),(peer,'hnwgpeer')]:g.cmd('ip','link','del',dev,ns=ns,check=False)
            controller.routes(controller.config,True)


def xray(controller,security='reality',transport='xhttp'):
    """VLESS + XHTTP + REALITY: local TLS target and local SOCKS probe."""
    binary='/opt/homenet-gateway/xray';peer=g.UP[0];processes=[]
    if not Path(binary).is_file():raise ValueError('XRAY_NOT_INSTALLED')
    with tempfile.TemporaryDirectory(prefix='hn-xray-',dir='/run') as tmp:
        base=Path(tmp);keygen=g.cmd(binary,'x25519',check=False);assert keygen.returncode==0,'XRAY_KEYGEN'
        secret=keygen.stdout+'\n'+keygen.stderr;fields={re.sub(r'[^a-z]','',k.lower()):v for k,v in re.findall(r'^([^:\n]+):\s*(\S+)',secret,re.M)}
        private=next((v for k,v in fields.items() if k.startswith('privatekey')),None);public=next((v for k,v in fields.items() if k.startswith(('password','publickey'))),None)
        if not private or not public:raise ValueError('XRAY_KEY_FORMAT')
        print('HN6B_XRAY_STAGE keys',flush=True)
        ident=str(uuid.uuid4());short='1234567890abcdef';host='lab.invalid'
        g.cmd('openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=lab.invalid','-addext','subjectAltName=DNS:lab.invalid','-keyout',str(base/'key.pem'),'-out',str(base/'cert.pem'))
        def start(ns,*args):
            with (base/('process-'+str(len(processes))+'.log')).open('w') as log:
                p=subprocess.Popen(['ip','netns','exec',ns,*args],stdout=log,stderr=log)
            processes.append(p);return p
        try:
            start(peer,'openssl','s_server','-accept','127.0.0.1:8444','-cert',str(base/'cert.pem'),'-key',str(base/'key.pem'),'-tls1_3','-alpn','h2','-www','-quiet')
            public_dir=base/'public';public_dir.mkdir();(public_dir/'proof.txt').write_text('HomeNet-encrypted-local-proof')
            start(peer,'python3','-m','http.server','8081','--bind','10.101.1.2','--directory',str(public_dir))
            server={'log':{'loglevel':'warning'},'inbounds':[{'listen':'10.101.1.2','port':8443,'protocol':'vless','settings':{'clients':[{'id':ident}],'decryption':'none'},'streamSettings':{'network':'xhttp','security':'reality','xhttpSettings':{'path':'/homenet'},'realitySettings':{'target':'127.0.0.1:8444','serverNames':[host],'privateKey':private,'shortIds':[short]}}}],'outbounds':[{'protocol':'freedom'}]}
            client={'log':{'loglevel':'warning'},'inbounds':[{'listen':'127.0.0.1','port':10808,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[{'protocol':'vless','settings':{'vnext':[{'address':'10.101.1.2','port':8443,'users':[{'id':ident,'encryption':'none'}]}]},'streamSettings':{'network':'xhttp','security':'reality','xhttpSettings':{'path':'/homenet','mode':'auto'},'realitySettings':{'fingerprint':'chrome','serverName':host,'password':public,'shortId':short,'spiderX':'/'}}}]}
            # Xray 26.10.21 Freedom blocks private targets by default for VLESS.
            # Permit only the synthetic HTTP endpoint of this disposable lab.
            server['outbounds'][0]['settings']={'finalRules':[{'action':'allow','network':'tcp','ip':['10.101.1.2/32'],'port':8081},{'action':'allow','network':'udp','ip':['10.101.1.2/32'],'port':5353}]}
            client['inbounds'][0]['settings']['udp']=True
            dns_server="import socket; s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind(('10.101.1.2',5353));\nwhile True:\n d,a=s.recvfrom(512);s.sendto(d[:2]+bytes.fromhex('81800001000100000000')+d[12:]+bytes.fromhex('c00c000100010000003c0004c612060a'),a)"
            start(peer,'python3','-u','-c',dns_server)
            if security=='tls':
                pin=g.cmd('openssl','x509','-in',str(base/'cert.pem'),'-noout','-fingerprint','-sha256').split('=',1)[1].replace(':','').strip()
                for config,key in [(server,'inbounds'),(client,'outbounds')]:
                    stream=config[key][0]['streamSettings'];stream.pop('realitySettings');stream['security']='tls';stream['xhttpSettings']['mode']='packet-up'
                server['inbounds'][0]['streamSettings']['tlsSettings']={'certificates':[{'certificateFile':str(base/'cert.pem'),'keyFile':str(base/'key.pem')}],'alpn':['h2']}
                client['outbounds'][0]['streamSettings']['tlsSettings']={'serverName':host,'pinnedPeerCertSha256':pin,'alpn':['h2']}
            for config,key in [(server,'inbounds'),(client,'outbounds')]:
                config['log']['loglevel']='debug';stream=config[key][0]['streamSettings'];stream['network']=transport
                if transport=='xhttp':stream['xhttpSettings']['host']=host
                else:stream.pop('xhttpSettings')
            for name,config in [('server',server),('client',client)]:
                f=base/(name+'.json');f.write_text(json.dumps(config));f.chmod(0o600);checked=g.cmd(binary,'run','-test','-config',str(f),timeout=10,check=False)
                if checked.returncode!=0:raise ValueError('XRAY_'+name.upper()+'_CONFIG_REJECTED')
                print('HN6B_XRAY_STAGE config_'+name,flush=True)
            start(peer,binary,'run','-config',str(base/'server.json'));start(g.G,binary,'run','-config',str(base/'client.json'));time.sleep(1)
            direct=g.cmd('python3','-c',"import urllib.request;assert b'HomeNet-encrypted-local-proof' in urllib.request.urlopen('http://10.101.1.2:8081/proof.txt',timeout=3).read()",ns=g.G,check=False,timeout=5)
            if direct.returncode!=0:raise ValueError('XRAY_HTTP_POSITIVE_CONTROL_FAILED')
            probe="import socket,struct;s=socket.create_connection(('127.0.0.1',10808),5);s.settimeout(8);f=s.makefile('rb');s.sendall(b'\\x05\\x01\\x00');assert f.read(2)==b'\\x05\\x00';s.sendall(b'\\x05\\x01\\x00\\x01'+socket.inet_aton('10.101.1.2')+struct.pack('!H',8081));r=f.read(4);assert r[:2]==b'\\x05\\x00';f.read({1:4,4:16,3:0}[r[3]] if r[3]!=3 else f.read(1)[0]);f.read(2);print('XRAY_SOCKS_OK',flush=True);s.sendall(b'GET /proof.txt HTTP/1.0\\r\\nHost: lab.invalid\\r\\n\\r\\n');d=b''\nwhile b'HomeNet-encrypted-local-proof' not in d and len(d)<65536:\n x=f.read1(4096)\n if not x:break\n d+=x\nassert b'HomeNet-encrypted-local-proof' in d;print('XRAY_PAYLOAD_OK')"
            result=g.cmd('python3','-c',probe,ns=g.G,timeout=12,check=False)
            if result.returncode!=0:
                for file in sorted(base.glob('process-*.log')):
                    raw_logs=file.read_text(errors='replace')
                    logs=raw_logs.lower()
                    markers=[word for word in ('timeout','refused','handshake','certificate','invalid','reality','xhttp','eof','failed','error','accepted','dialing','connection opened','request','response','proxy/vless','proxy/freedom','transport/internet') if word in logs]
                    print('HN6B_XRAY_DIAGNOSTIC',file.name,','.join(markers),flush=True)
                    if file.name in ('process-3.log','process-4.log'):
                        for value in (private,public,ident,short,str(base)):
                            raw_logs=raw_logs.replace(value,'[REDACTED]')
                        print('HN6C_XRAY_DEBUG',file.name,raw_logs[-7000:],flush=True)
                for ns in (g.G,peer):print('HN6C_TCP_SOCKETS',ns,g.cmd('ss','-tnp',ns=ns,check=False).stdout,flush=True)
                print('HN6B_XRAY_PROBE',security,'socks-ready' if 'XRAY_SOCKS_OK' in result.stdout else 'socks-incomplete','timeout' if 'TimeoutError' in result.stderr else 'assertion' if 'AssertionError' in result.stderr else 'other',flush=True)
                raise ValueError('XRAY_PAYLOAD_FAILED')
            assert 'XRAY_PAYLOAD_OK' in result.stdout
            udp_probe="""import socket,struct
q=bytes.fromhex('123401000001000000000000036c616207696e76616c69640000010001')
def verify(r):assert r[:2]==q[:2] and r[-4:]==bytes([198,18,6,10])
u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);u.settimeout(3);u.sendto(q,('10.101.1.2',5353));verify(u.recv(512));print('DNS_DIRECT_OK',flush=True)
s=socket.create_connection(('127.0.0.1',10808),3);s.settimeout(3);f=s.makefile('rb');s.sendall(b'\\x05\\x01\\x00');assert f.read(2)==b'\\x05\\x00';s.sendall(b'\\x05\\x03\\x00\\x01'+b'\\0'*6);r=f.read(4);assert r[:2]==b'\\x05\\x00' and r[3]==1;host=socket.inet_ntoa(f.read(4));port=struct.unpack('!H',f.read(2))[0];u.sendto(b'\\x00\\x00\\x00\\x01'+socket.inet_aton('10.101.1.2')+struct.pack('!H',5353)+q,('127.0.0.1' if host=='0.0.0.0' else host,port));r=u.recv(512);assert r[:4]==b'\\x00\\x00\\x00\\x01';verify(r[10:]);print('DNS_TUNNEL_OK',len(r)-10)
"""
            udp=g.cmd('python3','-c',udp_probe,ns=g.G,timeout=10,check=False)
            print('HN6C_UDP_DNS',security,transport,udp.stdout.strip(),('PASS' if udp.returncode==0 else 'FAIL'),flush=True)
            return {'status':'PASS','protocol':'VLESS','transport':transport.upper(),'security':security.upper(),'payloadVerified':True,'udpDnsVerified':udp.returncode==0,'scope':'local SOCKS path'}
        finally:
            for p in processes:
                p.terminate()
                try:p.wait(timeout=2)
                except subprocess.TimeoutExpired:p.kill();p.wait()


def test_vpn(controller):
    result={}
    for name,fn in [('wireguard',wireguard),('xray',xray),('xrayTls',lambda c:xray(c,'tls')),('xrayRawTls',lambda c:xray(c,'tls','raw'))]:
        try:result[name]=fn(controller)
        except Exception as error:
            reason=str(error) if isinstance(error,ValueError) and re.fullmatch(r'[A-Z0-9_]{1,80}',str(error)) else type(error).__name__
            print('HN6B_VPN_FAILURE',name,reason,flush=True);result[name]={'status':'FAIL','error':reason}
    return result


