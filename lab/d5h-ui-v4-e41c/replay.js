// Event replay in simulated seconds. No timers, probes, packets or persistence.
'use strict';
const policy=require('./policy.js');
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
const wans=['DSL','FIBER','CELLULAR'];
function sample(state,id,responses,at){
  // Three slots denote three independent artificial destinations.
  if(!wans.includes(id)||!Array.isArray(responses)||responses.length!==3||responses.includes(undefined)||
     !responses.every(x=>x===null||wans.includes(x))||!validTime(at)||at<state.now)
    throw new TypeError('نمونه یا زمان نادرست است.');
  if(!policy.propose(state,state).ok)throw new TypeError('وضعیت ورودی نامعتبر است.');
  const link=state.links[id],before=policy.status(link,state.now);
  const event={wan:id,at,before,after:before,accepted:0,applied:false};
  if(id==='CELLULAR'&&(!state.cellAllowed||!state.clockOK||!state.counterOK||!link.quota))
    return {...event,state,reason:'COST_BLOCKED'};
  const accepted=responses.filter(wan=>wan===id).length;
  const next=policy.advance(link,accepted,at);
  const after=policy.status(next,at);
  return {...event,accepted,after,reason:accepted>=2?'QUORUM':'MISSED',
    state:{...state,now:at,links:{...state.links,[id]:next}}};
}

// Owner, destination, family and flow must match. A remembered route never
// bypasses the fresh decision. Expiration is absolute, not extended by reads.
function validBinding(b){
  return !!(b&&typeof b.scope==='string'&&b.scope&&validTime(b.since)&&validTime(b.until)&&b.since<b.until&&
    b.route&&wans.includes(b.route.wan)&&validTime(b.route.generation)&&
    (b.route.tunnel===null||typeof b.route.tunnel==='string'&&b.route.tunnel.trim()));
}
function session(state,request,ttl,previous=null){
  if(previous!==null&&!validBinding(previous))throw new TypeError('مشخصات نشست ناقص است.');
  if(!Number.isSafeInteger(ttl)||ttl<=0||!validTime(state.now+ttl)||Object.hasOwn(request,'previous'))
    throw new TypeError('زمان یا قالب نشست نامعتبر است.');
  const scope=JSON.stringify([request.device,request.destination??'internet',request.ip??'v4',
    request.flow??'case-1',request.app??'default']);
  const usable=previous!==null&&scope===previous.scope&&validTime(previous.since)&&
    validTime(previous.until)&&previous.since<=state.now&&state.now<previous.until;
  const decision=policy.decide(state,{...request,previous:usable?previous.route:null});
  const kept=decision.session==='STICKY';
  const binding=decision.decision!=='ALLOW'?null:{
    scope,since:kept?previous.since:state.now,until:kept?previous.until:state.now+ttl,
    route:{wan:decision.wan,tunnel:decision.tunnel,generation:decision.generation}
  };
  return {decision,binding,applied:false};
}
function returnPath(binding,ingress,state,request){
  if(!wans.includes(ingress)||!validTime(state?.now)||!validBinding(binding))throw new TypeError('ورودی برگشت نامعتبر است.');
  const current=session(state,request,1,binding);
  const accepted=binding.route.wan===ingress && current.decision.session==='STICKY';
  return {accepted,wan:accepted?ingress:null,applied:false};
}
module.exports={sample,session,returnPath};
