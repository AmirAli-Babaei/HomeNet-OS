"""Keep the queue of an uplink here, where it is fair and short, instead of in the modem or at the operator.
Pure: it only writes tc lines. CAKE where the kernel has it, otherwise HTB with an fq_codel leaf at the same rate.

config['wan']['shape'] is optional: one entry per uplink, None or
{'downKbit', 'upKbit', 'downMinKbit', 'upMinKbit'}; 0 means no limit. With a minimum the rate follows the line
between the two values (hn_autorate), for mobile links whose capacity changes."""
import re

from hn_autorate import LIMITED, CakeAutorate, packets_time

KEYS = {'downKbit': 'downMinKbit', 'upKbit': 'upMinKbit'}
HANDLE = '4e1'  # by this number hn-guard.sh recognises a queue of ours on a device of somebody else
LEAF = '4e2'


def ifb(i):
    return f'hnifbw{i}'


def wanted(config, i):
    rows = config['wan'].get('shape')
    return rows[i - 1] if rows else None


def leaf(rate):
    # A lone packet waits for the one on the wire and the next, each of up to two frames. Below about 10 Mbit that
    # is longer than CoDel's 5 ms, and pings and DNS answers of a quiet device would be dropped as a standing queue.
    target = max(5000, 4 * 1514 * 8 * 1000 // rate)
    return f'fq_codel target {target}us interval {95000 + target}us'


def queue(dev, rate, cake, download):
    if cake:
        # Fair between the devices of the house first, then between the connections of each.
        return [f'qdisc add dev {dev} root handle {HANDLE}: cake bandwidth {rate}kbit besteffort nat ' + ('dual-dsthost ingress' if download else 'dual-srchost')]
    quantum = min(60000, max(1514, rate * 125 // 10 // 8))
    return [f'qdisc add dev {dev} root handle {HANDLE}: htb default 1',
            f'class add dev {dev} parent {HANDLE}: classid {HANDLE}:1 htb rate {rate}kbit ceil {rate}kbit quantum {quantum}',
            f'qdisc add dev {dev} parent {HANDLE}:1 handle {LEAF}: {leaf(rate)}']


def change(dev, rate, cake):
    """A new rate without emptying the queue."""
    if cake:
        return [f'qdisc change dev {dev} root handle {HANDLE}: cake bandwidth {rate}kbit']
    quantum = min(60000, max(1514, rate * 125 // 10 // 8))
    return [f'class change dev {dev} parent {HANDLE}: classid {HANDLE}:1 htb rate {rate}kbit ceil {rate}kbit quantum {quantum}',
            f'qdisc change dev {dev} parent {HANDLE}:1 handle {LEAF}: {leaf(rate)}']


def lines(i, dev, rates, cake):
    out = queue(dev, rates['upKbit'], cake, False) if rates.get('upKbit') else []
    if rates.get('downKbit'):
        out += [f'qdisc add dev {dev} clsact', f'filter add dev {dev} ingress matchall action mirred egress redirect dev {ifb(i)}', *queue(ifb(i), rates['downKbit'], cake, True)]
    return out


def statistics(text, cake):
    """{waiting packets, dropped packets} of our queue, from "tc -s qdisc show dev X"; None when it is not there."""
    own = re.search(rf'^qdisc \w+ {HANDLE if cake else LEAF}: (.*?)(?=^qdisc |\Z)', text, re.S | re.M)
    got = own and re.search(r'dropped (\d+).*?backlog \w+ (\d+)p', own[1], re.S)
    return {'waitingPackets': int(got[2]), 'droppedPackets': int(got[1])} if got else None


class Rates:
    """The rates of one uplink now. With a minimum they follow its delay; otherwise they are fixed."""
    def __init__(self, row):
        self.row = row
        self.auto = {k: CakeAutorate(min_kbit=row[low], max_kbit=row[k], hold_rounds=15) for k, low in KEYS.items() if row[k] and row[low]}
        self.blamed, self.since, self.delay = set(self.auto), 0, 0.0  # whose queue it is taken for, since when, and the delay then

    def now(self):
        return {k: self.auto[k].rate_kbit if k in self.auto else self.row[k] for k in KEYS}

    def step(self, rtt_ms, load, least=None):
        """load: {'downKbit': measured, 'upKbit': measured}; least: the delay of the line when it was empty, if known.
        Returns the keys whose rate changed.
        A question that got no answer on a busy line means a queue so long that it was dropped."""
        old = self.now()
        # The question goes up and the answer comes down, so the slower of the busy directions counts for both.
        packets = max((packets_time(v) for k, v in old.items() if v and load[k] >= v / 2), default=0)
        # A queue is first looked for in the direction in which the line carries less than we let through. That may also
        # be a program that wants no more, so when it does not get shorter, the other direction gives way as well.
        now = 1000.0 if rtt_ms is None else rtt_ms
        if not any(a.queued for a in self.auto.values()):
            self.blamed = {k for k, a in self.auto.items() if a.min_kbit * a.high_load_ratio <= load[k] < a.rate_kbit * LIMITED} or set(self.auto)
            self.since, self.delay = 0, now
        elif self.since >= 5:
            if now > self.delay * .8:
                self.blamed = set(self.auto)
            self.since, self.delay = 0, now
        self.since += 1
        for k, a in self.auto.items():
            if a.baseline_rtt_ms is None:
                a.baseline_rtt_ms = least  # the line may be full already when the queue is made
            busy = load[k] >= a.min_kbit * a.high_load_ratio
            if rtt_ms is not None or busy:
                a.step(rtt_ms=1000.0 if rtt_ms is None else rtt_ms, load_kbit=load[k], lost=rtt_ms is None, packets_ms=max(packets, packets_time(a.rate_kbit)), mine=k in self.blamed)
        return [k for k, v in self.now().items() if v != old[k]]
