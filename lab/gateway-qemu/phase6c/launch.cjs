'use strict';
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {bootFiles,seed}=require('../../../D5H_04B_ENV_R2/media.cjs');
const lab=p.resolve(__dirname,'..'),root=p.resolve(lab,'../..'),disk=p.join(__dirname,'nat.qcow2'),report=p.join(root,'reports/gateway/phase6c');
const qemu='C:/Program Files/qemu/qemu-system-x86_64.exe',img='C:/Program Files/qemu/qemu-img.exe';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const call=(bin,args,opts={})=>{const r=spawnSync(bin,args,{windowsHide:true,encoding:'utf8',timeout:600000,...opts});if(r.status!==0)throw Error(`${bin}: ${r.error??r.stderr??r.status}`);return r.stdout;};
const lock=p.join(lab,'gateway.running');
function main(){
  fs.mkdirSync(report,{recursive:true});const fd=fs.openSync(lock,'wx');
  try{
    const chain=JSON.parse(call(img,['info','--backing-chain','--output=json',disk]));if(chain.length!==2||p.resolve(chain[1].filename)!==p.join(lab,'gateway.qcow2'))throw Error('UNEXPECTED_BACKING_CHAIN');
    const stamp=Date.now(),dir=p.join(__dirname,'run-'+stamp);fs.mkdirSync(dir);
    const base=['-no-user-config','-nodefaults','-machine','q35','-accel','whpx','-smp','2','-m','4096','-display','none','-monitor','none','-no-reboot'];
    let provision=[];if(!process.argv.includes('--boot-only')){
    const iso=p.join(process.env.LOCALAPPDATA,'HomeNet4B/13.03/systemrescue-13.03-amd64.iso');
    if(hash(fs.readFileSync(iso))!=='b71b98ba6b92145524cb1a72206b9888a59861ad6fb05d127faf618ca0136891')throw Error('RESCUE_HASH');
    const {label,kernel,initrd}=bootFiles(iso);const nonce=crypto.randomBytes(12).toString('hex');
    const write=(dest,data)=>`base64 -d > '${dest}' <<'HN_PAYLOAD'\n${data.toString('base64')}\nHN_PAYLOAD\n`;
    const setup=`#!/bin/sh\nset -eu\n[ -f /etc/homenet-gateway-lab ]\n[ $(cat /sys/class/dmi/id/sys_vendor) = QEMU ]\niface=$(for d in /sys/class/net/*; do if [ "$(cat "$d/address")" = 52:54:00:6c:00:01 ]; then basename "$d"; break; fi; done)\n[ -n "$iface" ]\nip link set "$iface" down\nunshare --net sleep 300 &\npid=$!\necho "$pid" > /run/hn-nat-pid\nsleep 1\nip link set "$iface" netns "$pid"\nnsenter -t "$pid" -n ip link set "$iface" name hnnat\n`;
    const setupUnit='[Unit]\nDescription=Isolate phase6c NAT NIC\nBefore=hn-gateway.service networking.service systemd-networkd.service\nAfter=local-fs.target\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/bin/sh /opt/homenet-gateway/nat-setup.sh\n[Install]\nWantedBy=multi-user.target\n';
    const probeUnit='[Unit]\nDescription=Phase6C bounded connectivity qualification\nAfter=hn-nat-setup.service hn-gateway.service\n[Service]\nType=oneshot\nExecStart=/bin/sh /opt/homenet-gateway/nat-run.sh\nTimeoutStartSec=180\nStandardOutput=journal+console\nStandardError=journal+console\n[Install]\nWantedBy=multi-user.target\n';
    const run='#!/bin/sh\nset -u\ntrap "systemctl --no-block poweroff" EXIT\ndate -u\ncat /etc/os-release\nip -br link\nip netns list\nsystemctl is-active hn-gateway.service\nip netns exec hn_lan_client python3 -c \'import socket;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(3);s.sendto(b"phase6c",("198.18.6.10",46000));print("INTERNAL_PAYLOAD",s.recv(512))\'\nnsenter -t $(cat /run/hn-nat-pid) -n tcpdump -nn -l -i hnnat -s 96 -c 80 "udp port 53 or tcp port 443 or udp port 67 or udp port 68" > /run/hn-nat-packets.log 2>&1 &\ncap=$!\nnsenter -t $(cat /run/hn-nat-pid) -n python3 -u /opt/homenet-gateway/nat-probe.py\nrc=$?\nkill $cap 2>/dev/null || true\nwait $cap 2>/dev/null || true\ncat /run/hn-nat-packets.log\necho HN6C_PROBE_EXIT $rc\npython3 -u /opt/homenet-gateway/xray-check.py\necho HN6C_XRAY_EXIT $?\npython3 -u /opt/homenet-gateway/mptcp-check.py\necho HN6C_MPTCP_EXIT $?\nexit $rc\n';
    let script=`#!/bin/bash\nset -Eeuo pipefail\nexec >/dev/ttyS1 2>&1\ntrap 'rc=$?; echo HN6C_DEPLOY_EXIT $rc; systemctl --no-block poweroff' EXIT\ngrep -qw 'homenet6c=${nonce}' /proc/cmdline\n[[ $(ls /sys/class/net) = lo && $(cat /sys/block/vdb/size) = 67108864 && $(cat /sys/block/vda/ro) = 1 ]]\nmkdir /mnt/hn-target\nmount -o ro /dev/vdb1 /mnt/hn-target\n[[ -f /mnt/hn-target/etc/homenet-gateway-lab ]]\nmount -o remount,rw /mnt/hn-target\n`;
    for(const [name,content] of Object.entries({'nat-setup.sh':setup,'nat-run.sh':run,'nat-probe.py':fs.readFileSync(p.join(__dirname,'nat-probe.py')),'xray-check.py':fs.readFileSync(p.join(__dirname,'xray-check.py')),'vpn_lab_diag.py':fs.readFileSync(p.join(__dirname,'vpn_lab_diag.py')),'mptcp-check.py':fs.readFileSync(p.join(__dirname,'mptcp-check.py'))}))script+=write('/mnt/hn-target/opt/homenet-gateway/'+name,Buffer.from(content));
    for(const [name,content] of Object.entries({'hn-nat-setup.service':setupUnit,'hn-nat-probe.service':probeUnit})){script+=write('/mnt/hn-target/etc/systemd/system/'+name,Buffer.from(content));script+=`ln -sfn ../${name} /mnt/hn-target/etc/systemd/system/multi-user.target.wants/${name}\n`;}
    script+='sync\numount /mnt/hn-target\necho HN6C_DEPLOY_OK\n';
    fs.writeFileSync(p.join(dir,'vmlinuz'),kernel);fs.writeFileSync(p.join(dir,'initrd.img'),initrd);fs.writeFileSync(p.join(dir,'seed.img'),seed(script));
    const provisionLog=p.join(report,'provision-'+stamp+'.log');
    provision=[...base,'-nic','none','-serial',`file:${p.join(report,'provision-boot-'+stamp+'.log')}`,'-serial',`file:${provisionLog}`,'-drive',`file=${iso},format=raw,if=ide,index=2,media=cdrom,readonly=on`,'-drive','file=seed.img,format=raw,if=virtio,readonly=on','-drive',`file=${disk},format=qcow2,if=virtio`,'-kernel','vmlinuz','-initrd','initrd.img','-append',`archisobasedir=sysresccd archisolabel=${label} copytoram ar_source=/dev/vda ar_nowait console=ttyS0,115200n8 homenet6c=${nonce}`];
    call(qemu,provision,{cwd:dir});if(!fs.readFileSync(provisionLog,'utf8').includes('HN6C_DEPLOY_OK'))throw Error('PROVISION_FAILED');
    }
    const log=p.join(report,'debian-'+stamp+'.log');const args=[...base,'-serial',`file:${log}`,'-serial',`file:${p.join(report,'control-'+stamp+'.log')}`,'-netdev','user,id=nat,ipv6=off','-device','virtio-net-pci,netdev=nat,mac=52:54:00:6c:00:01','-drive',`file=${disk},format=qcow2,if=virtio`,'-boot','c'];
    fs.writeFileSync(p.join(report,'launch-'+stamp+'.json'),JSON.stringify({args,provision,chain},null,2));call(qemu,args,{timeout:240000});console.log(fs.readFileSync(log,'utf8').split('\n').slice(-65).join('\n'));
  }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
try{main();}catch(e){console.error(e.message);process.exitCode=1;}






