'use strict';
(()=>{
  const $=id=>document.getElementById(id),clone=v=>JSON.parse(JSON.stringify(v));
  let key='',status=null,draft=null,tab='status',busy=false,messageTimer,txPreview=null,sub={text:'',dns:'',preview:null,selected:0};
  const WAN=['5G (D5H)','فیبر','DSL'];
  const i18n=globalThis.HomeNetI18n??{isolateLtr:v=>`\u2066${String(v??'')}\u2069`,formatJalali:d=>new Date(d).toLocaleString('fa-IR')};
  const errors={BOND_UNSUPPORTED:'این مودم ترکیب سرعت خط‌ها را پشتیبانی نمی‌کند. «ترکیب سرعت» را خاموش کنید و دوباره اعمال کنید.',INTERNAL_ERROR:'روتر نتوانست این کار را کامل کند. چند ثانیه صبر کنید، وضعیت را دوباره ببینید و بعد دوباره امتحان کنید.',AUTH_REQUIRED:'کلید نشست درست نیست.',TOO_MANY_ATTEMPTS:'تلاش زیاد بود؛ یک دقیقه صبر کنید.',ADMIN_REQUIRED:'این کار کلید مدیر می‌خواهد.',REVISION_CONFLICT:'تنظیمات از جای دیگری تغییر کرده است. «لغو» را بزنید و دوباره ویرایش کنید.',CONFIRM_PENDING:'اول تغییر قبلی را نگه دارید یا برگردانید.',NOTHING_TO_CONFIRM:'تغییر معلقی برای تأیید یا بازگشت وجود ندارد.',UNKNOWN_REVISION:'نسخهٔ انتخاب‌شده پیدا نشد.',ORIGIN:'درخواست از مبدأ مجاز نیست.',INVALID_REQUEST:'ساختار درخواست معتبر نیست.',UNKNOWN_OPERATION:'این عملیات شناخته شده نیست.',INVALID_SOURCE:'آدرس مبدأ آزمایش معتبر نیست.',INVALID_WAN:'شمارهٔ خط یا وضعیت آن معتبر نیست.',INVALID_ID:'شناسهٔ انتخاب‌شده معتبر نیست یا قبلاً استفاده شده است.',INVALID_SCHEMA:'نسخهٔ فایل تنظیمات پشتیبانی نمی‌شود.',INVALID_ADDRESS:'آدرس دستگاه باید در شبکهٔ خانه یا مهمان باشد.',ZONE_MISMATCH:'آدرس‌های IPv4 و IPv6 دستگاه باید متعلق به یک شبکه باشند.',DUPLICATE_ADDRESS:'دو دستگاه یک آدرس دارند.',INVALID_LIMIT:'سرعت باید صفر یا دست‌کم ۶۴ کیلوبیت باشد و سهمیه منفی نباشد.',INVALID_SHAPE:'سرعت خط معتبر نیست: کمینه نباید از بیشینه بزرگ‌تر باشد و هر سرعت دست‌کم ۲۵۶ کیلوبیت است.',INVALID_SCHEDULE:'ساعت شروع و پایان درست نیست.',INVALID_NAME:'نام خالی یا خیلی بلند است.',INVALID_DOMAIN:'نام یکی از دامنه‌ها درست نیست.',INVALID_DNS:'آدرس سرور DNS درست نیست.',INVALID_BLOCK:'برای مسدودسازی، دستگاه، پورت یا مقصد را مشخص کنید.',INVALID_SERVICE:'برای پورت، پروتکل TCP یا UDP را انتخاب کنید.',INVALID_DESTINATION:'مقصد باید مثل 203.0.113.0/24 باشد.',DUPLICATE_FORWARD:'این پورت روی همین خط و پروتکل قبلاً باز شده است.',INVALID_RULE:'یکی از قواعد مسیر کامل نیست.',UNKNOWN_DEVICE:'دستگاه انتخاب‌شده در تنظیمات نیست.',UNKNOWN_GROUP:'گروه انتخاب‌شده در تنظیمات نیست.',UNKNOWN_PROFILE:'پروفایل تونل انتخاب‌شده پیدا نشد.',UNKNOWN_TUNNEL:'قاعده به تونلی اشاره می‌کند که در تنظیمات نیست.',PROFILE_IN_USE:'اول تونل را از تنظیمات بردارید و اعمال کنید.',BOND_NEEDS_VLESS:'ترکیب خط‌ها فقط با تونل VLESS کار می‌کند.',WG_HOOKS_REFUSED:'فایل WireGuard دستور اجرایی دارد و پذیرفته نشد.',WG_FULL_TUNNEL_REQUIRED:'فایل WireGuard باید 0.0.0.0/0 را در AllowedIPs داشته باشد.',WG_ONE_PEER_REQUIRED:'فایل WireGuard باید دقیقاً یک Peer داشته باشد.',INVALID_WG_CONF:'ساختار فایل WireGuard معتبر نیست.',INVALID_WG_ADDRESS:'آدرس یا محدودهٔ IP در فایل WireGuard معتبر نیست.',INVALID_ENDPOINT:'آدرس یا پورت سرور تونل معتبر نیست.',INVALID_KEY:'کلید تونل معتبر نیست.',INVALID_MTU:'مقدار MTU باید بین ۱۲۸۰ تا ۱۵۰۰ باشد.',INVALID_KEEPALIVE:'مقدار PersistentKeepalive معتبر نیست.',INVALID_VLESS_LINK:'ساختار لینک VLESS معتبر نیست.',VPN_DNS_REQUIRED:'سرور DNS تونل مشخص نیست.',ENCRYPTION_REQUIRED:'لینک VLESS باید TLS یا REALITY داشته باشد.',INSECURE_TLS_REFUSED:'این لینک بررسی گواهی را خاموش کرده و پذیرفته نشد.',EMPTY_SUBSCRIPTION:'متن اشتراک خالی است.',INVALID_SUBSCRIPTION_INDEX:'گرهٔ انتخاب‌شده از اشتراک معتبر نیست.',NO_VLESS_NODE:'هیچ گرهٔ معتبر VLESS در این اشتراک پیدا نشد.',INVALID_TUNNEL_ID:'شناسهٔ تونل معتبر نیست (باید بین ۱ تا ۸ باشد).',INVALID_ENTRIES:'ساختار فایل‌های پشتیبان معتبر نیست.',UNSAFE_PATH:'مسیر فایل داخل پشتیبان ناامن است و رد شد.',INVALID_BUNDLE:'بستهٔ پشتیبان معتبر نیست.',UNSUPPORTED_SCHEMA:'نسخهٔ بستهٔ پشتیبان پشتیبانی نمی‌شود.',INVALID_FILES:'فهرست فایل‌های پشتیبان معتبر نیست.',SHA256_MISMATCH:'امضای یکپارچگی SHA-256 پشتیبان با محتوا هم‌خوانی ندارد.',CLIENT_ENTRIES_NOT_ACCEPTED:'پشتیبان فقط از تنظیمات فعال روی سرور ساخته می‌شود و دادهٔ ارسالی از مرورگر پذیرفته نمی‌شود.',OPERATION_IN_PROGRESS:'عملیات دیگری در حال انجام است؛ کمی صبر کنید و دوباره تلاش کنید.',CONFIRM_REQUIRED:'برای بازگردانی پشتیبان، تأیید صریح لازم است.',VALIDATION_FAILED:'تنظیمات داخل پشتیبان معتبر نیست و بازگردانی انجام نشد.',BACKUP_STALE:'این پیش‌نمایش قدیمی شده است؛ تنظیمات از جای دیگری تغییر کرده و وضعیت تازه شد. فایل پشتیبان را دوباره بررسی کنید.',BODY_LIMIT:'حجم درخواست از حد مجاز بیشتر است.',JSON_REQUIRED:'قالب درخواست باید JSON باشد.',LIMIT:'سقف مجاز (حداکثر ۸ تونل) پر شده است.',GUEST_TIMEOUT:'سرویس به‌موقع پاسخ نداد.',SERIAL_CLOSED:'ماشین مجازی خاموش شده است.',NETWORK:'ارتباط با سرویس برقرار نشد؛ هیچ تغییری تأیید نشده است.',BAD_RESPONSE:'پاسخ سرویس خوانا نبود؛ موفقیت فرض نمی‌شود.',VERIFY_FAILED:'اعمال راستی‌آزمایی نشد؛ وضعیت واقعی سرور نمایش داده می‌شود و موفقیت اعلام نمی‌شود.',TX_STALE:'پیش‌نمایش با پیش‌نویس فعلی هم‌خوان نیست؛ دوباره «بررسی و پیش‌نمایش» را بزنید.',PREVIEW_REQUIRED:'اول «بررسی و پیش‌نمایش» را بزنید، بعد تأیید و اعمال کنید.',ACTIVE_CONFIG_UNAVAILABLE:'تنظیمات فعال از روتر خوانده نشد. چند ثانیه بعد دوباره امتحان کنید.',INVALID_ACTIVE_CONFIG:'تنظیمات فعال روتر معتبر نیست، پس پشتیبان ساخته نشد.',EXPECTED_REVISION_REQUIRED:'شمارهٔ نسخهٔ تنظیمات همراه درخواست نیست. صفحه را تازه کنید و دوباره امتحان کنید.',INVALID_CONFIRM_SECONDS:'مهلت تأیید باید بین ۰ تا ۳۶۰۰ ثانیه باشد.',INVALID_TARGET:'نام مقصد پشتیبان معتبر نیست.',RESTORE_UNVERIFIED:'بازگردانی فرستاده شد ولی درستی آن تأیید نشد. وضعیت فعلی را بررسی کنید.',GUEST_PROTOCOL_ERROR:'پاسخ روتر قابل خواندن نبود. دوباره امتحان کنید.',OPERATOR_REQUIRED:'این کار کلید مدیر یا اپراتور می‌خواهد.',TEMPLATE_ID_REQUIRED:'یک الگو انتخاب کنید.',INVALID_PERSISTENT_STATE:'وضعیت ذخیره‌شده معتبر نیست و بازیابی انجام نشد.',LEDGER_UNAVAILABLE:'دفتر ثبت مصرف در دسترس نیست؛ کمی بعد دوباره تلاش کنید.',PERSISTENT_LEDGER_UNAVAILABLE:'دفتر ثبت پایدار در دسترس نیست و بازیابی انجام نشد.',TOO_MANY_REQUESTS:'درخواست‌ها زیاد بود؛ کمی صبر کنید و دوباره تلاش کنید.',UNEXPECTED_FIELD:'درخواست بخش ناشناخته‌ای دارد و پذیرفته نشد.'};
  const say=(t,ms=6000,kind)=>{clearTimeout(messageTimer);const m=$('message');m.setAttribute('role',kind==='error'?'alert':'status');m.setAttribute('aria-live',kind==='error'?'assertive':'polite');m.textContent=t;if(ms)messageTimer=setTimeout(()=>{m.textContent='';},ms);};
  const sayError=t=>say(t,15000,'error');
  function h(tag,props={},...kids){
    const e=document.createElement(tag);
    for(const [k,v] of Object.entries(props)){if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='class')e.className=v;else if(k in e&&typeof v!=='string')e[k]=v;else e.setAttribute(k,v);}
    e.append(...kids.flat().filter(x=>x!==null&&x!==undefined));return e;
  }
  async function api(name,payload){
    let r;try{r=await fetch('/api/'+name,{method:payload===undefined?'GET':'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store'});}catch{throw Error('NETWORK');}
    let v;try{v=await r.json();}catch{throw Error('BAD_RESPONSE');}if(!r.ok){const e=Error(v?.error??'BAD_RESPONSE');e.messageFa=v?.messageFa??null;throw e;}return v;
  }
  const admin=()=>status.role==='admin',changed=()=>JSON.stringify(draft)!==JSON.stringify(status.config);
  const size=n=>{const u=['B','KB','MB','GB','TB'];let i=0;while(n>=1000&&i<4){n/=1000;i++;}return i18n.isolateLtr(`${n.toFixed(i&&n<100?1:0)} ${u[i]}`);};
  const fmtDate=v=>i18n.formatJalali(v,{timeZone:'Asia/Tehran',withTime:true});
  const deviceName=id=>id===null?'همهٔ دستگاه‌ها':draft.devices.find(d=>d.id===id)?.name??'؟';
  const tunnelName=id=>status.tunnels.find(t=>t.id===id)?.name??'تونل '+id;
  async function act(fn,done){
    if(busy)return;busy=true;sync();
    try{const v=await fn();if(v?.config){status=v;staleDraft=false;announce();}if(done)say(done);return true;}
    catch(e){sayError(e.messageFa??errors[e.message]??'انجام نشد ('+e.message+') — موفقیت اعلام نمی‌شود.');return false;}
    finally{busy=false;sync();}
  }
  const lkgRevision=()=>status?.pendingSeconds!=null&&status.history?.length?status.history[status.history.length-1].revision:status?.revision;
  const txReady=()=>!!txPreview&&txPreview.revision===status?.revision&&txPreview.draftJson===JSON.stringify(draft)&&!txPreview.errors.length;
  function sync(){
    if(!status)return;
    if(txPreview&&txPreview.draftJson!==JSON.stringify(draft)){txPreview=null;renderTx();}
    const pending=status.pendingSeconds!==null&&status.pendingSeconds!==undefined;
    $('bar').hidden=!changed()||pending||!admin();
    $('bar-text').textContent=staleDraft?'تعارض نسخه (REVISION_CONFLICT): تنظیمات سرور از جای دیگری عوض شده است. پیش‌نویس شما دست نخورده مانده و روی سرور نوشته نمی‌شود؛ برای ادامه «لغو پیش‌نویس» را بزنید و دوباره ویرایش کنید.':txReady()?'پیش‌نمایش معتبر است؛ با «تأیید و اعمال» تراکنش شروع می‌شود.':'تغییرات ذخیره‌نشده دارید؛ اول «بررسی و پیش‌نمایش» را بزنید.';
    $('preview').disabled=busy||staleDraft;$('apply').disabled=busy||staleDraft||!txReady();$('discard').disabled=busy;
    $('confirm').hidden=!pending;if(pending){$('confirm-text').textContent=`تنظیمات جدید موقتاً فعال است (نسخهٔ ${status.revision}). اگر تا ${status.pendingSeconds} ثانیه تأیید نکنید، خودکار به آخرین نسخهٔ مطمئن (LKG: ${lkgRevision()}) برمی‌گردد (Rollback).`;$('confirm-yes').disabled=$('confirm-no').disabled=busy||!admin();}
    if(!Array.isArray(status.selected)){$('badge').textContent='وضعیت اینترنت نامشخص (UNKNOWN)';$('badge').className='badge unknown';}
    else{$('badge').textContent=status.selected.length?'اینترنت وصل است':'اینترنت قطع است';$('badge').className='badge '+(status.selected.length?'ok':'bad');}
  }
  // --- Transaction UX: draft -> validate/preview -> confirm -> apply ->
  // verify -> keep (confirm) or rollback; discard anytime. A failure at any
  // step is shown as failure, never as success, and the draft is kept.
  const secretKey=/pass|secret|token|key|uuid|private/i;
  function diffDraft(a,b,path='',out=[]){
    if(JSON.stringify(a)===JSON.stringify(b))return out;
    if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
      for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diffDraft(a[k],b[k],path?path+'.'+k:k,out);
      return out;
    }
    const mask=(v,k)=>secretKey.test(k)?'•••':v===undefined?'—':typeof v==='object'?JSON.stringify(v):String(v);
    const leaf=path.split('.').pop();out.push({path,before:mask(a,leaf),after:mask(b,leaf)});return out;
  }
  function validateDraft(){
    const e=[],d=draft;if(!d||typeof d!=='object')return['پیش‌نویس وجود ندارد.'];
    const names=new Set(),ips=new Set();
    for(const dev of d.devices??[]){if(!String(dev.name??'').trim())e.push('نام یک دستگاه خالی است.');if(names.has(dev.name))e.push('نام دستگاه تکراری: '+dev.name);names.add(dev.name);
      if(ips.has(dev.ipv4))e.push('IPv4 تکراری: '+dev.ipv4);ips.add(dev.ipv4);
      for(const k of ['downKbit','upKbit'])if(!(dev[k]===0||dev[k]>=64))e.push(`سقف سرعت «${dev.name}» باید صفر یا دست‌کم ۶۴ کیلوبیت باشد.`);
      if(!(dev.hours?.[0]>=0&&dev.hours?.[1]<=24&&dev.hours[0]<dev.hours[1]))e.push(`ساعت مجاز «${dev.name}» درست نیست.`);}
    if(d.wan?.mode==='weighted'&&(d.wan.weights??[]).some(w=>!(w>=1)))e.push('در روش تقسیم بین خط‌ها، سهم هر خط باید دست‌کم ۱ باشد.');
    if(d.wan&&!(d.wan.enabled??[]).some(Boolean))e.push('دست‌کم یک خط اینترنت باید فعال باشد.');
    const fwSeen=new Set();
    for(const p of d.firewall?.forwards??[]){if(!(p.port>=1&&p.port<=65535&&p.toPort>=1&&p.toPort<=65535))e.push('پورت بازکردن باید بین ۱ تا ۶۵۵۳۵ باشد.');
      const id=p.wan+'/'+p.protocol+'/'+p.port;if(fwSeen.has(id))e.push('بازکردن پورت تکراری: '+id);fwSeen.add(id);}
    if(d.dns&&!(d.dns.upstreams??[]).length)e.push('دست‌کم یک سرور DNS لازم است.');
    return e;
  }
  function renderTx(){
    const box=$('tx-preview');if(!box)return;
    if(!txPreview){box.hidden=true;box.replaceChildren();return;}
    box.hidden=false;
    box.replaceChildren(
      h('h2',{id:'tx-title',tabindex:'-1'},'پیش‌نمایش تراکنش تنظیمات'),
      h('p',{class:'dim'},`نسخهٔ فعلی سرور: ${txPreview.revision} · آخرین نسخهٔ مطمئن (LKG): ${lkgRevision()} · ${txPreview.changes.length} تغییر · بعد از اعمال، ۶۰ ثانیه برای تأیید نهایی فرصت دارید وگرنه بازگشت خودکار (Rollback) انجام می‌شود.`),
      txPreview.errors.length?h('div',{class:'notice',role:'alert'},h('span',{},'اعتبارسنجی محلی ناموفق بود؛ اعمال ممکن نیست: '+txPreview.errors.join(' '))):h('p',{class:'ok'},'اعتبارسنجی محلی گذشت. اعتبارسنجی نهایی با سرور است؛ اگر سرور رد کند، موفقیت اعلام نمی‌شود.'),
      txPreview.changes.length?h('ul',{},txPreview.changes.slice(0,50).map(c=>h('li',{},codeText(c.path),' از ',h('bdi',{dir:'ltr'},c.before),' به ',h('bdi',{dir:'ltr'},c.after)))):empty('تغییری نسبت به تنظیمات فعال نیست.'),
      txPreview.changes.length>50?h('p',{class:'dim'},`و ${txPreview.changes.length-50} تغییر دیگر…`):null);
  }
  function previewTx(){
    if(staleDraft){sayError(errors.REVISION_CONFLICT);return;}
    txPreview={revision:status.revision,draftJson:JSON.stringify(draft),errors:validateDraft(),changes:diffDraft(status.config,draft)};
    renderTx();sync();$('tx-title')?.focus();
    if(txPreview.errors.length)sayError('اعتبارسنجی ناموفق بود؛ چیزی اعمال نشد.');
  }
  // Form helpers bound to the draft.
  const input=(label,obj,k,o={})=>h('label',{},label,h('input',{type:o.type??'text',value:String(obj[k]===null?'':o.show?o.show(obj[k]):obj[k]),...(o.min!==undefined?{min:String(o.min)}:{}),...(o.type==='number'?{step:o.step??'1'}:{}),...(o.ltr||o.type==='number'?{dir:'ltr'}:{}),disabled:!admin(),oninput:e=>{const v=e.target.value.trim();obj[k]=o.parse?o.parse(v):o.type==='number'?(v===''?(o.empty??0):Number(v)):(v===''&&o.nullable?null:v);sync();}}));
  const choose=(label,value,options,set,redraw=true)=>h('label',{},label,h('select',{disabled:!admin(),onchange:e=>{set(options[e.target.selectedIndex][0]);sync();if(redraw)draw();}},options.map(([v,t])=>h('option',{selected:v===value},t))));
  const tick=(label,value,set)=>h('label',{class:'check'},h('input',{type:'checkbox',checked:value,disabled:!admin(),onchange:e=>{set(e.target.checked);sync();}}),label);
  const add=(text,fn)=>admin()?h('button',{type:'button',onclick:()=>{fn();sync();draw();}},text):null;
  const removeBtn=(list,row,label,after)=>admin()?h('button',{type:'button',class:'danger','aria-label':'حذف '+label,onclick:()=>{list.splice(list.indexOf(row),1);after?.();sync();draw();}},'حذف'):null;
  const nextId=(list,max)=>{for(let i=1;i<=max;i++)if(!list.some(x=>x.id===i))return i;throw Error('LIMIT');};
  const empty=t=>h('p',{class:'dim'},t);
  const table=(heads,rows)=>h('div',{class:'scroll'},h('table',{},h('thead',{},h('tr',{},heads.map(x=>h('th',{scope:'col'},x)))),h('tbody',{},rows.map(r=>h('tr',{},r.map(c=>h('td',{},c)))))));
  const deviceOptions=()=>[[null,'همهٔ دستگاه‌ها'],...draft.devices.map(d=>[d.id,d.name])];
  const service=(r)=>[choose('پروتکل',r.protocol,[[null,'همه'],['tcp','TCP'],['udp','UDP']],v=>{r.protocol=v;if(!v)r.port=null;}),input('پورت (خالی یعنی همه)',r,'port',{type:'number',min:1,empty:null})];
  const limitFields=r=>[input('سقف دانلود (Mbit/s)',r,'downKbit',{type:'number',min:0,step:'any',show:v=>v/1000,parse:v=>Math.round(Number(v)*1000)}),input('سقف آپلود (Mbit/s)',r,'upKbit',{type:'number',min:0,step:'any',show:v=>v/1000,parse:v=>Math.round(Number(v)*1000)}),
    input('سهمیهٔ روزانه (GB)',r,'dailyBytes',{type:'number',min:0,step:'any',show:v=>v/1e9,parse:v=>Math.round(Number(v)*1e9)}),input('سهمیهٔ ماهانه (GB)',r,'monthlyBytes',{type:'number',min:0,step:'any',show:v=>v/1e9,parse:v=>Math.round(Number(v)*1e9)})];
  // Backup: the server builds the bundle from the ACTIVE config; the browser
  // sends no entries. Restore needs a successful preview plus confirm().
  let backup=null;let productState={searchQ:'',search:null,templates:null,templatePreview:null,wizard:null,capabilities:null,help:null};
  // Multi-tab sync: other tabs announce revision changes; a clean draft
  // follows the server, a dirty draft is kept and flagged stale (never
  // silently overwritten).
  let staleDraft=false;
  const channel=('BroadcastChannel' in globalThis)?new BroadcastChannel('homenet-panel'):null;
  const announce=()=>{try{channel?.postMessage({type:'revision',revision:status?.revision});}catch{}};
  async function refreshFromServer(){
    if(!status||busy)return;const dirty=changed();
    try{const s=await api('status');if(busy)return;const moved=s.revision!==status.revision;status=s;
      if(moved&&dirty){staleDraft=true;txPreview=null;renderTx();say('تنظیمات از تب یا کاربر دیگری تغییر کرده است (نسخهٔ '+s.revision+'). پیش‌نویس شما دست نخورده مانده؛ قبل از اعمال، «لغو» را بزنید یا با دقت بازبینی کنید.',15000);}
      else if(moved){draft=clone(s.config);staleDraft=false;}
      if(moved&&!dirty||tab==='status'&&!$('view').contains(document.activeElement))draw();sync();}
    catch{$('badge').textContent='ارتباط با سرویس قطع است';$('badge').className='badge bad';}
  }
  if(channel)channel.onmessage=e=>{if(e.data?.type==='revision'&&status&&e.data.revision!==status.revision)refreshFromServer();};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshFromServer();});
  globalThis.addEventListener('focus',refreshFromServer);
  const download=(obj,name)=>{const a=h('a',{href:URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'})),download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
  const bval=v=>v===undefined?'—':typeof v==='string'?v:JSON.stringify(v);
  const codeText=v=>h('code',{dir:'ltr'},String(v));
  const subName=s=>({wan:'خط‌های اینترنت',devices:'دستگاه‌ها',groups:'گروه‌ها',rules:'مسیرها',vpn:'VPN',tunnels:'تونل‌ها',firewall:'فایروال',dns:'DNS',time:'زمان',unknownDevices:'دستگاه‌های ناشناس',config:'تنظیمات کلی'}[s]??String(s));
  const warnText=w=>({SECRET_REDACTED:'مقادیر محرمانه در پیش‌نمایش پنهان شده‌اند.',SECRETS_REDACTED:'مقادیر محرمانه در پیش‌نمایش پنهان شده‌اند.',OLD_BACKUP:'این پشتیبان قدیمی است.',SCHEMA_MIGRATED:'قالب پشتیبان به نسخهٔ جدید تبدیل می‌شود.'}[typeof w==='string'?w:w?.code]??String(typeof w==='string'?w:w?.message??w?.code??w));
  const previewErr=e=>errors[typeof e==='string'?e:e?.code??e?.error]??String(typeof e==='string'?e:e?.message??e?.code??'خطای نامشخص');
  const exportDiagnostics=()=>act(async()=>{const r=await api('diagnostics-export');download(r,'homenet-diagnostics.json');say('بستهٔ تشخیصی بدون راز دانلود شد · نسخه: '+r.revision,10000);return null;});
  const exportBackup=()=>act(async()=>{const r=await api('backup-export',{});download(r.bundle,'homenet-backup.json');const b=r.bundle??{};say(`پشتیبان از تنظیمات فعال ساخته شد · نسخه: ${r.revision??b.revision??'؟'} · ساخته‌شده: ${fmtDate(b.createdAt??r.createdAt)} · نسخهٔ قالب: ${b.schemaVersion??b.schema??r.schemaVersion??'؟'}`,12000);return null;});
  async function previewBackupFile(e){
    const file=e.target.files?.[0];e.target.value='';if(!file)return;backup=null;
    let bundle;try{const parsed=JSON.parse(await file.text());bundle=parsed&&typeof parsed==='object'&&parsed.bundle&&typeof parsed.bundle==='object'?parsed.bundle:parsed;}
    catch{say(errors.INVALID_BUNDLE,12000);draw();return;}
    const ok=await act(async()=>{const preview=await api('backup-preview',{bundle});let compatibility=null;try{compatibility=await api('backup-compatibility',{bundle});}catch{}backup={bundle,preview,compatibility};return null;});
    draw();if(ok&&backup)$('backup-preview-title')?.focus();
  }
  async function restoreBackup(){
    if(!backup||busy)return;const p=backup.preview;
    if(p.currentRevision!==undefined&&String(p.currentRevision)!==String(status.revision)){backup=null;draw();say(errors.BACKUP_STALE,12000);return;}
    if(!confirm(`پشتیبان نسخهٔ ${p.backupRevision??'؟'}${p.createdAt?' (ساخته‌شده در '+fmtDate(p.createdAt)+')':''} جایگزین تنظیمات فعلی نسخهٔ ${status.revision} شود؟`))return;
    const bundle=backup.bundle;
    const ok=await act(async()=>{try{return await api('backup-restore',{bundle,expectedRevision:status.revision,confirm:true});}
      catch(err){if(err.message==='REVISION_CONFLICT'){const dirty=changed();try{status=await api('status');if(!dirty)draft=clone(status.config);}catch{}backup=null;throw Error('BACKUP_STALE');}throw err;}});
    if(ok){backup=null;draft=clone(status.config);sync();draw();say('پشتیبان بازگردانده شد. نسخهٔ فعلی: '+status.revision,10000);}else draw();
  }
  function backupPreview(){
    if(!backup)return null;const p=backup.preview,d=p.diff??{};
    const stale=p.currentRevision!==undefined&&String(p.currentRevision)!==String(status.revision);
    const diffList=(title,items,row)=>[h('h4',{},`${title} (${items?.length??0})`),items?.length?h('ul',{class:'diff'},items.map(row)):empty('موردی نیست.')];
    const valRow=it=>h('li',{},codeText(typeof it==='string'?it:it.path),typeof it==='string'||(it.value===undefined&&it.before===undefined)?null:[': ',h('bdi',{dir:'ltr'},bval(it.value??it.before))]);
    return h('div',{class:'backup-preview','aria-live':'polite','aria-label':'نتیجهٔ پیش‌نمایش پشتیبان'},
      h('h3',{id:'backup-preview-title',tabindex:'-1'},'پیش‌نمایش بازگردانی پشتیبان'),
      h('p',{class:'dim'},`نسخهٔ پشتیبان: ${p.backupRevision??'؟'} · نسخهٔ فعلی هنگام پیش‌نمایش: ${p.currentRevision??status.revision} · نسخهٔ قالب بسته: ${p.schemaVersion??'؟'} · نسخهٔ قالب تنظیمات: ${p.configSchema??'؟'}${p.createdAt?' · ساخته‌شده: '+fmtDate(p.createdAt):''}`),
      p.affectedSubsystems?.length?h('p',{},'بخش‌های درگیر: '+p.affectedSubsystems.map(subName).join('، ')):null,
      backup.compatibility?h('p',{class:backup.compatibility.compatible?'ok':'bad'},backup.compatibility.compatible?'سازگاری پشتیبان با این Gateway تأیید شد.':'این پشتیبان با Gateway فعلی سازگار نیست: '+(backup.compatibility.errors??[]).join('، ')):null,
      p.warnings?.length?h('div',{class:'notice',role:'alert'},h('span',{},'هشدار: '+p.warnings.map(warnText).join(' '))):null,
      p.errors?.length?h('div',{class:'notice',role:'alert'},h('span',{},'خطا: '+p.errors.map(previewErr).join(' '))):null,
      stale?h('p',{class:'bad'},errors.BACKUP_STALE):null,
      ...diffList('افزوده‌شده',d.added,valRow),
      ...diffList('حذف‌شده',d.removed,valRow),
      ...diffList('تغییرکرده',d.modified,it=>h('li',{},codeText(it.path),' از ',h('bdi',{dir:'ltr'},bval(it.before)),' به ',h('bdi',{dir:'ltr'},bval(it.after)))),
      h('p',{class:'dim'},`بدون تغییر: ${d.unchanged?.length??0} مورد`),
      h('div',{class:'row'},
        p.ok!==false&&!p.errors?.length&&!stale?h('button',{type:'button',class:'primary',disabled:busy,onclick:restoreBackup},'بازگردانی همین پشتیبان'):null,
        h('button',{type:'button',disabled:busy,onclick:()=>{backup=null;draw();}},'بستن پیش‌نمایش')));
  }
  // HN-N3 persistent panel (subscription refresh / profile select / tunnel
  // process / per-device quota / WAN-bonding-health-modem / events).
  // Inlined here on purpose: core-host.cjs serves a fixed asset whitelist
  // (panel.html, panel.css, panel-i18n.js, panel.js) and never serves
  // panel-persistent.js, so a separate file would not load. The standalone
  // panel-persistent.js can be removed from the PR. LAB_ONLY, FA/RTL, no
  // fake live data: missing data is UNAVAILABLE/UNKNOWN (never 0/healthy/
  // LIVE), and a mutation is announced only after re-reading server state
  // and verifying its effect. See INTEGRATION_NOTES_FA.md for contracts.
  function createPersistentPanel(deps) {
    const { h, table, empty, api, act, admin, say, fmtDate, size, i18n } = deps;
    const getStatus = deps.getStatus ?? (() => null);
    const isBusy = deps.isBusy ?? (() => false);
    const draw = deps.draw ?? (() => {});
    const confirmFn = deps.confirm ?? ((t) => globalThis.confirm(t));
    const faNum = (v) => (i18n?.toPersianDigits ? i18n.toPersianDigits(v) : String(v));
    const ltr = (v) => h('bdi', { dir: 'ltr' }, String(v));

    // Error codes the panel.js `errors` map does not cover (or covers with a
    // different meaning: dispatch UNKNOWN_TUNNEL = no runtime registered, not
    // the config-rule meaning in panel.js). Attached as e.messageFa, which
    // act() already prefers over its own map.
    const errorFa = {
      FETCHER_REQUIRED: 'به‌روزرسانی خودکار اشتراک از سرور پشتیبانی نمی‌شود (UNAVAILABLE)؛ متن اشتراک را دستی در بخش VPN وارد کنید. چیزی تازه‌سازی نشد.',
      UNKNOWN_TUNNEL: 'برای این تونل فرایند اجرایی ثبت نشده است (UNAVAILABLE)؛ شروع/توقف انجام نشد و فرایندی ساخته نمی‌شود.',
      UNKNOWN_SOURCE: 'منبع اشتراک انتخاب‌شده پیدا نشد؛ فهرست را تازه‌سازی کنید.',
      OPERATION_TIMEOUT: 'سرویس VPN به‌موقع پاسخ نداد؛ انجام‌شدن عملیات تأیید نشده است. وضعیت را تازه‌سازی و بررسی کنید.',
      RUNTIME_UNAVAILABLE: 'موتور تونل در دسترس نیست (UNAVAILABLE)؛ عملیات انجام نشد.',
      TOO_MANY_REQUESTS: 'درخواست‌ها زیاد بود؛ کمی صبر کنید و دوباره تلاش کنید.',
      REFRESH_FAILED: 'تازه‌سازی اشتراک ناموفق بود؛ پروفایل‌های قبلی دست نخورده‌اند.',
      VERIFY_FAILED: 'عملیات فرستاده شد ولی اثرش در وضعیت سرور تأیید نشد؛ موفقیت اعلام نمی‌شود.',
    };
    const translate = (e) => {
      if (e && !e.messageFa && errorFa[e.message]) e.messageFa = errorFa[e.message];
      return e;
    };

    const dispatch = async (op, input) => {
      try {
        const r = await api('vpn/dispatch', { op, input });
        if (r && r.ok === false) throw Object.assign(Error(r.code ?? r.error ?? 'BAD_RESPONSE'), { messageFa: r.messageFa ?? null });
        return r;
      } catch (e) { throw translate(e); }
    };

    // Per-section load: one failing endpoint must not blank the others
    // (the current integration tab loads sequentially all-or-nothing).
    // state: caller-owned plain object, e.g. productState.persistent.
    async function load(state) {
      if (state.loading) return state;
      state.loading = true;
      const jobs = {
        vpn: () => api('vpn/overview'),
        wan: () => api('wan'),
        bonding: () => api('bonding'),
        health: () => api('health'),
        modem: () => api('modem'),
        events: () => api('events?pageSize=20'),
      };
      const settled = await Promise.allSettled(Object.values(jobs).map((f) => f()));
      state.errors = {};
      Object.keys(jobs).forEach((k, i) => {
        if (settled[i].status === 'fulfilled') state[k] = settled[i].value;
        else { state[k] = null; state.errors[k] = settled[i].reason?.message ?? 'BAD_RESPONSE'; }
      });
      state.loading = false;
      state.loaded = true;
      state.loadedAt = new Date().toISOString();
      return state;
    }

    const sectionState = (state, key, label) => {
      if (state[key]) return null;
      if (state.loading || !state.loaded) return empty('در حال بارگذاری ' + label + '…');
      return h('p', { class: 'unknown', role: 'status' },
        label + ' در دسترس نیست (UNAVAILABLE'
        + (state.errors?.[key] ? ' · ' + state.errors[key] : '')
        + ')؛ مقداری ساخته نمی‌شود.');
    };
    const unknown = () => h('span', { class: 'unknown' }, 'نامشخص (UNKNOWN)');
    const provFa = (p) => ({
      LIVE: 'زنده (LIVE)', STALE: 'قدیمی/آزمایشگاهی (STALE)',
      UNAVAILABLE: 'در دسترس نیست (UNAVAILABLE)', LAB: 'آزمایشگاهی (LAB)',
    }[p] ?? 'نامشخص (UNKNOWN)');
    const dateOrUnknown = (v) => (v == null || v === '' ? unknown() : fmtDate(v));
    const msOrUnknown = (v) => (Number.isFinite(v) && v > 0 ? fmtDate(v) : unknown());
    const bytesOrUnknown = (v) => (Number.isFinite(v) && v >= 0 ? size(v) : unknown());
    const supported = (state, op) =>
      state.vpn?.supportedOps?.find((o) => o.op === op)?.supported;

    // Run a mutation through panel.js act() (busy lock + FA error surface),
    // then re-read state and verify before any success message.
    async function mutate(state, fn, verify, doneText) {
      const ok = await act(async () => {
        await fn();
        await load(state);
        if (verify && !verify(state)) throw translate(Error('VERIFY_FAILED'));
        return null; // never let act() treat a dispatch envelope as config
      }, doneText);
      draw();
      return ok;
    }

    /* ---------------- subscription refresh ---------------- */
    function subscriptionCard(state) {
      const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'اشتراک‌ها و تازه‌سازی'), body);
      const blocked = sectionState(state, 'vpn', 'دادهٔ اشتراک‌ها');
      if (blocked) return card(blocked);
      const subs = Array.isArray(state.vpn.subscriptions) ? state.vpn.subscriptions : null;
      const refreshSupported = supported(state, 'refreshSubscription');
      const rows = (subs ?? []).map((s) => [
        ltr(s.sourceId ?? '؟'),
        s.enabled === false ? 'غیرفعال' : 'فعال',
        Number.isFinite(s.nodeCount) ? faNum(s.nodeCount) : unknown(),
        msOrUnknown(s.lastSuccessMs),
        msOrUnknown(s.lastAttemptMs),
        Number.isFinite(s.consecutiveFailures) && s.consecutiveFailures > 0
          ? h('span', { class: 'bad' }, faNum(s.consecutiveFailures) + ' خطای پیاپی')
          : faNum(0),
        s.expired ? h('span', { class: 'bad' }, 'منقضی') : '—',
        admin()
          ? h('button', {
              type: 'button', disabled: isBusy() || state.loading || refreshSupported === false,
              'aria-label': 'تازه‌سازی اشتراک ' + (s.sourceId ?? ''),
              title: refreshSupported === false ? errorFa.FETCHER_REQUIRED : '',
              onclick: async () => {
                if (!confirmFn('اشتراک «' + s.sourceId + '» از سرور تازه‌سازی شود؟ پروفایل‌ها ممکن است عوض شوند.')) return;
                const before = s.lastSuccessMs ?? null;
                await mutate(state,
                  () => dispatch('refreshSubscription', { sourceId: s.sourceId }),
                  (st) => {
                    const now = st.vpn?.subscriptions?.find((x) => x.sourceId === s.sourceId);
                    return !!now && Number.isFinite(now.lastSuccessMs) && now.lastSuccessMs !== before;
                  },
                  'اشتراک تازه‌سازی و در وضعیت سرور تأیید شد.');
              },
            }, 'تازه‌سازی')
          : '',
      ]);
      return card([
        subs === null
          ? h('p', { class: 'unknown' }, 'فهرست اشتراک‌ها از سرور نیامده است (UNAVAILABLE).')
          : subs.length
            ? table(['منبع', 'وضعیت', 'گره‌ها', 'آخرین موفقیت', 'آخرین تلاش', 'خطاها', 'انقضا', ''], rows)
            : empty('اشتراکی ثبت نشده است؛ متن اشتراک را در بخش VPN دستی وارد کنید.'),
        refreshSupported === false
          ? h('p', { class: 'dim' }, 'به‌روزرسانی خودکار از سرور پشتیبانی نمی‌شود (UNAVAILABLE)؛ دکمه‌ها غیرفعال‌اند و متن را باید دستی در بخش VPN وارد کنید. پنل هیچ آدرسی را خودش واکشی نمی‌کند.')
          : refreshSupported === undefined
            ? h('p', { class: 'dim' }, 'پشتیبانی سرور از تازه‌سازی خودکار نامشخص است (UNKNOWN)؛ اگر سرور رد کند، خطا نمایش داده می‌شود و موفقیت اعلام نمی‌شود.')
            : null,
        state.vpn.ledger
          ? h('p', { class: 'dim' }, state.vpn.ledger.persistence === 'in-memory'
              ? 'دفتر مصرف فقط در حافظه است و با ری‌استارت پاک می‌شود؛ پایدار (persistent) نیست.'
              : 'ماندگاری دفتر مصرف: ' + (state.vpn.ledger.persistence ?? 'نامشخص (UNKNOWN)'))
          : null,
      ]);
    }

    /* ---------------- profile select ---------------- */
    function profileCard(state) {
      const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'انتخاب پروفایل تونل'), body);
      const blocked = sectionState(state, 'vpn', 'دادهٔ پروفایل‌ها');
      if (blocked) return card(blocked);
      const v = state.vpn;
      const profiles = Array.isArray(v.profiles) ? v.profiles : null;
      const active = v.tunnelHealth?.activeSelection ?? null;
      const activeId = active?.profileId ?? null;
      const chosen = state.selectedProfileId ?? activeId;
      const healthFa = (p) => {
        const s = String(p.health?.status ?? p.healthState ?? '').toUpperCase();
        if (!s || s === 'UNKNOWN') return unknown();
        const cls = s === 'HEALTHY' ? 'ok' : (s === 'DOWN' || s === 'FAILED' || s === 'UNHEALTHY') ? 'bad' : 'unknown';
        return h('span', { class: cls }, s);
      };
      const rows = (profiles ?? []).slice(0, 50).map((p) => {
        const id = p.profileId ?? p.id ?? null;
        return [
          h('input', {
            type: 'radio', name: 'persistent-profile', disabled: !admin() || p.enabled === false || id == null,
            checked: id != null && id === chosen,
            'aria-label': 'انتخاب پروفایل ' + (p.displayName ?? p.name ?? id ?? ''),
            onchange: () => { state.selectedProfileId = id; draw(); },
          }),
          (p.displayName ?? p.name ?? id ?? '؟') + (id != null && id === activeId ? ' · فعال فعلی' : ''),
          ltr(p.protocol ?? '؟'),
          p.server ? ltr(p.server + (p.port ? ':' + p.port : '')) : unknown(),
          healthFa(p),
          p.enabled === false ? 'غیرفعال' : 'فعال',
        ];
      });
      const busyNow = isBusy() || state.loading;
      return card([
        h('p', { class: 'dim' },
          'انتخاب فعال: ' + (activeId ? '' : 'هیچ‌کدام/نامشخص (UNKNOWN)'),
          activeId ? ltr(activeId) : null,
          v.tunnelHealth?.selectionReason?.reason
            ? ' · دلیل: ' + v.tunnelHealth.selectionReason.reason : '',
          ' · سلامت پروفایل از پروب است؛ عبور واقعی ترافیک تأیید نشده است.'),
        profiles === null
          ? h('p', { class: 'unknown' }, 'فهرست پروفایل‌ها از سرور نیامده است (UNAVAILABLE).')
          : profiles.length
            ? table(['انتخاب', 'پروفایل', 'پروتکل', 'سرور', 'سلامت پروب', 'وضعیت'], rows)
            : empty('پروفایلی وارد نشده است.'),
        profiles && profiles.length > 50
          ? h('p', { class: 'dim' }, 'فقط ۵۰ پروفایل اول نمایش داده می‌شود (از ' + faNum(profiles.length) + ').') : null,
        admin() && profiles?.length
          ? h('div', { class: 'row' },
              // Manual pick = setManualOverride. selectProfile takes no
              // profileId in the contract; it re-runs automatic selection.
              h('button', {
                type: 'button', class: 'primary', disabled: busyNow || chosen == null || chosen === activeId,
                onclick: async () => {
                  if (!confirmFn('پروفایل انتخاب‌شده به‌صورت دستی فعال شود؟ انتخاب خودکار تا لغو دستی کنار می‌رود.')) return;
                  await mutate(state,
                    () => dispatch('setManualOverride', { profileId: chosen }),
                    (st) => st.vpn?.tunnelHealth?.activeSelection?.profileId === chosen,
                    'پروفایل دستی فعال و در وضعیت سرور تأیید شد.');
                },
              }, 'فعال‌کردن دستی انتخاب‌شده'),
              h('button', {
                type: 'button', disabled: busyNow,
                onclick: async () => {
                  await mutate(state,
                    async () => {
                      await dispatch('setManualOverride', { profileId: null });
                      await dispatch('selectProfile', {});
                    },
                    (st) => !!st.vpn?.tunnelHealth?.activeSelection?.profileId,
                    'انتخاب خودکار انجام و پروفایل فعال در وضعیت سرور تأیید شد.');
                  state.selectedProfileId = null; draw();
                },
              }, 'بازگشت به انتخاب خودکار'))
          : admin() ? null : h('p', { class: 'dim' }, 'انتخاب پروفایل فقط برای مدیر است.'),
      ]);
    }

    /* ---------------- tunnel start / stop / restart ---------------- */
    function tunnelCard(state) {
      const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'فرایند تونل‌ها (شروع/توقف/ری‌استارت)'), body);
      const blocked = sectionState(state, 'vpn', 'دادهٔ فرایند تونل‌ها');
      if (blocked) return card(blocked);
      const tunnels = state.vpn.processHealth?.tunnels;
      if (!Array.isArray(tunnels) || !tunnels.length) {
        return card([
          h('p', { class: 'unknown' }, 'هیچ فرایند تونلی ثبت نشده است (UNAVAILABLE)؛ دکمه‌ای ساخته نمی‌شود و شروع تونل از این پنل ممکن نیست.'),
          h('p', { class: 'dim' }, 'تونل‌های بخش VPN فقط تنظیمات‌اند و به‌معنای فرایند در حال اجرا نیستند.'),
        ]);
      }
      const transitional = ['STARTING', 'CONNECTING', 'STOPPING', 'RECONNECTING'];
      const running = ['CONNECTED', 'DEGRADED'];
      const stateFa = (s) => ({
        CONNECTED: 'متصل', DEGRADED: 'متصل با افت کیفیت', STOPPED: 'متوقف',
        FAILED: 'ناموفق', STARTING: 'در حال شروع', CONNECTING: 'در حال اتصال',
        STOPPING: 'در حال توقف', RECONNECTING: 'در حال اتصال دوباره',
      }[s] ?? null);
      const action = (t, op, label, cls) => h('button', {
        type: 'button', class: cls ?? '', 'aria-label': label + ' تونل ' + t.id,
        disabled: isBusy() || state.loading || transitional.includes(t.state)
          || (op === 'startTunnel' && running.includes(t.state))
          || (op !== 'startTunnel' && !running.includes(t.state)),
        onclick: async () => {
          if (op !== 'startTunnel' && !confirmFn(label + ' تونل «' + t.id + '» انجام شود؟ اتصال فعلی قطع می‌شود.')) return;
          await mutate(state,
            () => dispatch(op, { tunnelId: t.id }),
            (st) => {
              const now = st.vpn?.processHealth?.tunnels?.find((x) => x.id === t.id);
              if (!now) return false;
              return op === 'stopTunnel'
                ? now.state === 'STOPPED'
                : running.includes(now.state) || transitional.includes(now.state);
            },
            label + ' تونل انجام و وضعیت تازه از سرور خوانده شد؛ سلامت ترافیک جداگانه سنجیده می‌شود.');
        },
      }, label);
      return card([
        h('p', { class: 'dim' }, 'منشأ دادهٔ فرایند: ' + provFa(state.vpn.processHealth.provenance)
          + ' · وضعیت فرایند، سلامت عبور ترافیک را ثابت نمی‌کند.'),
        table(['تونل', 'موتور', 'وضعیت فرایند', 'آخرین خطا', 'عملیات'],
          tunnels.map((t) => [
            ltr(t.id), ltr(t.engine ?? '؟'),
            stateFa(t.state)
              ? h('span', { class: running.includes(t.state) ? 'ok' : t.state === 'FAILED' ? 'bad' : 'unknown' },
                  stateFa(t.state) + ' (' + t.state + ')')
              : unknown(),
            t.lastError ? ltr(t.lastError) : '—',
            admin()
              ? h('div', { class: 'row' },
                  action(t, 'startTunnel', 'شروع'),
                  action(t, 'stopTunnel', 'توقف', 'danger'),
                  action(t, 'restartTunnel', 'ری‌استارت'))
              : 'فقط مدیر',
          ])),
      ]);
    }

    /* ---------------- quota / usage per device ---------------- */
    // Source: GET /api/status -> config.devices[] {dailyBytes, monthlyBytes}
    // (0 = unlimited) and usage.today/thisMonth['d'+id] = [upBytes, downBytes]
    // (same shape the status tab reads). A missing usage entry is UNKNOWN,
    // never rendered as zero — unlike the status tab's [0,0] default.
    function quotaCard(state) {
      const status = getStatus();
      const devices = status?.config?.devices;
      const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'سهمیه و مصرف هر دستگاه'), body);
      if (!Array.isArray(devices)) {
        return card(h('p', { class: 'unknown' }, 'فهرست دستگاه‌ها از سرور نیامده است (UNAVAILABLE)؛ مصرفی ساخته نمی‌شود.'));
      }
      if (!devices.length) return card(empty('برای دیدن سهمیه، اول در بخش «دستگاه‌ها» دستگاه اضافه کنید.'));
      const usageOf = (period, id) => {
        const v = status.usage?.[period]?.['d' + id];
        return Array.isArray(v) && v.length >= 2 && v.every((n) => Number.isFinite(n) && n >= 0)
          ? { up: v[0], down: v[1], total: v[0] + v[1] } : null;
      };
      const cell = (used, limit, label) => {
        if (!used) return unknown();
        if (!Number.isFinite(limit) || limit <= 0) {
          return h('span', {}, size(used.total), ' · بدون سقف');
        }
        const pct = Math.min(999, Math.round((used.total / limit) * 100));
        const cls = used.total >= limit ? 'bad' : pct >= 80 ? 'unknown' : 'ok';
        const word = used.total >= limit ? 'سهمیه تمام شده' : pct >= 80 ? 'نزدیک سقف' : 'در محدوده';
        return h('span', {},
          size(used.total), ' از ', size(limit), ' (', faNum(pct), '٪) ',
          h('meter', {
            min: '0', max: String(limit), value: String(Math.min(used.total, limit)),
            dir: 'ltr', 'aria-label': label + ': ' + pct + ' درصد سهمیه مصرف شده',
          }),
          ' ', h('span', { class: cls }, word),
          used.total < limit ? ' · باقی‌مانده: ' : '', used.total < limit ? size(limit - used.total) : '');
      };
      return card([
        status.usage
          ? null
          : h('p', { class: 'unknown' }, 'دادهٔ مصرف از سرور نیامده است (UNAVAILABLE)؛ صفر فرض نمی‌شود.'),
        table(['دستگاه', 'امروز (دانلود/آپلود)', 'سهمیهٔ روزانه', 'این ماه (دانلود/آپلود)', 'سهمیهٔ ماهانه'],
          devices.map((d) => {
            const day = usageOf('today', d.id);
            const month = usageOf('thisMonth', d.id);
            const pair = (u) => (u ? h('span', {}, size(u.down), ' / ', size(u.up)) : unknown());
            return [d.name ?? ('دستگاه ' + d.id), pair(day),
              cell(day, d.dailyBytes, 'سهمیهٔ روزانهٔ ' + (d.name ?? d.id)), pair(month),
              cell(month, d.monthlyBytes, 'سهمیهٔ ماهانهٔ ' + (d.name ?? d.id))];
          })),
        h('p', { class: 'dim' }, 'صفر در تنظیمات یعنی بدون سقف. سهمیهٔ گروه بین اعضا مشترک است و اینجا دوباره شمرده نمی‌شود. ویرایش سقف‌ها در بخش «دستگاه‌ها» و از مسیر تراکنش تنظیمات است.'),
      ]);
    }

    /* ---------------- WAN / bonding / health / modem ---------------- */
    function wanBondingCard(state) {
      const body = [];
      const wanBlocked = sectionState(state, 'wan', 'دادهٔ خط‌های اینترنت (WAN)');
      if (wanBlocked) body.push(wanBlocked);
      else {
        const w = state.wan;
        const wans = Array.isArray(w.wans) ? w.wans : [];
        body.push(h('p', {},
          'منشأ دادهٔ WAN: ', h('span', { class: w.provenance === 'LIVE' ? 'ok' : 'unknown' }, provFa(w.provenance)),
          ' · محیط: ' + (w.environment ?? 'LAB')
          + (w.provenance === 'LIVE' && (w.environment ?? 'LAB') === 'LAB'
            ? ' — این LIVE آزمایشگاهی است، نه مودم واقعی.' : '')));
        body.push(wans.length
          ? table(['خط', 'سلامت', 'تأخیر', 'دریافت', 'ارسال', 'منشأ', 'مشاهده'],
              wans.map((x) => [
                x.name ?? ltr(x.id ?? '؟'),
                !x.health || x.health === 'UNKNOWN' ? unknown()
                  : h('span', { class: x.health === 'HEALTHY' ? 'ok' : x.health === 'DOWN' ? 'bad' : 'unknown' }, x.health),
                Number.isFinite(x.latencyMs) ? ltr(x.latencyMs.toFixed(1) + ' ms') : unknown(),
                bytesOrUnknown(x.rxBytes), bytesOrUnknown(x.txBytes),
                provFa(x.provenance), dateOrUnknown(x.observedAt),
              ]))
          : h('p', { class: 'unknown' }, 'دادهٔ WAN در دسترس نیست (UNAVAILABLE)؛ خطی ساخته نمی‌شود.'));
        if (Array.isArray(w.warnings) && w.warnings.length) {
          body.push(h('p', { class: 'dim' }, 'هشدارهای WAN: ', ltr(w.warnings.join('، '))));
        }
      }

      const bondBlocked = sectionState(state, 'bonding', 'دادهٔ ترکیب خط‌ها (Bonding)');
      if (bondBlocked) body.push(bondBlocked);
      else {
        // GET /api/bonding returns the bonding-contract value directly:
        // {availability, mode, health, mptcp, kernel, kernelProvenance, modes}
        // — there is no `.status` field (the old tab read one and always
        // showed «نامشخص»).
        const b = state.bonding;
        const avail = b.availability ?? 'UNKNOWN';
        body.push(h('h3', {}, 'ترکیب خط‌ها (Bonding)'));
        body.push(avail === 'unavailable'
          ? h('p', { class: 'unknown' }, 'Bonding در دسترس نیست (UNAVAILABLE)؛ ترکیب سرعتی ادعا نمی‌شود.')
          : h('p', {},
              'دسترسی: ' + (avail === 'available' ? 'موجود' : avail === 'lab-only' ? 'فقط آزمایشگاهی (LAB)' : 'نامشخص (UNKNOWN)'),
              ' · روش: ', b.mode && b.mode !== 'UNKNOWN' ? ltr(b.mode) : unknown(),
              ' · سلامت: ' + (b.health && b.health !== 'UNKNOWN' ? b.health : 'نامشخص (UNKNOWN)'),
              ' · MPTCP: ' + (b.mptcp?.capable === true ? 'پشتیبانی می‌شود'
                : b.mptcp?.capable === false ? 'پشتیبانی نمی‌شود' : 'نامشخص (UNKNOWN)'),
              b.verifiedTrueBonding ? ' · ترکیب واقعی تأیید شده است.' : ' · ترکیب واقعی تأیید نشده است.'));
        // Observer contract (hn_mptcp_observer): subflow paths never prove
        // per-path payload, so the label stays UNVERIFIED.
        body.push(h('p', { class: 'unknown' },
          'مشاهده‌گر MPTCP: ', ltr(b.observer?.status ?? 'UNVERIFIED'),
          b.observer?.reason ? ' · ' + '' : '', b.observer?.reason ? ltr(b.observer.reason) : '',
          Array.isArray(b.observer?.paths) && b.observer.paths.length
            ? ' · مسیرها: ' + b.observer.paths.map((x) => x.wanId).join('، ') : '',
          ' — عبور داده از هر خط ثابت نشده است.'));
        body.push(h('p', { class: 'dim' },
          'کرنل: ', b.kernel?.version ? ltr(b.kernel.version) : unknown(),
          ' · منشأ کرنل: ' + provFa(b.kernelProvenance),
          Array.isArray(b.modes) && b.modes.length ? ' · روش‌های شناخته‌شده: ' : '',
          Array.isArray(b.modes) && b.modes.length ? ltr(b.modes.join('، ')) : ''));
      }

      const healthBlocked = sectionState(state, 'health', 'سلامت کلی');
      body.push(healthBlocked ?? h('p', {},
        'سلامت کلی: ' + (state.health.overall ?? 'UNKNOWN')
        + ' (سالم‌بودن فرایند، سلامت شبکه را ثابت نمی‌کند) · محیط آزمایشگاهی (LAB_ONLY).'));

      const modemBlocked = sectionState(state, 'modem', 'دادهٔ مودم');
      if (modemBlocked) body.push(modemBlocked);
      else {
        const m = state.modem;
        body.push(h('p', { class: 'dim' },
          'مودم D5H-EA62: داده تاریخی است و LIVE نیست · ZLT X28: '
          + (m.x28?.provenance === 'UNAVAILABLE' || !m.x28
            ? 'در دسترس نیست (UNAVAILABLE)' : provFa(m.x28.provenance))
          + (m.note ? ' · ' + m.note : '')));
      }
      return h('div', { class: 'card' }, h('h2', {}, 'خط‌ها، Bonding، سلامت و مودم'), body);
    }

    /* ---------------- events ---------------- */
    function eventsCard(state) {
      const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'رویدادها'), body);
      const blocked = sectionState(state, 'events', 'رویدادها');
      if (blocked) return card(blocked);
      const events = Array.isArray(state.events.events) ? state.events.events : null;
      if (events === null) return card(h('p', { class: 'unknown' }, 'فهرست رویدادها از سرور نیامده است (UNAVAILABLE).'));
      if (!events.length) return card(empty('رویدادی ثبت نشده است.'));
      const sevCls = (s) => (s === 'error' ? 'bad' : s === 'warning' ? 'unknown' : 'dim');
      return card([
        state.events.summary
          ? h('p', { class: 'dim' }, 'خلاصه: ', ltr(JSON.stringify(state.events.summary))) : null,
        table(['زمان', 'دسته', 'شدت', 'پیام'],
          events.slice().reverse().map((e) => [
            dateOrUnknown(e.at), e.category ?? unknown(),
            h('span', { class: sevCls(e.severity) }, e.severity ?? 'info'),
            h('bdi', {}, e.message ?? e.event ?? '؟'),
          ])),
      ]);
    }

    function cards(state) {
      if (!state.loaded && !state.loading) {
        // Fire-and-forget first load; do not hijack panel.js `busy`
        // (that would block status polling and act()).
        load(state).then(draw).catch(() => draw());
      }
      return [
        h('div', { class: 'row', 'aria-live': 'polite' },
          h('button', {
            type: 'button', disabled: state.loading || isBusy(),
            onclick: async () => { await load(state); draw(); say('وضعیت یکپارچه‌سازی از سرور تازه خوانده شد.'); },
          }, state.loading ? 'در حال بارگذاری…' : 'تازه‌سازی همه'),
          state.loadedAt
            ? h('span', { class: 'dim' }, 'آخرین خواندن از سرور: ' + fmtDate(state.loadedAt)
                + ' — دادهٔ زندهٔ مودم نیست (LAB).')
            : h('span', { class: 'dim' }, 'هنوز از سرور خوانده نشده است.')),
        subscriptionCard(state),
        profileCard(state),
        tunnelCard(state),
        quotaCard(state),
        wanBondingCard(state),
        eventsCard(state),
      ];
    }

    return { cards, load, dispatch };
  }

  const persistentPanel = createPersistentPanel({
    h, table, empty, api, act, admin, say, errors, fmtDate, size, i18n,
    getStatus: () => status, isBusy: () => busy, draw: () => draw(),
  });
  const views={
    status:['وضعیت',()=>{
      const use=(k,p)=>((status.usage?.[p]?.[k])??[0,0]);
      const unavail=t=>h('p',{class:'unknown'},t+' در دسترس نیست (UNAVAILABLE)؛ مقداری ساخته نمی‌شود.');
      const ov=status.overview;
      const overview=h('div',{class:'card'},h('h2',{},'نمای کلی'),
        Array.isArray(ov?.sections)&&ov.sections.length?table(['بخش','وضعیت'],ov.sections.map(s=>[s.title??s.id??'؟',h('span',{class:s.state==='OK'?'ok':s.state==='DOWN'?'bad':'unknown'},s.state==='UNKNOWN'||s.state==null?'نامشخص (UNKNOWN)':s.state==='UNAVAILABLE'?'در دسترس نیست (UNAVAILABLE)':String(s.state))]))
        :unavail('نمای کلی از سرویس نیامده است؛ وضعیت بخش‌ها نامشخص (UNKNOWN) است و'));
      return [overview,h('div',{class:'card'},h('h2',{},'خط‌های اینترنت'),Array.isArray(status.wans)?table(['خط','وضعیت','تأخیر','دریافت','ارسال',''],status.wans.map(w=>{const on=status.config.wan.enabled[w.id-1];return [WAN[w.id-1]??('WAN '+w.id),h('span',{class:!on?'dim':w.healthy==null?'unknown':w.healthy?'ok':'bad'},!on?'خاموش':w.healthy==null?'نامشخص (UNKNOWN)':w.healthy?(status.uplink===w.id?'سالم، خط اصلی':'سالم'):'قطع'),w.rttMs==null?h('span',{class:'unknown'},'نامشخص (UNKNOWN)'):h('bdi',{},w.rttMs.toFixed(1)+' ms'),w.rxBytes==null?'نامشخص':size(w.rxBytes),w.txBytes==null?'نامشخص':size(w.txBytes),
          admin()?h('div',{class:'row'},h('button',{type:'button',onclick:()=>act(()=>api('lab-outage',{wan:w.id,on:true}),'قطعی آزمایشی شروع شد.')},'قطع آزمایشی'),h('button',{type:'button',onclick:()=>act(()=>api('lab-outage',{wan:w.id,on:false}),'خط آزاد شد.')},'وصل')):''];})):unavail('دادهٔ خط‌های اینترنت')),
        h('div',{class:'card'},h('h2',{},'تونل‌ها'),!Array.isArray(status.tunnels)?unavail('دادهٔ تونل‌ها'):status.tunnels.length?table(['نام','نوع','وضعیت','تأخیر'],status.tunnels.map(t=>[t.name,t.type==='vless'?'VLESS':'WireGuard',h('span',{class:t.healthy==null?'unknown':t.healthy?'ok':'bad'},t.healthy==null?'نامشخص (UNKNOWN)':t.healthy?'سالم':t.running?'در حال اتصال یا قطع':'خاموش'),t.rttMs?h('bdi',{},t.rttMs.toFixed(1)+' ms'):h('span',{class:'unknown'},'نامشخص (UNKNOWN)')])):empty('هنوز تونلی اضافه نشده است.')),
        h('div',{class:'card'},h('h2',{},'مصرف دستگاه‌ها'),!status.usage?unavail('دادهٔ مصرف'):status.config.devices.length?table(['دستگاه','دانلود امروز','آپلود امروز','مجموع این ماه'],status.config.devices.map(d=>[d.name,size(use('d'+d.id,'today')[1]),size(use('d'+d.id,'today')[0]),size(use('d'+d.id,'thisMonth').reduce((a,b)=>a+b,0))])):empty('برای دیدن مصرف، دستگاه‌ها را در بخش «دستگاه‌ها» اضافه کنید.')),
        h('div',{class:'card'},h('h2',{},'رویدادها'),Array.isArray(status.events)?table(['زمان','رویداد'],status.events.slice(-8).reverse().map(e=>[fmtDate(e.at),h('bdi',{},e.event+(e.wans?` WAN[${e.wans}] VPN[${e.tunnels}]`:''))])):unavail('رویدادها'))];
    }],
    devices:['دستگاه‌ها',()=>[...draft.devices.map(d=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},d.name),removeBtn(draft.devices,d,d.name,()=>{draft.rules=draft.rules.filter(r=>r.device!==d.id);for(const k of ['blocks','forwards'])draft.firewall[k]=draft.firewall[k].filter(r=>r.device!==d.id);})),
        h('div',{class:'grid'},input('نام',d,'name'),input('IPv4',d,'ipv4',{ltr:true}),input('IPv6 (اختیاری)',d,'ipv6',{ltr:true,nullable:true}),choose('گروه',d.group,[[null,'بدون گروه'],...draft.groups.map(g=>[g.id,g.name])],v=>{d.group=v;}),...limitFields(d),input('ساعت شروع مجاز',d.hours,0,{type:'number',min:0}),input('ساعت پایان مجاز',d.hours,1,{type:'number',min:1}),tick('دسترسی کاملاً بسته',d.blocked,v=>{d.blocked=v;})))),
      draft.devices.length?null:empty('هنوز دستگاهی اضافه نشده است.'),
      add('افزودن دستگاه',()=>{const id=nextId(draft.devices,200);let n=10;while(draft.devices.some(d=>d.ipv4==='10.200.0.'+n))n++;draft.devices.push({id,name:'دستگاه '+id,ipv4:'10.200.0.'+n,ipv6:'fd42:6:200::'+n,group:null,downKbit:0,upKbit:0,dailyBytes:0,monthlyBytes:0,hours:[0,24],blocked:false});}),
      h('div',{class:'card'},choose('دستگاه‌های ناشناس',draft.unknownDevices,[['allow','اجازهٔ اینترنت دارند'],['block','مسدود باشند']],v=>{draft.unknownDevices=v;})),
      h('h2',{},'گروه‌ها'),...draft.groups.map(g=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},g.name),removeBtn(draft.groups,g,g.name,()=>{for(const d of draft.devices)if(d.group===g.id)d.group=null;})),h('div',{class:'grid'},input('نام',g,'name'),...limitFields(g)))),
      add('افزودن گروه',()=>{const id=nextId(draft.groups,50);draft.groups.push({id,name:'گروه '+id,downKbit:0,upKbit:0,dailyBytes:0,monthlyBytes:0});}),
      empty('صفر یعنی بدون محدودیت. سقف و سهمیهٔ گروه بین همهٔ اعضایش مشترک است.')]],
    routes:['مسیرها',()=>{const w=draft.wan;return [h('div',{class:'card'},h('h2',{},'روش استفاده از خط‌ها'),h('div',{class:'grid'},choose('روش',w.mode,[['failover','به ترتیب اولویت'],['weighted','تقسیم بین خط‌ها'],['latency','کمترین تأخیر'],['strict','فقط خط اول']],v=>{w.mode=v;}),...w.order.map((id,i)=>choose('اولویت '+(i+1),id,[1,2,3].map(x=>[x,WAN[x-1]]),v=>{const j=w.order.indexOf(v);w.order[j]=id;w.order[i]=v;})),...(w.mode==='weighted'?WAN.map((n,i)=>input('سهم '+n,w.weights,i,{type:'number',min:1})):[]),...WAN.map((n,i)=>tick(n+' فعال',w.enabled[i],v=>{w.enabled[i]=v;})))),
      h('h2',{},'قواعد'),...draft.rules.map(r=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},deviceName(r.device)),removeBtn(draft.rules,r,'قاعده')),h('div',{class:'grid'},choose('دستگاه',r.device,deviceOptions(),v=>{r.device=v;}),
        choose('مسیر',r.action,[['preferred','ترجیحاً از خط'],['forced','فقط از خط'],['vpn','فقط از VPN']],v=>{if(v==='vpn'&&!draft.vpn.tunnels.length){say('اول در بخش VPN یک تونل اضافه کنید.');return;}r.action=v;r.wan=v==='vpn'?null:r.wan??1;r.tunnels=v==='vpn'?[draft.vpn.tunnels[0].id]:[];}),
        r.action==='vpn'?choose('تونل اصلی',r.tunnels[0],draft.vpn.tunnels.map(t=>[t.id,tunnelName(t.id)]),v=>{r.tunnels=[v,...r.tunnels.slice(1).filter(x=>x!==v)];}):choose('خط',r.wan,WAN.map((n,i)=>[i+1,n]),v=>{r.wan=v;}),
        r.action==='vpn'?choose('تونل پشتیبان',r.tunnels[1]??null,[[null,'ندارد؛ با قطع تونل اینترنت بسته شود'],...draft.vpn.tunnels.filter(t=>t.id!==r.tunnels[0]).map(t=>[t.id,tunnelName(t.id)])],v=>{r.tunnels=v?[r.tunnels[0],v]:[r.tunnels[0]];}):null,...service(r)))),
      add('افزودن قاعده',()=>draft.rules.push({device:draft.devices[0]?.id??null,action:'preferred',wan:1,tunnels:[],protocol:null,port:null})),empty('قاعدهٔ یک دستگاه یا پورت مشخص بر قاعدهٔ کلی مقدم است.'),
      h('div',{class:'card'},h('h2',{},'شبیه‌ساز مسیر (آزمایشگاهی)'),empty('ترتیب ارزیابی بسته بدون ارسال به مودم: ایزوله‌سازی مهمان/IoT ← قرنطینهٔ ناشناس ← مسدودسازی ← زمان مجاز ← سهمیه ← قاعده/VPN (Fail-Closed) ← انتخاب خط پیش‌فرض.'),h('p',{class:'dim'},'خط‌های سالم فعلی: '+i18n.isolateLtr((status.wans.filter(x=>x.healthy&&status.config.wan.enabled[x.id-1]).map(x=>WAN[x.id-1]).join(' → ')||'هیچ‌کدام'))+' · روش: '+draft.wan.mode))];}],
    vpn:['VPN',()=>{const f={name:'',text:'',dns:''};return [...status.tunnels.map(t=>{const c=draft.vpn.tunnels.find(x=>x.id===t.id);return h('div',{class:'card'},h('div',{class:'head'},h('h3',{},t.name+' · '+(t.type==='vless'?'VLESS':'WireGuard')),h('bdi',{class:'dim'},t.host+':'+t.port)),h('div',{class:'row'},
        tick('فعال',!!c?.enabled,v=>{if(!c)draft.vpn.tunnels.push({id:t.id,enabled:v,bond:false});else c.enabled=v;draw();}),c&&t.type==='vless'?tick('ترکیب سرعت همهٔ خط‌ها (سرور باید MPTCP داشته باشد)',c.bond,v=>{c.bond=v;}):null,
        c?(admin()?h('button',{type:'button',class:'danger',onclick:()=>{if(draft.rules.some(r=>r.tunnels.includes(t.id))){say('یک قاعدهٔ مسیر از این تونل استفاده می‌کند؛ اول آن را عوض کنید.');return;}draft.vpn.tunnels=draft.vpn.tunnels.filter(x=>x!==c);sync();draw();}},'برداشتن از تنظیمات'):null):admin()?h('button',{type:'button',class:'danger',onclick:()=>{if(confirm('کلید این تونل برای همیشه پاک شود؟'))act(()=>api('profile-remove',{id:t.id}),'تونل پاک شد.').then(draw);}},'پاک کردن کلید'):null));}),
      admin()?h('form',{class:'card',onsubmit:async e=>{e.preventDefault();const id=nextId(status.tunnels,8);if(await act(()=>api('profile-import',{id,name:f.name.trim(),text:f.text,dns:f.dns.split(/[\s,]+/).filter(Boolean)}),'تونل اضافه شد. آن را فعال و سپس اعمال کنید.'))draw();}},h('h2',{},'افزودن تونل'),h('label',{},'نام',h('input',{required:true,maxLength:40,oninput:e=>{f.name=e.target.value;}})),h('label',{},'متن فایل WireGuard یا لینک vless://',h('textarea',{dir:'ltr',required:true,spellcheck:false,oninput:e=>{f.text=e.target.value;}})),h('label',{},'سرور DNS داخل تونل (فقط برای VLESS)',h('input',{dir:'ltr',oninput:e=>{f.dns=e.target.value;}})),h('button',{class:'primary'},'افزودن')):null,
      admin()?h('div',{class:'card'},h('h2',{},'پیش‌نمایش و ایمپورت اشتراک (فقط VLESS)'),
        empty('آفلاین و بدون درخواست خودکار به اینترنت: متن اشتراک (لینک‌ها یا Base64) را بچسبانید. لینک‌های خام و کلیدها در پاسخ سرور برگردانده نمی‌شوند.'),
        h('label',{},'متن اشتراک یا Base64',h('textarea',{dir:'ltr',spellcheck:false,oninput:e=>{sub.text=e.target.value;}},sub.text)),
        h('label',{},'سرور DNS داخل تونل (IPv4، با کاما یا فاصله)',h('input',{dir:'ltr',placeholder:'1.1.1.1',value:sub.dns,oninput:e=>{sub.dns=e.target.value;}})),
        h('div',{class:'row'},h('button',{type:'button',disabled:busy,onclick:async()=>{const res=await act(async()=>{const p=await api('subscription-preview',{text:sub.text});sub.preview=p;sub.selected=0;return null;},'اشتراک بررسی شد.');if(res)draw();}},'بررسی اشتراک'),
          sub.preview?h('button',{type:'button',onclick:()=>{sub={text:'',dns:'',preview:null,selected:0};draw();}},'پاک کردن'):null),
        sub.preview?[h('p',{class:'dim'},`مجموع: ${sub.preview.total} · VLESS معتبر: ${sub.preview.vlessCount} · ردشده (غیراز VLESS): ${sub.preview.skippedNonVless} · نامعتبر: ${sub.preview.invalidCount}`),
          sub.preview.nodes.length?[table(['انتخاب','نام','سرور'],sub.preview.nodes.map(n=>[
            h('input',{type:'radio',name:'sub-node',checked:sub.selected===n.index,'aria-label':'انتخاب '+n.name,onchange:()=>{sub.selected=n.index;}}),
            n.name,
            h('bdi',{},n.host+(n.port?':'+n.port:''))
          ])),
          h('button',{type:'button',class:'primary',disabled:busy,onclick:async()=>{let id;try{id=nextId(status.tunnels,8);}catch(err){say(errors[err.message]??'انجام نشد ('+err.message+')');return;}const dns=sub.dns.split(/[\s,]+/).filter(Boolean);if(await act(()=>api('subscription-import',{text:sub.text,index:sub.selected,id,dns}),'گرهٔ انتخاب‌شده اضافه شد. آن را فعال و سپس اعمال کنید.')){sub={text:'',dns:'',preview:null,selected:0};draw();}}},'افزودن گرهٔ انتخاب‌شده')]:empty('هیچ گرهٔ معتبر VLESS در این متن پیدا نشد.')]:null):null,
      empty('کلیدها فقط داخل Gateway می‌مانند و در پنل یا پشتیبان نمایش داده نمی‌شوند.')];}],
    security:['فایروال و DNS',()=>{const fw=draft.firewall;return [h('h2',{},'مسدودسازی'),...fw.blocks.map(b=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},deviceName(b.device)),removeBtn(fw.blocks,b,'مسدودسازی')),h('div',{class:'grid'},choose('دستگاه',b.device,deviceOptions(),v=>{b.device=v;}),...service(b),input('مقصد (خالی یعنی همه)',b,'destination',{ltr:true,nullable:true})))),add('افزودن مسدودسازی',()=>fw.blocks.push({device:draft.devices[0]?.id??null,protocol:null,port:null,destination:null})),
      h('h2',{},'بازکردن پورت'),...fw.forwards.map(p=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},deviceName(p.device)),removeBtn(fw.forwards,p,'پورت')),h('div',{class:'grid'},choose('خط',p.wan,WAN.map((n,i)=>[i+1,n]),v=>{p.wan=v;}),choose('پروتکل',p.protocol,[['tcp','TCP'],['udp','UDP']],v=>{p.protocol=v;}),input('پورت بیرونی',p,'port',{type:'number',min:1}),choose('دستگاه',p.device,draft.devices.map(d=>[d.id,d.name]),v=>{p.device=v;}),input('پورت دستگاه',p,'toPort',{type:'number',min:1})))),draft.devices.length?add('افزودن پورت',()=>fw.forwards.push({wan:1,protocol:'tcp',port:8080,device:draft.devices[0].id,toPort:8080})):empty('برای بازکردن پورت، اول یک دستگاه اضافه کنید.'),
      h('div',{class:'card'},h('h2',{},'DNS'),h('div',{class:'grid'},h('label',{},'سرورهای DNS',h('input',{dir:'ltr',value:draft.dns.upstreams.join(', '),disabled:!admin(),oninput:e=>{draft.dns.upstreams=e.target.value.split(/[\s,]+/).filter(Boolean);sync();}})),tick('همهٔ درخواست‌های DNS از Gateway بگذرند',draft.dns.enforce,v=>{draft.dns.enforce=v;})),h('label',{},'دامنه‌های مسدود (هر خط یکی)',h('textarea',{dir:'ltr',disabled:!admin(),oninput:e=>{draft.dns.blocked=e.target.value.toLowerCase().split(/\s+/).filter(Boolean);sync();}},draft.dns.blocked.join('\n'))))];}],
    history:['تاریخچه و پشتیبان',()=>[h('div',{class:'card'},h('h2',{},'نسخه‌های قبلی'),h('p',{},'نسخهٔ فعلی: '+status.revision+(status.pendingSeconds!==null?' (در انتظار تأیید)':'')),
        h('p',{class:'dim'},status.pendingSeconds!==null&&status.history.length?'آخرین نسخهٔ مطمئن (LKG): '+status.history[status.history.length-1].revision+' — تغییر فعلی هنوز تأیید نشده است.':'آخرین نسخهٔ مطمئن (LKG): '+status.revision+' — همین تنظیمات فعال تأییدشده است.'),status.history.length?table(['نسخه','ذخیره‌شده در',''],[...status.history].reverse().map(r=>[String(r.revision),fmtDate(r.at),admin()?h('button',{type:'button',onclick:async()=>{if(await act(()=>api('restore',{target:r.revision,revision:status.revision,confirmSeconds:60}))){draft=clone(status.config);sync();draw();}}},'برگشت به این نسخه'):''])):empty('هنوز نسخهٔ قبلی وجود ندارد.')),
      h('div',{class:'card'},h('h2',{},'پشتیبان'),admin()?[h('p',{class:'dim'},'پشتیبان روی سرور از تنظیمات فعال ساخته می‌شود. انتخاب فایل فقط پیش‌نمایش نشان می‌دهد و چیزی را تغییر نمی‌دهد؛ بازگردانی بعد از پیش‌نمایش و با تأیید شما انجام می‌شود.'),h('div',{class:'row'},h('button',{type:'button',disabled:busy,onclick:exportBackup},'دریافت پشتیبان امن (SHA-256)'),h('label',{for:'backup-file'},'انتخاب فایل پشتیبان برای پیش‌نمایش',h('input',{id:'backup-file',type:'file',accept:'.json,application/json',disabled:busy,onchange:previewBackupFile}))),backupPreview()]:empty('پشتیبان‌گیری، پیش‌نمایش و بازگردانی فقط برای مدیر است.')),
      admin()?h('div',{class:'card'},h('h2',{},'تشخیص و پشتیبانی'),h('p',{class:'dim'},'بستهٔ تشخیصی شامل نسخه، تاریخچه، خلاصهٔ دستگاه‌ها و لاگ حسابرسی است؛ رازها (گذرواژه، کلید، لینک اشتراک) حذف شده‌اند.'),h('button',{type:'button',disabled:busy,onclick:exportDiagnostics},'دریافت بستهٔ تشخیصی (بدون راز)')):null,
      h('div',{class:'card'},choose('منطقهٔ زمانی سهمیه و ساعت مجاز',draft.time.utcOffsetMinutes,[...new Map([[210,'تهران (+3:30)'],[0,'UTC'],[draft.time.utcOffsetMinutes,null]].map(([v,t])=>[v,t])).keys()].map(v=>[v,v===210?'تهران (+3:30)':v===0?'UTC':v+' دقیقه']),v=>{draft.time.utcOffsetMinutes=v;}))]],

    setup:['راه‌اندازی و قالب‌ها',()=>{
      const ps=productState;
      const load=async()=>{try{
        ps.templates=await api('templates?pageSize=50');
        ps.capabilities=await api('capabilities/registry?pageSize=50');
        draw();}catch(e){sayError(errors[e.message]??'بارگذاری نشد ('+e.message+')');}};
      if(!ps.templates&&!busy){busy=true;load().finally(()=>{busy=false;});}
      const searchCard=h('div',{class:'card'},h('h2',{},'جست‌وجوی سراسری تنظیمات'),
        h('form',{role:'search','aria-label':'جست‌وجو در تنظیمات فعال',onsubmit:async e=>{e.preventDefault();
          const q=ps.searchQ.trim();if(q.length<2){say('دست‌کم دو حرف بنویسید.');return;}
          await act(async()=>{ps.search=await api('search?q='+encodeURIComponent(q)+'&pageSize=50');return null;});draw();
          $('search-results-title')?.focus();}},
          h('label',{for:'global-search'},'جست‌وجو در تنظیمات فعال (رازها نشان داده نمی‌شوند)',
            h('input',{id:'global-search',type:'search',value:ps.searchQ,autocomplete:'off',
              oninput:e=>{ps.searchQ=e.target.value;}})),
          h('button',{type:'submit',class:'primary',disabled:busy},'جست‌وجو')),
        ps.search?[h('h3',{id:'search-results-title',tabindex:'-1'},`نتایج (${ps.search.total})`),
          ps.search.results.length?h('ul',{class:'diff','aria-live':'polite'},ps.search.results.map(r=>h('li',{},codeText(r.path),': ',h('bdi',{},bval(r.value))))):empty('موردی پیدا نشد.'),
          ps.search.truncated?h('p',{class:'dim'},'نتایج بیشتر از سقف نمایش است؛ جست‌وجو را دقیق‌تر کنید.'):null]:null);
      const wiz=h('div',{class:'card'},h('h2',{},'ویزارد راه‌اندازی'),
        h('p',{class:'dim'},'ویزارد فقط پیش‌نویس می‌سازد و چیزی اعمال نمی‌کند؛ اعمال از مسیر تراکنش با پیش‌نمایش و تأیید شماست.'),
        h('div',{class:'row'},h('button',{type:'button',disabled:busy,onclick:async()=>{
          await act(async()=>{ps.wizard=await api('wizard/validate',{answers:{wanMode:draft.wan?.mode??'failover',
            enabledWans:draft.wan?.enabled??[true,false,false],dnsServers:draft.dns?.upstreams??['1.1.1.1'],
            unknownDevices:draft.unknownDevices??'block',utcOffsetMinutes:draft.time?.utcOffsetMinutes??210}});return null;});
          draw();}},'ساخت پیش‌نویس از تنظیمات فعلی')),
        ps.wizard?[h('p',{class:ps.wizard.ok?'ok':'bad','aria-live':'polite'},
            ps.wizard.ok?'پیش‌نویس ویزارد معتبر است و اعمال نشده است.':'پیش‌نویس معتبر نیست: '+ps.wizard.errors.map(e=>e.field).join('، ')),
          ps.wizard.fragment?h('pre',{dir:'ltr','aria-label':'پیش‌نویس ویزارد'},JSON.stringify(ps.wizard.fragment,null,2)):null]:null);
      const tpl=h('div',{class:'card'},h('h2',{},'قالب‌های تنظیمات'),
        !ps.templates?empty('در حال بارگذاری قالب‌ها…'):
        table(['قالب','توضیح',''],ps.templates.items.map(t=>[t.titleFa,t.descriptionFa,
          h('button',{type:'button','aria-label':'پیش‌نمایش قالب '+t.titleFa,disabled:busy,onclick:async()=>{
            await act(async()=>{ps.templatePreview=await api('templates/preview',{id:t.id});return null;});draw();
            $('template-preview-title')?.focus();}},'پیش‌نمایش')])),
        ps.templatePreview?[h('h3',{id:'template-preview-title',tabindex:'-1'},'پیش‌نمایش: '+ps.templatePreview.titleFa),
          h('p',{class:ps.templatePreview.ok?'ok':'bad','aria-live':'polite'},
            ps.templatePreview.ok?'قالب معتبر است؛ چیزی اعمال نشده است.':'قالب معتبر نیست.'),
          h('pre',{dir:'ltr','aria-label':'محتوای قالب'},JSON.stringify(ps.templatePreview.fragment,null,2))]:null);
      const caps=h('div',{class:'card'},h('h2',{},'رجیستری قابلیت‌ها'),
        !ps.capabilities?empty('در حال بارگذاری…'):
        [h('p',{class:'dim'},ps.capabilities.noteFa),
         table(['قابلیت','وضعیت'],ps.capabilities.capabilities.map(c=>[c.titleFa,
           h('span',{class:c.status==='IMPLEMENTED'?'ok':c.status==='UNKNOWN'?'unknown':'dim'},
             c.status==='UNKNOWN'?'نامشخص (UNKNOWN)':c.status)]))]);
      return [searchCard,wiz,tpl,caps];
    }],

    integration:['یکپارچه‌سازی VPN و شبکه', () =>
      persistentPanel.cards(productState.persistent ??= {})],
    help:['راهنما و بازیابی',()=>{
      const ps=productState;
      if(!ps.help&&!busy){busy=true;api('help?pageSize=50').then(r=>{ps.help=r;draw();})
        .catch(()=>{ps.help={items:[
          {titleFa:'بازیابی آفلاین',bodyFa:'سرویس آزمایشگاهی را دوباره اجرا کنید، وارد شوید، از «تاریخچه و پشتیبان» نسخه مطمئن (LKG) را برگردانید یا فایل پشتیبان را اول پیش‌نمایش کنید.'},
          {titleFa:'محیط آزمایشگاهی',bodyFa:'این پنل به مودم واقعی وصل نیست (LAB_ONLY).'}]};draw();})
        .finally(()=>{busy=false;});}
      return [h('div',{class:'card'},h('h2',{},'راهنما و بازیابی آفلاین'),
        h('p',{class:'dim'},'این راهنما داخل خود پنل است و بدون اینترنت کار می‌کند.'),
        !ps.help?empty('در حال بارگذاری…'):ps.help.items.map(t=>h('section',{'aria-label':t.titleFa},
          h('h3',{},t.titleFa),h('p',{},t.bodyFa))))];
    }],
  };
  function draw(){
    $('tabs').replaceChildren(...Object.entries(views).map(([id,[t]])=>h('button',{type:'button',role:'tab',id:'tab-'+id,'aria-controls':'view','aria-selected':String(id===tab),tabindex:id===tab?'0':'-1',onclick:()=>{tab=id;draw();},onkeydown:e=>{const ids=Object.keys(views);let i=ids.indexOf(id);if(e.key==='ArrowLeft')i=(i+1)%ids.length;else if(e.key==='ArrowRight')i=(i-1+ids.length)%ids.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=ids.length-1;else return;e.preventDefault();tab=ids[i];draw();$('tab-'+tab)?.focus();}},t)));
    $('view').setAttribute('aria-labelledby','tab-'+tab);
    $('view').replaceChildren(...views[tab][1]().flat().filter(Boolean));
  }
  $('login-form').addEventListener('submit',async e=>{e.preventDefault();key=$('key').value.trim();try{const s=await api('status');if(!s||typeof s.config!=='object'||!s.config)throw Error('BAD_RESPONSE');status=s;draft=clone(status.config);$('key').value='';$('login').hidden=true;$('app').hidden=false;say('');sync();draw();}catch(x){key='';status=null;sayError(errors[x.message]??'اتصال برقرار نشد.');}});
  $('preview').addEventListener('click',previewTx);
  $('apply').addEventListener('click',async()=>{
    if(!txReady()){sayError(errors.PREVIEW_REQUIRED);previewTx();return;}
    if(staleDraft){sayError(errors.REVISION_CONFLICT);return;}
    if(!confirm(`تراکنش اعمال شود؟ ${txPreview.changes.length} تغییر روی نسخهٔ ${status.revision}؛ بعد از اعمال و راستی‌آزمایی، ۶۰ ثانیه برای تأیید نهایی دارید وگرنه بازگشت خودکار به LKG (${lkgRevision()}) انجام می‌شود.`))return;
    const before=status.revision,wanted=JSON.stringify(draft);
    const ok=await act(async()=>{
      let applied;try{applied=await api('config',{config:draft,revision:before,confirmSeconds:60});}
      catch(err){if(err.message==='REVISION_CONFLICT'){try{status=await api('status');}catch{}staleDraft=true;txPreview=null;renderTx();}throw err;}
      if(!applied||typeof applied.config!=='object')throw Error('VERIFY_FAILED');
      const verified=await api('status'); // verify against server truth
      if(verified.revision===before||JSON.stringify(verified.config)!==wanted){status=verified;throw Error('VERIFY_FAILED');}
      return verified;
    });
    if(ok){txPreview=null;renderTx();draft=clone(status.config);sync();draw();say('اعمال و راستی‌آزمایی شد (نسخهٔ '+status.revision+'). برای نگه‌داشتن، «نگه‌داشتن تغییرات» را بزنید؛ وگرنه بازگشت خودکار انجام می‌شود.',15000);}
    else{sync();draw();}
  });
  $('discard').addEventListener('click',()=>{if(changed()&&!confirm('پیش‌نویس ذخیره‌نشده دور انداخته شود؟ تنظیمات فعال سرور دست نخورده می‌ماند.'))return;draft=clone(status.config);staleDraft=false;txPreview=null;renderTx();sync();draw();say('پیش‌نویس لغو شد؛ تنظیمات فعال سرور نمایش داده می‌شود.');});
  $('confirm-yes').addEventListener('click',async()=>{const ok=await act(async()=>{const r=await api('confirm',{revision:status.revision});const v=await api('status');if(v.pendingSeconds!==null&&v.pendingSeconds!==undefined)throw Error('VERIFY_FAILED');return v;});if(ok){draft=clone(status.config);say('تأیید نهایی و راستی‌آزمایی شد؛ نسخهٔ مطمئن (LKG) حالا '+status.revision+' است.',12000);}sync();draw();});
  $('confirm-no').addEventListener('click',async()=>{const ok=await act(async()=>{await api('revert',{});const v=await api('status');if(v.pendingSeconds!==null&&v.pendingSeconds!==undefined)throw Error('VERIFY_FAILED');return v;});if(ok){draft=clone(status.config);txPreview=null;renderTx();say('بازگشت (Rollback) انجام و راستی‌آزمایی شد؛ نسخهٔ فعال: '+status.revision,12000);}sync();draw();});
  globalThis.addEventListener('beforeunload',e=>{if(status&&draft&&changed()){e.preventDefault();e.returnValue='';}});
  setInterval(refreshFromServer,3000);
})();
