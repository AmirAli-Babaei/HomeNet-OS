"""The OpenWrt service and package, against stub programs. No device, no network."""
import ast
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

OPENWRT = Path(__file__).resolve().parents[1]
CORE = OPENWRT.parent
sys.path[:0] = [str(CORE), str(OPENWRT)]
try:
    import pwd  # noqa: F401
except ImportError:  # not on Windows
    sys.modules['pwd'] = types.ModuleType('pwd')
import hn_openwrt
import hn_router

SETTINGS = {'profile': 'zlt-x28', 'lans': ['lan'], 'wans': [['wan', 'wan6']]}
SH = shutil.which('sh')
OPTIONS = ('IP_MULTIPLE_TABLES IPV6_MULTIPLE_TABLES NF_CONNTRACK NF_CONNTRACK_MARK IP_NF_NAT IP_NF_FILTER IP6_NF_FILTER IP_NF_TARGET_MASQUERADE NETFILTER_XT_TARGET_REDIRECT '
           'IP_NF_MANGLE IP6_NF_MANGLE IP6_NF_NAT NETFILTER_XT_CONNMARK NETFILTER_XT_SET NETFILTER_XT_MATCH_STATISTIC NETFILTER_XT_MATCH_ADDRTYPE '
           'NETFILTER_XT_TARGET_TCPMSS IP_SET_LIST_SET IP_SET_BITMAP_PORT IFB NET_CLS_U32 NET_CLS_MATCHALL NET_ACT_MIRRED NET_SCH_INGRESS NET_SCH_HTB '
           'NET_SCH_FQ_CODEL').split()


def dump(wan4='10.64.0.9', prefix='2001:db8:1::', up=True):
    return {'interface': [
        {'interface': 'lan', 'up': True, 'l3_device': 'br-lan', 'ipv4-address': [{'address': '192.168.1.1', 'mask': 24}],
         'ipv6-prefix-assignment': [{'address': prefix, 'mask': 64, 'local-address': {'address': prefix + '1', 'mask': 64}}]},
        {'interface': 'wan', 'up': up, 'l3_device': 'ccmni0', 'ipv4-address': [{'address': wan4, 'mask': 32}], 'dns-server': ['192.0.2.53'],
         'route': [{'target': '0.0.0.0', 'mask': 0, 'nexthop': '0.0.0.0'}]}]}


class Settings(unittest.TestCase):
    def read(self, value):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / 'router.json'
            f.write_text(json.dumps(value))
            return hn_router.settings(f)

    def test_packaged_default(self):
        self.assertEqual(hn_router.settings(OPENWRT / 'files' / 'router.json'), SETTINGS)

    def test_bad_values(self):
        for change in ({'profile': 'other'}, {'lans': []}, {'lans': ['a;b']}, {'wans': []}, {'wans': [[]]}, {'wans': [3]}, {'wans': 'wan'}, {'extra': 1}):
            with self.subTest(change), self.assertRaisesRegex(ValueError, 'INVALID_ROUTER_SETTINGS'):
                self.read({**SETTINGS, **change})

    def test_every_profile_is_refused_outside_the_lab(self):
        for name, profile in hn_openwrt.PROFILES.items():
            self.assertIs(profile['installable'], False)
            with mock.patch.object(hn_router, 'LAB', Path('/nonexistent/lab')), self.assertRaisesRegex(ValueError, 'PROFILE_NOT_INSTALLABLE'):
                hn_router.permit({**SETTINGS, 'profile': name})


