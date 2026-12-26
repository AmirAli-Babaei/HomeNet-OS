'use strict';
// Reuse the team's existing bonded VPN tests on the marked guest, without Docker.
const fs=require('node:fs'),path=require('node:path'),{boot}=require('./vm.cjs');
const {acquire}=require('./n1-lock.cjs');

const names=['every_combination_of_links_adds_up','unequal_links_are_not_worse_than_the_best_one','jitter_and_loss','session_survives_cut_and_restore','session_survives_until_one_link_is_left','dead_tunnel_is_noticed_during_a_download'];

async function main(){
  const selected=process.argv.slice(2);if(selected.some(n=>!names.includes(n)&&n!=='single_path_direct_vs_tunnel'))throw Error('UNKNOWN_TEST');
  const expected=selected.length?selected:names,release=acquire('D:/HomeNet OS/lab/gateway-qemu/gateway.running');
  let vm,result=null,clean=null,guestExit=null,powerOff=false,parseError=null;const rows=[],probes=[];
  try{
    vm=await boot(['bonding',...selected].join(' '),{onLine(line){
      if(line.includes('reboot: Power down'))powerOff=true;
      const at=line.indexOf('HN_');if(at<0)return;const value=line.slice(at),space=value.indexOf(' '),tag=value.slice(0,space),body=value.slice(space+1);
      try{
        if(tag==='HN_TEST'){const row=JSON.parse(body);rows.push(row);console.log(row.name,row.status,row.error??'');}
        else if(tag==='HN_BOND_PROBE'){const probe=JSON.parse(body);probes.push(probe);console.log('PROBE',probe.direction,Math.round(probe.kbit),'floor',Math.round(probe.floorKbit));}
        else if(tag==='HN_RESULT')result=JSON.parse(body);
        else if(tag==='HN_CLEANUP')clean=body;
        else if(tag==='HN_EXIT')guestExit=/^\d+$/.test(body)?Number(body):null;
      }catch(e){parseError='INVALID_EVIDENCE_JSON: '+e.message;console.error(parseError);}
    }});
    vm.serial.resume();let timeout=false;const timer=setTimeout(()=>{timeout=true;vm.child.kill();},30*60*1000);
    const exit=await vm.exit;clearTimeout(timer);
    const dir=path.resolve(__dirname,'../../../reports/gateway/hn-n1');fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,`integrated-${Date.now()}.json`);
    fs.writeFileSync(file,JSON.stringify({schema:1,scope:'isolated-qemu-core-vpn',timestamp:new Date().toISOString(),expected,exit:exit.code,guestExit,powerOff,timeout,result,clean,parseError,tests:rows,probes,rawLog:vm.log},null,2)+'\n',{flag:'wx'});
    console.log('EVIDENCE',file);
    const passed=new Set(rows.filter(r=>r.status==='PASS').map(r=>r.name));
    if(exit.code!==0||guestExit!==0||!powerOff||timeout||parseError||clean!=='EMPTY'||!result||!Array.isArray(result.failed)||result.failed.length||expected.some(x=>!passed.has(x)))process.exitCode=1;
  }finally{if(vm&&vm.child.exitCode===null){vm.child.kill();await vm.exit;}release();}
}
main().catch(e=>{console.error('HN_N1_INTEGRATED_ERROR',e.message);process.exitCode=1;});
