'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {Monitor,History,delta,traffic,sessionTraffic}=require('./monitor.cjs');
const {clientCount}=require('./browser-provider.cjs');
const {D5HAdapter}=require('./adapter.cjs');
const fixture=require('../../reports/d5h/device-readonly-20261221T102108Z/PHASE5B_CAPTURE_R3.json');
function sample(at=Date.now(),state='connected'){const x=D5HAdapter.fromWebUICapture(structuredClone(fixture));x.capturedAt=new Date(at).toISOString();x.interfaces[0].state=state;x.lan={connectedCount:3};return x;}
test('counter reset, rollover and discontinuity are distinguished',()=>{
  assert.deepEqual(delta('4294967294','3',{bits:32,rolloverConfirmed:true}),{kind:'ROLLOVER',value:'5'});
  assert.equal(delta('100','2').kind,'DISCONTINUITY');assert.equal(delta('100','120',{reset:true}).kind,'RESET');assert.equal(delta(null,'2').kind,'MISSING');assert.throws(()=>delta('-1','2'));
});
test('traffic rates, exact totals and missing identity',()=>{
  const a={interfaceId:'lab0',wanId:'labwan',counterEpoch:'1',capturedAt:'2026-12-21T00:00:00Z',rxBytes:'100',txBytes:'100',rxPackets:'1',txPackets:'1'};
  const b={...a,capturedAt:'2026-12-21T00:00:02Z',rxBytes:'300',txBytes:'200',rxPackets:'3',txPackets:'2'};
  const measured=traffic(a,b);assert.equal(measured.rates.downloadBps,800);assert.equal(measured.rates.uploadBps,400);assert.equal(measured.total.rxBytes,'300');assert.equal(sessionTraffic({},measured).rxBytes,'200');assert.equal(traffic(a,{...b,counterEpoch:'2'}).status,'UNAVAILABLE');assert.equal(traffic(a,{...b,rxBytes:null}).rates.downloadBps,null);
});
test('overlap, timeout and recovery',async()=>{
  let resolve,calls=0;const m=new Monitor({provider:()=>{calls++;return calls===1?new Promise(r=>resolve=r):sample();},timeoutMs:10});
  const first=m.poll();await Promise.resolve();assert.equal((await m.poll()).status,'OVERLAP_SKIPPED');assert.equal((await first).error,'TIMEOUT');assert.equal((await m.poll()).status,'OVERLAP_SKIPPED');resolve(sample());await new Promise(r=>setImmediate(r));assert.equal((await m.poll()).status,'LIVE');assert.equal(calls,2);
});
test('connection loss, session expiration, backoff and stale',async()=>{
  let now=Date.now(),code=null;const m=new Monitor({clock:()=>now,provider:async()=>{if(code)throw Object.assign(Error('hidden'),{code});return sample(now);}});
  assert.equal((await m.poll()).status,'LIVE');now+=31000;assert.equal(m.status().status,'STALE');code='CONNECTION_LOST';assert.equal((await m.poll()).nextDelayMs,20000);code=null;now+=1000;assert.equal((await m.poll()).status,'LIVE');code='SESSION_EXPIRED';assert.equal((await m.poll()).error,'SESSION_EXPIRED');
});
test('malformed provider snapshot and source mismatch fail closed',async()=>{
  const m=new Monitor({provider:async()=>({})});assert.equal((await m.poll()).status,'ERROR');
  const n=new Monitor({provider:async()=>({...sample(),source:'d5h-mock'})});assert.equal((await n.poll()).status,'ERROR');
});
test('bounded history and restart recovery preserves no private values',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hn-monitor-'));try{const file=path.join(dir,'history.json');const h=new History(file,2);const now=Date.now();for(let i=0;i<3;i++){const x=sample(now+i);x.lan.MAC='PRIVATE';h.add(x,{at:x.capturedAt,code:'CONNECTED',source:x.source});}assert.equal(h.samples.length,2);assert.equal(h.events.length,2);assert.doesNotMatch(fs.readFileSync(file,'utf8'),/PRIVATE/);const restored=new History(file,2);assert.equal(restored.samples.length,2);assert.equal(new Monitor({provider:async()=>sample(),history:restored}).status().status,'STALE');}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('client data is reduced to count; missing fields remain unavailable',()=>{
  assert.equal(clientCount({OnlineItems:[{MAC:'private'},{IP:'internal'}]}),2);assert.equal(clientCount({}),null);assert.equal(sample().capabilities.traffic,'UNAVAILABLE');
});
test('real DHCP display capture maps only server enable state',()=>{
  const capture=require('../../reports/d5h/phase5c-live-r3-20261221/DHCP_CAPTURE.json');const x=D5HAdapter.fromWebUICapture(capture);assert.equal(x.dhcp.enabled,true);assert.equal(x.capabilities.dhcp,'CONFIRMED');
  const bad=structuredClone(capture);bad.captured.dhcp.body.data.DhcpServerStatus='unknown';assert.throws(()=>D5HAdapter.fromWebUICapture(bad));
});
test('real capture without optional uptime retains independent radio and network values',()=>{
  const dir=path.join(__dirname,'../../reports/d5h/phase5c-qualification-r2-20261221');const file=fs.readdirSync(dir).find(n=>n.startsWith('CAPTURE-'));const raw=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));const x=D5HAdapter.fromWebUICapture(raw);assert.equal(x.uptime,null);assert.equal(x.interfaces[0].state,'connected');assert.equal(x.radio.length,2);
});
