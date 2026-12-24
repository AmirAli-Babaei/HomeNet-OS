'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const R=require('../D5H_04B_ENV_R2/lab.cjs');
const {endState,readRun}=require('../D5H_04B_A/check22.cjs');
const {compileExport}=require('../lab/openwrt-policy-panel/compile.cjs');
const {payload}=require('./target.cjs');
const probe=process.argv[2],id=process.argv[3];
assert.match(probe,/^4b-\d{8}T\d{6}Z-probe$/);
assert.match(id,/^4b-\d{8}T\d{6}Z-task$/);
assert.equal(process.argv.length,4);
const read=file=>fs.readFileSync(path.join('reports','d5h',id,file));
const launch=JSON.parse(read('launch.json')),result=JSON.parse(read('result.json'));
const log=read('guest.log'),boot=read('boot.log');
const bundles=['STRICT','PREFERRED'].map(mode=>JSON.parse(read(mode+'.json')));
const plan=bundles.flatMap(bundle=>compileExport(bundle).flows);
const payloadFile=launch.task?.file;
assert(['run.sh','run2.sh'].some(file=>payloadFile==='lab/d5h-4b-'+probe+'/'+file));
const script=fs.readFileSync(payloadFile,'utf8').replace(/\r\n/g,'\n');
assert.equal(script,payload(bundles));
assert.deepEqual(launch.task,{file:payloadFile,sha256:sha(script)});
readRun(probe);
R.requireReady(payloadFile,launch.actual,launch.qemuSHA256);
const baseline=JSON.parse(fs.readFileSync('reports/d5h/'+probe+'/launch.json'));
for(const k of ['runner','actual','qemuSHA256','v','kernel','initrd','label','model'])assert.equal(launch[k],baseline[k]);
assert.equal(id,'4b-'+launch.id+'-task');
assert.equal(launch.cmd,'task');
assert.match(launch.nonce,/^[a-f0-9]{24}$/);
assert.notEqual(launch.nonce,baseline.nonce);
assert.deepEqual(launch.argv,R.args('<verified.iso>',launch.label,launch.nonce));
assert.equal(sha(R.guest(launch.nonce,script)),launch.autorun);
assert.equal(sha(log),result.guestLogSHA256);
assert.equal(sha(boot),result.bootLogSHA256);
assert.equal(result.status,'TASK_EXIT_OK_REVIEW_REQUIRED');
assert.equal(result.error,null);
assert.equal(result.exit,0);
assert.equal(result.stderr.trim(),'');
assert.deepEqual(result.shutdown,R.shutdown(boot.toString()));
const shutdown=endState(boot.toString());
const clean=log.toString().replace(/\x1b\[[\d;]*m/g,'').replaceAll('\r','');
const markers=['START','ISOLATION','COUNTER_OK','NETNS_OK','ISOLATION_AFTER','PROBE_OK','TASK_BEGIN','TASK_END','EXIT 0']
  .map(x=>'HN '+launch.nonce+' '+x);
assert.deepEqual(clean.split('\n').filter(l=>l.startsWith('HN ')),markers);
assert.doesNotMatch(clean,/^(?:default |IPv[46] routes default|Traceback|failed at line)/m);
for(const pattern of [/^lo\s+/gm,/^vda_ro=1 sr0_ro=1$/gm,/^IPv4 routes local 127\./gm,/^IPv6 routes local ::1 /gm])
  assert.equal(clean.match(pattern)?.length,3);
const inside=clean.split(markers[6]+'\n')[1].split('\n'+markers[7]+'\n')[0];
const records=inside.split('\n').filter(x=>x.startsWith('B2A ')).map(x=>JSON.parse(x.slice(4)));
function assess(plan,records,nonce){
  assert.equal(records.length,13);
  assert.deepEqual(records[12],{kind:'done',nonce,namespaces_removed:3});
  const keys=['input','denied','DSL','FIBER','CELLULAR','tx_DSL','tx_FIBER','tx_CELLULAR','peer_DSL','peer_FIBER','peer_CELLULAR'];
  let lastEnd=0;
  return plan.map((p,i)=>{
    const x=records[i],allow=p.action==='accept';
    assert.deepEqual([x.kind,x.case,x.ip,x.strict,x.device,x.direction,x.sport,x.dport],
      ['flow',p.phase,'v'+p.family,true,'phone','up',35101+i,45101+i]);
    const routes=[[100,'wan1'],[200,'wan2'],[300,'wan3']];
    if(p.phase.endsWith('_outage'))routes.shift();
    assert.deepEqual(x.routes,routes);
    assert.deepEqual(x.tx,Array(8).fill(512));
    assert(Number.isSafeInteger(x.elapsed_ns)&&x.elapsed_ns>0);
    assert(Number.isSafeInteger(x.start_ns)&&x.start_ns>=lastEnd);
    lastEnd=x.start_ns+x.elapsed_ns;
    assert(Number.isSafeInteger(lastEnd));
    assert.deepEqual(Object.keys(x.before).sort(),keys.slice().sort());
    assert.deepEqual(Object.keys(x.after).sort(),keys.slice().sort());
    const permits=keys.map(key=>{
      const route=key.replace(/^(tx_|peer_)/,'');
      if(key==='input'||key==='denied'&&!allow||allow&&route===p.wan)return 8;
      return 0;
    });
    for (const [j,key] of keys.entries()){
      const [p0,b0]=x.before[key],[p1,b1]=x.after[key];
      const baseline=i>0 && /^(tx_|peer_)/.test(key)?records[i-1].after[key]:[0,0];
      assert.deepEqual([p0,b0],baseline,'unexpected counter baseline '+key);
      assert([p0,b0,p1,b1].every(n=>Number.isSafeInteger(n)&&n>=0));
      assert.equal(p1-p0,permits[j],key);
      assert(permits[j]?b1-b0>=permits[j]*512:b1===b0,key);
    }
    assert.deepEqual(x.rx.slice().sort((a,b)=>a[0]-b[0]),allow?Array.from({length:8},(_,j)=>[j,p.wan,512]):[]);
    return {phase:p.phase,family:p.family,expected:p.wan,observed:x.rx[0]?.[1]??null,received:x.rx.length,denied:x.after.denied[0]-x.before.denied[0]};
  });
}
const rows=assess(plan,records,launch.nonce);
for(const mutate of [
  copy=>copy[2].rx.push([0,'FIBER',512]),
  copy=>copy[8].before.tx_FIBER[0]++,
  copy=>copy[0].routes.reverse(),
  copy=>copy[1].start_ns=copy[0].start_ns,
  copy=>copy.pop()
]){
  const copy=structuredClone(records);mutate(copy);
  assert.throws(()=>assess(plan,copy,launch.nonce));
}
console.log(JSON.stringify({schema:1,kind:'forwarding-lab',status:'PASS',id,shutdown,negativeControls:5,rows},null,2));
