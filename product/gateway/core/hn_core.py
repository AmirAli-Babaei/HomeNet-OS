"""HomeNet gateway core: one transactional controller for routing, VPN, DNS,
firewall, QoS and accounting inside a single network namespace."""
import copy
import ctypes
import dataclasses
import datetime
import json
import os
from pathlib import Path
import pwd
import re
import signal
import subprocess
import sys
import time
import uuid

import hn_backend
import hn_config
import hn_health
import hn_render
import hn_shape
import hn_vpn
from hn_platform import LAB, Wan

HERE = Path(__file__).resolve().parent
RUN = Path('/run/hn-core')
PROC, MODULES = Path('/proc'), Path('/sys/module')
FLUSH_ON = ('unknownDevices', 'rules', 'vpn', 'firewall')
# Checked for every packet in both directions, so that no connection has to start over when they change.
PER_PACKET = frozenset(('name', 'group', 'hours', 'downKbit', 'upKbit', 'dailyBytes', 'monthlyBytes'))
KERNEL_ERRORS = (RuntimeError, OSError, subprocess.SubprocessError)


class DataplaneError(RuntimeError):
    """The kernel refused a policy or a counter read. The next tick tries again."""


def within(ns, *args):
    return (['ip', 'netns', 'exec', ns] if ns else []) + [str(a) for a in args]


def cmd(*args, ns=None, input=None, check=True, timeout=15):
    argv = within(ns, *args)
    p = subprocess.run(argv, input=input, text=True, capture_output=True, timeout=timeout)
    if check and p.returncode:
        raise RuntimeError(f'{" ".join(argv[:8])}: {p.stderr.strip()[:400]}')
    return p.stdout if check else p


def boot_id():
    try:
        return Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    except OSError:
        return None


def clock_synced():
    """Whether a time service has set the clock since boot: the kernel keeps STA_UNSYNC until then."""
    try:
        # struct timex is 208 bytes at most. Zero modes: only read. status follows modes and four longs.
        buf = ctypes.create_string_buffer(256)
        if ctypes.CDLL(None, use_errno=True).adjtimex(buf) < 0:
            return False
        at = 5 * ctypes.sizeof(ctypes.c_long)
        return not int.from_bytes(buf.raw[at:at + 4], sys.byteorder) & 0x40
    except (OSError, AttributeError, TypeError):
        return False


def newest(buckets, n, current):
    """The last n periods. The current one stays even if a corrected clock made it older than all of them."""
    keep = {*sorted(buckets)[-n:], current}
    return {k: buckets[k] for k in sorted(buckets) if k in keep}


def atomic(file, data, mode=0o600):
    file.parent.mkdir(parents=True, exist_ok=True)
    tmp = file.with_name(f'.{file.name}.{uuid.uuid4().hex}')
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
        with os.fdopen(fd, 'w') as f:
            json.dump(data, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, file)
        fd = os.open(file.parent, os.O_DIRECTORY)
        os.fsync(fd)
        os.close(fd)
    finally:
        tmp.unlink(missing_ok=True)


def stop(process):
    if process and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def via_route(via):
    # onlink: otherwise the kernel looks the gateway up through our own rules and finds the blackhole.
    return ['via', via, 'onlink'] if via else []


def own_rule(row, tables):
    """Is this line of "ip rule show" one of ours? By its shape: the earlier run may have known
    other addresses and devices than the uplinks have now."""
    pref, rule = row.split(':', 1)
    r = [x for x in rule.split() if x != '[detached]']
    shapes = {'50': ['from', 'all', 'oif'], '70': ['from', 'all', 'fwmark'], '80': ['from', 'all', 'uidrange']}
    if r[-2:-1] != ['lookup'] or r[-1] not in map(str, tables):
        return False
    if pref == '60':
        return len(r) == 4 and r[0] == 'from' and r[1] != 'all'
    return pref in shapes and len(r) == 6 and r[:3] == shapes[pref] and '/' not in r[3]


def ways(config):
    """What decides whether and which way a connection may go. After a change of this, connections start over: a download
    that only listens then has to be asked for again, so nothing else belongs here."""
    return {**{k: config[k] for k in FLUSH_ON}, 'devices': [{k: v for k, v in d.items() if k not in PER_PACKET} for d in config['devices']]}


