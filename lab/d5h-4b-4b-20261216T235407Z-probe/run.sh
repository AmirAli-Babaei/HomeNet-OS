#!/bin/bash
# This file is a payload for the R2 runner, inside its disposable net namespace only.
set -euo pipefail
[[ $EUID -eq 0 && -r /proc/cmdline && -c /dev/ttyS1 ]]
grep -Eq '(^| )homenet4b=[a-f0-9]{24}( |$)' /proc/cmdline
[[ $(cat /sys/block/vda/ro) == 1 && $(cat /sys/block/sr0/ro) == 1 ]]
[[ $(readlink /proc/self/ns/net) != "$(readlink /proc/1/ns/net)" ]]
python3 -I -B -u - <<'HN_PY'
"""Read the current Linux network namespace. No network probes or writes."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from datetime import datetime, timezone


def ip(*args):
    raw = subprocess.check_output(
        ['ip', '-j', *args], timeout=5, stdin=subprocess.DEVNULL,
        env={'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LC_ALL': 'C'},
    )
    return json.loads(raw)


def counter(row, direction):
    value = row.get(direction, {}).get('bytes')
    if value is None:
        return None
    if type(value) is not int or not 0 <= value < 2**64:
        raise ValueError('invalid byte counter')
    return str(value)


def uses_device(route, name):
    return route.get('dev') == name or any(hop.get('dev') == name for hop in route.get('nexthops', []))


def snapshot():
    links = ip('-s', '-d', 'link', 'show')
    routes = {family: ip('-' + str(family), 'route', 'show', 'default')
              for family in (4, 6)}
    interfaces = []
    for row in links:
        name = row['ifname']
        if not re.fullmatch(r'[A-Za-z0-9_.:@-]{1,63}', name):
            raise ValueError('unsupported interface name')
        stats = row.get('stats64', row.get('stats', {}))
        interfaces.append({
            'name': name,
            'linkId': row.get('ifindex'),
            'device': name,
            'protocol': None,
            'kind': row.get('linkinfo', {}).get('info_kind', row.get('link_type')),
            'up': 'UP' in row.get('flags', []),
            'state': row.get('operstate'),
            'mtu': row.get('mtu'),
            'rxBytes': counter(stats, 'rx'),
            'txBytes': counter(stats, 'tx'),
            'defaultV4': any(uses_device(route, name) for route in routes[4]),
            'defaultV6': any(uses_device(route, name) for route in routes[6]),
        })
    return {
        'schema': 1,
        'source': 'linux-iproute2',
        'captureDomain': hashlib.sha256((Path('/proc/sys/kernel/random/boot_id').read_text().strip()
                                         + os.readlink('/proc/self/ns/net')).encode()).hexdigest(),
        'capturedAt': datetime.now(timezone.utc).isoformat(timespec='milliseconds'),
        'device': None,
        'interfaces': interfaces,
    }



import socket
assert socket.if_nameindex() == [(1, 'lo')]
assert ip('-4','route','show','default') == ip('-6','route','show','default') == []
def dev(*args):
    subprocess.run(['ip', 'link', *args], check=True, timeout=5)
dev('add','hnlan','type','veth','peer','name','hnpeer')
try:
    dev('set','lo','up')
    dev('set','hnlan','up')
    before=snapshot()
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as receiver:
        receiver.bind(('127.0.0.1',0))
        receiver.settimeout(3)
        receiver.sendto(b'HomeNet status check',receiver.getsockname())
        assert receiver.recv(128)==b'HomeNet status check'
    after=snapshot()
    for s in (before,after):
        assert {r['name'] for r in s['interfaces']}=={'lo','hnlan','hnpeer'}
        assert not any(r['defaultV4'] or r['defaultV6'] for r in s['interfaces'])
    lo=lambda s:next(r for r in s['interfaces'] if r['name']=='lo')
    assert all(int(lo(after)[k])>int(lo(before)[k]) for k in ('rxBytes','txBytes'))
finally:
    dev('del','hnlan')
assert socket.if_nameindex() == [(1,'lo')]
print('HN_SNAPSHOT_BEFORE '+json.dumps(before,separators=(',',':')))
print('HN_SNAPSHOT_AFTER '+json.dumps(after,separators=(',',':')))
print('HN_STATUS_OK')
HN_PY
