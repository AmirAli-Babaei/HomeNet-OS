'use strict';
const t=require('node:test'),a=require('node:assert/strict');
const {judge,assess,endState,readRun}=require('./check.cjs');
const model=require('../D5H_04B/V4_MODEL.json');
const names=['control_FIBER','control_CELLULAR','C01','C02','C03'];
const expect=['FIBER','CELLULAR','DSL','DENY','FIBER'];
function mock(i,ip='v4'){
 const route=[[100,'wan1'],[200,'wan2'],[300,'wan3']];
 if(i<2)route.unshift([5,'wan'+(i+2)]);
 if(i>2)route.shift();
 const strict=i===2||i===3,wan=expect[i],k=(ip==='v4'?40:60)+i+2;
 const values={input:[8,4320],FIBER:[0,0],DSL:[0,0],CELLULAR:[0,0]};
 if(strict)values.denied=[0,0];
 values[wan==='DENY'?'denied':wan]=[8,4320];
 return {kind:'flow',case:names[i],ip,strict,device:'phone',direction:'up',tx:Array(8).fill(512),sport:35100+k,dport:45100+k,
  start_ns:k*2000,elapsed_ns:1000,rx:wan==='DENY'?[]:Array.from({length:8},(_,j)=>[j,wan,512]),routes:route,
  before:Object.fromEntries(Object.keys(values).map(k=>[k,[0,0]])),after:values};
}
function sample(change=()=>{}){
 const data=['v4','v6'].flatMap(ip=>names.map((_,i)=>mock(i,ip)));
 data.push({kind:'done',nonce:'test',namespaces_removed:3});change(data);
 return {task:true,nonce:'test',s:'HN test TASK_BEGIN\n'+data.map(x=>'B2A '+JSON.stringify(x)).join('\n')+'\nHN test TASK_END\n'};
}
t('ten synthetic flow records, not an actual network test',()=>a.deepEqual(assess(sample(),model).map(x=>x.status),Array(10).fill('PASS')));
t('one unauthorized received packet fails',()=>{const x=mock(3);x.rx.push([1,'FIBER',512]);a.equal(judge(x,'DENY').status,'FAIL')});
t('unauthorized egress fails even if the sink lost it',()=>{const x=mock(3);x.after.CELLULAR=[1,540];a.equal(judge(x,'DENY').status,'FAIL')});
t('missing ingress count is not proof of denial',()=>{const x=mock(3);x.after.input=[0,0];a.equal(judge(x,'DENY').status,'INCONCLUSIVE')});
t('unchanged count across C01 and C02 is not proof',()=>{const x=mock(3);x.before=structuredClone(x.after);a.equal(judge(x,'DENY').status,'INCONCLUSIVE')});
t('no positive post-cutoff control invalidates C02',()=>a.equal(assess(sample(d=>d[4].rx=[]),model)[3].status,'INCONCLUSIVE'));
t('duplicated packet is not counted twice',()=>{const x=mock(2);x.rx[4]=x.rx[2];const r=judge(x,'DSL');a.equal(r.uniqueBytes,3584);a.equal(r.status,'INCONCLUSIVE')});
t('missing family, bad route, absent counters or cleanup rejected',()=>{
 for(const mutate of [d=>d.splice(6,1),d=>d[3].routes.push([100,'wan1']),d=>delete d[3].after.input,d=>d.pop()]){
  a.throws(()=>assess(sample(mutate),model));
 }
});
t('extra unmount, missing power down and panic are not accepted',()=>{
 for(const b of ['[FAILED] Failed unmounting /run/archiso/bootmnt.\nreboot: Power down','[FAILED] Failed unmounting /run/archiso/copytoram.','Kernel panic\nreboot: Power down'])a.throws(()=>endState(b));
});
t('historical R2 shutdown failure is retained, no automatic approval',()=>{
 const r=readRun('4b-20261213T213653Z-probe');a.equal(r.task,false);
 a.equal(r.shutdown,'COPYTORAM_UNMOUNT_FAILED_CLEAN_RELEASE_UNKNOWN');
});