class Service(unittest.TestCase):
    def setUp(self):
        self.log, self.dump, self.broken, self.checked = [], dump(), None, 0
        log = self.log
        test = self

        class Core:
            def __init__(self, platform, state):
                self.p = platform
                log.append(('new', platform.wans[0].addr4, platform.zones[0].net6))

            def check_queues(self):
                test.checked += 1

            def move_wans(self, platform):
                log.append(('move', [w.addr4 for w in platform.wans]))
                if test.broken == 'move':
                    raise RuntimeError('move')
                self.p = platform

            def __getattr__(self, name):
                def call():
                    log.append(name)
                    if test.broken == name:
                        raise RuntimeError(name)
                return call

        def cmd(*args, **_):
            return json.dumps(self.dump)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.run_dir = Path(tmp.name)
        for name, value in (('Core', Core), ('cmd', cmd), ('RUN', self.run_dir), ('guard', lambda state: log.append(f'hold {state}')), ('print', lambda *_a, **_k: None)):
            p = mock.patch.object(hn_router, name, value, create=True)
            p.start()
            self.addCleanup(p.stop)
        self.r = hn_router.Router(SETTINGS)

    def step(self, changed=True):
        self.log.clear()
        self.r.changed = changed
        self.r.step()
        return self.log

    def test_hold_until_ready(self):
        self.dump = dump(up=False)
        for _ in range(3):
            self.r.looked = -10  # five seconds between looks while waiting
            self.assertEqual(self.step(False), ['hold on'])
            self.assertEqual(self.step(False), [])
            self.assertFalse((self.run_dir / 'ready').exists())
        self.dump = dump()
        self.assertEqual(self.step(), ['hold on', 'hold on', ('new', '10.64.0.9', '2001:db8:1::/64'), 'start', 'hold off', 'tick'])
        self.assertTrue((self.run_dir / 'ready').exists())

    def test_same_layout_changes_nothing(self):
        self.step()
        self.assertEqual(self.step(), ['tick'])

    def test_new_prefix_rebuilds_under_the_hold(self):
        self.step()
        self.dump = dump(prefix='2001:db8:2::')
        log = self.step()
        self.assertEqual(log[:3], ['hold on', 'close', 'reclaim'])
        self.assertEqual(log[4:], ['start', 'hold off', 'tick'])

    def test_new_address_moves_only_that_uplink(self):
        self.step()
        self.dump = dump(wan4='10.64.0.77')
        self.assertEqual(self.step(), [('move', ['10.64.0.77']), 'tick'])
        self.assertEqual(self.step(), ['tick'])
        self.broken, self.dump = 'move', dump(wan4='10.64.0.78')
        self.assertEqual(self.step()[:4], [('move', ['10.64.0.78']), 'hold on', 'close', 'reclaim'], 'fail closed')

    def test_second_uplink_may_be_down_at_boot_and_come_later(self):
        self.r = hn_router.Router({**SETTINGS, 'wans': [['wan', 'wan6'], ['fiber']]})
        fiber = lambda up, addr='192.0.2.9', dev='eth0': {'interface': 'fiber', 'up': up, 'l3_device': dev, 'ipv4-address': [{'address': addr, 'mask': 24}]}
        two = lambda row, **kw: {'interface': dump(**kw)['interface'] + [row]}
        self.dump = two(fiber(False))
        self.assertEqual(self.step()[-1], 'tick')
        self.assertEqual([w.present for w in self.r.core.p.wans], [True, False])
        for row, want in ((fiber(True), '192.0.2.9'), (fiber(True, '192.0.2.10'), '192.0.2.10')):
            self.dump = two(row)
            self.assertEqual(self.step(), [('move', ['10.64.0.9', want]), 'tick'])
        self.dump = two(fiber(False))
        self.assertEqual(self.step(), ['tick'], 'a lost link is a matter for the health checks')
        self.dump = two(fiber(False), wan4='10.64.0.77')
        self.assertEqual(self.step(), [('move', ['10.64.0.77', '192.0.2.10']), 'tick'], 'the other one still follows its address')
        self.dump = two(fiber(True, dev='ccmni0'), up=False)
        self.assertEqual(self.step(), [('move', [None, '192.0.2.9']), 'tick'], 'the lost one no longer claims that device')

    def test_missed_event_is_noticed_later(self):
        self.step()
        self.dump = dump(wan4='10.64.0.77')
        self.assertEqual(self.step(False), ['tick'])
        self.r.looked -= hn_router.LOOK_SECONDS
        self.assertEqual(self.step(False)[0][0], 'move')

    def test_lost_ipv6_of_a_link_keeps_the_layout(self):
        six = lambda up, addr='2001:db8:9::9': {'interface': 'wan6', 'up': up, 'l3_device': 'ccmni0', 'ipv6-address': [{'address': addr, 'mask': 64}] if up else []}
        both = lambda row, **kw: {'interface': dump(**kw)['interface'] + [row]}
        self.dump = both(six(True))
        self.step()
        no_prefix = dump()
        del no_prefix['interface'][0]['ipv6-prefix-assignment']
        for lost in (both(six(False)), dump(), no_prefix):
            self.dump = lost
            self.assertEqual(self.step(), ['tick'])
        self.dump = both(six(True))
        self.assertEqual(self.step(), ['tick'])
        self.dump = both(six(True, '2001:db8:9::77'))
        self.assertEqual(self.step(), [('move', ['10.64.0.9']), 'tick'])
        self.dump = both(six(False), wan4='10.64.0.77')  # a new IPv4 address counts either way
        self.assertEqual(self.step(), [('move', ['10.64.0.77']), 'tick'])

    def test_lost_ipv6_of_one_link_survives_a_change_of_another(self):
        self.r = hn_router.Router({**SETTINGS, 'wans': [['wan', 'wan6'], ['fiber']]})
        six = {'interface': 'wan6', 'up': True, 'l3_device': 'ccmni0', 'ipv6-address': [{'address': '2001:db8:9::9', 'mask': 64}]}
        fiber = lambda addr: {'interface': 'fiber', 'up': True, 'l3_device': 'eth0', 'ipv4-address': [{'address': addr, 'mask': 24}]}
        self.dump = {'interface': [*dump()['interface'], six, fiber('192.0.2.9')]}
        self.step()
        first = self.r.core.p.wans[0]
        self.assertEqual(first.addr6, '2001:db8:9::9')
        no_prefix = dump()['interface']
        del no_prefix[0]['ipv6-prefix-assignment']
        for addr in ('192.0.2.9', '192.0.2.10', '192.0.2.11'):  # wan6 stays away for all of them
            self.dump = {'interface': [*no_prefix, fiber(addr)]}
            log = self.step()
            self.assertEqual(self.r.core.p.wans[0], first, 'the first uplink is not touched')
            self.assertNotIn('close', log)
        self.assertEqual(self.r.core.p.wans[1].addr4, '192.0.2.11')

    def test_new_resolvers_of_the_operator_are_followed_without_a_rebuild(self):
        self.step()
        old = self.r.core.p.dns
        self.dump['interface'][1]['dns-server'] = ['198.51.100.53']
        self.assertEqual(self.step(), [('move', ['10.64.0.9']), 'tick'])
        self.assertEqual(self.r.core.p.dns, ('198.51.100.53',))
        self.assertNotEqual(old, self.r.core.p.dns)
        self.checked = 0
        self.assertEqual((self.step(), self.checked), (['tick'], 1), 'known now; the queues are looked at')

    def test_lost_ipv6_leaves_the_own_prefix_of_the_lan(self):
        own = {'address': 'fd00:1::', 'mask': 64, 'local-address': {'address': 'fd00:1::1', 'mask': 64}}
        self.dump['interface'][0]['ipv6-prefix-assignment'].insert(0, own)
        self.dump['interface'].append({'interface': 'wan6', 'up': True, 'l3_device': 'ccmni0', 'ipv6-address': [{'address': '2001:db8:9::9', 'mask': 64}]})
        self.step()
        self.dump = dump()
        self.dump['interface'][0]['ipv6-prefix-assignment'] = [own]
        self.assertEqual(self.step(), ['tick'])
        self.dump['interface'][0]['ipv6-prefix-assignment'] = [{**own, 'address': 'fd00:2::', 'local-address': {'address': 'fd00:2::1', 'mask': 64}}]
        self.assertIn('reclaim', self.step())

    def test_ipv4_on_another_device_while_ipv6_is_down(self):
        self.dump['interface'].append({'interface': 'wan6', 'up': True, 'l3_device': 'ccmni0', 'ipv6-address': [{'address': '2001:db8:9::9', 'mask': 64}]})
        self.step()
        self.dump = dump()
        self.dump['interface'][1]['l3_device'] = 'ccmni1'
        self.assertEqual(self.step(), [('move', ['10.64.0.9']), 'tick'])
        self.assertEqual(self.r.core.p.wans[0].dev, 'ccmni1')

    def test_running_core_survives_a_lost_interface(self):
        self.step()
        for lost in (dump(up=False), {}, {'interface': [{}]}):
            self.dump = lost
            self.assertEqual(self.step(), ['tick'])

    def test_failed_start_leaves_the_hold(self):
        self.broken = 'start'
        with self.assertRaises(RuntimeError):
            self.step()
        self.assertNotIn('hold off', self.log)
        self.log.clear()
        self.r.close()
        self.assertEqual(self.log, ['hold on', 'close'])

    def test_stop_holds_before_the_core_ends(self):
        self.step()
        self.log.clear()
        self.r.close()
        self.assertEqual(self.log, ['hold on', 'close'])
        self.assertFalse((self.run_dir / 'ready').exists())


