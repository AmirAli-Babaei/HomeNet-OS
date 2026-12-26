"""Plan an installation without touching a device. Offline: it reads files, writes nothing and runs nothing.

    hn_plan.py --report preflight.txt --dump interfaces.json --router router.json --package ROOT --evidence EVIDENCE.json

report     what hn-preflight.sh printed           dump      "ubus call network.interface dump"
router     the router.json to be used             package   a directory filled by install-files.sh
evidence   a register with "recovery_gates" (docs/devices/...)

The JSON answer holds the checks, every blocker, the steps in order and the way back. The verdict is
BLOCKED unless each check passed, each recovery gate is SATISFIED and the profile is installable,
which none is today. An unknown value never counts as passed. Exit code: 0 READY, 3 BLOCKED."""
import argparse
import hashlib
import ipaddress
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hn_compat
import hn_config
import hn_openwrt

# Measured in lab/kernel419/resources.py: 28 MiB without a tunnel and about 25 MiB for each Xray tunnel. This is
# room for four tunnels and a margin; on the modem's CPU architecture it is not measured.
MEMORY_KB = 160 * 1024
STORAGE_KB = 4 * 1024  # state, on top of twice the package: opkg unpacks next to the old copy
PROGRAMS = ('dnsmasq', 'python3', 'ubus')
WANTED_ARCH = 'aarch64'
# What the package needs from the system: (program, who brings it, needed for). Those of the vendor's system are not
# package dependencies, since OpenWrt's packages of them bring kernel modules that this kernel cannot load.
DEPENDENCIES = (('python3', 'package', 'the core'), ('ip', 'package ip-full', 'the core'), ('dnsmasq', 'system', 'the core'), ('ubus', 'system', 'the core'),
                ('iptables-legacy', 'system', 'the xtables dataplane'), ('ipset', 'system', 'the xtables dataplane'), ('tc', 'system', 'speed limits and short queues'),
                ('conntrack', 'system', 'cutting connections after a change'), ('ss', 'system', 'telling a busy Xray tunnel from a dead one'),
                ('wg', 'system, with the kernel module', 'WireGuard'), ('xray', 'by hand, checked by SHA-256', 'Xray tunnels'), ('setpriv', 'by hand', 'Xray tunnels'))


