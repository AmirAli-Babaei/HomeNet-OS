// Synthetic fluid accounting. Times are integer seconds, balances decimal MB.
(() => {
  'use strict';
  const browser = typeof module === 'undefined';
  const {plan} = browser ? globalThis.Bandwidth : require('./bandwidth.js');
  const Policy = browser ? globalThis.Policy : require('./policy.js');
  const Samples = browser ? globalThis.Samples : require('./sample.js');
  const Numeric = browser ? globalThis.Numeric : require('./contract.js');
  const wans = ['FIBER','DSL','CELLULAR'];
  const dirs = ['down','up'];
  const two = n => String(n).padStart(2,'0');
  const stamp = s => 'ماه '+s.month+' روز '+s.day+' · '+[s.hour,s.minute,s.second].map(two).join(':')+
    (s.clockOK ? '' : ' (ساعت نامعتبر)');
  const fmt = mb => Number(mb.toFixed(8)).toString();
  const balances = d => fmt(d.daily)+' / '+fmt(d.monthly);

  function scenario(key) {
    if (!['C24','A05','STALE'].includes(key)) throw new TypeError('سناریوی نامعتبر');
    const state = Samples.initial();
    if (key==='A05') {
      state.minute=59;
      state.second=30;
      state.devices[0].end=13;
    } else {
      state.cellAllowed=true;
      state.links.FIBER.enabled=false;
      state.links.CELLULAR.quotaLimit=state.links.CELLULAR.quota=key==='C24'?5:100;
    }
    const requests=[{request:{device:'laptop'},down:key==='C24'?50:8,up:key==='C24'?10:0}];
    return {state,requests};
  }

  // Called exactly once per non-overlapping interval. Midnight advances the
  // simulated 30-day calendar only. Invalid wall time freezes that calendar.
  function tick(s,seconds) {
    s.now+=seconds;
    if (!s.clockOK) return;
    const t=s.hour*3600+s.minute*60+s.second+seconds;
    s.hour=Math.floor(t/3600)%24;
    s.minute=Math.floor(t/60)%60;
    s.second=t%60;
    if (t>=86400 && ++s.day>30) {
      s.day=1;
      s.month++;
    }
  }

  function row(id,name,before) {
    return {id,name,before,downBytes:0,upBytes:0,downCost:0,upCost:0,
      routes:new Set(),reasons:new Set()};
  }
  function finish(r,after,seconds) {
    const {routes,reasons,...totals}=r;
    return {...totals,after,cost:r.downCost+r.upCost,downMbps:r.downBytes*8e-6/seconds,
      upMbps:r.upBytes*8e-6/seconds,route:[...routes].join(' ← ')||'—',
      reason:[...reasons].join(' • ') || (routes.size?'پایان بازه':'بدون تقاضا')};
  }
  const spent = f => (f.down+f.up)/8;
  // Keep the same subtraction order across partitions. Carry low bits lost
  // on large balances. Only discard dust below half a byte AND 1 ppm of a tick.
  function debit(obj,key,rate,ticks) {
    if (!rate) return;
    let balance=obj[key], carry=obj[key+'Carry']??0;
    const dust=Math.min(5e-7,rate/1e6);
    for (let i=0;i<ticks;i++) {
      const delta=rate-carry;
      const after=balance-delta;
      if (after<=dust) {
        balance=carry=0;
        break;
      }
      const rounded=balance-after;
      carry=(balance-(after+rounded))+(rounded-delta);
      balance=after;
    }
    obj[key]=balance;
    if (carry) obj[key+'Carry']=carry;
    else delete obj[key+'Carry'];
  }

  // Plan the next second and extend only through identical full ticks.
  // A final fractional quota, a path change or a new schedule forces replanning.
  function interval(s,result,left) {
    let n=s.clockOK ? Math.min(left,3600-s.minute*60-s.second) : left;
    const perWan={FIBER:0,DSL:0,CELLULAR:0};
    for (const f of result.flows) perWan[f.wan]+=spent(f);
    for (const wan of wans) {
      const l=s.links[wan];
      if (perWan[wan]) n=Math.min(n,Math.floor(l.quota/perWan[wan]));
      if (l.lastOK!==null) {
        const change=l.lastOK>s.now ? l.lastOK : l.lastOK+(l.maxAge??Infinity)+1;
        if (change>s.now) n=Math.min(n,change-s.now);
      }
    }
    for (const d of s.devices) {
      const mb=spent(result.devices[d.id]);
      if (mb) n=Math.min(n,Math.floor(Math.min(d.daily,d.monthly)/mb),d.burstSeconds||Infinity);
    }
    return Math.max(1,n);
  }

  function windowStep(state,requests,seconds,groups={}) {
    Policy.validate(state);
    if (!Numeric.integer(seconds,3600) || !seconds || !Number.isSafeInteger(state.now+seconds))
      throw new TypeError('بازهٔ آزمایش نامعتبر است.');
    const next=structuredClone(state);
    const clients=new Map(next.devices.map(d=>[d.id,row(d.id,d.name,balances(d))]));
    const lines=Object.fromEntries(wans.map(id=>[id,row(id,id,fmt(next.links[id].quota))]));
    const warnings=new Set(), totals=new Map(), segments=[];
    let decisions, left=seconds;
    while (left>0) {
      const result=plan(next,requests,groups,1);
      const n=interval(next,result,left);
      decisions??=result.decisions;
      segments.push({start:next.now,seconds:n,decisions:result.decisions});
      for (const warning of result.warnings) warnings.add(warning);
      let index=0;
      for (const [i,r] of result.decisions.entries()) {
        const device=clients.get(requests[i].request.device);
        if (r.decision!=='ALLOW') {
          device?.reasons.add(r.reason);
          for (const item of r.rejected) {
            for (const reason of item.reasons) lines[item.wan].reasons.add(reason);
          }
          continue;
        }
        const f=result.flows[index++], line=lines[f.wan], key=i+':'+f.wan;
        if (!totals.has(key)) totals.set(key,{device:f.device,wan:f.wan,down:0,up:0});
        device.routes.add(f.wan+(r.tunnel?' / '+r.tunnel:''));
        line.routes.add(f.device+(r.tunnel?' / '+r.tunnel:''));
        if (!spent(f)) {
          device.reasons.add('تقاضا یا سهم قابل تخصیص صفر است');
          line.reasons.add('تقاضا یا سهم قابل تخصیص صفر است');
        }
        for (const dir of dirs) {
          totals.get(key)[dir]+=f[dir]*n;
          const bytes=f[dir]*125000*n;
          const cost=bytes/1e9*next.links[f.wan].cost;
          for (const target of [device,line]) {
            target[dir+'Bytes']+=bytes;
            target[dir+'Cost']+=cost;
          }
        }
      }
      for (const d of next.devices) {
        const mb=spent(result.devices[d.id]);
        debit(d,'daily',mb,n);
        debit(d,'monthly',mb,n);
        if (mb && d.burstSeconds) d.burstSeconds=Math.max(0,d.burstSeconds-n);
        if (mb && (!d.daily || !d.monthly)) clients.get(d.id).reasons.add('پایان سهمیهٔ دستگاه');
      }
      const usage={FIBER:0,DSL:0,CELLULAR:0};
      for (const f of result.flows) usage[f.wan]+=spent(f);
      for (const id of wans) {
        const l=next.links[id];
        debit(l,'quota',usage[id],n);
        if (usage[id] && !l.quota) {
          lines[id].reasons.add('پایان سهمیهٔ مسیر');
          for (const f of result.flows) if (f.wan===id) clients.get(f.device).reasons.add('پایان سهمیهٔ '+id);
        }
      }
      tick(next,n);
      left-=n;
    }
    next.runtimeVersion++;
    Policy.validate(next);
    const devices=next.devices.map(d=>finish(clients.get(d.id),balances(d),seconds));
    const links=wans.map(id=>finish(lines[id],fmt(next.links[id].quota),seconds));
    const used=Object.fromEntries(links.map(l=>[l.id,(l.downBytes+l.upBytes)/1e6]));
    const entry={start:stamp(state),end:stamp(next),seconds,devices,wans:links,
      local:Policy.decide(next,{device:'laptop',destination:'printer'}).decision,applied:false};
    return {next,used,entry,segments,decisions,cellCost:used.CELLULAR*state.links.CELLULAR.cost/1000,
      devices:Object.fromEntries(devices.map(d=>[d.id,{down:d.downMbps,up:d.upMbps}])),
      flows:[...totals.values()].map(f=>({...f,down:f.down/seconds,up:f.up/seconds})),
      warnings:[...warnings],applied:false};
  }

  // Each observation is a synthetic continuity event, not an actual packet.
  // Only an already-warm alternate path with the same peer can preserve the session.
  function continuity({peers,paths,previous,atMs,detectMs,maxPauseMs}){
    const valid=s=>typeof s==='string'&&s.trim().length>0;
    if(!Array.isArray(peers)||!Array.isArray(paths)||!previous||
      !valid(previous.wan)||!valid(previous.peer)||
      ![atMs,detectMs,maxPauseMs].every(n=>Number.isSafeInteger(n)&&n>=0)||
      peers.includes(undefined)||paths.includes(undefined)||
      !peers.every(p=>p&&valid(p.id)&&typeof p.allowed==='boolean'&&typeof p.up==='boolean')||
      !paths.every(p=>p&&valid(p.wan)&&typeof p.allowed==='boolean'&&typeof p.up==='boolean'&&
        typeof p.warm==='boolean'&&Number.isSafeInteger(p.rtt)&&p.rtt>=0)||
      new Set(peers.map(p=>p.id)).size!==peers.length||new Set(paths.map(p=>p.wan)).size!==paths.length)
      throw new TypeError('رویداد پیوستگی نامعتبر است.');
    const wan=paths.filter(p=>p.up&&p.allowed);
    const peer=peers.filter(p=>p.up&&p.allowed);
    const out={healthy:wan.map(p=>p.wan),applied:false,peer:null,wan:null,pauseMs:null,firstMs:null,
      survived:false,reconnect:false,measured:null};
    if(!wan.length||!peer.length)return {...out,decision:'DENY',reason:wan.length?'PEER':'WAN'};
    const p=peer.find(t=>t.id===previous.peer)||peer[0];
    const l=wan.find(t=>t.wan===previous.wan)||wan.find(t=>t.warm)||wan[0];
    const same=p.id===previous.peer,unchanged=same&&l.wan===previous.wan;
    const pauseMs=unchanged?0:detectMs+l.rtt;
    if(!Number.isSafeInteger(atMs+pauseMs))throw new RangeError('زمان خارج از محدوده است.');
    const survived=unchanged||(same&&l.warm&&pauseMs<=maxPauseMs);
    return {...out,decision:'PEER',wan:l.wan,peer:p.id,pauseMs,firstMs:atMs+pauseMs,survived,reconnect:!survived};
  }
  const api=Object.freeze({scenario,windowStep,continuity});
  if (browser) globalThis.Experiment=api;
  else module.exports=api;
})();
