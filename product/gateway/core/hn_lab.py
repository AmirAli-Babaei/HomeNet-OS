"""Isolated lab around the core: three ISPs, one virtual internet, two LAN zones.

Only runs in the marked offline QEMU guest; every link is a veth pair."""
import json
import os
from pathlib import Path
import subprocess
import time
import uuid

from hn_core import cmd, stop
from hn_platform import LAB

GW, LAN, GUEST, NET = LAB.ns, 'hn_lan_client', 'hn_guest_client', 'hn_internet'
ISP = ['hn_isp1', 'hn_isp2', 'hn_isp3']
NAMES = [GW, *ISP, NET, LAN, GUEST]
OWNED = Path('/run/homenet-gateway-owned')
WORK = Path('/run/hn-lab')
ECHO4, ECHO6, DNS, VPN_IP, XRAY_EXIT = '198.18.9.10', 'fd42:6:9::10', '198.18.9.53', '198.18.8.1', '198.18.8.3'
DNS6 = 'fd42:6:9::53'
HERE = Path(__file__).resolve().parent

ECHO = '''import socket,sys,threading
def udp(a):
 s=socket.socket(socket.AF_INET6 if ':' in a else socket.AF_INET,socket.SOCK_DGRAM);s.bind((a,46000))
 while True:
  d,p=s.recvfrom(2048);s.sendto(p[0].encode(),p)
def tcp(a):
 s=socket.socket(socket.AF_INET6 if ':' in a else socket.AF_INET);s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind((a,46000));s.listen(64)
 while True:
  c,p=s.accept();threading.Thread(target=serve,args=(c,p),daemon=True).start()
def serve(c,p):
 with c:
  while (d:=c.recv(65536)):
   c.sendall(p[0].encode())
for a in sys.argv[1:]:
 threading.Thread(target=udp,args=(a,),daemon=True).start();threading.Thread(target=tcp,args=(a,),daemon=True).start()
threading.Event().wait()
'''
ASK = '''import socket,sys
kind,src,dst,port=sys.argv[1:5]
s=socket.socket(socket.AF_INET6 if ':' in dst else socket.AF_INET,socket.SOCK_DGRAM if kind=='udp' else socket.SOCK_STREAM)
s.settimeout(1.5);s.bind((src,0));s.connect((dst,int(port)));s.send(b'HomeNet');print(s.recv(2048).decode())
'''
LOOKUP = '''import socket,sys,os
src,server,name=sys.argv[1:4];i=os.urandom(2)
q=i+bytes.fromhex('01000001000000000000')+b''.join(bytes([len(x)])+x.encode() for x in name.split('.'))+b'\\0\\0\\1\\0\\1'
s=socket.socket(socket.AF_INET6 if ':' in server else socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(1.5);s.bind((src,0));s.sendto(q,(server,53))
r=s.recv(2048);assert r[:2]==i;n=int.from_bytes(r[6:8],'big')
print('RCODE%d'%(r[3]&15) if not n else '.'.join(map(str,r[-4:])))
'''
# REALITY borrows a real TLS 1.3 site. It opens several connections at once, which
# the single-client "openssl s_server" would serve one by one, seconds apart.
TLS = '''import socket,ssl,sys,threading
c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);c.minimum_version=ssl.TLSVersion.TLSv1_3;c.set_alpn_protocols(['h2']);c.load_cert_chain(sys.argv[2],sys.argv[3])
s=socket.create_server(('127.0.0.1',int(sys.argv[1])),backlog=64)
def serve(x):
 try:
  x.settimeout(15)
  with c.wrap_socket(x,server_side=True) as t:
   while t.recv(4096):pass
 except OSError:pass
while True:threading.Thread(target=serve,args=(s.accept()[0],),daemon=True).start()
'''


def guard():
    assert os.geteuid() == 0 and Path('/etc/homenet-gateway-lab').is_file()
    assert 'QEMU' in Path('/sys/class/dmi/id/sys_vendor').read_text()
    assert [r['ifname'] for r in json.loads(cmd('ip', '-j', 'link'))] == ['lo']
    assert not cmd('ip', '-4', 'route', 'show', 'default').strip() and not cmd('ip', '-6', 'route', 'show', 'default').strip()


