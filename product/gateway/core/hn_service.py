"""Serial JSON-lines service: the guest end of the local management API."""
import json
import os
import select
import signal
import time
import tty

from hn_core import Core, DataplaneError
from hn_lab import Lab

LIMIT = 256 * 1024


def dispatch(core, lab, r):
    op = r.get('op')
    if op == 'status':
        return core.status()
    if op == 'apply':
        core.apply(r['config'], r['revision'], r.get('confirmSeconds', 0))
    elif op == 'confirm':
        core.confirm(r['revision'])
    elif op == 'revert':
        core.revert()
    elif op == 'restore':
        core.restore(r['target'], r['revision'], r.get('confirmSeconds', 0))
    elif op == 'profile-import':
        core.profile_import(r['id'], r['name'], r['text'], r.get('dns', []))
    elif op == 'profile-remove':
        core.profile_remove(r['id'])
    elif op == 'probe':
        source = r.get('source')
        if source not in ('10.200.0.10', '10.200.0.11', 'fd42:6:200::10', 'fd42:6:200::11'):
            raise ValueError('INVALID_SOURCE')
        return {'reply': lab.ask(source)}
    elif op == 'lab-outage':
        if type(r.get('wan')) is not int or not 1 <= r['wan'] <= 3 or type(r.get('on')) is not bool:
            raise ValueError('INVALID_WAN')
        lab.outage(r['wan'], r['on'])
        return {'accepted': True}
    elif op == 'lab-profile':
        # Lab only: hand the host a client profile so it can use the real import.
        i = r.get('id')
        if type(i) is not int or not 1 <= i <= 8 or i in lab.issued:
            raise ValueError('INVALID_ID')
        lab.issued.add(i)
        return {'text': lab.wireguard(i) if r.get('type') == 'wireguard' else lab.xray(i, 'raw')}
    else:
        raise ValueError('UNKNOWN_OPERATION')
    return core.status()


def tick(core):
    try:
        core.tick()
    except DataplaneError as e:
        # The old or a held policy stays in the kernel; the next round installs again.
        print('HN_ERROR', type(e).__name__, str(e)[:300], flush=True)


def main():
    stopping = []
    signal.signal(signal.SIGTERM, lambda *_: stopping.append(1))
    lab = Lab()
    lab.issued = set()
    core = None
    port = os.open('/dev/ttyS1', os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
    try:
        tty.setraw(port)
        lab.start()
        core = Core()
        core.start()
        print('HN_CORE_READY', flush=True)
        pending, last = b'', 0
        while not stopping:
            if time.monotonic() - last >= 2:
                tick(core)
                last = time.monotonic()
            if not select.select([port], [], [], .2)[0]:
                continue
            pending += os.read(port, 65536)
            if len(pending) > LIMIT:
                pending = b''
            while b'\n' in pending:
                raw, pending = pending.split(b'\n', 1)
                r = None
                try:
                    r = json.loads(raw)
                    if not isinstance(r, dict):
                        raise ValueError('INVALID_REQUEST')
                    if r.get('op') == 'shutdown':
                        stopping.append(1)
                        reply = {'ok': True, 'result': {}}
                    else:
                        reply = {'ok': True, 'result': dispatch(core, lab, r)}
                except (KeyError, TypeError):
                    reply = {'ok': False, 'error': 'INVALID_REQUEST'}
                except ValueError as e:
                    code = str(e)
                    reply = {'ok': False, 'error': code if code.replace('_', '').isalnum() and code.isupper() else 'INVALID_REQUEST'}
                except Exception as e:
                    print('HN_ERROR', type(e).__name__, str(e)[:300], flush=True)
                    reply = {'ok': False, 'error': 'INTERNAL_ERROR'}
                reply['rid'] = r.get('rid') if isinstance(r, dict) else None
                os.set_blocking(port, True)
                data = memoryview((json.dumps(reply, separators=(',', ':')) + '\n').encode())
                while data:
                    data = data[os.write(port, data):]
                os.set_blocking(port, False)
    finally:
        if core:
            core.close()
        lab.close()
        os.close(port)
        print('HN_CORE_STOPPED', flush=True)


if __name__ == '__main__':
    main()
