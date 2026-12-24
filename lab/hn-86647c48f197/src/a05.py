"""LAB_ONLY A05. Emulated local noon schedule, not a wall-clock scheduler.
The phone namespace stands in for a laptop. DSL down, IPv4, UDP payload bytes.
The gate is independent of the two observer ports: both use the same timed set.
"""
import contextlib
import json
import secrets
import socket
import struct
import time

if not __debug__:
    raise RuntimeError('LAB_ONLY requires enabled Python assertions')

import base as b

MS = 1_000_000
SECOND = 1000 * MS
EDGE = 30 * SECOND
PHASES = ('pre', 'post')
PORT = 45300
CLIENT = b.addr(4, 0, 1)
SERVER = b.addr(4, 1, 2)
CLOCK = time.monotonic_ns


def _install(ns, lines):
    body = '\n'.join(lines) + '\n'
    with b.inside(ns):
        b.cmd('nft', '-c', '-f', '-', body=body)
        b.cmd('nft', '-f', '-', body=body)


def _policy():
    b.ip(b.sink, '-4', 'route', 'add', CLIENT + '/32',
         'via', b.addr(4, 1, 1), 'dev', 'recv1')
    # Return route for reverse path filtering on the receiving end.
    b.ip(b.phone, '-4', 'route', 'add', SERVER + '/32',
         'via', b.addr(4, 0, 2), 'dev', 'phone0')
    lines = ['add set inet hnlab window { type ipv4_addr; flags timeout; }']
    for p in (PORT, PORT + 1):
        match = (f'add rule inet hnlab hn_route iifname "wan1" oifname "lan0" '
                 f'ip saddr {SERVER} ip daddr {CLIENT} udp dport {p} ')
        lines.extend([match + 'counter',
                      match + 'ip daddr @window counter accept',
                      match + 'counter drop'])
    _install(b.router, lines)
    for ns, hook, dev in [(b.router, 'egress', 'lan0'),
                          (b.phone, 'ingress', 'phone0')]:
        _install(ns, [
            'add table netdev a05',
            'add chain netdev a05 observe { type filter hook '
            + hook + ' device "' + dev + '" priority 0; policy accept; }',
            *[f'add rule netdev a05 observe ip daddr {CLIENT} udp dport {p} counter'
              for p in (PORT, PORT + 1)]
        ])


def _counts(ns, family, table, chain, expected):
    with b.inside(ns):
        data = json.loads(b.cmd('nft', '-j', 'list', 'chain', family, table, chain))
    out = []
    for item in data['nftables']:
        if 'rule' in item:
            c, = [x['counter'] for x in item['rule']['expr'] if 'counter' in x]
            out.append(c['packets'])
    assert len(out) == expected
    return out


def _stream(stack):
    with b.inside(b.sink):
        src = stack.enter_context(socket.socket(socket.AF_INET, socket.SOCK_DGRAM))
        src.bind((SERVER, 35300))
    receivers = []
    with b.inside(b.phone):
        for i in range(2):
            sock = stack.enter_context(socket.socket(socket.AF_INET, socket.SOCK_DGRAM))
            sock.bind((CLIENT, PORT + i))
            sock.setblocking(False)
            receivers.append(sock)

    tag = secrets.token_bytes(12)
    sent = [0, 0]
    seen = [set(), set()]
    duplicates = [0, 0]
    padding = bytes(984)

    def drain():
        for i, sock in enumerate(receivers):
            while True:
                try:
                    data, source = sock.recvfrom(1024)
                except BlockingIOError:
                    break
                assert source == (SERVER, 35300)
                assert len(data) == 1000 and data[:12] == tag and data[16:] == padding
                seq, = struct.unpack_from('!I', data, 12)
                assert seq < sent[i]
                if seq in seen[i]:
                    duplicates[i] += 1
                seen[i].add(seq)

    with b.inside(b.router):
        before = CLOCK()
        b.cmd('nft', 'add element inet hnlab window { ' + CLIENT + ' timeout 30s }')
        start = CLOCK()
    first_post = None
    max_late = 0
    for slot in range(60000):
        due = start + slot * MS
        while (delay := due - CLOCK()) > 0:
            time.sleep(delay / SECOND)
        now = CLOCK()
        max_late = max(max_late, now - due)
        i = int(now - start >= EDGE)
        if i and first_post is None:
            first_post = now - start
        payload = tag + struct.pack('!I', sent[i]) + padding
        if src.sendto(payload, (CLIENT, PORT + i)) != len(payload):
            raise RuntimeError('A05: incomplete UDP send')
        sent[i] += 1
        drain()
    remaining = start + 2 * EDGE - CLOCK()
    if remaining > 0:
        time.sleep(remaining / SECOND)
    elapsed = CLOCK() - start
    # Tail receipts are assigned to their original send cohort, not re-timed.
    for _ in range(50):
        time.sleep(.01)
        drain()

    forward = _counts(b.router, 'inet', 'hnlab', 'hn_route', 6)
    tx = _counts(b.router, 'netdev', 'a05', 'observe', 2)
    peer = _counts(b.phone, 'netdev', 'a05', 'observe', 2)
    report = dict(arm_ns=start - before, elapsed_ns=elapsed,
                  first_post_ns=first_post, max_late_ns=max_late)
    for i, phase in enumerate(PHASES):
        offered, accepted, denied = forward[i * 3:i * 3 + 3]
        report[phase] = dict(sent=sent[i], input=offered, accept=accepted,
                             denied=denied, tx=tx[i], peer=peer[i],
                             sink=len(seen[i]), duplicates=duplicates[i])
    return report


def run():
    assert socket.if_nameindex() == [(1, 'lo')] and not b.made
    try:
        b.setup()
        _policy()
        with contextlib.ExitStack() as stack:
            report = _stream(stack)
    finally:
        b.teardown()
    report['cleanup'] = not b.made and socket.if_nameindex() == [(1, 'lo')]
    print('A05 ' + json.dumps(report, sort_keys=True), flush=True)
    return report


def check(report):
    """Strict lab acceptance, not proof of civil-time or timezone handling."""
    assert type(report) is dict and report.get('cleanup') is True
    for key in ('arm_ns', 'elapsed_ns', 'first_post_ns', 'max_late_ns'):
        assert type(report.get(key)) is int and report[key] >= 0, key
    # Local quality gates: report timer placement uncertainty and pacing jitter.
    assert 0 < report['arm_ns'] <= 100 * MS
    assert 2 * EDGE <= report['elapsed_ns'] <= 2 * EDGE + 100 * MS
    assert report['max_late_ns'] <= 100 * MS
    assert EDGE <= report['first_post_ns'] <= EDGE + report['max_late_ns']
    for phase in PHASES:
        row = report.get(phase)
        assert type(row) is dict
        for k in ('sent', 'input', 'accept', 'denied', 'tx', 'peer', 'sink', 'duplicates'):
            assert type(row.get(k)) is int and row[k] >= 0, (phase, k)
        assert row['sent'] == row['input'] == row['accept'] + row['denied']
        assert row['accept'] == row['tx'] == row['peer'] == row['sink']
        assert row['duplicates'] == 0
    pre, post = report['pre'], report['post']
    assert pre['sent'] + post['sent'] == 60000
    assert 28500 <= pre['sink'] <= pre['sent'] <= 30000
    assert post['sent'] >= 30000 and post['accept'] == 0
    return True
