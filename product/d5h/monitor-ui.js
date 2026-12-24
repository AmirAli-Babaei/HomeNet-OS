'use strict';
(() => {
  const el=id=>document.getElementById(id);
  const valid=s=>s&&['d5h-webui','d5h-mock'].includes(s.source)&&Number.isFinite(Date.parse(s.capturedAt))&&[null,'connected','disconnected','connecting'].includes(s.state)&&Array.isArray(s.radio)&&s.radio.length<=8&&s.radio.every(r=>['4G','5G'].includes(r.mode)&&['rsrp','rsrq','sinr','rssi'].every(k=>r[k]===null||typeof r[k]==='number'&&Number.isFinite(r[k])))&&(s.connectedCount===null||Number.isSafeInteger(s.connectedCount)&&s.connectedCount>=0);
  function render(data,live=false){
    if(data?.schema!==1||!Array.isArray(data.samples)||data.samples.length>8640||!data.samples.every(valid))throw Error('INVALID_HISTORY');
    const sample=data.samples.at(-1),source=sample?.source;const rows=data.samples.filter(s=>s.source===source).slice(-120);
    const state=live&&['LIVE','MOCK','STALE','UNAVAILABLE','ERROR'].includes(data.status)?data.status:sample?(source==='d5h-mock'?'MOCK':'STALE'):'UNAVAILABLE';
    el('monitor-state').textContent=state;
    el('monitor-wan').textContent='WAN: '+(sample?.state??'—')+' · '+(['LTE','4G','5G','NR','SA','NSA'].includes(sample?.technology)?sample.technology:'—');
    el('monitor-clients').textContent='دستگاه‌های متصل: '+(sample?.connectedCount??'—');
    el('monitor-traffic').textContent='سرعت دانلود و آپلود: UNAVAILABLE';
    el('monitor-usage').textContent='مصرف نشست، امروز و ماه جاری: UNAVAILABLE';
    el('monitor-traffic-source').textContent='منبع شمارنده WAN: تأیید نشده (برداشت وضعیت WAN فاقد شمارنده است)';
    const dhcp=rows.filter(s=>typeof s.dhcpEnabled==='boolean').at(-1);el('monitor-dhcp').textContent='DHCP: '+(dhcp?(dhcp.dhcpEnabled?'Enable':'Disable')+' · '+new Date(dhcp.capturedAt).toLocaleTimeString('fa-IR'):'UNAVAILABLE');
    el('monitor-last').textContent='آخرین برداشت: '+(sample?new Date(sample.capturedAt).toLocaleString('fa-IR'):'—');
    let start=null;if(sample?.state==='connected'){for(let i=rows.length-1;i>=0&&rows[i].state==='connected';i--){if(i<rows.length-1&&Date.parse(rows[i+1].capturedAt)-Date.parse(rows[i].capturedAt)>60000)break;start=rows[i].capturedAt;}}
    el('monitor-uptime').textContent='مدت مشاهده اتصال: '+(start?Math.max(0,Math.round((Date.parse(sample.capturedAt)-Date.parse(start))/1000))+' ثانیه':'—');
    const graph=el('monitor-signal-graph');graph.replaceChildren();let segment=[];
    function segmentLine(){if(!segment.length)return;const poly=document.createElementNS('http://www.w3.org/2000/svg','polyline');poly.setAttribute('points',segment.join(' '));poly.setAttribute('stroke','currentColor');poly.setAttribute('stroke-width','2');poly.setAttribute('fill','none');graph.append(poly);segment=[];}
    rows.forEach((s,i)=>{const v=s.radio.find(x=>x.mode==='4G')?.rsrp;if(v==null){segmentLine();return;}segment.push(`${10+300*i/Math.max(1,rows.length-1)},${90-80*(Math.min(0,Math.max(-160,v))+160)/160}`);});segmentLine();
    const events=Array.isArray(data.events)?data.events.filter(e=>e.source===source&&['CONNECTED','DISCONNECTED','RECOVERED','SESSION_EXPIRED','TIMEOUT','ERROR','WAN_CHANGED','CLIENT_COUNT_CHANGED'].includes(e.code)&&Number.isFinite(Date.parse(e.at))).slice(-20):[];
    el('monitor-events').replaceChildren(...events.reverse().map(e=>{const li=document.createElement('li');li.textContent=new Date(e.at).toLocaleString('fa-IR')+' · '+e.code;return li;}));
    el('monitor-signal').replaceChildren(...rows.reverse().map(s=>{const r=s.radio.find(x=>x.mode==='4G');const tr=document.createElement('tr');for(const v of [new Date(s.capturedAt).toLocaleTimeString('fa-IR'),r?.rsrp,r?.rsrq,r?.sinr,s.connectedCount]){const td=document.createElement('td');td.textContent=v??'—';tr.append(td);}return tr;}));
  }
  el('monitor-history').addEventListener('change',async e=>{try{const f=e.target.files[0];if(!f||f.size>16*1024*1024)throw Error('INVALID_HISTORY');render(JSON.parse(await f.text()));}catch{el('monitor-state').textContent='ERROR';el('monitor-signal').replaceChildren();}});
  if(location.protocol==='http:'&&location.hostname==='127.0.0.1'){
    async function refresh(){try{const r=await fetch('/monitor/status',{cache:'no-store',signal:AbortSignal.timeout(3000)});if(!r.ok)throw Error('HTTP');render(await r.json(),true);}catch{el('monitor-state').textContent='ERROR';}finally{setTimeout(refresh,2000);}}
    void refresh();
  }
})();
