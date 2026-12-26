"""Run the core on an OpenWrt router as one long-lived service (procd starts it).

LAN traffic is held by hn-guard.sh from before the network starts until the core is
ready, and again whenever the core has to be rebuilt or stops. LAB_ONLY: refuses to run
while the device profile is not installable, except in the isolated lab."""
import dataclasses
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time

import hn_core
import hn_openwrt
from hn_core import Core, DataplaneError, cmd

HERE = Path(__file__).resolve().parent
ETC, LAB = Path('/etc/homenet'), Path('/etc/homenet-gateway-lab')
RUN = Path('/var/run/hn-core')  # OpenWrt 23.05 has no /run
LOOK_SECONDS, WAIT_SECONDS = 30, 5  # a missed hotplug event costs at most this long; the second while nothing runs yet
NOT_READY = (ValueError, KeyError, TypeError, RuntimeError, OSError, subprocess.SubprocessError)


def settings(file):
    s = json.loads(file.read_text())

    def names(rows):
        return isinstance(rows, list) and 0 < len(rows) <= 8 and all(isinstance(n, str) and re.fullmatch(r'[A-Za-z0-9_]{1,32}', n) for n in rows)
    if not isinstance(s, dict) or set(s) != {'profile', 'lans', 'wans'} or s['profile'] not in hn_openwrt.PROFILES or not names(s['lans']) \
            or not isinstance(s['wans'], list) or not s['wans'] or not all(names([w] if isinstance(w, str) else w) for w in s['wans']):
        raise ValueError('INVALID_ROUTER_SETTINGS')
    return s


def permit(s):
    if not hn_openwrt.PROFILES[s['profile']]['installable'] and not LAB.is_file():
        raise ValueError('PROFILE_NOT_INSTALLABLE')


def guard(state):
    cmd('sh', HERE / 'hn-guard.sh', state)


def lock(file):
    """A second instance would end the DNS and Xray processes of the first."""
    import fcntl
    held = file.open('a')
    try:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        raise SystemExit('ALREADY_RUNNING') from None
    return held


