"""Bounded connectivity probe for the dedicated QEMU NAT namespace."""
import hashlib
import ipaddress
import json
import os
import random
import socket
import ssl
import struct
import subprocess
import tempfile
import time


def cmd(*args):
    result = subprocess.run(args, capture_output=True, text=True, timeout=8)
    print('COMMAND', args, result.returncode, result.stdout.strip(), result.stderr.strip(), flush=True)
    return result


def dhcp(dev):
    link = json.loads(subprocess.check_output(['ip','-j','link','show','dev',dev],text=True))[0]
    mac = bytes.fromhex(link['address'].replace(':', ''))
    xid = random.getrandbits(32)
    with socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x0800)) as s:
        s.bind((dev,0x0800));s.settimeout(5)
        def exchange(kind, extra):
            frame = struct.pack('!BBBBIHH4s4s4s4s16s64s128s',1,1,6,0,xid,0,0x8000,b'\0'*4,b'\0'*4,b'\0'*4,b'\0'*4,mac.ljust(16,b'\0'),b'\0'*64,b'\0'*128)
            payload=(frame+b'\x63\x82\x53\x63'+bytes([53,1,kind])+extra+b'\x37\x03\x01\x03\x06\xff').ljust(300,b'\0')
            udp=struct.pack('!HHHH',68,67,len(payload)+8,0)+payload
            ip=struct.pack('!BBHHHBBH4s4s',0x45,0,len(udp)+20,0,0,64,17,0,b'\0'*4,b'\xff'*4)
            total=sum(struct.unpack('!10H',ip));total=(total&65535)+(total>>16);total=(total&65535)+(total>>16)
            ip=ip[:10]+struct.pack('!H',~total&65535)+ip[12:]
            s.send(b'\xff'*6+mac+b'\x08\x00'+ip+udp)
            while True:
                packet=s.recv(4096)
                if len(packet)<42 or packet[12:14]!=b'\x08\x00' or packet[23]!=17:continue
                pos=14+(packet[14]&15)*4
                if len(packet)<pos+8 or struct.unpack_from('!HH',packet,pos)!=(67,68):continue
                data=packet[pos+8:]
                if len(data)<240 or struct.unpack_from('!I',data,4)[0]!=xid:continue
                opts={};i=240
                while i<len(data):
                    code=data[i];i+=1
                    if code==255:break
                    if code==0:continue
                    length=data[i];i+=1;opts[code]=data[i:i+length];i+=length
                if opts.get(53)==bytes([2 if kind==1 else 5]):return data[16:20],opts
        offered,opts=exchange(1,b'')
        addr,opts=exchange(3,b'\x32\x04'+offered+b'\x36\x04'+opts[54])
    return {'ip':socket.inet_ntoa(addr),'mask':socket.inet_ntoa(opts[1]),'gateway':socket.inet_ntoa(opts[3][:4]),'dns':socket.inet_ntoa(opts[6][:4])}


