#!/usr/bin/env python3
"""Render representative gateway rulesets and validate them with `nft -c -f`.

Addresses Issue #22: catches nftables syntax and rule-semantic regressions on every PR
without modifying live firewall state. Works in `--render-only` mode on any OS (no nft
required). On Linux CI runners, `--run-nft` executes `nft -c -f` for every fixture and
verifies a negative control fails.
"""
from __future__ import annotations

import argparse
import copy
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import hn_config as cfg  # noqa: E402
import hn_platform  # noqa: E402
import hn_render as render  # noqa: E402

PROFILES = {
    1: {'type': 'wireguard'},
    2: {'type': 'vless'},
}


def _base_config() -> dict:
    c = copy.deepcopy(cfg.DEFAULT)
    c['groups'] = [
        {
            'id': 1, 'name': 'family',
            'downKbit': 2000, 'upKbit': 1000,
            'dailyBytes': 1_000_000, 'monthlyBytes': 10_000_000,
        },
    ]
    c['devices'] = [
        {
            'id': 1, 'name': 'phone',
            'ipv4': '10.200.0.10', 'ipv6': 'fd42:6:200::10',
            'group': 1, 'downKbit': 1000, 'upKbit': 512,
            'dailyBytes': 500_000, 'monthlyBytes': 0,
            'hours': [8, 22], 'blocked': False,
        },
        {
            'id': 2, 'name': 'blocked-dev',
            'ipv4': '10.200.0.11', 'ipv6': 'fd42:6:200::11',
            'group': None, 'downKbit': 0, 'upKbit': 0,
            'dailyBytes': 0, 'monthlyBytes': 0,
            'hours': [0, 24], 'blocked': True,
        },
    ]
    c['vpn']['tunnels'] = [
        {'id': 1, 'enabled': True, 'bond': False},
        {'id': 2, 'enabled': True, 'bond': False},
    ]
    c['firewall'] = {
        'blocks': [
            {'device': 1, 'protocol': 'tcp', 'port': 23, 'destination': '198.51.100.1'},
            {'device': None, 'protocol': None, 'port': None, 'destination': '2001:db8::/32'},
        ],
        'forwards': [
            {'wan': 1, 'protocol': 'tcp', 'port': 8443, 'device': 1, 'toPort': 443},
        ],
    }
    return c


def build_fixtures() -> list[tuple[str, str]]:
    """Return (name, rendered_nft_text) pairs covering all hn_render branches."""
    global_vpn = {'device': None, 'action': 'vpn', 'wan': None, 'tunnels': [1, 2], 'protocol': None, 'port': None}
    exempt_wan = {'device': 1, 'action': 'forced', 'wan': 1, 'tunnels': [], 'protocol': None, 'port': None}
    vless_rule = {'device': 1, 'action': 'vpn', 'wan': None, 'tunnels': [2], 'protocol': 'tcp', 'port': 443}

    c_up = _base_config()
    c_up['rules'] = [vless_rule, exempt_wan, global_vpn]
    c_up['unknownDevices'] = 'allow'

    c_down = _base_config()
    c_down['rules'] = [exempt_wan, global_vpn]
    c_down['unknownDevices'] = 'allow'

    c_weighted = _base_config()
    c_weighted['wan']['mode'] = 'weighted'
    c_weighted['unknownDevices'] = 'block'

    c_nowan = _base_config()
    c_nowan['unknownDevices'] = 'block'
    c_nowan['rules'] = [global_vpn]

    specs = [
        ('global_vpn_up_mixed', c_up, [1, 2, 3], [1, 2], 100_000, 12),
        ('global_vpn_down_killswitch', c_down, [1, 2], [], 0, 23),
        ('weighted_multi_wan', c_weighted, [1, 2, 3], [], 600_000, 12),
        ('block_unknown_no_wan', c_nowan, [], [], 500_000, 12),
    ]
    out: list[tuple[str, str]] = []
    for name, raw, alive, up, used, hour in specs:
        valid = cfg.validate(raw, hn_platform.LAB, PROFILES)
        text = render.nft(valid, alive, up, PROFILES, lambda _k, _p, u=used: u, hour, hn_platform.LAB)
        out.append((name, text))
    return out


def run_nft_check(cmd_prefix: list[str], rules_text: str) -> subprocess.CompletedProcess[str]:
    with tempfile.NamedTemporaryFile('w', suffix='.nft', delete=False, encoding='utf-8') as fh:
        fh.write(rules_text)
        path = Path(fh.name)
    try:
        return subprocess.run(
            [*cmd_prefix, '-c', '-f', str(path)],
            capture_output=True,
            text=True,
            check=False,
        )
    finally:
        path.unlink(missing_ok=True)


def check_all(run_nft: bool = False, use_sudo: bool = False, runner=run_nft_check) -> tuple[bool, list[str]]:
    fixtures = build_fixtures()
    messages = [f'rendered {name}: {len(text.splitlines())} lines' for name, text in fixtures]
    if not run_nft:
        return True, messages

    nft_bin = shutil.which('nft')
    if not nft_bin and runner is run_nft_check:
        return False, messages + ['ERROR: nft binary not found on PATH']
    prefix = (['sudo', '-n'] if use_sudo else []) + [nft_bin or 'nft']

    ok = True
    for name, text in fixtures:
        proc = runner(prefix, text)
        if proc.returncode != 0:
            ok = False
            detail = (proc.stderr or proc.stdout).strip()
            messages.append(f'FAIL {name} (exit {proc.returncode}): {detail}')
        else:
            messages.append(f'PASS {name}: nft -c -f OK')

    # Negative control: an invalid ruleset must be rejected by nft -c -f.
    bad = 'table inet hn_neg_ctrl {\n  chain bad { this is not valid nft syntax }\n}\n'
    neg = runner(prefix, bad)
    if neg.returncode == 0:
        ok = False
        messages.append('FAIL negative_control: nft -c -f unexpectedly accepted invalid ruleset')
    else:
        messages.append(f'PASS negative_control: rejected invalid ruleset (exit {neg.returncode})')
    return ok, messages


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--run-nft', action='store_true', help='run nft -c -f on each fixture plus a negative control')
    parser.add_argument('--sudo', action='store_true', help='prefix nft with sudo -n')
    args = parser.parse_args(argv)

    ok, messages = check_all(run_nft=args.run_nft, use_sudo=args.sudo)
    print('\n'.join(messages))
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
