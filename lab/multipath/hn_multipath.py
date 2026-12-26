"""One TCP connection over several uplinks at once, without MPTCP in the kernel. LAB_ONLY; not part of the gateway package.

    hn_multipath.py client CONFIG.json
    hn_multipath.py server CONFIG.json
    hn_multipath.py check  CONFIG.json      only validate it

Both ends are needed: the server joins the parts again. Per application connection (a session) there is one TCP path per
uplink. Data is cut into numbered chunks; a path takes the next one while little of its own is still on the way, so a
faster line carries more. What hangs on a slow or dead path goes out again on another one; a path that returns joins in.

Nothing here encrypts by itself. Either each path is TLS 1.3 with certificates on both sides ("security": "tls"), or the
paths run inside tunnels that already do that, such as WireGuard ("security": "tunnel"): then the address inside the
tunnel says who it is. It carries byte streams. UDP, DNS and QUIC go through it only inside a stream that can hold
them, such as VLESS (README_FA.md)."""
import asyncio
import collections
import hashlib
import ipaddress
import json
import os
from pathlib import Path as File
import signal
import socket
import ssl
import struct
import sys
import time

MAGIC, VERSION = b'HNMP', 2
HELLO = struct.Struct('!4sBB16s')  # magic, version, new or resume, session
ANSWER = struct.Struct('!4sBB')    # magic, version, code
NEW, RESUME = 0, 1
CODES = ('OK', 'VERSION', 'FULL', 'UNKNOWN_SESSION', 'CLOSING', 'TARGET', 'FINISHED')
HEAD = struct.Struct('!cQI')       # type, offset, length
WINDOW_FIELD = struct.Struct('!I')
LINGER = struct.pack('hh' if os.name == 'nt' else 'ii', 1, 0)

CHUNK, WINDOW, LEAST_WINDOW, SNDBUF = 16384, 4 << 20, 128 << 10, 131072
PING_SECONDS, DEAD_SECONDS, LATE_SECONDS, STALL_SECONDS, HELLO_SECONDS = 1, 5, .3, .5, 5
DEFAULTS = {'orphanSeconds': 30, 'idleSeconds': 3600, 'memoryMiB': 64}
SERVER_DEFAULTS = {**DEFAULTS, 'sessions': 256, 'sessionsPerClient': 64, 'pending': 32, 'drainSeconds': 10}


class Refused(ConnectionError):
    """The other end answered, and it does not want this session."""


# -- configuration --------------------------------------------------------
def need(ok, code):
    if not ok:
        raise ValueError(code)


def address(v, code):
    need(isinstance(v, dict) and set(v) == {'host', 'port'} and isinstance(v['host'], str) and type(v['port']) is int and 1 <= v['port'] <= 65535, code)
    try:
        ipaddress.ip_address(v['host'])
    except ValueError:
        raise ValueError(code) from None
    return v['host'], v['port']


def fingerprint(v):
    return isinstance(v, str) and len(v) == 64 and all(x in '0123456789abcdef' for x in v)


