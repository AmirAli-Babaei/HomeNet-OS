'use strict';
const ui=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fa-IR');
const state=['سالم','قطع','بازگشت'];
const phases=['healthy','outage','recovery'];
const modes={strict:'مسیر اجباری',preferred:'مسیر ترجیحی'};
const kind={'linux-iproute2':'Linux','openwrt-ubus':'OpenWrt',demo:'نمونه','d5h-mock':'D5H مصنوعی (LAB ONLY)','d5h-webui':'D5H برداشت واقعی پنل'};
let currentD5H=null;
let d5hError=false;
function renderD5H(){
  const status=d5hError?'ERROR':ProductSnapshot.freshness(currentD5H);
  ui('d5h-freshness').textContent=status;
  if(currentD5H?.source!=='d5h-webui'){ui('d5h-details').textContent='—';return;}
  const radios=currentD5H.radio.map(r=>`${r.mode}: RSRP ${r.rsrp??'—'} dBm, RSRQ ${r.rsrq??'—'} dB, SINR ${r.sinr??'—'} dB`);
  const wifi=currentD5H.wifi.map(r=>`${r.mode} · Channel ${r.channel} · ${r.bandwidth} · ${r.security}`);
  ui('d5h-details').textContent=[currentD5H.interfaces[0].state??'UNAVAILABLE',...radios,...wifi,...(currentD5H.dhcp?['DHCP: '+(currentD5H.dhcp.enabled?'Enable':'Disable')]:[])].join(' | ');
}
setInterval(renderD5H,1000);
function element(tag,value){const e=document.createElement(tag);e.textContent=value;return e;}
function fill(id,entries){
  ui(id).replaceChildren(...entries.map(entry=>{
    const row=element('tr','');
    for(const item of entry)row.append(element('td',item));
    return row;
  }));
}
function jump(){
  const pages=Array.from(document.querySelectorAll('[data-page]'));
  const hash=location.hash.slice(1);
  const target=pages.some(p=>p.id===hash)?hash:'overview';
  for(const p of pages)p.hidden=p.id!==target;
  for(const link of document.querySelectorAll('nav a')){
    link.removeAttribute('aria-current');
    if(link.hash==='#'+target)link.setAttribute('aria-current','page');
  }
}
function importFile(id,status,onData,onClear){
  let token=0;
  ui(id).addEventListener('change',async e=>{
    const version=++token;
    onClear();
    const f=e.target.files[0];
    if(!f)return;
    try{
      if(f.size>512000)throw new Error('حجم فایل بیش از حد مجاز است.');
      const data=JSON.parse(await f.text());
      if(version===token)onData(data);
    }catch(error){if(version===token){ui(status).textContent=error.message;if(id==='snapshot'){currentD5H=null;d5hError=true;renderD5H();}}}
  });
}
function displayBytes(n){return n===null?'—':fmt.format(BigInt(n));}
function showDevice(raw){
  const s=ProductSnapshot.normalize(raw);
  currentD5H=s; d5hError=false; renderD5H();
  ui('source').textContent='برداشت ثبت‌شده · '+kind[s.source];
  const info=(s.device?.model??kind[s.source])+(s.device?.release?' · '+s.device.release:'');
  ui('device-summary').textContent=info+' · '+fmt.format(s.interfaces.length)+' رابط';
  ui('device-status').textContent=info+' · '+new Date(s.capturedAt).toLocaleString('fa-IR')+(s.cellular?.workMode?' · '+s.cellular.workMode:'');
  fill('links',s.interfaces.map(r=>[
    r.name+(r.device&&r.device!==r.name?' / '+r.device:''),
    r.up===true?'فعال':r.up===false?'غیرفعال':'نامشخص',
    [r.defaultV4?'IPv4':'',r.defaultV6?'IPv6':''].filter(Boolean).join(' / ')||
      (r.defaultV4===null||r.defaultV6===null?'نامشخص':'ندارد'),
    displayBytes(r.rxBytes),displayBytes(r.txBytes)
  ]));
}
function selected(mode=ui('mode').value){return PolicyPanel.preview({schema:1,target:'openwrt-loopback-lab',mode});}
function phaseName(flow){return state[phases.indexOf(flow.phase.split('_')[1])];}
function renderPlan(){
  fill('plan',selected().flows.map(flow=>[phaseName(flow),'IPv'+flow.family,flow.action==='accept'?'مجاز':'مسدود',flow.wan??'—']));
}
function renderCatalog(){
  const group=ui('category').value;
  ui('catalog').replaceChildren(...HomeNetCapabilities.filter(row=>group==='all'||group===row[0])
    .map(([group,title,status,details,link])=>{
      const card=element('article','');
      card.append(element('h2',title),element('small',group+' · '+status),element('p',details));
      if(link){const a=element('a','مشاهدهٔ بخش');a.href=link;card.append(a);}
      return card;
    }));
}
function showReport(r){
  const expected=['STRICT','PREFERRED'].flatMap(mode=>selected(mode).flows);
  if(!r||r.schema!==1||r.kind!=='forwarding-lab'||r.status!=='PASS'||
    typeof r.id!=='string'||!/^4b-\d{8}T\d{6}Z-task$/.test(r.id)||
    !['COPYTORAM_UNMOUNT_FAILED_CLEAN_RELEASE_UNKNOWN','NO_FAILED_UNIT_OBSERVED'].includes(r.shutdown)||
    !Array.isArray(r.rows)||r.rows.length!==expected.length)throw new Error('قالب یا وضعیت گزارش معتبر نیست.');
  const rows=r.rows.map((row,i)=>{
    const x=expected[i],allow=x.action==='accept';
    if(row.phase!==x.phase||row.family!==x.family||row.expected!==x.wan||row.observed!==x.wan||
      row.received!==(allow?8:0)||row.denied!==(allow?0:8))throw new Error('گزارش با تصمیم موتور تطبیق ندارد.');
    return [modes[x.phase.split('_')[0]],phaseName(x),'IPv'+x.family,x.wan??'مسدود',row.observed??'—',
      fmt.format(row.received),fmt.format(row.denied)];
  });
  fill('flows',rows);
  ui('result-summary').textContent=fmt.format(rows.length)+' جریان مطابق سیاست';
  ui('result-status').textContent='نتیجهٔ ثبت‌شدهٔ آزمایشگاه با تصمیم موتور مطابقت دارد.';
}
importFile('snapshot','device-status',showDevice,()=>{
  currentD5H=null;d5hError=false;renderD5H();
  ui('source').textContent='بدون برداشت دستگاه';ui('device-summary').textContent='برداشت دستگاه را بارگذاری کنید.';
  ui('device-status').textContent='هنوز فایلی وارد نشده است.';fill('links',[]);
});
importFile('report','result-status',showReport,()=>{
  ui('result-status').textContent='هنوز گزارشی وارد نشده است.';
  ui('result-summary').textContent='گزارش اجرا را برای تطبیق تصمیم و بسته وارد کنید.';fill('flows',[]);
});
ui('export').addEventListener('click',()=>{
  const plan=selected(),file=element('a','');
  file.href=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)+'\n'],{type:'application/json'}));
  file.download=plan.mode+'.json';
  file.click();
  setTimeout(()=>URL.revokeObjectURL(file.href),1000);
  ui('policy-status').textContent='فایل درخواست آزمایش آماده شد.';
});
for(const group of new Set(HomeNetCapabilities.map(row=>row[0]))){
  const option=element('option',group);option.value=group;ui('category').append(option);
}
ui('category').addEventListener('change',renderCatalog);
ui('mode').addEventListener('change',renderPlan);
addEventListener('hashchange',jump);
jump();
renderPlan();
renderCatalog();

showDevice(RecordedOpenWrt);
