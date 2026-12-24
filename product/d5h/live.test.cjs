'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {D5HAdapter}=require('./adapter.cjs');
const core=require('./snapshot.js');
const fixture=require('../../reports/d5h/device-readonly-20261221T102108Z/PHASE5B_CAPTURE_R2.json');
const copy=()=>structuredClone(fixture);
test('real captured schemas normalize and preserve unavailable 5G readings',()=>{
  const x=D5HAdapter.fromWebUICapture(copy());
  assert.equal(x.source,'d5h-webui');assert.equal(x.cellular.workMode,'LTE');assert.equal(x.radio[0].rsrp,null);assert.equal(x.radio[1].rsrp,-75);assert.equal(x.wifi[0].channel,48);assert.equal(x.applied,false);
  assert.equal(x.capabilities.traffic,'UNAVAILABLE');assert.equal(core.normalize(x).source,'d5h-webui');
});
test('invalid path, response type, timestamp and identity rejected',()=>{
  for(const mutate of [x=>x.captured.identity.path='/unknown',x=>x.captured.network.body.data.Status=2,x=>x.captured.signal.body.data.Items[1].SINR='bad',x=>x.captured.identity.body.data.ProductModel='X28',x=>x.captured.network.capturedAt='invalid']){
    const x=copy();mutate(x);assert.throws(()=>D5HAdapter.fromWebUICapture(x));
  }
});
test('session expiration and disconnection are distinct',()=>{
  let x=copy();x.captured.network.status=401;assert.throws(()=>D5HAdapter.fromWebUICapture(x),{code:'SESSION_EXPIRED'});
  x=copy();x.captured.network.body.data.Status='Disconnected';assert.equal(D5HAdapter.fromWebUICapture(x).interfaces[0].state,'disconnected');
  x=copy();delete x.captured.network;assert.equal(D5HAdapter.fromWebUICapture(x).capabilities.network,'UNAVAILABLE');
});
test('capture freshness, mock separation and error',()=>{
  const x=D5HAdapter.fromWebUICapture(copy());const t=Date.parse(x.capturedAt);
  assert.equal(core.freshness(x,t),'LIVE');assert.equal(core.freshness(x,t+120001),'STALE');assert.equal(core.freshness(x,t-1),'ERROR');assert.equal(core.freshness(null),'UNAVAILABLE');assert.equal(core.freshness({source:'d5h-mock'}),'MOCK');
  assert.throws(()=>core.normalize({...x,source:'d5h-mock'}));assert.throws(()=>core.normalize({...x,applied:true}));
});
test('capture route rejects writes, arbitrary endpoints and destinations; sanitizer drops private values',()=>{
  const {decideRequest,sanitize}=require('./capture.cjs');const local=p=>new URL('http://192.168.0.1'+p);
  assert.equal(decideRequest(local('/web/v1/user/login'),'POST'),'login');
  assert.equal(decideRequest(local('/web/v1/setting/deviceinfo'),'GET'),'display');
  for(const [p,m] of [['/web/v1/setting/deviceinfo','POST'],['/web/v1/unknown','GET'],['/web/v1/setting/deviceinfo?x=1','GET'],['/web/v1/setting/system/syslog/download','POST']])assert.equal(decideRequest(local(p),m),'block');
  assert.equal(decideRequest(new URL('http://example.org/'),'GET'),'block');
  assert.deepEqual(sanitize({ProductModel:'D5H-EA62',IMEI:'synthetic',WifiApInfo:[{Ssid:'private',Channel:'48'}]}),{ProductModel:'D5H-EA62',WifiApInfo:[{Channel:'48'}]});
});
