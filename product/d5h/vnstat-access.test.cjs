'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {decideRequest}=require('./capture.cjs');
const {D5HAdapter,localTransport}=require('./adapter.cjs');
const {delta,traffic,History,Monitor}=require('./monitor.cjs');
const catalog=require('./catalog.cjs');
const fixture=require('../../reports/d5h/device-readonly-20261221T102108Z/PHASE5B_CAPTURE_R3.json');

test('vnStat, LuCI statistics and unqualified statistics endpoint stay blocked',async()=>{
  const origin='http://192.168.0.1';
  for(const candidate of [catalog.traffic.endpoint,'/cgi-bin/luci','/cgi-bin/luci/admin/statistics','/vnstat','/var/lib/vnstat/ccmni'])assert.equal(decideRequest(new URL(candidate,origin),'GET'),'block');
  let requests=0;const transport=localTransport(origin,async()=>{requests++;throw Error('unexpected network call');});
  await assert.rejects(transport({endpoint:catalog.traffic.endpoint,method:'GET'}),{code:'BLOCKED'});assert.equal(requests,0);
});

test('generic counter validation rejects reset, ambiguous rollover, invalid and missing data',()=>{
  assert.deepEqual(delta('100','10',{reset:true}),{kind:'RESET',value:null});
  assert.deepEqual(delta('4294967294','3',{bits:32,rolloverConfirmed:true}),{kind:'ROLLOVER',value:'5'});
  assert.equal(delta('4294967294','3',{bits:32}).kind,'DISCONTINUITY');
  assert.equal(delta(null,'3').kind,'MISSING');
  for(const bad of ['-1','1.5','18446744073709551616','x',Infinity])assert.throws(()=>delta('1',bad),/INVALID_COUNTER/);
});

test('interface mismatch or delayed duplicate timestamp cannot produce a traffic rate',()=>{
  const previous={interfaceId:'lab-cell',wanId:'lab-wan',counterEpoch:'e1',capturedAt:'2026-12-21T00:00:00Z',rxBytes:'10',txBytes:'10',rxPackets:'1',txPackets:'1'};
  const current={...previous,capturedAt:'2026-12-21T00:00:10Z',rxBytes:'20'};
  for(const patch of [{interfaceId:'lab-lan'},{wanId:'other'},{counterEpoch:'e2'},{capturedAt:previous.capturedAt}])assert.equal(traffic(previous,{...current,...patch}).status,'UNAVAILABLE');
  assert.equal(traffic(previous,{...current,rxBytes:null}).rates.downloadBps,null);
});

test('unverified traffic fields cannot leak from recorded device data into local history',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hn-vnstat-gate-'));
  try{
    const file=path.join(dir,'history.json');const history=new History(file,3);
    const snap=D5HAdapter.fromWebUICapture(structuredClone(fixture));
    let now=Date.now();snap.capturedAt=new Date(now).toISOString();snap.traffic={rxBytes:'999999999',interfaceId:'ccmni'};
    const monitor=new Monitor({provider:async()=>snap,history,clock:()=>now});assert.equal((await monitor.poll()).sample.traffic,null);
    now+=31000;assert.equal(monitor.status().status,'STALE');assert.equal(monitor.status().sample.traffic,null);
    assert.equal((await monitor.poll()).status,'ERROR');assert.equal(monitor.status().sample.traffic,null);
    const restarted=new History(file,3);assert.equal(restarted.samples[0].traffic,null);assert.equal(new Monitor({provider:async()=>snap,history:restarted}).status().status,'STALE');
    assert.doesNotMatch(fs.readFileSync(file,'utf8'),/999999999/);
    fs.writeFileSync(file,'{"schema":1,"samples":null,"events":[]}');assert.throws(()=>new History(file,3),/HISTORY_INVALID/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
