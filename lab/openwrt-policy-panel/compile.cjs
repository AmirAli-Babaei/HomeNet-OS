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
const {preview}=require('./bridge.js');
function compileExport(data){
  const {schema,target,mode}=data;
  const result=preview({schema,target,mode});
  a.deepEqual(data,result,'Exported decision differs from verified V4');
  return result;
}
if(require.main===module){
  const stdin=process.argv.length===3&&process.argv[2]==='--stdin';
  a.ok(stdin||process.argv.length===4,'Supply a strict and a preferred export');
  let input;
  if(stdin){
    const buffer=Buffer.alloc(16385);
    let used=0,n;
    while(used<buffer.length&&(n=fs.readSync(0,buffer,used,buffer.length-used,null)))used+=n;
    a.ok(used<buffer.length,'Request size exceeds limit');
    input=JSON.parse(buffer.toString('utf8',0,used));
    a.ok(Array.isArray(input)&&input.length===2);
  }else input=process.argv.slice(2).map(p=>{
    const f=fs.lstatSync(p);
    a.ok(f.isFile()&&!f.isSymbolicLink()&&f.size<=8192,'Use an ordinary JSON file under 8 KiB');
    return JSON.parse(fs.readFileSync(p,'utf8'));
  });
  const requests=input.map(compileExport);
  a.deepEqual(requests.map(r=>r.mode),['STRICT','PREFERRED']);
  console.log(JSON.stringify(requests.flatMap(r=>r.flows),null,2));
}
module.exports={compileExport};
