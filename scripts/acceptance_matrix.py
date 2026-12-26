#!/usr/bin/env python3
"""Is HomeNet OS ready to be called a release candidate? Offline; it reads files and git, and changes nothing.

    python scripts/acceptance_matrix.py                         print the matrix; exit 0 only if every gate passed
    python scripts/acceptance_matrix.py --collect LOG NAME      keep the results of a lab log as evidence NAME

A gate passes on what the packet lab printed, never on somebody's word: each named check must have passed on each named
kernel, with none failed, for the code as it is now. A run of older code counts for nothing, neither its passes nor its
failures; it stays as history. What nobody ran is NOT_RUN, and what needs a device or its owner is BLOCKED. The lab is
SIMULATED: this matrix can never make a device profile installable."""
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'reports/gateway/hn-n4b/evidence'
CORE, TRANSPORT = ('product/gateway/core/*.py', 'product/gateway/core/openwrt'), ('lab/multipath/*.py',)
K419, K612 = '4.19', '6.12'
BOTH = (K419, K612)

# (gate, checks, kernels, passes needed, code that must be unchanged since the run)
GATES = [
    ('no_critical_leak', ['vpn_wireguard', 'vpn_xray', 'dns_trouble_never_leaks', 'failure_at_every_step_rolls_back', 'tunnel_ports_are_closed_to_every_zone', 'home_reaches_its_own_forward_by_the_public_address'], BOTH, 1, CORE),
    ('stable_failover', ['routing_and_failover', 'established_connection_leaves_dead_wan', 'uplink_returns_with_its_old_address', 'vpn_xray_survives_wan_loss'], BOTH, 1, CORE),
    ('ipv4_and_ipv6_health', ['ipv4_and_ipv6_fail_and_return_alone', 'new_ipv6_prefix_or_gateway_leaves_ipv4_alone', 'uplink_without_ipv6_does_not_keep_it_from_others'], BOTH, 1, CORE),
    ('transactional_rollback', ['transaction_rollback', 'failure_at_every_step_rolls_back', 'rollback_during_transfers', 'restart_recovery'], BOTH, 1, CORE),
    ('qos_reproducible', ['uplink_queue_keeps_latency_low'], (K419,), 5, CORE),
    ('accounting_verified', ['accounting_matches_the_wire', 'accounting_through_tunnels_counts_once', 'quota_accounting_schedule'], BOTH, 1, CORE),
    ('long_run', ['longrun'], (K419,), 1, CORE),
    ('userspace_bonding', ['three_links_with_the_core', 'paths_cut_one_two_and_back', 'damaged_paths_hold_up_nobody', 'restart_of_either_end', 'address_and_port_change', 'inside_wireguard', 'ip_packets_through_the_stream'], (K419,), 1, TRANSPORT),
    ('service_on_the_router', ['router_service'], (K419,), 1, CORE),
]
BLOCKED = [
    ('vendor_kernel', 'the kernels of the lab are Debian\'s; nothing ran on the kernel of a D5H or an X28'),
    ('preflight_of_the_devices', 'hn-preflight.sh has no output of either device; AGENTS.md does not allow running it yet'),
    ('openwrt_package_built', 'the recipe was never built with an OpenWrt SDK'),
    ('recovery_prerequisites', None),  # read from the evidence register
]
LINE = re.compile(r'(HN_[A-Z_]+) (.*)')


def git(*args):
    return subprocess.run(['git', '-C', str(ROOT), *args], capture_output=True, text=True)


def collect(log, name, commit):
    """Names, results and times of a lab log. Evidence values stay in the log: they may be long."""
    out = {'commit': commit, 'kernel': None, 'exit': None, 'tests': []}
    for line in Path(log).read_text(encoding='utf-8', errors='replace').splitlines():
        m = LINE.search(line)
        if not m:
            continue
        tag, rest = m[1], m[2].strip()
        if tag == 'HN_KERNEL':
            out['kernel'] = rest
        elif tag == 'HN_EXIT':
            out['exit'] = int(rest)
        elif tag == 'HN_TEST':
            r = json.loads(rest)
            out['tests'].append({k: r.get(k) for k in ('name', 'status', 'seconds')})
        elif tag == 'HN_LONG_END':
            out['long'] = {k: v for k, v in json.loads(rest).items() if k not in ('first', 'last')}
        elif tag == 'HN_RESULT':
            out['result'] = json.loads(rest)
    if 'long' in out and out.get('result'):
        out['tests'].append({'name': 'longrun', 'status': 'FAIL' if out['result']['failed'] else 'PASS', 'seconds': round(60 * out['long']['ranMinutes'])})
    if name.startswith('router') and out.get('result'):
        out['tests'] = [{'name': 'router_service', 'status': 'FAIL' if out['result']['failed'] or not out['result']['passed'] else 'PASS', 'seconds': None}]
    if out['exit'] is None or not out['tests']:
        raise SystemExit(f'{log}: unfinished, not evidence')
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    (EVIDENCE / f'{name}.json').write_text(json.dumps(out, indent=1) + '\n', encoding='utf-8', newline='\n')


def unchanged(commit, paths):
    """The code of the run is the code of now, uncommitted changes included."""
    return git('diff', '--quiet', commit, '--', *paths).returncode == 0


def judge(gate, runs):
    name, checks, kernels, repeats, paths = gate
    failed, missing, stale = [], [], []
    for kernel in kernels:
        for check in checks:
            rows = [(r, t) for r in runs if (r['kernel'] or '').startswith(kernel) for t in r['tests'] if t['name'] == check]
            fresh = [t for r, t in rows if unchanged(r['commit'], paths)]
            label = f'{check}@{kernel}'
            if any(t['status'] != 'PASS' for t in fresh):
                failed.append(label)
            elif not fresh:
                (stale if rows else missing).append(label)
            elif len(fresh) < repeats:
                missing.append(f'{label} ({len(fresh)} of {repeats} passes)')
    status = 'FAIL' if failed else 'NOT_RUN' if missing or stale else 'PASS'
    return {'gate': name, 'status': status, **{k: v for k, v in (('failed', failed), ('missing', missing), ('olderCode', stale)) if v}}


def matrix(runs, register):
    rows = [judge(g, runs) for g in GATES]
    for name, why in BLOCKED:
        if name == 'recovery_prerequisites':
            still = [g['id'] for g in register['recovery_gates'] if g['status'] != 'SATISFIED']
            rows.append({'gate': name, 'status': 'BLOCKED' if still else 'PASS', **({'missing': still} if still else {})})
        else:
            rows.append({'gate': name, 'status': 'BLOCKED', 'missing': [why]})
    return rows


def main(argv):
    if argv[:1] == ['--collect']:
        collect(argv[1], argv[2], argv[3] if argv[3:] else git('rev-parse', 'HEAD').stdout.strip())
        return 0
    runs = [json.loads(f.read_text(encoding='utf-8')) for f in sorted(EVIDENCE.glob('*.json'))]
    register = json.loads((ROOT / 'docs/devices/greenpacket-d5h-ea62/EVIDENCE_REGISTER.json').read_text(encoding='utf-8'))
    rows = matrix(runs, register)
    for r in rows:
        print(f'{r["status"]:8} {r["gate"]}' + ''.join(f'\n           {k}: {", ".join(v)}' for k, v in r.items() if isinstance(v, list)))
    ready = all(r['status'] == 'PASS' for r in rows)
    print('RELEASE_CANDIDATE', 'READY' if ready else 'NOT_READY')
    return 0 if ready else 3


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
