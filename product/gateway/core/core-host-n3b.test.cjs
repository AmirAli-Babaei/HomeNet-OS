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
  const v=await call('GET','/api/vpn/overview','viewer');assert.equal(v.json.status,'PARTIAL');assert.equal(v.json.processHealth.provenance,'UNAVAILABLE');assert.equal(v.json.tunnelHealth.trafficVerified,false);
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

test('HN-N3B stretch: search/templates/wizard/registry/help/pagination',async()=>withServer(async call=>{
  const reg=await call('GET','/api/capabilities/registry?pageSize=5','viewer');
  assert.equal(reg.status,200);assert.equal(reg.json.capabilities.length,5);
  assert.equal(reg.json.hardware.d5h,'UNKNOWN');assert.ok(reg.json.total>=20);
  const tpl=await call('GET','/api/templates?kind=qos','viewer');
  assert.equal(tpl.json.total,2);
  const prev=await call('POST','/api/templates/preview','operator',{id:'dns-family-safe'});
  assert.equal(prev.status,200);assert.equal(prev.json.applied,false);assert.equal(prev.json.ok,true);
  assert.equal((await call('POST','/api/templates/preview','viewer',{id:'dns-plain'})).status,403);
  assert.equal((await call('POST','/api/templates/preview','operator',{id:'nope'})).status,404);
  const wiz=await call('GET','/api/wizard','viewer');assert.equal(wiz.json.steps.length,5);
  const wv=await call('POST','/api/wizard/validate','operator',{answers:{wanMode:'weighted'}});
  assert.equal(wv.json.ok,true);assert.equal(wv.json.applied,false);
  const wb=await call('POST','/api/wizard/validate','operator',{answers:{wanMode:'magic'}});
  assert.equal(wb.status,422);
  const help=await call('GET','/api/help','viewer');
  assert.ok(help.json.items.some(t=>t.id==='offline-recovery'));
  const dev=await call('GET','/api/devices?page=1&pageSize=10','viewer');
  assert.equal(dev.json.pagination.pageSize,10);
  const ev=await call('GET','/api/monitoring/events?pageSize=2','viewer');
  assert.equal(ev.json.pagination.pageSize,2);
  const short=await call('GET','/api/search?q=x','viewer');
  assert.equal(short.status,400);assert.equal(short.json.error,'QUERY_TOO_SHORT');
}));
