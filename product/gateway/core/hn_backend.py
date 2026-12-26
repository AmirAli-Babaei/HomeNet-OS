"""Dataplane drivers: how a rendered policy enters the kernel and how bytes come back."""
import json
import re
import shutil

import hn_render
import hn_xtables


class Nftables:
    """One atomic transaction for both families. Needs a kernel with nf_tables."""
    def __init__(self, platform, cmd):
        self.p, self.cmd, self.ready, self.intact = platform, cmd, False, True
        self.made = {}  # {(kind, name)} of the last install, in order

    def start(self):
        pass

    def tc(self, config):
        return hn_render.tc(config, self.p)

    def counts(self):
        """Bytes per (entity, 'up' or 'down') since the previous call."""
        if not self.ready:
            return {}
        # Read-and-zero is atomic per counter, so nothing is counted twice.
        try:
            rows = json.loads(self.cmd('nft', '-j', 'reset', 'counters', 'table', 'inet', 'hn_core', ns=self.p.ns))['nftables']
        except RuntimeError as e:
            if 'No such file' in str(e):  # another program removed the table: install it again
                self.ready = self.intact = False
            raise
        return {tuple(r['counter']['name'].rsplit('_', 1)): r['counter']['bytes'] for r in rows if 'counter' in r}

    def install(self, config, alive, up, profiles, usage, hour, account):
        account()
        text = hn_render.nft(config, alive, up, profiles, usage, hour, self.p)
        made = dict.fromkeys(re.findall(r'^(counter|quota|chain) (\S+) ', text, re.M))
        self.cmd('nft', '-f', '-', ns=self.p.ns, input=self.renew(text, made) if self.ready else text)
        self.made, self.ready, self.intact = made, True, True

    def renew(self, text, made):
        """The same policy, but the counters that are still wanted stay. A new table would lose what passes between
        the reading above and the moment it takes over."""
        body = ''.join(x for x in text.split(hn_render.NEW_TABLE)[1].splitlines(True) if (m := re.match(r'counter (\S+) ', x)) is None or ('counter', m[1]) not in self.made)
        gone = [f'delete {kind} inet hn_core {name}\n' for kind in ('chain', 'quota', 'counter') for k, name in self.made if k == kind and (kind != 'counter' or (k, name) not in made)]
        return 'flush table inet hn_core\n' + ''.join(gone) + body

    def spent(self, config, usage):
        return set()  # an nftables quota covers every protocol by itself


