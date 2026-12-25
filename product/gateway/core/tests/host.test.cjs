'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{Duplex}=require('node:stream');
const {serve,rpc}=require('../core-host.cjs');
const tokens={admin:'a'.repeat(48),viewer:'v'.repeat(48)};
async function withServer(fn){
  const seen=[];const server=serve(async(op,input)=>{seen.push([op,input]);return op==='confirm'?{ok:false,error:'NOTHING_TO_CONFIRM'}:{ok:true,result:{revision:1}};},tokens);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
  const call=(path,{token,body,headers={}}={})=>fetch(url+path,{method:body===undefined?'GET':'POST',headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
  try{await fn(call,seen);}finally{server.closeAllConnections();server.close();}
}
test('roles: viewer reads, only admin changes',()=>withServer(async(call,seen)=>{
  assert.equal((await call('/api/status')).status,401);
  assert.equal((await call('/api/status',{token:'x'})).status,401);
  assert.equal((await (await call('/api/status',{token:tokens.viewer})).json()).role,'viewer');
  for(const p of ['config','confirm','revert','restore','profile-import','profile-remove','lab-outage','lab-profile'])assert.equal((await call('/api/'+p,{token:tokens.viewer,body:{}})).status,403,p);
  assert.equal(seen.length,1);
  assert.equal((await call('/api/config',{token:tokens.admin,body:{config:{},revision:1}})).status,200);
}));
test('only listed fields reach the guest, and op cannot be overridden',()=>withServer(async(call,seen)=>{
  await call('/api/config',{token:tokens.admin,body:{config:{a:1},revision:3,op:'shutdown',id:9,fault:true}});
  assert.deepEqual(seen,[['apply',{config:{a:1},revision:3}]]);
}));
test('foreign origin, unknown routes and guest refusals',()=>withServer(async(call)=>{
  assert.equal((await call('/api/status',{token:tokens.admin,headers:{origin:'http://evil.example'}})).status,403);
  assert.equal((await call('/../core-host.cjs',{token:tokens.admin})).status,404);
  const r=await call('/api/confirm',{token:tokens.admin,body:{revision:1}});assert.equal(r.status,409);assert.equal((await r.json()).error,'NOTHING_TO_CONFIRM');
}));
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
