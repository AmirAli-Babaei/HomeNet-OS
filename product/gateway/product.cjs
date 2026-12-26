'use strict';
// HN-N3B stretch: global search, config templates, setup wizard,
// capability registry, offline help, pagination. Pure/offline, LAB_ONLY.
// Nothing here applies configuration or touches hardware; previews only.
const {redactSecrets}=require('./config-backup.cjs');
const {validateQosConfig}=require('./qos.cjs');
const {validateDnsConfig}=require('./dns-policy.cjs');
const {validateRule,previewConflicts}=require('./firewall.cjs');
const {validateDevicesConfig}=require('./devices.cjs');

const MAX_PAGE_SIZE=200,DEFAULT_PAGE_SIZE=50,MAX_QUERY=120,MAX_SEARCH_RESULTS=500;
const isObj=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>JSON.parse(JSON.stringify(v));

// --- Pagination for large lists (devices, events, search, templates) ---
function paginate(items,opts={}){
  const list=Array.isArray(items)?items:[];
  let page=Number.parseInt(opts.page,10);if(!Number.isInteger(page)||page<1)page=1;
  let pageSize=Number.parseInt(opts.pageSize,10);
  if(!Number.isInteger(pageSize)||pageSize<1)pageSize=DEFAULT_PAGE_SIZE;
  pageSize=Math.min(pageSize,MAX_PAGE_SIZE);
  const total=list.length,totalPages=Math.max(1,Math.ceil(total/pageSize));
  page=Math.min(page,totalPages);
  const start=(page-1)*pageSize;
  return {items:list.slice(start,start+pageSize),total,page,pageSize,totalPages,
    hasNext:page<totalPages,hasPrev:page>1};
}

