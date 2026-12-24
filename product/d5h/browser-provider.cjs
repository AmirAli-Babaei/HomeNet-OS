'use strict';
const {decideRequest,sanitize}=require('./capture.cjs');
const {liveSnapshot}=require('./live.cjs');
const origin='http://192.168.0.1';
const paths={identity:'/web/v1/setting/deviceinfo',network:'/web/v1/dashboard/internetinfo',signal:'/web/v1/startup/radiocellsinfo',hosts:'/web/v1/setting/host/hostsinfo',wifi:'/web/v1/setting/wifi/wlanapstatus',dhcp:'/web/v1/setting/network/lansetting'};
const codeError=code=>Object.assign(Error(code),{code});
// Host rows can contain IP, MAC, SSID, names. Keep the aggregate only.
function clientCount(data){if(!data||!Array.isArray(data.OnlineItems)||data.OnlineItems.length>4096)return null;return data.OnlineItems.length;}
async function openBrowserProvider(credentials){
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,timeout:15000});
  try{
    const ctx=await browser.newContext({serviceWorkers:'block'});let reads=0,logins=0;let current=null;let ended=false;
    await ctx.route('**/*',r=>{const type=decideRequest(new URL(r.request().url()),r.request().method());if(type==='block'||(type==='display'&&++reads>40)||(type==='login'&&++logins>1))return r.abort();return r.continue();});
    let page; let lastEvidence=null;
    async function newPage(){const p=await ctx.newPage();p.setDefaultTimeout(5000);
    p.on('response',response=>{const active=current;if(!active)return;const u=new URL(response.url());const id=Object.keys(paths).find(k=>paths[k]===u.pathname);if(!id||response.request().method()!=='GET'||u.origin!==origin||u.search||active.captured[id]?.body)return;
      const item={method:'GET',path:u.pathname,status:response.status(),capturedAt:new Date().toISOString(),body:null};active.captured[id]=item;
      if(response.status()===401)active.expired=true;
      active.pending.push((async()=>{try{const length=Number(response.headers()['content-length']);if(Number.isFinite(length)&&length>1048576)return;const bytes=await response.body();if(bytes.length>1048576)return;const body=JSON.parse(bytes.toString('utf8'));if(body.code===401)active.expired=true;
        if(id==='hosts'){if(response.status()===200&&body.code===200)active.connectedCount=clientCount(body.data);item.body={code:body.code,data:{connectedCount:active.connectedCount??null}};}
        else if(id==='dhcp')item.body={code:body.code,data:{DhcpServerStatus:['Enable','Disable'].includes(body.data?.DhcpServerStatus)?body.data.DhcpServerStatus:null}};
        else item.body=sanitize(body);
      }catch{}})());});return p;}
    page=await newPage();
    await page.goto(origin+'/#/login',{waitUntil:'domcontentloaded'});await page.locator('input').nth(0).fill(credentials.username);await page.locator('input').nth(1).fill(credentials.password);await page.getByText('Login',{exact:true}).filter({visible:true}).first().click();await page.waitForURL('**/#/home');
    async function read(signal){
      if(ended)throw codeError('SESSION_EXPIRED');reads=0;const state={captured:{},pending:[],connectedCount:null,expired:false};current=state;
      const abort=()=>{if(page&&!page.isClosed())void page.close().catch(()=>{});};signal.addEventListener('abort',abort,{once:true});
      try{
        if(signal.aborted)throw codeError('TIMEOUT');
        if(page.isClosed()){page=await newPage();await page.goto(origin+'/#/home',{waitUntil:'domcontentloaded'});}
        else {if(page.url().includes('/advanced')){current=null;await page.getByText('Home',{exact:true}).filter({visible:true}).first().click();current=state;}await page.reload({waitUntil:'domcontentloaded'});}
        if(page.url().includes('/login'))throw codeError('SESSION_EXPIRED');
        for(let i=0;i<15&&(!state.captured.network?.body||!state.captured.signal?.body||!state.captured.hosts?.body);i++)await page.waitForTimeout(100);
        await page.getByText('Advanced',{exact:true}).filter({visible:true}).first().click();await page.getByText('Device Information',{exact:true}).filter({visible:true}).first().waitFor();
        for(let i=0;i<5&&!state.captured.identity?.body;i++)await page.waitForTimeout(100);
        if(!state.captured.identity?.body)await page.getByText('Device Information',{exact:true}).filter({visible:true}).first().click();
        for(let i=0;i<15&&!state.captured.identity?.body;i++)await page.waitForTimeout(100);
        await Promise.allSettled(state.pending);if(state.expired||page.url().includes('/login'))throw codeError('SESSION_EXPIRED');
        lastEvidence={schema:1,source:'ordinary-verified-webui',captured:state.captured};const x=liveSnapshot(lastEvidence);x.lan={connectedCount:state.connectedCount};return x;
      }catch(e){if(signal.aborted)throw codeError('TIMEOUT');if(state.expired||page.url().includes('/login')||e.code==='SESSION_EXPIRED')throw codeError('SESSION_EXPIRED');if(e.code)throw e;throw codeError('CONNECTION_LOST');}
      finally{signal.removeEventListener('abort',abort);current=null;}
    }
    return {read,evidence:()=>lastEvidence,close:async()=>{ended=true;await browser.close();}};
  }catch(e){await browser.close();throw codeError('CONNECTION_LOST');}
}
module.exports={openBrowserProvider,clientCount};
