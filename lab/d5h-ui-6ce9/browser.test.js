'use strict';
// Only this lab's own files in a new, offline, headless browser. No persistent profile.
const {chromium}=require('playwright'),a=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),path=require('node:path');
const local=name=>pathToFileURL(path.join(__dirname,name)).href;
const allowed=new Set(['index.html','style.css','catalog.js','device.js','engine.js','capacity.js','simulation.js','dashboard.js'].map(local));
const menus={
  R001:[['07','پروفایل APN','F356']],R003:[['08','انتخاب اپراتور','F370']],
  R005:[['04','حالت شبکه','NSA/SA']],R006:[['06','انتخاب باند','F339']],R007:[['05','انتخاب سلول','F350']],
  R013:[['28','پیامک','F230']],R015:[['29','رومینگ','F225']],R020:[['17','VLAN','F226']],
  R023:[['31','اختصاص WAN سیمی','W01']],R027:[['18','IPv6','F226']],
  R065:[['23','هدایت پورت','F225']],R066:[['10','DHCP','F356']],
  R103:[['14','پشتیبان تنظیمات','Backup Configuration File'],['15','بازگردانی تنظیمات','Restore Configuration File']],
  R104:[['30','به‌روزرسانی','مجوز نصب']],B05:[['09','وای‌فای دوبانده','F347']]
};
// A renderer launch failure may terminate the event loop before a rejection.
process.exitCode=1;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
   args:['--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run']});
 try{
  console.log(browser.version());
  for(const width of [360,390,1280]){
    const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width,height:900}});
    const problems=[];
    await ctx.route('**/*',route=>{
      if(allowed.has(route.request().url()))return route.continue();
      problems.push('unexpected request');return route.abort();
    });
    const page=await ctx.newPage();page.setDefaultTimeout(5000);
    page.on('pageerror',e=>problems.push(e.message));
    page.on('console',m=>{if(m.type()==='error')problems.push(m.text());});
    await page.goto(local('index.html'));
    const q=s=>page.locator(s),click=s=>q(s).click(),text=s=>q(s).textContent();
    async function fit(){
      a.equal(await page.evaluate(()=>document.documentElement.dir),'rtl');
      a.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      a.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('button,select,input,article,.row')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2&&e.type!=='file').map(e=>e.id||e.tagName)),[]);
    }
    await fit();a.equal(await text('#action'),'ADSL');a.equal(await q('#permit').isChecked(),false);
    if(process.env.LAB_PREVIEW==='1')console.log('PREVIEW'+(await page.screenshot({type:'jpeg',quality:76})).toString('base64'));
    await click('[data-second="6"]');a.equal(await text('#action'),'فیبر');
    await click('#session');await click('[data-second="38"]');a.equal(await text('#action'),'فیبر');
    await click('#next');a.equal(await text('#action'),'ADSL');
    await click('#fiber');await q('#profile').selectOption('B');await click('#permit');a.equal(await text('#action'),'سلولی');
    await q('#profile').selectOption('A');a.equal(await text('#action'),'ADSL');
    await click('#reset');await click('#resolver');a.equal(await text('#action'),'ADSL');
    await click('#dns');a.equal(await text('#action'),'منع خروج');await fit();
    await click('[data-page=capacity]');await fit();
    a.match(await text('#rates'),/بدون همتا/);await click('#compatible');a.doesNotMatch(await text('#rates'),/بدون همتا/);
    await q('#flows').fill('0');a.ok(await q('#error').isVisible());a.equal(await text('#rates'),'');
    await q('#flows').fill('5');a.ok(await q('#error').isHidden());
    await click('[data-page=device]');await fit();
    a.equal(await q('#menus .row').count(),33);a.equal(await q('#device :is(a,button,input,form,select,textarea,[onclick],[contenteditable])').count(),0);
    a.match(await text('#device'),/اثر و ماندگاری همگی نامعلوم/);
    a.ok(await page.evaluate(()=>D5H.profile.capabilities.every(c=>[c.displayed,c.effective,c.persistence].every(v=>v==='UNKNOWN'))));
    for(const [req,entries] of Object.entries(menus))for(const [id,title,source] of entries){
      const target='#UI-'+id;a.ok(await q(target).isVisible(),req);a.equal((await text(target+' strong')).trim(),title,req);
      a.ok((await text(target)).includes(source),req);
    }
    await click('[data-page=compare]');await fit();a.ok(await q('#save').isDisabled());
    await click('#sample');a.equal(await q('#diff .row').count(),3);
    const example=page.waitForEvent('download');await click('#save');
    a.equal(JSON.parse(fs.readFileSync(await (await example).path(),'utf8')).source,'synthetic');
    const put=(n,file)=>q('#file'+n).setInputFiles(file);
    await put(0,'samples/synthetic-2.json');await q('#state0').getByText(/فایل معتبر/).waitFor();
    a.equal(await q('#diff .row').count(),0);a.ok(await q('#save').isDisabled());
    await put(1,'samples/synthetic-1.json');await q('#diff .row').first().waitFor();await fit();
    await put(1,{name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
    await q('#error').waitFor();a.equal(await q('#diff .row').count(),3);
    const pending=page.waitForEvent('download');await click('#save');const download=await pending;
    a.equal(download.suggestedFilename(),'HomeNet_diff.json');
    const data=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
    a.deepEqual(data.rows.map(r=>r.id),['UI-03','UI-14','UI-16']);a.equal(data.rows[1].left,'seen');
    a.equal(data.rows[1].right,'unreviewed');a.ok(data.rows.every(r=>r.effective==='UNKNOWN'));a.equal(data.source,'unverified-inputs');
    // Hold one local read open. A newer selection for that slot must win.
    await page.evaluate(()=>{
      const read=File.prototype.text;
      File.prototype.text=function(){
        File.prototype.text=read;
        const deferred=read.call(this);
        return new Promise(resolve=>{window.finishRead=()=>deferred.then(resolve);});
      };
    });
    await put(0,'samples/synthetic-1.json');
    await page.waitForFunction(()=>typeof window.finishRead==='function');
    a.ok(await q('#save').isDisabled());
    await put(0,'samples/synthetic-2.json');await q('#diff .row').first().waitFor();
    await page.evaluate(()=>window.finishRead());
    a.equal(await q('#diff .row').count(),3);
    a.deepEqual(problems,[]);
    console.log(JSON.stringify({width,views:4,menus:Object.keys(menus),exportedRows:data.rows.length,problems}));
    await ctx.close();
  }
 }finally{await browser.close();}
 console.log('PASS browser 3/3');process.exitCode=0;
})().catch(err=>{console.error(err);process.exitCode=1;});
