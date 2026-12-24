'use strict';
const catalog=require('./catalog.cjs');
const MODEL='D5H-EA62', RELEASE='130.4249.401.051';
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const requireValue=(ok,code='INVALID_RESPONSE')=>{if(!ok)throw Object.assign(new Error(code),{code});};
const timestamp=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x));
function payload(capture,id){
  const response=capture.captured[id];
  if(response==null)return null;
  requireValue(record(response)&&response.method==='GET'&&response.path===catalog[id].endpoint&&timestamp(response.capturedAt));
  requireValue(response.status!==401&&response.body?.code!==401,'SESSION_EXPIRED');
  requireValue(response.status===200&&response.body?.code===200&&record(response.body.data));
  return response.body.data;
}
function metric(value,unit,min,max){
  if(value==='-')return null;
  requireValue(typeof value==='string'&&new RegExp('^-?\\d{1,3}(?:\\.\\d+)?(?:'+unit+')?$','i').test(value));
  const number=Number.parseFloat(value); requireValue(number>=min&&number<=max); return number;
}
function liveSnapshot(capture){
  requireValue(record(capture)&&capture.schema===1&&capture.source==='ordinary-verified-webui'&&record(capture.captured));
  const identity=payload(capture,'identity'), network=payload(capture,'network'), signal=payload(capture,'signal'), wifi=payload(capture,'wifi');
  const dhcp=payload(capture,'dhcp');
  if(dhcp)requireValue(['Enable','Disable'].includes(dhcp.DhcpServerStatus));
  requireValue(identity?.ProductModel===MODEL&&identity?.HardwareVersion===MODEL&&identity?.SoftwareVersion===RELEASE,'TARGET_UNVERIFIED');
  requireValue(identity.RunningTime===undefined||(typeof identity.RunningTime==='string'&&/^\d{1,4}:\d{2} hour$/.test(identity.RunningTime)));
  if(network)requireValue(typeof network.Status==='string'&&/^(connected|disconnected|connecting)$/i.test(network.Status)&&['LTE','4G','5G','NR','NSA','SA','-'].includes(network.WorkMode));
  const radio=[];
  if(signal){requireValue(Array.isArray(signal.Items)&&signal.Items.length<=8);for(const row of signal.Items){
    requireValue(record(row)&&['4G','5G'].includes(row.WorkMode)&&!radio.some(x=>x.mode===row.WorkMode));
    radio.push({mode:row.WorkMode,rsrp:metric(row.RSRP,'dBm',-160,0),rsrq:metric(row.RSRQ,'dB',-50,0),sinr:metric(row.SINR,'dB',-50,100),rssi:metric(row.RSSI,'dBm',-160,0)});
  }}
  const radios=[];
  if(wifi?.WifiApInfo!==undefined){requireValue(Array.isArray(wifi.WifiApInfo)&&wifi.WifiApInfo.length<=8);for(const row of wifi.WifiApInfo){
    requireValue(record(row)&&typeof row.Mode==='string'&&/^802\.11[abgncax/]+$/.test(row.Mode)&&typeof row.Channel==='string'&&/^\d{1,3}$/.test(row.Channel)&&Number(row.Channel)>0&&Number(row.Channel)<=233);
    requireValue(typeof row.ChannelBandwidth==='string'&&/^HT\d{2,3}$/.test(row.ChannelBandwidth)&&typeof row.Security==='string'&&/^WPA[23]?(?:-PSK)?$/.test(row.Security));
    radios.push({mode:row.Mode,channel:Number(row.Channel),bandwidth:row.ChannelBandwidth,security:row.Security,txPower:metric(row.TxPower,'dBm',-20,60)});
  }}
  const times=['identity','network','signal','wifi','dhcp'].filter(id=>capture.captured[id]).map(id=>Date.parse(capture.captured[id].capturedAt));
  requireValue(Math.max(...times)-Math.min(...times)<=30000);
  return {schema:1,source:'d5h-webui',capturedAt:new Date(Math.min(...times)).toISOString(),captureDomain:null,
    device:{model:MODEL,release:RELEASE},interfaces:[{name:'cellular',kind:'cellular',protocol:null,state:network?.Status.toLowerCase()??null,up:null}],
    cellular:{workMode:network?.WorkMode==='-'?null:network?.WorkMode??null},radio,wifi:radios,uptime:identity.RunningTime??null,
    ...(dhcp?{dhcp:{enabled:dhcp.DhcpServerStatus==='Enable'}}:{}),
    capabilities:{identity:'CONFIRMED',network:network?'CONFIRMED':'UNAVAILABLE',cellular:network?'CONFIRMED':'UNAVAILABLE',signal:signal?'CONFIRMED':'UNAVAILABLE',wifi:radios.length?'CONFIRMED':'UNAVAILABLE',bands:'UNAVAILABLE',lan:'UNAVAILABLE',dhcp:dhcp?'CONFIRMED':'UNAVAILABLE',traffic:'UNAVAILABLE',logs:'BLOCKED',backup:'BLOCKED',login:'UNAVAILABLE'},applied:false};
}
module.exports={liveSnapshot};
