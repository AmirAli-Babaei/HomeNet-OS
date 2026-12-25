'use strict';
// Local management API for the core lab guest: node product/gateway/core/core-host.cjs
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSubscription}=require('../../subscription/parse.cjs');
const {filterVlessNodes,sanitizeProfileName,buildProfileImportPayload}=require('../../subscription/core-bridge.cjs');
const {stripSecrets}=require('../backup.cjs');
const {configDigest,createAuthoritativeBackup,previewAuthoritativeBackup,extractBackupConfig,mergePreservedSecrets,validateGatewayConfig,redactSecrets,checkBackupCompatibility,summarizeConfigHistory,devicePolicySummary}=require('../config-backup.cjs');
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
};
const same=(a,b)=>{const h=x=>crypto.createHash('sha256').update(x).digest();return crypto.timingSafeEqual(h(a),h(b));};
function role(header,tokens){
  const value=/^Bearer (\S+)$/.exec(header??'')?.[1]??'';let found=null;
  for(const [name,token] of Object.entries(tokens))if(same(value,token))found=name;
  return found;
}
async function body(req){let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>262144)throw Error('BODY_LIMIT');chunks.push(c);}const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('INVALID_REQUEST');return v;}
function serve(request,tokens){
  const failures=[];let mutationBusy=false;const audit=[];const logAudit=(op,who,detail)=>{audit.push({at:new Date().toISOString(),op,role:who,...detail});if(audit.length>200)audit.shift();};
  return http.createServer(async(req,res)=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'"};
    const reply=(code,value)=>res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));
    try{
      // Host and Origin checks stop DNS rebinding and other local pages.
      const host=req.headers.host??'';if(!/^127\.0\.0\.1:\d+$/.test(host)||(req.headers.origin&&req.headers.origin!==`http://${host}`))return reply(403,{error:'ORIGIN'});
      if(req.method==='GET'&&Object.hasOwn(assets,req.url)){const [file,type]=assets[req.url];return res.writeHead(200,{...headers,'Content-Type':type}).end(fs.readFileSync(path.join(__dirname,file)));}
      const key=`${req.method} ${req.url}`;if(!Object.hasOwn(routes,key))return reply(404,{error:'UNKNOWN_OPERATION'});
      const now=Date.now();while(failures.length&&failures[0]<now-60000)failures.shift();
      if(failures.length>=20)return reply(429,{error:'TOO_MANY_ATTEMPTS'});
      const who=role(req.headers.authorization,tokens);if(!who){failures.push(now);return reply(401,{error:'AUTH_REQUIRED'});}
      const [op,needed,fields]=routes[key];if(needed==='admin'&&who!=='admin')return reply(403,{error:'ADMIN_REQUIRED'});
      const input={};
      if(req.method==='POST'){if(!/^application\/json\b/.test(req.headers['content-type']??''))return reply(415,{error:'JSON_REQUIRED'});const b=await body(req);for(const k of Object.keys(b))if(!fields.includes(k))return reply(400,{error:'UNEXPECTED_FIELD',field:k});for(const f of fields)if(Object.hasOwn(b,f))input[f]=b[f];}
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
      const activeConfig=async()=>{const r=await request('status',{});if(!r.ok||!r.result||typeof r.result.config!=='object'||!Number.isInteger(r.result.revision))throw Error('ACTIVE_CONFIG_UNAVAILABLE');return r.result;};
      if(op==='audit')return reply(200,{events:[...audit].reverse(),role:who});
      if(op==='config-active'){
        try{const a=await activeConfig();return reply(200,{schemaVersion:a.config.schema??null,revision:a.revision,config:who==='admin'?a.config:stripSecrets(a.config),digest:configDigest(a.config),validation:validateGatewayConfig(a.config),applyStatus:a.pending?'pending':'applied',role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }

      if(op==='config-history'){
        try{const a=await activeConfig();return reply(200,{...summarizeConfigHistory(a),role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='devices'){
        try{const a=await activeConfig();return reply(200,{revision:a.revision,...devicePolicySummary(a.config),role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='backup-compatibility'){
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        try{const a=await activeConfig();const report=checkBackupCompatibility(input.bundle,{config:a.config,revision:a.revision});logAudit('backup-compatibility',who,{revision:a.revision,compatible:report.compatible});return reply(200,{...report,role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='diagnostics-export'){
        try{const a=await activeConfig();logAudit('diagnostics-export',who,{revision:a.revision});
          return reply(200,{generatedAt:new Date().toISOString(),containsSecrets:false,revision:a.revision,schemaVersion:a.config.schema??null,digest:configDigest(a.config),validation:validateGatewayConfig(a.config),applyStatus:a.pending?'pending':'applied',history:summarizeConfigHistory(a),devices:devicePolicySummary(a.config),wans:Array.isArray(a.wans)?redactSecrets(a.wans):'UNAVAILABLE',tunnels:Array.isArray(a.tunnels)?a.tunnels.map(t=>({id:t.id??null,name:t.name??null,type:t.type??null,healthy:t.healthy??null})):'UNAVAILABLE',config:redactSecrets(a.config),audit:[...audit].reverse(),role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='backup-export'){
        if(Object.hasOwn(input,'entries'))return reply(400,{error:'CLIENT_ENTRIES_NOT_ACCEPTED'});
        try{const a=await activeConfig();const bundle=createAuthoritativeBackup({config:a.config,revision:a.revision,createdAt:new Date().toISOString(),target:typeof input.target==='string'&&input.target.trim()?input.target.trim().slice(0,32):'lab'});logAudit('backup-export',who,{revision:a.revision});return reply(200,{bundle,revision:a.revision,role:who});}
        catch(e){return reply(e.message==='ACTIVE_CONFIG_UNAVAILABLE'?503:400,{error:e.message});}
      }
      if(op==='backup-preview'){
        if(Object.hasOwn(input,'currentEntries'))return reply(400,{error:'CLIENT_ENTRIES_NOT_ACCEPTED'});
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        try{const a=await activeConfig();const prev=previewAuthoritativeBackup(input.bundle,{config:a.config,revision:a.revision});logAudit('backup-preview',who,{revision:a.revision,backupRevision:prev.backupRevision,ok:prev.ok});if(!prev.ok)return reply(422,{...prev,role:who});return reply(200,{...prev,role:who});}
        catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
      }
      if(op==='backup-restore'){
        if(input.confirm!==true)return reply(400,{error:'CONFIRM_REQUIRED'});
        if(!input.bundle||typeof input.bundle!=='object'||Array.isArray(input.bundle))return reply(400,{error:'INVALID_BUNDLE'});
        if(!Number.isInteger(input.expectedRevision))return reply(400,{error:'EXPECTED_REVISION_REQUIRED'});
        if(mutationBusy)return reply(409,{error:'OPERATION_IN_PROGRESS'});
        mutationBusy=true;
        try{
          const a=await activeConfig();
          if(a.revision!==input.expectedRevision)return reply(409,{error:'REVISION_CONFLICT',currentRevision:a.revision});
          const prev=previewAuthoritativeBackup(input.bundle,{config:a.config,revision:a.revision});
          if(!prev.ok)return reply(422,{error:'VALIDATION_FAILED',errors:prev.errors,currentRevision:a.revision});
          const restored=mergePreservedSecrets(a.config,extractBackupConfig(input.bundle));
          const r=await request('apply',{config:restored,revision:a.revision,confirmSeconds:Number.isInteger(input.confirmSeconds)?input.confirmSeconds:60});
          if(!r.ok)return reply(409,{error:r.error,currentRevision:a.revision,rolledBack:true});
          logAudit('backup-restore',who,{revision:r.result?.revision,restoredFromRevision:prev.backupRevision});return reply(200,{...(r.result??{}),restoredFromRevision:prev.backupRevision,role:who});
        }catch(e){return reply(503,{error:'ACTIVE_CONFIG_UNAVAILABLE'});}
        finally{mutationBusy=false;}
      }
      if(op==='apply'||op==='restore'){if(mutationBusy)return reply(409,{error:'OPERATION_IN_PROGRESS'});mutationBusy=true;try{const r=await request(op,input);if(!r.ok)return reply(409,{error:r.error});return reply(200,r.result?{...r.result,role:who}:r.result);}finally{mutationBusy=false;}}
      const r=await request(op,input);if(!r.ok)return reply(409,{error:r.error});
      reply(200,r.result&&op!=='probe'&&op!=='lab-profile'?{...r.result,role:who}:r.result);
    }catch(e){reply(e.message==='BODY_LIMIT'?413:e.message==='GUEST_TIMEOUT'||e.message==='SERIAL_CLOSED'?503:400,{error:['GUEST_TIMEOUT','SERIAL_CLOSED','BODY_LIMIT'].includes(e.message)?e.message:'INVALID_REQUEST'});}
  });
}
/** One request at a time over the serial line, matched by id. */
function rpc(serial){
  let pending='',seq=0,queue=Promise.resolve(),current=null;serial.setEncoding('utf8');
  serial.on('data',d=>{pending+=d;let i;while((i=pending.indexOf('\n'))>=0){const line=pending.slice(0,i);pending=pending.slice(i+1);try{const r=JSON.parse(line);if(r.rid===current?.id)current.done(r);}catch{}}});
  serial.on('close',()=>current?.fail(Error('SERIAL_CLOSED')));
  return (op,fields={},timeout=45000)=>{
    const task=queue.then(()=>new Promise((ok,no)=>{
      if(serial.destroyed)return no(Error('SERIAL_CLOSED'));
      const id=++seq,timer=setTimeout(()=>{if(current?.id===id)current.fail(Error('GUEST_TIMEOUT'));},timeout),end=fn=>v=>{clearTimeout(timer);current=null;fn(v);};
      current={id,done:end(ok),fail:end(no)};serial.write(JSON.stringify({...fields,op,rid:id})+'\n');
    }));queue=task.catch(()=>{});return task;
  };
}
async function start({port=0}={}){
  const {boot,delay}=require('../../../lab/gateway-qemu/core/vm.cjs');let ready;const up=new Promise(r=>{ready=r;});
  const vm=await boot('serve',{persist:true,onLine:l=>{if(l.includes('HN_CORE_READY'))ready();if(/HN_ERROR|Traceback/.test(l))console.error(l);}});
  const request=rpc(vm.serial);
  await Promise.race([up,vm.exit.then(()=>{throw Error('GUEST_EXITED');}),delay(120000).then(()=>{vm.child.kill();throw Error('GUEST_NOT_READY');})]);
  const tokens={admin:crypto.randomBytes(24).toString('hex'),viewer:crypto.randomBytes(24).toString('hex')};
  const server=serve(request,tokens);await new Promise(r=>server.listen(port,'127.0.0.1',r));
  const close=async()=>{server.closeAllConnections();server.close();try{await request('shutdown');}catch{}const t=setTimeout(()=>vm.child.kill(),40000);await vm.exit;clearTimeout(t);};
  return {url:`http://127.0.0.1:${server.address().port}`,tokens,request,close,exit:vm.exit,log:vm.log};
}
if(require.main===module)start({port:Number(process.env.HN_PORT??0)}).then(s=>{
  console.log('Panel:',s.url);console.log('Admin session key:',s.tokens.admin);console.log('Viewer session key:',s.tokens.viewer);
  let closing=false;const end=()=>{if(!closing){closing=true;s.close().then(()=>process.exit(0));}};process.on('SIGINT',end);process.on('SIGTERM',end);
  if(process.env.HN_STDIN_QUIT){process.stdin.on('data',end);}
  s.exit.then(()=>{if(!closing)process.exit(1);});
}).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={role,serve,rpc,start};
