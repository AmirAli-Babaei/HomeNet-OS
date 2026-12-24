'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {allocate}=require('./allocation.cjs');
test('C24 partitions 4863 complete packets using 3:1 weights',()=>{
 const r=allocate(5000000,1028,3,1);
 a.deepEqual([r.downPackets,r.upPackets,r.unusedBytes],[3647,1216,836]);
 a.equal(r.downBytes+r.upBytes+r.unusedBytes,5000000);
 a.equal(r.applied,false);
});
test('large values remain exact using integer arithmetic',()=>{
 const r=allocate(Number.MAX_SAFE_INTEGER,1028,Number.MAX_SAFE_INTEGER,3);
 a.equal(BigInt(r.downBytes)+BigInt(r.upBytes)+BigInt(r.unusedBytes),BigInt(Number.MAX_SAFE_INTEGER));
});
test('reject invalid input and preserve quota over broad range',()=>{
 for(const row of [[0,0,1,1],[1,1,0,1],[-1,1,1,1],[NaN,1,1,1],[1,1,1.1,1]])a.throws(()=>allocate(...row));
 for(let limit=0;limit<10000;limit+=37)for(const w of [1,3,17]){
  const r=allocate(limit,1028,w,1);
  a.equal(r.downBytes+r.upBytes+r.unusedBytes,limit);
  a(r.unusedBytes>=0&&r.unusedBytes<1028);
 }
});
test('largest remainder is deterministic and favors download on ties',()=>{
 let r=allocate(7,1,1,1);
 a.deepEqual([r.downPackets,r.upPackets],[4,3]);
 r=allocate(7,1,1,2);
 a.deepEqual([r.downPackets,r.upPackets],[2,5]);
 const m=Number.MAX_SAFE_INTEGER;
 r=allocate(m,1,1,1);
 a.equal(r.downPackets,4503599627370496);
 a.equal(r.upPackets,4503599627370495);
});
