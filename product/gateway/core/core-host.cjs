'use strict';
// Local management API for the core lab guest: node product/gateway/core/core-host.cjs
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSubscription}=require('../../subscription/parse.cjs');
const {filterVlessNodes,sanitizeProfileName,buildProfileImportPayload}=require('../../subscription/core-bridge.cjs');
const {stripSecrets,containsSecretMaterial}=require('../backup.cjs');
const {configDigest,createAuthoritativeBackup,previewAuthoritativeBackup,extractBackupConfig,mergePreservedSecrets,validateGatewayConfig,redactSecrets,checkBackupCompatibility,summarizeConfigHistory,devicePolicySummary,SCOPE_FIELDS}=require('../config-backup.cjs');
const {buildOverview}=require('../overview.cjs');
const {validateMultiWanConfig}=require('../multiwan.cjs');
const {validateBondingStatus,createUnknownBondingStatus}=require('../bonding-contract.cjs');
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
const {createRateLimiter,withTimeout}=require('../reliability.cjs');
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
const BRIDGE_RBAC={startTunnel:'admin',stopTunnel:'admin',restartTunnel:'admin',safeConfigUpdate:'admin',rollbackTunnel:'admin',recordTraffic:'admin',getTrafficAccounting:'viewer',evaluatePolicy:'viewer'};
const VPN_OPS={...OPERATION_RBAC,...BRIDGE_RBAC};
// Real AGY managers, in-memory only: no tunnel process is registered or
// spawned by default, so runtime ops honestly return UNKNOWN_TUNNEL and
// the ledger resets on restart (never presented as persistent).
function defaultVpnGateway(){return createUnifiedVpnGateway({manager:new VpnSubscriptionManager({selectionPolicy:{minDwellMs:0,cooldownMs:0}}),groupManager:new VpnGroupManager(),runtimeManager:new MultiTunnelManager(),geoRouter:new IranGeoRouter()});}
const assets={'/':['panel.html','text/html; charset=utf-8'],'/panel.css':['panel.css','text/css; charset=utf-8'],'/panel-i18n.js':['panel-i18n.js','text/javascript; charset=utf-8'],'/panel.js':['panel.js','text/javascript; charset=utf-8']};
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
  'POST /api/backup-preview':['backup-preview','admin',['bundle','currentEntries']],
  'POST /api/backup-restore':['backup-restore','admin',['bundle','expectedRevision','confirm','confirmSeconds']],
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
  'POST /api/accounting/record':['accounting-record','admin',['deviceId','counters','reboot']],
  'POST /api/quota/evaluate':['quota-evaluate','operator',['quota']],
  'GET /api/events':['events','viewer',[]],
  'GET /api/health':['health','viewer',[]],
  'GET /api/modem':['modem','viewer',[]],
  'GET /api/errors':['errors','viewer',[]],
};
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
  const vpnGateway=options.vpnGateway??defaultVpnGateway();
  const vpnAdapter=createVpnIntegration({runtime:options.vpnRuntime??null});
  const wanAdapter=wanInt.createWanIntegration({adapter:options.wanAdapter??null});
  const eventCenter=pstate.createEventCenter({capacity:500});
  const dispatchLimiter=createRateLimiter({capacity:60,refillPerSecond:10});
  const startedAt=Date.now();
  const pushEvent=(category,severity,message)=>{try{eventCenter.push({category,severity,source:'core-host',message,at:new Date().toISOString()});}catch{}};const logAudit=(op,who,detail)=>{audit.push({at:new Date().toISOString(),op,role:who,...detail});if(audit.length>200)audit.shift();try{events.push({category:op.startsWith('backup')||op.startsWith('config')?'config':'service',severity:'info',source:'real',message:op,details:{role:who}});}catch{}};
  return http.createServer(async(req,res)=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'"};
    let replied=false,lockHeld=false;
    const reply=(code,value)=>{if(replied||res.writableEnded)return;replied=true;
      // Every error carries the Persian registry message; unknown codes
      // keep their code (panel has its own FA map) but never leak details.
      if(value&&typeof value==='object'&&typeof value.error==='string'&&code>=400){const f=formatError(value.error);value={...value,code:value.code??value.error,messageFa:isKnownError(value.error)?f.messageFa:(value.messageFa??null),retryable:f.retryable};}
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
          logAudit('backup-export',who,{revision:a.revision,recoveryScope:bundle.recoveryScope});
          // Shareable, configuration-only: NOT a full recovery.
          return reply(200,{bundle,revision:a.revision,...SCOPE_FIELDS,warnings:['SECRETS_NOT_INCLUDED'],role:who});}
        catch(e){
          if(e.message==='ACTIVE_CONFIG_UNAVAILABLE')return reply(503,{error:e.message});
          if(e.message.startsWith('INVALID_ACTIVE_CONFIG:'))return reply(409,{error:'INVALID_ACTIVE_CONFIG',errors:e.message.slice('INVALID_ACTIVE_CONFIG:'.length).split(',')});
          return reply(400,{error:/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:'INVALID_REQUEST'});
        }
      }
      if(op==='backup-preview'){
        if(Object.hasOwn(input,'currentEntries'))return reply(400,{error:'CLIENT_ENTRIES_NOT_ACCEPTED'});
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        try{const a=await activeConfig();const prev=previewAuthoritativeBackup(input.bundle,{config:a.config,revision:a.revision});if(isPending(a)&&Array.isArray(prev.warnings))prev.warnings.push('CONFIRM_PENDING_ACTIVE');logAudit('backup-preview',who,{revision:a.revision,backupRevision:prev.backupRevision,ok:prev.ok,recoveryScope:prev.recoveryScope});if(!prev.ok)return reply(422,{...prev,role:who});return reply(200,{...prev,role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='backup-restore'){
        if(input.confirm!==true)return reply(400,{error:'CONFIRM_REQUIRED'});
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        if(!Number.isInteger(input.expectedRevision)||input.expectedRevision<0)return reply(400,{error:'EXPECTED_REVISION_REQUIRED'});
        if(Object.hasOwn(input,'confirmSeconds')&&(!Number.isInteger(input.confirmSeconds)||input.confirmSeconds<0||input.confirmSeconds>3600))return reply(400,{error:'INVALID_CONFIRM_SECONDS'});
        const confirmSeconds=Number.isInteger(input.confirmSeconds)?input.confirmSeconds:60;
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
          return reply(409,{error:r.error,currentRevision:verified?.revision??a.revision,rolledBack,stateUnknown:!verified,...SCOPE_FIELDS});
        }
        // Verify the transaction landed: revision moved and the active
        // (possibly pending-confirmation) config matches what we sent.
        let after=null;
        try{after=await activeConfig();}catch{}
        const restoredDigest=configDigest(restored);
        const verified=Boolean(after&&configDigest(after.config)===restoredDigest&&(after.revision!==a.revision||restoredDigest===beforeDigest));
        if(!verified){
          logAudit('backup-restore-unverified',who,{revision:after?.revision??null});
          return reply(409,{error:'RESTORE_UNVERIFIED',applied:true,rolledBack:false,stateUnknown:!after,currentRevision:after?.revision??null,restoredFromRevision:prev.backupRevision,...SCOPE_FIELDS});
        }
        logAudit('backup-restore',who,{revision:after.revision,restoredFromRevision:prev.backupRevision,recoveryScope:prev.recoveryScope,secretsPreservedFromActive});
        return reply(200,{...(r.result??{}),revision:after.revision,restoredFromRevision:prev.backupRevision,secretsPreservedFromActive,confirmationRequired:confirmSeconds>0,confirmSeconds,...SCOPE_FIELDS,role:who});
      }

      if(op==='overview'){
        const a=await request('status',{}).catch(()=>({ok:false}));
        const st=a.ok?a.result:null;
        const ov=await buildOverview({
          system:st?{revision:st.revision,pending:Boolean(st.pending),uptimeSec:st.uptimeSec??'UNKNOWN',cpuPct:st.cpuPct??'UNKNOWN',ramPct:st.ramPct??'UNKNOWN',storagePct:st.storagePct??'UNKNOWN'}:null,
          multiwan:Array.isArray(st?.wans)?redactSecrets(st.wans):null,
          bonding:createUnknownBondingStatus(),
          devices:st?.config?devicePolicySummary(st.config):null,
          vpn:Array.isArray(st?.tunnels)?st.tunnels.map(t=>({id:t.id??null,name:t.name??null,type:t.type??null,healthy:t.healthy??null})) :null,
          cellular:defaultCellularStatus(),
        });
        return reply(200,{...ov,role:who});
      }

      // --- HN-N3 VPN integration: real AGY bridge, contract unchanged ---
      // Role coordination: AGY contract knows viewer/admin only. Our
      // operator maps to viewer for read ops and is denied write ops here
      // (ADMIN_REQUIRED) before dispatch, so AGY never sees an unknown role.
      const dispatchVpn=async(op,input)=>{
        const needed=VPN_OPS[op];
        if(!needed)return{http:404,body:{ok:false,error:'UNKNOWN_OPERATION',code:'UNKNOWN_OPERATION',op}};
        if(needed==='admin'&&who!=='admin')return{http:403,body:{ok:false,error:'ADMIN_REQUIRED',code:'ADMIN_REQUIRED',op,contractVersion:vpnGateway.contractVersion}};
        if(op==='refreshSubscription')return{http:501,body:{ok:false,error:'FETCHER_REQUIRED',code:'FETCHER_REQUIRED',op,contractVersion:vpnGateway.contractVersion,messageFa:'به‌روزرسانی خودکار از سرور انجام نمی‌شود؛ متن اشتراک را دستی وارد کنید.'}};
        const clean={...(input??{})};delete clean.fetchFn;delete clean.headers;
        let r;
        try{r=await withTimeout(vpnGateway.dispatch(op,clean,{role:who==='admin'?'admin':'viewer',nowMs:Date.now()}),options.vpnTimeoutMs??10000);}
        catch(e){const code=e.code==='OPERATION_TIMEOUT'?'OPERATION_TIMEOUT':'RUNTIME_UNAVAILABLE';pushEvent('vpn','error',op+':'+code);return{http:503,body:{ok:false,error:code,code,op,contractVersion:vpnGateway.contractVersion}};}
        // Envelope normalisation only (bridge 1.1.0 ops omit op/version);
        // AGY payload/code/data are passed through untouched, secrets redacted.
        const body={contractVersion:vpnGateway.contractVersion,op,...r};
        if(body.data!==undefined)body.data=redactSecrets(body.data);
        if(!body.ok)pushEvent('vpn','warning',op+':'+(body.code??'FAILED'));
        const http=body.ok?200:body.code==='ADMIN_REQUIRED'?403:body.code==='UNKNOWN_TUNNEL'||body.code==='UNKNOWN_SOURCE'?404:409;
        return{http,body};
      };
      if(op==='vpn-dispatch'){
        if(typeof input.op!=='string'||!input.op)return reply(400,{error:'UNKNOWN_OPERATION'});
        if(input.input!==undefined&&(!input.input||typeof input.input!=='object'||Array.isArray(input.input)))return reply(400,{error:'INVALID_REQUEST'});
        if(!dispatchLimiter.tryAcquire(who).allowed)return reply(429,{error:'TOO_MANY_REQUESTS'});
        const r=await dispatchVpn(input.op,input.input??{});
        return reply(r.http,{...r.body,role:who});
      }
      if(op==='vpn-overview'||op==='vpn-profiles'){
        const [subs,profiles,groups,health,selection,reason,runtime,diag]=await Promise.all(
          ['listSubscriptions','listProfiles','listVpnGroups','getProfileHealth','getActiveSelection','getSelectionReason','getRuntimeStatus','getDiagnostics']
          .map(o=>dispatchVpn(o,{}).then(r=>r.body)));
        const tunnels=Array.isArray(runtime.data)?runtime.data:[];
        return reply(200,{ok:true,status:tunnels.length?'OK':'PARTIAL',contractVersion:vpnGateway.contractVersion,resourceProfile:vpnGateway.resourceProfile,
          supportedOps:Object.entries(VPN_OPS).map(([name,role])=>({op:name,role,supported:name!=='refreshSubscription'})),
          subscriptions:subs.data??[],profiles:profiles.data??[],groups:groups.data??[],
          // Process health (runtime process state) is NOT tunnel health
          // (profile probe/selection); keep them separate and honest.
          processHealth:{tunnels:tunnels.map(t=>({id:t.id,engine:t.engine,state:t.state,pid:t.pid??null,lastError:t.lastError??null})),
            provenance:tunnels.length?'LAB':'UNAVAILABLE'},
          tunnelHealth:{profiles:health.data??null,activeSelection:selection.data??null,selectionReason:reason.data??null,
            trafficVerified:false,note:'سلامت پروفایل از پروب است؛ عبور واقعی ترافیک تأیید نشده است.'},
          diagnostics:diag.data??null,
          ledger:{persistence:'in-memory',note:'دفتر حسابداری فقط در حافظه است و با ری‌استارت پاک می‌شود.'},
          role:who});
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
        return reply(200,{...validateBondingStatus(null).value,kernel:ks.kernel??null,
          kernelProvenance:ks.provenance??'UNAVAILABLE',
          modes:Object.keys(wanInt.BONDING_MODE_INFO??{}),role:who});
      }
      if(op==='accounting'){
        const r=await dispatchVpn('getTrafficAccounting',{deviceId:query.deviceId??'default'});
        return reply(r.http,{...r.body,ledger:{persistence:'in-memory',resetsOnRestart:true},role:who});
      }
      if(op==='accounting-record'){
        const r=await dispatchVpn('recordTraffic',{deviceId:input.deviceId,counters:input.counters,reboot:input.reboot===true});
        return reply(r.http,{...r.body,ledger:{persistence:'in-memory',resetsOnRestart:true},role:who});
      }
      if(op==='quota-evaluate')return reply(200,{...wanInt.evaluateQuota(input.quota),applied:false,role:who});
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
      if(op==='capabilities')return reply(200,{role:who,permissions:rbac.listPermissions(who),hardware:{d5h:'UNKNOWN',x28:'UNKNOWN'},labOnly:true});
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
async function start({port=0}={}){
  const {boot,delay}=require('../../../lab/gateway-qemu/core/vm.cjs');let ready;const up=new Promise(r=>{ready=r;});
  const vm=await boot('serve',{persist:true,onLine:l=>{if(l.includes('HN_CORE_READY'))ready();if(/HN_ERROR|Traceback/.test(l))console.error(l);}});
  const request=rpc(vm.serial);
  await Promise.race([up,vm.exit.then(()=>{throw Error('GUEST_EXITED');}),delay(120000).then(()=>{vm.child.kill();throw Error('GUEST_NOT_READY');})]);
  const tokens={admin:crypto.randomBytes(24).toString('hex'),operator:crypto.randomBytes(24).toString('hex'),viewer:crypto.randomBytes(24).toString('hex')};
  const server=serve(request,tokens);await new Promise(r=>server.listen(port,'127.0.0.1',r));
  const close=async()=>{server.closeAllConnections();server.close();try{await request('shutdown');}catch{}const t=setTimeout(()=>vm.child.kill(),40000);await vm.exit;clearTimeout(t);};
  return {url:`http://127.0.0.1:${server.address().port}`,tokens,request,close,exit:vm.exit,log:vm.log};
}
if(require.main===module)start({port:Number(process.env.HN_PORT??0)}).then(s=>{
  console.log('Panel:',s.url);console.log('Admin session key:',s.tokens.admin);console.log('Operator session key:',s.tokens.operator);console.log('Viewer session key:',s.tokens.viewer);
  let closing=false;const end=()=>{if(!closing){closing=true;s.close().then(()=>process.exit(0));}};process.on('SIGINT',end);process.on('SIGTERM',end);
  if(process.env.HN_STDIN_QUIT){process.stdin.on('data',end);}
  s.exit.then(()=>{if(!closing)process.exit(1);});
}).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={role,serve,rpc,start};
