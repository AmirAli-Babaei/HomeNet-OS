'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {runSmoke}=require('./smoke.cjs');
test('offline product smoke: all main flows pass without modem/QEMU',async()=>{
  const r=await runSmoke();
  assert.equal(r.ok,true,JSON.stringify(r.checks.filter(c=>!c.ok)));
  assert.ok(r.checks.length>=14);
});
