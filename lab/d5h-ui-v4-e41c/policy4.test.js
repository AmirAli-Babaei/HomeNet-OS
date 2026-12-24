'use strict';
const test=require('node:test'), a=require('node:assert/strict');
const S=require('./sample.js'), P=require('./policy.js'), V=require('./preview.js'), E=require('./experiment.js');
const rename=s=>{
  const d=structuredClone(s);
  d.devices[0].name='other';
  return d;
};
function rejected(s,d) {
  for(const r of [P.propose(s,d),V.begin(s,d)]) {
    a.equal(r.ok,false);
    a.equal(r.state,s);
    a.equal(r.applied,false);
  }
}
test('A01 same-generation consumption rejects stale proposals, tickets and direct budget edits',()=>{
  const {state:s,requests:q}=E.scenario('C24');
  const draft=rename(s), ticket=V.begin(s,draft);
  const {next}=E.windowStep(s,q,1);
  a.equal(next.generation,s.generation);
  rejected(next,draft);
  a.equal(ticket.confirm(next,next.now,true).reason,'STALE');
  for(const mutate of [
    d=>d.links.CELLULAR.quota++, d=>d.devices[0].daily++,d=>d.devices[0].monthly++,
    d=>d.devices[0].id='newdev',d=>d.devices.pop(),d=>d.devices[0].burstSeconds=30,
    d=>d.now--,d=>d.month++,d=>d.day++,d=>d.hour--,d=>d.runtimeVersion--
  ]){
    const altered=rename(next);
    mutate(altered);
    rejected(next,altered);
  }
  const fresh=rename(next);
  fresh.devices.reverse();
  fresh.links.CELLULAR.quotaLimit=100;
  const r=P.propose(next,fresh);
  a.equal(r.ok,true);
  a.equal(r.state.links.CELLULAR.quota,0);
  a.equal(r.state.devices[0].daily,49995);
  a.equal(r.state.devices[0].monthly,199995);
  a.equal(E.windowStep(r.state,q,60).used.CELLULAR,0);
});
test('A01 cap edits only restrict remaining MB, telemetry cannot edit policy',()=>{
  let s=S.initial();
  for(const cap of [3,0,5000]){
    const d=rename(s);
    d.devices[0].dailyLimit=d.devices[0].monthlyLimit=d.links.FIBER.quotaLimit=cap;
    const r=P.propose(s,d);
    a.equal(r.ok,true);
    s=r.state;
    const remaining=cap===3?3:0;
    a.deepEqual([s.devices[0].daily,s.devices[0].monthly,s.links.FIBER.quota],Array(3).fill(remaining));
  }
  const obs=rename(s);
  obs.links.DSL.internet=false;
  obs.tunnels[0].up=false;
  obs.cellAllowed=true;
  const live=P.observe(s,obs);
  a.equal(live.ok,true);
  a.equal(live.state.cellAllowed,false);
  rejected(live.state,s);
  const forged=rename(live.state);
  forged.links.DSL.internet=true;
  forged.tunnels[0].up=true;
  const edited=P.propose(live.state,forged);
  a.equal(edited.ok,true);
  a.equal(edited.state.links.DSL.internet,false);
  a.equal(edited.state.tunnels[0].up,false);
});
test('A02 both pre-begin and pending tickets fail after revocation, sticky route interrupted',()=>{
  const {state:s,requests:q}=E.scenario('STALE');
  const draft=rename(s), tx=V.begin(s,draft);
  const revoke=structuredClone(s);
  revoke.cellAllowed=false;
  const current=P.propose(s,revoke).state;
  rejected(current,draft);
  a.equal(tx.confirm(current,101,true).reason,'STALE');
  const r=P.propose(current,rename(current));
  a.equal(r.ok,true);
  a.equal(r.state.cellAllowed,false);
  q[0].request.previous={wan:'CELLULAR',tunnel:null,generation:1};
  const b=E.windowStep(r.state,q,60);
  a.equal(b.decisions[0].session,'INTERRUPTED');
  a.equal(b.used.CELLULAR,0);
});
test('one-use local confirmation, snapshot isolation, concurrent tickets and terminal expiry',()=>{
  const s=S.initial(), draft=rename(s);
  const [first,second,exp]=[1,2,3].map(()=>V.begin(s,draft,2));
  a.equal(exp.confirm(s,102,true).reason,'EXPIRED');
  a.equal(exp.confirm(s,101,true).ok,false);
  a.equal(first.confirm(s,101,false).ok,false);
  draft.cellAllowed=true;
  const result=first.confirm(s,101,true);
  a.equal(result.ok,true);
  a.equal(result.state.cellAllowed,false);
  a.equal(first.confirm(s,101,true).ok,false);
  a.equal(second.confirm(s,101,true).ok,false);
  a.equal(second.confirm(result.state,101,true).ok,false);
  a.equal(s.generation,1);
});
