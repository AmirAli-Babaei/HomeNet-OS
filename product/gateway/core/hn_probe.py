"""Path probe helper. Runs inside the gateway namespace, one JSON line per round.

A probe is a real DNS round trip, so "healthy" means that payload crossed the
path and came back, not merely that the next hop or the process is alive."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
import socket
import sys
import time


def probe(job, sock_factory=socket.socket, clock=time.monotonic, urandom=os.urandom):
    # Each server gets an equal share of a one-second round. The deadline is
    # overall, not per receive: mismatched or spoofed replies must not reset
    # the clock and freeze the single-threaded caller (confirm/rollback).
    budget = 1 / len(job['servers'])
    for server in job['servers']:
        ident = urandom(2)
        try:
            with sock_factory(socket.AF_INET6 if ':' in server else socket.AF_INET, socket.SOCK_DGRAM) as s:
                if job.get('dev'):
                    s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, job['dev'].encode())
                start = clock()
                deadline = start + budget
                s.settimeout(budget)
                s.connect((server, job.get('port', 53)))
                s.send(ident + bytes.fromhex('01000001000000000000' '00' '0002' '0001'))
                while True:
                    remaining = deadline - clock()
                    if remaining <= 0:
                        break
                    s.settimeout(remaining)
                    reply = s.recv(4096)
                    if reply[:2] == ident and len(reply) > 2 and reply[2] & 0x80:
                        return round((clock() - start) * 1000, 2)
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
