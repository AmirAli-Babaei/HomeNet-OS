'use strict';
const Samples=require('../../lab/d5h-ui-v4-e41c/sample.js');
const Policy=require('../../lab/d5h-ui-v4-e41c/policy.js');
const mapping=Object.freeze({CELLULAR:{mark:1,labWAN:'d5h'},FIBER:{mark:2,labWAN:'fiber'},DSL:{mark:3,labWAN:'dsl'}});
function compileDecision(decision){
  if(!decision||decision.applied!==false||!['ALLOW','DENY'].includes(decision.decision))throw Error('INVALID_CORE_DECISION');
  if(decision.decision==='DENY'||decision.tunnel!==null)return {action:'drop',mark:null,labWAN:null,applied:false};
  const target=mapping[decision.wan];if(!target)throw Error('INVALID_WAN');return {action:'forward',...target,applied:false};
}
function devicePolicy(){
  const state=Samples.initial();const device=state.devices.find(d=>d.id==='phone');device.mode='STRICT';device.preferred='FIBER';device.vpn='DIRECT';
  return {source:'HomeNet V4',sourceAddress:'10.200.0.11',...compileDecision(Policy.decide(state,{device:'phone',ip:'v4'}))};
}
function compareDeviceEvidence(raw){
  const intent=devicePolicy();const sample=raw?.results?.device_policy;
  if(intent.action!=='forward'||sample?.status!=='PASS'||typeof sample.evidence!=='string'||sample.evidence.split(' ')[0]!==intent.labWAN)throw Error('GATEWAY_POLICY_MISMATCH');
  return {intent,observed:sample.evidence.split(' ')[0],matched:true};
}
function policyPlan(){
  const tv=Policy.decide(Samples.initial(),{device:'tv',ip:'v4'});
  return {schema:1,device:devicePolicy(),vpn:{...compileDecision(tv),destination:'198.18.6.10',protocol:'tcp',port:46099}};
}
module.exports={compileDecision,devicePolicy,compareDeviceEvidence,policyPlan};
