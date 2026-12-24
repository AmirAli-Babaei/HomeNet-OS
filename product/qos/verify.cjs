'use strict';
const fs=require('node:fs'),path=require('node:path');
const a=require('node:assert/strict');
const cp=require('node:child_process');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const R=require('../../D5H_04B_ENV_R2/lab.cjs');
const {endState,readRun}=require('../../D5H_04B_A/check22.cjs');
const [probe,id]=process.argv.slice(2);
a.match(probe,/^4b-\d{8}T\d{6}Z-probe$/);a.match(id,/^4b-\d{8}T\d{6}Z-task$/);
const read=file=>fs.readFileSync(path.join('reports','d5h',id,file));
const launch=JSON.parse(read('launch.json')),result=JSON.parse(read('result.json'));
const log=read('guest.log'),boot=read('boot.log');
const file=launch.task.file;
a(['run.sh','run2.sh'].some(n=>file==='lab/d5h-4b-'+probe+'/'+n));
const script=fs.readFileSync(file,'utf8');
a.equal(script,cp.execFileSync(process.execPath,['product/qos/target.cjs'],{encoding:'utf8'}));
a.deepEqual(launch.task,{file,sha256:sha(script)});
readRun(probe);R.requireReady(file,launch.actual,launch.qemuSHA256);
const baseline=JSON.parse(fs.readFileSync('reports/d5h/'+probe+'/launch.json'));
for(const k of ['runner','actual','qemuSHA256','v','kernel','initrd','label','model'])a.equal(launch[k],baseline[k]);
a.equal(id,'4b-'+launch.id+'-task');a.equal(launch.cmd,'task');
a.match(launch.nonce,/^[a-f0-9]{24}$/);a.notEqual(launch.nonce,baseline.nonce);
a.deepEqual(launch.argv,R.args('<verified.iso>',launch.label,launch.nonce));
a.equal(sha(R.guest(launch.nonce,script)),launch.autorun);
a.equal(sha(log),result.guestLogSHA256);a.equal(sha(boot),result.bootLogSHA256);
a.equal(result.status,'TASK_EXIT_OK_REVIEW_REQUIRED');a.equal(result.error,null);a.equal(result.exit,0);
a.equal(result.stderr.trim(),'');a.deepEqual(result.shutdown,R.shutdown(boot.toString()));
const shutdown=endState(boot.toString());
const clean=log.toString().replace(/\x1b\[[\d;]*m/g,'').replaceAll('\r','');
const markers=['START','ISOLATION','COUNTER_OK','NETNS_OK','ISOLATION_AFTER','PROBE_OK','TASK_BEGIN','TASK_END','EXIT 0']
  .map(x=>'HN '+launch.nonce+' '+x);
a.deepEqual(clean.split('\n').filter(l=>l.startsWith('HN ')),markers);
a.doesNotMatch(clean,/^(?:default |IPv[46] routes default|Traceback|failed at line)/m);
for(const pattern of [/^lo\s+/gm,/^vda_ro=1 sr0_ro=1$/gm,/^IPv4 routes local 127\./gm,/^IPv6 routes local ::1 /gm])a.equal(clean.match(pattern)?.length,3);
const inside=clean.split(markers[6]+'\n')[1].split('\n'+markers[7]+'\n')[0];
const records=inside.split('\n').filter(x=>x.startsWith('HN_QOS ')).map(x=>JSON.parse(x.slice(7)));
a.equal(records.length,7);
a.deepEqual(records[6],{done:true,nonce:launch.nonce,namespaces_removed:2});
const plan=JSON.parse(cp.execFileSync(process.execPath,['product/qos/plan.cjs'],{encoding:'utf8'}));
function assess(records){
  const summary=[];
  let index=0;
  for(const direction of ['down','up']){
    let baselineRates;
    for(const id of ['baseline','C17','C18']){
      const row=records[index++],target=plan.find(p=>p.id===id&&p.dir===direction);
      a.deepEqual([row.id,row.direction,row.demandMbps],[id,direction,direction==='down'?30:8]);
      const {client,server}=row.results;
      a.equal(client.length,2);a.equal(server.length,2);
      const measured=server.map((s,i)=>{
        const c=client[i];
        a.equal(s.start.test_start.protocol,'UDP');a.equal(c.start.test_start.protocol,'UDP');
        a.equal(c.start.connected[0].remote_port,5201+i);
        const sink=s.end.sum_received??s.end.sum;
        const seen=c.end.sum_received;
        a(Number.isFinite(sink.bits_per_second)&&sink.bits_per_second>0);
        a(Number.isFinite(sink.seconds)&&sink.seconds>=5.5);
        a(Number.isSafeInteger(sink.bytes)&&sink.bytes>0);
        a(Number.isFinite(seen?.bits_per_second)&&Math.abs(sink.bits_per_second-seen.bits_per_second)<=sink.bits_per_second*.03);
        return sink.bits_per_second/1e6;
      });
      const starts=server.map(s=>s.start.timestamp.timesecs);
      a(starts.every(Number.isSafeInteger)&&Math.abs(starts[0]-starts[1])<=1);
      if(!target){baselineRates=measured; a.equal(row.classes,null);}
      else{
        const stats=row.classes;
        for(const [i,cap] of target.limits.entries()){
          a(baselineRates[i]>=cap*1.1,'Insufficient baseline capacity');
          a(measured[i]>=cap*.87 && measured[i]<=cap*1.05,'Shaped rate out of range '+id+' '+direction+' '+measured[i]);
          const cls=stats.find(c=>(c.handle??c.classid)==='1:'+10*(i+1));
          a(cls&&cls.stats?.bytes>0&&cls.stats?.packets>0,'Missing queue counters');
          a.deepEqual([cls.rate,cls.ceil],[cap*125000,cap*125000]);
          a(cls.stats.overlimits>0,'No shaping activity');
        }
        const parent=stats.find(c=>(c.handle??c.classid)==='1:1');
        a.deepEqual([parent.rate,parent.ceil],[target.groupMbps*125000,target.groupMbps*125000]);
        a(measured.reduce((x,y)=>x+y,0)<=target.groupMbps*1.05);
      }
      summary.push({id,direction,target:target?.limits??null,measured,aggregate:measured.reduce((a,b)=>a+b,0)});
    }
  }
  return summary;
}
const rows=assess(records);
const fake=structuredClone(records);fake[1].results.server[0].start.test_start.protocol='TCP';
a.throws(()=>assess(fake));
const bad=structuredClone(records);bad[2].results.server[0].end.sum_received={bits_per_second:1e9,seconds:6,bytes:1000};
a.throws(()=>assess(bad));
console.log(JSON.stringify({kind:'qos-lab',schema:1,status:'PASS',id,shutdown,rows},null,2));
