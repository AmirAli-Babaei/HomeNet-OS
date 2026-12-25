"""A/B boot slot state machine & offline kmod/feature compatibility checker (Backlog B24).

Pure, LAB_ONLY:
- Models safe A/B transitions: only allows `mark_good()` after `testing` with explicit
  health checks passed; invalid transitions raise ValueError.
- Parses read-only `hn-preflight.sh` output text offline to check required kernel options
  and warn explicitly when hardware offload modules (`hw_nat`/`mtk_warp`) are loaded.
"""
VALID_SLOT_STATES = frozenset({'unverified', 'testing', 'good', 'failed'})


class ABSlotStateMachine:
    def __init__(self, active='a', state_a='good', state_b='unverified', max_tries=3):
        if active not in ('a', 'b') or state_a not in VALID_SLOT_STATES or state_b not in VALID_SLOT_STATES:
            raise ValueError('INVALID_AB_INIT')
        if type(max_tries) is not int or max_tries < 1:
            raise ValueError('INVALID_MAX_TRIES')
        self.active = active
        self.slots = {'a': state_a, 'b': state_b}
        self.tries = {'a': 0, 'b': 0}
        self.max_tries = max_tries

    def _other(self, slot):
        return 'b' if slot == 'a' else 'a'

    def stage_candidate(self, slot):
        if slot not in ('a', 'b') or slot == self.active:
            raise ValueError('INVALID_CANDIDATE_SLOT')
        self.slots[slot] = 'unverified'
        self.tries[slot] = 0
        return self.snapshot()

    def boot_candidate(self, slot):
        if slot not in ('a', 'b') or self.slots[slot] not in ('unverified', 'testing'):
            raise ValueError('INVALID_TRANSITION')
        self.active = slot
        self.slots[slot] = 'testing'
        self.tries[slot] += 1
        if self.tries[slot] > self.max_tries:
            self.slots[slot] = 'failed'
            fallback = self._other(slot)
            if self.slots[fallback] != 'good':
                raise ValueError('NO_GOOD_FALLBACK_SLOT')
            self.active = fallback
        return self.snapshot()

    def mark_good(self, *, health_checks_passed):
        if self.slots[self.active] != 'testing':
            raise ValueError('NOT_IN_TESTING_STATE')
        if health_checks_passed is not True:
            raise ValueError('HEALTH_CHECKS_REQUIRED')
        self.slots[self.active] = 'good'
        return self.snapshot()

    def mark_failed_and_rollback(self):
        if self.slots[self.active] != 'testing':
            raise ValueError('NOT_IN_TESTING_STATE')
        fallback = self._other(self.active)
        if self.slots[fallback] != 'good':
            raise ValueError('NO_GOOD_FALLBACK_SLOT')
        self.slots[self.active] = 'failed'
        self.active = fallback
        return self.snapshot()

    def snapshot(self):
        return {'active': self.active, 'slots': dict(self.slots), 'tries': dict(self.tries)}


def parse_preflight_output(text):
    """Parse key-value rows from `hn-preflight.sh` output (read-only offline parser)."""
    kv = {}
    if not isinstance(text, str):
        return kv
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith('---') or line.startswith('#'):
            continue
        parts = line.split(None, 1)
        if len(parts) == 2:
            kv[parts[0]] = parts[1].strip()
    return kv


def check_required_options(preflight_kv, required_options):
    """Verify kernel options are explicitly 'y' or 'm'; 'off'/'unknown'/missing fail closed."""
    missing = []
    unknown = []
    offload_warnings = []
    for opt in required_options:
        val = preflight_kv.get(opt, 'unknown')
        if val in ('y', 'm'):
            continue
        if val == 'unknown':
            unknown.append(opt)
        else:
            missing.append(opt)
    for mod in ('hw_nat', 'mtk_warp'):
        if preflight_kv.get(mod) == 'loaded':
            offload_warnings.append(f'{mod}:loaded-conflicts-with-sqm-and-quota')
    return {
        'ok': not missing and not unknown,
        'missing': missing,
        'unknown': unknown,
        'offloadWarnings': offload_warnings,
    }
