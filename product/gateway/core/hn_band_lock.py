"""User-configurable LTE/NR band & cell lock state model (Backlog B14). Pure, LAB_ONLY.

Product requirement (BAND_LOCK_UX):
- Auto is ALWAYS the default; no band combination is ever hardcoded or forced.
- Per-SIM settings; presets (e.g. optional B3+B7) are strictly opt-in user selections.
- Unsupported bands or impossible combinations are rejected before apply.
- Transactional apply -> confirm / rollback, plus one-click reset to Auto.
- Zero modem, AT, SSH, or network calls.
"""
import copy

OPTIONAL_PRESETS = {
    'auto': {'mode': 'auto', 'lte': [], 'nr': [], 'cell': None},
    'lte_b3_b7': {'mode': 'manual', 'lte': ['B3', 'B7'], 'nr': [], 'cell': None},
}


def default_profile(sim=1):
    if sim not in (1, 2):
        raise ValueError('INVALID_SIM')
    return {'sim': sim, 'mode': 'auto', 'lte': [], 'nr': [], 'cell': None}


def validate_band_lock(config, capabilities):
    """Validate a per-SIM band/cell lock against device-reported capabilities.

    capabilities: {'lte': [...], 'nr': [...], 'cellLock': bool} (UNKNOWN -> empty/False).
    """
    if not isinstance(config, dict):
        raise ValueError('INVALID_BAND_LOCK')
    sim = config.get('sim')
    if type(sim) is not int or sim not in (1, 2):
        raise ValueError('INVALID_SIM')
    mode = config.get('mode')
    if mode not in ('auto', 'manual'):
        raise ValueError('INVALID_MODE')
    lte = list(config.get('lte') or [])
    nr = list(config.get('nr') or [])
    cell = config.get('cell')
    if mode == 'auto':
        if lte or nr or cell is not None:
            raise ValueError('AUTO_MUST_BE_EMPTY')
        return {'sim': sim, 'mode': 'auto', 'lte': [], 'nr': [], 'cell': None}

    if not lte and not nr and cell is None:
        raise ValueError('EMPTY_MANUAL_LOCK')
    cap_lte = set(capabilities.get('lte') or ())
    cap_nr = set(capabilities.get('nr') or ())
    if not cap_lte and not cap_nr and cell is None:
        raise ValueError('CAPABILITIES_UNKNOWN')
    for band in lte:
        if not isinstance(band, str) or band not in cap_lte:
            raise ValueError('UNSUPPORTED_LTE_BAND')
    for band in nr:
        if not isinstance(band, str) or band not in cap_nr:
            raise ValueError('UNSUPPORTED_NR_BAND')
    # Reject duplicates while keeping deterministic sorted order.
    lte_clean = sorted(set(lte))
    nr_clean = sorted(set(nr))
    if cell is not None:
        if not capabilities.get('cellLock'):
            raise ValueError('CELL_LOCK_UNSUPPORTED')
        if not isinstance(cell, dict):
            raise ValueError('INVALID_CELL')
        earfcn = cell.get('earfcn')
        pci = cell.get('pci')
        if type(earfcn) is not int or earfcn < 0 or type(pci) is not int or not (0 <= pci <= 1007):
            raise ValueError('INVALID_CELL')
        cell = {'earfcn': earfcn, 'pci': pci}
    return {'sim': sim, 'mode': 'manual', 'lte': lte_clean, 'nr': nr_clean, 'cell': cell}


def apply_preset(sim, preset_name, capabilities):
    if preset_name not in OPTIONAL_PRESETS:
        raise ValueError('UNKNOWN_PRESET')
    candidate = {'sim': sim, **copy.deepcopy(OPTIONAL_PRESETS[preset_name])}
    return validate_band_lock(candidate, capabilities)


class BandLockTransaction:
    """Transactional per-SIM state machine with confirm/rollback and one-click Auto reset."""

    def __init__(self, sim=1):
        self.active = default_profile(sim)
        self.previous = None
        self.pending = False

    def stage(self, config, capabilities):
        if self.pending:
            raise ValueError('CONFIRM_PENDING')
        validated = validate_band_lock(config, capabilities)
        if validated['sim'] != self.active['sim']:
            raise ValueError('SIM_MISMATCH')
        self.previous = copy.deepcopy(self.active)
        self.active = validated
        self.pending = True
        return copy.deepcopy(self.active)

    def confirm(self):
        if not self.pending:
            raise ValueError('NOTHING_TO_CONFIRM')
        self.previous = None
        self.pending = False
        return copy.deepcopy(self.active)

    def rollback(self):
        if not self.pending:
            raise ValueError('NOTHING_TO_CONFIRM')
        self.active = self.previous
        self.previous = None
        self.pending = False
        return copy.deepcopy(self.active)

    def reset_to_auto(self):
        self.previous = None
        self.pending = False
        self.active = default_profile(self.active['sim'])
        return copy.deepcopy(self.active)
