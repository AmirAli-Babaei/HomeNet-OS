'use strict';
// Local management API for the core lab guest: node product/gateway/core/core-host.cjs
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSubscription}=require('../../subscription/parse.cjs');
const {filterVlessNodes,sanitizeProfileName,buildProfileImportPayload}=require('../../subscription/core-bridge.cjs');
const {stripSecrets,containsSecretMaterial,canonicalString,sha256Hex}=require('../backup.cjs');
const {createVpnRuntimeHost}=require('../vpn-runtime-host.cjs');
const {resolveVpnRuntimeOptions}=require('../vpn-runtime-startup.cjs');
const {createPersistentLedger,validateState:validateLedgerState}=require('../persistent-ledger.cjs');
const {configDigest,createAuthoritativeBackup,previewAuthoritativeBackup,extractBackupConfig,mergePreservedSecrets,validateGatewayConfig,redactSecrets,checkBackupCompatibility,summarizeConfigHistory,devicePolicySummary,SCOPE_FIELDS}=require('../config-backup.cjs');
const {buildOverview}=require('../overview.cjs');
const {buildInternetCenter,validatePolicySet,previewPolicyChange}=require('../control-center.cjs');
const {buildTrafficCenter}=require('../traffic-center.cjs');
const contractInt=require('../contract-integration.cjs');
const {validateMultiWanConfig}=require('../multiwan.cjs');
const {validateBondingStatus,createUnknownBondingStatus}=require('../bonding-contract.cjs');
const {bondingDisplay}=require('../observer-bonding.cjs');
const {validateDevicesConfig}=require('../devices.cjs');
const {validateQosConfig}=require('../qos.cjs');
const {validateQuotaConfig}=require('../quota.cjs');
const {previewConflicts}=require('../firewall.cjs');
const {validateDnsConfig,leakStatus}=require('../dns-policy.cjs');
const {validateWifiConfig,defaultCellularStatus}=require('../wifi-cellular.cjs');
const {createEventRing,healthSummary}=require('../monitoring.cjs');
const rbac=require('../rbac.cjs');
const product=require('../product.cjs');
const {formatError,isKnownError}=require('../errors-fa.cjs');
const {createRateLimiter}=require('../reliability.cjs');
const {createVpnIntegration}=require('../vpn-integration.cjs');
const wanInt=require('../wan-integration.cjs');
const pstate=require('../product-state.cjs');
const {createUnifiedVpnGateway}=require('../../subscription/gateway-runtime-bridge.cjs');
const {OPERATION_RBAC}=require('../../subscription/muse-contract.cjs');
const {VpnSubscriptionManager}=require('../../subscription/manager.cjs');
const {VpnGroupManager}=require('../../subscription/groups-policies.cjs');
const {MultiTunnelManager}=require('../../subscription/runtime-manager.cjs');
const {IranGeoRouter}=require('../../subscription/iran-router.cjs');
// AGY bridge ops beyond muse-contract 1.0.0 (gateway-runtime-bridge 1.1.0).
const BRIDGE_RBAC={startTunnel:'admin',stopTunnel:'admin',restartTunnel:'admin',safeConfigUpdate:'admin',rollbackTunnel:'admin',recordTraffic:'admin',getTrafficAccounting:'viewer',evaluatePolicy:'viewer',getRuntimeTelemetry:'viewer',getPolicyConflicts:'viewer',compilePolicy:'viewer',getGroupStatus:'viewer'};
const VPN_OPS={...OPERATION_RBAC,...BRIDGE_RBAC};
// Real AGY managers, in-memory only: no tunnel process is registered or
// spawned by default, so runtime ops honestly return UNKNOWN_TUNNEL.
// The bridge is hosted by vpn-runtime-host.cjs (DI seam): a process
// runtime and a subscription fetcher exist ONLY when injected via
// serve() options (vpnRuntime/vpnProcessRuntime/runtime,
// vpnFetcher/subscriptionFetcher/fetcher); by default the process plane
// is UNAVAILABLE and refreshSubscription is 501 FETCHER_REQUIRED. No URL
// is ever fetched from env/config/client input. Setting
// HOMENET_VPN_BRIDGE=unavailable (or options.vpnGateway:null) removes the
// bridge entirely: dispatch 503 RUNTIME_UNAVAILABLE, overview UNAVAILABLE.
function defaultVpnGateway(){return createUnifiedVpnGateway({manager:new VpnSubscriptionManager({selectionPolicy:{minDwellMs:0,cooldownMs:0}}),groupManager:new VpnGroupManager(),runtimeManager:new MultiTunnelManager(),geoRouter:new IranGeoRouter()});}
// Persistent accounting (persistent-ledger.cjs) is opt-in via
// options.ledgerPath (aliases persistentLedgerPath/ledgerFilePath), a
// prebuilt options.ledger instance, or env HOMENET_LEDGER_PATH. Without
// it accounting stays on the AGY in-memory ledger and is labelled
// resetsOnRestart; with it, recordTraffic/getTrafficAccounting and
// device quota evaluation are served from the atomic on-disk ledger and
// survive restart (first sample per field is a baseline, delta 0,
// unless options.ledgerCountInitial:true).
const PERSISTENT_KIND='homenet-persistent-ledger';
function persistentDigest(state){return sha256Hex(canonicalString({kind:PERSISTENT_KIND,schema:1,state}));}
// Rebuild a ledger state from known fields only, so a crafted (but
// digest-valid) persistentState cannot smuggle extra keys onto disk.
function sanitizeLedgerState(state){
  const devices={};
  for(const [id,dev] of Object.entries(state.devices??{})){
    const buckets=kind=>Object.fromEntries(Object.entries(dev[kind]??{}).map(([k,u])=>[k,{down4:u.down4,up4:u.up4,down6:u.down6,up6:u.up6}]));
    devices[id]={lastCounters:{down4:dev.lastCounters.down4,up4:dev.lastCounters.up4,down6:dev.lastCounters.down6,up6:dev.lastCounters.up6},
      lastSeenAtMs:dev.lastSeenAtMs,bootId:dev.bootId,resets:dev.resets,samples:dev.samples,
      total:{down4:dev.total.down4,up4:dev.total.up4,down6:dev.total.down6,up6:dev.total.up6},
      daily:buckets('daily'),monthly:buckets('monthly')};
  }
  return {schema:1,timezone:state.timezone,seq:state.seq,createdAtMs:state.createdAtMs,
    updatedAtMs:state.updatedAtMs,seenSampleIds:[...state.seenSampleIds],devices};
}
// -> {ok,errors,state|null,seq,devices}. Integrity is a SHA-256 digest
// (same trust model as the config bundle: tamper-evident, not signed).
function validatePersistentState(ps){
  const bad=errors=>({ok:false,errors,state:null,seq:null,devices:null});
  if(!ps||typeof ps!=='object'||Array.isArray(ps))return bad(['INVALID_PERSISTENT_STATE']);
  if(ps.kind!==PERSISTENT_KIND||ps.schema!==1)return bad(['INVALID_PERSISTENT_STATE']);
  if(typeof ps.sha256!=='string'||!/^[0-9a-f]{64}$/.test(ps.sha256))return bad(['INVALID_PERSISTENT_DIGEST']);
  const v=validateLedgerState(ps.state);
  if(!v.ok)return bad(v.errors);
  const state=sanitizeLedgerState(v.value);
  let digest;try{digest=persistentDigest(state);}catch{return bad(['INVALID_PERSISTENT_STATE']);}
  // Digest was taken over the exported state; sanitising must not change
  // a genuine export, so compare against both forms.
  let rawDigest=null;try{rawDigest=persistentDigest(ps.state);}catch{}
  if(digest!==ps.sha256&&rawDigest!==ps.sha256)return bad(['PERSISTENT_DIGEST_MISMATCH']);
  return {ok:true,errors:[],state,seq:state.seq,devices:Object.keys(state.devices).length};
}
const assets={'/':['panel.html','text/html; charset=utf-8'],'/panel.css':['panel.css','text/css; charset=utf-8'],'/panel-i18n.js':['panel-i18n.js','text/javascript; charset=utf-8'],'/panel.js':['panel.js','text/javascript; charset=utf-8'],'/usability-view.js':['usability-view.js','text/javascript; charset=utf-8'],'/control-view.js':['control-view.js','text/javascript; charset=utf-8']};
// Route -> [operation, role, accepted fields]. Nothing else is ever forwarded.
const routes={
  'GET /api/status':['status','viewer',[]],
  'GET /api/config/active':['config-active','viewer',[]],
  'GET /api/audit':['audit','admin',[]],
  'GET /api/config/history':['config-history','viewer',[]],
  'GET /api/devices':['devices','viewer',[]],
  'GET /api/diagnostics/export':['diagnostics-export','admin',[]],
  'POST /api/backup-compatibility':['backup-compatibility','admin',['bundle']],
  'POST /api/config':['apply','admin',['config','revision','confirmSeconds']],
  'POST /api/confirm':['confirm','admin',['revision']],
  'POST /api/revert':['revert','admin',[]],
  'POST /api/restore':['restore','admin',['target','revision','confirmSeconds']],
  'POST /api/profile-import':['profile-import','admin',['id','name','text','dns']],
  'POST /api/profile-remove':['profile-remove','admin',['id']],
  'POST /api/subscription-preview':['subscription-preview','admin',['text']],
  'POST /api/subscription-import':['subscription-import','admin',['text','index','id','dns']],
  'POST /api/backup-export':['backup-export','admin',['target','entries']],
  'POST /api/backup-preview':['backup-preview','admin',['bundle','currentEntries','persistentState']],
  'POST /api/backup-restore':['backup-restore','admin',['bundle','expectedRevision','confirm','confirmSeconds','persistentState']],
  'POST /api/probe':['probe','viewer',['source']],
  'POST /api/lab-outage':['lab-outage','admin',['wan','on']],
  'POST /api/lab-profile':['lab-profile','admin',['id','type']],
  'GET /api/overview':['overview','viewer',[]],
  'GET /api/bonding':['bonding','viewer',[]],
  'GET /api/vpn/overview':['vpn-overview','viewer',[]],
  'GET /api/monitoring/events':['monitoring-events','viewer',[]],
  'GET /api/capabilities':['capabilities','viewer',[]],
  'POST /api/validate/multiwan':['validate-multiwan','operator',['config','capabilities']],
  'POST /api/validate/devices':['validate-devices','operator',['config']],
  'POST /api/validate/qos':['validate-qos','operator',['config','refs']],
  'POST /api/validate/quota':['validate-quota','operator',['config','refs']],
  'POST /api/validate/firewall':['validate-firewall','operator',['rules','ctx']],
  'POST /api/validate/dns':['validate-dns','operator',['config','ctx']],
  'POST /api/validate/wifi':['validate-wifi','operator',['config']],
  'GET /api/search':['search','viewer',[]],
  'GET /api/templates':['templates','viewer',[]],
  'POST /api/templates/preview':['template-preview','operator',['id']],
  'GET /api/capabilities/registry':['capability-registry','viewer',[]],
  'GET /api/wizard':['wizard','viewer',[]],
  'POST /api/wizard/validate':['wizard-validate','operator',['answers']],
  'GET /api/help':['help','viewer',[]],
  'POST /api/vpn/dispatch':['vpn-dispatch','viewer',['op','input']],
  'GET /api/vpn/profiles':['vpn-profiles','viewer',[]],
  'GET /api/wan':['wan','viewer',[]],
  'POST /api/multiwan/preview':['multiwan-preview','operator',['config']],
  'POST /api/validate/bonding':['validate-bonding','operator',['config','kernel']],
  'GET /api/accounting':['accounting','viewer',[]],
  'POST /api/accounting/record':['accounting-record','admin',['deviceId','counters','reboot','bootId','sampleId']],
  'POST /api/quota/evaluate':['quota-evaluate','operator',['quota']],
  'GET /api/events':['events','viewer',[]],
  'GET /api/health':['health','viewer',[]],
  'GET /api/modem':['modem','viewer',[]],
  'GET /api/errors':['errors','viewer',[]],
  'GET /api/control/internet':['control-internet','viewer',[]],
  'GET /api/control/traffic':['control-traffic','viewer',[]],
  'POST /api/control/policy/preview':['control-policy-preview','operator',['rules','revision']],
  'POST /api/control/policy/validate':['control-policy-validate','operator',['rules','revision']],
  'GET /api/control/contracts':['control-contracts','viewer',[]],
  'POST /api/control/policy/evaluate':['control-policy-evaluate','operator',['deviceId','deviceGroupId','service','domain','engine']],
};
// --- Control centre adapters (control-center.cjs / traffic-center.cjs) ---
// No parallel state: internet/traffic/policy views are built per-request
// from the SAME active config (backend status) and the SAME persistent
// ledger the accounting endpoints use. Schema-2 ids are numeric; the
// control modules use string ids, mapped once here: WAN n -> "wan<n>",
// device/group id -> "<id>", tunnel n -> "vpn<n>". The mapping is returned
// as `refs` so clients never have to guess it.
const plainObj=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const WAN_VIEW=[['5G (D5H)','cellular'],['فیبر','fiber'],['DSL','dsl']];
function controlRefs(config){
  const ids=(list,prefix='')=>Array.isArray(list)?list.filter(x=>plainObj(x)&&(typeof x.id==='number'||typeof x.id==='string')).map(x=>prefix+x.id):[];
  const wan=config?.wan;const count=plainObj(wan)?Math.max(...['order','enabled','weights'].map(k=>Array.isArray(wan[k])?wan[k].length:0),0):0;
  return {wanIds:Array.from({length:count},(_,i)=>'wan'+(i+1)),
    deviceIds:ids(config?.devices),groupIds:ids(config?.groups),
    vpnIds:ids(config?.vpn?.tunnels,'vpn')};
}
// Schema-2 wan{mode,order,enabled,weights} -> control-center multiwan
// input, plus the guest's WAN observations. Guest status carries no
// observedAt, so observations stay STALE (never LIVE); a missing wans
// array leaves every metric UNAVAILABLE. Modes the centre cannot
// represent (latency/strict) are mapped for ordering only and flagged:
// configuredMode stays authoritative, the mapped mode is a view.
function internetCenterInput(config,statusResult){
  const wan=config?.wan;if(!plainObj(wan))return null;
  const order=Array.isArray(wan.order)?wan.order:[];
  const enabled=Array.isArray(wan.enabled)?wan.enabled:[];
  const weights=Array.isArray(wan.weights)?wan.weights:[];
  const count=Math.max(order.length,enabled.length,weights.length);
  if(!count)return null;
  const configuredMode=typeof wan.mode==='string'?wan.mode:null;
  const mode=configuredMode==='strict'?'single':configuredMode==='latency'?'failover':configuredMode;
  const wans=Array.from({length:count},(_,i)=>{
    const n=i+1,rank=order.indexOf(n);
    return {id:'wan'+n,name:WAN_VIEW[i]?.[0]??('WAN '+n),type:WAN_VIEW[i]?.[1]??'other',
      enabled:enabled[i]!==false,priority:rank>=0?rank+1:n,
      weight:Number.isInteger(weights[i])&&weights[i]>0?weights[i]:1,
      preferred:rank===0||(rank<0&&i===0)};
  });
  const observed=Array.isArray(statusResult?.wans)?statusResult.wans.filter(w=>plainObj(w)&&Number.isInteger(w.id)).map(w=>({
    id:'wan'+w.id,linkUp:typeof w.healthy==='boolean'?w.healthy:null,
    ipv4:w.ipv4??null,ipv6:w.ipv6??null,shapedKbit:w.shapedKbit??null,
    health:w.healthy==null?'UNKNOWN':w.healthy?'HEALTHY':'DOWN',
    latencyMs:Number.isFinite(w.rttMs)?w.rttMs:null,
    counters:{rxBytes:Number.isSafeInteger(w.rxBytes)?w.rxBytes:null,
      txBytes:Number.isSafeInteger(w.txBytes)?w.txBytes:null}})):undefined;
  return {input:{multiwan:{mode,wans},wanStates:observed},configuredMode,
    modeApproximated:mode!==configuredMode};
}
// Current policy rules derived from the active config's schema-2 rules
// ({device,action,wan,tunnels,protocol,port}); preview diffs/rollback
// are always against this server truth, never client-supplied "current".
function currentPolicyRules(config){
  if(!Array.isArray(config?.rules))return [];
  return config.rules.filter(plainObj).map((r,i)=>({
    id:'rule-'+(i+1),priority:100+i*10,
    match:{deviceId:r.device==null?null:String(r.device),
      protocol:typeof r.protocol==='string'?r.protocol:null,
      port:Number.isInteger(r.port)?r.port:null},
    action:r.action==='vpn'
      ?{vpnId:Array.isArray(r.tunnels)&&r.tunnels.length?'vpn'+r.tunnels[0]:null}
      :{wanId:Number.isInteger(r.wan)?'wan'+r.wan:null}}));
}
const POLICY_ERROR_FA={
  INVALID_RULES:'قواعد سیاست باید یک فهرست باشند.',TOO_MANY_RULES:'تعداد قواعد از سقف مجاز بیشتر است.',
  DUPLICATE_RULE_ID:'دو قاعده شناسهٔ یکسان دارند.',SAME_PRIORITY_CONTRADICTION:'دو قاعده با اولویت یکسان برای یک مقصد، اقدام متناقض دارند.',
  FIREWALL_CONFLICT:'قواعد با فایروال تعارض دارند.',SHADOWED:'این قاعده زیر سایهٔ قاعدهٔ دیگری است و هرگز اجرا نمی‌شود.',DUPLICATE_RULE:'این قاعده تکراری است.',REDUNDANT:'این قاعده زائد است و اثری اضافه نمی‌کند.',
  UNKNOWN_DEVICE:'دستگاه انتخاب‌شده در تنظیمات فعال نیست.',UNKNOWN_GROUP:'گروه انتخاب‌شده در تنظیمات فعال نیست.',
  UNKNOWN_WAN:'خط انتخاب‌شده در تنظیمات فعال نیست.',UNKNOWN_VPN:'تونل انتخاب‌شده در تنظیمات فعال نیست.',
  EMPTY_ACTION:'قاعده باید دست‌کم یکی از خط، VPN، DNS، QoS یا فایروال را مشخص کند.',
  INVALID_ID:'شناسهٔ قاعده معتبر نیست.',DEVICE_GROUP_MISMATCH:'دستگاه عضو گروه دیگری است.'};
