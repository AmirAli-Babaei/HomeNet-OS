"""Bonding of two and three links (issue #2): the core, one Xray tunnel over MPTCP, real packets.

Rates are chosen from what the emulator can encrypt, so that the links are the limit and not
the host's CPU. QEMU results say nothing about a modem; its vendor kernel has no MPTCP (REPORTED)."""
import json
import os
from pathlib import Path
import signal
import subprocess
import time

import qualify
from hn_core import cmd
from hn_lab import DNS, ECHO4, LAN, NET, XRAY_EXIT
from qualify import A, Pauses, device, rate, rule

qualify.check.tests.clear()
check = qualify.check
SHAPE = (4, 6, 8)

# One TCP connection carries numbered blocks; the receiver proves that none is lost, doubled or changed.
SERVER = '''import socket,sys,threading,time
s=socket.create_server((sys.argv[1],46500),backlog=8)
def serve(c):
 with c:
  end,n=time.monotonic()+int(c.recv(9)),0
  while time.monotonic()<end:c.sendall(b''.join(i.to_bytes(8,'big')*128 for i in range(n,n+16)));n+=16
while True:threading.Thread(target=serve,args=(s.accept()[0],),daemon=True).start()
'''
CLIENT = '''import socket,sys,time,json
s=socket.create_connection((sys.argv[2],46500),5,(sys.argv[1],0));s.settimeout(40);s.sendall(sys.argv[3].encode())
start=last=time.monotonic();n=got=0;gap=0;at=0;per={};rest=bytearray();ok=True
while d:=s.recv(65536):
 now=time.monotonic();t=now-last
 if t>gap:gap,at=t,last-start
 last=now;got+=len(d);per[int(now-start)]=per.get(int(now-start),0)+len(d);rest+=d
 whole=len(rest)//1024
 for i in range(whole):ok&=rest[i*1024:i*1024+1024]==(n+i).to_bytes(8,'big')*128
 n+=whole;del rest[:whole*1024]
print(json.dumps({'intact':ok and not rest,'megabytes':round(got/1e6,2),'longestGapSeconds':round(gap,2),'gapAtSecond':round(at,1),'kbitPerSecond':[round(per.get(i,0)/125) for i in range(int(last-start)+1)]}))
'''