def manifest(root):
    """Path, mode-free size and SHA-256 of each file, sorted, so that two plans can be compared."""
    files = [p for p in sorted(root.rglob('*')) if p.is_file()]
    if any(p.is_symlink() for p in root.rglob('*')):
        raise ValueError('SYMLINK_IN_PACKAGE')
    return [{'path': '/' + p.relative_to(root).as_posix(), 'bytes': p.stat().st_size, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p in files]


def numbers(report, name):
    """The values of a line such as "memory_kb total=1 available=2" or "overlay_free_kb 7"."""
    words = next((x.split()[1:] for x in report.splitlines() if x.split()[:1] == [name]), [])
    return {k if v else '': int(v or k) for k, _, v in (w.partition('=') for w in words) if (v or k).isdigit()}


def inventory(dump, settings):
    """The interfaces that would be used. Addresses are left out: a plan may be shared."""
    used = {n: 'lan' for n in settings['lans']} | {n: f'wan{i}' for i, w in enumerate(settings['wans'], 1) for n in ([w] if isinstance(w, str) else w)}
    rows = {r.get('interface'): r for r in dump['interface']}
    kinds = lambda r: sorted({'public' if ipaddress.ip_address(a['address']).is_global else 'private' for v in (4, 6) for a in r.get(f'ipv{v}-address') or []})
    return [{'interface': n, 'role': role, 'present': n in rows, 'up': bool(rows.get(n, {}).get('up')), 'device': rows.get(n, {}).get('l3_device'), 'addresses': kinds(rows.get(n, {}))}
            for n, role in used.items()]


def plan(report, dump, settings, files, evidence):
    checks, blockers = [], []

    def check(name, status, detail):
        checks.append({'check': name, 'status': status, 'detail': detail})
        if status != 'PASS':
            blockers.append(f'{name}: {detail}')
    profile = hn_openwrt.PROFILES.get(settings.get('profile'), {})
    row = next((x.split() for x in report.splitlines() if x.split()[:1] == ['kernel']), [])
    arch, version = (row[2] if len(row) > 2 else None), (row[1] if len(row) > 1 else None)
    check('architecture', 'PASS' if arch == WANTED_ARCH else 'UNKNOWN' if arch is None else 'FAIL', f'{arch or "not in the report"}, wanted {WANTED_ARCH}')
    known = profile.get('kernel')
    check('kernel', 'PASS' if version and version.split('-')[0].rstrip('+') == known else 'UNKNOWN' if version is None else 'FAIL', f'{version or "not in the report"}, the profile was written for {known}')
    compat = hn_compat.assess(report, profile.get('dataplane'))
    check('kernel_features', 'PASS' if compat['coreRuns'] else 'FAIL', '; '.join(compat['blockers']) or f'dataplane {profile.get("dataplane")}')
    have = hn_compat.parse(report)['rows']
    lacking = [p for p in PROGRAMS if have.get(p) != 'yes']
    check('programs', 'FAIL' if lacking else 'PASS', f'missing or unknown: {", ".join(lacking)}' if lacking else 'present')
    # The same two gates as "homenet-setup check" on the router.
    check('ip_uidrange', 'PASS' if have.get('ip_uidrange') == 'yes' else 'FAIL', f'ip with uidrange rules (package ip-full): {have.get("ip_uidrange", "not in the report")}')
    check('flow_offloading', 'PASS' if have.get('flow_offloading') == 'off' else 'FAIL', f'{have.get("flow_offloading", "not in the report")}, wanted off')
    memory, storage = numbers(report, 'memory_kb').get('available'), numbers(report, 'overlay_free_kb').get('')
    needed = STORAGE_KB + 2 * sum(f['bytes'] for f in files) // 1024
    for name, value, least in (('memory', memory, MEMORY_KB), ('storage', storage, needed)):
        check(name, 'UNKNOWN' if value is None else 'PASS' if value >= least else 'FAIL', f'{value if value is not None else "unknown"} KiB free, wanted {least}')
    try:
        layout = hn_openwrt.platform(settings['profile'], dump, settings['wans'], settings['lans'])
        hn_config.validate(hn_config.default(layout), layout)
        down = [i for i, w in enumerate(layout.wans, 1) if not getattr(w, 'present', True)]
        check('interfaces', 'PASS', f'{len(layout.zones)} LAN, {len(layout.wans)} WAN' + (f', down now: {down}' if down else ''))
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        check('interfaces', 'FAIL', f'{type(e).__name__} {str(e)[:80]}')
    check('package', 'PASS' if any(f['path'] == '/usr/lib/homenet/hn_router.py' for f in files) else 'FAIL', f'{len(files)} files')
    gates = evidence.get('recovery_gates') or []
    open_gates = [g['id'] for g in gates if g.get('status') != 'SATISFIED']
    check('recovery', 'PASS' if gates and not open_gates else 'FAIL', f'open gates: {", ".join(open_gates)}' if gates else 'no recovery gates in the register')
    check('permission', 'PASS' if profile.get('installable') is True else 'FAIL', f'profile {settings.get("profile")} installable={profile.get("installable")}')
    created = [f['path'] for f in files]
    needs = [{'program': p, 'from': who, 'for': what, 'present': {'yes': True, 'no': False}.get(have.get(p))} for p, who, what in DEPENDENCIES]
    return {
        'schema': 1, 'status': 'DRY_RUN', 'applied': False, 'verdict': 'BLOCKED' if blockers else 'READY', 'blockers': blockers, 'checks': checks,
        'capabilities': {n: r['status'] for n, r in compat['capabilities'].items()}, 'trueBonding': compat['trueBonding'], 'interfaces': inventory(dump, settings),
        'deployment': {'files': files, 'steps': [
            {'do': 'keep a copy of the settings off the device', 'changes': 'nothing'},
            {'do': 'install the package', 'changes': 'the files above; the service stays inert', 'undo': 'remove the package'},
            {'do': 'homenet-setup check', 'changes': 'nothing; must agree with this plan'},
            {'do': 'homenet-setup enable', 'changes': 'dnsmasq port, DHCP option 6, sysctls and the policy; returns by itself when not ready in 90 s', 'undo': 'homenet-setup disable'}]},
        'dependencies': needs, 'budget': {'memoryKiB': {'free': memory, 'needed': MEMORY_KB}, 'storageKiB': {'free': storage, 'needed': needed}},
        # There is no migration. An older core refuses settings it does not know, so the way back needs the copy.
        'upgrade': {'steps': [
            {'do': 'copy /etc/homenet off the device', 'changes': 'nothing'},
            {'do': 'homenet-setup disable', 'changes': 'back to the firmware\'s own firewall and DNS; the LAN is closed until that is done'},
            {'do': 'install the new package', 'changes': 'its files; /etc/homenet/router.json is kept', 'undo': 'install the old package'},
            {'do': 'homenet-setup check', 'changes': 'nothing'},
            {'do': 'homenet-setup enable', 'changes': 'as at the first installation', 'undo': 'homenet-setup disable, the old package, the copy of /etc/homenet'}],
            'keeps': ['/etc/homenet/router.json', '/etc/homenet/state']},
        'rollback': {'steps': [
            {'do': 'homenet-setup disable', 'restores': 'firewall, DNS, DHCP option and sysctls; LAN stays closed until all of it is back'},
            {'do': 'remove the package', 'restores': 'the files below'},
            {'do': 'delete /etc/homenet/state', 'restores': 'no VPN keys or accounting are left behind'}],
            'removes': created, 'notCovered': 'a device that no longer boots: that needs the recovery gates, not this list'}}


def main(argv):
    a = argparse.ArgumentParser(description='Plan an installation offline. Touches no device.')
    for name in ('report', 'dump', 'router', 'package', 'evidence'):
        a.add_argument(f'--{name}', type=Path, required=True)
    a = a.parse_args(argv)
    read = lambda p: p.read_text(encoding='utf-8', errors='replace')
    got = plan(read(a.report), json.loads(read(a.dump)), json.loads(read(a.router)), manifest(a.package), json.loads(read(a.evidence)))
    print(json.dumps(got, indent=2))
    return 0 if got['verdict'] == 'READY' else 3


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
