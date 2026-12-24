(function () {
  'use strict';
  const allowed=['namespaces','WAN1_and_NAT','IPv6','WAN1_failure_WAN2','WAN2_failure_WAN3','all_WAN_failure','recovery','device_policy','strict_device_outage','weighted_distribution','connection_persistence','failure_aware_weight','DNS','tcpdump_path','iperf3_accounting','actual_forward_counters','vpn_required_policy','netdev_counters_separate','loop_prevention','firewall_isolation','invalid_policy_rejection','persistent_accounting','route_inspection'];
  function parse(raw){
    if(!raw||raw.source!=='isolated-linux-namespaces'||raw.applied!==false||raw.status!=='PARTIAL'||!raw.results||typeof raw.results!=='object'||Array.isArray(raw.results))throw Error('INVALID_GATEWAY_EVIDENCE');
    const entries=Object.entries(raw.results);
    if(entries.some(([name,value])=>!allowed.includes(name)||!['PASS','FAIL'].includes(value?.status)||!Object.hasOwn(value,'evidence')))throw Error('INVALID_GATEWAY_EVIDENCE');
    return {source:'isolated-linux-namespaces',displayStatus:'SIMULATED',actualPackets:true,completion:'PARTIAL',results:entries.map(([name,value])=>({name,status:value.status}))};
  }
  const api=Object.freeze({parse});if(typeof module==='undefined')globalThis.GatewayEvidence=api;else module.exports=api;
})();
