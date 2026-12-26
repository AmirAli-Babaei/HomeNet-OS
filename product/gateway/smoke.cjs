'use strict';
// Offline product smoke test: boots the lab API with a fake guest (no QEMU,
// no modem, no network beyond 127.0.0.1) and checks the main product flows.
// Usage: node product/gateway/smoke.cjs   (exit 0 = PASS, 1 = FAIL)
const {serve}=require('./core/core-host.cjs');
const tokens={admin:'smoke-admin-token',operator:'smoke-operator-token',viewer:'smoke-viewer-token'};
const config={schema:2,devices:[{id:1,name:'گوشی',ipv4:'10.200.0.10',group:null}],
  groups:[],rules:[],wan:{mode:'failover',enabled:[true,false,false],order:[1,2,3],weights:[1,1,1]},
  dns:{upstreams:['1.1.1.1'],enforce:true,blocked:[]},firewall:{blocks:[],forwards:[]},
  vpn:{tunnels:[]},unknownDevices:'block',time:{utcOffsetMinutes:210}};
async function runSmoke(){
  const request=async op=>op==='status'
    ?{ok:true,result:{revision:1,pending:false,config,wans:[],tunnels:[],history:[]}}
    :{ok:false,error:'UNSUPPORTED'};
  const server=serve(request,tokens);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=async(method,path,role='viewer',body)=>{
    const res=await fetch(base+path,{method,headers:{Authorization:`Bearer ${tokens[role]}`,'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined});
    return {status:res.status,json:await res.json().catch(()=>null)};
  };
  const checks=[];
  const check=(name,cond)=>checks.push({name,ok:Boolean(cond)});
  try{
    check('panel html served',(await fetch(base+'/')).status===200);
    check('overview',(await call('GET','/api/overview')).status===200);
    check('capability registry',(await call('GET','/api/capabilities/registry')).json?.labOnly===true);
    check('global search finds device',(await call('GET','/api/search?q='+encodeURIComponent('گوشی'))).json?.total>=1);
    check('templates list',(await call('GET','/api/templates')).json?.total>=8);
    check('template preview operator',(await call('POST','/api/templates/preview','operator',{id:'qos-gaming'})).json?.applied===false);
    check('template preview viewer denied',(await call('POST','/api/templates/preview','viewer',{id:'qos-gaming'})).status===403);
    check('wizard steps',(await call('GET','/api/wizard')).json?.steps?.length===5);
    check('wizard validate',(await call('POST','/api/wizard/validate','operator',{answers:{}})).json?.ok===true);
    check('offline help',(await call('GET','/api/help')).json?.total>=5);
    check('devices pagination',(await call('GET','/api/devices?page=1&pageSize=1')).json?.pagination?.total===1);
    check('backup export admin',(await call('POST','/api/backup-export','admin',{})).status===200);
    check('backup export viewer denied',(await call('POST','/api/backup-export','viewer',{})).status===403);
    check('unauthenticated denied',(await fetch(base+'/api/overview')).status===401);
  }finally{server.closeAllConnections();server.close();}
  return {ok:checks.every(c=>c.ok),checks};
}
if(require.main===module)runSmoke().then(r=>{
  for(const c of r.checks)console.log(`${c.ok?'PASS':'FAIL'} ${c.name}`);
  console.log(r.ok?'SMOKE PASS':'SMOKE FAIL');process.exitCode=r.ok?0:1;
}).catch(e=>{console.error('SMOKE FAIL',e.message);process.exitCode=1;});
module.exports={runSmoke};
