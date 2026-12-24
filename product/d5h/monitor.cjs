'use strict';
const fs=require('node:fs');
const crypto=require('node:crypto');
const path=require('node:path');
const MAX64=(1n<<64n)-1n;
function counter(value){if(typeof value!=='string'||!/^(0|[1-9]\d{0,19})$/.test(value)||BigInt(value)>MAX64)throw Error('INVALID_COUNTER');return BigInt(value);}
function delta(previous,current,{bits=null,rolloverConfirmed=false,reset=false}={}){
  if(previous==null||current==null)return {kind:'MISSING',value:null};
  const a=counter(previous),b=counter(current);
  if(reset)return {kind:'RESET',value:null};
  if(b>=a)return {kind:'NORMAL',value:(b-a).toString()};
  if(rolloverConfirmed&&[32,64].includes(bits)){
    const max=(1n<<BigInt(bits))-1n;
    if(a<=max&&b<=max&&a>max*9n/10n&&b<max/10n)return {kind:'ROLLOVER',value:(max-a+b+1n).toString()};
  }
  return {kind:'DISCONTINUITY',value:null};
}
function traffic(previous,current){
  if(!current||!previous||!current.interfaceId||!current.wanId||current.interfaceId!==previous.interfaceId||current.wanId!==previous.wanId||!current.counterEpoch||current.counterEpoch!==previous.counterEpoch)return {status:'UNAVAILABLE',rates:null,delta:null};
  const elapsed=Date.parse(current.capturedAt)-Date.parse(previous.capturedAt);
  if(!Number.isFinite(elapsed)||elapsed<=0)return {status:'UNAVAILABLE',rates:null,delta:null};
  const fields=['rxBytes','txBytes','rxPackets','txPackets'];
  const values=Object.fromEntries(fields.map(k=>[k,delta(previous[k],current[k],{bits:current.bits,rolloverConfirmed:current.rolloverConfirmed===true})]));
  const rate=k=>values[k].value===null?null:Number(BigInt(values[k].value)*8000n/BigInt(elapsed));
  return {status:Object.values(values).every(v=>v.value!==null)?'MEASURED':'PARTIAL',rates:{downloadBps:rate('rxBytes'),uploadBps:rate('txBytes')},delta:values,total:{rxBytes:current.rxBytes??null,txBytes:current.txBytes??null}};
}
function sessionTraffic(total,measurement){const next={...total};for(const k of ['rxBytes','txBytes','rxPackets','txPackets']){const value=measurement.delta?.[k]?.value;if(value!=null)next[k]=(BigInt(next[k]??'0')+counter(value)).toString();}return next;}
const validTime=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const sources=['d5h-webui','d5h-mock'];
const eventCodes=['CONNECTED','DISCONNECTED','RECOVERED','SESSION_EXPIRED','TIMEOUT','ERROR','WAN_CHANGED','CLIENT_COUNT_CHANGED'];
function project(x){
  if(!x||!sources.includes(x.source)||!validTime(x.capturedAt)||x.applied!==false||x.device?.model!=='D5H-EA62'||x.device?.release!=='130.4249.401.051')throw Error('INVALID_RESPONSE');
  const state=x.interfaces?.[0]?.state??null;
  if(![null,'connected','disconnected','connecting'].includes(state))throw Error('INVALID_RESPONSE');
  const radio=(x.radio??[]).map(r=>{if(!['4G','5G'].includes(r.mode))throw Error('INVALID_RESPONSE');const result={mode:r.mode};for(const k of ['rsrp','rsrq','sinr','rssi']){const v=r[k];if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v< -160||v>100))throw Error('INVALID_RESPONSE');result[k]=v;}return result;});
  const count=x.lan?.connectedCount??null;if(count!==null&&(!Number.isSafeInteger(count)||count<0||count>4096))throw Error('INVALID_RESPONSE');
  if(x.dhcp!==undefined&&typeof x.dhcp?.enabled!=='boolean')throw Error('INVALID_RESPONSE');
  return {source:x.source,capturedAt:x.capturedAt,state,technology:['LTE','4G','5G','NR','NSA','SA'].includes(x.cellular?.workMode)?x.cellular.workMode:null,radio,connectedCount:count,dhcpEnabled:x.dhcp?.enabled??null,uptime:typeof x.uptime==='string'&&/^\d{1,4}:\d{2} hour$/.test(x.uptime)?x.uptime:null,traffic:null};
}
class History {
  constructor(file,limit=8640){if(!Number.isInteger(limit)||limit<1||limit>8640)throw Error('INVALID_LIMIT');this.file=file;this.limit=limit;this.samples=[];this.events=[];if(fs.existsSync(file)){
    if(fs.statSync(file).size>16*1024*1024)throw Error('HISTORY_INVALID');const data=JSON.parse(fs.readFileSync(file,'utf8'));if(data.schema!==1||!Array.isArray(data.samples)||!Array.isArray(data.events)||data.samples.length>8640||data.events.length>8640)throw Error('HISTORY_INVALID');
    for(const s of data.samples){if(!sources.includes(s.source)||!validTime(s.capturedAt)||!Array.isArray(s.radio)||!Object.hasOwn(s,'traffic'))throw Error('HISTORY_INVALID');this.samples.push(project({source:s.source,capturedAt:s.capturedAt,applied:false,device:{model:'D5H-EA62',release:'130.4249.401.051'},interfaces:[{state:s.state}],radio:s.radio,cellular:{workMode:s.technology},lan:{connectedCount:s.connectedCount},uptime:s.uptime,...(s.dhcpEnabled!=null?{dhcp:{enabled:s.dhcpEnabled}}:{})}));}
    for(const e of data.events){if(!validTime(e.at)||!eventCodes.includes(e.code)||!sources.includes(e.source))throw Error('HISTORY_INVALID');this.events.push({at:e.at,code:e.code,source:e.source});}
  }}
  add(snapshot,event){if(snapshot)this.samples.push(project(snapshot));if(event){if(!eventCodes.includes(event.code)||!validTime(event.at)||!sources.includes(event.source))throw Error('INVALID_EVENT');this.events.push({at:event.at,code:event.code,source:event.source});}
    this.samples=this.samples.slice(-this.limit);this.events=this.events.slice(-this.limit);this.save();}
  save(){const temp=this.file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,JSON.stringify({schema:1,samples:this.samples,events:this.events})+'\n',{flag:'wx',mode:0o600});try{fs.renameSync(temp,this.file);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}}
}
class Monitor {
  constructor({provider,history,intervalMs=10000,timeoutMs=8000,clock=()=>Date.now(),source='d5h-webui'}={}){
    if(typeof provider!=='function'||!Number.isInteger(intervalMs)||intervalMs<1000||intervalMs>3600000||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000||!sources.includes(source))throw Error('INVALID_CONFIG');
    this.provider=provider;this.history=history;this.intervalMs=intervalMs;this.timeoutMs=timeoutMs;this.clock=clock;this.source=source;this.busy=false;this.failures=0;this.last=history?.samples?.filter(s=>s.source===source).at(-1)??null;this.restored=!!this.last;this.error=null;this.running=false;
  }
  async poll(){if(this.busy)return {status:'OVERLAP_SKIPPED'};this.busy=true;const c=new AbortController();let timer,work;
    try{work=Promise.resolve().then(()=>this.provider(c.signal));const raw=await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>{c.abort();reject(Object.assign(Error('TIMEOUT'),{code:'TIMEOUT'}));},this.timeoutMs);})]);
      const sample=project(raw);if(sample.source!==this.source||Date.parse(sample.capturedAt)>this.clock()+1000||(this.last&&Date.parse(sample.capturedAt)<=Date.parse(this.last.capturedAt)))throw Error('INVALID_RESPONSE');
      const previous=this.last;const event=this.failures?'RECOVERED':!previous?'CONNECTED':sample.state!==previous.state?'WAN_CHANGED':sample.connectedCount!==previous.connectedCount?'CLIENT_COUNT_CHANGED':null;
      this.history?.add(raw,event&&{at:sample.capturedAt,code:event,source:this.source});this.last=sample;this.restored=false;this.failures=0;this.error=null;return this.status();
    }catch(e){this.failures++;this.error=['SESSION_EXPIRED','TIMEOUT','CONNECTION_LOST'].includes(e.code)?e.code:'ERROR';try{this.history?.add(null,{at:new Date(this.clock()).toISOString(),code:this.error==='CONNECTION_LOST'?'DISCONNECTED':this.error,source:this.source});}catch{this.error='ERROR';}return this.status();}
    finally{clearTimeout(timer);if(c.signal.aborted&&work){work.finally(()=>{this.busy=false;}).catch(()=>{});}else this.busy=false;}
  }
  status(){const age=this.last?this.clock()-Date.parse(this.last.capturedAt):null;return {status:this.error?'ERROR':!this.last?'UNAVAILABLE':this.restored||age>this.intervalMs*3?'STALE':this.last.source==='d5h-mock'?'MOCK':'LIVE',lastSuccessfulUpdate:this.last?.capturedAt??null,error:this.error,sample:this.last,nextDelayMs:Math.min(this.intervalMs*2**Math.min(this.failures,5),300000)};}
  async run(count=Infinity){if(this.running)throw Error('ALREADY_RUNNING');this.running=true;try{for(let i=0;this.running&&i<count;i++){await this.poll();if(this.error==='SESSION_EXPIRED')break;if(this.running&&i+1<count)await new Promise(r=>setTimeout(r,this.status().nextDelayMs));}}finally{this.running=false;}}
  stop(){this.running=false;}
}
module.exports={delta,traffic,sessionTraffic,History,Monitor,project};
