'use strict';
// Dedicated, temporary, offline test profile with only the new local page available.
const a=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const url=name=>pathToFileURL(path.resolve(__dirname,name)).href;
const allow=new Set('index.html style.css legacy.js sample.js policy.js bandwidth.js capacity.js metadata.js dashboard.js'.split(' ').map(url));
const pages='dashboard links multi routing devices vpn bandwidth bonding diagnostics tests'.split(' ');
process.exitCode=1;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
   args:['--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run']});
 try{
  console.log('Edge',browser.version());
  for(const width of [360,390,768,1280,1920]){
   const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width,height:900},colorScheme:'light'});
   const issues=[];
   await ctx.route('**/*',route=>{
     if(allow.has(route.request().url().split('#')[0]))return route.continue();
     issues.push('request outside lab');return route.abort();
   });
   const p=await ctx.newPage();p.setDefaultTimeout(4500);
   p.on('pageerror',err=>issues.push(err.message));
   p.on('console',m=>{if(m.type()==='error')issues.push(m.text());});
   const q=s=>p.locator(s),click=s=>q(s).click(),attr=(s,k)=>q(s).getAttribute(k);
   const pick=(id,v)=>q('#'+id).selectOption(v);
   const input=async(id,value)=>{const n=q('#'+id);await n.fill(String(value));await n.press('Enter');};
   const toggle=async id=>{const box=q('#'+id);await box.focus();await box.press('Space');};
   async function fit(name){
     const errors=await p.evaluate(()=>{
       const root=document.documentElement;
       const bad=[...document.querySelectorAll('button, input, select, article, .card, h1, h2, label')].filter(el=>
          el.clientWidth && el.scrollWidth>el.clientWidth+3 && getComputedStyle(el).overflowX!=='auto')
          .map(el=>el.id||el.className||el.tagName);
       if(root.scrollWidth>innerWidth||root.dir!=='rtl')bad.push([innerWidth,root.scrollWidth,root.dir]);
       const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
       if(new Set(ids).size!==ids.length)bad.push('duplicate ids');
       return bad;
     });
     a.deepEqual(errors,[],width+' '+name+' '+JSON.stringify(errors));
     a.deepEqual(issues,[]);
   }
   async function nav(name){
     if(width<960)await click('#menu');
     const el=q('[data-page="'+name+'"]');await el.focus();await el.press('Enter');
     await q('[data-page="'+name+'"][aria-current="page"]').waitFor({state:'attached'});
     await fit(name);
   }
   async function decision(status,wan='NONE',tunnel='NONE'){
     for(const [key,val] of Object.entries({decision:status,wan,tunnel}))
       a.equal(await attr('#decision','data-'+key),val,width+' '+p.url().split('#').at(-1)+' '+key);
   }
   await p.goto(url('index.html'));
   a.equal(await q('[data-page]').count(),10);await decision('ALLOW','DSL');
   await fit('start');
   if(process.env.LAB_PREVIEW==='1'&&[390,1280].includes(width))
     console.log('PREVIEW'+(await p.screenshot({type:'jpeg',quality:72})).toString('base64'));
   await q('#theme').focus();await q('#theme').press('Enter');a.equal(await attr('html','data-theme'),'dark');
   await nav('links');await toggle('DSL-ppp');await decision('DENY');
   await toggle('DSL-ppp');await pick('DSL-internet','null');await decision('DENY');
   await pick('DSL-internet','true');await decision('ALLOW','DSL');
   await input('DSL-down',0);await decision('DENY');await input('DSL-down',25);await decision('ALLOW','DSL');
   await click('[data-link="FIBER"]');await input('FIBER-rtt',40);await toggle('FIBER-enabled');
   await pick('device','laptop');await decision('DENY');await toggle('cellAllowed');await decision('ALLOW','CELLULAR');
   await click('[data-link="CELLULAR"]');await input('CELLULAR-quota',0);await decision('DENY');
   await click('#reset');await decision('ALLOW','DSL');
   await nav('multi');await pick('device','desktop');
   await input('FIBER-weight',1);await pick('dev-mode','EQUAL');await fit('equal');
   await nav('routing');await pick('device','phone');await pick('ip','v6');
   await click('#remember');await click('#forget');await pick('destination','printer');await decision('LOCAL');
   await pick('destination','blocked');await decision('DENY');await click('#reset');
   await nav('devices');await pick('dev-mode','PREFERRED');await pick('dev-preferred','FIBER');
   await decision('ALLOW','FIBER');await input('dev-down',0);await decision('DENY');
   await input('dev-down',20);await decision('ALLOW','FIBER');
   await nav('vpn');await pick('device','tv');await decision('ALLOW','FIBER','T1');
   await toggle('T1-up');await decision('DENY');await toggle('T1-up');await decision('ALLOW','FIBER','T1');
   await nav('bandwidth');await input('flows',4);a.equal(await q('#allocation tbody tr').count(),4);
   const old=await q('#sharing').textContent();await input('group-limit',5);a.notEqual(await q('#sharing').textContent(),old);
   await nav('bonding');a.equal(await q('#comparison tbody tr').count(),7);
   const first=await q('#comparison').textContent();await toggle('cap-compatible');
   a.notEqual(await q('#comparison').textContent(),first);await pick('direction','up');await fit('bonding up');
   await nav('diagnostics');await click('#advance');await pick('kind','update');await pick('mismatch','integrity');
   a.equal(await attr('#metadata','data-ok'),'false');await pick('mismatch','none');
   a.equal(await attr('#metadata','data-ok'),'true');
   await nav('tests');await click('#run-tests');
   a.equal(await attr('#test-result','data-failed'),'0',await q('#test-result').textContent());
   await fit('results');await click('#theme');a.equal(await attr('html','data-theme'),'light');
   await nav('dashboard');await click('#reset');await decision('ALLOW','DSL');
   a.deepEqual(issues,[]);
   console.log(JSON.stringify({width,pages:10,errors:issues,keyboard:true,rtl:true,reset:true}));
   await ctx.close();
  }
 }finally{await browser.close();}
 console.log('PASS browser 5/5');process.exitCode=0;
})().catch(err=>console.error(err));
