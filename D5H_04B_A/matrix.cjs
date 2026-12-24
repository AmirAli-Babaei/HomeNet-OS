'use strict';
// V4 model only. No packets, sockets or host changes.
const a=require('node:assert/strict'),path=require('node:path');
const mod=name=>require(path.resolve('lab/d5h-ui-v4-e41c',name+'.js'));
const S=mod('sample'),E=mod('experiment'),P=mod('policy');
const report={scope:'V4 model only',networkMeasured:false,groups:{},rows:[]};
function row(id,params,expected,actual){
 const pass=JSON.stringify(expected)===JSON.stringify(actual);
 const g=report.groups[id]??={checked:0,failed:0};
 g.checked++;if(!pass)g.failed++;
 report.rows.push({id,params,expected,actual,pass});
}
for(const ip of ['v4','v6'])for(let m=0;m<64;m++){
 const s=S.initial(), bit=k=>Boolean(m&(1<<k));
 s.links.DSL.ppp=bit(0);s.links.FIBER.internet=bit(1);
 s.tunnels[0].up=bit(2);s.tunnels[0][ip]=bit(3);
 s.cellAllowed=bit(4);s.links.DSL[ip]=bit(5);
 const input={ip,dslPPP:bit(0),fiberInternet:bit(1),T1:bit(2),tunnelFamily:bit(3),cell:bit(4),dslFamily:bit(5)};
 const dec=device=>{const r=P.decide(s,{device,ip});a.equal(r.applied,false);return [r.decision,r.wan,r.tunnel]};
 const deny=['DENY',null,null];
 row('C01-C02',input,bit(0)&&bit(5)?['ALLOW','DSL',null]:deny,dec('phone'));
 row('C19',input,bit(1)&&bit(2)&&bit(3)?['ALLOW','FIBER','T1']:deny,dec('tv'));
}
for(const id of ['A05','C24','C17','C18']){
 for(const width of [1,2,3,7,11,17,29,30,31,59,60]){
  let s,req,groups={};
  if(id.startsWith('C1')){
   s=S.initial();s.devices.push({...s.devices.find(x=>x.id==='guest'),id:'guest2'});
   req=['guest','guest2'].map(device=>({request:{device},down:20,up:5}));
   groups={guest:{shared:id==='C17',down:20,up:5}};
  }else{const t=E.scenario(id);s=t.state;req=t.requests}
  let down=0,up=0,other=0,elapsed=0;
  while(elapsed<60){
   const dt=Math.min(60-elapsed,width),r=E.windowStep(s,req,dt,groups);
   a.equal(r.applied,false);s=r.next;elapsed+=dt;
   for(const v of r.entry.wans){
    if(v.id===(id==='C24'?'CELLULAR':'FIBER')){down+=v.downBytes;up+=v.upBytes}
    else other+=v.downBytes+v.upBytes;
   }
   const expect=id==='C24'?[3750000,1250000]:id==='A05'?[Math.min(30,elapsed)*1e6,0]:
      [20,5].map(x=>x*125000*elapsed*(id==='C18'?2:1));
   row(id,{width,elapsed},[...expect,0],[down,up,other].map(Math.round));
  }
 }
}
console.log(JSON.stringify(report));
if(report.rows.some(r=>!r.pass))process.exitCode=2;
