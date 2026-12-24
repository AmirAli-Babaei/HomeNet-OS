'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const out=path.resolve(process.argv[2]);
const evidence=process.argv[3]&&path.resolve(process.argv[3]);
const qos=process.argv[4]&&path.resolve(process.argv[4]);
if(!evidence)fs.mkdirSync(out);
const local=file=>pathToFileURL(path.resolve(__dirname,file)).href;
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
    args:['--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run']});
  try{
    for(const width of [390,1280]){
      const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width,height:900}});
      const accepted=new Set(['index.html','style.css','panel.js','capabilities.js','recorded-openwrt.js','qos.js','d5h/snapshot.js','d5h/monitor-ui.js','gateway/evidence.js','gateway/ui.js','gateway/operational-ui.js',
        '../lab/openwrt-policy-panel/bridge.js','../lab/d5h-4b-4b-20261216T235407Z-probe/snapshot.js',
        ...['sample','legacy','contract','policy'].map(s=>'../lab/d5h-ui-v4-e41c/'+s+'.js')].map(local));
      const errors=[];
      await ctx.route('**/*',r=>accepted.has(r.request().url())?r.continue():r.abort());
      const page=await ctx.newPage();
      page.on('pageerror',err=>errors.push(err.message));
      await page.goto(local('index.html'));
      const nav=async id=>{await page.locator('nav [href="#'+id+'"]').click();await page.locator('#'+id).waitFor();};
      await nav('interfaces');
      await page.locator('#snapshot').setInputFiles(path.resolve('reports/d5h/20261217T001247Z-openwrt-status/SNAPSHOT.json'));
      await page.locator('#links').getByText(/loopback/).waitFor();
      assert.equal(await page.locator('#links tr').count(),2);
      const {D5HAdapter}=require('./d5h/adapter.cjs');
      const adapter=new D5HAdapter({transport:require('./d5h/mock.cjs')});
      await adapter.authenticate({username:'synthetic',password:'synthetic'});
      const d5h=await adapter.snapshot();
      await page.locator('#snapshot').setInputFiles({name:'d5h-mock.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d5h))});
      await page.locator('#links').getByText('cellular',{exact:true}).waitFor();
      assert.match(await page.locator('#source').textContent(),/LAB ONLY/);
      await nav('policy');
      for(const mode of ['STRICT','PREFERRED']){
        await page.locator('#mode').selectOption(mode);
        assert.equal(await page.locator('#plan tr').count(),6);
        if(width===1280&&!evidence){
          const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
          fs.copyFileSync(await download.path(),path.join(out,mode+'.json'),fs.constants.COPYFILE_EXCL);
        }
      }
      await nav('capabilities');
      assert.equal(await page.locator('#catalog article').count(),12);
      await page.locator('#category').selectOption('مودم و رادیو');
      assert.equal(await page.locator('#catalog article').count(),2);
      if(evidence){
        await nav('results');
        await page.locator('#report').setInputFiles(evidence);
        await page.locator('#flows tr').first().waitFor();
        assert.equal(await page.locator('#flows tr').count(),12);
        const broken=JSON.parse(fs.readFileSync(evidence,'utf8'));
        broken.rows[2].observed='FIBER';
        await page.locator('#report').setInputFiles({
          name:'tampered.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(broken))
        });
        await page.getByText('گزارش با تصمیم موتور تطبیق ندارد.',{exact:true}).waitFor();
        assert.equal(await page.locator('#flows tr').count(),0);
      }
      if(qos){
        await nav('qos');
        await page.locator('#qos-report').setInputFiles(qos);
        await page.locator('#qos-results tr').first().waitFor();
        assert.equal(await page.locator('#qos-results tr').count(),6);
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log('PASS',width,evidence?'device status, policy, capabilities and forwarding evidence':'device status, policy export and capabilities');
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
