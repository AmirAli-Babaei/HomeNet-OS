"""The userspace multipath transport on a 4.19 kernel without MPTCP: real packets over three uplinks. SIMULATED links.

    sh lab/kernel419/lab.sh multipath [check...]

Three things recover, and each is timed on its own: a path (bytes on that link again), the session (paths > 0), and the
application (the longest time in which it received nothing)."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

import qualify419  # noqa: F401  moves the core onto xtables
import qualify
from hn_core import cmd, stop
from hn_lab import DNS, ECHO4, GW, LAB, NET, Lab
from qualify_bonding import CLIENT, SERVER
from test_multipath import certificates

KBIT, CERTS, STATUS = (6000, 4000, 2000), Path('/run/hn-multipath'), 46700
DEVICES = ['hnw1', 'hnw2', 'hnw3']
checks = []


def check(fn):
    checks.append(fn)
    return fn


class World:
    """Client in the gateway's namespace, server on the lab's internet."""
    def __init__(self, lab):
        self.lab, self.n, self.client, self.server = lab, 0, None, None
        CERTS.mkdir(mode=0o700, exist_ok=True)
        self.prints = certificates(CERTS, 'server', 'home')
        lab.spawn(NET, 'python3', '-u', '-c', SERVER, ECHO4)

    def tls(self, name):
        return {'security': 'tls', 'certificate': f'{CERTS}/{name}.crt', 'key': f'{CERTS}/{name}.key', 'authority': f'{CERTS}/ca.crt'}

    def process(self, ns, role, config):
        self.n += 1
        f = CERTS / f'{role}{self.n}.json'
        f.write_text(json.dumps(config))
        p = self.lab.spawn(ns, 'python3', '-u', 'hn_multipath.py', role, f, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        line = p.stdout.readline()
        assert line.startswith('HN_MULTIPATH_READY'), line + (p.stdout.read() if p.poll() is not None else '')
        return p

    def serve(self, listen=ECHO4, target=46500, security=None, **kw):
        stop(self.server)
        clients = {'home': [self.prints['home']]} if not security else {'home': ['10.99.1.2', '10.99.2.2', '10.99.3.2']}
        self.server = self.process(NET, 'server', {**(security or self.tls('server')), 'listen': {'host': listen, 'port': 46600}, 'target': {'host': ECHO4 if target == 46500 else '127.0.0.1', 'port': target}, 'clients': clients,
                                                   'status': {'host': '127.0.0.1', 'port': STATUS}, **kw})

    def dial(self, devices=DEVICES, servers=((ECHO4, 46600),), security=None, port=46500):
        stop(self.client)
        own = {'serverFingerprint': self.prints['server']} if not security else {}
        self.client = self.process(GW, 'client', {**(security or self.tls('home')), **own, 'listen': {'host': '127.0.0.1', 'port': port}, 'status': {'host': '127.0.0.1', 'port': STATUS},
                                                  'paths': [{'device': d, 'servers': [{'host': h, 'port': p} for h, p in servers]} for d in devices]})

    def status(self, ns=GW):
        out = cmd('python3', '-c', f"import socket;s=socket.create_connection(('127.0.0.1',{STATUS}),3);print(s.makefile().read())", ns=ns, check=False).stdout
        return json.loads(out) if out.strip() else {'counters': {}, 'paths': None, 'sessions': None}

    def lines(self, rates=KBIT, delay=(10, 10, 10), loss=(0, 0, 0)):
        for i, (k, d, p) in enumerate(zip(rates, delay, loss), 1):
            self.line(i, k, d, p)

    def line(self, i, kbit, delay=10, loss=0):
        self.lab.netem(i, 'netem', 'delay', f'{delay}ms', 'limit', max(12, kbit // 100), 'rate', f'{kbit}kbit', *(['loss', f'{loss}%'] if loss else []))

    def carried(self):
        rows = {r['ifname']: r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', ns=GW)) if 'stats64' in r}
        return [rows[d]['rx']['bytes'] for d in DEVICES]

    def stream(self, seconds, events=(), tick=None):
        """One download of numbered blocks. events: (second, function). Returns the client's report with marks."""
        run = subprocess.Popen(['ip', 'netns', 'exec', GW, 'python3', '-c', CLIENT, '127.0.0.1', '127.0.0.1', str(seconds)], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        start, todo, rows = time.monotonic(), sorted(events, key=lambda x: x[0]), [(0, self.carried())]
        while run.poll() is None and time.monotonic() - start < seconds + 60:
            while todo and time.monotonic() - start >= todo[0][0]:
                todo.pop(0)[1]()
            if tick:
                tick()
            time.sleep(.25)
            rows.append((round(time.monotonic() - start, 2), self.carried()))
        run.kill()
        text = run.communicate(timeout=5)[0]
        out = json.loads(text) if text.strip() else {'reset': True, 'intact': None, 'longestGapSeconds': None, 'kbitPerSecond': [], 'atSecond': rows[-1][0]}
        middle = out['kbitPerSecond'][3:seconds - 1]
        out['kbit'] = round(sum(middle) / max(1, len(middle)))
        out['rows'] = rows
        return out

    @staticmethod
    def bytes(out, link, a, b):
        """What link (0 to 2) carried between two seconds."""
        at = lambda t: min(out['rows'], key=lambda r: abs(r[0] - t))[1][link]
        return at(b) - at(a)

    @staticmethod
    def back(out, link, since, least=30000):
        """Seconds from this moment until the link had carried something worth the name."""
        base = min((r for r in out['rows'] if r[0] >= since), default=out['rows'][-1])
        return next((round(t - since, 1) for t, c in out['rows'] if t >= since and c[link] - base[1][link] >= least), None)


def brief(out):
    return {k: out.get(k) for k in ('intact', 'reset', 'kbit', 'longestGapSeconds', 'megabytes') if out.get(k) is not None}


@check
def three_links_with_the_core(w):
    """The core runs meanwhile, with its firewall and its routing. The rates add up; each path takes its share."""
    with tempfile.TemporaryDirectory(dir='/run') as d:
        core = qualify.Core(state=Path(d))
        core.start()
        b = qualify.Bench(core, w.lab)
        try:
            assert b.until(lambda: core.alive == [1, 2, 3]), core.rtt
            w.lines()
            w.serve()
            w.dial(['hnw1'])
            best = w.stream(10, tick=core.tick)
            w.dial()
            every = w.stream(14, tick=core.tick)
        finally:
            core.close()
            stop(w.client)
    out = {'best': brief(best), 'together': brief(every), 'ofSum': round(every['kbit'] / sum(KBIT), 2), 'perLink': [w.bytes(every, i, 0, 14) for i in range(3)]}
    assert best['intact'] and every['intact'], out
    assert best['kbit'] < 1.1 * KBIT[0] and w.bytes(best, 1, 0, 10) + w.bytes(best, 2, 0, 10) < 100000, ('control: one link is one link', out)
    assert every['kbit'] > 1.3 * best['kbit'] and all(x > 100000 for x in out['perLink']), out
    return out


@check
def paths_cut_one_two_and_back(w):
    """The first, the second, the third, then two at once; they come back one after the other."""
    cut = lambda i, on: lambda: w.lab.outage(i, on)
    out = {}
    w.dial()
    for i in (1, 2, 3):
        r = w.stream(20, [(5, cut(i, True)), (12, cut(i, False))])
        out[f'cut{i}'] = {**brief(r), 'pathBackAfterSeconds': w.back(r, i - 1, 12)}
        assert w.bytes(r, i - 1, 7, 11) < 50000, ('control: it was cut', out)
        assert r['intact'] and r['longestGapSeconds'] < 5 and out[f'cut{i}']['pathBackAfterSeconds'] is not None, out
    r = w.stream(30, [(5, cut(1, True)), (5, cut(2, True)), (13, cut(2, False)), (20, cut(1, False))])
    out['twoAtOnce'] = {**brief(r), 'pathBackAfterSeconds': [w.back(r, 0, 20), w.back(r, 1, 13)], 'onTheLastOneBytes': w.bytes(r, 2, 7, 12)}
    assert r['intact'] and r['longestGapSeconds'] < 6 and None not in out['twoAtOnce']['pathBackAfterSeconds'], out
    r = w.stream(26, [(5, lambda: [w.lab.outage(i, True) for i in (1, 2, 3)]), (12, lambda: [w.lab.outage(i, False) for i in (1, 2, 3)])])
    out['allSevenSeconds'] = brief(r)
    assert r['intact'], out
    return out


@check
def damaged_paths_hold_up_nobody(w):
    """Loss, a long way and a line that shrinks: not slower than the best line by itself."""
    out = {}
    w.dial(['hnw1'])
    alone = w.stream(10)
    w.dial()
    for name, before, events in (('loss2percentOnTwo', {'loss': (0, 2, 0)}, []), ('delay200msOnThree', {'delay': (10, 10, 200)}, []),
                                 ('twoFallsTo300kbit', {}, [(5, lambda: w.line(2, 300))])):
        w.lines(**before)
        r = w.stream(16, events)
        out[name] = brief(r)
        assert r['intact'] and r['longestGapSeconds'] < 4 and r['kbit'] > .8 * alone['kbit'], (out, alone['kbit'])
    w.lines()
    out['bestAlone'] = alone['kbit']
    return out


@check
def restart_of_either_end(w):
    """A session does not survive the end of a process: its application gets a reset, and the next connection works."""
    out = {}
    w.dial()
    for name, again in (('server', lambda: w.serve()), ('client', lambda: w.dial())):
        r = w.stream(15, [(5, again)])
        out[name] = {**brief(r), 'resetAfterSeconds': r.get('atSecond') and round(r['atSecond'] - 5, 1)}
        assert r.get('reset') and out[name]['resetAfterSeconds'] < 6, ('half a stream must not look like a whole one', out)
        r = w.stream(6)
        out[name]['next'] = brief(r)
        assert r['intact'] and r['kbit'] > 1000, out
    return out


@check
def address_and_port_change(w):
    """The provider gives the uplink a new address; then the server's port mapping changes. The session goes on."""
    old, new = LAB.wans[0].addr4, LAB.wans[0].addr4.rsplit('.', 1)[0] + '.77'
    nat = lambda text: cmd('nft', '-f', '-', ns=NET, input=text)
    mapping = lambda port: 'table ip hn_map\ndelete table ip hn_map\ntable ip hn_map { chain p { type nat hook prerouting priority -100; policy accept; tcp dport %d dnat to %s:46600\n}\nchain f { type filter hook input priority 0; policy accept; tcp dport { 46601, 46602 } ct status dnat accept\n tcp dport 46600 ct original proto-dst != %d drop\n}\n}\n' % (port, ECHO4, port)
    nat(mapping(46601))
    try:
        w.dial(servers=((ECHO4, 46601), (ECHO4, 46602)))

        def readdress():
            # In this order: with the first address of a network the kernel removes the others of it as well.
            cmd('ip', 'address', 'del', old + '/24', 'dev', 'hnw1', ns=GW)
            cmd('ip', 'address', 'add', new + '/24', 'dev', 'hnw1', ns=GW)
            cmd('ip', 'route', 'replace', 'default', 'via', LAB.wans[0].via4, 'dev', 'hnw1', 'metric', 101, ns=GW)
        r = w.stream(22, [(5, readdress), (13, lambda: nat(mapping(46602)))])
        out = {**brief(r), 'firstLinkAfterNewAddress': w.bytes(r, 0, 9, 12), 'afterNewPort': [w.bytes(r, i, 17, 21) for i in range(3)], 'counters': w.status()['counters']}
        assert r['intact'] and r['longestGapSeconds'] < 8 and out['firstLinkAfterNewAddress'] > 30000 and sum(out['afterNewPort']) > 300000, out
        return out
    finally:
        cmd('nft', 'delete', 'table', 'ip', 'hn_map', ns=NET, check=False)
        cmd('ip', 'address', 'del', new + '/24', 'dev', 'hnw1', ns=GW, check=False)
        cmd('ip', 'address', 'add', old + '/24', 'dev', 'hnw1', ns=GW, check=False)
        cmd('ip', 'route', 'replace', 'default', 'via', LAB.wans[0].via4, 'dev', 'hnw1', 'metric', 101, ns=GW, check=False)


@check
def inside_wireguard(w):
    """The paths run in one WireGuard tunnel per uplink. Nothing of the stream is on the line outside of them."""
    security = {'security': 'tunnel'}
    for i in (1, 2, 3):
        keys = [cmd('wg', 'genkey').strip() for _ in range(2)]
        public = [cmd('wg', 'pubkey', input=k + '\n').strip() for k in keys]
        for n, (ns, k) in enumerate(((GW, keys[0]), (NET, keys[1]))):
            f = CERTS / f'wg{i}{n}'
            f.write_text(k)
            cmd('ip', 'link', 'add', f'hnmp{i}', 'type', 'wireguard', ns=ns)
            peer = ['endpoint', f'198.18.{i}.2:{51900 + i}', 'allowed-ips', f'10.99.{i}.1/32'] if ns == GW else ['allowed-ips', f'10.99.{i}.2/32']
            cmd('wg', 'set', f'hnmp{i}', 'private-key', f, *(['listen-port', 51900 + i] if ns == NET else []), 'peer', public[1 - n], *peer, ns=ns)
            cmd('ip', 'address', 'add', f'10.99.{i}.{2 - n}/24', 'dev', f'hnmp{i}', ns=ns)
            cmd('ip', 'link', 'set', f'hnmp{i}', 'up', ns=ns)
        cmd('ip', 'route', 'replace', f'198.18.{i}.2/32', 'via', LAB.wans[i - 1].via4, 'dev', f'hnw{i}', ns=GW)
    # One server, one address: each tunnel leads to it.
    cmd('ip', 'address', 'add', '10.99.0.1/32', 'dev', 'lo', ns=NET)
    for i in (1, 2, 3):
        cmd('wg', 'set', f'hnmp{i}', 'peer', cmd('wg', 'show', f'hnmp{i}', 'peers', ns=GW).strip(), 'allowed-ips', f'10.99.{i}.1/32,10.99.0.1/32', ns=GW)
        cmd('ip', 'route', 'add', '10.99.0.1/32', 'dev', f'hnmp{i}', 'metric', i, ns=GW)
    w.serve('10.99.0.1', security=security)
    w.dial([f'hnmp{i}' for i in (1, 2, 3)], ((('10.99.0.1', 46600)),), security)
    ears = [subprocess.Popen(['ip', 'netns', 'exec', GW, 'tcpdump', '-nn', '-l', '-i', d, 'tcp'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True) for d in DEVICES]
    time.sleep(1)
    r = w.stream(18, [(6, lambda: w.lab.outage(1, True)), (12, lambda: w.lab.outage(1, False))])
    # Proof that each ear hears: one plain attempt per uplink, to a port that nobody serves.
    for d in DEVICES:
        cmd('python3', '-c', "import socket,sys;s=socket.socket();s.settimeout(1);s.setsockopt(1,25,sys.argv[1].encode());s.connect_ex((sys.argv[2],9))", d, ECHO4, ns=GW)
    rows = [qualify.captured(e) for e in ears]
    assert all(any(f'{ECHO4}.9' in x for x in r) for r in rows), ('control: an ear is deaf', rows)
    seen = [x for r in rows for x in r if f'{ECHO4}.9' not in x]
    out = {**brief(r), 'tcpSeenOutside': seen[:6], 'perLink': [w.bytes(r, i, 0, 18) for i in range(3)]}
    assert r['intact'] and r['longestGapSeconds'] < 6 and all(x > 100000 for x in out['perLink']) and not seen, out
    return out


PINGS = '''import json,socket,struct,sys,time
kind,src,dst,n=sys.argv[1:5];n=int(n);got={};sent={}
six=':' in dst
if kind=='icmp':s=socket.socket(socket.AF_INET6 if six else socket.AF_INET,socket.SOCK_RAW,58 if six else 1)
else:s=socket.socket(socket.AF_INET6 if six else socket.AF_INET,socket.SOCK_DGRAM)
s.bind((src,0));s.setblocking(False)
def csum(b):
 t=sum(struct.unpack('!%dH'%(len(b)//2),b));t=(t>>16)+(t&65535);return ~(t+(t>>16))&65535
end=time.monotonic()+n*.05+4;i=0
while time.monotonic()<end and len(got)<n:
 now=time.monotonic()
 if i<n and now>=end-4-n*.05+i*.05:
  body=struct.pack('!I',i)+b'x'*(1200 if kind=='big' else 60)
  if kind=='icmp':
   h=lambda c:struct.pack('!BBHHH',128 if six else 8,0,c,777,i&65535);body=h(0 if six else csum(h(0)+body))+body
  sent[i]=now
  try:s.sendto(body,(dst,0 if kind=='icmp' else 46000))
  except OSError:pass
  i+=1
 try:
  d=s.recv(4096)
  if kind=='icmp':
   d=d if six else d[20:]
   if d[0]!=(129 if six else 0) or d[4:6]!=struct.pack('!H',777):continue
   k=struct.unpack('!I',d[8:12])[0]
  else:k=struct.unpack('!I',d[:4])[0]
  got.setdefault(k,(time.monotonic()-sent[k])*1000)
 except BlockingIOError:time.sleep(.002)
v=sorted(got.values())or[-1]
print(json.dumps({'sent':n,'answered':len(got),'medianMs':round(v[len(v)//2]),'maxMs':round(v[-1])}))
'''
UDP_ECHO = '''import socket,sys,threading
def f(a):
 s=socket.socket(socket.AF_INET6 if ':' in a else socket.AF_INET,socket.SOCK_DGRAM);s.bind((a,46000))
 while True:d,x=s.recvfrom(4096);s.sendto(d,x)
for a in sys.argv[2:]:threading.Thread(target=f,args=(a,),daemon=True).start()
f(sys.argv[1])
'''


@check
def ip_packets_through_the_stream(w):
    """hn_tun: UDP, large UDP, DNS, ICMP and IPv6 in the stream. And what that costs, measured and not hidden."""
    assert cmd('python3', '-c', "import socket;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(2);s.connect(('127.0.0.1',46500));s.send(b'x');print(s.recv(9))", ns=GW, check=False).returncode, 'the stream itself takes no UDP'
    def ready(ns, *args):
        log = Path(f'/run/hntun-{ns}.log')
        run = w.lab.spawn(ns, 'python3', 'hn_tun.py', *args, stdout=log.open('w'), stderr=subprocess.STDOUT)
        end = time.monotonic() + 20
        while 'HN_TUN_READY' not in log.read_text():
            assert run.poll() is None and time.monotonic() < end, log.read_text()[-600:]
            time.sleep(.2)
        return run
    cmd('modprobe', 'tun')
    ready(NET, 'server', 'hntun', '127.0.0.1', 46510)
    w.serve(target=46510)
    w.dial(port=46510)
    tun = ready(GW, 'client', 'hntun', 46510)
    for ns, n in ((GW, 2), (NET, 1)):
        cmd('ip', 'address', 'add', f'10.77.0.{n}/24', 'dev', 'hntun', ns=ns)
        cmd('ip', 'address', 'add', f'fd77::{n}/64', 'dev', 'hntun', 'nodad', ns=ns)
        cmd('ip', 'link', 'set', 'hntun', 'mtu', 1400, 'up', ns=ns)
    cmd('ip', 'route', 'add', DNS + '/32', 'dev', 'hntun', 'src', '10.77.0.2', ns=GW)
    w.lab.spawn(NET, 'python3', '-c', UDP_ECHO, '10.77.0.1', 'fd77::1')
    w.lab.spawn(NET, 'iperf3', '-s', '-B', '10.77.0.1', '-p', 5301)
    time.sleep(1)
    ask = lambda kind, six=False, n=60: json.loads(cmd('python3', '-c', PINGS, kind, 'fd77::2' if six else '10.77.0.2', 'fd77::1' if six else '10.77.0.1', n, ns=GW))
    out = {'udp4': ask('udp'), 'udp6': ask('udp', True), 'udp1200Bytes': ask('big'), 'icmp4': ask('icmp'), 'icmp6': ask('icmp', True)}
    assert all(r['answered'] >= .95 * r['sent'] for r in out.values()), out
    out['dns'] = w.lab.lookup(src='10.77.0.2', server=DNS, ns=GW)
    assert out['dns'], out
    p = subprocess.Popen(['ip', 'netns', 'exec', GW, 'python3', '-c', PINGS, 'udp', '10.77.0.2', '10.77.0.1', '240'], stdout=subprocess.PIPE, text=True)
    time.sleep(3)
    w.lab.outage(1, True)
    out['udpWhileThePathDies'] = json.loads(p.communicate(timeout=40)[0])
    w.lab.outage(1, False)
    assert out['udpWhileThePathDies']['answered'] >= .9 * 240, out
    time.sleep(3)
    r = json.loads(cmd('iperf3', '-c', '10.77.0.1', '-B', '10.77.0.2', '-p', 5301, '-t', 12, '-O', 3, '-R', '-J', ns=GW, timeout=60))
    out['tcpInsideKbit'] = round(r['end']['sum_received']['bits_per_second'] / 1000)
    assert out['tcpInsideKbit'] > 1000, out
    stop(tun)
    return out


def main():
    wanted, lab, passed, failed = sys.argv[1:], Lab(), 0, []
    todo = [f for f in checks if not wanted or f.__name__ in wanted]
    assert todo, 'no such check'
    try:
        lab.start()
        assert cmd('sysctl', '-n', 'net.mptcp.enabled', check=False).returncode, 'control: this kernel has no MPTCP'
        w = World(lab)
        for f in todo:
            began = time.monotonic()
            try:
                for i in (1, 2, 3):
                    lab.outage(i, False)
                if f is not three_links_with_the_core:
                    # Without the core: a socket bound to an uplink needs a route there.
                    for i, x in enumerate(LAB.wans, 1):
                        cmd('ip', 'route', 'replace', 'default', 'via', x.via4, 'dev', x.dev, 'metric', 100 + i, ns=GW)
                    w.lines()
                    w.serve()
                row = {'name': f.__name__, 'status': 'PASS', 'evidence': f(w)}
                passed += 1
            except Exception as e:  # noqa: BLE001  the next check still has something to say
                row = {'name': f.__name__, 'status': 'FAIL', 'error': f'{type(e).__name__}: {e}'[:1800]}
                failed.append(f.__name__)
            print('HN_TEST', json.dumps({**row, 'seconds': round(time.monotonic() - began)}), flush=True)
    finally:
        lab.close()
    print('HN_RESULT', json.dumps({'passed': passed, 'failed': failed}), flush=True)


if __name__ == '__main__':
    main()
