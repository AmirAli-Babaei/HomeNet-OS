'use strict';
(() => {
  const el=id=>document.getElementById(id),buttons=['gw-apply','gw-probe','gw-speed','gw-vpn','gw-backup'];let token='',revision=null,busy=false,polling=false;
  function disable(value){for(const id of buttons)el(id).disabled=value;}
  async function api(name,payload){const r=await fetch('/api/gateway/'+name,{headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)}),cache:'no-store'});const value=await r.json();if(!r.ok)throw Error(value.error??'REQUEST_ERROR');return value;}
  function display(s,updateForm){
    if(s.source!=='isolated-linux-namespaces'||s.applied!==false)throw Error('INVALID_SOURCE');if(updateForm)revision=s.revision;
    el('gw-live-status').textContent='SIMULATED · بسته‌های واقعی Linux · نسخه تنظیم '+s.revision+(s.revision!==revision?' · فرم قدیمی؛ دوباره متصل شوید':'');
    el('gw-telemetry').textContent=JSON.stringify({health:s.health,selected:s.selected,totals:s.totals,days:s.days,months:s.months,events:s.events.slice(-8)},null,2);
    if(updateForm){const c=s.config;el('gw-mode').value=c.mode;for(let i=1;i<=3;i++){el('gw-wan'+i).checked=c.enabled[i-1];el('gw-weight'+i).value=c.weights[i-1];}el('gw-order').value=c.order.join(',');el('gw-qos').value=c.qosKbit;el('gw-quota').value=c.quotaBytes;for(const [id,key] of [['gw-upload','uploadKbit'],['gw-group','groupKbit'],['gw-monthly','monthlyQuotaBytes'],['gw-start','startHour'],['gw-end','endHour']])el(id).value=c[key];el('gw-rules').value=JSON.stringify(c.rules,null,2);}
  }
  async function action(fn){if(busy)return;busy=true;disable(true);try{await fn();}catch(e){el('gw-live-status').textContent='ERROR · '+e.message;}finally{busy=false;disable(revision===null);}}
  el('gw-connect').addEventListener('click',()=>action(async()=>{token=el('gw-token').value;el('gw-token').value='';revision=null;display(await api('status'),true);}));
  el('gw-apply').addEventListener('click',()=>action(async()=>{const config={mode:el('gw-mode').value,enabled:[1,2,3].map(i=>el('gw-wan'+i).checked),weights:[1,2,3].map(i=>Number(el('gw-weight'+i).value)),order:el('gw-order').value.split(',').map(Number),qosKbit:Number(el('gw-qos').value),quotaBytes:Number(el('gw-quota').value),uploadKbit:Number(el('gw-upload').value),groupKbit:Number(el('gw-group').value),monthlyQuotaBytes:Number(el('gw-monthly').value),startHour:Number(el('gw-start').value),endHour:Number(el('gw-end').value),rules:JSON.parse(el('gw-rules').value)};display(await api('config',{config,revision}),true);el('gw-result').textContent='CONFIG_COMMITTED';}));
  for(const [id,route] of [['gw-probe','probe'],['gw-speed','speed-test'],['gw-vpn','vpn-test']])el(id).addEventListener('click',()=>action(async()=>{el('gw-result').textContent=JSON.stringify(await api(route,{}),null,2);}));
  el('gw-backup').addEventListener('click',()=>action(async()=>{const s=await api('status');const blob=new Blob([JSON.stringify({schema:s.schema,source:s.source,revision:s.revision,config:s.config},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='homenet-gateway-config.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}));
  disable(true);
  if(location.protocol==='http:'&&location.hostname==='127.0.0.1'){
    setInterval(()=>{if(revision!==null&&!busy&&!polling){polling=true;void api('status').then(s=>{if(!busy)display(s,false);}).catch(()=>{if(!busy)el('gw-live-status').textContent='STALE';}).finally(()=>{polling=false;});}},3000);
  }
})();

