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


if __name__ == '__main__':
    qualify.main()
