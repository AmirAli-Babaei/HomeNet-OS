'use strict';
const a=require('node:assert/strict');
const {initial}=require('./sample.js'),P=require('./policy.js'),R=require('./replay.js');
const req={device:'desktop',flow:'session-demo'};
const setup=()=>{const s=initial();s.devices.find(d=>d.id==='desktop').mode='PRIORITY';return s;};
const s=setup();
const bad=['DSL','DSL','FIBER'],good=['FIBER',null,'FIBER'];
a.equal(R.sample(s,'CELLULAR',['CELLULAR','CELLULAR',null],101).reason,'COST_BLOCKED');
a.equal(R.sample(s,'FIBER',good,101).accepted,2);
a.equal(R.sample(s,'FIBER',bad,101).accepted,1);
a.equal(R.sample(s,'FIBER',bad,101).after,'DEGRADED');
a.throws(()=>R.sample(s,'FIBER',bad,99));
const eventLog=[];
let current=s;
for(let at=101;at<=134;at++){
 const event=R.sample(current,'FIBER',at<=103?bad:good,at);
 current=event.state;
 if(event.before!==event.after)eventLog.push([at,event.before,event.after,event.reason]);
}
a.deepEqual(eventLog.map(x=>[x[0],x[2]]),[[101,'DEGRADED'],[103,'DOWN'],[104,'RECOVERING'],[134,'HEALTHY']]);
const initialRoute=R.session(s,req,10);
a.equal(initialRoute.decision.wan,'FIBER');
a.equal(R.returnPath(initialRoute.binding,'DSL',{...s,now:101},req).accepted,false);
a.equal(R.returnPath(initialRoute.binding,'FIBER',{...s,now:109},req).accepted,true);
a.equal(R.returnPath(initialRoute.binding,'FIBER',{...s,now:110},req).accepted,false);
a.throws(()=>R.sample({...s,cellAllowed:'false'},'CELLULAR',Array(3).fill('CELLULAR'),101));
a.throws(()=>R.returnPath({route:{wan:'CELLULAR'},since:'0',until:'200'},'CELLULAR',s,req));
a.equal(R.returnPath(initialRoute.binding,'FIBER',s,{...req,flow:'another'}).accepted,false);
a.equal(R.returnPath(initialRoute.binding,'FIBER',{...s,clockOK:false},req).accepted,false);
const preferred=structuredClone(s);preferred.links.DSL.priority=0;preferred.now=109;
const held=R.session(preferred,req,10,initialRoute.binding);a.equal(held.decision.wan,'FIBER');a.equal(held.binding.until,110);
a.equal(R.session(preferred,{...req,ip:'v6'},10,held.binding).decision.wan,'DSL');
preferred.now=110;a.equal(R.session(preferred,req,10,held.binding).decision.wan,'DSL');
preferred.now=109;preferred.links.FIBER.carrier=false;
a.equal(R.session(preferred,req,10,held.binding).decision.session,'RECONNECT');
a.equal(R.session(preferred,{...req,destination:'blocked'},10,held.binding).binding,null);
a.equal(s.now,100);a.equal(s.links.FIBER.carrier,true);
console.log(JSON.stringify({eventLog,ttlSeconds:10,applied:false}));
// Thirty different phases of the sampling clock with a warm standby.
// Interval is 1 s. The first valid new connection adds the alternate RTT.
const times=[];
for(let i=0;i<30;i++){
 let state=setup();state.links.DSL.rtt=12+i;
 const lossAt=100000+i*33;
 for(let t=101;t<=103;t++){
   state=R.sample(state,'FIBER',bad,t).state;
   const d=P.decide(state,req);
   if(d.wan==='DSL'){times.push(t*1000-lossAt+state.links.DSL.rtt);break;}
 }
}
a.equal(times.length,30);
const p95=times.sort((x,y)=>x-y)[Math.ceil(.95*times.length)-1];
a.ok(p95<5000&&p95>2000);
console.log(JSON.stringify({simulatedWarmFailoverMs:{min:times[0],p95,max:times.at(-1)},applied:false}));
