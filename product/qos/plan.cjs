'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const root=path.join(__dirname,'..','..');
const read=f=>fs.readFileSync(path.join(root,f));
const manifest=read('reports/d5h/20261213T200349Z-phase4a-e41c/SHA256SUMS.csv');
a.equal(sha(manifest),'7bd539a6e13c0d24a390b668d1c145d857b729aa94a3cf9dac6793dd9e087780');
const entries=manifest.toString().split(/\r?\n/).filter(l=>l.startsWith('lab/d5h-ui-v4-e41c/'));
a.equal(entries.length,28);
for(const line of entries){const [f,digest]=line.split(',');a.equal(sha(read(f)),digest);}
const S=require('../../lab/d5h-ui-v4-e41c/sample.js'),B=require('../../lab/d5h-ui-v4-e41c/bandwidth.js');
const plan=['C17','C18'].flatMap(id=>{
  const s=S.initial();s.devices.push({...s.devices.find(d=>d.id==='guest'),id:'guest2'});
  const demand=['guest','guest2'].map(device=>({request:{device},down:20,up:5}));
  const r=B.plan(s,demand,{guest:{shared:id==='C17',down:20,up:5}});
  a.equal(r.applied,false);
  return ['down','up'].map(dir=>{
    const limits=['guest','guest2'].map(d=>r.devices[d][dir]);
    a.deepEqual(limits,Array(2).fill((dir==='down'?20:5)/(id==='C17'?2:1)));
    return {id,dir,limits,groupMbps:limits.reduce((a,b)=>a+b,0)};
  });
});
console.log(JSON.stringify(plan,null,2));
