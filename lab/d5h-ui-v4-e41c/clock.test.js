'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const P=require('./policy.js'),S=require('./sample.js'),E=require('./experiment.js');
const demand=(device='laptop',down=8,up=0)=>({request:{device},down,up});
const close=(x,y,tol=1e-8)=>a.ok(Math.abs(x-y)<tol,x+' vs '+y);
function compare(s,q,parts,groups={}) {
  const saved=structuredClone(s);
  const full=E.windowStep(s,q,parts.reduce((x,y)=>x+y),groups);
  const partition=parts.reduce((history,seconds)=>{
    const step=E.windowStep(history.at(-1)?.next??s,q,seconds,groups);
    history.push(step);
    return history;
  },[]);
  const last=partition.at(-1).next;
  a.deepEqual(s,saved);
  a.equal(last.now,full.next.now);
  for(const id of Object.keys(s.links)) {
    close(last.links[id].quota,full.next.links[id].quota);
    close(full.used[id],partition.reduce((n,r)=>n+r.used[id],0));
  }
  for(const [i,d] of last.devices.entries())for(const k of ['daily','monthly'])
    close(d[k],full.next.devices[i][k]);
  for(const key of ['devices','wans'])for(const [i,row] of full.entry[key].entries()) {
    for(const k of ['downBytes','upBytes','downCost','upCost'])
      close(row[k],partition.reduce((v,r)=>v+r.entry[key][i][k],0),0.0001);
  }
  return full;
}
test('decimal rate cannot postpone fallback by a second, tiny debits accumulate at 1e12 MB',()=>{
  const s=S.initial();
  s.cellAllowed=true;
  s.links.FIBER.quota=936.4*220/8;
  const r=compare(s,[demand('laptop',936.4)],Array(221).fill(1));
  close(r.used.CELLULAR,37.5);
  const high=S.initial(), fiber=high.links.FIBER;
  high.cellAllowed=true;
  high.devices[0].down=fiber.down=1e6;
  Object.assign(high.devices[0],{daily:1e12,monthly:1e12,dailyLimit:1e12,monthlyLimit:1e12});
  fiber.quota=fiber.quotaLimit=11250001.25;
  const highRate=compare(high,[demand('laptop',900000.1)],[99,2]);
  close(highRate.used.CELLULAR,37.5);
  s.links.FIBER.quota=s.devices[0].daily=s.devices[0].monthly=1e12;
  for(const rate of [0.0004,2.1]) {
    const b=compare(s,[demand('laptop',rate)],Array(60).fill(1));
    a.equal(b.next.links.FIBER.quota,1e12-rate*60/8);
  }
});
test('A05 deterministic half-open start, end, whole-hour stop, immutable preview',()=>{
  const {state:s,requests:q}=E.scenario('A05');
  const r=compare(s,q,Array(60).fill(1));
  a.deepEqual(r,E.windowStep(s,q,60));
  a.deepEqual(r.segments.map(x=>x.seconds),[30,30]);
  a.deepEqual([r.next.hour,r.next.minute,r.next.second,r.next.now],[13,0,30,160]);
  a.equal(r.used.FIBER,30);
  a.equal(r.entry.devices[0].downBytes,30000000);
  a.equal(r.entry.devices[0].downMbps,4);
  a.equal(E.windowStep(r.next,q,3600).used.FIBER,0);
  Object.assign(s.devices[0],{start:13,end:14});
  const opening=compare(s,q,[17,43]);
  a.equal(opening.used.FIBER,30);
  a.deepEqual(opening.segments.map(t=>t.decisions[0].decision),['DENY','ALLOW']);
});
test('C25 one valid midnight and month transition, no grant on replay, rewind or clock failure',()=>{
  const {state:s,requests:q}=E.scenario('C24');
  Object.assign(s,{day:30,hour:23,minute:59,second:59});
  Object.assign(s.devices[0],{start:22,end:6});
  const end=compare(s,q,[1,1]).next;
  a.deepEqual([end.day,end.month,end.hour,end.second],[1,2,0,1]);
  a.equal(end.links.CELLULAR.quota,0);
  a.equal(P.observe(end,s).ok,false);
  const invalid=P.observe(end,{...end,hour:23,minute:59,second:59,clockOK:false}).state;
  const paused=E.windowStep(invalid,q,3600);
  a.deepEqual([paused.next.day,paused.next.month,paused.next.hour],[1,2,23]);
  a.equal(paused.entry.local,'LOCAL');
  a.equal(paused.used.CELLULAR,0);
  const back=P.observe(paused.next,{...paused.next,hour:12,clockOK:true}).state;
  a.equal(back.links.CELLULAR.quota,0);
  a.equal(back.devices[0].daily,49995);
  a.equal(back.devices[0].monthly,199995);
  a.equal(P.propose(back,{...back,day:2}).ok,false);
  const normal=S.initial();
  Object.assign(normal,{hour:23,minute:59,second:59});
  const tomorrow=E.windowStep(normal,q,2).next;
  a.deepEqual([tomorrow.day,tomorrow.month],[2,1]);
});
test('both directions, price per GB, local exception and no duplicate debit',()=>{
  const {state:s}=E.scenario('C24'),q=[demand('laptop',8,2)];
  const r=compare(s,q,[1,2,57]);
  a.equal(r.used.CELLULAR,5);
  a.equal(r.cellCost,0.01);
  for(const row of [r.entry.devices[0],r.entry.wans[2]]) {
    a.deepEqual([row.downBytes,row.upBytes],[4000000,1000000]);
    close(row.downCost,0.008);
    close(row.upCost,0.002);
    close(row.upMbps,8/60);
    close(row.downMbps,32/60);
  }
  a.equal(r.entry.local,'LOCAL');
  a.equal(r.applied,false);
  a.equal(E.windowStep(r.next,q,1).cellCost,0);
});
test('expiry of health sample, sticky invalidation, shared rates and mandatory tunnel across fallback',()=>{
  const s=S.initial(),q=[demand(),demand('tv')];
  s.cellAllowed=true;
  s.links.FIBER.maxAge=4;
  q[1].request.previous={wan:'FIBER',tunnel:'T1',generation:1};
  const r=compare(s,q,Array(60).fill(1),{home:{shared:true,down:8,up:2}});
  close(r.used.FIBER,5);
  close(r.used.CELLULAR,55);
  a.equal(r.segments[1].decisions[1].session,'INTERRUPTED');
  a.equal(r.segments[1].decisions[1].wan,null);
  // Default laptop priority 1, TV priority 2. Split the first 5 MB two to one.
  close(r.entry.devices.find(d=>d.id==='tv').downBytes,5000000/3);
  close(r.entry.devices[0].downBytes,55000000+10000000/3);
  delete s.links.FIBER.maxAge;
  s.links.FIBER.quota=5;
  const b=compare(s,q,[17,43],{home:{shared:true,down:8,up:2}});
  a.equal(b.used.CELLULAR,55);
  a.equal(b.used.FIBER,5);
});
test('malformed clocks, overflow and bad durations fail before advancing',()=>{
  const s=S.initial();
  for(const seconds of [0,3601,1.1,'1',NaN,Infinity,-1]) a.throws(()=>E.windowStep(s,[],seconds),TypeError);
  for(const [k,v] of Object.entries({hour:24,minute:60,second:60,month:0,day:31,now:Number.MAX_SAFE_INTEGER}))
    a.throws(()=>E.windowStep({...s,[k]:v},[],1),TypeError);
  a.equal(s.now,100);
});
