'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process'),assert=require('node:assert/strict');
const {bootFiles,seed}=require('./media.cjs');
const root=path.dirname(__dirname), pack='D5H_04B',lab='lab/d5h-ui-v4-e41c';
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const put=(p,bytes)=>fs.writeFileSync(p,bytes,{flag:'wx'});
function local(name,dir=root){
 assert(!path.isAbsolute(name));
 for(const part of name.split(/[\\/]/)){
  assert(part && part!=='.' && part!=='..' && !part.includes(':'));
  dir=path.join(dir,part);assert(!fs.lstatSync(dir).isSymbolicLink(),'Link not allowed');
 }
 return dir;
}
function checked(file,h){
 const b=fs.readFileSync(local(file));assert.equal(hash(b),h,'Hash mismatch '+file);return b.toString('utf8');
}
function model(){
 const list=checked(pack+'/SHA256SUMS.txt','e3462570b1b37d2520a0c6ab7e311faef78d7008c117be9d0a417fc5dba1564a');
 const rows=list.trim().split(/\r?\n/);assert.equal(rows.length,9);
 for(const row of rows){const [h,f]=row.split('  ');checked(pack+'/'+f,h)}
 const manifest='reports/d5h/20261213T200349Z-phase4a-e41c/SHA256SUMS.csv';
 const lines=checked(manifest,'7bd539a6e13c0d24a390b668d1c145d857b729aa94a3cf9dac6793dd9e087780')
  .split(/\r?\n/).filter(s=>s.startsWith(lab+'/'));
 assert.equal(lines.length,28);
 for(const line of lines){const [file,h]=line.split(',');checked(file,h)}
 const ref=pack+'/reference.cjs',t=spawnSync(process.execPath,['--permission','--allow-fs-read='+lab,'--allow-fs-read='+ref,ref],
  {cwd:root,encoding:'utf8',timeout:30000,env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}});
 assert(t.status===0,t.stderr||'reference.cjs failed');
 assert.deepEqual(JSON.parse(t.stdout),JSON.parse(fs.readFileSync(local(pack+'/V4_MODEL.json'),'utf8')));
 console.log('V4 verified | 28 lab files | 9 packet hashes | reference JSON matches');
}
function parseSum(text,name){
 const m=/^([0-9a-f]{64})(?:[ \t]+\*?([^\r\n]+))?$/i.exec(text.trim());
 assert(m && (!m[2]||m[2]===name),'Incorrect official checksum format/name');
 return m[1].toLowerCase();
}
async function digest(f){
 const h=crypto.createHash('sha256');
 for await(const buf of fs.createReadStream(f)) h.update(buf);
 return h.digest('hex');
}
async function media(v){
 assert.equal(v,'13.03','This offline runner uses the existing 13.03 cache');
 const dir=path.join(process.env.LOCALAPPDATA,'HomeNet4B',v);
 const name='systemrescue-'+v+'-amd64.iso',iso=path.join(dir,name),sum=iso+'.sha256';
 const checksumUrl='https://www.system-rescue.org/releases/'+v+'/'+name+'.sha256';
 const url='https://fastly-cdn.system-rescue.org/releases/'+v+'/'+name;
 console.log(dir);
 const expected=parseSum(fs.readFileSync(local(name+'.sha256',dir),'utf8'),name);
 const actual=await digest(local(name,dir));assert.equal(actual,expected,'ISO checksum mismatch');
 assert.equal(actual,'b71b98ba6b92145524cb1a72206b9888a59861ad6fb05d127faf618ca0136891','Different ISO than B1R');
 console.log('SHA256 OK '+actual);
 return {iso,actual,checksumUrl,url};
}
function guest(nonce,task){
 let script=fs.readFileSync(local('guest.sh',__dirname),'utf8').replace(/\r\n/g,'\n').replaceAll('__NONCE__',nonce);
 if(task){
  const payload=Buffer.from(task).toString('base64').match(/.{1,76}/g).join('\n');
  script+="\nbase64 -d > /run/hn-task.sh <<'HN__BODY'\n"+payload+"\nHN__BODY\n";
  script+="echo 'HN "+nonce+" TASK_BEGIN'\ntimeout -k 5s 1100s unshare --mount --propagation private --net bash /run/hn-task.sh\ncheck_outer\necho 'HN "+nonce+" TASK_END'\n";
 }
 return script;
}
function args(iso,label,nonce){
 return ['-no-user-config','-nodefaults','-machine','pc','-accel','tcg','-cpu','max','-smp','2','-m','4096',
 '-display','none','-monitor','none','-serial','file:boot.log','-serial','file:guest.log','-nic','none','-no-reboot',
 '-drive','file='+iso.replaceAll(',',',,')+',format=raw,if=ide,index=2,media=cdrom,readonly=on',
 '-drive','file=seed.img,format=raw,if=virtio,readonly=on',
 '-kernel','vmlinuz','-initrd','initrd.img','-append',
 'archisobasedir=sysresccd archisolabel='+label+' copytoram setkmap=us ar_source=/dev/vda ar_nowait console=tty0 console=ttyS0,115200n8 homenet4b='+nonce];
}
function ok(status,log,nonce,task){
 const stages=['START','ISOLATION','COUNTER_OK','NETNS_OK','ISOLATION_AFTER','PROBE_OK',...(task?['TASK_BEGIN','TASK_END']:[]),'EXIT 0'];
 const markers=log.split(/\r?\n/).filter(s=>s.startsWith('HN '+nonce+' '));
 return status===0 && JSON.stringify(markers)===JSON.stringify(stages.map(s=>'HN '+nonce+' '+s));
}
function shutdown(boot){
 const text=boot.replace(/\x1b\[[\d;]*[a-zA-Z]/g,'').replace(/\r/g,'');
 return {powerDown:/\breboot:\s*Power down\b/i.test(text),
  bootmntFailure:/Failed unmounting\s+\/run\/archiso\/bootmnt\b/i.test(text),
  unitFailures:(text.match(/\[\s*FAILED\s*\]/g)||[]).length};
}
function requireReady(file,actual,qemuSHA256){
 const m=/^lab\/d5h-4b-(4b-\d{8}T\d{6}Z-probe)\//.exec(file);
 assert(m,'Use the full B1 report directory name after d5h-4b-');
 const read=f=>fs.readFileSync(local('reports/d5h/'+m[1]+'/'+f),'utf8');
 assert(/^\uFEFF?B1R=READY(?:\r?\n|$)/.test(read('B1.md')),'B1R approval record missing');
 const a=JSON.parse(read('launch.json')),r=JSON.parse(read('result.json')),log=read('guest.log');
 const boot=fs.readFileSync(local('reports/d5h/'+m[1]+'/boot.log'));
 assert(a.runner==='B1R2'&&m[1]==='4b-'+a.id+'-probe'&&a.task===null&&a.v==='13.03'&&a.label==='RESCUE1303','Wrong probe');
 assert.deepEqual(a.argv,args('<verified.iso>',a.label,a.nonce),'Launch options changed');
 assert(r.bootLogSHA256===hash(boot)&&shutdown(boot.toString('utf8')).powerDown&&r.error===null,'Missing shutdown evidence');
 assert(a.cmd==='probe'&&a.actual===actual&&a.qemuSHA256===qemuSHA256&&a.autorun===hash(guest(a.nonce)),'Different guest or QEMU');
 assert(r.status==='PROBE_OK'&&r.guestLogSHA256===hash(log)&&ok(r.exit,log,a.nonce,false),'Probe evidence mismatch');
}
async function main(){
 const [cmd,v='13.03',file]=process.argv.slice(2);
 assert(['verify','probe','task'].includes(cmd),'Use verify | probe | task VERSION lab/…/run.sh');
 model(); if(cmd==='verify')return;
 assert(process.platform==='win32' && process.env.LOCALAPPDATA,'Run this on the local Windows project');
 const {iso,actual,checksumUrl,url}=await media(v);
 const {label,kernel,initrd}=bootFiles(iso);console.log('Boot media read',label,kernel.length,initrd.length);
 assert.equal(label,'RESCUE1303');
 let task;
 if(cmd==='task'){
  assert(/^lab\/d5h-4b-[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.sh$/.test(file||''),'Expected relative lab/d5h-4b-<id>/run.sh');
  task=fs.readFileSync(local(file),'utf8').replace(/\r\n/g,'\n');
  assert(task.startsWith('#!/bin/bash\n') && task.length<700000 && !task.includes('\0'));
 }else assert(!file);
 const q=path.join(process.env.ProgramFiles,'qemu','qemu-system-x86_64.exe');
 assert(fs.existsSync(q),'QEMU not installed at '+q);
 const ver=spawnSync(q,['--version'],{encoding:'utf8',timeout:15000,windowsHide:true});
 assert.equal(ver.status,0,'QEMU --version failed');
 const qemuSHA256=await digest(q);
 if(task)requireReady(file,actual,qemuSHA256);
 const id=new Date().toISOString().replaceAll(/[-:]/g,'').slice(0,15)+'Z';
 const dir=path.join(local('reports/d5h'),'4b-'+id+'-'+cmd);
 fs.mkdirSync(dir);
 const nonce=crypto.randomBytes(12).toString('hex'), argv=args(iso,label,nonce);
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hn4b-'));
 const script=guest(nonce,task);
 const info={runner:'B1R2',id,cmd,v,nonce,actual,checksumUrl,url,label,qemu:ver.stdout.trim(),qemuSHA256,
  argv:argv.map(x=>x.replace(iso.replaceAll(',',',,'),'<verified.iso>')),kernel:hash(kernel),initrd:hash(initrd),autorun:hash(script),
  task:task?{file,sha256:hash(task)}:null,model:'V4-e41c verified',node:process.version};
 console.log('Evidence',dir);
 put(path.join(dir,'launch.json'),JSON.stringify(info,null,2));
 try{
  put(path.join(temp,'vmlinuz'),kernel);put(path.join(temp,'initrd.img'),initrd);
  put(path.join(temp,'seed.img'),seed(script));
  console.log('Starting isolated guest. No UI. Timeout '+(task?30:15)+' minutes.');
  const res=spawnSync(q,argv,{cwd:temp,encoding:'utf8',timeout:task?1800000:900000,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='',boot=Buffer.alloc(0);
  for(const name of ['boot.log','guest.log']){
   const p=path.join(temp,name);
   if(fs.existsSync(p)){
    const bytes=fs.readFileSync(p);put(path.join(dir,name),bytes);
    if(name==='guest.log')log=bytes.toString('utf8');else boot=bytes;
   }
  }
  const shutdownCheck=shutdown(boot.toString('utf8'));
  const success=ok(res.status,log,nonce,task)&&!res.error&&shutdownCheck.powerDown;
  const result={status:success?(task?'TASK_EXIT_OK_REVIEW_REQUIRED':'PROBE_OK'):'BLOCKED',exit:res.status,
    error:res.error?.code||null,stderr:res.stderr||'',guestLogSHA256:hash(log),bootLogSHA256:hash(boot),shutdown:shutdownCheck};
  put(path.join(dir,'result.json'),JSON.stringify(result,null,2));
  console.log(result.status,shutdownCheck);
  if(shutdownCheck.unitFailures||shutdownCheck.bootmntFailure)console.warn('Inspect shutdown details in boot.log before issuing B1.md');
  if(!success){console.error('Read result.json, boot.log and guest.log if present');process.exitCode=2}
 }finally{
  // Only short-lived generated files in this newly allocated scratch directory.
  for(const f of ['vmlinuz','initrd.img','seed.img','boot.log','guest.log']){
   const p=path.join(temp,f);if(fs.existsSync(p))fs.unlinkSync(p);
  }
  fs.rmdirSync(temp);
 }
}
module.exports={parseSum,ok,guest,args,model,shutdown,requireReady};
if(require.main===module)main().catch(e=>{console.error(e.message,e.cause?.message||'');process.exitCode=1});
