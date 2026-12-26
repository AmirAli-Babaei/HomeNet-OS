'use strict';
// Installs only the existing project loader units on a dedicated N1 overlay.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {bootFiles,seed}=require('../../../D5H_04B_ENV_R2/media.cjs');
const {acquire}=require('./n1-lock.cjs');
const lab=path.resolve(__dirname,'..'),disk=path.join(lab,'gateway.qcow2');
const original='D:/HomeNet OS/lab/gateway-qemu/gateway.qcow2';
const img='C:/Program Files/qemu/qemu-img.exe',qemu='C:/Program Files/qemu/qemu-system-x86_64.exe';
const iso=path.join(process.env.LOCALAPPDATA,'HomeNet4B/13.03/systemrescue-13.03-amd64.iso');
const diskStat=fs.lstatSync(disk);
if(!diskStat.isFile()||diskStat.isSymbolicLink())throw Error('INVALID_OVERLAY');
const r=spawnSync(img,['info','--backing-chain','--output=json',disk],{encoding:'utf8'});
if(r.status!==0)throw Error('OVERLAY_INFO_FAILED');
const chain=JSON.parse(r.stdout);
if(chain.length!==2||chain[0].format!=='qcow2'||path.resolve(chain[0].filename)!==path.resolve(disk)||path.resolve(chain[1].filename)!==path.resolve(original))throw Error('UNEXPECTED_BACKING_CHAIN');
if(crypto.createHash('sha256').update(fs.readFileSync(iso)).digest('hex')!=='b71b98ba6b92145524cb1a72206b9888a59861ad6fb05d127faf618ca0136891')throw Error('RESCUE_HASH');
const release=acquire('D:/HomeNet OS/lab/gateway-qemu/gateway.running');
const lock=path.join(lab,'gateway.running');let fd;
try{
  fd=fs.openSync(lock,'wx');
  const dir=path.join(__dirname,'logs','n1-provision-'+Date.now());fs.mkdirSync(dir,{recursive:true});
  const {label,kernel,initrd}=bootFiles(iso),nonce=crypto.randomBytes(12).toString('hex');
  let script=`#!/bin/bash\nset -Eeuo pipefail\nexec >/dev/ttyS1 2>&1\ntrap 'rc=$?; echo HN_N1_PROVISION_EXIT $rc; systemctl --no-block poweroff' EXIT\ngrep -qw 'homenetn1=${nonce}' /proc/cmdline\n[[ $(ls /sys/class/net) = lo && $(cat /sys/block/vda/ro) = 1 && $(cat /sys/block/vdb/size) = 67108864 ]]\nmkdir /mnt/hn-target\nmount -o ro /dev/vdb1 /mnt/hn-target\n[[ -f /mnt/hn-target/etc/homenet-gateway-lab ]]\ngrep -q '^ID=debian' /mnt/hn-target/etc/os-release\nmount -o remount,rw /mnt/hn-target\n`;
  for(const [src,dest] of [['hn-loader.sh','/usr/local/sbin/hn-loader'],['hn-loader.service','/etc/systemd/system/hn-loader.service'],['hn-core.service','/etc/systemd/system/hn-core.service']]){
    const data=fs.readFileSync(path.join(__dirname,src)).toString('base64');
    script+=`base64 -d > '/mnt/hn-target${dest}' <<'HN_PAYLOAD'\n${data}\nHN_PAYLOAD\n`;
  }
  script+="rm -f /mnt/hn-target/etc/systemd/system/multi-user.target.wants/hn-gateway.service\nln -sfn ../hn-loader.service /mnt/hn-target/etc/systemd/system/multi-user.target.wants/hn-loader.service\nln -sfn ../hn-core.service /mnt/hn-target/etc/systemd/system/multi-user.target.wants/hn-core.service\nif ! grep -q '^hnxray:' /mnt/hn-target/etc/passwd; then chroot /mnt/hn-target /usr/sbin/useradd --system --no-create-home --shell /usr/sbin/nologin hnxray; fi\nsync\numount /mnt/hn-target\necho HN_N1_PROVISION_OK\n";
  fs.writeFileSync(path.join(dir,'vmlinuz'),kernel);fs.writeFileSync(path.join(dir,'initrd.img'),initrd);fs.writeFileSync(path.join(dir,'seed.img'),seed(script));
  const log=path.join(dir,'provision.log');
  const args=['-no-user-config','-nodefaults','-machine','pc','-accel','whpx','-smp','2','-m','4096','-display','none','-monitor','none','-serial',`file:${path.join(dir,'boot.log')}`,'-serial',`file:${log}`,'-nic','none','-no-reboot','-drive',`file=${iso},format=raw,if=ide,index=2,media=cdrom,readonly=on`,'-drive','file=seed.img,format=raw,if=virtio,readonly=on','-drive',`file=${disk},format=qcow2,if=virtio`,'-kernel','vmlinuz','-initrd','initrd.img','-append',`archisobasedir=sysresccd archisolabel=${label} copytoram ar_source=/dev/vda ar_nowait console=ttyS0,115200n8 homenetn1=${nonce}`];
  const result=spawnSync(qemu,args,{cwd:dir,timeout:600000,windowsHide:true,encoding:'utf8'});
  if(result.status!==0||!fs.readFileSync(log,'utf8').includes('HN_N1_PROVISION_EXIT 0')||!fs.readFileSync(log,'utf8').includes('HN_N1_PROVISION_OK'))throw Error('PROVISION_FAILED '+result.status+' '+log);
  console.log('HN_N1_PROVISION_OK',log);
}finally{if(fd!==undefined){fs.closeSync(fd);fs.unlinkSync(lock);}release();}
