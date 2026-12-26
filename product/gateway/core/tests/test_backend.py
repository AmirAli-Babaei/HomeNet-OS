"""The xtables driver and the controller above it, against a small model of the kernel."""
import copy
import dataclasses
import datetime
import json
from pathlib import Path
import sys
import tempfile
import time
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
for missing in ('pwd', 'tty'):
    try:
        __import__(missing)
    except ImportError:  # not on Windows
        sys.modules[missing] = types.ModuleType(missing)
import hn_backend
import hn_config as cfg
import hn_core
import hn_platform
import hn_render
import hn_service
import hn_xtables as xt
from test_core import base

P = dataclasses.replace(hn_platform.LAB, ns=None, dataplane='xtables', mptcp=False)
BUILTIN = {'mangle': ('PREROUTING', 'POSTROUTING', 'OUTPUT'), 'nat': ('PREROUTING', 'POSTROUTING'), 'filter': ('INPUT', 'FORWARD')}


class FakeKernel:
    """Tables hold [bytes, rule] rows. A table commits as a whole or not at all."""
    def __init__(self):
        self.t = {f: {t: {c: [] for c in chains} for t, chains in BUILTIN.items()} for f in (4, 6)}
        self.sets, self.links, self.rules, self.routes = {}, set(), [], []
        self.bytes = {f'hnw{i}': 0 for i in (1, 2, 3)}
        self.fail, self.log = lambda argv, text: False, []

    def __call__(self, *args, ns=None, input=None, check=True, timeout=15):
        argv = [str(a) for a in args]
        self.log.append((argv, input))
        try:
            if self.fail(argv, input or ''):
                raise RuntimeError('INJECTED')
            out, code = getattr(self, argv[0].split('-')[0], lambda *_: '')(argv, input) or '', 0
        except RuntimeError:
            if check:
                raise
            out, code = '', 1
        return out if check else types.SimpleNamespace(stdout=out, returncode=code)

    def iptables(self, argv, text, fam=4):
        tables = self.t[fam]
        if argv[0].endswith('-save'):
            return '\n'.join(line for t, chains in tables.items() for line in
                             [f'*{t}', *(f':{c} - [0:0]' for c in chains), *(f'[1:{n}] -A {c} {r}' for c, rows in chains.items() for n, r in rows), 'COMMIT'])
        if not argv[0].endswith('-restore'):
            table, chain, rule = argv[4], argv[6], ' '.join(argv[8:])
            tables[table][chain].insert(0, [0, rule])
            return None
        for part in text.split('COMMIT\n')[:-1]:
            head, *lines = part.splitlines()
            chains = copy.deepcopy(tables[head[1:]])
            for line in lines:
                op, _, rest = line.partition(' ')
                if op[0] == ':':
                    chains[op[1:]] = []
                elif op == '-X':
                    del chains[rest]
                else:
                    chain, _, rule = rest.partition(' ')
                    target = rule.split(' -j ')[-1].split(' -g ')[-1].removeprefix('-j ').removeprefix('-g ').split()[0]
                    if target.startswith('HN') and target not in chains or chain not in chains:
                        raise RuntimeError(f'no chain {target}')
                    chains[chain].append([0, rule])
            if '--test' not in argv:
                tables[head[1:]] = chains

    def ip6tables(self, argv, text):
        return self.iptables(argv, text, 6)

    def ipset(self, argv, _):
        a = [x for x in argv[1:] if x != '-exist']
        if a[0] == 'create':
            self.sets.setdefault(a[1], None)
        elif a[0] == 'add':
            self.sets[a[1]] = 0
        elif a[0] == 'destroy':
            del self.sets[a[1]]
        elif a[1] == '-n':
            return '\n'.join(self.sets)
        else:
            return '' if self.sets[a[1]] is None else f'create x\nadd {a[1]} HN_PORTS packets 1 bytes {self.sets[a[1]]}'

    def ip(self, argv, _):
        fam, a = (argv[1], argv[2:]) if argv[1] in ('-4', '-6') else ('', argv[1:])
        if a == ['-j', '-s', 'link']:
            return json.dumps([{'ifname': d, 'stats64': {'rx': {'bytes': n}, 'tx': {'bytes': n}}} for d, n in self.bytes.items()])
        if a[:2] == ['link', 'add']:
            if a[2] in self.links:
                raise RuntimeError('File exists')
            self.links.add(a[2])
        elif a[:2] == ['link', 'del']:
            if a[2] not in self.links:
                raise RuntimeError('Cannot find device')
            self.links.remove(a[2])
        elif a[:2] == ['rule', 'show']:
            line = lambda r: f"{r['pref']}:\tfrom {r.get('from', 'all')} " + ' '.join(f'{k} {v}' for k, v in r.items() if k not in ('pref', 'from'))
            return '\n'.join(line(r) for f, r in self.rules if f == fam)
        elif a[0] == 'rule':
            row = (fam, {k: v for k, v in zip(a[2::2], a[3::2]) if v != 'all'})
            found = next((r for r in self.rules if r[0] == fam and row[1].items() <= r[1].items()), None)
            if a[1] == 'add':
                if row in self.rules:
                    raise RuntimeError('File exists')
                self.rules.append(row)
            elif found:
                self.rules.remove(found)
            else:
                raise RuntimeError('No such file')
        elif a[:2] == ['route', 'add']:
            if (fam, a[2:]) in self.routes:
                raise RuntimeError('File exists')
            self.routes.append((fam, a[2:]))
        elif a[:3] == ['route', 'del', 'default']:
            where = a[a.index('dev'):]
            self.routes = [r for r in self.routes if not (r[0] == fam and r[1][0] == 'default' and r[1][-len(where):] == where)]
        elif a[:2] == ['route', 'flush']:
            self.routes = [r for r in self.routes if not (r[0] == fam and r[1][-1] == a[-1])]

    # -- what other programs and traffic do ---------------------------------
    def flush(self, table, remove=False):
        for fam in (4, 6):
            for c in list(self.t[fam][table]):
                self.t[fam][table][c] = []
                if remove and c not in BUILTIN[table]:
                    del self.t[fam][table][c]

    def count(self, chain, n, fam=4):
        self.t[fam]['mangle'][chain][0][0] += n

    def guarded(self):
        return [bool(self.t[f]['mangle'].get('HN_GUARD')) for f in (4, 6)]


def xt_drop(k, entity):
    """The rule, if any, that closes a device altogether."""
    return next((r for c, rows in k.t[4]['mangle'].items() if c in (f'HN_{entity}u', f'HN_{entity}d') for _, r in rows if r == '-j DROP'), None)


def restoring(argv, text):
    return argv[0].endswith('-restore') and '--test' not in argv and ':HN_FWD' in text


