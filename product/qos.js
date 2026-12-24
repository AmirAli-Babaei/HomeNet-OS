'use strict';
(function(){
  const q=id=>document.getElementById(id);
  const number=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:2});
  const labels={baseline:'بدون محدودیت',C17:'سقف مشترک',C18:'سقف مستقل'};
  function parse(data){
    if(!data||data.schema!==1||data.kind!=='qos-lab'||data.status!=='PASS'||
       !/^4b-\d{8}T\d{6}Z-task$/.test(data.id)||!Array.isArray(data.rows)||data.rows.length!==6)
      throw new TypeError('گزارش کنترل سرعت معتبر نیست.');
    return data.rows.map((r,i)=>{
      const direction=i<3?'down':'up',id=['baseline','C17','C18'][i%3];
      const cap=(direction==='down'?20:5)/(id==='C17'?2:1);
      const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
      if(r.id!==id||r.direction!==direction||!Array.isArray(r.measured)||r.measured.length!==2||
         !r.measured.every(numeric)||!numeric(r.aggregate)||Math.abs(r.aggregate-r.measured[0]-r.measured[1])>1e-6||
         (id==='baseline'?r.target!==null:
           !Array.isArray(r.target)||r.target.length!==2||r.target.some(v=>v!==cap)||
           r.measured.some(v=>v<cap*.87||v>cap*1.05)))
        throw new TypeError('نرخ ثبت‌شده با معیار آزمون سازگار نیست.');
      return [labels[id],direction==='down'?'دریافت':'ارسال',id==='baseline'?'—':number.format(cap),
        ...r.measured.map(v=>number.format(v)),number.format(r.aggregate)];
    });
  }
  let ticket=0;
  q('qos-report').addEventListener('change',async event=>{
    const version=++ticket;
    q('qos-results').replaceChildren();q('qos-status').textContent='هنوز گزارشی وارد نشده است.';
    const file=event.target.files[0];if(!file)return;
    try{
      if(file.size>65536)throw new TypeError('حجم گزارش بیش از حد مجاز است.');
      const rows=parse(JSON.parse(await file.text()));
      if(ticket!==version)return;
      q('qos-results').replaceChildren(...rows.map(values=>{
        const tr=document.createElement('tr');
        for(const v of values){const td=document.createElement('td');td.textContent=v;tr.append(td);}
        return tr;
      }));
      q('qos-status').textContent='نتیجهٔ ثبت‌شده با معیار آزمایش مطابقت دارد.';
    }catch(error){if(ticket===version)q('qos-status').textContent=error.message;}
  });
})();
