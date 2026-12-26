'use strict';
// HN-N3B stretch tests: search, templates, wizard, registry, help, pagination.
const test=require('node:test');const assert=require('node:assert/strict');
const p=require('./product.cjs');

test('paginate clamps page/pageSize and handles 1000-item lists',()=>{
  const items=Array.from({length:1000},(_,i)=>i);
  const page=p.paginate(items,{page:3,pageSize:50});
  assert.equal(page.total,1000);assert.equal(page.totalPages,20);
  assert.deepEqual(page.items.slice(0,3),[100,101,102]);assert.equal(page.hasNext,true);
  assert.equal(p.paginate(items,{page:999,pageSize:10000}).pageSize,p.MAX_PAGE_SIZE);
  assert.equal(p.paginate(items,{page:999}).page,20);
  assert.equal(p.paginate([],{}).totalPages,1);
  assert.equal(p.paginate(null,{page:'x',pageSize:-1}).page,1);
});

test('global search: Persian folding, secret fields never surface',()=>{
  const cfg={devices:[{name:'گوشي امیر',password:'hunter2-secret',ipv4:'10.200.0.10'}],
    dns:{upstreams:['1.1.1.1']},vpn:{subscriptionUrl:'vless://uuid@example.com'}};
  const r=p.searchConfig(cfg,'گوشی');
  assert.equal(r.ok,true);assert.equal(r.results[0].path,'devices[0].name');
  assert.equal(p.searchConfig(cfg,'hunter2').total,0);
  assert.equal(p.searchConfig(cfg,'vless').total,0);
  assert.equal(p.searchConfig(cfg,'1.1.1').results[0].section,'dns');
  assert.equal(p.searchConfig(cfg,'x').error,'QUERY_TOO_SHORT');
  const many={devices:Array.from({length:600},(_,i)=>({name:'device-'+i}))};
  const capped=p.searchConfig(many,'device');
  assert.equal(capped.total,500);assert.equal(capped.truncated,true);
});

test('all templates validate with real validators; preview never applies',()=>{
  const list=p.listTemplates({});
  assert.equal(list.total,p.TEMPLATES.length);
  for(const kind of ['qos','dns','firewall','device-policy'])
    assert.ok(p.listTemplates({kind}).total>=1,kind);
  for(const t of p.TEMPLATES){
    const v=p.previewTemplate(t.id);
    assert.equal(v.ok,true,`${t.id}: ${JSON.stringify(v.validation.errors)}`);
    assert.equal(v.applied,false);
  }
  assert.equal(p.previewTemplate('nope').error,'UNKNOWN_TEMPLATE');
  // Fragment is a clone: mutating it must not poison the template.
  const a=p.previewTemplate('dns-plain');a.fragment.default.servers[0].address='6.6.6.6';
  assert.equal(p.previewTemplate('dns-plain').fragment.default.servers[0].address,'1.1.1.1');
});

test('wizard builds validated fragment, rejects bad answers, never applies',()=>{
  const ok=p.validateWizard({wanMode:'weighted',enabledWans:[true,true,false],
    dnsServers:['1.1.1.1'],unknownDevices:'block',utcOffsetMinutes:210});
  assert.equal(ok.ok,true);assert.equal(ok.applied,false);
  assert.equal(ok.fragment.wan.mode,'weighted');assert.equal(ok.fragment.dns.enforce,true);
  const bad=p.validateWizard({wanMode:'magic',enabledWans:[false,false,false],
    dnsServers:['not-an-ip'],unknownDevices:'maybe',utcOffsetMinutes:9999});
  assert.equal(bad.ok,false);assert.equal(bad.fragment,null);
  assert.deepEqual(bad.errors.map(e=>e.code),
    ['INVALID_WAN_MODE','AT_LEAST_ONE_WAN','INVALID_DNS','INVALID_UNKNOWN_POLICY','INVALID_TIMEZONE']);
  assert.equal(p.validateWizard(null).ok,true); // defaults are safe
});

test('capability registry is honest about hardware and paginates',()=>{
  const r=p.capabilityRegistry({page:1,pageSize:5});
  assert.equal(r.labOnly,true);assert.equal(r.hardware.d5h,'UNKNOWN');
  assert.equal(r.capabilities.length,5);assert.ok(r.total>=20);assert.equal(r.hasNext,true);
  const all=p.capabilityRegistry({pageSize:200}).capabilities;
  assert.ok(all.some(c=>c.id==='cellular'&&c.status==='UNKNOWN'&&c.endpoint===null));
  assert.ok(all.some(c=>c.id==='search'&&c.status==='IMPLEMENTED'));
});

test('offline help covers recovery, rollback, revision conflict',()=>{
  const ids=p.helpTopics({pageSize:200}).items.map(t=>t.id);
  for(const id of ['lab-only','backup-scope','revision-conflict','rollback','offline-recovery'])
    assert.ok(ids.includes(id),id);
});
