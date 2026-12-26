"""LAB_ONLY: exercise socket observer using loopback in an isolated guest."""
import json
import socket
import threading

from hn_mptcp_observer import observe_socket
import hn_n1_lab as lab


def exchange(server_protocol):
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM, server_protocol)
    listener.settimeout(8)
    client = socket.socket(socket.AF_INET, socket.SOCK_STREAM, 262)
    client.settimeout(8)
    done = threading.Event()
    errors = []
    try:
        listener.bind(('127.0.0.1', 0))
        listener.listen(1)

        def server():
            try:
                with listener.accept()[0] as peer:
                    peer.settimeout(8)
                    data = peer.recv(64)
                    peer.sendall(data)
                    done.wait(8)
            except OSError as exc:
                errors.append(exc.errno)

        thread = threading.Thread(target=server, daemon=True)
        thread.start()
        client.connect(listener.getsockname())
        client.sendall(b'homenet-lab-payload')
        payload_ok = client.recv(64) == b'homenet-lab-payload'
        result = observe_socket(client, lambda _: 'loopback')
        done.set()
        thread.join(10)
        if errors or thread.is_alive() or not payload_ok:
            raise RuntimeError('PAYLOAD_OR_SERVER_FAILED')
        return result
    finally:
        done.set()
        client.close()
        listener.close()


def multipath_exchange():
    """Use the already isolated N1 topology, observing the sender's own fd."""
    created = []
    program = lab.CLIENT_PROGRAM
    original = "'socketCookie':s.getsockopt(socket.SOL_SOCKET,57,8).hex()}"
    instrumented = "'socketCookie':s.getsockopt(socket.SOL_SOCKET,57,8).hex()," \
        "'observation':observe_socket(s,lambda a: {'10.253.1.1':'wan1','10.253.2.1':'wan2','10.253.3.1':'wan3'}.get(a))}"
    try:
        lab.guard()
        lab.preflight()
        lab.setup(created)
        if program.count(original) != 1:
            raise RuntimeError('PROBE_INSTRUMENTATION_MISMATCH')
        lab.CLIENT_PROGRAM = 'from hn_mptcp_observer import observe_socket\n' + program.replace(original, instrumented)
        result = lab.transfer('observer-triple', [1, 2, 3], 8)
        samples = [p['observation'] for p in result['progress'] if 'observation' in p]
        best = max(samples, key=lambda x: x.get('subflowCount') or 0, default={})
        return {'payloadBytes': result['result']['bytes'], 'observation': best}
    finally:
        lab.CLIENT_PROGRAM = program
        for ns in reversed(created):
            lab.command('ip', 'netns', 'del', ns, check=False)
        listing = lab.command('ip', 'netns', 'list', check=False)
        remaining = listing.stdout.strip()
        clean = listing.returncode == 0 and not remaining
        print('HN_N1_OBSERVER_CLEANUP', 'EMPTY' if clean else 'FAILED', flush=True)
        if not clean:
            raise RuntimeError('NAMESPACE_CLEANUP_FAILED')


def main():
    try:
        active = exchange(262)
        fallback = exchange(socket.IPPROTO_TCP)
        multi = multipath_exchange()
        observed = multi['observation']
        ok = (active['mptcp'] is True and active['subflowCount'] >= 1 and
              active['status'] == 'UNVERIFIED' and
              fallback['mptcp'] is False and fallback['reason'] == 'TCP_FALLBACK' and
              multi['payloadBytes'] > 0 and observed.get('mptcp') is True and
              (observed.get('subflowCount') or 0) >= 2 and
              len({p['wanId'] for p in observed.get('paths', [])}) >= 2)
        print('HN_N1_OBSERVER', json.dumps({'status': 'PASS' if ok else 'FAIL',
              'mptcp': active, 'tcpFallback': fallback, 'multi': multi}), flush=True)
        return 0 if ok else 1
    except (OSError, RuntimeError, TypeError) as exc:
        print('HN_N1_OBSERVER', json.dumps({'status': 'BLOCKED',
              'reason': type(exc).__name__, 'errno': getattr(exc, 'errno', None)}), flush=True)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