class Lab:
    def __init__(self):
        self.processes, self.created = [], []

    def reclaim(self):
        """Remove only namespaces recorded by an earlier run of this lab."""
        if OWNED.exists():
            owned = OWNED.read_text().split()
            assert set(owned) <= set(NAMES)
            present = {x.split()[0] for x in cmd('ip', 'netns', 'list').splitlines() if x}
            assert present <= set(owned)
            for ns in present:
                for pid in cmd('ip', 'netns', 'pids', ns).split():
                    os.kill(int(pid), 9)
                cmd('ip', 'netns', 'del', ns)
            OWNED.unlink()

    def spawn(self, ns, *args, **kw):
        kw = {'stdout': subprocess.DEVNULL, 'stderr': subprocess.DEVNULL, **kw}
        p = subprocess.Popen(['ip', 'netns', 'exec', ns, *map(str, args)], **kw)
        self.processes.append(p)
        return p

    def pair(self, a, adev, b, bdev, *addresses):
        cmd('ip', 'link', 'add', adev, 'netns', a, 'type', 'veth', 'peer', 'name', bdev, 'netns', b)
        for ns, dev, values in ((a, adev, addresses[0]), (b, bdev, addresses[1])):
            for v in values:
                cmd('ip', 'address', 'add', v, 'dev', dev, *(['nodad'] if ':' in v else []), ns=ns)
            cmd('ip', 'link', 'set', dev, 'up', ns=ns)

    def start(self):
        guard()
        self.reclaim()
        assert not cmd('ip', 'netns', 'list').strip()
        WORK.mkdir(mode=0o700, exist_ok=True)
        for n in NAMES:
            cmd('ip', 'netns', 'add', n)
            self.created.append(n)
            OWNED.write_text('\n'.join(self.created) + '\n')
            cmd('ip', 'link', 'set', 'lo', 'up', ns=n)
            # Duplicate detection would hold back IPv6 for the first seconds of each run.
            cmd('sysctl', '-qw', 'net.ipv6.conf.all.accept_dad=0', 'net.ipv6.conf.default.accept_dad=0', ns=n)
        for z, ns, dev, hosts in ((LAB.zones[0], LAN, 'hncli', (10, 11, 50)), (LAB.zones[1], GUEST, 'hngst', (10,))):
            base4, base6 = z.gw4.rsplit('.', 1)[0], z.gw6[:-1]
            self.pair(GW, z.dev, ns, dev, [z.gw4 + '/24', z.gw6 + '/64'], [f'{base4}.{h}/24' for h in hosts] + [f'{base6}{h}/64' for h in hosts])
            cmd('ip', 'route', 'add', 'default', 'via', z.gw4, ns=ns)
            cmd('ip', '-6', 'route', 'add', 'default', 'via', z.gw6, ns=ns)
        for a in (ECHO4, DNS, VPN_IP, XRAY_EXIT):
            cmd('ip', 'address', 'add', a + '/32', 'dev', 'lo', ns=NET)
        for a in (ECHO6, DNS6):
            cmd('ip', 'address', 'add', a + '/128', 'dev', 'lo', 'nodad', ns=NET)
        for i, (ns, w) in enumerate(zip(ISP, LAB.wans), 1):
            self.pair(GW, w.dev, ns, f'hnu{i}', [w.addr4 + '/24', w.addr6 + '/64'], [w.via4 + '/24', w.via6 + '/64'])
            self.pair(ns, f'hni{i}', NET, f'hnx{i}', [f'198.18.{i}.1/30', f'fd42:6:f{i}::1/64'], [f'198.18.{i}.2/30', f'fd42:6:f{i}::2/64'])
            cmd('sysctl', '-qw', 'net.ipv4.ip_forward=1', 'net.ipv6.conf.all.forwarding=1', ns=ns)
            cmd('ip', 'route', 'add', 'default', 'via', f'198.18.{i}.2', ns=ns)
            cmd('ip', '-6', 'route', 'add', 'default', 'via', f'fd42:6:f{i}::2', ns=ns)
            cmd('ip', 'route', 'add', w.addr4.rsplit('.', 1)[0] + '.0/24', 'via', f'198.18.{i}.1', ns=NET)
            cmd('ip', '-6', 'route', 'add', w.addr6[:-1] + '/64', 'via', f'fd42:6:f{i}::1', ns=NET)
        self.spawn(NET, 'python3', '-u', '-c', ECHO, ECHO4, ECHO6)
        self.dnslog = WORK / 'dns.log'
        self.dnslog.write_text('')
        self.resolver()
        self.speed = []
        self.speed_servers()
        time.sleep(.3)

    def resolver(self, root=True):
        """The internet's DNS server. The health probe asks for the root name servers and accepts
        only NOERROR; without root this server answers that question with an error."""
        stop(getattr(self, 'dns', None))
        self.dns = self.spawn(NET, 'dnsmasq', '--keep-in-foreground', '--conf-file=/dev/null', '--no-resolv', '--no-hosts', '--bind-interfaces', '--user=root',
                   f'--listen-address={DNS}', f'--listen-address={DNS6}', f'--address=/gateway.lab/{ECHO4}', f'--host-record=vpn.lab.test,{VPN_IP}', '--address=/ads.lab/198.18.9.66', '--address=/rebind.lab/10.200.0.10',
                   '--txt-record=big.lab,' + ','.join([str(i) * 200 for i in range(8)]),
                   # Like a real server: an absent AAAA is "no data", neither REFUSED nor NXDOMAIN.
                   '--local=/vpn.lab.test/',
                   *(['--dns-rr=.,2,00'] if root else []),
                   '--log-queries', f'--log-facility={self.dnslog}', f'--pid-file={WORK}/dns.pid')

    def speed_servers(self):
        """Fresh iperf3 servers: one stays busy after a client is cut off by policy."""
        for p in self.speed:
            stop(p)
        self.speed = [self.spawn(NET, 'iperf3', '-s', '-B', ECHO4, '-p', port) for port in (5201, 5202)]
        time.sleep(.3)

    # -- VPN servers ------------------------------------------------------
    def wireguard(self, i):
        """Create a WireGuard server and return the client's wg-quick file."""
        client, server = (cmd('wg', 'genkey').strip() for _ in range(2))
        psk = cmd('wg', 'genpsk').strip()
        pub = lambda k: cmd('wg', 'pubkey', input=k + '\n').strip()
        dev = f'hnsw{i}'
        for n, v in (('key', server), ('psk', psk)):
            (WORK / f'{dev}.{n}').write_text(v)
        cmd('ip', 'link', 'add', dev, 'type', 'wireguard', ns=NET)
        cmd('wg', 'set', dev, 'private-key', WORK / f'{dev}.key', 'listen-port', 51820 + i, 'peer', pub(client), 'preshared-key', WORK / f'{dev}.psk',
            'allowed-ips', f'10.250.{i}.2/32,fd42:6:25{i}::2/128', ns=NET)
        cmd('ip', 'address', 'add', f'10.250.{i}.1/24', 'dev', dev, ns=NET)
        cmd('ip', 'address', 'add', f'fd42:6:25{i}::1/64', 'dev', dev, 'nodad', ns=NET)
        cmd('ip', 'link', 'set', dev, 'up', ns=NET)
        return (f'[Interface]\nPrivateKey = {client}\nAddress = 10.250.{i}.2/32, fd42:6:25{i}::2/128\nDNS = {DNS}\n\n'
                f'[Peer]\nPublicKey = {pub(server)}\nPresharedKey = {psk}\nAllowedIPs = 0.0.0.0/0, ::/0\nEndpoint = vpn.lab.test:{51820 + i}\n')

    def xray(self, i, transport):
        """Create a VLESS/REALITY server and return the client's vless:// link."""
        binary = HERE / 'xray'
        fields = dict(x.split(': ', 1) for x in cmd(binary, 'x25519').splitlines() if ': ' in x)
        private = next(v for k, v in fields.items() if k.lower().startswith('private'))
        public = next(v for k, v in fields.items() if k.lower().startswith(('password', 'public')))
        ident, short = str(uuid.uuid4()), '1234567890abcdef'
        cert, tls = WORK / 'cert.pem', 8440
        if not cert.exists():
            cmd('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', 2, '-subj', '/CN=lab.invalid', '-addext', 'subjectAltName=DNS:lab.invalid',
                '-keyout', WORK / 'key.pem', '-out', cert)
        if not any(TLS in p.args for p in self.processes):
            self.spawn(NET, 'python3', '-c', TLS, tls, cert, WORK / 'key.pem')
            time.sleep(.4)
        flow = 'xtls-rprx-vision' if transport == 'raw' else ''
        stream = {'network': transport, 'security': 'reality', 'sockopt': {'tcpMptcp': True},
                  'realitySettings': {'target': f'127.0.0.1:{tls}', 'serverNames': ['lab.invalid'], 'privateKey': private, 'shortIds': [short]}}
        if transport == 'xhttp':
            stream['xhttpSettings'] = {'path': '/homenet'}
        config = {'log': {'loglevel': 'warning'},
                  'inbounds': [{'listen': VPN_IP, 'port': 8443 + i, 'protocol': 'vless', 'settings': {'clients': [{'id': ident, 'flow': flow}], 'decryption': 'none'}, 'streamSettings': stream}],
                  # Xray refuses private targets from VLESS by default; open only the lab hosts.
                  'outbounds': [{'protocol': 'freedom', 'sendThrough': XRAY_EXIT, 'settings': {'finalRules': [{'action': 'allow', 'ip': [ECHO4 + '/32', DNS + '/32']}]}}]}
        file = WORK / f'xray{i}.json'
        file.write_text(json.dumps(config))
        cmd('sysctl', '-qw', 'net.mptcp.enabled=1', ns=NET)
        cmd('ip', 'mptcp', 'limits', 'set', 'subflows', 8, 'add_addr_accepted', 8, ns=NET)
        self.spawn(NET, binary, 'run', '-config', file, stdout=(WORK / f'xray{i}.log').open('w'), stderr=subprocess.STDOUT)
        query = f'type={"tcp" if transport == "raw" else transport}&security=reality&sni=lab.invalid&fp=chrome&pbk={public}&sid={short}&spx=%2F'
        query += f'&flow={flow}' if flow else '&path=%2Fhomenet'
        return f'vless://{ident}@vpn.lab.test:{8443 + i}?{query}#lab{i}'

    # -- faults and shaping ----------------------------------------------
    def outage(self, i, on, fam=None):
        """Break the ISP beyond its first hop: links stay up, nothing crosses. fam: only IPv4 or only IPv6."""
        rule = '' if fam is None else f'meta nfproto ipv{fam} drop; '
        ns = ISP[i - 1]
        cmd('nft', 'delete', 'table', 'inet', 'hn_fault', ns=ns, check=False)
        if on:
            cmd('nft', '-f', '-', ns=ns, input='table inet hn_fault { chain f { type filter hook forward priority 0; policy ' + ('accept; ' + rule if rule else 'drop; ') + '}\n}\n')

    def netem(self, i, *args):
        for dev in (f'hnu{i}', f'hni{i}'):
            cmd('tc', 'qdisc', 'del', 'dev', dev, 'root', ns=ISP[i - 1], check=False)
            if args:
                cmd('tc', 'qdisc', 'add', 'dev', dev, 'root', *args, ns=ISP[i - 1])

    # -- client probes ----------------------------------------------------
    def ask(self, src='10.200.0.10', dst=None, kind='udp', port=46000, ns=LAN):
        dst = dst or (ECHO6 if ':' in src else ECHO4)
        p = cmd('python3', '-c', ASK, kind, src, dst, port, ns=ns, check=False, timeout=20)  # the probe gives up long before; this is for a slow host
        return p.stdout.strip() if p.returncode == 0 else None

    def lookup(self, name='gateway.lab', src='10.200.0.10', server='10.200.0.1', ns=LAN):
        p = cmd('python3', '-c', LOOKUP, src, server, name, ns=ns, check=False, timeout=20)  # the probe gives up long before; this is for a slow host
        return p.stdout.strip() if p.returncode == 0 else None

    def iperf(self, src='10.200.0.10', seconds=3, down=True, extra=(), port=5201):
        # Only whole blocks are counted. The default of 128 KiB is a sixth of what 2 Mbit/s carries in 3 s.
        p = cmd('iperf3', '-c', ECHO4, '-B', src, '-p', port, *([] if '-l' in extra else ['-l', '8K']), *(['-t', seconds] if '-n' not in extra else []), *(['-R'] if down else []), *extra, '-J', ns=LAN, check=False, timeout=seconds + 15)
        r = json.loads(p.stdout)
        assert 'sum_received' in r.get('end', {}), r.get('error')
        return r['end']['sum_received']['bits_per_second'] / 1000

    def close(self):
        for p in self.processes:
            stop(p)
        for ns in reversed(self.created):
            cmd('ip', 'netns', 'del', ns, check=False)
        if not cmd('ip', 'netns', 'list').strip():
            OWNED.unlink(missing_ok=True)
