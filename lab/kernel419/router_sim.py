"""Run the packaged OpenWrt service in the 4.19 guest with real netfilter and routing.

The files come from install-files.sh, unchanged. Only OpenWrt's own programs are stand-ins
(rc.common/procd, ubus, uci, fw3, dnsmasq's init): this proves the service, hold, rebuild and
rollback, not procd itself and not a modem."""
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import threading
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'openwrt'))
import qualify419  # noqa: F401  (moves this process into the router's network)
import hn_lab
from hn_core import cmd

S = Path('/run/sim')
STUBS, DUMP, UCI = S / 'bin', S / 'dump.json', S / 'uci.json'
SETUP, READY, PID = '/usr/sbin/homenet-setup', Path('/var/run/hn-core/ready'), Path('/var/run/hn-core/pid')
LAB_MARK = Path('/etc/homenet-gateway-lab')
CLIENT, CLIENT6, DELEGATED = '10.200.0.10', 'fd42:6:200::10', 'fd42:6:210::'


def script(file, body):
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(body)
    file.chmod(0o755)


# procd in a few lines: one instance, restarted one second after it ends, signalled by name.
RC = r'''#!/bin/sh
initscript=$1; action=$2; . "$initscript"
s=/run/sim/procd; mkdir -p $s
procd_open_instance() { :; }
procd_close_instance() { :; }
procd_set_param() { [ "$1" = command ] || return 0; shift; echo "$*" >> /run/sim/starts; rm -f $s/stop
  python3 /run/sim/procd.py "$@" >> /run/sim/service.log 2>&1 & }
procd_send_signal() { kill -"$3" "$(cat $s/child)" 2>/dev/null; }
case $action in
  start) start_service ;;
  stop) touch $s/stop; kill -TERM "$(cat $s/child 2>/dev/null)" 2>/dev/null ;;
  reload) reload_service ;;
  enable) touch $s/enabled ;;
  disable) rm -f $s/enabled ;;
esac
exit 0
'''
PROCD = '''import pathlib, subprocess, sys, time
s = pathlib.Path('/run/sim/procd')
while not (s / 'stop').exists():
    p = subprocess.Popen(sys.argv[1:]); (s / 'child').write_text(str(p.pid)); p.wait(); time.sleep(1)
'''
UCI_STUB = '''#!/usr/bin/python3
import json, sys
f = '/run/sim/uci.json'
d, a = json.load(open(f)), [x for x in sys.argv[1:] if x != '-q']
key, _, value = (a[1] if len(a) > 1 else '').partition('=')
if a[0] == 'get':
    if key not in d: sys.exit(1)
    print(' '.join(d[key]) if isinstance(d[key], list) else d[key])
elif a[0] == 'set': d[key] = value
elif a[0] == 'delete':
    if d.pop(key, None) is None: sys.exit(1)
elif a[0] == 'add_list': d[key] = d.get(key, []) + [value]
elif a[0] == 'del_list':
    d[key] = [x for x in d.get(key, []) if x != value]
    if not d[key]: del d[key]
json.dump(d, open(f, 'w'))
'''
# The shape of fw3's rules: own chains, hooked at the end; a reload replaces only its own.
FIREWALL = r'''#!/bin/sh
for t in iptables-legacy ip6tables-legacy; do
  $t -w 5 -D FORWARD -j vendor_fwd 2>/dev/null; $t -w 5 -t nat -D POSTROUTING -j vendor_nat 2>/dev/null
  $t-restore -w 5 --noflush <<R || exit 1
*filter
:vendor_fwd - [0:0]
-A vendor_fwd -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
-A vendor_fwd -i hnlan -j ACCEPT
-A vendor_fwd -j DROP
-A FORWARD -j vendor_fwd
COMMIT
*nat
:vendor_nat - [0:0]
-A vendor_nat -o hnw1 -j MASQUERADE
-A POSTROUTING -j vendor_nat
COMMIT
R
done
'''
DNSMASQ = r'''#!/bin/sh
kill "$(cat /run/sim/dnsmasq.pid 2>/dev/null)" 2>/dev/null; sleep .3
port=$(uci -q get 'dhcp.@dnsmasq[0].port')
exec dnsmasq --conf-file=/dev/null --no-resolv --no-hosts --bind-interfaces --listen-address=10.200.0.1 --port="${port:-53}" --server=198.18.9.53 --user=dnsmasq --pid-file=/run/sim/dnsmasq.pid
'''


FIBER = {'up': False, 'addr': '10.102.1.1'}  # the second uplink, as netifd sees it


