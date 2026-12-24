// Fluid allocation in a synthetic time window. Mbps, decimal MB. No OS queues.
(() => {
  'use strict';
  const Numeric=typeof module==='undefined'?globalThis.Numeric:require('./contract.js');
  const wans=['FIBER','DSL','CELLULAR'];
  const dirs=['down','up'];
  const record=o=>o && typeof o==='object' && Object.getPrototypeOf(o)===Object.prototype;
  const list=a=>Array.isArray(a)&&!a.includes(undefined);
  const own=(o,k)=>Object.hasOwn(o,k);
  function check(v){if(!v)throw new TypeError('ورودی تخصیص پهنای باند نامعتبر است.');}
  function number(n,max){check(Numeric.amount(n,max));}
  function integer(n,max){check(Numeric.integer(n,max));return n;}
  function checkRates(o){check(record(o));dirs.forEach(k=>number(o[k]));}
  const name=s=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(s)&&!(s in Object.prototype);
  function validate(x){
    check(record(x)&&record(x.links)&&record(x.groups)&&list(x.devices)&&list(x.flows));
    check(x.devices.length<=Numeric.DEVICES && x.flows.length<=2048 && integer(x.seconds,86400)>0);
    integer(x.hour,23);
    check(Object.keys(x.links).length===3);
    for(const id of wans){
      const l=x.links[id];checkRates(l);number(l.util,100);number(l.quota,Numeric.QUOTA);number(l.loss,100);
      check([l.enabled,l.carrier,l.gateway,l.ppp].every(v=>typeof v==='boolean'));
      check(typeof l.internet==='boolean'||l.internet===null);
    }
    const devices=new Map();
    for(const d of x.devices){
      checkRates(d);
      check(name(d.id)&&name(d.group)&&!devices.has(d.id)&&typeof d.internet==='boolean');
      integer(d.start,23);integer(d.end,24);integer(d.priority);
      number(d.daily,Numeric.QUOTA);number(d.monthly,Numeric.QUOTA);
      if(own(d,'burstSeconds')) integer(d.burstSeconds,3600);
      for(const suffix of ['Down','Up']){
        const cap=d[suffix.toLowerCase()];
        for(const prefix of ['min','rate','burst'])if(own(d,prefix+suffix))number(d[prefix+suffix],cap);
        const rate=d['rate'+suffix]??cap;
        check((d['min'+suffix]??0)<=rate && (d['burst'+suffix]??cap)>=rate);
      }
      devices.set(d.id,d);
    }
    for(const layer of [x.groups,x.intrinsic??{}])for(const [key,g] of Object.entries(layer)){
      checkRates(g);check(name(key)&&typeof g.shared==='boolean');
    }
    for(const flow of x.flows){
      checkRates(flow);check(devices.has(flow.device)&&wans.includes(flow.wan));
    }
    return devices;
  }

  // Every unit of a flow consumes its own demand, WAN capacity, host ceiling,
  // optional shared pool and both byte budgets. Never duplicate a cap per WAN.
  function allocate(x){
    const hosts=validate(x);
    const buckets=new Map(),output=x.flows.map(({device,wan})=>({device,wan,down:0,up:0}));
    const totals=Object.fromEntries([...hosts.keys()].map(id=>[id,{down:0,up:0}]));
    const cells=[],warnings=new Set();
    function pool(key,limit){
      if(!buckets.has(key))buckets.set(key,{remaining:limit});
      return buckets.get(key);
    }
    for(const [index,f] of x.flows.entries()){
      const d=hosts.get(f.device),l=x.links[f.wan];
      const limits=[x.intrinsic?.[d.group],x.groups[d.group]];
      const active=d.start<=d.end? x.hour>=d.start&&x.hour<d.end : x.hour>=d.start||x.hour<d.end;
      const available=l.enabled&&l.carrier&&l.gateway&&l.ppp&&l.internet&&l.loss<100;
      if(!d.internet||!active||!available)continue;
      for(const dir of dirs){
        const suffix=dir==='down'?'Down':'Up';
        const base=d['rate'+suffix]??d[dir],burst=d['burst'+suffix]??base;
        const avg=base+(burst-base)*Math.min(1,(d.burstSeconds??0)/x.seconds);
        const hard=Math.min(d[dir],avg,...limits.map(g=>g&&!g.shared?g[dir]:Infinity));
        const min=d['min'+suffix]??0;
        const key=d.id+':'+dir;
        const constraints=[
          {remaining:f[dir]},
          pool('wan:'+f.wan+':'+dir,l[dir]*(1-l.util/100)),
          pool('host:'+key,hard),
          pool('quota:'+d.id,8*Math.min(d.daily,d.monthly)/x.seconds),
          pool('budget:'+f.wan,8*l.quota/x.seconds)
        ];
        limits.forEach((g,i)=>{if(g?.shared)constraints.push(pool('group:'+i+':'+d.group+':'+dir,g[dir]));});
        cells.push({index,key,dir,d,min,constraints,reserve:pool('min:'+key,min)});
      }
    }
    // Weighted progressive filling. A host splits its weight among its active
    // flows. A second connection cannot give the host a second share.
    function fill(reserving){
      const active=cells.map(c=>({...c,limits:reserving?[...c.constraints,c.reserve]:c.constraints}));
      while(true){
        const live=active.filter(c=>c.limits.every(b=>b.remaining>1e-10));
        if(!live.length)return;
        const counts=new Map(),rates=new Map();
        for(const c of live)counts.set(c.key,(counts.get(c.key)||0)+1);
        for(const c of live){
          c.weight=1/(counts.get(c.key)*(reserving?1:Math.max(1,c.d.priority)));
          for(const b of c.limits)rates.set(b,(rates.get(b)||0)+c.weight);
        }
        let step=Infinity,first;
        for(const [b,r] of rates)if(b.remaining/r<step){step=b.remaining/r;first=b;}
        for(const c of live){
          const delta=step*c.weight;
          output[c.index][c.dir]+=delta;
          totals[c.d.id][c.dir]+=delta;
        }
        for(const [b,r] of rates)b.remaining=Math.max(0,b.remaining-step*r);
        first.remaining=0;
      }
    }
    fill(true);
    for(const c of cells)if(c.reserve.remaining>1e-8 && c.constraints[0].remaining>1e-8)
      warnings.add(c.key+' • حداقل سهم با منابع فعلی تأمین نمی‌شود.');
    fill(false);
    return {devices:totals,flows:output,warnings:[...warnings],applied:false};
  }

  // Public safety boundary for demand that has not already been routed.
  function plan(state,requests,groups={},seconds=60){
    const policy=typeof module==='undefined'?globalThis.Policy:require('./policy.js');
    check(list(requests)&&requests.length<=2048);
    if(!requests.length)policy.validate(state); // Otherwise decide validates the snapshot per request.
    const flows=[],decisions=[];
    for(const entry of requests){
      checkRates(entry);
      const result=policy.decide(state,entry.request);
      decisions.push(result);
      if(result.decision==='ALLOW')flows.push({device:entry.request.device,wan:result.wan,down:entry.down,up:entry.up});
    }
    const {links,devices,hour}=state;
    const intrinsic=Object.fromEntries(Object.entries(state.groups)
      .filter(([,g])=>own(g,'down')||own(g,'up'))
      .map(([id,g])=>[id,{down:g.down??Numeric.MAX,up:g.up??Numeric.MAX,shared:g.shared??true}]));
    return {...allocate({links,devices,groups,intrinsic,flows,hour,seconds}),decisions};
  }
  const api=Object.freeze({allocate,plan});
  if(typeof module==='undefined')globalThis.Bandwidth=api;else module.exports=api;
})();
