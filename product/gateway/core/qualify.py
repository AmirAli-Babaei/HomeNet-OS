"""Packet-level qualification of the core. Every denial has a positive control."""
import copy
import dataclasses
import datetime
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback

import hn_core
from hn_core import Core, cmd
from hn_lab import DNS, ECHO, ECHO4, ECHO6, GUEST, GW, ISP, LAN, NET, XRAY_EXIT, Lab

results = []
W1, W2, W3 = '10.101.1.1', '10.102.1.1', '10.103.1.1'
A, B, C6, D6 = '10.200.0.10', '10.200.0.11', 'fd42:6:200::10', 'fd42:6:200::11'


def device(i, host, **kw):
    return {'id': i, 'name': f'dev{i}', 'ipv4': f'10.200.0.{host}', 'ipv6': f'fd42:6:200::{host}', 'group': None, 'downKbit': 0, 'upKbit': 0,
            'dailyBytes': 0, 'monthlyBytes': 0, 'hours': [0, 24], 'blocked': False, **kw}


def group(i, **kw):
    return {'id': i, 'name': f'group{i}', 'downKbit': 0, 'upKbit': 0, 'dailyBytes': 0, 'monthlyBytes': 0, **kw}


def rule(dev, action, wan=None, tunnels=(), protocol=None, port=None):
    return {'device': dev, 'action': action, 'wan': wan, 'tunnels': list(tunnels), 'protocol': protocol, 'port': port}


class Pauses:
    """The time in which a thread that only wants to wake up got no CPU: the emulator was not running,
    or the guest had more work than it can do. TCP slows down then, but it never gets faster."""
    def __enter__(self):
        self.lost, self.began, self.on = 0, time.monotonic(), True

        def watch():
            last = self.began
            while self.on:
                time.sleep(.01)
                now = time.monotonic()
                self.lost += now - last if now - last > .03 else 0
                last = now
        self.thread = threading.Thread(target=watch, daemon=True)
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.on = False
        self.thread.join()
        self.share = self.lost / (time.monotonic() - self.began)


def rate(measure, low, high):
    """measure() returns kbit/s. Above high is always a failure. Below low is one as well,
    unless the guest was paused meanwhile: then the number says nothing and is taken again."""
    for _i in range(5):
        with Pauses() as p:
            got = measure()
        assert not high(got), ('above the cap', got)
        if not low(got):
            return got
        assert p.share > .15, ('below the floor on a guest that was running', got, round(p.share, 2))
    raise AssertionError(f'HOST_TOO_SLOW: paused {p.share:.0%} of the time, last {got}')


class Bench:
    def __init__(self, core, lab):
        self.core, self.lab, self.base = core, lab, copy.deepcopy(core.config)

    def set(self, **changes):
        c = copy.deepcopy(self.base)
        for k, v in changes.items():
            c[k] = {**c[k], **v} if isinstance(c[k], dict) else v
        self.core.apply(c, self.core.revision)
        return c

    def until(self, condition, seconds=20):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            self.core.tick()
            if condition():
                return True
            time.sleep(.4)
        return False


def check(name):
    def wrap(fn):
        wrap.tests.append((name, fn))
        return fn
    wrap.tests = check.tests
    return wrap


check.tests = []


@check('routing_and_failover')
def _(b):
    c, l = b.core, b.lab
    assert b.until(lambda: c.alive == [1, 2, 3]), c.rtt
    b.set(devices=[device(1, 10), device(2, 11)], rules=[rule(2, 'forced', 2)])
    out = {'v4': l.ask(), 'v6': l.ask(C6), 'forced': l.ask(B), 'forced6': l.ask(D6)}
    assert out == {'v4': W1, 'v6': 'fd42:6:1::1', 'forced': W2, 'forced6': 'fd42:6:2::1'}, out
    l.outage(1, True)
    start = time.monotonic()
    assert b.until(lambda: c.alive == [2, 3])
    out['detectSeconds'] = round(time.monotonic() - start, 1)
    assert l.ask() == W2 and l.ask(C6) == 'fd42:6:2::1'
    l.outage(2, True)
    assert b.until(lambda: c.alive == [3]) and l.ask() == W3 and l.ask(B) is None and l.ask(D6) is None
    l.outage(3, True)
    assert b.until(lambda: c.alive == []) and l.ask() is None
    for i in (1, 2, 3):
        l.outage(i, False)
    assert b.until(lambda: c.alive == [1, 2, 3]) and l.ask() == W1 and l.ask(B) == W2
    return out


@check('established_connection_leaves_dead_wan')
def _(b):
    b.set()
    code = ("import socket,sys\nsrc,dst=sys.argv[1:]\ns=socket.socket(socket.AF_INET6 if ':' in src else socket.AF_INET,socket.SOCK_DGRAM);s.bind((src,45000));s.connect((dst,46000));s.settimeout(1.5)\n"
            "for line in sys.stdin:\n s.send(b'x')\n try:print(s.recv(99).decode(),flush=True)\n except TimeoutError:print('TIMEOUT',flush=True)\n")
    # One IPv4 and one IPv6 connection: each keeps its own entry in the connection table.
    clients = [b.lab.spawn(LAN, 'python3', '-u', '-c', code, *x, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) for x in ((A, ECHO4), (C6, ECHO6))]

    def ask():
        for p in clients:
            p.stdin.write('\n')
            p.stdin.flush()
        return [p.stdout.readline().strip() for p in clients]
    seen = [ask(), ask()]
    b.lab.outage(1, True)
    seen.append(ask())
    assert b.until(lambda: b.core.alive == [2, 3])
    seen.append(ask())
    b.lab.outage(1, False)
    for p in clients:
        hn_core.stop(p)
    assert b.until(lambda: b.core.alive == [1, 2, 3])
    assert seen == [[W1, 'fd42:6:1::1']] * 2 + [['TIMEOUT'] * 2, [W2, 'fd42:6:2::1']], seen
    return seen


LISTEN = '''import json,socket,sys,time
s=socket.create_connection((sys.argv[2],46520),5,(sys.argv[1],0));s.settimeout(1);n=0
while True:
 try:d=s.recv(65536)
 except TimeoutError:continue
 except OSError:break
 if not d:break
 n+=len(d);print(n,flush=True)
print('CLOSED',flush=True)
'''


