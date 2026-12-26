"""One stream over several paths: whole and in order whatever happens, and nobody gets in who should not. Loopback only;
all keys are made for the test and thrown away."""
import asyncio
import copy
import hashlib
import json
from pathlib import Path
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hn_multipath as mp

LOCAL = '127.0.0.1'


def port():
    with socket.create_server((LOCAL, 0)) as s:
        return s.getsockname()[1]


def certificates(d, *names):
    """A private authority and a certificate for each name. {name: fingerprint}"""
    run = lambda *a: subprocess.run(['openssl', *a], cwd=d, check=True, capture_output=True)
    (d / 'empty.cnf').write_text('[req]\ndistinguished_name=dn\n[dn]\n[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n[leaf]\nbasicConstraints=CA:FALSE\nauthorityKeyIdentifier=keyid\n')
    new = lambda name: ('req', '-config', 'empty.cnf', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', f'{name}.key', '-subj', f'/CN={name}')
    run(*new('ca'), '-x509', '-days', '2', '-extensions', 'ca', '-out', 'ca.crt')
    out = {}
    for name in names:
        run(*new(name), '-out', f'{name}.csr')
        run('x509', '-req', '-in', f'{name}.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', 'empty.cnf', '-extensions', 'leaf', '-out', f'{name}.crt')
        out[name] = hashlib.sha256(ssl.PEM_cert_to_DER_cert((d / f'{name}.crt').read_text())).hexdigest()
    return out


class Line:
    """A line between client and server: at most so many bytes per second each way. It can freeze, be cut, or be closed."""
    def __init__(self, target, rate, delay=0.0):
        self.target, self.rate, self.delay, self.frozen, self.closed, self.writers, self.bytes = target, rate, delay, False, False, [], 0

    async def start(self):
        self.server = await asyncio.start_server(self.accept, LOCAL, 0, limit=32768)
        self.port = self.server.sockets[0].getsockname()[1]
        return self

    async def accept(self, r, w):
        if self.closed:
            return w.close()
        try:
            r2, w2 = await asyncio.open_connection(LOCAL, self.target, limit=32768)
        except OSError:
            return w.close()
        self.writers += [w, w2]
        for x in (w, w2):
            x.transport.set_write_buffer_limits(high=16384)
            x.transport.get_extra_info('socket').setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 65536)
        await asyncio.gather(self.carry(r, w2), self.carry(r2, w))

    async def carry(self, r, w):
        due = time.monotonic()
        try:
            while data := await r.read(8192):
                while self.frozen:
                    await asyncio.sleep(.05)
                # Against the clock, since a short sleep may take 15 ms.
                due = max(due, time.monotonic() - .05) + len(data) / self.rate
                if (wait := due - time.monotonic()) > 0:
                    await asyncio.sleep(wait)
                w.write(data)
                self.bytes += len(data)
                await w.drain()
        except OSError:
            pass
        w.close()

    def cut(self):
        for w in self.writers:
            w.transport.abort()
        self.writers.clear()