def write_dump(wan='10.101.1.1', wan6='fd42:6:1::1', prefix=None, up=True):
    lan = {'interface': 'lan', 'up': True, 'l3_device': 'hnlan', 'ipv4-address': [{'address': '10.200.0.1', 'mask': 24}],
           'ipv6-address': [{'address': 'fd42:6:200::1', 'mask': 64}]}
    if prefix:
        lan['ipv6-prefix-assignment'] = [{'address': prefix, 'mask': 64, 'local-address': {'address': prefix + '1', 'mask': 64}}]
    rows = [lan, {'interface': 'wan', 'up': up, 'l3_device': 'hnw1', 'ipv4-address': [{'address': wan, 'mask': 24}], 'dns-server': [hn_lab.DNS],
                  'route': [{'target': '0.0.0.0', 'mask': 0, 'nexthop': '10.101.1.2'}]},
            {'interface': 'wan6', 'up': up, 'l3_device': 'hnw1', 'ipv6-address': [{'address': wan6, 'mask': 64}],
             'route': [{'target': '::', 'mask': 0, 'nexthop': 'fd42:6:1::2'}]},
            {'interface': 'fiber', 'up': FIBER['up'], **({'l3_device': 'hnw2', 'ipv4-address': [{'address': FIBER['addr'], 'mask': 24}],
             'route': [{'target': '0.0.0.0', 'mask': 0, 'nexthop': '10.102.1.2'}]} if FIBER['up'] else {})}]
    tmp = DUMP.with_suffix('.new')
    tmp.write_text(json.dumps({'interface': rows}))
    tmp.replace(DUMP)


def run(*args, ok=True, **env):
    p = subprocess.run(list(args), env={**os.environ, 'PATH': f'{STUBS}:{os.environ["PATH"]}', **env}, capture_output=True, text=True)
    assert not ok or p.returncode == 0, p.stdout + p.stderr
    return p


def until(what, seconds=60):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if what():
            return True
        time.sleep(.3)
    return False


def saved():
    """Everything that "disable" must bring back."""
    tables = [[x.split('] ')[-1] if x[0] == ':' else x for x in cmd(f'{t}-legacy-save').splitlines() if x[0] in '*-' or x[0] == ':' and 'vendor' in x] for t in ('iptables', 'ip6tables')]
    # An empty table and one that was never loaded are the same policy.
    tables = [[x for x, y in zip(t, t[1:] + ['*']) if not (x[0] == '*' and y[0] == '*')] for t in tables]
    routing = [cmd('ip', f, 'rule', 'show') + cmd('ip', f, 'route', 'show', 'table', 'main') for f in ('-4', '-6')]
    sysctl = {str(f): f.read_text() for f in Path('/proc/sys/net').glob('ipv4/conf/*/rp_filter')} | \
        {f: Path('/proc/sys/net', f).read_text() for f in ('ipv4/ip_forward', 'ipv6/conf/all/forwarding', 'ipv4/conf/all/src_valid_mark')}
    links = sorted(x['ifname'] for x in json.loads(cmd('ip', '-j', 'link')))
    return {'tables': tables, 'routing': routing, 'sysctl': sysctl, 'links': links, 'ipset': cmd('ipset', 'list', '-n'), 'uci': json.loads(UCI.read_text())}


def crossed():
    """LAN packets that reached the first operator, whatever their source address became."""
    return int(cmd('nft', '-j', 'list', 'counters', 'table', 'inet', 'sim', ns=hn_lab.ISP[0]).split('"packets": ')[1].split(',')[0])


class Sim:
    def __init__(self, lab):
        self.l = lab

    def held(self, seconds=3):
        """Clients keep trying; nothing may cross."""
        before = crossed()
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            assert self.l.ask() is None and self.l.ask(CLIENT6) is None and self.l.lookup('held.gateway.lab') is None
        assert crossed() == before, crossed() - before

    def works(self, addr='10.101.1.1', addr6='fd42:6:1::1', src6=CLIENT6):
        four, six, name = self.l.ask(), self.l.ask(src6), self.l.lookup('works.gateway.lab')
        assert (four, six, name) == (addr, addr6, hn_lab.ECHO4), (four, six, name)

    def hotplug(self, action):
        run('sh', '/etc/hotplug.d/iface/90-homenet-core', ACTION=action, INTERFACE='wan')


TESTS = []


def test(f):
    TESTS.append((f.__name__, f))


@test
def inert_until_enabled(s):
    # opkg enables and starts every packaged service.
    run('/etc/init.d/homenet-core', 'enable')
    run('/etc/init.d/homenet-core', 'start')
    s.hotplug('ifup')
    assert not (S / 'starts').exists() and saved() == s.before
    s.works()