def check(role, c):
    """The configuration with its defaults. Refuses what it does not know: a misspelt limit must not be no limit."""
    need(role in ('client', 'server') and isinstance(c, dict), 'INVALID_CONFIG')
    tls, defaults = c.get('security') == 'tls', SERVER_DEFAULTS if role == 'server' else DEFAULTS
    need(c.get('security') in ('tls', 'tunnel'), 'INVALID_SECURITY')
    known = {'security', 'listen', *defaults, *(('certificate', 'key', 'authority') if tls else ())}
    known |= {'target', 'clients', 'status'} if role == 'server' else {'paths', 'status', *(('serverFingerprint',) if tls else ())}
    need(set(c) <= known and known - set(defaults) - {'status'} <= set(c), 'INVALID_CONFIG')
    c = {**defaults, **c}
    for k in defaults:
        need(type(c[k]) is int and 1 <= c[k] <= 1_000_000, 'INVALID_LIMIT')
    need(c['memoryMiB'] >= 1, 'INVALID_LIMIT')
    if tls:
        need(all(isinstance(c[k], str) and c[k] for k in ('certificate', 'key', 'authority')), 'INVALID_CERTIFICATE')
    if c.get('status') is not None:
        host, _ = address(c['status'], 'INVALID_STATUS')
        need(ipaddress.ip_address(host).is_loopback, 'STATUS_NOT_LOCAL')
    listen, _ = address(c['listen'], 'INVALID_LISTEN')
    if role == 'server':
        address(c['target'], 'INVALID_TARGET')
        need(isinstance(c['clients'], dict) and 1 <= len(c['clients']) <= 1000 and all(isinstance(k, str) and k for k in c['clients']), 'INVALID_CLIENTS')
        ids = [x for v in c['clients'].values() for x in (v if isinstance(v, list) else [None])]
        if tls:
            need(ids and all(map(fingerprint, ids)), 'INVALID_CLIENTS')
        else:
            # Who may connect is decided by the tunnel, so this must not listen anywhere else.
            need(not ipaddress.ip_address(listen).is_unspecified and ipaddress.ip_address(listen).is_private, 'TUNNEL_ADDRESS_NEEDED')
            try:
                [ipaddress.ip_address(x) for x in ids]
            except ValueError:
                raise ValueError('INVALID_CLIENTS') from None
        need(len(ids) == len(set(ids)) and all(isinstance(v, list) and v for v in c['clients'].values()), 'INVALID_CLIENTS')
    else:
        need(ipaddress.ip_address(listen).is_loopback, 'LISTEN_NOT_LOCAL')
        need(isinstance(c['paths'], list) and 1 <= len(c['paths']) <= 8, 'INVALID_PATHS')
        for p in c['paths']:
            need(isinstance(p, dict) and set(p) == {'device', 'servers'} and isinstance(p['servers'], list) and 1 <= len(p['servers']) <= 4, 'INVALID_PATHS')
            need(p['device'] is None or isinstance(p['device'], str) and 0 < len(p['device']) < 16 and p['device'].isprintable() and not set(p['device']) & set(' /'), 'INVALID_PATHS')
            for s in p['servers']:
                address(s, 'INVALID_PATHS')
        if tls:
            need(fingerprint(c['serverFingerprint']), 'INVALID_CERTIFICATE')
    return c


def context(role, c):
    """TLS 1.3 only, and each side shows a certificate of the same private authority."""
    x = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER if role == 'server' else ssl.PROTOCOL_TLS_CLIENT)
    x.minimum_version = ssl.TLSVersion.TLSv1_3
    x.check_hostname = False  # the client compares the fingerprint of the server, which says more than a name
    x.verify_mode = ssl.CERT_REQUIRED
    x.load_cert_chain(c['certificate'], c['key'])
    x.load_verify_locations(c['authority'])
    return x


def identity(transport):
    """Fingerprint of the peer's certificate, or its address inside the tunnel."""
    tls = transport.get_extra_info('ssl_object')
    return hashlib.sha256(tls.getpeercert(True)).hexdigest() if tls else str(ipaddress.ip_address(transport.get_extra_info('peername')[0].split('%')[0]))


