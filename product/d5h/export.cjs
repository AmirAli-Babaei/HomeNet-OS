'use strict';
const {D5HAdapter} = require('./adapter.cjs');
const mock = require('./mock.cjs');
const fs = require('node:fs');
async function main() {
  if(process.argv.length===5&&process.argv[2]==='--capture'){
    const raw=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
    const snapshot=D5HAdapter.fromWebUICapture(raw);
    fs.writeFileSync(process.argv[4],JSON.stringify(snapshot,null,2)+'\n',{flag:'wx'});
    return;
  }
  if (process.argv.length !== 4 || process.argv[2] !== '--mock') throw new Error('Usage: node product/d5h/export.cjs --mock <new-output.json>');
  const adapter = new D5HAdapter({transport:mock});
  await adapter.authenticate({username:'synthetic',password:'synthetic'});
  const snapshot = await adapter.snapshot();
  fs.writeFileSync(process.argv[3],JSON.stringify(snapshot,null,2)+'\n',{flag:'wx'});
}
main().catch(error => { console.error(error.code || 'EXPORT_FAILED'); process.exitCode = 1; });
