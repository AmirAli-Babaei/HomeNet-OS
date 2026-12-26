'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {policyPlanes,normalizeTelemetry,normalizeConflicts,normalizeGroups,familyHealth}=require('./contract-integration.cjs');
const {createBackup,previewRestore}=require('./backup.cjs');

test('planes never promote COMPUTED to APPLIED/VERIFIED',()=>{
  const p=policyPlanes({policyStatus:'COMPUTED',action:'forward_vpn',applied:false,verified:false});
  assert.equal(p.computed.status,'COMPUTED');assert.equal(p.applied.status,'NOT_APPLIED');
  assert.equal(p.verified.status,'UNVERIFIED');assert.equal(p.verified.trafficVerified,false);
  const c=policyPlanes({computed:{action:'direct'},applied:{status:'NOT_APPLIED'},verified:{status:'UNVERIFIED',trafficVerified:false}});
  assert.equal(c.applied.status,'NOT_APPLIED');assert.equal(c.verified.status,'UNVERIFIED');
  const fake=policyPlanes({computed:{},applied:{status:'APPLIED'},verified:{status:'VERIFIED',trafficVerified:false}});
  assert.equal(fake.verified.status,'UNVERIFIED','VERIFIED requires traffic proof');
  const real=policyPlanes({computed:{},applied:{status:'APPLIED',validationOk:true},verified:{status:'VERIFIED',trafficVerified:true}});
  assert.equal(real.applied.status,'APPLIED');assert.equal(real.verified.status,'VERIFIED');
  assert.equal(policyPlanes(null).computed.status,'UNAVAILABLE');
  const scoped=policyPlanes({computed:{},applied:{status:'APPLIED'},verified:{status:'VERIFIED',trafficVerified:true,verificationScope:'outbound-health-only',routingRulesVerified:false}});
  assert.equal(scoped.verified.verificationScope,'outbound-health-only');
  assert.equal(scoped.verified.routingRulesVerified,false);
  assert.equal('verificationScope' in real.verified,false,'absent scope omitted, not defaulted');
});

test('telemetry shared/hybrid, budget INFERRED, refresh secret-free',()=>{
  const t=normalizeTelemetry({runtime:{architecture:'hybrid',activeCores:3,activeOutbounds:5,
    sharedCoreCount:1,dedicatedCoreCount:2,lastError:null,
    outbounds:[{tag:'a',engine:'xray',mode:'shared',active:true,healthState:'HEALTHY',blastRadius:4},
      {tag:'b',engine:'singbox',mode:'dedicated',active:true,healthState:'UNREACHABLE',blastRadius:1}],
    budget:{profile:'balanced',hardwareEvidenceLabel:'INFERRED',maxRssMb:128,maxProcesses:4,maxOutbounds:8,
      measuredRssMb:42.5,rssSource:'LAB_MEASURED',status:'OK',lastRejection:null}},
    refresh:{running:true,inflightCount:1,maxConcurrent:2,lastRefreshAtMs:10,nextRefreshAtMs:20,
      sources:[{sourceId:'s1',intervalMs:60000,lastSuccessAtMs:10,failures:0,nextDueAtMs:20,etag:'x'}]}});
  assert.equal(t.architecture,'hybrid');assert.equal(t.activeCores,3);assert.equal(t.health.healthy,1);
  assert.equal(t.budget.hardwareEvidenceLabel,'INFERRED');assert.equal(t.refresh.sources[0].sourceId,'s1');
  assert.equal('etag' in t.refresh.sources[0],false);
  assert.equal(normalizeTelemetry(null).status,'UNAVAILABLE');
  assert.equal(normalizeTelemetry({runtime:{architecture:'bogus'}}).architecture,null);
  assert.equal('budgetEnforced' in t,false,'absent budgetEnforced omitted');
  const honest=normalizeTelemetry({runtime:{architecture:'shared',budgetEnforced:false,
    budget:{profile:'minimal',status:'OK',budgetEnforced:false},
    policyStatus:{computed:1,applied:1,verified:1,lastVerificationScope:'outbound-health-only',routingRulesVerified:false}}});
  assert.equal(honest.budgetEnforced,false);assert.equal(honest.budget.budgetEnforced,false);
  assert.equal(honest.policyStatus.verificationScope,'outbound-health-only');
  assert.equal(honest.policyStatus.routingRulesVerified,false);
});

test('conflicts/groups normalized, country never verified',()=>{
  const c=normalizeConflicts({ok:false,conflicts:[{code:'DUPLICATE_DEVICE_RULE',message:'x'}],errors:[]});
  assert.equal(c.conflicts[0].code,'DUPLICATE_DEVICE_RULE');
  const g=normalizeGroups([{id:'g1',name:'Family',activeProfileId:'p1',fallbackState:'active',countryVerified:true}]);
  assert.equal(g.groups[0].countryVerified,false);
  assert.equal(normalizeGroups(null).status,'UNAVAILABLE');
});

test('family health: unmeasured IPv6 is not verified, bonding lab-only',()=>{
  const f=familyHealth({wans:[{id:1,healthy:true,rttMs:12,
    ipv4:{present:true,measured:true,healthy:true,rttMs:12},
    ipv6:{present:true,measured:false,healthy:true,rttMs:null}}],
    selected:[1],selected6:[1],uplink:1,uplink6:1,clock:'estimated',clockTrusted:true});
  assert.equal(f.wans[0].ipv4.verified,true);
  assert.equal(f.wans[0].ipv6.verified,false,'unmeasured IPv6 follows IPv4');
  assert.equal(f.clock,'estimated');assert.equal(f.userspaceBonding.verified,false);
  assert.equal(f.hairpin.scope,'ipv4-same-zone-only');
  assert.equal(familyHealth({}).status,'UNAVAILABLE');
  assert.equal(familyHealth(null).wans.length,0);
});

test('backup redaction: compound keys and subscription URL do not leak',()=>{
  const bundle=createBackup({'config.json':{wgPrivateKey:'MARKER1',deviceAuthKey:'MARKER2',
    accessKeyId:'MARKER3',subscription:'https://sub.example.com/path/MARKER4',
    subscriptionUrl:'https://sub.example.com/MARKER5',monkey:'banana',tokenizer:'keep'}});
  const raw=JSON.stringify(bundle);
  for(const m of ['MARKER1','MARKER2','MARKER3','MARKER4','MARKER5'])assert.equal(raw.includes(m),false,m);
  assert.equal(bundle.containsSecrets,false);assert.equal(bundle.encrypted,false);
  assert.equal(previewRestore(bundle).ok,true);
});
