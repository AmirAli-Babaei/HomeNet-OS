'use strict';
// Run HN-N1 only in a QEMU guest with a read-only payload and no NIC.
const fs=require('node:fs'),path=require('node:path'),{boot}=require('./vm.cjs');
const {acquire}=require('./n1-lock.cjs');

async function main(){
  const release=acquire('D:/HomeNet OS/lab/gateway-qemu/gateway.running');
  const rows=[];let result=null,clean=null,blocked=null,parseError=null,vm;
  try{
  vm=await boot('n1',{onLine(line){
    const at=line.indexOf('HN_N1_');if(at<0)return;
    const value=line.slice(at),space=value.indexOf(' '),tag=value.slice(0,space),body=value.slice(space+1);
    try{
      if(tag==='HN_N1_TEST'){const row=JSON.parse(body);rows.push(row);console.log(row.test,row.status,row.error??'');}
      else if(tag==='HN_N1_RESULT')result=JSON.parse(body);
      else if(tag==='HN_N1_CLEANUP')clean=JSON.parse(body);
      else if(tag==='HN_N1_BLOCKED')blocked=body;
    }catch(e){parseError='INVALID_EVIDENCE_JSON: '+e.message;console.error(parseError);}
  }});
  vm.serial.resume();let timeout=false;
  const timer=setTimeout(()=>{timeout=true;vm.child.kill();},12*60*1000);
  const exit=await vm.exit;clearTimeout(timer);
  const baseline=new Map(rows.filter(r=>r.status==='PASS'&&/^single-[123]$/.test(r.test)).map(r=>[r.paths[0],r.Mbps]));
  const comparisons=rows.filter(r=>r.status==='PASS'&&/^(dual-|triple)/.test(r.test)).map(r=>{
    const values=r.paths.map(p=>baseline.get(p));
    const best=values.every(Number.isFinite)?Math.max(...values):null;
    return {test:r.test,paths:r.paths,baselineMbps:values,aggregateMbps:r.Mbps,ratioToBest:best?Number((r.Mbps/best).toFixed(3)):null};
  });
  const payload={schema:1,scope:'isolated-qemu-namespaces',timestamp:new Date().toISOString(),exit:exit.code,timeout,clean,blocked,parseError,result,comparisons,tests:rows,rawLog:vm.log};
  const dir=path.resolve(__dirname,'../../../reports/gateway/hn-n1');fs.mkdirSync(dir,{recursive:true});
  const filename=path.join(dir,`n1-${Date.now()}.json`);fs.writeFileSync(filename,JSON.stringify(payload,null,2)+'\n',{flag:'wx'});
  console.log('EVIDENCE',filename);
  if(timeout||parseError||exit.code!==0||!clean||clean.remaining||!result||result.failed.length||rows.length!==16)process.exitCode=1;
  }finally{if(vm&&vm.child.exitCode===null){vm.child.kill();await vm.exit;}release();}
}
main().catch(e=>{console.error('HN_N1_RUNNER_ERROR',e.message);process.exitCode=1;});
