'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {describe}=require('./wan-discovery.cjs');
const catalog=require('./catalog.cjs');
const fixture=require('../../reports/d5h/PHASE5D_WAN_SCHEMA.json');
test('five consecutive real schema observations contain WAN uptime metadata but no counters',()=>{
  assert.equal(fixture.samples.length,5);
  let last=-1;
  for(const sample of fixture.samples){
    assert.equal(sample.verified,true);
    assert.ok(sample.startedMonotonicMs>last);last=sample.startedMonotonicMs;
    const wan=sample.responses.find(x=>x.path==='/web/v1/dashboard/waninfo');
    assert.equal(wan.method,'GET');assert.equal(wan.status,200);assert.equal(wan.code,200);
    assert.equal(wan.schema.ConnectionUptime,'string');
    assert.deepEqual(Object.keys(wan.schema).sort(),['ConnectMethod','ConnectMode','ConnectionUptime','DnsServer','Gateway','IpAddress','MacAddress','SubnetMask'].sort());
    assert.equal(wan.schema.RxBytes,undefined);assert.equal(wan.schema.TxBytes,undefined);
    const network=sample.responses.find(x=>x.path==='/web/v1/dashboard/internetinfo');
    assert.equal(network.status,200);assert.equal(network.schema.WorkMode,'string');
    assert.ok(!Object.keys(network.schema).some(k=>/bytes|packets|traffic/i.test(k)));
  }
});
test('schema-only evidence never keeps private scalar values or counter values',()=>{
  const shape=describe({IpAddress:'192.0.2.1',MacAddress:'synthetic-secret',RxBytes:'18446744073709551615',Items:{TxPackets:42,privateHostname:1}});
  assert.deepEqual(shape,{IpAddress:'string',MacAddress:'string',RxBytes:'string',Items:{TxPackets:'number',unknownFieldCount:1}});
  assert.doesNotMatch(JSON.stringify(shape),/192\.0\.2\.1|synthetic-secret|18446744073709551615/);
});
test('candidate statistics never becomes an approved live traffic API',()=>{
  assert.equal(catalog.traffic.endpoint,'/web/v1/status/statistics');
  assert.equal(catalog.traffic.liveApproved,false);
});