# -- one session ----------------------------------------------------------
class Budget:
    """Memory of all sessions together. The more there are, the smaller the window of each."""
    def __init__(self, mebibytes):
        self.total, self.sessions = mebibytes << 20, 0

    def window(self):
        # Twice: what waits to be sent, and what arrived and waits for its turn.
        return max(LEAST_WINDOW, min(WINDOW, self.total // (2 * max(1, self.sessions))))


class Path:
    def __init__(self, reader, writer, name):
        now = time.monotonic()
        self.reader, self.writer, self.name, self.alive, self.suspect = reader, writer, name, True, False
        self.wake, self.ping, self.heard, self.progress = asyncio.Event(), 0.0, now, now
        self.got, self.told, self.echo = 0, 0, None        # bytes from the peer, what it knows of them, and its last ping
        self.sent, self.arrived, self.rate, self.rtt, self.since = 0, 0, 0.0, None, now
        self.ended, self.timer, self.late = False, None, False  # a confirmation that waits a moment for more to confirm
        self.repeat = False  # say again how far the stream has come

    def hurry(self):
        self.timer, self.late = None, True
        self.wake.set()

    def confirm(self, total):
        now, new = time.monotonic(), total - self.arrived
        if new <= 0:
            return
        self.rate += .3 * (new / max(.001, now - self.since) - self.rate)
        self.arrived = min(total, self.sent)
        self.since = self.progress = now
        self.suspect = False

    def answer(self, sent_at):
        rtt = max(0.0, time.monotonic() - sent_at)
        # The least one is the way; more is the queue. It rises slowly in case the way got longer.
        self.rtt = rtt if self.rtt is None else min(rtt, self.rtt * 1.05)
        if self.sent == self.arrived:
            self.suspect = False

    def free(self):
        """Is there room for more? What waits in front of a slow line would hold up everything behind it."""
        return not self.suspect and self.sent - self.arrived < 4 * CHUNK + self.rate * max(.2, 1.5 * (self.rtt or 0))

    def count(self, size):
        if self.sent == self.arrived:
            self.progress = self.since = time.monotonic()
        self.sent += size


class Session:
    """One application connection. The same code runs at both ends, in one thread."""
    def __init__(self, reader, writer, budget, stats, limits=DEFAULTS, owner=None):
        self.reader, self.writer, self.budget, self.stats, self.limits, self.owner = reader, writer, budget, stats, limits, owner
        writer.transport.set_write_buffer_limits(high=4 * CHUNK)
        now = time.monotonic()
        self.paths, self.orphan, self.active, self.established = [], now, now, False
        # Towards the peer: waiting chunks, chunks on the way {offset: [data, path, time]}, and their bytes together.
        self.queue, self.unacked, self.buffered, self.read, self.eof = collections.deque(), {}, 0, 0, None
        self.peer_edge = LEAST_WINDOW  # the first offset that the peer has no room for
        # From the peer: the next byte in order, early chunks, chunks in order, bytes taken by the application.
        self.expect, self.held, self.end, self.ready, self.given = 0, {}, None, collections.deque(), 0
        self.edge, self.acked, self.ack_due, self.ack_timer = LEAST_WINDOW, 0, False, None
        self.said = None  # the last confirmation
        self.in_done = self.peer_done = self.closed = self.told_end = False
        self.usual = LATE_SECONDS  # seconds from sending a chunk to its confirmation, smoothed
        self.room, self.data, self.over, self.reason = asyncio.Event(), asyncio.Event(), asyncio.Event(), None
        self.carried, self.resent, self.duplicates = collections.Counter(), 0, 0
        budget.sessions += 1
        stats['sessionsOpened'] += 1
        self.tasks = [asyncio.ensure_future(x) for x in (self.pump(), self.deliver(), self.watch())]

    def close(self, reason='done'):
        if self.closed:
            return
        self.closed, self.reason = True, reason
        self.budget.sessions -= 1
        self.stats['sessionsClosed'] += 1
        self.stats[f'closed:{reason}'] += 1
        if reason != 'done':
            # The peer need not wait for paths that will not come.
            for p in self.paths:
                if not p.writer.transport.is_closing():
                    p.writer.write(HEAD.pack(b'R', 0, 0))
        if self.ack_timer:
            self.ack_timer.cancel()
        for t in self.tasks:
            if t is not asyncio.current_task():
                t.cancel()
        if reason == 'done':
            self.writer.close()
        else:
            # A reset and not an end: the application must not take half of a file for the whole one.
            try:
                self.writer.get_extra_info('socket').setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, LINGER)
            except OSError:
                pass  # the application was first, and its socket is gone; the rest must still be cleared away
            self.writer.transport.abort()
        for p in list(self.paths):
            p.alive = False
            p.wake.set()
            p.writer.close()
        self.paths.clear()
        self.queue.clear()
        self.unacked.clear()
        self.held.clear()
        self.ready.clear()
        self.over.set()

    def finished(self):
        """Both directions are at their end, and the peer has confirmed ours."""
        return self.in_done and self.peer_done

    def kick(self):
        for p in self.paths:
            p.wake.set()

    # Towards the peer
    async def pump(self):
        """Application to queue, never more than the peer has room for."""
        try:
            while True:
                while self.buffered >= self.budget.window() or self.read >= self.peer_edge:
                    self.room.clear()
                    await self.room.wait()
                data = await self.reader.read(min(CHUNK, self.peer_edge - self.read))
                self.active = time.monotonic()
                if not data:
                    self.eof = self.read
                    return self.kick()
                self.queue.append((self.read, data))
                self.read += len(data)
                self.buffered += len(data)
                self.stats['largestSendBuffer'] = max(self.stats['largestSendBuffer'], self.buffered)
                self.kick()
        except OSError:
            self.close('application')

    def again(self, path):
        """Give what hangs on this path to the others, oldest first."""
        rows = sorted((o, x[0]) for o, x in self.unacked.items() if x[1] is path)
        for o, _ in rows:
            del self.unacked[o]
        self.queue = collections.deque(sorted([*rows, *self.queue], key=lambda x: x[0]))
        self.resent += len(rows)
        self.stats['resentBytes'] += sum(len(d) for _, d in rows)

    async def watch(self):
        """Notice what does not happen: progress on a path, a sign of life, a path at all, or any use."""
        while True:
            await asyncio.sleep(.1 if self.unacked else .5)
            now = time.monotonic()
            for p in list(self.paths):
                if self.unacked or now - p.ping >= PING_SECONDS:
                    p.wake.set()  # to help a slow path out, or to ask for a sign of life
                if now - p.heard > DEAD_SECONDS:
                    self.lose(p, 'silent')
                elif not p.suspect and p.sent > p.arrived and now - p.progress > max(STALL_SECONDS, 2 * (.4 if p.rtt is None else p.rtt) + .2) and any(not x.suspect for x in self.paths if x is not p):
                    p.suspect = True
                    self.stats['pathsStalled'] += 1
                    self.again(p)
                    self.kick()
            if not self.paths and now - self.orphan > self.limits['orphanSeconds']:
                return self.close('done' if self.finished() else 'orphan')
            if now - self.active > self.limits['idleSeconds']:
                return self.close('idle')

    # From the peer
    async def deliver(self):
        """In order to the application. Only what it has taken is confirmed, so a slow reader slows the sender."""
        try:
            while True:
                while not self.ready and self.end != self.given:
                    self.data.clear()
                    await self.data.wait()
                if not self.ready:
                    if self.writer.can_write_eof():
                        self.writer.write_eof()
                    self.in_done = True
                    return self.acknowledge()
                data = self.ready.popleft()
                self.writer.write(data)
                await self.writer.drain()
                self.given += len(data)
                self.active = time.monotonic()
                self.stats['deliveredBytes'] += len(data)
                if self.given - self.acked >= 4 * CHUNK:
                    self.acknowledge()
                elif not self.ack_timer:
                    self.ack_timer = asyncio.get_running_loop().call_later(.02, self.acknowledge)
        except OSError:
            self.close('application')

    def acknowledge(self):
        if self.ack_timer:
            self.ack_timer.cancel()
            self.ack_timer = None
        self.ack_due = True
        good = [p for p in self.paths if not p.suspect] or self.paths
        if good:
            min(good, key=lambda p: p.rtt if p.rtt is not None else 9).wake.set()

    async def add(self, path):
        """Serve one path until it dies."""
        if self.closed:
            return path.writer.close()
        self.paths.append(path)
        self.established = True
        writer = asyncio.ensure_future(self.write(path))
        why = 'closed'
        try:
            while path.alive:
                kind, offset, size = HEAD.unpack(await path.reader.readexactly(HEAD.size))
                if size > CHUNK:
                    raise ValueError('frame too long')
                data = await path.reader.readexactly(size) if size else b''
                path.heard = time.monotonic()
                self.receive(path, kind, offset, data)
        except (OSError, EOFError):
            pass
        except (ValueError, struct.error):
            # Nobody but a peer that we let in can send this, so it is a defect: that path is given up.
            self.stats['violations'] += 1
            why = 'violation'
        finally:
            writer.cancel()
            self.lose(path, why)

    def lose(self, path, why):
        if path.alive:
            path.alive = False
            self.stats['pathsLost'] += 1
            self.stats[f'lost:{why}'] += 1
            if path in self.paths:
                self.paths.remove(path)
            self.again(path)
            self.orphan = time.monotonic()
            self.kick()
            if path.ended:
                self.close()  # the peer heard that all is done, and hung up
        path.wake.set()
        path.writer.transport.abort()

    def receive(self, path, kind, offset, data):
        if kind == b'D':
            path.got += len(data)
            if path.got - path.told >= 2 * CHUNK:
                path.wake.set()
            elif not path.timer:
                path.timer = asyncio.get_running_loop().call_later(.02, path.hurry)
            if not data or offset + len(data) > self.edge:
                raise ValueError('outside the window')
            if offset < self.expect or offset in self.held:
                self.duplicates += 1
                self.stats['duplicates'] += 1
                self.acknowledge()  # perhaps a confirmation got lost
                return
            self.held[offset] = data
            while self.expect in self.held:
                self.ready.append(self.held.pop(self.expect))
                self.expect += len(self.ready[-1])
                self.data.set()
            self.stats['largestReorder'] = max(self.stats['largestReorder'], len(self.held))
        elif kind == b'C':
            path.confirm(offset)
            path.wake.set()
        elif kind == b'A':
            self.peer_edge = max(self.peer_edge, offset + WINDOW_FIELD.unpack(data)[0])
            now = time.monotonic()
            for o in [o for o, x in self.unacked.items() if o + len(x[0]) <= offset]:
                sent, _, at = self.unacked.pop(o)
                self.buffered -= len(sent)
                self.usual = .95 * self.usual + .05 * (now - at)
            # Also what waits to be sent again although it has arrived meanwhile.
            while self.queue and self.queue[0][0] + len(self.queue[0][1]) <= offset:
                self.buffered -= len(self.queue.popleft()[1])
            self.peer_done = self.peer_done or self.eof is not None and offset == self.eof + 1
            self.room.set()
            self.kick()
        elif kind == b'F':
            self.end = offset
            self.data.set()
            if self.in_done:
                self.acknowledge()
        elif kind == b'P':
            path.echo = offset
            path.wake.set()
        elif kind == b'Q':
            path.answer(offset / 1e6)
        elif kind == b'Z' and self.in_done:
            self.close()
        elif kind == b'R':
            self.close('peer')
        else:
            raise ValueError('unknown frame')

    def next_frame(self, path):
        """What this path should send now, or None. An answer goes before data."""
        now = time.monotonic()
        if self.ack_due and (not path.suspect or all(p.suspect for p in self.paths)):
            self.ack_due, self.acked = False, self.given
            self.edge = max(self.edge, self.given + self.budget.window())
            self.said = b'A', self.given + self.in_done, WINDOW_FIELD.pack(self.edge - self.given)
            return self.said
        if path.repeat:
            path.repeat = False
            if self.said:
                return self.said
        if self.finished() and not self.ack_due and not path.ended:
            path.ended = True
            return b'Z', 0, b''
        if path.echo is not None:
            offset, path.echo = path.echo, None
            return b'Q', offset, b''
        if path.got - path.told >= 2 * CHUNK or path.late:
            path.told, path.late = path.got, False
            return b'C', path.got, b''
        if now - path.ping >= PING_SECONDS:
            # The last word on how far the stream has come may have died with another path. If the window was full then,
            # both ends would wait for each other for ever. So each path repeats it.
            path.ping, path.repeat = now, True
            self.told_end = False
            return b'P', int(now * 1e6), b''
        if self.queue and path.free():
            offset, data = self.queue.popleft()
            path.count(len(data))
            self.unacked[offset] = [data, path, now]
            return b'D', offset, data
        if self.unacked and not self.queue and path.free():
            # Nothing new to send, or the window is full: help out with the oldest chunk that hangs on another path.
            offset = min(self.unacked)
            row = self.unacked[offset]
            if row[1] is not path and now - row[2] > max(LATE_SECONDS, 1.5 * self.usual):
                row[1:] = path, now
                path.count(len(row[0]))
                self.resent += 1
                self.stats['resentBytes'] += len(row[0])
                return b'D', offset, row[0]
        if self.eof is not None and not self.unacked and not self.queue and not self.peer_done and not self.told_end:
            self.told_end = True  # at once, and again after every ping until it is confirmed
            return b'F', self.eof, b''
        return None

    async def write(self, path):
        try:
            while path.alive and not self.closed:
                frame = self.next_frame(path)
                if frame is None:
                    path.wake.clear()
                    await path.wake.wait()
                    continue
                kind, offset, data = frame
                path.writer.write(HEAD.pack(kind, offset, len(data)) + data)
                if kind == b'D':
                    self.carried[path.name] += len(data)
                    self.stats['sentBytes'] += len(data)
                await path.writer.drain()
        except OSError:
            self.lose(path, 'closed')


# -- both ends ------------------------------------------------------------
def tune(s):
    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, SNDBUF)
    s.setblocking(False)
    return s