class Router:
    def __init__(self, s):
        self.s, self.core, self.changed, self.looked, self.reason = s, None, True, 0, None
        self.six = {}  # last rows that carried IPv6: second interfaces such as wan6, and the LANs

    def layout(self, rows):
        found = hn_openwrt.platform(self.s['profile'], {'interface': rows}, self.s['wans'], self.s['lans'], self.core.p.dns if self.core else ())
        if self.core is None:
            return found
        # An uplink that went down keeps its place in the running core: its health checks handle that. Resolvers
        # belong to the settings after the first start, so new ones from the operator are no new layout.
        used = {w.dev for w in found.wans if w.present}  # a modem may hand the device of a lost link to another one
        wans = tuple(old if not new.present and old.dev not in used else new for new, old in zip(found.wans, self.core.p.wans))
        return dataclasses.replace(found, wans=wans, dns=self.core.p.dns)

    def seconds(self):
        return [n for w in self.s['wans'] if not isinstance(w, str) for n in w[1:]]

    def only_lost_ipv6(self, up):
        """IPv6 of a link that went down is no reason to interrupt IPv4. The prefix it gave the LAN goes with it."""
        if all(n in up for n in self.seconds()):
            return False
        rows = {**{n: r for n, r in self.six.items() if n not in self.s['lans']}, **up}
        parts = lambda row: [(x.get('address'), x.get('mask')) for x in row.get('ipv6-prefix-assignment') or []]
        for n in self.s['lans']:
            # The router's own ULA stays; only a prefix nobody had before is news.
            if n in self.six and set(parts(rows[n])) <= set(parts(self.six[n])):
                rows[n] = {**rows[n], 'ipv6-prefix-assignment': self.six[n].get('ipv6-prefix-assignment')}
        try:
            return self.layout(list(rows.values())) == self.core.p
        except NOT_READY:  # for example IPv4 came back on another device
            return False

    def look(self):
        """The layout netifd reports now, or None while an interface is not ready."""
        try:
            dump = json.loads(cmd('ubus', 'call', 'network.interface', 'dump'))
            found, reason = self.layout(dump['interface']), None
            up = {r['interface']: r for r in dump['interface'] if r.get('up')}
            if self.core and found != self.core.p and self.only_lost_ipv6(up):
                return self.core.p
            self.six = {n: up[n] for n in (*self.s['lans'], *self.seconds()) if n in up}
        except NOT_READY as e:
            found, reason = None, f'{type(e).__name__} {str(e)[:200]}'
        if reason and reason != self.reason:
            print('HN_WAITING', reason, flush=True)
        self.reason = reason
        return found

    def replace(self, platform):
        guard('on')
        (RUN / 'ready').unlink(missing_ok=True)
        if self.core:
            print('HN_LAYOUT_CHANGED', flush=True)
            old, self.core = self.core, None
            old.close()
            # It alone knows the addresses that its own routing rules name.
            old.reclaim()
        self.core = Core(platform, ETC / 'state')
        # The state is on flash. A power cut may lose this much accounting, never a setting.
        self.core.SAVE_SECONDS, self.core.SAVE_BYTES = 600, 1 << 30
        self.core.start()
        guard('off')
        (RUN / 'ready').touch()
        print('HN_CORE_READY', flush=True)

    def step(self):
        if self.changed or time.monotonic() - self.looked >= (LOOK_SECONDS if self.core else WAIT_SECONDS):
            self.changed, self.looked = False, time.monotonic()
            if self.core is None:
                guard('on')  # again each time: another firewall program may have removed it
            found = self.look()
            # With a whole link down, a running core keeps its layout: its own health checks handle that.
            if found and self.core and found != self.core.p and dataclasses.replace(found, wans=self.core.p.wans) == self.core.p:
                print('HN_WANS_MOVED', flush=True)
                try:
                    self.core.move_wans(found)  # connections on the other uplinks go on
                    if self.core.p != found:
                        print('HN_WAN_NOT_ATTACHED', [e.get('error') for e in self.core.events if e['event'] == 'WAN_NOT_ATTACHED'][-1:], flush=True)
                except NOT_READY as e:
                    print('HN_ERROR', type(e).__name__, str(e)[:300], flush=True)
                    self.replace(found)
            elif found and (self.core is None or found != self.core.p):
                self.replace(found)
        if self.core:
            try:
                self.core.tick()
            except DataplaneError as e:
                print('HN_ERROR', type(e).__name__, str(e)[:300], flush=True)

    def close(self):
        try:
            guard('on')
        finally:
            (RUN / 'ready').unlink(missing_ok=True)
            if self.core:
                self.core.close()


def main(argv):
    s = settings(ETC / 'router.json')
    if argv == ['--lans']:
        print('\n'.join(s['lans']))
        return
    permit(s)
    if argv == ['--check']:
        return
    stopping = []
    signal.signal(signal.SIGTERM, lambda *_: stopping.append(1))
    router = Router(s)
    signal.signal(signal.SIGHUP, lambda *_: setattr(router, 'changed', True))
    hn_core.RUN = RUN
    RUN.mkdir(mode=0o711, parents=True, exist_ok=True)
    (ETC / 'state').mkdir(mode=0o700, exist_ok=True)
    held = lock(RUN / 'lock')
    (RUN / 'pid').write_text(str(os.getpid()))
    try:
        while not stopping:
            router.step()
            for _ in range(10):
                if stopping or router.changed:
                    break
                time.sleep(.2)
    finally:
        router.close()
        (RUN / 'pid').unlink(missing_ok=True)
        held.close()
        print('HN_CORE_STOPPED', flush=True)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except ValueError as e:
        sys.exit(str(e))
