'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {acquire}=require('./n1-lock.cjs');

test('exclusive ownership, metadata and release preserve a replacement lock',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hn-n1-lock-')),file=path.join(dir,'lock');
  try{
    const release=acquire(file);const owner=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(owner.owner,'HN-N1');assert.equal(owner.pid,process.pid);
    assert.throws(()=>acquire(file),/SHARED_VM_LOCK_HELD/);
    fs.writeFileSync(file,JSON.stringify({owner:'replacement',token:'different'}));
    release();assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).owner,'replacement');
  }finally{fs.rmSync(file,{force:true});fs.rmdirSync(dir);}
});
