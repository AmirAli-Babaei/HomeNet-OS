"""Random changes and faults for some minutes; the promises must hold after each and nothing may pile up.

    sh lab/kernel419/lab.sh stress-k419 [minutes] [seed]      (also stress-knew)

A device that may only use a tunnel keeps sending all the while, and an ear on every uplink listens for it.
In the end the first configuration returns and the kernel must hold exactly what it held at the start."""
import json
import os
from pathlib import Path
import random
import sys
import time

if os.uname().release.startswith('4.'):
    import qualify419  # noqa: F401
import qualify
from hn_core import cmd
from hn_lab import ECHO4, GW, LAN, NET, Lab
from qualify import A, B, W1, W2, W3, Bench, capture, heard, device, differ, group, kernel_state, rule

SAFE = '10.200.0.50'  # the device that must never leave the tunnel
CHATTER = ("import socket,time\ns=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind(('{0}',45001))\n"
           "while True:s.sendto(b'x',('{1}',46001));time.sleep(.05)")


def config(r):
    pick = lambda *xs: r.choice(xs)
    row = lambda: r.choice([None, {'downKbit': r.randint(3, 20) * 1000, 'upKbit': pick(0, 3000), 'downMinKbit': pick(0, 1000), 'upMinKbit': 0}])
    ds = [device(1, 10, group=pick(None, 1), downKbit=pick(0, 5000), dailyBytes=pick(0, 10 ** 9), hours=pick([0, 24], [3, 2])), device(2, 11, blocked=pick(True, False)), device(3, 50)]
    return dict(
        wan={'mode': pick('failover', 'weighted', 'latency', 'strict'), 'enabled': pick([True] * 3, [True, True, False]), 'order': r.sample([1, 2, 3], 3), 'shape': [row() for _ in range(3)]},
        groups=[group(1, downKbit=pick(0, 8000))], devices=ds, vpn={'tunnels': [{'id': 1, 'enabled': pick(True, True, False), 'bond': False}, {'id': 2, 'enabled': True, 'bond': False}]},
        rules=[rule(3, 'vpn', tunnels=pick([1], [1, 2], [2, 1])), rule(1, 'preferred', pick(1, 2, 3))], dns={'blocked': pick([], ['ads.lab'])},
        firewall={'blocks': pick([], [{'device': 1, 'protocol': 'tcp', 'port': 25, 'destination': None}]), 'forwards': pick([], [{'wan': 1, 'protocol': 'tcp', 'port': 8080, 'device': 1, 'toPort': 46000}])})


def usage(core):
    kids = [p for p in Path('/proc').glob('[0-9]*/stat') if p.exists() and p.read_text().rsplit(')', 1)[1].split()[1] == str(os.getpid())]
    rss = int(next(x.split()[1] for x in Path('/proc/self/status').read_text().splitlines() if x.startswith('VmRSS')))
    return {'files': len(list(Path('/proc/self/fd').iterdir())), 'children': len(kids), 'rssKb': rss}


def main():
    minutes, seed = float((sys.argv[1:] or ['5'])[0]), int((sys.argv[2:] or ['1'])[0])
    r, lab, done, failed = random.Random(seed), Lab(), {}, []
    try:
        lab.start()
        core = qualify.Core(state=Path('/run/hn-stress'))
        core.start()
        b = Bench(core, lab)
        for i in (1, 2):
            core.profile_import(i, f'wg{i}', lab.wireguard(i), [])
        first = dict(devices=[device(3, 50)], vpn={'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in (1, 2)]}, rules=[rule(3, 'vpn', tunnels=[1, 2])])
        b.set(**first)
        calm = lambda: core.alive == [1, 2, 3] and core.up == [1, 2]
        assert b.until(calm, 40), core.rtt
        chatter = lab.spawn(LAN, 'python3', '-c', CHATTER.format(SAFE, ECHO4))
        ears = [capture(NET, f'hnx{i}', f'src host {w} and dst host {ECHO4} and udp port 46001') for i, w in ((1, W1), (2, W2), (3, W3))]
        b.until(lambda: False, 6)
        start, used = kernel_state(core), usage(core)
        down = set()

        def link(i, up):
            cmd('ip', 'link', 'set', f'hnw{i}', 'up' if up else 'down', ns=GW)
            if up:
                cmd('ip', '-6', 'address', 'replace', f'fd42:6:{i}::1/64', 'dev', f'hnw{i}', 'nodad', ns=GW)
            (down.discard if up else down.add)(i)

        def restore():
            for i in (1, 2, 3):
                lab.outage(i, False)
                lab.netem(i)
                link(i, True)
        def refused():
            bad = {**core.config, 'wan': {}}
            try:
                core.apply(bad, core.revision)
            except ValueError:
                return
            raise AssertionError('an invalid configuration was accepted')
        ops = {
            'change': lambda: b.set(**config(r)), 'refused': refused, 'outage': lambda: lab.outage(r.randint(1, 3), True), 'link': lambda: link(r.randint(1, 3), False), 'heal': restore,
            'loss': lambda: lab.netem(r.randint(1, 3), 'netem', 'delay', '30ms', '20ms', 'loss', '10%'), 'killDns': lambda: core.dns[0].kill(), 'flushConntrack': lambda: cmd('conntrack', '-F', ns=GW, check=False)}

        end = time.monotonic() + minutes * 60
        while time.monotonic() < end:
            name = r.choice(['change'] * 4 + list(ops))
            ops[name]()
            done[name] = done.get(name, 0) + 1
            for _i in range(r.randint(1, 3)):
                core.tick()
                time.sleep(.3)
            if core.alive and core.rtt[f'w{core.alive[0]}'] is not None and not down and name in ('change', 'heal'):
                # A device without any rule or limit works whenever there is a line.
                # "strict" is meant to drop everything while the first uplink of the order is down.
                closed = lambda: core.config['devices'][1:2] and core.config['devices'][1]['blocked'] or core.config['wan']['mode'] == 'strict' and core.config['wan']['order'][0] not in core.alive
                assert b.until(lambda: lab.ask(B) is None if closed() else lab.ask(B), 30), ('nobody gets through', name, core.alive, core.config['wan'])
        restore()
        b.set(**first)
        assert b.until(calm, 60), ('did not settle', core.rtt, core.alive, core.up)
        b.until(lambda: False, 6)
        after, now = kernel_state(core), usage(core)
        assert chatter.poll() is None, 'control: the device went on sending'
        leaked = heard(ears, 46001)
        out = {'minutes': minutes, 'seed': seed, 'operations': done, 'before': used, 'after': now, 'packetsOutsideTunnel': len(leaked)}
        print('HN_STRESS', json.dumps(out), flush=True)
        assert not leaked, leaked[:3]
        assert after == start, differ(start, after)
        assert now['files'] <= used['files'] and now['children'] <= used['children'] and now['rssKb'] < used['rssKb'] + 8000, (used, now)
        assert lab.ask(SAFE) == '10.250.1.2' and lab.ask(A) == W1
        core.close()
    except AssertionError as e:
        failed.append(f'{e}'[:1500])
    finally:
        lab.close()
    print('HN_RESULT', json.dumps({'passed': 0 if failed else 1, 'failed': failed, 'operations': done}), flush=True)


if __name__ == '__main__':
    main()
