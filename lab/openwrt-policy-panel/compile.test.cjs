'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {compileExport}=require('./compile.cjs'),{preview}=require('./bridge.js');
const request=mode=>({schema:1,target:'openwrt-loopback-lab',mode});
test('same data returned by browser preview compiles with verified V4',()=>{
  for(const mode of ['STRICT','PREFERRED']){
    const plan=JSON.parse(JSON.stringify(preview(request(mode))));
    a.deepEqual(compileExport(plan),plan);
    a.equal(plan.flows.length,6);
  }
});
test('edited decisions, unsupported targets and added settings are rejected',()=>{
  for(const change of [
    p=>p.flows[2].action='accept',
    p=>p.flows[2].phase='outage; reboot',
    p=>p.target='home-router',
    p=>p.mode='unknown',
    p=>p.commands=['nft flush ruleset'],
    p=>p.flows.pop()
  ]){
    const plan=preview(request('STRICT'));
    change(plan);
    a.throws(()=>compileExport(plan));
  }
});

test('imported results must match both modes and their packet verdicts',()=>{
  const {observations}=require('./bridge.js');
  const strict=preview(request('STRICT'));
  const other=preview(request('PREFERRED'));
  const evidence={status:'PASS',exit:0,defaults:[],flows:[...strict.flows,...other.flows].map(row=>({
    ...row,packets:1,bytes:84,pingExit:row.action==='accept'?0:1
  }))};
  a.equal(observations(strict,evidence).length,6);
  evidence.flows[2].packets=0;
  a.throws(()=>observations(strict,evidence));
});
