'use strict';
// HN-N3 unified contract integration: consume AGY #153 bridge ops and
// Amor #155 status() additions WITHOUT reimplementing either engine.
// Every normalizer is defensive: missing/invalid contract data becomes
// UNAVAILABLE/UNVERIFIED, never a fabricated healthy value. COMPUTED,
// APPLIED and VERIFIED are separate planes and are never promoted:
// APPLIED only on explicit APPLIED status, VERIFIED only on explicit
// VERIFIED status with trafficVerified===true.
const {redactSecrets}=require('./config-backup.cjs');
const obj=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const num=v=>Number.isFinite(v)?v:null;
const int=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const str=v=>typeof v==='string'&&v?v:null;
const ARCH=new Set(['shared','dedicated','hybrid']);

function policyPlanes(input){
  // Accepts evaluatePolicy data, compilePolicy data, or either nested.
  const d=obj(input)?input:{};
  const computed=d.policyStatus==='COMPUTED'||obj(d.computed)
    ?{status:'COMPUTED',action:str(d.action)??str(d.computed?.action),
      profileId:str(d.profileId)??str(d.computed?.profileId),
      groupId:str(d.groupId)??str(d.computed?.groupId),
      reason:str(d.reason)??str(d.computed?.reason),
      fallbackState:str(d.fallbackState)??str(d.computed?.fallbackState),
      countryVerified:false}
    :{status:'UNAVAILABLE',action:null,profileId:null,groupId:null,reason:null,fallbackState:null,countryVerified:false};
  const appliedRaw=obj(d.applied)?d.applied:null;
  const applied=appliedRaw&&appliedRaw.status==='APPLIED'
    ?{status:'APPLIED',validationOk:appliedRaw.validationOk===true}
    :{status:appliedRaw?.status==='FAILED'?'FAILED':'NOT_APPLIED',validationOk:null};
  const verifiedRaw=obj(d.verified)?d.verified:null;
  // AGY #153 honesty: verificationScope (e.g. 'outbound-health-only')
  // is surfaced verbatim when present and omitted when absent; it
  // never promotes the plane (outbound health != routing verified).
  const scope=str(verifiedRaw?.verificationScope);
  const verified={...(verifiedRaw&&verifiedRaw.status==='VERIFIED'&&verifiedRaw.trafficVerified===true
    ?{status:'VERIFIED',trafficVerified:true}
    :{status:'UNVERIFIED',trafficVerified:false}),
    ...(scope?{verificationScope:scope}:{}),
    ...(typeof verifiedRaw?.routingRulesVerified==='boolean'
      ?{routingRulesVerified:verifiedRaw.routingRulesVerified}:{})};
  return {computed,applied,verified,
    noteFa:'محاسبه سیاست (COMPUTED) به معنی اعمال (APPLIED) یا عبور تأییدشده ترافیک (VERIFIED) نیست.'};
}

function normalizeTelemetry(data){
  if(!obj(data)||!obj(data.runtime))return {status:'UNAVAILABLE',provenance:'UNAVAILABLE',
    architecture:null,activeCores:null,activeOutbounds:null,sharedCoreCount:null,
    dedicatedCoreCount:null,outbounds:[],budget:null,refresh:null,health:null,
    messageFa:'تله‌متری Runtime در دسترس نیست (UNAVAILABLE)؛ مقداری ساخته نمی‌شود.'};
  const r=data.runtime;
  const outbounds=(Array.isArray(r.outbounds)?r.outbounds:[]).filter(obj).slice(0,512).map(o=>({
    tag:str(o.tag),engine:str(o.engine),mode:o.mode==='shared'?'shared':'dedicated',
    active:o.active===true,healthState:str(o.healthState)??'UNKNOWN',
    blastRadius:int(o.blastRadius),profileId:str(o.profileId),coreId:str(o.coreId)}));
  const health={healthy:0,unreachable:0,unknown:0,disabled:0};
  for(const o of outbounds){
    if(o.healthState==='HEALTHY')health.healthy++;
    else if(o.healthState==='UNREACHABLE')health.unreachable++;
    else if(o.healthState==='DISABLED')health.disabled++;
    else health.unknown++;
  }
  const b=obj(r.budget)?r.budget:null;
  // AGY #153 honesty fields: surfaced only when actually present
  // (boolean/string), omitted when absent — never defaulted.
  const budgetEnforced=[b?.budgetEnforced,r.budgetEnforced,data.budgetEnforced]
    .find(v=>typeof v==='boolean');
  const verificationScope=str(r.policyStatus?.verificationScope)
    ??str(r.policyStatus?.lastVerificationScope)??str(r.verificationScope);
  const budget=b?{profile:str(b.profile),hardwareEvidenceLabel:str(b.hardwareEvidenceLabel)??'INFERRED',
    ...(budgetEnforced!==undefined?{budgetEnforced}:{}),
    maxRssMb:num(b.maxRssMb),maxProcesses:int(b.maxProcesses),maxOutbounds:int(b.maxOutbounds),
    measuredRssMb:num(b.measuredRssMb),rssSource:str(b.rssSource)??'UNAVAILABLE',
    status:['OK','CONSTRAINED','OVER_BUDGET'].includes(b.status)?b.status:'UNAVAILABLE',
    lastRejection:obj(b.lastRejection)?redactSecrets(b.lastRejection):null}:null;
  const rf=obj(data.refresh)?data.refresh:null;
  const refresh=rf?{running:rf.running===true,inflightCount:int(rf.inflightCount),
    maxConcurrent:int(rf.maxConcurrent),lastRefreshAtMs:num(rf.lastRefreshAtMs),
    nextRefreshAtMs:num(rf.nextRefreshAtMs),
    sources:(Array.isArray(rf.sources)?rf.sources:[]).filter(obj).slice(0,128).map(s=>({
      sourceId:str(s.sourceId),intervalMs:num(s.intervalMs),
      lastSuccessAtMs:num(s.lastSuccessAtMs),lastFailedAtMs:num(s.lastFailedAtMs),
      failures:int(s.failures),nextDueAtMs:num(s.nextDueAtMs)}))}:null;
  return {status:'OK',provenance:'LAB',
    architecture:ARCH.has(r.architecture)?r.architecture:null,
    activeCores:int(r.activeCores),activeOutbounds:int(r.activeOutbounds),
    sharedCoreCount:int(r.sharedCoreCount),dedicatedCoreCount:int(r.dedicatedCoreCount),
    outbounds,budget,refresh,health,lastError:str(r.lastError),
    ...(budgetEnforced!==undefined?{budgetEnforced}:{}),
    policyStatus:obj(r.policyStatus)?{computed:int(r.policyStatus.computed),
      applied:int(r.policyStatus.applied),verified:int(r.policyStatus.verified),
      ...(verificationScope?{verificationScope}:{}),
      ...(typeof r.policyStatus.routingRulesVerified==='boolean'
        ?{routingRulesVerified:r.policyStatus.routingRulesVerified}:{})}:null,
    noteFa:'بودجه منابع برآورد آزمایشگاهی (INFERRED) است و شاهد سخت‌افزاری D5H/X28 نیست.'};
}

