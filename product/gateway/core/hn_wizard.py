"""Numbered schema migration registry & atomic first-run wizard model (Backlog B16).

Pure, LAB_ONLY:
- Deterministic migration chain: schema 0 -> 1 -> 2.
- Rejects future/unknown schema versions fail-closed (`UNSUPPORTED_SCHEMA`).
- First-run wizard keeps `wanOpen=False` until admin password hash, timezone, and
  initial WAN mode are ALL validated and committed atomically (never stores plaintext).
"""
import copy
import hashlib

CURRENT_SCHEMA = 2
WEAK_DEFAULTS = frozenset({'admin', 'password', '12345678', '123456789', 'qwertyuiop'})


def migrate_chain(raw):
    """Migrate a config dict forward to CURRENT_SCHEMA or raise ValueError."""
    if not isinstance(raw, dict):
        raise ValueError('INVALID_CONFIG')
    version = raw.get('schema_version', raw.get('schema', 0))
    if type(version) is not int or version < 0:
        raise ValueError('UNSUPPORTED_SCHEMA')
    if version > CURRENT_SCHEMA:
        raise ValueError('UNSUPPORTED_SCHEMA')

    cfg = copy.deepcopy(raw)
    if version == 0:
        cfg = {
            'schema_version': 1,
            'wanMode': cfg.get('wanMode', 'failover'),
            'utcOffsetMinutes': int(cfg.get('utcOffsetMinutes', 210)),
            'devices': list(cfg.get('devices', [])),
        }
        version = 1
    if version == 1:
        if cfg.get('wanMode') not in ('failover', 'weighted', 'strict', 'latency'):
            raise ValueError('INVALID_WAN_MODE')
        offset = cfg.get('utcOffsetMinutes', 210)
        if type(offset) is not int or not (-720 <= offset <= 840):
            raise ValueError('INVALID_TIME')
        cfg = {
            'schema_version': 2,
            'wan': {'mode': cfg['wanMode']},
            'time': {'utcOffsetMinutes': offset},
            'devices': list(cfg.get('devices', [])),
            'ipv6Mode': 'slaac_ula',
        }
    return cfg


def hash_password(plaintext, salt):
    if not isinstance(plaintext, str) or len(plaintext) < 10 or plaintext.lower() in WEAK_DEFAULTS:
        raise ValueError('WEAK_ADMIN_PASSWORD')
    if not isinstance(salt, str) or len(salt) < 8:
        raise ValueError('INVALID_SALT')
    return hashlib.scrypt(plaintext.encode('utf-8'), salt=salt.encode('utf-8'), n=16384, r=8, p=1).hex()


class FirstRunWizard:
    """Atomic first-run setup: WAN stays closed until every required step commits."""

    def __init__(self):
        self.completed = False
        self.wan_open = False
        self.committed = None

    def commit(self, *, admin_password, salt, utc_offset_minutes=210, wan_mode='failover'):
        if self.completed:
            raise ValueError('ALREADY_INITIALIZED')
        # Validate ALL fields before mutating state so partial setup is impossible.
        pw_hash = hash_password(admin_password, salt)
        if type(utc_offset_minutes) is not int or not (-720 <= utc_offset_minutes <= 840):
            raise ValueError('INVALID_TIME')
        if wan_mode not in ('failover', 'weighted', 'strict', 'latency'):
            raise ValueError('INVALID_WAN_MODE')
        self.committed = {
            'schema_version': CURRENT_SCHEMA,
            'adminPasswordHash': pw_hash,
            'time': {'utcOffsetMinutes': utc_offset_minutes},
            'wan': {'mode': wan_mode},
            'ipv6Mode': 'slaac_ula',
        }
        self.completed = True
        self.wan_open = True
        return {
            'completed': True,
            'wanOpen': True,
            'schema_version': CURRENT_SCHEMA,
            'wanMode': wan_mode,
        }
