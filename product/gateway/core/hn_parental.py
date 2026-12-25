"""Parental control scheduling and new-device quarantine model (Backlog B10). Pure.

Translates child-group pause toggles, midnight-wrapping sleep windows, weekly calendars,
and unknown-device quarantine into explicit fail-closed ('allow' | 'block', reason) decisions.
"""
from datetime import datetime, timedelta, timezone

DAYS = ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')


def _in_window(start_min, end_min, now_min):
    """Return True if now_min (0..1439) falls inside [start_min, end_min) (may wrap midnight)."""
    if start_min == end_min:
        return False
    if start_min < end_min:
        return start_min <= now_min < end_min
    return now_min >= start_min or now_min < end_min


def validate_window(window):
    if not isinstance(window, dict):
        raise ValueError('INVALID_WINDOW')
    start = window.get('startMin')
    end = window.get('endMin')
    if type(start) is not int or type(end) is not int or not (0 <= start < 1440) or not (0 <= end <= 1440) or start == end:
        raise ValueError('INVALID_WINDOW')
    return {'startMin': start, 'endMin': end}


def validate_policy(policy):
    if not isinstance(policy, dict):
        raise ValueError('INVALID_PARENTAL_POLICY')
    paused = policy.get('paused', False)
    quarantine = policy.get('quarantineUnknown', True)
    if type(paused) is not bool or type(quarantine) is not bool:
        raise ValueError('INVALID_PARENTAL_POLICY')
    sleep = validate_window(policy['sleep']) if policy.get('sleep') is not None else None
    weekly = {}
    raw_weekly = policy.get('weeklyAllowed') or {}
    if not isinstance(raw_weekly, dict):
        raise ValueError('INVALID_PARENTAL_POLICY')
    for day, win in raw_weekly.items():
        if day not in DAYS:
            raise ValueError('INVALID_DAY')
        weekly[day] = None if win is None else validate_window(win)
    return {
        'paused': paused,
        'quarantineUnknown': quarantine,
        'sleep': sleep,
        'weeklyAllowed': weekly,
    }


def evaluate_access(policy, *, now_epoch_s, utc_offset_minutes=210, known_device=True, group_paused=False):
    """Return ('allow' | 'block', reason) using explicit local time (default Tehran +03:30)."""
    p = validate_policy(policy)
    if type(utc_offset_minutes) is not int or not (-720 <= utc_offset_minutes <= 840):
        raise ValueError('INVALID_TIME')
    if not known_device and p['quarantineUnknown']:
        return ('block', 'quarantined')
    if p['paused'] or group_paused:
        return ('block', 'paused')
    tz = timezone(timedelta(minutes=utc_offset_minutes))
    dt = datetime.fromtimestamp(now_epoch_s, tz=tz)
    day_name = DAYS[dt.weekday()]
    now_min = dt.hour * 60 + dt.minute

    if p['sleep'] is not None and _in_window(p['sleep']['startMin'], p['sleep']['endMin'], now_min):
        return ('block', 'sleep-window')
    if day_name in p['weeklyAllowed']:
        win = p['weeklyAllowed'][day_name]
        if win is None or not _in_window(win['startMin'], win['endMin'], now_min):
            return ('block', 'outside-allowed-window')
    return ('allow', 'allowed')
