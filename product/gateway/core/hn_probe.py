"""Path probe helper. Runs inside the gateway namespace, one JSON line per round.

A probe is a real DNS round trip, so "healthy" means that payload crossed the
path and came back, not merely that the next hop or the process is alive."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
import socket
import sys
import time

QUESTION = bytes.fromhex('00 0002 0001')  # root, NS, IN


def matches_response(reply, ident):
    """Require a NOERROR DNS response echoing the original root/NS/IN question.

    An error RCODE (SERVFAIL, REFUSED, ...) proves only that something
    answered, not that DNS resolution works on this path, so it must not
    count as healthy. The 0xFA mask checks QR=1, Opcode=0, and TC=0 while
    allowing AA and RD.
    ANCOUNT is deliberately not required: a NOERROR reply without answers
    still proves the round trip, and requiring answers could mark a
    working path down behind resolvers that answer root/NS with NODATA.
    """
    return (len(reply) >= 12 + len(QUESTION) and reply[:2] == ident
            and reply[2] & 0xFA == 0x80 and reply[3] & 0x0F == 0
            and reply[4:6] == b'\x00\x01' and reply[12:17] == QUESTION)


def probe(job, sock_factory=socket.socket, clock=time.monotonic, urandom=os.urandom):
    # Each server gets an equal share of a one-second round. The deadline is
    # overall, not per receive: mismatched or spoofed replies must not reset
    # the clock and freeze the single-threaded caller (confirm/rollback).
    servers = job.get('servers') or []
    if not servers:
        return None
    budget = 1 / len(servers)
    for server in servers:
        ident = urandom(2)
        try:
            with sock_factory(socket.AF_INET6 if ':' in server else socket.AF_INET, socket.SOCK_DGRAM) as s:
                if job.get('dev'):
                    s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, job['dev'].encode())
                start = clock()
                deadline = start + budget
                s.settimeout(budget)
                s.connect((server, job.get('port', 53)))
                s.send(ident + bytes.fromhex('01000001000000000000') + QUESTION)
                while True:
                    remaining = deadline - clock()
                    if remaining <= 0:
                        break
                    s.settimeout(remaining)
                    reply = s.recv(4096)
                    if matches_response(reply, ident):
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
