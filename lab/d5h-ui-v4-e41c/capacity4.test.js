'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {initial}=require('./sample.js'),P=require('./policy.js');
const B=require('./bandwidth.js'),C=require('./capacity.js');
const demand={request:{device:'laptop'},down:1e6,up:1e6};
const invalid=max=>[max+1,-1,NaN,Infinity,'1',false,null];
const dirs=['down','up'];

test('A03 valid upper boundaries survive proposal, allocation and capacity',()=>{
  const s=initial();
  while(s.devices.length<128)s.devices.push({...s.devices[0],id:'dev'+s.devices.length});
  Object.assign(s.devices[0],{daily:1e12,monthly:1e12,dailyLimit:1e12,monthlyLimit:1e12,burstSeconds:3600});
  Object.assign(s.links.FIBER,{quota:1e12,quotaLimit:1e12,rtt:1e6,jitter:1e6});
  const draft=structuredClone(s);
  Object.assign(draft.devices[0],{down:1e6,up:1e6,priority:1e6});
  Object.assign(draft.groups.home,{down:1e6,up:1e6});
  Object.assign(draft.links.FIBER,{down:1e6,up:1e6,priority:1e6,weight:1e6,cost:1e6});
  const result=P.propose(s,draft);
  a.equal(result.ok,true,result.reason);
  const plan=B.plan(result.state,[demand],{},1);
  a.equal(Object.keys(plan.devices).length,128);
  a.deepEqual(plan.devices.laptop,{down:1e6,up:1e6});
  a.equal(C.compare(result.state.links).length,7);
  s.devices.push({...s.devices[0],id:'tooMany'});
  a.equal(P.propose(s,structuredClone(s)).ok,false);
  a.throws(()=>B.plan(s,[demand]),TypeError);
});

test('A03 reject malformed values before adoption and retain the good snapshot',()=>{
  const s=initial(),original=structuredClone(s);
  for(const [section,key,fields,max] of [
    ['devices',0,['down','up','priority'],1e6],
    ['devices',0,['burstSeconds'],3600],
    ['devices',0,['daily','monthly','dailyLimit','monthlyLimit'],1e12],
    ['groups','home',dirs,1e6],
    ['links','FIBER',['down','up','rtt','jitter','cost','weight','priority'],1e6],
    ['links','FIBER',['loss','util'],100],
    ['links','FIBER',['quota','quotaLimit'],1e12]
  ])for(const field of fields)for(const value of invalid(max)){
    const draft=structuredClone(s);
    draft[section][key][field]=value;
    const result=P.propose(s,draft);
    a.equal(result.ok,false,field+' '+value);
    a.deepEqual(result.state,original);
    a.throws(()=>B.plan(draft,[demand]),TypeError);
    if(section==='links'&&['down','up','rtt','jitter','cost','loss'].includes(field))
      a.throws(()=>C.compare(draft.links),TypeError);
  }
  a.deepEqual(s,original);
  const fraction=structuredClone(s);
  fraction.devices[0].priority=1.5;
  a.equal(P.propose(s,fraction).ok,false);
  a.throws(()=>B.plan(fraction,[]),TypeError);
});

test('A03 capacity options, demand, overrides and duration enforce numeric domains',()=>{
  const s=initial();
  a.equal(C.defaults().destination,1e6);
  for(const [key,max] of Object.entries({cpu:1e6,lan:1e6,shared:1e6,destination:1e6,peer:1e6,flows:10000,overhead:100,reorder:10})){
    const run=value=>C.compare(s.links,{...C.defaults(),[key]:value});
    a.equal(run(max).length,7);
    for(const value of [...invalid(max),undefined])a.throws(()=>run(value),TypeError,key+' '+value);
  }
  for(const dir of dirs)for(const bad of invalid(1e6)){
    a.throws(()=>B.plan(s,[{...demand,[dir]:bad}]),TypeError);
    a.throws(()=>B.plan(s,[demand],{home:{shared:false,down:1,up:1,[dir]:bad}}),TypeError);
  }
  a.equal(B.plan(s,[demand],{},86400).decisions.length,1);
  for(const seconds of [...invalid(86400),0,1.5])a.throws(()=>B.plan(s,[demand],{},seconds),TypeError);
});

test('A04 direct rates remain independent of peer and compatibility across all link sets',()=>{
  const {links}=initial(),defaults=C.defaults(),baseline=C.compare(links);
  for(const compatible of [true,false])for(const peer of [0,20,1400]){
    const rows=C.compare(links,{...defaults,peer,compatible});
    for(const [index,row] of rows.entries())for(const dir of dirs){
      const actual=row[dir],normal=baseline[index][dir];
      a.equal(actual.single,normal.single);
      a.equal(actual.multi,normal.multi);
      a.equal(actual.directBottleneck,normal.directBottleneck);
      a.equal(actual.viaPeerSingle,Math.min(peer,normal.single));
      a.equal(actual.viaPeerMulti,Math.min(peer,normal.multi));
      a.equal(actual.measured,null);
      a.equal(Object.keys(actual.contributions).length,row.ids.length);
      if(!compatible||!peer||row.ids.length<2){
        a.equal(actual.bound,null);
        a.equal(actual.estimate,null);
        a.equal(actual.redundancy,0);
        for(const portion of Object.values(actual.contributions))a.equal(portion,null);
      }else{
        a.equal(actual.bound,Math.min(peer,normal.multi));
        a.ok(actual.estimate>0&&actual.estimate<=actual.bound);
        const total=Object.values(actual.contributions).reduce((sum,n)=>sum+n,0);
        a.ok(Math.abs(total-actual.estimate)<1e-8);
      }
    }
  }
});

test('A04 destination applies to both directions and eligible paths are directional',()=>{
  const {links}=initial(),defaults=C.defaults();
  const legacy={...defaults};
  delete legacy.destination;
  a.deepEqual(C.compare(links,legacy),C.compare(links));
  for(const dir of dirs){
    const limited=C.compare(links,{...defaults,destination:12})[6][dir];
    for(const field of ['single','multi','viaPeerSingle','viaPeerMulti','bound'])a.equal(limited[field],12);
    a.ok(limited.estimate<=12&&limited.redundancy<=12);
    const stopped=C.compare(links,{...defaults,destination:0})[6][dir];
    a.equal(stopped.single,0);
    a.equal(stopped.multi,0);
    a.equal(stopped.bound,null);
    const oneWay=structuredClone(links);
    oneWay.CELLULAR[dir]=0;
    const pair=C.compare(oneWay)[3];
    a.equal(pair[dir].bound,null);
    a.equal(pair[dir].estimate,null);
    a.ok(pair[dir==='down'?'up':'down'].bound>0);
  }
});
