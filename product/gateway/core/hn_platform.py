"""Interface and address layout. Everything topology-specific lives here."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Zone:
    name: str
    dev: str
    gw4: str
    net4: str
    gw6: str
    net6: str


@dataclass(frozen=True)
class Wan:
    dev: str
    addr4: str
    via4: str
    addr6: str
    via6: str


@dataclass(frozen=True)
class Platform:
    ns: str
    zones: tuple
    wans: tuple


LAB = Platform(
    ns='hn_gateway',
    zones=(Zone('lan', 'hnlan', '10.200.0.1', '10.200.0.0/24', 'fd42:6:200::1', 'fd42:6:200::/64'),
           Zone('guest', 'hnguest', '10.200.1.1', '10.200.1.0/24', 'fd42:6:201::1', 'fd42:6:201::/64')),
    wans=tuple(Wan(f'hnw{i}', f'10.10{i}.1.1', f'10.10{i}.1.2', f'fd42:6:{i}::1', f'fd42:6:{i}::2') for i in (1, 2, 3)))