async def streams(s, **kw):
    """(reader, writer) of a connected socket. kw: ssl and server_side."""
    loop, server_side = asyncio.get_running_loop(), kw.pop('server_side', False)
    reader = asyncio.StreamReader(limit=4 * CHUNK)
    make = lambda: asyncio.StreamReaderProtocol(reader)
    if kw.get('ssl'):
        kw['ssl_handshake_timeout'] = HELLO_SECONDS
    if server_side:
        transport, protocol = await loop.connect_accepted_socket(make, s, **kw)
    else:
        transport, protocol = await loop.create_connection(make, sock=s, **kw, **({'server_hostname': ''} if kw.get('ssl') else {}))
    transport.set_write_buffer_limits(high=CHUNK)
    return reader, asyncio.StreamWriter(transport, protocol, reader, loop)


class Node:
    """What client and server have in common: limits, counters, the status port and an end."""
    def __init__(self, role, config):
        self.role, self.c = role, check(role, config)
        self.tls = context(role, self.c) if self.c['security'] == 'tls' else None
        self.budget, self.stats, self.started = Budget(self.c['memoryMiB']), collections.Counter(), time.monotonic()
        self.sessions, self.tasks, self.listener, self.port, self.draining = {}, set(), None, None, False

    def spawn(self, job):
        t = asyncio.ensure_future(job)
        self.tasks.add(t)
        t.add_done_callback(self.tasks.discard)
        return t

    def status(self):
        live = [s for s in self.sessions.values() if not s.closed]
        return {'role': self.role, 'version': VERSION, 'security': self.c['security'], 'uptimeSeconds': round(time.monotonic() - self.started), 'draining': self.draining,
                'sessions': len(live), 'paths': sum(len(s.paths) for s in live), 'bufferedBytes': sum(s.buffered + sum(map(len, s.held.values())) + sum(map(len, s.ready)) for s in live),
                'windowBytes': self.budget.window(), 'counters': dict(sorted(self.stats.items()))}

    async def start(self):
        family = socket.AF_INET6 if ':' in self.c['listen']['host'] else socket.AF_INET
        self.listener = socket.create_server((self.c['listen']['host'], self.c['listen']['port']), family=family, backlog=64)
        self.listener.setblocking(False)
        self.port = self.listener.getsockname()[1]
        self.spawn(self.accept())
        if self.c.get('status'):
            async def tell(reader, writer):
                writer.write(json.dumps(self.status()).encode() + b'\n')
                writer.close()
            self.status_server = await asyncio.start_server(tell, self.c['status']['host'], self.c['status']['port'])
        return self

    async def accept(self):
        loop = asyncio.get_running_loop()
        while True:
            try:
                s, _ = await loop.sock_accept(self.listener)
            except OSError:
                if self.listener.fileno() < 0:
                    return
                await asyncio.sleep(.2)  # for example no file descriptor left: wait until some are free again
                continue
            self.admit(s)

    async def drain(self):
        """No new sessions; the present ones may finish until drainSeconds are over."""
        self.draining, end = True, time.monotonic() + self.c.get('drainSeconds', 0)
        while time.monotonic() < end and any(not s.closed for s in self.sessions.values()):
            await asyncio.sleep(.1)

    async def stop(self):
        for s in list(self.sessions.values()):
            s.close('stopped')
        await asyncio.sleep(0)
        jobs = [t for t in self.tasks if t is not asyncio.current_task()]
        for t in jobs:
            t.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)
        self.listener.close()  # last: nothing waits for it any more
        if self.c.get('status'):
            self.status_server.close()


