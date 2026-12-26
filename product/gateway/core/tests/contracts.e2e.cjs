'use strict';
/* HN-N3 contract integration Playwright check (LAB_ONLY, manual run):
   node product/gateway/core/tests/contracts.e2e.cjs
   Fake labelled bridge implements AGY #153 shapes; guest status carries
   Amor #155 family health. Asserts the control tab renders architecture,
   budget INFERRED, unmeasured IPv6 as UNVERIFIED and bonding UNVERIFIED. */
const fs=require('node:fs'),path=require('node:path');
const TREE=path.resolve(__dirname,'../../../..');
const {serve}=require(path.join(TREE,'product/gateway/core/core-host.cjs'));
const TOKENS={admin:'lab-admin-token-c001',viewer:'lab-view-token-c001'};
const config={schema:2,wan:{mode:'failover',weights:[1],enabled:[true],order:[1]},
  devices:[],groups:[],rules:[],vpn:{tunnels:[]},firewall:{blocks:[],forwards:[]},
  dns:{upstreams:['1.1.1.1']},unknownDevices:'allow'};
const guest=async op=>op==='status'?{ok:true,result:{revision:3,pendingSeconds:null,config,
  history:[],wans:[{id:1,healthy:true,rttMs:9,rxBytes:1,txBytes:2,
    ipv4:{present:true,measured:true,healthy:true,rttMs:9},
    ipv6:{present:true,measured:false,healthy:true,rttMs:null}}],
  selected:[1],selected6:[1],uplink:1,uplink6:1,clock:'estimated',clockTrusted:true,
  tunnels:[],usage:{today:{},thisMonth:{}},events:[]}}:{ok:false,error:'UNSUPPORTED'};
const bridge={contractVersion:'1.1.0',dispatch:async op=>{
  const data={getRuntimeTelemetry:{runtime:{architecture:'hybrid',activeCores:2,activeOutbounds:3,
      sharedCoreCount:1,dedicatedCoreCount:1,outbounds:[],
      budget:{profile:'balanced',hardwareEvidenceLabel:'INFERRED',maxRssMb:128,measuredRssMb:30,status:'OK'}},
      refresh:{running:true,inflightCount:0,maxConcurrent:2,sources:[]}},
    getPolicyConflicts:{ok:true,conflicts:[],errors:[]},
    getGroupStatus:[{id:'g1',name:'Family',activeProfileId:'p1',fallbackState:'active'}]}[op];
  return data?{ok:true,contractVersion:'1.1.0',op,code:'OK',data}
    :{ok:false,contractVersion:'1.1.0',op,code:'UNKNOWN_OPERATION',error:'UNKNOWN_OPERATION'};}};
function loadPlaywright(){
  const npx=path.join(process.env.HOME,'.npm/_npx'),cands=[];
  try{cands.push(require.resolve('playwright'));}catch{}
  if(fs.existsSync(npx))for(const d of fs.readdirSync(npx))cands.push(path.join(npx,d,'node_modules/playwright'));
  for(const c of cands)if(fs.existsSync(path.join(c,'package.json')))return require(c);
  throw Error('playwright not found');}
(async()=>{
  const pw=loadPlaywright();
  const server=serve(guest,TOKENS,{vpnGateway:bridge});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await pw.chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const results=[];const rec=(name,pass)=>{results.push(pass);console.log((pass?'PASS':'FAIL')+' '+name);};
  try{
    const page=await (await browser.newContext({viewport:{width:1280,height:900}})).newPage();
    await page.goto(base+'/',{waitUntil:'load'});
    await page.fill('#key',TOKENS.viewer);await page.click('#login-form button');
    await page.waitForFunction(()=>!document.getElementById('app').hidden,null,{timeout:8000});
    const tabs=await page.evaluate(()=>[...document.querySelectorAll('[id^="tab-"]')].map(e=>e.id+':'+e.textContent.trim()));
    const control=tabs.find(t=>t.includes('مرکز کنترل'));
    rec('control tab present',Boolean(control));
    await page.click('#'+control.split(':')[0]);
    await page.waitForFunction(()=>document.body.textContent.includes('قراردادهای موتور VPN'),null,{timeout:8000});
    await page.waitForTimeout(800);
    const text=await page.evaluate(()=>document.body.textContent.replace(/\s+/g,' '));
    rec('hybrid architecture rendered',text.includes('ترکیبی (Hybrid)'));
    rec('budget INFERRED rendered',text.includes('INFERRED'));
    rec('unmeasured IPv6 UNVERIFIED',text.includes('اندازه‌گیری مستقل نشده (UNVERIFIED)'));
    rec('bonding UNVERIFIED',text.includes('باندینگ فضای کاربر آزمایشگاهی و UNVERIFIED'));
    rec('planes separated',text.includes('COMPUTED')&&text.includes('VERIFIED'));
  }finally{await browser.close();server.closeAllConnections();server.close();}
  console.log(`SUMMARY ${results.filter(Boolean).length}/${results.length} pass`);
  if(results.some(r=>!r))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
