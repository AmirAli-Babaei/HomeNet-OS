"""Run Ali's packet-level suite against the xtables dataplane on Linux 4.19.

As on the vendor kernels, the core runs without a namespace of its own (ns=None):
this process moves into the gateway's namespace once the lab around it is up."""
import dataclasses
import functools
import os
from pathlib import Path

import hn_platform

hn_platform.LAB = dataclasses.replace(hn_platform.LAB, dataplane='xtables', mptcp=False)
import hn_core
import hn_lab
import qualify

real = hn_core.cmd
ROUTER = dataclasses.replace(hn_platform.LAB, ns=None)


def without_mptcp(*args, **kw):
    if 'mptcp' in ' '.join(map(str, args[:3])):
        return ''
    return real(*args, **kw)


def start(self):
    lab_start(self)
    Path('/etc/resolv.conf').write_text('nameserver 127.0.0.1\noptions timeout:1 attempts:2\n')
    with open(f'/run/netns/{hn_lab.GW}') as f:
        os.setns(f.fileno(), os.CLONE_NEWNET)


def reset(lab):
    lab_reset(lab)
    for tool in ('iptables-legacy', 'ip6tables-legacy'):
        for table in ('mangle', 'nat', 'filter'):
            real(tool, '-t', table, '-F')
            real(tool, '-t', table, '-X')
    # Lists hold references to their members until they are flushed.
    real('ipset', 'flush')
    real('ipset', 'destroy')


lab_start, lab_reset = hn_lab.Lab.start, qualify.reset
hn_lab.Lab.start, qualify.reset = start, reset
hn_lab.cmd = qualify.cmd = without_mptcp
qualify.Core = functools.partial(hn_core.Core, ROUTER)
qualify.check.tests[:] = [t for t in qualify.check.tests if t[0] != 'bonding_mptcp']


@qualify.check('foreign_firewall_flush_is_repaired')
def _(b):
    """fw3 or a vendor daemon may rebuild the built-in chains at any time."""
    b.set()
    assert b.lab.ask() == qualify.W1
    real('iptables-legacy', '-t', 'mangle', '-F', 'PREROUTING')
    real('iptables-legacy', '-F', 'FORWARD')
    b.core.tick()
    b.core.tick()
    rows = real('iptables-legacy-save')
    assert '-A PREROUTING -j HN_PRE' in rows and '-A FORWARD -j HN_FWD' in rows
    assert b.lab.ask() == qualify.W1
    return 'both hooks return within two ticks'


@qualify.check('quota_survives_foreign_table_replace')
def _(b):
    import json, subprocess
    c, l = b.core, b.lab
    used = c.usage('d9', 'day')
    b.set(devices=[qualify.device(9, 10, dailyBytes=used + 400000)])
    for _i in range(6):
        real('iptables-legacy', '-t', 'mangle', '-A', 'OUTPUT', '-m', 'comment', '--comment', 'other', '-j', 'ACCEPT')
        real('iperf3', '-c', hn_lab.ECHO4, '-B', qualify.A, '-p', 5201, '-n', '200K', '-R', '--connect-timeout', 1000, '--rcv-timeout', 1500, ns=hn_lab.LAN, check=False, timeout=30)
    c.account()
    total = c.usage('d9', 'day') - used
    real('iptables-legacy', '-t', 'mangle', '-F', 'OUTPUT')
    l.speed_servers()
    assert 300000 < total <= 400000 and l.ask() is None, total
    return {'limit': 400000, 'passed': total}


def drain(l, times):
    for _i in range(times):
        real('iperf3', '-c', hn_lab.ECHO4, '-B', qualify.A, '-p', 5201, '-n', '200K', '-R', '--connect-timeout', 1000, '--rcv-timeout', 1500, ns=hn_lab.LAN, check=False, timeout=30)


