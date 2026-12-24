(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const e=document.createElement(tag); if(text!==undefined)e.textContent=text; if(cls)e.className=cls; return e;};
  const fa=n=>n.toLocaleString('fa-IR',{maximumFractionDigits:2});
  const names={fiber:'فیبر',dsl:'ADSL',cell:'سلولی',deny:'منع خروج',interrupt:'نیاز به اتصال تازه',conflict:'تعارض سیاست'};
  const phase={Sync:'انتظار PPP',Up:'آماده',Down:'قطع',Recovering:'در حال بازگشت',Degraded:'افت کیفیت'};
  const labelAction=v=>v.startsWith('vpn@')?'تونل روی '+names[v.slice(4)]:names[v];
  const check=(id,title,container,checked=false)=>{
    const l=el('label'),c=el('input');c.type='checkbox';c.id=id;c.checked=checked;l.append(c,title);container.append(l);
  };
  function error(message=''){$('error').hidden=!message;$('error').textContent=message;}
  const nav=document.querySelectorAll('nav button');
  for(const b of nav)b.onclick=()=>{
    for(const n of nav){$(n.dataset.page).hidden=b!==n;n.setAttribute('aria-pressed',String(n===b));}
    error();if(b.dataset.page==='capacity')capacity();
  };
  const links=['fiber','dsl','cell'];
  for(const [i,id] of links.entries()){
    const card=el('article'),bar=el('div',undefined,'bar'),hint=el('p');
    check(id,names[id],bar,true);bar.append(el('small',['FIBER','DSL','4G / 5G'][i]));
    hint.id=id+'Status';card.append(bar,hint);$('links').append(card);
  }
  for(const [id,title] of Object.entries({
    permit:'اجازهٔ مصرف سلولی',quota:'سهمیه باقی است',counter:'شمارنده معتبر',session:'نشست قبلی فیبر',
    vpn:'VPN اجباری',tunnel:'تونل سالم',dns:'DNS خصوصی اجباری',resolver:'DNS سالم',
    changed:'نسل تازهٔ سیاست',restricted:'منع گروه کاربر'
  })) check(id,title,$('controls'),Simulation.defaults[id]);
  let flow=1;
  function refresh(){
    const s={flow};
    for(const k of Object.keys(Simulation.defaults)){
      if(k!=='flow')s[k]=k==='profile'?$(k).value:k==='second'?$(k).valueAsNumber:$(k).checked;
    }
    const r=Simulation.run(s);
    for(const id of links){
      const card=$(id).closest('article');
      card.classList.toggle('selected',r.action.split('@').pop()===id);
      card.classList.toggle('off',!s[id]||id==='dsl'&&!r.dslReady||id==='cell'&&!r.cellReady);
      $(id+'Status').textContent=!s[id]?'قطع':id==='dsl'?phase[r.phase]:id==='fiber'?'آماده':
        !s.permit?'بدون مجوز':!s.counter?'شمارنده نامعتبر':!s.quota?'اتمام سهمیه':'آماده';
    }
    $('action').textContent=labelAction(r.action);$('reason').textContent=r.reason;
    $('route').textContent='قاعده '+r.rule+'  •  '+(r.removed.length?'مسیرهای حذف‌شده '+r.removed.map(k=>names[k]).join('، '):'فهرست حذف خالی است');
    $('time').textContent=fa(s.second)+' ثانیه · '+phase[r.phase];
    $('generation').textContent='نسل '+fa(r.generation);
    $('flow').textContent='جریان '+fa(flow);
    $('ticks').replaceChildren(...Array.from({length:20},(_,i)=>el('span',undefined,Simulation.run({...s,second:2*i}).phase+(i*2===s.second?' current':''))));
    $('clockNote').textContent=s.cold?'همگامی در مبدأ و آمادگی PPP پس از ۸ ثانیه فرض شده است.':
      'افت در ۲، قطع در ۶، آغاز ثبات در ۸ و بازگشت در ۳۸ ثانیه. نشست سالم فیبر می‌تواند باقی بماند.';
    $('log').prepend(el('li',fa(s.second)+' ثانیه · '+$('profile').selectedOptions[0].textContent+' · '+labelAction(r.action)+' — '+r.reason));
    if($('log').children.length>8)$('log').lastElementChild.remove();
  }
  $('network').oninput=refresh;
  $('next').onclick=()=>{flow++;$('session').checked=false;refresh();};
  for(const b of document.querySelectorAll('[data-second]'))b.onclick=()=>{$('second').value=b.dataset.second;refresh();};
  $('reset').onclick=()=>{
    for(const [k,v] of Object.entries(Simulation.defaults)){
      if(k==='flow')flow=v;else if(typeof v==='boolean')$(k).checked=v;else $(k).value=v;
    }
    $('log').replaceChildren();refresh();
  };
  refresh();

  const fields={rate:'نرخ پایه (Mbps)',rtt:'رفت و برگشت (ms)',queue:'صف (kB)',jitter:'نوسان (ms)',loss:'اتلاف (٪)',degradation:'افت نرخ (٪)'};
  for(const [i,k] of ['a','b'].entries()){
    const box=el('article'),values=i?[40,65,200,8,2,5]:[100,20,100,3,1,10];
    check(k+'up',i?'DSL فعال':'فیبر فعال',box,true);
    for(const [j,key] of Object.keys(fields).entries()){
      const l=el('label',fields[key],'bar'),input=el('input');
      input.id=k+key;input.type='number';input.min=0;input.max=j>3?100:1000000;input.step='any';input.value=values[j];
      l.append(input);box.append(l);
    }
    const summary=el('p');summary.id=k+'sum';box.append(summary);$('capacityLinks').append(box);
  }
  function capacity(){
    const number=id=>$(id).valueAsNumber;
    const link=k=>({up:$(k+'up').checked,...Object.fromEntries(Object.keys(fields).map(f=>[f,number(k+f)]))});
    $('rates').replaceChildren();$('asum').textContent=$('bsum').textContent='';error();
    try{
      const data=Capacity.simulate({a:link('a'),b:link('b'),peer:number('peer'),flows:number('flows'),compatible:$('compatible').checked});
      for(const [name,value] of [['تک‌جریان عادی',data.single],['مجموع چند جریان',data.multi],['کران نظری تجمیع',data.bound]]){
        const card=el('article',name);card.append(el('b',value===null?'بدون همتا':fa(value)));$('rates').append(card);
      }
      data.links.forEach((v,i)=>{$(i?'bsum':'asum').textContent=fa(v.flows)+' جریان · سهم '+fa(v.multi)+' Mbps · '+(v.delayMs===null?'بدون نرخ مؤثر':'تأخیر '+fa(v.delayMs)+' ms');});
    }catch{error('تعداد جریان باید صحیح و بین ۱ تا ۱۰هزار باشد. درصدها از صفر تا صد و سایر مقادیر از صفر تا یک میلیون مجازند.');}
  }
  $('capacity').oninput=capacity;
  const {profile,states}=D5H;
  $('historical').textContent=profile.historical;$('bands').textContent=profile.bands;
  for(const entry of profile.metrics){
    const row=el('div',entry.name),value=el('b',entry.display);value.dir='ltr';row.append(value);$('metrics').append(row);
  }
  function rowFor(c,detail){
    const row=el('div',undefined,'row');row.id=c.id;
    row.append(el('strong',c.feature+'  '),el('bdi',detail),el('p',c.note));return row;
  }
  for(const c of profile.capabilities)$('menus').append(rowFor(c,c.id+' · '+c.kind+' · '+c.ref));

  const samples=D5H.pair(),manual=D5H.pair(),versions=[0,0],busy=[false,false];
  let store=manual;
  function diff(){
    $('save').disabled=true;$('diff').replaceChildren();$('count').textContent='در انتظار دو فایل';
    for(const i of [0,1])$('state'+i).textContent=busy[i]?'در حال بررسی':store===samples?'نمونهٔ مصنوعی '+fa(i+1):
      store.get(i)?'فایل معتبر · منشأ و مشاهده تأیید نشده':'انتخاب نشده';
    if(busy.some(Boolean))return;
    if(!store.get(0)||!store.get(1))return;
    const {rows}=store.diff();$('save').disabled=false;$('diff').replaceChildren();
    $('count').textContent=fa(rows.length)+' تغییر در وضعیت نمایش';
    for(const c of rows){
      const row=el('div',undefined,'row');
      row.append(el('strong',c.feature),el('p','اول «'+states[c.left]+'»  •  دوم «'+states[c.right]+'»'));
      $('diff').append(row);
    }
  }
  for(const i of [0,1]){
    const picker=$('file'+i);
    picker.onchange=async()=>{
      const file=picker.files[0];if(!file)return;
      const v=++versions[i];picker.value='';error();
      busy[i]=true;diff();
      try{
        if(file.size>D5H.maxBytes)throw new Error('حداکثر حجم ورودی ۶۴ کیبی‌بایت است.');
        let text;
        try{text=await file.text();}catch{throw new Error('خواندن فایل ممکن نشد.');}
        if(v!==versions[i])return;
        manual.put(i,text);store=manual;
      }catch(e){if(v===versions[i])error(e.message+' دادهٔ معتبر قبلی حفظ شد.');}
      finally{if(v===versions[i]){busy[i]=false;diff();}}
    };
  }
  $('sample').onclick=()=>{
    error();store=samples;
    for(const i of [0,1]){
      versions[i]++;busy[i]=false;
      const selected=i?{1:'seen',2:'seen',3:'uncertain',14:'seen',16:'uncertain'}:{1:'seen',2:'seen',3:'seen',16:'not_seen_in_view'};
      store.put(i,JSON.stringify({schema:1,source:'owner-manual',verifiedOnDevice:false,exportedAt:new Date(Date.UTC(2000,0,i+1)).toISOString(),
        rows:profile.capabilities.map(({id,feature},j)=>({id,feature,visibility:selected[j+1]||'unreviewed',effective:'UNKNOWN'}))}));
    }
    diff();
  };
  $('save').onclick=()=>{
    if(busy.some(Boolean))return;
    const report={...store.diff(),source:store===samples?'synthetic':'unverified-inputs'};
    const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    a.download='HomeNet_diff.json';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  };
})();
