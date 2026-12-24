// Local, in-memory projections of the synthetic engine. No device or storage adapters.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const num = n => n == null ? '—' : n.toLocaleString('fa-IR', { maximumFractionDigits: 3 });
  const units = (n, unit = 'Mbps') => `<bdi dir="ltr">${num(n)} <small>${unit}</small></bdi>`;
  const paths = {
    time:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
    dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    links:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2c-6 5-6 15 0 20 6-5 6-15 0-20',
    multi:'M3 5h4q3 0 5 7t5 7h4m-3-3 3 3-3 3M3 19h4q2 0 3-3m4-8q1-3 3-3h4m-3-3 3 3-3 3',
    routing:'M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0H16a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h8m6 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    devices:'M12 17H3V4h18v4M5 21h7m-3-4v4m6-10h7v10h-7z',
    vpn:'M12 2 3 6v5q1 7 9 11 8-4 9-11V6Z M8 12l3 3 5-6',
    bandwidth:'M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6M6 13h1m1-5 1 1m3-4v1',
    bonding:'M2 4h3q2 0 5 4t5 4h7M2 20h3q2 0 5-4t5-4M2 12h20m-4-4 4 4-4 4',
    diagnostics:'M2 12h5l3-9 4 18 3-9h5', tests:'M9 5H5v17h14V5h-4 M9 2h6v5H9z M8 14l3 3 5-6',
    menu:'M3 6h18M3 12h18M3 18h18',close:'M5 5l14 14M5 19 19 5',left:'M21 12H3m7-7-7 7 7 7',
    reset:'M3 12a9 9 0 1 0 3-7L3 8m0-6v6h6',sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
    moon:'M20 15a9 9 0 0 1-11-12 9.5 9.5 0 1 0 11 12Z',
    FIBER:'M2 12h5q3 0 5-4t6-4m0 16q-4 0-6-4t-5-4h11m3-8h.1m0 8h.1m0 8h.1',
    DSL:'M4 3h16v13h-4v4H8v-4H4zM8 6v4m4-4v4m4-4v4',
    CELLULAR:'M4 20v-3m5 3v-8m5 8V7m5 13V2',
    phone:'M6 2h12v20H6z M11 18h2',desktop:'M2 4h20v13H2z M12 17v4M8 21h8',
    laptop:'M4 16V4h16v12M2 16h20l-1 4H3z',
    console:'M8 6h8q4 0 5 6l1 5q0 4-4 2l-4-4h-4l-4 4q-4 2-4-2l1-5q1-6 5-6 M6 11h4m-2-2v4m7-2h.1m2-2h.1',
    printer:'M6 8V3h12v5M6 17H2V8h20v9h-4m-12-3h12v7H6z',tv:'M2 4h20v14H2zM8 21h8',
    iot:'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
    guest:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q0-7 8-7t8 7',
    down:'M12 3v18m-6-6 6 6 6-6',up:'M12 21V3M6 9l6-6 6 6',play:'M6 3l14 9-14 9z',
    router:'M2 13h20v7H2z M6 16.5h.2m3 0h.2M5 13V5m14 8V5M9 8q3-3 6 0M7 5q5-5 10 0'
  };
  const icon = key => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
  const pages = {
    dashboard:['نمای کلی', 'نمای کلی شبکه', 'انتخاب مسیر برای یک جریان با داده‌های ساختگی'],
    links:['لینک‌های اینترنت', 'لینک‌های اینترنت', 'سلامت، کیفیت و ظرفیت هر مسیر را جداگانه تغییر دهید.'],
    multi:['مدیریت چند مسیر', 'توزیع جریان‌ها • Multi-WAN', 'هر جریان فقط یک مسیر دارد. وزن‌ها سهم تعداد جریان را تغییر می‌دهند.'],
    routing:['مسیریابی هوشمند', 'مسیریابی هوشمند', 'درخواست نمونه را تغییر دهید و دلیل پذیرش یا رد هر مسیر را ببینید.'],
    devices:['مدیریت دستگاه‌ها', 'مدیریت دستگاه‌ها', 'مجوز دستگاه و گروه هم‌زمان بررسی می‌شوند.'],
    vpn:['تونل‌ها و VPN', 'تونل‌ها و VPN', 'مسیر خروج، خانوادهٔ نشانی و DNS تونل را مستقل بررسی کنید.'],
    bandwidth:['پهنای باند', 'تخصیص پهنای باند', 'نرخ‌ها تخصیص مدل‌اند. هیچ ترافیکی ارسال یا اندازه‌گیری نمی‌شود.'],
    bonding:['تجمیع لینک‌ها', 'تجمیع لینک‌ها • Bonding', 'مقایسهٔ فرضی هفت ترکیب، مستقل از مجوز مصرف کاربران'],
    time:['آزمایش زمان و مصرف', 'آزمایش زمان و مصرف', 'وضعیت با دیگر صفحه‌ها مشترک است. ساعت مجازی فقط با فرمان شما پیش می‌رود.'],
    diagnostics:['عیب‌یابی', 'عیب‌یابی آزمایشگاهی', 'نمونه‌های سلامت و فراداده کاملاً ساختگی‌اند. هیچ فایل یا تجهیزی خوانده نمی‌شود.'],
    tests:['نتایج آزمون', 'نتایج آزمون', 'بررسی محلی توابع با ورودی‌های مستقل از تنظیمات این صفحه']
  };
  const names = { FIBER:'فیبر نوری', DSL:'DSL', CELLULAR:'5G' };
  const wans = Object.keys(names);
  const groups = { home:'خانه', guest:'مهمان', iot:'اشیای هوشمند' };
  const vpns = { AUTO:'خودکار', DIRECT:'فقط مستقیم', PREFERRED:'ترجیح تونل', REQUIRED:'تونل اجباری', GROUP:'گروه تونل', T1:'فقط T1', T2:'فقط T2' };
  const modes = { SINGLE:'تک‌مسیر', STRICT:'فقط مسیر اصلی', PREFERRED:'اصلی و جایگزین', PRIORITY:'ترتیب اولویت', EQUAL:'برابر', WEIGHTED:'وزنی', DYNAMIC:'پویا', LATENCY:'تأخیر کمتر', LOSS:'اتلاف کمتر', COST:'هزینه کمتر', UTILIZATION:'بار کمتر', GAMING:'بازی', DOWNLOAD:'دانلود', STREAMING:'پخش ویدئو', EMERGENCY:'اضطراری' };
  const statusText = { DISABLED:'غیرفعال', QUOTA_EXHAUSTED:'پایان سهمیه', CONNECTING:'در انتظار PPP', UNKNOWN:'نامعلوم', DOWN:'قطع', RECOVERING:'در بازیابی', DEGRADED:'افت کیفیت', HEALTHY:'سالم' };
  const verdict = { ALLOW:'مجاز', DENY:'مسدود', LOCAL:'محلی' };
  const ipOptions = { v4:'IPv4', v6:'IPv6' };
  const destinations = { internet:'اینترنت', printer:'چاپگر محلی', private:'خصوصی', admin:'مدیریت', blocked:'مسدود' };
  const classes = { default:'پیش‌فرض', game:'بازی', download:'دانلود', unknown:'نامشخص' };
  const wanName = key => names[key] || 'بدون مسیر';
  const badge = (text, tone='') => `<span class="badge ${tone}">${esc(text)}</span>`;
  const health = link => {
    const status = Policy.status(link,state.now);
    const tone = status === 'HEALTHY' ? 'ok' : ['DOWN','QUOTA_EXHAUSTED'].includes(status) ? 'bad' : 'warn';
    return badge(statusText[status],tone);
  };

  let state, request, cap, lab, page, results, timeline;
  const newTimeline=(active,requests)=>({active,requests,history:[],projection:null,tx:null,result:''});
  function reset() {
    state = Samples.initial();
    request = { device:'phone', ip:'v4', app:'default', destination:'internet', flow:'case-1', previous:null };
    cap = Capacity.defaults();
    timeline=newTimeline('BASE',[{request:{device:'laptop'},down:8,up:0}]);
    lab = { scenario:'C24', link:'DSL', count:3, interval:10, direction:'down', limit:20, demand:20, seconds:60,
      flows:3, wantDown:50, wantUp:8, kind:'settings', mismatch:'model' };
    results = null;
  }
  const device = () => state.devices.find(d => d.id === request.device);
  const dPath = () => 'devices.' + state.devices.indexOf(device());
  const gPath = () => 'groups.' + device().group;
  const at = (path, object) => path.split('.').reduce((value,k) => value[k],object);
  const model = () => ({ state, request, cap, lab });

  // Only UI-defined bindings can update the draft. The engine validates all policy changes.
  const bindings = new Map();
  function field(id, path, label, options={}, member=null) {
    const value = at(path,model());
    bindings.set(id,{ path, member, value });
    const text = `<span>${esc(label)}</span>`;
    if (member || (!options.choices && typeof value === 'boolean')) {
      return `<label class="switch">${text}<input id="${id}" type="checkbox" ${(member ? value.includes(member) : value) ? 'checked':''}></label>`;
    }
    const input = options.choices
      ? `<select id="${id}">${Object.entries(options.choices).map(([v,name]) =>
        `<option value="${esc(v)}" ${String(value)===v ? 'selected':''}>${esc(name)}</option>`).join('')}</select>`
      : `<input dir="ltr" type="number" id="${id}" min="${options.min ?? 0}" max="${options.max ?? Numeric.MAX}" step="${options.step || 'any'}" required value="${value}">`;
    return `<label class="field">${text}${input}</label>`;
  }
  const choose = (id,path,label,choices) => field(id,path,label,{choices});
  const integer = (max=Numeric.MAX,min=0) => ({min,max,step:1});
  const flags = (prefix,path,labels) => `<div class="switches">${Object.entries(labels).map(([k,label]) =>
    field(prefix+'-'+k,path+'.'+k,label)).join('')}</div>`;
  const allowed = (prefix,path) => `<fieldset><legend>لینک‌های مجاز</legend><div class="switches">${wans.map(id =>
    field(prefix+'-'+id,path+'.allowed',names[id],{},id)).join('')}</div></fieldset>`;
  const fields = content => `<div class="fields">${content}</div>`;
  const card = (title,content,extra='') => `<section class="card"><div class="row"><h2>${title}</h2>${extra}</div>${content}</section>`;
  const jump = (id,text) => `<a class="jump" href="#${id}">${text}${icon('left')}</a>`;
  const hint = text => `<p class="hint">${text}</p>`;
  const action = (id,text,attr='') => `<button id="${id}" ${attr}>${text}</button>`;
  const table = (heads,rows,id='') => `<div class="scroll" tabindex="0" role="region" aria-label="جدول ${esc(heads[0])}"><table ${id?`id="${id}"`:''}>
    <thead><tr>${heads.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>`<tr><th scope="row">${row[0]}</th>${row.slice(1).map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const meter = (value,total=100) => `<svg class="meter" viewBox="0 0 200 8" preserveAspectRatio="none" aria-hidden="true">
    <rect width="200" height="8" rx="4"/><rect width="${total ? Math.min(value/total,1)*200 : 0}" height="8" rx="4"/></svg>`;
  const deviceField = (id,label,options) => field('dev-'+id,'state.'+dPath()+'.'+id,label,options);
  const devSelect = (id,label,choices) => deviceField(id,label,{choices});
  const modePicker = () => devSelect('mode','روش انتخاب مسیر',Object.fromEntries(Samples.modes.map(id=>[id,modes[id]])));
  const cellSwitch = () => field('cellAllowed','state.cellAllowed','مجوز کلی هزینهٔ 5G');
  const linkPicker = () => choose('link','lab.link','لینک',names);
  const ipPicker = () => choose('ip','request.ip','خانوادهٔ نشانی',ipOptions);
  const devicePicker = () => choose('device','request.device','دستگاه',Object.fromEntries(state.devices.map(d=>[d.id,d.name])));

  function decisionDetails(d) {
    const sessions = { NEW:'جدید', RECONNECT:'اتصال دوباره', STICKY:'حفظ شد', INTERRUPTED:'قطع شد', NONE:'ندارد' };
    const dns = names[d.dns] || ({ LOCAL:'محلی', BLOCKED:'بسته' })[d.dns] || d.dns;
    const entries = [
      ['روش مؤثر',modes[d.policy] || d.policy], ['نشست',sessions[d.session]], ['DNS',dns],
      ['جایگزینی',d.fallback], ['نسل سیاست',num(d.generation)], ['اعمال واقعی',String(d.applied)]
    ];
    return `<div class="detail"><div><h3>دلیل تصمیم</h3><p>${esc(d.reason)}</p>
      <dl>${entries.map(([key,value])=>`<div><dt>${key}</dt><dd><bdi>${esc(value)}</bdi></dd></div>`).join('')}</dl></div>
      <div><h3>مسیرهای حذف‌شده</h3>${d.rejected.length ? d.rejected.map(r=>
        `<p class="exclude"><b>${wanName(r.wan)}</b>${esc(r.reasons.join('، '))}</p>`).join('')
        : hint(d.decision==='LOCAL' ? 'درخواست در شبکهٔ محلی می‌ماند.' : 'هیچ لینکی حذف نشد.')}
      ${hint('ممکن است چند مسیر مجاز باشند. برای این جریان فقط یکی انتخاب می‌شود.')}</div></div>`;
  }
  const route = d => d.decision==='LOCAL' ? 'چاپگر محلی' : wanName(d.wan);
  const exit = d => d.tunnel || (d.wan ? 'مستقیم' : 'بدون خروج');
  const decisionAttrs = d => `id="decision" data-decision="${d.decision}" data-wan="${d.wan || 'NONE'}" data-tunnel="${d.tunnel || 'NONE'}"`;
  const decisionBadge = d => badge(verdict[d.decision],d.decision==='DENY' ? 'bad':'ok');
  function decision(d) {
    return `<section class="summary card" ${decisionAttrs(d)}>
      <div class="line">${decisionBadge(d)}<strong>${route(d)} · ${exit(d)}</strong>
        <span>${destinations[request.destination]} · ${ipOptions[request.ip]} · ${classes[request.app]}</span>
        <span class="rate">سقف ${icon('down')}${units(d.down)} ${icon('up')}${units(d.up)}</span>
      </div>
      <details id="reason"><summary>${esc(d.reason)} <b>جزئیات و حذف‌ها (${num(d.rejected.length)})</b></summary>${decisionDetails(d)}</details>
    </section>`;
  }

  function routeMap(d) {
    const curve = ['M0 25H25C60 25 40 85 81 85H100','M0 85H100','M0 145H25C60 145 40 85 81 85H100'];
    return `<div class="map" aria-hidden="true" dir="ltr">
      <div class="nodes">${wans.map(id=>`<div class="node ${id===d.wan?'chosen':''}">${icon(id)}<b>${names[id]}</b></div>`).join('')}</div>
      <svg class="branches" viewBox="0 0 100 170" preserveAspectRatio="none">
        ${curve.map(path=>`<path d="${path}"/>`).join('')}
        ${d.wan ? `<path class="active" d="${curve[wans.indexOf(d.wan)]}"/>`:''}
      </svg>
      <div class="hub">${icon('router')}</div>
      <svg class="branches" viewBox="0 0 100 170" preserveAspectRatio="none">
        <path class="${d.decision!=='DENY'?'active':''}" d="M0 85H100"/>
      </svg>
      <div class="client">${icon(request.device)}</div>
    </div>`;
  }
  function linkCard(id) {
    const l=state.links[id];
    return `<section class="card link ${id}"><div class="row"><h3><i>${icon(id)}</i>${names[id]}</h3>${health(l)}</div>
      <div class="speeds"><div><span>دریافت اسمی</span><strong>${icon('down')}${units(l.down)}</strong></div>
      <div><span>ارسال اسمی</span><strong>${icon('up')}${units(l.up)}</strong></div></div>
      <div class="row"><span>بار لینک</span><b>${num(l.util)}٪</b></div>${meter(l.util)}
      <div class="row metrics"><span>تأخیر ${units(l.rtt,'ms')}</span><span>نوسان ${units(l.jitter,'ms')}</span><span>اتلاف <b>${num(l.loss)}٪</b></span></div>
      <div class="row quota"><span>سهمیهٔ مانده</span>${units(l.quota,'MB')}</div></section>`;
  }
  function dashboard(d) {
    return `<section class="hero" ${decisionAttrs(d)}>
      <div class="hero-text">
        <div class="line">${decisionBadge(d)} ${device().name} · ${ipOptions[request.ip]} · ${destinations[request.destination]}</div>
        <h2>${route(d)} <small>${exit(d)}</small></h2>
        <p>${esc(d.reason)}</p>
        <div class="line"><span>سقف مؤثر</span><b>${icon('down')} ${units(d.down)}</b><b>${icon('up')} ${units(d.up)}</b></div>
      </div>${routeMap(d)}
    </section>
    <div class="row heading"><h2>لینک‌های اینترنت</h2>${jump('links','ویرایش لینک‌ها')}</div>
    <div class="trio">${wans.map(linkCard).join('')}</div>
    ${card('بررسی مسیر',decisionDetails(d),jump('routing','تغییر درخواست'))}
    ${card('دستگاه‌های نمونه',deviceTable(),jump('devices','ویرایش دستگاه‌ها'))}`;
  }
  function deviceTable() {
    return table(['دستگاه','گروه','تصمیم','مسیر','خروج','روش مؤثر','سقف دریافت / ارسال (Mbps)'],
      state.devices.map(dev=>{
        const d=Policy.decide(state,{...request,device:dev.id,previous:null});
        return [`<button data-device="${dev.id}" class="plain">${icon(dev.id)}${dev.name}</button>`,
          groups[dev.group],decisionBadge(d),route(d),exit(d),modes[d.policy],`<bdi dir="ltr">${num(d.down)} / ${num(d.up)}</bdi>`];
      }));
  }
  const linkField = (id,k,label,options) => field(id+'-'+k,'state.links.'+id+'.'+k,label,options);
  function links() {
    const id = lab.link;
    const l = state.links[id];
    return `<div class="trio">${wans.map(key=>
      `<button data-link="${key}" class="tab ${key}" aria-pressed="${id===key}"><i>${icon(key)}</i>${names[key]}${health(state.links[key])}</button>`).join('')}</div>
    ${card('وضعیت '+names[id],
      flags(id,'state.links.'+id,{enabled:'فعال',carrier:'حامل',gateway:'دروازه',ppp:'نشست PPP',dns:'پاسخ DNS',tunnel:'دسترسی به تونل',v4:'IPv4',v6:'IPv6'})+
      fields(choose(id+'-internet','state.links.'+id+'.internet','دسترسی اینترنت',{true:'برقرار',false:'قطع',null:'نامعلوم'})+
        linkField(id,'stable','پایداری فعلی (ثانیه)',integer(Number.MAX_SAFE_INTEGER))+linkField(id,'recovery','انتظار بازگشت (ثانیه)'))+
        hint('ویرایش مستقیم سلامت، سابقهٔ نمونه‌های پیاپی این لینک را از نو شروع می‌کند. برای شبیه‌سازی چند دور از عیب‌یابی استفاده کنید.'),health(l))}
    ${card('ظرفیت و کیفیت',fields([
      ['down','دریافت (Mbps)'],['up','ارسال (Mbps)'],['util','بار لینک (٪)',{max:100}],
      ['rtt','تأخیر (ms)'],['jitter','نوسان (ms)'],['loss','اتلاف (٪)',{max:100}],
      ['weight','وزن',integer(Numeric.MAX,1)],['priority','اولویت',integer()],['cost','هزینهٔ هر GB']
    ].map(args=>linkField(id,...args)).join('')+
      field(id+'-quota','state.links.'+id+'.quotaLimit','سقف سهمیه (MB)',{max:Numeric.QUOTA}))+
      hint('ماندهٔ فعلی '+units(l.quota,'MB')+' · افزایش سقف، مانده را بیشتر نمی‌کند. عدد اولویت کمتر، مقدم است. هزینه با واحد فرضی محاسبه می‌شود.'),jump('multi','توزیع جریان‌ها'))}
    ${card('اجازهٔ مصرف سلولی',cellSwitch()+hint('مجوز کلی، مجوز گروه و دستگاه، مسیر مجاز، سهمیه و اعتبار شمارنده همگی در تصمیم مؤثرند.'),jump('devices','مجوزهای دستگاه'))}`;
  }
  function distribution() {
    const count = 256;
    const totals = { FIBER:0, DSL:0, CELLULAR:0, DENY:0, LOCAL:0 };
    for(let i=1;i<=count;i++) {
      const d = Policy.decide(state,{...request,flow:'case-'+i,previous:null});
      totals[d.wan || d.decision]++;
    }
    return Object.entries(totals).filter(([id,n])=>n || names[id]).map(([id,n])=>
      `<div class="bar ${id}"><b>${names[id] || verdict[id]}</b>${meter(n,count)}<bdi>${num(n)} / ${num(count)}</bdi></div>`).join('');
  }
  function multi() {
    return card('توزیع ۲۵۶ جریان تازه',fields(modePicker()+choose('app','request.app','برچسب برنامه',classes))+
      hint('برای مقایسه، رایانهٔ رومیزی، برچسب پیش‌فرض و حالت وزنی را انتخاب کنید. روش‌های برابر، وزنی و پویا در بهترین ردهٔ اولویت عمل می‌کنند.')+
      distribution(),jump('routing','ویرایش درخواست'))+
      `<div class="trio">${wans.map(id=>card(icon(id)+names[id],
        fields(linkField(id,'priority','اولویت (کمتر مقدم)',integer())+linkField(id,'weight','وزن',integer(Numeric.MAX,1))),
        health(state.links[id]))).join('')}</div>`+
      card('محدودهٔ انتخاب',allowed('dev','state.'+dPath())+cellSwitch()+hint('مجوز مصرف سلولی و محدودیت‌های گروه جداگانه بررسی می‌شوند. شبیه‌سازی جریان‌ها سهمیه را کم نمی‌کند.'),jump('devices','سیاست کامل'));
  }
  function routeFields() {
    return fields(modePicker()+devSelect('preferred','مسیر اصلی',names)+devSelect('backup','جایگزین مجاز',names))+
      hint('در حالت «فقط مسیر اصلی» قطع لینک باعث قطع اینترنت می‌شود. در حالت «اصلی و جایگزین» فقط مسیر دوم تعیین‌شده می‌تواند جانشین شود.')+
      allowed('dev','state.'+dPath());
  }
  function routing(d) {
    return card('درخواست',fields(ipPicker()+choose('destination','request.destination','مقصد',destinations)+
      choose('app','request.app','برچسب برنامه',classes)+
      choose('flow','request.flow','شناسهٔ جریان',Object.fromEntries(Array.from({length:16},(_,i)=>['case-'+(i+1),'جریان '+num(i+1)]))))+
      hint('برچسب بازی یا دانلود از روی ورودی فرضی انتخاب می‌شود. برنامهٔ نامشخص حدس زده نمی‌شود.'))+
      card('شرایط مسیر',routeFields(),jump('devices','همهٔ مجوزها'))+
      card('تداوم نشست',hint('مسیر فعلی را به‌عنوان نشست قبلی در حافظه نگه دارید، سپس وضعیت لینک را تغییر دهید. حفظ مسیر در این مدل، بقای اتصال واقعی را تضمین نمی‌کند.')+
        (request.previous ? `<p>مسیر قبلی · ${wanName(request.previous.wan)} · ${exit(request.previous)} · نسل ${num(request.previous.generation)}</p>`+action('forget','پاک کردن نشست قبلی') :
        action('remember','ثبت نشست نمونه',d.wan ? '' : 'disabled')));
  }
  function vpnFields() {
    return fields(devSelect('vpn','سیاست خروج',vpns)+devSelect('vpnGroup','گروه تونل',{video:'ویدئو',work:'کار'})+
      devSelect('dns','دسترسی DNS',{ AUTO:'خودکار', REQUIRED:'اجباری' }))+
      hint('حالت اجباری به گروه تونل انتخاب‌شده نیاز دارد. در حالت ترجیحی خروج مستقیم جایگزین مجاز است.');
  }
  function limits() {
    return fields(deviceField('down','سقف دریافت (Mbps)')+deviceField('up','سقف ارسال (Mbps)')+
      field('dev-daily','state.'+dPath()+'.dailyLimit','سقف روزانه (MB)',{max:Numeric.QUOTA})+
      field('dev-monthly','state.'+dPath()+'.monthlyLimit','سقف ماهانه (MB)',{max:Numeric.QUOTA})+
      deviceField('priority','اولویت دستگاه',integer()))+
      hint('ماندهٔ روزانه '+units(device().daily,'MB')+' · ماهانه '+units(device().monthly,'MB')+
        ' · افزایش سقف، مانده را بیشتر نمی‌کند.');
  }
  function devices() {
    return card('پروفایل '+device().name,routeFields()+vpnFields()+
      flags('dev','state.'+dPath(),{local:'چاپگر محلی',internet:'اینترنت',cell:'هزینهٔ 5G',ipv6:'IPv6'}))+
      card('سیاست گروه',fields(devSelect('group','عضویت دستگاه',groups)+choose('group-vpn','state.'+gPath()+'.vpn','سیاست خروج گروه',vpns))+
        allowed('group','state.'+gPath())+flags('group','state.'+gPath(),{cell:'مجوز 5G گروه'})+cellSwitch()+
        hint('هر تغییر در سیاست گروه بر همهٔ اعضا اثر دارد. در صورت تعارض خروج مستقیم و تونل اجباری، پیشنهاد رد و نسخهٔ قبلی حفظ می‌شود.'))+
      card('سقف کل دستگاه',limits(),jump('bandwidth','تخصیص نرخ'))+
      card('دسترسی زمانی',fields(deviceField('start','ساعت شروع',integer(23))+deviceField('end','ساعت پایان',integer(24))+
        field('hour','state.hour','ساعت مدل',integer(23)))+field('clockOK','state.clockOK','ساعت معتبر')+
        hint('آغاز بازه مجاز و پایان آن خارج از بازه است. شروع و پایان یکسان، دسترسی اینترنت را می‌بندد. تغییر ساعت مدل، دقیقه و ثانیه را صفر می‌کند.'),jump('time','آزمایش زمان و مصرف'))+
      card('جریان تازه برای هر دستگاه',deviceTable());
  }
  function vpn() {
    return card('خروج '+device().name,vpnFields()+fields(ipPicker()),jump('devices','سیاست گروه'))+
      `<div class="pair">${state.tunnels.map((t,i)=>{
        const path='state.tunnels.'+i;
        return card(`تونل ${t.id} · ${t.group==='work'?'کار':'ویدئو'}`,
          flags(t.id,path,{up:'برقراری تونل',dns:'پاسخ DNS',v4:'IPv4',v6:'IPv6'})+allowed(t.id,path),
          t.up ? badge('برقرار','ok'):badge('قطع','bad'));
      }).join('')}</div>`+
      card('نامزدهای بررسی',hint('این ترکیب‌ها صرفاً نامزد پژوهش‌اند. نسخه‌های دو سر، Flow و سازگاری از جمله برای XHTTP و REALITY نامعلوم‌اند. هیچ آزمون اتصال یا پیکربندی واقعی انجام نشده است.')+
        table(['شناسه','هسته','پروتکل','انتقال','امنیت','Flow','نسخه','سازگاری','آزمون','بررسی لازم'],
          Samples.candidates.map(c=>[c.id,c.engine,c.protocol,c.transport,c.security,c.flow,c.pinned_versions,c.compatibility,c.test,c.verify].map(esc))),badge('UNKNOWN','warn'));
  }

  // Both comparisons start with an independent, known-good synthetic group.
  function twoGuests(shared,limit=20,demand=20) {
    const s=Samples.initial();
    const guest = s.devices.find(d=>d.id==='guest');
    s.devices.push({...guest,id:'guest2'});
    const demands=['guest','guest2'].map(device=>({request:{device},down:demand,up:0}));
    return Bandwidth.plan(s,demands,{guest:{shared,down:limit,up:5}},60);
  }
  function bandwidth() {
    const entries = Array.from({length:lab.flows},(_,i)=>({
      request:i ? {...request,flow:'extra-'+i,previous:null} : request,down:lab.wantDown,up:lab.wantUp
    }));
    const allocation=Bandwidth.plan(state,entries,{},lab.seconds);
    const total=allocation.devices[request.device];
    let index=0;
    const rows=allocation.decisions.map((d,i)=>{
      const share=d.decision==='ALLOW' ? allocation.flows[index++] : {down:0,up:0};
      return [num(i+1),route(d),exit(d),num(share.down),num(share.up),esc(d.reason)];
    });
    const demo=[true,false].map(shared=>{
      const a=twoGuests(shared,lab.limit,lab.demand).devices;
      return [shared?'مشترک':'فردی',num(a.guest.down),num(a.guest2.down),num(a.guest.down+a.guest2.down)];
    });
    return card('تقاضای هم‌زمان',fields(field('flows','lab.flows','تعداد جریان',integer(32,1))+
      field('seconds','lab.seconds','مدت (ثانیه)',integer(86400,1))+field('wantDown','lab.wantDown','درخواست دریافت هر جریان (Mbps)')+
      field('wantUp','lab.wantUp','درخواست ارسال هر جریان (Mbps)'))+limits()+
      `<div class="totals"><span>مجموع دستگاه</span><strong>${icon('down')}${units(total.down)}</strong>
        <strong>${icon('up')}${units(total.up)}</strong><span>مصرف فرضی ${units((total.down+total.up)*lab.seconds/8,'MB')}</span></div>`+
      hint('جریان اول مطابق درخواست انتخابی و باقی جریان‌ها جدیدند. مصرف فرضی از سهمیه کسر نمی‌شود.')+
      table(['جریان','مسیر','خروج','دریافت (Mbps)','ارسال (Mbps)','دلیل'],rows,'allocation'),jump('routing','انتخاب مسیر'))+
      card('دو مهمان با تقاضای برابر',hint('نمونهٔ مستقل ۶۰ ثانیه‌ای روی فیبر با سقف دریافت ۲۰ مگابیت برای هر مهمان. هر دو ردیف دقیقاً همان تقاضا را دارند.')+
      fields(field('group-limit','lab.limit','سقف گروه (Mbps)',{max:100})+field('guest-want','lab.demand','تقاضای هر مهمان (Mbps)',{max:100}))+
      table(['نوع سقف','مهمان اول','مهمان دوم','مجموع دریافت (Mbps)'],demo,'sharing'));
  }
  function bonding() {
    const scenarios=Capacity.compare(state.links,cap);
    const dir=lab.direction;
    const best=Math.max(...scenarios.map(x=>x[dir].estimate || 0));
    const rows=scenarios.map(x=>{
      const r=x[dir];
      const estimate=r.estimate==null ? (!cap.compatible ? 'همتای ناسازگار' : Object.keys(r.contributions).length<2 ? 'کمتر از دو لینک' : 'ظرفیت صفر') : `<div class="estimate"><b>${num(r.estimate)}</b>${meter(r.estimate,best)}</div>`;
      return [x.ids.map(wanName).join(' + '),num(r.single),num(r.multi),esc(r.directBottleneck),
        num(r.viaPeerSingle),num(r.viaPeerMulti),num(r.bound),estimate,num(r.redundancy),esc(r.bottleneck),
        num(r.penalty),Object.entries(r.contributions).filter(([,n])=>n!=null).map(([id,n])=>names[id]+' '+num(n)).join('، ') || '—',num(r.measured)];
    });
    const costs=scenarios.find(x=>x.ids.length===1 && x.ids.includes('CELLULAR')).costs;
    return card('مقایسهٔ ظرفیت',fields(choose('direction','lab.direction','جهت (Mbps)',{down:'دریافت',up:'ارسال'}))+
      table(['ترکیب','تک‌جریان مستقیم','چندجریان مستقیم','گلوگاه مستقیم','تک‌جریان از همتا','چندجریان از همتا','کران تجمیع','برآورد تجمیع','افزونگی','گلوگاه تجمیع','جریمهٔ بازچینی (٪)','سهم هر مسیر','اندازه‌گیری'],rows,'comparison')+
      hint('مسیر مستقیم مستقل از ظرفیت همتاست. ستون‌های عادی پیش از سربارند. برآورد تجمیع پس از سربار و جریمهٔ بازچینی است. افزونگی دادهٔ تکراری را یک‌بار می‌شمارد. خط تیره یعنی داده‌ای در دست نیست. چندجریان به‌تنهایی سرعت یک اتصال را جمع نمی‌کند.'),
      badge('مدل محاسباتی'))+
      card('فرض‌های مدل',fields([
        ['cpu','سقف پردازش (Mbps)'],['lan','شبکه محلی (Mbps)'],['destination','مقصد مستقیم (Mbps)'],
        ['peer','ظرفیت همتا (Mbps)'],['shared','ظرفیت مشترک (Mbps)'],
        ['overhead','سربار (٪)',{max:100}],['flows','تعداد جریان عادی',integer(10000,1)],['reorder','هزینهٔ بازچینی (٪ در ms)',{max:10}]
      ].map(([k,label,options])=>field('cap-'+k,'cap.'+k,label,options)).join(''))+
      field('cap-compatible','cap.compatible','همتای سازگار با تجمیع'),jump('links','ویرایش سرعت‌ها'))+
      card('هزینهٔ فرضی 5G',hint('مصرف پیوسته با نرخ اسمی کامل در هر دو جهت برای لینک در دسترس و بدون در نظر گرفتن مجوز هزینه یا ماندهٔ سهمیه. هزینه با واحد فرضی محاسبه می‌شود.')+
        fields(linkField('CELLULAR','cost','هزینهٔ هر GB'))+
        table(['دقیقه','دریافت (GB)','ارسال (GB)','مجموع (GB)','هزینه'],costs.map(c=>[c.minutes,c.downGB,c.upGB,c.gb,c.cost].map(num)),'costs'));
  }
  function metadataDemo(kind,mismatch) {
    const record = Metadata.sample(kind);
    if(mismatch!=='none') record[mismatch] = mismatch==='integrity'?'UNKNOWN':'MISMATCH';
    return Metadata.check(record);
  }
  function diagnostics() {
    const id=lab.link, l=state.links[id];
    const m=metadataDemo(lab.kind,lab.mismatch);
    return card('دور نمونه‌برداری ساختگی',fields(linkPicker()+field('responses','lab.count','پاسخ موفق از ۳',integer(3))+
      field('interval','lab.interval','گام زمانی (ثانیه)',integer(3600,1)))+
      table(['لینک','وضعیت','موفق پیاپی','ناموفق پیاپی','پایداری (s)','آخرین موفقیت (s)'],wans.map(key=>{
        const link=state.links[key];
        return [names[key],health(link),num(link.good??0),num(link.bad??0),num(link.stable),num(link.lastOK)];
      }))+
      `<div class="row">${action('advance','یک دور برای '+names[id],'class="primary"')}<span>زمان مدل ${units(state.now,'s')}</span></div>`+
      hint('هر دور زمان مدل را بدون تقاضا جلو می‌برد و فقط پاسخ‌های فرضی را می‌سنجد. در دفتر مصرف چیزی ثبت نمی‌شود. برای بازیابی لینک، دورهای موفق را تا پایان زمان انتظار تکرار کنید.'),health(l))+
      card('اعتبار زمان و شمارنده',fields(field('hour','state.hour','ساعت مدل',integer(23)))+
        flags('check','state',{clockOK:'اعتبار ساعت',counterOK:'اعتبار شمارندهٔ سلولی'}))+
      card('بررسی فرادادهٔ ساختگی',fields(choose('kind','lab.kind','نوع نمونه',{settings:'تنظیمات · R103',update:'به‌روزرسانی · R104'})+
        choose('mismatch','lab.mismatch','اختلاف ساختگی',{model:'مدل متفاوت',revision:'بازبینی متفاوت',build:'ساخت متفاوت',schema:'ساختار متفاوت',integrity:'سلامت نامعلوم',none:'بدون اختلاف'}))+
        `<div class="totals" id="metadata" data-ok="${m.ok}">${m.ok ? badge('معتبر در مدل','ok'):badge('رد شد','bad')}${esc(m.reason)}<bdi>applied = ${m.applied}</bdi></div>`+
        hint('تطابق این برچسب‌های مصنوعی اصالت یک فایل یا امکان بازیابی دستگاه را ثابت نمی‌کند.'));
  }

  function runTests() {
    results=[];
    function check(title,fn) {
      const s=Samples.initial();
      const phone=s.devices.find(d=>d.id==='phone');
      const decide=(device='phone',ip='v4')=>Policy.decide(s,{device,ip});
      try { results.push([title,fn(s,phone,decide)===true]); }
      catch { results.push([title,false]); }
    }
    check('گوشی فقط روی DSL در هر دو خانوادهٔ نشانی',(s,p,d)=>d().wan==='DSL'&&d('phone','v6').wan==='DSL'&&!d().applied);
    check('قطع PPP و بسته شدن اینترنت گوشی',(s,p,d)=>{s.links.DSL.ppp=false;return d().decision==='DENY';});
    check('جایگزینی فیبر در حالت ترجیحی',(s,p,d)=>{p.mode='PREFERRED';s.links.DSL.ppp=false;return d().wan==='FIBER';});
    check('ممنوعیت هزینهٔ سلولی',(s,p,d)=>{s.links.FIBER.enabled=false;return d('laptop').decision==='DENY';});
    check('قطع مسیر با پایان سهمیهٔ 5G',(s,p,d)=>{
      s.links.FIBER.enabled=false;s.cellAllowed=true;
      const before=d('laptop');s.links.CELLULAR.quota=0;
      return before.wan==='CELLULAR' && d('laptop').decision==='DENY';
    });
    check('قطع تونل تلویزیون و بقای مسیر مستقیم گوشی',(s,p,d)=>{
      s.tunnels[0].up=false;return d('tv').decision==='DENY' && d().wan==='DSL';
    });
    check('محدودیت تونل به فیبر',(s,p,d)=>{s.links.FIBER.enabled=false;return d('tv').decision==='DENY';});
    check('جلوگیری از خروج IPv6 بدون تونل سازگار',(s,p,d)=>{s.tunnels[0].v6=false;return d('tv','v6').decision==='DENY';});
    check('قطع DNS تونل اجباری',(s,p,d)=>{s.tunnels[0].dns=false;return d('tv').decision==='DENY';});
    check('رد تعارض گروه و دستگاه و حفظ نسخهٔ قبلی',s=>{
      const draft=structuredClone(s);draft.groups.home.vpn='REQUIRED';
      const out=Policy.propose(s,draft);return !out.ok && out.state.groups.home.vpn==='AUTO' && !out.applied;
    });
    check('سقف کل گوشی در چهار جریان روی دو لینک',(s,p)=>{
      p.mode='WEIGHTED';
      const entries=[0,1,8,9].map(i=>({request:{device:'phone',flow:'case-'+i},down:50,up:10}));
      const a=Bandwidth.plan(s,entries,{},60);
      const used=new Set(a.flows.filter(f=>f.down>0 && f.up>0).map(f=>f.wan));
      const sums=a.flows.reduce((v,f)=>({down:v.down+f.down,up:v.up+f.up}),{down:0,up:0});
      const saturated=v=>Math.abs(v.down-20)<1e-8 && Math.abs(v.up-5)<1e-8;
      return a.flows.length===4 && used.size===2 && used.has('DSL') && used.has('FIBER') &&
        saturated(sums) && saturated(a.devices.phone) && !a.applied;
    });
    check('سقف مشترک دو مهمان',()=>{
      const a=twoGuests(true).devices;return a.guest.down===10 && a.guest2.down===10;
    });
    check('سقف فردی دو مهمان',()=>{
      const a=twoGuests(false).devices;return a.guest.down===20 && a.guest2.down===20;
    });
    check('هفت ترکیب بدون همتا و بدون اندازه‌گیری',s=>{
      const a=Capacity.compare(s.links,{...Capacity.defaults(),compatible:false});
      return a.length===7 && a.every(x=>x.down.estimate===null && x.up.measured===null && !x.applied);
    });
    for(const kind of ['settings','update']) check('رد سلامت نامعلوم در '+(kind==='settings'?'تنظیمات':'به‌روزرسانی'),()=>{
      const out=metadataDemo(kind,'integrity');return !out.ok && !out.applied;
    });
  }
  function tests() {
    const failed=results?.filter(([,ok])=>!ok).length;
    return card('بررسی سریع مدل',hint('هر آزمون با دادهٔ اولیهٔ خودش اجرا می‌شود. نتیجه فقط اجرای همین صفحه را نشان می‌دهد و با بستن آن پاک می‌شود. گزارش‌های قبلی، آزمون محصول و آزمون سخت‌افزار در این شمارش نیستند.')+
      action('run-tests',icon('play')+(results?'اجرای دوباره':'اجرای آزمون‌ها'),'class="primary"')+
      (results ? `<div id="test-result" role="status" data-failed="${failed}"><div class="totals">
        ${badge(num(results.length-failed)+' موفق','ok')}${badge(num(failed)+' ناموفق',failed?'bad':'')}</div>
        ${results.map(([title,ok])=>`<div class="row test">${title}${ok?badge('موفق','ok'):badge('ناموفق','bad')}</div>`).join('')}</div>` :
        hint('هنوز آزمونی در این صفحه اجرا نشده است.')));
  }


  // Page navigation and preview never commit a window. Only step-* writes to the ledger.
  const scenarios={C24:'C24 · سهمیهٔ ۵ مگابایت', A05:'A05 · پایان ساعت مجاز', STALE:'STALE · پیش‌نویس قدیمی'};
  const guides={
    C24:'یک ثانیه پیش بروید، سپس دوباره یک ثانیه. ماندهٔ 5G و دسترسی محلی به چاپگر را مقایسه کنید.',
    A05:'از ۱۲:۵۹:۳۰ یک دقیقه پیش بروید. با مجوز تا ۱۳ و تقاضای ۸ مگابیت بر ثانیه، انتظار دریافت ۳۰ مگابایت است.',
    STALE:'پیش‌نویس تغییر نام بسازید، سپس یک ثانیه پیش بروید یا مجوز 5G را لغو کنید. تأیید پیش‌نویس قدیمی باید رد شود.'
  };
  const periods={1:'۱ ثانیه',60:'۱ دقیقه',3600:'۱ ساعت'};
  const laptop=s=>s.devices.find(d=>d.id==='laptop');
  function timeAction(id) {
    if(id==='restart') {
      const fresh=Experiment.scenario(lab.scenario);
      state=fresh.state;
      timeline=newTimeline(lab.scenario,fresh.requests);
      request={device:'laptop',ip:'v4',app:'default',destination:'internet',flow:'case-1',previous:null};
    } else if(id==='prepare') {
      const draft=structuredClone(state);
      const name=laptop(draft).name==='لپ‌تاپ آزمایشی'?'لپ‌تاپ بازی':'لپ‌تاپ آزمایشی';
      laptop(draft).name=name;
      const proposal=Preview.begin(state,draft);
      timeline.tx=proposal.ok?proposal:null;
      timeline.name=name;
      timeline.base=state.runtimeVersion;
      timeline.result=proposal.ok?'READY':proposal.reason;
    } else if(id==='confirm' && timeline.tx) {
      const result=timeline.tx.confirm(state,state.now,true);
      timeline.result=result.reason;
      timeline.tx=null;
      if(result.ok) {
        state=result.state;
        timeline.projection=null;
      }
    } else if(id==='revoke' && state.cellAllowed) {
      const result=Policy.propose(state,{...state,cellAllowed:false});
      if(!result.ok) notify(result.reason);
      else {
        state=result.state;
        timeline.projection=null;
      }
    } else {
      const match=/^(peek|step)-(1|60|3600)$/.exec(id);
      if(!match) return false;
      const {next,entry}=Experiment.windowStep(state,timeline.requests,Number(match[2]));
      if(match[1]==='peek') timeline.projection=entry;
      else {
        state=next;
        timeline.history.unshift(entry);
        timeline.projection=null;
      }
    }
    return true;
  }
  function draftPanel() {
    const {tx,result,name,base}=timeline;
    const message={
      READY:'پیش‌نویس آماده است.', STALE:'پیش‌نویس قدیمی رد شد. وضعیت جاری حفظ شد.',
      EXPIRED:'مهلت تأیید به پایان رسید.', LAB_ACCEPTED:'نام در مدل تغییر کرد.'
    };
    const pending=tx ? hint(`نام پیشنهادی «${esc(name)}» · نسل ${num(tx.preview.from)} · نسخهٔ اجرا ${num(base)} · پایان مهلت در ثانیهٔ ${num(tx.preview.expires)} مدل`) : '';
    return card('تأیید تغییر نام',hint('پس از ساخت پیش‌نویس، ۳۰ ثانیهٔ مجازی برای تأیید دارید. هر تغییر در سیاست یا وضعیت اجرا، پیش‌نویس را قدیمی می‌کند.')+
      `<div class="line draft-actions">${action('prepare','ساخت پیش‌نویس') }
      ${action('revoke','لغو مجوز 5G',state.cellAllowed?'':'disabled')}
      ${action('confirm','تأیید پیش‌نویس',tx?'':'disabled')}</div>
      <div id="draft-status" role="status" data-result="${esc(result)}">${result ?
        badge(message[result]||result,result==='LAB_ACCEPTED'?'ok':result==='READY'?'':'bad'):''}${pending}</div>`,badge(laptop(state).name));
  }

  const precision=n=>n.toLocaleString('fa-IR',{maximumSignificantDigits:15});
  function ledgerTable(title,rows) {
    const headings=[title,'مسیر','علت توقف یا وضعیت','ماندهٔ پیشین (MB)','ماندهٔ جدید (MB)',
      'دریافت (بایت)','ارسال (بایت)','دریافت (MB)','ارسال (MB)','دریافت (Mbps)','ارسال (Mbps)',
      'هزینهٔ دریافت','هزینهٔ ارسال','کل هزینه'];
    return `<div class="scroll" tabindex="0" role="region" aria-label="مصرف ${title}"><table>
      <thead><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r=>`<tr data-id="${esc(r.id)}" data-down="${r.downBytes}" data-up="${r.upBytes}">
        <th scope="row">${esc(r.name)}</th>
        ${[r.route,r.reason,r.before,r.after].map(v=>`<td><bdi>${esc(v||'—')}</bdi></td>`).join('')}
        ${[r.downBytes,r.upBytes,r.downBytes/1e6,r.upBytes/1e6,r.downMbps,r.upMbps,r.downCost,r.upCost,r.cost]
          .map(v=>`<td>${precision(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function entryView(entry,order) {
    const {devices,wans,local,seconds,start,end}=entry;
    const sum=k=>wans.reduce((a,r)=>a+r[k],0);
    return `<details class="entry" data-local="${esc(local)}" data-seconds="${seconds}" ${order>1?'':'open'}>
      <summary><span class="row"><strong>${order?'گام '+num(timeline.history.length-order+1):'برآورد'} · ${periods[seconds]}</strong>
        <span><bdi>${esc(start)}</bdi> تا <bdi>${esc(end)}</bdi></span></span>
        <span class="line"><b>${icon('down')} ${precision(sum('downBytes')/1e6)} MB</b>
          <b>${icon('up')} ${precision(sum('upBytes')/1e6)} MB</b>
          <span>هزینهٔ فرضی ${precision(sum('cost'))}</span>
          ${local==='LOCAL'?badge('چاپگر محلی در دسترس','ok'):badge('چاپگر مسدود','bad')}
        </span>
      </summary>
      ${ledgerTable('دستگاه',devices)}
      ${ledgerTable('WAN',wans)}
    </details>`;
  }
  function time() {
    const {active,requests,projection,history}=timeline;
    const demand=requests[0], cell=state.links.CELLULAR;
    const clock=[state.hour,state.minute,state.second].map(n=>n.toLocaleString('fa-IR',{minimumIntegerDigits:2})).join(':');
    const buttons=prefix=>Object.entries(periods).map(([seconds,label])=>
      action(prefix+'-'+seconds,label,`aria-label="${prefix==='step'?'پیشروی':'پیش‌نمایش'} ${label}"`)).join('');
    return `<section class="card preset">
      <div class="line">
        ${choose('scenario','lab.scenario','سناریوی تازه',scenarios)}
        ${action('restart',icon('reset')+'شروع دوبارهٔ سناریو','class="primary"')}
      </div>
      ${hint('پس از شروع سناریو، '+guides[lab.scenario])}
      ${hint('شروع دوباره، وضعیت مشترک، سهمیه‌ها و دفتر مصرف را با نمونهٔ تازه جایگزین می‌کند.')}
    </section>
    <section class="hero timer">
      <div class="hero-text">
        <div class="line">${icon('time')} ${active==='BASE'?'نمونهٔ اولیه':scenarios[active]} · ${state.clockOK?'ساعت معتبر':'ساعت نامعتبر'}</div>
        <h2 id="clock" dir="ltr" data-now="${state.now}" data-cell="${state.cellAllowed}" data-quota="${cell.quota}"
          data-generation="${state.generation}" data-version="${state.runtimeVersion}">${clock}</h2>
        <p>ماه ${num(state.month)} · روز ${num(state.day)} · ثانیهٔ ${num(state.now)} مدل</p>
        <p>نسل سیاست ${num(state.generation)} · نسخهٔ اجرا ${num(state.runtimeVersion)}</p>
      </div>
      <div class="clock-data">
        <div class="row"><span>تقاضای ${esc(laptop(state).name)}</span>
          <b>${icon('down')}${units(demand.down)} ${icon('up')}${units(demand.up)}</b></div>
        <div class="row"><span>مصرف 5G · ${state.cellAllowed?'مجاز در سیاست کلی':'غیرمجاز در سیاست کلی'}</span>
          <b>مانده ${units(cell.quota,'MB')}</b></div>
        ${meter(cell.quota,cell.quotaLimit)}
        <h3>پیشروی و ثبت مصرف · ${num(history.length)} گام</h3>
        <div class="periods">${buttons('step')}</div>
      </div>
    </section>
    ${card('پیش‌نمایش بدون ثبت',`<div class="periods">${buttons('peek')}</div>
      <div id="projection">${projection?entryView(projection,0):hint('بازه‌ای را انتخاب کنید. زمان و مانده‌ها ثابت می‌مانند.')}</div>`)}
    ${draftPanel()}
    ${card('دفتر مصرف',hint('هر گام یک ردیف دارد. نرخ‌ها میانگین کل بازه‌اند. هر مگابایت برابر یک میلیون بایت است. ماندهٔ دستگاه به ترتیب روزانه و ماهانه است. برای دیدن همهٔ ستون‌ها جدول را افقی حرکت دهید.')+
      `<div id="ledger" data-count="${history.length}">${history.length?history.map((e,i)=>entryView(e,i+1)).join(''):hint('هنوز گامی ثبت نشده است.')}</div>`,
      badge(num(history.length)+' گام'))}`;
  }

  const views={dashboard,links,multi,routing,devices,vpn,bandwidth,bonding,time,diagnostics,tests};
  function render(focusId='') {
    const open=$('reason')?.open;
    const d=Policy.decide(state,request);
    const modelPage=!['bonding','tests','time'].includes(page);
    bindings.clear();
    const picker=modelPage ? devicePicker() : '';
    const html=(modelPage && page!=='dashboard' ? decision(d):'') + views[page](d);
    // Number edits only change output blocks. Leave surrounding controls intact
    // so that a click which commits the value still reaches its target.
    if ($(focusId)?.type==='number') {
      const draft=document.createElement('div');
      draft.innerHTML=html;
      function update(old,next) {
        if(old.matches('.tab')) {old.querySelector('.badge').replaceWith(next.querySelector('.badge'));return;}
        if(!old.querySelector('input,button,select')) {old.replaceWith(next);return;}
        Array.from(next.children).forEach((child,i)=>{
          if(!child.matches('input,button:not(.tab),select')) update(old.children[i],child);
        });
      }
      Array.from(draft.children).forEach((child,i)=>update($('view').children[i],child));
    } else {
      $('picker').innerHTML=picker;
      $('view').innerHTML=html;
    }
    if ($('reason') && open) $('reason').open=true;
    if (focusId && $(focusId)?.type!=='number') $(focusId)?.focus({preventScroll:true});
    $('announce').textContent=modelPage ? [device().name,verdict[d.decision],route(d),exit(d),d.reason].join('، ') : '';
  }
  function notify(message) {
    $('notice').textContent=message;
  }
  function edit(input) {
    const {path,member,value:old}=bindings.get(input.id);
    const [root,...keys]=path.split('.');
    const key=keys.pop();
    const draft=structuredClone(model()[root]);
    const target=keys.length ? at(keys.join('.'),draft):draft;
    const numeric=input.type==='number';
    const inRange=input.step==='1' ? Numeric.integer : Numeric.amount;
    if(!input.validity.valid || (numeric && (!input.value.trim() ||
      !inRange(input.valueAsNumber,Number(input.max)) || input.valueAsNumber<Number(input.min)))) {
      input.value=old;
      notify('عدد خارج از محدوده است. مقدار قبلی حفظ شد.');
      return;
    }
    if(member) target[key]=input.checked ? [...old,member] : old.filter(v=>v!==member);
    else if(input.type==='checkbox') target[key]=input.checked;
    else if(input.type==='number') target[key]=input.valueAsNumber;
    else if(input.id.endsWith('-internet')) target[key]=JSON.parse(input.value);
    else target[key]=input.value;

    if(root==='state') {
      const observation = ['clockOK','counterOK','hour','minute','second'].includes(key) ||
        (keys[0]==='links' && ['ppp','carrier','gateway','internet','stable','util','loss','rtt','jitter',
          'dns','tunnel','v4','v6'].includes(key)) ||
        (keys[0]==='tunnels' && ['up','dns','v4','v6'].includes(key));
      if(keys[0]==='links' && ['ppp','carrier','gateway','internet','stable'].includes(key)){
        for(const tag of ['bad','good','observed','recovering']) delete target[tag];
      }
      if(key==='hour') draft.minute=draft.second=0;
      const proposal=observation ? Policy.observe(state,draft) : Policy.propose(state,draft);
      if(!proposal.ok) {
        notify(proposal.reason+' نسخهٔ قبلی حفظ شد.');
        if(numeric) input.value=old;
      } else {
        state=proposal.state;
        timeline.projection=null;
      }
    } else if(root==='request') request={...draft,previous:null};
    else if(root==='lab') lab=draft;
    else cap=draft;
    render(input.id);
  }

  const mobile=matchMedia('(max-width: 959px)');
  function drawer(open) {
    $('rail').classList.toggle('open',open);
    $('menu').setAttribute('aria-expanded',String(open));
    $('shade').hidden=!open;
    $('shell').inert=open;
    $('rail').inert=mobile.matches&&!open;
    if(open) $('close').focus();
  }
  function navigate() {
    const route=location.hash.slice(1);
    drawer(false);
    if(route==='content' && page) { $('content').focus(); return; }
    page=Object.hasOwn(pages,route)?route:'dashboard';
    document.querySelectorAll('[data-page]').forEach(a=>{
      if(a.dataset.page===page) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    const [label,title,subtitle]=pages[page];
    document.title=label+' | HomeNet OS';
    $('crumb').textContent=label;
    $('title').textContent=title;
    $('subtitle').textContent=subtitle;
    notify('');
    render();
    window.scrollTo(0,0);
    $('content').focus({preventScroll:true});
  }
  function theme(dark) {
    document.documentElement.dataset.theme=dark?'dark':'light';
    $('theme').setAttribute('aria-label',dark?'نمای روشن':'نمای تیره');
    $('theme').title=$('theme').getAttribute('aria-label');
    $('theme').innerHTML=icon(dark?'sun':'moon');
  }
  function setup() {
    $('menu').innerHTML=icon('menu');
    $('close').innerHTML=icon('close');
    $('reset').innerHTML=icon('reset')+'<span>بازنشانی</span>';
    $('nav').innerHTML=Object.entries(pages).map(([id,[label]])=>{
      const group=({dashboard:'شبکه',devices:'کنترل دسترسی',time:'آزمایش'})[id];
      return (group ? `<small>${group}</small>`:'')+`<a href="#${id}" data-page="${id}">${icon(id)}${label}</a>`;
    }).join('');
    theme(false);
    reset();
    navigate();
  }
  document.addEventListener('change',e=>{
    if(!bindings.has(e.target.id)) return;
    notify('');
    edit(e.target);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape') {
      notify('');
      if($('shell').inert) { drawer(false); $('menu').focus(); }
    }
    if(e.key==='Enter' && e.target.type==='number') e.target.blur();
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('button,a,#shade');
    if(!button) return;
    notify('');
    if(button.tagName==='A') {
      if(button.classList.contains('skip')) {event.preventDefault();$('content').focus();return;}
      if(button.hash===location.hash){event.preventDefault();navigate();}
      return;
    }
    if(button.dataset.device) {
      request={...request,device:button.dataset.device,previous:null};
      if(page==='devices') navigate(); else location.hash='devices';
      return;
    }
    if(button.dataset.link) {
      lab.link=button.dataset.link;
      render();
      document.querySelector('[data-link][aria-pressed="true"]').focus({preventScroll:true});
      return;
    }
    switch(button.id) {
      case 'menu': drawer(true);return;
      case 'close': case 'shade': drawer(false);$('menu').focus();return;
      case 'theme': theme(document.documentElement.dataset.theme!=='dark');return;
      case 'reset': reset();navigate();$('announce').textContent='داده‌های اولیه بازگردانده شدند.';return;
      case 'run-tests': runTests();break;
      case 'advance': {
        const {next}=Experiment.windowStep(state,[],lab.interval);
        const draft=structuredClone(next);
        draft.links[lab.link]=Policy.advance(next.links[lab.link],lab.count,next.now);
        const observation=Policy.observe(next,draft);
        if(observation.ok) {
          state=observation.state;
          timeline.projection=null;
        } else notify(observation.reason);
        break;
      }
      case 'remember': {
        const {wan,tunnel,generation}=Policy.decide(state,request);
        request.previous={wan,tunnel,generation};
        render('forget');return;
      }
      case 'forget': request.previous=null;render('remember');return;
      default:
        if(page!=='time' || !timeAction(button.id)) return;
    }
    render(button.id);
  });
  window.addEventListener('hashchange',navigate);
  mobile.addEventListener('change',()=>drawer(false));
  setup();
})();
