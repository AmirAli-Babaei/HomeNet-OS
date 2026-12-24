// Optional lab-only policy layer for synthetic traffic types. Scope is a
// 32-bit synthetic prefix, not an address read from a host or network.
'use strict';
const policy=require('./policy.js');
const within=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
const label=s=>typeof s==='string'&&/^[a-zA-Z][A-Za-z0-9_-]{0,40}$/.test(s);
const valid=x=>{if(!x)throw new TypeError('مشخصات طبقه‌بندی نامعتبر است.');};
const keys=(o,list)=>o&&Object.getPrototypeOf(o)===Object.prototype&&
  Reflect.ownKeys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
const match=(value,prefix,bits)=>Math.floor(value/2**(32-bits))===Math.floor(prefix/2**(32-bits));
function classify(state,request,traffic,rules){
  valid(keys(traffic,['target','protocol','port','trusted'])&&within(traffic.target,0xffffffff)&&
    ['UDP','TCP'].includes(traffic.protocol)&&within(traffic.port,65535)&&traffic.port>0&&typeof traffic.trusted==='boolean');
  valid(Array.isArray(rules)&&rules.length<=512);
  // Validate base request and deny before interpreting preferences.
  const base=policy.decide(state,request);
  const hits=[],ids=new Set();
  for(const r of rules){
    valid(keys(r,['id','prefix','bits','protocol','port','action'])&&label(r.id)&&!ids.has(r.id)&&
      within(r.prefix,0xffffffff)&&within(r.bits,32)&&r.prefix%2**(32-r.bits)===0&&
      ['UDP','TCP','ANY'].includes(r.protocol)&&within(r.port,65535)&&
      ['DENY','VPN','FIBER','DSL','CELLULAR'].includes(r.action));
    ids.add(r.id);
    if(match(traffic.target,r.prefix,r.bits)&&(r.protocol==='ANY'||traffic.protocol===r.protocol)&&(!r.port||r.port===traffic.port))
      hits.push(r);
  }
  const exact=r=>r.bits*4+Number(r.protocol!=='ANY')+Number(r.port!==0);
  hits.sort((x,y)=>exact(y)-exact(x)||(x.id<y.id?-1:1));
  const trace=hits.map(r=>r.id);
  if(base.decision==='DENY')return {...base,trace};
  if(hits.some(r=>r.action==='DENY'))return {...policy.decide(state,{...request,destination:'blocked'}),trace};
  // WAN preferences and VPN labels do not change a permitted local destination.
  if(base.decision==='LOCAL')return {...base,trace:[]};
  const prefs=hits.filter(r=>!['VPN','DENY'].includes(r.action));
  const conflict=prefs.length>1&&prefs.some(p=>exact(p)===exact(prefs[0])&&p.action!==prefs[0].action);
  const next=structuredClone(state),d=next.devices.find(x=>x.id===request.device);
  // A preference can only narrow the original device and group constraints.
  if(prefs.length)d.allowed=d.allowed.filter(id=>id===prefs[0].action);
  const destination=conflict?'blocked':
    hits.some(r=>r.action==='VPN')?'private':request.destination??'internet';
  const app=traffic.trusted?request.app??'default':'unknown';
  const result=policy.decide(next,{...request,destination,app});
  return {...result,trace,reason:conflict?'تعارض دو سیاست هم‌رتبه':result.reason};
}
module.exports={classify};
