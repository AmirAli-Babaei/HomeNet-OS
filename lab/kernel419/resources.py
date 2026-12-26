"""What the core costs: memory per process, rules, time per change, CPU while idle, state size.

    sh lab/kernel419/lab.sh cost-k419 | cost-knew      (xtables / nftables)

Times come from a software-emulated CPU: compare the rows with each other, not with a modem.
Memory is PSS, which does not count shared pages twice, and does carry over to an equal ABI."""
import json
import os
from pathlib import Path
import statistics
import sys
import time

XT = os.uname().release.startswith('4.')
if XT:
    import qualify419  # noqa: F401  moves the core onto xtables, without a namespace of its own
import hn_core
import qualify
from hn_core import cmd
from hn_lab import DNS, GW, LAN, Lab
from qualify import Bench, device, group, rule


def pss(pid):
    rows = Path(f'/proc/{pid}/smaps_rollup').read_text().splitlines()
    return int(next(x.split()[1] for x in rows if x.startswith('Pss:')))


def cpu(pid):
    """Seconds of CPU, with those of children that ended: the core starts many short programs."""
    f = Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()
    return sum(map(int, f[11:15])) / os.sysconf('SC_CLK_TCK')


def rules():
    if XT:
        return sum(x.startswith('-A') for t in ('iptables', 'ip6tables') for x in cmd(f'{t}-legacy-save', ns=GW).splitlines())
    return sum(1 for x in cmd('nft', 'list', 'table', 'inet', 'hn_core', ns=GW).splitlines() if x.startswith('\t\t') and ' hook ' not in x)


def config(n, tunnels=()):
    gs = [group(i, downKbit=50000, monthlyBytes=10 ** 12) for i in range(1, 5)] if n else []
    ds = [device(i, 9 + i, group=1 + i % 4, downKbit=20000, upKbit=5000, dailyBytes=10 ** 11) for i in range(1, n + 1)]
    return dict(groups=gs, devices=ds, vpn={'tunnels': [{'id': t, 'enabled': True, 'bond': False} for t in tunnels]},
                rules=[rule(1, 'vpn', tunnels=list(tunnels))] if tunnels else [])


FREE = '10.200.0.200'  # an address of no device, so no limit of its own


def speed(core, lab, b):
    """What the rules let through with many devices, and with speed limits (all LAN traffic then passes an IFB)."""
    cmd('ip', 'address', 'add', FREE + '/24', 'dev', 'hncli', ns=LAN)
    out = {}
    for name, n, limit in (('none', 0, False), ('10 counted', 10, False), ('100 counted', 100, False), ('10 limited', 10, True), ('100 limited', 100, True)):
        c = config(n)
        for d in c['devices'] + c['groups']:
            d.update({} if limit else {'downKbit': 0, 'upKbit': 0})
        b.set(**c)
        out[name] = [round(sorted(lab.iperf(src=FREE, seconds=3, down=down) for _i in range(3))[1] / 1000) for down in (True, False)]
    print('HN_SPEED downUpMbit', json.dumps(out), flush=True)
    return out


def main():
    lab = Lab()
    state = Path('/run/hn-cost')
    failed, rows = [], []
    try:
        lab.start()
        start = time.monotonic()
        core = qualify.Core(state=state)
        core.start()
        ready = time.monotonic() - start
        b = Bench(core, lab)
        assert b.until(lambda: core.alive == [1, 2, 3]), core.rtt
        only_speed = sys.argv[1:] == ['speed']
        if only_speed:
            rows.append(speed(core, lab, b))
        core.profile_import(3, 'raw', lab.xray(3, 'raw'), [DNS])
        time.sleep(1)
        for n, tunnels in (() if only_speed else ((0, ()), (10, ()), (100, ()), (10, (3,)))):
            applies, installs = [], []
            for _i in range(3):
                b.set()
                t = time.monotonic()
                b.set(**config(n, tunnels))
                applies.append(time.monotonic() - t)
                t = time.monotonic()
                core.install(core.config)
                installs.append(time.monotonic() - t)
            if tunnels:
                assert b.until(lambda: core.up == list(tunnels), 30), core.rtt
            # The rhythm of the real service: one round every two seconds.
            used, began = cpu('self'), time.monotonic()
            for _i in range(8):
                core.tick()
                time.sleep(2)
            idle = (cpu('self') - used) / (time.monotonic() - began)
            kids = {'core': 'self', 'probe': core.probe.pid, **{f'dns{t}': p.pid for t, p in core.dns.items()}, **{f'xray{t}': r['process'].pid for t, r in core.tunnels.items() if r['process']}}
            core.save()
            row = {'devices': n, 'tunnels': len(tunnels), 'pssKb': {k: pss(p) for k, p in kids.items()}, 'rules': rules(),
                   'applySeconds': round(statistics.median(applies), 2), 'reinstallSeconds': round(statistics.median(installs), 2),
                   'idleCpuShareEmulated': round(idle, 3), 'stateBytes': (state / 'core.json').stat().st_size}
            row['pssKb']['total'] = sum(row['pssKb'].values())
            rows.append(row)
            print('HN_COST', json.dumps(row), flush=True)
        print('HN_COST', json.dumps({'startSeconds': round(ready, 2), 'conntrackMax': int(Path('/proc/sys/net/netfilter/nf_conntrack_max').read_text())}), flush=True)
        core.close()
    except AssertionError as e:
        failed.append(f'{e}'[:300])
    finally:
        lab.close()
    print('HN_RESULT', json.dumps({'passed': len(rows), 'failed': failed}), flush=True)


if __name__ == '__main__':
    sys.exit(main())
