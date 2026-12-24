'use strict';
// Offline replay of one archived C24 report. Hashes bind the local evidence
// to this review, not to an external signer. Never execute the guest payload.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');

const id = '4b-20261220T104823Z-task';
const root = path.resolve(__dirname, '../..');
const reportDir = path.join(root, 'reports/d5h', id);
const task = 'lab/d5h-4b-4b-20261220T104507Z-probe/run.sh';
const sha = data => createHash('sha256').update(data).digest('hex');
const launchHash = 'addff831780ee5ade7634c45c8384984ad5dd06a8c1da439593654fc3d8e9a22';
const resultHash = '79578a0fd81dc0cf11ec675639b07437851ed112ccbb12099657496d0a5b265d';
const limit = 5_000_000, l3 = 1028, payload = 1000;
const v4 = {down:3_750_000, up:1_250_000}; // C24, V4-e41c fluid allocation in bytes
const flows = [
  ['first','down',45310,6250], ['first','up',45311,1250],
  ['rest','down',45312,368750], ['rest','up',45313,73750]
];
const natural = n => Number.isSafeInteger(n) && n >= 0;
const counterKeys = ['sent','input','accept','denied','tx','peer','sink','duplicate_marks',
  'delivered_bytes','charged_bytes','input_bytes','accept_bytes','denied_bytes'];

function timing(r) {
  const keys = ['first_end_ns','rest_start_ns','send_end_ns','max_slot_completion_ns'];
  const times = Object.fromEntries(keys.map(k => [k,r?.[k]]));
  if (!keys.every(k => natural(times[k]))) return {timing:'INCONCLUSIVE', timeIssues:['missing or invalid time']};
  // Original run.sh check(report) bounds. No time rescaling or relaxed slack.
  const second = 1_000_000_000, slot = 800_000, slack = 10_000_000;
  const issues = [];
  if (r.max_slot_completion_ns > slack) issues.push('max_slot_completion_ns');
  if (r.first_end_ns < second-slot || r.first_end_ns > r.rest_start_ns) issues.push('first_end_ns');
  if (r.rest_start_ns < second || r.rest_start_ns > second+slack) issues.push('rest_start_ns');
  if (r.send_end_ns < 60*second-slot || r.send_end_ns > 60*second+slack) issues.push('send_end_ns');
  return {timing:issues.length ? 'INCONCLUSIVE' : 'PASS', timeIssues:issues, times, maxAllowedLagNs:slack};
}

// Compare the 3:1 fluid split at the observed total. A 5 MB cap cannot
// be filled exactly with whole IPv4 packets of 1028 bytes.
function compareAllocation({down,up}) {
  const total = down+up;
  const target = {down:total*3/4,up:total/4};
  const error = {down:Math.abs(down-target.down),up:Math.abs(up-target.up)};
  return {allocation:error.down <= l3 && error.up <= l3 ? 'MATCH' : 'MISMATCH',
    allocationTargetBytes:target,allocationErrorBytes:error,allocationToleranceBytes:l3};
}

function quota(r) {
  const incomplete = reason => ({quota:'INCONCLUSIVE',quotaIssues:[reason]});
  if (r?.cleanup !== true || r.basis !== 'IPv4 L3 accepted' || r.limit !== limit)
    return incomplete('cleanup, accounting basis or limit');
  if (!natural(r.charged_bytes) || !natural(r.undershoot)) return incomplete('invalid totals');
  const issues = [], accepted = {down:0,up:0};
  let packetCount = 0;
  for (const [phase,dir,port,expected] of flows) {
    const row = r[phase]?.[dir], key = phase+'.'+dir;
    if (row?.port !== port || !counterKeys.every(k => natural(row[k])))
      return incomplete('missing or invalid counters for '+key);
    if (row.sent !== expected || row.input !== expected || row.accept + row.denied !== expected)
      issues.push(key+'.packet_balance');
    for (const k of ['input','accept','denied'])
      if (row[k+'_bytes'] !== row[k]*l3) issues.push(key+'.'+k+'_bytes');
    if (row.charged_bytes !== row.accept_bytes) issues.push(key+'.charge');
    if ([row.tx,row.peer,row.sink].some(n => n !== row.accept) ||
        row.delivered_bytes !== row.sink*payload || row.duplicate_marks !== 0)
      issues.push(key+'.delivery');
    if (phase === 'first' ? !row.accept || !row.denied : row.accept !== 0)
      issues.push(key+'.cohort');
    accepted[dir] += row.accept_bytes;
    packetCount += row.accept;
  }
  const chargedBytes = accepted.down + accepted.up, remainingBytes = limit-chargedBytes;
  if (chargedBytes !== r.charged_bytes || remainingBytes !== r.undershoot ||
      remainingBytes < 0 || remainingBytes >= l3) issues.push('shared_limit');
  if (issues.length) return {quota:'FAIL', quotaIssues:issues};
  return {quota:'PASS',quotaIssues:[],packetCount,chargedBytes,remainingBytes,acceptedBytes:accepted,
    ...compareAllocation(accepted)};
}

