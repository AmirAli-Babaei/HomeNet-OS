"""Hours instead of minutes: downloads that never stop while uplinks, tunnels, settings and names keep changing.

    HN_TIMEOUT=4500 sh lab/kernel419/lab.sh long-k419 [minutes] [seed]      (also long-knew)

The device in the tunnel has one single TCP connection for the whole time: WireGuard has to carry it from uplink to
uplink. The direct one may lose its connection when its uplink dies, and then dials again. Every block is numbered, so
a lost, doubled or changed one ends the run. One HN_LONG line a minute; the last one tells how long it really was."""
import json
import os
from pathlib import Path
import random
import sys
import time

if os.uname().release.startswith('4.'):
    import qualify419  # noqa: F401
import qualify
from hn_core import DataplaneError, cmd, stop
from hn_lab import ECHO4, GW, LAN, NET, Lab
from qualify import A, B, BLOCKS, W1, W2, W3, Bench, capture, captured, device, differ, kernel_state, rule
from stress import usage

# Dials again when it is cut, if it may; tells every second what it has.
KEEP = '''import json,socket,sys,time
src,dst,again=sys.argv[1],sys.argv[2],sys.argv[3]=='1';total=dials=0;gap=0;last=time.monotonic();said=0
while True:
 try:
  s=socket.create_connection((dst,46520),5,(src,0));s.settimeout(1);dials+=1;n=0;b=bytearray()
  while True:
   now=time.monotonic()
   if now-said>1:said=now;print(json.dumps({'bytes':total,'dials':dials,'longestGapSeconds':round(gap,1),'quietSeconds':round(now-last,1)}),flush=True)
   try:d=s.recv(65536)
   except TimeoutError:
    if again and now-last>8:break
    continue
   if not d:break
   now=time.monotonic();gap=max(gap,now-last);last=now;total+=len(d);b+=d
   while len(b)>=1024:
    if bytes(b[:1024])!=n.to_bytes(8,'big')*128:print('BROKEN',flush=True);sys.exit(3)
    n+=1;del b[:1024]
 except OSError as e:
  if not again:print('CUT',e,flush=True);sys.exit(4)
 s.close()
 if not again:print('CUT end',flush=True);sys.exit(4)
 time.sleep(1)
'''


def spent():
    f = Path('/proc/self/stat').read_text().rsplit(')', 1)[1].split()
    return sum(int(x) for x in f[11:15]) / os.sysconf('SC_CLK_TCK')  # its children included


def sockets():
    return sum(len(cmd('ss', '-H', '-a', '-n', *k, ns=GW, check=False).stdout.splitlines()) for k in (('-t',), ('-u',)))


def last(file):
    rows = [x for x in file.read_text().splitlines() if x]
    return json.loads(rows[-1]) if rows and rows[-1].startswith('{') else {'ended': rows[-1:]}