class Package(unittest.TestCase):
    def test_every_import_is_packaged_and_no_lab_file(self):
        text = (OPENWRT / 'install-files.sh').read_text()
        packed = set(text.split('for f in ')[1].split(';')[0].split())
        seen, todo = set(), ['hn_router', 'hn_probe']
        while todo:
            name = todo.pop()
            file = next((f for f in (OPENWRT / f'{name}.py', CORE / f'{name}.py') if f.exists()), None)
            if name in seen or not file:
                continue
            seen.add(name)
            for node in ast.walk(ast.parse(file.read_text(encoding='utf-8'))):
                todo += [a.name for a in node.names] if isinstance(node, ast.Import) else [node.module] if isinstance(node, ast.ImportFrom) else []
        self.assertEqual(seen - {'hn_router'}, packed)
        self.assertFalse({'hn_lab', 'hn_service', 'qualify'} & packed)

    def test_check_and_preflight_use_the_same_names(self):
        preflight, setup = (CORE / 'hn-preflight.sh').read_text(), (OPENWRT / 'homenet-setup').read_text()
        lists = [x.split('"')[0].split() for x in setup.split('split("')[1:]]
        self.assertEqual(lists[0], OPTIONS)
        for name in (*lists[0], *lists[1], 'iptables-legacy', 'hw_nat', 'mtk_warp'):
            self.assertRegex(preflight, rf'(?<![\w-]){name}(?![\w-])')

    def test_init_script(self):
        text = (OPENWRT / 'files' / 'homenet-core.init').read_text()
        self.assertTrue(text.startswith('#!/bin/sh /etc/rc.common\n'))
        # rcS runs scripts in name order: after S19firewall, before S20network.
        self.assertIn('\nSTART=19\n', text)
        self.assertLess('S19firewall', 'S19homenet-core')
        order = [text.index(x) for x in ('homenet/enabled ] || return 0', 'hn-guard.sh on', 'procd_open_instance', "trap '' HUP; exec python3")]
        self.assertEqual(order, sorted(order))
        self.assertIn('procd_set_param respawn 3600 5 0\n', text)

    def test_no_image_and_no_device_command(self):
        for f in OPENWRT.rglob('*'):
            if f.is_file() and 'tests' not in f.parts and f.suffix != '.pyc':
                text = f.read_text(encoding='utf-8')
                for word in ('sysupgrade', 'mtd write', 'mtk ', 'fastboot', 'ssh ', 'dd if'):
                    self.assertNotIn(word, text, f)