class Xtables:
    """Legacy iptables and ipset. Each table commits separately, so LAN traffic is
    held by HN_GUARD during a change; a failure in between leaves it held."""
    def __init__(self, platform, cmd):
        self.p, self.cmd, self.last, self.intact = platform, cmd, {}, False
        # settled: the last install ran to its end, so nothing is half done or held.
        self.settled, self.counters = False, set()
        legacy = '-legacy' if shutil.which('iptables-legacy') else ''
        self.tool = {4: f'iptables{legacy}', 6: f'ip6tables{legacy}'}

    def tc(self, config):
        return hn_xtables.tc(config, self.p)

    def load(self, fam, text, *flags):
        self.cmd(f'{self.tool[fam]}-restore', '-w', 5, '--noflush', *flags, ns=self.p.ns, input=text)

    def snapshot(self, fam):
        """(chains by table, hooks in place, counter bytes by chain)."""
        chains, hooks, bytes_, table = {}, set(), {}, None
        for line in self.cmd(f'{self.tool[fam]}-save', '-c', ns=self.p.ns).splitlines():
            if line.startswith('*'):
                table = line[1:]
            elif line.startswith(':HN'):
                chains.setdefault(table, set()).add(line[1:].split()[0])
            elif m := re.match(r'\[\d+:(\d+)\] -A (\S+) -j (\S+)$', line):
                if m[2].startswith('HNC_'):
                    bytes_[m[2]] = int(m[1])
                elif (m[2], m[3]) in hn_xtables.HOOKS.get(table, ()):
                    hooks.add((table, m[2]))
        return chains, hooks, bytes_

    def start(self):
        """Default-deny before forwarding is enabled, whatever an earlier run left."""
        self.cmd('ipset', '-exist', 'create', hn_xtables.PORTS, 'bitmap:port', 'range', '0-65535', ns=self.p.ns)
        self.cmd('ipset', '-exist', 'add', hn_xtables.PORTS, '0-65535', ns=self.p.ns)
        for fam in (4, 6):
            self.load(fam, '*filter\n:HN_FWD - [0:0]\n:HN_IN - [0:0]\n-A HN_FWD -j DROP\n-A HN_IN -i lo -j ACCEPT\n'
                           '-A HN_IN -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT\n'
                           + ''.join(f'-A HN_IN {r}\n' for r in hn_xtables.own_services(self.p)) + '-A HN_IN -j DROP\nCOMMIT\n')
            self.load(fam, '*mangle\n:HN_GUARD - [0:0]\n:HN_PRE - [0:0]\n:HN_POST - [0:0]\nCOMMIT\n*nat\n:HN_DNAT - [0:0]\n:HN_SNAT - [0:0]\nCOMMIT\n')
            self.hook(fam)
            # Bytes counted by an earlier process are in its saved state already.
            self.last.update({(fam, k): v for k, v in self.snapshot(fam)[2].items()})

    def hook(self, fam):
        have = self.snapshot(fam)[1]
        for table, rows in hn_xtables.HOOKS.items():
            for builtin, chain in rows:
                if (table, builtin) not in have:
                    self.cmd(self.tool[fam], '-w', 5, '-t', table, '-I', builtin, 1, '-j', chain, ns=self.p.ns)

    def guard(self, on):
        rows = ''.join(f'-A HN_GUARD -i {z.dev} -j DROP\n' for z in self.p.zones) if on else ''
        for fam in (4, 6):
            self.load(fam, f'*mangle\n:HN_GUARD - [0:0]\n{rows}COMMIT\n')

    def counts(self):
        # Read both families first: a failed read must not mark any byte as counted.
        shots = {fam: self.snapshot(fam) for fam in (4, 6)}
        out, self.intact = {}, self.settled
        for fam, (_chains, hooks, now) in shots.items():
            # Another firewall program may have flushed the built-in chains or a whole table.
            self.intact &= len(hooks) == sum(map(len, hn_xtables.HOOKS.values())) and now.keys() >= self.counters
            for chain, value in now.items():
                key = (fam, chain)
                delta = value - self.last.get(key, 0)
                self.last[key] = value
                name = (chain[4:-1], 'up' if chain[-1] == 'u' else 'down')
                out[name] = out.get(name, 0) + (delta if delta >= 0 else value)
            for key in [k for k in self.last if k[0] == fam and k[1] not in now]:
                del self.last[key]
        return out

    def quota_seen(self, names):
        out = {}
        for name in names:
            self.cmd('ipset', '-exist', 'create', name, 'list:set', 'counters', ns=self.p.ns)
            self.cmd('ipset', '-exist', 'add', name, hn_xtables.PORTS, ns=self.p.ns) if not (row := self.member(name)) else None
            out[name] = int(row.split(' bytes ')[1].split()[0]) if row else 0
        return out

    def member(self, name):
        text = self.cmd('ipset', 'list', name, '-o', 'save', ns=self.p.ns)
        return next((x for x in text.splitlines() if x.startswith('add ')), None)

    def install(self, config, alive, up, profiles, usage, hour, account):
        self.settled = self.intact = False
        wanted, counters = hn_xtables.quota_sets(config), hn_xtables.counters(config)
        # Sets first, usage second: traffic in between makes the limit stricter, not looser.
        seen = self.quota_seen(wanted)
        account()
        texts = {}
        for fam in (4, 6):
            rows = hn_xtables.tables(fam, config, alive, up, profiles, usage, hour, seen, self.p)
            chains, _hooks, live = self.snapshot(fam)
            have = chains.get('mangle', set())
            if 'HN_GUARD' not in have:
                # --test resolves the jump to it. An existing one may be holding traffic: declaring it would empty it.
                self.load(fam, '*mangle\n:HN_GUARD - [0:0]\nCOMMIT\n')
            for name in set(counters) - live.keys():
                self.last.pop((fam, name), None)
            texts[fam] = hn_xtables.restore(rows, chains, counters, have - live.keys())
            self.load(fam, texts[fam], '--test')
        self.guard(True)
        for fam in (4, 6):
            self.load(fam, texts[fam])
            self.hook(fam)
        self.guard(False)
        self.settled, self.counters = True, set(counters)
        for name in self.cmd('ipset', 'list', '-n', ns=self.p.ns).split():
            if name.startswith('HNQ_') and name not in wanted:
                self.cmd('ipset', 'destroy', name, ns=self.p.ns)
        self.intact = True

    def spent(self, config, usage):
        return hn_xtables.spent(config, usage)


def create(platform, cmd):
    return {'nftables': Nftables, 'xtables': Xtables}[platform.dataplane](platform, cmd)
