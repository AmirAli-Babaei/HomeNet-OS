'use strict';
const net=require('node:net'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {StringDecoder}=require('node:string_decoder');
const root=path.resolve(__dirname,'../..'),lab=path.join(root,'lab/gateway-qemu'),reports=path.join(root,'reports/gateway/phase6b');
const assets=new Set(['product/index.html','product/style.css','product/panel.js','product/capabilities.js','product/recorded-openwrt.js','product/qos.js','product/d5h/snapshot.js','product/d5h/monitor-ui.js','product/gateway/evidence.js','product/gateway/ui.js','product/gateway/operational-ui.js','lab/d5h-4b-4b-20261216T235407Z-probe/snapshot.js','lab/openwrt-policy-panel/bridge.js',...['legacy','sample','contract','policy'].map(s=>'lab/d5h-ui-v4-e41c/'+s+'.js')]);
const listen=(s)=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>resolve(s));});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function authorized(req,token){const value=Buffer.from(req.headers.authorization??''),expected=Buffer.from('Bearer '+token);return value.length===expected.length&&crypto.timingSafeEqual(value,expected);}
function reply(res,code,value){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(JSON.stringify(value));}
async function body(req){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>32768)throw Error('BODY_LIMIT');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
async function launch(){
  const lock=path.join(lab,'gateway.running'),fd=fs.openSync(lock,'wx');let child,listener,socket,closed=false;
  const disk=path.join(lab,'gateway.qcow2');if(!fs.lstatSync(disk).isFile()||fs.lstatSync(disk).isSymbolicLink()){fs.closeSync(fd);fs.unlinkSync(lock);throw Error('DISK_INVALID');}
  try{
    let connected;const ready=new Promise(r=>{connected=r;});listener=await listen(net.createServer(s=>{if(socket){s.destroy();return;}socket=s;listener.close();connected(s);}));
    const stamp=Date.now();const logfile=path.join(reports,'operational-'+stamp+'.serial.log');const args=['-no-user-config','-name','homenet-gateway-6b','-machine','q35','-accel','whpx','-smp','2','-m','4096','-display','none','-monitor','none','-serial',`file:${logfile}`,'-serial',`tcp:127.0.0.1:${listener.address().port},server=off`,'-nic','none','-no-reboot','-drive',`file=${disk},format=qcow2,if=virtio`,'-boot','c'];
    fs.writeFileSync(path.join(reports,'operational-'+stamp+'.launch.json'),JSON.stringify({args},null,2),{flag:'wx'});
    const err=fs.openSync(path.join(reports,'operational-'+stamp+'.qemu.log'),'wx');try{child=spawn('C:/Program Files/qemu/qemu-system-x86_64.exe',args,{windowsHide:true,stdio:['ignore',err,err]});}finally{fs.closeSync(err);}
    const exit=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));child.on('error',()=>{});
    socket=await Promise.race([ready,exit.then(()=>{throw Error('QEMU_EXIT_BEFORE_SERIAL')}),delay(15000).then(()=>{throw Error('SERIAL_TIMEOUT')})]);socket.setNoDelay(true);
    let pending='',decoder=new StringDecoder('utf8'),current=null,seq=0,queue=Promise.resolve();const rejects=error=>{if(current){current.reject(error);current=null;}};
    socket.on('data',data=>{pending+=decoder.write(data);if(pending.length>1024*1024){socket.destroy();return;}let split;while((split=pending.indexOf('\n'))>=0){const line=pending.slice(0,split);pending=pending.slice(split+1);try{const response=JSON.parse(line);if(current&&response.id===current.id){const item=current;current=null;item.resolve(response);}}catch{}}});socket.on('error',rejects);socket.on('close',()=>rejects(Error('SERIAL_CLOSED')));
    function request(op,fields={}){
      const task=queue.then(()=>new Promise((resolve,reject)=>{if(socket.destroyed){reject(Error('SERIAL_CLOSED'));return;}const id=++seq;const timer=setTimeout(()=>{if(current?.id===id){current=null;reject(Error('GUEST_TIMEOUT'));}},op==='vpn-test'?90000:20000);current={id,resolve:r=>{clearTimeout(timer);resolve(r);},reject:e=>{clearTimeout(timer);reject(e);}};socket.write(JSON.stringify({id,op,...fields})+'\n');}));queue=task.catch(()=>{});return task;
    }
    async function close(){if(closed)return;closed=true;try{if(!socket.destroyed)await request('shutdown');}catch{}const result=await Promise.race([exit,delay(20000).then(()=>null)]);if(!result){child.kill();await exit;}socket.destroy();fs.closeSync(fd);fs.unlinkSync(lock);}
    // Serial is connected at VM creation, but systemd readiness is evidenced separately.
    for(let i=0;i<50;i++){if(child.exitCode!==null)throw Error('GUEST_EXITED');if(fs.existsSync(logfile)&&fs.readFileSync(logfile,'utf8').includes('HN6B_READY'))break;if(i===49)throw Error('GUEST_NOT_READY');await delay(1000);}
    return {request,close,logfile};
  }catch(e){if(socket)socket.destroy();if(listener)listener.close();if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r));}fs.closeSync(fd);fs.unlinkSync(lock);throw e;}
}
async function serve(vm,token){
  const server=http.createServer(async(req,res)=>{
    const host=req.headers.host??'';if(!/^127\.0\.0\.1:\d+$/.test(host)||req.headers.origin&&req.headers.origin!==`http://${host}`){reply(res,403,{error:'ORIGIN'});return;}
    if(req.url.startsWith('/api/gateway/')){
      if(!authorized(req,token)){reply(res,401,{error:'AUTH_REQUIRED'});return;}
      try{let op,fields={};const mediaType=(req.headers['content-type']??'').split(';',1)[0].trim().toLowerCase();if(req.method==='GET'&&req.url==='/api/gateway/status')op='status';else if(req.method==='POST'&&mediaType==='application/json'){
        fields=await body(req);const ops={'/api/gateway/config':'apply','/api/gateway/probe':'probe','/api/gateway/vpn-test':'vpn-test','/api/gateway/speed-test':'speed-test'};op=ops[req.url];
      }
      if(!op){reply(res,404,{error:'UNKNOWN_OPERATION'});return;}
      // Copy only fields belonging to the selected operation; never forward arbitrary RPC options.
      const safe=op==='apply'?{config:fields.config,revision:fields.revision}:op==='probe'?{source:fields.source}:op==='speed-test'?{upload:fields.upload===true}:{};
      const r=await vm.request(op,safe);reply(res,r.ok?200:409,r.ok?r.result:{error:r.error});
      }catch(e){reply(res,503,{error:e.message==='GUEST_TIMEOUT'?'TIMEOUT':'REQUEST_ERROR'});}return;
    }
    if(req.method!=='GET'){reply(res,405,{});return;}
    const file=req.url==='/'?'product/index.html':req.url.slice(1);if(!assets.has(file)){reply(res,404,{});return;}
    res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});fs.createReadStream(path.join(root,file)).pipe(res);
  });return listen(server);
}
async function main(){
  const mode=process.argv[2];if(!['--test','--serve','--restart-test'].includes(mode))throw Error('Usage: --test | --serve | --restart-test');const vm=await launch();const token=crypto.randomBytes(24).toString('hex');const server=await serve(vm,token);const url='http://127.0.0.1:'+server.address().port;
  const headers={authorization:'Bearer '+token,'content-type':'application/json'};const call=async(name,value)=>{const r=await fetch(url+'/api/gateway/'+name,{headers,...(value===undefined?{}:{method:'POST',body:JSON.stringify(value)})});return {code:r.status,data:await r.json()};};
  const results=[];const check=(name,condition,evidence)=>{results.push({name,status:condition?'PASS':'FAIL',evidence});console.log(name,condition?'PASS':'FAIL');};
  try{
    if(mode==='--serve'){console.log('Dashboard: '+url+'/product/index.html#gateway');console.log('Local session token: '+token);await new Promise(r=>process.once('SIGINT',r));return;}
    check('auth', (await fetch(url+'/api/gateway/status')).status===401,'unauthenticated rejected');let initial=(await call('status')).data;check('service',initial.status==='SIMULATED',initial.bootId);console.log('INITIAL_REVISION',initial.revision,'TOTALS',JSON.stringify(initial.totals));
    if(mode==='--restart-test'){
      const lastFile=fs.readdirSync(reports).filter(f=>/^TEST-test-\d+\.json$/.test(f)).sort().at(-1);const prior=lastFile?JSON.parse(fs.readFileSync(path.join(reports,lastFile),'utf8')):null;const priorRev=prior?.results.find(r=>r.name==='quota_reset')?.evidence;const priorBoot=prior?.results.find(r=>r.name==='service')?.evidence;
      check('persisted_config',Number.isInteger(priorRev)&&initial.revision>=priorRev&&initial.bootId!==priorBoot&&initial.totals.up>0&&initial.totals.down>0, {revision:initial.revision,priorRev,priorBoot,bootId:initial.bootId,totals:initial.totals});
      try{const {chromium}=require('playwright');const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});try{const page=await browser.newPage();await page.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort());await page.goto(url+'/product/index.html#gateway');await page.locator('#gw-token').fill(token);await page.locator('#gw-connect').click();await page.locator('#gw-live-status').getByText(/SIMULATED/).waitFor();await page.locator('#gw-mode').selectOption('failover');await page.locator('#gw-wan1').uncheck();await page.locator('#gw-wan2').check();await page.locator('#gw-apply').click();await page.locator('#gw-result').getByText('CONFIG_COMMITTED').waitFor();await page.locator('#gw-probe').click();await page.locator('#gw-result').getByText(/fiber/).waitFor();const download=page.waitForEvent('download');await page.locator('#gw-backup').click();const file=await download;const backup=JSON.parse(fs.readFileSync(await file.path(),'utf8'));check('dashboard_config_backup',backup.source==='isolated-linux-namespaces'&&backup.config.enabled[0]===false&& !Object.hasOwn(backup,'token'),{revision:backup.revision});const observed=(await call('status')).data;check('dashboard_real_apply',observed.config.enabled[0]===false&&observed.revision>initial.revision,{revision:observed.revision,selected:observed.selected});await call('config',{revision:observed.revision,config:initial.config});}finally{await browser.close();}}catch(e){check('dashboard_real_apply',false,e.name);}
      return;
    }
    const defaults={...initial.config,mode:'failover',enabled:[true,true,true],qosKbit:0,uploadKbit:0,groupKbit:0,quotaBytes:0,monthlyQuotaBytes:0,startHour:0,endHour:24};let applied=await call('config',{revision:initial.revision,config:defaults});check('config_commit',applied.code===200,applied.data.revision);if(applied.code!==200)throw Error('CONFIG_FAILED');
    let s=applied.data;const p=await call('probe',{source:'10.200.0.10'});check('primary',p.data.reply?.startsWith('d5h '),p.data);
    const bad=await call('config',{revision:s.revision,config:{...s.config,weights:[0,1,1]}});check('validation_conflict',bad.code===409&&(await call('status')).data.revision===s.revision,bad.data);
    const rollback=await vm.request('lab-rollback',{revision:s.revision,config:{...s.config,enabled:[false,true,true]}});check('transaction_rollback',!rollback.ok&&(await call('status')).data.revision===s.revision&&(await call('probe',{})).data.reply?.startsWith('d5h '),rollback.error);
    applied=await call('config',{revision:s.revision,config:{...s.config,enabled:[false,true,true]}});s=applied.data;const failover=await call('probe',{source:'10.200.0.10'});check('failover',failover.data.reply?.startsWith('fiber '),failover.data);
    applied=await call('config',{revision:s.revision,config:{...s.config,enabled:[true,true,true]}});s=applied.data;check('failback',(await call('probe',{source:'10.200.0.10'})).data.reply?.startsWith('d5h '),s.selected);
    await vm.request('lab-fault',{wan:1,up:false});await delay(3500);let observed=(await call('status')).data;check('automatic_peer_failure',observed.health[0].healthy===false&&(await call('probe',{source:'10.200.0.10'})).data.reply?.startsWith('fiber '),observed.health);
    await vm.request('lab-fault',{wan:1,up:true});await delay(3500);observed=(await call('status')).data;check('automatic_peer_recovery',observed.health[0].healthy===true&&(await call('probe',{source:'10.200.0.10'})).data.reply?.startsWith('d5h '),observed.health);
    applied=await call('config',{revision:s.revision,config:{...s.config,mode:'weighted'}});s=applied.data;const distribution={};for(let i=0;i<20;i++){const label=(await call('probe',{source:'10.200.0.10'})).data.reply?.split(' ')[0];distribution[label]=(distribution[label]??0)+1;}check('weighted_runtime',Object.keys(distribution).length===3&&!Object.hasOwn(distribution,'undefined'),distribution);
    applied=await call('config',{revision:s.revision,config:{...s.config,mode:'latency'}});s=applied.data;check('latency_policy',s.selected[0]===s.health.filter(x=>x.healthy).sort((a,b)=>a.rttMs-b.rttMs)[0].wan,{selected:s.selected,health:s.health});
    const priorRules=s.config.rules;applied=await call('config',{revision:s.revision,config:{...s.config,mode:'failover',rules:[...priorRules,{ip:'10.200.0.10',mode:'forced',wan:3,protocol:'udp',port:46000}]}});s=applied.data;check('per_service_routing',(await call('probe',{source:'10.200.0.10'})).data.reply?.startsWith('dsl '),s.config.rules);
    applied=await call('config',{revision:s.revision,config:{...s.config,rules:priorRules}});s=applied.data;
    const baseline=await call('speed-test',{});applied=await call('config',{revision:s.revision,config:{...s.config,qosKbit:512}});if(applied.code===200)s=applied.data;const capped=await call('speed-test',{});check('qos',applied.code===200&&baseline.data.bps>1000000&&capped.data.bps>0&&capped.data.bps<900000,{baseline:baseline.data,capped:capped.data,configStatus:applied.code});
    applied=await call('config',{revision:s.revision,config:{...s.config,qosKbit:0,uploadKbit:512,groupKbit:768}});check('extended_qos_config',applied.code===200,applied.code);if(applied.code===200){s=applied.data;const upload=await call('speed-test',{upload:true}),group=await call('speed-test',{});check('upload_qos',upload.data.bps>0&&upload.data.bps<1000000,upload.data);check('group_qos_single_flow',group.data.bps>0&&group.data.bps<1200000,group.data);}
    applied=await call('config',{revision:s.revision,config:{...s.config,qosKbit:0,uploadKbit:0,groupKbit:0}});s=applied.data;const vpn=await call('vpn-test',{});for(const name of ['wireguard','xray','xrayTls','xrayRawTls'])check(name,vpn.data[name]?.status==='PASS',vpn.data[name]);
    s=(await call('status')).data;const day=new Date().toISOString().slice(0,10),used=Object.values(s.days[day]??{}).reduce((a,b)=>a+b,0);applied=await call('config',{revision:s.revision,config:{...s.config,quotaBytes:used+180}});s=applied.data;const observations=[];for(let i=0;i<5;i++)observations.push((await call('probe',{source:'10.200.0.10'})).data.received);check('quota',observations[0]===true&&observations.some(x=>x===false),observations);
    s=(await call('status')).data;applied=await call('config',{revision:s.revision,config:{...s.config,quotaBytes:0}});check('quota_reset',applied.code===200&&(await call('probe',{source:'10.200.0.10'})).data.received===true,applied.data.revision);
    s=applied.data;applied=await call('config',{revision:s.revision,config:{...s.config,monthlyQuotaBytes:1}});check('monthly_quota',applied.code===200&&(await call('probe',{})).data.received===false,applied.code);s=applied.data;const hour=new Date().getUTCHours();applied=await call('config',{revision:s.revision,config:{...s.config,monthlyQuotaBytes:0,startHour:hour===0?1:0,endHour:hour===0?24:hour}});check('time_schedule',applied.code===200&&(await call('probe',{})).data.received===false,applied.code);s=applied.data;await call('config',{revision:s.revision,config:{...s.config,startHour:0,endHour:24}});
  }finally{
    if(mode!=='--serve')fs.writeFileSync(path.join(reports,'TEST-'+mode.slice(2)+'-'+Date.now()+'.json'),JSON.stringify({source:'isolated-linux-namespaces',results,log:vm.logfile},null,2)+'\n',{flag:'wx'});
    server.closeAllConnections();server.close();await vm.close();
    if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
  }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={authorized};


