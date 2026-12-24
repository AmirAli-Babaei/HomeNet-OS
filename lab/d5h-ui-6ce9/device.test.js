'use strict';
const test=require('node:test'), a=require('node:assert/strict'), fs=require('node:fs');
const {pair,parse,profile,reading}=require('./device.js');
const [x,y]=[1,2].map(n=>fs.readFileSync('samples/synthetic-'+n+'.json','utf8'));
test('owner-manual pair, order invariant, exact export and internal labels',()=>{
  const s=pair();a.throws(()=>s.diff());s.put(0,x);s.put(1,y);
  const d=JSON.parse(JSON.stringify(s.diff()));
  a.deepEqual(d.rows.map(r=>[r.id,r.left,r.right]),[['UI-03','seen','uncertain'],['UI-14','unreviewed','seen'],['UI-16','not_seen_in_view','uncertain']]);
  a.ok(d.rows.every(r=>r.effective==='UNKNOWN'&&profile.capabilities.some(c=>c.id===r.id&&c.feature===r.feature)));
  const rev=JSON.parse(x);rev.rows.reverse();s.put(1,JSON.stringify(rev));a.equal(s.diff().rows.length,0);
});
for(const [name,fn] of Object.entries({
  schema:d=>d.schema=2,source:d=>d.source='scan',time:d=>d.exportedAt='2000-02-31T00:00:00.000Z',
  claimed:d=>d.verifiedOnDevice=true,extra:d=>d.extra=1,nested:d=>d.rows[3].more=true,
  missing:d=>d.rows.pop(),duplicate:d=>d.rows[1]=d.rows[0],id:d=>d.rows[1].id='UI-34',
  invalid:d=>d.rows[0].visibility='toString',array:d=>d.rows[0].visibility=['seen'],
  html:d=>d.rows[0].feature='<script>alert(1)</script>',effect:d=>d.rows[0].effective='yes'
})) test('atomic rejection '+name,()=>{
  const s=pair(),d=JSON.parse(y);s.put(0,x);const old=s.get(0);fn(d);
  a.throws(()=>s.put(0,JSON.stringify(d)));a.equal(s.get(0),old);
});
test('byte limit and duplicate object keys',()=>{
  for(const z of ['{',null,x+' '.repeat(65536),x.replace('{','{"schema":1,'),x.replace('{','{"__proto__":{},')])a.throws(()=>parse(z));
  a.ok(parse(x.padEnd(65536-Buffer.byteLength(x)+x.length)));
});
test('R010 R087 R088 R089 sample-only, missing, zero, stale and unknown',()=>{
  a.deepEqual(profile.metrics.slice(0,7).map(r=>r.display),['-96 dBm','-11 dB','17 dB','بدون داده','0 %','58 %','42 °C • کهنه']);
  a.equal(reading(undefined,'s'),'نامعلوم');a.equal(reading(0,'s',60),'0 s');a.throws(()=>reading(NaN,'s'));
  a.throws(()=>profile.capabilities[0].effective=true);a.equal(profile.current,'UNKNOWN');
});