@qualify.check('counters_and_quota_survive_mangle_flush')
def _(b):
    c, l = b.core, b.lab
    used = c.usage('d8', 'day')
    b.set(devices=[qualify.device(8, 10, dailyBytes=used + 400000)])
    assert l.ask() == qualify.W1
    for tool in ('iptables-legacy', 'ip6tables-legacy'):
        real(tool, '-t', 'mangle', '-F')
    c.tick()
    c.tick()
    before = c.usage('d8', 'day')
    assert l.ask(qualify.C6)
    c.account()
    six = c.usage('d8', 'day') - before
    drain(l, 1)
    c.account()
    grown = c.usage('d8', 'day') - before
    drain(l, 4)
    c.account()
    total = c.usage('d8', 'day') - used
    l.speed_servers()
    # iperf3 sends whole 128 KiB blocks, so 200K is 262144 bytes plus headers: neither lost nor counted twice.
    assert 0 < six < 5000 and 262144 < grown < 280000, (six, grown)
    assert 268000 < total <= 400000 and l.ask() is None and l.ask(qualify.C6) is None, total
    return {'v6': six, 'grown': grown, 'limit': 400000, 'passed': total}


@qualify.check('full_flush_and_chain_removal_is_repaired')
def _(b):
    c, l = b.core, b.lab
    b.set(devices=[qualify.device(1, 10), qualify.device(2, 11, blocked=True)])
    for tool in ('iptables-legacy', 'ip6tables-legacy'):
        for table in ('mangle', 'nat', 'filter'):
            real(tool, '-t', table, '-F')
            real(tool, '-t', table, '-X')
    c.tick()
    c.tick()
    for tool in ('iptables-legacy', 'ip6tables-legacy'):
        rows = real(f'{tool}-save')
        assert all(f'-A {hook} -j {chain}' in rows for table in hn_core.hn_backend.hn_xtables.HOOKS.values() for hook, chain in table), rows
    before = c.usage('d1', 'day')
    assert l.ask() == qualify.W1 and l.ask(qualify.C6) and l.ask(qualify.B) is None and l.ask(qualify.D6) is None
    c.account()
    assert c.dataplane.intact and c.usage('d1', 'day') > before
    return 'hooks, policy and counters return within two ticks'


@qualify.check('restart_without_reboot')
def _(b):
    c, l = b.core, b.lab
    b.set(devices=[qualify.device(1, 10, dailyBytes=10 ** 9)])
    drain(l, 1)
    c.account()
    rev, used = c.revision, c.usage('d1', 'day')
    # The same priorities as HomeNet's, as mwan3 or netifd might use them.
    foreign = (('pref', 70, 'fwmark', '0x100/0xf00', 'lookup', 250), ('pref', 80, 'to', '192.0.2.1', 'lookup', 250))
    for r in foreign:
        real('ip', 'rule', 'add', *r)
    try:
        c.close()
        b.core = c = qualify.Core(state=c.state)
        c.start()
        assert b.until(lambda: c.alive == [1, 2, 3]), c.rtt
        c.account()
        now = c.usage('d1', 'day')
        assert c.revision == rev and 200000 < used <= now < used + 20000, (rev, used, now)
        assert l.ask() == qualify.W1 and l.ask(qualify.C6)
        left = [r for r in real('ip', 'rule', 'show').splitlines() if 'lookup 250' in r]
        assert len(left) == 2, left
    finally:
        for r in foreign:
            real('ip', 'rule', 'del', *r, check=False)
    return {'dayBytes': used, 'afterRestart': now}


@qualify.check('restart_after_crash')
def _(b):
    """SIGKILL leaves dnsmasq behind, holding port 53."""
    c, l = b.core, b.lab
    b.set(devices=[qualify.device(1, 10)])
    orphan = c.dns[0]
    c.account()
    c.save()
    c.probe.kill()
    c.probe.wait()
    b.core = c = qualify.Core(state=c.state)
    c.start()
    assert b.until(lambda: c.alive == [1, 2, 3]), c.rtt
    assert orphan.wait(timeout=5) == -9 and c.dns[0].poll() is None
    assert l.lookup('after-crash.gateway.lab') == hn_lab.ECHO4 and l.ask() == qualify.W1
    return 'orphan ended, DNS and routing work'


