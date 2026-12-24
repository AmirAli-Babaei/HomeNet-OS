'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {compileExport}=require('../lab/openwrt-policy-panel/compile.cjs');
const root=path.join(__dirname,'..');
const base=fs.readFileSync(path.join(root,'lab/hn-86647c48f197/src/base.py'),'utf8');
const guard=fs.readFileSync(path.join(root,'lab/d5h-4b-4b-20261216T234041Z-probe/run.sh'),'utf8').split('work=')[0];
function payload(plans){
  const seq=plans.map(compileExport);
  assert.deepEqual(seq.map(p=>p.mode),['STRICT','PREFERRED']);
  const rows=seq.flatMap(p=>p.flows).map(({phase,family,wan})=>[phase,family,wan]);
  const test=fs.readFileSync(path.join(__dirname,'forward.py'),'utf8');
  return [guard,"python3 -I -B -u - <<'HN_PY'",base,
    "expected=json.loads('''"+JSON.stringify(rows)+"''')",test,'HN_PY',''].join('\n').replace(/\r\n/g,'\n');
}
if(require.main===module){
  assert.equal(process.argv.length,4,'Supply STRICT.json and PREFERRED.json');
  const files=process.argv.slice(2).map(p=>{
    const f=fs.lstatSync(p);assert(f.isFile()&&!f.isSymbolicLink()&&f.size<=8192);
    return JSON.parse(fs.readFileSync(p,'utf8'));
  });
  process.stdout.write(payload(files));
}
module.exports={payload};
