// Hypothetical full-load capacity. Independent of operational routing permission.
(() => {
  'use strict';
  const Numeric=typeof module==='undefined'?globalThis.Numeric:require('./contract.js');
  const sets=[['FIBER'],['DSL'],['CELLULAR'],['FIBER','CELLULAR'],['FIBER','DSL'],['CELLULAR','DSL'],['FIBER','CELLULAR','DSL']];
  function defaults(){return {cpu:1600,lan:1500,destination:Numeric.MAX,peer:1400,shared:1500,overhead:5,compatible:true,flows:16,reorder:0.1};}
  const record=o=>o && typeof o==='object' && Object.getPrototypeOf(o)===Object.prototype;
  const check=v=>{if(!v)throw new TypeError('ظرفیت، تأخیر یا پارامتر همتا نامعتبر است.');};
  function valid(n,max){check(Numeric.amount(n,max));}
  const limiting=(limits,ceiling)=>limits.filter(([,rate])=>rate===ceiling).map(([name])=>name).join('، ');
  function compare(links,o=defaults()){
    const schema=defaults();
    check(record(o)&&record(links)&&Object.keys(links).length===3&&
      Object.keys(o).every(k=>Object.hasOwn(schema,k))&&typeof o.compatible==='boolean');
    // V3 callers can omit destination. An explicitly malformed value is invalid.
    const destination=Object.hasOwn(o,'destination')?o.destination:schema.destination;
    valid(destination);
    for(const k of ['cpu','lan','peer','shared'])valid(o[k]);
    valid(o.overhead,100);valid(o.reorder,10);
    check(Numeric.integer(o.flows,10000)&&o.flows>0);
    for(const id of sets[6]){
      const l=links[id];check(record(l));
      for(const k of ['down','up','rtt','jitter','cost'])valid(l[k]);
      valid(l.loss,100);
      check([l.enabled,l.carrier,l.ppp,l.gateway].every(v=>typeof v==='boolean')&&
        (typeof l.internet==='boolean'||l.internet===null));
    }
    function available(l){return l.enabled&&l.carrier&&l.ppp&&l.gateway&&l.internet===true&&l.loss<100;}
    function direction(ids,dir){
      const paths=ids.map(id=>({id,link:links[id]})).filter(p=>available(p.link)&&p.link[dir]>0)
        .map(({id,link})=>({id,rate:link[dir]*(1-link.loss/100),delay:link.rtt+link.jitter}))
        .sort((a,b)=>b.rate-a.rate||a.delay-b.delay);
      const sum=paths.reduce((sum,p)=>sum+p.rate,0);
      const limits=[['مسیرها',sum],['پردازش',o.cpu],['شبکهٔ محلی',o.lan],['گلوگاه مشترک',o.shared],['مقصد',destination]];
      const direct=Math.min(...limits.map(x=>x[1]));
      const directBottleneck=limiting(limits,direct);
      const single=Math.min(direct,paths[0]?.rate??0);
      // One saturated connection per participating path is an optimistic upper limit.
      const multi=Math.min(direct,paths.slice(0,o.flows).reduce((s,p)=>s+p.rate,0));
      // The peer can carry ordinary traffic even if it cannot aggregate paths.
      const viaPeerSingle=Math.min(single,o.peer),viaPeerMulti=Math.min(multi,o.peer);
      const ceiling=Math.min(direct,o.peer);
      const bottleneck=limiting([...limits,['همتا',o.peer]],ceiling);
      const eligible=o.compatible&&paths.length>=2&&ceiling>0;
      const delays=paths.map(p=>p.delay);
      const spread=paths.length?Math.max(...delays)-Math.min(...delays):0;
      const penalty=Math.min(100,spread*o.reorder);
      const bound=eligible?ceiling:null;
      const estimate=eligible?ceiling*(1-o.overhead/100)*(1-penalty/100):null;
      const contributions=Object.fromEntries(paths.map(p=>[p.id,eligible?estimate*(p.rate/sum):null]));
      // Identical useful data must fit on every path and is counted once.
      const redundancy=eligible?Math.min(paths.at(-1).rate,o.lan,destination,o.peer/paths.length,
        o.shared/paths.length,o.cpu/paths.length)*(1-o.overhead/100):0;
      return {single,multi,viaPeerSingle,viaPeerMulti,directBottleneck,
        bound,estimate,redundancy,contributions,bottleneck,penalty,measured:null};
    }
    return sets.map(ids=>{
      const cell=links.CELLULAR,active=ids.includes('CELLULAR')&&available(cell);
      const costs=[1,10,60].map(minutes=>{
        const factor=active?minutes*60/8000:0;
        const downGB=cell.down*factor,upGB=cell.up*factor,gb=downGB+upGB;
        return {minutes,downGB,upGB,gb,cost:gb*cell.cost};
      });
      return {ids:[...ids],down:direction(ids,'down'),up:direction(ids,'up'),costs,applied:false};
    });
  }
  const api=Object.freeze({compare,defaults});
  if(typeof module==='undefined')globalThis.Capacity=api;else module.exports=api;
})();