@unittest.skipUnless(shutil.which('openssl'), 'needs openssl to make certificates')
class Base(unittest.IsolatedAsyncioTestCase):
    loop_factory = asyncio.SelectorEventLoop  # the loop of Linux, also when tried on Windows

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.dir = Path(cls.tmp.name)
        cls.prints = certificates(cls.dir, 'server', 'one', 'two', 'stranger')
        (cls.dir / 'other').mkdir()
        cls.other = certificates(cls.dir / 'other', 'one')

    async def asyncSetUp(self):
        self.taken = []
        self.origin = await asyncio.start_server(self.serve, LOCAL, 0)
        self.config = self.server_config()
        self.server = await mp.Server(self.config).start()
        self.nodes, self.lines_ = [self.server], []

    async def asyncTearDown(self):
        for n in self.nodes:
            await n.stop()
        for x in self.lines_:
            x.server.close()
            x.cut()
        self.origin.close()

    def tls(self, name, d=None):
        d = d or self.dir
        return {'security': 'tls', 'certificate': str(d / f'{name}.crt'), 'key': str(d / f'{name}.key'), 'authority': str(d / 'ca.crt')}

    def server_config(self, **kw):
        return {**self.tls('server'), 'listen': {'host': LOCAL, 'port': port()}, 'target': {'host': LOCAL, 'port': self.origin.sockets[0].getsockname()[1]},
                'clients': {'home': [self.prints['one']], 'cabin': [self.prints['two']]}, **kw}

    def client_config(self, ports, name='one', **kw):
        return {**self.tls(name), 'listen': {'host': LOCAL, 'port': port()}, 'serverFingerprint': self.prints['server'],
                'paths': [{'device': None, 'servers': [{'host': LOCAL, 'port': x} for x in (p if isinstance(p, list) else [p])]} for p in ports], **kw}

    async def client(self, ports, name='one', **kw):
        c = await mp.Client(self.client_config(ports, name, **kw)).start()
        self.nodes.append(c)
        return c

    async def lines(self, *rates, delay=0.0):
        out = [await Line(self.config['listen']['port'], r, delay).start() for r in rates]
        self.lines_ += out
        return out

    async def serve(self, r, w):
        """Origin: takes everything, then answers with the hash and as many bytes as were asked for."""
        self.taken.append(w)
        try:
            size, digest = int.from_bytes(await r.readexactly(8), 'big'), hashlib.sha256()
            while data := await r.read(65536):
                digest.update(data)
            w.write(digest.digest())
            for _ in range(0, size, 65536):
                w.write(bytes(range(256)) * 256)
                await w.drain()
        except (OSError, EOFError):
            pass
        w.close()

    async def stream(self, client, up=0, down=0, during=None):
        """Seconds for one application connection whose content is checked byte by byte (by hash upwards)."""
        payload = bytes(i * 7 % 251 for i in range(65536)) * (up // 65536)
        start = time.monotonic()
        r, w = await asyncio.open_connection(LOCAL, client.port)

        async def send():
            w.write(down.to_bytes(8, 'big') + payload)
            w.write_eof()
        jobs = [asyncio.ensure_future(send()), *([asyncio.ensure_future(during())] if during else [])]
        got = await asyncio.wait_for(r.read(-1) if not down else self.all(r), 60)
        await asyncio.gather(*jobs)
        w.close()
        self.assertEqual(got[:32], hashlib.sha256(payload).digest())
        self.assertEqual(hashlib.sha256(got[32:]).digest(), hashlib.sha256(bytes(range(256)) * (down // 256)).digest())
        return time.monotonic() - start

    @staticmethod
    async def all(r):
        out = bytearray()
        while data := await r.read(65536):
            out += data
        return bytes(out)

    async def ended(self, r):
        """Whether the other end hung up without a word."""
        try:
            return await asyncio.wait_for(r.read(99), 8) == b''
        except OSError:
            return True

    def session(self, client):
        return next(iter(client.sessions.values()))


class Streams(Base):
    async def test_three_lines_carry_more_than_the_best_one(self):
        size = 3 << 20
        best, seen = await self.client([x.port for x in await self.lines(600_000)]), {}
        alone = await self.stream(best, size)
        three = await self.lines(600_000, 400_000, 200_000)
        client = await self.client([x.port for x in three])

        async def look():
            await asyncio.sleep(1)
            s = self.session(client)
            await s.over.wait()
            seen.update(s.carried)
        together = await self.stream(client, size, 0, look)
        self.assertLess(together, .8 * alone, (alone, together))
        self.assertTrue(all(seen[str(n)] > size / 12 for n in range(3)), seen)
        self.assertGreater(seen['0'], seen['2'])

    async def test_both_directions_and_half_close(self):
        await self.stream(await self.client([x.port for x in await self.lines(5e6, 2e6)]), 1 << 20, 1 << 20)

    async def test_cut_paths_lose_nothing_and_return(self):
        lines = await self.lines(500_000, 500_000, 500_000)
        client = await self.client([x.port for x in lines])

        async def during():
            for these in ((0,), (1,), (0, 2), (0, 1, 2)):
                await asyncio.sleep(.8)
                for n in these:
                    lines[n].cut()
        await self.stream(client, 4 << 20, 0, during)
        self.assertGreater(client.stats['resentBytes'], 0)
        self.assertGreater(client.stats['pathsOpened'], 5)

    async def test_frozen_path_stalls_nobody(self):
        lines = await self.lines(500_000, 500_000)
        client = await self.client([x.port for x in lines])
        gaps, last = [], [None]

        async def during():
            await asyncio.sleep(1)
            while len(self.session(client).paths) < 2:  # on a busy machine they need longer
                await asyncio.sleep(.05)
            lines[0].frozen = True
            last[0], got = time.monotonic(), self.server.stats['deliveredBytes']
            while client.sessions:
                await asyncio.sleep(.05)
                if self.server.stats['deliveredBytes'] != got:
                    gaps.append(time.monotonic() - last[0])
                    last[0], got = time.monotonic(), self.server.stats['deliveredBytes']
        await self.stream(client, 3 << 20, 0, during)
        self.assertGreater(client.stats['pathsStalled'], 0)
        self.assertLess(max(gaps), 2.5, 'long before the path counts as dead')

    async def test_lost_confirmation_at_a_full_window(self):
        """A path died with the confirmation of a full window on it: nothing is left to send that could bring another."""
        client = await self.client([x.port for x in await self.lines(5e6)])
        real, lost, start = mp.Session.next_frame, [], time.monotonic()

        def next_frame(session, path):
            frame = real(session, path)
            if frame and frame[0] == b'A' and session.owner and time.monotonic() - start < .7:
                lost.append(frame[1])
                return real(session, path)
            return frame
        with mock.patch.object(mp.Session, 'next_frame', next_frame):
            seconds = await asyncio.wait_for(self.stream(client, 1 << 20), 15)
        self.assertEqual(max(lost), mp.LEAST_WINDOW, 'control: the window was full')
        self.assertLess(seconds, 5)

    async def test_slow_reader_fills_no_memory(self):
        line, = await self.lines(200e6)
        client = await self.client([line.port])
        s = socket.create_connection((LOCAL, client.port))
        s.sendall((64 << 20).to_bytes(8, 'big'))
        s.shutdown(socket.SHUT_WR)
        await asyncio.sleep(mp.DEAD_SECONDS + 2)
        session, before = self.session(client), line.bytes
        await asyncio.sleep(1)
        held = sum(map(len, session.ready)) + sum(map(len, session.held.values()))
        self.assertGreater(line.bytes, 1 << 20, 'control: data came')
        self.assertLessEqual(held, mp.WINDOW + mp.CHUNK)
        self.assertLess(line.bytes - before, 100_000)
        self.assertTrue(session.paths, 'a slow reader is no dead path')
        self.assertLessEqual(self.server.stats['largestSendBuffer'], mp.WINDOW + mp.CHUNK)
        s.close()

    async def test_another_address_or_port_of_the_server(self):
        first, second = await self.lines(500_000, 500_000)
        client = await self.client([[first.port, second.port]])

        async def during():
            await asyncio.sleep(.7)
            first.closed = True
            first.cut()
        await self.stream(client, 2 << 20, 0, during)
        self.assertGreater(second.bytes, 500_000)

    async def test_long_use_leaves_nothing_behind(self):
        client = await self.client([x.port for x in await self.lines(20e6, 20e6)])
        for _ in range(5):
            await asyncio.gather(*(self.stream(client, 65536, 65536) for _ in range(8)))
        await asyncio.sleep(1.2)
        self.assertEqual((client.status()['sessions'], self.server.status()['sessions'], client.budget.sessions, self.server.budget.sessions), (0, 0, 0, 0))
        self.assertEqual(client.stats['closed:done'], 40, client.stats)
        self.assertLessEqual(len(self.server.tasks), 1 + self.server.pending)


class Servers(Base):
    async def test_restart_of_the_server_is_told_at_once(self):
        line, = await self.lines(300_000)
        client = await self.client([line.port])
        r, w = await asyncio.open_connection(LOCAL, client.port)
        w.write((1 << 20).to_bytes(8, 'big') + b'x' * 100_000)
        await asyncio.sleep(1)
        await self.server.stop()
        for t in list(self.taken):
            t.transport.abort()
        self.server = await mp.Server(self.config).start()
        self.nodes[0] = self.server
        start = time.monotonic()
        with self.assertRaises(OSError):
            await asyncio.wait_for(r.readexactly(1 << 20), 20)
        self.assertLess(time.monotonic() - start, 8)
        await asyncio.wait_for(self.stream(client, 65536), 10)  # the next connection works without touching the client
        w.close()

    async def test_drain_finishes_what_runs_and_takes_nothing_new(self):
        client = await self.client([x.port for x in await self.lines(400_000)])
        running = asyncio.ensure_future(self.stream(client, 1 << 20))
        await asyncio.sleep(.8)
        draining = asyncio.ensure_future(self.server.drain())
        await asyncio.sleep(.1)
        r, w = await asyncio.open_connection(LOCAL, client.port)
        await asyncio.sleep(1)
        self.assertGreater(client.stats['refused:CLOSING'], 0)
        self.assertEqual(self.server.status()['sessions'], 1)
        await running
        await asyncio.wait_for(draining, 5)
        w.close()

    async def test_limits_per_client_and_for_all(self):
        self.server.c.update(sessions=3, sessionsPerClient=2)
        line, = await self.lines(20e6)
        one, two = await self.client([line.port]), await self.client([line.port], 'two')
        held = [await asyncio.open_connection(LOCAL, c.port) for c in (one, one, one, two, two)]
        await asyncio.sleep(1.5)
        self.assertEqual(sorted(c for c, _ in self.server.sessions), ['cabin', 'home', 'home'])
        self.assertGreater(self.server.stats['refused:FULL'], 1)
        for _, w in held:
            w.close()

    async def test_application_that_vanishes_leaves_no_session(self):
        client = await self.client([x.port for x in await self.lines(20e6)])
        _, w = await asyncio.open_connection(LOCAL, client.port)
        w.write((1 << 20).to_bytes(8, 'big') + b'x' * 65536)
        while not self.server.stats['deliveredBytes']:
            await asyncio.sleep(.05)
        session, = self.server.sessions.values()
        session.writer.transport.abort()
        await asyncio.sleep(.1)  # its socket is closed now
        session.close('application')
        await asyncio.sleep(1)
        self.assertEqual((self.server.sessions, self.server.budget.sessions, client.sessions), ({}, 0, {}))
        w.close()

    async def test_memory_is_shared_by_all_sessions(self):
        b = mp.Budget(64)
        b.sessions = 4
        self.assertEqual(b.window(), mp.WINDOW)
        b.sessions = 64
        self.assertEqual(b.window(), 512 << 10)

    async def test_target_that_refuses(self):
        self.origin.close()
        await self.origin.wait_closed()
        client = await self.client([x.port for x in await self.lines(1e6)], orphanSeconds=6)
        r, w = await asyncio.open_connection(LOCAL, client.port)
        with self.assertRaises(OSError):
            await asyncio.wait_for(r.readexactly(1), 15)
        self.assertGreater(self.server.stats['refused:TARGET'], 0)
        await asyncio.sleep(mp.HELLO_SECONDS)  # the last attempt may still be under way
        self.assertEqual(self.server.sessions, {})

    async def test_status_is_local_and_names_no_secret(self):
        c = self.server_config(status={'host': LOCAL, 'port': port()})
        node = await mp.Server(c).start()
        self.nodes.append(node)
        r, w = await asyncio.open_connection(LOCAL, c['status']['port'])
        text = (await r.read()).decode()
        w.close()
        self.assertEqual(json.loads(text)['role'], 'server')
        self.assertFalse([x for x in (*self.prints.values(), str(self.dir)) if x in text])


class Strangers(Base):
    async def raw(self, tls=None):
        kw = {'ssl': tls, 'server_hostname': ''} if tls else {}
        return await asyncio.wait_for(asyncio.open_connection(LOCAL, self.server.port, **kw), 5)

    def hello(self, version=mp.VERSION, kind=mp.NEW, ident=b'i' * 16, magic=mp.MAGIC):
        return mp.HELLO.pack(magic, version, kind, ident)

    def context(self, name, d=None):
        return mp.context('client', self.tls(name, d))

    async def test_who_is_not_let_in(self):
        plain, nobody = await self.raw(), ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        plain[1].write(self.hello())
        self.assertTrue(await self.ended(plain[0]), 'no TLS')
        nobody.check_hostname, nobody.verify_mode = False, ssl.CERT_NONE
        foreign = self.context('one', self.dir / 'other')
        foreign.verify_mode = ssl.CERT_NONE
        old = self.context('one')
        old.minimum_version, old.maximum_version = ssl.TLSVersion.TLSv1_2, ssl.TLSVersion.TLSv1_2
        for name, tls in (('no certificate', nobody), ('another authority', foreign), ('right authority, unknown client', self.context('stranger')), ('TLS 1.2', old)):
            with self.subTest(name):
                try:
                    r, w = await self.raw(tls)
                    w.write(self.hello())
                    self.assertTrue(await self.ended(r))
                    w.close()
                except OSError:
                    pass
        self.assertEqual((self.server.sessions, self.taken), ({}, []), 'the target never heard of any of them')
        self.assertEqual(self.server.stats['refused:CLIENT'], 1)

    async def test_false_server_gets_no_data(self):
        c = self.server_config(**self.tls('stranger'))
        false = await mp.Server(c).start()  # of the same authority, but not the one that was agreed on
        self.nodes.append(false)
        client = await self.client([c['listen']['port']], orphanSeconds=2)
        r, w = await asyncio.open_connection(LOCAL, client.port)
        w.write(b'secret')
        self.assertTrue(await self.ended(r))
        self.assertGreater(client.stats['refused:WRONG_SERVER'], 0)
        self.assertEqual((false.sessions, self.taken), ({}, []))

    async def test_version_and_session_are_checked(self):
        for name, kw, code in (('version', {'version': 9}, 'VERSION'), ('resume of nothing', {'kind': mp.RESUME}, 'UNKNOWN_SESSION')):
            with self.subTest(name):
                r, w = await self.raw(self.context('one'))
                w.write(self.hello(**kw))
                self.assertEqual(mp.ANSWER.unpack(await r.readexactly(mp.ANSWER.size)), (mp.MAGIC, mp.VERSION, mp.CODES.index(code)))
                w.close()

    async def test_a_client_never_meets_the_session_of_another(self):
        same = []
        for name in ('one', 'two'):
            r, w = await self.raw(self.context(name))
            w.write(self.hello())
            self.assertEqual((await r.readexactly(mp.ANSWER.size))[-1], 0)
            same.append(w)
        self.assertEqual(len(self.server.sessions), 2, 'the same number, two sessions')
        r, w = await self.raw(self.context('two'))
        w.write(self.hello(kind=mp.RESUME, ident=b'j' * 16))
        self.assertEqual((await r.readexactly(mp.ANSWER.size))[-1], mp.CODES.index('UNKNOWN_SESSION'))
        for x in (*same, w):
            x.close()

    async def test_recorded_bytes_open_nothing(self):
        # Everything a client sent once, sent again: TLS 1.3 asks for something new each time.
        line, = await self.lines(20e6)
        sent, carry = bytearray(), line.carry

        async def listen(r, w):
            if not sent and w is line.writers[1]:
                async def tee(n, read=r.read):
                    data = await read(n)
                    sent.extend(data)
                    return data
                r.read = tee
            await carry(r, w)
        line.carry = listen
        await self.stream(await self.client([line.port]), 65536)
        count = self.server.stats['sessionsOpened']
        self.assertGreater(len(sent), 65536, 'control: something was recorded')
        r, w = await self.raw()
        w.write(bytes(sent))
        await self.ended_after_noise(r)
        self.assertEqual((self.server.stats['sessionsOpened'], len(self.taken)), (count, 1))

    async def ended_after_noise(self, r):
        try:
            while await asyncio.wait_for(r.read(65536), 8):
                pass
        except OSError:
            pass

    async def test_frames_that_no_client_of_ours_sends(self):
        head, big = mp.HEAD.pack, bytes(mp.CHUNK)
        for name, frame in (('too long', head(b'D', 0, 1 << 30)), ('outside the window', head(b'D', 1 << 40, 4) + b'abcd'), ('unknown', head(b'?', 0, 0)), ('empty', head(b'D', 0, 0)),
                            ('no window', head(b'A', 0, 0)), ('beyond the edge', b''.join(head(b'D', mp.CHUNK * (1 + n), mp.CHUNK) + big for n in range(9)))):
            with self.subTest(name):
                before = self.server.stats['violations']
                r, w = await self.raw(self.context('one'))
                w.write(self.hello(ident=name.encode().ljust(16)[:16]))
                await r.readexactly(mp.ANSWER.size)
                w.write(frame)
                await self.ended_after_noise(r)
                self.assertEqual(self.server.stats['violations'], before + 1)
                w.close()
        held = sum(len(d) for s in self.server.sessions.values() for d in s.held.values())
        self.assertLessEqual(held, mp.LEAST_WINDOW)

    async def test_silent_strangers_are_few_and_short(self):
        self.server.c['pending'] = 4
        mute = [await self.raw() for _ in range(12)]
        await asyncio.sleep(.5)
        self.assertLessEqual(self.server.pending, 4)
        self.assertEqual(self.server.stats['refused:PENDING'], 8)
        for r, _ in mute:
            self.assertTrue(await self.ended(r))
        self.assertEqual(self.server.pending, 0)
        await self.stream(await self.client([x.port for x in await self.lines(20e6)]), 65536)


class Tunnel(Base):
    def server_config(self, **kw):
        c = super().server_config(**{**kw, 'security': 'tunnel', 'clients': {'home': [LOCAL]}})
        return {k: v for k, v in c.items() if k not in ('certificate', 'key', 'authority')}

    def client_config(self, ports, name='one', **kw):
        c = super().client_config(ports, name, **{**kw, 'security': 'tunnel'})
        return {k: v for k, v in c.items() if k not in ('certificate', 'key', 'authority', 'serverFingerprint')}

    async def test_the_address_inside_the_tunnel_decides(self):
        client = await self.client([x.port for x in await self.lines(20e6)])
        await self.stream(client, 65536, 65536)
        self.server.names = {'10.9.9.9': 'home'}
        r, w = await self.raw_hello()
        self.assertTrue(await self.ended(r))
        self.assertEqual(self.server.stats['refused:CLIENT'], 1)

    async def raw_hello(self):
        r, w = await asyncio.open_connection(LOCAL, self.server.port)
        w.write(mp.HELLO.pack(mp.MAGIC, mp.VERSION, mp.NEW, b'i' * 16))
        return r, w


class Configuration(Base):
    async def test_what_is_refused(self):
        s, c = self.server_config(), self.client_config([4000])
        self.assertEqual(mp.check('server', s)['sessions'], 256)
        mp.check('client', c)
        for role, code, change in (
                ('server', 'INVALID_SECURITY', {'security': 'none'}), ('server', 'INVALID_CONFIG', {'sesions': 5}), ('server', 'INVALID_LIMIT', {'sessions': 0}), ('server', 'INVALID_LIMIT', {'memoryMiB': True}),
                ('server', 'INVALID_CLIENTS', {'clients': {}}), ('server', 'INVALID_CLIENTS', {'clients': {'a': ['zz']}}), ('server', 'INVALID_CLIENTS', {'clients': {'a': [self.prints['one']], 'b': [self.prints['one']]}}),
                ('server', 'INVALID_TARGET', {'target': {'host': 'name.example', 'port': 1}}), ('server', 'STATUS_NOT_LOCAL', {'status': {'host': '0.0.0.0', 'port': 5}}),
                ('client', 'LISTEN_NOT_LOCAL', {'listen': {'host': '0.0.0.0', 'port': 5}}), ('client', 'INVALID_PATHS', {'paths': []}), ('client', 'INVALID_CERTIFICATE', {'serverFingerprint': 'x'}),
                ('client', 'INVALID_PATHS', {'paths': [{'device': 'a b', 'servers': [{'host': LOCAL, 'port': 5}]}]})):
            with self.subTest(code=code, change=change), self.assertRaisesRegex(ValueError, f'^{code}$'):
                mp.check(role, {**copy.deepcopy(s if role == 'server' else c), **change})
        for host in ('0.0.0.0', '8.8.8.8'):
            t = {k: v for k, v in s.items() if k not in ('certificate', 'key', 'authority')}
            with self.subTest(host=host), self.assertRaisesRegex(ValueError, '^TUNNEL_ADDRESS_NEEDED$'):
                mp.check('server', {**t, 'security': 'tunnel', 'clients': {'a': ['10.0.0.2']}, 'listen': {'host': host, 'port': 5}})


del Base

if __name__ == '__main__':
    unittest.main(warnings='ignore')
