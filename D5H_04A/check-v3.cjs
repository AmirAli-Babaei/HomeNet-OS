'use strict';
// Run from the project root. Only loads the selected, local synthetic lab modules.
// 'observe' reports behavior; 'verify' exits 1 on an unmet proposed 04A criterion.
const assert=require('node:assert/strict'),path=require('node:path');
const [folder='d5h-ui-v3-a31f',mode='observe']=process.argv.slice(2);
if(!/^d5h-ui-v[0-9]+-[a-zA-Z0-9_-]+$/.test(folder)||!['observe','verify'].includes(mode))throw Error('Use a lab folder name and observe or verify.');
const lab=path.resolve('lab',folder),load=f=>require(path.join(lab,f+'.js'));
const S=load('sample'),P=load('policy'),B=load('bandwidth'),E=load('experiment'),C=load('capacity'),V=load('preview');
const checks=[];
function record(id,ok,seen){checks.push({id,ok,seen});}
const demand=[{request:{device:'laptop'},down:50,up:10}];
function cell(){const s=S.initial();s.cellAllowed=true;s.links.FIBER.enabled=false;s.links.CELLULAR.quota=5;return s}
function confirm(current,old){
  const draft=structuredClone(old); draft.devices.find(d=>d.id==='laptop').name='Renamed';
  const review=V.begin(current,draft,30);
  if(!review.ok)return {accepted:false,state:current};
  const r=review.confirm(current,current.now+1,true);
  return {accepted:r.ok,state:r.ok?r.state:current};
}
{
 const a=cell(), b=E.windowStep(a,demand,1), c=E.windowStep(b.next,demand,1);
 assert.equal(b.used.CELLULAR,5);assert.equal(c.used.CELLULAR,0);
 const current=structuredClone(b.next),r=confirm(b.next,a);
 const next=r.state,quota=next.links.CELLULAR.quota;
 record('A01-preserve-runtime',quota===0&&next.now>=current.now&&P.decide(next,demand[0].request).decision==='DENY'
   &&next.devices[0].daily===current.devices[0].daily&&next.devices[0].monthly===current.devices[0].monthly,
   {normal:[b.used.CELLULAR,c.used.CELLULAR],accepted:r.accepted,before:[current.now,0],after:[next.now,quota],route:P.decide(next,demand[0].request).wan});
}
{
 const a=cell(), revoke=structuredClone(a);revoke.cellAllowed=false;
 const b=P.propose(a,revoke);assert.equal(b.ok,true);
 assert.equal(P.decide(b.state,demand[0].request).decision,'DENY');
 const newer=b.state.generation,r=confirm(b.state,a),dec=P.decide(r.state,demand[0].request);
 record('A02-stale-generation',!r.accepted&&!r.state.cellAllowed&&dec.decision==='DENY',
  {old:a.generation,current:newer,accepted:r.accepted,cellAllowed:r.state.cellAllowed,route:dec.wan});
}
{
 const a=S.initial(),candidate=structuredClone(a);candidate.devices[0].priority=1000001;
 const r=P.propose(a,candidate);let alloc='REJECTED_AT_PROPOSAL';
 if(r.ok){try{B.plan(r.state,demand);alloc='OK'}catch(e){if(!(e instanceof TypeError))throw e;alloc='TYPE_ERROR'}}
 record('A03-common-schema',alloc!=='TYPE_ERROR',{proposal:r.ok,alloc});
}
{
 const s=S.initial(),o=C.defaults(),read=peer=>C.compare(s.links,{...o,peer,compatible:false});
 const normal=read(1400)[0].down, limited=read(0)[0].down;
 record('A04-direct-baseline',limited.single===1000&&limited.multi===1000&&normal.single===limited.single&&limited.bound===null,
  {normal:normal.single,peerZero:limited.single,bound:limited.bound});
}
{
 const s=S.initial();s.devices[0].end=13;
 const q=[{request:{device:'laptop'},down:8,up:0}];
 const b=E.windowStep(s,q,3600),c=E.windowStep(b.next,q,3600);
 record('A05-virtual-hour',b.next.hour===13&&c.used.FIBER===0,{start:s.hour,after3600:b.next.hour,MB:[b.used.FIBER,c.used.FIBER]});
}
{
 const s=S.initial();let n=0;
 for(const ip of ['v4','v6'])for(const app of ['default','game','download','unknown'])for(const dsl of [true,false])for(const fiber of [true,false])for(const allowed of [true,false]){
   s.links.DSL.ppp=dsl;s.links.FIBER.enabled=fiber;s.cellAllowed=allowed;
   const r=P.decide(s,{device:'phone',app,ip});
   assert.equal(r.wan,dsl?'DSL':null);assert.equal(r.decision,dsl?'ALLOW':'DENY');assert.equal(r.applied,false);n++;
 }
 record('K01-strict-DSL',true,{n});
}
{
 const s=S.initial();let n=0;
 for(const ip of ['v4','v6'])for(const up of [true,false])for(const dns of [true,false])for(const coverage of [true,false])for(const fiber of [true,false]){
   const t=s.tunnels.find(t=>t.id==='T1');Object.assign(t,{up,dns,[ip]:coverage});s.links.FIBER.enabled=fiber;
   const r=P.decide(s,{device:'tv',ip});const eligible=up&&dns&&coverage&&fiber;
   assert.equal(r.decision,eligible?'ALLOW':'DENY');assert.equal(r.tunnel,eligible?'T1':null);assert.equal(r.applied,false);n++;
 }
 record('K02-required-tunnel',true,{n});
}
{
 const s=S.initial(),before=JSON.stringify(s),r=confirm(s,structuredClone(s));
 assert.equal(r.accepted,true);assert.equal(r.state.devices[0].name,'Renamed');assert.equal(JSON.stringify(s),before);
 record('K03-fresh-rename',true,{accepted:r.accepted});
}
console.log(JSON.stringify({folder,mode,checks},null,2));
if(mode==='verify'&&checks.some(x=>!x.ok))process.exitCode=1;