class Links:
    """The three links with rate, delay, jitter and loss, and what each one carried."""
    def __init__(self, b):
        self.b, l, c = b, b.lab, b.core
        if 3 not in c.profiles:
            c.profile_import(3, 'raw', l.xray(3, 'raw'), [DNS])
            time.sleep(1)
            l.spawn(NET, 'python3', '-u', '-c', SERVER, ECHO4)
        for i in (1, 2, 3):
            l.outage(i, False)
            l.netem(i)
        self.use((1, 2, 3))
        limit = min(max(l.iperf(down=d) for _i in range(2)) for d in (True, False))
        self.scale = min(1, .6 * limit / 1000 / sum(SHAPE))
        assert self.scale > .06, f'HOST_TOO_SLOW: {limit}'

    def use(self, wans):
        self.b.set(devices=[device(1, 10)], wan={'enabled': [i in wans for i in (1, 2, 3)]}, vpn={'tunnels': [{'id': 3, 'enabled': True, 'bond': True}]}, rules=[rule(1, 'vpn', tunnels=[3])])
        c = self.b.core
        assert self.b.until(lambda: c.up == [3] and sorted(c.alive) == list(wans) and c.endpoints == set(wans), 40), (c.up, c.alive, c.rtt)

    def shape(self, rates=SHAPE, extra=((), (), ()), load=1):
        """rates in units that are scaled together; returns kbit/s per link. load: part of the usual rate."""
        out = []
        for i, (r, more) in enumerate(zip(rates, extra), 1):
            k = round(1000 * self.scale * load * r)
            # A queue of about 100 ms, not netem's thousand packets.
            self.b.lab.netem(i, 'netem', 'limit', max(12, k // 100), 'rate', f'{k}kbit', *more)
            out.append(k)
        return out

    def carried(self):
        rows = {r['ifname']: r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', ns=self.b.core.ns))}
        return [rows[f'hnw{i}']['rx']['bytes'] for i in (1, 2, 3)]

    def speeds(self, low, seconds=5, high=None):
        """Both directions of one connection, and the share of the download on each link."""
        l, before = self.b.lab, self.carried()
        def measure(down):
            start = time.monotonic()
            value = l.iperf(seconds=seconds, down=down)
            print('HN_BOND_PROBE', json.dumps({'direction': 'down' if down else 'up', 'kbit': value,
                  'floorKbit': low, 'ceilingKbit': high, 'seconds': seconds,
                  'elapsedSeconds': round(time.monotonic() - start, 3), 'scale': self.scale,
                  'wans': sorted(self.b.core.alive)}), flush=True)
            return value
        down = rate(lambda: measure(True), lambda x: x <= low, lambda x: high and x > high)
        used = [y - x for x, y in zip(before, self.carried())]
        up = rate(lambda: measure(False), lambda x: x <= low, lambda x: high and x > high)
        return {'downKbit': round(down), 'upKbit': round(up), 'share': [round(x / sum(used), 2) for x in used]}

    def stream(self, seconds, events):
        """One download while links are cut and restored. events: {second: (link, cut?)}, or None to only read the counters."""
        b, marks, seen, probes = self.b, {}, [e for e in self.b.core.events], []
        with Pauses() as p:
            run = subprocess.Popen(['ip', 'netns', 'exec', LAN, 'python3', '-c', CLIENT, A, ECHO4, str(seconds)], stdout=subprocess.PIPE, text=True)
            start, todo = time.monotonic(), sorted(events.items())
            while run.poll() is None and time.monotonic() - start < seconds + 60:
                now = time.monotonic() - start
                while todo and now >= todo[0][0]:
                    at, event = todo.pop(0)
                    marks[at] = self.carried()
                    if event:
                        b.lab.outage(*event)
                b.core.tick()
                probes.append(b.core.rtt.get('t3'))
                time.sleep(.3)
        out = json.loads(run.communicate(timeout=5)[0])
        marks['end'] = self.carried()
        # The core probes the tunnel every round. If it calls a working tunnel dead, the client stops as well.
        lost = sum(e['event'] == 'PATHS' and not e.get('tunnels') for e in b.core.events if e not in seen)
        ms = sorted(x for x in probes if x is not None)
        return {**out, 'tunnelJudgedDead': lost, 'probes': {'sent': len(probes), 'unanswered': probes.count(None), 'medianMs': ms[len(ms) // 2] if ms else None, 'maxMs': ms[-1] if ms else None}, 'withoutCpuShare': round(p.share, 2)}, marks


def links(b):
    b.links = getattr(b, 'links', None) or Links(b)
    return b.links


@check('single_path_direct_vs_tunnel')
def _(b):
    """Measure both directions on the same shaped path with and without Xray."""
    n, out = links(b), {}
    shaped = n.shape()
    for i in (1, 3):
        n.use((i,))
        b.set(devices=[device(1, 10)], wan={'enabled': [j == i for j in (1, 2, 3)]},
              rules=[rule(1, 'forced', i)])
        assert b.until(lambda: b.core.alive == [i], 40), b.core.alive
        assert b.lab.ask(kind='tcp') == f'10.10{i}.1.1', 'direct path identity not proven'
        direct = {'downKbit': b.lab.iperf(seconds=8), 'upKbit': b.lab.iperf(seconds=8, down=False)}
        n.use((i,))
        assert b.lab.ask(kind='tcp') == XRAY_EXIT, 'tunnel path identity not proven'
        tunnel = {'downKbit': b.lab.iperf(seconds=8), 'upKbit': b.lab.iperf(seconds=8, down=False)}
        assert all(v > 0 for v in (*direct.values(), *tunnel.values())), 'payload transfer required'
        out[str(i)] = {'shapedKbit': shaped[i - 1], 'directIdentityVerified': True,
                       'tunnelIdentityVerified': True, 'direct': direct, 'tunnel': tunnel}
    return out


@check('every_combination_of_links_adds_up')
def _(b):
    n, out = links(b), {}
    kbit = n.shape()
    out['linksKbit'] = kbit
    for wans in ((1, 2), (1, 3), (2, 3), (1, 2, 3)):
        n.use(wans)
        have = [kbit[i - 1] for i in wans]
        got = n.speeds(max(have) * 1.1, high=sum(have) * 1.05)
        got['ofSum'] = [round(got[k] / sum(have), 2) for k in ('downKbit', 'upKbit')]
        out['+'.join(map(str, wans))] = got
        assert all(got['share'][i - 1] > .1 for i in wans) and all(got['share'][i - 1] < .02 for i in (1, 2, 3) if i not in wans), out
    return out


@check('unequal_links_are_not_worse_than_the_best_one')
def _(b):
    n, out = links(b), {}
    n.use((1, 2, 3))
    for name, rates, delays in (('rate1to8', (1, 2, 8), (0, 0, 0)), ('delay10to80ms', (6, 6, 6), (5, 20, 40)), ('both', (8, 4, 2), (5, 20, 40))):
        # The delay applies in each direction, so the round trip is twice as long.
        kbit = n.shape(rates, [('delay', f'{d}ms') if d else () for d in delays])
        out[name] = {'linksKbit': kbit, **n.speeds(max(kbit) * .8, seconds=8, high=sum(kbit) * 1.05)}
    return out


@check('jitter_and_loss')
def _(b):
    n, out = links(b), {}
    n.use((1, 2, 3))
    cases = {'jitter': [('delay', '20ms', '10ms')] * 3, 'loss1percentOnOneLink': [('delay', '10ms'), ('delay', '10ms'), ('delay', '10ms', 'loss', '1%')],
             'loss1percentOnAll': [('delay', '10ms', 'loss', '1%')] * 3}
    for name, extra in cases.items():
        kbit = n.shape(extra=extra)
        out[name] = {'linksKbit': kbit, **n.speeds(max(kbit), seconds=8, high=sum(kbit) * 1.05)}
        s, _marks = n.stream(8, {})
        out[name]['stream'] = {k: s[k] for k in ('intact', 'megabytes', 'longestGapSeconds', 'tunnelJudgedDead', 'probes', 'withoutCpuShare')}
        assert s['intact'] and s['megabytes'] > 3 and s['tunnelJudgedDead'] == 0, out
    return out


@check('session_survives_cut_and_restore')
def _(b):
    n = links(b)
    n.use((1, 2, 3))
    out = {'linksKbit': n.shape(extra=[('delay', '10ms')] * 3, load=.5)}
    # Link 3 is cut at 6 s and back at 14 s, inside one connection.
    s, marks = n.stream(30, {6: (3, True), 8: None, 14: (3, False), 22: None})
    out['link3'] = s
    out['link3MegabytesAfterItsReturn'] = round((marks['end'][2] - marks[22][2]) / 1e6, 2)
    assert s['intact'] and len(s['kbitPerSecond']) >= 29 and s['longestGapSeconds'] < 6, out
    assert marks[14][2] - marks[8][2] < 50000, 'control: link 3 was really cut'
    assert out['link3MegabytesAfterItsReturn'] > .1 and s['tunnelJudgedDead'] == 0, out
    return out


@check('session_survives_until_one_link_is_left')
def _(b):
    n = links(b)
    n.use((1, 2, 3))
    out = {'linksKbit': n.shape(extra=[('delay', '10ms')] * 3, load=.5), 'uplinkBefore': b.core.uplink}
    # The first cut hits the link on which the connection was opened.
    s, marks = n.stream(30, {5: (1, True), 7: None, 13: (2, True), 15: None, 21: (1, False), 21.1: (2, False)})
    out['stream'] = s
    assert marks[21][0] - marks[7][0] < 50000 and marks[21][1] - marks[15][1] < 50000, 'control: links 1 and 2 were really cut'
    assert s['tunnelJudgedDead'] == 0, out
    assert out['uplinkBefore'] == 1 and s['intact'] and len(s['kbitPerSecond']) >= 29 and s['longestGapSeconds'] < 8, out
    alone = s['kbitPerSecond'][17:21]
    assert sum(alone) / 4 > .4 * out['linksKbit'][2], out
    assert b.until(lambda: sorted(b.core.alive) == [1, 2, 3])
    return out


@check('dead_tunnel_is_noticed_during_a_download')
def _(b):
    # What arrived earlier must not hide a tunnel that died. Its server either freezes with open
    # connections, or still answers but has lost its own internet.
    n, c, l, out = links(b), b.core, b.lab, {}
    n.use((1, 2, 3))
    n.shape(load=.5)
    c.profile_import(4, 'xhttp', l.xray(4, 'xhttp'), [DNS])
    time.sleep(1)

    def server(tid):
        return next(int(p.name) for p in Path('/proc').iterdir() if p.name.isdigit() and b'xray' in (p / 'comm').read_bytes()
                    and f'/run/hn-lab/xray{tid}.json'.encode() in (p / 'cmdline').read_bytes())

    def internet(on):
        cmd('nft', 'delete', 'table', 'inet', 'hn_exit', ns=NET, check=False)
        if not on:
            cmd('nft', '-f', '-', ns=NET, input=f'table inet hn_exit {{ chain i {{ type filter hook input priority 0; ip saddr {XRAY_EXIT} drop; }}\n}}\n')
    freeze = lambda tid, on: os.kill(server(tid), signal.SIGCONT if on else signal.SIGSTOP)
    for name, tid, switch in (('rawFrozen', 3, freeze), ('rawWithoutInternet', 3, lambda _t, on: internet(on)), ('xhttpWithoutInternet', 4, lambda _t, on: internet(on))):
        b.set(devices=[device(1, 10)], vpn={'tunnels': [{'id': tid, 'enabled': True, 'bond': True}]}, rules=[rule(1, 'vpn', tunnels=[tid])])
        assert b.until(lambda: c.up == [tid], 40), (name, c.rtt)
        run = subprocess.Popen(['ip', 'netns', 'exec', LAN, 'python3', '-c', CLIENT, A, ECHO4, '60'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            before = sum(n.carried())
            b.until(lambda: False, 5)
            assert c.up == [tid] and run.poll() is None and sum(n.carried()) - before > 300000, ('positive control: a download is running', name)
            switch(tid, False)
            start = time.monotonic()
            assert b.until(lambda: c.up == [], 40), ('a dead tunnel stayed in use', name)
            out[name] = {'noticedAfterSeconds': round(time.monotonic() - start, 1)}
        finally:
            switch(tid, True)
            run.kill()
            run.wait()
        assert b.until(lambda: c.up == [tid], 40), ('the tunnel did not come back', name)
    return out


if __name__ == '__main__':
    qualify.main()
