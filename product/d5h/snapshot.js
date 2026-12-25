/* Extend the existing status contract with an explicitly synthetic D5H source. */
(function () {
  'use strict';
  const base = typeof module === 'undefined' ? RouterSnapshot : require('../../lab/d5h-4b-4b-20261216T235407Z-probe/snapshot.js');
  function freshness(snapshot,now=Date.now()) {
    if(!snapshot)return 'UNAVAILABLE';
    if(snapshot.source==='d5h-mock')return 'MOCK';
    if(snapshot.source!=='d5h-webui')return 'UNAVAILABLE';
    const age=now-Date.parse(snapshot.capturedAt);
    return !Number.isFinite(age)||age<0?'ERROR':age>120000?'STALE':'LIVE';
  }
  function live(raw) {
    const {source,cellular,radio,wifi,uptime,capabilities,applied,dhcp,...data}=raw;
    const check=ok=>{if(!ok)throw new TypeError('Invalid D5H live capture');};
    check(applied===false&&data.captureDomain===null&&data.device?.model==='D5H-EA62'&&data.device?.release==='130.4249.401.051');
    check(cellular&&Object.keys(cellular).length===1&&[null,'4G','5G','LTE','NR','NSA','SA'].includes(cellular.workMode));
    check(uptime===null||(typeof uptime==='string'&&/^\d{1,4}:\d{2} hour$/.test(uptime)));
    check(dhcp===undefined||(dhcp&&typeof dhcp.enabled==='boolean'&&Object.keys(dhcp).length===1));
    check(Array.isArray(data.interfaces)&&data.interfaces.length===1&&data.interfaces[0]?.name==='cellular'&&data.interfaces[0].kind==='cellular'&&data.interfaces[0].up===null&&data.interfaces[0].protocol===null&&[null,'connected','disconnected','connecting'].includes(data.interfaces[0].state)&&Object.keys(data.interfaces[0]).every(k=>['name','kind','up','state','protocol'].includes(k)));
    const number=(x,min,max)=>x===null||(typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max);
    check(Array.isArray(radio)&&radio.length<=8&&new Set(radio.map(r=>r?.mode)).size===radio.length&&radio.every(r=>r&&Object.keys(r).length===5&&['4G','5G'].includes(r.mode)&&number(r.rsrp,-160,0)&&number(r.rsrq,-50,0)&&number(r.sinr,-50,100)&&number(r.rssi,-160,0)));
    check(Array.isArray(wifi)&&wifi.length<=8&&wifi.every(r=>r&&Object.keys(r).length===5&&typeof r.mode==='string'&&/^802\.11[abgncax/]+$/.test(r.mode)&&Number.isInteger(r.channel)&&r.channel>0&&r.channel<=233&&typeof r.bandwidth==='string'&&/^HT\d{2,3}$/.test(r.bandwidth)&&typeof r.security==='string'&&/^WPA[23]?(?:-PSK)?$/.test(r.security)&&number(r.txPower,-20,60)));
    const normalized=base.normalize({...data,source:'demo'});
    const result={...normalized,source,cellular:{workMode:cellular.workMode},radio,wifi,uptime,...(dhcp?{dhcp}:{}),applied:false};
    check(freshness(result)!=='ERROR');
    return result;
  }
  function normalize(raw) {
    if(raw?.source==='d5h-webui')return live(raw);
    if (raw?.source !== 'd5h-mock') return base.normalize(raw);
    const {source,cellular,capabilities,applied,...data} = raw;
    if (applied !== false || data.device?.model !== 'D5H-EA62' || data.device?.release !== '130.4249.401.051' || data.captureDomain !== null) throw new TypeError('Invalid D5H mock snapshot');
    if (!cellular || ![null,'4G','5G','LTE','NR','NSA','SA'].includes(cellular.workMode) || Object.keys(cellular).some(k=>k!=='workMode')) throw new TypeError('Invalid cellular snapshot');
    const expected={identity:'IMPLEMENTED',network:'IMPLEMENTED',cellular:'IMPLEMENTED',signal:'IMPLEMENTED',bands:'UNVERIFIED',wifi:'UNVERIFIED',lan:'UNVERIFIED',dhcp:'UNVERIFIED',apn:'UNVERIFIED',routes:'UNVERIFIED',lockBand:'UNVERIFIED',firewall:'UNVERIFIED',dmz:'UNVERIFIED',upnp:'UNVERIFIED',wps:'UNVERIFIED',ddns:'UNVERIFIED',tr069:'UNVERIFIED',traffic:'UNVERIFIED',logs:'BLOCKED',backup:'BLOCKED',login:'IMPLEMENTED'};
    if (!capabilities || typeof capabilities !== 'object' || Object.keys(capabilities).length !== Object.keys(expected).length || Object.entries(expected).some(([k,v])=>capabilities[k]!==v)) throw new TypeError('Invalid capabilities');
    if (!Array.isArray(data.interfaces) || data.interfaces.length!==1 || data.interfaces[0]?.name!=='cellular' || data.interfaces[0].kind!=='cellular' || data.interfaces[0].up!==null || ![null,'connected','disconnected','connecting'].includes(data.interfaces[0].state) || Object.keys(data.interfaces[0]).some(k=>!['name','kind','up','state','protocol'].includes(k)) || data.interfaces[0].protocol!==null) throw new TypeError('Invalid mock interface');
    const normalized = base.normalize({...data,source:'demo'});
    return {...normalized,source,cellular:{workMode:cellular.workMode},applied:false};
  }
  const api = Object.freeze({normalize,freshness});
  if (typeof module === 'undefined') globalThis.ProductSnapshot = api;
  else module.exports = api;
})();
