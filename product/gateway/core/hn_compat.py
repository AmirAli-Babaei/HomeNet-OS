"""What a kernel can carry, and what the core does when something is missing. Offline and pure:
the input is text that hn-preflight.sh printed or that lab/kernel419/capabilities.py measured.

    python3 hn_compat.py report.txt [--json]

SUPPORTED           present now
REQUIRES_MODULE     built as a module that is not loaded, or absent and loadable in principle
REQUIRES_BACKPORT   newer than this kernel
FALLBACK_AVAILABLE  absent, and the core has another way that this kernel does support
UNSUPPORTED         absent, no other way: the feature must stay off
UNVERIFIED          the report does not say; never treated as present"""
import json
import re
import sys
from dataclasses import dataclass

STATUSES = ('SUPPORTED', 'REQUIRES_MODULE', 'REQUIRES_BACKPORT', 'FALLBACK_AVAILABLE', 'UNSUPPORTED', 'UNVERIFIED')
KERNEL = re.compile(r'^(\d+)\.(\d+)')


@dataclass(frozen=True)
class Capability:
    options: tuple = ()        # every one of them is needed
    programs: tuple = ()       # every one; a tuple inside means "one of these"
    since: tuple = (0, 0)      # first mainline kernel that has it
    module: str | None = None  # a module that supplies it outside the kernel's own options
    fallback: str | None = None  # another capability that replaces it
    how: str = ''              # what the core does then
    core: bool = False         # without it (and without its fallback) the core cannot run


CAPABILITIES = {
    'policy_routing': Capability(('IP_MULTIPLE_TABLES', 'IPV6_MULTIPLE_TABLES'), ('ip',), core=True),
    'conntrack': Capability(('NF_CONNTRACK', 'NF_CONNTRACK_MARK'), ('conntrack',), core=True),
    'nftables': Capability(('NF_TABLES', 'NF_TABLES_INET', 'NFT_TPROXY', 'NFT_QUOTA'), ('nft',), (5, 2), fallback='iptables',
                           how='hn_xtables.py renders the same policy; hn_backend.Xtables commits it behind HN_GUARD'),
    'iptables': Capability(('IP_NF_MANGLE', 'IP_NF_NAT', 'IP_NF_FILTER'), (('iptables-legacy', 'iptables'),), fallback='nftables',
                           how='hn_render.py, one transaction', core=True),
    'ip6tables': Capability(('IP6_NF_MANGLE', 'IP6_NF_NAT', 'IP6_NF_FILTER'), ('ip6tables',), fallback='nftables', how='hn_render.py, one transaction', core=True),
    'ipset': Capability(('IP_SET_LIST_SET', 'IP_SET_BITMAP_PORT', 'NETFILTER_XT_SET'), ('ipset',), fallback='nftables', how='named quotas of nftables', core=True),
    'xt_connmark': Capability(('NETFILTER_XT_CONNMARK',), fallback='nftables', how='ct mark', core=True),
    'xt_statistic': Capability(('NETFILTER_XT_MATCH_STATISTIC',), fallback='nftables', how='numgen', core=True),
    'xt_addrtype': Capability(('NETFILTER_XT_MATCH_ADDRTYPE',), fallback='nftables', how='fib daddr type', core=True),
    'xt_tcpmss': Capability(('NETFILTER_XT_TARGET_TCPMSS',), fallback='nftables', how='tcp option maxseg', core=True),
    'nat_masquerade': Capability(('IP_NF_TARGET_MASQUERADE',), fallback='nftables', how='masquerade', core=True),
    'nat_redirect': Capability(('NETFILTER_XT_TARGET_REDIRECT',), fallback='nftables', how='redirect', core=True),
    'tproxy': Capability(('NETFILTER_XT_TARGET_TPROXY',), module='xt_TPROXY', how='without it no VLESS tunnel; WireGuard still works'),
    'tun': Capability(('TUN',)),
    'wireguard': Capability(('WIREGUARD',), ('wg',), (5, 6), module='wireguard', how='out-of-tree module (wireguard-linux-compat, 3.10 to 5.5); without it only VLESS'),
    'tc': Capability(('NET_SCH_INGRESS', 'NET_ACT_MIRRED', 'NET_CLS_MATCHALL'), ('tc',), core=True),
    'cls_flower': Capability(('NET_CLS_FLOWER',), fallback='cls_u32', how='hn_xtables.tc() writes u32 filters'),
    'cls_u32': Capability(('NET_CLS_U32',), core=True),
    'htb': Capability(('NET_SCH_HTB',), core=True),
    'fq_codel': Capability(('NET_SCH_FQ_CODEL',), core=True),
    'cake': Capability(('NET_SCH_CAKE',), (), (4, 19), module='sch_cake', fallback='htb', how='HTB with fq_codel leaves, the same rate'),
    'ifb': Capability(('IFB',), core=True),
    'namespaces': Capability(('NET_NS',), fallback='policy_routing', how='Platform.ns = None: the core works in the router\'s own network and names its rules by their whole shape'),
    'mptcp': Capability(('MPTCP',), (), (5, 6), fallback='policy_routing', how='each connection stays on one WAN; sums only over many connections and is NOT bonding (BOND_UNSUPPORTED)'),
    'inet_diag': Capability(('INET_DIAG',), ('ss',), fallback='policy_routing', how='a busy tunnel is judged by its probes alone (TUNNEL_FAILURES)'),
    'setpriv': Capability((), ('setpriv',), how='Xray needs it to drop root; without it no VLESS tunnel'),
}


