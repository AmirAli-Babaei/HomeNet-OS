"""Try every kernel capability for real in the throwaway guest, then judge the result with hn_compat.

    sh lab/kernel419/lab.sh caps-k419 | caps-knew

A kernel option is reported as "y" only if the command that needs it worked. This describes the
lab's kernels. A vendor kernel of the same version may lack any of it (UNVERIFIED until its own report)."""
import json
import os
import shutil
import socket
import subprocess

import hn_compat

NS = 'hn_caps'


def run(*args, text=None):
    p = subprocess.run(['ip', 'netns', 'exec', NS, *map(str, args)], input=text, text=True, capture_output=True, timeout=20)
    return p.returncode == 0, p.stderr.strip().splitlines()[-1:] or ['']


def nft(body, family='inet'):
    return run('nft', '-f', '-', text=f'table {family} t {{\n{body}\n}}\ndelete table {family} t\n')


def xt(tool, table, rule):
    return run(f'{tool}-restore', '--noflush', '--test', text=f'*{table}\n:HNT - [0:0]\n-A HNT {rule}\nCOMMIT\n')


def tc(*lines):
    ok, err = run('tc', '-batch', '-', text='\n'.join(lines) + '\n')
    run('tc', 'qdisc', 'del', 'dev', 'd0', 'root')
    run('tc', 'qdisc', 'del', 'dev', 'd0', 'clsact')
    return ok, err


def link(kind):
    made = run('ip', 'link', 'add', 'x0', 'type', kind)
    run('ip', 'link', 'del', 'x0')
    return made


def proto(number):
    try:
        socket.socket(socket.AF_INET, socket.SOCK_STREAM, number).close()
        return True, ['']
    except OSError as e:
        return False, [str(e)]


def module(name):
    subprocess.run(['modprobe', '-q', name])
    return os.path.isdir(f'/sys/module/{name}'), ['']


def tun():
    subprocess.run(['modprobe', '-q', 'tun'])
    return run('ip', 'tuntap', 'add', 't0', 'mode', 'tun')


def ipset():
    ok, err = run('ipset', 'create', 'p0', 'bitmap:port', 'range', '0-65535')
    if ok:
        ok, err = run('ipset', 'create', 'l0', 'list:set', 'counters')
    if ok:
        ok, err = xt('iptables-legacy', 'mangle', '-p tcp -m set ! --match-set l0 src --bytes-lt 1000 -j DROP')
    return ok, err