class Client(Node):
    def __init__(self, config):
        super().__init__('client', config)

    def admit(self, s):
        if len(self.sessions) >= SERVER_DEFAULTS['sessions'] or self.draining:
            self.stats['refused:FULL'] += 1
            return s.close()
        self.spawn(self.serve(tune(s)))

    async def serve(self, s):
        session, ident = Session(*await streams(s, server_side=True), self.budget, self.stats, self.c), os.urandom(16)
        self.sessions[ident] = session
        jobs = [self.spawn(self.keep(session, ident, n, p)) for n, p in enumerate(self.c['paths'])]
        try:
            await session.over.wait()
        finally:
            for j in jobs:
                j.cancel()
            del self.sessions[ident]

    async def keep(self, session, ident, n, path):
        """Keep one path of a session alive: through this device, to the first server that answers."""
        wait, turn = .2, 0
        while not session.closed:
            s, began = path['servers'][turn % len(path['servers'])], time.monotonic()
            try:
                p = await asyncio.wait_for(self.connect(session, ident, path['device'], (s['host'], s['port']), str(path['device'] or n)), 2 * HELLO_SECONDS)
                self.stats['pathsOpened'] += 1
                await session.add(p)
            except Refused as e:
                self.stats[f'refused:{e}'] += 1
                if str(e) == 'FINISHED':
                    return session.close()
                if str(e) in ('UNKNOWN_SESSION', 'VERSION'):
                    return session.close(str(e).lower())  # it will not get better: tell the application at once
                turn += 1
            except (OSError, EOFError, asyncio.TimeoutError):
                self.stats['connectFailed'] += 1
                turn += 1
            wait = .2 if time.monotonic() - began > 5 else min(3, wait * 1.6)
            await asyncio.sleep(wait)

    async def connect(self, session, ident, device, server, name):
        s = socket.socket(socket.AF_INET6 if ':' in server[0] else socket.AF_INET, socket.SOCK_STREAM)
        writer = None
        try:
            if device:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, device.encode())
            await asyncio.get_running_loop().sock_connect(tune(s), server)
            reader, writer = await streams(s, **({'ssl': self.tls} if self.tls else {}))
            if self.tls and identity(writer.transport) != self.c['serverFingerprint']:
                raise Refused('WRONG_SERVER')
            writer.write(HELLO.pack(MAGIC, VERSION, RESUME if session.established else NEW, ident))
            magic, _, code = ANSWER.unpack(await reader.readexactly(ANSWER.size))
            if magic != MAGIC or code:
                raise Refused(CODES[code] if magic == MAGIC and code < len(CODES) else 'PROTOCOL')
            return Path(reader, writer, name)
        except BaseException:
            writer.transport.abort() if writer else s.close()
            raise


