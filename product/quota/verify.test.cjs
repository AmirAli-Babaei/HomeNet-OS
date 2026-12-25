'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readArchive,extract,assess,verify,compareAllocation} = require('./verify.cjs');

// The raw guest logs of this run are private evidence and are not in the repository.
let files = null;
try { files = readArchive(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
if (!files) {
  test('archived C24 evidence',{skip:'local-only raw logs are absent from this checkout'},() => {});
  return;
}
const {nonce} = JSON.parse(files.launch);
const original = extract(files.guest,nonce);
const validTime = {
  first_end_ns:999_900_000,rest_start_ns:1_000_000_000,
  send_end_ns:59_999_900_000,max_slot_completion_ns:1_000_000
};

test('archived C24 witnessed acceptance ceiling only, timing invalid, V4 split differs',() => {
  const x = verify(files);
  assert.equal(x.evidence,'VERIFIED');
  assert.equal(x.runnerStatus,'BLOCKED');
  assert.equal(x.guestExit,1);
  assert.equal(x.quota,'PASS');
  assert.equal(x.timing,'INCONCLUSIVE');
  assert.equal(x.overall,'INCONCLUSIVE');
  assert.equal(x.kernelQuotaReadback,null);
  assert.equal(x.packetCount,4863);
  assert.equal(x.chargedBytes,4999164);
  assert.equal(x.remainingBytes,836);
  assert.equal(x.allocation,'MISMATCH');
  assert.deepEqual(x.acceptedBytes,{down:4165456,up:833708});
  assert.deepEqual(x.v4AllocationBytes,{down:3750000,up:1250000});
  assert.deepEqual(x.allocationTargetBytes,{down:3749373,up:1249791});
  assert.deepEqual(x.allocationErrorBytes,{down:416083,up:416083});
  assert.equal(x.allocationToleranceBytes,1028);
  assert.deepEqual(x.timeIssues,['max_slot_completion_ns','rest_start_ns','send_end_ns']);
});

test('tampering with any archive component invalidates evidence',() => {
  for (const key of Object.keys(files)) {
    const changed = Buffer.from(files[key]);
    changed[0] ^= 1;
    assert.throws(() => verify({...files,[key]:changed}),key);
  }
  const guest = Buffer.concat([files.guest,Buffer.from('\n')]);
  const result = JSON.parse(files.result);
  result.guestLogSHA256 = require('node:crypto').createHash('sha256').update(guest).digest('hex');
  assert.throws(() => verify({...files,guest,result:Buffer.from(JSON.stringify(result))}),/result metadata/);
});

test('nonce, record cardinality, isolation and failure provenance',() => {
  const log = files.guest.toString();
  for (const changed of [
    log.replace(nonce,'0'.repeat(24)),
    log.replace('TASK_BEGIN','PROBE_OK'),
    log.replace('C24 {','C24 {}\nC24 {'),
    log.replace('C24 {','OTHER {'),
    log.replace('rc=0','rc=1'),
    log.replace('358','359'),
    log.replace('EXIT 1','EXIT 0')
  ]) assert.throws(() => extract(changed,nonce));
});

test('packet and byte invariants checked separately in all four cohorts',() => {
  for (const phase of ['first','rest']) for (const dir of ['down','up']) {
    for (const field of Object.keys(original[phase][dir])) {
      const row = structuredClone(original);
      row[phase][dir][field]++;
      const x = assess({...row,...validTime});
      assert.equal(x.quota,field === 'port' ? 'INCONCLUSIVE' : 'FAIL',phase+' '+dir+' '+field);
      assert.equal(x.timing,'PASS');
      assert.notEqual(x.overall,'PASS');
    }
  }
  for (const field of ['charged_bytes','undershoot'])
    assert.equal(assess({...original,[field]:original[field]+1}).quota,'FAIL');
});

function movePacket(row,delta) {
  for (const key of ['accept','tx','peer','sink']) row[key]+=delta;
  row.denied-=delta;
  row.charged_bytes=row.accept_bytes=row.accept*1028;
  row.denied_bytes=row.denied*1028;
  row.delivered_bytes=row.sink*1000;
}

test('one packet in either direction is inclusive at an exact 3:1 target',() => {
  // Use 4000 packets to exercise exact boundaries. 4863 is not divisible by four.
  for (const delta of [-2,-1,0,1,2]) {
    const observed = {down:(3000+delta)*1028,up:(1000-delta)*1028};
    assert.equal(compareAllocation(observed).allocation,Math.abs(delta)<=1?'MATCH':'MISMATCH');
  }
});

function withSplit(down) {
  const row = structuredClone(original);
  const delta = down-row.first.down.accept;
  movePacket(row.first.down,delta);
  movePacket(row.first.up,-delta);
  return row;
}

test('4863 whole packets can match V4 and timing alone cannot erase a mismatch',() => {
  for (const down of [3646,3647,3648,3649,4052]) {
    const x = assess({...withSplit(down),...validTime});
    const match = down === 3647 || down === 3648;
    assert.equal(x.quota,'PASS');
    assert.equal(x.timing,'PASS');
    assert.equal(x.allocation,match?'MATCH':'MISMATCH');
    assert.equal(x.overall,match?'PASS':'FAIL');
  }
});

test('consistent counts cannot hide a late acceptance or leave a full packet unused',() => {
  const late = structuredClone(original);
  movePacket(late.first.up,-1);
  movePacket(late.rest.up,1);
  assert.deepEqual(assess(late).quotaIssues,['rest.up.cohort']);
  const low = structuredClone(original);
  movePacket(low.first.up,-1);
  low.charged_bytes-=1028;
  low.undershoot+=1028;
  assert.deepEqual(assess(low).quotaIssues,['shared_limit']);
});

test('incomplete evidence is inconclusive',() => {
  for (const value of [false,null,undefined,-1,1.5,NaN,Infinity,'0',Number.MAX_SAFE_INTEGER+1]) {
    const row = structuredClone(original);
    row.rest.up.sink=value;
    assert.equal(assess(row).quota,'INCONCLUSIVE');
  }
  for (const bad of [{cleanup:false},{limit:5000001},{basis:'payload'},{first:null},{rest:{}}])
    assert.equal(assess({...original,...bad}).quota,'INCONCLUSIVE');
});

test('synthetic timing boundaries reproduce the guest assertions exactly',() => {
  const subject = changes => assess({...withSplit(3647),...validTime,...changes});
  assert.equal(subject({}).overall,'PASS');
  for (const [field,edge,offset] of [
    ['first_end_ns',999200000,-1],['first_end_ns',1000000000,1],
    ['rest_start_ns',1000000000,-1],['rest_start_ns',1010000000,1],
    ['send_end_ns',59999200000,-1],['send_end_ns',60010000000,1],
    ['max_slot_completion_ns',10000000,1]
  ]) {
    assert.equal(subject({[field]:edge}).timing,'PASS',field);
    const x = subject({[field]:edge+offset});
    assert.equal(x.timing,'INCONCLUSIVE',field);
    assert.equal(x.quota,'PASS');
    assert.equal(x.overall,'INCONCLUSIVE');
  }
  for (const k of Object.keys(validTime)) {
    for (const value of [undefined,null,false,'0',1.5,-1,Infinity])
      assert.equal(subject({[k]:value}).timing,'INCONCLUSIVE');
  }
});
