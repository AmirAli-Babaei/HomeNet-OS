"""Path selection state machines with hysteresis. Pure."""
import math


class Hysteresis:
    def __init__(self, down=2, up=2, initial=False):
        self.down, self.up, self.ok, self.streak, self.seen = down, up, initial, 0, False

    def update(self, sample):
        if not self.seen:
            # The first observation decides; there is no earlier state to protect.
            self.seen, self.ok = True, sample
            return self.ok
        self.streak = self.streak + 1 if sample != self.ok else 0
        if self.streak >= (self.up if sample else self.down):
            self.ok, self.streak = sample, 0
        return self.ok


class LatencyOrder:
    """Lowest smoothed RTT first, but leave the current best only for a clear,
    repeated advantage: at least 20 percent and 5 ms for three rounds."""
    def __init__(self, rounds=3, ratio=.8, margin=5.0):
        self.rounds, self.ratio, self.margin = rounds, ratio, margin
        self.rtt, self.best, self.streak = {}, None, 0

    def observe(self, wan, rtt):
        if rtt is not None and isinstance(rtt, (int, float)) and not isinstance(rtt, bool) and math.isfinite(rtt) and rtt >= 0:
            old = self.rtt.get(wan)
            self.rtt[wan] = rtt if old is None else old * .7 + rtt * .3

    def order(self, alive):
        ranked = sorted(alive, key=lambda i: (self.rtt.get(i, 1e9), i))
        if not ranked:
            self.best = None
            return []
        if self.best not in ranked:
            self.best, self.streak = ranked[0], 0
        challenger = ranked[0]
        now, new = self.rtt.get(self.best, 1e9), self.rtt.get(challenger, 1e9)
        if challenger != self.best and new < now * self.ratio and now - new > self.margin:
            self.streak += 1
            if self.streak >= self.rounds:
                self.best, self.streak = challenger, 0
        else:
            self.streak = 0
        return [self.best] + [i for i in ranked if i != self.best]
