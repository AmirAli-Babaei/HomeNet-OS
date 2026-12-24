'use strict';
const ui=id=>document.getElementById(id);
const phases={healthy:'سالم',outage:'قطع',recovery:'بازگشت'};
function policy(){return PolicyPanel.preview({schema:1,target:'openwrt-loopback-lab',mode:ui('mode').value});}
let report=null, fileVersion=0;
function render(){
  const plan=policy();
  const observations=report?PolicyPanel.observations(plan,report):null;
  const rows=plan.flows.map((flow,index)=>{
    const seen=observations?.[index];
    const actual=seen?(seen.action==='accept'?'پذیرش یک بسته':'رد یک بسته'):'—';
    const row=document.createElement('tr');
    const stage=flow.phase.split('_')[1];
    row.dataset.stage=stage;
    for(const text of [phases[stage],'IPv'+flow.family,flow.action==='accept'?'مجاز':'مسدود',flow.wan??'—',actual]){
      const td=document.createElement('td');td.textContent=text;row.append(td);
    }
    return row;
  });
  ui('rows').replaceChildren(...rows);
}
ui('mode').addEventListener('change',render);
ui('evidence').addEventListener('change',async event=>{
  const version=++fileVersion;
  const file=event.target.files[0];
  report=null;
  render();
  if(!file)return;
  try {
    if(file.size>65536)throw new Error('حجم گزارش بیش از حد مجاز است.');
    const data=JSON.parse(await file.text());
    if(version!==fileVersion)return;
    PolicyPanel.observations(policy(),data);
    report=data;
    render();
    ui('status').textContent='نتیجهٔ واردشده با پیش‌نمایش مطابقت دارد.';
  }catch(error){
    if(version!==fileVersion)return;
    report=null;
    render();
    ui('status').textContent=error.message;
  }
});
ui('export').addEventListener('click',()=>{
  const plan=policy();
  const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)+'\n'],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;link.download='homenet-policy-'+plan.mode.toLowerCase()+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  ui('status').textContent='درخواست آزمایش '+(plan.mode==='STRICT'?'مسیر اجباری':'مسیر ترجیحی')+' آماده شد.';
});
render();
