'use strict';
(()=>{
  const $=id=>document.getElementById(id),clone=v=>JSON.parse(JSON.stringify(v));
  let key='',status=null,draft=null,tab='status',busy=false,messageTimer,txPreview=null,sub={text:'',dns:'',preview:null,selected:0},groupRoute={group:null,action:'preferred',wan:1,tunnel:null};
  const WAN=['5G (D5H)','فیبر','DSL'];
  /* HN_LOGIC_START pure usability logic: no DOM, extracted by Node tests.
     Evidence discipline: green (VERIFIED) only for fresh, positively
     probed data. Process != tunnel probe != traffic; stale/disconnected
     data is downgraded to UNVERIFIED, never kept green. */
  const Logic=(()=>{
    const STALE_AFTER_MS=10000,READ_TIMEOUT_MS=10000,WRITE_TIMEOUT_MS=60000;
    const CLS={VERIFIED:'ok',DEGRADED:'degraded',FAILED:'bad',UNAVAILABLE:'unknown',UNVERIFIED:'unknown',OFF:'dim'};
    const ev=(state,fa)=>({state,fa:fa+' ('+state+')',cls:CLS[state]??'unknown',green:state==='VERIFIED'});
    const freshness=(lastOkAt,now=Date.now(),backendDown=false)=>{
      if(!Number.isFinite(lastOkAt))return{known:false,ageMs:null,stale:true,down:!!backendDown,state:backendDown?'DOWN':'UNKNOWN',fa:backendDown?'ارتباط با سرویس قطع است؛ دادهٔ تازه‌ای نیست':'هنوز داده‌ای از سرویس خوانده نشده است'};
      const ageMs=Math.max(0,now-lastOkAt),stale=backendDown||ageMs>STALE_AFTER_MS;
      return{known:true,ageMs,stale,down:!!backendDown,state:backendDown?'DOWN':stale?'STALE':'FRESH',
        fa:backendDown?'ارتباط با سرویس قطع است؛ دادهٔ زیر قدیمی است و سبز نیست':stale?'داده قدیمی است (STALE)؛ وضعیت فعلی تأیید نشده است':'داده تازه است'};
    };
    const up=s=>String(s??'').toUpperCase();
    function classifyWan(w,ctx={}){
      if(!w||typeof w!=='object')return ev('UNAVAILABLE','دادهٔ خط در دسترس نیست');
      if(ctx.enabled===false)return ev('OFF','خط در تنظیمات خاموش است');
      if(ctx.fresh===false)return ev('UNVERIFIED','آخرین دادهٔ خط قدیمی است؛ سلامت فعلی تأیید نشده');
      const health=up(w.health);
      if(w.healthy===false||['DOWN','FAILED','UNHEALTHY'].includes(health))return ev('FAILED','خط قطع است');
      if(health==='DEGRADED'||(Number.isFinite(w.rttMs)&&w.rttMs>300)||(Number.isFinite(w.latencyMs)&&w.latencyMs>300)
        ||(Number.isFinite(w.packetLossPct)&&w.packetLossPct>=5))return ev('DEGRADED','خط وصل است ولی کیفیتش افت کرده');
      if(w.healthy===true||health==='HEALTHY'||health==='OK')return ev('VERIFIED','سلامت خط با پروب تازه تأیید شده');
      return ev('UNVERIFIED','سلامت خط تأیید نشده است');
    }
    function rollup(items,emptyFa){
      if(!items.length)return ev('UNAVAILABLE',emptyFa);
      const s=items.map(x=>x.state);
      if(s.every(x=>x==='OFF'))return ev('OFF','همه خاموش‌اند');
      const live=s.filter(x=>x!=='OFF');
      if(live.includes('VERIFIED')&&live.some(x=>x!=='VERIFIED'))return ev('DEGRADED','بخشی سالم و بخشی ناسالم/تأییدنشده است');
      if(live.every(x=>x==='VERIFIED'))return ev('VERIFIED','همه با دادهٔ تازه تأیید شده‌اند');
      if(live.includes('DEGRADED'))return ev('DEGRADED','کیفیت افت کرده است');
      if(live.every(x=>x==='FAILED'))return ev('FAILED','همه قطع‌اند');
      if(live.includes('FAILED')&&live.every(x=>x==='FAILED'||x==='UNAVAILABLE'))return ev('FAILED','قطع است');
      if(live.every(x=>x==='UNAVAILABLE'))return ev('UNAVAILABLE','در دسترس نیست');
      return ev('UNVERIFIED','تأیید نشده است');
    }
    const classifyWanOverall=(status,ctx={})=>{
      if(!status||!Array.isArray(status.wans))return ev('UNAVAILABLE','دادهٔ خط‌های اینترنت در دسترس نیست');
      const enabled=status.config?.wan?.enabled;
      return rollup(status.wans.map((w,i)=>classifyWan(w,{fresh:ctx.fresh,enabled:Array.isArray(enabled)?enabled[(w.id??i+1)-1]!==false:true})),'خطی ثبت نشده است');
    };
    function classifyTunnelProcess(t,ctx={}){
      if(!t||typeof t!=='object')return ev('UNAVAILABLE','دادهٔ فرایند تونل در دسترس نیست');
      const s=up(t.state);
      if(s==='FAILED')return ev('FAILED','فرایند تونل ناموفق است');
      if(s==='STOPPED'||t.running===false)return ev('OFF','فرایند تونل متوقف است');
      if(ctx.fresh===false&&(s==='CONNECTED'||s==='DEGRADED'||t.running===true))return ev('UNVERIFIED','آخرین دادهٔ فرایند قدیمی است؛ اجرای فعلی تأیید نشده');
      if(s==='DEGRADED')return ev('DEGRADED','فرایند تونل با افت کیفیت در حال اجراست');
      if(s==='CONNECTED'||t.running===true)return ev('VERIFIED','فرایند تونل در حال اجراست؛ این به‌تنهایی عبور ترافیک را ثابت نمی‌کند');
      if(['STARTING','CONNECTING','STOPPING','RECONNECTING'].includes(s))return ev('UNVERIFIED','فرایند تونل در حال تغییر وضعیت است');
      return ev('UNVERIFIED','وضعیت فرایند تونل تأیید نشده است');
    }
    function classifyTunnelTraffic(t,ctx={}){
      if(!t||typeof t!=='object')return ev('UNAVAILABLE','دادهٔ ترافیک تونل در دسترس نیست');
      const running=t.running===true||['CONNECTED','DEGRADED'].includes(up(t.state));
      if(!running&&t.running===false)return ev('UNAVAILABLE','فرایند متوقف است؛ ترافیکی عبور نمی‌کند');
      if(ctx.fresh===false)return ev('UNVERIFIED','دادهٔ ترافیک قدیمی است؛ عبور فعلی تأیید نشده');
      if(t.trafficVerified===true||t.healthy===true)return ev('VERIFIED','پروب ترافیک از داخل تونل موفق بوده است');
      if(t.healthy===false||up(t.health)==='FAILED'||up(t.health)==='DOWN')
        return running?ev('FAILED','فرایند اجراست ولی پروب ترافیک ناموفق است'):ev('UNAVAILABLE','ترافیک تونل در دسترس نیست');
      if(up(t.state)==='DEGRADED'||up(t.health)==='DEGRADED')return ev('DEGRADED','ترافیک تونل افت کیفیت دارد');
      return ev('UNVERIFIED','عبور ترافیک از تونل تأیید نشده است');
    }
    const classifyVpnOverall=(tunnels,ctx={})=>{
      if(!Array.isArray(tunnels))return ev('UNAVAILABLE','دادهٔ VPN در دسترس نیست');
      return rollup(tunnels.map(t=>classifyTunnelTraffic(t,ctx)),'تونلی ثبت نشده است');
    };
    function classifyBonding(b,ctx={}){
      if(!b||typeof b!=='object')return ctx.bondConfigured?ev('UNVERIFIED','ترکیب خط‌ها در تنظیمات روشن است ولی شاهدی برای آن نیست'):ev('UNAVAILABLE','دادهٔ ترکیب خط‌ها در دسترس نیست');
      const avail=String(b.availability??'').toLowerCase(),health=String(b.health??'').toLowerCase();
      if(avail==='unavailable')return ev('UNAVAILABLE','ترکیب خط‌ها در دسترس نیست؛ ترکیب سرعتی ادعا نمی‌شود');
      if(String(b.mode??'').toLowerCase()==='disabled'||avail==='disabled')return ev('OFF','ترکیب خط‌ها خاموش است');
      if(health==='down'||health==='failed')return ev('FAILED','ترکیب خط‌ها ناموفق است');
      if(health==='degraded')return ev('DEGRADED','ترکیب خط‌ها افت کیفیت دارد');
      if(b.verifiedTrueBonding===true&&ctx.fresh!==false&&(health==='healthy'||health==='ok'))
        return ev('VERIFIED','ترکیب واقعی خط‌ها با شاهد تازه تأیید شده است');
      return ev('UNVERIFIED','ترکیب واقعی خط‌ها تأیید نشده است');
    }
    function badge(status,ctx={}){
      const f=freshness(ctx.lastOkAt,ctx.now,ctx.backendDown);
      if(ctx.backendDown)return{...ev('UNAVAILABLE','ارتباط با سرویس قطع است'),text:'ارتباط با سرویس قطع است (UNAVAILABLE)؛ دادهٔ قبلی معتبر نیست',freshness:f};
      if(!status)return{...ev('UNVERIFIED','وضعیت نامشخص'),text:'وضعیت نامشخص (UNVERIFIED)',freshness:f};
      if(f.stale)return{...ev('UNVERIFIED','داده قدیمی است'),text:'داده قدیمی است (STALE/UNVERIFIED)؛ اتصال فعلی تأیید نشده',freshness:f};
      if(!Array.isArray(status.selected))return{...ev('UNVERIFIED','وضعیت اینترنت تأیید نشده'),text:'وضعیت اینترنت تأیید نشده است (UNVERIFIED)',freshness:f};
      if(!status.selected.length)return{...ev('FAILED','اینترنت قطع است'),text:'اینترنت قطع است (FAILED)',freshness:f};
      const wan=classifyWanOverall(status,{fresh:true});
      if(wan.state==='DEGRADED')return{...wan,text:'اینترنت وصل است ولی افت کیفیت دارد (DEGRADED)',freshness:f};
      if(wan.state==='VERIFIED')return{...wan,text:'اینترنت وصل و تأیید شده است (VERIFIED)',freshness:f};
      return{...ev('UNVERIFIED','اتصال تأیید نشده'),text:'خط انتخاب شده ولی سلامت آن تأیید نشده است (UNVERIFIED)',freshness:f};
    }
    function sectionEvidence(state,fresh=true){
      const s=up(state);
      if(!s||s==='UNKNOWN')return ev('UNVERIFIED','نامشخص');
      if(s==='UNAVAILABLE')return ev('UNAVAILABLE','در دسترس نیست');
      if(['DOWN','FAILED','ERROR'].includes(s))return ev('FAILED','ناموفق');
      if(['DEGRADED','PARTIAL'].includes(s))return ev('DEGRADED','افت کیفیت/ناقص');
      if(s==='OK'||s==='HEALTHY')return fresh?ev('VERIFIED','تأیید شده'):ev('UNVERIFIED','داده قدیمی است؛ تأیید نشده');
      return ev('UNVERIFIED','تأیید نشده');
    }
    const isIpv4=v=>typeof v==='string'&&/^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(v)&&v.split('.').every(x=>Number(x)<=255);
    const isIpv6=v=>typeof v==='string'&&/^[0-9a-fA-F:]+$/.test(v)&&v.includes(':')&&!v.includes(':::')&&v.split(':').every(x=>x.length<=4);
    const isDomain=v=>typeof v==='string'&&v.length<=253&&/^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(v);
    const isCidr=v=>{if(typeof v!=='string')return false;const[a,p]=v.split('/');return p===undefined?(isIpv4(a)||isIpv6(a)):(isIpv4(a)&&/^\d{1,2}$/.test(p)&&Number(p)<=32)||(isIpv6(a)&&/^\d{1,3}$/.test(p)&&Number(p)<=128);};
    const intIn=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
    function validateDraft(d,ctx={}){
      const e=[],push=m=>{if(e.length<50&&!e.includes(m))e.push(m);};
      if(!d||typeof d!=='object'||Array.isArray(d))return['پیش‌نویس تنظیمات وجود ندارد.'];
      const wanCount=ctx.wanCount??3,types=ctx.tunnelTypes??{};
      const nameOk=(v,label)=>{if(typeof v!=='string'||!v.trim())push('نام '+label+' خالی است.');else if(v.trim().length>40)push('نام '+label+' نباید بیش از ۴۰ نویسه باشد.');};
      const limits=(r,label)=>{for(const k of['downKbit','upKbit'])if(!(r[k]===0||intIn(r[k],64,10000000)))push('سقف سرعت '+label+' باید صفر (بدون سقف) یا دست‌کم ۶۴ کیلوبیت و عدد صحیح باشد.');
        for(const k of['dailyBytes','monthlyBytes'])if(!intIn(r[k],0,2**50))push('سهمیهٔ '+label+' نمی‌تواند منفی یا کسری باشد.');};
      const groups=Array.isArray(d.groups)?d.groups:[],devices=Array.isArray(d.devices)?d.devices:[];
      if(!Array.isArray(d.groups)||groups.length>20)push('تعداد گروه‌ها معتبر نیست (حداکثر ۲۰).');
      if(!Array.isArray(d.devices)||devices.length>100)push('تعداد دستگاه‌ها معتبر نیست (حداکثر ۱۰۰).');
      const gIds=new Set(),gNames=new Set();
      for(const g of groups){nameOk(g.name,'گروه');if(gNames.has(g.name))push('نام گروه تکراری است: '+g.name);gNames.add(g.name);
        if(!intIn(g.id,1,50)||gIds.has(g.id))push('شناسهٔ گروه «'+(g.name??'؟')+'» معتبر یا یکتا نیست.');gIds.add(g.id);limits(g,'گروه «'+(g.name??'؟')+'»');}
      const dIds=new Set(),dNames=new Set(),ips=new Set();
      for(const dev of devices){const label='دستگاه «'+(dev.name??'؟')+'»';nameOk(dev.name,'دستگاه');
        if(dNames.has(dev.name))push('نام دستگاه تکراری است: '+dev.name);dNames.add(dev.name);
        if(!intIn(dev.id,1,200)||dIds.has(dev.id))push('شناسهٔ '+label+' معتبر یا یکتا نیست.');dIds.add(dev.id);
        if(dev.group!==null&&!gIds.has(dev.group))push('گروه '+label+' پیدا نشد.');
        let zone=null;
        if(!isIpv4(dev.ipv4))push('IPv4 '+label+' درست نیست.');
        else{const p=dev.ipv4.split('.');zone=p[2]==='0'&&p[0]==='10'&&p[1]==='200'?'lan':p[2]==='1'&&p[0]==='10'&&p[1]==='200'?'guest':null;
          if(!zone||['0','1','255'].includes(p[3]))push('IPv4 '+label+' باید در شبکهٔ خانه (10.200.0.x) یا مهمان (10.200.1.x) و غیررزروشده باشد.');}
        if(dev.ipv6!==null&&dev.ipv6!==undefined){if(!isIpv6(dev.ipv6))push('IPv6 '+label+' درست نیست.');
          else{const z6=dev.ipv6.toLowerCase().startsWith('fd42:6:200:')?'lan':dev.ipv6.toLowerCase().startsWith('fd42:6:201:')?'guest':null;
            if(!z6||dev.ipv6.endsWith('::')||dev.ipv6.endsWith('::1'))push('IPv6 '+label+' باید در شبکهٔ خانه یا مهمان و غیررزروشده باشد.');
            else if(zone&&z6!==zone)push('IPv4 و IPv6 '+label+' باید در یک شبکه (خانه یا مهمان) باشند.');}}
        for(const ip of[dev.ipv4,dev.ipv6]){if(ip==null)continue;if(ips.has(ip))push('آدرس تکراری بین دستگاه‌ها: '+ip);ips.add(ip);}
        limits(dev,label);
        if(!Array.isArray(dev.hours)||!intIn(dev.hours[0],0,23)||!intIn(dev.hours[1],1,24)||dev.hours[0]===dev.hours[1])push('ساعت مجاز '+label+' درست نیست (شروع ۰ تا ۲۳، پایان ۱ تا ۲۴، متفاوت).');
        if(typeof dev.blocked!=='boolean')push('وضعیت مسدودی '+label+' معتبر نیست.');}
      const w=d.wan??{};
      if(!['failover','weighted','strict','latency'].includes(w.mode))push('روش استفاده از خط‌ها معتبر نیست.');
      if(!Array.isArray(w.enabled)||w.enabled.length!==wanCount||w.enabled.some(x=>typeof x!=='boolean'))push('وضعیت فعال‌بودن خط‌ها معتبر نیست.');
      else if(!w.enabled.some(Boolean))push('دست‌کم یک خط اینترنت باید فعال باشد.');
      if(!Array.isArray(w.weights)||w.weights.length!==wanCount||w.weights.some(x=>!intIn(x,1,100)))push('سهم هر خط باید عدد صحیح بین ۱ تا ۱۰۰ باشد.');
      if(!Array.isArray(w.order)||[...w.order].sort((a,b)=>a-b).join()!==Array.from({length:wanCount},(_,i)=>i+1).join())push('ترتیب اولویت خط‌ها باید هر خط را دقیقاً یک بار داشته باشد.');
      if(!['allow','block'].includes(d.unknownDevices))push('سیاست دستگاه‌های ناشناس معتبر نیست.');
      const tunnels=Array.isArray(d.vpn?.tunnels)?d.vpn.tunnels:[],tIds=new Set();
      if(!Array.isArray(d.vpn?.tunnels)||tunnels.length>8)push('تعداد تونل‌ها معتبر نیست (حداکثر ۸).');
      for(const t of tunnels){if(!intIn(t.id,1,8)||tIds.has(t.id))push('شناسهٔ تونل معتبر یا یکتا نیست.');tIds.add(t.id);
        if(typeof t.enabled!=='boolean'||typeof t.bond!=='boolean')push('وضعیت تونل '+t.id+' معتبر نیست.');
        if(t.bond&&types[t.id]&&types[t.id]!=='vless')push('ترکیب خط‌ها فقط با تونل VLESS کار می‌کند (تونل '+t.id+').');}
      const service=(r,label,required)=>{if(r.port==null&&!required){if(![null,'tcp','udp'].includes(r.protocol))push('پروتکل '+label+' باید TCP یا UDP باشد.');}
        else if(!intIn(r.port,1,65535)||!['tcp','udp'].includes(r.protocol))push('پورت و پروتکل '+label+' درست نیست (پورت ۱ تا ۶۵۵۳۵ و TCP/UDP).');};
      const rules=Array.isArray(d.rules)?d.rules:[];
      if(!Array.isArray(d.rules)||rules.length>100)push('تعداد قواعد مسیر معتبر نیست (حداکثر ۱۰۰).');
      for(const r of rules){if(r.device!==null&&!dIds.has(r.device))push('قاعدهٔ مسیر به دستگاه ناموجود اشاره می‌کند.');service(r,'قاعدهٔ مسیر',false);
        if(r.action==='vpn'){if(r.wan!==null||!Array.isArray(r.tunnels)||!r.tunnels.length)push('قاعدهٔ VPN باید دست‌کم یک تونل داشته باشد و خط مستقیم نداشته باشد.');
          else if(r.tunnels.some(t=>!tIds.has(t))||new Set(r.tunnels).size!==r.tunnels.length)push('قاعدهٔ VPN به تونل ناموجود یا تکراری اشاره می‌کند.');}
        else if(['forced','preferred'].includes(r.action)){if(!intIn(r.wan,1,wanCount)||(r.tunnels??[]).length)push('قاعدهٔ خط مستقیم باید یک خط معتبر داشته باشد و تونل نداشته باشد.');}
        else push('نوع قاعدهٔ مسیر معتبر نیست.');}
      const blocks=Array.isArray(d.firewall?.blocks)?d.firewall.blocks:[],forwards=Array.isArray(d.firewall?.forwards)?d.firewall.forwards:[];
      if(!Array.isArray(d.firewall?.blocks)||blocks.length>100)push('تعداد قواعد مسدودسازی معتبر نیست.');
      for(const b of blocks){if(b.device!==null&&!dIds.has(b.device))push('مسدودسازی به دستگاه ناموجود اشاره می‌کند.');service(b,'مسدودسازی',false);
        if(b.destination!=null&&!isCidr(b.destination))push('مقصد مسدودسازی باید IP یا CIDR معتبر باشد، مثل 203.0.113.0/24.');
        if(b.device==null&&b.port==null&&b.destination==null)push('برای مسدودسازی، دستگاه، پورت یا مقصد را مشخص کنید.');}
      if(!Array.isArray(d.firewall?.forwards)||forwards.length>32)push('تعداد بازکردن پورت معتبر نیست (حداکثر ۳۲).');
      const fwSeen=new Set();
      for(const p of forwards){service(p,'بازکردن پورت',true);
        if(!intIn(p.wan,1,wanCount))push('خط بازکردن پورت معتبر نیست.');
        if(!dIds.has(p.device))push('بازکردن پورت به دستگاه ناموجود اشاره می‌کند.');
        if(!intIn(p.toPort,1,65535))push('پورت دستگاه مقصد باید بین ۱ تا ۶۵۵۳۵ باشد.');
        const id=p.wan+'/'+p.protocol+'/'+p.port;if(fwSeen.has(id))push('بازکردن پورت تکراری روی همین خط و پروتکل: '+id);fwSeen.add(id);}
      const dns=d.dns??{};
      if(!Array.isArray(dns.upstreams)||dns.upstreams.length<1||dns.upstreams.length>4||dns.upstreams.some(x=>!isIpv4(x)))push('سرورهای DNS باید ۱ تا ۴ آدرس IPv4 معتبر باشند.');
      if(!Array.isArray(dns.blocked)||dns.blocked.length>500||dns.blocked.some(x=>!isDomain(x)))push('یکی از دامنه‌های مسدود DNS درست نیست.');
      if(typeof dns.enforce!=='boolean')push('وضعیت اجبار DNS معتبر نیست.');
      if(!intIn(d.time?.utcOffsetMinutes,-720,840))push('منطقهٔ زمانی معتبر نیست.');
      return e;
    }
    function sensitiveChanges(before,after){
      const out=[];if(!before||!after)return out;
      const key=p=>p.wan+'/'+p.protocol+'/'+p.port+'->'+p.device+':'+p.toPort;
      const oldFw=new Set((before.firewall?.forwards??[]).map(key));
      for(const p of after.firewall?.forwards??[])if(!oldFw.has(key(p)))out.push('بازکردن پورت '+p.port+'/'+String(p.protocol).toUpperCase()+' روی خط '+p.wan+' به دستگاه '+p.device);
      const oldT=new Map((before.vpn?.tunnels??[]).map(t=>[t.id,t]));
      for(const t of after.vpn?.tunnels??[]){const o=oldT.get(t.id);
        if(t.bond&&!o?.bond)out.push('روشن‌کردن ترکیب سرعت خط‌ها برای تونل '+t.id);
        if(o?.enabled&&!t.enabled)out.push('خاموش‌کردن تونل '+t.id);}
      for(const t of before.vpn?.tunnels??[])if(!(after.vpn?.tunnels??[]).some(x=>x.id===t.id))out.push('برداشتن تونل '+t.id+' از تنظیمات');
      if(JSON.stringify(before.dns?.upstreams)!==JSON.stringify(after.dns?.upstreams))out.push('تغییر سرورهای DNS');
      if(before.dns?.enforce&&after.dns&&!after.dns.enforce)out.push('خاموش‌کردن اجبار عبور DNS از Gateway');
      if(before.unknownDevices==='block'&&after.unknownDevices==='allow')out.push('اجازه‌دادن به دستگاه‌های ناشناس');
      (after.wan?.enabled??[]).forEach((on,i)=>{if(before.wan?.enabled?.[i]&&!on)out.push('خاموش‌کردن خط اینترنت '+(i+1));});
      const oldD=new Map((before.devices??[]).map(x=>[x.id,x]));
      for(const dev of after.devices??[])if(dev.blocked&&!oldD.get(dev.id)?.blocked)out.push('مسدودکردن کامل دستگاه «'+dev.name+'»');
      for(const dev of before.devices??[])if(!(after.devices??[]).some(x=>x.id===dev.id))out.push('حذف دستگاه «'+dev.name+'»');
      if((after.firewall?.blocks??[]).length<(before.firewall?.blocks??[]).length)out.push('حذف قاعدهٔ مسدودسازی فایروال');
      return out;
    }
    function createSubmitGuard(){const held=new Set();return{
      tryAcquire:k=>held.has(k)?false:(held.add(k),true),
      release:k=>held.delete(k),isHeld:k=>held.has(k),clear:()=>held.clear()};}
    const isTimeoutCode=c=>c==='REQUEST_TIMEOUT_PENDING'||c==='REQUEST_TIMEOUT'||c==='OPERATION_TIMEOUT'||c==='GUEST_TIMEOUT';
    const timeoutOutcome=mutating=>mutating
      ?{state:'PENDING_UNKNOWN',cancelled:false,success:false,fa:'پاسخ به‌موقع نرسید؛ عملیات لغو نشده و انجام‌شدنش هم تأیید نشده است (PENDING_UNKNOWN). پیش‌نویس و تنظیمات قبلی حفظ شده‌اند؛ اول وضعیت سرور را دوباره بخوانید، بعد تصمیم بگیرید.'}
      :{state:'TIMEOUT',cancelled:false,success:false,fa:'خواندن وضعیت به‌موقع کامل نشد؛ دادهٔ قبلی قدیمی محسوب می‌شود و سبز نیست.'};
    const preserveOnFailure=(prior,code)=>({status:prior?.status??null,draft:prior?.draft??null,
      pending:isTimeoutCode(code),announceSuccess:false,
      fa:isTimeoutCode(code)?timeoutOutcome(true).fa:'عملیات انجام نشد؛ پیش‌نویس و تنظیمات قبلی حفظ شده‌اند و موفقیت اعلام نمی‌شود.'});
    const errorFa=(code,map,messageFa)=>messageFa||map?.[code]||('انجام نشد؛ موفقیت اعلام نمی‌شود. کد خطا: '+(code||'UNKNOWN'));
    return Object.freeze({STALE_AFTER_MS,READ_TIMEOUT_MS,WRITE_TIMEOUT_MS,freshness,classifyWan,classifyWanOverall,
      classifyTunnelProcess,classifyTunnelTraffic,classifyVpnOverall,classifyBonding,badge,sectionEvidence,
      validateDraft,sensitiveChanges,createSubmitGuard,isTimeoutCode,timeoutOutcome,preserveOnFailure,errorFa,isIpv4,isDomain,isCidr});
  })();
  /* HN_LOGIC_END */
  let lastOkAt=null,backendDown=false,pendingUnknown=null,wasStale=false;
  const submitGuard=Logic.createSubmitGuard();
  const freshNow=()=>Logic.freshness(lastOkAt,Date.now(),backendDown);
  const isFresh=()=>!freshNow().stale;
  const markStatus=(v,keepPending=false)=>{status=v;lastOkAt=Date.now();backendDown=false;if(!keepPending)pendingUnknown=null;wasStale=false;return v;};
  const i18n=globalThis.HomeNetI18n??{isolateLtr:v=>`\u2066${String(v??'')}\u2069`,formatJalali:d=>new Date(d).toLocaleString('fa-IR')};
  const errors={INVALID_HOMENET_VPN_RUNTIME:'تنظیم اجرای موتور VPN معتبر نیست.',INVALID_HOMENET_VPN_BUDGET:'بودجه منابع VPN معتبر نیست.',INVALID_HOMENET_VPN_CONFIRMED_RAM_MB:'مقدار RAM تأییدشده معتبر نیست.',INVALID_HOMENET_VPN_REFRESH_INTERVAL_MS:'فاصله به‌روزرسانی اشتراک معتبر نیست.',INVALID_HOMENET_VPN_SOURCES:'منابع اشتراک VPN معتبر نیستند.',INVALID_HOMENET_VPN_TUNNELS:'تنظیم تونل‌های VPN معتبر نیست.',VPN_RUNTIME_STACK_INVALID:'موتور VPN به‌درستی راه‌اندازی نشد.',VPN_SHUTDOWN_PARTIAL_FAILURE:'خاموش‌کردن VPN کامل نشد؛ بخشی از فرایندها ممکن است هنوز فعال باشند.',RESOURCE_BUDGET_EXCEEDED:'سقف بودجه منابع VPN پر شده است؛ تونل یا خروجی دیگری اضافه نمی‌شود.',RESOURCE_BUDGET_PROCESS_LIMIT:'سقف تعداد فرایندهای VPN پر شده است.',RESOURCE_BUDGET_OUTBOUND_LIMIT:'سقف تعداد خروجی‌های VPN پر شده است.',RESOURCE_BUDGET_RSS_LIMIT:'سقف مصرف حافظه VPN پر شده است.',SCHEDULER_UNAVAILABLE:'زمان‌بند به‌روزرسانی اشتراک در دسترس نیست.',INVALID_SCHEDULER_STATE:'وضعیت ذخیره‌شده زمان‌بند معتبر نیست.',FETCHER_REQUIRED:'دریافت‌کننده اشتراک تنظیم نشده است.',NO_VPN_BINARY_AVAILABLE:'باینری موتور VPN پیدا نشد.',BOND_UNSUPPORTED:'این مودم ترکیب سرعت خط‌ها را پشتیبانی نمی‌کند. «ترکیب سرعت» را خاموش کنید و دوباره اعمال کنید.',INTERNAL_ERROR:'روتر نتوانست این کار را کامل کند. چند ثانیه صبر کنید، وضعیت را دوباره ببینید و بعد دوباره امتحان کنید.',AUTH_REQUIRED:'کلید نشست درست نیست.',TOO_MANY_ATTEMPTS:'تلاش زیاد بود؛ یک دقیقه صبر کنید.',ADMIN_REQUIRED:'این کار کلید مدیر می‌خواهد.',REVISION_CONFLICT:'تنظیمات از جای دیگری تغییر کرده است. «لغو» را بزنید و دوباره ویرایش کنید.',CONFIRM_PENDING:'اول تغییر قبلی را نگه دارید یا برگردانید.',NOTHING_TO_CONFIRM:'تغییر معلقی برای تأیید یا بازگشت وجود ندارد.',UNKNOWN_REVISION:'نسخهٔ انتخاب‌شده پیدا نشد.',ORIGIN:'درخواست از مبدأ مجاز نیست.',INVALID_REQUEST:'ساختار درخواست معتبر نیست.',UNKNOWN_OPERATION:'این عملیات شناخته شده نیست.',INVALID_SOURCE:'آدرس مبدأ آزمایش معتبر نیست.',INVALID_WAN:'شمارهٔ خط یا وضعیت آن معتبر نیست.',INVALID_ID:'شناسهٔ انتخاب‌شده معتبر نیست یا قبلاً استفاده شده است.',INVALID_SCHEMA:'نسخهٔ فایل تنظیمات پشتیبانی نمی‌شود.',INVALID_ADDRESS:'آدرس دستگاه باید در شبکهٔ خانه یا مهمان باشد.',ZONE_MISMATCH:'آدرس‌های IPv4 و IPv6 دستگاه باید متعلق به یک شبکه باشند.',DUPLICATE_ADDRESS:'دو دستگاه یک آدرس دارند.',INVALID_LIMIT:'سرعت باید صفر یا دست‌کم ۶۴ کیلوبیت باشد و سهمیه منفی نباشد.',INVALID_SHAPE:'سرعت خط معتبر نیست: کمینه نباید از بیشینه بزرگ‌تر باشد و هر سرعت دست‌کم ۲۵۶ کیلوبیت است.',INVALID_SCHEDULE:'ساعت شروع و پایان درست نیست.',INVALID_NAME:'نام خالی یا خیلی بلند است.',INVALID_DOMAIN:'نام یکی از دامنه‌ها درست نیست.',INVALID_DNS:'آدرس سرور DNS درست نیست.',INVALID_BLOCK:'برای مسدودسازی، دستگاه، پورت یا مقصد را مشخص کنید.',INVALID_SERVICE:'برای پورت، پروتکل TCP یا UDP را انتخاب کنید.',INVALID_DESTINATION:'مقصد باید مثل 203.0.113.0/24 باشد.',DUPLICATE_FORWARD:'این پورت روی همین خط و پروتکل قبلاً باز شده است.',INVALID_RULE:'یکی از قواعد مسیر کامل نیست.',UNKNOWN_DEVICE:'دستگاه انتخاب‌شده در تنظیمات نیست.',UNKNOWN_GROUP:'گروه انتخاب‌شده در تنظیمات نیست.',UNKNOWN_PROFILE:'پروفایل تونل انتخاب‌شده پیدا نشد.',UNKNOWN_TUNNEL:'قاعده به تونلی اشاره می‌کند که در تنظیمات نیست.',PROFILE_IN_USE:'اول تونل را از تنظیمات بردارید و اعمال کنید.',BOND_NEEDS_VLESS:'ترکیب خط‌ها فقط با تونل VLESS کار می‌کند.',WG_HOOKS_REFUSED:'فایل WireGuard دستور اجرایی دارد و پذیرفته نشد.',WG_FULL_TUNNEL_REQUIRED:'فایل WireGuard باید 0.0.0.0/0 را در AllowedIPs داشته باشد.',WG_ONE_PEER_REQUIRED:'فایل WireGuard باید دقیقاً یک Peer داشته باشد.',INVALID_WG_CONF:'ساختار فایل WireGuard معتبر نیست.',INVALID_WG_ADDRESS:'آدرس یا محدودهٔ IP در فایل WireGuard معتبر نیست.',INVALID_ENDPOINT:'آدرس یا پورت سرور تونل معتبر نیست.',INVALID_KEY:'کلید تونل معتبر نیست.',INVALID_MTU:'مقدار MTU باید بین ۱۲۸۰ تا ۱۵۰۰ باشد.',INVALID_KEEPALIVE:'مقدار PersistentKeepalive معتبر نیست.',INVALID_VLESS_LINK:'ساختار لینک VLESS معتبر نیست.',VPN_DNS_REQUIRED:'سرور DNS تونل مشخص نیست.',ENCRYPTION_REQUIRED:'لینک VLESS باید TLS یا REALITY داشته باشد.',INSECURE_TLS_REFUSED:'این لینک بررسی گواهی را خاموش کرده و پذیرفته نشد.',EMPTY_SUBSCRIPTION:'متن اشتراک خالی است.',INVALID_SUBSCRIPTION_INDEX:'گرهٔ انتخاب‌شده از اشتراک معتبر نیست.',NO_VLESS_NODE:'هیچ گرهٔ معتبر VLESS در این اشتراک پیدا نشد.',INVALID_TUNNEL_ID:'شناسهٔ تونل معتبر نیست (باید بین ۱ تا ۸ باشد).',INVALID_ENTRIES:'ساختار فایل‌های پشتیبان معتبر نیست.',UNSAFE_PATH:'مسیر فایل داخل پشتیبان ناامن است و رد شد.',INVALID_BUNDLE:'بستهٔ پشتیبان معتبر نیست.',UNSUPPORTED_SCHEMA:'نسخهٔ بستهٔ پشتیبان پشتیبانی نمی‌شود.',INVALID_FILES:'فهرست فایل‌های پشتیبان معتبر نیست.',SHA256_MISMATCH:'امضای یکپارچگی SHA-256 پشتیبان با محتوا هم‌خوانی ندارد.',CLIENT_ENTRIES_NOT_ACCEPTED:'پشتیبان فقط از تنظیمات فعال روی سرور ساخته می‌شود و دادهٔ ارسالی از مرورگر پذیرفته نمی‌شود.',OPERATION_IN_PROGRESS:'عملیات دیگری در حال انجام است؛ کمی صبر کنید و دوباره تلاش کنید.',CONFIRM_REQUIRED:'برای بازگردانی پشتیبان، تأیید صریح لازم است.',VALIDATION_FAILED:'تنظیمات داخل پشتیبان معتبر نیست و بازگردانی انجام نشد.',BACKUP_STALE:'این پیش‌نمایش قدیمی شده است؛ تنظیمات از جای دیگری تغییر کرده و وضعیت تازه شد. فایل پشتیبان را دوباره بررسی کنید.',BODY_LIMIT:'حجم درخواست از حد مجاز بیشتر است.',JSON_REQUIRED:'قالب درخواست باید JSON باشد.',LIMIT:'سقف مجاز (حداکثر ۸ تونل) پر شده است.',GUEST_TIMEOUT:'سرویس به‌موقع پاسخ نداد.',SERIAL_CLOSED:'ماشین مجازی خاموش شده است.',NETWORK:'ارتباط با سرویس برقرار نشد؛ هیچ تغییری تأیید نشده است.',BAD_RESPONSE:'پاسخ سرویس خوانا نبود؛ موفقیت فرض نمی‌شود.',VERIFY_FAILED:'اعمال راستی‌آزمایی نشد؛ وضعیت واقعی سرور نمایش داده می‌شود و موفقیت اعلام نمی‌شود.',TX_STALE:'پیش‌نمایش با پیش‌نویس فعلی هم‌خوان نیست؛ دوباره «بررسی و پیش‌نمایش» را بزنید.',PREVIEW_REQUIRED:'اول «بررسی و پیش‌نمایش» را بزنید، بعد تأیید و اعمال کنید.',ACTIVE_CONFIG_UNAVAILABLE:'تنظیمات فعال از روتر خوانده نشد. چند ثانیه بعد دوباره امتحان کنید.',INVALID_ACTIVE_CONFIG:'تنظیمات فعال روتر معتبر نیست، پس پشتیبان ساخته نشد.',EXPECTED_REVISION_REQUIRED:'شمارهٔ نسخهٔ تنظیمات همراه درخواست نیست. صفحه را تازه کنید و دوباره امتحان کنید.',INVALID_CONFIRM_SECONDS:'مهلت تأیید باید بین ۰ تا ۳۶۰۰ ثانیه باشد.',INVALID_TARGET:'نام مقصد پشتیبان معتبر نیست.',RESTORE_UNVERIFIED:'بازگردانی فرستاده شد ولی درستی آن تأیید نشد. وضعیت فعلی را بررسی کنید.',GUEST_PROTOCOL_ERROR:'پاسخ روتر قابل خواندن نبود. دوباره امتحان کنید.',OPERATOR_REQUIRED:'این کار کلید مدیر یا اپراتور می‌خواهد.',TEMPLATE_ID_REQUIRED:'یک الگو انتخاب کنید.',INVALID_PERSISTENT_STATE:'وضعیت ذخیره‌شده معتبر نیست و بازیابی انجام نشد.',LEDGER_UNAVAILABLE:'دفتر ثبت مصرف در دسترس نیست؛ کمی بعد دوباره تلاش کنید.',PERSISTENT_LEDGER_UNAVAILABLE:'دفتر ثبت پایدار در دسترس نیست و بازیابی انجام نشد.',TOO_MANY_REQUESTS:'درخواست‌ها زیاد بود؛ کمی صبر کنید و دوباره تلاش کنید.',UNEXPECTED_FIELD:'درخواست بخش ناشناخته‌ای دارد و پذیرفته نشد.',REQUEST_TIMEOUT_PENDING:'پاسخ به‌موقع نرسید؛ عملیات لغو نشده و انجام‌شدنش هم تأیید نشده است (PENDING_UNKNOWN). پیش‌نویس و تنظیمات قبلی حفظ شده‌اند؛ اول وضعیت سرور را دوباره بخوانید.',REQUEST_TIMEOUT:'خواندن وضعیت به‌موقع کامل نشد؛ دادهٔ قبلی قدیمی است و سبز نیست.',SERVICE_UNAVAILABLE:'سرویس موقتاً در دسترس نیست؛ موفقیت فرض نمی‌شود.',RUNTIME_UNAVAILABLE:'موتور تونل در دسترس نیست (UNAVAILABLE)؛ عملیات انجام نشد.'};
  const say=(t,ms=6000,kind)=>{clearTimeout(messageTimer);const m=$('message');m.setAttribute('role',kind==='error'?'alert':'status');m.setAttribute('aria-live',kind==='error'?'assertive':'polite');m.textContent=t;if(ms)messageTimer=setTimeout(()=>{m.textContent='';},ms);};
  const sayError=t=>say(t,15000,'error');
  function h(tag,props={},...kids){
    const e=document.createElement(tag);
    for(const [k,v] of Object.entries(props)){if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='class')e.className=v;else if(k in e&&typeof v!=='string')e[k]=v;else e.setAttribute(k,v);}
    e.append(...kids.flat().filter(x=>x!==null&&x!==undefined));return e;
  }
  async function api(name,payload,opts={}){
    const mutating=payload!==undefined&&opts.mutating!==false;
    const timeoutMs=opts.timeoutMs??(mutating?Logic.WRITE_TIMEOUT_MS:Logic.READ_TIMEOUT_MS);
    const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
    let timedOut=false;const timer=ctrl?setTimeout(()=>{timedOut=true;ctrl.abort();},timeoutMs):null;
    let r;try{r=await fetch('/api/'+name,{method:payload===undefined?'GET':'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',...(ctrl?{signal:ctrl.signal}:{})});}
    catch{throw Error(timedOut?(mutating?'REQUEST_TIMEOUT_PENDING':'REQUEST_TIMEOUT'):'NETWORK');}
    finally{if(timer)clearTimeout(timer);}
    let v;try{v=await r.json();}catch{throw Error('BAD_RESPONSE');}if(!r.ok){const e=Error(v?.error??'BAD_RESPONSE');e.messageFa=v?.messageFa??null;throw e;}return v;
  }
  const admin=()=>status.role==='admin',changed=()=>JSON.stringify(draft)!==JSON.stringify(status.config);
  const size=n=>{const u=['B','KB','MB','GB','TB'];let i=0;while(n>=1000&&i<4){n/=1000;i++;}return i18n.isolateLtr(`${n.toFixed(i&&n<100?1:0)} ${u[i]}`);};
  const fmtDate=v=>i18n.formatJalali(v,{timeZone:'Asia/Tehran',withTime:true});
  const deviceName=id=>id===null?'همهٔ دستگاه‌ها':draft.devices.find(d=>d.id===id)?.name??'؟';
  const tunnelName=id=>status.tunnels.find(t=>t.id===id)?.name??'تونل '+id;
  const usability=globalThis.HomeNetUsability??null;
  const runtimeOf=()=>({aliveWans:Array.isArray(status?.selected)?status.selected:null,upTunnels:Array.isArray(status?.tunnels)?status.tunnels.filter(t=>t.healthy).map(t=>t.id):null,hour:Number.isInteger(status?.usage?.hour)?status.usage.hour:null,usage:status?.usage??null});
  const capText=(cap,fmt)=>!cap||cap.value===null?'بدون سقف':fmt(cap.value)+(cap.source==='group'?' (سقف مشترک گروه)':cap.source==='device'?' (دستگاه)':'');
  // Active policy is read from the APPLIED config (status.config), never the
  // draft; a draft-only device has no active policy yet.
  function activePolicyLine(deviceId){
    if(!usability)return h('p',{class:'unknown'},'سیاست فعال در دسترس نیست (UNAVAILABLE).');
    const p=usability.effectiveDevicePolicy(status.config,deviceId,runtimeOf());
    if(!p.ok)return h('p',{class:'dim'},'سیاست فعال: هنوز اعمال نشده است (دستگاه در پیش‌نویس است).');
    const mbit=v=>(v/1000)+' Mbit/s';
    return h('div',{class:'policy'},h('p',{},'سیاست فعال: ',h('b',{},p.active.reasonFa),' ',h('span',{class:'dim'},p.active.actionFa)),
      h('p',{class:'dim'},'سقف مؤثر دانلود '+capText(p.limits.downKbit,mbit)+' · آپلود '+capText(p.limits.upKbit,mbit)+' · سهمیهٔ روزانه '+capText(p.limits.dailyBytes,size)+' · ماهانه '+capText(p.limits.monthlyBytes,size)+(p.serviceRules.length?' · '+p.serviceRules.length+' قاعدهٔ خاصِ سرویس/پورت هم هست.':'')+(p.active.quotaUnknown?' · وضعیت سهمیه نامشخص است (UNAVAILABLE)، صفر فرض نمی‌شود.':'')+(p.active.scheduleUnknown?' · ساعت فعلی Gateway در دسترس نیست؛ وضعیت ساعت مجاز نامشخص است.':'')));
  }
  function groupRouteCard(){
    if(!draft.groups.length)return null;
    if(groupRoute.group===null||!draft.groups.some(g=>g.id===groupRoute.group))groupRoute.group=draft.groups[0].id;
    return h('div',{class:'card'},h('h2',{},'مسیر گروه (WAN/VPN)'),
      h('p',{class:'unknown'},'قاعدهٔ مسیر گروهی در بک‌اند وجود ندارد (UNAVAILABLE)؛ سقف سرعت و سهمیهٔ گروه مشترک است، ولی مسیر فقط برای هر دستگاه جدا تعریف می‌شود. این ابزار برای اعضای فعلی گروه قاعدهٔ دستگاهی می‌سازد و عضو جدید خودکار پوشش نمی‌گیرد.'),
      h('div',{class:'grid'},choose('گروه',groupRoute.group,draft.groups.map(g=>[g.id,g.name]),v=>{groupRoute.group=v;}),
        choose('مسیر',groupRoute.action,[['preferred','ترجیحاً از خط'],['forced','فقط از خط'],['vpn','فقط از VPN']],v=>{groupRoute.action=v;}),
        groupRoute.action==='vpn'?choose('تونل',groupRoute.tunnel??draft.vpn.tunnels[0]?.id??null,draft.vpn.tunnels.map(t=>[t.id,tunnelName(t.id)]),v=>{groupRoute.tunnel=v;}):choose('خط',groupRoute.wan,WAN.map((n,i)=>[i+1,n]),v=>{groupRoute.wan=v;})),
      admin()?h('button',{type:'button',onclick:()=>{
        if(!usability){sayError('ابزار مسیر گروه در دسترس نیست (UNAVAILABLE).');return;}
        const t=groupRoute.action==='vpn'?{action:'vpn',tunnels:[groupRoute.tunnel??draft.vpn.tunnels[0]?.id].filter(x=>x!=null)}:{action:groupRoute.action,wan:groupRoute.wan};
        const r=usability.expandGroupRule(draft,groupRoute.group,t);
        if(!r.ok){sayError(r.error==='RULE_LIMIT'?'سقف ۱۰۰ قاعده پر می‌شود؛ قاعده‌ای ساخته نشد.':'ساخت قاعده ممکن نشد ('+r.error+')؛ اول تونل اضافه کنید.');return;}
        draft.rules.push(...r.rules);sync();draw();
        say(r.rules.length+' قاعدهٔ دستگاهی برای اعضای فعلی ساخته شد'+(r.skipped.length?'؛ '+r.skipped.length+' عضو چون قاعدهٔ اختصاصی داشت رد شد':'')+'. هنوز اعمال نشده؛ پیش‌نمایش و اعمال کنید.',12000);
      }},'ساخت قاعده برای اعضای فعلی'):null);
  }
  async function act(fn,done,opts={}){
    const mutating=opts.mutating!==false;
    if(pendingUnknown&&mutating){sayError(Logic.timeoutOutcome(true).fa+' (از '+fmtDate(pendingUnknown.at)+')');sync();return false;}
    if(busy||!submitGuard.tryAcquire('act')){say('عملیات قبلی هنوز در حال انجام است؛ دوباره نفرستید.');return false;}
    busy=true;sync();
    const prior={status,draft};
    try{const v=await fn();if(v?.config){markStatus(v);staleDraft=false;announce();}if(done)say(done);return true;}
    catch(e){
      // Preserve prior status+draft exactly; a timeout is PENDING_UNKNOWN,
      // never a false cancel and never a success.
      if(status!==prior.status&&!e.keepStatus)status=prior.status;
      if(draft!==prior.draft&&!e.keepDraft)draft=prior.draft;
      if(mutating&&Logic.isTimeoutCode(e.message)){pendingUnknown={code:e.message,at:Date.now()};sayError(Logic.timeoutOutcome(true).fa);}
      else sayError(Logic.errorFa(e.message,errors,e.messageFa));
      return false;}
    finally{busy=false;submitGuard.release('act');sync();}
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
    const b=Logic.badge(status,{lastOkAt,backendDown});
    $('badge').textContent=b.text;$('badge').className='badge '+b.cls;
    const fr=$('freshness');
    if(fr){const f=b.freshness;fr.textContent=lastOkAt?('آخرین دادهٔ موفق: '+fmtDate(lastOkAt)+(f.ageMs!=null?' ('+Math.round(f.ageMs/1000)+' ثانیه پیش)':'')+' · '+f.fa):f.fa;
      fr.className='freshness '+(f.stale?'stale':'');}
    const pend=$('pending');
    if(pend){pend.hidden=!pendingUnknown;if(pendingUnknown)$('pending-text').textContent=Logic.timeoutOutcome(true).fa;}
    document.body?.setAttribute('aria-busy',String(busy));
    // Double-submit: act()/submitGuard is the lock; aria-busy + CSS dim
    // the buttons (toggling disabled here would capture busy state).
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
    const tunnelTypes={};for(const t of status?.tunnels??[])tunnelTypes[t.id]=t.type;
    return Logic.validateDraft(draft,{tunnelTypes,wanCount:status?.wans?.length||3});
  }
  function renderTx(){
    const box=$('tx-preview');if(!box)return;
    if(!txPreview){box.hidden=true;box.replaceChildren();return;}
    box.hidden=false;
    box.replaceChildren(
      h('h2',{id:'tx-title',tabindex:'-1'},'پیش‌نمایش تراکنش تنظیمات'),
      h('p',{class:'dim'},`نسخهٔ فعلی سرور: ${txPreview.revision} · آخرین نسخهٔ مطمئن (LKG): ${lkgRevision()} · ${txPreview.changes.length} تغییر · بعد از اعمال، ۶۰ ثانیه برای تأیید نهایی فرصت دارید وگرنه بازگشت خودکار (Rollback) انجام می‌شود.`),
      txPreview.errors.length?h('div',{class:'notice',role:'alert'},h('span',{},'اعتبارسنجی محلی ناموفق بود؛ اعمال ممکن نیست: '+txPreview.errors.join(' '))):h('p',{class:'ok'},'اعتبارسنجی محلی گذشت. اعتبارسنجی نهایی با سرور است؛ اگر سرور رد کند، موفقیت اعلام نمی‌شود.'),
      txPreview.sensitive?.length?h('div',{class:'notice',role:'alert'},h('span',{},'تغییرهای حساس — هنگام اعمال جداگانه تأیید می‌شوند: '+txPreview.sensitive.join('؛ '))):null,
      txPreview.errors.length?h('ul',{},txPreview.errors.map(m=>h('li',{},m))):null,
      txPreview.changes.length?h('ul',{},txPreview.changes.slice(0,50).map(c=>h('li',{},codeText(c.path),' از ',h('bdi',{dir:'ltr'},c.before),' به ',h('bdi',{dir:'ltr'},c.after)))):empty('تغییری نسبت به تنظیمات فعال نیست.'),
      txPreview.changes.length>50?h('p',{class:'dim'},`و ${txPreview.changes.length-50} تغییر دیگر…`):null);
  }
  function previewTx(){
    if(staleDraft){sayError(errors.REVISION_CONFLICT);return;}
    txPreview={revision:status.revision,draftJson:JSON.stringify(draft),errors:validateDraft(),changes:diffDraft(status.config,draft),sensitive:Logic.sensitiveChanges(status.config,draft)};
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
    try{const s=await api('status');if(busy)return;const moved=s.revision!==status.revision;const wasDown=backendDown;markStatus(s,true); // poll must not silently clear PENDING_UNKNOWN
      if(moved&&dirty){staleDraft=true;txPreview=null;renderTx();say('تنظیمات از تب یا کاربر دیگری تغییر کرده است (نسخهٔ '+s.revision+'). پیش‌نویس شما دست نخورده مانده؛ قبل از اعمال، «لغو» را بزنید یا با دقت بازبینی کنید.',15000);}
      else if(moved){draft=clone(s.config);staleDraft=false;}
      if(moved&&!dirty||wasDown||tab==='status'&&!$('view').contains(document.activeElement))draw();sync();}
    catch(e){if(!backendDown){backendDown=true;draw();}sync();}
  }
  if(channel)channel.onmessage=e=>{if(e.data?.type==='revision'&&status&&e.data.revision!==status.revision)refreshFromServer();};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshFromServer();});
  globalThis.addEventListener('focus',refreshFromServer);
  const download=(obj,name)=>{const a=h('a',{href:URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'})),download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
  const bval=v=>v===undefined?'—':typeof v==='string'?v:JSON.stringify(v);
  const codeText=v=>h('code',{dir:'ltr'},String(v));
  const subName=s=>({wan:'خط‌های اینترنت',devices:'دستگاه‌ها',groups:'گروه‌ها',rules:'مسیرها',vpn:'VPN',tunnels:'تونل‌ها',firewall:'فایروال',dns:'DNS',time:'زمان',unknownDevices:'دستگاه‌های ناشناس',config:'تنظیمات کلی'}[s]??String(s));
  const warnText=w=>({SECRETS_NOT_INCLUDED:'رازها در این فایل نیستند؛ این بازیابی کامل نیست.',SECRET_REDACTED:'مقادیر محرمانه در پیش‌نمایش پنهان شده‌اند.',SECRETS_REDACTED:'مقادیر محرمانه در پیش‌نمایش پنهان شده‌اند.',OLD_BACKUP:'این پشتیبان قدیمی است.',SCHEMA_MIGRATED:'قالب پشتیبان به نسخهٔ جدید تبدیل می‌شود.'}[typeof w==='string'?w:w?.code]??String(typeof w==='string'?w:w?.message??w?.code??w));
  const previewErr=e=>errors[typeof e==='string'?e:e?.code??e?.error]??String(typeof e==='string'?e:e?.message??e?.code??'خطای نامشخص');
  const exportDiagnostics=()=>act(async()=>{const r=await api('diagnostics-export');download(r,'homenet-diagnostics.json');say('بستهٔ تشخیصی بدون راز دانلود شد · نسخه: '+r.revision,10000);return null;},null,{mutating:false});
  const exportBackup=()=>act(async()=>{const r=await api('backup-export',{});download(r.bundle,'homenet-backup.json');const b=r.bundle??{};say(`پشتیبان از تنظیمات فعال ساخته شد · نسخه: ${r.revision??b.revision??'؟'} · ساخته‌شده: ${fmtDate(b.createdAt??r.createdAt)} · نسخهٔ قالب: ${b.schemaVersion??b.schema??r.schemaVersion??'؟'}`,12000);return null;},null,{mutating:false});
  async function previewBackupFile(e){
    const file=e.target.files?.[0];e.target.value='';if(!file)return;backup=null;
    let bundle;try{const parsed=JSON.parse(await file.text());bundle=parsed&&typeof parsed==='object'&&parsed.bundle&&typeof parsed.bundle==='object'?parsed.bundle:parsed;}
    catch{say(errors.INVALID_BUNDLE,12000);draw();return;}
    const ok=await act(async()=>{const preview=await api('backup-preview',{bundle});let compatibility=null;try{compatibility=await api('backup-compatibility',{bundle});}catch{}backup={bundle,preview,compatibility};return null;},null,{mutating:false});
    draw();if(ok&&backup)$('backup-preview-title')?.focus();
  }
  async function restoreBackup(){
    if(!backup||busy)return;const p=backup.preview;
    if(p.currentRevision!==undefined&&String(p.currentRevision)!==String(status.revision)){backup=null;draw();say(errors.BACKUP_STALE,12000);return;}
    if(!confirm(`پشتیبان نسخهٔ ${p.backupRevision??'؟'}${p.createdAt?' (ساخته‌شده در '+fmtDate(p.createdAt)+')':''} جایگزین تنظیمات فعلی نسخهٔ ${status.revision} شود؟`))return;
    const bundle=backup.bundle;
    const ok=await act(async()=>{try{return await api('backup-restore',{bundle,expectedRevision:status.revision,confirm:true});}
      catch(err){if(err.message==='REVISION_CONFLICT'){const dirty=changed();try{markStatus(await api('status'));if(!dirty)draft=clone(status.config);}catch{}backup=null;const be=Error('BACKUP_STALE');be.keepStatus=true;be.keepDraft=true;throw be;}throw err;}});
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
    const staleOf = (state) => !state.loadedAt || Date.now() - Date.parse(state.loadedAt) > Logic.STALE_AFTER_MS;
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
      if (settled.some((x) => x.status === 'fulfilled')) state.loadedAt = new Date().toISOString();
      else state.loadedAt = state.loadedAt ?? null; // all failed: keep old time so staleness shows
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
        const cls = s === 'DEGRADED' ? 'degraded' : s === 'HEALTHY' && !staleOf(state) ? 'ok' : (s === 'DOWN' || s === 'FAILED' || s === 'UNHEALTHY') ? 'bad' : 'unknown';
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
              ? h('span', { class: t.state === 'DEGRADED' ? 'degraded' : running.includes(t.state) && !staleOf(state) ? 'ok' : t.state === 'FAILED' ? 'bad' : 'unknown' },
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
        ...(usability && Array.isArray(status.config.groups) && status.config.groups.length
          ? [h('h3', {}, 'مصرف مشترک گروه‌ها'),
             table(['گروه', 'امروز (دانلود/آپلود)', 'سهمیهٔ روزانهٔ مشترک', 'این ماه (دانلود/آپلود)', 'سهمیهٔ ماهانهٔ مشترک'],
               usability.usageView(status.config, status.usage).groups.map((g) => {
                 const pairG = (x) => (x ? h('span', {}, size(x.downBytes), ' / ', size(x.upBytes)) : unknown());
                 const cellG = (x, limit, label) => cell(x ? { total: x.totalBytes } : null, limit, label);
                 const raw = status.config.groups.find((r) => r.id === g.id) ?? {};
                 return [(g.name ?? ('گروه ' + g.id)) + ' (مشترک)', pairG(g.today),
                   cellG(g.today, raw.dailyBytes, 'سهمیهٔ روزانهٔ گروه ' + g.id), pairG(g.thisMonth),
                   cellG(g.thisMonth, raw.monthlyBytes, 'سهمیهٔ ماهانهٔ گروه ' + g.id)];
               }))]
          : []),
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
          'منشأ دادهٔ WAN: ', h('span', { class: w.provenance === 'LIVE' && !staleOf(state) ? 'ok' : 'unknown' }, provFa(w.provenance) + (staleOf(state) ? ' · قدیمی (STALE)' : '')),
          ' · محیط: ' + (w.environment ?? 'LAB')
          + (w.provenance === 'LIVE' && (w.environment ?? 'LAB') === 'LAB'
            ? ' — این LIVE آزمایشگاهی است، نه مودم واقعی.' : '')));
        body.push(wans.length
          ? table(['خط', 'سلامت', 'تأخیر', 'دریافت', 'ارسال', 'منشأ', 'مشاهده'],
              wans.map((x) => [
                x.name ?? ltr(x.id ?? '؟'),
                !x.health || x.health === 'UNKNOWN' ? unknown()
                  : h('span', { class: x.health === 'DEGRADED' ? 'degraded' : x.health === 'HEALTHY' && !staleOf(state) ? 'ok' : (x.health === 'DOWN' || x.health === 'FAILED') ? 'bad' : 'unknown' }, x.health),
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
        { const be = Logic.classifyBonding(b, { fresh: !staleOf(state) });
          body.push(h('p', {}, 'حالت شاهد Bonding: ', h('span', { class: 'evidence ' + be.cls }, be.fa))); }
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

    /* ---------------- events / diagnostics ---------------- */
    // Event Center: category (config/runtime/network/prereq), cause and
    // next action per event; free text is redacted by usability-view
    // (token/password/subscription URL never rendered).
    function eventsCard(state) {
      const card = (body) => h('div', { class: 'card' }, h('h2', {}, 'مرکز رویداد و تشخیص'), body);
      const blocked = sectionState(state, 'events', 'رویدادها');
      if (blocked) return card(blocked);
      const events = Array.isArray(state.events.events) ? state.events.events : null;
      if (events === null) return card(h('p', { class: 'unknown' }, 'فهرست رویدادها از سرور نیامده است (UNAVAILABLE).'));
      if (!usability) return card(h('p', { class: 'unknown' }, 'طبقه‌بندی رویدادها در دسترس نیست (UNAVAILABLE)؛ متن خام رویداد برای امنیت نمایش داده نمی‌شود.'));
      const st = getStatus();
      const diag = usability.diagnosticsSummary({
        config: st?.config ?? null,
        aliveWans: Array.isArray(st?.selected) ? st.selected : null,
        upTunnels: Array.isArray(st?.tunnels) ? st.tunnels.filter((t) => t.healthy).map((t) => t.id) : null,
        usage: st?.usage ?? null, events,
      });
      const sevCls = (s) => (s === 'error' || s === 'critical' ? 'bad' : s === 'warning' ? 'unknown' : 'dim');
      const sevFa = (s) => ({ info: 'اطلاع', warning: 'هشدار', error: 'خطا', critical: 'بحرانی' }[s] ?? s);
      return card([
        diag.findings.length
          ? h('div', {}, h('h3', {}, 'تشخیص فعلی'),
              table(['دسته', 'علت', 'اقدام بعدی'],
                diag.findings.map((f) => [f.categoryFa, f.causeFa, f.actionFa])))
          : h('p', { class: 'ok' }, 'مشکل شناخته‌شده‌ای در تشخیص فعلی نیست.'),
        h('h3', {}, 'رویدادها'),
        diag.eventCounts !== 'UNAVAILABLE'
          ? h('p', { class: 'dim' }, 'مجموع ' + faNum(diag.eventCounts.total) + ' رویداد · '
              + Object.entries(diag.eventCounts.byCategory)
                .map(([k, v]) => (usability.CATEGORY_FA[k] ?? k) + ': ' + faNum(v)).join(' · '))
          : null,
        events.length
          ? table(['زمان', 'دسته', 'شدت', 'علت', 'اقدام بعدی'],
              diag.events.slice().reverse().map((e) => [
                dateOrUnknown(e.at), e.categoryFa,
                h('span', { class: sevCls(e.severity) }, sevFa(e.severity)),
                e.causeFa, e.actionFa,
              ]))
          : empty('رویدادی ثبت نشده است.'),
        h('p', { class: 'dim' }, 'متن رویدادها بدون راز نمایش داده می‌شود؛ گذرواژه، توکن و لینک اشتراک هرگز در این فهرست نمی‌آید.'),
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
            ? h('span', { class: (Date.now()-Date.parse(state.loadedAt)>Logic.STALE_AFTER_MS?'bad':'dim') },
                'آخرین خواندن از سرور: ' + fmtDate(state.loadedAt)
                + ' (' + Math.max(0,Math.round((Date.now()-Date.parse(state.loadedAt))/1000)) + ' ثانیه پیش)'
                + (Date.now()-Date.parse(state.loadedAt)>Logic.STALE_AFTER_MS
                  ? ' — داده قدیمی است (STALE/UNVERIFIED)؛ «تازه‌سازی همه» را بزنید و سبزها را معتبر ندانید.'
                  : ' — دادهٔ زندهٔ مودم نیست (LAB).'))
            : h('span', { class: 'dim' }, 'هنوز از سرور خوانده نشده است (UNVERIFIED).')),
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

// --- Control centre tab (control-center/traffic-center via core-host,
  // rendered with control-view.js). Read-only for viewer; operator/admin
  // may dry-run a policy preview of the current draft rules. Nothing here
  // applies config: preview returns diff + rollback plan only. Missing
  // data stays UNAVAILABLE/UNKNOWN, never zero or green.
  const controlView=globalThis.HomeNetControl??null;
  const controlPanel=(()=>{
    const bytes=v=>controlView&&Number.isFinite(v)?controlView.formatBytes(v)
      :Number.isFinite(v)?size(v):h('span',{class:'unknown'},'در دسترس نیست (UNAVAILABLE)');
    const metricBytes=m=>m&&Number.isFinite(m.value)?bytes(m.value)
      :h('span',{class:'unknown'},'در دسترس نیست (UNAVAILABLE)');
    async function load(state){
      if(state.loading)return state;state.loading=true;
      const jobs={internet:()=>api('control/internet'),traffic:()=>api('control/traffic'),contracts:()=>api('control/contracts')};
      const settled=await Promise.allSettled(Object.values(jobs).map(f=>f()));
      state.errors={};
      Object.keys(jobs).forEach((k,i)=>{
        if(settled[i].status==='fulfilled')state[k]=settled[i].value;
        else{state[k]=null;state.errors[k]={code:settled[i].reason?.message??'BAD_RESPONSE',
          messageFa:settled[i].reason?.messageFa??null};}
      });
      state.loading=false;state.loaded=true;
      if(settled.some(x=>x.status==='fulfilled'))state.loadedAt=new Date().toISOString();
      return state;
    }
    const section=(state,key,label)=>state[key]?null
      :state.loading||!state.loaded?empty('در حال بارگذاری '+label+'…')
      :h('p',{class:'unknown',role:'status'},label+' در دسترس نیست (UNAVAILABLE'
        +(state.errors?.[key]?.messageFa?' · '+state.errors[key].messageFa:'')
        +')؛ مقداری ساخته نمی‌شود.');
    const draftRules=()=>(Array.isArray(draft?.rules)?draft.rules:[]).map((r,i)=>({
      id:'rule-'+(i+1),priority:100+i*10,
      match:{deviceId:r.device==null?null:String(r.device),
        protocol:typeof r.protocol==='string'?r.protocol:null,
        port:Number.isInteger(r.port)?r.port:null},
      action:r.action==='vpn'
        ?{vpnId:Array.isArray(r.tunnels)&&r.tunnels.length?'vpn'+r.tunnels[0]:null}
        :{wanId:Number.isInteger(r.wan)?'wan'+r.wan:null}}));
    function internetCard(state){
      const body=section(state,'internet','مرکز اینترنت');
      if(body)return h('div',{class:'card'},h('h2',{},'مرکز اینترنت'),body);
      const c=state.internet,roleFa={primary:'اصلی',backup:'پشتیبان',disabled:'خاموش'};
      return h('div',{class:'card'},h('h2',{},'مرکز اینترنت'),
        h('p',{class:'dim'},'روش تنظیمات: '+(c.configuredMode??c.mode??'نامشخص')
          +' · وضعیت داده: '+c.status+' ('+c.provenance+') · نسخهٔ تنظیمات: '+c.revision
          +(c.pending?' · تغییر در انتظار تأیید است':'')),
        c.warnings?.length?h('div',{class:'notice',role:'status'},
          c.warnings.map(w=>h('span',{},(w.messageFa??w.code)+' '))):null,
        Array.isArray(c.wans)&&c.wans.length
          ?table(['خط','نقش','وضعیت','تأخیر','مصرف','سهم'],c.wans.map(w=>[
            w.name,roleFa[w.role]??w.role,
            w.status==='UNAVAILABLE'?h('span',{class:'unknown'},'در دسترس نیست (UNAVAILABLE)'):w.status+' ('+w.provenance+')',
            Number.isFinite(w.latencyMs?.value)?h('bdi',{},w.latencyMs.value+' ms')
              :h('span',{class:'unknown'},'نامشخص (UNKNOWN)'),
            metricBytes(w.usage?.totalBytes),
            Number.isFinite(w.sharePercent)?w.sharePercent+'٪':'—']))
          :empty('خطی در تنظیمات فعال نیست (UNAVAILABLE).'),
        h('p',{class:'dim'},'ترکیب واقعی خط‌ها (Bonding) تأیید نشده است (UNVERIFIED)؛ تقسیم بار، ترکیب سرعت نیست.'));
    }
    function trafficCard(state){
      const body=section(state,'traffic','مرکز مصرف');
      if(body)return h('div',{class:'card'},h('h2',{},'مرکز مصرف'),body);
      const c=state.traffic;
      return h('div',{class:'card'},h('h2',{},'مرکز مصرف'),
        h('p',{class:'dim'},'وضعیت: '+c.status+' · منبع: '+c.provenance
          +(c.accounting?.note?' · '+c.accounting.note:'')),
        c.noteFa?h('p',{class:'dim'},c.noteFa):null,
        table(['مجموع دستگاه‌ها','امروز','این ماه'],[[
          c.totals?.status??'UNAVAILABLE',
          bytes(c.totals?.usage?.today?.totalBytes),
          bytes(c.totals?.usage?.thisMonth?.totalBytes)]]),
        Array.isArray(c.devices)&&c.devices.length
          ?table(['دستگاه','امروز','این ماه','سهمیهٔ روزانه'],c.devices.map(d=>[
            d.name,bytes(d.usage?.today?.totalBytes),bytes(d.usage?.thisMonth?.totalBytes),
            d.quota?.daily?.status==='unknown'
              ?h('span',{class:'unknown'},'نامشخص (UNKNOWN)')
              :(d.quota?.daily?.status??'—')]))
          :empty('دستگاهی برای گزارش مصرف نیست.'),
        c.quotaWarnings?.length?h('div',{class:'notice',role:'alert'},
          h('span',{},'هشدار سهمیه: '+c.quotaWarnings.map(q=>q.name+' ('+q.period+': '+q.status+')').join('، '))):null);
    }

    function contractsCard(state){
      const body=section(state,'contracts','قراردادهای موتور VPN و شبکه');
      if(body)return h('div',{class:'card'},h('h2',{},'قراردادهای موتور VPN و شبکه'),body);
      const c=state.contracts,t=c.telemetry??{},f=c.family??{};
      const archFa={shared:'اشتراکی (Shared)',dedicated:'اختصاصی (Dedicated)',hybrid:'ترکیبی (Hybrid)'};
      const fam=(x,label)=>x?label+': '+(x.present?(x.measured?(x.healthy?'سالم (اندازه‌گیری‌شده)':'ناسالم'):'پیرو IPv4، اندازه‌گیری مستقل نشده (UNVERIFIED)'):'وجود ندارد'):'نامشخص (UNKNOWN)';
      return h('div',{class:'card'},h('h2',{},'قراردادهای موتور VPN و شبکه'),
        t.status==='OK'
          ?h('p',{class:'dim'},'معماری هسته: '+(archFa[t.architecture]??'نامشخص')
            +' · هسته‌های فعال: '+(t.activeCores??'نامشخص')+' · خروجی‌های فعال: '+(t.activeOutbounds??'نامشخص')
            +(t.budget?' · بودجه RAM: '+(t.budget.measuredRssMb??'نامشخص')+' از '+(t.budget.maxRssMb??'نامشخص')
              +' MB ('+(t.budget.status??'UNAVAILABLE')+'، برآورد INFERRED)':' · بودجه منابع در دسترس نیست')
            +(typeof (t.budgetEnforced??t.budget?.budgetEnforced)==='boolean'
              ?' · اعمال سقف بودجه منابع: '+((t.budgetEnforced??t.budget.budgetEnforced)?'بله':'خیر (فقط گزارش، اعمال نمی‌شود)'):'')
            +(t.policyStatus?.verificationScope
              ?' · دامنه راستی‌آزمایی: '+t.policyStatus.verificationScope
                +(t.policyStatus.verificationScope==='outbound-health-only'?' (فقط سلامت خروجی؛ قواعد مسیریابی تأیید نشده)':''):'')
            +(typeof t.policyStatus?.routingRulesVerified==='boolean'
              ?' · قواعد مسیریابی تأییدشده: '+(t.policyStatus.routingRulesVerified?'بله':'خیر (بررسی سلامت عمومی تأیید مسیریابی نیست)'):'')
            +(t.refresh?' · به‌روزرسانی اشتراک: '+(t.refresh.running?'در حال اجرا':'متوقف'):' · زمان‌بند به‌روزرسانی ثبت نشده'))
          :h('p',{class:'unknown'},'تله‌متری Runtime در دسترس نیست (UNAVAILABLE)؛ مقداری ساخته نمی‌شود.'),
        c.conflicts?.status==='OK'
          ?h('p',{class:'dim'},'تعارض سیاست: '+(c.conflicts.conflicts?.length??0)+' مورد · گروه‌های VPN: '+(c.groups?.groups?.length??0))
          :h('p',{class:'unknown'},'تعارض سیاست و گروه‌ها در دسترس نیست (UNAVAILABLE).'),
        Array.isArray(f.wans)&&f.wans.length
          ?table(['خط','IPv4','IPv6'],f.wans.map(w=>[w.id,fam(w.ipv4,'IPv4'),fam(w.ipv6,'IPv6')]))
          :empty('سلامت خانواده‌های IP در دسترس نیست (UNAVAILABLE).'),
        h('p',{class:'dim'},'ساعت سیستم: '+(f.clock??'نامشخص')
          +' · محاسبه سیاست (COMPUTED) اعمال (APPLIED) یا عبور تأییدشده (VERIFIED) نیست.'
          +' باندینگ فضای کاربر آزمایشگاهی و UNVERIFIED است.'));
    }
    function devicesCard(){
      if(!controlView)return h('div',{class:'card'},h('h2',{},'دستگاه‌ها و سیاست مؤثر'),
        h('p',{class:'unknown'},'نمای کنترل دستگاه در دسترس نیست (UNAVAILABLE).'));
      const list=controlView.deviceListView(status.config,
        {...runtimeOf(),role:status.role,disconnected:backendDown,
          fresh:isFresh(),usage:status.usage??null});
      return h('div',{class:'card'},h('h2',{},'دستگاه‌ها و سیاست مؤثر'),
        h('p',{class:'dim'},controlView.roleView(status.role).detailFa),
        list.ok&&list.rows.length
          ?table(['دستگاه','اتصال','سیاست مؤثر'],list.rows.map(r=>[
            r.name.display,r.connection.labelFa,r.effectivePolicy.summaryFa]))
          :empty(list.ok?'هنوز دستگاهی اضافه نشده است.':list.labelFa),
        h('p',{class:'dim'},list.unknownGuest.guestReasonFa));
    }
    function policyCard(state){
      const canPreview=status.role==='operator'||status.role==='admin';
      const p=state.preview;
      return h('div',{class:'card'},h('h2',{},'پیش‌نمایش سیاست مسیر (خشک)'),
        h('p',{class:'dim'},canPreview
          ?'قواعد پیش‌نویس فعلی با تنظیمات فعال مقایسه می‌شود؛ چیزی اعمال یا ذخیره نمی‌شود و برنامهٔ بازگشت (Rollback) فقط طرح است.'
          :'بیننده فقط مشاهده می‌کند؛ پیش‌نمایش سیاست دسترسی اپراتور یا مدیر می‌خواهد.'),
        canPreview?h('button',{type:'button',disabled:busy||state.loading,onclick:async()=>{
          const ok=await act(async()=>{
            state.preview=await api('control/policy/preview',
              {rules:draftRules(),revision:status.revision},{mutating:false});
            return null;},'پیش‌نمایش سیاست آماده شد؛ چیزی اعمال نشد.',{mutating:false});
          if(!ok)state.preview=null;draw();
        }},'پیش‌نمایش قواعد پیش‌نویس'):null,
        p?h('div',{'aria-live':'polite'},
          h('p',{class:p.ok?'ok':'bad'},p.ok
            ?'پیش‌نمایش معتبر است (اعمال نشده): افزوده '+(p.diff?.added?.length??0)
              +' · حذف‌شده '+(p.diff?.removed?.length??0)
              +' · تغییرکرده '+(p.diff?.changed?.length??0)
              +' · گام‌های بازگشت '+(p.rollbackPlan?.steps?.length??0)
            :'پیش‌نمایش معتبر نیست؛ چیزی اعمال نشد.'),
          p.warnings?.length?h('ul',{},p.warnings.map(w=>h('li',{},w.messageFa??w.code))):null,
          p.noteFa?h('p',{class:'dim'},p.noteFa):null):null);
    }
    function cards(state){
      if(!state.loaded&&!state.loading)load(state).then(draw).catch(()=>draw());
      const op=controlView?controlView.operationalState({
        disconnected:backendDown,loading:state.loading,
        hasData:Boolean(state.internet||state.traffic),
        lastOkAt:state.loadedAt?Date.parse(state.loadedAt):null,
        error:state.errors?.internet&&!state.internet
          ?{code:state.errors.internet.code,messageFa:state.errors.internet.messageFa}:null})
        :null;
      return [
        h('div',{class:'row','aria-live':'polite'},
          h('button',{type:'button',disabled:state.loading||busy,
            onclick:async()=>{await load(state);draw();
              say('مرکز کنترل از سرور تازه خوانده شد.');}},
            state.loading?'در حال بارگذاری…':'تازه‌سازی مرکز کنترل'),
          op?h('span',{class:op.state==='ready'?'dim':'bad'},
            op.labelFa+' · '+op.detailFa+' · '+op.lastUpdate.labelFa)
            :h('span',{class:'unknown'},'وضعیت عملیاتی در دسترس نیست (UNAVAILABLE).')),
        internetCard(state),trafficCard(state),contractsCard(state),devicesCard(),policyCard(state)];
    }
    return {cards,load};
  })();
  const persistentPanel = createPersistentPanel({
    h, table, empty, api, act, admin, say, errors, fmtDate, size, i18n,
    getStatus: () => status, isBusy: () => busy, draw: () => draw(),
  });
  const views={
    status:['وضعیت',()=>{
      const use=(k,p)=>{const v=status.usage?.[p]?.[k];return Array.isArray(v)&&v.length>=2&&v.every(n=>Number.isFinite(n)&&n>=0)?v:null;};const useCell=(v,i)=>v?size(i===null?v[0]+v[1]:v[i]):h('span',{class:'unknown'},'نامشخص (UNKNOWN)');
      const unavail=t=>h('p',{class:'unknown'},t+' در دسترس نیست (UNAVAILABLE)؛ مقداری ساخته نمی‌شود.');
      const fresh=isFresh(),f=freshNow();
      const chip=e=>h('span',{class:'evidence '+e.cls},e.fa);
      const ov=status.overview;
      const bondConfigured=(status.config?.vpn?.tunnels??[]).some(t=>t.bond);
      const evidence=h('div',{class:'card'},h('h2',{},'شاهد وضعیت (فرایند، تونل و ترافیک جدا از هم)'),
        h('p',{class:f.stale?'bad':'dim','aria-live':'polite'},
          'آخرین دادهٔ موفق از سرویس: '+(lastOkAt?fmtDate(lastOkAt):'نامشخص')
          +(f.ageMs!=null?' ('+Math.round(f.ageMs/1000)+' ثانیه پیش)':'')+' · '+f.fa
          +(f.stale?' — هیچ بخشی سبز نمایش داده نمی‌شود.':'')),
        table(['بخش','حالت شاهد'],[
          ['خط‌های اینترنت (WAN)',chip(Logic.classifyWanOverall(status,{fresh}))],
          ['ترافیک VPN/تونل',chip(Logic.classifyVpnOverall(status.tunnels,{fresh}))],
          ['فرایند تونل',Array.isArray(status.tunnels)&&status.tunnels.length
            ?chip(Logic.classifyTunnelProcess({running:status.tunnels.some(t=>t.running)},{fresh}))
            :chip(Logic.classifyTunnelProcess(null))],
          ['ترکیب خط‌ها (Bonding)',chip(Logic.classifyBonding(status.bonding??null,{fresh,bondConfigured}))],
        ]),
        h('p',{class:'dim'},'اجرای فرایند تونل، عبور ترافیک را ثابت نمی‌کند؛ فقط پروب موفق از داخل تونل شاهد ترافیک است. ترکیب خط‌ها بدون شاهد واقعی UNVERIFIED می‌ماند.'));
      const overview=h('div',{class:'card'},h('h2',{},'نمای کلی'),
        Array.isArray(ov?.sections)&&ov.sections.length?table(['بخش','وضعیت'],ov.sections.map(sec=>[sec.title??sec.id??'؟',chip(Logic.sectionEvidence(sec.state,fresh))]))
        :unavail('نمای کلی از سرویس نیامده است؛ وضعیت بخش‌ها تأیید نشده (UNVERIFIED) است و'));
      return [evidence,overview,h('div',{class:'card'},h('h2',{},'خط‌های اینترنت'),Array.isArray(status.wans)?table(['خط','حالت شاهد','تأخیر','دریافت','ارسال',''],status.wans.map(w=>{const on=status.config.wan.enabled[w.id-1];const e=Logic.classifyWan(w,{fresh,enabled:on});return [(WAN[w.id-1]??('WAN '+w.id))+(status.uplink===w.id&&e.green?' · خط اصلی':''),chip(e),w.rttMs==null?h('span',{class:'unknown'},'نامشخص (UNVERIFIED)'):h('bdi',{},w.rttMs.toFixed(1)+' ms'),w.rxBytes==null?'نامشخص':size(w.rxBytes),w.txBytes==null?'نامشخص':size(w.txBytes),
          admin()?h('div',{class:'row'},h('button',{type:'button',disabled:busy,onclick:()=>{if(confirm('قطعی آزمایشی خط «'+(WAN[w.id-1]??w.id)+'» شروع شود؟'))act(()=>api('lab-outage',{wan:w.id,on:true}),'قطعی آزمایشی شروع شد.');}},'قطع آزمایشی'),h('button',{type:'button',disabled:busy,onclick:()=>act(()=>api('lab-outage',{wan:w.id,on:false}),'خط آزاد شد.')},'وصل')):''];})):unavail('دادهٔ خط‌های اینترنت')),
        h('div',{class:'card'},h('h2',{},'تونل‌ها: فرایند جدا از ترافیک'),!Array.isArray(status.tunnels)?unavail('دادهٔ تونل‌ها'):status.tunnels.length?table(['نام','نوع','فرایند','پروب ترافیک','تأخیر'],status.tunnels.map(t=>[t.name,t.type==='vless'?'VLESS':'WireGuard',chip(Logic.classifyTunnelProcess(t,{fresh})),chip(Logic.classifyTunnelTraffic(t,{fresh})),t.rttMs?h('bdi',{},t.rttMs.toFixed(1)+' ms'):h('span',{class:'unknown'},'نامشخص (UNVERIFIED)')])):empty('هنوز تونلی اضافه نشده است (UNAVAILABLE).')),
        h('div',{class:'card'},h('h2',{},'مصرف دستگاه‌ها'),!status.usage?unavail('دادهٔ مصرف'):status.config.devices.length?table(['دستگاه','دانلود امروز','آپلود امروز','مجموع این ماه'],status.config.devices.map(d=>{const day=use('d'+d.id,'today'),mon=use('d'+d.id,'thisMonth');const unk=()=>h('span',{class:'unknown'},'نامشخص (UNVERIFIED)');return [d.name,day?size(day[1]):unk(),day?size(day[0]):unk(),mon?size(mon[0]+mon[1]):unk()];})):empty('برای دیدن مصرف، دستگاه‌ها را در بخش «دستگاه‌ها» اضافه کنید.')),
        h('div',{class:'card'},h('h2',{},'رویدادها'),Array.isArray(status.events)?table(['زمان','رویداد'],status.events.slice(-8).reverse().map(e=>[fmtDate(e.at),h('bdi',{},e.event+(e.wans?` WAN[${e.wans}] VPN[${e.tunnels}]`:''))])):unavail('رویدادها'))];
    }],
    devices:['دستگاه‌ها',()=>[...draft.devices.map(d=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},d.name),removeBtn(draft.devices,d,d.name,()=>{draft.rules=draft.rules.filter(r=>r.device!==d.id);for(const k of ['blocks','forwards'])draft.firewall[k]=draft.firewall[k].filter(r=>r.device!==d.id);})),
        h('div',{class:'grid'},input('نام',d,'name'),input('IPv4',d,'ipv4',{ltr:true}),input('IPv6 (اختیاری)',d,'ipv6',{ltr:true,nullable:true}),choose('گروه',d.group,[[null,'بدون گروه'],...draft.groups.map(g=>[g.id,g.name])],v=>{d.group=v;}),...limitFields(d),input('ساعت شروع مجاز',d.hours,0,{type:'number',min:0}),input('ساعت پایان مجاز',d.hours,1,{type:'number',min:1}),tick('دسترسی کاملاً بسته',d.blocked,v=>{d.blocked=v;})),activePolicyLine(d.id))),
      draft.devices.length?null:empty('هنوز دستگاهی اضافه نشده است.'),
      add('افزودن دستگاه',()=>{const id=nextId(draft.devices,200);let n=10;while(draft.devices.some(d=>d.ipv4==='10.200.0.'+n))n++;draft.devices.push({id,name:'دستگاه '+id,ipv4:'10.200.0.'+n,ipv6:'fd42:6:200::'+n,group:null,downKbit:0,upKbit:0,dailyBytes:0,monthlyBytes:0,hours:[0,24],blocked:false});}),
      h('div',{class:'card'},h('h3',{},'دستگاه ناشناس و مهمان'),choose('دستگاه‌های ناشناس',draft.unknownDevices,[['allow','اجازهٔ اینترنت دارند'],['block','مسدود باشند']],v=>{draft.unknownDevices=v;}),
        h('p',{class:'dim'},usability?usability.unknownGuestPolicy(draft).guestReasonFa:'سیاست اختصاصی مهمان در دسترس نیست (UNAVAILABLE).')),
      h('h2',{},'گروه‌ها'),...draft.groups.map(g=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},g.name),removeBtn(draft.groups,g,g.name,()=>{for(const d of draft.devices)if(d.group===g.id)d.group=null;})),h('div',{class:'grid'},input('نام',g,'name'),...limitFields(g)),
        h('p',{class:'dim'},'اعضا: '+(draft.devices.filter(d=>d.group===g.id).map(d=>d.name).join('، ')||'ندارد')+' · سقف و سهمیهٔ گروه بین اعضا مشترک است · مسیر WAN/VPN گروهی: در دسترس نیست (UNAVAILABLE)، در بخش مسیرها برای اعضای فعلی قاعدهٔ دستگاهی بسازید.'))),
      add('افزودن گروه',()=>{const id=nextId(draft.groups,50);draft.groups.push({id,name:'گروه '+id,downKbit:0,upKbit:0,dailyBytes:0,monthlyBytes:0});}),
      empty('صفر یعنی بدون محدودیت. سقف و سهمیهٔ گروه بین همهٔ اعضایش مشترک است.')]],
    routes:['مسیرها',()=>{const w=draft.wan;return [h('div',{class:'card'},h('h2',{},'روش استفاده از خط‌ها'),h('div',{class:'grid'},choose('روش',w.mode,[['failover','به ترتیب اولویت'],['weighted','تقسیم بین خط‌ها'],['latency','کمترین تأخیر'],['strict','فقط خط اول']],v=>{w.mode=v;}),...w.order.map((id,i)=>choose('اولویت '+(i+1),id,[1,2,3].map(x=>[x,WAN[x-1]]),v=>{const j=w.order.indexOf(v);w.order[j]=id;w.order[i]=v;})),...(w.mode==='weighted'?WAN.map((n,i)=>input('سهم '+n,w.weights,i,{type:'number',min:1})):[]),...WAN.map((n,i)=>tick(n+' فعال',w.enabled[i],v=>{w.enabled[i]=v;})))),
      h('h2',{},'قواعد'),...draft.rules.map(r=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},deviceName(r.device)),removeBtn(draft.rules,r,'قاعده')),h('div',{class:'grid'},choose('دستگاه',r.device,deviceOptions(),v=>{r.device=v;}),
        choose('مسیر',r.action,[['preferred','ترجیحاً از خط'],['forced','فقط از خط'],['vpn','فقط از VPN']],v=>{if(v==='vpn'&&!draft.vpn.tunnels.length){say('اول در بخش VPN یک تونل اضافه کنید.');return;}r.action=v;r.wan=v==='vpn'?null:r.wan??1;r.tunnels=v==='vpn'?[draft.vpn.tunnels[0].id]:[];}),
        r.action==='vpn'?choose('تونل اصلی',r.tunnels[0],draft.vpn.tunnels.map(t=>[t.id,tunnelName(t.id)]),v=>{r.tunnels=[v,...r.tunnels.slice(1).filter(x=>x!==v)];}):choose('خط',r.wan,WAN.map((n,i)=>[i+1,n]),v=>{r.wan=v;}),
        r.action==='vpn'?choose('تونل پشتیبان',r.tunnels[1]??null,[[null,'ندارد؛ با قطع تونل اینترنت بسته شود'],...draft.vpn.tunnels.filter(t=>t.id!==r.tunnels[0]).map(t=>[t.id,tunnelName(t.id)])],v=>{r.tunnels=v?[r.tunnels[0],v]:[r.tunnels[0]];}):null,...service(r)))),
      add('افزودن قاعده',()=>draft.rules.push({device:draft.devices[0]?.id??null,action:'preferred',wan:1,tunnels:[],protocol:null,port:null})),empty('قاعدهٔ یک دستگاه یا پورت مشخص بر قاعدهٔ کلی مقدم است.'),
      groupRouteCard(),h('div',{class:'card'},h('h2',{},'شبیه‌ساز مسیر (آزمایشگاهی)'),empty('ترتیب ارزیابی بسته بدون ارسال به مودم: ایزوله‌سازی مهمان/IoT ← قرنطینهٔ ناشناس ← مسدودسازی ← زمان مجاز ← سهمیه ← قاعده/VPN (Fail-Closed) ← انتخاب خط پیش‌فرض.'),h('p',{class:'dim'},'خط‌های سالم فعلی: '+i18n.isolateLtr((status.wans.filter(x=>x.healthy&&status.config.wan.enabled[x.id-1]).map(x=>WAN[x.id-1]).join(' → ')||'هیچ‌کدام'))+' · روش: '+draft.wan.mode))];}],
    vpn:['VPN',()=>{const f={name:'',text:'',dns:''};return [...status.tunnels.map(t=>{const c=draft.vpn.tunnels.find(x=>x.id===t.id);return h('div',{class:'card'},h('div',{class:'head'},h('h3',{},t.name+' · '+(t.type==='vless'?'VLESS':'WireGuard')),h('bdi',{class:'dim'},t.host+':'+t.port)),h('div',{class:'row'},
        tick('فعال',!!c?.enabled,v=>{if(!c)draft.vpn.tunnels.push({id:t.id,enabled:v,bond:false});else c.enabled=v;draw();}),c&&t.type==='vless'?tick('ترکیب سرعت همهٔ خط‌ها (سرور باید MPTCP داشته باشد)',c.bond,v=>{c.bond=v;}):null,
        c?(admin()?h('button',{type:'button',class:'danger',onclick:()=>{if(draft.rules.some(r=>r.tunnels.includes(t.id))){say('یک قاعدهٔ مسیر از این تونل استفاده می‌کند؛ اول آن را عوض کنید.');return;}draft.vpn.tunnels=draft.vpn.tunnels.filter(x=>x!==c);sync();draw();}},'برداشتن از تنظیمات'):null):admin()?h('button',{type:'button',class:'danger',onclick:()=>{if(confirm('کلید این تونل برای همیشه پاک شود؟'))act(()=>api('profile-remove',{id:t.id}),'تونل پاک شد.').then(draw);}},'پاک کردن کلید'):null));}),
      admin()?h('form',{class:'card',onsubmit:async e=>{e.preventDefault();const dnsList=f.dns.split(/[\s,]+/).filter(Boolean);if(!f.name.trim()||f.name.trim().length>40){sayError('نام تونل باید بین ۱ تا ۴۰ نویسه باشد؛ چیزی فرستاده نشد.');return;}if(!f.text.trim()){sayError('متن WireGuard یا لینک VLESS خالی است؛ چیزی فرستاده نشد.');return;}if(dnsList.some(x=>!Logic.isIpv4(x))){sayError('سرور DNS تونل باید IPv4 معتبر باشد؛ چیزی فرستاده نشد.');return;}if(f.text.trim().toLowerCase().startsWith('vless://')&&!dnsList.length){sayError('برای VLESS سرور DNS داخل تونل لازم است؛ چیزی فرستاده نشد.');return;}const id=nextId(status.tunnels,8);if(await act(()=>api('profile-import',{id,name:f.name.trim(),text:f.text,dns:f.dns.split(/[\s,]+/).filter(Boolean)}),'تونل اضافه شد. آن را فعال و سپس اعمال کنید.'))draw();}},h('h2',{},'افزودن تونل'),h('label',{},'نام',h('input',{required:true,maxLength:40,oninput:e=>{f.name=e.target.value;}})),h('label',{},'متن فایل WireGuard یا لینک vless://',h('textarea',{dir:'ltr',required:true,spellcheck:false,oninput:e=>{f.text=e.target.value;}})),h('label',{},'سرور DNS داخل تونل (فقط برای VLESS)',h('input',{dir:'ltr',oninput:e=>{f.dns=e.target.value;}})),h('button',{class:'primary'},'افزودن')):null,
      admin()?h('div',{class:'card'},h('h2',{},'پیش‌نمایش و ایمپورت اشتراک (فقط VLESS)'),
        empty('آفلاین و بدون درخواست خودکار به اینترنت: متن اشتراک (لینک‌ها یا Base64) را بچسبانید. لینک‌های خام و کلیدها در پاسخ سرور برگردانده نمی‌شوند.'),
        h('label',{},'متن اشتراک یا Base64',h('textarea',{dir:'ltr',spellcheck:false,oninput:e=>{sub.text=e.target.value;}},sub.text)),
        h('label',{},'سرور DNS داخل تونل (IPv4، با کاما یا فاصله)',h('input',{dir:'ltr',placeholder:'1.1.1.1',value:sub.dns,oninput:e=>{sub.dns=e.target.value;}})),
        h('div',{class:'row'},h('button',{type:'button',disabled:busy,onclick:async()=>{if(!sub.text.trim()){sayError('متن اشتراک خالی است؛ چیزی فرستاده نشد.');return;}const res=await act(async()=>{const p=await api('subscription-preview',{text:sub.text});sub.preview=p;sub.selected=0;return null;},'اشتراک بررسی شد.',{mutating:false});if(res)draw();}},'بررسی اشتراک'),
          sub.preview?h('button',{type:'button',onclick:()=>{sub={text:'',dns:'',preview:null,selected:0};draw();}},'پاک کردن'):null),
        sub.preview?[h('p',{class:'dim'},`مجموع: ${sub.preview.total} · VLESS معتبر: ${sub.preview.vlessCount} · ردشده (غیراز VLESS): ${sub.preview.skippedNonVless} · نامعتبر: ${sub.preview.invalidCount}`),
          sub.preview.nodes.length?[table(['انتخاب','نام','سرور'],sub.preview.nodes.map(n=>[
            h('input',{type:'radio',name:'sub-node',checked:sub.selected===n.index,'aria-label':'انتخاب '+n.name,onchange:()=>{sub.selected=n.index;}}),
            n.name,
            h('bdi',{},n.host+(n.port?':'+n.port:''))
          ])),
          h('button',{type:'button',class:'primary',disabled:busy,onclick:async()=>{let id;try{id=nextId(status.tunnels,8);}catch(err){sayError(Logic.errorFa(err.message,errors));return;}const dns=sub.dns.split(/[\s,]+/).filter(Boolean);if(!dns.length||dns.some(x=>!Logic.isIpv4(x))){sayError('سرور DNS داخل تونل باید دست‌کم یک IPv4 معتبر باشد؛ چیزی فرستاده نشد.');return;}if(await act(()=>api('subscription-import',{text:sub.text,index:sub.selected,id,dns}),'گرهٔ انتخاب‌شده اضافه شد. آن را فعال و سپس اعمال کنید.')){sub={text:'',dns:'',preview:null,selected:0};draw();}}},'افزودن گرهٔ انتخاب‌شده')]:empty('هیچ گرهٔ معتبر VLESS در این متن پیدا نشد.')]:null):null,
      empty('کلیدها فقط داخل Gateway می‌مانند و در پنل یا پشتیبان نمایش داده نمی‌شوند.')];}],
    security:['فایروال و DNS',()=>{const fw=draft.firewall;return [h('h2',{},'مسدودسازی'),...fw.blocks.map(b=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},deviceName(b.device)),removeBtn(fw.blocks,b,'مسدودسازی')),h('div',{class:'grid'},choose('دستگاه',b.device,deviceOptions(),v=>{b.device=v;}),...service(b),input('مقصد (خالی یعنی همه)',b,'destination',{ltr:true,nullable:true})))),add('افزودن مسدودسازی',()=>fw.blocks.push({device:draft.devices[0]?.id??null,protocol:null,port:null,destination:null})),
      h('h2',{},'بازکردن پورت'),...fw.forwards.map(p=>h('div',{class:'card'},h('div',{class:'head'},h('h3',{},deviceName(p.device)),removeBtn(fw.forwards,p,'پورت')),h('div',{class:'grid'},choose('خط',p.wan,WAN.map((n,i)=>[i+1,n]),v=>{p.wan=v;}),choose('پروتکل',p.protocol,[['tcp','TCP'],['udp','UDP']],v=>{p.protocol=v;}),input('پورت بیرونی',p,'port',{type:'number',min:1}),choose('دستگاه',p.device,draft.devices.map(d=>[d.id,d.name]),v=>{p.device=v;}),input('پورت دستگاه',p,'toPort',{type:'number',min:1})))),draft.devices.length?add('افزودن پورت',()=>fw.forwards.push({wan:1,protocol:'tcp',port:8080,device:draft.devices[0].id,toPort:8080})):empty('برای بازکردن پورت، اول یک دستگاه اضافه کنید.'),
      h('div',{class:'card'},h('h2',{},'DNS'),h('div',{class:'grid'},h('label',{},'سرورهای DNS',h('input',{dir:'ltr',value:draft.dns.upstreams.join(', '),disabled:!admin(),oninput:e=>{draft.dns.upstreams=e.target.value.split(/[\s,]+/).filter(Boolean);sync();}})),tick('همهٔ درخواست‌های DNS از Gateway بگذرند',draft.dns.enforce,v=>{draft.dns.enforce=v;})),h('label',{},'دامنه‌های مسدود (هر خط یکی)',h('textarea',{dir:'ltr',disabled:!admin(),oninput:e=>{draft.dns.blocked=e.target.value.toLowerCase().split(/\s+/).filter(Boolean);sync();}},draft.dns.blocked.join('\n'))))];}],
    history:['تاریخچه و پشتیبان',()=>[h('div',{class:'card'},h('h2',{},'نسخه‌های قبلی'),h('p',{},'نسخهٔ فعلی: '+status.revision+(status.pendingSeconds!==null?' (در انتظار تأیید)':'')),
        h('p',{class:'dim'},status.pendingSeconds!==null&&status.history.length?'آخرین نسخهٔ مطمئن (LKG): '+status.history[status.history.length-1].revision+' — تغییر فعلی هنوز تأیید نشده است.':'آخرین نسخهٔ مطمئن (LKG): '+status.revision+' — همین تنظیمات فعال تأییدشده است.'),status.history.length?table(['نسخه','ذخیره‌شده در',''],[...status.history].reverse().map(r=>[String(r.revision),fmtDate(r.at),admin()?h('button',{type:'button',onclick:async()=>{if(!confirm('برگشت به نسخهٔ '+r.revision+' انجام شود؟ تنظیمات فعلی نسخهٔ '+status.revision+' کنار می‌رود و بعد از اعمال ۶۰ ثانیه برای تأیید نهایی دارید.'))return;if(await act(()=>api('restore',{target:r.revision,revision:status.revision,confirmSeconds:60}))){draft=clone(status.config);sync();draw();}}},'برگشت به این نسخه'):''])):empty('هنوز نسخهٔ قبلی وجود ندارد.')),
      h('div',{class:'card'},h('h2',{},'پشتیبان'),admin()?[h('p',{class:'dim'},'پشتیبان روی سرور از تنظیمات فعال ساخته می‌شود؛ فایل رمزنگاری‌شده نیست، رمز و کلید ندارد و بازیابی کامل نیست (رازها از تنظیمات فعال حفظ یا دوباره وارد می‌شوند). انتخاب فایل فقط پیش‌نمایش نشان می‌دهد و چیزی را تغییر نمی‌دهد؛ بازگردانی بعد از پیش‌نمایش و با تأیید شما انجام می‌شود.'),h('div',{class:'row'},h('button',{type:'button',disabled:busy,onclick:exportBackup},'دریافت پشتیبان تنظیمات (بدون راز · SHA-256)'),h('label',{for:'backup-file'},'انتخاب فایل پشتیبان برای پیش‌نمایش',h('input',{id:'backup-file',type:'file',accept:'.json,application/json',disabled:busy,onchange:previewBackupFile}))),backupPreview()]:empty('پشتیبان‌گیری، پیش‌نمایش و بازگردانی فقط برای مدیر است.')),
      admin()?h('div',{class:'card'},h('h2',{},'تشخیص و پشتیبانی'),h('p',{class:'dim'},'بستهٔ تشخیصی شامل نسخه، تاریخچه، خلاصهٔ دستگاه‌ها و لاگ حسابرسی است؛ رازها (گذرواژه، کلید، لینک اشتراک) حذف شده‌اند.'),h('button',{type:'button',disabled:busy,onclick:exportDiagnostics},'دریافت بستهٔ تشخیصی (بدون راز)')):null,
      h('div',{class:'card'},choose('منطقهٔ زمانی سهمیه و ساعت مجاز',draft.time.utcOffsetMinutes,[...new Map([[210,'تهران (+3:30)'],[0,'UTC'],[draft.time.utcOffsetMinutes,null]].map(([v,t])=>[v,t])).keys()].map(v=>[v,v===210?'تهران (+3:30)':v===0?'UTC':v+' دقیقه']),v=>{draft.time.utcOffsetMinutes=v;}))]],

    setup:['راه‌اندازی و قالب‌ها',()=>{
      const ps=productState;
      const load=async()=>{try{
        ps.templates=await api('templates?pageSize=50');
        ps.capabilities=await api('capabilities/registry?pageSize=50');
        draw();}catch(e){sayError(Logic.errorFa(e.message,errors,e.messageFa));}};
      if(!ps.templates&&!busy){busy=true;load().finally(()=>{busy=false;});}
      const searchCard=h('div',{class:'card'},h('h2',{},'جست‌وجوی سراسری تنظیمات'),
        h('form',{role:'search','aria-label':'جست‌وجو در تنظیمات فعال',onsubmit:async e=>{e.preventDefault();
          const q=ps.searchQ.trim();if(q.length<2){say('دست‌کم دو حرف بنویسید.');return;}
          await act(async()=>{ps.search=await api('search?q='+encodeURIComponent(q)+'&pageSize=50');return null;},null,{mutating:false});draw();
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
            unknownDevices:draft.unknownDevices??'block',utcOffsetMinutes:draft.time?.utcOffsetMinutes??210}});return null;},null,{mutating:false});
          draw();}},'ساخت پیش‌نویس از تنظیمات فعلی')),
        ps.wizard?[h('p',{class:ps.wizard.ok?'ok':'bad','aria-live':'polite'},
            ps.wizard.ok?'پیش‌نویس ویزارد معتبر است و اعمال نشده است.':'پیش‌نویس معتبر نیست: '+ps.wizard.errors.map(e=>e.field).join('، ')),
          ps.wizard.fragment?h('pre',{dir:'ltr','aria-label':'پیش‌نویس ویزارد'},JSON.stringify(ps.wizard.fragment,null,2)):null]:null);
      const tpl=h('div',{class:'card'},h('h2',{},'قالب‌های تنظیمات'),
        !ps.templates?empty('در حال بارگذاری قالب‌ها…'):
        table(['قالب','توضیح',''],ps.templates.items.map(t=>[t.titleFa,t.descriptionFa,
          h('button',{type:'button','aria-label':'پیش‌نمایش قالب '+t.titleFa,disabled:busy,onclick:async()=>{
            await act(async()=>{ps.templatePreview=await api('templates/preview',{id:t.id});return null;},null,{mutating:false});draw();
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
    control:['مرکز کنترل',()=>controlPanel.cards(productState.control ??= {})],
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
  $('login-form').addEventListener('submit',async e=>{e.preventDefault();if(!submitGuard.tryAcquire('login'))return;
    const btn=e.target.querySelector('button');if(btn)btn.disabled=true;
    key=$('key').value.trim();
    try{const s=await api('status',undefined,{mutating:false});if(!s||typeof s.config!=='object'||!s.config)throw Error('BAD_RESPONSE');markStatus(s);draft=clone(status.config);$('key').value='';$('login').hidden=true;$('app').hidden=false;say('');sync();draw();}
    catch(x){key='';status=null;backendDown=true;sayError(Logic.errorFa(x.message,errors,x.messageFa));}
    finally{submitGuard.release('login');if(btn)btn.disabled=false;}});
  $('preview').addEventListener('click',previewTx);
  $('apply').addEventListener('click',async()=>{
    if(!txReady()){sayError(errors.PREVIEW_REQUIRED);previewTx();return;}
    if(staleDraft){sayError(errors.REVISION_CONFLICT);return;}
    if(txPreview.sensitive?.length&&!confirm('تغییرهای حساس:\n'+txPreview.sensitive.join('\n')+'\n\nهمهٔ این‌ها اعمال شوند؟'))return;
    if(!confirm(`تراکنش اعمال شود؟ ${txPreview.changes.length} تغییر روی نسخهٔ ${status.revision}؛ بعد از اعمال و راستی‌آزمایی، ۶۰ ثانیه برای تأیید نهایی دارید وگرنه بازگشت خودکار به LKG (${lkgRevision()}) انجام می‌شود.`))return;
    const before=status.revision,wanted=JSON.stringify(draft);
    const ok=await act(async()=>{
      let applied;try{applied=await api('config',{config:draft,revision:before,confirmSeconds:60});}
      catch(err){if(err.message==='REVISION_CONFLICT'){try{markStatus(await api('status'));}catch{}staleDraft=true;txPreview=null;renderTx();err.keepStatus=true;}throw err;}
      if(!applied||typeof applied.config!=='object')throw Error('VERIFY_FAILED');
      const verified=await api('status'); // verify against server truth
      if(verified.revision===before||JSON.stringify(verified.config)!==wanted){markStatus(verified);const ve=Error('VERIFY_FAILED');ve.keepStatus=true;throw ve;}
      return verified;
    });
    if(ok){txPreview=null;renderTx();draft=clone(status.config);sync();draw();say('اعمال و راستی‌آزمایی شد (نسخهٔ '+status.revision+'). برای نگه‌داشتن، «نگه‌داشتن تغییرات» را بزنید؛ وگرنه بازگشت خودکار انجام می‌شود.',15000);}
    else{sync();draw();}
  });
  $('discard').addEventListener('click',()=>{if(changed()&&!confirm('پیش‌نویس ذخیره‌نشده دور انداخته شود؟ تنظیمات فعال سرور دست نخورده می‌ماند.'))return;draft=clone(status.config);staleDraft=false;txPreview=null;renderTx();sync();draw();say('پیش‌نویس لغو شد؛ تنظیمات فعال سرور نمایش داده می‌شود.');});
  $('confirm-yes').addEventListener('click',async()=>{const ok=await act(async()=>{const r=await api('confirm',{revision:status.revision});const v=await api('status');if(v.pendingSeconds!==null&&v.pendingSeconds!==undefined){markStatus(v);const ve=Error('VERIFY_FAILED');ve.keepStatus=true;throw ve;}return v;});if(ok){draft=clone(status.config);say('تأیید نهایی و راستی‌آزمایی شد؛ نسخهٔ مطمئن (LKG) حالا '+status.revision+' است.',12000);}sync();draw();});
  $('confirm-no').addEventListener('click',async()=>{if(!confirm('بازگشت (Rollback) به آخرین نسخهٔ مطمئن انجام شود؟ تغییرات موقت کنار می‌روند.'))return;const ok=await act(async()=>{await api('revert',{});const v=await api('status');if(v.pendingSeconds!==null&&v.pendingSeconds!==undefined){markStatus(v);const ve=Error('VERIFY_FAILED');ve.keepStatus=true;throw ve;}return v;});if(ok){draft=clone(status.config);txPreview=null;renderTx();say('بازگشت (Rollback) انجام و راستی‌آزمایی شد؛ نسخهٔ فعال: '+status.revision,12000);}sync();draw();});
  globalThis.addEventListener('beforeunload',e=>{if(status&&draft&&changed()){e.preventDefault();e.returnValue='';}});
  $('pending-recheck')?.addEventListener('click',async()=>{
    // Timeout recovery is read-first: only a successful status re-read
    // clears PENDING_UNKNOWN; it never re-sends the mutation.
    try{const s=await api('status',undefined,{mutating:false});const dirty=changed();markStatus(s);
      if(!dirty)draft=clone(s.config);sync();draw();
      say('وضعیت سرور دوباره خوانده شد (نسخهٔ '+s.revision+'). نتیجهٔ عملیات قبلی را از همین وضعیت بسنجید؛ چیزی دوباره فرستاده نشد.',15000);}
    catch(e){backendDown=true;sync();sayError('خواندن وضعیت هم ناموفق بود؛ عملیات قبلی همچنان نامشخص است و لغوشده فرض نمی‌شود.');}});
  setInterval(refreshFromServer,3000);
  setInterval(()=>{if(!status)return;const stale=freshNow().stale;
    if(stale!==wasStale){wasStale=stale;if(stale&&tab==='status')draw();}
    sync();},1000);
})();
