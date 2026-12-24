'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const source=path.resolve(__dirname,'../d5h-4b-4b-20261216T235407Z-probe');
const snapshotPath=path.resolve(process.argv[2]);
const snapshot=JSON.parse(fs.readFileSync(snapshotPath,'utf8'));
assert.equal(snapshot.source,'openwrt-ubus');
assert.equal(snapshot.device.release,'25.12.6');
assert.ok(snapshot.interfaces.some(row=>row.name==='loopback'&&row.up===true));
const local=name=>pathToFileURL(path.resolve(source,name)).href;
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
    args:['--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run']});
  try{
    for(const width of [390,1280]){
      const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width,height:900}});
      const localFiles=new Set(['index.html','snapshot.js','panel.js','style.css'].map(local));
      await ctx.route('**/*',route=>localFiles.has(route.request().url())?route.continue():route.abort());
      const page=await ctx.newPage();
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      await page.goto(local('index.html'));
      await page.locator('#current').setInputFiles(snapshotPath);
      await page.getByText('OpenWrt',{exact:true}).waitFor();
      const lines=page.locator('#rows tr');
      assert.equal(await lines.count(),snapshot.interfaces.length);
      assert.match(await lines.filter({hasText:'loopback'}).textContent(),/فعال/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log('PASS OpenWrt snapshot width '+width);
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