def xray_public_payload(target, name):
    binary='/opt/homenet-gateway/xray'
    config={'log':{'loglevel':'error'},'inbounds':[{'listen':'127.0.0.1','port':10809,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[{'protocol':'freedom'}]}
    with tempfile.NamedTemporaryFile(mode='w',suffix='.json') as f:
        json.dump(config,f);f.flush();subprocess.run([binary,'run','-test','-config',f.name],check=True,timeout=8)
        process=subprocess.Popen([binary,'run','-config',f.name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            time.sleep(.5)
            with socket.create_connection(('127.0.0.1',10809),timeout=8) as raw:
                def take(n):
                    d=b''
                    while len(d)<n:
                        b=raw.recv(n-len(d));assert b;d+=b
                    return d
                raw.sendall(b'\x05\x01\x00');assert take(2)==b'\x05\x00'
                raw.sendall(b'\x05\x01\x00\x01'+socket.inet_aton(target)+struct.pack('!H',443));r=take(4);assert r[:2]==b'\x05\x00'
                take(4 if r[3]==1 else 16 if r[3]==4 else take(1)[0]);take(2)
                with ssl.create_default_context().wrap_socket(raw,server_hostname=name) as tls:
                    tls.sendall(b'GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n');data=b''
                    while len(data)<65536:
                        chunk=tls.recv(4096)
                        if not chunk:break
                        data+=chunk
                    assert data.startswith(b'HTTP/1.1 200') and b'Example Domain' in data
                    print('XRAY_EXTERNAL_SOCKS_PAYLOAD',{'bytes':len(data),'tls':tls.version(),'sha256':hashlib.sha256(data).hexdigest()},flush=True)
        finally:
            process.terminate();process.wait(timeout=4)


def main():
    dev='hnnat';cmd('ip','link','set','lo','up');cmd('ip','link','set',dev,'up')
    lease=dhcp(dev);print('DHCP_ACK',json.dumps(lease),flush=True)
    assert lease['ip']=='10.0.2.15' and lease['gateway']=='10.0.2.2' and lease['dns']=='10.0.2.3'
    prefix=ipaddress.IPv4Network('0.0.0.0/'+lease['mask']).prefixlen
    assert cmd('ip','addr','add',lease['ip']+'/'+str(prefix),'dev',dev).returncode==0
    assert cmd('ip','route','add','default','via',lease['gateway'],'dev',dev).returncode==0
    cmd('ip','-br','address');cmd('ip','route');cmd('ip','-6','route');cmd('ip','rule')
    # The host provides DNS only via the designated virtual resolver. No private destination access.
    nft='table inet hn_nat_probe { chain output { type filter hook output priority 0; policy drop; oifname "lo" accept; ip daddr 10.0.2.3 udp dport 53 accept; ip daddr 10.0.2.3 tcp dport 53 accept; ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4 } drop; ip protocol tcp tcp dport 443 accept; }\n}'
    subprocess.run(['nft','-f','-'],input=nft,text=True,check=True,timeout=5)
    name='example.com';tx=random.getrandbits(16)
    query=struct.pack('!HHHHHH',tx,0x100,1,0,0,0)+b'\x07example\x03com\0\0\x01\0\x01'
    try:
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
            s.settimeout(6);s.sendto(query,(lease['dns'],53));data,peer=s.recvfrom(4096)
    except TimeoutError:
        print('DNS_PROXY_TIMEOUT; testing independent public TCP/TLS path',flush=True)
        with socket.create_connection(('1.1.1.1',443),timeout=8) as raw:
            print('TCP_CONNECTED',raw.getsockname(),raw.getpeername(),flush=True)
            with ssl.create_default_context().wrap_socket(raw,server_hostname='cloudflare-dns.com') as tls:
                tls.sendall(b'GET /dns-query?name=example.com&type=A HTTP/1.1\r\nHost: cloudflare-dns.com\r\nAccept: application/dns-json\r\nConnection: close\r\n\r\n')
                reply=b''
                while len(reply)<65536:
                    block=tls.recv(4096)
                    if not block:break
                    reply+=block
                assert b'HTTP/1.1 200' in reply and b'example.com' in reply and b'Answer' in reply
                print('HTTPS_DOH_PAYLOAD',{'bytes':len(reply),'sha256':hashlib.sha256(reply).hexdigest(),'tls':tls.version()},flush=True)
        cmd('ip','-s','link','show',dev)
        return
    assert peer==('10.0.2.3',53) and data[:2]==query[:2]
    count=struct.unpack_from('!H',data,6)[0];idx=len(query);addresses=[]
    for _ in range(count):
        while data[idx] and data[idx]&0xc0!=0xc0:idx+=1+data[idx]
        idx+=2 if data[idx]&0xc0==0xc0 else 1
        typ,cls,ttl,size=struct.unpack_from('!HHIH',data,idx);idx+=10
        if typ==1 and cls==1 and size==4:addresses.append(socket.inet_ntoa(data[idx:idx+4]))
        idx+=size
    print('DNS_RESPONSE',{'bytes':len(data),'answers':addresses},flush=True)
    target=next(a for a in addresses if ipaddress.ip_address(a).is_global)
    with socket.create_connection((target,443),timeout=8) as raw:
        print('TCP_CONNECTED',raw.getsockname(),raw.getpeername(),flush=True)
        with ssl.create_default_context().wrap_socket(raw,server_hostname=name) as tls:
            tls.sendall(b'GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n');data=b''
            while len(data)<65536:
                chunk=tls.recv(4096)
                if not chunk:break
                data+=chunk
            assert b'Example Domain' in data and data.startswith(b'HTTP/1.1 200')
            print('HTTPS_PAYLOAD',{'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'tls':tls.version()},flush=True)
    cmd('ip','-s','link','show',dev)
    xray_public_payload(target,name)


if __name__=='__main__':main()


