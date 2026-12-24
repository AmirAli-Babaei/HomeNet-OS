from pathlib import Path
import gzip
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
from datetime import datetime, timezone

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
IMAGE = HERE / 'openwrt-x86-64.img.gz'
SHA256 = 'f8538784d0288b4133a99ac2a68443e4922ffde6343e80df56a5882364b9d499'
QEMU = Path(os.environ['ProgramFiles']) / 'qemu/qemu-system-x86_64.exe'


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def write(path, data):
    with path.open('x', encoding='utf-8', newline='\n') as stream:
        stream.write(data)


def main():
    if digest(IMAGE) != SHA256:
        raise ValueError('Image checksum mismatch')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    report = ROOT / 'reports/d5h' / (stamp + '-openwrt-status')
    report.mkdir()
    print('Evidence:', report, flush=True)
    raw = report / 'boot-disk.img'
    nonce = 'HN_' + secrets.token_hex(8)
    try:
        with gzip.open(IMAGE, 'rb') as source, raw.open('xb') as target:
            shutil.copyfileobj(source, target)
        args = ['-no-user-config','-nodefaults','-machine','pc','-accel','tcg',
                '-m','512','-smp','2','-nic','none','-display','none','-monitor','none',
                '-serial','stdio','-no-reboot','-boot','c',
                '-drive','file=boot-disk.img,format=raw,if=ide,snapshot=on']
        qemu_version = subprocess.check_output([QEMU,'--version'],text=True,timeout=10).splitlines()[0]
        write(report/'launch.json',json.dumps({'qemu':qemu_version,'imageSHA256':SHA256,
              'rawSHA256':digest(raw),'argv':args,'nonce':nonce},indent=2)+'\n')
        p = subprocess.Popen([QEMU,*args],cwd=report,stdin=subprocess.PIPE,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             creationflags=subprocess.CREATE_NO_WINDOW)
        log=bytearray()
        def copy_serial():
            with (report/'serial.log').open('xb') as stream:
                while chunk:=p.stdout.read1(8192):
                    stream.write(chunk)
                    stream.flush()
                    log.extend(chunk)
        reader=threading.Thread(target=copy_serial)
        reader.start()
        reason=None
        command_sent=False
        newline_sent=False
        try:
            begin=time.monotonic()
            while p.poll() is None and time.monotonic()-begin<115:
                data=bytes(log)
                if not newline_sent and b'Please press Enter' in data:
                    p.stdin.write(b'\n')
                    p.stdin.flush()
                    newline_sent=True
                if not command_sent and re.search(rb'root@[^:\r\n]+:[^\r\n]*#',data):
                    parts=['n=0; until ubus list network.interface | grep -qx network.interface; do n=$((n+1)); [ $n -lt 30 ] || poweroff -f; sleep 1; done']
                    for key, command in [
                        ('BOARD','ubus call system board'),
                        ('LINKS','ubus call network.interface dump'),
                        ('DEVICES',"""ubus call network.device status '{"name":"lo"}'"""),
                        ('SERVICES','ubus list'),
                        ('ROUTES4','ip -4 route show default'),
                        ('ROUTES6','ip -6 route show default'),
                    ]:
                        parts.append(f"printf '\\n%s\\n' {nonce}_{key}; {command} || poweroff -f")
                    parts.append(f"printf '\\n%s\\n' {nonce}_END; poweroff")
                    # Emulated UART input has a small FIFO. Pace the command bytes.
                    time.sleep(3)
                    script="cat >/tmp/hn-status.sh <<'HN_EOF'\n"+'\n'.join(parts)+'\nHN_EOF\nsh /tmp/hn-status.sh\n'
                    if max(map(len,script.splitlines()))>=256:
                        raise ValueError('Serial line exceeds the lab limit')
                    for byte in script.encode():
                        p.stdin.write(bytes([byte]))
                        p.stdin.flush()
                        time.sleep(.015)
                    command_sent=True
                time.sleep(.15)
            if p.poll() is None:
                reason='guest timeout'
        finally:
            if p.poll() is None:
                p.kill()
            p.wait(timeout=10)
            reader.join(timeout=10)
        output=bytes(log).decode('utf-8',errors='replace').replace('\r','')
        data=re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]','',output)
        if reason or not command_sent or p.returncode!=0:
            raise RuntimeError(f'{reason or "guest exited before collecting evidence"}, QEMU={p.returncode}')
        matches=list(re.finditer(rf'^{nonce}_(BOARD|LINKS|DEVICES|SERVICES|ROUTES4|ROUTES6|END)$',data,re.M))
        if [m[1] for m in matches]!=['BOARD','LINKS','DEVICES','SERVICES','ROUTES4','ROUTES6','END']:
            raise RuntimeError('Missing or unordered serial evidence')
        values={a[1]:data[a.end():b.start()].strip() for a,b in zip(matches,matches[1:])}
        if values['ROUTES4'] or values['ROUTES6']:
            raise RuntimeError('Unexpected default route')
        if not re.search(r'reboot:\s*Power down',data,re.I):
            raise RuntimeError('No clean guest poweroff')
        records={key:json.loads(values[key]) for key in ('BOARD','LINKS','DEVICES')}
        release=records['BOARD'].get('release',{})
        if release.get('version')!='25.12.6' or release.get('target')!='x86/64':
            raise RuntimeError('Wrong OpenWrt build')
        rows=records['LINKS'].get('interface')
        if not isinstance(rows,list) or not any(r.get('interface')=='loopback' and r.get('up') is True for r in rows):
            raise RuntimeError('Missing active logical loopback')
        if records['DEVICES'].get('present') is not True:
            raise RuntimeError('Missing device status')
        for name,value in records.items():
            write(report/(name+'.json'),json.dumps(value,indent=2)+'\n')
        write(report/'UBUS_OBJECTS.txt',values['SERVICES']+'\n')
        write(report/'result.json',json.dumps({'exit':p.returncode,'status':'PASS',
              'defaults':[],'capturedAt':datetime.now(timezone.utc).isoformat(timespec='milliseconds'),
              'serialSHA256':digest(report/'serial.log')},indent=2)+'\n')
        print('PASS: OpenWrt boot, ubus, no default route and clean guest power-off',flush=True)
    finally:
        if raw.exists():
            raw.unlink()


if __name__ == '__main__':
    main()
