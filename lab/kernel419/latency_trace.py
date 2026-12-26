"""Where does a slow answer lose its time? One device fills a line of 2 Mbit/s, another one asks.

    sh lab/kernel419/lab.sh latency-k419 [rounds] [seconds] [htb]      (also latency-knew; htb: not CAKE, even where the kernel has it)

Per round (download and upload in turn) one line HN_LATENCY with, for UDP, ICMP and DNS apart: answers, median, 95 %, and
the share of time in which somebody waits more than 300 ms ("stuck", as in uplink_queue_keeps_latency_low). For every
UDP answer above 150 ms the kernel's own time stamps say where it was: in our queue upwards, on the line, in our
queue downwards, or in no queue at all ("host": the asking program was not run). For one that got no answer, "lostIn"
is the part that it entered and never left. "gaps" are the moments in which a
program that only wants to sleep 10 ms got no CPU for more than 50 ms: the emulator or its host stood still.

Control: pause the container for a moment during a round (docker pause/unpause); the same picture must appear."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

if os.uname().release.startswith('4.'):
    import qualify419  # noqa: F401
import qualify
from hn_core import cmd
from hn_lab import DNS, ECHO4, GW, ISP, LAN, NET, Lab
from qualify import A, B, Bench, device

COMMON = '''import json,os,socket,struct,sys,time
src,dst,end,r=sys.argv[1],sys.argv[2],time.time()+float(sys.argv[3]),[]
def go(ask,gap):
 while time.time()<end:
  t=time.time()
  try:ask();ms=(time.time()-t)*1000
  except TimeoutError:ms=3000
  r.append((round(t,3),round(ms,1)));time.sleep(gap)
 print(json.dumps(r))
'''
ASK = {'udp': COMMON + '''s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind((src,0));s.connect((dst,46000));s.settimeout(3)
go(lambda:(s.send(b'x'),s.recv(99)),.05)
''', 'icmp': COMMON + '''s=socket.socket(socket.AF_INET,socket.SOCK_RAW,1);s.bind((src,0));s.settimeout(3);n=[0]
def ask():
 n[0]+=1;p=struct.pack('!BBHHH',8,0,0,os.getpid()&65535,n[0]);c=sum(struct.unpack('!4H',p));c=(c>>16)+(c&65535)
 s.sendto(p[:2]+struct.pack('!H',~c&65535)+p[4:],(dst,0))
 while True:
  d=s.recv(999)[20:]
  if d[0]==0 and d[4:8]==p[4:8]:return
go(ask,.2)
''', 'dns': COMMON + '''s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind((src,0));s.connect((dst,53));s.settimeout(3);n=[0]
def ask():
 n[0]+=1;i=struct.pack('!H',n[0]);name=b'n%d-%d'%(n[0],os.getpid())  # never asked before, so the resolver must ask the world
 s.send(i+b'\\x01\\0\\0\\1\\0\\0\\0\\0\\0\\0'+bytes([len(name)])+name+b'\\7gateway\\3lab\\0\\0\\1\\0\\1')
 while s.recv(999)[:2]!=i:pass
go(ask,.3)
'''}
GAPS = '''import time,sys,json
last=time.time();end=last+float(sys.argv[1]);out=[]
while last<end:
 time.sleep(.01);n=time.time()
 if n-last>.05:out.append((round(last,3),round((n-last)*1000)))
 last=n
print(json.dumps(out))'''
WHERE = ('ourUpload', 'line', 'ourDownload')


def summary(rows):
    ms = sorted(x[1] for x in rows)
    return {'n': len(ms), 'medianMs': round(ms[len(ms) // 2]), 'p95Ms': round(ms[len(ms) * 95 // 100]), 'maxMs': round(ms[-1]), 'lost': sum(x >= 3000 for x in ms),
            'stuck': round(sum(x for x in ms if x > 300) / (sum(ms) + 50 * len(ms)), 3)} if ms else {'n': 0}


def ear(dev):
    """Into a file: a pipe that nobody reads would stop tcpdump."""
    file = Path(f'/run/hn-latency-{dev}.txt')
    with file.open('w') as f:
        return file, subprocess.Popen(['ip', 'netns', 'exec', GW, 'tcpdump', '-nn', '-tt', '-l', '-i', dev, f'udp port 46000 and host {ECHO4}'], stdout=f, stderr=subprocess.DEVNULL)


def stamps(file, process):
    """[(kernel time, whether it is an answer)] of the UDP questions on one device."""
    process.terminate()
    process.wait()
    return [(float(m[1]), m[2] == '46000') for m in re.finditer(r'^(\d+\.\d+) IP \S+\.(\d+) > ', file.read_text(), re.M)]


def places(asked, ms, lan, wan):
    """Milliseconds that one question spent in each part, and what remains: the time before the first and after the last stamp."""
    end = asked + ms / 1000 + .002
    find = lambda rows, answer, after: next((t for t, a in rows if a == answer and after <= t <= end), None)
    points = [find(lan, False, asked - .001)]
    for rows, answer in ((wan, False), (wan, True), (lan, True)):
        points.append(points[-1] and find(rows, answer, points[-1]))
    if None in points:
        # The ears hear a packet when it arrives, before any queue, and when it leaves, behind the queue.
        return {'lostIn': ('beforeTheRouter', *WHERE)[points.index(None)]}
    out = {k: round((b - a) * 1000) for k, a, b in zip(WHERE, points, points[1:])}
    return {**out, 'host': round(ms) - sum(out.values())}


def cpu():
    f = [int(x) for x in Path('/proc/stat').read_text().split('\n')[0].split()[1:8]]
    return sum(f), f[3] + f[4], f[6]


def queue(ns, dev):
    t = cmd('tc', '-s', 'qdisc', 'show', 'dev', dev, ns=ns, check=False).stdout
    return max(([int(x) for x in m] for m in re.findall(r'dropped (\d+),.*?backlog \d+\w?b (\d+)p', t, re.S)), default=[0, 0], key=lambda x: x[1])


def trace(b, down, seconds, skip=12):
    c, l = b.core, b.lab
    only, k = {'enabled': [True, False, False]}, 'downKbit' if down else 'upKbit'
    line = lambda mbit: l.netem(1, 'netem', 'delay', '10ms', 'rate', f'{mbit}mbit', 'limit', 200)
    ns = lambda n, *a: subprocess.Popen(['ip', 'netns', 'exec', n, *map(str, a)], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    line(6)
    b.set(wan=only)
    b.set(devices=[device(1, 10), device(2, 11)], wan={**only, 'shape': [{'downKbit': 5100, 'upKbit': 5100, 'downMinKbit': 1000, 'upMinKbit': 1000}, None, None]})
    line(2)
    run = ns(LAN, 'iperf3', '-c', ECHO4, '-B', A, '-p', 5201, '-P', 4, '-t', skip + seconds + 120, '-l', '8K', *(['-R'] if down else []), '-J')
    began, asks, ears, rows, last = time.time(), None, None, [], None
    # The queue that this direction fills: ours, and that of the line behind it.
    ours, theirs = (GW, 'hnifbw1' if down else 'hnw1'), (ISP[0], 'hnu1' if down else 'hni1')
    while asks is None or asks['udp'].poll() is None:
        if asks is None and time.time() - began > skip:
            ears = [ear(d) for d in ('hnlan', 'hnw1')]
            asks = {name: ns(LAN, 'python3', '-c', code, B, '10.200.0.1' if name == 'dns' else ECHO4, seconds) for name, code in ASK.items()}
            gaps = ns(LAN, 'python3', '-c', GAPS, seconds)
        t = time.time()
        c.tick()
        took = time.time() - t
        time.sleep(.5)
        links = {x['ifname']: x['stats64'] for x in json.loads(cmd('ip', '-j', '-s', 'link', ns=GW)) if 'stats64' in x}
        tcp = cmd('cat', '/proc/net/snmp', ns=NET if down else LAN)
        now, seen = time.time(), (links['hnw1']['rx' if down else 'tx']['bytes'], *cpu(), int(re.search(r'^Tcp: (?=\d)(.*)$', tcp, re.M)[1].split()[11]))
        if last:
            d, rtt = [x - y for x, y in zip(seen, last[1])], c.rtt['w1']
            rows.append({'at': round(t - began, 1), 'probeMs': rtt and round(rtt), 'rateKbit': c.shapers[1].now()[k], 'loadKbit': round(d[0] * 8 / 1000 / (now - last[0])), 'tickSeconds': round(took, 2),
                         'cpu': round(1 - d[2] / max(1, d[1]), 2), 'softirq': round(d[3] / max(1, d[1]), 2), 'retransmits': d[4], 'ourQueue': queue(*ours), 'lineQueue': queue(*theirs)})
        last = now, seen
    read = {name: json.loads(p.communicate()[0] or '[]') for name, p in asks.items()}
    gone = json.loads(gaps.communicate()[0] or '[]')
    lan, wan = (stamps(*e) for e in ears)
    run.kill()
    run.communicate()
    slow = []
    for t, ms in read['udp']:
        if ms > 150:
            # What stood still while this question was on its way, or let work pile up just before.
            slow.append({'at': round(t - began, 1), 'ms': round(ms), 'places': places(t, ms, lan, wan), 'gapsMs': sum(g for at, g in gone if at + g / 1000 >= t - .6 and at <= t + ms / 1000)})
    quiet = [t for t, ms in read['udp'] if ms <= 150]
    calm = sum(sum(g for at, g in gone if at + g / 1000 >= t - .6 and at <= t + .1) >= 200 for t in quiet)
    settled = [r for r in rows if r['at'] > skip]
    use = sorted(r['loadKbit'] for r in settled)
    return {**{name: summary(x) for name, x in read.items()}, 'medianLoadKbit': use[len(use) // 2], 'slow': slow, 'gapsMsTotal': sum(g for _, g in gone), 'longestGapMs': max((g for _, g in gone), default=0),
            'slowAfterGaps': sum(x['gapsMs'] >= 200 for x in slow), 'quick': len(quiet), 'quickAfterGaps': calm, 'largestBacklogPackets': max(max(r['ourQueue'][1], r['lineQueue'][1]) for r in settled), 'rows': rows}


def main():
    rounds, seconds, lab, failed = int((sys.argv[1:] or ['4'])[0]), int((sys.argv[2:] or ['30'])[0]), Lab(), []
    htb = sys.argv[3:] == ['htb']
    done = 0
    try:
        lab.start()
        core = qualify.Core(state=Path('/run/hn-latency'))
        core.start()
        core.cake = core.cake and not htb
        b = Bench(core, lab)
        assert b.until(lambda: core.alive == [1, 2, 3]), core.rtt
        for n in range(rounds):
            down = n % 2 == 0
            print('HN_PHASE', n, 'download' if down else 'upload', flush=True)
            r = trace(b, down, seconds)
            print('HN_LATENCY', json.dumps({'round': n, 'direction': 'download' if down else 'upload', 'cake': core.cake, **r}), flush=True)
            # A trace judges nothing about speed, but one without answers would say nothing at all.
            assert all(r[k]['n'] > seconds / 2 for k in ASK), {k: r[k] for k in ASK}
            done += 1
        core.close()
    except AssertionError as e:
        failed.append(f'{e}'[:1500])
    finally:
        lab.close()
    print('HN_RESULT', json.dumps({'passed': done, 'failed': failed}), flush=True)


if __name__ == '__main__':
    main()
