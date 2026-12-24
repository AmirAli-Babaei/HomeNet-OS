// Synthetic policy inputs. No addresses, real clients or server configuration.
(() => {
  'use strict';
  const modes=Object.freeze('SINGLE STRICT PREFERRED PRIORITY EQUAL WEIGHTED DYNAMIC LATENCY LOSS COST UTILIZATION GAMING DOWNLOAD STREAMING EMERGENCY'.split(' '));
  const candidates=Object.freeze([
  {
    "id": "V01",
    "engine": "Xray-core",
    "protocol": "VLESS",
    "transport": "XHTTP",
    "security": "REALITY",
    "priority": "اول",
    "verify": "نسخهٔ دو سر، حالت و flow و پوشش UDP جدا بررسی شوند",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V02",
    "engine": "Xray-core",
    "protocol": "VLESS",
    "transport": "RAW",
    "security": "REALITY",
    "priority": "اول",
    "verify": "flow مستقل از XHTTP، مذاکره و قطع امن",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V03",
    "engine": "Xray-core",
    "protocol": "VLESS",
    "transport": "XHTTP",
    "security": "TLS",
    "priority": "اول",
    "verify": "تطبیق نسخه‌ها، نام سرویس و رفتار DNS",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V04",
    "engine": "Xray-core",
    "protocol": "VLESS",
    "transport": "WebSocket",
    "security": "TLS",
    "priority": "دوم",
    "verify": "سازگاری و هزینه زیر بار",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V05",
    "engine": "Xray-core",
    "protocol": "VLESS",
    "transport": "gRPC",
    "security": "TLS",
    "priority": "دوم",
    "verify": "وضعیت پشتیبانی نسخه و جریان‌های هم‌زمان",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V06",
    "engine": "Xray-core",
    "protocol": "VLESS",
    "transport": "HTTPUpgrade",
    "security": "TLS",
    "priority": "دوم",
    "verify": "انتقال دقیق بدون تبدیل به WS",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V07",
    "engine": "Xray-core",
    "protocol": "Trojan",
    "transport": "وابسته به نسخه",
    "security": "TLS",
    "priority": "دوم",
    "verify": "پشتیبانی UDP مستقل",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V08",
    "engine": "Xray-core",
    "protocol": "VMess",
    "transport": "وابسته به نسخه",
    "security": "وابسته به نسخه",
    "priority": "سازگاری قدیمی",
    "verify": "بررسی نیاز و محدودیت",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V09",
    "engine": "Xray-core",
    "protocol": "Shadowsocks",
    "transport": "وابسته به نسخه",
    "security": "درون پروتکل",
    "priority": "دوم",
    "verify": "روش رمز و قابلیت UDP",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V10",
    "engine": "WireGuard",
    "protocol": "تونل IP",
    "transport": "UDP",
    "security": "درون پروتکل",
    "priority": "اول",
    "verify": "انتخاب WAN و مسیرهای مجاز",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V11",
    "engine": "OpenVPN",
    "protocol": "تونل IP",
    "transport": "UDP",
    "security": "پروفایل امن",
    "priority": "دوم",
    "verify": "مسیر پیش‌فرض و DNS",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V12",
    "engine": "OpenVPN",
    "protocol": "تونل IP",
    "transport": "TCP",
    "security": "پروفایل امن",
    "priority": "دوم",
    "verify": "اثر سربار TCP روی TCP",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V13",
    "engine": "strongSwan",
    "protocol": "IKEv2/IPsec",
    "transport": "وابسته به محیط",
    "security": "IPsec",
    "priority": "دوم",
    "verify": "دسترسی کاربر یا سایت‌به‌سایت",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V14",
    "engine": "Tailscale",
    "protocol": "شبکه خصوصی",
    "transport": "وابسته به محیط",
    "security": "درون سامانه",
    "priority": "اختیاری",
    "verify": "تفاوت exit و subnet",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V15",
    "engine": "ZeroTier",
    "protocol": "شبکه مجازی",
    "transport": "وابسته به محیط",
    "security": "وابسته به نسخه",
    "priority": "پژوهش",
    "verify": "نیاز به مرجع نسخه و نقش رابط",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V16",
    "engine": "sing-box",
    "protocol": "VLESS",
    "transport": "طبق ماتریس هسته",
    "security": "طبق ماتریس هسته",
    "priority": "پژوهش",
    "verify": "تبدیل پروفایل Xray فرض نشود",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V17",
    "engine": "افزونه",
    "protocol": "Hysteria 2",
    "transport": "بررسی شود",
    "security": "بررسی شود",
    "priority": "پژوهش",
    "verify": "سازگاری همتا و UDP",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V18",
    "engine": "افزونه",
    "protocol": "TUIC",
    "transport": "بررسی شود",
    "security": "بررسی شود",
    "priority": "پژوهش",
    "verify": "هزینه CPU و UDP",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V19",
    "engine": "افزونه",
    "protocol": "SOCKS5",
    "transport": "طبق هسته",
    "security": "پوشش مستقل",
    "priority": "اختیاری",
    "verify": "دامنه پوشش و UDP",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  },
  {
    "id": "V20",
    "engine": "افزونه",
    "protocol": "HTTP CONNECT",
    "transport": "طبق هسته",
    "security": "پوشش مستقل",
    "priority": "اختیاری",
    "verify": "پوشش TCP و حریم خصوصی",
    "pinned_versions": "UNKNOWN",
    "test": "NOT RUN"
  }
].map(row=>Object.freeze({...row,flow:'UNKNOWN',compatibility:'UNKNOWN'})));
  function initial(){
    const fixed=['FIBER','DSL'], all=[...fixed,'CELLULAR'];
    const link=(down,up,rtt,jitter,cost,priority,weight)=>({
      enabled:true,carrier:true,internet:true,gateway:true,ppp:true,dns:true,tunnel:true,v4:true,v6:true,
      down,up,util:0,rtt,jitter,loss:0,cost,quotaLimit:50000,quota:50000,priority,weight,stable:60,lastOK:100,recovery:30
    });
    function device(id,name,options={}){
      const d={id,name,group:'home',mode:'PRIORITY',allowed:[...fixed],preferred:'FIBER',backup:'DSL',
        vpn:'AUTO',vpnGroup:'work',down:1500,up:600,daily:50000,monthly:200000,start:0,end:24,
        priority:2,local:true,internet:true,cell:false,dns:'AUTO',ipv6:true,...options};
      return {...d,dailyLimit:d.daily,monthlyLimit:d.monthly};
    }
    return {
      links:{FIBER:link(1000,400,18,3,0.2,1,3),DSL:link(16,2,12,1,0.1,1,1),CELLULAR:link(300,50,45,9,2,2,1)},
      devices:[
        device('laptop','لپ‌تاپ بازی',{allowed:['FIBER','CELLULAR'],backup:'CELLULAR',mode:'PREFERRED',cell:true,priority:1}),
        device('console','کنسول بازی',{mode:'LATENCY',priority:1}),
        device('desktop','رایانهٔ رومیزی',{allowed:[...all],mode:'WEIGHTED'}),
        device('phone','گوشی همراه',{mode:'STRICT',preferred:'DSL',backup:'FIBER',vpn:'DIRECT',down:20,up:5}),
        device('tv','تلویزیون هوشمند',{mode:'STREAMING',vpn:'REQUIRED',vpnGroup:'video',dns:'REQUIRED'}),
        device('guest','دستگاه مهمان',{group:'guest',local:false,down:20,up:5,daily:1000,priority:4}),
        device('iot','حسگر هوشمند',{group:'iot',local:false,down:2,up:1,ipv6:false,priority:5}),
        device('printer','چاپگر شبکه',{internet:false,group:'iot',down:10,up:10})
      ],
      groups:{
        home:{allowed:[...all],vpn:'AUTO',cell:true},
        guest:{allowed:[...fixed],vpn:'AUTO',cell:false},
        iot:{allowed:[...fixed],vpn:'AUTO',cell:false}
      },
      tunnels:[
        {id:'T1',group:'video',allowed:['FIBER'],up:true,dns:true,v4:true,v6:true},
        {id:'T2',group:'work',allowed:[...fixed],up:true,dns:true,v4:true,v6:true}
      ],
      cellAllowed:false,counterOK:true,clockOK:true,hour:12,minute:0,second:0,day:1,month:1,now:100,generation:1,runtimeVersion:0
    };
  }
  const api=Object.freeze({initial,modes,candidates});
  if(typeof module==='undefined') globalThis.Samples=api; else module.exports=api;
})();