class Core:
    SAVE_SECONDS, SAVE_BYTES = 30, 16 << 20
    # A router without a battery wakes up in 1970 or at the time of its last file. No clock may be older than this...
    CLOCK_FLOOR = datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc)
    # ...and after a boot it is only believed once a time service has set it: OpenWrt starts with the time of the
    # newest file, which is our last save, however long the power was off. So many seconds without a time service
    # schedules stay closed; then time goes on from the last known one, so that nothing stays closed forever.
    CLOCK_GRACE = 600
    # Nobody but a time service may move a running clock by more than this many seconds.
    CLOCK_JUMP = 300

    def __init__(self, platform=LAB, state=Path('/var/lib/homenet-gateway'), clock=None):
        self.p, self.ns, self.state = platform, platform.ns, state
        self.dataplane = hn_backend.create(platform, cmd)
        self.clock = clock or (lambda: datetime.datetime.now(datetime.timezone.utc))
        self.config = hn_config.validate(hn_config.default(platform), platform)
        self.revision, self.history, self.days, self.months = 0, [], {}, {}
        self.profiles, self.events, self.pending = {}, [], None
        self.dirty, self.saved_at, self.started = 0, time.monotonic(), time.monotonic()
        self.wan_health = [hn_health.Hysteresis() for _ in platform.wans]  # over IPv4
        self.wan_health6 = [hn_health.Hysteresis() for _ in platform.wans]
        self.shapers, self.loads, self.reshape, self.cake = {}, {}, set(), False
        self.least = {}  # the least delay of each uplink; it rises by half in about 1000 rounds, if nothing confirms it
        self.least6 = {}  # the same over IPv6, where the way to the resolver may be a longer one
        self.wan_seen = {}  # keys of self.rtt that owe an answer: (bytes received, excuses used)
        self.unrouted = set()  # routes of uplinks that stopped answering
        self.latency, self.rtt = {fam: hn_health.LatencyOrder() for fam in (4, 6)}, {}
        self.tunnel_health, self.tunnels, self.dns, self.probe = {}, {}, {}, None
        self.installed, self.alive, self.alive6, self.up, self.endpoints = None, [], [], [], set()
        self.uplink, self.uplink6 = None, None  # of the gateway's own traffic, per family
        self.cut = {'ipv4': set(), 'ipv6': set(), 'vpn': set()}  # paths that are gone while nothing can take over
        self.astray = False  # a move of the gateway's own traffic was cut short
        self.spent = set()
        # clock: 'set' (believed), 'estimated' (counted on from known) or 'unknown'. known: (monotonic seconds, time then).
        # continuous: that this counting never stopped since a believed time. saved_time: what the disk said, until it is passed.
        self.clock_state, self.known, self.continuous, self.saved_time, self.last_period = 'unknown', None, False, None, None
        self.resolvers = [list(platform.dns), list(platform.dns6)]
        for half in state.glob('.*.json.*'):  # a power cut in the middle of atomic(); one of them may hold keys
            half.unlink(missing_ok=True)
        self.load()
        self.trust_clock()

    # -- persistence ------------------------------------------------------
    def load(self):
        file = self.state / 'profiles.json'
        if file.exists():
            self.profiles = {int(k): v for k, v in json.loads(file.read_text()).items()}
        file = self.state / 'core.json'
        if file.exists():
            s = json.loads(file.read_text())
            self.config = hn_config.validate(s['config'], self.p, self.profiles)
            self.revision, self.history, self.days, self.months = s['revision'], s['history'], s['days'], s['months']
            if 'savedAt' in s:
                self.saved_time, self.last_period = datetime.datetime.fromisoformat(s['savedAt']), s['period']
                self.continuous = s.get('boot') is not None and s['boot'] == boot_id()
                self.known = s['uptime'] if self.continuous and 'uptime' in s else time.monotonic(), self.saved_time
                old = [s.get('resolvers'), s.get('resolvers6', [])]
                self.config = self.follow_resolvers(self.config, old, self.resolvers)
                self.history = [{**h, 'config': self.follow_resolvers(h['config'], old, self.resolvers)} for h in self.history]
            else:  # written before these existed
                self.last_period = max(self.days, default=None)
            return
        legacy = self.state / 'operational.json'
        if legacy.exists():
            s = json.loads(legacy.read_text())
            self.config = hn_config.validate(hn_config.migrate(s['config']), self.p, self.profiles)
            self.revision = s['revision']
            self.event('MIGRATED_FROM_PHASE6B')

    def save(self):
        # While a change awaits confirmation the disk keeps the previous one,
        # so a crash or power cut also ends in the known-good configuration.
        config, revision = (self.pending['config'], self.pending['revision']) if self.pending else (self.config, self.revision)
        saved = self.now()
        atomic(self.state / 'core.json', {'schema': 2, 'config': config, 'revision': revision, 'history': self.history,
                                         'savedAt': saved.isoformat(timespec='seconds'), 'period': self.last_period,
                                         # A time nobody confirmed proves nothing to the next start.
                                         'boot': boot_id() if self.continuous else None, 'uptime': time.monotonic(),
                                         'resolvers': self.resolvers[0], 'resolvers6': self.resolvers[1],
                                         'days': self.days, 'months': self.months})
        self.dirty, self.saved_at = 0, time.monotonic()

    def event(self, name, **detail):
        self.events = (self.events + [{'at': self.clock().isoformat(timespec='seconds'), 'event': name, **detail}])[-100:]

    # -- time and accounting ---------------------------------------------
    @property
    def clock_ok(self):
        return self.clock_state != 'unknown'

    def now(self):
        """The time as far as it is known: that of the clock, or counted on from the last known one."""
        if self.clock_state == 'set' or not self.known:
            return self.clock()
        return self.known[1] + datetime.timedelta(seconds=time.monotonic() - self.known[0])

    def local(self, at):
        return at + datetime.timedelta(minutes=self.config['time']['utcOffsetMinutes'])

    def trust_clock(self):
        """A wrong clock must not hand out a fresh quota or open a schedule. Without a believable one the days go on
        at the pace of the uptime: never earlier than the true ones, but never stopped either."""
        clock, up = self.clock(), time.monotonic()
        counted = self.known and self.known[1] + datetime.timedelta(seconds=up - self.known[0])
        steady = self.continuous and abs((clock - counted).total_seconds()) <= self.CLOCK_JUMP and (self.saved_time is None or clock >= self.saved_time)
        if clock >= self.CLOCK_FLOOR and (clock_synced() or steady or not self.known and self.last_period is None):
            state, self.known, self.continuous, self.saved_time = 'set', (up, clock), True, None
        else:
            if self.saved_time:
                self.continuous = False  # the clock went wrong while we were away; better closed than open
            if not self.known and self.last_period is None:
                self.known = up, clock  # a new device without any time: at least its days have 24 hours
            state = 'estimated' if self.continuous or up - self.started >= self.CLOCK_GRACE else 'unknown'
        if state != self.clock_state:
            self.clock_state = state
            self.event({'set': 'CLOCK_SET', 'estimated': 'CLOCK_ESTIMATED', 'unknown': 'CLOCK_NOT_SET'}[state])
        self.last_period = self.periods()[0]

    def periods(self):
        """(day, month, hour) of the usage. The hour is None as long as nobody knows it."""
        if self.clock_state != 'set' and not self.known:
            return self.last_period, self.last_period[:7], None
        now = self.local(self.now())
        hour = now.hour
        if self.clock_state == 'unknown':
            hour = None
        elif self.clock_state == 'estimated' and not self.continuous:
            # Counted from before a power cut of unknown length. A clock that says "later" may be right about the hour.
            hour = self.local(max(self.now(), self.clock())).hour
        return now.date().isoformat(), now.strftime('%Y-%m'), hour

    def usage(self, entity, period):
        day, month, _ = self.periods()
        return sum((self.days.get(day, {}) if period == 'day' else self.months.get(month, {})).get(entity, [0, 0]))

    def account(self):
        if not self.installed:
            return
        # Attribute to the period the counters were installed for.
        day, month = self.installed_period
        try:
            counts = self.dataplane.counts()
        except KERNEL_ERRORS as e:
            raise DataplaneError(str(e)) from e
        for (entity, direction), count in counts.items():
            if count:
                for bucket in (self.days.setdefault(day, {}), self.months.setdefault(month, {})):
                    bucket.setdefault(entity, [0, 0])[direction == 'down'] += count
                self.dirty += count
        self.days, self.months = newest(self.days, 62, day), newest(self.months, 24, month)

    # -- static plumbing --------------------------------------------------
    def reclaim(self):
        """Remove what an earlier run left in the router's own network. mwan3 or netifd may
        use the same priorities, so a rule is named by its whole shape, never by pref alone."""
        self.end_orphans()
        for z in self.p.zones:
            # Before the links: a redirect to a missing device drops everything on the LAN.
            if any('hnifb' in cmd('tc', 'filter', 'show', 'dev', z.dev, side, check=False).stdout for side in ('ingress', 'egress')):
                cmd('tc', 'qdisc', 'del', 'dev', z.dev, 'clsact', check=False)
        for i, w in enumerate(self.p.wans, 1):
            self.unshape(w.dev, hn_shape.ifb(i))
        tunnels = range(1, 9)
        for dev in ('hnifbd', 'hnifbu', *(f'hnwg{t}' for t in tunnels)):
            cmd('ip', 'link', 'del', dev, check=False)
        tables = [100 + m for m in (*range(1, len(self.p.wans) + 1), *(hn_render.VPN + t for t in tunnels))]
        for fam in ('-4', '-6'):
            for row in cmd('ip', fam, 'rule', 'show', check=False).stdout.splitlines():
                if own_rule(row, tables):
                    pref, rule = row.split(':', 1)
                    cmd('ip', fam, 'rule', 'del', 'pref', pref, *(x for x in rule.split() if x != '[detached]'), check=False)
            for table in tables:
                cmd('ip', fam, 'route', 'flush', 'table', table, check=False)

    @staticmethod
    def end_orphans():
        """After a crash, dnsmasq and Xray still hold their ports. Only processes started with a file of ours match."""
        def argv(d):
            try:
                return (d / 'cmdline').read_text(errors='replace').split('\0')
            except OSError:  # it ended meanwhile
                return ['']
        ours = {str(HERE / 'hn_probe.py'), *(f'--conf-file={RUN}/dns{t}.conf' for t in range(9)), *(f'{RUN}/xray{t}.json' for t in range(1, 9))}
        found = []
        for d in PROC.glob('[0-9]*'):
            args = argv(d)
            # The name too: an editor may have the same file open.
            if ours & set(args) and Path(args[0]).name in ('dnsmasq', 'xray', 'python3'):
                try:
                    os.kill(int(d.name), signal.SIGKILL)
                    found.append(d)
                except ProcessLookupError:
                    pass
        end = time.monotonic() + 3
        while any(argv(d) != [''] for d in found) and time.monotonic() < end:
            time.sleep(.05)

    @staticmethod
    def uid(user):
        return pwd.getpwnam(user).pw_uid

    def start(self):
        bypass = [m for m in self.p.offload if (MODULES / m).exists()]
        if bypass:
            # Nothing is changed yet. Policies would look active while traffic passes around them.
            raise RuntimeError('HARDWARE_OFFLOAD_ACTIVE: ' + ', '.join(bypass))
        RUN.mkdir(mode=0o711, exist_ok=True)
        RUN.chmod(0o711)
        n = self.ns
        if n:
            resolv = Path('/etc/netns') / n / 'resolv.conf'
            resolv.parent.mkdir(parents=True, exist_ok=True)
            resolv.write_text('nameserver 127.0.0.1\noptions timeout:1 attempts:2\n')
        self.dataplane.start()
        # src_valid_mark must stay 0: with TPROXY marks the client's address would be
        # looked up in the tunnel's "local default" table and dropped as a martian.
        cmd('sysctl', '-qw', 'net.ipv4.ip_forward=1', 'net.ipv6.conf.all.forwarding=1', 'net.ipv4.conf.all.rp_filter=0',
            'net.ipv4.conf.default.rp_filter=0', 'net.ipv4.conf.all.src_valid_mark=0', 'net.ipv4.conf.all.send_redirects=0', *(['net.mptcp.enabled=1'] if self.p.mptcp else []), ns=n)
        for z in self.p.zones:
            # A redirect would tell the client of a hairpin to go to the device directly, past the translation.
            cmd('sysctl', '-qw', f'net.ipv4.conf.{z.dev}.rp_filter=0', f'net.ipv4.conf.{z.dev}.send_redirects=0', ns=n)
        if not n:
            self.reclaim()
        for ifb in ('hnifbd', 'hnifbu'):
            cmd('ip', 'link', 'add', ifb, 'type', 'ifb', ns=n)
            cmd('ip', 'link', 'set', ifb, 'up', ns=n)
        self.cake = cmd('tc', 'qdisc', 'add', 'dev', 'hnifbd', 'root', 'cake', ns=n, check=False).returncode == 0
        cmd('tc', 'qdisc', 'del', 'dev', 'hnifbd', 'root', ns=n, check=False)
        for i in range(1, len(self.p.wans) + 1):
            for fam in ('-4', '-6'):
                table = 100 + i
                # First, so that a packet of this uplink never falls through to the main table.
                cmd('ip', fam, 'route', 'add', 'blackhole', 'default', 'metric', 9999, 'table', table, ns=n)
                for z in self.p.zones:
                    for net in [z.net4] if fam == '-4' else z.nets6:
                        cmd('ip', fam, 'route', 'add', net, 'dev', z.dev, 'table', table, ns=n)
                cmd('ip', fam, 'rule', 'add', 'pref', 70, 'fwmark', i, 'lookup', table, ns=n)
            self.attach(i)
        if self.p.mptcp:
            cmd('ip', 'mptcp', 'limits', 'set', 'subflows', 8, 'add_addr_accepted', 8, ns=n)
        self.probe = subprocess.Popen(within(n, 'python3', '-u', HERE / 'hn_probe.py'),
                                      stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        # Default-deny is in place before any path is considered usable.
        self.install(self.config)
        try:
            self.activate(self.config)
        except DataplaneError:
            raise
        except KERNEL_ERRORS as e:
            # One tunnel that cannot start must not take the whole router down: its own
            # traffic is denied by the installed policy, and tick() tries again.
            self.incomplete()
            self.event('TUNNEL_START_FAILED', error=str(e)[:200])
        self.event('SERVICE_READY')
        self.save()

    # -- uplinks ----------------------------------------------------------
    def attach(self, i, fams=(4, 6)):
        """Point the table of one uplink at it. If the link vanished meanwhile it counts as down, and the others go on."""
        w, table = self.p.wans[i - 1], 100 + i
        if not w.present:
            return
        try:
            cmd('sysctl', '-qw', f'net.ipv4.conf.{w.dev}.rp_filter=0', ns=self.ns)
            for fam, src, via in ((f'-{f}', *((w.addr4, w.via4) if f == 4 else (w.addr6, w.via6))) for f in fams):
                if src:
                    cmd('ip', fam, 'route', 'add', 'default', *via_route(via), 'dev', w.dev, 'table', table, ns=self.ns)
                    cmd('ip', fam, 'rule', 'add', 'pref', 60, 'from', src, 'lookup', table, ns=self.ns)
                cmd('ip', fam, 'rule', 'add', 'pref', 50, 'oif', w.dev, 'lookup', table, ns=self.ns)
        except KERNEL_ERRORS as e:
            self.detach(i)
            wans = list(self.p.wans)
            wans[i - 1] = Wan(f'hn-down{i}', None, None, None, None)
            self.p = self.dataplane.p = dataclasses.replace(self.p, wans=tuple(wans))
            self.event('WAN_NOT_ATTACHED', wan=i, error=str(e)[:200])

    def detach(self, i, fams=(4, 6)):
        w, table = self.p.wans[i - 1], 100 + i
        for fam, src in ((f'-{f}', w.addr4 if f == 4 else w.addr6) for f in fams):
            cmd('ip', fam, 'rule', 'del', 'pref', 50, 'oif', w.dev, 'lookup', table, ns=self.ns, check=False)
            if src:
                cmd('ip', fam, 'rule', 'del', 'pref', 60, 'from', src, 'lookup', table, ns=self.ns, check=False)
            cmd('ip', fam, 'route', 'del', 'default', 'dev', w.dev, 'table', table, ns=self.ns, check=False)

    def reroute(self):
        """The kernel deletes the routes of a link that goes down, and nobody else knows our tables. An
        uplink that came back with its old address would stay dead: put its routes back until it answers."""
        for i, w in enumerate(self.p.wans, 1):
            if w.addr4 and self.rtt[f'w{i}'] is None:
                self.unrouted.add((i, '-4', w.addr4, w.via4))
            if w.addr6 and self.answer(i, 6) is None:
                self.unrouted.add((i, '-6', w.addr6, w.via6))
        for row in list(self.unrouted):
            i, fam, src, via = row
            w = self.p.wans[i - 1]
            if not src or row[2:] not in ((w.addr4, w.via4), (w.addr6, w.via6)):
                self.unrouted.discard(row)
                continue
            done = cmd('ip', fam, 'route', 'replace', 'default', *via_route(via), 'dev', w.dev, 'table', 100 + i, ns=self.ns, check=False)
            if done.returncode == 0 and self.answer(i, 4 if fam == '-4' else 6) is not None:
                self.unrouted.discard(row)

    @staticmethod
    def follow_resolvers(config, old, new):  # each: [IPv4 resolvers, IPv6 resolvers]
        """The operator's resolvers may answer only in its own network. Whoever never chose others gets the new ones."""
        dns = dict(config['dns'])
        if old[0] and dns['upstreams'] == old[0]:
            dns['upstreams'] = list(new[0])
        if dns.get('upstreams6', []) == old[1]:
            dns.pop('upstreams6', None)
            if new[1]:
                dns['upstreams6'] = list(new[1])
        return config if dns == config['dns'] else {**config, 'dns': dns}

    def new_resolvers(self, new):
        old, self.resolvers = self.resolvers, new
        config = self.follow_resolvers(self.config, old, new)
        self.history = [{**h, 'config': self.follow_resolvers(h['config'], old, new)} for h in self.history]
        if self.pending:
            self.pending['config'] = self.follow_resolvers(self.pending['config'], old, new)
        if config is not self.config:
            # No policy changed, so no connection is cut.
            self.config = self.active = config
            self.dns_start(0)
            self.event('RESOLVERS_CHANGED')
        self.save()

    def move_wans(self, platform):
        """Follow new addresses, gateways, device names or resolvers of uplinks. The others keep their connections;
        a moved one is used again as soon as it has answered a probe."""
        moved = [i for i, (a, b) in enumerate(zip(self.p.wans, platform.wans), 1) if a != b]
        if dataclasses.replace(platform, wans=self.p.wans, dns=self.p.dns, dns6=self.p.dns6) != self.p or len(platform.wans) != len(self.p.wans):
            raise RuntimeError('NOT_ONLY_UPLINKS')  # a mistake of the caller, never of a user
        if (platform.dns, platform.dns6) != (self.p.dns, self.p.dns6):
            self.p = self.dataplane.p = dataclasses.replace(self.p, dns=platform.dns, dns6=platform.dns6)
            self.new_resolvers([list(platform.dns), list(platform.dns6)])
        if not moved:
            return
        # A new prefix or gateway of one family leaves the connections of the other one alone.
        moves = {}
        for i in moved:
            a, b = self.p.wans[i - 1], platform.wans[i - 1]
            moves[i] = [f for f, same in ((4, (a.addr4, a.via4) == (b.addr4, b.via4)), (6, (a.addr6, a.via6) == (b.addr6, b.via6))) if a.dev != b.dev or not same]
            if 4 in moves[i]:
                self.wan_health[i - 1] = hn_health.Hysteresis()
            if 6 in moves[i]:
                self.wan_health6[i - 1] = hn_health.Hysteresis()
            for f, least in ((4, self.least), (6, self.least6)):
                if f in moves[i]:
                    self.latency[f].rtt.pop(i, None)
                    least.pop(i, None)
        # First with the old names: nothing new is sent there, and what was pinned to it starts over.
        self.install(self.config)
        for i, fams in moves.items():
            for f, alive in ((4, self.alive), (6, self.alive6)):
                if f in fams and (i in alive or i in self.cut[f'ipv{f}']):  # not cut by install, but translated to the old address
                    self.cut[f'ipv{f}'].discard(i)
                    cmd('conntrack', '-D', '-f', f'ipv{f}', '--mark', i, ns=self.ns, check=False)
            self.detach(i, fams)
            if 4 in fams:
                self.unshape(self.p.wans[i - 1].dev, hn_shape.ifb(i))
                self.shapers.pop(i, None)  # with its idea of the old line; tick() makes a new one
        self.p = self.dataplane.p = platform
        for i, fams in moves.items():
            self.attach(i, fams)
        self.event('WANS_MOVED', wans=moved)
        self.install(self.config)

    # -- tunnels ----------------------------------------------------------
    def tunnel_start(self, t):
        tid, p, n = t['id'], self.profiles[t['id']], self.ns
        table, mark = 100 + hn_render.VPN + tid, hn_render.VPN + tid
        run = {'spec': (json.dumps(p, sort_keys=True), t['bond']), 'type': p['type'], 'process': None, 'log': None}
        self.tunnels[tid] = run
        # Health exists from the first moment the tunnel does: a partial
        # start must never leave install() indexing a missing entry.
        self.tunnel_health[tid] = hn_health.Hysteresis(down=self.TUNNEL_FAILURES)
        if p['type'] == 'wireguard':
            dev = f'hnwg{tid}'
            cmd('ip', 'link', 'add', dev, 'type', 'wireguard', ns=n)
            cmd('sysctl', '-qw', f'net.ipv4.conf.{dev}.rp_filter=0', ns=n)
            for a in p['addresses']:
                if ':' not in a or p['ipv6']:
                    cmd('ip', 'address', 'add', a, 'dev', dev, *(['nodad'] if ':' in a else []), ns=n)
            cmd('ip', 'link', 'set', dev, 'mtu', p['mtu'], 'up', ns=n)
            self.wireguard(tid)
            for fam in ('-4', '-6'):
                if fam == '-4' or p['ipv6']:
                    cmd('ip', fam, 'route', 'add', 'default', 'dev', dev, 'table', table, ns=n)
                cmd('ip', fam, 'route', 'add', 'blackhole', 'default', 'metric', 9999, 'table', table, ns=n)
                cmd('ip', fam, 'rule', 'add', 'pref', 50, 'oif', dev, 'lookup', table, ns=n)
        else:
            for fam in ('-4', '-6'):
                cmd('ip', fam, 'route', 'add', 'local', 'default', 'dev', 'lo', 'table', table, ns=n)
            user = pwd.getpwnam('hnxray')
            file = RUN / f'xray{tid}.json'
            file.unlink(missing_ok=True)
            fd = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'w') as f:
                json.dump(hn_vpn.xray_config(tid, p, t['bond']), f)
            os.chown(file, user.pw_uid, user.pw_gid)
            self.xray(tid)
        for fam in ('-4', '-6'):
            cmd('ip', fam, 'rule', 'add', 'pref', 70, 'fwmark', mark, 'lookup', table, ns=n)
        self.dns_start(tid)

    def xray(self, tid):
        caps = '+net_admin,+net_raw,+net_bind_service'
        with (RUN / f'xray{tid}.log').open('w') as log:
            self.tunnels[tid]['process'] = subprocess.Popen(
                within(self.ns, 'setpriv', '--reuid', 'hnxray', '--regid', 'hnxray', '--clear-groups', '--no-new-privs',
                 '--inh-caps', caps, '--ambient-caps', caps, HERE / 'xray', 'run', '-config', RUN / f'xray{tid}.json'), stdout=log, stderr=log)

    def wireguard(self, tid):
        """(Re)configure the peer; re-resolves the endpoint and follows the uplink."""
        p, args = self.profiles[tid], []
        files = {'private-key': p['privateKey'], 'preshared-key': p['presharedKey']}
        paths = {}
        try:
            for k, v in files.items():
                if v:
                    paths[k] = RUN / f'{uuid.uuid4().hex}.wg'
                    with os.fdopen(os.open(paths[k], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
                        f.write(v)
            if 'preshared-key' in paths:
                args = ['preshared-key', paths['preshared-key']]
            base = ['wg', 'set', f'hnwg{tid}', 'private-key', paths['private-key'], 'fwmark', self.underlay(tid)[0] or 0, 'peer', p['publicKey'], *args,
                    'persistent-keepalive', p['keepalive'], 'allowed-ips', '0.0.0.0/0,::/0' if p['ipv6'] else '0.0.0.0/0']
            cmd(*base, ns=self.ns)
            if self.underlay(tid)[0]:
                endpoint = f'[{p["host"]}]:{p["port"]}' if ':' in p['host'] else f'{p["host"]}:{p["port"]}'
                # WG retries DNS for long; bound it. A later tick tries again.
                r = subprocess.run(within(self.ns, 'timeout', 3, 'wg', 'set', f'hnwg{tid}', 'peer', p['publicKey'], 'endpoint', endpoint),
                                   capture_output=True, env={**os.environ, 'WG_ENDPOINT_RESOLUTION_RETRIES': '1'})
                self.tunnels[tid]['endpoint'] = r.returncode == 0
        finally:
            for f in paths.values():
                f.unlink(missing_ok=True)

    def tunnel_stop(self, tid):
        run = self.tunnels.pop(tid, None)
        self.tunnel_health.pop(tid, None)
        if run is None:
            stop(self.dns.pop(tid, None))
            return
        stop(run['process'])
        stop(self.dns.pop(tid, None))
        table = 100 + hn_render.VPN + tid
        for fam in ('-4', '-6'):
            cmd('ip', fam, 'rule', 'del', 'pref', 70, 'fwmark', hn_render.VPN + tid, ns=self.ns, check=False)
            cmd('ip', fam, 'rule', 'del', 'pref', 50, 'lookup', table, ns=self.ns, check=False)
            cmd('ip', fam, 'route', 'flush', 'table', table, ns=self.ns, check=False)
        if run['type'] == 'wireguard':
            cmd('ip', 'link', 'del', f'hnwg{tid}', ns=self.ns, check=False)
        for suffix in ('json', 'log'):
            (RUN / f'xray{tid}.{suffix}').unlink(missing_ok=True)

    # -- DNS --------------------------------------------------------------
    def dns_start(self, tid=0):
        stop(self.dns.get(tid))
        listen = [z.gw4 for z in self.p.zones] + [g for z in self.p.zones for g in z.gws6] + (['127.0.0.1'] if not tid else [])
        # bind-dynamic: a LAN prefix that the operator took back must not keep DNS from starting; it waits for the address.
        # A public name never points into the home: that is DNS rebinding, or a filter's block page.
        lines = ['no-resolv', 'no-hosts', 'stop-dns-rebind', 'bogus-priv', 'bind-dynamic', 'cache-size=1000', f'port={hn_vpn.DNS_OUT + tid if tid else 53}', 'user=dnsmasq',
                 f'pid-file={RUN}/dns{tid}.pid', *(f'listen-address={a}' for a in listen), *(f'address=/{d}/' for d in self.active['dns']['blocked'])]
        if not tid:
            lines += [f'server={u}' for u in (*self.active['dns']['upstreams'], *self.active['dns'].get('upstreams6', []))]
        elif self.profiles[tid]['type'] == 'wireguard':
            lines += [f'server={u}@hnwg{tid}' for u in self.profiles[tid]['dns']]
        else:
            lines.append(f'server=127.0.0.1#{hn_vpn.DNS_IN + tid}')
        file = RUN / f'dns{tid}.conf'
        file.write_text('\n'.join(lines) + '\n')
        self.dns[tid] = subprocess.Popen(within(self.ns, 'dnsmasq', '--keep-in-foreground', f'--conf-file={file}'),
                                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    # -- dataplane --------------------------------------------------------
    def measured6(self, i, config=None):
        """Whether the IPv6 of an uplink has a health of its own. Without a resolver to ask it follows IPv4."""
        return bool(self.p.wans[i - 1].addr6 and (config or self.config)['dns'].get('upstreams6'))

    def healthy(self, i, fam, config=None):
        w = self.p.wans[i - 1]
        if fam == 4:
            return self.wan_health[i - 1].ok
        return bool(w.addr6) and (self.wan_health6 if self.measured6(i, config) else self.wan_health)[i - 1].ok

    def paths(self, config):
        return {fam: self.order(config, fam) for fam in (4, 6)}

    def order(self, config, fam=4):
        healthy = [i for i in config['wan']['order'] if config['wan']['enabled'][i - 1] and self.healthy(i, fam, config)]
        if config['wan']['mode'] != 'latency':
            return healthy
        # Only the best path is chosen by RTT; the order of the others selects nothing.
        best = self.latency[fam].order(healthy)[:1]
        return best + [i for i in healthy if i not in best]

    def install(self, config):
        day, month, hour = self.periods()
        up = [t['id'] for t in config['vpn']['tunnels'] if t['enabled'] and t['id'] in self.tunnels and t['id'] in self.tunnel_health and self.tunnel_health[t['id']].ok]
        paths = self.paths(config)
        alive, alive6 = paths[4], paths[6]
        try:
            self.dataplane.install(config, paths, up, self.profiles, self.usage, hour, self.account)
        except KERNEL_ERRORS as e:
            self.event('INSTALL_FAILED')
            raise DataplaneError(str(e)) from e
        self.spent = self.dataplane.spent(config, self.usage)
        self.installed, self.installed_period = (paths, up, hour, day), (day, month)
        # A connection is pinned to its path. Where another path can take over, let it start over there. Where none can,
        # keep it until one does: the same path may come back with the same address, and a download that only
        # listens would never hear from its server again.
        lost = {t for t in self.cut['vpn'] | set(self.up) if t not in up}
        away = {t for t in lost if t not in self.tunnels or any(t in (r.get('tunnels') or ()) and set(r['tunnels']) & set(up) for r in config['rules'])}
        self.cut['vpn'] = lost - away
        for fam, old, new in (('ipv4', self.alive, alive), ('ipv6', self.alive6, alive6)):
            gone = {i for i in self.cut[fam] | set(old) if i not in new}
            other = new if config['wan']['mode'] != 'strict' else [i for i in new if i == config['wan']['order'][0]]
            self.cut[fam] = set() if other else gone
            for mark in sorted(gone if other else ()) + sorted(hn_render.VPN + t for t in away):
                cmd('conntrack', '-D', '-f', fam, '--mark', mark, ns=self.ns, check=False)
        if (alive, alive6, up) != (self.alive, self.alive6, self.up):
            self.event('PATHS', wans=alive, wans6=alive6, tunnels=up)
        self.alive, self.alive6, self.up = alive, alive6, up
        self.follow(alive[0] if alive else None, alive6[0] if alive6 else None)

    def underlay(self, tid):
        """(uplink, family) that carries a tunnel. A server with a name is reached over IPv4 while there is any."""
        return (self.uplink6, 6) if ':' in self.profiles[tid].get('host', '') or not self.uplink else (self.uplink, 4)

    def answer(self, i, fam):
        """The delay of the last answer over this uplink, or None."""
        return self.rtt.get(f'w{i}v6' if fam == 6 and self.measured6(i) else f'w{i}')

    def follow(self, uplink, uplink6=None):
        """Move the gateway's own traffic and tunnel underlays to the best WAN of each family."""
        if (uplink, uplink6) != (self.uplink, self.uplink6) or self.astray:
            # Until the last rule is in place nobody knows which exist, also not a rollback to the same uplink.
            self.astray = True
            before = {tid: self.underlay(tid) for tid in self.tunnels}
            for fam, best in (('-4', uplink), ('-6', uplink6)):
                for uid in map(self.uid, ('dnsmasq', 'hnxray')):
                    rule = ('pref', 80, 'uidrange', f'{uid}-{uid}', 'lookup')
                    for i in range(1, len(self.p.wans) + 1):
                        cmd('ip', fam, 'rule', 'del', *rule, 100 + i, ns=self.ns, check=False)
                    if best:
                        cmd('ip', fam, 'rule', 'add', *rule, 100 + best, ns=self.ns)
            self.uplink, self.uplink6, self.astray = uplink, uplink6, False
            for tid, run in self.tunnels.items():
                if run['type'] == 'wireguard':
                    self.wireguard(tid)
                elif before[tid][0] and before[tid][0] not in {4: self.alive, 6: self.alive6}[before[tid][1]] and not run['spec'][1]:
                    # Its connections are bound to the dead WAN's address and would
                    # hang until TCP gives up; a bonded tunnel moves by itself.
                    stop(run['process'])
                    self.xray(tid)
        bonded = self.active is not None and any(t['bond'] and t['enabled'] for t in self.active['vpn']['tunnels'])
        wanted = set(self.alive) if bonded else set()
        for i in self.endpoints - wanted:
            rows = cmd('ip', 'mptcp', 'endpoint', 'show', ns=self.ns).splitlines()
            for r in rows:
                if r.split()[0] == self.p.wans[i - 1].addr4:
                    cmd('ip', 'mptcp', 'endpoint', 'del', 'id', r.split()[r.split().index('id') + 1], ns=self.ns, check=False)
            self.endpoints.discard(i)
        for i in wanted - self.endpoints:
            w = self.p.wans[i - 1]
            cmd('ip', 'mptcp', 'endpoint', 'add', w.addr4, 'dev', w.dev, 'subflow', ns=self.ns)
            self.endpoints.add(i)

    def shape(self, config):
        self.shaped = None  # nothing is known to be installed if a step below fails
        for z in self.p.zones:
            cmd('tc', 'qdisc', 'del', 'dev', z.dev, 'clsact', ns=self.ns, check=False)
        for ifb in ('hnifbd', 'hnifbu'):
            cmd('tc', 'qdisc', 'del', 'dev', ifb, 'root', ns=self.ns, check=False)
        lines = self.dataplane.tc(config)
        if lines:
            cmd('tc', '-batch', '-', ns=self.ns, input='\n'.join(lines) + '\n')
        self.shaped = lines

    def shape_wan(self, i):
        """Queues of one uplink. They sit on a device that belongs to netifd, so only ours are removed."""
        w, row, ifb = self.p.wans[i - 1], hn_shape.wanted(self.config, i), hn_shape.ifb(i)
        shaper = self.shapers.get(i)
        if row is None and shaper is None:
            return
        if shaper is None or shaper.row != row:
            shaper = hn_shape.Rates(row) if row else None
        self.shapers.pop(i, None)  # nothing is known to be installed if a step below fails
        self.unshape(w.dev, ifb)
        if not (shaper and w.present):
            return
        rates = shaper.now()
        try:
            if rates['downKbit']:
                cmd('ip', 'link', 'add', ifb, 'type', 'ifb', ns=self.ns)
                cmd('ip', 'link', 'set', ifb, 'up', ns=self.ns)
            lines = hn_shape.lines(i, w.dev, rates, self.cake)
            if lines:
                cmd('tc', '-batch', '-', ns=self.ns, input='\n'.join(lines) + '\n')
        except KERNEL_ERRORS:
            self.unshape(w.dev, ifb)
            raise
        self.shapers[i] = shaper

    def unshape(self, dev, ifb):
        if f'{hn_shape.HANDLE}:' in cmd('tc', 'qdisc', 'show', 'dev', dev, 'root', ns=self.ns, check=False).stdout:
            cmd('tc', 'qdisc', 'del', 'dev', dev, 'root', ns=self.ns, check=False)
        # Before the link: a redirect to a missing device drops everything that arrives.
        if ifb in cmd('tc', 'filter', 'show', 'dev', dev, 'ingress', ns=self.ns, check=False).stdout:
            cmd('tc', 'qdisc', 'del', 'dev', dev, 'clsact', ns=self.ns, check=False)
        cmd('ip', 'link', 'del', ifb, ns=self.ns, check=False)

    def check_queues(self):
        """A device that was made anew under its old name has lost our queue, and no health check notices."""
        for i in self.shapers:
            w = self.p.wans[i - 1]
            if w.present and any(self.shapers[i].now().values()) and not self.queued(i, w.dev):
                self.reshape.add(i)

    def queued(self, i, dev):
        rates = self.shapers[i].now()
        return (not rates['upKbit'] or f'{hn_shape.HANDLE}:' in cmd('tc', 'qdisc', 'show', 'dev', dev, 'root', ns=self.ns, check=False).stdout) and \
            (not rates['downKbit'] or hn_shape.ifb(i) in cmd('tc', 'filter', 'show', 'dev', dev, 'ingress', ns=self.ns, check=False).stdout)

    def line_delay(self, i):
        """(delay now, least delay) of an uplink. Both families share its queue, so when IPv4 did not answer,
        IPv6 tells how long that queue is; the way to its resolver may differ, the time in the queue does not."""
        rtt, six, least, least6 = self.rtt[f'w{i}'], self.rtt.get(f'w{i}v6'), self.least.get(i), self.least6.get(i)
        if rtt is not None or six is None:
            return rtt, least
        return (six, least6) if least is None else (least + six - least6, least)

    def adapt(self):
        """Let the rate of a changing line follow its delay, once per round and only while it is busy."""
        busy = {i: s for i, s in self.shapers.items() if s.auto}
        if not busy:
            return
        links, now = {r['ifname']: r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', ns=self.ns)) if 'stats64' in r}, time.monotonic()
        for i, s in busy.items():
            w = self.p.wans[i - 1]
            if w.dev not in links:
                continue
            seen = {'downKbit': links[w.dev]['rx']['bytes'], 'upKbit': links[w.dev]['tx']['bytes']}
            before, self.loads[i] = self.loads.get(i), (now, seen)
            if before is None or now <= before[0]:
                continue
            load = {k: max(0, v - before[1][k]) * 8 / 1000 / (now - before[0]) for k, v in seen.items()}
            rtt, least = self.line_delay(i)
            for k in s.step(rtt, load, least):
                dev = w.dev if k == 'upKbit' else hn_shape.ifb(i)
                if cmd('tc', '-batch', '-', ns=self.ns, input='\n'.join(hn_shape.change(dev, s.now()[k], self.cake)) + '\n', check=False).returncode:
                    self.reshape.add(i)  # the queue is gone, for example with the device

    def activate(self, config):
        """Make the running system match config. Idempotent."""
        old, redo = self.active, self.stale
        self.stale = redo or old is not None and ways(old) != ways(config)
        self.active = config
        wanted = {t['id']: t for t in config['vpn']['tunnels'] if t['enabled']}
        for tid in list(self.tunnels):
            t = wanted.get(tid)
            if not t or self.tunnels[tid]['spec'] != (json.dumps(self.profiles[tid], sort_keys=True), t['bond']):
                self.tunnel_stop(tid)
        # Drop what the new policy forbids before anything new starts.
        self.install(config)
        if self.stale:
            cmd('conntrack', '-F', ns=self.ns, check=False)
        if redo or not self.dns_ready or old is None or old['dns'] != config['dns']:
            self.dns_ready = False
            if not redo and old is not None:
                # Who answers a client that keeps asking from one port is remembered with its connection.
                for fam in ('ipv4', 'ipv6'):
                    for proto in ('udp', 'tcp'):
                        cmd('conntrack', '-D', '-f', fam, '-p', proto, '--orig-port-dst', 53, ns=self.ns, check=False)
            for tid in (0, *self.tunnels):
                self.dns_start(tid)
        self.dns_ready, self.stale, failed = True, False, None
        for tid, t in wanted.items():
            if tid not in self.tunnels:
                try:
                    self.tunnel_start(t)
                except Exception as e:
                    # A half-built tunnel would look started to the next attempt,
                    # and a failing cleanup must not mask the original error or
                    # leave state that breaks the rollback install.
                    try:
                        self.tunnel_stop(tid)
                    except Exception:
                        self.tunnels.pop(tid, None)
                        self.tunnel_health.pop(tid, None)
                        stop(self.dns.pop(tid, None))
                    # The other tunnels and the speed limits do not wait for this one.
                    failed = failed or e
        if self.dataplane.tc(config) != getattr(self, 'shaped', None):
            self.shape(config)
        for i in range(1, len(self.p.wans) + 1):
            if hn_shape.wanted(config, i) != (self.shapers[i].row if i in self.shapers else None):
                self.shape_wan(i)
        if failed:
            raise failed
        self.unfinished = False

    active = None
    unfinished = False  # a rollback failed halfway: a tunnel or the shaping may not match the policy
    stale = False  # connections, and after a failure DNS, may still follow the policy before this one
    dns_ready = False
    retry_at, retry_wait = 0, 1
    # A tunnel is probed inside its own traffic. On a full link two late answers in a row are normal,
    # and a wrong verdict cuts every connection in it. A dead tunnel leaks nothing in the meantime.
    TUNNEL_FAILURES = 4

    def incomplete(self):
        self.unfinished = True
        self.retry_at, self.retry_wait = 0, 1

    def complete(self):
        """Finish what a failed rollback left. While only a tunnel is missing the right policy
        is in force, so tries get rarer (2 s to a minute) and connections are cut once, not each time."""
        try:
            self.activate(self.config)
        except DataplaneError:
            raise  # the policy itself is not in: urgent, and nothing gets cut before it is
        except KERNEL_ERRORS as e:
            self.retry_wait = min(60, self.retry_wait * 2)
            self.retry_at = time.monotonic() + self.retry_wait
            raise DataplaneError(str(e)) from e
        self.event('CONFIG_ROLLBACK', reason='completed late')

    # -- transactions -----------------------------------------------------
    def apply(self, config, revision, confirm_seconds=0, fault=None):
        hn_config.need(self.pending is None, 'CONFIRM_PENDING')
        hn_config.need(revision == self.revision, 'REVISION_CONFLICT')
        hn_config.need(hn_config.integer(confirm_seconds, 0, 600), 'INVALID_CONFIRM')
        new = hn_config.validate(config, self.p, self.profiles)
        old, old_revision = self.config, self.revision
        try:
            self.config = new
            self.activate(new)
            if fault:
                fault()
            self.revision += 1
            if confirm_seconds:
                self.pending = {'config': old, 'revision': old_revision, 'deadline': time.monotonic() + confirm_seconds}
                self.event('AWAITING_CONFIRMATION', revision=self.revision)
            else:
                self.remember(old, old_revision)
                self.save()
                self.event('CONFIG_COMMITTED', revision=self.revision)
        except Exception:
            self.pending, self.config, self.revision = None, old, old_revision
            try:
                self.activate(old)
            except Exception:
                self.incomplete()
                raise
            self.event('CONFIG_ROLLBACK')
            raise

    def remember(self, config, revision):
        self.history = (self.history + [{'revision': revision, 'at': self.clock().isoformat(timespec='seconds'), 'config': config}])[-10:]

    def confirm(self, revision):
        hn_config.need(self.pending and self.pending['deadline'] and revision == self.revision, 'NOTHING_TO_CONFIRM')
        old, self.pending = self.pending, None
        self.remember(old['config'], old['revision'])
        self.save()
        self.event('CONFIG_COMMITTED', revision=self.revision)

    def revert(self):
        hn_config.need(self.pending, 'NOTHING_TO_CONFIRM')
        old, unconfirmed, self.pending = self.pending, self.config, None
        self.config = old['config']
        # Never reuse a number that a client has already seen for other content.
        self.revision += 1
        try:
            self.activate(self.config)
        except DataplaneError:
            # Overdue and no longer confirmable: every tick repeats the whole step.
            self.pending, self.config, self.active = {**old, 'deadline': 0}, unconfirmed, unconfirmed
            self.revision -= 1
            raise
        except KERNEL_ERRORS as e:
            # The old policy is installed; only a tunnel is missing.
            self.incomplete()
            self.save()
            self.event('CONFIG_ROLLBACK', reason='not confirmed', error=str(e)[:200])
            raise DataplaneError(str(e)) from e
        self.save()
        self.event('CONFIG_ROLLBACK', reason='not confirmed')

    def restore(self, old, revision, confirm_seconds=0):
        row = next((h for h in self.history if h['revision'] == old), None)
        hn_config.need(row, 'UNKNOWN_REVISION')
        self.apply(row['config'], revision, confirm_seconds)

    def profile_import(self, tid, name, text, dns):
        hn_config.need(self.pending is None, 'CONFIRM_PENDING')
        hn_config.need(hn_config.integer(tid, 1, 8) and tid not in self.profiles, 'TUNNEL_ID_IN_USE')
        hn_config.name(name, 'INVALID_NAME')
        hn_config.need(isinstance(text, str) and len(text) <= 8192 and isinstance(dns, list), 'INVALID_PROFILE')
        p = hn_vpn.parse_vless(text, name, dns) if text.strip().startswith('vless://') else hn_vpn.parse_wireguard(text, name)
        self.profiles[tid] = p
        atomic(self.state / 'profiles.json', self.profiles)
        self.event('PROFILE_IMPORTED', tunnel=tid)
        return hn_vpn.public(p)

    def profile_remove(self, tid):
        hn_config.need(self.pending is None, 'CONFIRM_PENDING')
        hn_config.need(tid in self.profiles, 'UNKNOWN_PROFILE')
        hn_config.need(all(t['id'] != tid for t in self.config['vpn']['tunnels']), 'PROFILE_IN_USE')
        # Older revisions that need this key can no longer be restored.
        self.history = [h for h in self.history if all(t['id'] != tid for t in h['config']['vpn']['tunnels'])]
        del self.profiles[tid]
        atomic(self.state / 'profiles.json', self.profiles)
        self.save()
        self.event('PROFILE_REMOVED', tunnel=tid)

    # -- periodic work ----------------------------------------------------
    def measure(self):
        jobs = [{'key': f'w{i}', 'dev': w.dev, 'servers': self.config['dns']['upstreams']} for i, w in enumerate(self.p.wans, 1)]
        jobs += [{'key': f'w{i}v6', 'dev': w.dev, 'servers': self.config['dns']['upstreams6']} for i, w in enumerate(self.p.wans, 1) if self.measured6(i)]
        for tid, run in self.tunnels.items():
            jobs.append({'key': f't{tid}', 'dev': f'hnwg{tid}', 'servers': self.profiles[tid]['dns']} if run['type'] == 'wireguard'
                        else {'key': f't{tid}', 'servers': ['127.0.0.1'], 'port': hn_vpn.DNS_IN + tid})
        self.probe.stdin.write(json.dumps(jobs) + '\n')
        self.probe.stdin.flush()
        line = self.probe.stdout.readline()
        if not line:
            raise RuntimeError('PROBE_EXITED')
        return json.loads(line)

    def tick(self):
        if self.pending and time.monotonic() >= self.pending['deadline']:
            self.revert()
        for tid, run in self.tunnels.items():
            if run['process'] and run['process'].poll() is not None:
                self.event('TUNNEL_RESTARTED', tunnel=tid)
                self.xray(tid)
        for tid, process in list(self.dns.items()):
            if process.poll() is not None:
                self.event('DNS_RESTARTED', tunnel=tid)
                self.dns_start(tid)
        self.rtt = self.measure()
        busy = self.busy_wans()
        for i, (h, h6) in enumerate(zip(self.wan_health, self.wan_health6), 1):
            rtt, rtt6, ok = self.rtt[f'w{i}'], self.rtt.get(f'w{i}v6'), h.ok or h6.ok
            if f'w{i}' not in busy:
                h.update(rtt is not None)
            if self.measured6(i) and f'w{i}v6' not in busy:
                h6.update(rtt6 is not None)
            if (h.ok or h6.ok) and not ok:
                self.reshape.add(i)  # its device may have been made anew, without our queue
            self.latency[4].observe(i, rtt)
            self.latency[6].observe(i, rtt6 if self.measured6(i) else rtt)
            for least, x in ((self.least, rtt), (self.least6, rtt6)):
                if x is not None:
                    least[i] = min(x, least.get(i, x) * 1.0004)
        self.reroute()
        for i in list(self.reshape):
            self.reshape.discard(i)
            try:
                if hn_shape.wanted(self.config, i):
                    self.shape_wan(i)
            except KERNEL_ERRORS as e:
                self.event('SHAPING_FAILED', wan=i, error=str(e)[:200])
        self.adapt()
        # While the uplink itself is failing, a silent tunnel proves nothing about the
        # tunnel: keep its state until the underlay has moved. Its traffic stays
        # encrypted or dropped either way.
        for tid, h in self.tunnel_health.items():
            carrier, fam = self.underlay(tid)
            if carrier and self.answer(carrier, fam) is None:
                continue
            alive = self.rtt.get(f't{tid}') is not None
            if alive:
                self.tunnels[tid].pop('received', None)
            elif h.ok:
                alive = self.receiving(tid)
            if not h.update(alive) and carrier:
                self.tunnel_unhealthy(tid)
        self.trust_clock()
        day, _, hour = self.periods()
        up = [t['id'] for t in self.config['vpn']['tunnels'] if t['enabled'] and t['id'] in self.tunnel_health and self.tunnel_health[t['id']].ok]
        if self.unfinished and time.monotonic() >= self.retry_at:
            self.complete()
        elif self.installed != (self.paths(self.config), up, hour, day) or not self.dataplane.intact:
            self.install(self.config)
        else:
            self.account()
            # Once per exhausted quota, so that the closed rule covers every protocol.
            if self.dataplane.spent(self.config, self.usage) - self.spent:
                self.install(self.config)
        if self.dirty >= self.SAVE_BYTES or self.dirty and time.monotonic() - self.saved_at >= self.SAVE_SECONDS:
            self.save()

    # A full line answers late or not at all. While it still brings data, so many more questions may stay
    # unanswered before it counts as down: moving everybody to another line because of one download is worse.
    WAN_EXCUSES = 3
    BULK = 32 << 10  # more than handshakes and headers bring between two questions

    def busy_wans(self):
        """Keys of self.rtt that owe an answer while their line still brings data."""
        silent = {f'w{i}': i for i, h in enumerate(self.wan_health, 1) if h.ok and self.rtt[f'w{i}'] is None}
        silent |= {f'w{i}v6': i for i, h in enumerate(self.wan_health6, 1) if h.ok and self.measured6(i) and self.rtt[f'w{i}v6'] is None}
        self.wan_seen = {k: x for k, x in self.wan_seen.items() if k in silent}
        if not silent:
            return set()
        links, busy = {r['ifname']: r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', ns=self.ns)) if 'stats64' in r}, set()
        for k, i in silent.items():
            got = links.get(self.p.wans[i - 1].dev, {'rx': {'bytes': 0}})['rx']['bytes']
            before, used = self.wan_seen.get(k, (got, 0))
            if got - before >= self.BULK and used < self.WAN_EXCUSES:
                busy.add(k)
                used += 1
            self.wan_seen[k] = got, used
        return busy

    def receiving(self, tid):
        """Whether an Xray tunnel delivered bulk data between two unanswered probes. On a full link the
        probe is late while the tunnel works. One connection must have grown by 32 KiB: handshakes and
        headers are smaller, and a server that lost its own internet still sends those."""
        run = self.tunnels[tid]
        if run['process'] is None:
            return False
        try:
            r = cmd('ss', '-HtnpiO', 'state', 'established', 'dport', '=', f':{self.profiles[tid]["port"]}', ns=self.ns, check=False, timeout=2)
        except (OSError, subprocess.TimeoutExpired):  # no such program: only the probe counts
            return False
        now = {}
        for line in r.stdout.splitlines():
            size = re.search(r'\bbytes_received:(\d+)', line)
            if f'pid={run["process"].pid},' in line and size:
                now[tuple(line.split()[2:4])] = int(size[1])
        before, run['received'] = run.get('received'), now
        return before is not None and any(n - before.get(k, 0) >= self.BULK for k, n in now.items())

    def tunnel_unhealthy(self, tid, now=None):
        run = self.tunnels.get(tid)
        if run is None:
            return
        if run['type'] == 'wireguard':
            self.wireguard(tid)
        elif not run['spec'][1]:
            # Xray connections can stay bound to a WAN that died after the
            # uplink moved; restart on the new uplink, but not every tick.
            now = time.monotonic() if now is None else now
            if now - run.get('restarted_at', -30) >= 30:
                run['restarted_at'] = now
                stop(run['process'])
                self.event('TUNNEL_RESTARTED', tunnel=tid, reason='unhealthy')
                self.xray(tid)

    def family(self, i, fam):
        w, own = self.p.wans[i - 1], fam == 4 or self.measured6(i)
        present = bool(w.addr4 if fam == 4 else w.addr6)
        # measured False: no resolver of this family is known, so "healthy" only repeats what IPv4 says.
        return {'present': present, 'measured': present and own, 'healthy': present and self.healthy(i, fam),
                'rttMs': self.rtt.get(f'w{i}' if fam == 4 else f'w{i}v6')}

    def shaping(self, i):
        """What the panel may show of the queue of one uplink; None without one."""
        s, w = self.shapers.get(i), self.p.wans[i - 1]
        if s is None:
            return None
        out = {'engine': 'cake' if self.cake else 'htb-fq_codel'}
        for name, k, dev in (('down', 'downKbit', hn_shape.ifb(i)), ('up', 'upKbit', w.dev)):
            text = cmd('tc', '-s', 'qdisc', 'show', 'dev', dev, ns=self.ns, check=False).stdout if s.row[k] else ''
            out[name] = {'adaptive': k in s.auto, 'nowKbit': s.now()[k], 'maxKbit': s.row[k], 'minKbit': s.row[hn_shape.KEYS[k]], 'queue': hn_shape.statistics(text, self.cake)} if s.row[k] else None
        return out

    def status(self):
        self.account()
        day, month, hour = self.periods()
        links = {r['ifname']: r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', ns=self.ns)) if 'stats64' in r}
        return {'schema': 2, 'source': 'isolated-linux-namespaces', 'status': 'SIMULATED', 'applied': False,
                'revision': self.revision, 'config': copy.deepcopy(self.config),
                'pendingSeconds': max(0, round(self.pending['deadline'] - time.monotonic())) if self.pending else None,
                'wans': [{'id': i, 'healthy': self.healthy(i, 4) or self.healthy(i, 6), 'ipv4': self.family(i, 4), 'ipv6': self.family(i, 6), 'rttMs': self.rtt.get(f'w{i}'), 'shapedKbit': self.shapers[i].now() if i in self.shapers else None, 'shaping': self.shaping(i), 'rxBytes': links[w.dev]['rx']['bytes'] if w.dev in links else 0, 'txBytes': links[w.dev]['tx']['bytes'] if w.dev in links else 0}
                         for i, w in enumerate(self.p.wans, 1)],
                'selected': self.alive, 'selected6': self.alive6, 'uplink': self.uplink, 'uplink6': self.uplink6,
                'tunnels': [{'id': tid, **hn_vpn.public(p), 'running': tid in self.tunnels, 'healthy': tid in self.up, 'rttMs': self.rtt.get(f't{tid}')} for tid, p in sorted(self.profiles.items())],
                'dataplane': self.p.dataplane, 'bonding': {'available': self.p.mptcp, 'activePaths': sorted(self.endpoints)},
                'clockTrusted': self.clock_ok, 'clock': self.clock_state, 'usage': {'day': day, 'month': month, 'hour': hour, 'today': self.days.get(day, {}), 'thisMonth': self.months.get(month, {})},
                'history': [{'revision': h['revision'], 'at': h['at']} for h in self.history],
                'events': self.events[-20:], 'uptimeSeconds': int(time.monotonic() - self.started)}

    def close(self):
        try:
            self.account()
            # A service that keeps failing to start must not write to flash each time.
            if self.dirty:
                self.save()
        finally:
            for tid in list(self.tunnels):
                self.tunnel_stop(tid)
            for p in self.dns.values():
                stop(p)
            self.dns = {}
            stop(self.probe)
