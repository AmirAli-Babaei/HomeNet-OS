"""IPv6 3-mode policy, NTP/NTS fail-closed clock gate, and local observability schema.

Implements Backlog B22 (strict 3 allowed IPv6 modes + fail-closed clock validation
so TLS/REALITY never falls back to allowInsecure) and B23 (local-only, zero-PII/zero-secret
structured event schema aligned with flash-wear durability). Pure, LAB_ONLY.
"""
import math

ALLOWED_IPV6_MODES = frozenset({'disabled', 'slaac_ula', 'dual_stack_pd'})
ALLOWED_EVENT_TYPES = frozenset({
    'wan_state_change', 'vpn_state_change', 'config_applied', 'config_reverted',
    'quota_threshold', 'clock_untrusted', 'health_probe', 'service_start', 'service_stop',
})
ALLOWED_EVENT_FIELDS = frozenset({'ts', 'event', 'wanId', 'tunnelId', 'state', 'rttMs', 'revision', 'pctUsed'})
FORBIDDEN_EVENT_KEYS = frozenset({
    'password', 'passwd', 'uuid', 'token', 'raw', 'text', 'imei', 'imsi',
    'serial', 'mac', 'ssid', 'ip', 'ipv4', 'ipv6', 'url', 'cookie', 'authorization',
})


def validate_ipv6_mode(mode):
    if mode not in ALLOWED_IPV6_MODES:
        raise ValueError('INVALID_IPV6_MODE')
    return mode


def assess_clock_trust(epoch_s, *, min_valid_epoch_s, nts_verified=False, drift_s=0.0, max_drift_s=30.0):
    """Fail-closed clock gate for TLS/REALITY. Never recommends allowInsecure."""
    if not isinstance(epoch_s, (int, float)) or isinstance(epoch_s, bool) or not math.isfinite(epoch_s):
        return {'trusted': False, 'tlsAllowed': False, 'reason': 'invalid-clock'}
    if epoch_s < min_valid_epoch_s:
        return {'trusted': False, 'tlsAllowed': False, 'reason': 'clock-before-floor'}
    if not isinstance(drift_s, (int, float)) or isinstance(drift_s, bool) or not math.isfinite(drift_s) or abs(drift_s) > max_drift_s:
        return {'trusted': False, 'tlsAllowed': False, 'reason': 'excessive-drift'}
    return {
        'trusted': True,
        'tlsAllowed': True,
        'source': 'nts' if nts_verified else 'ntp',
        'reason': 'ok',
    }


def sanitize_local_event(record):
    """Validate and emit a strictly allowlisted local-only structured event (no cloud/PII)."""
    if not isinstance(record, dict):
        raise ValueError('INVALID_EVENT')
    for k in record:
        if k.lower() in FORBIDDEN_EVENT_KEYS:
            raise ValueError('FORBIDDEN_EVENT_FIELD')
    if record.get('event') not in ALLOWED_EVENT_TYPES:
        raise ValueError('UNKNOWN_EVENT_TYPE')
    ts = record.get('ts')
    if type(ts) is not int or ts < 0:
        raise ValueError('INVALID_EVENT_TS')
    out = {}
    for k, v in record.items():
        if k not in ALLOWED_EVENT_FIELDS:
            raise ValueError('UNKNOWN_EVENT_FIELD')
        if k == 'rttMs' and v is not None:
            if not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v) or v < 0:
                raise ValueError('INVALID_EVENT_METRIC')
        out[k] = v
    return out
