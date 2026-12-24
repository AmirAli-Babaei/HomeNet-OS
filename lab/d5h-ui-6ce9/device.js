(() => {
  'use strict';
  const labels = typeof module === 'undefined' ? globalThis.D5HLabels : require('./catalog.js');
  const states = Object.freeze({unreviewed:'بررسی نشده',seen:'دیده شد',not_seen_in_view:'در این نما دیده نشد',uncertain:'نامطمئن'});
  const maxBytes = 65536;
  const check = (v,m) => { if (!v) throw new Error(m); };
  function exact(obj,keys) {
    check(obj && Object.getPrototypeOf(obj)===Object.prototype &&
      Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k)), 'کلید اضافی یا ناقص است.');
  }
  function parse(text) {
    check(typeof text==='string' && text.length<=maxBytes && new TextEncoder().encode(text).length<=maxBytes,'حداکثر حجم ورودی ۶۴ کیبی‌بایت است.');
    let data;
    try { data=JSON.parse(text); } catch {throw new Error('ساختار JSON خوانا نیست.');}
    exact(data,['schema','source','exportedAt','verifiedOnDevice','rows']);
    check(data.schema===1,'فقط نسخهٔ یک پذیرفته می‌شود.');
    check(data.source==='owner-manual' && data.verifiedOnDevice===false,'منشأ یا وضعیت تأیید نامعتبر است.');
    const t=data.exportedAt;
    check(typeof t==='string' && t.length===24 && Number.isFinite(Date.parse(t)) && new Date(t).toISOString()===t,'زمان خروجی نامعتبر است.');
    check(Array.isArray(data.rows) && data.rows.length===labels.length,'دقیقاً ۳۳ ردیف لازم است.');
    const result = Object.create(null);
    for(const row of data.rows){
      exact(row,['id','feature','visibility','effective']);
      const item=labels.find(x=>x.id===row.id);
      check(item && row.feature===item.feature,'شناسه یا عنوان با فهرست داخلی سازگار نیست.');
      check(!Object.hasOwn(result,row.id),'شناسه تکراری است.');
      check(typeof row.visibility==='string' && Object.hasOwn(states,row.visibility),'وضعیت نمایش نامعتبر است.');
      check(row.effective==='UNKNOWN','اثر باید نامعلوم بماند.');
      result[row.id]=row.visibility;
    }
    // Count member delimiters outside strings, including keys overwritten during parsing.
    const members=text.replace(/"(?:\\.|[^"\\])*"/g,'').split(':').length-1;
    check(members===5+labels.length*4,'کلید تکراری است.');
    return Object.freeze(result);
  }
  function pair(){
    const slots=[null,null];
    return Object.freeze({
      put(i,text){check(i===0||i===1,'جایگاه نامعتبر است.'); slots[i]=parse(text);},
      get(i){return slots[i];},
      diff(){
        const [left,right]=slots;
        check(left&&right,'دو فایل لازم است.');
        return {schema:'homenet-diff-1',verifiedOnDevice:false,rows:labels.filter(x=>left[x.id]!==right[x.id])
          .map(({id,feature})=>({id,feature,left:left[id],right:right[id],effective:'UNKNOWN'}))};
      }
    });
  }
  function reading(value,unit,ageSeconds=0) {
    if(value===undefined) return 'نامعلوم';
    if(value===null) return 'بدون داده';
    check(Number.isFinite(value)&&Number.isFinite(ageSeconds)&&ageSeconds>=0,'سن یا مقدار نمونه نامعتبر است.');
    return value+' '+unit+(ageSeconds>60?' • کهنه':'');
  }
  const metrics = [
    ['RSRP',-96,'dBm'],['RSRQ',-11,'dB'],['SINR',17,'dB'],['RSSI',null,'dBm'],
    ['CPU',0,'%'],['RAM',58,'%'],['دمای برد',42,'°C',90],['فضای ذخیره',undefined,'%'],['زمان روشن بودن',7200,'s']
  ];
  const profile=Object.freeze({
    model:'D5H-EA62',historicalBrand:'Etisalat',historical:'130.4249.401.051',
    current:'UNKNOWN',pcb:'UNKNOWN',bands:'F339 • n78, B1/B3/B5/B7/B42   |   F359 • n78, B3/B7',
    metrics:Object.freeze(metrics.map(([name,v,u,s])=>Object.freeze({name,display:reading(v,u,s)}))),
    capabilities:Object.freeze(labels.map(x=>Object.freeze({...x,displayed:'UNKNOWN',effective:'UNKNOWN',persistence:'UNKNOWN'})))
  });
  const api=Object.freeze({profile,states,parse,pair,maxBytes,reading});
  if(typeof module==='undefined') globalThis.D5H=api; else module.exports=api;
})();
