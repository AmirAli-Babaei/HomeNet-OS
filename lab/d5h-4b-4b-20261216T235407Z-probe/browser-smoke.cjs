'use strict';
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const a=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
    args:['--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run']});
  try {
    for(const width of [390,1280]){
      const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width,height:900}});
      const local=name=>pathToFileURL(path.join(__dirname,name)).href;
      const allow=new Set(['index.html','snapshot.js','panel.js','style.css'].map(local));
      const errors=[];
      await ctx.route('**/*',r=>allow.has(r.request().url())?r.continue():r.abort());
      const page=await ctx.newPage();
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(local('index.html'));
      await page.locator('#demo').click();
      a.equal(await page.locator('#rows tr').count(),2);
      a.match(await page.locator('#notice').textContent(),/نمونه/);
      a.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(process.argv.length===4){
        await page.locator('#current').setInputFiles(process.argv[3]);
        await page.getByText('لینوکس',{exact:true}).waitFor();
        await page.locator('#previous').setInputFiles(process.argv[2]);
        await page.getByText('فاصلهٔ برداشت',{exact:false}).waitFor();
        a.equal(await page.locator('#rows tr').count(),3);
        a.match(await page.locator('#rows tr').filter({hasText:'hnlan'}).textContent(),/فعال/);
      }
      a.deepEqual(errors,[]);
      console.log('PASS',width,process.argv.length===4?'sample and QEMU snapshots':'sample');
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
