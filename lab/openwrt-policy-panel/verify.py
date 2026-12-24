"""Verify saved run evidence without starting a guest."""
from pathlib import Path
import json
import re
import runpy
import subprocess
import sys

boot = runpy.run_path(str(Path(__file__).with_name('boot.py')))
root = boot['ROOT']
name = sys.argv[1]
if not re.fullmatch(r'\d{8}T\d{6}Z-openwrt-panel',name):
    raise ValueError('Unsupported report id')
run = root / 'reports/d5h' / name
def load_json(file):
    return json.loads((run/file).read_bytes())
plan = load_json('PLAN.json')
boot['validate_plan'](plan)
regenerated=json.loads(subprocess.check_output(
    ['node','--permission','--allow-fs-read=.',str(Path(__file__).with_name('compile.cjs')),str(run/'STRICT.json'),str(run/'PREFERRED.json')],cwd=root,timeout=30))
if regenerated!=plan:
    raise ValueError('Saved decisions do not match V4')
launch = load_json('launch.json')
result = load_json('result.json')
serial = run/'serial.log'
if (run/'boot-disk.img').exists():
    raise ValueError('Temporary disk was not removed')
expected_args=['-no-user-config','-nodefaults','-machine','pc','-accel','tcg',
               '-m','512','-smp','2','-nic','none','-display','none','-monitor','none',
               '-serial','stdio','-no-reboot','-boot','c',
               '-drive','file=boot-disk.img,format=raw,if=ide,snapshot=on']
if launch['imageSHA256']!=boot['SHA256'] or launch['argv']!=expected_args:
    raise ValueError('Guest isolation evidence differs')
if result['status']!='PASS' or result['exit']!=0 or result['serialSHA256']!=boot['digest'](serial):
    raise ValueError('Result or serial checksum differs')
nonce=launch['nonce']
if not re.fullmatch(r'HN_[0-9a-f]{16}',nonce):
    raise ValueError('Bad serial nonce')
if (run/'GUEST_TEST.sh').read_text(encoding='utf-8')!=boot['guest_script'](plan,nonce):
    raise ValueError('Guest test is not the compiled policy')
data=re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]','',serial.read_text(encoding='utf-8',errors='replace'))
verify=boot['verify']
if verify(plan,nonce,data)!=result['flows']:
    raise ValueError('Recomputed verdicts differ')
controls=[
    re.sub(r'reboot:\s*Power down','removed poweroff',data,flags=re.I),
    data.replace(nonce+'_strict_outage_6\n',nonce+'_strict_outage_5\n',1),
    re.sub(r'^HN_PING_RC=1$', 'HN_PING_RC=0',data,count=1,flags=re.M),
    re.sub(r'counter packets 1 bytes (\d+) drop', r'counter packets 0 bytes \1 drop',data,count=1),
    data.replace('ip6 daddr ::1 icmpv6 type echo-request counter packets 1',
                 'ip daddr 127.0.0.1 icmp type echo-request counter packets 1',1),
]
for negative in controls:
    if negative==data:
        raise ValueError('Negative control had no effect')
    try:
        verify(plan,nonce,negative)
    except RuntimeError:
        continue
    raise ValueError('Malformed evidence passed')
print('PASS: 12 kernel verdicts and five negative controls')
