'use strict';
// Existing QEMU guest, isolated and snapshot-only; no actual host networking.
const fs = require('node:fs');
const path = require('node:path');
const { boot } = require('./vm.cjs');
const { acquire } = require('./n1-lock.cjs');

async function main() {
  const release = acquire('D:/HomeNet OS/lab/gateway-qemu/gateway.running');
  let vm, result = null, guestExit = null, powerOff = false, parseError = null, cleanup = null;
  try {
    vm = await boot('observer', {onLine(line) {
      if (line.includes('reboot: Power down')) powerOff = true;
      if (line.includes('HN_N1_OBSERVER_CLEANUP EMPTY')) cleanup = 'EMPTY';
      const marker = line.indexOf('HN_N1_OBSERVER ');
      try {
        if (marker >= 0) result = JSON.parse(line.slice(marker + 'HN_N1_OBSERVER '.length));
        const exit = line.match(/HN_EXIT (\d+)/);
        if (exit) guestExit = Number(exit[1]);
      } catch (_) { parseError = 'INVALID_GUEST_EVIDENCE'; }
    }});
    vm.serial.resume();
    let timeout = false;
    const timer = setTimeout(() => { timeout = true; vm.child.kill(); }, 180000);
    const exit = await vm.exit;
    clearTimeout(timer);
    const dir = path.resolve(__dirname, '../../../reports/gateway/hn-n1');
    fs.mkdirSync(dir, {recursive: true});
    const file = path.join(dir, `observer-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify({schema: 1, timestamp: new Date().toISOString(),
      scope: 'isolated-qemu-loopback-and-namespaces', exit: exit.code, guestExit, powerOff, timeout, cleanup,
      parseError, result}, null, 2) + '\n', {flag: 'wx'});
    console.log('EVIDENCE', file, result?.status ?? 'MISSING');
    if (exit.code !== 0 || guestExit !== 0 || !powerOff || cleanup !== 'EMPTY' || timeout || parseError || result?.status !== 'PASS') process.exitCode = 1;
  } finally {
    if (vm && vm.child.exitCode === null) { vm.child.kill(); await vm.exit; }
    release();
  }
}
main().catch(e => { console.error('HN_OBSERVER_ERROR', e.message); process.exitCode = 1; });
