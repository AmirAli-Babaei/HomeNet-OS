'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{Duplex}=require('node:stream'),http=require('node:http');
const {serve,rpc}=require('../core-host.cjs');
const tokens={admin:'a'.repeat(48),viewer:'v'.repeat(48)};
const SAMPLE_UUID='6f9619ff-8b86-4011-b42d-00c04fc964ff';
const SAMPLE_VLESS=`vless://${SAMPLE_UUID}@edge.example.com:443?type=tcp&security=reality&pbk=${'A'.repeat(43)}&sid=ab12&sni=example.com#Tehran%0AEdge`;
const SAMPLE_TROJAN='trojan://super-secret-pass@other.example.com:443#Other';
const SAMPLE_SUB_B64=Buffer.from([SAMPLE_VLESS,SAMPLE_TROJAN,'not-a-valid-line'].join('\n'),'utf8').toString('base64');
const ACTIVE={schema:2,wan:{mode:'failover',weights:[2,1,1],enabled:[true,true,true],order:[1,2,3]},groups:[],devices:[],unknownDevices:'allow',rules:[],vpn:{tunnels:[]},
  firewall:{blocks:[],forwards:[]},dns:{upstreams:['198.18.9.53'],blocked:[],enforce:true},time:{utcOffsetMinutes:210},password:'top-secret',token:'tok-1'};
