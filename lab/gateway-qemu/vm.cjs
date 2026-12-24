'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const here=__dirname, root=path.resolve(here,'../..');
const report=path.join(root,'reports/gateway/phase6a');
const q='C:/Program Files/qemu/qemu-system-x86_64.exe';
const img='C:/Program Files/qemu/qemu-img.exe';
const iso=path.join(here,'debian-13.8.0-amd64-netinst.iso');
const disk=path.join(here,'gateway.qcow2');
const expected='3770c7a54890f7574a68a8b402e553806a81d6bccfb379554caad3a9a857931e';
function regular(file){const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink())throw Error('regular file required');return file;}
function digest(file){const h=crypto.createHash('sha256');const f=fs.openSync(regular(file),'r');const b=Buffer.alloc(1024*1024);try{for(;;){const n=fs.readSync(f,b,0,b.length,null);if(!n)break;h.update(b.subarray(0,n));}}finally{fs.closeSync(f);}return h.digest('hex');}
function verify(){if(digest(iso)!==expected)throw Error('Debian ISO checksum mismatch');}
function run(exe,args,timeout){const r=spawnSync(exe,args,{encoding:'utf8',timeout,windowsHide:true,stdio:['ignore','pipe','pipe']});if(r.stdout)console.log(r.stdout);if(r.stderr)console.error(r.stderr);if(r.error||r.status!==0)throw Error('QEMU operation failed: '+(r.error?.code??r.status));}
function args(mode,accel,stamp){
  if(!['install','boot'].includes(mode)||!['whpx','tcg'].includes(accel))throw Error('invalid mode');
  const common=['-name','homenet-gateway-6a','-machine','q35','-accel',accel,'-smp','2','-m','4096','-display','none','-monitor','none','-serial',`file:${path.join(report,stamp+'.serial.log')}`,'-no-reboot','-drive',`file=${disk},format=qcow2,if=virtio`];
  // Loopback QMP is optional recovery control for this exact VM; no guest network.
  if(mode==='boot')common.push('-qmp','tcp:127.0.0.1:45861,server=on,wait=off');
  if(mode==='boot')return [...common,'-nic','none','-boot','c'];
  return [...common,'-nic','user,model=virtio-net-pci','-drive',`file=${iso},format=raw,media=cdrom,readonly=on`,'-kernel',path.join(here,'vmlinuz'),'-initrd',path.join(here,'initrd-auto.gz'),'-append','auto=true priority=critical console=ttyS0,115200n8 preseed/file=/preseed.cfg'];
}
function main(){
  const [action,accel='whpx']=process.argv.slice(2);
  if(action==='verify'){verify();console.log('DEBIAN_SHA256_OK');return;}
  if(action==='create'){if(fs.existsSync(disk))throw Error('disk already exists');verify();run(img,['create','-f','qcow2',disk,'32G'],30000);return;}
  regular(disk);const lock=path.join(here,'gateway.running');const fd=fs.openSync(lock,'wx');
  try{
    if(action==='snapshot'){run(img,['snapshot','-c','phase6a-'+Date.now(),disk],60000);return;}
    if(!['install','boot'].includes(action))throw Error('usage: verify | create | install | boot | snapshot');
    if(action==='install'){verify();regular(path.join(here,'vmlinuz'));regular(path.join(here,'initrd-auto.gz'));}
    const stamp=action+'-'+Date.now();const argv=args(action,accel,stamp);fs.writeFileSync(path.join(report,stamp+'.launch.json'),JSON.stringify({q,argv,mode:action,accel,mediaSHA256:expected},null,2),{flag:'wx'});
    run(q,argv,action==='install'?3600000:300000);
  }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
if(require.main===module)try{main()}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={args};