@unittest.skipIf(os.name == 'nt' or not SH, 'needs a POSIX system')
class Setup(unittest.TestCase):
    """homenet-setup in a temporary root. Each stub program writes its call to one log."""
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / 'root'
        self.bin, self.calls, self.uci = Path(tmp.name) / 'bin', Path(tmp.name) / 'calls', Path(tmp.name) / 'uci.json'
        self.bin.mkdir()
        subprocess.run([SH, OPENWRT / 'install-files.sh', self.root], check=True)
        self.proc = self.root / 'proc/sys/net'
        for f, v in (('ipv4/ip_forward', 0), ('ipv6/conf/all/forwarding', 0), ('ipv4/conf/all/src_valid_mark', 1), ('ipv4/conf/all/rp_filter', 1), ('ipv4/conf/br-lan/rp_filter', 2)):
            (self.proc / f).parent.mkdir(parents=True, exist_ok=True)
            (self.proc / f).write_text(f'{v}\n')
        (self.root / 'var/run/hn-core').mkdir(parents=True)
        self.uci.write_text(json.dumps({'dhcp.lan': 'dhcp', 'dhcp.lan.dhcp_option': ['3,192.168.1.1']}))
        self.write(self.root / 'usr/lib/homenet/hn-guard.sh', 'echo "hold $1" >> "$CALLS"; [ "$1" != "$FAIL" ]')
        self.write(self.root / 'usr/lib/homenet/hn-preflight.sh', 'cat "$PREFLIGHT"')
        ready = f'{self.root}/var/run/hn-core/ready'
        for name, body in (('homenet-core', f'[ "$1" != start ] || [ -n "$NEVER_READY" ] || touch "{ready}"; [ "$1" != stop ] || rm -f "{ready}"'), ('dnsmasq', ':'), ('firewall', ':')):
            self.write(self.root / 'etc/init.d' / name, f'echo "{name} $1" >> "$CALLS"; {body}; [ "{name} $1" != "$FAIL" ]')
        self.write(self.bin / 'python3', '[ "$2" != --lans ] || echo lan; [ "$2" != --check ] || [ -z "$REFUSED" ] || { echo PROFILE_NOT_INSTALLABLE; exit 1; }')
        self.write(self.bin / 'ip', 'echo "[ iif STRING ] [ uidrange NUMBER-NUMBER ]" >&2')
        self.write(self.bin / 'pgrep', 'exit 1')
        self.write(self.bin / 'sleep', ':')
        (self.bin / 'uci').write_text(f'''#!{sys.executable}
import json, sys
f = {str(self.uci)!r}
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
''')
        (self.bin / 'uci').chmod(0o755)
        self.preflight()

    def write(self, file, body):
        file.write_text(f'#!/bin/sh\n{body}\n')
        file.chmod(0o755)

    def preflight(self, **change):
        rows = {**dict.fromkeys(OPTIONS, 'm'), **dict.fromkeys('iptables ip6tables ipset tc ip conntrack dnsmasq python3 ubus'.split(), 'yes'),
                'hw_nat': 'not_loaded', 'mtk_warp': 'not_loaded', **change}
        (self.root / 'preflight').write_text(''.join(f'{k:<28} {v}\n' for k, v in rows.items()))

    def setup_(self, action, **env):
        self.calls.write_text('')
        p = subprocess.run([SH, self.root / 'usr/sbin/homenet-setup', action], capture_output=True, text=True,
                           env={'PATH': f'{self.bin}:{os.environ["PATH"]}', 'HN_ROOT': str(self.root), 'CALLS': str(self.calls),
                                'PREFLIGHT': str(self.root / 'preflight'), 'HN_READY_SECONDS': '3', **env})
        return p.returncode, p.stdout + p.stderr, self.calls.read_text().splitlines()

    def state(self):
        return json.loads(self.uci.read_text()), {str(f): f.read_text() for f in self.proc.rglob('*') if f.is_file()}

    def test_refusal_changes_nothing(self):
        before = self.state()
        cases = [({}, {'REFUSED': '1'}, 'PROFILE_NOT_INSTALLABLE')]
        cases += [({k: v}, {}, k) for k, v in (('IP6_NF_NAT', 'off'), ('IFB', 'unknown'), ('ipset', 'no'))]
        cases += [({'hw_nat': 'loaded'}, {}, 'offload'), ({'mtk_warp': 'loaded'}, {}, 'offload')]
        for change, env, message in cases:
            with self.subTest(message):
                self.preflight(**change)
                code, out, calls = self.setup_('enable', **env)
                self.assertEqual((code, calls), (1, []), out)
                self.assertIn(message, out)
                self.assertEqual(self.state(), before)
                self.assertFalse((self.root / 'etc/homenet/enabled').exists())

    def test_enable_then_disable_restores_everything(self):
        for port in (None, '5353'):
            with self.subTest(port):
                d = json.loads(self.uci.read_text())
                if port:
                    self.uci.write_text(json.dumps({**d, 'dhcp.@dnsmasq[0].port': port}))
                before = self.state()
                code, out, calls = self.setup_('enable')
                self.assertEqual((code, calls), (0, ['dnsmasq restart', 'homenet-core enable', 'homenet-core start']), out)
                now = json.loads(self.uci.read_text())
                self.assertEqual((now['dhcp.@dnsmasq[0].port'], now['dhcp.lan.dhcp_option']), ('0', ['3,192.168.1.1', '6,0.0.0.0']))
                self.assertEqual(self.setup_('enable')[2], [])  # twice: the saved values stay the first ones
                for f in self.proc.rglob('*'):
                    if f.is_file():
                        f.write_text('0\n')
                code, out, calls = self.setup_('disable')
                self.assertEqual((code, calls), (0, ['hold on', 'homenet-core disable', 'homenet-core stop', 'hold clean', 'dnsmasq restart', 'firewall restart', 'hold off']), out)
                self.assertEqual(self.state(), before)
                self.assertFalse((self.root / 'etc/homenet/restore').exists() or (self.root / 'etc/homenet/enabled').exists())
                self.assertEqual(self.setup_('disable')[2], [])

    def test_own_dns_option_is_kept(self):
        self.uci.write_text(json.dumps({'dhcp.lan': 'dhcp', 'dhcp.lan.dhcp_option': ['6,192.168.1.5']}))
        self.setup_('enable')
        self.assertEqual(json.loads(self.uci.read_text())['dhcp.lan.dhcp_option'], ['6,192.168.1.5'])

    def test_small_ip_program_is_refused(self):
        self.write(self.bin / 'ip', 'echo "ip rule [list] | add | del SELECTOR ACTION" >&2')
        code, out, calls = self.setup_('enable')
        self.assertEqual((code, calls), (1, []))
        self.assertIn('ip-full', out)

    def test_flow_offloading_is_refused(self):
        d = json.loads(self.uci.read_text())
        self.uci.write_text(json.dumps({**d, 'firewall.@defaults[0].flow_offloading': '1'}))
        code, out, calls = self.setup_('enable')
        self.assertEqual((code, calls), (1, []))
        self.assertIn('flow_offloading', out)

    def test_old_ready_file_does_not_count(self):
        (self.root / 'var/run/hn-core/ready').touch()
        self.assertEqual(self.setup_('enable', NEVER_READY='1')[0], 1)

    def test_foreign_process_with_the_old_number_survives(self):
        self.setup_('enable')
        other = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(other.kill)
        (self.root / 'proc' / str(other.pid)).mkdir()
        (self.root / 'proc' / str(other.pid) / 'cmdline').write_text('other')
        (self.root / 'var/run/hn-core/pid').write_text(str(other.pid))
        self.assertEqual(self.setup_('disable')[0], 0)
        self.assertIsNone(other.poll())

    def test_dns_returns_after_an_upgrade_that_dropped_the_package(self):
        before = json.loads(self.uci.read_text())
        self.setup_('enable')
        script = self.root / 'etc/uci-defaults/95-homenet-restore'
        boot = lambda: subprocess.run([SH, '-c', f'( . "{script}" ) && rm -f "{script}"'], env={'PATH': f'{self.bin}:{os.environ["PATH"]}', 'HN_ROOT': str(self.root)})
        now = self.uci.read_text()
        boot()
        self.assertTrue(script.exists() and self.uci.read_text() == now)
        shutil.rmtree(self.root / 'usr/lib/homenet')
        boot()
        self.assertEqual(json.loads(self.uci.read_text()), before)
        self.assertFalse(script.exists() or (self.root / 'etc/homenet/enabled').exists())

    def test_not_ready_rolls_back(self):
        before = self.state()
        code, out, calls = self.setup_('enable', NEVER_READY='1')
        self.assertEqual((code, calls[-1]), (1, 'hold off'), out)
        self.assertEqual(self.state(), before)

    def test_failed_step_rolls_back(self):
        for step in ('dnsmasq restart', 'homenet-core start'):
            with self.subTest(step):
                code, out, calls = self.setup_('enable', FAIL=step)
                self.assertEqual(code, 1, out)
                self.assertIn('firewall restart', calls)

    def test_hold_stays_until_the_old_firewall_is_back(self):
        self.setup_('enable')
        for broken in ('firewall restart', 'clean'):
            code, out, calls = self.setup_('disable', FAIL=broken)
            self.assertEqual(code, 1, out)
            self.assertNotIn('hold off', calls)
            self.assertEqual(calls[-1], 'hold on')
        code, _, calls = self.setup_('disable')
        self.assertEqual((code, calls[-1]), (0, 'hold off'))


if __name__ == '__main__':
    unittest.main()