async function withServer(fn,result={revision:1}){
  const seen=[];const server=serve(async(op,input)=>{seen.push([op,input]);return op==='confirm'?{ok:false,error:'NOTHING_TO_CONFIRM'}:{ok:true,result};},tokens);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,url='http://127.0.0.1:'+port;
  const call=(path,{token,body,rawBody,headers={}}={})=>fetch(url+path,{method:body===undefined&&rawBody===undefined?'GET':'POST',headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json',...headers},body:rawBody!==undefined?rawBody:body===undefined?undefined:JSON.stringify(body)});
  try{await fn(call,seen,port);}finally{server.closeAllConnections();server.close();}
}
function rawHostRequest(port,host){
  return new Promise((ok,no)=>{
    const req=http.request({hostname:'127.0.0.1',port,path:'/api/status',method:'GET',headers:{host,authorization:'Bearer '+tokens.admin}},res=>{let d='';res.on('data',c=>d+=c);res.on('end',()=>ok({status:res.statusCode,body:d}));});
    req.on('error',no);req.end();
  });
}
test('roles: viewer reads, only admin changes',()=>withServer(async(call,seen)=>{
  assert.equal((await call('/api/status')).status,401);
  assert.equal((await call('/api/status',{token:'x'})).status,401);
  assert.equal((await (await call('/api/status',{token:tokens.viewer})).json()).role,'viewer');
  for(const p of ['config','confirm','revert','restore','profile-import','profile-remove','subscription-preview','subscription-import','backup-export','backup-preview','lab-outage','lab-profile'])assert.equal((await call('/api/'+p,{token:tokens.viewer,body:{}})).status,403,p);
  assert.equal(seen.length,1);
  assert.equal((await call('/api/config',{token:tokens.admin,body:{config:{},revision:1}})).status,200);
}));
test('only listed fields reach the guest, and op cannot be overridden',()=>withServer(async(call,seen)=>{
  // A request with any field outside the route's list is refused as a whole and never reaches the guest.
  for(const [p,body,field] of [['config',{config:{a:1},revision:3,op:'shutdown'},'op'],['config',{config:{a:1},revision:3,fault:true},'fault'],
    ['profile-import',{id:2,name:'x',text:'vless://x',dns:['1.1.1.1'],op:'shutdown'},'op'],['profile-remove',{id:2,extra:true},'extra']]){
    const r=await call('/api/'+p,{token:tokens.admin,body});assert.equal(r.status,400,p);assert.deepEqual(await r.json(),{error:'UNEXPECTED_FIELD',field,code:'UNEXPECTED_FIELD',messageFa:'فیلد غیرمنتظره‌ای در درخواست ارسال شده است.',retryable:false});
  }
  assert.equal(seen.length,0);
  await call('/api/config',{token:tokens.admin,body:{config:{a:1},revision:3}});
  await call('/api/profile-import',{token:tokens.admin,body:{id:2,name:'x',text:'vless://x',dns:['1.1.1.1']}});
  await call('/api/profile-remove',{token:tokens.admin,body:{id:2}});
  assert.deepEqual(seen,[
    ['apply',{config:{a:1},revision:3}],
    ['profile-import',{id:2,name:'x',text:'vless://x',dns:['1.1.1.1']}],
    ['profile-remove',{id:2}],
  ]);
}));
test('foreign origin, bad host, unknown routes and guest refusals',()=>withServer(async(call,_seen,port)=>{
  assert.equal((await call('/api/status',{token:tokens.admin,headers:{origin:'http://evil.example'}})).status,403);
  const badHost=await rawHostRequest(port,'evil.example:80');
  assert.equal(badHost.status,403);assert.equal(JSON.parse(badHost.body).error,'ORIGIN');
  assert.equal((await call('/../core-host.cjs',{token:tokens.admin})).status,404);
  const r=await call('/api/confirm',{token:tokens.admin,body:{revision:1}});assert.equal(r.status,409);assert.equal((await r.json()).error,'NOTHING_TO_CONFIRM');
}));
test('request validation: json content-type, malformed json, array body and body limit',()=>withServer(async(call,seen)=>{
  const ct=await call('/api/config',{token:tokens.admin,rawBody:'{}',headers:{'content-type':'text/plain'}});
  assert.equal(ct.status,415);assert.equal((await ct.json()).error,'JSON_REQUIRED');
  const badJson=await call('/api/config',{token:tokens.admin,rawBody:'{bad'});
  assert.equal(badJson.status,400);assert.equal((await badJson.json()).error,'INVALID_REQUEST');
  const arr=await call('/api/config',{token:tokens.admin,rawBody:'[1,2]'});
  assert.equal(arr.status,400);assert.equal((await arr.json()).error,'INVALID_REQUEST');
  const big=await call('/api/config',{token:tokens.admin,rawBody:JSON.stringify({config:'a'.repeat(262144)})});
  assert.equal(big.status,413);assert.equal((await big.json()).error,'BODY_LIMIT');
  assert.equal(seen.length,0);
}));
test('static assets serve with strict security headers',()=>withServer(async(call)=>{
  for(const [p,ct] of [['/','text/html; charset=utf-8'],['/panel.css','text/css; charset=utf-8'],['/panel-i18n.js','text/javascript; charset=utf-8'],['/panel.js','text/javascript; charset=utf-8']]){
    const r=await call(p);assert.equal(r.status,200,p);
    assert.equal(r.headers.get('content-type'),ct);
    assert.equal(r.headers.get('x-content-type-options'),'nosniff');
    assert.match(r.headers.get('content-security-policy')??'',/script-src 'self'/);
    assert.match(r.headers.get('content-security-policy')??'',/connect-src 'self'/);
  }
}));
test('subscription-preview parses offline without leaking raw links or calling guest',()=>withServer(async(call,seen)=>{
  const empty=await call('/api/subscription-preview',{token:tokens.admin,body:{text:'   '}});
  assert.equal(empty.status,400);assert.equal((await empty.json()).error,'EMPTY_SUBSCRIPTION');
  const r=await call('/api/subscription-preview',{token:tokens.admin,body:{text:SAMPLE_SUB_B64}});
  assert.equal(r.status,200);
  const raw=await r.text(),data=JSON.parse(raw);
  assert.equal(seen.length,0);
  assert.equal(data.total,3);
  assert.equal(data.vlessCount,1);
  assert.equal(data.skippedNonVless,1);
  assert.equal(data.invalidCount,1);
  assert.equal(data.role,'admin');
  assert.deepEqual(data.nodes,[{index:0,name:'Tehran Edge',host:'edge.example.com',port:443}]);
  assert.ok(!raw.includes(SAMPLE_UUID));
  assert.ok(!raw.includes('vless://'));
  assert.ok(!raw.includes('trojan://'));
  assert.ok(!raw.includes('super-secret-pass'));
}));
test('subscription-import validates input and forwards sanitized profile-import payload',()=>withServer(async(call,seen)=>{
  const empty=await call('/api/subscription-import',{token:tokens.admin,body:{text:'',index:0,id:1,dns:['1.1.1.1']}});
  assert.equal(empty.status,400);assert.equal((await empty.json()).error,'EMPTY_SUBSCRIPTION');
  const noVless=await call('/api/subscription-import',{token:tokens.admin,body:{text:SAMPLE_TROJAN,index:0,id:1,dns:['1.1.1.1']}});
  assert.equal(noVless.status,400);assert.equal((await noVless.json()).error,'NO_VLESS_NODE');
  const badIdx=await call('/api/subscription-import',{token:tokens.admin,body:{text:SAMPLE_SUB_B64,index:5,id:1,dns:['1.1.1.1']}});
  assert.equal(badIdx.status,400);assert.equal((await badIdx.json()).error,'INVALID_SUBSCRIPTION_INDEX');
  const floatIdx=await call('/api/subscription-import',{token:tokens.admin,body:{text:SAMPLE_SUB_B64,index:0.5,id:1,dns:['1.1.1.1']}});
  assert.equal(floatIdx.status,400);assert.equal((await floatIdx.json()).error,'INVALID_SUBSCRIPTION_INDEX');
  const badId=await call('/api/subscription-import',{token:tokens.admin,body:{text:SAMPLE_SUB_B64,index:0,id:9,dns:['1.1.1.1']}});
  assert.equal(badId.status,400);assert.equal((await badId.json()).error,'INVALID_TUNNEL_ID');
  const badDns=await call('/api/subscription-import',{token:tokens.admin,body:{text:SAMPLE_SUB_B64,index:0,id:1,dns:['not-an-ip']}});
  assert.equal(badDns.status,400);assert.equal((await badDns.json()).error,'INVALID_DNS');
  const extra=await call('/api/subscription-import',{token:tokens.admin,body:{text:SAMPLE_SUB_B64,index:0,id:3,dns:['1.1.1.1'],op:'shutdown'}});
  assert.equal(extra.status,400);assert.equal((await extra.json()).error,'UNEXPECTED_FIELD');
  assert.equal(seen.length,0);
  const ok=await call('/api/subscription-import',{token:tokens.admin,body:{text:SAMPLE_SUB_B64,index:0,id:3,dns:['1.1.1.1','9.9.9.9']}});
  assert.equal(ok.status,200);
  const body=await ok.json();assert.equal(body.role,'admin');assert.equal(body.revision,1);
  assert.deepEqual(seen,[['profile-import',{id:3,name:'Tehran Edge',text:SAMPLE_VLESS,dns:['1.1.1.1','9.9.9.9']}]]);
}));
test('backup-export reads the active configuration, strips secrets, and backup-preview validates integrity',()=>withServer(async(call,seen)=>{
  for(const [p,body] of [['backup-export',{target:'d5h-ea62',entries:{'config.json':{schema:2,mode:'failover'}}}],['backup-export',{entries:{'../etc/passwd':{}}}],['backup-preview',{bundle:{},currentEntries:{}}]]){
    const r=await call('/api/'+p,{token:tokens.admin,body});assert.equal(r.status,400,p);assert.equal((await r.json()).error,'CLIENT_ENTRIES_NOT_ACCEPTED');
  }
  assert.equal(seen.length,0);
  const exp=await call('/api/backup-export',{token:tokens.admin,body:{target:'d5h-ea62'}});
  assert.equal(exp.status,200);
  const expRaw=await exp.text(),expData=JSON.parse(expRaw);
  assert.deepEqual(seen.map(([op])=>op),['status']);
  assert.ok(!expRaw.includes('top-secret'));
  assert.ok(!expRaw.includes('tok-1'));
  assert.ok(expRaw.includes('198.18.9.53'),'control: the configuration itself is in the bundle');

  const ok=await call('/api/backup-preview',{token:tokens.admin,body:{bundle:expData.bundle}});
  assert.equal(ok.status,200);
  const broken=structuredClone(expData.bundle);broken.files[Object.keys(broken.files)[0]].tampered=true;
  const tampered=await call('/api/backup-preview',{token:tokens.admin,body:{bundle:broken}});
  assert.equal(tampered.status,422);
  assert.ok(JSON.stringify(await tampered.json()).includes('SHA256_MISMATCH'));
},{revision:1,config:ACTIVE}));
test('guessing is throttled',()=>withServer(async(call)=>{
  for(let i=0;i<20;i++)assert.equal((await call('/api/status',{token:'bad'})).status,401);
  assert.equal((await call('/api/status',{token:'bad'})).status,429);
}));
test('serial rpc matches ids and survives a timeout',async()=>{
  const line=new Duplex({read(){},write(c,_,cb){const r=JSON.parse(c);if(r.op!=='slow')line.push(JSON.stringify({rid:r.rid,ok:true,result:r.op,sent:r})+'\n');else setTimeout(()=>line.push(JSON.stringify({rid:r.rid,ok:true,result:'late'})+'\n'),30);cb();}});
  const call=rpc(line);const slow=call('slow',{},10),fast=call('fast');
  await assert.rejects(slow,/GUEST_TIMEOUT/);assert.equal((await fast).result,'fast');
  await new Promise(r=>setTimeout(r,40));const again=await call('again',{id:7});assert.equal(again.result,'again');assert.equal(again.sent.id,7,'a field named id must survive');
});