@check('download_survives_an_outage_of_its_only_path')
def _(b):
    """A download that only listens never sends what would open its way again. With one uplink, or one tunnel, the
    connection must still be there when the path returns. The substitute case is established_connection_leaves_dead_wan."""
    c, l, out = b.core, b.lab, {}
    if 1 not in c.profiles:
        c.profile_import(1, 'wg1', l.wireguard(1), [])
    server = l.spawn(NET, 'python3', '-c', BLOCKS, ECHO4, 250_000)
    time.sleep(1)

    def through(name, src, stop, resume, gone, back):
        file = Path(f'/run/listen-{name}')
        run = l.spawn(LAN, 'python3', '-u', '-c', LISTEN, src, ECHO4, stdout=file.open('w'))
        got = lambda: int(([x for x in file.read_text().split() if x.isdigit()] or ['0'])[-1])
        try:
            assert b.until(lambda: got() > 200_000), got()
            stop()
            try:
                assert b.until(gone, 40), (name, c.alive, c.up)
                b.until(lambda: False, 5)
                at = got()
                b.until(lambda: False, 2)
                assert got() == at, 'control: the path is really gone'
            finally:
                resume()
            assert b.until(back, 40), (name, c.alive, c.up)
            start = time.monotonic()
            # TCP itself waits longer after each lost packet, at most about as long as the outage was.
            assert b.until(lambda: got() > at + 100_000, 60), (name, 'silent for ever', at, got(), run.poll())
            assert 'CLOSED' not in file.read_text() and run.poll() is None
            out[name] = {'secondsAfterThePathReturned': round(time.monotonic() - start, 1), 'bytesBefore': at, 'bytesAfter': got()}
        finally:
            hn_core.stop(run)
    b.set(wan={'enabled': [True, False, False]})
    through('onlyUplink', A, lambda: l.outage(1, True), lambda: l.outage(1, False), lambda: c.alive == [], lambda: c.alive == [1])
    b.set(devices=[device(1, 10)], vpn={'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}, rules=[rule(1, 'vpn', tunnels=[1])])
    assert b.until(lambda: c.up == [1] and c.alive == [1, 2, 3], 40), c.rtt
    through('onlyTunnel', A, lambda: cmd('ip', 'link', 'set', 'hnsw1', 'down', ns=NET), lambda: cmd('ip', 'link', 'set', 'hnsw1', 'up', ns=NET), lambda: c.up == [], lambda: c.up == [1])
    hn_core.stop(server)  # another check wants the port
    b.set()
    return out


@check('uplink_returns_with_its_old_address')
def _(b):
    """A link that goes down takes its routes out of every table. The same address coming back must be enough."""
    b.set()
    assert b.until(lambda: b.core.alive == [1, 2, 3]), b.core.rtt
    out = [(b.lab.ask(), b.lab.ask(C6))]
    cmd('ip', 'link', 'set', 'hnw1', 'down', ns=GW)
    try:
        assert b.until(lambda: b.core.alive == [2, 3]), b.core.rtt
        out.append((b.lab.ask(), b.lab.ask(C6)))
    finally:
        cmd('ip', 'link', 'set', 'hnw1', 'up', ns=GW)
        cmd('ip', '-6', 'address', 'replace', 'fd42:6:1::1/64', 'dev', 'hnw1', 'nodad', ns=GW)  # IPv6 addresses go with the link
    back = b.until(lambda: b.core.alive == [1, 2, 3])
    b.until(lambda: False, 3)
    out.append((b.lab.ask(), b.lab.ask(C6)))
    assert back and out == [(W1, 'fd42:6:1::1'), (W2, 'fd42:6:2::1'), (W1, 'fd42:6:1::1')], out
    return out


@check('uplink_without_ipv6_does_not_keep_it_from_others')
def _(b):
    # The first uplink is healthy but has only IPv4, as with many mobile operators.
    c, w = b.core, b.core.p.wans
    b.set()
    assert b.lab.ask(C6) == 'fd42:6:1::1', 'positive control'
    whole = c.p
    route = ('default', 'via', w[0].via6, 'dev', w[0].dev, 'table', 101)
    cmd('ip', '-6', 'route', 'del', *route, ns=GW)
    try:
        c.install(c.config)
        cmd('conntrack', '-F', ns=GW, check=False)
        lost = b.lab.ask(C6)
        c.p = c.dataplane.p = dataclasses.replace(whole, wans=(dataclasses.replace(w[0], addr6=None, via6=None), *w[1:]))
        c.install(c.config)
        cmd('conntrack', '-F', ns=GW, check=False)
        out = {'v4': b.lab.ask(), 'v6': b.lab.ask(C6)}
        b.set(rules=[rule(1, 'forced', 1)], devices=[device(1, 10)])
        out['forcedToItV4'], out['forcedToItV6'] = b.lab.ask(), b.lab.ask(C6)
        b.set(wan={'enabled': [True, False, False]})
        out['aloneV4'], out['aloneV6'] = b.lab.ask(), b.lab.ask(C6)
    finally:
        c.p = c.dataplane.p = whole
        cmd('ip', '-6', 'route', 'add', *route, ns=GW)
        b.set()
    assert lost is None, 'control: that uplink really carries no IPv6'
    assert out == {'v4': W1, 'v6': 'fd42:6:2::1', 'forcedToItV4': W1, 'forcedToItV6': None, 'aloneV4': W1, 'aloneV6': None} and b.lab.ask(C6) == 'fd42:6:1::1', out
    return out


@check('ipv4_and_ipv6_fail_and_return_alone')
def _(b):
    """Each family of an uplink has its own health: what still works is used, and nothing else is cut."""
    c, l, six = b.core, b.lab, lambda i: f'fd42:6:{i}::1'
    b.set()
    want = lambda four, v6: b.until(lambda: (c.alive, c.alive6) == (four, v6))
    assert want([1, 2, 3], [1, 2, 3]), (c.alive, c.alive6, c.rtt)
    code = ("import socket,sys\nsrc,dst=sys.argv[1:]\ns=socket.socket(socket.AF_INET6 if ':' in src else socket.AF_INET,socket.SOCK_DGRAM);s.bind((src,45100));s.connect((dst,46000));s.settimeout(1.5)\n"
            "for line in sys.stdin:\n s.send(b'x')\n try:print(s.recv(99).decode(),flush=True)\n except TimeoutError:print('TIMEOUT',flush=True)\n")
    held = [l.spawn(LAN, 'python3', '-u', '-c', code, *x, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) for x in ((A, ECHO4), (C6, ECHO6))]

    def ask():
        for p in held:
            p.stdin.write('\n')
            p.stdin.flush()
        return [p.stdout.readline().strip() for p in held]
    out = {'start': ask()}
    try:
        l.outage(1, True, 6)
        assert want([1, 2, 3], [2, 3]), (c.alive, c.alive6, c.rtt)
        out['ipv6Failed'] = [l.ask(), l.ask(C6), *ask()]
        state = c.status()['wans'][0]
        assert state['healthy'] and state['ipv4']['healthy'] and state['ipv6'] == {'present': True, 'measured': True, 'healthy': False, 'rttMs': None}, state
        l.outage(1, False)
        assert want([1, 2, 3], [1, 2, 3])
        out['ipv6Back'] = [l.ask(), l.ask(C6), ask()[0]]
        l.outage(1, True, 4)
        assert want([2, 3], [1, 2, 3]), (c.alive, c.alive6, c.rtt)
        out['ipv4Failed'] = [l.ask(), l.ask(C6), l.lookup('fresh4.gateway.lab')]
        for i in (2, 3):
            l.outage(i, True, 4)
        assert want([], [1, 2, 3])
        out['onlyIpv6Left'] = [l.ask(), l.ask(C6), l.lookup('fresh6.gateway.lab')]
        for i in (1, 2, 3):
            l.outage(i, True)
        assert want([], [])
        out['bothFailed'] = [l.ask(), l.ask(C6)]
    finally:
        for p in held:
            hn_core.stop(p)
        for i in (1, 2, 3):
            l.outage(i, False)
    assert want([1, 2, 3], [1, 2, 3])
    out['back'] = [l.ask(), l.ask(C6)]
    assert out == {'start': [W1, six(1)], 'ipv6Failed': [W1, six(2), W1, six(2)], 'ipv6Back': [W1, six(1), W1],
                   'ipv4Failed': [W2, six(1), ECHO4], 'onlyIpv6Left': [None, six(1), ECHO4], 'bothFailed': [None, None], 'back': [W1, six(1)]}, out
    return out


@check('new_ipv6_prefix_or_gateway_leaves_ipv4_alone')
def _(b):
    c, l, w = b.core, b.lab, b.core.p.wans
    b.set()
    assert b.until(lambda: c.alive6 == [1, 2, 3]), c.rtt
    whole = c.p
    # The operator hands out another prefix and another gateway address on the same link.
    cmd('ip', '-6', 'address', 'add', 'fd42:6:71::1/64', 'dev', w[0].dev, 'nodad', ns=GW)
    cmd('ip', '-6', 'address', 'add', 'fd42:6:71::9/64', 'dev', 'hnu1', 'nodad', ns=ISP[0])
    cmd('ip', '-6', 'route', 'add', 'fd42:6:71::/64', 'via', 'fd42:6:f1::1', ns=NET)
    code = ("import socket,time\ns=socket.create_connection(('" + ECHO4 + "',5201),source_address=('" + A + "',45200));print('up',flush=True);input()\n"
            "s.settimeout(3);s.send(b'x'*37);print('alive' if s.recv(1) else 'closed',flush=True)\n")
    held = l.spawn(LAN, 'python3', '-u', '-c', code, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    try:
        assert held.stdout.readline().strip() == 'up'
        entry = lambda: [x for x in cmd('conntrack', '-L', '-p', 'tcp', '--orig-port-src', 45200, ns=GW, check=False).stdout.splitlines() if 'ESTABLISHED' in x]
        before = len(entry())
        c.move_wans(dataclasses.replace(whole, wans=(dataclasses.replace(w[0], addr6='fd42:6:71::1', via6='fd42:6:71::9'), *w[1:])))
        during = {'v4': l.ask(), 'v6': l.ask(C6)}
        assert b.until(lambda: c.alive6 == [1, 2, 3]), c.rtt
        out = {'before': before, 'kept': len(entry()), 'during': during, 'after': {'v4': l.ask(), 'v6': l.ask(C6)}}
        assert out == {'before': 1, 'kept': 1, 'during': {'v4': W1, 'v6': 'fd42:6:2::1'}, 'after': {'v4': W1, 'v6': 'fd42:6:71::1'}}, out
    finally:
        hn_core.stop(held)
        c.move_wans(whole)
        cmd('ip', '-6', 'route', 'del', 'fd42:6:71::/64', ns=NET, check=False)
        cmd('ip', '-6', 'address', 'del', 'fd42:6:71::1/64', 'dev', w[0].dev, ns=GW, check=False)
        cmd('ip', '-6', 'address', 'del', 'fd42:6:71::9/64', 'dev', 'hnu1', ns=ISP[0], check=False)
        b.set()
        l.speed_servers()  # one of them was busy with the held connection
    assert b.until(lambda: c.alive6 == [1, 2, 3]) and l.ask(C6) == 'fd42:6:1::1'
    return out


@check('weighted_and_latency')
def _(b):
    b.set(wan={'mode': 'weighted', 'weights': [2, 1, 1]})
    counts = {}
    for _i in range(48):
        a = b.lab.ask()
        counts[a] = counts.get(a, 0) + 1
    assert set(counts) == {W1, W2, W3} and counts[W1] > 12, counts
    b.lab.netem(1, 'netem', 'delay', '40ms')
    b.lab.netem(2, 'netem', 'delay', '20ms')
    try:
        b.set(wan={'mode': 'latency'})
        assert b.until(lambda: b.core.alive and b.core.alive[0] == 3) and b.lab.ask() == W3
    finally:
        for i in (1, 2):
            b.lab.netem(i)
    return {'distribution': counts, 'rtt': b.core.latency[4].rtt}


@check('transaction_rollback')
def _(b):
    c, l = b.core, b.lab
    b.set()
    rev, bad = c.revision, copy.deepcopy(b.base)
    bad['wan']['enabled'] = [False, True, True]
    seen = {}

    def fault():
        seen['during'] = l.ask()
        raise RuntimeError('LAB_FAULT')
    try:
        c.apply(bad, rev, fault=fault)
        raise AssertionError('accepted')
    except RuntimeError as e:
        assert str(e) == 'LAB_FAULT'
    assert seen['during'] == W2 and c.revision == rev and l.ask() == W1, seen
    c.apply(bad, rev, confirm_seconds=2)
    assert l.ask() == W2
    disk = json.loads((c.state / 'core.json').read_text())
    assert disk['revision'] == rev
    time.sleep(2.1)
    c.tick()
    assert l.ask() == W1 and c.config['wan']['enabled'] == [True, True, True]
    c.apply(bad, c.revision, confirm_seconds=30)
    c.confirm(c.revision)
    assert json.loads((c.state / 'core.json').read_text())['config']['wan']['enabled'][0] is False
    c.restore(c.history[-1]['revision'], c.revision)
    assert l.ask() == W1
    return 'fault, unconfirmed change and history restore all return to the old path'


@check('firewall_and_zones')
def _(b):
    c, l = b.core, b.lab
    l.spawn(LAN, 'python3', '-u', '-c', __import__('hn_lab').ECHO, A)
    time.sleep(.4)
    fw = {'blocks': [{'device': 1, 'protocol': 'udp', 'port': 46000, 'destination': None}], 'forwards': []}
    b.set(devices=[device(1, 10), device(2, 11)], firewall=fw)
    assert l.ask() is None and l.ask(C6) is None and l.ask(kind='tcp') == W1 and l.ask(B) == W1
    b.set(devices=[device(1, 10), device(2, 11, blocked=True)])
    assert l.ask(B) is None and l.ask(D6) is None and l.lookup(src=B) is None and l.ask() == W1
    b.set(devices=[device(1, 10)], unknownDevices='block')
    assert l.ask(B) is None and l.ask(D6) is None and l.ask() == W1
    b.set()
    guest = {'internet': l.ask('10.200.1.10', ns=GUEST), 'lan': l.ask('10.200.1.10', A, ns=GUEST)}
    assert guest == {'internet': W1, 'lan': None} and l.ask(B, A) == B, guest
    cmd('ip', 'address', 'add', '10.200.1.77/32', 'dev', 'hncli', ns=LAN)
    spoof = l.ask('10.200.1.77')
    cmd('ip', 'address', 'del', '10.200.1.77/32', 'dev', 'hncli', ns=LAN)
    assert spoof is None
    inbound = lambda: l.ask('198.18.1.2', W1, 'tcp', 8080, ns=NET)
    assert inbound() is None
    b.set(devices=[device(1, 10)], firewall={'blocks': [], 'forwards': [{'wan': 1, 'protocol': 'tcp', 'port': 8080, 'device': 1, 'toPort': 46000}]})
    assert inbound() == '198.18.1.2' and l.ask('198.18.1.2', W1, 'tcp', 8081, ns=NET) is None
    return guest


@check('dns')
def _(b):
    c, l = b.core, b.lab
    b.set()
    assert l.lookup() == ECHO4 and l.lookup('ads.lab') == '198.18.9.66'
    b.set(dns={'blocked': ['ads.lab']})
    out = {'blocked': l.lookup('ads.lab'), 'sub': l.lookup('x.ads.lab'), 'other': l.lookup(), 'hardcoded': l.lookup('ads.lab', server=DNS), 'v6': l.lookup('ads.lab', C6, 'fd42:6:200::1')}
    assert out == {'blocked': 'RCODE3', 'sub': 'RCODE3', 'other': ECHO4, 'hardcoded': 'RCODE3', 'v6': 'RCODE3'}, out
    # A public name must not lead into the home (DNS rebinding); filters answer with such addresses too.
    assert l.lookup('rebind.lab', DNS, DNS, NET) == A, 'control: the server on the internet does say so'
    out['rebind'] = l.lookup('rebind.lab')
    assert out['rebind'] in (None, 'RCODE0', 'RCODE2', 'RCODE3', 'RCODE5'), out
    b.lab.outage(1, True)
    assert b.until(lambda: c.uplink == 2) and l.lookup('fresh1.gateway.lab') == ECHO4
    b.lab.outage(1, False)
    assert b.until(lambda: c.uplink == 1)
    c.dns[0].kill()
    c.dns[0].wait()
    c.tick()
    time.sleep(.4)
    assert l.lookup('fresh2.gateway.lab') == ECHO4
    # The operator took the prefix of the LAN back, and DNS starts anew without that address.
    gone = ('fd42:6:200::1/64', 'dev', 'hnlan')
    cmd('ip', '-6', 'address', 'del', *gone, ns=GW)
    try:
        c.dns_start(0)
        time.sleep(1)
        out['withoutPrefix'] = l.lookup('fresh3.gateway.lab')
    finally:
        cmd('ip', '-6', 'address', 'add', *gone, 'nodad', ns=GW)
    assert out['withoutPrefix'] == ECHO4, out
    assert b.until(lambda: l.lookup('fresh4.gateway.lab', C6, 'fd42:6:200::1') == ECHO4, 10), 'the address that came back'
    return out


TXT = '''import socket,sys
src,server,name,proto=sys.argv[1:5]
q=bytes.fromhex('123401000001000000000000')+b''.join(bytes([len(x)])+x.encode() for x in name.split('.'))+b'\\0\\0\\x10\\0\\1'
s=socket.socket(socket.AF_INET6 if ':' in server else socket.AF_INET,socket.SOCK_DGRAM if proto=='udp' else socket.SOCK_STREAM);s.settimeout(4);s.bind((src,0));s.connect((server,53))
if proto=='udp':s.send(q);r=s.recv(4096)
else:
 s.sendall(len(q).to_bytes(2,'big')+q);f=s.makefile('rb');r=f.read(int.from_bytes(f.read(2),'big'))
print(len(r),r[2]>>1&1,r[3]&15)
'''


@check('dns_trouble_never_leaks')
def _(b):
    """A device behind a tunnel asks in every way, with a working resolver, a silent one, and no tunnel at all.
    Its questions may stay without an answer, but none may appear on an uplink."""
    c, l = b.core, b.lab
    if 1 not in c.profiles:
        c.profile_import(1, 'wg1', l.wireguard(1), [])
    b.set(devices=[device(1, 10), device(2, 11)], vpn={'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}, rules=[rule(1, 'vpn', tunnels=[1])])
    assert b.until(lambda: c.up == [1]), c.rtt
    txt = lambda proto, name='big.lab', src=A, server='10.200.0.1': cmd('python3', '-c', TXT, src, server, name, proto, ns=LAN, check=False, timeout=9).stdout.split()
    sniff = [capture(NET, f'hnx{i}', 'port 53') for i in (1, 2, 3)]
    out, stopped = {}, None

    def ask(state):
        ways = {'router': dict(), 'public': dict(server=DNS), 'v6': dict(src=C6, server='fd42:6:200::1')}
        got = {w: l.lookup(f'leak-{state}-{w}.gateway.lab', **kw) for w, kw in ways.items()}
        got |= {f'tcp-{w}': txt('tcp', f'leak-{state}-tcp-{w}.gateway.lab', kw.get('src', A), kw.get('server', '10.200.0.1')) for w, kw in ways.items()}
        return got
    try:
        out['truncated'] = {'udp': txt('udp'), 'tcp': txt('tcp'), 'direct': txt('tcp', src=B)}
        out['working'] = ask('working')
        l.dns.send_signal(19)  # the resolver takes questions but never answers
        stopped = l.dns
        out['silent'] = ask('silent')
        l.lookup('control-direct.gateway.lab', B)
        assert b.until(lambda: c.up == []), 'the tunnel without a resolver stayed in use'
        out['tunnelDown'] = ask('down')
    finally:
        if stopped:
            stopped.send_signal(18)
        seen = [x for p in sniff for x in captured(p)]
    assert out['truncated']['udp'][1:] == ['1', '0'] and int(out['truncated']['tcp'][0]) > 1600 and out['truncated']['tcp'][1:] == ['0', '0'] and int(out['truncated']['direct'][0]) > 1600, out
    assert out['working']['router'] == out['working']['public'] == out['working']['v6'] == ECHO4 and all(out['working'][f'tcp-{w}'] for w in ('router', 'public', 'v6')), out
    assert all(x in (None, 'RCODE2', 'RCODE5') or isinstance(x, list) for s in ('silent', 'tunnelDown') for x in out[s].values()), out
    assert any('control-direct' in x for x in seen), 'control: the ear hears questions'
    leaked = [x for x in seen if 'leak-' in x]
    assert not leaked, leaked[:3]
    assert b.until(lambda: c.up == [1], 40) and l.lookup('leak-after.gateway.lab') == ECHO4
    return {'questionsWithoutAnswerNotLeaked': sum(len(v) for k, v in out.items() if k in ('silent', 'tunnelDown')), 'truncated': out['truncated']}


@check('qos_device_group_both_directions')
def _(b):
    l, out = b.lab, {}
    b.set()
    out['baseline'] = l.iperf(seconds=1)
    b.set(groups=[group(1, downKbit=6000)], devices=[device(1, 10, downKbit=2000, upKbit=1000, group=1), device(2, 11, group=1)])
    out['down1'] = rate(l.iperf, lambda x: x <= 1500, lambda x: x >= 2100)
    out['up1'] = rate(lambda: l.iperf(down=False, seconds=5), lambda x: x <= 700, lambda x: x >= 1100)

    def both():
        run = [subprocess.Popen(['ip', 'netns', 'exec', LAN, 'iperf3', '-c', ECHO4, '-B', s, '-p', p, '-t', '4', '-l', '8K', '-R', '-J'], stdout=subprocess.PIPE, text=True) for s, p in ((A, '5201'), (B, '5202'))]
        return [json.loads(p.communicate(timeout=20)[0])['end']['sum_received']['bits_per_second'] / 1000 for p in run]
    out['together'] = rate(both, lambda x: sum(x) <= 4800 or x[1] <= 3000, lambda x: sum(x) >= 6300 or x[0] >= 2100)
    l.spawn(NET, 'iperf3', '-s', '-B', 'fd42:6:9::10', '-p', '5203')
    time.sleep(.3)
    six = lambda: json.loads(cmd('iperf3', '-c', 'fd42:6:9::10', '-B', C6, '-p', 5203, '-t', 3, '-l', '8K', '-R', '-J', ns=LAN, timeout=20))['end']['sum_received']['bits_per_second'] / 1000
    out['down1v6'] = rate(six, lambda x: x <= 1500, lambda x: x >= 2100)
    assert out['baseline'] > 50000, out
    return out


PING = '''import socket,sys,time,json
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind((sys.argv[1],0));s.connect((sys.argv[2],46000));s.settimeout(3);r=[];end=time.monotonic()+float(sys.argv[3])
while time.monotonic()<end:
 t=time.monotonic();s.send(b'x')
 try:s.recv(99);r.append((time.monotonic()-t)*1000)
 except TimeoutError:r.append(3000)
 time.sleep(.05)
print(json.dumps(r))
'''


@check('uplink_queue_keeps_latency_low')
def _(b):
    """One device fills the line; what does another one wait? The operator's queue holds 200 packets."""
    c, l, out = b.core, b.lab, {'cakeInThisKernel': b.core.cake}
    line = lambda mbit: l.netem(1, 'netem', 'delay', '10ms', 'rate', f'{mbit}mbit', 'limit', 200)
    # Only this uplink: a queue this long makes it look dead, and then the pings would take an idle one.
    only = {'enabled': [True, False, False]}
    shape = lambda **kw: {**only, 'shape': [{'downKbit': 5100, 'upKbit': 5100, 'downMinKbit': 0, 'upMinKbit': 0, **kw}, None, None]}

    def load(down, seconds=7, skip=2):
        # The core keeps running meanwhile, as it would.
        run = subprocess.Popen(['ip', 'netns', 'exec', LAN, 'iperf3', '-c', ECHO4, '-B', A, '-p', '5201', '-P', '4', '-t', str(seconds), '-l', '8K', *(['-R'] if down else []), '-J'], stdout=subprocess.PIPE, text=True)
        for end in (time.monotonic() + skip,):
            while time.monotonic() < end:
                c.tick()
                time.sleep(.5)
        ping = subprocess.Popen(['ip', 'netns', 'exec', LAN, 'python3', '-c', PING, B, ECHO4, str(seconds - skip - 1)], stdout=subprocess.PIPE, text=True)
        while ping.poll() is None:
            c.tick()
            time.sleep(.5)
        # A line that counts as down comes back only while the core runs. A download that never ends counts as nothing.
        end = time.monotonic() + 30
        while run.poll() is None and time.monotonic() < end:
            c.tick()
            time.sleep(.5)
        run.kill()
        ms, r = sorted(json.loads(ping.communicate()[0])), json.loads(run.communicate()[0] or '{}')
        r = r.get('end', {}).get('sum_received', {}).get('bits_per_second', 0)
        lost, stuck = sum(x >= 3000 for x in ms), sum(x for x in ms if x > 300) / (sum(ms) + 50 * len(ms))
        ms = [x for x in ms if x < 3000] or [3000]
        return {'lost': lost, 'medianMs': round(ms[len(ms) // 2]), 'p95Ms': round(ms[len(ms) * 95 // 100]), 'kbit': round(r / 1000), 'stuck': round(stuck, 2)}
    real = c.cake
    try:
        line(6)
        for name, down in (('download', True), ('upload', False)):
            b.set(wan=only)
            row = out[name] = {'withoutQueue': load(down, 12)}
            for kind in ([True] if real else []) + [False]:
                b.set(wan=only)
                c.cake = kind
                b.set(wan=shape())
                assert c.shapers[1].now()['downKbit'] == 5100
                # Only a throughput below the floor is taken again, and only if the guest was paused (see rate).
                row['cake' if kind else 'htbFqCodel'] = rate(lambda: load(down), lambda x: x['kbit'] <= .6 * 5100, lambda x: x['kbit'] > 5100 * 1.05)
        # A mobile link: the capacity falls to a third while the rate was set for all of it.
        a = out['afterTheLineShrank'] = {}
        for kind in {real, False}:
            line(6)
            b.set(wan=only)
            c.cake = kind
            b.set(wan=shape(downMinKbit=1000))
            line(2)
            a['adaptiveCake' if kind else 'adaptiveHtb'] = {**load(True, 26, 20), 'rateKbit': c.shapers[1].now()['downKbit']}
        b.set(wan=shape())
        # Long enough for the flows to fill the queue again after the losses of their start.
        a['fixed'] = load(True, 18, 6)
    finally:
        c.cake = real
        l.netem(1)
        b.set()
        l.speed_servers()
    assert not c.shapers and 'hnifbw1' not in cmd('ip', 'link', 'show', ns=GW) and 'cake' not in cmd('tc', 'qdisc', 'show', 'dev', 'hnw1', ns=GW), 'the queue stayed'
    for row in (out['download'], out['upload']):
        bad = row.pop('withoutQueue')
        assert bad['medianMs'] > 150, ('control: the line has a long queue', out, bad)
        assert all(r['medianMs'] < bad['medianMs'] / 3 and r['p95Ms'] < bad['p95Ms'] / 2 and r['kbit'] > .6 * 5100 and r['lost'] < 2 for r in row.values()), (out, bad)
        row['withoutQueue'] = bad
    # With the fixed rate the queue grows until pings are lost, the line counts as down and its flows are cut. What
    # stays the same is the share of the time in which somebody waits more than 300 ms, lost pings included.
    assert a['fixed']['stuck'] > .3, ('control: a fixed rate leaves a long queue', out)
    assert all(r['medianMs'] < 100 and r['stuck'] < .1 and r['lost'] == 0 and r['kbit'] > 1000 for k, r in a.items() if k != 'fixed'), out
    return out


@check('accounting_matches_the_wire')
def _(b):
    """What the core counts for a device against what its own network card counted, less 14 bytes of Ethernet each."""
    c, l, out = b.core, b.lab, {}
    # Enough devices for the split lists of hn_xtables.per_device; the second one counted is in another part.
    b.set(devices=[device(1, 10), device(2, 50), *(device(i, 97 + i) for i in range(3, 36))])
    if c.p.dataplane == 'xtables':
        chains = lambda: re.findall(r'^-N (HN_(?:UP|DOWN)_\d+)', cmd('iptables-legacy', '-t', 'mangle', '-S', ns=GW), re.M)
        assert len(chains()) >= 8, chains()
    c.account()
    second = lambda: list(c.days.get(day, {}).get('d2', [0, 0]))
    day = c.periods()[0]
    before = second()
    l.iperf(src='10.200.0.50', seconds=1)
    c.account()
    out['otherPart'] = [x - y for x, y in zip(second(), before)]
    assert out['otherPart'][1] > 100000, out

    def wire():
        s = next(r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', 'show', 'dev', 'hncli', ns=LAN)))
        return [s[d]['bytes'] - 14 * s[d]['packets'] for d in ('tx', 'rx')]

    def counted():
        c.account()
        return list(c.days.get(day, {}).get('d1', [0, 0]))
    l.spawn(NET, 'iperf3', '-s', '-B', ECHO6, '-p', '5204')
    time.sleep(.5)
    for name, args in {'tcpDown': ('-c', ECHO4, '-B', A, '-p', 5201, '-R', '-n', '3M'), 'tcpUp': ('-c', ECHO4, '-B', A, '-p', 5201, '-n', '3M'),
                       'udpUp': ('-c', ECHO4, '-B', A, '-p', 5201, '-u', '-b', '8M', '-n', '1M', '-l', 1200), 'tcpDownV6': ('-c', ECHO6, '-B', C6, '-p', 5204, '-R', '-n', '3M')}.items():
        w0, c0 = wire(), counted()
        cmd('iperf3', *args, ns=LAN, timeout=40)
        time.sleep(.5)
        c1, w1 = counted(), wire()
        out[name] = {'wire': [x - y for x, y in zip(w1, w0)], 'counted': [x - y for x, y in zip(c1, c0)]}
    b.set(devices=[device(1, 10)])
    if c.p.dataplane == 'xtables':
        assert not chains(), 'lists of the larger policy stayed'
    other = out.pop('otherPart')
    for name, r in out.items():
        main = 0 if 'Up' in name else 1
        assert r['wire'][main] > 900000, ('control', out)
        # Neighbour discovery and the like cross the wire but are nobody's traffic.
        assert all(-.01 * w - 3000 <= n - w <= .001 * w + 200 for n, w in zip(r['counted'], r['wire'])), out
    return {**out, 'otherPart': other}


@check('accounting_through_tunnels_counts_once')
def _(b):
    """In a tunnel each byte crosses the router twice, and once more on the uplink with its wrapping. A device is charged
    once, for what crossed its own cable; through two tunnels, with losses, while the rules are made anew, after the
    counters were deleted, and across a restart that kept nothing but the file."""
    c, l, out = b.core, b.lab, {}
    for i in (1, 2):
        if i not in c.profiles:
            c.profile_import(i, f'wg{i}', l.wireguard(i), [])
    cfg = dict(devices=[device(1, 10), device(2, 11)], vpn={'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in (1, 2)]}, rules=[rule(1, 'vpn', tunnels=[1, 2])])
    b.set(**cfg)
    assert b.until(lambda: c.up == [1, 2] and c.alive == [1, 2, 3]) and l.ask() == '10.250.1.2', c.rtt
    l.spawn(NET, 'iperf3', '-s', '-B', ECHO6, '-p', '5206')
    time.sleep(.5)

    def bytes_of(ns, *devices):
        rows = {r['ifname']: r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', ns=ns)) if 'stats64' in r}
        return sum(rows[d][x]['bytes'] - 14 * rows[d][x]['packets'] for d in devices for x in ('rx', 'tx'))

    def counted():
        b.core.account()
        return b.core.usage('d1', 'day')

    def measure(name, during=lambda: None, args=('-c', ECHO4, '-B', A, '-p', 5201, '-R', '-n', '3M')):
        before = counted(), bytes_of(LAN, 'hncli'), bytes_of(GW, 'hnw1', 'hnw2', 'hnw3')
        run = subprocess.Popen(['ip', 'netns', 'exec', LAN, 'iperf3', *map(str, args), '-J'], stdout=subprocess.PIPE, text=True)
        time.sleep(.4)
        during()
        r = json.loads(run.communicate(timeout=60)[0])
        assert 'sum_received' in r.get('end', {}), (name, r.get('error'))
        time.sleep(.5)
        got, lan, wan = (y - x for x, y in zip(before, (counted(), bytes_of(LAN, 'hncli'), bytes_of(GW, 'hnw1', 'hnw2', 'hnw3'))))
        payload = r['end']['sum_received']['bytes']
        # What a tunnel adds to the uplink is the operator's bill and nobody's quota here: shown, not charged.
        out[name] = {'payload': payload, 'lan': lan, 'counted': got, 'uplinks': wan, 'wrappingPercent': round(100 * (wan / lan - 1), 1), 'senderRetransmits': r['end'].get('sum_sent', {}).get('retransmits')}
        assert payload > 2_900_000 and -.01 * lan - 3000 <= got - lan <= .001 * lan + 200, (name, out)
        assert wan > lan, ('control: the wrapping is on the uplink', out)
    measure('tunnel')
    measure('tunnelIPv6', args=('-c', ECHO6, '-B', C6, '-p', 5206, '-R', '-n', '3M'))
    measure('twoTunnels', args=('-c', ECHO4, '-B', A, '-p', 5201, '-R', '-n', '3M', '-P', 6))
    measure('rulesMadeAnew', during=lambda: [c.install(c.config) for _i in range(4)])
    l.netem(1, 'netem', 'delay', '5ms', 'loss', '2%')
    try:
        measure('withLosses')
    finally:
        l.netem(1)
    assert out['withLosses']['senderRetransmits'], ('control: something was sent twice', out)
    # A power cut: the counters are gone, the file is from the last time it was written, and it may be half written.
    c.save()
    used = c.usage('d1', 'day')
    (c.state / '.core.json.0123').write_text('{"schema": 2, "conf')
    c.close()
    reset(l)
    b.core = c = Core(state=c.state)
    c.start()
    assert not list(c.state.glob('.core.json.*')) and used <= c.usage('d1', 'day') < used + 5000, (used, c.usage('d1', 'day'))
    assert b.until(lambda: c.up == [1, 2], 40), c.rtt
    measure('afterPowerCut')
    return out


@check('quota_accounting_schedule')
def _(b):
    c, l = b.core, b.lab
    # Real wall clock may be near midnight: pin the hour, keep it advancing by hand.
    now = [datetime.datetime(2026, 12, 20, 8, 0, tzinfo=datetime.timezone.utc)]
    # Moved by hand, but in the name of a time service: otherwise nobody would believe it.
    real, c.clock, synced, hn_core.clock_synced = c.clock, lambda: now[0], hn_core.clock_synced, lambda: True
    try:
        b.set(devices=[device(1, 10, dailyBytes=300000), device(2, 11)])
        c.tick()
        before = c.usage('d1', 'day')
        l.iperf(seconds=1, extra=('-n', '100K', '-l', '10K'))
        c.account()
        counted = c.usage('d1', 'day') - before
        assert 100000 < counted < 130000, counted
        used = c.usage('d2', 'day')
        assert l.ask() and l.ask(B)
        burst = lambda: cmd('iperf3', '-c', ECHO4, '-B', A, '-p', 5201, '-n', '1M', '-R', '--connect-timeout', 1000, '--rcv-timeout', 1500, '-J', ns=LAN, check=False, timeout=30)
        burst()
        assert l.ask() is None and l.ask(C6) is None and l.ask(B) == W1
        c.account()
        total = c.usage('d1', 'day')
        # The kernel stops at the limit. It never overshoots; it can stop up to one
        # aggregated (GSO, 64 KiB) packet early because a packet is never split.
        # ipset enforcement (xtables) reserves one more such packet, so it stops earlier.
        early = 66000 if c.p.dataplane == 'nftables' else 132000
        assert 300000 - early < total <= 300000, total
        # Reinstalling the rules must grant only the true remainder, not a fresh quota.
        c.install(c.config)
        for _i in range(3):
            burst()
        c.account()
        assert total <= c.usage('d1', 'day') <= 300000, c.usage('d1', 'day')
        now[0] += datetime.timedelta(days=1)
        c.tick()
        assert l.ask() == W1
        b.set(groups=[group(1, monthlyBytes=1)], devices=[device(1, 10, group=1), device(2, 11, group=1)])
        l.ask()
        assert l.ask() is None and l.ask(B) is None
        # 08:00 UTC is 11:30 in Tehran.
        b.set(devices=[device(1, 10, hours=[22, 7]), device(2, 11, hours=[11, 12])])
        assert c.periods()[2] == 11 and l.ask() is None and l.ask(B) == W1
        now[0] += datetime.timedelta(hours=11)
        c.tick()
        assert c.periods()[2] == 22 and l.ask() == W1 and l.ask(B) is None
        assert c.usage('d2', 'day') >= 0 and used >= 0
        # After a reboot without a clock, nobody gets a fresh quota and no schedule opens.
        b.set(devices=[device(1, 10, monthlyBytes=1), device(2, 11, hours=[0, 23]), device(3, 50)])
        l.ask()
        hn_core.clock_synced = lambda: False
        # Somebody sets the clock to tomorrow: no fresh quota.
        now[0] += datetime.timedelta(days=1)
        c.tick()
        jumped = {'clock': c.clock_state, 'day': c.periods()[0], 'quota': l.ask()}
        assert jumped == {'clock': 'estimated', 'day': '2026-12-21', 'quota': None}, jumped
        now[0] = datetime.datetime(1970, 1, 1, 8, tzinfo=datetime.timezone.utc)
        c.continuous = False  # as the next start finds it
        c.tick()
        assert not c.clock_ok and l.ask() is None and l.ask(B) is None and l.ask('10.200.0.50') == W1
        now[0], hn_core.clock_synced = datetime.datetime(2026, 12, 20, 8, tzinfo=datetime.timezone.utc), lambda: True
        c.tick()
        assert c.clock_ok and l.ask() is None and l.ask(B) == W1
        return {'countedFor100K': counted, 'totalAtLimit300000': total}
    finally:
        c.clock, hn_core.clock_synced = real, synced
        c.trust_clock()
        c.install(c.config)
        l.speed_servers()


def capture(ns, dev, expression):
    p = subprocess.Popen(['ip', 'netns', 'exec', ns, 'tcpdump', '-nn', '-l', '-i', dev, *expression.split()], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    time.sleep(.6)
    return p


def captured(p):
    time.sleep(.4)
    p.terminate()
    return [x for x in p.communicate(timeout=5)[0].splitlines() if x]


def heard(ears, port):
    """What the ears on uplinks 1 to 3 heard for this port of ECHO4, after proof that each of them does hear."""
    code = "import socket,sys\ns=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind((sys.argv[1],45999));s.sendto(b'x',(sys.argv[2],int(sys.argv[3])))"
    for w in (W1, W2, W3):
        cmd('python3', '-c', code, w, ECHO4, port, ns=GW)
    rows = [captured(p) for p in ears]
    assert len(rows) == 3 and all(any('.45999 > ' in x for x in r) for r in rows), ('control: an ear is deaf', [len(r) for r in rows])
    return [x for r in rows for x in r if '.45999 > ' not in x]


@check('vpn_wireguard')
def _(b):
    c, l = b.core, b.lab
    for i in (1, 2):
        if i not in c.profiles:  # an earlier check may have made the first one
            c.profile_import(i, f'wg{i}', l.wireguard(i), [])
    b.set()  # a tunnel that an earlier check left on has to prove itself again
    assert b.until(lambda: c.up == []), c.up
    tun = {'tunnels': [{'id': 1, 'enabled': True, 'bond': False}, {'id': 2, 'enabled': True, 'bond': False}]}
    cfg = dict(devices=[device(1, 10), device(2, 11)], vpn=tun, rules=[rule(1, 'vpn', tunnels=[1, 2])])
    c_ = b.set(**cfg)
    assert l.ask() is None, 'traffic before the tunnel is proven must be denied'
    assert b.until(lambda: c.up == [1, 2]), c.rtt
    out = {'v4': l.ask(), 'v6': l.ask(C6), 'tcp': l.ask(kind='tcp'), 'other': l.ask(B)}
    assert out == {'v4': '10.250.1.2', 'v6': 'fd42:6:251::2', 'tcp': '10.250.1.2', 'other': W1}, out
    l.dnslog.write_text('')
    assert l.lookup('leak.gateway.lab') == ECHO4 and l.lookup('leak6.gateway.lab', C6, 'fd42:6:200::1') == ECHO4 and l.lookup('plain.gateway.lab', B) == ECHO4
    log = l.dnslog.read_text()
    assert 'leak.gateway.lab from 10.250.1.2' in log and 'leak6.gateway.lab from 10.250.1.2' in log and f'plain.gateway.lab from {W1}' in log, log
    # Unlisted IPv6 source of the same machine must not bypass the policy.
    assert l.ask('fd42:6:200::50') is None
    # Server 1 dies: fail over to tunnel 2; nothing may appear in clear text.
    # Outgoing only: the server may still retransmit into a connection that an earlier test cut.
    sniff = [capture(GW, f'hnw{i}', f'dst host {ECHO4} or dst host fd42:6:9::10') for i in (1, 2, 3)]
    cmd('ip', 'link', 'set', 'hnsw1', 'down', ns=NET)
    assert b.until(lambda: c.up == [2]) and l.ask() == '10.250.2.2'
    cmd('ip', 'link', 'set', 'hnsw2', 'down', ns=NET)
    assert b.until(lambda: c.up == [])
    dead = {'v4': l.ask(), 'v6': l.ask(C6), 'dns': l.lookup('dead.gateway.lab'), 'hardcodedDns': l.lookup('dead.gateway.lab', server=DNS)}
    leaks = sum((captured(p) for p in sniff), [])
    assert not any(dead.values()) and not leaks, (dead, leaks[:3])
    control = capture(GW, 'hnw1', f'dst host {ECHO4}')
    assert l.ask(B) == W1 and captured(control), 'capture positive control'
    for i in (1, 2):
        cmd('ip', 'link', 'set', f'hnsw{i}', 'up', ns=NET)
    assert b.until(lambda: c.up == [1, 2], 40) and l.ask() == '10.250.1.2'
    # The WAN under the tunnel fails: the tunnel moves, the policy stays.
    l.outage(1, True)
    start = time.monotonic()
    assert b.until(lambda: c.uplink == 2, 10) and b.until(lambda: l.ask() == '10.250.1.2', 40)
    out['secondsToRecoverAfterWanLoss'] = round(time.monotonic() - start, 1)
    assert b.until(lambda: 1 in c.up, 40)
    l.outage(1, False)
    assert b.until(lambda: c.uplink == 1 and c.up == [1, 2], 40)
    state = json.dumps(c.status()) + (c.state / 'core.json').read_text()
    for p in c.profiles.values():
        assert p['privateKey'] not in state and p['presharedKey'] not in state
    assert (c.state / 'profiles.json').stat().st_mode & 0o777 == 0o600
    return {**out, 'cleartextPacketsDuringOutage': 0}


@check('vpn_xray')
def _(b):
    c, l, out = b.core, b.lab, {}
    for i, transport in ((3, 'raw'), (4, 'xhttp')):
        c.profile_import(i, transport, l.xray(i, transport), [DNS])
    time.sleep(1)
    tun = {'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in (3, 4)]}
    for first, second in ((3, 4), (4, 3)):
        b.set(devices=[device(1, 10), device(2, 11)], vpn=tun, rules=[rule(1, 'vpn', tunnels=[first, second])])
        assert b.until(lambda: c.up == [3, 4], 20), c.rtt
        # The first handshake may outlast the client on a slow host. An answer from anywhere but the tunnel never passes.
        tries = [l.ask(kind='tcp')]
        while tries[-1] is None and len(tries) < 4:
            tries.append(l.ask(kind='tcp'))
        got = {'tcp': tries[-1], 'udp': l.ask(), 'other': l.ask(B)}
        assert got == {'tcp': XRAY_EXIT, 'udp': XRAY_EXIT, 'other': W1}, (got, tries)
        out[c.profiles[first]['transport']] = {**got, 'tcpTries': len(tries)}
    l.dnslog.write_text('')
    assert l.lookup('xr.gateway.lab') == ECHO4 and f'xr.gateway.lab from {XRAY_EXIT}' in l.dnslog.read_text()
    before = c.usage('d1', 'day')
    out['mbps'] = round(l.iperf(seconds=2) / 1000)
    c.account()
    assert c.usage('d1', 'day') - before > out['mbps'] * 200000, 'proxied traffic must be accounted'
    old = c.tunnels[4]['process']
    old.kill()
    old.wait()
    b.set(devices=[device(1, 10)], vpn=tun, rules=[rule(1, 'vpn', tunnels=[4])])
    assert b.until(lambda: 4 in c.up, 30) and l.ask(kind='tcp') == XRAY_EXIT and c.tunnels[4]['process'] is not old
    return out


@check('bonding_mptcp')
def _(b):
    c, l, out = b.core, b.lab, {}
    # This test is also runnable by itself, without the preceding VPN test.
    if 3 not in c.profiles:
        c.profile_import(3, 'raw', l.xray(3, 'raw'), [DNS])
        time.sleep(1)
    tun = {'tunnels': [{'id': 3, 'enabled': True, 'bond': True}]}
    b.set(devices=[device(1, 10)], vpn=tun, rules=[rule(1, 'vpn', tunnels=[3])])
    assert b.until(lambda: c.up == [3], 30)
    # Encryption in the emulator is slow. With links faster than that, this would measure the
    # host's CPU. All links shrink by one factor, so every ratio asked for below stays the same.
    out['tunnelLimitKbit'] = round(min(max(l.iperf(down=d) for _i in range(2)) for d in (True, False)))
    scale = min(1, .6 * out['tunnelLimitKbit'] / 18000)
    assert scale > .06, f'HOST_TOO_SLOW: {out}'
    links = [round(1000 * scale * r) for r in (4, 6, 8)]
    out['linksKbit'] = links
    for i, r in enumerate(links, 1):
        l.netem(i, 'tbf', 'rate', f'{r}kbit', 'burst', '16kb', 'latency', '100ms')
    try:
        out['singleKbit'] = []
        for i in (1, 2, 3):
            b.set(devices=[device(1, 10)], rules=[rule(1, 'forced', i)])
            out['singleKbit'].append(round(rate(l.iperf, lambda x: x < .8 * links[i - 1], lambda x: x > 1.05 * links[i - 1])))
        b.set(devices=[device(1, 10)], vpn=tun, rules=[rule(1, 'vpn', tunnels=[3])])
        assert b.until(lambda: c.up == [3], 30)
        for name, down in (('bondedDownKbit', True), ('bondedUpKbit', False)):
            out[name] = round(rate(lambda: l.iperf(seconds=6, down=down), lambda x: x <= max(out['singleKbit']) * 1.4, lambda x: x > sum(links) * 1.05))
        # One path dies while a single TCP connection is transferring.
        p = subprocess.Popen(['ip', 'netns', 'exec', LAN, 'iperf3', '-c', ECHO4, '-B', A, '-p', '5201', '-t', '14', '-i', '1', '-l', '8K', '-R', '-J'], stdout=subprocess.PIPE, text=True)
        time.sleep(4)
        l.outage(3, True)
        b.until(lambda: p.poll() is not None, 30)
        r = json.loads(p.communicate(timeout=5)[0])
        assert 'error' not in r, r.get('error')
        per = [round(x['sum']['bits_per_second'] / 1000) for x in r['intervals']]
        out['sameConnectionKbitPerSecond'] = per
        assert len(r['intervals'][0]['streams']) == 1 and sum(per[-4:]) / 4 > .4 * (links[0] + links[1]), out
    finally:
        for i in (1, 2, 3):
            l.netem(i)
        l.outage(3, False)
    assert b.until(lambda: c.alive == [1, 2, 3])
    return out


@check('vpn_xray_survives_wan_loss')
def _(b):
    c, l, out = b.core, b.lab, {}
    if 3 not in c.profiles:
        c.profile_import(3, 'raw', l.xray(3, 'raw'), [DNS])
        time.sleep(1)
    for bond in (False, True) if c.p.mptcp else (False,):
        b.set(devices=[device(1, 10)], vpn={'tunnels': [{'id': 3, 'enabled': True, 'bond': bond}]}, rules=[rule(1, 'vpn', tunnels=[3])])
        assert b.until(lambda: c.up == [3], 30)
        for step, wan, broken in (('lost', 2, True), ('returned', 1, False)):
            l.outage(1, broken)
            start = time.monotonic()
            assert b.until(lambda: c.uplink == wan and l.ask(kind='tcp') == XRAY_EXIT, 40), (bond, step, c.up, c.rtt)
            out[f'{"bonded" if bond else "single"}_{step}_seconds'] = round(time.monotonic() - start, 1)
        for _i in range(6):
            c.tick()
            time.sleep(.5)
            assert l.ask(kind='tcp') == XRAY_EXIT, (bond, c.up, c.rtt)
    return out


@check('policy_change_cuts_established_flow')
def _(b):
    c, l = b.core, b.lab
    b.set(devices=[device(1, 10)])
    code = ("import socket,sys\ns=socket.create_connection(('198.18.9.10',46000),3,('10.200.0.10',0));s.settimeout(1.5)\n"
            "for line in sys.stdin:\n try:s.send(b'x');print(s.recv(99).decode() or 'CLOSED',flush=True)\n except OSError as e:print('CUT',flush=True)\n")
    p = l.spawn(LAN, 'python3', '-u', '-c', code, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def ask():
        p.stdin.write('\n')
        p.stdin.flush()
        return p.stdout.readline().strip()
    first = ask()
    sniff = capture(NET, 'hnx1', f'host {ECHO4} and tcp port 46000')
    b.set(devices=[device(1, 10)], vpn={'tunnels': [{'id': 1, 'enabled': False, 'bond': False}]}, rules=[rule(1, 'vpn', tunnels=[1])])
    after = ask()
    leaked = captured(sniff)
    hn_core.stop(p)
    assert first == W1 and after == 'CUT' and not leaked, (first, after, leaked[:2])
    return [first, after]


@check('restart_recovery')
def _(b):
    c, l = b.core, b.lab
    cfg = dict(devices=[device(1, 10, dailyBytes=10 ** 9)], vpn={'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}, rules=[rule(1, 'vpn', tunnels=[1])])
    b.set(**cfg)
    assert b.until(lambda: c.up == [1]) and l.ask() == '10.250.1.2'
    c.account()
    rev, used = c.revision, c.usage('d1', 'day')
    c.close()
    reset(l)
    b.core = c = Core(state=c.state)
    c.start()
    assert c.revision == rev and c.usage('d1', 'day') >= used > 0, (c.revision, rev, used)
    assert l.ask() is None, 'no traffic before the tunnel is proven again'
    assert b.until(lambda: c.up == [1]) and l.ask() == '10.250.1.2'
    return {'revision': rev, 'dayBytes': used}


@check('tunnel_that_cannot_start_leaves_other_connections')
def _(b):
    """A rollback whose tunnel does not come back: denied for its device, invisible to the others."""
    c, l = b.core, b.lab
    if 1 not in c.profiles:
        c.profile_import(1, 'wg1', l.wireguard(1), [])
    cfg = dict(devices=[device(1, 10), device(2, 11)], vpn={'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}, rules=[rule(1, 'vpn', tunnels=[1])])
    b.set(**cfg)
    assert b.until(lambda: c.up == [1]) and l.ask() == '10.250.1.2'
    tries = []

    def broken(_t):
        tries.append(time.monotonic())
        raise RuntimeError('LAB_TUNNEL')

    def fault():
        raise RuntimeError('LAB_FAULT')
    code = ("import socket,sys\ns=socket.create_connection(('198.18.9.10',46000),3,('10.200.0.11',0));s.settimeout(1.5)\n"
            "for line in sys.stdin:\n try:s.send(b'x');print(s.recv(99).decode() or 'CLOSED',flush=True)\n except OSError as e:print('CUT',flush=True)\n")
    c.tunnel_start = broken
    try:
        try:
            c.apply({**b.base, 'devices': cfg['devices']}, c.revision, fault=fault)
            raise AssertionError('accepted')
        except RuntimeError as e:
            assert str(e) == 'LAB_TUNNEL', e
        p = l.spawn(LAN, 'python3', '-u', '-c', code, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        seen, end = [], time.monotonic() + 25
        while time.monotonic() < end:
            try:
                c.tick()
            except hn_core.DataplaneError:
                pass
            p.stdin.write('\n')
            p.stdin.flush()
            seen.append(p.stdout.readline().strip())
            time.sleep(1)
        hn_core.stop(p)
        assert set(seen) == {W1} and l.ask() is None and l.ask(C6) is None, seen
        gaps = [round(y - x, 1) for x, y in zip(tries, tries[1:])]
        assert 3 <= len(tries) <= 6 and gaps[-1] > gaps[1], gaps
    finally:
        del c.tunnel_start
    assert b.until(lambda: c.up == [1], 70) and l.ask() == '10.250.1.2' and not c.unfinished
    return {'answersOnOneConnection': len(seen), 'secondsBetweenTries': gaps}


QUERY = '''import socket,sys,os,struct
kind,src,dst,port,name=sys.argv[1:6];i=os.urandom(2)
q=i+bytes.fromhex('01000001000000000000')+b''.join(bytes([len(x)])+x.encode() for x in name.split('.'))+bytes.fromhex('0000010001')
s=socket.socket(socket.AF_INET6 if ':' in dst else socket.AF_INET,socket.SOCK_DGRAM if kind=='udp' else socket.SOCK_STREAM)
s.settimeout(1.5);s.bind((src,0))
try:s.connect((dst,int(port)));s.send(q if kind=='udp' else struct.pack('!H',len(q))+q);r=s.recv(2048)
except OSError:print('DENIED');sys.exit()
r=r if kind=='udp' else r[2:]
print('ANSWER' if r[:2]==i and r[3]&15==0 and r[6:8]!=b'\\0\\0' else 'OTHER')
'''


@check('internal_dns_ports_are_private')
def _(b):
    # A tunnel's resolver is reached only through the redirect of port 53, never
    # directly, and with a global VPN rule unlisted clients cannot sidestep it.
    c, l = b.core, b.lab
    if 1 not in c.profiles:
        c.profile_import(1, 'wg1', l.wireguard(1), [])

    def query(kind, src, port, name):
        gateway = 'fd42:6:200::1' if ':' in src else '10.200.0.1'
        return cmd('python3', '-c', QUERY, kind, src, gateway, port, f'{name}.gateway.lab', ns=LAN, timeout=20).strip()

    unlisted6 = 'fd42:6:200::50'
    b.set()
    assert query('udp', unlisted6, 53, 'control') == 'ANSWER', 'positive control'
    vpn = {'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}
    cases = [(k, s) for k in ('udp', 'tcp') for s in (A, C6, B, D6)]
    b.set(devices=[device(1, 10), device(2, 11)], vpn=vpn, rules=[rule(1, 'vpn', tunnels=[1])])
    assert b.until(lambda: c.up == [1]), c.rtt
    l.dnslog.write_text('')
    normal = [query(k, s, 53, f'n{i}') for i, (k, s) in enumerate(cases)]
    direct = [query(k, s, 5301, f'd{i}') for i, (k, s) in enumerate(cases)]
    log = l.dnslog.read_text()
    assert normal == ['ANSWER'] * 8 and direct == ['DENIED'] * 8, (normal, direct)
    # Device 1 was answered by the tunnel's resolver, so there is one to protect.
    path = ['10.250.1.2' if s in (A, C6) else W1 for _, s in cases]
    assert all(f'n{i}.gateway.lab from {x}' in log for i, x in enumerate(path)) and not any(f'd{i}.gateway' in log for i in range(8)), log
    b.set(devices=[device(1, 10)], vpn=vpn, rules=[rule(None, 'vpn', tunnels=[1])])
    assert b.until(lambda: c.up == [1]), c.rtt
    # Unlisted IPv6 is closed whenever a policy exists; unlisted IPv4 uses the tunnel.
    cases = [('udp', B), ('tcp', B), ('udp', unlisted6)]
    l.dnslog.write_text('')
    found, log = [query(k, s, 53, f'up{i}') for i, (k, s) in enumerate(cases)], l.dnslog.read_text()
    assert found == ['ANSWER', 'ANSWER', 'DENIED'] and all(f'up{i}.gateway.lab from 10.250.1.2' in log for i in (0, 1)) and 'up2.' not in log, (found, log)
    cmd('ip', 'link', 'set', 'hnsw1', 'down', ns=NET)
    try:
        assert b.until(lambda: c.up == []), c.rtt
        l.dnslog.write_text('')
        found, log = [query(k, s, 53, f'down{i}') for i, (k, s) in enumerate(cases)], l.dnslog.read_text()
        assert found == ['DENIED'] * 3 and 'down' not in log, (found, log)
    finally:
        cmd('ip', 'link', 'set', 'hnsw1', 'up', ns=NET)
    assert b.until(lambda: c.up == [1], 40), c.rtt
    return {'answeredOnPort53': 8, 'answeredOnPort5301': 0, 'unlistedDnsOutsideTunnel': 0}


# A client with a given source: does TCP to the echo server connect?
CONNECT6 = '''import socket,sys
src,dst,dev=sys.argv[1:4];s=socket.socket(socket.AF_INET6);s.settimeout(3)
s.bind((src,0,0,socket.if_nametoindex(dev) if src.startswith('fe80') else 0))
try:s.connect((dst,46000));print('CONNECTED')
except OSError:print('DENIED')
'''
QUERY6 = '''import socket,sys,os
src,dst,dev,name=sys.argv[1:5];n=socket.if_nametoindex(dev);i=os.urandom(2)
q=i+bytes.fromhex('01000001000000000000')+b''.join(bytes([len(x)])+x.encode() for x in name.split('.'))+bytes.fromhex('0000010001')
s=socket.socket(socket.AF_INET6,socket.SOCK_DGRAM);s.settimeout(3);s.bind((src,0,0,n))
try:s.sendto(q,(dst,53,0,n));r=s.recv(2048);print('ANSWER' if r[3]&15==0 and r[6:8]!=b'\\0\\0' else 'RCODE%d'%(r[3]&15))
except OSError:print('DENIED')
'''
# The question of the health probe, and the code of the answer.
ROOT = '''import socket,sys
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(3);s.bind((sys.argv[1],0))
s.sendto(bytes.fromhex('123401000001000000000000'+'0000020001'),(sys.argv[2],53));print(s.recv(2048)[3]&15)
'''
# Every port at once from each "source,router" pair. A refusal counts as reached: a closed port must stay silent.
SWEEP = '''import socket,sys,json,threading
q=bytes.fromhex('123401000001000000000000'+'046f70656e'+'0767617465776179'+'036c6162'+'0000010001');found=[]
def go(kind,src,dst,port):
 s=socket.socket(socket.AF_INET6 if ':' in dst else socket.AF_INET,socket.SOCK_STREAM if kind=='tcp' else socket.SOCK_DGRAM);s.settimeout(3)
 try:
  s.bind((src,0));s.connect((dst,port))
  if kind=='udp':s.send(q);s.recv(2048)
 except ConnectionRefusedError:
  if src==dst:return
 except OSError:return
 found.append((kind,src,port))
jobs=[threading.Thread(target=go,args=(k,*a.split(','),p)) for a in sys.argv[1:] for k in ('tcp','udp') for b in (5300,5350,12340) for p in range(b+1,b+9)]
[t.start() for t in jobs];[t.join() for t in jobs];print(json.dumps(sorted(found)))
'''


@check('port_forwards_follow_device_policy')
def _(b):
    # A forward must not reach a device that its own policy closes or sends through a tunnel.
    c, l = b.core, b.lab
    if 1 not in c.profiles:
        c.profile_import(1, 'wg1', l.wireguard(1), [])
    l.spawn(LAN, 'python3', '-u', '-c', ECHO, A)
    time.sleep(.4)
    rows = [{'wan': w, 'protocol': 'tcp', 'port': 8080, 'device': 1, 'toPort': 46000} for w in (1, 2)]
    vpn = {'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}

    def inbound(**kw):
        b.set(**{'devices': [device(1, 10)], 'firewall': {'blocks': [], 'forwards': rows}, **kw})
        return probe()
    probe = lambda: [l.ask(f'198.18.{w}.2', a, 'tcp', 8080, ns=NET) is not None for w, a in ((1, W1), (2, W2))]
    out = {'allowed': inbound(), 'blocked': inbound(devices=[device(1, 10, blocked=True)]), 'disabledWan': inbound(wan={'enabled': [False, True, True]})}
    out['vpnStarting'] = inbound(vpn=vpn, rules=[rule(1, 'vpn', tunnels=[1])])
    assert b.until(lambda: c.up == [1]), c.rtt
    out['vpnUp'] = probe()
    out['globalVpn'] = inbound(vpn=vpn, rules=[rule(None, 'vpn', tunnels=[1])])
    out['exemptFromGlobalVpn'] = inbound(vpn=vpn, rules=[rule(None, 'vpn', tunnels=[1]), rule(1, 'forced', 1)])
    # WAN 1 loses only DNS: it counts as down while packets from outside still arrive.
    b.set(devices=[device(1, 10)], firewall={'blocks': [], 'forwards': rows})
    cmd('nft', '-f', '-', ns=ISP[0], input='table inet hn_fault { chain f { type filter hook forward priority 0; udp dport 53 drop; }\n}\n')
    try:
        assert b.until(lambda: c.alive == [2, 3]), c.rtt
        out['unhealthyWan'] = probe()
    finally:
        l.outage(1, False)
    assert b.until(lambda: c.alive == [1, 2, 3]) and probe() == [True, True]
    both, none, second = [True, True], [False, False], [False, True]
    assert out == {'allowed': both, 'blocked': none, 'disabledWan': second, 'vpnStarting': none, 'vpnUp': none, 'globalVpn': none,
                   'exemptFromGlobalVpn': both, 'unhealthyWan': second}, out
    return out


@check('home_reaches_its_own_forward_by_the_public_address')
def _(b):
    """Hairpin: the same address works at home and outside, but opens nothing that policy closes."""
    c, l = b.core, b.lab
    l.spawn(LAN, 'python3', '-u', '-c', ECHO, A)
    time.sleep(.4)
    rows = [{'wan': w, 'protocol': p, 'port': port, 'device': 1, 'toPort': 46000} for w, p, port in ((1, 'tcp', 8080), (2, 'tcp', 8080), (1, 'udp', 8081), (1, 'udp', 53))]
    two = [device(1, 10), device(2, 11)]
    home = lambda src=B, dst=W1, kind='tcp', port=8080, **kw: l.ask(src, dst, kind, port, **kw)

    def put(**kw):
        b.set(**{'devices': two, 'firewall': {'blocks': [], 'forwards': rows}, **kw})
    b.set(devices=two)
    assert home() is None, 'control: without a forward there is nothing'
    put()
    c.account()
    before = copy.deepcopy(c.days)
    out = {'open': [home(), home(A), home(dst=W2), home(kind='udp', port=8081)], 'outside': l.ask('198.18.1.2', W1, 'tcp', 8080, ns=NET),
           'closed': [home(port=8082), home(dst=W3), home(port=46000), home(C6, 'fd42:6:1::1')], 'guest': home('10.200.1.10', ns=GUEST)}
    c.account()
    used = {k: [n - o for n, o in zip(v, before.get(day, {}).get(k, [0, 0]))] for day, e in c.days.items() for k, v in e.items() if k == 'd2'}
    # A forward of port 53 must not give anybody at home another resolver.
    b.set(dns={'blocked': ['ads.lab']}, devices=two, firewall={'blocks': [], 'forwards': rows})
    out['resolver'] = l.lookup('ads.lab', B, W1)
    put(devices=[device(1, 10), device(2, 11, blocked=True)])
    out['blockedClient'] = home()
    put(devices=[device(1, 10, blocked=True), device(2, 11)])
    out['blockedTarget'] = home()
    put(firewall={'blocks': [{'device': 2, 'protocol': 'tcp', 'port': 8080, 'destination': None}], 'forwards': rows})
    out['firewalledClient'] = home()
    put(wan={'enabled': [False, True, True]})
    out['disabledWan'] = [home(), home(dst=W2)]
    if 1 not in c.profiles:
        c.profile_import(1, 'wg1', l.wireguard(1), [])
    stop_server = ('ip', 'link', 'set', 'hnsw1', 'down')
    cmd(*stop_server, ns=NET)
    try:
        # The tunnel never comes up. A device that needs it stays off the internet; what is at home stays at home.
        put(vpn={'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}, rules=[rule(2, 'vpn', tunnels=[1])])
        out['vpnClient'] = [home(), l.ask(B), l.lookup(src=B, server=W1)]
        put(vpn={'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}, rules=[rule(1, 'vpn', tunnels=[1])])
        out['vpnTarget'] = home()
    finally:
        cmd('ip', 'link', 'set', 'hnsw1', 'up', ns=NET)
        b.set()
    gate = '10.200.0.1'
    assert out == {'open': [gate] * 4, 'outside': '198.18.1.2', 'closed': [None] * 4, 'guest': None, 'resolver': 'RCODE3', 'blockedClient': None, 'blockedTarget': None,
                   'firewalledClient': None, 'disabledWan': [None, gate], 'vpnClient': [gate, None, None], 'vpnTarget': None}, out
    assert not any(any(v) for v in used.values()), ('traffic at home counted as internet use', used)
    return out


@check('path_needs_a_resolver_that_answers')
def _(b):
    # An error reply proves that something answers, not that names resolve on this path.
    c, l = b.core, b.lab
    b.set()
    assert c.alive == [1, 2, 3] and l.ask() == W1
    l.resolver(root=False)
    try:
        raw = cmd('python3', '-c', ROOT, W1, DNS, ns=GW).strip()
        assert raw not in ('', '0'), 'control: the server must answer with an error, not stay silent'
        assert b.until(lambda: c.alive == []) and l.ask() is None and l.ask(C6) is None, c.rtt
    finally:
        l.resolver()
    assert b.until(lambda: c.alive == [1, 2, 3]) and l.ask() == W1 and cmd('python3', '-c', ROOT, W1, DNS, ns=GW).strip() == '0'
    return {'rcodeWithoutRoot': int(raw)}


def link_local(ns, dev):
    return next(a['local'] for a in json.loads(cmd('ip', '-6', '-j', 'address', 'show', 'dev', dev, 'scope', 'link', ns=ns))[0]['addr_info'] if 'local' in a)


@check('link_local_source_stays_on_the_lan')
def _(b):
    # Any client has a link-local address, and no per-device rule can name it.
    c, l = b.core, b.lab
    if 3 not in c.profiles:
        c.profile_import(3, 'raw', l.xray(3, 'raw'), [DNS])
        time.sleep(1)
    source, router = link_local(LAN, 'hncli'), link_local(GW, 'hnlan')
    connect = lambda src: cmd('python3', '-c', CONNECT6, src, 'fd42:6:9::10', 'hncli', ns=LAN).strip()
    sniff = [capture(GW, f'hnw{i}', 'ip6 and dst host fd42:6:9::10') for i in (1, 2, 3)]
    b.set(devices=[device(1, 10)])
    out = {'routed': connect(source)}
    leaked = sum((captured(p) for p in sniff), [])
    control = capture(GW, 'hnw1', 'ip6 and dst host fd42:6:9::10')
    assert connect(C6) == 'CONNECTED' and captured(control), 'positive control'
    # Xray accepts on the router itself, where the kernel's own refusal to forward does not apply.
    vpn = {'tunnels': [{'id': 3, 'enabled': True, 'bond': False}]}
    b.set(devices=[device(1, 10)], vpn=vpn, rules=[rule(None, 'vpn', tunnels=[3])])
    assert b.until(lambda: c.up == [3], 30), c.rtt
    assert connect(C6) == 'CONNECTED', 'positive control'
    out['throughXray'] = connect(source)
    # The router's link-local address is a usual DNS server for IPv6 clients.
    l.dnslog.write_text('')
    query = lambda name: cmd('python3', '-c', QUERY6, source, router, 'hncli', f'{name}.gateway.lab', ns=LAN).strip()
    out['dnsWithTunnel'], log = query('llup'), l.dnslog.read_text()
    assert f'llup.gateway.lab from {XRAY_EXIT}' in log or 'llup' not in log, log
    c.tunnels[3]['process'].kill()
    for _i in range(c.TUNNEL_FAILURES + 1):
        c.tunnel_health[3].update(False)
    c.install(c.config)
    assert c.up == []
    l.dnslog.write_text('')
    out['dnsWithoutTunnel'], log = query('lldown'), l.dnslog.read_text()
    # One device is for VPN only. A question from its link-local address cannot be told apart
    # from another device's, so it must not reach the ordinary resolver either.
    b.set(devices=[device(1, 10)], vpn=vpn, rules=[rule(1, 'vpn', tunnels=[3])])
    l.dnslog.write_text('')
    out['dnsBesideVpnOnlyDevice'] = query('llmixed')
    time.sleep(.3)
    log += l.dnslog.read_text()
    assert 'llmixed' not in log, (out, log)
    b.set()
    # Never answered, with or without a policy (AUDIT F4). Positive control: the rule itself counted the questions.
    if c.p.dataplane == 'nftables':
        counter = lambda: int(re.search(r'counter packets (\d+) [^\n]*comment "link_local_dns"', cmd('nft', 'list', 'chain', 'inet', 'hn_core', 'admit', ns=GW))[1])
    else:
        counter = lambda: int(re.search(r'\[(\d+):\d+\] -A HN_ADMIT -s fe80::/10 -p udp -m udp --dport 53 -j DROP', cmd('ip6tables-legacy-save', '-c', '-t', 'mangle', ns=GW))[1])
    before = counter()
    out['dnsWithoutPolicy'] = query('llfree')
    assert out['dnsWithoutPolicy'] == 'DENIED' and counter() > before, ('positive control', out)
    assert not leaked and out['routed'] == out['throughXray'] == 'DENIED' and out['dnsWithoutTunnel'] == 'DENIED' and 'lldown' not in log, (out, leaked[:2], log)
    return out


@check('tunnel_ports_are_closed_to_every_zone')
def _(b):
    # Resolvers 5301-5308, Xray's DNS inputs 5351-5358 and its proxy ports 12341-12348.
    c, l = b.core, b.lab
    for i, make in ((1, lambda: (l.wireguard(1), [])), (3, lambda: (l.xray(3, 'raw'), [DNS]))):
        if i not in c.profiles:
            text, dns = make()
            c.profile_import(i, f't{i}', text, dns)
    time.sleep(1)
    vpn = {'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in (1, 3)]}
    b.set(devices=[device(1, 10), device(2, 11)], vpn=vpn, rules=[rule(1, 'vpn', tunnels=[1]), rule(2, 'vpn', tunnels=[3])])
    assert b.until(lambda: c.up == [1, 3], 30), c.rtt
    sweep = lambda ns, *pairs: json.loads(cmd('python3', '-c', SWEEP, *pairs, ns=ns, timeout=40))
    router = sweep(GW, '10.200.0.1,10.200.0.1', 'fd42:6:200::1,fd42:6:200::1')
    assert {(k, p) for k, _a, p in router} >= {(k, p) for k in ('tcp', 'udp') for p in (5301, 5303)}, f'positive control {router}'
    lan = sweep(LAN, *(f'{s},{"fd42:6:200::1" if ":" in s else "10.200.0.1"}' for s in (A, B, C6, D6)))
    guest = sweep(GUEST, '10.200.1.10,10.200.1.1', 'fd42:6:201::10,fd42:6:201::1', '10.200.1.10,10.200.0.1')
    assert not lan and not guest, (lan, guest)
    assert l.lookup('open.gateway.lab') == ECHO4 and l.lookup('open.gateway.lab', B) == ECHO4 and l.lookup('open.gateway.lab', '10.200.1.10', '10.200.1.1', GUEST) == ECHO4
    return {'openOnTheRouterItself': sorted({p for _k, _a, p in router}), 'openToClients': 0, 'portsTried': 24}


def kernel_state(c):
    """Everything the core owns in the kernel, without counters, handles and handshakes."""
    if c.p.dataplane == 'nftables':
        text = re.sub(r'packets \d+ bytes \d+', '', cmd('nft', 'list', 'table', 'inet', 'hn_core', ns=GW))
        # Counters outlive a change, so one that was gone for a while is listed last. Their order means nothing.
        block = r'\tcounter (\S+) \{[^}]*\}\n'
        rows = sorted(f'counter {x}' for x in re.findall(block, text)) + re.sub(block, '', text).splitlines()
    else:
        rows = [f'{t} {x}' for t in ('iptables', 'ip6tables') for x in cmd(f'{t}-legacy-save', ns=GW).splitlines() if x[:1] in '*:-']
        rows = [re.sub(r' \[\d+:\d+\]', '', x) for x in rows] + sorted(cmd('ipset', 'list', '-n', ns=GW).split())
    for fam in ('-4', '-6'):
        # Rules of one priority match different devices, marks or addresses, so only the order of the priorities counts.
        rows += sorted((f'{x} [{fam}]' for x in cmd('ip', fam, 'rule', 'show', ns=GW).splitlines()), key=lambda x: (int(x.split(':')[0]), x))
        rows += sorted(f'{x} [{fam}]' for x in cmd('ip', fam, 'route', 'show', 'table', 'all', ns=GW).splitlines() if re.search(r'table 1\d\d\b', x))
    for dev in ('hnlan', 'hnguest', 'hnifbd', 'hnifbu', 'hnw1', 'hnw2', 'hnw3'):
        # Listed as they were made, and each names its parent. The classes left out are the flows of this moment.
        rows += sorted(f'{dev} ' + re.sub(r'\b[89a-f][0-9a-f]{3}:', 'auto:', x) for kind in ('qdisc', 'class') for x in cmd('tc', kind, 'show', 'dev', dev, ns=GW).splitlines()
                       if not x.startswith(('class fq_codel', 'class cake')))
        rows += [f'{dev} {side} {re.sub("(fh|handle) [0-9a-fx:]+|index [0-9]+", "", x)}' for side in ('ingress', 'egress', 'root') for x in cmd('tc', 'filter', 'show', 'dev', dev, side, ns=GW, check=False).stdout.splitlines()]
    rows += sorted(x.split(':')[1].strip() for x in cmd('ip', '-o', 'link', 'show', ns=GW).splitlines())
    rows += [f'dns{tid} {(hn_core.RUN / f"dns{tid}.conf").read_text()} running={p.poll() is None}' for tid, p in sorted(c.dns.items())]
    # Handles from 8000: on are numbers the kernel hands out itself.
    return [re.sub(r'\b[89a-f][0-9a-f]{3}:', 'auto:', x).rstrip() for x in rows]


def differ(want, got):
    return {'missing': [x for x in want if x not in got][:8], 'extra': [x for x in got if x not in want][:8], 'moved': [(x, y) for x, y in zip(want, got) if x != y][:8] if sorted(want) == sorted(got) else None}


@check('failure_at_every_step_rolls_back')
def _(b):
    """Each kernel command of a change fails once. The old policy must come back whole, and a
    VPN-only device must never use a WAN directly meanwhile."""
    c, l = b.core, b.lab
    for i in (1, 2):
        if i not in c.profiles:
            c.profile_import(i, f'wg{i}', l.wireguard(i), [])
    vpn = lambda *ids: {'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in ids]}
    old = dict(devices=[device(1, 10, downKbit=20000), device(2, 11)], vpn=vpn(1), rules=[rule(1, 'vpn', tunnels=[1])])
    new = b.set(devices=[device(1, 10, downKbit=30000, upKbit=9000, group=1), device(2, 11, dailyBytes=10 ** 9)], groups=[group(1, downKbit=40000)], vpn=vpn(1, 2),
                rules=[rule(1, 'vpn', tunnels=[1, 2]), rule(2, 'preferred', 2)], dns={'blocked': ['ads.lab']},
                wan={'order': [2, 1, 3], 'shape': [{'downKbit': 60000, 'upKbit': 30000, 'downMinKbit': 0, 'upMinKbit': 0}, None, None]},
                firewall={'blocks': [], 'forwards': [{'wan': 1, 'protocol': 'tcp', 'port': 8080, 'device': 2, 'toPort': 46000}]})
    b.set(**old)
    assert b.until(lambda: c.up == [1]) and l.ask() == '10.250.1.2', c.rtt
    before, revision, real, driver = kernel_state(c), c.revision, hn_core.cmd, c.dataplane.cmd
    count, broken, calls = [0], [None], []

    def failing(*args, **kw):
        if kw.get('check', True):
            count[0] += 1
            calls.append(' '.join(map(str, args[:5])))
            if broken[0] and broken[0](count[0]):
                raise RuntimeError('LAB_STEP')
        return real(*args, **kw)

    def attempt(rule_, want):
        count[0], broken[0] = 0, rule_
        calls.clear()
        hn_core.cmd = c.dataplane.cmd = failing
        try:
            c.apply(new, c.revision)
            assert not want, 'accepted although a step failed'
        except RuntimeError as e:
            assert want, e
        finally:
            hn_core.cmd, c.dataplane.cmd = real, driver
        return count[0]
    # A client that keeps asking, and an ear on every uplink for its question outside the tunnel.
    chatter = l.spawn(LAN, 'python3', '-c', f"import socket,time\ns=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind(('{A}',45001))\nwhile True:s.sendto(b'x',('{ECHO4}',46000));time.sleep(.02)")
    sniff = [capture(NET, f'hnx{i}', f'src host {w} and dst host {ECHO4} and udp port 46000') for i, w in ((1, W1), (2, W2), (3, W3))]
    steps, bad, slow, leaked = [], [], 0, None
    try:
        total = attempt(None, False)
        names = list(calls)
        b.set(**old)
        assert b.until(lambda: c.up == [1] and kernel_state(c) == before), ('control: the way back without a failure', c.up, differ(before, kernel_state(c)))
        revision = c.revision
        for n in range(1, total + 1):
            start = time.monotonic()
            attempt(lambda k, n=n: k == n, True)
            slow = max(slow, time.monotonic() - start)
            after = kernel_state(c)
            steps.append(names[n - 1])
            if after != before or c.revision != revision or c.unfinished:
                bad.append({'step': n, 'command': names[n - 1], 'unfinished': c.unfinished, 'missing': [x for x in before if x not in after][:4], 'extra': [x for x in after if x not in before][:4]})
                b.set(**old)
                assert b.until(lambda: kernel_state(c) == before), bad
                revision = c.revision
        # The kernel refuses everything from some step on, the rollback included. It must heal by itself.
        for n in (1, total // 3, 2 * total // 3, total):
            attempt(lambda k, n=n: k >= n, True)
            assert l.ask() in (None, '10.250.1.2'), n

            def heal():
                try:
                    c.tick()
                except hn_core.DataplaneError:
                    pass
                return kernel_state(c) == before
            end = time.monotonic() + 30
            while not heal():
                assert time.monotonic() < end, ('did not heal', n, [x for x in before if x not in kernel_state(c)][:6], [x for x in kernel_state(c) if x not in before][:6])
                time.sleep(.5)
        assert chatter.poll() is None, 'control: the client went on asking'
        leaked = heard(sniff, 46000)
    finally:
        hn_core.stop(chatter)
        for p in sniff:
            hn_core.stop(p)
    assert not bad and not leaked, (bad[:6], len(bad), leaked[:3])
    assert b.until(lambda: c.up == [1]) and l.ask() == '10.250.1.2' and l.ask(B) == W1
    return {'stepsFailedOneByOne': total, 'slowestRollbackSeconds': round(slow, 1), 'packetsOutsideTunnel': 0}


# Numbered blocks at a fixed pace; the client proves that none is lost, doubled or changed.
BLOCKS = '''import socket,sys,threading,time
l=socket.create_server((sys.argv[1],46520))
def serve(s):
 start=time.monotonic();n=0
 try:
  while True:s.sendall(n.to_bytes(8,'big')*128);n+=1;time.sleep(max(0,start+n*1024*8/float(sys.argv[2])-time.monotonic()))
 except OSError:s.close()
while True:threading.Thread(target=serve,args=(l.accept()[0],),daemon=True).start()
'''
TAKE = '''import json,select,socket,sys,time
s=socket.create_connection((sys.argv[2],46520),9,(sys.argv[1],0));s.settimeout(.3);n=got=0;b=bytearray();last=time.monotonic();gap=0;ok=True;why='stopped'
while not select.select([sys.stdin],[],[],0)[0]:
 try:d=s.recv(65536)
 except TimeoutError:continue
 except OSError as e:why=str(e);break
 if not d:why='closed';break
 now=time.monotonic();gap=max(gap,now-last);last=now;got+=len(d);b+=d
 while len(b)>=1024:ok&=bytes(b[:1024])==n.to_bytes(8,'big')*128;n+=1;del b[:1024]
print(json.dumps({'end':why,'intact':ok,'bytes':got,'longestGapSeconds':round(max(gap,time.monotonic()-last),1)}))
'''


@check('rollback_during_transfers')
def _(b):
    """Changes fail halfway while a VPN-only device and a direct one download. Both downloads must go on, whole; nothing
    of the first one may be seen outside its tunnel; routes, firewall, queues and names are the old ones; and what
    was used is counted once."""
    c, l, out = b.core, b.lab, {}
    if 1 not in c.profiles:
        c.profile_import(1, 'wg1', l.wireguard(1), [])
    vpn = {'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}
    shape = lambda k: {'shape': [{'downKbit': k, 'upKbit': k, 'downMinKbit': 0, 'upMinKbit': 0}, None, None]}
    old = dict(devices=[device(1, 10), device(2, 11, downKbit=20000, dailyBytes=10 ** 9)], vpn=vpn, rules=[rule(1, 'vpn', tunnels=[1])], wan=shape(50000))
    new = b.set(devices=[device(1, 10, group=1), device(2, 11, downKbit=9000, dailyBytes=10 ** 9)], groups=[group(1, downKbit=40000)], vpn=vpn, rules=[rule(1, 'vpn', tunnels=[1])],
                wan={'order': [2, 1, 3], **shape(30000)}, dns={'blocked': ['ads.lab']})
    b.set(**old)
    assert b.until(lambda: c.up == [1]) and l.ask() == '10.250.1.2' and l.ask(B) == W1, c.rtt
    # What is left of a quota shrinks while the downloads go on. That it is counted once is checked at the end.
    state = lambda: [re.sub(r'over \d+ bytes( used \d+ bytes)?|--bytes-lt \d+', 'REST', x) for x in kernel_state(c)]
    before, revision, real, driver, whole = state(), c.revision, hn_core.cmd, c.dataplane.cmd, c.p
    count, stop_at = [0], [0]

    def failing(*args, **kw):
        if kw.get('check', True):
            count[0] += 1
            if count[0] == stop_at[0]:
                raise RuntimeError('LAB_STEP')
        return real(*args, **kw)

    def attempt(n):
        count[0], stop_at[0] = 0, n
        hn_core.cmd = c.dataplane.cmd = failing
        try:
            c.apply(new, c.revision)
            return True
        except RuntimeError:
            return False
        finally:
            hn_core.cmd, c.dataplane.cmd = real, driver
    server = l.spawn(NET, 'python3', '-c', BLOCKS, ECHO4, 1_500_000)
    time.sleep(.7)
    ears = [capture(NET, f'hnx{i}', f'src host {w} and dst host {ECHO4} and port 46520 or src port 45999') for i, w in ((1, W1), (2, W2), (3, W3))]
    c.account()
    counted = c.usage('d2', 'day')
    takes = {x: l.spawn(LAN, 'python3', '-c', TAKE, x, ECHO4, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) for x in (A, B)}
    try:
        for _i in range(3):
            c.tick()
            time.sleep(.5)
        assert all(p.poll() is None for p in takes.values()), 'control: both downloads run'
        assert attempt(0), 'control: without a failure the change is accepted'
        total = count[0]
        b.set(**old)
        revision, slow = c.revision, 0
        for n in sorted({1, total, *(total * k // 7 for k in range(1, 7))}):
            start = time.monotonic()
            assert not attempt(n), n
            slow = max(slow, time.monotonic() - start)
            assert c.revision == revision and not c.unfinished, n
            assert b.until(lambda: state() == before, 10), (n, differ(before, state()))
        out |= {'steps': total, 'slowestRollbackSeconds': round(slow, 1)}
        # An uplink moves to another address and its routes cannot be set: it counts as down, and nothing else changes.
        w = whole.wans
        moved = dataclasses.replace(whole, wans=(*w[:2], dataclasses.replace(w[2], via4='10.103.1.77')))

        def refuse(*args, **kw):
            if args[:5] == ('ip', '-4', 'route', 'add', 'default') and 103 in args:
                raise RuntimeError('LAB_ROUTE')
            return real(*args, **kw)
        hn_core.cmd = refuse
        try:
            c.move_wans(moved)
        finally:
            hn_core.cmd = real
        assert c.p.wans[2].dev == 'hn-down3' and b.until(lambda: c.alive == [1, 2]) and l.ask(B) == W1, c.alive
        c.move_wans(whole)
        assert b.until(lambda: c.alive == [1, 2, 3]) and l.ask() == '10.250.1.2', c.rtt
        assert all(p.poll() is None for p in takes.values()), 'a download ended'
        rows = {x: json.loads(p.communicate('\n', timeout=10)[0]) for x, p in takes.items()}
        names = l.lookup(), l.lookup('ads.lab')
        c.account()
        out |= {'vpnDevice': rows[A], 'directDevice': rows[B], 'countedBytes': c.usage('d2', 'day') - counted}
        outside = [[x for x in captured(e) if f'{ECHO4}.46520' in x] for e in ears]
    finally:
        for p in (*takes.values(), server, *ears):
            hn_core.stop(p)
    assert all(r['intact'] and r['end'] == 'stopped' and r['bytes'] > 10 ** 6 for r in rows.values()), out
    # The direct device shows that the ear on uplink 1 hears; its address there is that of the uplink, so tell them apart by port.
    assert len(outside[0]) > 20 and not outside[1] and not outside[2], ('control or leak', [len(x) for x in outside])
    ports = {x.split(f'{W1}.')[1].split()[0].rstrip(':') for x in outside[0] if f'{W1}.' in x}
    assert len(ports) == 1, ('a second connection was seen outside the tunnel', ports)
    assert names[0] == ECHO4 and names[1] != '0.0.0.0', names
    assert rows[B]['bytes'] < out['countedBytes'] < 1.15 * rows[B]['bytes'] + 300_000, out
    return out


def reset(lab):
    """Return the gateway namespace to its pre-core state, as after a reboot."""
    cmd('nft', 'flush', 'ruleset', ns=GW)
    cmd('conntrack', '-F', ns=GW, check=False)
    for ifb in ('hnifbd', 'hnifbu'):
        cmd('ip', 'link', 'del', ifb, ns=GW, check=False)
    for z in lab_platform().zones:
        cmd('tc', 'qdisc', 'del', 'dev', z.dev, 'clsact', ns=GW, check=False)
    for fam in ('-4', '-6'):
        for pref in (50, 60, 70, 80):
            while cmd('ip', fam, 'rule', 'del', 'pref', pref, ns=GW, check=False).returncode == 0:
                pass
        for table in (101, 102, 103):
            cmd('ip', fam, 'route', 'flush', 'table', table, ns=GW, check=False)
    cmd('ip', 'mptcp', 'endpoint', 'flush', ns=GW, check=False)


def lab_platform():
    from hn_platform import LAB
    return LAB


def main():
    only = set(sys.argv[1:])
    if unknown := only - {name for name, _ in check.tests}:
        raise SystemExit(f'UNKNOWN_TEST {" ".join(sorted(unknown))}')
    lab, state = Lab(), Path(tempfile.mkdtemp(prefix='hn-qualify-', dir='/run'))
    bench = None
    try:
        lab.start()
        core = Core(state=state)
        core.start()
        bench = Bench(core, lab)
        assert bench.until(lambda: core.alive == [1, 2, 3]), core.rtt
        for name, fn in check.tests:
            if only and name not in only:
                continue
            start = time.monotonic()
            try:
                row = {'name': name, 'status': 'PASS', 'evidence': fn(bench)}
            except Exception as e:
                tb = traceback.extract_tb(e.__traceback__)
                at = [f'{Path(f.filename).name}:{f.lineno} {f.line}' for f in tb if 'gateway' in f.filename][:4]
                row = {'name': name, 'status': 'FAIL', 'error': f'{type(e).__name__}: {str(e)[:900]}', 'at': at,
                       'events': bench.core.events[-5:],
                       'logs': {str(f): f.read_text(errors='replace')[-700:] for d in ('/run/hn-core', '/run/hn-lab') for f in Path(d).glob('xray*.log')}}
                for i in (1, 2, 3):
                    lab.outage(i, False)
                    lab.netem(i)
            row['seconds'] = round(time.monotonic() - start, 1)
            results.append(row)
            print('HN_TEST', json.dumps(row), flush=True)
    finally:
        if bench:
            bench.core.close()
        lab.close()
        shutil.rmtree(state, ignore_errors=True)
        left = cmd('ip', 'netns', 'list').strip()
        print('HN_CLEANUP', left or 'EMPTY', flush=True)
    failed = [r['name'] for r in results if r['status'] != 'PASS']
    print('HN_RESULT', json.dumps({'passed': len(results) - len(failed), 'failed': failed}), flush=True)


if __name__ == '__main__':
    main()
