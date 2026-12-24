'use strict';
// One-shot observation of ordinary WebUI GET responses. No API replay.
const fs=require('node:fs');
const readline=require('node:readline');
const origin='http://192.168.0.1';
const paths={identity:'/web/v1/setting/deviceinfo',network:'/web/v1/dashboard/internetinfo',cellular:'/web/v1/dashboard/wirelessinfo',signal:'/web/v1/startup/radiocellsinfo',lte:'/web/v1/dashboard/radio/ltecellinfo',wifi:'/web/v1/setting/wifi/wlanapstatus',dhcp:'/web/v1/setting/network/lansetting'};
const displayPaths=new Set([...Object.values(paths),...['startup/productinfo','startup/usersstate','startup/webui/localeinfo','startup/webui/visibilityinfo','dashboard/wifiapinfo','dashboard/deviceinfo','dashboard/laninfo','dashboard/waninfo','dashboard/radio/5gcellinfo','dashboard/radio/nrcellinfo','dashboard/radio/nsacellinfo','dashboard/radio/deviceradioinfo','setting/host/hostsinfo','setting/network/lansetting'].map(p=>'/web/v1/'+p)]);
function decideRequest(url,method){
  if(url.origin!==origin)return 'block';
  if(method==='POST'&&url.pathname==='/web/v1/user/login'&&!url.search)return 'login';
  if(method!=='GET')return 'block';
  if(displayPaths.has(url.pathname)&&!url.search)return 'display';
  if(url.pathname==='/'||url.pathname.startsWith('/static/'))return 'asset';
  return 'block';
}
const safeKeys=new Set(['ProductModel','HardwareVersion','SoftwareVersion','RunningTime','Status','WorkMode','NetworkMode','RSRP','RSRQ','SINR','RSSI','NRRSRP','NRSINR','LTERSRP','LTESINR','Mode','Channel','ChannelBandwidth','Rates','Security','TxPower','items','Items','WifiApInfo','LTE','NR','4G','5G','Lte','Nr','LteCell','NrCell','code','data']);
const safeValues=/^(?:D5H-EA62|130\.4249\.401\.051|(?:\d{1,4}:\d{2})(?::\d{2})?(?: hour)?|[+-]?\d{1,5}(?:\.\d{1,3})?(?: ?(?:dBm|dB|Mbps|Gb\/s|Mb\/s|MHz|dbm|hour))?|[-–]|(?:connected|disconnected|connecting|LTE|NR|NSA|SA|4G|5G|true|false|on|off|up|down|enabled|disabled)|802\.11[abgncax/]+|WPA[23]?(?:-PSK)?|HT\d{2,3})$/i;
function sanitize(x,depth=0){
  if(depth>6)return undefined;
  if(x===null||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return x;
  if(typeof x==='string')return safeValues.test(x)?x:undefined;
  if(Array.isArray(x))return x.slice(0,8).map(v=>sanitize(v,depth+1)).filter(v=>v!==undefined);
  if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).filter(([k])=>safeKeys.has(k)).map(([k,v])=>[k,sanitize(v,depth+1)]).filter(([,v])=>v!==undefined));
}
async function main(){
  const {chromium}=require('playwright');
  const output=process.argv[2],dhcp=process.argv[3]==='--dhcp'; if(!output||(!dhcp&&process.argv.length!==3)||(dhcp&&process.argv.length!==4))throw Error('OUTPUT_REQUIRED');
  const rl=readline.createInterface({input:process.stdin,terminal:false}); const password=await new Promise(r=>rl.once('line',r));rl.close(); if(!password)throw Error('SESSION_REQUIRED');
  const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,timeout:15000});
  const captured={}; const pending=[];
  try{
    const ctx=await browser.newContext({serviceWorkers:'block'}); let reads=0,logins=0;
    await ctx.route('**/*',r=>{const decision=decideRequest(new URL(r.request().url()),r.request().method());
      if(decision==='block'||(decision==='display'&&++reads>30)||(decision==='login'&&++logins>1))return r.abort();return r.continue();});
    const page=await ctx.newPage(); page.setDefaultTimeout(10000);
    page.on('response',response=>{const req=response.request();const u=new URL(response.url());const id=Object.keys(paths).find(k=>paths[k]===u.pathname);if(!id||u.origin!==origin||u.search||req.method()!=='GET'||captured[id])return;
      captured[id]={method:'GET',path:u.pathname,status:response.status(),capturedAt:new Date().toISOString(),body:null};
      pending.push((async()=>{try{const declared=Number(response.headers()['content-length']);if(Number.isFinite(declared)&&declared>1048576)return;const bytes=await response.body();if(bytes.length>1048576)return;const body=JSON.parse(bytes.toString('utf8'));captured[id].body=id==='dhcp'?{code:body.code,data:{DhcpServerStatus:['Enable','Disable'].includes(body.data?.DhcpServerStatus)?body.data.DhcpServerStatus:null}}:sanitize(body);}catch{}})());});
    await page.goto(origin+'/#/login',{waitUntil:'domcontentloaded'}); await page.locator('input').nth(0).fill('admin'); await page.locator('input').nth(1).fill(password); await page.getByText('Login',{exact:true}).filter({visible:true}).first().click();await page.waitForURL('**/#/home');
    // Let ordinary dashboard requests complete, then open the two display-only pages.
    await page.getByText('Advanced',{exact:true}).filter({visible:true}).first().click();
    await page.getByText('Device Information',{exact:true}).filter({visible:true}).first().waitFor();
    await page.waitForTimeout(1000);
    if(dhcp){await page.getByText('Network',{exact:true}).filter({visible:true}).last().click();await page.getByText('DHCP Settings',{exact:true}).filter({visible:true}).first().click();}
    else {await page.getByText('Wi-Fi',{exact:false}).filter({visible:true}).last().click();await page.getByText('WLAN Status',{exact:true}).filter({visible:true}).first().click();}
    await page.waitForTimeout(1200);
    await Promise.allSettled(pending);
    const model=captured.identity?.body?.data;
    if(model?.ProductModel!=='D5H-EA62'||model?.SoftwareVersion!=='130.4249.401.051'||model?.HardwareVersion!=='D5H-EA62') throw Error('TARGET_UNVERIFIED');
    fs.writeFileSync(output,JSON.stringify({schema:1,source:'ordinary-verified-webui',captured},null,2)+'\n',{flag:'wx'});
    console.log('Captured:',Object.keys(captured).join(', '));
  }finally{await browser.close();}
}
if(require.main===module)main().catch(e=>{console.error('CAPTURE_FAILED',e.message==='TARGET_UNVERIFIED'?'TARGET_UNVERIFIED':'UI_OR_SESSION_ERROR');process.exitCode=1;});
module.exports={decideRequest,sanitize};