const faIssues=list=>(Array.isArray(list)?list:[]).map(e=>({...e,
  messageFa:POLICY_ERROR_FA[e.code??e.kind]??'این مورد معتبر نیست و چیزی اعمال نشد.'}));
const same=(a,b)=>{const h=x=>crypto.createHash('sha256').update(x).digest();return crypto.timingSafeEqual(h(a),h(b));};
function role(header,tokens){
  const value=/^Bearer (\S+)$/.exec(header??'')?.[1]??'';let found=null;
  // An empty/misconfigured token must never match a missing header.
  for(const [name,token] of Object.entries(tokens??{}))if(typeof token==='string'&&token.length>=8&&value&&same(value,token))found=name;
  return found;
}
// Every state-changing operation shares one lock: previously only
// apply/restore/backup-restore were guarded, so e.g. a revert or
// profile-remove could interleave with a backup restore.
const MUTATING=new Set(['apply','confirm','revert','restore','profile-import','profile-remove','subscription-import','backup-restore','lab-outage','lab-profile']);
async function body(req){let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>262144)throw Error('BODY_LIMIT');chunks.push(c);}const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('INVALID_REQUEST');return v;}
function serve(request,tokens,options={}){
  const failures=[];let mutationBusy=false;const audit=[];const events=createEventRing({capacity:500});
  const env=options.env??process.env;
  const nowMs=typeof options.now==='function'?options.now:()=>Date.now();
  // --- persistent ledger (opt-in; see header note) ---
  let ledger=null,ledgerInitError=null;
  const ledgerPath=options.ledgerPath??options.persistentLedgerPath??options.ledgerFilePath
    ??(options.ledger===false?null:(typeof env.HOMENET_LEDGER_PATH==='string'&&env.HOMENET_LEDGER_PATH.trim()?env.HOMENET_LEDGER_PATH.trim():null));
  if(options.ledger&&typeof options.ledger==='object'){
    if(typeof options.ledger.record==='function'&&typeof options.ledger.summarize==='function'
      &&typeof options.ledger.quotaStatus==='function'&&typeof options.ledger.snapshot==='function')ledger=options.ledger;
    else ledgerInitError='INVALID_LEDGER';
  }else if(ledgerPath){
    try{ledger=createPersistentLedger({filePath:ledgerPath,
      timezone:options.ledgerTimezone??(typeof env.HOMENET_LEDGER_TIMEZONE==='string'&&env.HOMENET_LEDGER_TIMEZONE.trim()?env.HOMENET_LEDGER_TIMEZONE.trim():undefined),
      countInitial:options.ledgerCountInitial===true,
      retentionDays:options.ledgerRetentionDays,retentionMonths:options.ledgerRetentionMonths,
      maxDevices:options.ledgerMaxDevices,now:nowMs});}
    catch(e){ledgerInitError=/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:'LEDGER_UNAVAILABLE';}
  }
  // Honest persistence label for every accounting/overview response.
  // The on-disk path is admin-only; viewers get mode/degraded/seq only.
  const ledgerInfo=who=>{
    if(ledger)return {persistence:'persistent-file',resetsOnRestart:false,degraded:ledger.degraded===true,
      loadSource:ledger.loadInfo?.source??null,seq:ledger.seq??null,timezone:ledger.timezone??null,
      devices:typeof ledger.listDevices==='function'?ledger.listDevices().length:null,
      ...(who==='admin'&&ledger.filePath?{filePath:ledger.filePath}:{}),
      note:'دفتر حسابداری در فایل پایدار ذخیره می‌شود و با ری‌استارت باقی می‌ماند.'};
    if(ledgerInitError||ledgerPath)return {persistence:'unavailable',resetsOnRestart:true,degraded:true,
      error:ledgerInitError??'LEDGER_UNAVAILABLE',
      note:'دفتر پایدار پیکربندی شده ولی در دسترس نیست؛ مصرفی به‌عنوان پایدار ثبت نمی‌شود.'};
    return {persistence:'in-memory',resetsOnRestart:true,degraded:false,
      note:'دفتر حسابداری فقط در حافظه است و با ری‌استارت پاک می‌شود.'};
  };
  // Bonding display consumes the Codex MPTCP observer contract
  // (hn_mptcp_observer.observe_socket payload) via observer-bonding.cjs.
  // Injection only (options.bondingObserver / options.bondingStatus, value
  // or fn); default is no observer. Status stays UNVERIFIED until a
  // per-path payload observer proves traffic on distinct WANs.
  const bondingNow=async()=>{
    let observer=null,engineStatus=null;
    try{observer=typeof options.bondingObserver==='function'?await options.bondingObserver():options.bondingObserver??null;}catch{observer={status:'UNVERIFIED',mptcp:null,subflowCount:null,paths:[],reason:'OBSERVER_UNAVAILABLE'};}
    try{engineStatus=typeof options.bondingStatus==='function'?await options.bondingStatus():options.bondingStatus??null;}catch{engineStatus=null;}
    return bondingDisplay({engineStatus,observer});
  };
  // --- VPN bridge hosted by vpn-runtime-host (DI fetcher/runtime) ---
  const bridgeOpt=Object.hasOwn(options,'vpnGateway')?options.vpnGateway
    :(Object.hasOwn(options,'vpnBridge')?options.vpnBridge:undefined);
  const bridgeOff=bridgeOpt===null
    ||(bridgeOpt===undefined&&/^(unavailable|off|none|disabled)$/i.test(String(env.HOMENET_VPN_BRIDGE??'').trim()));
  const vpnGateway=bridgeOff?null:(bridgeOpt??(options.vpnHost?null:defaultVpnGateway()));
  const vpnHost=options.vpnHost??createVpnRuntimeHost({
    bridge:vpnGateway,
    // Explicit injection only: the default in-memory MultiTunnelManager
    // is NOT registered as a process runtime, so an empty tunnel list
    // stays provenance UNAVAILABLE instead of LAB-with-zero-processes.
    runtime:options.vpnProcessRuntime??options.runtime??options.vpnRuntime??null,
    fetcher:options.vpnFetcher??options.subscriptionFetcher??options.fetcher??null,
    timeoutMs:options.vpnTimeoutMs??10000,now:nowMs,
    onEvent:({severity,op,code})=>pushEvent('vpn',severity,op+':'+code),
  });
  const vpnAdapter=createVpnIntegration({runtime:options.vpnRuntime??null});
  const wanAdapter=wanInt.createWanIntegration({adapter:options.wanAdapter??null});
  const eventCenter=pstate.createEventCenter({capacity:500});
  const dispatchLimiter=createRateLimiter({capacity:60,refillPerSecond:10});
  const startedAt=Date.now();
  const pushEvent=(category,severity,message)=>{try{eventCenter.push({category,severity,source:'core-host',message,at:new Date().toISOString()});}catch{}};const logAudit=(op,who,detail)=>{audit.push({at:new Date().toISOString(),op,role:who,...detail});if(audit.length>200)audit.shift();try{events.push({category:op.startsWith('backup')||op.startsWith('config')?'config':'service',severity:'info',source:'real',message:op,details:{role:who}});}catch{}};
  const contractVersion=()=>vpnGateway?.contractVersion??vpnHost.registration().bridge.contractVersion??null;
  // Accounting ops served from the persistent ledger when configured.
  // Same AGY envelope ({ok,code,op,contractVersion,data:{day,month,...}});
  // RBAC identical to the bridge: recordTraffic admin, read viewer.
  // Server time only: a client-supplied nowMs could rewrite buckets.
  const ledgerDispatch=(op,input,who)=>{
    const base={op,contractVersion:contractVersion(),ledger:ledgerInfo(who)};
    if(op==='recordTraffic'&&who!=='admin')return {http:403,body:{ok:false,error:'ADMIN_REQUIRED',code:'ADMIN_REQUIRED',...base,
      messageFa:'برای این عملیات دسترسی مدیر لازم است.',retryable:false}};
    if(op==='getTrafficAccounting'){
      const s=ledger.summarize(input?.deviceId??'default',{nowMs:nowMs()});
      if(!s.ok)return {http:400,body:{ok:false,error:s.code,code:s.code,...base,retryable:false}};
      return {http:200,body:{ok:true,code:'OK',...base,data:s}};
    }
    const r=ledger.record(input?.deviceId,input?.counters,{nowMs:nowMs(),
      reboot:input?.reboot===true,
      bootId:typeof input?.bootId==='string'?input.bootId:undefined,
      sampleId:typeof input?.sampleId==='string'?input.sampleId:undefined});
    if(!r.ok){
      const http=r.code==='PERSIST_FAILED'?503:(r.code==='OUT_OF_ORDER_SAMPLE'||r.code==='DEVICE_LIMIT')?409:400;
      pushEvent('accounting','error',op+':'+r.code);
      return {http,body:{ok:false,error:r.code,code:r.code,...base,retryable:r.code==='PERSIST_FAILED',
        messageFa:r.code==='PERSIST_FAILED'?'ذخیرهٔ دفتر حسابداری ناموفق بود؛ نمونه ثبت نشد.':'نمونهٔ مصرف معتبر نیست و ثبت نشد.'}};
    }
    return {http:200,body:{ok:true,code:'OK',...base,
      data:{...r.summary,delta:r.delta,counted:r.counted,duplicate:r.duplicate===true,
        events:r.events,resetDetected:r.resetDetected===true,seq:r.seq,persisted:r.persisted===true}}};
  };
  // Backup sibling (NOT inside the shareable bundle): the bundle stays
  // configuration-only/shareable; persistent accounting carries device
  // ids/boot ids, so it is local-only and never labelled shareable.
  const exportPersistentState=()=>{
    if(!ledger)return null;
    const state=sanitizeLedgerState(ledger.snapshot());
    return {kind:PERSISTENT_KIND,schema:1,exportedAt:new Date(nowMs()).toISOString(),
      seq:state.seq,timezone:state.timezone,devices:Object.keys(state.devices).length,
      confidentiality:'local-only',shareable:false,secretsIncluded:false,fullRecovery:false,degraded:ledger.degraded===true,loadSource:ledger.loadInfo?.source??null,
      recoveryScope:'persistent-accounting-only',state,sha256:persistentDigest(state)};
  };
  // Atomic ledger-file replacement (tmp+fsync+rename, previous file kept
  // as .bak), then reload the live ledger and verify seq/devices landed.
  const restorePersistentState=validated=>{
    const filePath=ledger.filePath;
    if(typeof filePath!=='string'||!filePath)return {ok:false,code:'PERSISTENT_LEDGER_UNAVAILABLE'};
    const dir=path.dirname(path.resolve(filePath));
    const tmp=`${filePath}.tmp-${process.pid}-restore-${crypto.randomBytes(4).toString('hex')}`;
    try{
      fs.mkdirSync(dir,{recursive:true});
      const fd=fs.openSync(tmp,'w',0o600);
      try{fs.writeFileSync(fd,JSON.stringify(validated.state,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      if(fs.existsSync(filePath))fs.renameSync(filePath,`${filePath}.bak`);
      fs.renameSync(tmp,filePath);
      try{const dfd=fs.openSync(dir,'r');try{fs.fsyncSync(dfd);}finally{fs.closeSync(dfd);}}catch{}
    }catch{try{fs.unlinkSync(tmp);}catch{}return {ok:false,code:'PERSISTENT_RESTORE_FAILED'};}
    const loaded=ledger.load();
    const ok=loaded.seq===validated.seq&&loaded.devices===validated.devices&&!ledger.degraded;
    return ok?{ok:true,seq:loaded.seq,devices:loaded.devices}:{ok:false,code:'PERSISTENT_RESTORE_UNVERIFIED',seq:loaded.seq,devices:loaded.devices};
  };
  return http.createServer(async(req,res)=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'"};
    let replied=false,lockHeld=false;
    const reply=(code,value)=>{if(replied||res.writableEnded)return;replied=true;
      // Every error carries the Persian registry message; unknown codes
      // keep their code (panel has its own FA map) but never leak details.
      if(value&&typeof value==='object'&&typeof value.error==='string'&&code>=400){const f=formatError(value.error);value={...value,code:value.code??value.error,messageFa:isKnownError(value.error)?f.messageFa:(value.messageFa??null),retryable:typeof value.retryable==='boolean'?value.retryable:f.retryable};}
      try{res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));}catch{}};
    try{
      // Host and Origin checks stop DNS rebinding and other local pages.
      const host=req.headers.host??'';if(!/^127\.0\.0\.1:\d+$/.test(host)||(req.headers.origin&&req.headers.origin!==`http://${host}`))return reply(403,{error:'ORIGIN'});
      const url=new URL(req.url,'http://127.0.0.1');const query=Object.fromEntries(url.searchParams);
      if(req.method==='GET'&&Object.hasOwn(assets,url.pathname)){const [file,type]=assets[url.pathname];return res.writeHead(200,{...headers,'Content-Type':type}).end(fs.readFileSync(path.join(__dirname,file)));}
      const key=`${req.method} ${url.pathname}`;if(!Object.hasOwn(routes,key))return reply(404,{error:'UNKNOWN_OPERATION'});
      const now=Date.now();while(failures.length&&failures[0]<now-60000)failures.shift();
      if(failures.length>=20)return reply(429,{error:'TOO_MANY_ATTEMPTS'});
      const who=role(req.headers.authorization,tokens);if(!who){failures.push(now);return reply(401,{error:'AUTH_REQUIRED'});}failures.length=0;
      const [op,needed,fields]=routes[key];if(needed==='admin'&&who!=='admin')return reply(403,{error:'ADMIN_REQUIRED'});if(needed==='operator'&&who==='viewer')return reply(403,{error:'OPERATOR_REQUIRED'});
      const input={};
      if(req.method==='POST'){if(!/^application\/json\b/.test(req.headers['content-type']??''))return reply(415,{error:'JSON_REQUIRED'});const b=await body(req);for(const k of Object.keys(b))if(!fields.includes(k))return reply(400,{error:'UNEXPECTED_FIELD',field:k});for(const f of fields)if(Object.hasOwn(b,f))input[f]=b[f];}
      // Check-and-set is synchronous (no await between), so concurrent
      // mutations cannot both enter; the lock is released in `finally`.
      if(MUTATING.has(op)){if(mutationBusy)return reply(409,{error:'OPERATION_IN_PROGRESS'});mutationBusy=true;lockHeld=true;}
      // Pure offline subscription helpers: never fetch URLs, never echo or log raw links/UUIDs.
      if(op==='subscription-preview'){
        if(typeof input.text!=='string'||!input.text.trim())return reply(400,{error:'EMPTY_SUBSCRIPTION'});
        const parsed=parseSubscription(input.text),{vless,skippedNonVless}=filterVlessNodes(parsed.nodes);
        const nodes=vless.map((n,index)=>({index,name:sanitizeProfileName(n.name,index+1),host:n.host,port:n.port}));
        return reply(200,{total:parsed.nodes.length,vlessCount:vless.length,skippedNonVless,invalidCount:parsed.invalid.length,nodes,role:who});
      }
      if(op==='subscription-import'){
        if(typeof input.text!=='string'||!input.text.trim())return reply(400,{error:'EMPTY_SUBSCRIPTION'});
        if(!Number.isInteger(input.index)||input.index<0)return reply(400,{error:'INVALID_SUBSCRIPTION_INDEX'});
        const parsed=parseSubscription(input.text),{vless}=filterVlessNodes(parsed.nodes);
        if(!vless.length)return reply(400,{error:'NO_VLESS_NODE'});
        if(input.index>=vless.length)return reply(400,{error:'INVALID_SUBSCRIPTION_INDEX'});
        let payload;
        try{payload=buildProfileImportPayload({selected:{node:vless[input.index]}},{id:input.id,dns:input.dns});}
        catch(err){return reply(400,{error:err.message});}
        if(!payload)return reply(400,{error:'NO_VLESS_NODE'});
        const r=await request('profile-import',payload);if(!r.ok)return reply(409,{error:r.error});
        return reply(200,r.result?{...r.result,role:who}:r.result);
      }
      // Authoritative backup: source of truth is the gateway active config
      // fetched from the backend, never browser-supplied entries/drafts.
      const activeConfig=async()=>{const r=await request('status',{});const c=r.result?.config;if(!r.ok||!c||typeof c!=='object'||Array.isArray(c)||!Number.isInteger(r.result.revision)||r.result.revision<0)throw Error('ACTIVE_CONFIG_UNAVAILABLE');return r.result;};
      const isPending=a=>Boolean(a.pending)||(a.pendingSeconds??null)!==null;
      if(op==='status'){
        const r=await request('status',{});if(!r.ok)return reply(409,{error:r.error});
        // Viewer must not receive secrets via status when config-active
        // already redacts them; masking keeps the panel shape intact.
        const result=who==='admin'?r.result:redactSecrets(r.result);
        return reply(200,result?{...result,role:who}:result);
      }
      if(op==='audit')return reply(200,{events:[...audit].reverse(),role:who});
      if(op==='config-active'){
        try{const a=await activeConfig();return reply(200,{schemaVersion:a.config.schema??null,revision:a.revision,config:who==='admin'?a.config:redactSecrets(stripSecrets(a.config)),digest:configDigest(a.config),validation:validateGatewayConfig(a.config),applyStatus:isPending(a)?'pending':'applied',role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }

      if(op==='config-history'){
        try{const a=await activeConfig();return reply(200,{...summarizeConfigHistory(a),role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='devices'){
        try{const a=await activeConfig();const summary=devicePolicySummary(a.config);
          const page=product.paginate(summary.devices??[],query);
          return reply(200,{revision:a.revision,...summary,devices:page.items,
            pagination:{total:page.total,page:page.page,pageSize:page.pageSize,totalPages:page.totalPages,hasNext:page.hasNext,hasPrev:page.hasPrev},role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='backup-compatibility'){
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        try{const a=await activeConfig();const report=checkBackupCompatibility(input.bundle,{config:a.config,revision:a.revision});if(isPending(a))report.warnings.push('CONFIRM_PENDING_ACTIVE');logAudit('backup-compatibility',who,{revision:a.revision,compatible:report.compatible,recoveryScope:report.recoveryScope});return reply(200,{...report,role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='diagnostics-export'){
        try{const a=await activeConfig();logAudit('diagnostics-export',who,{revision:a.revision});
          return reply(200,{generatedAt:new Date().toISOString(),containsSecrets:false,secretsIncluded:false,shareable:true,fullRecovery:false,recoveryScope:'diagnostics-only',confidentiality:'shareable',revision:a.revision,schemaVersion:a.config.schema??null,digest:configDigest(a.config),validation:validateGatewayConfig(a.config),applyStatus:isPending(a)?'pending':'applied',history:summarizeConfigHistory(a),devices:devicePolicySummary(a.config),wans:Array.isArray(a.wans)?redactSecrets(a.wans):'UNAVAILABLE',tunnels:Array.isArray(a.tunnels)?a.tunnels.map(t=>({id:t.id??null,name:t.name??null,type:t.type??null,healthy:t.healthy??null})):'UNAVAILABLE',config:redactSecrets(a.config),audit:[...audit].reverse(),role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='backup-export'){
        if(Object.hasOwn(input,'entries'))return reply(400,{error:'CLIENT_ENTRIES_NOT_ACCEPTED'});
        if(Object.hasOwn(input,'target')&&(typeof input.target!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,63}$/.test(input.target.trim())))return reply(400,{error:'INVALID_TARGET'});
        try{const a=await activeConfig();
          // Exporting an unconfirmed (pending-revert) config as the
          // authoritative backup would capture a state that may vanish.
          if(isPending(a))return reply(409,{error:'CONFIRM_PENDING',currentRevision:a.revision});
          const bundle=createAuthoritativeBackup({config:a.config,revision:a.revision,createdAt:new Date().toISOString(),target:typeof input.target==='string'&&input.target.trim()?input.target.trim():'lab'});
          // Persistent accounting rides as a local-only sibling, never
          // inside the shareable bundle (see exportPersistentState).
          const persistentState=exportPersistentState();
          logAudit('backup-export',who,{revision:a.revision,recoveryScope:bundle.recoveryScope,persistentStateIncluded:Boolean(persistentState),persistentSeq:persistentState?.seq??null});
          // Shareable, configuration-only: NOT a full recovery.
          return reply(200,{bundle,revision:a.revision,...SCOPE_FIELDS,persistentState,
            persistentStateIncluded:Boolean(persistentState),ledger:ledgerInfo(who),
            warnings:['SECRETS_NOT_INCLUDED',persistentState?'PERSISTENT_STATE_LOCAL_ONLY':'PERSISTENT_STATE_UNAVAILABLE'],role:who});}
        catch(e){
          if(e.message==='ACTIVE_CONFIG_UNAVAILABLE')return reply(503,{error:e.message});
          if(e.message.startsWith('INVALID_ACTIVE_CONFIG:'))return reply(409,{error:'INVALID_ACTIVE_CONFIG',errors:e.message.slice('INVALID_ACTIVE_CONFIG:'.length).split(',')});
          return reply(400,{error:/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:'INVALID_REQUEST'});
        }
      }
      if(op==='backup-preview'){
        if(Object.hasOwn(input,'currentEntries'))return reply(400,{error:'CLIENT_ENTRIES_NOT_ACCEPTED'});
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        try{const a=await activeConfig();const prev=previewAuthoritativeBackup(input.bundle,{config:a.config,revision:a.revision});if(isPending(a)&&Array.isArray(prev.warnings))prev.warnings.push('CONFIRM_PENDING_ACTIVE');
          const ps=Object.hasOwn(input,'persistentState')&&input.persistentState!==null?validatePersistentState(input.persistentState):null;
          const seqRegression=Boolean(ps&&ps.ok&&ledger&&Number.isInteger(ledger.seq)&&ps.seq<ledger.seq);
          const persistentState=ps?{included:true,valid:ps.ok,seq:ps.seq,devices:ps.devices,errors:ps.errors,
            currentSeq:ledger?.seq??null,seqRegression,
            ...(seqRegression?{warning:'PERSISTENT_SEQ_REGRESSION: restoring an older ledger snapshot; replaying counters recorded after it will recount that interval unless sampleIds are reused'}:{}),
            ledgerAvailable:Boolean(ledger),confidentiality:'local-only',shareable:false}:{included:false};
          if(ps&&!ps.ok){prev.ok=false;prev.errors=[...(prev.errors??[]),...ps.errors];}
          if(ps&&ps.ok&&!ledger&&Array.isArray(prev.warnings))prev.warnings.push('PERSISTENT_LEDGER_UNAVAILABLE');
          logAudit('backup-preview',who,{revision:a.revision,backupRevision:prev.backupRevision,ok:prev.ok,recoveryScope:prev.recoveryScope,persistentStateIncluded:Boolean(ps),persistentStateValid:ps?ps.ok:null});
          if(!prev.ok)return reply(422,{...prev,persistentState,role:who});return reply(200,{...prev,persistentState,role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='backup-restore'){
        if(input.confirm!==true)return reply(400,{error:'CONFIRM_REQUIRED'});
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        if(!Number.isInteger(input.expectedRevision)||input.expectedRevision<0)return reply(400,{error:'EXPECTED_REVISION_REQUIRED'});
        if(Object.hasOwn(input,'confirmSeconds')&&(!Number.isInteger(input.confirmSeconds)||input.confirmSeconds<0||input.confirmSeconds>3600))return reply(400,{error:'INVALID_CONFIRM_SECONDS'});
        const confirmSeconds=Number.isInteger(input.confirmSeconds)?input.confirmSeconds:60;
        // Validate persistent state BEFORE applying anything, so a bad
        // ledger snapshot can never half-restore (config new, ledger old
        // claimed as restored).
        const ps=Object.hasOwn(input,'persistentState')&&input.persistentState!==null?validatePersistentState(input.persistentState):null;
        if(ps&&!ps.ok)return reply(422,{error:'INVALID_PERSISTENT_STATE',errors:ps.errors,...SCOPE_FIELDS});
        if(ps&&!ledger)return reply(409,{error:'PERSISTENT_LEDGER_UNAVAILABLE',applied:false,persistentRestored:false,...SCOPE_FIELDS});
        let a;
        try{a=await activeConfig();}catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
        if(isPending(a))return reply(409,{error:'CONFIRM_PENDING',currentRevision:a.revision});
        if(a.revision!==input.expectedRevision)return reply(409,{error:'REVISION_CONFLICT',currentRevision:a.revision});
        const prev=previewAuthoritativeBackup(input.bundle,{config:a.config,revision:a.revision});
        if(!prev.ok)return reply(422,{error:'VALIDATION_FAILED',errors:prev.errors,currentRevision:a.revision,...SCOPE_FIELDS});
        const backupConfig=extractBackupConfig(input.bundle);
        const restored=mergePreservedSecrets(a.config,backupConfig);
        const secretsPreservedFromActive=containsSecretMaterial(restored)&&!containsSecretMaterial(backupConfig);
        const beforeDigest=configDigest(a.config);
        let r;
        try{r=await request('apply',{config:restored,revision:a.revision,confirmSeconds});}
        catch(e){r={ok:false,error:['GUEST_TIMEOUT','SERIAL_CLOSED'].includes(e.message)?e.message:'APPLY_FAILED'};}
        if(!r.ok){
          // Never claim rollback without proof: the guest may have
          // partially applied before failing. Verify against active.
          let verified=null;
          try{verified=await activeConfig();}catch{}
          const rolledBack=Boolean(verified&&verified.revision===a.revision&&configDigest(verified.config)===beforeDigest);
          logAudit('backup-restore-failed',who,{revision:verified?.revision??null,rolledBack});
          return reply(409,{error:r.error,currentRevision:verified?.revision??a.revision,rolledBack,stateUnknown:!verified,persistentRestored:false,...SCOPE_FIELDS});
        }
        // Verify the transaction landed: revision moved and the active
        // (possibly pending-confirmation) config matches what we sent.
        let after=null;
        try{after=await activeConfig();}catch{}
        const restoredDigest=configDigest(restored);
        const verified=Boolean(after&&configDigest(after.config)===restoredDigest&&(after.revision!==a.revision||restoredDigest===beforeDigest));
        if(!verified){
          logAudit('backup-restore-unverified',who,{revision:after?.revision??null});
          return reply(409,{error:'RESTORE_UNVERIFIED',applied:true,rolledBack:false,stateUnknown:!after,persistentRestored:false,currentRevision:after?.revision??null,restoredFromRevision:prev.backupRevision,...SCOPE_FIELDS});
        }
        // Config verified; now the persistent ledger. A failure here is
        // a partial restore and is reported as such, never as success.
        let persistentRestored=false,persistentSeq=null;const persistentSeqRegression=Boolean(ps&&ledger&&Number.isInteger(ledger.seq)&&ps.seq<ledger.seq);
        if(ps){
          const pr=restorePersistentState(ps);
          if(!pr.ok){
            logAudit('backup-restore-persistent-failed',who,{revision:after.revision,persistentSeq:ps.seq});
            return reply(409,{error:pr.code,applied:true,rolledBack:false,persistentRestored:false,
              currentRevision:after.revision,restoredFromRevision:prev.backupRevision,...SCOPE_FIELDS});
          }
          persistentRestored=true;persistentSeq=pr.seq;
        }
        logAudit('backup-restore',who,{revision:after.revision,restoredFromRevision:prev.backupRevision,recoveryScope:prev.recoveryScope,secretsPreservedFromActive,persistentRestored,persistentSeq});
        return reply(200,{...(r.result??{}),revision:after.revision,restoredFromRevision:prev.backupRevision,secretsPreservedFromActive,confirmationRequired:confirmSeconds>0,confirmSeconds,persistentRestored,persistentSeq,persistentSeqRegression,ledger:ledgerInfo(who),...SCOPE_FIELDS,role:who});
      }

      if(op==='overview'){
        const a=await request('status',{}).catch(()=>({ok:false}));
        const st=a.ok?a.result:null;
        const ov=await buildOverview({
          system:st?{revision:st.revision,pending:Boolean(st.pending),uptimeSec:st.uptimeSec??'UNKNOWN',cpuPct:st.cpuPct??'UNKNOWN',ramPct:st.ramPct??'UNKNOWN',storagePct:st.storagePct??'UNKNOWN'}:null,
          multiwan:Array.isArray(st?.wans)?redactSecrets(st.wans):null,
          bonding:await bondingNow(),
          devices:st?.config?devicePolicySummary(st.config):null,
          vpn:Array.isArray(st?.tunnels)?st.tunnels.map(t=>({id:t.id??null,name:t.name??null,type:t.type??null,healthy:t.healthy??null})) :null,
          cellular:defaultCellularStatus(),
        });
        return reply(200,{...ov,role:who});
      }

// --- Control centre: internet / traffic / policy preview ---
      // Viewer reads, operator previews/validates; preview is a dry run
      // (applied:false) against the active config and never mutates it
      // or the ledger. Backend unreachable -> 503 FA, never fake data.
      if(op==='control-internet'||op==='control-traffic'
        ||op==='control-policy-preview'||op==='control-policy-validate'){
        let a;try{a=await activeConfig();}catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
        const refs=controlRefs(a.config);
        if(op==='control-internet'){
          const built=internetCenterInput(a.config,a);
          if(!built)return reply(200,{ok:false,status:'UNAVAILABLE',provenance:'UNAVAILABLE',
            labOnly:true,wans:[],bonding:{status:'UNVERIFIED',verified:false},
            errors:[{code:'WAN_CONFIG_UNAVAILABLE',messageFa:'پیکربندی خط‌های اینترنت در تنظیمات فعال نیست؛ مقداری ساخته نمی‌شود.'}],
            messageFa:'مرکز اینترنت در دسترس نیست (UNAVAILABLE)؛ پیکربندی خط‌ها در تنظیمات فعال پیدا نشد.',
            revision:a.revision,pending:isPending(a),refs,role:who});
          const center=buildInternetCenter(built.input,{now:nowMs()});
          const enabledWans=center.wans.filter(w=>w.enabled);
          const provenance=!center.ok||!enabledWans.length?'UNAVAILABLE'
            :enabledWans.every(w=>w.provenance==='UNAVAILABLE')?'UNAVAILABLE'
            :enabledWans.some(w=>w.provenance==='UNAVAILABLE')?'PARTIAL':'STALE';
          return reply(200,{...center,errors:faIssues(center.errors),
            warnings:[...faIssues(center.warnings),
              ...(built.modeApproximated?[{code:'MODE_VIEW_APPROXIMATION',
                messageFa:'روش فعلی خط‌ها در مرکز کنترل معادل دقیق ندارد؛ ترتیب خط‌ها نمایشی است و روش واقعی همان روش تنظیمات است.'}]:[])],
            status:!center.ok?'UNAVAILABLE':provenance==='UNAVAILABLE'?'UNAVAILABLE':provenance==='PARTIAL'?'PARTIAL':'OK',
            provenance,configuredMode:built.configuredMode,
            revision:a.revision,pending:isPending(a),refs,role:who});
        }
        if(op==='control-traffic'){
          const dailyDays=query.dailyDays===undefined?14:Number(query.dailyDays);
          const monthlyMonths=query.monthlyMonths===undefined?12:Number(query.monthlyMonths);
          if(!Number.isSafeInteger(dailyDays)||dailyDays<1||dailyDays>366
            ||!Number.isSafeInteger(monthlyMonths)||monthlyMonths<1||monthlyMonths>36)
            return reply(400,{error:'INVALID_REQUEST',
              messageFa:'بازهٔ گزارش مصرف معتبر نیست؛ روزهای روزانه ۱ تا ۳۶۶ و ماه‌های ماهانه ۱ تا ۳۶ است.'});
          // Whitelisted config subset only; WAN/VPN counter planes have
          // no accounted source here, so they stay UNAVAILABLE rather
          // than reusing raw guest counters as period usage.
          const pick=(list,fields)=>Array.isArray(list)?list.filter(plainObj)
            .map(x=>Object.fromEntries(fields.filter(f=>x[f]!==undefined).map(f=>[f,x[f]]))):[];
          const center=buildTrafficCenter({config:{
              devices:pick(a.config.devices,['id','name','group','dailyBytes','monthlyBytes']),
              groups:pick(a.config.groups,['id','name','dailyBytes','monthlyBytes']),
              wan:plainObj(a.config.wan)?{mode:a.config.wan.mode,order:a.config.wan.order,
                weights:a.config.wan.weights,enabled:a.config.wan.enabled}:undefined,
              vpn:{tunnels:pick(a.config.vpn?.tunnels,['id','enabled','bond'])}},
            ledger:ledger??null,nowMs:nowMs(),dailyDays,monthlyMonths});
          if(!center.ok)return reply(503,{error:center.error??'SERVICE_UNAVAILABLE',
            status:'UNAVAILABLE',degraded:true,accounting:ledgerInfo(who),
            messageFa:'مرکز مصرف در دسترس نیست (UNAVAILABLE)؛ مصرفی ساخته یا صفر فرض نمی‌شود.',
            revision:a.revision,role:who});
          return reply(200,{...center,accounting:ledgerInfo(who),
            provenance:ledger?'persistent-ledger':'UNAVAILABLE',
            noteFa:ledger?'مصرف از دفتر حسابداری پایدار خوانده شده است؛ خط و VPN صفحهٔ جدا هستند و به مجموع دستگاه‌ها اضافه نمی‌شوند.'
              :'دفتر حسابداری پایدار پیکربندی نشده است؛ مصرف در دسترس نیست (UNAVAILABLE) و صفر فرض نمی‌شود.',
            revision:a.revision,pending:isPending(a),refs,role:who});
        }
        // Policy preview/validate (operator+; viewer already refused).
        if(!Array.isArray(input.rules))return reply(400,{error:'INVALID_REQUEST',
          messageFa:'قواعد سیاست باید به‌صورت فهرست (rules) ارسال شوند؛ چیزی اعمال نشد.'});
        if(Object.hasOwn(input,'revision')){
          if(!Number.isInteger(input.revision)||input.revision<0)
            return reply(400,{error:'INVALID_REQUEST',messageFa:'شمارهٔ نسخهٔ تنظیمات معتبر نیست؛ چیزی اعمال نشد.'});
          if(input.revision!==a.revision)return reply(409,{error:'REVISION_CONFLICT',currentRevision:a.revision});
        }
        const ctx={...refs,primaryWanId:refs.wanIds[0]??null};
        if(op==='control-policy-validate'){
          const v=validatePolicySet(input.rules,ctx);
          logAudit('control-policy-validate',who,{revision:a.revision,ok:v.ok});
          return reply(v.ok?200:422,{...(v.ok?{}:{error:'VALIDATION_FAILED'}),
            ok:v.ok,applied:false,dryRun:true,errors:faIssues(v.errors),
            warnings:faIssues(v.warnings),conflicts:faIssues(v.conflicts),
            value:v.value,revision:a.revision,refs,role:who});
        }
        const current=currentPolicyRules(a.config);
        const prev=previewPolicyChange(current,input.rules,ctx);
        logAudit('control-policy-preview',who,{revision:a.revision,ok:prev.ok});
        return reply(prev.ok?200:422,{...(prev.ok?{}:{error:'VALIDATION_FAILED'}),
          ...prev,errors:faIssues(prev.errors),warnings:faIssues(prev.warnings),
          conflicts:faIssues(prev.conflicts),currentRules:current,
          noteFa:'پیش‌نمایش خشک است؛ چیزی اعمال یا ذخیره نشد و برنامهٔ بازگشت (Rollback) فقط طرح است.',
          revision:a.revision,pending:isPending(a),refs,role:who});
      }

      // --- HN-N3 VPN integration: AGY bridge via vpn-runtime-host ---
      // Contract unchanged: same op table/RBAC/codes/envelope. The host
      // owns DI fetcher/runtime, refresh state preservation, timeout and
      // secret scrubbing; operator maps to viewer inside the host, write
      // ops are denied ADMIN_REQUIRED before reaching AGY. Accounting
      // ops go to the persistent ledger when one is configured (same
      // envelope/RBAC), otherwise to the AGY in-memory ledger.
      const dispatchVpn=async(op,input)=>{
        if(ledger&&(op==='recordTraffic'||op==='getTrafficAccounting'))return ledgerDispatch(op,input??{},who);
        if((ledgerInitError||ledgerPath)&&!ledger&&(op==='recordTraffic'||op==='getTrafficAccounting')
          &&VPN_OPS[op]&&(VPN_OPS[op]!=='admin'||who==='admin'))
          return {http:503,body:{ok:false,error:'LEDGER_UNAVAILABLE',code:'LEDGER_UNAVAILABLE',op,
            contractVersion:contractVersion(),ledger:ledgerInfo(who),retryable:true,
            messageFa:'دفتر حسابداری پایدار در دسترس نیست؛ نمونه ثبت نشد.'}};
        return vpnHost.dispatch(op,input??{},{role:who});
      };
      const contractsSection=async(op,input={})=>{
        const r=await dispatchVpn(op,input);
        return r.http===200&&r.body?.ok!==false?{ok:true,data:r.body.data??null}
          :{ok:false,code:r.body?.code??r.body?.error??'UNAVAILABLE'};
      };
      if(op==='control-contracts'||op==='control-policy-evaluate'){
        if(op==='control-policy-evaluate'){
          const input2={deviceId:input.deviceId,deviceGroupId:input.deviceGroupId,
            service:input.service,domain:input.domain,engine:input.engine};
          const [ev,comp]=await Promise.all([contractsSection('evaluatePolicy',input2),
            contractsSection('compilePolicy',input2)]);
          if(!ev.ok&&!comp.ok)return reply(503,{error:'RUNTIME_UNAVAILABLE',status:'UNAVAILABLE',
            evaluate:ev,compile:comp,planes:contractInt.policyPlanes(null),role:who});
          return reply(200,{ok:true,evaluate:ev.ok?redactSecrets(ev.data):ev,
            compile:comp.ok?redactSecrets(comp.data):comp,
            planes:contractInt.policyPlanes(comp.ok?comp.data:ev.data),role:who});
        }
        const st=await request('status',{}).catch(()=>({ok:false}));
        const [tel,conf,groups]=await Promise.all([
          contractsSection('getRuntimeTelemetry'),contractsSection('getPolicyConflicts'),
          contractsSection('getGroupStatus')]);
        return reply(200,{ok:true,labOnly:true,installable:false,
          telemetry:tel.ok?contractInt.normalizeTelemetry(tel.data)
            :{status:'UNAVAILABLE',provenance:'UNAVAILABLE',code:tel.code,
              dependency:'AGY #153 getRuntimeTelemetry در Bridge ثبت‌شده نیست.'},
          conflicts:conf.ok?contractInt.normalizeConflicts(conf.data)
            :{status:'UNAVAILABLE',code:conf.code,conflicts:[],errors:[]},
          groups:groups.ok?contractInt.normalizeGroups(groups.data)
            :{status:'UNAVAILABLE',code:groups.code,groups:[]},
          family:contractInt.familyHealth(st.ok?st.result:null),
          backup:{encrypted:false,containsSecrets:false,fullRecovery:false,
            noteFa:'پشتیبان رمزنگاری‌شده وجود ندارد؛ فایل JSON بدون راز و فقط تنظیمات است، بازیابی کامل نیست.'},
          role:who});
      }
      if(op==='vpn-dispatch'){
        if(typeof input.op!=='string'||!input.op)return reply(400,{error:'UNKNOWN_OPERATION'});
        if(input.input!==undefined&&(!input.input||typeof input.input!=='object'||Array.isArray(input.input)))return reply(400,{error:'INVALID_REQUEST'});
        if(!dispatchLimiter.tryAcquire(who).allowed)return reply(429,{error:'TOO_MANY_REQUESTS'});
        const r=await dispatchVpn(input.op,input.input??{});
        return reply(r.http,{...r.body,role:who});
      }
      if(op==='vpn-overview'||op==='vpn-profiles'){
        const ov=await vpnHost.overview({role:who});const b=ov.body;
        const tunnels=b.process?.tunnels??[];
        const bridgeRegistered=b.registration?.bridge?.registered===true;
        const traffic={...b.traffic,ledger:ledgerInfo(who),
          provenance:ledger?'LAB':b.traffic.provenance,
          accounting:ledger?{devices:ledger.listDevices(),seq:ledger.seq,degraded:ledger.degraded===true}:null,
          note:ledger?'دفتر حسابداری پایدار است؛ عبور واقعی ترافیک از این داده ثابت نمی‌شود.':b.traffic.note};
        return reply(200,{ok:b.ok,
          // Legacy status semantics kept: OK only with a tunnel process,
          // PARTIAL with bridge-but-no-process, UNAVAILABLE with no bridge.
          status:!bridgeRegistered?'UNAVAILABLE':(tunnels.length?'OK':'PARTIAL'),
          provenance:b.provenance,contractVersion:b.contractVersion,resourceProfile:b.resourceProfile,
          supportedOps:b.supportedOps,registration:b.registration,
          subscriptions:b.config.subscriptions??[],profiles:b.config.profiles??[],groups:b.config.groups??[],
          // Process health (runtime process state) is NOT tunnel health
          // (profile probe/selection); keep them separate and honest.
          processHealth:{tunnels,provenance:b.process.provenance,registered:b.process.registered,
            anyRunning:b.process.anyRunning,tunnelHealthy:null,trafficVerified:false},
          tunnelHealth:{profiles:b.tunnel.health,activeSelection:b.tunnel.activeSelection,
            selectionReason:b.tunnel.selectionReason,trafficVerified:b.tunnel.trafficVerified===true,
            note:b.tunnel.note??'سلامت پروفایل از پروب است؛ عبور واقعی ترافیک تأیید نشده است.'},
          // Four planes, never conflated (process/config/tunnel/traffic).
          planes:{process:b.process,config:b.config,tunnel:b.tunnel,traffic},
          diagnostics:b.diagnostics,ledger:ledgerInfo(who),role:who});
      }
      if(op==='wan'){
        const r=await wanAdapter.getWanStates();
        if(r.ok)return reply(200,{...r,role:who});
        // Fall back to lab guest status, provenance-labelled, never LIVE-real.
        const st=await request('status',{}).catch(()=>({ok:false}));
        const wans=Array.isArray(st.result?.wans)?wanInt.normalizeWanStates(st.result.wans.map(w=>({id:'wan'+w.id,name:'WAN '+w.id,linkUp:w.healthy??null,health:w.healthy==null?'UNKNOWN':w.healthy?'HEALTHY':'DOWN',latencyMs:w.rttMs??null,rxBytes:w.rxBytes??null,txBytes:w.txBytes??null,observedAt:null,provenance:'STALE'}))):null;
        return reply(200,{ok:Boolean(wans),status:wans?wans.provenance:'UNAVAILABLE',provenance:wans?wans.provenance:'UNAVAILABLE',
          environment:'LAB',wans:wans?wans.wans:[],warnings:r.warnings??[],role:who});
      }
      if(op==='multiwan-preview'){
        const st=await wanAdapter.getWanStates();
        const preview=wanInt.previewMultiWan(input.config,st.wans??[]);
        return reply(preview.ok?200:422,{...preview,role:who});
      }
      if(op==='validate-bonding'){
        const v=wanInt.validateBondingConfig(input.config,{kernel:input.kernel});
        return reply(v.ok?200:422,{...v,applied:false,classification:wanInt.classifyBondingMode(input.config?.mode),role:who});
      }
      if(op==='bonding'){
        const ks=await wanAdapter.getKernelSupport();
        return reply(200,{...await bondingNow(),kernel:ks.kernel??null,
          kernelProvenance:ks.provenance??'UNAVAILABLE',
          modes:Object.keys(wanInt.BONDING_MODE_INFO??{}),role:who});
      }
      if(op==='accounting'){
        const r=await dispatchVpn('getTrafficAccounting',{deviceId:query.deviceId??'default'});
        const body={...r.body,ledger:r.body.ledger??ledgerInfo(who),role:who};
        // Optional quota read against the persistent ledger:
        // ?deviceId=&limitBytes=&period=daily|monthly&direction=
        if(ledger&&r.http===200&&query.limitBytes!==undefined){
          const limitBytes=Number(query.limitBytes);
          body.quota=ledger.quotaStatus(query.deviceId??'default',{period:query.period??'monthly',
            direction:query.direction??'combined',limitBytes:Number.isSafeInteger(limitBytes)?limitBytes:null,nowMs:nowMs()});
        }
        return reply(r.http,body);
      }
      if(op==='accounting-record'){
        const r=await dispatchVpn('recordTraffic',{deviceId:input.deviceId,counters:input.counters,
          reboot:input.reboot===true,bootId:input.bootId,sampleId:input.sampleId});
        return reply(r.http,{...r.body,ledger:r.body.ledger??ledgerInfo(who),role:who});
      }
      if(op==='quota-evaluate'){
        const quota=(input.quota&&typeof input.quota==='object'&&!Array.isArray(input.quota))?input.quota:{};
        // Device quota from the persistent ledger when usedBytes is not
        // supplied: unknown device stays UNAVAILABLE, never zero usage.
        if(ledger&&typeof quota.deviceId==='string'&&quota.usedBytes===undefined){
          const qs=ledger.quotaStatus(quota.deviceId,{period:quota.period??'monthly',
            direction:quota.direction??'combined',limitBytes:quota.limitBytes??null,
            warningPercent:quota.warningPercent,nowMs:nowMs()});
          if(!qs.ok)return reply(200,{...wanInt.evaluateQuota({limitBytes:quota.limitBytes,usedBytes:null}),
            applied:false,persistentQuota:qs,ledger:ledgerInfo(who),role:who});
          return reply(200,{...wanInt.evaluateQuota({...quota,usedBytes:qs.usedBytes,
              warningThresholds:quota.warningThresholds??(Number.isFinite(quota.warningPercent)?[quota.warningPercent]:undefined),
              provenance:'STALE'}),
            applied:false,persistentQuota:qs,ledger:ledgerInfo(who),role:who});
        }
        return reply(200,{...wanInt.evaluateQuota(input.quota),applied:false,ledger:ledgerInfo(who),role:who});
      }
      if(op==='events'){
        const page=product.paginate(eventCenter.list({limit:500,severity:query.severity,category:query.category}),query);
        return reply(200,{events:page.items,summary:eventCenter.summary(),
          pagination:{total:page.total,page:page.page,pageSize:page.pageSize,totalPages:page.totalPages},role:who});
      }
      if(op==='health'){
        const st=await request('status',{}).catch(()=>({ok:false}));
        const health=pstate.systemHealth({
          process:{status:'running',provenance:'STALE',environment:'LAB',capability:'PARTIAL',observedAt:new Date().toISOString(),uptimeSec:Math.floor((Date.now()-startedAt)/1000)},
          network:st.ok?{wan:{status:Array.isArray(st.result.wans)&&st.result.wans.some(w=>w.healthy)?'healthy':'unknown',provenance:'STALE',environment:'LAB',observedAt:new Date().toISOString()}}:{},
        });
        return reply(200,{...health,labOnly:true,installable:false,role:who});
      }
      if(op==='modem'){
        return reply(200,{d5h:pstate.d5hHistoricalInfo({model:'D5H-EA62',firmware:'130.4249.401.051',kernel:'4.19.205'}),
          x28:{model:'ZLT X28',provenance:'UNAVAILABLE',isLive:false,capability:'UNVERIFIED',info:null},
          note:'اطلاعات D5H تاریخی است و LIVE نیست؛ به مودم واقعی وصل نیستیم.',role:who});
      }
      if(op==='errors'){const {listErrors}=require('../errors-fa.cjs');return reply(200,{errors:listErrors(),role:who});}
      if(op==='monitoring-events'){const page=product.paginate(events.list({limit:500}),query);return reply(200,{events:page.items,pagination:{total:page.total,page:page.page,pageSize:page.pageSize,totalPages:page.totalPages,hasNext:page.hasNext,hasPrev:page.hasPrev},health:healthSummary({ring:events}),role:who});}
      if(op==='capabilities')return reply(200,{role:who,permissions:rbac.listPermissions(who),hardware:{d5h:'UNKNOWN',x28:'UNKNOWN'},labOnly:true,vpn:vpnHost.registration(),ledger:ledgerInfo(who)});
      if(op==='search'){
        try{const a=await activeConfig();const found=product.searchConfig(a.config,query.q??'');
          if(!found.ok)return reply(400,{error:found.error,role:who});
          const page=product.paginate(found.results,query);
          return reply(200,{query:found.query,results:page.items,total:found.total,truncated:found.truncated,
            secretsExcluded:true,pagination:{page:page.page,pageSize:page.pageSize,totalPages:page.totalPages,hasNext:page.hasNext,hasPrev:page.hasPrev},role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='templates')return reply(200,{...product.listTemplates(query),role:who});
      if(op==='template-preview'){
        if(typeof input.id!=='string')return reply(400,{error:'TEMPLATE_ID_REQUIRED'});
        const prev=product.previewTemplate(input.id);
        return reply(prev.error?404:prev.ok?200:422,{...prev,role:who});
      }
      if(op==='capability-registry')return reply(200,{...product.capabilityRegistry(query),role:who});
      if(op==='wizard')return reply(200,{steps:product.WIZARD_STEPS,applied:false,role:who});
      if(op==='wizard-validate'){
        const v=product.validateWizard(input.answers);
        return reply(v.ok?200:422,{...v,role:who});
      }
      if(op==='help')return reply(200,{...product.helpTopics(query),offline:true,role:who});
      if(op.startsWith('validate-')){
        const cfg=input.config;
        let result;
        if(op==='validate-multiwan')result=validateMultiWanConfig(cfg,input.capabilities);
        else if(op==='validate-devices')result=validateDevicesConfig(cfg);
        else if(op==='validate-qos')result=validateQosConfig(cfg,input.refs);
        else if(op==='validate-quota')result=validateQuotaConfig(cfg,input.refs);
        else if(op==='validate-firewall')result={ok:Array.isArray(input.rules),conflicts:Array.isArray(input.rules)?previewConflicts(input.rules):[],errors:Array.isArray(input.rules)?[]:[{code:'RULES_REQUIRED'}]};
        else if(op==='validate-dns')result={...validateDnsConfig(cfg,input.ctx),leak:leakStatus(cfg)};
        else result=validateWifiConfig(cfg);
        return reply(result.ok===false?422:200,{...result,applied:false,role:who});
      }
      if(op==='apply'||op==='restore'){const r=await request(op,input);if(!r.ok)return reply(409,{error:r.error});return reply(200,r.result?{...r.result,role:who}:r.result);}
      const r=await request(op,input);if(!r.ok)return reply(409,{error:r.error});
      const result=who==='admin'?r.result:redactSecrets(r.result);
      reply(200,result&&op!=='probe'&&op!=='lab-profile'?{...result,role:who}:result);
    }catch(e){reply(e.message==='BODY_LIMIT'?413:e.message==='GUEST_TIMEOUT'||e.message==='SERIAL_CLOSED'?503:400,{error:['GUEST_TIMEOUT','SERIAL_CLOSED','BODY_LIMIT'].includes(e.message)?e.message:'INVALID_REQUEST'});}
    finally{if(lockHeld)mutationBusy=false;}
  });
}
/** One request at a time over the serial line, matched by id. */
function rpc(serial){
  let pending='',seq=0,queue=Promise.resolve(),current=null;serial.setEncoding('utf8');
  serial.on('data',d=>{pending+=d;
    // A guest that never terminates a line must not grow memory without
    // bound or wedge the queue forever.
    if(pending.length>1048576&&!pending.includes('\n')){pending='';current?.fail(Error('GUEST_PROTOCOL_ERROR'));return;}
    let i;while((i=pending.indexOf('\n'))>=0){const line=pending.slice(0,i);pending=pending.slice(i+1);if(line.length>1048576){current?.fail(Error('GUEST_PROTOCOL_ERROR'));continue;}try{const r=JSON.parse(line);if(r.rid===current?.id)current.done(r);}catch{}}});
  serial.on('close',()=>current?.fail(Error('SERIAL_CLOSED')));
  serial.on('error',()=>current?.fail(Error('SERIAL_CLOSED')));
  return (op,fields={},timeout=45000)=>{
    const task=queue.then(()=>new Promise((ok,no)=>{
      if(serial.destroyed)return no(Error('SERIAL_CLOSED'));
      const id=++seq;
      const timer=setTimeout(()=>{if(current?.id===id)current.fail(Error('GUEST_TIMEOUT'));},timeout);
      let settled=false;
      const end=fn=>v=>{if(settled)return;settled=true;clearTimeout(timer);if(current?.id===id)current=null;fn(v);};
      current={id,done:end(ok),fail:end(no)};
      try{serial.write(JSON.stringify({...fields,op,rid:id})+'\n',err=>{if(err&&current?.id===id)current.fail(Error('SERIAL_CLOSED'));});}
      catch{if(current?.id===id)current.fail(Error('SERIAL_CLOSED'));}
    }));queue=task.catch(()=>{});return task;
  };
}
async function start({port=0,options={}}={}){
  // Resolve HOMENET_VPN_RUNTIME first: a bad flag / bad sources config
  // fails fast, before the guest boots, instead of serving a fake state.
  // options.createVpnStack is a test seam; production uses the factory.
  const vpn=resolveVpnRuntimeOptions({env:options.env??process.env,existingOptions:options,createStack:options.createVpnStack});
  const serveOptions={...options,...vpn.options};
  const {boot,delay}=require('../../../lab/gateway-qemu/core/vm.cjs');let ready;const up=new Promise(r=>{ready=r;});
  let vm,request;
  try{
    vm=await boot('serve',{persist:true,onLine:l=>{if(l.includes('HN_CORE_READY'))ready();if(/HN_ERROR|Traceback/.test(l))console.error(l);}});
    request=rpc(vm.serial);
    await Promise.race([up,vm.exit.then(()=>{throw Error('GUEST_EXITED');}),delay(120000).then(()=>{vm.child.kill();throw Error('GUEST_NOT_READY');})]);
  }catch(e){try{await vpn.stop();}catch{}throw e;}
  const tokens={admin:crypto.randomBytes(24).toString('hex'),operator:crypto.randomBytes(24).toString('hex'),viewer:crypto.randomBytes(24).toString('hex')};
  const server=serve(request,tokens,serveOptions);await new Promise(r=>server.listen(port,'127.0.0.1',r));
  const close=async()=>{server.closeAllConnections();server.close();try{await vpn.stop();}catch(e){console.error('VPN shutdown partial failure:',e.code||e.message,JSON.stringify(e.report?.failures??[]));}try{await request('shutdown');}catch{}const t=setTimeout(()=>vm.child.kill(),40000);await vm.exit;clearTimeout(t);};
  return {url:`http://127.0.0.1:${server.address().port}`,tokens,request,close,exit:vm.exit,log:vm.log,vpnRuntime:{mode:vpn.mode,budgetEnforced:vpn.prerequisites?.budgetEnforced??null,schedulerRestored:vpn.schedulerRestored??null}};
}
if(require.main===module)start({port:Number(process.env.HN_PORT??0)}).then(s=>{
  console.log('Panel:',s.url);console.log('VPN runtime:',s.vpnRuntime.mode);if(process.env.HOMENET_LEDGER_PATH)console.log('Persistent ledger:',process.env.HOMENET_LEDGER_PATH);else console.log('Ledger: in-memory (set HOMENET_LEDGER_PATH for persistent accounting)');console.log('Admin session key:',s.tokens.admin);console.log('Operator session key:',s.tokens.operator);console.log('Viewer session key:',s.tokens.viewer);
  let closing=false;const end=()=>{if(!closing){closing=true;s.close().then(()=>process.exit(0));}};process.on('SIGINT',end);process.on('SIGTERM',end);
  if(process.env.HN_STDIN_QUIT){process.stdin.on('data',end);}
  s.exit.then(()=>{if(!closing)process.exit(1);});
}).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={role,serve,rpc,start};
