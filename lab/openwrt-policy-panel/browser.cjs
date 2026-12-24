'use strict';
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const out=path.resolve(process.argv[2]);
const evidence=process.argv[3]&&path.resolve(process.argv[3]);
if(!evidence)fs.mkdirSync(out);
const local=f=>pathToFileURL(path.resolve(__dirname,f)).href;
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
    args:['--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run']});
  try {
    for(const width of [390,1280]){
      const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width,height:900}});
      const accepted=['index.html','bridge.js','panel.js','../d5h-4b-4b-20261216T235407Z-probe/style.css',
        ...['legacy','sample','contract','policy'].map(s=>'../d5h-ui-v4-e41c/'+s+'.js')].map(local);
      await ctx.route('**/*',r=>accepted.includes(r.request().url())?r.continue():r.abort());
      const page=await ctx.newPage(),errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      await page.goto(local('index.html'));
      if(evidence){
        await page.locator('#evidence').setInputFiles(evidence);
        await page.getByText('نتیجهٔ واردشده با پیش‌نمایش مطابقت دارد.').waitFor();
      }
      const blackout=page.locator('tr[data-stage=outage]');
      for(const mode of ['STRICT','PREFERRED']){
        await page.locator('#mode').selectOption(mode);
        assert.equal(await blackout.count(),2);
        for(const row of await blackout.allTextContents())assert.match(row,mode==='STRICT'?/مسدود/:/مجاز.*FIBER/);
        if(evidence){
          for(const row of await blackout.allTextContents())assert.match(row,mode==='STRICT'?/رد یک بسته/:/پذیرش یک بسته/);
        }
        if(!evidence&&width===1280){
          const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
          const p=await download.path();
          fs.copyFileSync(p,path.join(out,mode+'.json'),fs.constants.COPYFILE_EXCL);
        }
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log('PASS',width,evidence?'real report matched both modes':'strict/preferred preview and export');
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
