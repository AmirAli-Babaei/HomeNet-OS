'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {normalize,fromOpenWrt,compare}=require('./snapshot.js');
const sample=(at,rx,domain='a'.repeat(64),linkId=1)=>({
  schema:1,source:'linux-iproute2',capturedAt:'2026-01-01T10:00:'+at+'Z',captureDomain:domain,
  interfaces:[{name:'lo',device:'lo',linkId,rxBytes:rx,txBytes:null,up:true}]
});
test('byte counters retain unsigned 64-bit precision and missing values stay unknown',()=>{
  const delta=compare(sample('00','18446744073709551600'),sample('02','18446744073709551615'));
  a.deepEqual(delta,{seconds:2,interfaces:[{name:'lo',rxBytes:'15',txBytes:null}]});
  for(const n of [42,'-1','18446744073709551616','1e3','001'])a.throws(()=>normalize(sample('00',n)),TypeError);
});
test('resets and replaced links are not interpreted as consumption',()=>{
  a.equal(compare(sample('00','15'),sample('01','5')).interfaces[0].rxBytes,null);
  a.equal(compare(sample('00','15'),sample('01','500','a'.repeat(64),2)).interfaces[0].rxBytes,null);
  a.throws(()=>compare(sample('00','15'),sample('01','20','b'.repeat(64))),TypeError);
  a.throws(()=>compare(sample('01','15'),sample('01','20')),TypeError);
});
test('strict schema and no duplicate names',()=>{
  const s=sample('00','1');
  a.throws(()=>normalize({...s,interfaces:[s.interfaces[0],s.interfaces[0]]}),TypeError);
  a.throws(()=>normalize({...s,interfaces:[{...s.interfaces[0],name:'<iframe>'}]}),TypeError);
  a.throws(()=>normalize({...s,interfaces:[{...s.interfaces[0],mac:'not exported'}]}),TypeError);
});
test('OpenWrt logical interfaces and routes, no raw addresses or guesses',()=>{
  const x=fromOpenWrt({model:'Example',hostname:'private',release:{version:'test'}},{interface:[
    {interface:'wan',l3_device:'eth1',proto:'dhcp',up:true,route:[{target:'0.0.0.0',mask:0,nexthop:'192.0.2.1'}],
      'ipv4-address':[{address:'192.0.2.100'}]},
    {interface:'wan6',device:'eth1',proto:'dhcpv6',up:true,route:[{target:'::',mask:0}]},
    {interface:'guest',proto:'static',up:false}
  ]},'2026-01-01T10:00:00Z');
  a.equal(x.device.model,'Example');
  a.deepEqual(x.interfaces.map(r=>[r.name,r.defaultV4,r.defaultV6,r.rxBytes]),[
    ['wan',true,false,null],['wan6',false,true,null],['guest',null,null,null]]);
  a.doesNotMatch(JSON.stringify(x),/private|192\.0\.2/);
});