def parse(text):
    """{'kernel': (4, 19), 'rows': {name: value}} from the lines of a report."""
    rows = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) >= 2 and re.fullmatch(r'[A-Za-z0-9_-]+', parts[0]):
            rows.setdefault(parts[0], parts[1])
    m = KERNEL.match(rows.get('kernel', ''))
    return {'kernel': (int(m[1]), int(m[2])) if m else None, 'rows': rows}


def _own(cap, report):
    """Status without looking at a fallback."""
    rows, kernel = report['rows'], report['kernel']
    if cap.module and rows.get(cap.module) == 'loaded':
        options = 'y'
    else:
        values = [rows.get(o, 'unknown') for o in cap.options]
        options = 'off' if 'off' in values else 'unknown' if any(v not in ('y', 'm', 'loaded') for v in values) else 'm' if 'm' in values else 'y'
    found = [[rows.get(p, 'unknown') for p in ((x,) if isinstance(x, str) else x)] for x in cap.programs]
    if options != 'off' and kernel and kernel < cap.since and not cap.module:
        return 'REQUIRES_BACKPORT'  # an option may be on while a part of the feature came later
    if options == 'off':
        if kernel and kernel < cap.since and not cap.module:
            return 'REQUIRES_BACKPORT'
        return 'REQUIRES_MODULE' if cap.module else 'UNSUPPORTED'
    if options == 'unknown':
        return 'UNVERIFIED'
    if any('yes' not in f and 'unknown' not in f for f in found):
        return 'UNSUPPORTED'
    if any('yes' not in f for f in found):
        return 'UNVERIFIED'
    return 'REQUIRES_MODULE' if options == 'm' else 'SUPPORTED'


def assess(text, dataplane=None):
    """The matrix, the dataplane that fits, and what blocks the core. dataplane: the only one that is acceptable;
    then the other one is no way out."""
    report = parse(text)
    own = {name: _own(cap, report) for name, cap in CAPABILITIES.items()}
    present = lambda name: own[name] in ('SUPPORTED', 'REQUIRES_MODULE')
    matrix = {}
    for name, cap in CAPABILITIES.items():
        status = own[name]
        absent = status in ('UNSUPPORTED', 'REQUIRES_BACKPORT') or status == 'REQUIRES_MODULE' and any(report['rows'].get(o) == 'off' for o in cap.options)
        if absent and cap.fallback and present(cap.fallback):
            status = 'FALLBACK_AVAILABLE'
        matrix[name] = {'status': status, 'native': own[name], 'fallback': cap.how if status == 'FALLBACK_AVAILABLE' else None}
    usable = lambda name: matrix[name]['status'] in ('SUPPORTED', 'REQUIRES_MODULE', 'FALLBACK_AVAILABLE')
    if dataplane == 'nftables':
        blockers = [] if present('nftables') else [f'nftables: {own["nftables"]}']
        blockers += [f'{n}: {matrix[n]["status"]}' for n, cap in CAPABILITIES.items() if cap.core and cap.fallback != 'nftables' and not usable(n)]
    else:
        missing = lambda n, cap: not present(n) if dataplane == 'xtables' and cap.fallback == 'nftables' else not usable(n)
        blockers = [f'{n}: {own[n] if dataplane else matrix[n]["status"]}' for n, cap in CAPABILITIES.items() if cap.core and missing(n, cap)]
    active = [m for m in ('hw_nat', 'mtk_warp') if report['rows'].get(m) == 'loaded']
    unknown = [m for m in ('hw_nat', 'mtk_warp') if report['rows'].get(m) not in ('loaded', 'not_loaded', 'absent')]
    blockers += [f'{m}: hardware offload is active, traffic would pass around every policy' for m in active] + [f'{m}: UNVERIFIED' for m in unknown]
    if report['kernel'] is None:
        blockers.insert(0, 'kernel: UNVERIFIED')
    return {'kernel': '.'.join(map(str, report['kernel'])) if report['kernel'] else None,
            'dataplane': 'nftables' if present('nftables') else 'xtables' if all(present(x) for x in ('iptables', 'ip6tables', 'ipset')) else None,
            'trueBonding': matrix['mptcp']['native'] == 'SUPPORTED', 'capabilities': matrix, 'coreRuns': not blockers, 'blockers': blockers}


def main(argv):
    names = [a for a in argv if not a.startswith('--')]
    if len(names) != 1 or set(argv) - set(names) - {'--json'}:
        sys.exit('usage: hn_compat.py report.txt [--json]')
    with open(names[0], encoding='utf-8', errors='replace') as f:
        got = assess(f.read())
    if '--json' in argv:
        print(json.dumps(got, indent=2))
    else:
        print(f'kernel {got["kernel"]}  dataplane {got["dataplane"]}  true bonding {"yes" if got["trueBonding"] else "no"}')
        for name, row in got['capabilities'].items():
            print(f'{name:16} {row["status"]:19} {row["fallback"] or ""}'.rstrip())
        print('\n'.join(f'BLOCKER {b}' for b in got['blockers']) or 'no blocker in this report')
    return 0 if got['coreRuns'] else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
