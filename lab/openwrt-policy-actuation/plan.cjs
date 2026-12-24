'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const read=f=>fs.readFileSync(path.join(__dirname,'..','..',f));
const manifest=read('reports/d5h/20261213T200349Z-phase4a-e41c/SHA256SUMS.csv');
a.equal(sha(manifest),'7bd539a6e13c0d24a390b668d1c145d857b729aa94a3cf9dac6793dd9e087780');
const entries=manifest.toString().split(/\r?\n/).filter(line=>line.startsWith('lab/d5h-ui-v4-e41c/'));
a.equal(entries.length,28);
for(const line of entries){
  const [file,digest]=line.split(',');
  a.equal(sha(read(file)),digest,file);
}
const S=require('../d5h-ui-v4-e41c/sample.js'),P=require('../d5h-ui-v4-e41c/policy.js');
const result=['healthy','outage','recovery'].flatMap(phase=>[4,6].map(family=>{
  const state=S.initial();
  state.links.DSL.carrier=phase!=='outage';
  const d=P.decide(state,{device:'phone',ip:'v'+family});
  a.equal(d.applied,false);
  const allow=d.decision==='ALLOW' && d.wan==='DSL' && d.tunnel===null;
  if(!allow) a.deepEqual([d.decision,d.wan,d.tunnel],['DENY',null,null]);
  a.equal(allow,phase!=='outage');
  return {phase,family,decision:d.decision,wan:d.wan,tunnel:d.tunnel,
    action:allow?'accept':'drop',reason:d.reason};
}));
console.log(JSON.stringify(result,null,2));
