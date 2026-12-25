'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {D5HAdapter,localTransport}=require('./adapter.cjs');
const catalog=require('./catalog.cjs');
const mock=require('./mock.cjs');
const core=require('./snapshot.js');
const credentials={username:'synthetic',password:'synthetic'};
async function session(transport=mock,options={}) { const a=new D5HAdapter({transport,...options}); await a.authenticate(credentials); await a.discover(); return a; }
test('authentication and discovery validate exact identity',async()=>{
  const a=await session(); assert.deepEqual(await a.discover(),{model:'D5H-EA62',release:'130.4249.401.051',hardwareVersion:'D5H-EA62'});
  await assert.rejects(new D5HAdapter({transport:mock}).authenticate({username:'x'}),{code:'INVALID_CREDENTIALS'});
  await assert.rejects(session(r=>r.endpoint===catalog.identity.endpoint?{status:200,body:{code:200,data:{ProductModel:'X28'}}}:mock(r)),{code:'TARGET_UNVERIFIED'});
});
test('session expiration fails closed and clears authentication',async()=>{
  const a=await session(r=>r.endpoint===catalog.network.endpoint?{status:200,body:{code:401}}:mock(r));
  await assert.rejects(a.read('network'),{code:'SESSION_EXPIRED'}); await assert.rejects(a.read('cellular'),{code:'SESSION_REQUIRED'});
});
test('invalid envelopes and payloads rejected',async()=>{
  for(const body of [null,{code:'200',data:{}},{code:200,data:null}]) {
    const a=await session(r=>r.endpoint===catalog.network.endpoint?{status:200,body}:mock(r));
    await assert.rejects(a.read('network'),{code:'INVALID_RESPONSE'});
  }
});
test('timeout aborts and retries only GET',async()=>{
  let count=0;
  const a=await session(r=>r.endpoint===catalog.network.endpoint?new Promise(resolve=>{count++;r.signal.addEventListener('abort',()=>resolve(null),{once:true});}):mock(r),{timeoutMs:10,retries:1});
  await assert.rejects(a.read('network'),{code:'TIMEOUT'}); assert.equal(count,2);
  let login=0; const b=new D5HAdapter({transport:()=>{login++;return new Promise(()=>{});},timeoutMs:10,retries:2});
  await assert.rejects(b.authenticate(credentials),{code:'TIMEOUT'}); assert.equal(login,1);
});
test('retry recovers transient connection failure',async()=>{
  let count=0; const a=await session(r=>{if(r.endpoint===catalog.network.endpoint && ++count===1)throw Error('private data');return mock(r)});
  assert.deepEqual(await a.read('network'),{status:'connected'}); assert.equal(count,2);
});
test('masked allowlist, network cellular and signal',async()=>{
  const a=await session(); assert.deepEqual(await a.read('network'),{status:'connected'});
  assert.deepEqual(await a.read('cellular'),{workMode:'NSA'}); assert.deepEqual(await a.read('signal'),{rsrp:-102,sinr:17});
  const snapshot=await a.snapshot(); assert.doesNotMatch(JSON.stringify(snapshot),/SYNTHETIC_PRIVATE|192\.0\.2\.1|synthetic-session/);
  assert.equal(core.normalize(snapshot).interfaces[0].up,null);
});
test('catalog rejects all live calls and export actions before transport',async()=>{
  let calls=0; const a=new D5HAdapter({transport:()=>{calls++},mode:'live'});
  await assert.rejects(a.authenticate(credentials),{code:'BLOCKED'}); assert.equal(calls,0);
  const b=await session(); for(const id of ['logs','backup','bogus','__proto__'])await assert.rejects(b.read(id),{code:'BLOCKED'});
  assert.equal(catalog.logs.method,'POST'); assert.equal(catalog.identity.classification,'READ_CANDIDATE');
  assert.throws(()=>localTransport('http://example.org/'),{code:'INVALID_CONFIGURATION'});
  await assert.rejects(localTransport('https://192.168.0.1/')({endpoint:catalog.identity.endpoint,method:'GET'}),{code:'BLOCKED'});
});
test('mock provenance and unsupported data remain explicit',async()=>{
  const a=await session(); const raw=await a.snapshot('2026-12-21T00:00:00.000Z'); const normalized=core.normalize(raw);
  assert.equal(normalized.source,'d5h-mock'); assert.equal(raw.applied,false); assert.equal(raw.capabilities.wifi,'UNVERIFIED');
  assert.equal(a.historicalMetadata().backup.members,84); assert.equal(a.historicalMetadata().current,false);
  assert.equal(await a.read('wifi'),null); assert.throws(()=>core.normalize({...raw,applied:true}));
  const {cellular,applied,...legacy}=normalized;
  assert.equal(core.normalize({...legacy,source:'demo'}).source,'demo');
  assert.throws(()=>core.normalize({...raw,interfaces:[{...raw.interfaces[0],up:true}]}));
  assert.throws(()=>{a.mode='live';});
});
test('clearing session invalidates in-flight login',async()=>{
  let release; const a=new D5HAdapter({transport:()=>new Promise(r=>{release=r;})});
  const pending=a.authenticate(credentials); await Promise.resolve(); a.clearSession();
  release({status:200,body:{code:200,data:{Authorization:'synthetic-session'}}});
  await assert.rejects(pending,{code:'SESSION_EXPIRED'}); await assert.rejects(a.discover(),{code:'SESSION_REQUIRED'});
});
test('2026-12-25 observed WebUI entries remain non-live-approved and read-blocked',async()=>{
  const a=await session();
  for(const entry of Object.values(catalog))assert.equal(entry.liveApproved,false);
  for(const id of ['dhcp','apn','routes','lockBand','firewall','dmz','upnp','wps','ddns','tr069']){
    assert.equal(catalog[id].classification,'READ_CANDIDATE',id);
    assert.equal(catalog[id].observedWebUI,true,id);
    assert.equal(catalog[id].evidence,'reports/d5h/webui-readonly-2026-12-25.md',id);
  }
  for(const id of ['apn','routes','lockBand','firewall','dmz','upnp','wps','ddns','tr069'])
    await assert.rejects(a.read(id),{code:'BLOCKED'});
});
test('localTransport blocks non-live-approved requests before reading response body',async()=>{
  let fetched=0;
  const fetchNull=async()=>{fetched++;return {status:200,body:null};};
  const t=localTransport('http://192.168.0.1/',fetchNull);
  await assert.rejects(t({endpoint:catalog.identity.endpoint,method:'GET'}),{code:'BLOCKED'});
  assert.equal(fetched,0);
});
