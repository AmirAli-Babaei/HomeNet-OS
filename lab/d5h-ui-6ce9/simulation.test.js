'use strict';
const {run}=require('./simulation.js'),a=require('node:assert/strict'),test=require('node:test');
const decide=s=>run(s).action;
test('X16 dashboard input, independent SHA-256 reference',()=>{
  const {createHash}=require('node:crypto');
  for(let flow=0;flow<10000;flow++){
    const n=createHash('sha256').update('night-v1/case-'+flow).digest().readBigUInt64BE();
    a.equal(decide({profile:'weighted',flow}),n%4n===3n?'dsl':'fiber');
  }
});
for(const [mask,want] of ['deny','fiber','dsl','dsl','cell','fiber','dsl','dsl'].entries()){
  test('availability mask '+mask+' and return',()=>{
    const s={fiber:!!(mask&1),dsl:!!(mask&2),cell:!!(mask&4),permit:true};
    a.equal(decide(s),want);a.equal(decide({...s,dsl:true,fiber:true,cell:true}),'dsl');
  });
}
test('independent priorities, consent and counter',()=>{
  const s={fiber:false,profile:'B',permit:true};
  a.equal(decide(s),'cell');a.equal(decide({...s,profile:'A'}),'dsl');
  for(const key of ['permit','quota','counter']) a.equal(decide({...s,[key]:false}),'dsl');
  a.equal(decide({fiber:false,dsl:false}),'deny');
});
test('cold sync vs recovery and surviving session',()=>{
  for(const [second,state,action] of [[2,'Degraded','dsl'],[6,'Down','fiber'],[8,'Recovering','fiber'],[16,'Recovering','fiber'],[36,'Recovering','fiber'],[38,'Up','dsl']]){
    a.equal(run({second}).phase,state);a.equal(decide({second}),action);
    a.equal(decide({second,session:true}),'fiber');
  }
  a.equal(decide({cold:true,second:6}),'fiber');a.equal(decide({cold:true,second:8}),'dsl');
});
test('new user policy, generation, no tunnel or DNS fallback',()=>{
  a.equal(decide({session:true,changed:true}),'interrupt');a.equal(decide({changed:true}),'dsl');
  a.equal(decide({restricted:true,session:true}),'deny');
  a.equal(decide({vpn:true,tunnel:false}),'deny');a.equal(decide({vpn:true}),'vpn@dsl');
  a.equal(decide({resolver:false}),'dsl');a.equal(decide({dns:true,resolver:false}),'deny');
});
test('weighted deterministic failover and bad settings',()=>{
  a.equal(decide({profile:'weighted',fiber:false}),'dsl');
  for(const bad of [{second:1},{second:-2},{flow:Infinity},{changed:'yes'},{profile:'constructor'},{bad:true}])
    a.throws(()=>run(bad));
});
