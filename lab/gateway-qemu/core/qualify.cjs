'use strict';
// node lab/gateway-qemu/core/qualify.cjs [test names...]
// Without names, independent groups run at the same time in separate throwaway VMs.
const fs=require('node:fs'),path=require('node:path'),{boot}=require('./vm.cjs');
const groups=[
  ['routing_and_failover','established_connection_leaves_dead_wan','download_survives_an_outage_of_its_only_path','uplink_returns_with_its_old_address','uplink_without_ipv6_does_not_keep_it_from_others','ipv4_and_ipv6_fail_and_return_alone','new_ipv6_prefix_or_gateway_leaves_ipv4_alone','weighted_and_latency','transaction_rollback','firewall_and_zones','dns','dns_trouble_never_leaks',
   'port_forwards_follow_device_policy','home_reaches_its_own_forward_by_the_public_address','path_needs_a_resolver_that_answers','link_local_source_stays_on_the_lan','tunnel_ports_are_closed_to_every_zone'],
  ['qos_device_group_both_directions','uplink_queue_keeps_latency_low','accounting_matches_the_wire','accounting_through_tunnels_counts_once','quota_accounting_schedule','vpn_xray','bonding_mptcp'],
  ['vpn_xray_survives_wan_loss','vpn_wireguard','policy_change_cuts_established_flow','restart_recovery','internal_dns_ports_are_private','failure_at_every_step_rolls_back','rollback_during_transfers','tunnel_that_cannot_start_leaves_other_connections'],
];
async function run(names){
  const tests=[];let result=null,clean=false;
  const vm=await boot(['qualify',...names].join(' '),{onLine(line){
    const at=line.indexOf('HN_');if(at<0)return;line=line.slice(at);
    const [tag]=line.split(' ',1),rest=line.slice(tag.length+1);
    if(tag==='HN_TEST'){const t=JSON.parse(rest);tests.push(t);console.log(t.status,t.name,t.seconds+'s',JSON.stringify(t.status==='PASS'?t.evidence:t));}
    else if(tag==='HN_RESULT')result=JSON.parse(rest);else if(tag==='HN_CLEANUP')clean=rest==='EMPTY';else if(tag==='HN_BAD_MODE'||line.startsWith('HN_EXIT')&&rest!=='0')console.log(line);
  }});
  vm.serial.resume();
  const timer=setTimeout(()=>vm.child.kill(),6*60000);const exit=await vm.exit;clearTimeout(timer);
  const passed=new Set(tests.filter(t=>t.status==='PASS').map(t=>t.name));
  const ok=exit.code===0&&clean&&result?.failed.length===0&&names.every(n=>passed.has(n));
  if(!ok)console.log('GROUP_FAILED',JSON.stringify({exit:exit.code,clean,result,missing:names.filter(n=>!passed.has(n))}),'log:',vm.log);
  return {ok,tests};
}
async function main(){
  const names=process.argv.slice(2),known=new Set(groups.flat());if(names.some(n=>!known.has(n)))throw Error('UNKNOWN_TEST');
  // A test that nobody runs must not look like a passing suite.
  const source=fs.readFileSync(path.resolve(__dirname,'../../../product/gateway/core/qualify.py'),'utf8');
  const defined=[...source.matchAll(/^@check\('(\w+)'\)/gm)].map(m=>m[1]);if(defined.length!==known.size||defined.some(n=>!known.has(n)))throw Error('TEST_LIST_MISMATCH');
  const runs=await Promise.all((names.length?[names]:groups).map(run)),ok=runs.every(r=>r.ok),tests=runs.flatMap(r=>r.tests);
  if(ok&&!names.length){
    const dir=path.resolve(__dirname,'../../../reports/gateway/core');fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'QUALIFICATION.json'),JSON.stringify({source:'isolated-linux-namespaces',at:new Date().toISOString(),passed:tests.length,tests},null,2)+'\n');
  }
  console.log(ok?'QUALIFIED':'NOT_QUALIFIED',tests.filter(t=>t.status==='PASS').length+'/'+(names.length||known.size));process.exitCode=ok?0:1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