function normalizeConflicts(data){
  if(!obj(data))return {status:'UNAVAILABLE',ok:null,conflicts:[],errors:[]};
  const clean=list=>(Array.isArray(list)?list:[]).filter(obj).slice(0,256)
    .map(c=>redactSecrets({code:str(c.code)??str(c.kind),severity:str(c.severity),
      message:str(c.message),deviceId:str(c.deviceId),groupId:str(c.groupId),service:str(c.service)}));
  return {status:'OK',ok:data.ok===true,conflicts:clean(data.conflicts),errors:clean(data.errors)};
}

function normalizeGroups(data){
  if(!Array.isArray(data))return {status:'UNAVAILABLE',groups:[]};
  return {status:'OK',groups:data.filter(obj).slice(0,256).map(g=>({
    id:str(g.id)??str(g.groupId),name:str(g.name),
    activeProfileId:str(g.activeProfileId),manualOverrideId:str(g.manualOverrideId),
    countryVerified:false,
    fallbackState:['manual_override','active','unavailable'].includes(g.fallbackState)?g.fallbackState:'unavailable'}))};
}

// Amor #155 status() family health. Unmeasured IPv6 follows IPv4 and
// must never render as independently verified.
function familyHealth(status){
  const wans=Array.isArray(status?.wans)?status.wans:[];
  const fam=f=>obj(f)?{present:f.present===true,measured:f.measured===true,
    healthy:f.healthy===true,rttMs:num(f.rttMs),
    verified:f.present===true&&f.measured===true&&f.healthy===true}:null;
  const rows=wans.filter(obj).map(w=>({id:int(w.id),healthy:w.healthy===true,
    ipv4:fam(w.ipv4),ipv6:fam(w.ipv6),rttMs:num(w.rttMs),
    shapedKbit:obj(w.shapedKbit)?{downKbit:num(w.shapedKbit.downKbit),upKbit:num(w.shapedKbit.upKbit)}:null}));
  const hasFamily=rows.some(r=>r.ipv4||r.ipv6);
  return {status:hasFamily?'OK':'UNAVAILABLE',provenance:hasFamily?'STALE':'UNAVAILABLE',
    wans:rows,selected:Array.isArray(status?.selected)?status.selected.filter(Number.isInteger):[],
    selected6:Array.isArray(status?.selected6)?status.selected6.filter(Number.isInteger):[],
    uplink:int(status?.uplink),uplink6:int(status?.uplink6),
    clock:['set','estimated','unknown'].includes(status?.clock)?status.clock:null,
    clockTrusted:typeof status?.clockTrusted==='boolean'?status.clockTrusted:null,
    hairpin:{status:'UNVERIFIED',scope:'ipv4-same-zone-only',
      noteFa:'Hairpin فقط IPv4 و داخل همان Zone است؛ مبدأ دیده‌شده توسط دستگاه، آدرس Gateway است نه کاربر واقعی.'},
    qos:{status:rows.some(r=>r.shapedKbit)?'PARTIAL':'UNAVAILABLE',
      noteFa:'نرخ شکل‌دهی از وضعیت هسته خوانده می‌شود؛ شبیه‌سازی QoS شاهد سخت‌افزاری نیست.'},
    userspaceBonding:{status:'UNVERIFIED',verified:false,scope:'lab-only',
      dependency:'lab/multipath قرارداد محصول ندارد: تأمین گواهی، مقصد ثابت، هدایت ترافیک و نظارت باید مشخص شود.',
      noteFa:'باندینگ فضای کاربر آزمایشگاهی است و قابلیت محصول اعلام نمی‌شود.'}};
}

module.exports={policyPlanes,normalizeTelemetry,normalizeConflicts,normalizeGroups,familyHealth};
