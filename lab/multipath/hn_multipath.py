"""Proof of concept: one TCP connection over several uplinks at once, without MPTCP in the kernel.

    client  HN_MULTIPATH_KEY=... hn_multipath.py client LISTEN_PORT SERVER PORT DEVICE [DEVICE...]
    server  HN_MULTIPATH_KEY=... hn_multipath.py server LISTEN_ADDR PORT TARGET TARGET_PORT

Both ends are needed: the server joins the parts again. Per connection there is one TCP path per device. Data is
cut into numbered chunks; a path takes the next one while little of its own is still on the way, so a faster line
carries more. Chunks of a lost path go out again on the others, and a path that returns joins in.
It authenticates paths but encrypts nothing: it is meant to carry a tunnel that is already encrypted, such as
VLESS over REALITY. LAB_ONLY; not part of the gateway package."""
import collections
import hashlib
import hmac
import os
import socket
import struct
import sys
import threading
import time

CHUNK, WINDOW, SNDBUF = 16384, 4 << 20, 131072
PING_SECONDS, DEAD_SECONDS, LATE_SECONDS, ORPHAN_SECONDS = 1, 5, .3, 30
HEAD = struct.Struct('!cQI')  # type, offset, length
SESSIONS = 256


def exactly(s, n):
    out = bytearray()
    while len(out) < n:
        part = s.recv(n - len(out))
        if not part:
            raise ConnectionError('closed')
        out += part
    return bytes(out)


def tune(s):
    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, SNDBUF)
    s.settimeout(DEAD_SECONDS)
    return s


class Path:
    def __init__(self, sock, name):
        self.sock, self.name, self.alive, self.ping = sock, name, True, 0.0
        self.got, self.told = 0, 0                         # from the peer over this path, and what it knows of that
        self.sent, self.arrived, self.marks = 0, 0, collections.deque()
        self.rate, self.rtt, self.since = 0.0, 1.0, time.monotonic()

    def confirm(self, total):
        now, new = time.monotonic(), total - self.arrived
        self.rate += .3 * (new / max(.001, now - self.since) - self.rate)
        self.arrived, self.since = total, now
        while self.marks and self.marks[0][0] <= total:
            self.rtt = min(self.rtt, now - self.marks.popleft()[1])

    def free(self):
        """Is there room for more? What waits in front of a slow line would hold up everything behind it."""
        return self.sent - self.arrived < 4 * CHUNK + self.rate * max(.2, 1.5 * self.rtt)

    def count(self, size):
        self.sent += size
        self.marks.append((self.sent, time.monotonic()))


class Session:
    """One application connection. The same code runs at both ends."""
    def __init__(self, app):
        self.app, self.cond, self.paths, self.orphan = app, threading.Condition(), [], time.monotonic()
        self.queue, self.unacked, self.read, self.eof = collections.deque(), {}, 0, None  # towards the peer
        self.expect, self.held, self.end, self.ack_due = 0, {}, None, False               # from the peer
        self.ready, self.given = collections.deque(), 0                                   # in order, for the application
        self.in_done = self.peer_done = self.closed = self.told = False
        self.usual = LATE_SECONDS  # seconds from sending a chunk to its confirmation, smoothed
        self.carried, self.resent = collections.Counter(), 0
        app.settimeout(None)
        for run in (self.pump, self.deliver):
            threading.Thread(target=run, daemon=True).start()

    def close(self):
        with self.cond:
            if self.closed:
                return
            self.closed = True
            self.cond.notify_all()
        for s in [self.app, *(p.sock for p in self.paths)]:
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            s.close()

    def pump(self):
        """Application to queue, at most WINDOW bytes ahead of what the peer has confirmed."""
        try:
            while True:
                with self.cond:
                    self.cond.wait_for(lambda: self.closed or sum(len(x[0]) for x in self.unacked.values()) + sum(len(d) for _, d in self.queue) < WINDOW)
                    if self.closed:
                        return
                data = self.app.recv(CHUNK)
                with self.cond:
                    if not data:
                        self.eof = self.read
                        self.cond.notify_all()
                        return
                    self.queue.append((self.read, data))
                    self.read += len(data)
                    self.cond.notify_all()
        except OSError:
            self.close()

    def deliver(self):
        """In order to the application. Only what it has taken is confirmed, so a slow reader slows the sender."""
        try:
            while True:
                with self.cond:
                    self.cond.wait_for(lambda: self.closed or self.ready or self.end == self.given)
                    if self.closed:
                        return
                    if not self.ready:
                        self.app.shutdown(socket.SHUT_WR)
                        self.in_done = self.ack_due = True
                        self.cond.notify_all()
                        return
                    data = self.ready.popleft()
                self.app.sendall(data)
                with self.cond:
                    self.given += len(data)
                    self.ack_due = True
                    self.cond.notify_all()
        except OSError:
            self.close()

    def add(self, path):
        """Serve one path until it dies. Runs in the caller's thread."""
        with self.cond:
            if self.closed:
                return
            self.paths.append(path)
        threading.Thread(target=self.writer, args=(path,), daemon=True).start()
        try:
            while not self.closed:
                kind, offset, size = HEAD.unpack(exactly(path.sock, HEAD.size))
                if size > CHUNK:
                    raise ConnectionError('frame too long')
                self.receive(path, kind, offset, exactly(path.sock, size))
        except OSError:
            pass
        self.lose(path)

    def lose(self, path):
        with self.cond:
            if path.alive:
                path.alive = False
                self.paths.remove(path)
                again = sorted((o, x[0]) for o, x in self.unacked.items() if x[1] is path)
                for o, _ in again:
                    del self.unacked[o]
                self.queue.extendleft(reversed(again))
                self.resent += len(again)
                self.orphan = time.monotonic()
                self.cond.notify_all()
        path.sock.close()

    def receive(self, path, kind, offset, data):
        with self.cond:
            path.got += len(data)
            if kind == b'C':
                path.confirm(offset)
            elif kind == b'A':
                for o in [o for o, x in self.unacked.items() if o + len(x[0]) <= offset]:
                    self.usual = .95 * self.usual + .05 * (time.monotonic() - self.unacked.pop(o)[2])
                # Also what waits to be sent again although it has arrived meanwhile.
                self.queue = collections.deque(x for x in self.queue if x[0] + len(x[1]) > offset)
                self.peer_done = self.peer_done or self.eof is not None and offset == self.eof + 1
            elif kind == b'D':
                self.ack_due = True  # a repeated chunk means that a confirmation got lost
                if self.expect <= offset <= self.given + WINDOW:
                    self.held[offset] = data
            elif kind == b'F':
                self.end, self.ack_due = offset, True
            while self.expect in self.held:
                self.ready.append(self.held.pop(self.expect))
                self.expect += len(self.ready[-1])
            self.cond.notify_all()

    def next_frame(self, path):
        """What this path should send now, or None. An answer goes before data."""
        now = time.monotonic()
        if self.ack_due:
            self.ack_due = False
            return b'A', self.given + self.in_done, b''
        if path.got - path.told >= 2 * CHUNK:
            path.told = path.got
            return b'C', path.got, b''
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
                return b'D', offset, row[0]
        due, last = now - path.ping >= PING_SECONDS, self.eof is not None and not self.unacked and not self.peer_done
        if due or last and not self.told:
            path.ping = now
            self.told = last  # at once, and again with every ping until it is confirmed
            return (b'F', self.eof, b'') if last else (b'P', 0, b'')
        return None

    def writer(self, path):
        try:
            while True:
                with self.cond:
                    frame = self.next_frame(path)
                    while frame is None and path.alive and not self.closed:
                        self.cond.wait(.2)
                        frame = self.next_frame(path)
                    if self.closed or not path.alive:
                        return
                    finished = self.in_done and self.peer_done
                kind, offset, data = frame
                path.sock.sendall(HEAD.pack(kind, offset, len(data)) + data)
                self.carried[path.name] += len(data)
                if finished:
                    # One more round for the last confirmations.
                    time.sleep(.3)
                    self.close()
                    return
        except OSError:
            self.lose(path)