@qualify.check('foreign_port_mapping_opens_nothing')
def _(b):
    """Another program (fw3, a vendor daemon, UPnP) translates a port: without a forward of ours it stays closed."""
    c, l = b.core, b.lab
    l.spawn(hn_lab.LAN, 'python3', '-u', '-c', hn_lab.ECHO, qualify.A)
    qualify.time.sleep(.4)
    row = ('-i', 'hnw1', '-p', 'tcp', '--dport', 8099, '-j', 'DNAT', '--to-destination', f'{qualify.A}:46000')
    inbound = lambda port: l.ask('198.18.1.2', qualify.W1, 'tcp', port, ns=hn_lab.NET)
    b.set(devices=[qualify.device(1, 10)], firewall={'blocks': [], 'forwards': [{'wan': 1, 'protocol': 'tcp', 'port': 8080, 'device': 1, 'toPort': 46001}]})
    real('iptables-legacy', '-t', 'nat', '-I', 'PREROUTING', 1, *row)
    try:
        foreign = inbound(8099)
        hits = int(next(x for x in real('iptables-legacy-save', '-c', '-t', 'nat').splitlines() if 'dport 8099' in x)[1:].split(':')[0])
    finally:
        real('iptables-legacy', '-t', 'nat', '-D', 'PREROUTING', *row)
    b.set(devices=[qualify.device(1, 10)], firewall={'blocks': [], 'forwards': [{'wan': 1, 'protocol': 'tcp', 'port': 8080, 'device': 1, 'toPort': 46000}]})
    own = inbound(8080)
    assert hits > 0 and foreign is None and own == '198.18.1.2', (hits, foreign, own)
    return {'foreignMappingHits': hits, 'foreign': foreign, 'own': own}


PING6 = '''import socket,sys,struct
src,dst,dev=sys.argv[1:4];n=socket.if_nametoindex(dev);s=socket.socket(socket.AF_INET6,socket.SOCK_RAW,socket.IPPROTO_ICMPV6);s.settimeout(2)
s.bind((src,0,0,n if src.startswith('fe80') else 0));s.setsockopt(socket.IPPROTO_IPV6,socket.IPV6_MULTICAST_IF,n)
try:
 s.sendto(struct.pack('!BBHHH',128,0,0,77,1),(dst,0,0,n if dst[:2] in ('fe','ff') else 0))
 while (r:=s.recv(2048))[:1]!=bytes([129]) or r[4:6]!=bytes([0,77]):pass
 print('REPLY')
except OSError:print('SILENT')
'''


@qualify.check('ipv6_clients_reach_the_router_itself')
def _(b):
    """Neighbour discovery, router solicitation and DHCPv6 use link-local or multicast addresses."""
    import json
    c, l = b.core, b.lab
    if 3 not in c.profiles:
        c.profile_import(3, 'raw', l.xray(3, 'raw'), [hn_lab.DNS])
        qualify.time.sleep(1)
    local = lambda ns, dev: next(a['local'] for a in json.loads(real('ip', '-6', '-j', 'address', 'show', 'dev', dev, 'scope', 'link', ns=ns))[0]['addr_info'] if 'local' in a)
    client, router = local(hn_lab.LAN, 'hncli'), local(None, 'hnlan')
    ping = lambda src, dst: real('python3', '-c', PING6, src, dst, 'hncli', ns=hn_lab.LAN).strip()

    def all_ways():
        # A fresh neighbour entry, asked for from the link-local address.
        real('ip', '-6', 'neigh', 'flush', 'dev', 'hncli', ns=hn_lab.LAN)
        return {'linkLocal': ping(client, router), 'allRouters': ping(client, 'ff02::2'), 'global': ping(qualify.C6, 'fd42:6:200::1')}
    b.set()
    out = {'noPolicy': all_ways()}
    # Its own traffic goes through Xray, which must not swallow what is meant for the router.
    b.set(devices=[qualify.device(1, 10)], vpn={'tunnels': [{'id': 3, 'enabled': True, 'bond': False}]}, rules=[qualify.rule(1, 'vpn', tunnels=[3])])
    assert b.until(lambda: c.up == [3], 30), c.rtt
    out['xrayDevice'] = all_ways()
    closed = real('python3', '-c', "import socket,sys\ns=socket.create_connection(('fd42:6:200::1',5305),2,(sys.argv[1],0));print('OPEN')", qualify.C6, ns=hn_lab.LAN, check=False)
    out['closedPort'] = closed.stdout.strip() or 'CLOSED'
    good = dict.fromkeys(('linkLocal', 'allRouters', 'global'), 'REPLY')
    assert out == {'noPolicy': good, 'xrayDevice': good, 'closedPort': 'CLOSED'}, out
    return out


if __name__ == '__main__':
    qualify.main()
