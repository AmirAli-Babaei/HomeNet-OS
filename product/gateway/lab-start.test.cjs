'use strict';
// LAB_ONLY tests for lab-start: env/dependency checks, dirs, clear failures,
// graceful shutdown with a fake host. No guest, QEMU, network or hardware.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { REQUIRED_FILES, parseArgs, checkEnvironment, ensureDirs, main } = require('./lab-start.cjs');

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-lab-start-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const fakeTree = (root, omit = []) => {
  for (const f of REQUIRED_FILES) {
    if (omit.includes(f)) continue;
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), '// fake\n');
  }
};

test('parseArgs: defaults, env, flags, and clear errors', () => {
  const d = parseArgs([], {});
  assert.equal(d.port, 0); assert.ok(d.home.endsWith('.homenet-lab')); assert.equal(d.check, false);
  assert.equal(parseArgs([], { HN_PORT: '8123' }).port, 8123);
  assert.equal(parseArgs(['--port=9000', '--check'], {}).port, 9000);
  assert.equal(parseArgs(['--port', '9001'], {}).port, 9001);
  assert.throws(() => parseArgs(['--port', '70000'], {}), /invalid port/);
  assert.throws(() => parseArgs(['--port', 'abc'], {}), /invalid port/);
  assert.throws(() => parseArgs(['--nope'], {}), /unknown option/);
});

test('checkEnvironment: complete tree ok; missing guest + old node itemised', (t) => {
  const root = tmp(t); fakeTree(root);
  const home = path.join(root, 'state');
  assert.deepEqual(checkEnvironment({ root, home, nodeVersion: '20.0.0' }).problems, []);
  fs.rmSync(path.join(root, 'lab/gateway-qemu/core/vm.cjs'));
  const bad = checkEnvironment({ root, home, nodeVersion: '16.0.0' });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.missing, ['lab/gateway-qemu/core/vm.cjs']);
  assert.ok(bad.problems.some((p) => p.includes('Node.js >= 18')));
  // A file where a lab directory must go is a problem, not a crash.
  fs.writeFileSync(home, 'x');
  assert.ok(checkEnvironment({ root, home }).problems.some((p) => p.includes('not a directory')));
});

test('ensureDirs creates config/ and logs/ idempotently', (t) => {
  const home = path.join(tmp(t), 'state');
  const dirs = ensureDirs({ home, config: path.join(home, 'config'), logs: path.join(home, 'logs') });
  ensureDirs(dirs);
  assert.ok(fs.statSync(dirs.config).isDirectory() && fs.statSync(dirs.logs).isDirectory());
});

test('main --check on this checkout: honest failure if guest absent, no fake start', async (t) => {
  const home = path.join(tmp(t), 'state');
  const out = [], err = [];
  const code = await main(['--check', '--home', home], { env: {}, log: (s) => out.push(s), error: (s) => err.push(s) });
  const guestPresent = fs.existsSync(path.join(__dirname, '..', '..', 'lab/gateway-qemu/core/vm.cjs'));
  if (guestPresent) { assert.equal(code, 0); assert.ok(fs.existsSync(path.join(home, 'logs'))); }
  else {
    assert.equal(code, 2);
    assert.ok(err.join('\n').includes('missing required file: lab/gateway-qemu/core/vm.cjs'));
    assert.ok(err.join('\n').includes('nothing honest to start'));
    assert.equal(fs.existsSync(home), false); // failed check creates nothing
  }
});

test('main: bad args exit 2 with usage; --help exit 0', async () => {
  const err = [];
  assert.equal(await main(['--port', '99999'], { env: {}, log: () => {}, error: (s) => err.push(s) }), 2);
  assert.ok(err.join('\n').includes('Usage:'));
  const out = [];
  assert.equal(await main(['--help'], { env: {}, log: (s) => out.push(s), error: () => {} }), 0);
  assert.ok(out.join('\n').includes('LAB_ONLY'));
});

test('main: fake host start, log without secrets, SIGTERM graceful shutdown', async (t) => {
  const root = tmp(t); fakeTree(root);
  const home = path.join(root, 'state');
  let closed = false;
  const startHost = async () => ({
    url: 'http://127.0.0.1:4321', tokens: { admin: 'FAKE_ADMIN', viewer: 'FAKE_VIEWER' },
    exit: new Promise(() => {}), close: async () => { closed = true; },
  });
  const out = [];
  const running = main(['--home', home, '--port', '0'], { env: {}, log: (s) => out.push(s), error: () => {}, startHost, root });
  await new Promise((r) => setTimeout(r, 50));
  process.emit('SIGTERM');
  assert.equal(await running, 0);
  assert.equal(closed, true);
  const logFile = fs.readFileSync(path.join(home, 'logs', 'lab-start.log'), 'utf8');
  assert.ok(logFile.includes('panel=http://127.0.0.1:4321'));
  assert.ok(!logFile.includes('FAKE_ADMIN') && !logFile.includes('FAKE_VIEWER'));
});

test('main: host start failure exits 1 and serves nothing', async (t) => {
  const root = tmp(t); fakeTree(root);
  const err = [];
  const code = await main(['--home', path.join(root, 'state')], {
    env: {}, root, log: () => {}, error: (s) => err.push(s),
    startHost: async () => { throw Error('GUEST_NOT_READY'); },
  });
  assert.equal(code, 1);
  assert.ok(err.join('\n').includes('GUEST_NOT_READY'));
  assert.ok(err.join('\n').includes('No panel is being served'));
});
