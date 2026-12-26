'use strict';
// Boot the lab guest with a read-only code payload. The guest never has a NIC.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../../..'),lab=path.resolve(__dirname,'..'),source=path.join(root,'product/gateway/core');
const qemu=process.env.HN_QEMU??'C:/Program Files/qemu/qemu-system-x86_64.exe';
const disk=path.join(lab,'gateway.qcow2'),logs=path.join(__dirname,'logs');
const XRAY='0eec3ed4163c273d8c8bf821f7d219e257921cf584aa3fb970715e458e631978';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const delay=ms=>new Promise(r=>setTimeout(r,ms));

function tar(files){
  const out=[];
  for(const [name,data] of files){
    const h=Buffer.alloc(512);h.write(name,0,100);h.write('0000644\0',100);h.write('0000000\0',108);h.write('0000000\0',116);
    h.write(data.length.toString(8).padStart(11,'0')+'\0',124);h.write('00000000000\0',136);h.write('        ',148);h.write('0',156);h.write('ustar\0'+'00',257);
    h.write([...h].reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148);
    out.push(h,data,Buffer.alloc((512-data.length%512)%512));
  }
  return Buffer.concat([...out,Buffer.alloc(1024)]);
}
function payload(mode){
  const xray=fs.readFileSync(path.join(lab,'phase6b/Xray-linux-64.zip'));if(sha(xray)!==XRAY)throw Error('XRAY_HASH_MISMATCH');
  const files=fs.readdirSync(source).filter(f=>/\.(py|sh)$/.test(f)).sort().map(f=>[f,Buffer.from(fs.readFileSync(path.join(source,f),'utf8').replaceAll('\r\n','\n'))]);
  if(mode==='bonding'||mode.startsWith('bonding '))files.push(['qualify_bonding.py',Buffer.from(fs.readFileSync(path.join(lab,'bonding','qualify_bonding.py'),'utf8').replaceAll('\r\n','\n'))]);
  files.push(['mode',Buffer.from(mode)],['Xray-linux-64.zip',xray]);
  files.push(['SHA256SUMS',Buffer.from(files.map(([n,d])=>`${sha(d)}  ${n}\n`).join(''))]);
  return tar(files);
}
async function boot(mode,{persist=false,onLine=()=>{}}={}){
  if(!fs.lstatSync(disk).isFile())throw Error('DISK_MISSING');
  fs.mkdirSync(logs,{recursive:true});
  // A throwaway run uses a temporary overlay; only a persistent one locks the disk.
  const lock=path.join(lab,'gateway.running');let fd=null;
  if(persist)fd=fs.openSync(lock,'wx');else if(fs.existsSync(lock))throw Error('DISK_IN_USE');
  const stamp=`${mode.split(' ')[0]}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,image=path.join(logs,stamp+'.payload.tar'),log=path.join(logs,stamp+'.log');
  let child,listener;
  const release=()=>{if(fd!==null){fs.closeSync(fd);fs.unlinkSync(lock);}fs.rmSync(image,{force:true});};
  try{
    fs.writeFileSync(image,payload(mode),{flag:'wx'});fs.truncateSync(image,Math.ceil(fs.statSync(image).size/1048576)*1048576);
    listener=net.createServer();await new Promise((ok,no)=>{listener.once('error',no);listener.listen(0,'127.0.0.1',ok);});
    const connected=new Promise(r=>listener.once('connection',s=>{listener.close();r(s);}));
    const args=['-no-user-config','-nodefaults','-name','homenet-core','-machine','q35','-accel','whpx','-smp','4','-m','4096','-display','none','-monitor','none','-nic','none','-no-reboot',
      '-chardev','stdio,id=con,signal=off','-serial','chardev:con','-serial',`tcp:127.0.0.1:${listener.address().port}`,
      '-drive',`file=${disk},format=qcow2,if=none,id=sys${persist?'':',snapshot=on'}`,'-device','virtio-blk-pci,drive=sys,bootindex=1',
      '-drive',`file=${image},format=raw,if=none,id=pl,readonly=on`,'-device','virtio-blk-pci,drive=pl,serial=hnpayload'];
    child=spawn(qemu,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});
    const out=fs.createWriteStream(log);let pending='';
    child.stdout.on('data',d=>{out.write(d);pending+=d.toString('latin1');let i;while((i=pending.indexOf('\n'))>=0){onLine(pending.slice(0,i).trimEnd());pending=pending.slice(i+1);}});
    let err='';child.stderr.on('data',d=>{err+=d;out.write(d);});
    const exit=new Promise(r=>{child.once('error',e=>r({code:-1,err:e.message}));child.once('exit',code=>r({code,err}));}).then(r=>{out.end();release();return r;});
    let startupTimer;
    const serial=await Promise.race([connected,exit.then(r=>{throw Error('QEMU_EXITED '+r.err);}),new Promise(resolve=>{startupTimer=setTimeout(()=>resolve(null),90000);})]).finally(()=>clearTimeout(startupTimer));
    if(!serial){child.kill();await exit;throw Error('QEMU_SERIAL_TIMEOUT');}
    serial.on('error',()=>{});
    return {child,serial,exit,log};
  }catch(e){listener?.close();if(!child)release();throw e;}
}
module.exports={boot,delay,payload,tar};
