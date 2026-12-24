'use strict';
// Preserved subset of night TIMELINE.csv, source SHA256 c4dac7237559617d82daabf977bff5aa5a4cee5fad5251130ab069d7957f0080
const rows=[[0, "Up", "dsl", "fiber", true, "vpn@fiber"], [2, "Degraded", "dsl", "fiber", true, "vpn@fiber"], [4, "Degraded", "dsl", "fiber", false, "deny"], [6, "Down", "fiber", "fiber", false, "deny"], [8, "Recovering", "fiber", "fiber", false, "deny"], [10, "Recovering", "fiber", "fiber", false, "deny"], [12, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [14, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [16, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [18, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [20, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [22, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [24, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [26, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [28, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [30, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [32, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [34, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [36, "Recovering", "fiber", "fiber", true, "vpn@fiber"], [38, "Up", "dsl", "fiber", true, "vpn@fiber"]];
const {run}=require('./simulation.js'),a=require('node:assert/strict');
for(const [second,phase,game,download,tunnel,vpn] of rows){
  a.equal(run({second}).phase,phase);a.equal(run({second}).action,game);
  a.equal(run({second,profile:'A'}).action,download);
  a.equal(run({second,profile:'A',vpn:true,tunnel}).action,vpn);
}
console.log(rows.length+' timeline rows matched, including three profiles and health.');
