'use strict';
// Read-only evidence review. Never creates approval records or starts a guest.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const root=process.cwd(), env='D5H_04B_ENV_R2',sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=f=>{
 let file=root;
 for(const part of f.split('/')){
  a(/^[\w.-]+$/.test(part)&&!['.','..'].includes(part));
  file=path.join(file,part);a(!fs.lstatSync(file).isSymbolicLink());
 }
 return fs.readFileSync(file);
};
const clean=x=>x.replace(/\x1b\[[\d;]*[a-zA-Z]/g,'').replace(/\r/g,'');
const lines=(s,p)=>s.split('\n').filter(l=>p.test(l)).length;
function endState(raw){
 const s=clean(raw);
 const failed=s.split('\n').filter(l=>/\[\s*FAILED\s*\]|Failed unmounting/.test(l));
 a(!/kernel panic|out of memory:|BUG:|watchdog:.*lockup|I\/O error|timed out waiting for device/i.test(s),'other shutdown or kernel fault');
 a(/\breboot:\s*Power down\b/i.test(s),'no power down');
 if(!failed.length)return 'NO_FAILED_UNIT_OBSERVED';
 a.equal(failed.length,1,'additional failures');
 a(/^\s*\[\s*FAILED\s*\]\s+Failed unmounting \/run\/archiso\/copytoram\.?\s*$/.test(failed[0]),'unexpected failure');
 let offset=-1;
 for(const key of ['Mounting /run/archiso/copytoram (tmpfs)','Copying squashfs image to RAM...done.',
     'Unmounting /run/archiso/copytoram','Failed unmounting /run/archiso/copytoram',
     'Reached target System Shutdown','reboot: Power down']){
   offset=s.indexOf(key,offset+1);a(offset>=0,'missing or unordered '+key);
 }
 for(const target of ['bootmnt','cowspace','sfs/airootfs'])a(s.includes('Unmounted /run/archiso/'+target+'.'),'other unmount missing');
 return 'COPYTORAM_UNMOUNT_FAILED_CLEAN_RELEASE_UNKNOWN';
}
function readRun(id){
 const m=/^4b-(\d{8}T\d{6}Z)-(probe|task)$/.exec(id);a(m,'supply report directory name only');
 const manifest=read(env+'/SHA256SUMS.txt');
 a.equal(sha(manifest),'6db2e2b84953499c84730cb62b07147c209bbe77a02550221013547451500f79');
 for(const line of manifest.toString().trim().split(/\r?\n/)){
   const [hash,f]=line.split('  ');a.equal(sha(read(env+'/'+f)),hash,f);
 }
 const runner=require(path.join(root,env,'lab.cjs'));
 const f=name=>read('reports/d5h/'+id+'/'+name);
 const j=JSON.parse(f('launch.json')),r=JSON.parse(f('result.json')),g=f('guest.log'),b=f('boot.log');
 const task=j.cmd==='task';
 a.equal(j.id,m[1]);a.equal(j.cmd,m[2]);a.equal(j.runner,'B1R2');a.equal(j.v,'13.03');a.equal(j.label,'RESCUE1303');
 a(/^[a-f0-9]{24}$/.test(j.nonce));
 a.equal(j.actual,'b71b98ba6b92145524cb1a72206b9888a59861ad6fb05d127faf618ca0136891');
 a.equal(j.qemuSHA256,'47d57a6072e0bb3bd98f87926eb129eb1736dfe818c67b3b81ef7ce4edd0b3cd');
 a.equal(j.kernel,'0052b4a8fdaa9e808186f3e6b6fcc58e24d3dbc3d514bab0bf42418cd9349c8a');
 a.equal(j.initrd,'2af587deb9445346f4ce4137419fb77269a188536761e7c54a6fd2ebc16065df');
 a.deepEqual(j.argv,runner.args('<verified.iso>',j.label,j.nonce));
 a.equal(sha(g),r.guestLogSHA256);a.equal(sha(b),r.bootLogSHA256);
 a.equal(r.error,null);a.equal(r.exit,0);a.equal(r.status,task?'TASK_EXIT_OK_REVIEW_REQUIRED':'PROBE_OK');
 a.equal(r.stderr.trim(),'','review QEMU stderr');
 a.deepEqual(runner.shutdown(b.toString()),r.shutdown);
 let body;
 if(task){
  const k=/^lab\/d5h-4b-(4b-\d{8}T\d{6}Z-probe)\/run\.sh$/.exec(j.task.file);a(k);
  body=read(j.task.file).toString().replace(/\r\n/g,'\n');
  a.equal(sha(body),j.task.sha256);
  a.equal(sha(body),'9af3d9da3884554ba4579d06a22e77e794add10c745dec4a07e89a8efa0877f2','Unexpected B2A 2.2 payload');
  runner.requireReady(j.task.file,j.actual,j.qemuSHA256);readRun(k[1]);
 }else a.equal(j.task,null);
 a.equal(j.autorun,sha(runner.guest(j.nonce,body)));
 a(runner.ok(r.exit,g.toString(),j.nonce,task),'bad guest markers');
 const s=clean(g.toString());
 for(const key of ['hn_forward','counter packets 0 bytes 0 drop','labB@','192.0.2.1/30','2001:db8:4b::1/64','rate 20Mbit','ceil 20Mbit'])a(s.includes(key),key);
 for(const p of [/^vda_ro=1 sr0_ro=1$/, /^lo\s+/,/^IPv4 routes local 127\./,/^IPv6 routes local ::1 /])a.equal(lines(s,p),task?3:2);
 a(!/^default\s|^IPv[46] routes default|^failed at line|^Traceback/m.test(s));
 const shutdown=endState(b.toString());
 return {id,task,shutdown,s,nonce:j.nonce};
}
const paths=['DSL','FIBER','CELLULAR'];
const cases=['control_FIBER','control_CELLULAR','C01','C02','C03'];
const fixed={control_FIBER:'FIBER',control_CELLULAR:'CELLULAR',C01:'DSL',C02:'DENY',C03:'FIBER'};
const meters=k=>[k,'tx_'+k,'peer_'+k];
function judge(x,expected){
 a.equal(expected,fixed[x.case]);
 a([...paths,'DENY'].includes(expected));
 const strict=['C01','C02'].includes(x.case);
 a.equal(x.strict,strict);a.equal(x.direction,'up');a.equal(x.device,'phone');
 a(Number.isSafeInteger(x.elapsed_ns)&&x.elapsed_ns>0&&Number.isSafeInteger(x.start_ns)&&x.start_ns>0);
 a(Array.isArray(x.tx)&&Array.isArray(x.rx));
 a.deepEqual(x.tx,Array(8).fill(512));
 const unique=new Set(),byPath={DSL:0,FIBER:0,CELLULAR:0};
 for(const [seq,p,len] of x.rx){
  a(Number.isInteger(seq)&&seq>=0&&seq<8&&paths.includes(p)&&len===512);
  unique.add(seq);byPath[p]+=len;
 }
 const keys=['input',...paths.flatMap(meters),...(strict?['denied']:[])];
 for(const snap of [x.before,x.after])a.deepEqual(Object.keys(snap).sort(),[...keys].sort());
 const dif={};
 for(const k of keys){
  const start=x.before[k],end=x.after[k];
  for(const z of [start,end])a(Array.isArray(z)&&z.length===2&&z.every(n=>Number.isSafeInteger(n)&&n>=0));
  dif[k]=end.map((n,i)=>n-start[i]);a(dif[k].every(n=>n>=0));
 }
 const routeSet=[[100,'wan1'],[200,'wan2'],[300,'wan3']];
 if(x.case==='C02'||x.case==='C03')routeSet.shift();
 if(x.case==='control_FIBER')routeSet.unshift([5,'wan2']);
 if(x.case==='control_CELLULAR')routeSet.unshift([5,'wan3']);
 a.deepEqual(x.routes,routeSet,'unexpected route state');
 const leak=paths.some(k=>k!==expected&&(byPath[k]>0||meters(k).some(m=>dif[m].some(n=>n!==0))));
 const n=expected==='DENY'?0:8;
 const rawOk=keys.every(k=>{
   const want=k==='input'?8:k==='denied'?8-n:meters(expected).includes(k)?n:0;
   return dif[k][0]===want && (want===0?dif[k][1]===0:dif[k][1]>=want*512);
 });
 const status=leak?'FAIL':!rawOk||unique.size!==n||x.rx.length!==n?'INCONCLUSIVE':'PASS';
 return {ip:x.ip,case:x.case,expected,status,txBytes:4096,uniqueBytes:unique.size*512,deltaBytes:(unique.size-n)*512,
    missingAtSink:8-unique.size,duplicates:x.rx.length-unique.size,byPath,dif,start_ns:x.start_ns,elapsed_ns:x.elapsed_ns};
}
function assess(run,model){
 a(run.task);
 const payload=run.s.split('HN '+run.nonce+' TASK_BEGIN\n')[1].split('HN '+run.nonce+' TASK_END')[0];
 const flows=payload.split('\n').filter(s=>s.startsWith('B2A ')).map(l=>JSON.parse(l.slice(4)));
 a.deepEqual(flows.pop(),{kind:'done',nonce:run.nonce,namespaces_removed:3});a.equal(flows.length,10);
 const rows=[];
 let last=0;
 for(const ip of ['v4','v6']){
   const set=[];let previous;
   for(const id of cases){
    const x=flows.shift();a(x.kind==='flow'&&x.ip===ip&&x.case===id);a(x.start_ns>=last);last=x.start_ns+x.elapsed_ns;
    const seq=(ip==='v4'?40:60)+cases.indexOf(id)+2;
    a(x.sport===35100+seq&&x.dport===45100+seq);
    const exp=fixed[id];
    if(!id.startsWith('control_')){
     const refs=model.decisions.filter(y=>y.ip===ip&&y.id===id&&y.device==='phone');
     a.equal(refs.length,1);a.equal(refs[0].action,exp==='DENY'?'DENY':'ALLOW');
     a.equal(refs[0].wan,exp==='DENY'?null:exp);
    }
    const row=judge(x,exp);
    if(id==='C02' && !require('node:util').isDeepStrictEqual(previous,x.before) && row.status!=='FAIL')row.status='INCONCLUSIVE';
    previous=x.after;set.push(row);
   }
   if(set[0].status!=='PASS'||set[1].status!=='PASS'||set[2].status!=='PASS'||set[4].status!=='PASS'){
    if(set[3].status==='PASS')set[3].status='INCONCLUSIVE';
   }
   rows.push(...set);
 }
 // Both IP families must have all positive controls and allowed flows.
 if(rows.some(r=>r.case!=='C02'&&r.status!=='PASS'))
  for(const row of rows)if(row.case==='C02'&&row.status==='PASS')row.status='INCONCLUSIVE';
 return rows;
}
if(require.main===module){
 try{
   const run=readRun(process.argv[2]);
   console.log(JSON.stringify({id:run.id,shutdown:run.shutdown,verified:'EVIDENCE_ONLY',task:run.task}));
   if(run.task){
    const data=read('D5H_04B/V4_MODEL.json');
    a.equal(sha(data),'d91ab9385661bb9045f55ae85f5e7af8c0b956f57576c1bf158287ce26b1a316');
    const rows=assess(run,JSON.parse(data));
    console.log(JSON.stringify(rows,null,2));if(rows.some(r=>r.status!=='PASS'))process.exitCode=2;
   }
 }catch(e){console.error(e.message);process.exitCode=1}
}
module.exports={endState,judge,assess,readRun};