class Server(Node):
    def __init__(self, config):
        super().__init__('server', config)
        self.names = {x: name for name, xs in self.c['clients'].items() for x in xs}
        self.pending, self.gone = 0, collections.OrderedDict()  # sessions that ended: a late path must not start them anew

    def admit(self, s):
        # Before anybody has proved anything: few of them, and only for seconds.
        if self.pending >= self.c['pending']:
            self.stats['refused:PENDING'] += 1
            return s.close()
        self.pending += 1
        self.spawn(self.serve(s))

    async def serve(self, s):
        waiting, writer = True, None
        try:
            async with asyncio.timeout(HELLO_SECONDS):
                reader, writer = await streams(tune(s), server_side=True, **({'ssl': self.tls} if self.tls else {}))
                client = self.names.get(identity(writer.transport))
                if client is None:
                    self.stats['refused:CLIENT'] += 1
                    return
                magic, version, kind, ident = HELLO.unpack(await reader.readexactly(HELLO.size))
                if magic != MAGIC:
                    self.stats['refused:PROTOCOL'] += 1
                    return
                code = await self.join(client, version, kind, ident)
            writer.write(ANSWER.pack(MAGIC, VERSION, code))
            if code:
                self.stats[f'refused:{CODES[code]}'] += 1
                await writer.drain()
                return
            self.stats['pathsOpened'] += 1
            self.pending, waiting = self.pending - 1, False
            await self.sessions[client, ident].add(Path(reader, writer, str(writer.transport.get_extra_info('peername')[0])))
        except (OSError, EOFError, asyncio.TimeoutError, KeyError):
            self.stats['refused:HANDSHAKE'] += waiting
        finally:
            self.pending -= waiting
            writer.close() if writer else s.close()

    async def join(self, client, version, kind, ident):
        """0, or why this path gets no session. Two clients may use the same number: they never meet."""
        key = client, ident
        if version != VERSION:
            return CODES.index('VERSION')
        if isinstance(first := self.sessions.get(key), Starting):
            await first.done.wait()
        if key in self.sessions:
            return 0
        if kind != NEW or key in self.gone:
            return CODES.index('FINISHED' if self.gone.get(key, (0, ''))[1] == 'done' else 'UNKNOWN_SESSION')
        if self.draining:
            return CODES.index('CLOSING')
        if len(self.sessions) >= self.c['sessions'] or sum(c == client for c, _ in self.sessions) >= self.c['sessionsPerClient']:
            return CODES.index('FULL')
        self.sessions[key] = place = Starting()  # the next path of this session waits for the same connection
        try:
            app = await asyncio.wait_for(asyncio.open_connection(self.c['target']['host'], self.c['target']['port'], limit=4 * CHUNK), HELLO_SECONDS - 1)
        except (OSError, asyncio.TimeoutError):
            del self.sessions[key]
            place.done.set()
            return CODES.index('TARGET')
        self.sessions[key] = session = Session(*app, self.budget, self.stats, self.c, client)
        place.done.set()
        self.spawn(self.forget(key, session))
        return 0

    async def forget(self, key, session):
        await session.over.wait()
        del self.sessions[key]
        self.gone[key] = time.monotonic(), session.reason
        while self.gone and (len(self.gone) > 4096 or time.monotonic() - next(iter(self.gone.values()))[0] > 2 * self.c['orphanSeconds']):
            self.gone.popitem(last=False)


class Starting:
    """Stands for a session whose connection to the target is being made."""
    closed, paths, buffered, held, ready = False, (), 0, {}, ()

    def __init__(self):
        self.done = asyncio.Event()

    def close(self, _reason):
        pass


async def run(role, config):
    node = await (Client if role == 'client' else Server)(config).start()
    end = asyncio.Event()
    for name in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(name, end.set)
    print('HN_MULTIPATH_READY', role, node.port, flush=True)
    await end.wait()
    await node.drain()
    await node.stop()
    print('HN_MULTIPATH_STOPPED', json.dumps(node.status()), flush=True)


def main(argv):
    if len(argv) != 2 or argv[0] not in ('client', 'server', 'check'):
        sys.exit(__doc__)
    config = json.loads(File(argv[1]).read_text())
    if argv[0] == 'check':
        role = 'server' if 'clients' in config else 'client'
        check(role, config)
        print(f'{role}: OK')
        return
    asyncio.run(run(argv[0], config))


if __name__ == '__main__':
    main(sys.argv[1:])
