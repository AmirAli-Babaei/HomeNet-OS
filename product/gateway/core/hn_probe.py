"""Path probe helper. Runs inside the gateway namespace, one JSON line per round.

A probe is a real DNS round trip, so "healthy" means that payload crossed the
path and came back, not merely that the next hop or the process is alive."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
import socket
import sys
import time


def probe(job):
    for server in job['servers']:
        ident = os.urandom(2)
        try:
            with socket.socket(socket.AF_INET6 if ':' in server else socket.AF_INET, socket.SOCK_DGRAM) as s:
                if job.get('dev'):
                    s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, job['dev'].encode())
                s.settimeout(1 / len(job['servers']))
                start = time.monotonic()
                s.connect((server, job.get('port', 53)))
                s.send(ident + bytes.fromhex('01000001000000000000' '00' '0002' '0001'))
                while True:
                    reply = s.recv(4096)
                    if reply[:2] == ident and len(reply) > 2 and reply[2] & 0x80:
                        return round((time.monotonic() - start) * 1000, 2)
        except OSError:
            continue
    return None


def main():
    with ThreadPoolExecutor(16) as pool:
        for line in sys.stdin:
            jobs = json.loads(line)
            print(json.dumps(dict(zip([j['key'] for j in jobs], pool.map(probe, jobs)))), flush=True)


if __name__ == '__main__':
    main()