@test
def refused_outside_the_lab(s):
    LAB_MARK.rename('/etc/lab-mark')
    try:
        p = run(SETUP, 'enable', ok=False)
    finally:
        Path('/etc/lab-mark').rename(LAB_MARK)
    assert p.returncode == 1 and 'PROFILE_NOT_INSTALLABLE' in p.stderr and saved() == s.before, p.stdout + p.stderr
    s.works()


@test
def failed_enable_rolls_back(s):
    write_dump(up=False)
    p = run(SETUP, 'enable', ok=False, HN_READY_SECONDS='6')
    write_dump()
    assert p.returncode == 1 and 'rolled back' in p.stdout, p.stdout + p.stderr
    now = saved()
    assert now == s.before, {k: (s.before[k], now[k]) for k in now if now[k] != s.before[k]}
    s.works()


@test
def nothing_crosses_before_the_core_is_ready(s):
    write_dump(up=False)
    (S / 'service.log').write_text('')
    t = threading.Thread(target=lambda: setattr(s, 'enabled', run(SETUP, 'enable', ok=False, HN_READY_SECONDS='120')))
    t.start()
    assert until(lambda: 'HN_WAITING' in (S / 'service.log').read_text())
    s.held()
    # fw3 reloads on every ifup.
    run('/etc/init.d/firewall', 'reload')
    s.held()
    write_dump()
    s.hotplug('ifup')
    t.join()
    assert s.enabled.returncode == 0 and READY.exists(), s.enabled.stdout + (S / 'service.log').read_text()[-1500:]
    assert until(lambda: s.l.ask() is not None)
    s.works()


@test
def second_instance_is_refused(s):
    p = run('python3', '/usr/lib/homenet/hn_router.py', ok=False)
    assert p.returncode and 'ALREADY_RUNNING' in p.stderr, p.stderr
    s.works()


@test
def crash_is_recovered(s):
    old = PID.read_text()
    os.kill(int(old), signal.SIGKILL)
    assert until(lambda: PID.exists() and PID.read_text() != old and READY.exists())
    assert until(lambda: s.l.ask() and s.l.lookup('again.gateway.lab'))
    s.works()


@test
def second_uplink_joins_and_changes_without_cutting_the_first(s):
    # Down at boot until now. A client keeps one TCP connection over the first uplink all the while.
    old, log = PID.read_text(), (S / 'service.log').read_text()
    assert 'HN_CORE_READY' in log and not FIBER['up']
    code = "import socket,sys,time\nc=socket.create_connection(('" + hn_lab.ECHO4 + "',46000),5);c.settimeout(3);n=0\nwhile n<4000:\n c.send(b'x');assert c.recv(99);n+=1;print(n,flush=True);time.sleep(.05)"
    client = s.l.spawn(hn_lab.LAN, 'python3', '-u', '-c', code, stdout=subprocess.PIPE, text=True)
    seen = []
    threading.Thread(target=lambda: seen.extend(client.stdout), daemon=True).start()
    assert until(lambda: seen, 40), 'control: the connection works'
    table = lambda: cmd('ip', 'route', 'show', 'table', 102)
    for addr in ('10.102.1.1', '10.102.1.9'):
        if addr[-1] == '9':
            cmd('ip', 'address', 'del', '10.102.1.1/24', 'dev', 'hnw2')  # first: it would take a second one with it
            cmd('ip', 'address', 'add', '10.102.1.9/24', 'dev', 'hnw2')
        FIBER.update(up=True, addr=addr)
        write_dump()
        s.hotplug('ifup')
        assert until(lambda: f'from {addr} lookup 102' in cmd('ip', 'rule', 'show', 'pref', 60)) and 'default via 10.102.1.2' in table(), table()
    rules = [r.split()[2] for r in cmd('ip', 'rule', 'show', 'pref', 60).splitlines()]
    assert sorted(rules) == ['10.101.1.1', '10.102.1.9'], rules
    # The first uplink loses its operator: the second one takes over.
    before = len(seen)
    assert client.poll() is None and until(lambda: len(seen) > before + 20, 40), 'the connection was cut'
    s.l.outage(1, True)
    try:
        assert until(lambda: s.l.ask() == '10.102.1.9'), 'no failover to the uplink that came later'
    finally:
        s.l.outage(1, False)
    assert until(lambda: s.l.ask() == '10.101.1.1')
    new = (S / 'service.log').read_text()[len(log):]
    assert PID.read_text() == old and 'HN_LAYOUT_CHANGED' not in new and new.count('HN_WANS_MOVED') == 2, new
    return {'answersOnOneConnectionMeanwhile': before}


