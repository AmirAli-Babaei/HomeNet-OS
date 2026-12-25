"""Unified Device -> Egress Policy Evaluator (Backlog B1). Pure, LAB_ONLY.

Every device resolves deterministically to EXACTLY ONE egress action and ONE explicit
failure policy (fail-closed by default):
  egress: 'block' | 'direct' | 'wan' | 'vpn'
  onFailure: 'drop' | 'fallback_wan' | 'next_tunnel'
Incomplete, ambiguous, or unknown configs fail closed (`ValueError` or `'block'`).
"""
VALID_EGRESS = ('block', 'direct', 'wan', 'vpn')
VALID_FAILURE = ('drop', 'fallback_wan', 'next_tunnel')


def validate_policy_entry(entry):
    if not isinstance(entry, dict):
        raise ValueError('INVALID_POLICY_ENTRY')
    device_id = entry.get('deviceId')
    if device_id is not None and (type(device_id) is not int or device_id < 1):
        raise ValueError('INVALID_DEVICE_ID')
    egress = entry.get('egress')
    if egress not in VALID_EGRESS:
        raise ValueError('INVALID_EGRESS')
    on_failure = entry.get('onFailure')
    if on_failure not in VALID_FAILURE:
        raise ValueError('INVALID_FAILURE_POLICY')
    wan_id = entry.get('wanId')
    tunnels = list(entry.get('tunnels') or [])
    if egress == 'wan':
        if type(wan_id) is not int or wan_id < 1 or tunnels:
            raise ValueError('INVALID_POLICY_EGRESS_TARGET')
        if on_failure == 'next_tunnel':
            raise ValueError('INVALID_FAILURE_POLICY')
    elif egress == 'vpn':
        if wan_id is not None or not tunnels or any(type(t) is not int or t < 1 for t in tunnels):
            raise ValueError('INVALID_POLICY_EGRESS_TARGET')
        if len(set(tunnels)) != len(tunnels):
            raise ValueError('DUPLICATE_TUNNEL')
    else:
        if wan_id is not None or tunnels:
            raise ValueError('INVALID_POLICY_EGRESS_TARGET')
        if on_failure != 'drop':
            raise ValueError('INVALID_FAILURE_POLICY')
    qos_kbit = entry.get('qosKbit', 0)
    if type(qos_kbit) is not int or qos_kbit < 0 or (0 < qos_kbit < 64):
        raise ValueError('INVALID_QOS')
    return {
        'deviceId': device_id,
        'egress': egress,
        'wanId': wan_id,
        'tunnels': tunnels,
        'onFailure': on_failure,
        'qosKbit': qos_kbit,
    }


def validate_policy_table(entries):
    if not isinstance(entries, list):
        raise ValueError('INVALID_POLICY_TABLE')
    out = []
    seen = set()
    for raw in entries:
        item = validate_policy_entry(raw)
        if item['deviceId'] in seen:
            raise ValueError('DUPLICATE_POLICY_TARGET')
        seen.add(item['deviceId'])
        out.append(item)
    return out


def resolve_device_egress(device_id, table, *, healthy_wans=(), healthy_tunnels=(), blocked=False):
    """Resolve one device to a concrete fail-closed runtime decision."""
    validated = validate_policy_table(table)
    if blocked:
        return {'action': 'block', 'target': None, 'qosKbit': 0, 'reason': 'device-blocked'}
    by_id = {e['deviceId']: e for e in validated}
    entry = by_id.get(device_id, by_id.get(None))
    if entry is None:
        return {'action': 'block', 'target': None, 'qosKbit': 0, 'reason': 'no-policy-fail-closed'}

    wans = [w for w in healthy_wans]
    tuns = set(healthy_tunnels)
    qos = entry['qosKbit']

    if entry['egress'] == 'block':
        return {'action': 'block', 'target': None, 'qosKbit': 0, 'reason': 'explicit-block'}
    if entry['egress'] == 'direct':
        if wans:
            return {'action': 'wan', 'target': wans[0], 'qosKbit': qos, 'reason': 'direct-primary-wan'}
        return {'action': 'block', 'target': None, 'qosKbit': 0, 'reason': 'no-healthy-wan'}
    if entry['egress'] == 'wan':
        if entry['wanId'] in wans:
            return {'action': 'wan', 'target': entry['wanId'], 'qosKbit': qos, 'reason': 'preferred-wan'}
        if entry['onFailure'] == 'fallback_wan' and wans:
            return {'action': 'wan', 'target': wans[0], 'qosKbit': qos, 'reason': 'wan-fallback'}
        return {'action': 'block', 'target': None, 'qosKbit': 0, 'reason': 'wan-down-drop'}
    # egress == 'vpn'
    primary = entry['tunnels'][0]
    if primary in tuns:
        return {'action': 'vpn', 'target': primary, 'qosKbit': qos, 'reason': 'primary-tunnel'}
    if entry['onFailure'] == 'next_tunnel':
        for tid in entry['tunnels'][1:]:
            if tid in tuns:
                return {'action': 'vpn', 'target': tid, 'qosKbit': qos, 'reason': 'backup-tunnel'}
        return {'action': 'block', 'target': None, 'qosKbit': 0, 'reason': 'all-tunnels-down-drop'}
    if entry['onFailure'] == 'fallback_wan' and wans:
        return {'action': 'wan', 'target': wans[0], 'qosKbit': qos, 'reason': 'vpn-fallback-wan'}
    return {'action': 'block', 'target': None, 'qosKbit': 0, 'reason': 'vpn-down-drop'}
