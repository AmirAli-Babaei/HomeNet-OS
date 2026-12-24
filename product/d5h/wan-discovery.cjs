'use strict';
// Observe ordinary Home / My device responses, never replay the endpoints.
const fs=require('node:fs');
const readline=require('node:readline');
const {performance}=require('node:perf_hooks');
const {decideRequest}=require('./capture.cjs');
const origin='http://192.168.0.1';
const watched=new Set(['/web/v1/dashboard/waninfo','/web/v1/dashboard/laninfo','/web/v1/dashboard/internetinfo','/web/v1/setting/deviceinfo']);
const schemaKeys=new Set('Status Operator WorkMode Band CellId ECellId RSRP RSRQ SINR RSSI RunningTime ProductModel HardwareVersion SoftwareVersion UBootVersion SerialNumber IMEI IMSI MSISDN MacAddress IpAddress SubnetMask ConnectMethod ConnectMode ConnectionUptime Gateway DnsServer Items items data Interface InterfaceName IfName WanId CounterWidth'.split(' '));
const counterKey=/^(?:(?:Rx|Tx|Receive|Received|Transmit|Transmitted|Download|Upload|TotalRx|TotalTx)[_ ]?(?:Bytes|Packets|Octets|Speed|Rate|Counter)|if(?:In|Out)(?:Octets|UcastPkts)|CounterWidth)$/i;
function describe(data,depth=0){
  if(depth>4||data===null||typeof data!=='object')return data===null?'null':typeof data;
  if(Array.isArray(data))return {type:'array',length:data.length,sample:data.length?describe(data[0],depth+1):null};
  const all=Object.keys(data),keys=all.filter(k=>schemaKeys.has(k)||counterKey.test(k)).slice(0,128);
  const shape=Object.fromEntries(keys.map(k=>[k,describe(data[k],depth+1)]));
  if(all.length!==keys.length)shape.unknownFieldCount=all.length-keys.length;
  return shape;
}
async function main(){
  const output=process.argv[2];if(!output||process.argv.length!==3)throw Error('OUTPUT_REQUIRED');
  const {chromium}=require('playwright');
  const rl=readline.createInterface({input:process.stdin,terminal:false});const password=await new Promise(r=>rl.once('line',r));rl.close();if(!password)throw Error('SESSION_REQUIRED');
  const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,timeout:15000});
  const samples=[];
  try{
    const ctx=await browser.newContext({serviceWorkers:'block'});let reads=0,logins=0,active=null;
    await ctx.route('**/*',r=>{const url=new URL(r.request().url());const type=decideRequest(url,r.request().method());if(type==='block'||(type==='asset'&&url.pathname!=='/'&&(url.search||!/^\/static\/[A-Za-z0-9_./-]+\.(?:js|css|png|jpe?g|gif|svg|ico|woff2?|ttf|eot)$/i.test(url.pathname)||url.pathname.includes('..')))||(type==='display'&&++reads>35)||(type==='login'&&++logins>1))return r.abort();return r.continue();});
    const page=await ctx.newPage();page.setDefaultTimeout(5000);
    page.on('response',response=>{
      const sample=active,u=new URL(response.url());if(!sample||u.origin!==origin||u.search||response.request().method()!=='GET'||!watched.has(u.pathname))return;
      const entry={path:u.pathname,method:'GET',status:response.status(),capturedAt:new Date().toISOString(),monotonicMs:Math.round(performance.now()),schema:null};sample.responses.push(entry);
      sample.pending.push((async()=>{try{const length=Number(response.headers()['content-length']);if(Number.isFinite(length)&&length>1048576)return;const buf=await response.body();if(buf.length>1048576)return;const body=JSON.parse(buf.toString('utf8'));entry.code=typeof body.code==='number'?body.code:null;entry.schema=describe(body.data);if(u.pathname==='/web/v1/setting/deviceinfo')sample.verified=body.data?.ProductModel==='D5H-EA62'&&body.data?.HardwareVersion==='D5H-EA62'&&body.data?.SoftwareVersion==='130.4249.401.051';}catch{}})());
    });
    await page.goto(origin+'/#/login',{waitUntil:'domcontentloaded'});await page.locator('input').nth(0).fill('admin');await page.locator('input').nth(1).fill(password);await page.getByText('Login',{exact:true}).filter({visible:true}).first().click();await page.waitForURL('**/#/home');
    for(let i=0;i<5;i++){
      reads=0;const sample={index:i+1,startedAt:new Date().toISOString(),startedMonotonicMs:Math.round(performance.now()),responses:[],pending:[],verified:false};active=sample;
      await page.reload({waitUntil:'domcontentloaded'});if(page.url().includes('/login'))throw Error('SESSION_EXPIRED');
      await page.getByText('My device',{exact:true}).filter({visible:true}).first().click();
      for(let j=0;j<20&&(!sample.verified||!sample.responses.some(x=>x.path.endsWith('/waninfo')&&x.schema));j++)await page.waitForTimeout(100);
      await Promise.allSettled(sample.pending);active=null;
      const {pending,...result}=sample;samples.push(result);console.log(JSON.stringify({index:result.index,verified:result.verified,paths:result.responses.map(r=>r.path),elapsedMs:Math.round(performance.now()-sample.startedMonotonicMs)}));
      if(!sample.verified)break;if(i<4)await new Promise(r=>setTimeout(r,10000));
    }
  }finally{await browser.close();fs.writeFileSync(output,JSON.stringify({schema:1,source:'ordinary-verified-webui-schema-only',samples},null,2)+'\n',{flag:'wx'});}
}
if(require.main===module)main().catch(e=>{console.error('DISCOVERY_FAILED',e.code??'UI_OR_SESSION_ERROR');process.exitCode=1;});
module.exports={describe};