@test
def new_cellular_address(s):
    cmd('ip', 'address', 'del', '10.101.1.1/24', 'dev', 'hnw1')
    cmd('ip', '-6', 'address', 'del', 'fd42:6:1::1/64', 'dev', 'hnw1')
    cmd('ip', 'address', 'add', '10.101.1.7/24', 'dev', 'hnw1')
    cmd('ip', '-6', 'address', 'add', 'fd42:6:1::7/64', 'dev', 'hnw1', 'nodad')
    # The kernel dropped the default route with the address; netifd adds it again.
    cmd('ip', 'route', 'replace', 'default', 'via', '10.101.1.2', 'dev', 'hnw1')
    write_dump('10.101.1.7', 'fd42:6:1::7')
    began = time.monotonic()
    s.hotplug('ifupdate')
    assert until(lambda: s.l.ask() == '10.101.1.7')
    took = round(time.monotonic() - began, 1)
    assert until(lambda: s.l.lookup('new.gateway.lab'))
    s.works('10.101.1.7', 'fd42:6:1::7')
    rules = [r.split()[2] for f in ('-4', '-6') for r in cmd('ip', f, 'rule', 'show', 'pref', 60).splitlines()]
    assert sorted(rules) == ['10.101.1.7', '10.102.1.9', 'fd42:6:1::7'], rules  # nothing of the old address
    return {'secondsUntilTraffic': took}


@test
def new_delegated_prefix(s):
    cmd('ip', '-6', 'address', 'add', DELEGATED + '1/64', 'dev', 'hnlan', 'nodad')
    cmd('ip', '-6', 'address', 'add', DELEGATED + '10/64', 'dev', 'hncli', 'nodad', ns=hn_lab.LAN)
    assert s.l.ask(DELEGATED + '10') is None  # not part of the known LAN yet
    write_dump('10.101.1.7', 'fd42:6:1::7', DELEGATED)
    s.hotplug('ifupdate')
    assert until(lambda: s.l.ask(DELEGATED + '10') == 'fd42:6:1::7')
    s.works('10.101.1.7', 'fd42:6:1::7')


@test
def event_without_a_change_keeps_connections(s):
    old, log = PID.read_text(), (S / 'service.log').read_text().count('HN_LAYOUT_CHANGED')
    for _ in range(3):
        s.hotplug('ifupdate')
    time.sleep(3)
    assert PID.read_text() == old and (S / 'service.log').read_text().count('HN_LAYOUT_CHANGED') == log


def queues():
    """Our queue on the first uplink, the redirect of what arrives there, and the device behind it."""
    return ('4e1:' in cmd('tc', 'qdisc', 'show', 'dev', 'hnw1', 'root'), 'hnifbw1' in cmd('tc', 'filter', 'show', 'dev', 'hnw1', 'ingress', check=False).stdout, cmd('ip', 'link', 'show', 'hnifbw1', check=False).returncode == 0)


@test
def restart_never_opens_the_lan(s):
    old = PID.read_text()
    write_dump('10.101.1.7', 'fd42:6:1::7', DELEGATED, up=False)
    run('/etc/init.d/homenet-core', 'stop')
    assert until(lambda: not PID.exists())
    s.held()
    write_dump('10.101.1.7', 'fd42:6:1::7', DELEGATED)
    # From here on with a queue on the first uplink, so that "disable" has one to remove.
    file = Path('/etc/homenet/state/core.json')
    state = json.loads(file.read_text())
    state['config']['wan']['shape'] = [{'downKbit': 90000, 'upKbit': 40000, 'downMinKbit': 0, 'upMinKbit': 0}, None]
    file.write_text(json.dumps(state))
    time.sleep(2)
    run('/etc/init.d/homenet-core', 'start')
    assert until(lambda: READY.exists() and PID.read_text() != old and s.l.ask() is not None)
    assert queues() == (True, True, True), queues()


