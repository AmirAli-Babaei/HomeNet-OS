// Windowed synthetic accounting and peer continuity experiments, no transport.
'use strict';
const {plan}=require('./bandwidth.js');
function windowStep(state,requests,seconds,groups={}){
  if(!Number.isSafeInteger(seconds)||seconds<=0||seconds>3600||!Number.isSafeInteger(state.now+seconds))
    throw new TypeError('بازهٔ آزمایش نامعتبر است.');
  const result=plan(state,requests,groups,seconds);
  const next=structuredClone(state);
  const used={FIBER:0,DSL:0,CELLULAR:0};
  const remaining=(mb,spent)=>mb-spent<1e-8?0:mb-spent;
  for(const d of next.devices){
    const rates=result.devices[d.id];
    const mb=(rates.down+rates.up)*seconds/8;
    d.daily=remaining(d.daily,mb);d.monthly=remaining(d.monthly,mb);
    if(d.burstSeconds!==undefined&&mb>0)d.burstSeconds=Math.max(0,d.burstSeconds-seconds);
  }
  for(const f of result.flows)used[f.wan]+=(f.down+f.up)*seconds/8;
  for(const [id,l] of Object.entries(next.links))l.quota=remaining(l.quota,used[id]);
  next.now+=seconds;
  // hour is supplied by the scenario. Never infer a new quota from the clock.
  return {...result,next,used,cellCost:used.CELLULAR*state.links.CELLULAR.cost/1000};
}

// Each observation is a synthetic continuity event, not an actual packet.
// Only an already-warm alternate path with the same peer can preserve the session.
function continuity({peers,paths,previous,atMs,detectMs,maxPauseMs}){
  const valid=s=>typeof s==='string'&&s.trim().length>0;
  if(!Array.isArray(peers)||!Array.isArray(paths)||!previous||
    !valid(previous.wan)||!valid(previous.peer)||
    ![atMs,detectMs,maxPauseMs].every(n=>Number.isSafeInteger(n)&&n>=0)||
    peers.includes(undefined)||paths.includes(undefined)||
    !peers.every(p=>p&&valid(p.id)&&typeof p.allowed==='boolean'&&typeof p.up==='boolean')||
    !paths.every(p=>p&&valid(p.wan)&&typeof p.allowed==='boolean'&&typeof p.up==='boolean'&&
      typeof p.warm==='boolean'&&Number.isSafeInteger(p.rtt)&&p.rtt>=0)||
    new Set(peers.map(p=>p.id)).size!==peers.length||new Set(paths.map(p=>p.wan)).size!==paths.length)
    throw new TypeError('رویداد پیوستگی نامعتبر است.');
  const wan=paths.filter(p=>p.up&&p.allowed);
  const peer=peers.filter(p=>p.up&&p.allowed);
  const out={healthy:wan.map(p=>p.wan),applied:false,peer:null,wan:null,pauseMs:null,firstMs:null,
    survived:false,reconnect:false,measured:null};
  if(!wan.length||!peer.length)return {...out,decision:'DENY',reason:wan.length?'PEER':'WAN'};
  const p=peer.find(t=>t.id===previous.peer)||peer[0];
  const l=wan.find(t=>t.wan===previous.wan)||wan.find(t=>t.warm)||wan[0];
  const same=p.id===previous.peer,unchanged=same&&l.wan===previous.wan;
  const pauseMs=unchanged?0:detectMs+l.rtt;
  if(!Number.isSafeInteger(atMs+pauseMs))throw new RangeError('زمان خارج از محدوده است.');
  const survived=unchanged||(same&&l.warm&&pauseMs<=maxPauseMs);
  return {...out,decision:'PEER',wan:l.wan,peer:p.id,pauseMs,firstMs:atMs+pauseMs,survived,reconnect:!survived};
}
module.exports={windowStep,continuity};
