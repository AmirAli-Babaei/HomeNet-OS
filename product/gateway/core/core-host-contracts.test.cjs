'use strict';
// LAB_ONLY: AGY #153 / Amor #155 contract consumption over HTTP.
// The bridge here is a labelled fake implementing the #153 op shapes;
// the default bridge (no #153 ops) must degrade per-section.
const test=require('node:test'),assert=require('node:assert/strict');
const {serve}=require('./core-host.cjs');
const tokens={admin:'admin-token-123',operator:'operator-token-123',viewer:'viewer-token-123'};
const config={schema:2,wan:{mode:'failover',weights:[1],enabled:[true],order:[1]},
  devices:[],groups:[],rules:[],vpn:{tunnels:[]},firewall:{blocks:[],forwards:[]},
  dns:{upstreams:['1.1.1.1']},unknownDevices:'allow'};
async function withServer(fn,options={}){
  const guest=async op=>op==='status'?{ok:true,result:{revision:3,pendingSeconds:null,
    config:JSON.parse(JSON.stringify(config)),history:[],
    wans:[{id:1,healthy:true,rttMs:9,rxBytes:1,txBytes:2,
      ipv4:{present:true,measured:true,healthy:true,rttMs:9},
      ipv6:{present:true,measured:false,healthy:true,rttMs:null}}],
    selected:[1],selected6:[1],uplink:1,uplink6:1,clock:'estimated',clockTrusted:true,tunnels:[]}}
    :{ok:false,error:'UNSUPPORTED'};
  const server=serve(guest,tokens,options);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=async(method,p,role,body)=>{
    const res=await fetch(base+p,{method,headers:{...(role?{Authorization:`Bearer ${tokens[role]}`}:{}),
      'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:res.status,json:await res.json().catch(()=>null)};};
  try{await fn(call);}finally{server.closeAllConnections();server.close();}
}
const fakeBridge={contractVersion:'1.1.0',dispatch:async(op)=>{
  const data={
    getRuntimeTelemetry:{runtime:{architecture:'hybrid',activeCores:2,activeOutbounds:3,
      sharedCoreCount:1,dedicatedCoreCount:1,outbounds:[{tag:'a',engine:'xray',mode:'shared',active:true,healthState:'HEALTHY',blastRadius:2}],
      budget:{profile:'balanced',hardwareEvidenceLabel:'INFERRED',maxRssMb:128,measuredRssMb:30,rssSource:'LAB_MEASURED',status:'OK'}},
      refresh:{running:true,inflightCount:0,maxConcurrent:2,sources:[]}},
    getPolicyConflicts:{ok:true,conflicts:[],errors:[]},
    getGroupStatus:[{id:'g1',name:'Family',activeProfileId:'p1',fallbackState:'active',countryVerified:false}],
    evaluatePolicy:{policyStatus:'COMPUTED',applied:false,verified:false,action:'forward_vpn',profileId:'p1',fallbackState:'primary',countryVerified:false},
    compilePolicy:{ok:true,engine:'xray',computed:{action:'forward_vpn'},
      applied:{status:'NOT_APPLIED',validationOk:null},verified:{status:'UNVERIFIED',trafficVerified:false}},
  }[op];
  return data?{ok:true,contractVersion:'1.1.0',op,code:'OK',data}
    :{ok:false,contractVersion:'1.1.0',op,code:'UNKNOWN_OPERATION',error:'UNKNOWN_OPERATION'};}};

test('contracts endpoint consumes AGY153 + Amor155 shapes, RBAC viewer',async()=>{
  await withServer(async call=>{
    assert.equal((await call('GET','/api/control/contracts',null)).status,401);
    const r=await call('GET','/api/control/contracts','viewer');
    assert.equal(r.status,200);
    assert.equal(r.json.telemetry.architecture,'hybrid');
    assert.equal(r.json.telemetry.budget.hardwareEvidenceLabel,'INFERRED');
    assert.equal(r.json.groups.groups[0].countryVerified,false);
    assert.equal(r.json.family.wans[0].ipv6.verified,false);
    assert.equal(r.json.family.clock,'estimated');
    assert.equal(r.json.family.userspaceBonding.verified,false);
    assert.equal(r.json.backup.encrypted,false);
    const ev=await call('POST','/api/control/policy/evaluate','operator',{deviceId:'laptop',engine:'xray'});
    assert.equal(ev.status,200);
    assert.equal(ev.json.planes.computed.status,'COMPUTED');
    assert.equal(ev.json.planes.applied.status,'NOT_APPLIED');
    assert.equal(ev.json.planes.verified.status,'UNVERIFIED');
    assert.equal((await call('POST','/api/control/policy/evaluate','viewer',{})).status,403);
    const d=await call('POST','/api/vpn/dispatch','viewer',{op:'getRuntimeTelemetry',input:{}});
    assert.equal(d.status,200);
  },{vpnGateway:fakeBridge});
});

test('bridge without #153 ops degrades per-section, never fakes',async()=>{
  await withServer(async call=>{
    const r=await call('GET','/api/control/contracts','viewer');
    assert.equal(r.status,200);
    assert.equal(r.json.telemetry.status,'UNAVAILABLE');
    assert.equal(r.json.family.status,'OK','Amor family health still consumed');
  });
});
