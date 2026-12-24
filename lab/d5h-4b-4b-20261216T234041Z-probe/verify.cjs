'use strict';
// Run from the project root. Only consumes recorded evidence and the local V4 policy.
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const sha = data => require('node:crypto').createHash('sha256').update(data).digest('hex');
const R = require('../../D5H_04B_ENV_R2/lab.cjs');
const {endState,readRun} = require('../../D5H_04B_A/check22.cjs');
const manifest = fs.readFileSync('reports/d5h/20261213T200349Z-phase4a-e41c/SHA256SUMS.csv');
assert.equal(sha(manifest),'7bd539a6e13c0d24a390b668d1c145d857b729aa94a3cf9dac6793dd9e087780');
const entries = manifest.toString().split(/\r?\n/).filter(line=>line.startsWith('lab/d5h-ui-v4-e41c/'));
assert.equal(entries.length,28);
for(const line of entries){
  const [file,digest]=line.split(',');
  assert.equal(sha(fs.readFileSync(file)),digest,file);
}
const samples = require('../d5h-ui-v4-e41c/sample.js');
const policy = require('../d5h-ui-v4-e41c/policy.js');
const probe = path.basename(__dirname).slice('d5h-4b-'.length);
const id = process.argv[2];
assert(/^4b-\d{8}T\d{6}Z-task$/.test(id));
const read = file => fs.readFileSync(path.join('reports','d5h',id,file));
const launch = JSON.parse(read('launch.json')), result = JSON.parse(read('result.json'));
const log = read('guest.log'), boot = read('boot.log');
const script = fs.readFileSync(path.join(__dirname,'run.sh'),'utf8');
assert.equal(sha(script),'b205573b3a84d058c4a331219f5dc1b3437eea206f0a7230c1eae673722e2122');
assert.equal(launch.task.file,'lab/d5h-4b-'+probe+'/run.sh');
assert.equal(launch.task.sha256,sha(script));
readRun(probe);
R.requireReady(launch.task.file,launch.actual,launch.qemuSHA256);
const baseline = JSON.parse(fs.readFileSync('reports/d5h/'+probe+'/launch.json'));
for(const key of ['runner','v','actual','label','kernel','initrd','qemuSHA256','model'])
  assert.equal(launch[key],baseline[key]);
assert.equal(id,'4b-'+launch.id+'-task');
assert.equal(launch.cmd,'task');
assert.match(launch.nonce,/^[a-f0-9]{24}$/);
assert.notEqual(launch.nonce,baseline.nonce);
assert.deepEqual(launch.argv,R.args('<verified.iso>',launch.label,launch.nonce));
assert.equal(sha(R.guest(launch.nonce,script)),launch.autorun);
assert.equal(sha(log),result.guestLogSHA256);
assert.equal(sha(boot),result.bootLogSHA256);
assert.equal(result.error,null);
assert.equal(result.stderr.trim(),'');
assert.equal(result.status,'TASK_EXIT_OK_REVIEW_REQUIRED');
const shutdown = endState(boot.toString());
assert.deepEqual(R.shutdown(boot.toString()),result.shutdown);
const s = log.toString().replace(/\x1b\[[0-9;]*m/g,'').replaceAll('\r','');
assert(R.ok(result.exit,s,launch.nonce,true));
assert.doesNotMatch(s,/^default |^Traceback|^failed at line|^IPv[46] routes default/m);
for(const pattern of [/^lo\s+/gm,/^vda_ro=1 sr0_ro=1$/gm,/^IPv4 routes local 127\./gm,/^IPv6 routes local ::1 /gm])
  assert.equal(s.match(pattern)?.length,3);
const markers=s.split('\n').filter(line=>line.startsWith('HN '));
assert.deepEqual(markers,['START','ISOLATION','COUNTER_OK','NETNS_OK','ISOLATION_AFTER',
  'PROBE_OK','TASK_BEGIN','TASK_END','EXIT 0'].map(stage=>'HN '+launch.nonce+' '+stage));
const task = s.split(markers[6]+'\n')[1].split('\n'+markers[7]+'\n')[0]+'\n';
assert.match(task,/^C19_QA_OK 17$/m);
const lines = task.split('\n').filter(l=>l.startsWith('C19 '));
assert.equal(lines.length,1);
const report = JSON.parse(lines[0].slice(4));
assert.equal(report.status,'PASS');
assert.equal(report.cleanup,true);
assert.equal(report.rows.length,16);
const table = ['phase,family,device,route,model,sent,denied,received,bytes,start_ns,end_ns'];
let i=0, lastEnd=0;
for(const phase of ['control','healthy','outage','recovery']){
  const state=samples.initial();
  state.tunnels.find(t=>t.id==='T1').up=phase!=='outage';
  const timing=report.rows[i];
  assert(Number.isSafeInteger(timing.start_ns) && timing.start_ns>lastEnd);
  assert(Number.isSafeInteger(timing.end_ns) && timing.end_ns>timing.start_ns);
  lastEnd=timing.end_ns;
  for(const family of [4,6]) for(const device of ['tv','phone']){
    const row=report.rows[i];
    assert.deepEqual([row.phase,row.device,row.family,row.sport,row.port,row.start_ns,row.end_ns],
      [phase,device,family,35101+i,45101+i,timing.start_ns,timing.end_ns]);
    i++;
    const decision=policy.decide(state,{device,ip:'v'+family});
    const denied=phase==='outage' && device==='tv';
    const target=denied?'DENY':device==='tv'?'T1':'DSL';
    assert.deepEqual([decision.decision,decision.wan,decision.tunnel,decision.applied],
      [denied?'DENY':'ALLOW',denied?null:device==='tv'?'FIBER':'DSL',target==='T1'?'T1':null,false]);
    assert.deepEqual([row.route,row.sent,row.input,row.denied],[denied?'DSL':target,8,8,denied?8:0]);
    const counts={DSL:0,T1:0,CELLULAR:0};
    if(!denied)counts[target]=8;
    for(const k of ['accept','tx','peer','sink'])assert.deepEqual(row[k],counts);
    assert.deepEqual(row.rx.slice().sort((a,b)=>a[0]-b[0]),denied?[]:Array.from({length:8},(_,j)=>[j,target,512]));
    table.push([phase,family,device,row.route,target,row.sent,row.denied,row.rx.length,row.rx.length*512,row.start_ns,row.end_ns].join(','));
  }
}
console.error('PASS 16/16',shutdown);
console.log(table.join('\n'));
