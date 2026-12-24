'use strict';
const assert=require('node:assert/strict');
const {simulate}=require('./capacity.js');
const {run}=require('./simulation.js');
const A={rate:80,rtt:10,jitter:5,queue:100,loss:0,degradation:0};
const B={rate:20,rtt:50,jitter:2,queue:200,loss:0,degradation:0};
const rows=[];
for(const [id,delta,expected] of [
  ['base',{},[80,100,100,25,132]],
  ['R083-high-rtt',{rtt:450},[80,100,100,465,132]],
  ['R085-jitter',{jitter:95},[80,100,100,115,132]],
  ['R084-loss',{loss:25},[60,80,80,25,132]],
  ['rate-drop',{degradation:50},[40,60,60,35,132]],
  ['queue',{queue:1000},[80,100,100,115,132]],
  ['link-down',{up:false},[20,20,20,null,132]]
]){
  const r=simulate({a:{...A,...delta},b:B,peer:120,flows:16,compatible:true});
  const data=[r.single,r.multi,r.bound,...r.links.map(l=>l.delayMs)];
  assert.deepEqual(data,expected);
  rows.push([id,JSON.stringify(delta),...data,...r.links.map(l=>l.flows)]);
}
const decisions=[];
for(const [id,input,want] of [
  ['cold-6',{cold:true,second:6},'fiber'],['cold-8',{cold:true,second:8},'dsl'],
  ['recover-8',{second:8},'fiber'],['recover-38',{second:38},'dsl'],
  ['existing-38',{session:true},'fiber'],['new-policy',{session:true,changed:true},'interrupt'],
  ['new-user-block',{restricted:true},'deny'],['vpn-drop',{vpn:true,tunnel:false},'deny'],
  ['dns-required',{dns:true,resolver:false},'deny'],['dns-optional',{resolver:false},'dsl'],
  ['download-A',{profile:'A',fiber:false,permit:true},'dsl'],
  ['download-B',{profile:'B',fiber:false,permit:true},'cell'],
  ['budget-zero',{profile:'B',fiber:false,permit:true,quota:false},'dsl'],
  ['bad-meter',{profile:'B',fiber:false,permit:true,counter:false},'dsl'],
  ['no-consent',{fiber:false,dsl:false},'deny'],['total-loss',{fiber:false,dsl:false,cell:false},'deny']
]){
  const got=run(input);assert.equal(got.action,want);
  decisions.push([id,JSON.stringify(input),want,got.action,got.reason]);
}
console.log(JSON.stringify({rows,decisions}));
