#!/usr/bin/env python3
"""How well does the adaptive rate use a line whose capacity changes? SIMULATED: a model of a line, no kernel, no modem.

line_sim.py [--controller DIR] [--seeds N] [--first N] [--json]
DIR holds another hn_shape.py/hn_autorate.py, so that two versions meet the same lines ("before" and "after").

The model: greedy flows send as fast as our queue lets them. What the line cannot carry waits in the operator's
buffer (200 packets, then loss), and everything on the line waits with it. The controller sees what the core sees:
one probe per round and the bytes of the interface. TCP's own reaction is left out, so shares of use are upper bounds;
the packet lab (uplink_queue_keeps_latency_low) has the last word."""
import argparse
import json
import math
from pathlib import Path
import random
import statistics
import sys

STEP = .05  # seconds
BUFFER = 200 * 1514 * 8 / 1000  # kbit
FULL = {'downKbit': 20000, 'upKbit': 8000, 'downMinKbit': 1000, 'upMinKbit': 500}


def steps(*rows):
    """[(from second, Mbit/s)] as a function of time."""
    return lambda t: next(m for s, m in reversed(rows) if t >= s)


def wander(t):
    return 8 + 5 * math.sin(t / 17) + 2 * math.sin(t / 5.3)


# name: what differs from a quiet line of 10/3 Mbit/s with a download running
SCENARIOS = {
    'steady2': dict(down=steps((0, 2))),
    'steady5': dict(down=steps((0, 5))),
    'steady20': dict(down=steps((0, 20))),
    'suddenDrop': dict(down=steps((0, 10), (60, 2))),
    'suddenRise': dict(down=steps((0, 2), (60, 10))),
    'variable2to20': dict(down=steps((0, 10), (25, 4), (50, 20), (75, 2), (100, 12), (125, 6), (150, 16))),
    'unstable': dict(down=wander),
    'shortCongestion': dict(down=lambda t: 3 if t > 20 and t % 40 < 3 else 10),
    'longCongestion': dict(down=steps((0, 10), (40, 3), (120, 10))),
    'upload': dict(up=steps((0, 3)), busy=('upKbit',)),
    'bothWays': dict(down=steps((0, 10)), up=steps((0, 1)), busy=('downKbit', 'upKbit')),
    'loss2percent': dict(loss=.02),
    'jitter': dict(jitter=25),
    'probeTimeouts': dict(silent=.08),
    'falseCongestion': dict(spike=.05),
    'slowApplication': dict(offer=1500, spike=.05),
}