class Driver(unittest.TestCase):
    def setUp(self):
        self.k = FakeKernel()
        self.x = hn_backend.Xtables(P, self.k)
        self.x.start()
        self.config = cfg.validate(base(), P)
        self.config['devices'][0]['dailyBytes'] = 10 ** 9
        self.install()

    def install(self):
        self.x.install(self.config, [1, 2, 3], [], {}, lambda *_: 0, 12, self.x.counts)

    def test_deltas(self):
        self.k.count('HNC_d1u', 100)
        self.k.count('HNC_d1u', 20, 6)
        self.assertEqual(self.x.counts()['d1', 'up'], 120)
        self.k.count('HNC_d1u', 5)
        self.assertEqual((self.x.counts()['d1', 'up'], self.x.counts()['d1', 'up']), (5, 0))
        self.install()
        self.assertEqual(self.k.t[4]['mangle']['HNC_d1u'][0][0], 105)

    def test_failed_read_counts_nothing(self):
        self.k.count('HNC_d1u', 100)
        self.k.fail = lambda argv, _: argv[0].startswith('ip6tables')
        with self.assertRaises(RuntimeError):
            self.x.counts()
        self.k.fail = lambda *_: False
        self.assertEqual(self.x.counts()['d1', 'up'], 100)

    def test_failed_load_stays_held_until_a_retry(self):
        for tool in ('iptables', 'ip6tables'):
            with self.subTest(tool=tool):
                self.k.fail = lambda argv, text: argv[0].startswith(tool) and restoring(argv, text)
                with self.assertRaises(RuntimeError):
                    self.install()
                self.assertEqual(self.k.guarded(), [True, True])
                self.x.counts()
                self.assertFalse(self.x.intact)
                self.k.fail = lambda *_: False
                self.install()
                self.x.counts()
                self.assertTrue(self.x.intact)
                self.assertEqual(self.k.guarded(), [False, False])

    def test_failed_check_never_holds(self):
        before = copy.deepcopy(self.k.t)
        self.k.fail = lambda argv, _: '--test' in argv
        with self.assertRaises(RuntimeError):
            self.install()
        self.assertEqual(self.k.t, before)
        self.assertFalse(self.x.intact)

    def test_retry_keeps_a_raised_guard_until_the_end(self):
        self.k.fail = restoring
        with self.assertRaises(RuntimeError):
            self.install()
        self.k.fail = lambda argv, _: '--test' in argv
        with self.assertRaises(RuntimeError):
            self.install()
        self.assertEqual(self.k.guarded(), [True, True])

    def test_missing_hook(self):
        self.k.t[6]['filter']['FORWARD'] = []
        self.x.counts()
        self.assertFalse(self.x.intact)
        self.install()
        self.assertEqual([r for _, r in self.k.t[6]['filter']['FORWARD']], ['-j HN_FWD'])
        self.assertEqual(len(self.k.t[4]['filter']['FORWARD']), 1)

    def test_empty_counter_is_refilled_once(self):
        self.k.count('HNC_d1u', 100)
        self.k.count('HNC_d1d', 70)
        self.x.counts()
        self.k.t[4]['mangle']['HNC_d1u'] = []
        self.x.counts()
        self.assertFalse(self.x.intact)
        self.install()
        self.assertEqual(self.k.t[4]['mangle']['HNC_d1u'], [[0, '-j RETURN']])
        self.assertEqual(self.k.t[4]['mangle']['HNC_d1d'], [[70, '-j RETURN']])
        self.k.count('HNC_d1u', 300)
        out = self.x.counts()
        self.assertEqual((out['d1', 'up'], out['d1', 'down'], self.x.intact), (300, 0, True))

    def test_flush_between_count_and_snapshot(self):
        self.k.count('HNC_d1u', 100)

        def account():
            self.x.counts()
            self.k.flush('mangle')
        self.x.install(self.config, [1, 2, 3], [], {}, lambda *_: 0, 12, account)
        self.k.count('HNC_d1u', 300)
        self.assertEqual(self.x.counts()['d1', 'up'], 300)

    def test_everything_flushed_and_removed(self):
        for table in BUILTIN:
            self.k.flush(table, remove=True)
        self.x.counts()
        self.assertFalse(self.x.intact)
        self.install()
        self.x.counts()
        self.assertTrue(self.x.intact)
        self.assertEqual(self.k.guarded(), [False, False])

    def test_quota_seen(self):
        self.k.sets['HNQ_d1_day'] = 700
        self.assertEqual(self.x.quota_seen(['HNQ_d1_day', 'HNQ_g1_day']), {'HNQ_d1_day': 700, 'HNQ_g1_day': 0})
        self.config['devices'][0]['dailyBytes'] = 0
        self.install()
        self.assertEqual(set(self.k.sets), {'HN_PORTS'})

    def test_second_start_does_not_count_again(self):
        self.k.count('HNC_d1u', 100)
        x = hn_backend.Xtables(P, self.k)
        x.start()
        self.k.count('HNC_d1u', 7)
        self.assertEqual(x.counts()['d1', 'up'], 7)

    def test_first_deny_leaves_own_services_open(self):
        k = FakeKernel()
        zone, wan = dataclasses.replace(P.zones[0], services=(('tcp', 22),)), dataclasses.replace(P.wans[0], services=(('udp', 68),))
        hn_backend.Xtables(dataclasses.replace(P, zones=(zone,), wans=(wan,)), k).start()
        rows = [r for _, r in k.t[4]['filter']['HN_IN']]
        self.assertEqual(rows[-3:], ['-i hnlan -p tcp --dport 22 -j ACCEPT', '-i hnw1 -p udp --dport 68 -j ACCEPT', '-j DROP'])


