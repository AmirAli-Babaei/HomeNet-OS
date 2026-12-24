'use strict';
// Traceable synthetic acceptance cases C01–C30. Complete output is JSONL.
const a=require('node:assert/strict');
const S=require('./sample.js'), P=require('./policy.js'), B=require('./bandwidth.js');
const C=require('./capacity.js'), M=require('./metadata.js'), E=require('./experiment.js');
const dev=(s,id)=>s.devices.find(x=>x.id===id);
const pin=({wan,tunnel,generation})=>({wan,tunnel,generation});
const route=(s,device,request={})=>{
 const d=P.decide(s,{device,...request});a.equal(d.applied,false);return d;
};
const demand=(device,flow='case-1',down=50,up=10)=>({request:{device,flow},down,up});
const close=(actual,expected)=>a.ok(Math.abs(actual-expected)<1e-8,actual+' vs '+expected);
const ids=new Set();
function test(id,fn){
 a.ok(!ids.has(id));ids.add(id);
 try{
  const result=fn(S.initial());
  console.log(JSON.stringify({id,pass:true,result,applied:false}));
 }catch(error){console.error(id,error);process.exitCode=1;}
}
test('C01',s=>{
 for(const ip of ['v4','v6']){
  const d=route(s,'phone',{ip});a.equal(d.wan,'DSL');a.equal(d.tunnel,null);
  a.deepEqual(d.rejected.map(x=>x.wan),['FIBER','CELLULAR']);
 }
 return 'DSL only, v4/v6';
});
test('C02',s=>{
 const previous=pin(route(s,'phone'));s.links.DSL.ppp=false;
 for(const ip of ['v4','v6']){
  const d=route(s,'phone',{previous,ip});a.equal(d.decision,'DENY');a.equal(d.session,'INTERRUPTED');
 }
 a.equal(route(s,'phone',{destination:'printer'}).decision,'LOCAL');
 const r=E.windowStep(s,[demand('phone')],60);
 a.deepEqual(Object.values(r.used),[0,0,0]);return r.used;
});
test('C03',s=>{
 dev(s,'phone').mode='PREFERRED';const l=s.links.DSL;l.internet=false;
 const before=route(s,'phone');a.equal(before.wan,'FIBER');
 s.links.FIBER.enabled=false;a.equal(route(s,'phone').decision,'DENY');s.links.FIBER.enabled=true;
 const points=[];
 for(let i=0;i<=30;i++){
   s.now=101+i;s.links.DSL=P.advance(s.links.DSL,3,s.now);
   const d=route(s,'phone');a.equal(d.wan,i===30?'DSL':'FIBER');
   if([0,29,30].includes(i))points.push([i,d.wan]);
 }
 a.equal(route(s,'phone',{previous:pin(before)}).wan,'FIBER');return points;
});
test('C04',s=>{
 dev(s,'console').mode='GAMING';const events=[];
 for(const [t,rtt,loss,jitter,want] of [[100,12,0,1,'DSL'],[101,13,0,1,'DSL'],[102,35,5,21,'FIBER']]){
   s.now=t;Object.assign(s.links.DSL,{rtt,loss,jitter,lastOK:t});
   const d=route(s,'console');a.equal(d.wan,want);events.push([t,rtt,loss,jitter,d.wan,d.reason]);
 }
 return events;
});
test('C05',s=>{
 const got=['game','download'].map(app=>route(s,'desktop',{app}).wan);
 a.deepEqual(got,['DSL','FIBER']);return got;
});
test('C06',s=>{
 const r=route(s,'tv',{app:'unknown'});a.match(r.reason,/نامعلوم/);a.equal(r.tunnel,'T1');
 s.tunnels[0].up=false;a.equal(route(s,'tv',{app:'unknown'}).decision,'DENY');
 return 'unknown label, hard VPN preserved';
});
test('C07',s=>{
 // Declared tolerance [73%,77%]. The second branch checks the stricter historical reference.
 const flows={FIBER:0,DSL:0},bytes={FIBER:0,DSL:0};
 for(let i=0;i<10000;i++){
  const w=route(s,'desktop',{flow:'case-'+i}).wan;
  flows[w]++;bytes[w]+=w==='FIBER'?1000:9000;
 }
 a.ok(flows.FIBER>=7300&&flows.FIBER<=7700);a.equal(flows.FIBER,7493);a.equal(flows.DSL,2507);
 a.notEqual(bytes.FIBER/(bytes.FIBER+bytes.DSL),flows.FIBER/10000);return {flows,bytes};
});
test('C08',s=>{
 const r=route(s,'desktop');a.ok(['FIBER','DSL'].includes(r.wan));a.ok(!r.bonded);
 a.deepEqual(r,route(s,'desktop'));return r.wan;
});
test('C09',s=>{
 const {down}=C.compare(s.links)[3];
 a.ok(down.estimate>down.single*1.1);a.ok(Object.values(down.contributions).every(x=>x>0));
 close(Object.values(down.contributions).reduce((a,b)=>a+b),down.estimate);
 a.equal(down.measured,null);return down;
});
test('C10',s=>{
 const series=[];
 for(const rtt of [120,140,130,110,180]){
  s.links.DSL.rtt=rtt;
  const r=C.compare(s.links),two=r[3].down,three=r[6].down;
  a.ok(three.penalty>two.penalty&&three.estimate<two.estimate);
  series.push([rtt,two.estimate,three.estimate]);
 }
 return series;
});
const peerInput=()=>({peers:[{id:'p',up:true,allowed:true},{id:'q',up:true,allowed:false}],
 paths:['FIBER','DSL','CELLULAR'].map(wan=>({wan,allowed:true,up:true,warm:true,rtt:40})),
 previous:{wan:'FIBER',peer:'p'},atMs:1000,detectMs:3000,maxPauseMs:5000});