def run(Rates, seed, down=steps((0, 10)), up=steps((0, 3)), busy=('downKbit',), jitter=4, loss=0, silent=.002, spike=.004, offer=None, seconds=180, warm=15, base=30):
    r = random.Random(seed)
    s, clock, t = Rates(dict(FULL)), 0.0, 0.0
    queue, sent = dict.fromkeys(('downKbit', 'upKbit'), 0.0), dict.fromkeys(('downKbit', 'upKbit'), 0.0)
    line = {'downKbit': lambda x: down(x) * 1000, 'upKbit': lambda x: up(x) * 1000}
    carried, possible, delays, dropped, offered, rates, occupancy = 0.0, 0.0, [], 0.0, 0.0, [], []
    s.step(base, {'downKbit': 0, 'upKbit': 0}, base)
    before, least = dict(sent), base
    due = .8
    main = busy[0]
    while t < seconds:
        now = s.now()
        for k in queue:
            room = line[k](t) * STEP
            push = (min(now[k], offer or 1e9) if k in busy else 60) * STEP * r.uniform(.94, 1)
            total = queue[k] + push
            out = min(total, room)
            queue[k] = min(BUFFER, total - out)
            sent[k] += out * (1 - loss)
            if t >= warm and k == main:
                carried += out * (1 - loss)
                possible += min(room, (offer or 1e9) * STEP)
                dropped += total - out - queue[k]
                offered += push
        wait = sum(queue[k] / line[k](t) for k in queue) * 1000
        # In front of a packet of somebody else: on average one of the busy flows, on the wire of our own rate.
        own = sum(1514 * 8 / now[k] * r.uniform(0, 2) for k in busy)
        delay = base + wait + own + r.expovariate(1 / jitter)
        if t >= warm:
            delays.append(delay)
            occupancy.append(queue[main] / line[main](t) * 1000)
            rates.append(now[main])
        t += STEP
        if t >= due:
            took = r.uniform(.85, 1.15)
            load = {k: (sent[k] - before[k]) / (t - clock) for k in sent}
            before, clock, due = dict(sent), t, t + took
            seen = delay + (r.uniform(80, 400) if r.random() < spike else 0)
            rtt = None if r.random() < silent + 2 * loss or seen > 900 else seen
            if rtt is not None:
                least = min(rtt, least * 1.0004)
            s.step(rtt, load, least)
    delays.sort()
    settled = rates[::20]
    turns = sum((b - a) * (c - b) < 0 for a, b, c in zip(settled, settled[1:], settled[2:]))
    return {'use': carried / possible, 'p50Ms': delays[len(delays) // 2], 'p95Ms': delays[len(delays) * 95 // 100], 'over300ms': sum(x > 300 for x in delays) / len(delays),
            'loss': dropped / offered, 'turnsPerMinute': turns / (seconds - warm) * 60, 'queueMs': statistics.mean(occupancy)}


def recovery(Rates, seed):
    """Seconds until 80 percent of 10 Mbit/s is used again after 60 s at 2 Mbit/s, and until a fall to 2 Mbit/s no longer queues."""
    out = {}
    for name, a, b in (('riseSeconds', 2, 10), ('fallSeconds', 10, 2)):
        r, s, queue, sent, t, clock, before, least, due, last = random.Random(seed), Rates(dict(FULL)), 0.0, 0.0, 0.0, 0.0, 0.0, 30, .8, None
        while t < 240:
            cap = (a if t < 60 else b) * 1000
            total = queue + s.now()['downKbit'] * STEP * r.uniform(.94, 1)
            got = min(total, cap * STEP)
            queue, sent, t = min(BUFFER, total - got), sent + got, t + STEP
            bad = s.now()['downKbit'] < .8 * cap if name == 'riseSeconds' else queue / cap > .1
            if t > 60.1 and not bad and last is None:
                last = t - 60
            if t >= due:
                rtt = 30 + queue / cap * 1000 + 1514 * 8 / s.now()['downKbit'] * r.uniform(0, 2) + r.expovariate(1 / 4)
                least = min(rtt, least * 1.0004)
                s.step(rtt if rtt < 900 else None, {'downKbit': (sent - before) / (t - clock), 'upKbit': 60}, least)
                before, clock, due = sent, t, t + r.uniform(.85, 1.15)
        out[name] = last or 180.0
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--controller', default=str(Path(__file__).resolve().parents[2] / 'product' / 'gateway' / 'core'))
    p.add_argument('--seeds', type=int, default=10)
    p.add_argument('--first', type=int, default=0, help='first seed; the controller was tuned on 0 to 9')
    p.add_argument('--json', action='store_true')
    a = p.parse_args()
    sys.path.insert(0, a.controller)
    import hn_shape
    out = {}
    for name, kw in SCENARIOS.items():
        rows = [run(hn_shape.Rates, seed, **kw) for seed in range(a.first, a.first + a.seeds)]
        out[name] = {k: round(statistics.mean(x[k] for x in rows), 3) for k in rows[0]}
    rows = [recovery(hn_shape.Rates, seed) for seed in range(a.first, a.first + a.seeds)]
    out['recovery'] = {k: round(statistics.mean(x[k] for x in rows), 1) for k in rows[0]}
    if a.json:
        print(json.dumps(out))
        return
    print(f'SIMULATED, {a.seeds} seeds each from {a.first}\n{"scenario":17}  use%  p50ms  p95ms  >300ms%  loss%  turns/min  queueMs')
    for name, x in out.items():
        if name != 'recovery':
            print(f'{name:17} {x["use"] * 100:5.0f} {x["p50Ms"]:6.0f} {x["p95Ms"]:6.0f} {x["over300ms"] * 100:8.1f} {x["loss"] * 100:6.1f} {x["turnsPerMinute"]:10.1f} {x["queueMs"]:8.0f}')
    print('recovery', out['recovery'])


if __name__ == '__main__':
    main()
