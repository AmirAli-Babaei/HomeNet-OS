"""Interface and address layout. Everything topology-specific lives here."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Zone:
    name: str
    dev: str
    gw4: str
    net4: str
    gw6: str | None  # None: no IPv6 on this LAN, so all of it is denied
    net6: str | None
    services: tuple = ()  # (protocol, port) of the router itself, reachable from here
    more6: tuple = ()  # further (gateway, network) pairs, e.g. a delegated prefix beside the ULA

    @property
    def gws6(self):
        return [g for g, _ in ((self.gw6, self.net6), *self.more6) if g]

    @property
    def nets6(self):
        return list(dict.fromkeys(n for _, n in ((self.gw6, self.net6), *self.more6) if n))


@dataclass(frozen=True)
class Wan:
    dev: str
    addr4: str | None
    via4: str | None  # None on point-to-point links
    addr6: str | None
    via6: str | None
    services: tuple = ()

    @property
    def present(self):
        """False for an uplink that was down when the layout was read."""
        return bool(self.addr4 or self.addr6)


@dataclass(frozen=True)
class Platform:
    ns: str | None  # None: the router's own network, for kernels without namespaces
    zones: tuple
    wans: tuple
    dataplane: str = 'nftables'  # or 'xtables', see hn_backend
    mptcp: bool = True
    dns: tuple = ('198.18.9.53',)
    dns6: tuple = ()  # IPv6 resolvers of the operators. Without one IPv6 cannot be measured and follows IPv4.
    offload: tuple = ()  # kernel modules that forward traffic past netfilter and tc


LAB = Platform(
    ns='hn_gateway',
    zones=(Zone('lan', 'hnlan', '10.200.0.1', '10.200.0.0/24', 'fd42:6:200::1', 'fd42:6:200::/64'),
           Zone('guest', 'hnguest', '10.200.1.1', '10.200.1.0/24', 'fd42:6:201::1', 'fd42:6:201::/64')),
    wans=tuple(Wan(f'hnw{i}', f'10.10{i}.1.1', f'10.10{i}.1.2', f'fd42:6:{i}::1', f'fd42:6:{i}::2') for i in (1, 2, 3)),
    dns6=('fd42:6:9::53',))
