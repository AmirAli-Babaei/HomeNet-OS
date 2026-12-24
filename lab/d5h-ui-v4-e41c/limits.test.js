'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {initial}=require('./sample.js'),B=require('./bandwidth.js'),C=require('./capacity.js');
const {windowStep}=require('./experiment.js');
const P=require('./policy.js');
const demand=(device,down=500,up=100)=>({request:{device},down,up});
const close=(x,v)=>a.ok(Math.abs(x-v)<1e-8,x+' ≠ '+v);
const host=(s,id)=>s.devices.find(d=>d.id===id);
const freeze=v=>{if(v&&typeof v==='object'){Object.freeze(v);Object.values(v).forEach(freeze);}return v;};
test('shared ceiling in state survives simultaneous looser per-member overrides',()=>{
 const s=initial(),requests=['laptop','console'].map(id=>demand(id));
 Object.assign(s.groups.home,{shared:true,down:5,up:1});
 const r=windowStep(freeze(s),requests,60,{home:{shared:false,down:40,up:40}});
 close(r.used.DSL+r.used.FIBER,45);a.equal(r.applied,false);
 close(r.devices.console.down+r.devices.laptop.down,5);
 a.equal(r.next.links.CELLULAR.quota,s.links.CELLULAR.quota);
 const c=structuredClone(s);Object.assign(c.groups.home,{shared:false,down:3,up:2});
 const z=B.plan(c,requests,{home:{shared:true,down:5,up:20}});
 close(z.devices.laptop.down+z.devices.console.down,5);
 close(z.devices.laptop.up+z.devices.console.up,4);
});
test('N062 equal hosts despite forty flows versus one',()=>{
 const s=initial();s.links.FIBER.down=80;
 host(s,'desktop').mode='PRIORITY';host(s,'desktop').priority=1;
 const r=B.plan(s,[...Array.from({length:40},()=>demand('desktop')),demand('laptop')]);
 close(r.devices.desktop.down,40);close(r.devices.laptop.down,40);
});
test('N063 constrained minimum and graceful overload, residual priority',()=>{
 const s=initial();s.links.FIBER.down=60;
 const d=host(s,'desktop'),l=host(s,'laptop');d.mode='PRIORITY';
 d.minDown=l.minDown=15;
 const requests=[demand('desktop'),demand('laptop')];
 const ok=B.plan(s,requests);
 close(ok.devices.desktop.down,25);close(ok.devices.laptop.down,35);a.equal(ok.warnings.length,0);
 d.minDown=l.minDown=50;
 const limited=B.plan(s,requests);
 a.equal(limited.warnings.length,2);close(limited.devices.laptop.down,30);
});
test('N064 burst exhausted across windows, no rate above maximum',()=>{
 const s=initial();Object.assign(host(s,'phone'),{mode:'STRICT',preferred:'FIBER',
   rateDown:10,burstDown:20,burstSeconds:3});
 const requests=[demand('phone')];
 const start=windowStep(s,requests,3);close(start.devices.phone.down,20);
 const after=windowStep(start.next,requests,57);close(after.devices.phone.down,10);
 const combined=windowStep(s,requests,60);close(combined.devices.phone.down,10.5);
 close(start.used.FIBER+after.used.FIBER,combined.used.FIBER);
});
test('N068 N069 quota constrains both directions, no reset, schedule across midnight',()=>{
 const s=initial(),d=host(s,'laptop');d.start=21;d.end=6;d.monthly=6;
 s.hour=21;const first=windowStep(s,[demand('laptop')],60);
 close(first.used.FIBER,6);close(first.next.devices[0].monthly,0);
 a.equal(windowStep(first.next,[demand('laptop')],60).used.FIBER,0);
 s.hour=0;a.equal(P.decide(s,{device:'laptop'}).decision,'ALLOW');
 s.hour=6;a.equal(P.decide(s,{device:'laptop'}).decision,'DENY');
 a.equal(P.decide(s,{device:'laptop',destination:'printer'}).decision,'LOCAL');
});
test('allocation invariants under asymmetric capacity, shared bottlenecks and quotas',()=>{
 const s=initial(),ids=['laptop','desktop','console'];
 // Pre-authorized synthetic flows for the allocation kernel only.
 const devices=s.devices.filter(d=>ids.includes(d.id));
 const links=s.links;
 const flows=ids.flatMap(device=>['DSL','FIBER'].map(wan=>({device,wan,down:80,up:23})));
 for(const cap of [0,0.5,50,1000])for(const quota of [0,1.25,20000])for(const shared of [false,true]){
   links.FIBER.down=cap;links.FIBER.quota=quota;
   const args={devices,links,flows,groups:{home:{shared,down:40,up:15}},hour:12,seconds:60};
   const r=B.allocate(args);
   a.deepEqual(B.allocate(args),r);
   for(const dir of ['down','up']){
     for(const wan of ['DSL','FIBER']){
       const total=r.flows.filter(f=>f.wan===wan).reduce((n,f)=>n+f[dir],0);
       a.ok(total<=links[wan][dir]+1e-8);
     }
     for(const d of devices)a.ok(r.devices[d.id][dir]<=Math.min(d[dir],args.groups.home[dir])+1e-8);
     const used=r.flows.reduce((n,f)=>n+f[dir],0);
     if(shared)a.ok(used<=args.groups.home[dir]+1e-8);
   }
   const spent=r.flows.filter(f=>f.wan==='FIBER').reduce((n,f)=>n+f.down+f.up,0)*60/8;
   a.ok(spent<=quota+1e-8);a.equal(r.applied,false);
 }
});
test('C23 denied WAN cannot reappear in plan, independent check for every mode',()=>{
 for(const mode of require('./sample.js').modes){
  const s=initial();s.links.DSL.ppp=false;s.links.FIBER.carrier=false;
  const d=host(s,'laptop');d.mode=mode;d.preferred='CELLULAR';s.cellAllowed=true;
  const first=P.decide(s,{device:d.id});a.equal(first.wan,'CELLULAR');
  for(const [object,k,invalid] of [[s,'cellAllowed',false],[s,'clockOK',false],[s,'counterOK',false],
    [d,'cell',false],[s.groups.home,'cell',false],[s.links.CELLULAR,'quota',0],[d,'daily',0]]){
   const old=object[k];object[k]=invalid;
   for(const ip of ['v4','v6'])for(const app of ['default','game','download','unknown']){
     const request={device:d.id,ip,app,previous:{wan:first.wan,tunnel:null,generation:first.generation}};
     const r=B.plan(s,[{request,down:10,up:1}]);a.equal(r.decisions[0].decision,'DENY');
     a.deepEqual(r.flows,[]);a.equal(r.applied,false);
   }
   object[k]=old;
  }
 }
});
test('capacity: seven unique combinations, limiting stages, no double-counting or fabricated rates',()=>{
 const s=freeze(initial()),options=freeze(C.defaults());
 const r=C.compare(s.links,options);
 a.equal(new Set(r.map(x=>x.ids.join('-'))).size,7);
 const last=r[6];close(last.down.bound,1316);close(last.up.bound,452);
 close(last.costs[1].downGB,22.5);close(last.costs[1].upGB,3.75);
 close(last.costs[2].cost,315);close(last.costs[0].downGB,2.25);
 a.equal(last.down.single,1000);a.equal(last.down.multi,1316);
 a.ok(last.down.redundancy<=16);a.equal(last.down.measured,null);a.equal(last.up.measured,null);
 for(const key of ['shared','cpu','peer','lan']){
   const x=C.compare(s.links,{...options,[key]:125})[6];
   for(const dir of ['down','up']){
     // V4 direct baselines bypass the peer. Ordinary traffic via that peer still shares its ceiling.
     a.equal(x[dir].bound,125);a.ok(x[dir].estimate<=125);
     a.equal(x[dir].single,key==='peer'?last[dir].single:125);
     a.equal(x[dir].multi,key==='peer'?last[dir].multi:125);
     a.equal(x[dir].viaPeerSingle,125);a.equal(x[dir].viaPeerMulti,125);
   }
 }
 const one=C.compare(s.links,{...options,flows:1,compatible:false})[6];
 a.equal(one.down.bound,null);a.equal(one.down.estimate,null);a.equal(one.down.multi,one.down.single);
 const cut=structuredClone(s.links);cut.FIBER.carrier=false;
 a.equal(C.compare(cut)[3].down.bound,null);
});
test('negative controls reject malformed allocation, capacity, and forged allow',()=>{
 const s=initial(),f=demand('phone');
 for(const bad of [NaN,Infinity,-1,null,'3',false]){
  const links=structuredClone(s.links);links.DSL.down=bad;
  a.throws(()=>C.compare(links));a.throws(()=>B.plan({...s,links},[f]));
  a.throws(()=>B.plan(s,[{...f,up:bad}]));
  a.throws(()=>C.compare(s.links,{...C.defaults(),overhead:bad}));
 }
 for(const v of [[],null,false,{},NaN])a.throws(()=>B.allocate(v));
 a.throws(()=>B.plan(s,[{...f,request:{device:'phone',applied:true}}]));
 a.throws(()=>B.plan(s,[f],{home:{shared:1,down:10,up:5}}));
 a.throws(()=>C.compare(s.links,{...C.defaults(),flows:0}));
 const badResult={...P.decide(s,{device:'phone'}),wan:'CELLULAR'};
 const guard=r=>a.ok(host(s,'phone').allowed.includes(r.wan)&&!r.applied);
 a.throws(()=>guard(badResult),a.AssertionError);
});
