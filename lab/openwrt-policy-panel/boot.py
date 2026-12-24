from pathlib import Path
import gzip
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
IMAGE = HERE.parent / 'openwrt-25.12.6-status/openwrt-x86-64.img.gz'
SHA256 = 'f8538784d0288b4133a99ac2a68443e4922ffde6343e80df56a5882364b9d499'
QEMU = Path(os.environ['ProgramFiles']) / 'qemu/qemu-system-x86_64.exe'


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def write(path, data):
    with path.open('x', encoding='utf-8', newline='\n') as stream:
        stream.write(data)



def validate_plan(plan):
    stages=[(mode+'_'+stage,family) for mode in ('strict','preferred')
            for stage in ('healthy','outage','recovery') for family in (4,6)]
    if [(r['phase'],r['family']) for r in plan]!=stages:
        raise ValueError('Wrong test plan')
    for row in plan:
        blocked=row['phase']=='strict_outage'
        wan=None if blocked else 'FIBER' if row['phase']=='preferred_outage' else 'DSL'
        expected=('drop' if blocked else 'accept','DENY' if blocked else 'ALLOW',wan,None)
        if (row['action'],row['decision'],row['wan'],row['tunnel'])!=expected:
            raise ValueError('Unexpected policy outcome')


def guest_script(plan,nonce):
    # All literals are local. Only the dedicated temporary table is changed.
    lines=['set -eu','export LC_ALL=C',
           "owned=0", "trap 'if [ \"$owned\" = 1 ]; then nft delete table inet hn_policy; fi; poweroff' EXIT",
           "n=0; until command -v nft >/dev/null && ubus list system | grep -qx system; do n=$((n+1)); [ $n -lt 25 ]; sleep 1; done",
           'r4="$(ip -4 route show default)"','r6="$(ip -6 route show default)"',
           '[ -z "$r4" ] && [ -z "$r6" ] || exit 1',
           'devices="$(ls /sys/class/net)"', "echo \"$devices\" | grep -qx lo",
           "if printf '%s\\n' \"$devices\" | grep -qvE '^(lo|br-lan)$'; then exit 1; fi",
           f"printf '%s\\n' {nonce}_SAFE",
           "ubus call system board | jsonfilter -e '@.release.version'",
           'nft create table inet hn_policy', 'owned=1',
           "nft 'add chain inet hn_policy hn_output { type filter hook output priority -50; policy accept; }'"]
    lines.extend([
        'apply_one() {',
        'case "$2" in',
        "4) match='ip daddr 127.0.0.1 icmp type echo-request'; target=127.0.0.1; ping=ping ;;",
        "6) match='ip6 daddr ::1 icmpv6 type echo-request'; target=::1; ping=ping6 ;;",
        '*) return 1 ;;',
        'esac',
        'case "$3" in accept|drop) ;; *) return 1 ;; esac',
        'echo "$1"',
        "printf '%s\\n' 'flush chain inet hn_policy hn_output' >/tmp/hn-apply.nft",
        """printf 'add rule inet hn_policy hn_output oifname "lo" %s counter %s\\n' "$match" "$3" >>/tmp/hn-apply.nft""",
        'nft -c -f /tmp/hn-apply.nft',
        'nft -f /tmp/hn-apply.nft',
        'rc=0; "$ping" -c 1 -W 1 "$target" || rc=$?',
        'echo HN_PING_RC=$rc',
        'nft list chain inet hn_policy hn_output',
        '}',
    ])
    for row in plan:
        lines.append(f"apply_one {nonce}_{row['phase']}_{row['family']} {row['family']} {row['action']}")
    lines.extend(['nft delete table inet hn_policy','owned=0','tables="$(nft list tables)"',
                  'if printf "%s\\n" "$tables" | grep -qx "table inet hn_policy"; then exit 1; fi',
                  f'printf "%s\\n" {nonce}_END'])
    return '\n'.join(lines)+'\n'


