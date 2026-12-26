"""What does the Python transport cost? CPU, memory and context switches of both ends at fixed rates. Linux only.

    python3 bench.py [seconds per row] [directory with certificates, where there is no openssl program]

Three paths over loopback without a limit, so nothing but the programs is measured. CPU is that of one core of this
machine; it says nothing about a modem, except that a slower core needs more of itself for the same rate."""
import hashlib
import json
import os
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile
import time

from test_multipath import certificates

HERE, RATES = Path(__file__).resolve().parent, (10, 20, 50, 100, 200, 0)
SOURCE = '''import socket,sys,time
l=socket.create_server(('127.0.0.1',int(sys.argv[1])))
while True:
 s,_=l.accept();rate=int(s.recv(9));b=bytes(range(256))*64;start=time.monotonic();n=0
 try:
  while True:
   s.sendall(b);n+=len(b)
   if rate:time.sleep(max(0,start+n*8/rate/1e6-time.monotonic()))
 except OSError:s.close()
'''


def port():
    with socket.create_server(('127.0.0.1', 0)) as s:
        return s.getsockname()[1]


def cost(pid):
    f = Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()
    status = dict(x.split(':', 1) for x in Path(f'/proc/{pid}/status').read_text().splitlines())
    switches = sum(int(status[k]) for k in ('voluntary_ctxt_switches', 'nonvoluntary_ctxt_switches'))
    return (int(f[11]) + int(f[12])) / os.sysconf('SC_CLK_TCK'), switches, int(status['VmHWM'].split()[0])


def counters(p):
    with socket.create_connection(('127.0.0.1', p), 5) as s:
        return json.loads(s.makefile().read())


def row(security, rate, seconds, d, prints):
    source, listen, entry, status = port(), port(), port(), (port(), port())
    tls = lambda n: {'security': 'tls', 'certificate': f'{d}/{n}.crt', 'key': f'{d}/{n}.key', 'authority': f'{d}/ca.crt'} if security == 'tls' else {'security': 'tunnel'}
    at = lambda p: {'host': '127.0.0.1', 'port': p}
    configs = {'server': {**tls('server'), 'listen': at(listen), 'target': at(source), 'clients': {'a': [prints['one'] if security == 'tls' else '127.0.0.1']}, 'status': at(status[0])},
               'client': {**tls('one'), 'listen': at(entry), 'paths': [{'device': None, 'servers': [at(listen)]}] * 3, 'status': at(status[1]), **({'serverFingerprint': prints['server']} if security == 'tls' else {})}}
    run = [subprocess.Popen([sys.executable, '-c', SOURCE, str(source)])]
    try:
        nodes = {}
        for role, c in configs.items():
            (d / f'{role}.json').write_text(json.dumps(c))
            nodes[role] = subprocess.Popen([sys.executable, '-u', HERE / 'hn_multipath.py', role, d / f'{role}.json'], stdout=subprocess.PIPE, text=True)
            run.append(nodes[role])
            assert nodes[role].stdout.readline().startswith('HN_MULTIPATH_READY')
        with socket.create_connection(('127.0.0.1', entry)) as s:
            s.sendall(str(rate).encode())
            got, buffer = 0, bytearray(1 << 18)
            begin = time.monotonic() + 1.5  # the start is not what we ask for
            while time.monotonic() < begin:
                s.recv_into(buffer)
            before, start = {r: cost(p.pid) for r, p in nodes.items()}, time.monotonic()
            while time.monotonic() - start < seconds:
                got += s.recv_into(buffer)
            took, after = time.monotonic() - start, {r: cost(p.pid) for r, p in nodes.items()}
            seen = {'server': counters(status[0]), 'client': counters(status[1])}
        mbit = got * 8 / took / 1e6
        out = {'security': security, 'wantedMbit': rate or 'all', 'mbit': round(mbit, 1), 'resentBytes': seen['server']['counters'].get('resentBytes', 0),
               'largestSendBufferKiB': seen['server']['counters'].get('largestSendBuffer', 0) >> 10, 'largestReorderChunks': seen['client']['counters'].get('largestReorder', 0)}
        for r in nodes:
            used = after[r][0] - before[r][0]
            out[r] = {'cpuPercentOfOneCore': round(100 * used / took), 'cpuMsPerMbit': round(1000 * used / (mbit * took), 2), 'peakRssMiB': round(after[r][2] / 1024, 1), 'switchesPerSecond': round((after[r][1] - before[r][1]) / took)}
        return out
    finally:
        for p in run:
            p.kill()
            p.wait()


def main():
    seconds = float((sys.argv[1:] or ['5'])[0])
    with tempfile.TemporaryDirectory() as t:
        d = Path(t)
        if sys.argv[2:]:
            for f in Path(sys.argv[2]).iterdir():
                (d / f.name).write_bytes(f.read_bytes())
            prints = {n: hashlib.sha256(ssl.PEM_cert_to_DER_cert((d / f'{n}.crt').read_text())).hexdigest() for n in ('server', 'one')}
        else:
            prints = certificates(d, 'server', 'one')
        for security in ('tls', 'tunnel'):
            for rate in RATES:
                print('HN_BENCH', json.dumps(row(security, rate, seconds, d, prints)), flush=True)


if __name__ == '__main__':
    main()