def proof(key, nonce, ident):
    return hmac.new(key, b'hn-multipath-1' + nonce + ident, hashlib.sha256).digest()


def client_path(session, ident, key, server, device, stop=lambda: False):
    """Keep one path of a session alive through this device."""
    while not session.closed and not stop():
        s = None
        try:
            s = socket.socket(socket.AF_INET6 if ':' in server[0] else socket.AF_INET, socket.SOCK_STREAM)
            if device:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, device.encode())
            tune(s).connect(server)
            s.sendall(ident + proof(key, exactly(s, 16), ident))
            session.add(Path(s, device))
        except OSError:
            if s:
                s.close()
        time.sleep(1)
        if not session.paths and time.monotonic() - session.orphan > ORPHAN_SECONDS:
            session.close()


def client(listener, key, server, devices, seen=None):
    while True:
        app, _ = listener.accept()
        session, ident = Session(app), os.urandom(16)
        if seen is not None:
            seen.append(session)
        for d in devices:
            threading.Thread(target=client_path, args=(session, ident, key, server, d), daemon=True).start()


def server(listener, key, target, sessions=None):
    sessions, lock = {} if sessions is None else sessions, threading.Lock()

    def serve(s):
        try:
            nonce = os.urandom(16)
            tune(s).sendall(nonce)
            ident, mac = exactly(s, 16), exactly(s, 32)
            if not hmac.compare_digest(mac, proof(key, nonce, ident)):
                raise ConnectionError('refused')
            with lock:
                for k in [k for k, x in sessions.items() if not x.closed and not x.paths and time.monotonic() - x.orphan > ORPHAN_SECONDS]:
                    sessions[k].close()
                for k in [k for k, x in sessions.items() if x.closed and time.monotonic() - x.orphan > ORPHAN_SECONDS]:
                    del sessions[k]
                if ident not in sessions:
                    if len(sessions) >= SESSIONS:
                        raise ConnectionError('full')
                    sessions[ident] = Session(socket.create_connection(target, 5))
                session = sessions[ident]
            session.add(Path(s, s.getpeername()[0]))
        except OSError:
            s.close()
    while True:
        s, _ = listener.accept()
        threading.Thread(target=serve, args=(s,), daemon=True).start()


def main(argv):
    key = os.environ.get('HN_MULTIPATH_KEY', '').encode()
    if len(key) < 32:
        sys.exit('HN_MULTIPATH_KEY needs at least 32 characters')
    if len(argv) >= 5 and argv[0] == 'client':
        client(socket.create_server(('127.0.0.1', int(argv[1]))), key, (argv[2], int(argv[3])), argv[4:])
    elif len(argv) == 5 and argv[0] == 'server':
        server(socket.create_server((argv[1], int(argv[2])), family=socket.AF_INET6 if ':' in argv[1] else socket.AF_INET), key, (argv[3], int(argv[4])))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
