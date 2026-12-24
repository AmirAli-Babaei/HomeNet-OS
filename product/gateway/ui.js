'use strict';
(() => {
  const input=document.getElementById('gateway-evidence'),status=document.getElementById('gateway-status'),rows=document.getElementById('gateway-results');
  input.addEventListener('change',async()=>{rows.replaceChildren();status.textContent='UNAVAILABLE';try{const file=input.files[0];if(!file)return;if(file.size>512000)throw Error('INVALID_GATEWAY_EVIDENCE');const result=GatewayEvidence.parse(JSON.parse(await file.text()));status.textContent='SIMULATED · بسته‌های واقعی در شبکه مجازی · PARTIAL';rows.replaceChildren(...result.results.map(item=>{const tr=document.createElement('tr');for(const v of [item.name,item.status]){const td=document.createElement('td');td.textContent=v;tr.append(td);}return tr;}));}catch{status.textContent='ERROR';}});
})();
