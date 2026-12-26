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
function serve(request,tokens){
  const failures=[];let mutationBusy=false;const audit=[];const events=createEventRing({capacity:500});const logAudit=(op,who,detail)=>{audit.push({at:new Date().toISOString(),op,role:who,...detail});if(audit.length>200)audit.shift();try{events.push({category:op.startsWith('backup')||op.startsWith('config')?'config':'service',severity:'info',source:'real',message:op,details:{role:who}});}catch{}};
  return http.createServer(async(req,res)=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'"};
    let replied=false,lockHeld=false;
    const reply=(code,value)=>{if(replied||res.writableEnded)return;replied=true;try{res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));}catch{}};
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
      if(op==='bonding')return reply(200,{...validateBondingStatus(null).value,role:who});
      if(op==='vpn-overview')return reply(200,{status:'UNAVAILABLE',reason:'AGY_ADAPTER_NOT_WIRED',profiles:'UNAVAILABLE',health:'UNKNOWN',selection:'UNKNOWN',role:who});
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
