"""LAB_ONLY: explainable Traffic Path Simulator (inspired by mwan3 Traffic Path Simulator).

Traces a synthetic packet through every HomeNet OS policy stage and returns a structured,
deterministic decision path with Persian explanations. Zero network/hardware calls.
"""
from __future__ import annotations

from hn_guest_policy import evaluate_zone_access


def simulate_packet_path(packet: dict, state: dict) -> dict:
    """Evaluate a packet against current gateway policy state and return step-by-step trace."""
    trace = []

    def step(stage: str, result: str, detail: str) -> None:
        trace.append({'stage': stage, 'result': result, 'detail': detail})

    src_zone = packet.get('src_zone', 'lan')
    dst_zone = packet.get('dst_zone', 'wan')
    dst_port = packet.get('dst_port')
    protocol = packet.get('protocol', 'tcp')

    # Stage 1: Zone isolation (B11)
    zone_policy = state.get('zone_policy', {})
    zres = evaluate_zone_access(zone_policy, src_zone, dst_zone, dst_port=dst_port, protocol=protocol)
    if not zres['allow']:
        step('zone_isolation', 'DROP', zres['reason'])
        return {'action': 'drop', 'egress': None, 'reason': zres['reason'], 'trace': trace}
    step('zone_isolation', 'PASS', zres['reason'])

    # Stage 2: Unknown device quarantine (MAC-independent)
    unknown_action = zone_policy.get('unknown_action', 'quarantine')
    if packet.get('unknown_device') is True:
        if unknown_action in ('block', 'quarantine'):
            step('unknown_quarantine', 'DROP', f'UNKNOWN_DEVICE_{unknown_action.upper()}')
            return {'action': 'drop', 'egress': None, 'reason': f'UNKNOWN_DEVICE_{unknown_action.upper()}', 'trace': trace}
        step('unknown_quarantine', 'PASS', 'UNKNOWN_ALLOWED_BY_POLICY')
    else:
        step('unknown_quarantine', 'PASS', 'KNOWN_DEVICE')

    # Stage 3: Explicit device block
    if packet.get('device_blocked') is True:
        step('device_block', 'DROP', 'DEVICE_EXPLICITLY_BLOCKED')
        return {'action': 'drop', 'egress': None, 'reason': 'DEVICE_EXPLICITLY_BLOCKED', 'trace': trace}
    step('device_block', 'PASS', 'DEVICE_NOT_BLOCKED')

    # Stage 4: Parental / schedule window
    if packet.get('in_allowed_window', True) is not True:
        step('schedule', 'DROP', 'OUTSIDE_ALLOWED_HOURS')
        return {'action': 'drop', 'egress': None, 'reason': 'OUTSIDE_ALLOWED_HOURS', 'trace': trace}
    step('schedule', 'PASS', 'WITHIN_ALLOWED_HOURS')

    # Stage 5: Quota enforcement (B9)
    quota_state = packet.get('quota_state', 'ok')
    if quota_state == 'quota_exceeded':
        step('quota', 'DROP', 'QUOTA_EXCEEDED')
        return {'action': 'drop', 'egress': None, 'reason': 'QUOTA_EXCEEDED', 'trace': trace}
    throttle_note = 'SOFT_THROTTLE_ACTIVE' if quota_state == 'soft_throttle' else 'QUOTA_OK'
    step('quota', 'LIMIT' if quota_state == 'soft_throttle' else 'PASS', throttle_note)

    # Local router-bound traffic ends cleanly after security stages.
    if dst_zone == 'router':
        step('verdict', 'ACCEPT', 'ROUTER_LOCAL_SERVICE')
        return {'action': 'accept_local', 'egress': 'router', 'reason': 'ROUTER_LOCAL_SERVICE', 'trace': trace}

    # Stage 6: Routing rule match (VPN fail-closed, forced WAN, preferred WAN)
    rule = packet.get('matched_rule') or {}
    rule_action = rule.get('action')
    healthy_wans = list(state.get('healthy_wans', []))
    wan_order = list(state.get('wan_order', [1, 2, 3]))
    wan_mode = state.get('wan_mode', 'failover')

    if rule_action == 'vpn':
        tunnels = state.get('healthy_tunnels', [])
        candidates = [t for t in rule.get('tunnels', []) if t in tunnels]
        if not candidates:
            step('vpn_fail_closed', 'DROP', 'VPN_DOWN_NO_DIRECT_FALLBACK')
            return {'action': 'drop', 'egress': None, 'reason': 'VPN_DOWN_NO_DIRECT_FALLBACK', 'trace': trace}
        chosen = f'tunnel:{candidates[0]}'
        step('vpn_fail_closed', 'FORWARD', f'ROUTED_VIA_{chosen.upper()}')
        return {'action': 'forward_vpn', 'egress': chosen, 'reason': 'RULE_VPN', 'throttled': quota_state == 'soft_throttle', 'trace': trace}

    if rule_action == 'forced':
        target_wan = rule.get('wan')
        if target_wan in healthy_wans:
            chosen = f'wan:{target_wan}'
            step('rule_match', 'FORWARD', f'FORCED_WAN_{target_wan}')
            return {'action': 'forward_wan', 'egress': chosen, 'reason': 'RULE_FORCED', 'throttled': quota_state == 'soft_throttle', 'trace': trace}
        step('rule_match', 'DROP', f'FORCED_WAN_{target_wan}_DOWN')
        return {'action': 'drop', 'egress': None, 'reason': 'FORCED_WAN_DOWN', 'trace': trace}

    if rule_action == 'preferred' and rule.get('wan') in healthy_wans:
        target_wan = rule['wan']
        step('rule_match', 'FORWARD', f'PREFERRED_WAN_{target_wan}')
        return {'action': 'forward_wan', 'egress': f'wan:{target_wan}', 'reason': 'RULE_PREFERRED', 'throttled': quota_state == 'soft_throttle', 'trace': trace}
    step('rule_match', 'PASS', 'NO_TERMINAL_RULE_MATCH')

    # Stage 7: Default WAN selection (failover / strict / latency)
    alive_ordered = [w for w in wan_order if w in healthy_wans]
    if wan_mode == 'strict':
        first = wan_order[0] if wan_order else None
        alive_ordered = [first] if first in healthy_wans else []
    elif wan_mode == 'latency':
        rtts = state.get('wan_rtt_ms', {})
        alive_ordered.sort(key=lambda w: rtts.get(w, float('inf')))

    if not alive_ordered:
        step('wan_selection', 'DROP', 'ALL_WANS_DOWN')
        return {'action': 'drop', 'egress': None, 'reason': 'ALL_WANS_DOWN', 'trace': trace}

    selected = alive_ordered[0]
    step('wan_selection', 'FORWARD', f'MODE_{wan_mode.upper()}_WAN_{selected}')
    return {
        'action': 'forward_wan',
        'egress': f'wan:{selected}',
        'reason': f'DEFAULT_{wan_mode.upper()}',
        'throttled': quota_state == 'soft_throttle',
        'trace': trace,
    }
