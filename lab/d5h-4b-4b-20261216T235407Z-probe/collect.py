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


if __name__ == '__main__':
    print(json.dumps(snapshot(), ensure_ascii=True))