class Nftables(unittest.TestCase):
    def test_counters_outlive_a_change_of_the_rules(self):
        sent, fail = [], [False]

        def cmd(*_a, input='', **_k):
            if fail[0]:
                raise RuntimeError('LAB')
            sent.append(input)
        x = hn_backend.Nftables(hn_platform.LAB, cmd)
        one = cfg.validate({**base(), 'vpn': {'tunnels': []}, 'rules': []})
        limits = {'downKbit': 0, 'upKbit': 0, 'dailyBytes': 10 ** 9, 'monthlyBytes': 0}
        two = cfg.validate({**one, 'groups': [{'id': 1, 'name': 'g', **limits}], 'devices': [{**one['devices'][0], 'group': 1}, *one['devices'][1:]]})
        go = lambda c: x.install(c, {4: [1], 6: [1]}, [], {}, lambda *_: 0, 5, lambda: None)
        go(one)
        self.assertTrue(sent[-1].startswith(hn_render.NEW_TABLE), 'nobody knows what an earlier run left')
        go(two)
        self.assertNotIn('delete table', sent[-1])
        self.assertTrue(sent[-1].startswith('flush table inet hn_core\ndelete chain '))
        self.assertNotIn('delete counter', sent[-1])
        # Those there already are not declared again; the new ones are, and every chain is made anew.
        self.assertEqual([r for r in sent[-1].splitlines() if r.startswith('counter ')], ['counter g1_up { }', 'counter g1_down { }'])
        fail[0] = True
        with self.assertRaises(RuntimeError):
            go(one)
        fail[0] = False
        go(one)
        self.assertEqual([r for r in sent[-1].splitlines() if 'delete counter' in r or 'delete quota' in r and 'g1' in r],
                         ['delete quota inet hn_core g1_day', 'delete counter inet hn_core g1_up', 'delete counter inet hn_core g1_down'])
        chains = lambda text, word: {r.split()[-1 if word == 'delete' else 1] for r in text.splitlines() if r.startswith('delete chain ' if word == 'delete' else 'chain ')}
        self.assertEqual(chains(sent[-1], 'delete'), chains(sent[-2], 'make'))

    def test_removed_table_is_installed_again(self):
        state = {'error': None}

        def cmd(*args, **_):
            if args[1] == '-j':
                if state['error']:
                    raise RuntimeError(state['error'])
                return json.dumps({'nftables': [{'counter': {'name': 'd1_up', 'bytes': 7}}]})
            state['error'] = None
        x = hn_backend.Nftables(hn_platform.LAB, cmd)
        install = lambda: x.install(cfg.validate(base()), [1, 2, 3], [], {}, lambda *_: 0, 12, x.counts)
        install()
        self.assertEqual(x.counts(), {('d1', 'up'): 7})
        for error, intact in (('timeout', True), ('Error: No such file or directory', False)):
            state['error'] = error
            with self.assertRaises(RuntimeError):
                x.counts()
            self.assertEqual(x.intact, intact)
        install()
        self.assertTrue(x.intact and x.ready)


REAL_SYNCED = hn_core.clock_synced  # setUp replaces it