chain = lambda kind, hook, rule: f'chain c {{ type {kind} hook {hook} priority 0;\n{rule}\n}}'
four, six = 'iptables-legacy', 'ip6tables-legacy'
TRIALS = {
    ('IP_MULTIPLE_TABLES',): lambda: run('ip', '-4', 'rule', 'add', 'pref', 70, 'fwmark', 1, 'lookup', 101),
    ('IPV6_MULTIPLE_TABLES',): lambda: run('ip', '-6', 'rule', 'add', 'pref', 70, 'fwmark', 1, 'lookup', 101),
    ('NF_CONNTRACK', 'NF_CONNTRACK_MARK'): lambda: xt(four, 'mangle', '-m connmark --mark 1 -m conntrack --ctstate NEW -j RETURN'),
    ('NF_TABLES',): lambda: nft('chain c { }', 'ip'),
    ('NF_TABLES_INET',): lambda: nft(chain('nat', 'prerouting', 'tcp dport 53 redirect to :5301')),
    ('NFT_TPROXY',): lambda: nft(chain('filter', 'prerouting', 'meta nfproto ipv4 tcp dport 1 tproxy ip to 127.0.0.1:12341 accept')),
    ('NFT_QUOTA',): lambda: nft('quota q { over 1 mbytes }\n' + chain('filter', 'prerouting', 'quota name "q" drop')),
    ('IP_NF_MANGLE',): lambda: xt(four, 'mangle', '-j DROP'),
    ('IP_NF_NAT',): lambda: xt(four, 'nat', '-j RETURN'),
    ('IP_NF_FILTER',): lambda: xt(four, 'filter', '-j DROP'),
    ('IP6_NF_MANGLE',): lambda: xt(six, 'mangle', '-j DROP'),
    ('IP6_NF_NAT',): lambda: xt(six, 'nat', '-j RETURN'),
    ('IP6_NF_FILTER',): lambda: xt(six, 'filter', '-j DROP'),
    ('IP_NF_TARGET_MASQUERADE',): lambda: xt(four, 'nat', '-o d0 -j MASQUERADE'),
    ('NETFILTER_XT_TARGET_REDIRECT',): lambda: xt(four, 'nat', '-p udp --dport 53 -j REDIRECT --to-ports 5301'),
    ('IP_SET_LIST_SET', 'IP_SET_BITMAP_PORT', 'NETFILTER_XT_SET'): ipset,
    ('NETFILTER_XT_CONNMARK',): lambda: xt(four, 'mangle', '-j CONNMARK --restore-mark'),
    ('NETFILTER_XT_MATCH_STATISTIC',): lambda: xt(four, 'mangle', '-m statistic --mode random --probability 0.5 -j RETURN'),
    ('NETFILTER_XT_MATCH_ADDRTYPE',): lambda: xt(six, 'mangle', '-m addrtype --dst-type LOCAL -j RETURN'),
    ('NETFILTER_XT_TARGET_TCPMSS',): lambda: xt(four, 'mangle', '-p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu'),
    ('NETFILTER_XT_TARGET_TPROXY',): lambda: xt(four, 'mangle', '-p tcp -j TPROXY --on-ip 127.0.0.1 --on-port 12341'),
    ('TUN',): tun,
    ('WIREGUARD',): lambda: link('wireguard'),
    ('IFB',): lambda: link('ifb'),
    ('NET_SCH_INGRESS', 'NET_ACT_MIRRED', 'NET_CLS_MATCHALL'): lambda: tc('qdisc add dev d0 clsact', 'filter add dev d0 ingress matchall action mirred egress redirect dev d1'),
    ('NET_SCH_HTB',): lambda: tc('qdisc add dev d0 root handle 1: htb default 1', 'class add dev d0 parent 1: classid 1:1 htb rate 1mbit'),
    ('NET_CLS_FLOWER',): lambda: tc('qdisc add dev d0 root handle 1: htb', 'filter add dev d0 parent 1: protocol ip prio 1 flower dst_ip 192.0.2.1 classid 1:1'),
    ('NET_CLS_U32',): lambda: tc('qdisc add dev d0 root handle 1: htb', 'filter add dev d0 parent 1: protocol ip prio 1 u32 match ip dst 192.0.2.1/32 classid 1:1'),
    ('NET_SCH_FQ_CODEL',): lambda: tc('qdisc add dev d0 root fq_codel'),
    ('NET_SCH_CAKE',): lambda: tc('qdisc add dev d0 root cake bandwidth 10mbit'),
    ('MPTCP',): lambda: proto(262),
    ('INET_DIAG',): lambda: module('tcp_diag'),
}


def main():
    subprocess.run(['ip', 'netns', 'add', NS], check=True)
    run('ip', 'link', 'add', 'd0', 'type', 'veth', 'peer', 'name', 'd1')
    lines, refused = [f'kernel {os.uname().release} {os.uname().machine}', 'NET_NS y'], {}
    for options, trial in TRIALS.items():
        ok, err = trial()
        lines += [f'{o} {"y" if ok else "off"}' for o in options]
        if not ok:
            refused[options[0]] = err[0][:160]
    subprocess.run(['ip', 'netns', 'del', NS])
    for p in ('nft', 'iptables-legacy', 'iptables', 'ip6tables', 'ipset', 'tc', 'ip', 'conntrack', 'wg', 'ss', 'setpriv'):
        lines.append(f'{p} {"yes" if shutil.which(p) else "no"}')
    lines += ['hw_nat not_loaded', 'mtk_warp not_loaded']  # an emulator has no such hardware
    got = hn_compat.assess('\n'.join(lines))
    print('HN_REFUSED', json.dumps(refused), flush=True)
    print('HN_CAPS', json.dumps({k: v if k != 'capabilities' else {n: r['status'] for n, r in v.items()} for k, v in got.items()}), flush=True)
    missing = [o for c in hn_compat.CAPABILITIES.values() for o in c.options if o not in {x.split()[0] for x in lines}]
    failed = ([] if got['coreRuns'] else ['core_runs']) + (['untried ' + ' '.join(missing)] if missing else [])
    print('HN_RESULT', json.dumps({'passed': len(TRIALS), 'failed': failed}), flush=True)


if __name__ == '__main__':
    main()
