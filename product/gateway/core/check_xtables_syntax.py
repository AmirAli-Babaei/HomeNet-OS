#!/usr/bin/env python3
"""Render representative xtables (iptables-legacy/ip6tables-legacy) rulesets and test them.

Complements check_nft_syntax.py for the Linux 4.19 modem dataplane (hn_xtables.py).
Default mode validates rendering and restore() structure on any OS without iptables.
With `--run-iptables`, creates a disposable network namespace, creates the referenced
ipsets and HN_GUARD chain inside it, runs `iptables-legacy-restore --noflush --test`
and `ip6tables-legacy-restore --noflush --test` (plus a negative control), and cleans up.
"""
from __future__ import annotations

import argparse
import dataclasses
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import check_nft_syntax as nft_check  # noqa: E402
import hn_config as cfg  # noqa: E402
import hn_platform  # noqa: E402
import hn_xtables as xt  # noqa: E402

XT_LAB = dataclasses.replace(hn_platform.LAB, dataplane='xtables', mptcp=False)
NETNS = 'hn_ci_xt'


def build_fixtures() -> list[tuple[str, int, str, list[str]]]:
    """Return (name, family, restore_text, quota_sets) for all representative policies."""
    global_vpn = {'device': None, 'action': 'vpn', 'wan': None, 'tunnels': [1, 2], 'protocol': None, 'port': None}
    exempt_wan = {'device': 1, 'action': 'forced', 'wan': 1, 'tunnels': [], 'protocol': None, 'port': None}
    vless_rule = {'device': 1, 'action': 'vpn', 'wan': None, 'tunnels': [2], 'protocol': 'tcp', 'port': 443}

    c_up = nft_check._base_config()
    c_up['rules'] = [vless_rule, exempt_wan, global_vpn]
    c_up['unknownDevices'] = 'allow'

    c_down = nft_check._base_config()
    c_down['rules'] = [exempt_wan, global_vpn]
    c_down['unknownDevices'] = 'allow'

    c_weighted = nft_check._base_config()
    c_weighted['wan']['mode'] = 'weighted'
    c_weighted['unknownDevices'] = 'block'

    c_nowan = nft_check._base_config()
    c_nowan['unknownDevices'] = 'block'
    c_nowan['rules'] = [global_vpn]

    specs = [
        ('global_vpn_up_mixed', c_up, [1, 2, 3], [1, 2], 100_000, 12),
        ('global_vpn_down_killswitch', c_down, [1, 2], [], 0, 23),
        ('weighted_multi_wan', c_weighted, [1, 2, 3], [], 600_000, 12),
        ('block_unknown_no_wan', c_nowan, [], [], 500_000, 12),
    ]
    out: list[tuple[str, int, str, list[str]]] = []
    for name, raw, alive, up, used, hour in specs:
        valid = cfg.validate(raw, XT_LAB, nft_check.PROFILES)
        qsets = xt.quota_sets(valid)
        counters = xt.counters(valid)
        for fam in (4, 6):
            tables = xt.tables(fam, valid, alive, up, nft_check.PROFILES, lambda _k, _p, u=used: u, hour, {}, XT_LAB)
            text = xt.restore(tables, {'mangle': {'HN_GUARD'}}, counters)
            out.append((f'{name}_v{fam}', fam, text, qsets))
    return out


def _structure_errors(name: str, text: str) -> list[str]:
    errs: list[str] = []
    in_table = False
    for line in text.splitlines():
        if line.startswith('*'):
            if in_table:
                errs.append(f'{name}: nested table header {line!r}')
            in_table = True
        elif line == 'COMMIT':
            if not in_table:
                errs.append(f'{name}: COMMIT outside table')
            in_table = False
    if in_table:
        errs.append(f'{name}: unclosed table (missing COMMIT)')
    return errs


def _run_cmd(args: list[str], stdin_text: str | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, input=stdin_text, capture_output=True, text=True, check=False)


def check_all(run_iptables: bool = False, use_sudo: bool = False, runner=_run_cmd) -> tuple[bool, list[str]]:
    fixtures = build_fixtures()
    messages: list[str] = []
    ok = True
    for name, _fam, text, _qsets in fixtures:
        errs = _structure_errors(name, text)
        if errs:
            ok = False
            messages.extend(f'FAIL {e}' for e in errs)
        else:
            messages.append(f'rendered {name}: {len(text.splitlines())} lines')
    if not run_iptables:
        return ok, messages

    if runner is _run_cmd:
        for tool in ('ip', 'ipset', 'iptables-legacy-restore', 'ip6tables-legacy-restore'):
            if not shutil.which(tool):
                return False, messages + [f'ERROR: {tool} binary not found on PATH']

    sudo = ['sudo', '-n'] if use_sudo else []
    exec_ns = [*sudo, 'ip', 'netns', 'exec', NETNS]
    tools = {4: 'iptables-legacy-restore', 6: 'ip6tables-legacy-restore'}

    created = runner([*sudo, 'ip', 'netns', 'add', NETNS])
    if created.returncode != 0:
        return False, messages + [f'FAIL netns add {NETNS}: {(created.stderr or created.stdout).strip()}']

    try:
        setup_cmds = [
            [*exec_ns, 'ipset', '-exist', 'create', xt.PORTS, 'bitmap:port', 'range', '0-65535'],
            [*exec_ns, 'ipset', '-exist', 'add', xt.PORTS, '0-65535'],
        ]
        all_qsets = sorted({q for _n, _f, _t, qsets in fixtures for q in qsets})
        for q in all_qsets:
            setup_cmds.append([*exec_ns, 'ipset', '-exist', 'create', q, 'list:set', 'counters'])
            setup_cmds.append([*exec_ns, 'ipset', '-exist', 'add', q, xt.PORTS])
        for cmd in setup_cmds:
            res = runner(cmd)
            if res.returncode != 0:
                return False, messages + [f'FAIL setup {" ".join(cmd)}: {(res.stderr or res.stdout).strip()}']

        for fam in (4, 6):
            guard = runner([*exec_ns, tools[fam], '--noflush'], '*mangle\n:HN_GUARD - [0:0]\nCOMMIT\n')
            if guard.returncode != 0:
                return False, messages + [f'FAIL HN_GUARD v{fam}: {(guard.stderr or guard.stdout).strip()}']

        for name, fam, text, _qsets in fixtures:
            res = runner([*exec_ns, tools[fam], '--noflush', '--test'], text)
            if res.returncode != 0:
                ok = False
                messages.append(f'FAIL {name} (exit {res.returncode}): {(res.stderr or res.stdout).strip()}')
            else:
                messages.append(f'PASS {name}: {tools[fam]} --test OK')

        bad = '*filter\n:HN_BAD - [0:0]\n-A HN_BAD --not-a-real-flag -j DROP\nCOMMIT\n'
        neg = runner([*exec_ns, tools[4], '--noflush', '--test'], bad)
        if neg.returncode == 0:
            ok = False
            messages.append('FAIL negative_control: iptables-legacy-restore unexpectedly accepted invalid ruleset')
        else:
            messages.append(f'PASS negative_control: rejected invalid ruleset (exit {neg.returncode})')
    finally:
        runner([*sudo, 'ip', 'netns', 'del', NETNS])

    return ok, messages


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--run-iptables', action='store_true', help='test rendered rulesets inside a disposable netns')
    parser.add_argument('--sudo', action='store_true', help='prefix netns commands with sudo -n')
    args = parser.parse_args(argv)

    ok, messages = check_all(run_iptables=args.run_iptables, use_sudo=args.sudo)
    print('\n'.join(messages))
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
