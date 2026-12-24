'use strict';
const readline=require('node:readline');
const fs=require('node:fs');
const path=require('node:path');
const {History,Monitor}=require('./monitor.cjs');
const {openBrowserProvider}=require('./browser-provider.cjs');
async function main(){
  const [dir,rawCount='3',rawInterval='10000',option]=process.argv.slice(2);const count=Number(rawCount),intervalMs=Number(rawInterval);
  if(!dir||!Number.isInteger(count)||count<1||count>360||!Number.isInteger(intervalMs)||intervalMs<10000||intervalMs>3600000)throw Error('INVALID_CONFIG');
  const rl=readline.createInterface({input:process.stdin,terminal:false});const password=await new Promise(r=>rl.once('line',r));rl.close();if(!password)throw Error('SESSION_REQUIRED');
  fs.mkdirSync(dir,{recursive:true});const history=new History(path.join(dir,'HISTORY.json'));
  const provider=await openBrowserProvider({username:'admin',password});let monitor,server;
  try{monitor=new Monitor({provider:provider.read,history,intervalMs,timeoutMs:8000});
    if(option==='--serve'){server=await require('./monitor-server.cjs').serve(monitor,history);console.log('Dashboard: http://127.0.0.1:'+server.address().port+'/product/index.html#monitor');}
    for(let i=0;i<count;i++){const started=Date.now();const status=await monitor.poll();console.log(JSON.stringify({index:i+1,status:status.status,error:status.error,elapsedMs:Date.now()-started,lastSuccessfulUpdate:status.lastSuccessfulUpdate,sample:status.sample}));if(provider.evidence()){const name='CAPTURE-'+new Date(started).toISOString().replace(/[:.]/g,'-')+'.json';fs.writeFileSync(path.join(dir,name),JSON.stringify(provider.evidence(),null,2)+'\n',{flag:'wx'});}if(status.error==='SESSION_EXPIRED')break;if(i+1<count)await new Promise(r=>setTimeout(r,status.nextDelayMs));}
  }finally{if(server){server.closeAllConnections();server.close();}await provider.close();}
}
main().catch(e=>{console.error('MONITOR_FAILED',e.code??'ERROR');process.exitCode=1;});
