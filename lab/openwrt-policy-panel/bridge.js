(function () {
  'use strict';
  const common=typeof module!=='undefined';
  const S=common?require('../d5h-ui-v4-e41c/sample.js'):globalThis.Samples;
  const P=common?require('../d5h-ui-v4-e41c/policy.js'):globalThis.Policy;
  const modes=['STRICT','PREFERRED'];
  const phases=['healthy','outage','recovery'];
  function preview(input){
    if(!input || input.schema!==1 || input.target!=='openwrt-loopback-lab' ||
      !modes.includes(input.mode) || Object.keys(input).sort().join(',')!=='mode,schema,target')
      throw new TypeError('درخواست آزمایش نامعتبر است.');
    const flows=[];
    for(const mode of modes){
      for(const stage of phases)for(const family of [4,6]){
        const s=S.initial();
        s.devices.find(d=>d.id==='phone').mode=mode;
        s.links.DSL.carrier=stage!=='outage';
        const decision=P.decide(s,{device:'phone',ip:'v'+family});
        const expectedWan=stage!=='outage'?'DSL':mode==='STRICT'?null:'FIBER';
        if(decision.wan!==expectedWan || decision.decision!==(expectedWan?'ALLOW':'DENY') ||
           decision.tunnel!==null || decision.applied!==false)throw new Error('خروجی V4 با قرارداد آزمایش تطبیق ندارد.');
        flows.push({phase:mode.toLowerCase()+'_'+stage,family,decision:decision.decision,wan:decision.wan,
          tunnel:decision.tunnel,action:expectedWan?'accept':'drop'});
      }
    }
    const selected=flows.filter(f=>f.phase.startsWith(input.mode.toLowerCase()+'_'));
    return {...input,flows:selected};
  }
  function observations(plan, evidence){
    if(!evidence || evidence.status!=='PASS' || evidence.exit!==0 || !Array.isArray(evidence.flows) ||
       evidence.flows.length!==12 || !Array.isArray(evidence.defaults) || evidence.defaults.length!==0)
      throw new TypeError('گزارش مهمان معتبر نیست.');
    const expected=['STRICT','PREFERRED'].flatMap(mode=>preview({schema:1,target:'openwrt-loopback-lab',mode}).flows);
    for(const [index,flow] of expected.entries()){
      const seen=evidence.flows[index];
      if(!seen || Object.keys(flow).some(key=>seen[key]!==flow[key]) ||
         seen.packets!==1 || !Number.isSafeInteger(seen.bytes) || seen.bytes<=0 ||
         seen.pingExit!==(flow.action==='accept'?0:1))
        throw new TypeError('نتیجهٔ ثبت‌شده با پیش‌نمایش سازگار نیست.');
    }
    return evidence.flows.filter(flow=>flow.phase.startsWith(plan.mode.toLowerCase()+'_'));
  }
  const api=Object.freeze({preview,observations});
  if(common)module.exports=api;else globalThis.PolicyPanel=api;
})();