@test
def disable_brings_everything_back(s):
    # Another program's rule at one of the same priorities must stay.
    foreign = ('pref', 70, 'fwmark', '0x100/0xf00', 'lookup', 101)
    cmd('ip', 'rule', 'add', *foreign)
    # The core gets no chance to tidy up: hn-guard.sh has to do it alone.
    (S / 'procd' / 'stop').touch()  # and nobody starts it again
    os.kill(int(PID.read_text()), signal.SIGKILL)
    p = run(SETUP, 'disable')
    assert cmd('ip', 'rule', 'show', 'pref', 70).split()[3:5] == ['fwmark', '0x100/0xf00'], p.stdout
    cmd('ip', 'rule', 'del', *foreign)
    assert queues() == (False, False, False), queues()
    now, want = saved(), s.before
    differ = {k: (want[k], now[k]) for k in now if now[k] != want[k] and k != 'routing'}
    assert not differ, differ
    rules = [x for x in now['routing'][0].splitlines() + now['routing'][1].splitlines() if x[0].isdigit() and ':' in x.split()[0] and 'lookup 1' in x]
    assert not rules, rules
    assert not Path('/etc/uci-defaults/95-homenet-restore').exists()
    assert not cmd('pgrep', '-f', 'hn-core/dns', check=False).stdout
    s.works('10.101.1.7', 'fd42:6:1::7')


def main():
    lab = hn_lab.Lab()
    failed = []
    try:
        lab.start()
        cmd('mount', '-t', 'sysfs', 'sys', '/sys')  # hn-guard.sh reads /sys/class/net, which belongs to the network it was mounted in
        assert not list(Path('/etc/init.d').glob('homenet*'))
        for d in (STUBS, S / 'procd'):
            d.mkdir(parents=True)
        cmd('sh', HERE / 'openwrt' / 'install-files.sh', '/')
        os.symlink(HERE / 'xray', '/usr/lib/homenet/xray')
        Path('/etc/homenet/router.json').write_text(json.dumps({'profile': 'zlt-x28', 'lans': ['lan'], 'wans': [['wan', 'wan6'], ['fiber']]}))
        script(Path('/etc/rc.common'), RC)
        (S / 'procd.py').write_text(PROCD)
        script(Path('/etc/init.d/firewall'), FIREWALL)
        script(Path('/etc/init.d/dnsmasq'), DNSMASQ)
        script(STUBS / 'uci', UCI_STUB)
        script(STUBS / 'ubus', f'#!/bin/sh\ncat {DUMP}\n')
        # The guest has no /proc/config.gz. "check" itself is covered by the unit tests; the kernel here has these.
        options = [x for x in Path('/usr/lib/homenet/hn-preflight.sh').read_text().split('for o in ')[1].split('; do')[0].replace('\\', '').split()]
        script(STUBS / 'zcat', '#!/bin/sh\n' + ''.join(f'echo CONFIG_{o}=m\n' for o in options))
        UCI.write_text(json.dumps({'dhcp.lan': 'dhcp'}))
        (S / 'service.log').write_text('')
        write_dump()
        # The router as it was before HomeNet: a main default route, the vendor firewall and DNS.
        cmd('sysctl', '-qw', 'net.ipv4.ip_forward=1', 'net.ipv6.conf.all.forwarding=1', 'net.ipv4.conf.all.rp_filter=0', 'net.ipv4.conf.hnw1.rp_filter=2', 'net.ipv4.conf.hnw2.rp_filter=2')
        cmd('ip', 'route', 'add', 'default', 'via', '10.101.1.2', 'dev', 'hnw1')
        cmd('ip', '-6', 'route', 'add', 'default', 'via', 'fd42:6:1::2', 'dev', 'hnw1')
        run('/etc/init.d/firewall', 'start')
        run('/etc/init.d/dnsmasq', 'start')
        cmd('nft', '-f', '-', ns=hn_lab.ISP[0], input=f'table inet sim {{ counter lan {{ }}\nchain f {{ type filter hook prerouting priority 0;\n'
            f'iif hnu1 ip daddr {hn_lab.ECHO4} counter name lan\niif hnu1 ip6 daddr {hn_lab.ECHO6} counter name lan\n}}\n}}\n')
        s = Sim(lab)
        s.before = saved()
        s.works()
        assert crossed() > 0
        for name, f in TESTS:
            began = time.monotonic()
            try:
                detail = json.dumps(f(s))
                print(f'HN_PASS {name} {time.monotonic() - began:.1f}s', detail, flush=True)
            except Exception as e:
                failed.append(name)
                print(f'HN_FAIL {name}', type(e).__name__, str(e)[:1500], flush=True)
                print('HN_LOG', (S / 'service.log').read_text()[-1500:], flush=True)
                break  # each step starts from the state the one before left
        print('HN_RESULT', json.dumps({'passed': len(TESTS) - len(failed), 'failed': failed}), flush=True)
    finally:
        lab.close()
    sys.exit(bool(failed))


if __name__ == '__main__':
    main()
