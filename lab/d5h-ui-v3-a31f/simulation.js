(() => {
  'use strict';
  const core=typeof module==='undefined'?globalThis.NetCore:require('./legacy.js');
  const profiles={
    game:[['dsl'],['fiber'],['cell']], A:[['fiber'],['dsl'],['cell']],
    B:[['fiber'],['cell'],['dsl']], weighted:[['fiber','dsl'],['cell']]
  };
  const timeline=core.healthSeries([3,1,0,1,...Array(16).fill(2)]);
  const defaults=Object.freeze({
    fiber:true,dsl:true,cell:true,profile:'game',second:38,cold:false,
    permit:false,quota:true,counter:true,vpn:false,tunnel:true,dns:false,resolver:true,
    session:false,changed:false,restricted:false,flow:1
  });
  function run(patch={}){
    if(!patch || Object.getPrototypeOf(patch)!==Object.prototype ||
      Reflect.ownKeys(patch).some(k=>{
        const prop=Object.getOwnPropertyDescriptor(patch,k);
        return !Object.hasOwn(defaults,k)||!prop.enumerable||!Object.hasOwn(prop,'value');
      })) throw new TypeError('ورودی باید یک شیء سادهٔ سناریو باشد.');
    const s={...defaults,...patch};
    if(Object.keys(s).some(k=>!Object.hasOwn(defaults,k)||typeof defaults[k]!==typeof s[k]) ||
      !Object.hasOwn(profiles,s.profile)||!Number.isSafeInteger(s.flow)||s.flow<0 ||
      !Number.isInteger(s.second)||s.second%2!==0||s.second<0||s.second>38) throw new Error('ورودی سناریو نامعتبر است.');
    const round=timeline[s.second/2],ready=!s.cold||s.second>=8;
    const link=up=>({carrier:up,up,families:['v4','v6']});
    const d={clock_s:s.second,kind:'forward',local_allowed:false,client:'groupA',realm:['general'],
      transport:'udp',service:'demo',key:'case-'+s.flow,ip:'v4',
      health:{fiber:link(s.fiber),cell:link(s.cell),dsl:{...link(s.dsl),up:s.dsl&&(s.cold||round.usable)}},
      ppp_ready:ready,cell_permission:s.permit,budget:s.quota?1:0,counter_ok:s.counter,
      tunnel_up:s.tunnel,tunnel_families:['v4','v6'],resolver_ok:s.resolver,
      previous:s.session?{wan:'fiber',kind:'established',until_s:60,vpn:false,generation:1}:null,
      probe_target:null,reply_via:null};
    const p={generation:s.changed?2:1,paths:profiles[s.profile],force_tunnel:s.vpn,private_dns:s.dns,
      allowed_tunnel:['fiber','dsl'],block:false,weight:{fiber:3,dsl:1,cell:1},
      rules:s.restricted?[{id:'group',priority:1,match:{client:'groupA'},action:'deny'}]:[]};
    return {...core.decide(d,p),applied:false,second:s.second,phase:!s.dsl?'Down':s.cold?(ready?'Up':'Sync'):round.state,
      dslReady:d.health.dsl.up&&ready, cellReady:s.cell&&s.permit&&s.quota&&s.counter};
  }
  const api=Object.freeze({run,defaults});
  if(typeof module==='undefined') globalThis.Simulation=api; else module.exports=api;
})();