test('C11',()=>{
 const x=peerInput();x.peers[0].up=false;
 const denial=E.continuity(x);a.equal(denial.reason,'PEER');a.equal(denial.healthy.length,3);
 x.peers[1].allowed=true;const r=E.continuity(x);a.equal(r.peer,'q');a.equal(r.reconnect,true);
 return [denial.decision,r.peer];
});
test('C12',()=>{
 const x=peerInput();x.paths[0].up=false;const r=E.continuity(x);
 a.equal(r.pauseMs,3040);a.equal(r.firstMs,4040);a.ok(r.survived&&!r.reconnect);a.equal(r.peer,'p');
 x.maxPauseMs=3000;a.equal(E.continuity(x).reconnect,true);return r;
});
test('C13',s=>{
 const d=dev(s,'desktop');d.mode='PRIORITY';
 const previous=pin(route(s,d.id));a.equal(previous.wan,'FIBER');
 s.links.FIBER.carrier=false;const r=route(s,d.id,{previous});
 a.equal(r.wan,'DSL');a.equal(r.session,'RECONNECT');a.equal(route(s,d.id).wan,'DSL');
 return {wan:r.wan,session:r.session,externalAddress:'UNKNOWN'};
});
test('C14',s=>{
 const results=[];
 for(let t=0;t<=8;t++){
  s.links.DSL.ppp=t>=8;
  const d=route(s,'phone');a.equal(d.wan,t<8?null:'DSL');results.push(d.wan);
 }
 return results;
});
test('C15',s=>{
 dev(s,'desktop').mode='PRIORITY';
 let prev='FIBER';const changes=[];
 for(let t=1;t<=39;t++){
  s.now=100+t;
  s.links.FIBER=P.advance(s.links.FIBER,t<=3||t===8?0:3,s.now);
  const w=route(s,'desktop').wan;
  if(w!==prev){changes.push([t,w]);prev=w;}
 }
 a.deepEqual(changes,[[3,'DSL'],[39,'FIBER']]);return changes;
});
test('C16',s=>{
 dev(s,'phone').mode='WEIGHTED';
 const r=E.windowStep(s,[0,1,8,9].map(n=>demand('phone','case-'+n)),60);
 a.equal(new Set(r.flows.map(f=>f.wan)).size,2);a.equal(r.flows.length,4);
 for(const dir of ['down','up']){
  close(r.flows.reduce((n,f)=>n+f[dir],0),dir==='down'?20:5);
  a.ok(r.flows.every(f=>f[dir]>0));
 }
 close(r.used.FIBER+r.used.DSL,187.5);return r.devices.phone;
});
function guests(s,shared){
 const g=dev(s,'guest');s.devices.push({...g,id:'guest2'});
 return B.plan(s,[demand('guest','first',20,5),demand('guest2','second',20,5)],{guest:{shared,down:20,up:5}});
}
test('C17',s=>{
 const {guest,guest2}=guests(s,true).devices;
 for(const d of [guest,guest2]){close(d.down,10);close(d.up,2.5);}
 return [guest,guest2];
});
test('C18',s=>{
 const {guest,guest2}=guests(s,false).devices;
 for(const d of [guest,guest2]){close(d.down,20);close(d.up,5);}
 return [guest,guest2];
});
test('C19',s=>{
 const previous=pin(route(s,'tv'));a.equal(previous.tunnel,'T1');
 for(const ip of ['v4','v6'])for(const defect of ['up','dns']){
   s.tunnels[0][defect]=false;
   const r=route(s,'tv',{ip,previous});
   a.equal(r.decision,'DENY');a.equal(r.dns,'BLOCKED');
   a.equal(route(s,'phone',{ip}).wan,'DSL');s.tunnels[0][defect]=true;
 }
 return 'blocked T1 failure or DNS, phone unaffected';
});
test('C20',s=>{
 const d=dev(s,'desktop');d.vpn='GROUP';
 a.equal(route(s,'desktop').dns,'T2');a.equal(route(s,'tv').dns,'T1');
 s.tunnels[0].up=false;a.equal(route(s,'tv').decision,'DENY');a.equal(route(s,'desktop').tunnel,'T2');
 s.tunnels.push({...s.tunnels[1],id:'T3'});s.tunnels[1].up=false;
 const selected=route(s,'desktop');a.equal(selected.tunnel,'T3');a.equal(selected.dns,'T3');
 return selected.tunnel;
});
test('C21',s=>{
 s.cellAllowed=true;const tv=dev(s,'tv');tv.allowed.push('CELLULAR');tv.cell=true;
 s.links.FIBER.enabled=false;
 const r=E.windowStep(s,[demand('tv')],10);
 a.equal(r.decisions[0].decision,'DENY');a.equal(r.used.CELLULAR,0);
 a.equal(route(s,'laptop').wan,'CELLULAR');
 s.tunnels[0].allowed.push('CELLULAR');a.equal(route(s,'tv').tunnel,'T1');
 return 'no charge without explicit tunnel WAN';
});
test('C22',s=>{
 s.tunnels[0].up=false;
 for(const device of ['tv','printer']){
   a.equal(route(s,device,{destination:'printer'}).decision,'LOCAL');
   a.equal(route(s,device,{destination:'admin'}).decision,'DENY');
   a.equal(route(s,device).decision,'DENY');
 }
 a.equal(route(s,'guest',{destination:'printer'}).decision,'DENY');return 'print exception only';
});
test('C23',s=>{
 s.links.FIBER.enabled=s.links.DSL.enabled=false;
 const r=E.windowStep(s,[demand('laptop')],60);
 a.equal(r.decisions[0].decision,'DENY');a.equal(r.used.CELLULAR,0);
 a.equal(r.next.links.CELLULAR.quota,s.links.CELLULAR.quota);
 return 'no cellular allocation, no active probes';
});
test('C24',s=>{
 s.cellAllowed=true;s.links.FIBER.enabled=false;s.links.CELLULAR.quota=5;
 const row=demand('laptop');const first=E.windowStep(s,[row],1);
 close(first.used.CELLULAR,5);a.equal(first.next.links.CELLULAR.quota,0);
 row.request.previous=pin(first.decisions[0]);const next=E.windowStep(first.next,[row],1);
 a.equal(next.decisions[0].session,'INTERRUPTED');a.equal(next.used.CELLULAR,0);return [5,0];
});
test('C25',s=>{
 s.clockOK=false;s.cellAllowed=true;s.links.FIBER.enabled=false;s.links.CELLULAR.quota=1;
 const r=E.windowStep(s,[demand('laptop')],60);
 a.equal(r.next.links.CELLULAR.quota,1);a.equal(r.used.CELLULAR,0);a.equal(r.decisions[0].decision,'DENY');
 a.match(r.decisions[0].reason,/زمان/);return r.decisions[0].reason;
});
test('C26',s=>{
 const before=structuredClone(s),candidate=structuredClone(s);
 candidate.groups.home.vpn='REQUIRED';const r=P.propose(s,candidate);
 a.equal(r.ok,false);a.equal(r.applied,false);a.deepEqual(r.state,before);a.deepEqual(s,before);
 a.equal(route(candidate,'phone').decision,'DENY');a.equal(route(r.state,'phone').wan,'DSL');
 return r.reason;
});
test('C27',s=>{
 s.tunnels[0].v6=false;
 for(const destination of ['internet','private']){
   const v6=route(s,'tv',{ip:'v6',destination});
   a.equal(v6.decision,'DENY');a.equal(v6.dns,'BLOCKED');a.equal(route(s,'tv',{destination}).dns,'T1');
 }
 return 'v4 tunneled, v6 blocked';
});
test('C28',s=>{
 for(const destination of ['internet','printer','admin']){
  const r=route(s,'new-identity',{destination});a.equal(r.policy,'QUARANTINE');a.equal(r.decision,'DENY');
 }
 return 'unknown identity isolated';
});
test('C29',()=>{
 const {run}=require('./simulation.js');
 for(const bad of [false,null,[]])a.throws(()=>run(bad),/ورودی/);
 a.deepEqual(run(),run({}));a.equal(run().action,'dsl');a.equal(run().applied,false);
 return 'defaults preserved, invalid inputs rejected';
});
test('C30',()=>{
 for(const kind of ['settings','update']){
   const good=M.sample(kind);a.ok(M.check(good).ok);a.equal(M.check(good).applied,false);
   for(const bad of [{model:'OTHER'},{schema:'3'},{revision:'REV-Z'},{build:'BUILD-2'},{integrity:'UNKNOWN'},
     {integrity:'INVALID'},{kind:'other'},{blob:'forbidden'}]){
     const out=M.check({...good,...bad});a.equal(out.ok,false);a.equal(out.applied,false);
   }
 }
 return 'metadata only, no installation';
});
a.equal(ids.size,30);
