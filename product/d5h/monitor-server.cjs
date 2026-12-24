'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const assets=new Set(['product/index.html','product/style.css','product/panel.js','product/capabilities.js','product/recorded-openwrt.js','product/qos.js','product/d5h/snapshot.js','product/d5h/monitor-ui.js','product/gateway/evidence.js','product/gateway/ui.js','product/gateway/operational-ui.js','lab/d5h-4b-4b-20261216T235407Z-probe/snapshot.js','lab/openwrt-policy-panel/bridge.js',...['legacy','sample','contract','policy'].map(s=>'lab/d5h-ui-v4-e41c/'+s+'.js')]);
function serve(monitor,history){
  const server=http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    if(req.method!=='GET'||!/^127\.0\.0\.1:\d+$/.test(req.headers.host??'')){res.writeHead(403).end();return;}
    if(req.url==='/monitor/status'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({schema:1,...monitor.status(),samples:history.samples.slice(-120),events:history.events.slice(-40)}));return;}
    const file=req.url==='/'?'product/index.html':req.url.slice(1);
    if(!assets.has(file)){res.writeHead(404).end();return;}
    const mime=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript';res.setHeader('Content-Type',mime);const stream=fs.createReadStream(path.join(root,file));stream.on('error',()=>res.destroy());stream.pipe(res);
  });
  return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve(server));});
}
module.exports={serve};
