"""The multipath proof of concept through the real core on a 4.19 kernel without MPTCP: three uplinks, one connection.

    sh lab/kernel419/lab.sh multipath
"""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

import qualify419  # noqa: F401  moves the core onto xtables
import qualify
from hn_core import cmd, stop
from hn_lab import ECHO4, GW, NET, Lab
from qualify_bonding import CLIENT, SERVER

KBIT = (6000, 4000, 2000)
ENV = {**os.environ, 'HN_MULTIPATH_KEY': os.urandom(32).hex()}


def carried():
    rows = {r['ifname']: r['stats64'] for r in json.loads(cmd('ip', '-j', '-s', 'link', ns=GW)) if 'stats64' in r}
    return [rows[f'hnw{i}']['rx']['bytes'] for i in (1, 2, 3)]


def stream(lab, core, devices, seconds, events=()):
    p = lab.spawn(GW, 'python3', 'hn_multipath.py', 'client', 46500, ECHO4, 46600, *devices, env=ENV)
    try:
        time.sleep(1.5)
        run = subprocess.Popen(['ip', 'netns', 'exec', GW, 'python3', '-c', CLIENT, '127.0.0.1', '127.0.0.1', str(seconds)], stdout=subprocess.PIPE, text=True)
        start, todo, marks, first = time.monotonic(), list(events), {}, carried()
        while run.poll() is None and time.monotonic() - start < seconds + 60:
            while todo and time.monotonic() - start >= todo[0][0]:
                at, event = todo.pop(0)
                marks[at] = carried()
                if event:
                    lab.outage(*event)
            core.tick()
            time.sleep(.5)
        out = json.loads(run.communicate(timeout=5)[0])
        out['perLink'] = [round(y - x) for x, y in zip(first, carried())]
        middle = out['kbitPerSecond'][3:seconds - 1]
        out['kbit'] = round(sum(middle) / len(middle))
        return out, marks
    finally:
        stop(p)


def main():
    lab, failed, out = Lab(), [], {'kernel': os.uname().release, 'linksKbit': KBIT}
    try:
        lab.start()
        assert cmd('sysctl', '-n', 'net.mptcp.enabled', check=False).returncode, 'control: this kernel has no MPTCP'
        with tempfile.TemporaryDirectory(dir='/run') as d:
            core = qualify.Core(state=Path(d))
            core.start()
            b = qualify.Bench(core, lab)
            assert b.until(lambda: core.alive == [1, 2, 3]), core.rtt
            for i, k in enumerate(KBIT, 1):
                lab.netem(i, 'netem', 'delay', '10ms', 'limit', max(12, k // 100), 'rate', f'{k}kbit')
            lab.spawn(NET, 'python3', '-u', '-c', SERVER, ECHO4)
            lab.spawn(NET, 'python3', 'hn_multipath.py', 'server', ECHO4, 46600, ECHO4, 46500, env=ENV)
            time.sleep(1)
            best, _ = stream(lab, core, ['hnw1'], 10)
            every, _ = stream(lab, core, ['hnw1', 'hnw2', 'hnw3'], 14)
            out['bestLinkAlone'], out['together'] = best['kbit'], every['kbit']
            out['ofSum'], out['perLink'] = round(every['kbit'] / sum(KBIT), 2), every['perLink']
            print('HN_MULTIPATH', json.dumps(out), flush=True)
            assert best['intact'] and every['intact']
            assert best['kbit'] < 1.1 * KBIT[0] and best['perLink'][1] + best['perLink'][2] < 100000, 'control: one link is one link'
            assert every['kbit'] > 1.3 * best['kbit'], out
            assert all(x > 100000 for x in every['perLink']), out
            cut, marks = stream(lab, core, ['hnw1', 'hnw2', 'hnw3'], 32, [(6, (1, True)), (9, None), (16, (1, False)), (24, None)])
            after = carried()[0] - marks[24][0]
            out['cutAndRestored'] = {k: cut[k] for k in ('intact', 'longestGapSeconds', 'kbitPerSecond')} | {'link1BytesAfterItsReturn': after}
            print('HN_MULTIPATH', json.dumps(out), flush=True)
            assert marks[16][0] - marks[9][0] < 50000, 'control: link 1 was really cut'
            assert cut['intact'] and cut['longestGapSeconds'] < 8 and after > 300000, out
            core.close()
    except AssertionError as e:
        failed.append(str(e)[:600])
    finally:
        lab.close()
    print('HN_RESULT', json.dumps({'passed': 0 if failed else 1, 'failed': failed}), flush=True)


if __name__ == '__main__':
    main()
