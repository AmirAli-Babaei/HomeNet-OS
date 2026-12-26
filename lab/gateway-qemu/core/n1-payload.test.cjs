'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {payload}=require('./vm.cjs');

function entries(tar){
  const out=new Map();let at=0;
  while(at+512<=tar.length){
    const header=tar.subarray(at,at+512),name=header.subarray(0,100).toString().replace(/\0.*$/,'');
    if(!name)break;
    const size=parseInt(header.subarray(124,136).toString().replace(/\0.*$/,'').trim(),8);
    assert.ok(Number.isSafeInteger(size)&&size>=0);at+=512;out.set(name,tar.subarray(at,at+size));at+=Math.ceil(size/512)*512;
  }
  return out;
}

test('bonding payload contains the existing integrated tests and qualification payload does not',()=>{
  const normal=entries(payload('qualify bonding_mptcp'));
  const integrated=entries(payload('bonding session_survives_cut_and_restore'));
  assert.equal(normal.has('qualify_bonding.py'),false);
  const expected=fs.readFileSync(path.resolve(__dirname,'../bonding/qualify_bonding.py'),'utf8').replaceAll('\r\n','\n');
  assert.equal(integrated.get('qualify_bonding.py').toString(),expected);
  assert.match(integrated.get('SHA256SUMS').toString(),/qualify_bonding\.py/);
});