class Controller(unittest.TestCase):
    def setUp(self):
        self.k, self.rtt = FakeKernel(), {'w1': 10, 'w2': 20, 'w3': 30}
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        process = mock.Mock(**{'poll.return_value': None})
        # os.O_DIRECTORY, needed by the real atomic(), does not exist on Windows.
        for target, name, value in ((hn_core, 'cmd', self.k), (hn_core, 'RUN', self.dir / 'run'), (hn_core.subprocess, 'Popen', lambda *_a, **_k: process),
                                    (hn_core, 'pwd', types.SimpleNamespace(getpwnam=lambda n: types.SimpleNamespace(pw_uid=len(n), pw_gid=1))),
                                    (hn_core, 'atomic', lambda f, d, mode=0: f.write_text(json.dumps(d))), (hn_core.Core, 'measure', lambda _s: self.rtt),
                                    (hn_core, 'boot_id', lambda: self.boot), (hn_core, 'clock_synced', lambda: self.synced)):
            p = mock.patch.object(target, name, value)
            p.start()
            self.addCleanup(p.stop)
        self.core = self.start()

    wall = datetime.datetime(2026, 12, 20, 8, tzinfo=datetime.timezone.utc)
    boot, synced = 'one', False

    def start(self, platform=P):
        core = hn_core.Core(platform, self.dir, lambda: self.wall)
        core.start()
        core.tick()
        self.installs, real = 0, core.dataplane.install

        def install(*a):
            self.installs += 1
            real(*a)
        core.dataplane.install = install
        return core

    def apply(self, **kw):
        c = base(vpn={'tunnels': []}, **{k: v for k, v in kw.items() if k != 'confirm'})
        c['devices'][0]['dailyBytes'] = 1_000_000
        self.core.apply(c, self.core.revision, kw.get('confirm', 0))
        self.installs = 0

    def test_own_traffic_has_its_rules_after_a_change_that_failed_halfway(self):
        # The gateway's own DNS and tunnels are sent to an uplink by the rules of priority 80.
        def own():
            live = []
            for argv, _ in self.k.log:
                if argv[0] == 'ip' and '80' in argv and argv[2] == 'rule':
                    rule = (argv[1], *argv[4:])
                    if argv[3] == 'add':
                        live.append(rule)
                    elif rule in live:
                        live.remove(rule)
            return sorted(live)
        self.k.fail = lambda *_: False
        self.apply()
        before, alive = own(), self.core.alive
        self.assertEqual((len(before), {x[-1] for x in before}), (4, {str(100 + alive[0])}))
        order = [*alive[1:], alive[0]]
        for broken in range(1, 5):
            with self.subTest(broken=broken):
                seen = []

                def fail(argv, _):
                    if argv[:1] == ['ip'] and '80' in argv and 'add' in argv:
                        seen.append(argv)
                        if len(seen) == broken:
                            # What failed was never added.
                            self.k.log[:] = [x for x in self.k.log if x[0] is not argv]
                            return True
                    return False
                self.k.fail = fail
                with self.assertRaises(RuntimeError):
                    self.apply(wan={**self.core.config['wan'], 'order': order})
                self.k.fail = lambda *_: False
                self.core.tick()
                self.assertEqual((own(), self.core.uplink), (before, alive[0]))

    def test_mptcp_endpoint_made_before_a_failure_is_not_forgotten(self):
        self.apply()
        self.core.active = {**self.core.active, 'vpn': {'tunnels': [{'id': 1, 'enabled': True, 'bond': True}]}}
        first = self.core.uplink
        adds = lambda: [a[4] for a, _ in self.k.log if a[:4] == ['ip', 'mptcp', 'endpoint', 'add']]
        self.k.log.clear()
        self.k.fail = lambda argv, _: argv[:4] == ['ip', 'mptcp', 'endpoint', 'add'] and len(adds()) == 2
        with self.assertRaises(RuntimeError):
            self.core.follow(first)
        made, failed = adds()
        self.k.fail = lambda *_: False
        self.k.log.clear()
        self.core.follow(first)
        self.assertNotIn(made, adds(), 'the kernel refuses an address it already has')
        self.assertIn(failed, adds())
        self.assertEqual(self.core.endpoints, set(self.core.alive))

    def test_mptcp_endpoint_removed_before_a_failure_comes_back(self):
        self.apply()
        self.core.active = {**self.core.active, 'vpn': {'tunnels': [{'id': 1, 'enabled': True, 'bond': True}]}}
        kernel, broken = set(), [None]

        def mptcp(argv, _):
            if argv[2:4] == ['endpoint', 'add']:
                if argv[4] == broken[0]:
                    raise RuntimeError('INJECTED')
                kernel.add(argv[4])
            elif argv[2:4] == ['endpoint', 'show']:
                return '\n'.join(f'{a} id {x[0]}' for a in kernel if (x := [i for i, w in enumerate(self.core.p.wans, 1) if w.addr4 == a]))
            elif argv[2:4] == ['endpoint', 'del']:
                kernel.discard(self.core.p.wans[int(argv[5]) - 1].addr4)
        real = self.k.ip
        with mock.patch.object(self.k, 'ip', lambda argv, text: mptcp(argv, text) if argv[1] == 'mptcp' else real(argv, text), create=True):
            uplink, (one, two, three) = self.core.uplink, [w.addr4 for w in self.core.p.wans]
            self.core.alive = [1, 2]
            self.core.follow(uplink)
            self.assertEqual(kernel, {one, two})
            self.core.alive, broken[0] = [2, 3], three
            with self.assertRaises(RuntimeError):
                self.core.follow(uplink)
            self.core.alive, broken[0] = [1, 2], None
            self.core.follow(uplink)
            self.assertEqual((kernel, self.core.endpoints), ({one, two}, {1, 2}))

    def test_wrong_clock_gives_no_fresh_quota_and_opens_no_schedule(self):
        c = base(vpn={'tunnels': []})
        c['devices'][0].update(dailyBytes=1_000_000, monthlyBytes=9_000_000)
        c['devices'].append({**c['devices'][0], 'id': 2, 'ipv4': '10.200.0.12', 'ipv6': None, 'hours': [0, 23]})
        self.core.apply(c, 0)
        self.core.tick()
        self.assertIsNone(xt_drop(self.k, 'd2'))
        self.k.count('HNC_d1u', 5000)
        self.core.close()
        good, delta = self.wall, datetime.timedelta
        for wrong in (datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc), good - delta(days=40), good - delta(seconds=1)):
            with self.subTest(wrong=wrong):
                self.wall, self.synced = wrong, False
                self.core = self.start()
                self.assertEqual((self.core.clock_ok, self.core.usage('d1', 'day'), self.core.usage('d1', 'month')), (False, 5000, 5000))
                self.assertTrue(xt_drop(self.k, 'd2'))
                self.assertIsNone(xt_drop(self.k, 'd1'))
                self.core.dirty = 1
                self.core.close()  # a save meanwhile must not make the wrong time the known one
                self.core = self.start()
                self.assertFalse(self.core.clock_ok)
                self.wall, self.synced = good + delta(days=1), True  # NTP
                self.core.tick()
                self.assertEqual((self.core.clock_ok, self.core.usage('d1', 'day'), self.core.usage('d1', 'month')), (True, 0, 5000))
                self.assertIsNone(xt_drop(self.k, 'd2'))
                self.wall = good
                self.core.tick()  # a correction while running is believed; that day keeps its usage
                self.assertEqual((self.core.clock_ok, self.core.usage('d1', 'day')), (True, 5000))
                self.core.dirty = 1
                self.core.close()

    def test_time_of_the_newest_file_after_a_power_cut_is_no_proof(self):
        c = base(vpn={'tunnels': []})
        c['devices'][0].update(dailyBytes=1_000_000, hours=[0, 23])
        self.core.apply(c, 0)
        self.core.save()
        good = self.wall
        for later in (0, 1, 3600):
            with self.subTest(later=later):
                self.core.close()
                self.boot, self.synced, self.wall = f'boot{later}', False, good + datetime.timedelta(seconds=later)
                self.core = self.start()
                for _ in range(2):  # a crash or a new LAN prefix starts the core again before NTP answers
                    self.assertFalse(self.core.clock_ok)
                    self.assertTrue(xt_drop(self.k, 'd1'))
                    self.core.dirty = 1
                    self.core.close()
                    self.core = self.start()
                self.assertFalse(self.core.clock_ok)
                self.synced = True
                self.core.tick()
                self.assertTrue(self.core.clock_ok)
                self.assertIsNone(xt_drop(self.k, 'd1'))
        self.core.save()
        self.core.close()
        self.synced = False
        self.core = self.start()
        self.assertTrue(self.core.clock_ok, 'only the service started anew: that clock went on')

    def test_day_older_than_the_whole_history_still_counts(self):
        self.apply()
        self.core.days = {f'2027-01-{i:02}': {} for i in range(1, 32)} | {f'2027-03-{i:02}': {} for i in range(1, 32)}
        self.core.months = {f'{y}-{m:02}': {} for y in (2027, 2028) for m in range(1, 13)}
        for _ in range(2):
            self.k.count('HNC_d1u', 5000)
            self.core.account()
        self.assertEqual((self.core.usage('d1', 'day'), self.core.usage('d1', 'month'), len(self.core.days)), (10000, 10000, 63))

    def test_resolvers_of_the_operator_are_followed_unless_someone_chose_others(self):
        for chosen in (None, ['9.9.9.10']):
            with self.subTest(chosen=chosen):
                c = copy.deepcopy(self.core.config)
                c['dns']['upstreams'] = chosen or list(self.core.p.dns)
                self.core.apply(c, self.core.revision)
                new = ('192.0.2.53', f'192.0.2.{54 + bool(chosen)}')
                self.k.log.clear()
                self.core.move_wans(dataclasses.replace(self.core.p, dns=new))
                self.assertEqual(self.core.config['dns']['upstreams'], chosen or list(new))
                kept = [h['config']['dns']['upstreams'] for h in self.core.history]
                self.assertTrue(kept and all(u in (list(new), chosen) for u in kept), 'going back must not bring the old ones')
                self.assertFalse([a for a, _t in self.k.log if a[0] == 'conntrack'], 'no connection is cut')
                served = [x[7:] for x in (hn_core.RUN / 'dns0.conf').read_text().splitlines() if x.startswith('server=')]
                self.assertEqual(served, (chosen or list(new)) + list(self.core.p.dns6), 'the running DNS server uses them')
                self.core.close()
                newer = dataclasses.replace(self.core.p, dns=('192.0.2.99',))  # changed while the power was off
                self.core = self.start(newer)
                self.assertEqual(self.core.config['dns']['upstreams'], chosen or ['192.0.2.99'])
                self.assertTrue(all(h['config']['dns']['upstreams'] in (['192.0.2.99'], chosen) for h in self.core.history))

    def test_resolvers_that_change_while_a_change_waits(self):
        self.apply(confirm=60)
        new = ('192.0.2.53',)
        self.core.move_wans(dataclasses.replace(self.core.p, dns=new))
        self.core.revert()
        self.assertEqual(self.core.config['dns']['upstreams'], list(new), 'the previous configuration follows too')

    def test_kernel_says_whether_the_clock_was_set(self):
        class Libc:
            def __init__(self, status, result=0):
                self.status, self.result = status, result

            def adjtimex(self, buf):
                size = hn_core.ctypes.sizeof(hn_core.ctypes.c_long)
                assert buf.raw[:4] == bytes(4), 'only read'
                other = bytes([255]) * size  # every field around it says something else
                buf[size:5 * size] = other * 4
                buf[5 * size:5 * size + 4] = self.status.to_bytes(4, sys.byteorder)
                buf[6 * size:7 * size] = other
                return self.result
        for status, result, want in ((0x40, 5, False), (0x41, 5, False), (0x2001, 0, True), (0, 0, True), (0, -1, False)):
            with self.subTest(status=status, result=result), mock.patch.object(hn_core.ctypes, 'CDLL', lambda *_a, **_k: Libc(status, result)):
                self.assertIs(REAL_SYNCED(), want)
        with mock.patch.object(hn_core.ctypes, 'CDLL', side_effect=OSError):
            self.assertIs(REAL_SYNCED(), False)

    def test_saved_time_in_the_future_does_not_lock_forever(self):
        self.apply()
        self.wall, self.synced = self.wall + datetime.timedelta(days=4000), True
        self.core.tick()
        self.core.save()
        self.wall, self.synced = self.wall - datetime.timedelta(days=4000), False
        self.core.close()
        self.core = self.start()
        self.assertFalse(self.core.clock_ok)
        self.core.started -= hn_core.Core.CLOCK_GRACE
        self.core.tick()
        self.assertTrue(self.core.clock_ok)

    def later(self, **kw):
        """Let the uptime go on. The clock of the test stands still unless it is moved as well."""
        up, delta = time.monotonic(), datetime.timedelta(**kw)
        self.skipped = getattr(self, 'skipped', 0) + delta.total_seconds()
        p = mock.patch.object(hn_core.time, 'monotonic', lambda: up + self.skipped)
        p.start()
        self.addCleanup(p.stop)

    def reboot(self, wall, synced=False):
        self.core.dirty = 1
        self.core.close()
        self.boot, self.wall, self.synced = f'{self.boot}+', wall, synced
        self.core = self.start()

    def used(self):
        c = base(vpn={'tunnels': []})
        c['devices'][0].update(dailyBytes=1_000_000, hours=[0, 23])
        self.core.apply(c, 0)
        self.core.tick()
        self.k.count('HNC_d1u', 5000)
        self.core.account()
        self.assertEqual((self.core.clock_state, self.core.usage('d1', 'day')), ('set', 5000))

    def test_running_clock_that_jumps_gives_no_fresh_quota(self):
        self.used()
        good = self.wall
        for jump in ({'days': 1}, {'days': 40}, {'days': -40}, {'days': 4000}):
            with self.subTest(jump=jump):
                self.wall = good + datetime.timedelta(**jump)
                self.core.tick()
                self.assertEqual((self.core.clock_state, self.core.usage('d1', 'day'), self.core.usage('d1', 'month')), ('estimated', 5000, 5000))
                self.assertIsNone(xt_drop(self.k, 'd1'), 'the hour is still known: nobody is locked out')
        self.wall = good + datetime.timedelta(seconds=200)
        self.core.tick()
        self.assertEqual(self.core.clock_state, 'set', 'a small correction needs no proof')
        self.wall, self.synced = good + datetime.timedelta(days=1), True
        self.core.tick()
        self.assertEqual((self.core.clock_state, self.core.usage('d1', 'day')), ('set', 0), 'the word of a time service')

    def test_days_go_on_without_any_time_service(self):
        # No RTC, no NTP: each start begins at the last save. Ten minutes later no fresh quota, a day later one.
        self.used()
        frozen = self.wall
        self.reboot(frozen)
        self.assertEqual((self.core.clock_state, self.core.usage('d1', 'day')), ('unknown', 5000))
        self.assertTrue(xt_drop(self.k, 'd1'))
        self.wall = frozen + datetime.timedelta(days=30)
        self.later(minutes=11)
        self.core.tick()
        self.assertEqual((self.core.clock_state, self.core.usage('d1', 'day')), ('estimated', 5000), 'waiting gives no fresh quota')
        self.assertIsNone(xt_drop(self.k, 'd1'), 'not closed forever')
        # Reboots every few hours do not stop the days either.
        for _ in range(6):
            self.later(hours=4)
            self.core.tick()
            self.reboot(frozen)
        self.assertEqual(self.core.usage('d1', 'day'), 0, 'the next day came')

    def test_new_device_without_any_time_is_not_closed_forever(self):
        self.core.close()
        (self.dir / 'core.json').unlink(missing_ok=True)
        self.wall = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
        self.core = self.start()
        self.assertEqual((self.core.clock_state, self.core.periods()[2]), ('unknown', None))
        self.later(minutes=11)
        self.core.tick()
        self.assertEqual(self.core.clock_state, 'estimated')
        self.assertIsNotNone(self.core.periods()[2])

    def test_state_without_a_time_still_loads(self):
        self.apply()
        self.k.count('HNC_d1u', 5000)
        self.core.close()
        f = self.dir / 'core.json'
        s = json.loads(f.read_text())
        del s['savedAt'], s['period']
        f.write_text(json.dumps(s))
        self.wall = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
        self.core = self.start()
        self.assertEqual((self.core.clock_ok, self.core.usage('d1', 'day')), (False, 5000))

    def test_exhausted_quota_reinstalls_once(self):
        self.apply()
        self.core.tick()
        self.k.count('HNC_d1u', 1_000_000 - xt.MARGIN - 1)
        self.core.tick()
        self.assertEqual(self.installs, 0)
        self.k.count('HNC_d1u', 1)
        for _ in range(3):
            self.core.tick()
        self.assertEqual(self.installs, 1)
        self.assertIn('-j DROP', [r for _, r in self.k.t[4]['mangle']['HN_d1u']])
        self.assertEqual(hn_backend.Nftables(P, self.k).spent(self.core.config, self.core.usage), set())

    def test_order_of_the_other_wans_changes_nothing(self):
        self.apply(wan={**cfg.DEFAULT['wan'], 'mode': 'latency'})
        self.core.tick()
        self.installs = 0
        self.rtt = {'w1': 10, 'w2': 90, 'w3': 20}
        for _ in range(8):
            self.core.tick()
        self.assertEqual((self.installs, self.core.alive), (0, [1, 2, 3]))
        self.rtt = {'w1': 200, 'w2': 90, 'w3': 20}
        for _ in range(12):
            self.core.tick()
        self.assertEqual((self.installs, self.core.alive), (1, [3, 1, 2]))

    def test_service_survives_a_failed_install(self):
        self.apply()
        self.rtt = {'w1': None, 'w2': 20, 'w3': 30}
        self.k.fail = restoring
        with mock.patch('builtins.print') as log:
            for _ in range(4):
                hn_service.tick(self.core)
        self.assertTrue(log.called)
        self.assertEqual(self.k.guarded(), [True, True])
        self.assertEqual(self.core.events[-1]['event'], 'INSTALL_FAILED')
        self.k.fail = lambda *_: False
        hn_service.tick(self.core)
        self.assertEqual((self.k.guarded(), self.core.alive), ([False, False], [2, 3]))

    def test_other_failures_still_stop_the_service(self):
        with mock.patch.object(hn_core.Core, 'measure', side_effect=RuntimeError('PROBE_EXITED')), self.assertRaisesRegex(RuntimeError, 'PROBE_EXITED'):
            hn_service.tick(self.core)

    def test_failed_revert_is_repeated(self):
        self.apply()
        old = self.core.config
        self.apply(unknownDevices='block', confirm=60)
        revision = self.core.revision
        self.core.pending['deadline'] = 0
        self.k.fail = restoring
        with mock.patch('builtins.print'):
            hn_service.tick(self.core)
        with self.assertRaisesRegex(ValueError, 'NOTHING_TO_CONFIRM'):
            self.core.confirm(revision)
        self.assertEqual(self.k.guarded(), [True, True])
        self.k.fail = lambda *_: False
        hn_service.tick(self.core)
        self.assertEqual((self.core.config, self.core.pending, self.core.revision, self.k.guarded()), (old, None, revision + 1, [False, False]))

    def test_failed_rollback_is_completed(self):
        """A stopped tunnel must return and connections of the rejected policy must end."""
        self.core.profiles[1] = {'type': 'vless'}
        started = []

        def tunnel_start(core, t):
            started.append(t['id'])
            core.tunnels[t['id']] = {'spec': (json.dumps(core.profiles[t['id']], sort_keys=True), t['bond']), 'type': 'vless', 'process': None}
            core.tunnel_health[t['id']] = hn_core.hn_health.Hysteresis()
        with mock.patch.object(hn_core.Core, 'tunnel_start', tunnel_start), mock.patch.object(hn_core.Core, 'tunnel_stop', lambda c, t: (c.tunnels.pop(t), c.tunnel_health.pop(t))), \
                mock.patch('builtins.print'):
            c = base()
            self.core.apply(c, self.core.revision)
            self.k.fail = restoring
            with self.assertRaises(hn_core.DataplaneError):
                self.core.apply({**c, 'vpn': {'tunnels': []}, 'rules': []}, self.core.revision)
            self.assertEqual((started, self.core.tunnels), ([1], {}))
            hn_service.tick(self.core)
            self.assertTrue(self.core.unfinished)
            self.k.fail = lambda *_: False
            self.k.log.clear()
            hn_service.tick(self.core)
            self.assertEqual((started, list(self.core.tunnels), self.core.unfinished, self.k.guarded()), ([1, 1], [1], False, [False, False]))
            self.assertIn(['conntrack', '-F'], [argv for argv, _ in self.k.log])
            hn_service.tick(self.core)
            self.assertEqual(started, [1, 1])

    def test_only_a_change_of_the_way_cuts_connections(self):
        first = cfg.validate({**base(), 'vpn': {'tunnels': []}, 'rules': [{'device': 1, 'action': 'preferred', 'wan': 2, 'tunnels': [], 'protocol': None, 'port': None}]})
        d, others = first['devices'][0], first['devices'][1:]
        one = lambda **kw: {'devices': [{**d, **kw}, *others]}
        flush = ['conntrack', '-F']
        names = [['conntrack', '-D', '-f', f, '-p', p, '--orig-port-dst', '53'] for f in ('ipv4', 'ipv6') for p in ('udp', 'tcp')]
        with mock.patch.object(hn_core.Core, 'tunnel_start'), mock.patch.object(hn_core.Core, 'dns_start'):
            for name, change, want in (
                    ('speed', one(downKbit=3000), []), ('quota', one(dailyBytes=9 ** 9), []), ('hours', one(hours=[1, 5]), []), ('name', one(name='other'), []),
                    ('group', {**one(group=1), 'groups': [{'id': 1, 'name': 'g', 'downKbit': 9000, 'upKbit': 0, 'dailyBytes': 0, 'monthlyBytes': 0}]}, []),
                    ('names', {'dns': {**first['dns'], 'blocked': ['ads.lab']}}, names),
                    ('blocked', one(blocked=True), [flush]), ('address', one(ipv4='10.200.0.77'), [flush]), ('unknown', {'unknownDevices': 'block'}, [flush]),
                    ('way', {'rules': []}, [flush]),
                    ('firewall', {'firewall': {'blocks': [{'device': 1, 'protocol': 'tcp', 'port': 25, 'destination': None}], 'forwards': []}}, [flush])):
                with self.subTest(name):
                    self.core.apply(first, self.core.revision)
                    self.k.log.clear()
                    self.core.apply({**first, **change}, self.core.revision)
                    self.assertEqual([[str(x) for x in a] for a, _t in self.k.log if a[0] == 'conntrack'], want)

    def broken_tunnel(self):
        """A clock moved by hand and a tunnel that starts only when self.works is set."""
        self.core.profiles[1] = {'type': 'vless'}
        self.now, self.works, self.tries = 1000, True, []

        def tunnel_start(core, t):
            self.tries.append(self.now)
            if not self.works and t['id'] == 1:
                raise RuntimeError('INJECTED')
            core.tunnels[t['id']] = {'spec': (json.dumps(core.profiles[t['id']], sort_keys=True), t['bond']), 'type': 'vless', 'process': None}
            core.tunnel_health[t['id']] = hn_core.hn_health.Hysteresis()

        def tunnel_stop(core, t):
            core.tunnels.pop(t, None)
            core.tunnel_health.pop(t, None)
        for target, name, value in ((hn_core.Core, 'tunnel_start', tunnel_start), (hn_core.Core, 'tunnel_stop', tunnel_stop),
                                    (hn_core.time, 'monotonic', lambda: self.now), (hn_service, 'print', lambda *_a, **_k: None)):
            p = mock.patch.object(target, name, value, create=True)
            p.start()
            self.addCleanup(p.stop)

    def ticks(self, seconds):
        """Tick every two seconds, as the service does; count what cuts connections."""
        self.k.log.clear()
        starts = []
        with mock.patch.object(hn_core.Core, 'dns_start', lambda _c, tid=0: starts.append(tid)):
            for _ in range(seconds // 2):
                self.now += 2
                hn_service.tick(self.core)
        return [a for a, _ in self.k.log].count(['conntrack', '-F']), len(starts)

    def test_retries_get_rarer_and_cut_connections_once(self):
        self.broken_tunnel()
        self.core.apply(base(), self.core.revision)
        self.works = False
        self.tries.clear()

        def fault():
            raise RuntimeError('LAB')
        with self.assertRaisesRegex(RuntimeError, 'INJECTED'):
            self.core.apply({**base(), 'vpn': {'tunnels': []}, 'rules': []}, self.core.revision, fault=fault)
        self.assertEqual(self.ticks(600), (0, 0))  # the rollback itself did both already
        gaps = [b - a for a, b in zip(self.tries, self.tries[1:])]
        self.assertEqual(gaps[:7], [2, 2, 4, 8, 16, 32, 60])
        self.assertTrue(set(gaps[7:]) == {60}, gaps)
        self.assertTrue(self.core.unfinished and self.k.guarded() == [False, False])
        self.works = True
        self.ticks(62)
        self.assertEqual((list(self.core.tunnels), self.core.unfinished), ([1], False))

    def test_held_traffic_is_retried_every_tick(self):
        self.broken_tunnel()
        self.core.apply(base(), self.core.revision)
        self.k.fail = restoring
        with self.assertRaises(hn_core.DataplaneError):
            self.core.apply({**base(), 'vpn': {'tunnels': []}, 'rules': []}, self.core.revision)
        self.assertEqual(self.k.guarded(), [True, True])
        self.assertEqual(self.ticks(60), (0, 0))
        self.k.fail = lambda *_: False
        self.assertEqual(self.ticks(2)[0], 1)  # the rejected policy's connections end now
        self.assertFalse(self.core.unfinished)
        self.assertEqual(self.ticks(20), (0, 0))

    def test_unconfirmed_change_with_a_broken_tunnel(self):
        self.broken_tunnel()
        self.core.apply(base(), self.core.revision)
        good, revision = self.core.config, self.core.revision
        self.core.apply({**base(), 'vpn': {'tunnels': []}, 'rules': []}, revision, 10)
        self.works = False
        self.ticks(12)
        self.assertEqual((self.core.pending, self.core.config, self.core.unfinished), (None, good, True))
        saved = json.loads((self.dir / 'core.json').read_text())
        self.assertEqual((saved['config'], saved['revision']), (good, revision + 2))

    def test_broken_tunnel_does_not_stop_the_start(self):
        self.broken_tunnel()
        self.core.apply(base(), self.core.revision)
        self.core.close()
        (self.dir / 'profiles.json').write_text(json.dumps(self.core.profiles))
        self.works = False
        self.core = hn_core.Core(P, self.dir)
        self.core.start()
        self.assertTrue(self.core.unfinished)
        self.assertIn('TUNNEL_START_FAILED', [e['event'] for e in self.core.events])
        self.works = True
        self.ticks(4)
        self.assertEqual((list(self.core.tunnels), self.core.unfinished), ([1], False))

    def test_broken_tunnel_keeps_limits_and_other_tunnels(self):
        self.broken_tunnel()
        self.core.profiles[2] = {'type': 'vless'}
        (self.dir / 'profiles.json').write_text(json.dumps(self.core.profiles))
        c = base(vpn={'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in (1, 2)]})
        c['devices'][0]['downKbit'] = 2000
        self.core.apply(c, self.core.revision)
        self.core.close()
        self.works = False
        self.core = hn_core.Core(P, self.dir)
        self.k.log.clear()
        self.core.start()
        self.assertEqual((list(self.core.tunnels), self.core.unfinished), ([2], True))
        self.assertTrue(any('2000kbit' in (text or '') for argv, text in self.k.log if argv[0] == 'tc'))

    def test_limits_return_after_a_failed_change(self):
        c, bad = base(vpn={'tunnels': []}), base(vpn={'tunnels': []})
        c['devices'][0]['downKbit'] = 2000
        self.core.apply(c, self.core.revision)
        bad['devices'][0]['downKbit'] = 3000
        run = hn_core.cmd

        def cmd(*a, **kw):
            if a[:2] == ('tc', '-batch') and '3000kbit' in kw['input']:
                raise RuntimeError('INJECTED')
            return run(*a, **kw)
        self.k.log.clear()
        with mock.patch.object(hn_core, 'cmd', cmd), self.assertRaisesRegex(Exception, 'INJECTED|APPLY'):
            self.core.apply(bad, self.core.revision)
        self.assertIn('2000kbit', [text for argv, text in self.k.log if argv[:2] == ['tc', '-batch']][-1])

    def test_dns_that_fails_at_start_is_started_again(self):
        self.broken_tunnel()
        self.core.close()
        self.core, starts = hn_core.Core(P, self.dir), []

        def dns_start(_core, tid=0):
            starts.append(tid)
            if len(starts) == 1:
                raise OSError('INJECTED')
        with mock.patch.object(hn_core.Core, 'dns_start', dns_start):
            self.core.start()
            self.assertTrue(self.core.unfinished)
            self.core.tick()
        self.assertEqual((starts, self.core.unfinished), ([0, 0], False))

    def test_failed_start_writes_nothing(self):
        self.core.close()
        core = hn_core.Core(P, self.dir)
        with mock.patch.object(core.dataplane, 'start', side_effect=RuntimeError('INJECTED')), mock.patch.object(hn_core, 'atomic') as atomic:
            with self.assertRaises(RuntimeError):
                core.start()
            core.close()
        atomic.assert_not_called()

    def test_half_started_tunnel_is_removed(self):
        self.core.profiles[1] = {'type': 'vless'}
        stopped = []

        def tunnel_start(core, t):
            core.tunnels[t['id']] = {'spec': None, 'type': 'vless', 'process': None}
            raise RuntimeError('INJECTED')
        with mock.patch.object(hn_core.Core, 'tunnel_start', tunnel_start), mock.patch.object(hn_core.Core, 'tunnel_stop', lambda c, t: (stopped.append(t), c.tunnels.pop(t))):
            with self.assertRaisesRegex(RuntimeError, 'INJECTED'):
                self.core.apply(base(), self.core.revision)
        self.assertEqual((stopped, self.core.tunnels, self.core.unfinished), ([1], {}, False))

    def test_hardware_offload_refuses_before_any_change(self):
        self.k.log.clear()
        (self.dir / 'hw_nat').mkdir()
        with mock.patch.object(hn_core, 'MODULES', self.dir):
            with self.assertRaisesRegex(RuntimeError, 'HARDWARE_OFFLOAD_ACTIVE: hw_nat'):
                self.start(dataclasses.replace(P, offload=('hw_nat', 'mtk_warp')))
            self.assertEqual(self.k.log, [])
            self.start(dataclasses.replace(P, offload=('mtk_warp',)))

    def test_only_own_orphans_are_ended(self):
        proc, run, killed = self.dir / 'proc', hn_core.RUN, []
        for pid, argv in ((11, ['dnsmasq', '--keep-in-foreground', f'--conf-file={run}/dns0.conf']), (12, ['xray', 'run', '-config', f'{run}/xray3.json']),
                          (13, ['dnsmasq', '-C', '/etc/dnsmasq.conf']), (14, ['vi', f'{run}/xray3.json'])):
            (proc / str(pid)).mkdir(parents=True)
            (proc / str(pid) / 'cmdline').write_text('\0'.join(argv) + '\0')

        def kill(pid, _):
            killed.append(pid)
            (proc / str(pid) / 'cmdline').unlink()
        with mock.patch.object(hn_core, 'PROC', proc), mock.patch.object(hn_core.os, 'kill', kill), mock.patch.object(hn_core.signal, 'SIGKILL', 9, create=True):
            hn_core.Core.end_orphans()
        self.assertEqual(sorted(killed), [11, 12])

    def test_late_answers_do_not_end_a_busy_tunnel(self):
        key = 'A' * 43 + '='
        self.core.profiles[1] = {'type': 'wireguard', 'name': 't', 'privateKey': key, 'publicKey': key, 'presharedKey': None, 'addresses': ['10.9.0.2/32'], 'ipv6': None,
                                 'dns': ['10.9.0.1'], 'host': '198.51.100.1', 'port': 51820, 'keepalive': 25, 'mtu': 1420}
        with mock.patch.object(hn_core.Core, 'wireguard'), mock.patch.object(hn_core.Core, 'dns_start'), \
                mock.patch.object(hn_core.Core, 'measure', lambda c: {'w1': 10.0, 'w2': 10.0, 'w3': 10.0, 't1': self.answer}):
            self.answer = 10.0
            self.core.apply(base(vpn={'tunnels': [{'id': 1, 'enabled': True, 'bond': False}]}), self.core.revision)
            self.core.tick()
            seen = []
            for self.answer in (None, None, None, 900.0, None, None, None, None):
                self.core.tick()
                seen.append(self.core.up)
            self.assertEqual(seen, [[1]] * 7 + [[]])
            self.answer = 10.0
            self.core.tick()
            self.core.tick()
            self.assertEqual(self.core.up, [1])
            self.answer = None
            with mock.patch.object(hn_core.Core, 'receiving', return_value=True):
                for _ in range(9):
                    self.core.tick()
            self.assertEqual(self.core.up, [1])

    def test_connections_of_a_lost_tunnel_wait_for_it_unless_another_takes_over(self):
        key = 'A' * 43 + '='
        for i in (1, 2):
            self.core.profiles[i] = {'type': 'wireguard', 'name': 't', 'privateKey': key, 'publicKey': key, 'presharedKey': None, 'addresses': [f'10.9.{i}.2/32'], 'ipv6': None,
                                     'dns': ['10.9.0.1'], 'host': '198.51.100.1', 'port': 51820, 'keepalive': 25, 'mtu': 1420}
        answers = {'w1': 10.0, 'w2': 10.0, 'w3': 10.0, 't1': 10.0, 't2': 10.0}
        cut = lambda: {a[-1] for a, _ in self.k.log if a[:2] == ['conntrack', '-D']}

        def ticks(**kw):
            self.k.log.clear()
            answers.update(kw)
            for _ in range(6):
                self.core.tick()
        with mock.patch.object(hn_core.Core, 'wireguard'), mock.patch.object(hn_core.Core, 'dns_start'), mock.patch.object(hn_core.Core, 'measure', lambda c: dict(answers)):
            for tunnels, first in (([1], set()), ([1, 2], {str(hn_render.VPN + 1)})):
                with self.subTest(tunnels=tunnels):
                    answers.update(t1=10.0, t2=10.0)
                    self.core.apply(base(vpn={'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in (1, 2)]}, rules=[{'device': 1, 'action': 'vpn', 'wan': None, 'tunnels': tunnels, 'protocol': None, 'port': None}]), self.core.revision)
                    ticks()
                    self.assertEqual(self.core.up, [1, 2])
                    ticks(t1=None)
                    self.assertEqual((self.core.up, cut()), ([2], first))
                    ticks(t1=10.0)
                    self.assertEqual((self.core.up, cut()), ([1, 2], set()), 'it goes on where it stopped')
            ticks(t1=None, t2=None)
            self.k.log.clear()
            ticks(t2=10.0)
            self.assertEqual(cut(), {str(hn_render.VPN + 1)}, 'now there is a substitute')

    def test_tunnel_that_delivers_data_is_alive(self):
        core = self.core
        core.profiles[1], core.tunnels[1] = {'port': 443}, {'type': 'vless', 'process': mock.Mock(pid=77)}
        row = lambda n, port=5000, pid=77: f'0 0 10.1.1.1:{port} 198.51.100.1:443 users:(("xray",pid={pid},fd=9)) cubic bytes_received:{n} segs_in:9 lastrcv:4'
        steps = (([row(900000)], False),  # what came earlier proves nothing
                 ([row(940000)], True), ([row(941000)], False),  # headers of a reused connection
                 ([row(941000), *(row(5000, 6000 + i) for i in range(20))], False),  # many handshakes
                 ([row(941000), row(60000, 7000)], True), ([row(941000), row(999999, 7000, 78)], False), ([], False))
        for rows, alive in steps:
            with self.subTest(rows), mock.patch.object(hn_core, 'cmd', return_value=types.SimpleNamespace(stdout='\n'.join(rows))):
                self.assertIs(core.receiving(1), alive)
        with mock.patch.object(hn_core, 'cmd', side_effect=FileNotFoundError):
            self.assertIs(core.receiving(1), False)
        core.tunnels[1]['process'] = None
        self.assertIs(core.receiving(1), False)
        core.tunnels.clear()

    def test_tick_repairs_a_missing_hook(self):
        self.apply()
        self.k.t[4]['filter']['FORWARD'] = []
        self.core.tick()
        self.core.tick()
        self.assertEqual([r for _, r in self.k.t[4]['filter']['FORWARD']], ['-j HN_FWD'])

    def test_start_again_without_reboot(self):
        self.apply()
        self.k.count('HNC_d1u', 5000)
        foreign = [('-4', {'pref': '70', 'fwmark': '0x100/0xf00', 'lookup': '101'}), ('-4', {'pref': '80', 'to': '192.0.2.1', 'lookup': '250'}),
                   ('-6', {'pref': '50', 'oif': 'hnw1', 'lookup': '250'})]
        self.k.rules += foreign
        self.k.links.add('hnwg3')
        self.core.close()
        rules, routes = len(self.k.rules), len(self.k.routes)
        self.core = self.start()
        self.assertEqual((len(self.k.rules), len(self.k.routes), self.k.links), (rules, routes, {'hnifbd', 'hnifbu'}))
        self.assertTrue(all(r in self.k.rules for r in foreign))
        self.core.tick()
        self.assertEqual(self.core.usage('d1', 'day'), 5000)

    def test_failed_start_can_be_repeated(self):
        self.k.fail = lambda argv, _: argv[:4] == ['ip', '-6', 'rule', 'add']
        with self.assertRaises(RuntimeError):
            self.start()
        self.k.fail = lambda *_: False
        self.start()

    def test_uplink_rule_moves_and_leaves_others(self):
        other = ('-4', {'pref': '80', 'to': '192.0.2.1', 'lookup': '250'})
        self.k.rules.append(other)
        self.core.follow(2, 2)
        self.assertEqual([r[1]['lookup'] for r in self.k.rules if r[1]['pref'] == '80'], ['250', '102', '102', '102', '102'])

    def test_zone_without_ipv6_gets_no_ipv6_route(self):
        self.k = FakeKernel()
        with mock.patch.object(hn_core, 'cmd', self.k):
            zones = tuple(dataclasses.replace(z, gw6=None, net6=None) for z in P.zones)
            self.start(dataclasses.replace(P, zones=zones))
        self.assertFalse(any(z.dev in r for f, r in self.k.routes if f == '-6' for z in zones))
        self.assertNotIn('listen-address=None', (self.dir / 'run' / 'dns0.conf').read_text())


if __name__ == '__main__':
    unittest.main()
