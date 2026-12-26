"""One stream over several paths: whole and in order whatever happens to a path. Loopback only."""
import hashlib
from pathlib import Path
import socket
import sys
import threading
import time
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hn_multipath as mp

KEY = b'0123456789abcdef0123456789abcdef'


class Line:
    """A line between client and server: at most so many bytes per second each way. It can freeze or be cut."""
    def __init__(self, target, rate):
        self.target, self.rate, self.frozen, self.socks, self.bytes = target, rate, False, [], 0
        self.listener = socket.create_server(('127.0.0.1', 0))
        self.address = self.listener.getsockname()
        threading.Thread(target=self.accept, daemon=True).start()

    def accept(self):
        while True:
            try:
                a, _ = self.listener.accept()
            except OSError:
                return
            b = socket.create_connection(self.target)
            for s in (a, b):
                s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 65536)
            self.socks += [a, b]
            for x, y in ((a, b), (b, a)):
                threading.Thread(target=self.carry, args=(x, y), daemon=True).start()

    def carry(self, a, b):
        due = time.monotonic()
        try:
            while data := a.recv(8192):
                while self.frozen:
                    time.sleep(.05)
                # Against the clock, since a short sleep may take 15 ms.
                due = max(due, time.monotonic() - .05) + len(data) / self.rate
                time.sleep(max(0, due - time.monotonic()))
                b.sendall(data)
                self.bytes += len(data)
        except OSError:
            pass
        for s in (a, b):
            s.close()

    def cut(self):
        for s in self.socks:
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


class Multipath(unittest.TestCase):
    def setUp(self):
        self.stop = []
        self.addCleanup(lambda: [x.close() for x in self.stop])
        self.origin = self.listen()
        threading.Thread(target=self.serve, daemon=True).start()
        self.entry, self.sessions = self.listen(), {}
        threading.Thread(target=self.quiet, args=(mp.server, self.entry, KEY, self.origin.getsockname(), self.sessions), daemon=True).start()

    @staticmethod
    def quiet(f, *args):
        try:
            f(*args)
        except OSError:  # the listener was closed at the end of the test
            pass

    def listen(self):
        s = socket.create_server(('127.0.0.1', 0))
        self.stop.append(s)
        return s

    def serve(self):
        """Origin: takes everything, then answers with the hash and as many bytes as were asked for."""
        def one(s):
            size, digest = int.from_bytes(mp.exactly(s, 8), 'big'), hashlib.sha256()
            while data := s.recv(65536):
                digest.update(data)
            s.sendall(digest.digest() + bytes(range(256)) * (size // 256))
            s.close()
        while True:
            try:
                s, _ = self.origin.accept()
            except OSError:
                return
            threading.Thread(target=self.quiet, args=(one, s), daemon=True).start()

    def run_stream(self, lines, up, down, during=lambda s: None, key=KEY):
        a, app = socket.socketpair()
        session, ident = mp.Session(app), b'%016d' % time.monotonic_ns()
        ident = ident[-16:]
        self.stop.append(session)
        for n, x in enumerate(lines):
            threading.Thread(target=self.quiet, args=(self.path, session, ident, key, x, f'p{n}'), daemon=True).start()
        payload = bytes(i * 7 % 251 for i in range(65536)) * (up // 65536)
        start = time.monotonic()
        threading.Thread(target=self.quiet, args=(lambda: (a.sendall(down.to_bytes(8, 'big') + payload), a.shutdown(socket.SHUT_WR)),), daemon=True).start()
        threading.Thread(target=self.quiet, args=(during, session), daemon=True).start()
        a.settimeout(40)
        got = mp.exactly(a, 32 + down)
        self.assertEqual(a.recv(1), b'')
        self.assertEqual(got[:32], hashlib.sha256(payload).digest())
        self.assertEqual(got[32:], bytes(range(256)) * (down // 256))
        return time.monotonic() - start, session

    @staticmethod
    def path(session, ident, key, line, name):
        while not session.closed:
            s = None
            try:
                s = mp.tune(socket.create_connection(line.address, 3))
                s.sendall(ident + mp.proof(key, mp.exactly(s, 16), ident))
                session.add(mp.Path(s, name))
            except OSError:
                if s:
                    s.close()
            time.sleep(.3)

    def lines(self, *rates):
        out = [Line(self.entry.getsockname(), r) for r in rates]
        self.stop += [x.listener for x in out]
        return out

    def test_three_lines_carry_more_than_the_best_one(self):
        size = 3 << 20
        alone, _ = self.run_stream(self.lines(600_000), size, 0)
        together, s = self.run_stream(self.lines(600_000, 400_000, 200_000), size, 0)
        self.assertLess(together, .8 * alone, (alone, together))
        self.assertTrue(all(s.carried[f'p{n}'] > size / 12 for n in range(3)), s.carried)
        self.assertGreater(s.carried['p0'], s.carried['p2'])

    def test_both_directions_and_half_close(self):
        self.run_stream(self.lines(5e6, 2e6), 1 << 20, 1 << 20)

    def test_cut_path_loses_nothing_and_returns(self):
        lines = self.lines(500_000, 500_000)

        def during(_s):
            for n in (0, 1, 0):
                time.sleep(1)
                lines[n].cut()
        _, s = self.run_stream(lines, 3 << 20, 0, during)
        self.assertGreater(s.resent, 0)

    def test_frozen_path_is_noticed(self):
        lines = self.lines(500_000, 500_000)

        def during(_s):
            time.sleep(1)
            lines[0].frozen = True
        took, s = self.run_stream(lines, 3 << 20, 0, during)
        self.assertGreater(s.resent, 0)
        self.assertLess(took, 25)

    def test_slow_reader_fills_no_memory(self):
        _, s = self.run_stream(self.lines(50e6), 0, 1 << 20)
        a, app = socket.socketpair()
        session, ident = mp.Session(app), b'slow-reader-0001'
        self.stop.append(session)
        line = self.lines(200e6)[0]
        threading.Thread(target=self.quiet, args=(self.path, session, ident, KEY, line, 'p'), daemon=True).start()
        a.sendall((64 << 20).to_bytes(8, 'big'))
        a.shutdown(socket.SHUT_WR)
        end, before = time.monotonic() + 30, -1
        while time.monotonic() < end and not (line.bytes > 1 << 20 and line.bytes - before < 100000):
            before = line.bytes
            time.sleep(1.5)
        time.sleep(mp.DEAD_SECONDS)
        held = sum(map(len, session.ready)) + sum(map(len, session.held.values()))
        self.assertGreater(line.bytes, 1 << 20, 'control: data came')
        self.assertLessEqual(held, mp.WINDOW + mp.CHUNK)
        self.assertLess(line.bytes, 3 * mp.WINDOW)
        self.assertTrue(session.paths, 'a slow reader is no dead path')

    def test_wrong_key_reaches_nothing(self):
        s = socket.create_connection(self.entry.getsockname())
        nonce = mp.exactly(s, 16)
        s.sendall(b'i' * 16 + mp.proof(b'x' * 32, nonce, b'i' * 16))
        s.settimeout(3)
        try:
            self.assertEqual(s.recv(1), b'')
        except ConnectionResetError:
            pass
        self.assertEqual(self.sessions, {})


if __name__ == '__main__':
    unittest.main(warnings='ignore')
