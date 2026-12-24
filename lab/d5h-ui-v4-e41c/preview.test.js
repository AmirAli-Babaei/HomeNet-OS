'use strict';
const a=require('node:assert/strict');
const {begin}=require('./preview.js'),S=require('./sample.js'),P=require('./policy.js');
const s=S.initial(),candidate=structuredClone(s);
candidate.devices.find(d=>d.id==='phone').local=false;
const tx=begin(s,candidate,30);
a.equal(tx.state,s);a.equal(tx.preview.to,2);
// V4 expiration is terminal. A separate fresh ticket exercises local acceptance.
const expired=begin(s,candidate,30);
candidate.devices[0].name='discarded';
a.equal(expired.confirm(s,130,true).reason,'EXPIRED');
a.equal(expired.confirm(s,129,true).ok,false);
a.equal(tx.confirm(s,129,false).reason,'NO_LOCAL_CONFIRMATION');
a.equal(expired.confirm(s,130,false).state,s);
const ok=tx.confirm(s,129,true);
a.equal(ok.applied,false);a.equal(ok.state.generation,2);
a.equal(P.decide(ok.state,{device:'phone',destination:'printer'}).decision,'DENY');
a.equal(P.decide(s,{device:'phone',destination:'printer'}).decision,'LOCAL');
a.equal(tx.confirm(ok.state,129,true).reason,'STALE');
const used=structuredClone(s);used.devices[0].daily--;
a.equal(tx.confirm(used,129,true).reason,'STALE');
a.equal(ok.state.devices[0].name,s.devices[0].name);
a.deepEqual(Object.keys(tx.preview),['from','to','created','expires','actor','applied']);
const invalid=structuredClone(s);invalid.groups.home.vpn='REQUIRED';
a.equal(begin(s,invalid).preview,null);
a.throws(()=>begin(s,candidate,NaN));
for(const [i,row] of S.candidates.entries()){
 a.equal(row.id,'V'+String(i+1).padStart(2,'0'));
 for(const k of ['engine','protocol','transport','security','flow'])a.ok(typeof row[k]==='string'&&row[k].length>0);
 a.equal(row.flow,'UNKNOWN');a.equal(row.pinned_versions,'UNKNOWN');
 a.equal(row.compatibility,'UNKNOWN');a.equal(row.test,'NOT RUN');a.ok(Object.isFrozen(row));
}
a.equal(S.candidates.length,20);
console.log('PASS isolated draft, expiry, stale changes, candidate schema only');