function assess(r) {
  const q = quota(r), t = timing(r);
  let overall = 'INCONCLUSIVE';
  if (q.quota === 'FAIL') overall = 'FAIL';
  else if (q.quota === 'PASS' && t.timing === 'PASS')
    overall = q.allocation === 'MATCH' ? 'PASS' : 'FAIL';
  return {quotaScope:'shared IPv4 L3 acceptance counters only',kernelQuotaReadback:null,
    limitBytes:limit,v4AllocationBytes:{...v4},allocation:'INCONCLUSIVE',...q,...t,overall};
}

function extract(log,nonce) {
  assert.match(nonce,/^[a-f0-9]{24}$/);
  const lines = log.toString('utf8').replace(/\x1b\[[\d;]*m/g,'').trimEnd().split(/\r?\n/);
  const markers = ['START','ISOLATION','COUNTER_OK','NETNS_OK','ISOLATION_AFTER','PROBE_OK','TASK_BEGIN','EXIT 1']
    .map(tag => 'HN '+nonce+' '+tag);
  assert.deepEqual(lines.filter(s => s.startsWith('HN ')),markers,'unexpected guest markers');
  assert.equal(lines.at(-1),markers.at(-1));
  assert.equal(lines.at(-2),'diagnostic isolation recheck rc=0');
  assert.equal(lines.filter(s => s.startsWith('C24 ')).length,1,'expected one record');
  const i = lines.indexOf(markers[6])+1;
  assert.match(lines[i],/^C24 \{/);
  assert.equal(lines[i+1],'Traceback (most recent call last):');
  assert.match(lines[i+3],/line 358, in check$/);
  assert.equal(lines[i+4],'AssertionError');
  return JSON.parse(lines[i].slice(4));
}

function verify(files) {
  // Pin both metadata files, so changing a log and recomputing its local
  // result.json digest cannot silently replace the reviewed observation.
  const {launch,result,guest,boot,script} = files;
  assert.equal(sha(launch),launchHash,'launch metadata digest');
  assert.equal(sha(result),resultHash,'result metadata digest');
  const l = JSON.parse(launch), r = JSON.parse(result);
  assert.equal('4b-'+l.id+'-task',id);
  assert.equal(l.cmd,'task');
  assert.deepEqual(l.task,{file:task,sha256:sha(script)});
  assert.equal(l.argv.at(-1).split(' ').at(-1),'homenet4b='+l.nonce);
  assert.equal(sha(guest),r.guestLogSHA256,'guest log digest');
  assert.equal(sha(boot),r.bootLogSHA256,'boot log digest');
  assert.equal(r.status,'BLOCKED');
  assert.equal(r.exit,0);
  assert.equal(r.error,null);
  assert.equal(r.stderr,'');
  assert.equal(r.shutdown.powerDown,true);
  assert.match(boot.toString(),/reboot: Power down/);
  const record = extract(guest,l.nonce);
  const resultModel = assess(record);
  assert(resultModel.timeIssues.includes('max_slot_completion_ns'),'guest timing assertion not corroborated');
  return {schema:1,kind:'C24-archive',id,evidence:'VERIFIED',runnerStatus:r.status,
    qemuExit:r.exit,guestExit:1,shutdown:r.shutdown,...resultModel};
}

function readArchive(dir = reportDir) {
  const read = name => fs.readFileSync(path.join(dir,name));
  return {launch:read('launch.json'),result:read('result.json'),guest:read('guest.log'),
    boot:read('boot.log'),script:fs.readFileSync(path.join(root,task))};
}

if (require.main === module) {
  try {
    assert(process.argv.length <= 3,'usage: node product/quota/verify.cjs [reportDir]');
    const result = verify(readArchive(process.argv[2]));
    console.log(JSON.stringify(result,null,2));
    // Exit 0 means the archived evidence was verified, even if timing was inconclusive.
    if (result.quota !== 'PASS') process.exitCode = 1;
  } catch (error) {
    console.log(JSON.stringify({id,evidence:'INVALID',quota:'INCONCLUSIVE',timing:'INCONCLUSIVE',
      allocation:'INCONCLUSIVE',overall:'INCONCLUSIVE',reason:error.message}));
    process.exitCode = 2;
  }
}
module.exports = {readArchive,extract,assess,verify,compareAllocation};
