'use strict';
const assert=require('node:assert/strict');
const sim=process.argv.includes('--baseline')?require('../d5h-ui-6ce9/simulation.js'):require('./simulation.js');
const accepted=[];
for(const input of [null,false,[]]){
  try { sim.run(input);accepted.push(input); } catch(e) {assert.match(e.message,/ورودی/);}
}
assert.equal(sim.run().action,'dsl');assert.deepEqual(sim.run(),sim.run({}));
assert.deepEqual(accepted,[],'C29 invalid patches must fail');
for(const x of [{second:Number.MIN_VALUE},{second:1},JSON.parse('{"__proto__":{}}'),{profile:'toString'},new Date(),Object.create({}),Object.create(null),{flow:NaN},{flow:Infinity},{junk:true},{[Symbol()]:1},Object.defineProperty({},'fiber',{get(){throw Error('accessed getter');}})])
  assert.throws(()=>sim.run(x),/ورودی/);
assert.equal(sim.run(Object.freeze({fiber:true,dsl:false})).action,'fiber');
assert.equal(sim.run().applied,false);
console.log('PASS C29 defaults and invalid patches');
