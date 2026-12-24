'use strict';
const ui = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('fa-IR');
const sourceNames = {'linux-iproute2':'لینوکس','openwrt-ubus':'OpenWrt','demo':'دادهٔ نمونه'};
const dash = '—';
const state = {current:null, previous:null};
const versions = {current:0,previous:0};
function node(tag,text){const el=document.createElement(tag);el.textContent=text;return el;}
function bytes(n){return n===null?dash:fmt.format(BigInt(n));}
function status(row){
  const oper={UP:'لینک برقرار',DOWN:'لینک قطع',LOWERLAYERDOWN:'لایهٔ زیرین قطع',DORMANT:'در انتظار',pending:'در حال اتصال'};
  const admin=row.up===true?'فعال':row.up===false?'غیرفعال':'نامشخص';
  return [admin,oper[row.state]].filter(Boolean).join(' · ');
}
function defaultRoute(v4,v6){
  const flags=[v4,v6];
  return ['IPv4','IPv6'].filter((_,i)=>flags[i]===true).join(' / ') ||
    (flags.includes(null)?'نامشخص':'ندارد');
}
function render(message=''){
  const current=state.current, previous=state.previous;
  ui('notice').textContent=message||(!current?'ابتدا برداشت فعلی را انتخاب کنید.':'برداشت محلی نمایش داده شد.');
  for(const id of ['overview','details'])ui(id).hidden=!current;
  if(!current)return;
  let diff=null;
  ui('interval').textContent='';
  if(previous){
    try{
      diff=RouterSnapshot.compare(previous,current);
      ui('interval').textContent='فاصلهٔ برداشت '+fmt.format(diff.seconds)+' ثانیه';
    }catch(error){ui('notice').textContent=error.message;}
  }
  const metrics=[['منشأ',sourceNames[current.source]],['دستگاه',[current.device?.model,current.device?.release].filter(Boolean).join(' · ')||dash],
    ['رابط فعال',fmt.format(current.interfaces.filter(row=>row.up===true).length)+' از '+fmt.format(current.interfaces.length)],
    ['زمان برداشت',new Date(current.capturedAt).toLocaleString('fa-IR')]];
  ui('overview').replaceChildren(...metrics.map(([label,value])=>{
    const card=node('article','');card.className='card';card.append(node('b',label),node('strong',value));return card;
  }));
  ui('rows').replaceChildren(...current.interfaces.map((row,i)=>{
    const tr=node('tr','');
    const d=diff?.interfaces[i];
    const physical=row.device&&row.device!==row.name?row.device:null;
    const link=[row.name,physical,row.protocol??row.kind,row.mtu===null?null:'MTU '+fmt.format(row.mtu)]
      .filter(Boolean).join(' · ');
    for(const value of [link,status(row),
      defaultRoute(row.defaultV4,row.defaultV6),bytes(row.rxBytes),bytes(row.txBytes),
      bytes(d?.rxBytes??null),bytes(d?.txBytes??null)])tr.append(node('td',value));
    return tr;
  }));
}
for(const type of ['current','previous']){
  ui(type).addEventListener('change',async event=>{
    const version=++versions[type],file=event.target.files[0];
    state[type]=null;
    render();
    if(!file)return;
    try{
      if(file.size>512*1024)throw new Error('حجم فایل از ۵۱۲ کیلوبایت بیشتر است.');
      const snapshot=RouterSnapshot.normalize(JSON.parse(await file.text()));
      if(versions[type]!==version)return;
      state[type]=snapshot;render();
    }catch(error){if(versions[type]===version)render(error.message);}
  });
}
ui('demo').addEventListener('click',()=>{
  for(const k of ['current','previous']){versions[k]++;ui(k).value='';}
  const sample=(capturedAt,rxBytes,txBytes)=>RouterSnapshot.normalize({
    schema:1,source:'demo',capturedAt,captureDomain:'a'.repeat(64),device:{model:'روتر نمونه'},
    interfaces:[{name:'wan',linkId:2,device:'eth0',protocol:'dhcp',up:true,defaultV4:true,defaultV6:false,rxBytes,txBytes},
      {name:'lan',linkId:3,device:'br-lan',up:true,defaultV4:false,defaultV6:false,rxBytes:null,txBytes:null}]
  });
  state.previous=sample('2026-01-01T10:00:00Z','1200000','210000');
  state.current=sample('2026-01-01T10:00:10Z','1225600','213200');
  render('در حال نمایش دادهٔ نمونه.');
});
