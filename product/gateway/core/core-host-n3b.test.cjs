'use strict';
const test=require('node:test');const assert=require('node:assert');
const {serve}=require('./core-host.cjs');
const tokens={admin:'admin-token-123',operator:'operator-token-123',viewer:'viewer-token-123'};
async function withServer(fn){
  const request=async(op)=>op==='status'
    ?{ok:true,result:{revision:3,pending:false,config:{schema:3,devices:[],groups:[]},wans:[{id:'wan1',healthy:true}],tunnels:[]}}
    :{ok:false,error:'UNSUPPORTED'};
  const server=serve(request,tokens);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=async(method,path,role,body)=>{
    const res=await fetch(base+path,{method,headers:{Authorization:`Bearer ${tokens[role]}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    return {status:res.status,json:await res.json()};
  };
  try{await fn(call);}finally{server.closeAllConnections();server.close();}
}
test('overview/bonding/vpn honest UNKNOWN',async()=>withServer(async call=>{
  const ov=await call('GET','/api/overview','viewer');assert.equal(ov.status,200);
  assert.equal(ov.json.sections.bonding.data.classification,'unknown');
  const b=await call('GET','/api/bonding','viewer');assert.equal(b.json.verifiedTrueBonding,false);
  const v=await call('GET','/api/vpn/overview','viewer');assert.equal(v.json.status,'UNAVAILABLE');
  const c=await call('GET','/api/capabilities','operator');assert.equal(c.json.labOnly,true);
  const m=await call('GET','/api/monitoring/events','viewer');assert.equal(m.json.health.overall,'UNKNOWN');
}));
test('validate endpoints operator-only, never apply',async()=>withServer(async call=>{
  const denied=await call('POST','/api/validate/multiwan','viewer',{config:{mode:'failover',wans:[{id:'w1',type:'fiber'}]}});
  assert.equal(denied.status,403);assert.equal(denied.json.error,'OPERATOR_REQUIRED');
  const ok=await call('POST','/api/validate/multiwan','operator',{config:{mode:'failover',wans:[{id:'w1',type:'fiber'}]}});
  assert.equal(ok.status,200);assert.equal(ok.json.applied,false);
  const bad=await call('POST','/api/validate/qos','operator',{config:{global:{down:{minKbps:5000,maxKbps:100}}}});
  assert.equal(bad.status,422);
  const dns=await call('POST','/api/validate/dns','admin',{config:{default:{servers:['1.1.1.1']}}});
  assert.equal(dns.json.leak.status,'UNKNOWN');
  const wifi=await call('POST','/api/validate/wifi','operator',{config:{ssid:'Home',operational:true}});
  assert.equal(wifi.status,422);
}));
