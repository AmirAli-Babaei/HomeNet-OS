"""Adaptive CAKE bandwidth controller for variable 5G/LTE links (Pure, LAB_ONLY).

Inspired by `lynxthecat/cake-autorate` (GPL-2.0) and `Lochnair/unravel` (MPL-2.0) from
`docs/research/MASTER_COMPOSITION_MATRIX_2026_FA.md`.
- Tracks baseline RTT (slow EWMA upward, fast downward).
- When delta RTT exceeds threshold under high load, shrinks shaping rate immediately.
- When loaded and delay stays clean, ramps rate up cautiously toward `max_kbit`.
- Always clamps strictly to `[min_kbit, max_kbit]` and refuses to operate silently when
  `hw_nat`/`mtk_warp` hardware offload is reported active.
"""
import math

LIMITED = 0.85  # a busy direction that carries less than this share of its rate is held back by the line, not by us
SEVERE = 5  # times the threshold: such a queue is not answered in small steps
DRAIN = 0.6  # the least share of the known capacity that is used while a queue drains


def packets_time(kbit):
    """Milliseconds for two full packets."""
    return 2 * 1514 * 8 / kbit


class CakeAutorate:
    def __init__(self, *, min_kbit, max_kbit, initial_kbit=None, delay_threshold_ms=20.0,
                 down_factor=0.80, up_factor=1.05, high_load_ratio=0.50, offload_active=False, hold_rounds=0):
        if type(min_kbit) is not int or type(max_kbit) is not int or min_kbit < 64 or max_kbit < min_kbit:
            raise ValueError('INVALID_RATE_BOUNDS')
        if initial_kbit is None:
            initial_kbit = min_kbit + (max_kbit - min_kbit) // 2
        if type(initial_kbit) is not int or not (min_kbit <= initial_kbit <= max_kbit):
            raise ValueError('INVALID_INITIAL_RATE')
        self.min_kbit = min_kbit
        self.max_kbit = max_kbit
        self.rate_kbit = initial_kbit
        self.delay_threshold_ms = float(delay_threshold_ms)
        self.down_factor = float(down_factor)
        self.up_factor = float(up_factor)
        self.high_load_ratio = float(high_load_ratio)
        self.offload_active = bool(offload_active)
        self.baseline_rtt_ms = None
        # knee: the rate that filled the queue last time, or what the line carried then. For hold_rounds samples growth
        # stops just below it; without this the rate would saw up and down around the capacity of the line.
        self.hold_rounds, self.held, self.knee = hold_rounds, 0, None
        self.before, self.patience = None, hold_rounds // 4  # the knee of the time before; samples to wait
        self.doubt = 0  # queues seen since the knee was found
        self.start, self.found, self.clean = None, False, 0  # the rate at the first sample of a queue; whether that queue taught us anything; good samples since
        self.queued = 0  # samples in a row that saw a queue
        self.last_rtt, self.unrest = None, 0.0

    def over(self):
        """The queue is gone. A capacity that is found again and again is tested ever more rarely, a new one soon."""
        if self.queued:
            if self.found:
                again = self.before and abs(self.knee / self.before - 1) < 0.15
                self.patience = min(2 * self.hold_rounds, 2 * self.patience) if again else self.hold_rounds // 4
                self.held, self.doubt = self.patience, 0
            self.queued = self.clean = 0

    def step(self, *, rtt_ms, load_kbit, lost=False, packets_ms=None, mine=True):
        """Process one sample and return the new shaping decision. lost: no answer came, so rtt_ms is only a
        guess; it may shrink the rate but says nothing about the normal delay of the line. packets_ms: the time of
        two packets in the slowest busy direction, which the answer waits for as well; by default in this one.
        mine: False if a queue would be that of the other direction."""
        if self.offload_active:
            return {
                'rateKbit': self.rate_kbit,
                'action': 'disabled_offload_conflict',
                'baselineRttMs': self.baseline_rtt_ms,
                'deltaRttMs': None,
            }
        if not isinstance(rtt_ms, (int, float)) or isinstance(rtt_ms, bool) or not math.isfinite(rtt_ms) or rtt_ms < 0:
            return {
                'rateKbit': self.rate_kbit,
                'action': 'ignored_invalid_rtt',
                'baselineRttMs': self.baseline_rtt_ms,
                'deltaRttMs': None,
            }
        if not isinstance(load_kbit, (int, float)) or isinstance(load_kbit, bool) or not math.isfinite(load_kbit) or load_kbit < 0:
            return {
                'rateKbit': self.rate_kbit,
                'action': 'ignored_invalid_load',
                'baselineRttMs': self.baseline_rtt_ms,
                'deltaRttMs': None,
            }

        rtt = float(rtt_ms)
        if self.baseline_rtt_ms is None and not lost:
            self.baseline_rtt_ms = rtt
        delta = rtt - (self.baseline_rtt_ms or 0.0)
        # On a slow line the packets ahead of the question take long by themselves; two of them are no queue.
        # Neither is the usual unrest of a radio link, as far as it was seen while nothing was queued.
        threshold = self.delay_threshold_ms + (packets_time(self.rate_kbit) if packets_ms is None else packets_ms) + min(self.delay_threshold_ms, 1.5 * self.unrest)
        high_load = load_kbit >= self.rate_kbit * self.high_load_ratio
        queued = delta > threshold and load_kbit >= self.min_kbit * self.high_load_ratio
        if not lost:
            if self.last_rtt is not None and not queued:
                self.unrest += (abs(rtt - self.last_rtt) - self.unrest) * 0.1
            self.last_rtt = rtt

        # Delay is judged against the least rate, not the present one: when a mobile link drops to a
        # third, the traffic that still gets through is far below the present rate.
        if queued and not mine:
            action = 'other_direction'
        elif queued:
            self.queued += 1
            severe = delta > threshold * SEVERE
            if self.queued == 1:
                self.start, self.before = self.rate_kbit, self.knee
                # While we stay below what is known to fit, a single late answer does not disprove it; a second one does.
                self.doubt += 1
                self.found = not self.held or self.doubt > 1
                if self.found:
                    self.knee = self.rate_kbit
            else:
                # Twice in a row: while something waits there, the line carries what it can, however little we add.
                self.found, self.knee = True, min(self.knee, self.start, load_kbit)
            # Below the capacity the queue drains. Far below it would only waste the line, unless that does not help:
            # 200 full packets, a usual buffer, are gone in eight samples from about 1 Mbit/s on.
            floor = self.knee * DRAIN
            if self.queued > 8 and self.rate_kbit <= floor * 1.01:
                self.knee *= 0.9
                floor = self.knee * DRAIN
            next_rate = max(self.min_kbit, int(max(floor, min(self.rate_kbit * self.down_factor, self.knee * (DRAIN if severe else 0.85)))))
            next_rate = min(next_rate, self.rate_kbit)
            action = 'shrink' if next_rate < self.rate_kbit else 'at_min'
            self.rate_kbit = next_rate
            # Move baseline slightly up on sustained congestion so it never locks low forever.
            if not lost:
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.99 + rtt * 0.01
        elif high_load and delta <= threshold * 0.5:
            self.over()
            next_rate = max(self.rate_kbit + 64, self.rate_kbit * self.up_factor)
            if self.held:
                # The queue is gone: back to just below the rate that filled it, and stay there for a while.
                self.held -= 1
                next_rate = max(self.rate_kbit, self.knee * 0.95)
            else:
                # The further it goes well, the bolder: 5 percent, 7.5, 10 and at most 15 at a time.
                self.clean += 1
                next_rate = max(next_rate, self.rate_kbit * (1 + (self.up_factor - 1) * min(3, 0.5 + self.clean / 2)))
            next_rate = min(self.max_kbit, int(next_rate))
            action = 'grow' if next_rate > self.rate_kbit else 'at_max' if next_rate == self.max_kbit else 'hold'
            self.rate_kbit = next_rate
            if rtt < self.baseline_rtt_ms:
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.7 + rtt * 0.3
            else:
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.95 + rtt * 0.05
        else:
            action = 'hold'
            self.over()
            if self.held and high_load and delta <= threshold:
                # No proof of an empty line, but the queue is gone: most of what is known to fit may go again.
                self.rate_kbit = min(self.max_kbit, max(self.rate_kbit, int(self.knee * 0.9)))
            if rtt < self.baseline_rtt_ms:
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.7 + rtt * 0.3
            elif not lost:
                # Neither growth nor shrinking: without this a line that became slower for good would stay here.
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.99 + rtt * 0.01

        return {
            'rateKbit': self.rate_kbit,
            'action': action,
            'baselineRttMs': None if self.baseline_rtt_ms is None else round(self.baseline_rtt_ms, 2),
            'deltaRttMs': round(delta, 2),
        }
