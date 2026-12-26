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
        # The rate that filled the queue last time. For hold_rounds samples growth stops just below it;
        # without this the rate would saw up and down around the capacity of the line.
        self.hold_rounds, self.held, self.knee = hold_rounds, 0, None

    def step(self, *, rtt_ms, load_kbit, lost=False, packets_ms=None):
        """Process one sample and return the new shaping decision. lost: no answer came, so rtt_ms is only a
        guess; it may shrink the rate but says nothing about the normal delay of the line. packets_ms: the time of
        two packets in the slowest busy direction, which the answer waits for as well; by default in this one."""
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
        threshold = self.delay_threshold_ms + (packets_time(self.rate_kbit) if packets_ms is None else packets_ms)
        high_load = load_kbit >= self.rate_kbit * self.high_load_ratio

        # Delay is judged against the least rate, not the present one: when a mobile link drops to a
        # third, the traffic that still gets through is far below the present rate.
        if delta > threshold and load_kbit >= self.min_kbit * self.high_load_ratio:
            next_rate = max(self.min_kbit, int(self.rate_kbit * self.down_factor))
            action = 'shrink' if next_rate < self.rate_kbit else 'at_min'
            self.knee, self.held = self.rate_kbit, self.hold_rounds
            self.rate_kbit = next_rate
            # Move baseline slightly up on sustained congestion so it never locks low forever.
            if not lost:
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.99 + rtt * 0.01
        elif high_load and delta <= threshold * 0.5:
            next_rate = min(self.max_kbit, int(max(self.rate_kbit + 64, self.rate_kbit * self.up_factor)))
            if self.held:
                self.held -= 1
                next_rate = max(self.rate_kbit, min(next_rate, int(self.knee * 0.95)))
            action = 'grow' if next_rate > self.rate_kbit else 'at_max' if next_rate == self.max_kbit else 'hold'
            self.rate_kbit = next_rate
            if rtt < self.baseline_rtt_ms:
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.7 + rtt * 0.3
            else:
                self.baseline_rtt_ms = self.baseline_rtt_ms * 0.95 + rtt * 0.05
        else:
            action = 'hold'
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
