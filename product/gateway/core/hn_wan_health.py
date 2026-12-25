"""Multi-WAN health evaluation with k-of-n window and anti-flap cooldown (Backlog B8).

Pure state machine over recorded observations. Separates physical/L2 link attachment
(`link_up`) from end-to-end internet reachability (`internet_ok`), so a link that is up
without working upstream routing is reported as `link_only_no_internet`, not healthy.
"""
from collections import deque
import math


class WanHealthMonitor:
    def __init__(self, window=5, up_threshold=4, down_threshold=3, cooldown_rounds=3):
        if not (1 <= up_threshold <= window and 1 <= down_threshold <= window and cooldown_rounds >= 0):
            raise ValueError('INVALID_HEALTH_PARAMS')
        self.window = window
        self.up_threshold = up_threshold
        self.down_threshold = down_threshold
        self.cooldown_rounds = cooldown_rounds
        self.samples = deque(maxlen=window)
        self.usable = False
        self.seen = False
        self.cooldown = 0
        self.switches = 0
        self.last_state = 'unknown'

    def observe(self, link_up, internet_ok, rtt_ms=None):
        """Record one round and return an explicit status dictionary."""
        if type(link_up) is not bool or type(internet_ok) is not bool:
            raise ValueError('INVALID_SAMPLE')
        ok_rtt = None
        if rtt_ms is not None and isinstance(rtt_ms, (int, float)) and not isinstance(rtt_ms, bool) and math.isfinite(rtt_ms) and rtt_ms >= 0:
            ok_rtt = float(rtt_ms)

        effective_ok = bool(link_up and internet_ok)
        self.samples.append(effective_ok)
        if self.cooldown > 0:
            self.cooldown -= 1

        good = sum(self.samples)
        bad = len(self.samples) - good

        if not self.seen:
            # First observation establishes baseline immediately (unless link is down).
            self.seen = True
            self.usable = effective_ok
        elif self.cooldown == 0:
            if self.usable and bad >= self.down_threshold:
                self.usable = False
                self.cooldown = self.cooldown_rounds
                self.switches += 1
            elif not self.usable and good >= self.up_threshold:
                self.usable = True
                self.cooldown = self.cooldown_rounds
                self.switches += 1

        if not link_up:
            state = 'down'
        elif not internet_ok:
            state = 'degraded' if self.usable else 'link_only_no_internet'
        else:
            state = 'healthy' if self.usable else 'recovering'
        self.last_state = state
        return {
            'state': state,
            'usable': self.usable,
            'linkUp': link_up,
            'internetOk': internet_ok,
            'rttMs': ok_rtt,
            'goodInWindow': good,
            'windowSize': len(self.samples),
            'switches': self.switches,
        }


def select_active_wan(order, monitors):
    """Return the first usable WAN id from `order`, or None when all paths are unusable."""
    for wan_id in order:
        mon = monitors.get(wan_id)
        if mon is not None and mon.usable:
            return wan_id
    return None
