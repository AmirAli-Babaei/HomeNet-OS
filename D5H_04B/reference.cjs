'use strict';
// Run from HomeNet OS. Reads local lab inputs, emits synthetic observations only.
const assert=require('node:assert/strict'),path=require('node:path');
const mod=name=>require(path.resolve('lab/d5h-ui-v4-e41c',name+'.js'));
const S=mod('sample'),E=mod('experiment'),P=mod('policy');
const report={schema:1,source:'V4-e41c',status:'MODEL_ONLY',networkMeasured:false,unit:'decimal bytes',windows:[],decisions:[],ledgerScope:[]};
const req=(device,down=8,up=0)=>({request:{device},down,up});
function add(id,s,requests,sec,expected,groups={}){
 const before=structuredClone(s),r=E.windowStep(s,requests,sec,groups);
 assert.deepEqual(s,before);assert.equal(r.applied,false);
 const totals=Object.fromEntries(r.entry.wans.map(x=>[x.id,Math.round(x.downBytes+x.upBytes)]));
 assert.deepEqual(totals,{FIBER:0,DSL:0,CELLULAR:0,...expected});
 const deviceBytes=r.entry.devices.reduce((t,x)=>t+x.downBytes+x.upBytes,0);
 assert.ok(Math.abs(deviceBytes-Object.values(totals).reduce((a,b)=>a+b,0))<0.01);
 report.windows.push({id,seconds:sec,totals,users:Object.fromEntries(requests.map(({request:{device}})=>[device,r.devices[device]])),
 intervals:r.segments.map(x=>[x.seconds,x.decisions.map(y=>[y.decision,y.wan,y.tunnel])])});
 return r;
}
{
 const {state,requests}=E.scenario('C24');
 const r=add('C24-a',state,requests,1,{CELLULAR:5000000});
 const line=r.entry.wans.find(x=>x.id==='CELLULAR');
 assert.deepEqual([line.downBytes,line.upBytes],[3750000,1250000]);
 add('C24-b',r.next,requests,59,{});
}
{
 const {state,requests}=E.scenario('A05');
 const r=add('A05',state,requests,60,{FIBER:30000000});
 assert.deepEqual(r.segments.map(x=>[x.seconds,x.decisions[0].decision]),[[30,'ALLOW'],[30,'DENY']]);
}
for(const shared of [true,false]){
 const s=S.initial();s.devices.push({...s.devices.find(x=>x.id==='guest'),id:'guest2'});
 const r=add(shared?'C17':'C18',s,['guest','guest2'].map(d=>req(d,20,5)),60,{FIBER:shared?187500000:375000000},{guest:{shared,down:20,up:5}});
 for(const id of ['guest','guest2'])assert.deepEqual(r.devices[id],shared?{down:10,up:2.5}:{down:20,up:5});
}
for(const ip of ['v4','v6']){
 const s=S.initial();
 function decision(id,device,action,wan,tunnel=null){
  const r=P.decide(s,{device,ip});assert.equal(r.applied,false);
  assert.deepEqual([r.decision,r.wan,r.tunnel],[action,wan,tunnel]);report.decisions.push({id,ip,device,action,wan,tunnel});
 }
 decision('C01','phone','ALLOW','DSL');s.links.DSL.ppp=false;
 decision('C02','phone','DENY',null);
 s.devices.find(d=>d.id==='phone').mode='PREFERRED';decision('C03','phone','ALLOW','FIBER');
 s.links.DSL.ppp=true;decision('C19-up','tv','ALLOW','FIBER','T1');
 s.tunnels[0].up=false;decision('C19-down','tv','DENY',null);
 decision('C19-control','phone','ALLOW','DSL');
}
for(const id of ['laptop','guest','iot']){
 const s=S.initial(),r=E.windowStep(s,[req(id)],1);
 const policy=P.decide(r.next,{device:id,destination:'printer'}).decision;
 assert.equal(policy,id==='laptop'?'LOCAL':'DENY');
 report.ledgerScope.push({device:id,printerPolicy:policy,entryLocalForLaptop:r.entry.local});
}
console.log(JSON.stringify(report,null,2));