def verify(plan,nonce,data):
    if not re.search(r'reboot:\s*Power down',data,re.I):
        raise RuntimeError('No clean guest poweroff')
    markers=[nonce+'_SAFE']+[f"{nonce}_{r['phase']}_{r['family']}" for r in plan]+[nonce+'_END']
    matches=list(re.finditer(rf'^{nonce}_[a-zA-Z0-9_]+$',data,re.M))
    if [m[0] for m in matches]!=markers:
        raise RuntimeError('Missing or unordered serial evidence')
    version=data[matches[0].end():matches[1].start()].strip()
    if version!='25.12.6':
        raise RuntimeError('Wrong OpenWrt version')
    results=[]
    for i,row in enumerate(plan,1):
        block=data[matches[i].end():matches[i+1].start()]
        rc=re.findall(r'^HN_PING_RC=(\d+)$',block,re.M)
        matcher='ip daddr 127.0.0.1 icmp type echo-request' if row['family']==4 else 'ip6 daddr ::1 icmpv6 type echo-request'
        rules=re.findall(r'^\s*oifname "lo" '+re.escape(matcher)+r' counter packets (\d+) bytes (\d+) (accept|drop)\s*$',block,re.M)
        hit=rules
        expect='0' if row['action']=='accept' else '1'
        if rc!=[expect] or len(hit)!=1 or hit[0][0]!='1' or int(hit[0][1])<=0 or hit[0][2]!=row['action']:
            raise RuntimeError(f"Packet evidence differs from V4 for {row['phase']} IPv{row['family']}")
        results.append({**row,'pingExit':int(rc[0]),'packets':int(hit[0][0]),'bytes':int(hit[0][1])})
    return results

def main():
    if digest(IMAGE) != SHA256:
        raise ValueError('Image checksum mismatch')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    report = ROOT / 'reports/d5h' / (stamp + '-openwrt-panel')
    report.mkdir()
    print('Evidence:', report, flush=True)
    if len(sys.argv)!=3:
        raise ValueError('Supply the two panel exports in STRICT and PREFERRED order')
    exports=[]
    for name in sys.argv[1:]:
        source=Path(name).resolve(strict=True)
        if not source.is_relative_to(ROOT) or not source.is_file():
            raise ValueError('Use a regular JSON export in the project')
        with source.open('rb') as stream:
            raw=stream.read(8193)
        if len(raw)>8192:
            raise ValueError('Export exceeds 8 KiB')
        exports.append(json.loads(raw))
    plan=json.loads(subprocess.check_output(
        ['node','--permission','--allow-fs-read=.',str(HERE/'compile.cjs'),'--stdin'],
        input=json.dumps(exports,separators=(',',':'),ensure_ascii=False).encode(),cwd=ROOT,timeout=30
    ))
    validate_plan(plan)
    for mode,data in zip(('STRICT','PREFERRED'),exports):
        write(report/(mode+'.json'),json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    write(report/'PLAN.json',json.dumps(plan,ensure_ascii=False,indent=2)+'\n')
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
            while p.poll() is None and time.monotonic()-begin<170:
                data=bytes(log)
                if not newline_sent and b'Please press Enter' in data:
                    p.stdin.write(b'\n')
                    p.stdin.flush()
                    newline_sent=True
                if not command_sent and re.search(rb'root@[^:\r\n]+:[^\r\n]*#',data):
                    time.sleep(3)
                    payload=guest_script(plan,nonce)
                    write(report/'GUEST_TEST.sh',payload)
                    script="cat >/tmp/hn-policy.sh <<'HN_EOF'\n"+payload+"HN_EOF\nsh /tmp/hn-policy.sh\n"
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
        results = verify(plan,nonce,data)
        write(report/'result.json',json.dumps({'exit':p.returncode,'status':'PASS',
              'defaults':[],'serialSHA256':digest(report/'serial.log'),'flows':results},indent=2)+'\n')
        print('PASS: 12 kernel verdicts, firewall cleanup and guest power-off',flush=True)
    finally:
        if raw.exists():
            raw.unlink()


if __name__ == '__main__':
    main()