def main():
    minutes, seed = float((sys.argv[1:] or ['30'])[0]), int((sys.argv[2:] or ['1'])[0])
    r, lab, failed, done, began = random.Random(seed), Lab(), [], {}, time.monotonic()
    out = {'askedMinutes': minutes, 'seed': seed, 'kernel': os.uname().release}
    try:
        lab.start()
        core = qualify.Core(state=Path('/run/hn-long'))
        core.start()
        b = Bench(core, lab)
        for i in (1, 2):
            core.profile_import(i, f'wg{i}', lab.wireguard(i), [])
        shape = lambda k: {'shape': [{'downKbit': k, 'upKbit': k, 'downMinKbit': 1000, 'upMinKbit': 1000}, None, None]}
        policy = lambda k=20000, limit=0: dict(devices=[device(1, 10), device(2, 11, downKbit=limit, dailyBytes=10 ** 12)], vpn={'tunnels': [{'id': i, 'enabled': True, 'bond': False} for i in (1, 2)]},
                                               rules=[rule(1, 'vpn', tunnels=[1])], wan=shape(k), dns={'blocked': ['ads.lab']})
        b.set(**policy())
        calm = lambda: core.alive == [1, 2, 3] and core.up == [1, 2]
        assert b.until(calm, 40), core.rtt
        lab.spawn(NET, 'python3', '-c', BLOCKS, ECHO4, 1_000_000)
        time.sleep(1)
        files = {x: Path(f'/run/long-{n}') for n, x in (('tunnel', A), ('direct', B))}
        runs = {x: lab.spawn(LAN, 'python3', '-u', '-c', KEEP, x, ECHO4, int(x == B), stdout=open(f, 'w')) for x, f in files.items()}
        ears = [capture(NET, f'hnx{i}', f'src host {w} and dst host {ECHO4} and tcp port 46520 and tcp[tcpflags] & tcp-syn != 0') for i, w in ((1, W1), (2, W2), (3, W3))]
        b.until(lambda: False, 10)
        before, state, start, cpu0, errors, asked, answered = usage(core), kernel_state(core), time.monotonic(), spent(), 0, 0, 0
        first = {**before, 'sockets': sockets()}
        down, minute, peak = None, 0, dict(first)

        def fail():
            nonlocal down
            down = r.randint(1, 3)
            lab.outage(down, True)

        def heal():
            nonlocal down
            if down:
                lab.outage(down, False)
                lab.netem(down)
            down = None

        def refused():
            try:
                core.apply({**core.config, 'wan': {}}, core.revision)
            except ValueError:
                return
            raise AssertionError('an invalid configuration was accepted')

        def slow():
            nonlocal down
            down = r.randint(1, 3)
            lab.netem(down, 'netem', 'delay', '40ms', '10ms', 'loss', '1%')

        def silent():
            cmd('ip', 'link', 'set', 'hnsw2', 'down', ns=NET)
            b.until(lambda: core.up == [1], 30)
            cmd('ip', 'link', 'set', 'hnsw2', 'up', ns=NET)
        ops = {'uplinkFails': fail, 'uplinkSuffers': slow, 'heals': heal, 'qosChanges': lambda: b.set(**policy(r.choice([8000, 20000, 40000]), r.choice([0, 6000]))), 'refused': refused, 'spareTunnelFails': silent}
        while (now := time.monotonic()) - start < minutes * 60:
            name = 'heals' if down else r.choice([x for x in ops if x != 'heals'])
            ops[name]()
            done[name] = done.get(name, 0) + 1
            until = now + r.uniform(8, 20)
            while time.monotonic() < until:
                try:
                    core.tick()
                except DataplaneError:
                    errors += 1
                time.sleep(.5)
            if core.alive:
                asked, got = asked + 1, lab.lookup(f'n{asked}.gateway.lab')
                answered += got == ECHO4
            for x, p in runs.items():
                assert p.poll() is None, ('a download ended', x, files[x].read_text()[-200:])
            if (time.monotonic() - start) // 60 > minute:
                minute = int((time.monotonic() - start) // 60)
                row = {**usage(core), 'sockets': sockets()}
                peak = {k: max(v, peak[k]) for k, v in row.items()}
                print('HN_LONG', json.dumps({'minute': minute, **row, 'coreCpuPercent': round(100 * (spent() - cpu0) / (time.monotonic() - start), 1), 'tunnel': last(files[A]), 'direct': last(files[B]), 'alive': core.alive, 'up': core.up}), flush=True)
        heal()
        b.set(**policy())
        assert b.until(calm, 60), ('did not settle', core.rtt)
        b.until(lambda: False, 8)
        now = {**usage(core), 'sockets': sockets()}
        out |= {'ranMinutes': round((time.monotonic() - start) / 60, 1), 'operations': done, 'first': first, 'last': now, 'peak': peak, 'tunnelDownload': last(files[A]), 'directDownload': last(files[B]),
                'namesAsked': asked, 'namesAnswered': answered, 'dataplaneErrors': errors, 'coreCpuPercent': round(100 * (spent() - cpu0) / (time.monotonic() - start), 1),
                'countedDirectBytes': core.usage('d2', 'day'), 'restarts': sum(e['event'] in ('DNS_RESTARTED', 'TUNNEL_RESTARTED') for e in core.events)}
        # Open is not enough: a connection that nobody hears any more stays open as well.
        assert out['tunnelDownload']['dials'] == 1 and all(out[x]['quietSeconds'] < 30 and out[x]['longestGapSeconds'] < 90 for x in ('tunnelDownload', 'directDownload')), ('a download fell silent', out)
        assert answered >= .95 * asked, out
        assert out['directDownload']['bytes'] < core.usage('d2', 'day') < 1.2 * out['directDownload']['bytes'] + 10 ** 6, out
        assert kernel_state(core) == state, differ(state, kernel_state(core))
        assert now['files'] <= first['files'] and now['children'] <= first['children'] and now['rssKb'] < first['rssKb'] + 8000, (first, now)
        # The direct download dials from an uplink's address as well; there may be no more dials outside than it made.
        syns = sum(len(captured(e)) for e in ears)
        out['dialsSeenOutside'] = syns
        assert syns <= 3 * out['directDownload']['dials'] + 3, out
        core.close()
    except AssertionError as e:
        failed.append(f'{e}'[:1800])
    finally:
        for p in list(locals().get('runs', {}).values()):
            stop(p)
        lab.close()
    out.setdefault('ranMinutes', round((time.monotonic() - began) / 60, 1))
    print('HN_LONG_END', json.dumps(out), flush=True)
    print('HN_RESULT', json.dumps({'passed': 0 if failed else 1, 'failed': failed}), flush=True)


if __name__ == '__main__':
    main()