// --- Global search over the (redacted) active configuration ---
// Persian/Arabic-insensitive: ي/ك, ZWNJ, diacritics and case are folded.
function normalizeText(v){
  return String(v??'').toLowerCase()
    .replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/ة/g,'ه')
    .replace(/[ً-ٰٟ]/g,'').replace(/[‌‍]/g,' ')
    .replace(/\s+/g,' ').trim();
}
const SECRET_PATH=/pass|secret|token|private|uuid|credential|subscription/i;
function searchConfig(config,query,opts={}){
  const q=normalizeText(String(query??'').slice(0,MAX_QUERY));
  if(q.length<2)return {ok:false,error:'QUERY_TOO_SHORT',results:[],total:0};
  const safe=redactSecrets(isObj(config)?config:{});
  const limit=Math.min(Math.max(1,opts.limit??MAX_SEARCH_RESULTS),MAX_SEARCH_RESULTS);
  const results=[];let truncated=false;
  const walk=(value,path,depth)=>{
    if(truncated||depth>12)return;
    if(Array.isArray(value)){value.forEach((v,i)=>walk(v,`${path}[${i}]`,depth+1));return;}
    if(isObj(value)){
      for(const [k,v] of Object.entries(value)){
        if(SECRET_PATH.test(k))continue; // never surface secret fields
        const p=path?`${path}.${k}`:k;
        if(normalizeText(k).includes(q))push(p,k);
        walk(v,p,depth+1);if(truncated)return;
      }
      return;
    }
    if(value!==null&&value!==undefined&&normalizeText(value).includes(q))push(path,value);
  };
  const push=(path,value)=>{
    if(results.length>=limit){truncated=true;return;}
    const section=path.split(/[.[]/)[0]||'config';
    results.push({path,section,value:typeof value==='string'?value.slice(0,160):value});
  };
  walk(safe,'',0);
  return {ok:true,query:String(query).slice(0,MAX_QUERY),results,total:results.length,truncated,secretsExcluded:true};
}

// --- Configuration templates (preview + validation only, never applied) ---
const TEMPLATES=[
  {id:'qos-gaming',kind:'qos',titleFa:'QoS بازی',descriptionFa:'اولویت بالا و سقف متعادل برای دستگاه بازی؛ بقیه سهم منصفانه می‌گیرند.',
   fragment:{enabled:true,global:{down:{max:'100Mbps'},up:{max:'20Mbps'}},
     devices:[{id:'gaming-device',priority:1,down:{minKbps:5000,maxKbps:50000},up:{max:'10Mbps'}}],
     groups:[{id:'family',priority:5,down:{min:'5Mbps',max:'50Mbps'}}]}},
  {id:'qos-fair-family',kind:'qos',titleFa:'QoS منصفانه خانواده',descriptionFa:'تقسیم منصفانه پهنای باند بین گروه خانواده بدون اولویت افراطی.',
   fragment:{enabled:true,global:{down:{max:'80Mbps'},up:{max:'16Mbps'}},
     groups:[{id:'family',priority:4,down:{min:'10Mbps',max:'60Mbps'},up:{max:'12Mbps'}}]}},
  {id:'dns-family-safe',kind:'dns',titleFa:'DNS امن خانواده',descriptionFa:'DNS پالایش‌شده برای گروه کودکان و DNS عمومی برای بقیه؛ نشت DNS جداگانه بررسی می‌شود.',
   fragment:{default:{servers:[{address:'1.1.1.1'},{address:'9.9.9.9'}]},
     perGroup:{kids:{servers:[{address:'1.1.1.3'},{address:'1.0.0.3'}]}},
     blocking:{enabled:true,categories:['ads'],allowlist:[],denylist:[]},
     failover:{enabled:true,maxAttempts:4}}},
  {id:'dns-plain',kind:'dns',titleFa:'DNS ساده',descriptionFa:'دو سرور DNS عمومی بدون پالایش.',
   fragment:{default:{servers:[{address:'1.1.1.1'},{address:'8.8.8.8'}]},failover:{enabled:true,maxAttempts:3}}},
  {id:'firewall-guest-isolation',kind:'firewall',titleFa:'ایزوله‌سازی مهمان',descriptionFa:'مهمان به شبکه خصوصی نمی‌رسد ولی اینترنت دارد. پیش‌نمایش است؛ روی مودم اعمال نمی‌شود.',
   fragment:{rules:[
     {id:'guest-no-lan',name:'guest cannot reach private LAN',action:'deny',direction:'forward',protocol:'tcp',ipVersion:4,src:'10.200.1.0/24',dst:'192.168.0.0/16',priority:10,logging:true},
     {id:'guest-https',name:'guest https out',action:'allow',direction:'forward',protocol:'tcp',ipVersion:4,src:'10.200.1.0/24',dst:'any',dstPort:443,priority:20,logging:false}]}},
  {id:'firewall-block-udp443',kind:'firewall',titleFa:'بستن UDP/443',descriptionFa:'جلوگیری از دورزدن سیاست با QUIC روی UDP/443؛ مرورگر به TCP برمی‌گردد.',
   fragment:{rules:[{id:'block-udp443',name:'block QUIC udp 443',action:'drop',direction:'forward',protocol:'udp',ipVersion:4,src:'any',dst:'any',dstPort:443,priority:15,logging:true}]}},
  {id:'device-kids',kind:'device-policy',titleFa:'سیاست دستگاه کودکان',descriptionFa:'گروه کودکان با سقف سرعت، سهمیه روزانه و ساعت مجاز.',
   fragment:{groups:[{id:'kids',name:'کودکان',policy:'restricted',priority:6,downKbit:10000,dailyBytes:5000000000,
     schedule:[{days:[0,1,2,3,4,5,6],start:'07:00',end:'21:00'}]}],
     devices:[{id:'kids-device',name:'دستگاه کودک',group:'kids'}]}},
  {id:'device-iot',kind:'device-policy',titleFa:'سیاست IoT',descriptionFa:'گروه IoT با سقف کم و بدون اولویت؛ مناسب تلویزیون و وسایل هوشمند.',
   fragment:{groups:[{id:'iot',name:'IoT',priority:8,downKbit:5000,dailyBytes:2000000000}],devices:[]}},
  {id:'device-work',kind:'device-policy',titleFa:'سیاست کاری',descriptionFa:'گروه کاری با اولویت بالا در ساعت اداری.',
   fragment:{groups:[{id:'work',name:'کاری',priority:2,downKbit:50000,
     schedule:[{days:[6,0,1,2,3],start:'08:00',end:'18:00'}]}],devices:[]}},
];
function validateTemplate(t){
  if(t.kind==='qos')return validateQosConfig(clone(t.fragment));
  if(t.kind==='dns')return validateDnsConfig(clone(t.fragment),{capabilities:{doh:false,dot:false},groupIds:['kids']});
  if(t.kind==='firewall'){
    const rules=t.fragment.rules,errors=[];
    for(const r of rules){const v=validateRule(r);if(!v.ok)errors.push(...v.errors.map(e=>({rule:r.id,...e})));}
    return {ok:errors.length===0,errors,conflicts:previewConflicts(rules)};
  }
  return validateDevicesConfig(clone(t.fragment));
}
function listTemplates(opts={}){
  const kind=opts.kind?String(opts.kind):null;
  const meta=TEMPLATES.filter(t=>!kind||t.kind===kind)
    .map(({id,kind:k,titleFa,descriptionFa})=>({id,kind:k,titleFa,descriptionFa}));
  return paginate(meta,opts);
}
function previewTemplate(id){
  const t=TEMPLATES.find(x=>x.id===id);
  if(!t)return {ok:false,error:'UNKNOWN_TEMPLATE'};
  const validation=validateTemplate(t);
  return {ok:validation.ok,id:t.id,kind:t.kind,titleFa:t.titleFa,descriptionFa:t.descriptionFa,
    fragment:clone(t.fragment),validation:{ok:validation.ok,errors:validation.errors??[],
    conflicts:validation.conflicts??[]},applied:false,
    noteFa:'این فقط پیش‌نمایش قالب است؛ چیزی روی Gateway اعمال نشده است.'};
}

// --- Capability registry: honest status per feature ---
const CAPABILITIES=[
  ['overview','نمای کلی','IMPLEMENTED','GET /api/overview','viewer'],
  ['multiwan-validate','اعتبارسنجی Multi-WAN','IMPLEMENTED','POST /api/validate/multiwan','operator'],
  ['bonding','Bonding / MPTCP','PARTIAL','GET /api/bonding','viewer'],
  ['vpn-overview','VPN','PARTIAL','GET /api/vpn/overview','viewer'],
  ['devices','دستگاه‌ها و سیاست','IMPLEMENTED','GET /api/devices','viewer'],
  ['qos-validate','اعتبارسنجی QoS','IMPLEMENTED','POST /api/validate/qos','operator'],
  ['quota-validate','اعتبارسنجی سهمیه','IMPLEMENTED','POST /api/validate/quota','operator'],
  ['firewall-validate','اعتبارسنجی فایروال','IMPLEMENTED','POST /api/validate/firewall','operator'],
  ['dns-validate','اعتبارسنجی DNS','IMPLEMENTED','POST /api/validate/dns','operator'],
  ['wifi-validate','اعتبارسنجی Wi-Fi','PARTIAL','POST /api/validate/wifi','operator'],
  ['cellular','سلولار D5H/X28','UNKNOWN',null,'viewer'],
  ['backup','پشتیبان معتبر','IMPLEMENTED','POST /api/backup-export','admin'],
  ['restore','بازگردانی تراکنشی','IMPLEMENTED','POST /api/backup-restore','admin'],
  ['history-lkg','تاریخچه و LKG','IMPLEMENTED','GET /api/config/history','viewer'],
  ['diagnostics','بسته تشخیصی بدون راز','IMPLEMENTED','GET /api/diagnostics/export','admin'],
  ['monitoring','رویدادها و سلامت','IMPLEMENTED','GET /api/monitoring/events','viewer'],
  ['search','جست‌وجوی سراسری تنظیمات','IMPLEMENTED','GET /api/search','viewer'],
  ['templates','قالب‌های تنظیمات','IMPLEMENTED','GET /api/templates','viewer'],
  ['wizard','ویزارد راه‌اندازی','PARTIAL','GET /api/wizard','viewer'],
  ['help','راهنما و بازیابی آفلاین','IMPLEMENTED','GET /api/help','viewer'],
  ['hardware-d5h','سخت‌افزار D5H-EA62','UNKNOWN',null,'viewer'],
  ['hardware-x28','سخت‌افزار X28','UNKNOWN',null,'viewer'],
];
function capabilityRegistry(opts={}){
  const items=CAPABILITIES.map(([id,titleFa,status,endpoint,minRole])=>({id,titleFa,status,endpoint,minRole}));
  const page=paginate(items,opts);
  return {labOnly:true,hardware:{d5h:'UNKNOWN',x28:'UNKNOWN'},
    noteFa:'UNKNOWN یعنی روی سخت‌افزار واقعی تأیید نشده است؛ قابلیت عملیاتی معرفی نمی‌شود.',
    capabilities:page.items,total:page.total,page:page.page,pageSize:page.pageSize,
    totalPages:page.totalPages,hasNext:page.hasNext,hasPrev:page.hasPrev};
}

// --- Setup wizard: answers -> validated draft fragment (never applied) ---
const WIZARD_STEPS=[
  {id:'welcome',titleFa:'خوش آمدید',descriptionFa:'این ویزارد فقط پیش‌نویس تنظیمات می‌سازد؛ اعمال نهایی با تراکنش و تأیید شما انجام می‌شود.'},
  {id:'wan',titleFa:'خط‌های اینترنت',fields:['wanMode','enabledWans']},
  {id:'dns',titleFa:'DNS',fields:['dnsServers','dnsEnforce']},
  {id:'policy',titleFa:'سیاست دستگاه‌ها',fields:['unknownDevices','timezone']},
  {id:'review',titleFa:'بازبینی',fields:[]},
];
const WAN_MODES=['failover','weighted','latency','strict'];
function validateWizard(answers){
  const a=isObj(answers)?answers:{};const errors=[];
  const wanMode=a.wanMode??'failover';
  if(!WAN_MODES.includes(wanMode))errors.push({field:'wanMode',code:'INVALID_WAN_MODE'});
  const enabledWans=Array.isArray(a.enabledWans)?a.enabledWans:[true,false,false];
  if(enabledWans.length!==3||enabledWans.some(v=>typeof v!=='boolean')||!enabledWans.some(Boolean))
    errors.push({field:'enabledWans',code:'AT_LEAST_ONE_WAN'});
  const dnsServers=Array.isArray(a.dnsServers)&&a.dnsServers.length?a.dnsServers:['1.1.1.1','9.9.9.9'];
  const dnsCheck=validateDnsConfig({default:{servers:dnsServers.map(address=>({address}))}});
  if(!dnsCheck.ok)errors.push({field:'dnsServers',code:'INVALID_DNS',details:dnsCheck.errors});
  const unknownDevices=a.unknownDevices??'block';
  if(!['allow','block'].includes(unknownDevices))errors.push({field:'unknownDevices',code:'INVALID_UNKNOWN_POLICY'});
  const utcOffsetMinutes=a.utcOffsetMinutes??210;
  if(!Number.isInteger(utcOffsetMinutes)||utcOffsetMinutes<-720||utcOffsetMinutes>840)
    errors.push({field:'utcOffsetMinutes',code:'INVALID_TIMEZONE'});
  const fragment=errors.length?null:{
    wan:{mode:wanMode,enabled:enabledWans,order:[1,2,3],weights:[1,1,1]},
    dns:{upstreams:dnsServers,enforce:a.dnsEnforce!==false,blocked:[]},
    unknownDevices,time:{utcOffsetMinutes}};
  return {ok:errors.length===0,errors,fragment,applied:false,steps:WIZARD_STEPS.map(s=>s.id),
    noteFa:'پیش‌نویس ویزارد اعمال نشده است؛ از مسیر تراکنش (پیش‌نمایش ← تأیید ← اعمال) وارد کنید.'};
}

// --- Offline help / recovery (served by API and embedded in panel) ---
const HELP_TOPICS=[
  {id:'lab-only',titleFa:'محیط آزمایشگاهی (LAB_ONLY)',bodyFa:'این پنل به مودم واقعی وصل نیست. هیچ فلش، ریبوت یا تغییر تنظیمات روی D5H/X28 انجام نمی‌شود تا دروازه‌های بازیابی تأیید شوند.'},
  {id:'backup-scope',titleFa:'پشتیبان چه چیزی را برمی‌گرداند؟',bodyFa:'پشتیبان از تنظیمات فعال سرور ساخته می‌شود و رازها را ندارد؛ قابل اشتراک است ولی بازیابی کامل (Full Recovery) نیست. هنگام بازگردانی، رازهای فعلی حفظ می‌شوند.'},
  {id:'revision-conflict',titleFa:'تعارض نسخه (Revision Conflict)',bodyFa:'اگر تنظیمات از تب یا کاربر دیگری عوض شده باشد، پیش‌نویس شما روی سرور نوشته نمی‌شود. پیش‌نویس را لغو کنید، وضعیت تازه را ببینید و دوباره ویرایش کنید.'},
  {id:'rollback',titleFa:'بازگشت خودکار (Rollback)',bodyFa:'بعد از اعمال، ۶۰ ثانیه برای تأیید نهایی فرصت دارید. اگر تأیید نکنید، سیستم به آخرین نسخه مطمئن (LKG) برمی‌گردد.'},
  {id:'offline-recovery',titleFa:'بازیابی آفلاین',bodyFa:'۱) سرویس آزمایشگاهی را دوباره اجرا کنید. ۲) با کلید نشست وارد شوید. ۳) از «تاریخچه و پشتیبان» نسخه مطمئن را برگردانید یا فایل پشتیبان را اول پیش‌نمایش کنید. ۴) اگر وضعیت نامشخص (UNKNOWN) دیدید، عددی ساخته نمی‌شود؛ بسته تشخیصی بدون راز بگیرید و برای پشتیبانی بفرستید.'},
  {id:'unknown-values',titleFa:'مقادیر نامشخص',bodyFa:'UNKNOWN یعنی داده معتبر نداریم و UNAVAILABLE یعنی منبع در دسترس نیست. هیچ‌کدام صفر یا «سالم» نیستند.'},
];
function helpTopics(opts={}){return paginate(clone(HELP_TOPICS),opts);}

module.exports={paginate,normalizeText,searchConfig,listTemplates,previewTemplate,validateTemplate,
  TEMPLATES,capabilityRegistry,validateWizard,WIZARD_STEPS,helpTopics,HELP_TOPICS,
  MAX_PAGE_SIZE,DEFAULT_PAGE_SIZE};
