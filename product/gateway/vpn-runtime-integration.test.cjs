'use strict';
// LAB_ONLY: the startup of the panel backend (HN-N3) with the real runtime factory (HN-N2), not with a fake of it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveVpnRuntimeOptions } = require('./vpn-runtime-startup.cjs');
const { createRealVpnStack } = require('../subscription/runtime-factory.cjs');

for (const engine of ['xray', 'sing-box']) {
  test(`a registered ${engine} tunnel without its program is reported, not thrown`, async () => {
    const start = resolveVpnRuntimeOptions({
      env: { HOMENET_VPN_RUNTIME: 'real' },
      createStack: () => createRealVpnStack({ xrayBin: '/nowhere/xray', singboxBin: '/nowhere/sing-box', tunnels: [{ id: 't1', engine, localPort: 21080 }] }),
    });
    assert.equal(start.mode, 'unavailable');
    assert.equal(start.reason, 'BINARY_MISSING');
    assert.deepEqual(start.stack.runtimeManager.statusAll().map((t) => t.id), ['t1']);
    await start.stop();
  });
}

const start = (options) => resolveVpnRuntimeOptions({ env: { HOMENET_VPN_RUNTIME: 'real' }, createStack: (fromPanel) => createRealVpnStack({ ...fromPanel, singboxBin: '/nowhere/sing-box', ...options }) });

test('without any program the runtime is unavailable, also before a tunnel is registered', async () => {
  const s = start({ xrayBin: '/nowhere/xray' });
  assert.deepEqual([s.mode, s.reason], ['unavailable', 'BINARY_MISSING']);
  await s.stop();
});

test('with one program and no tunnel only the registration is missing, and stopping is clean', async () => {
  const s = start({ xrayBin: process.execPath }); // any file that exists; it is never started
  assert.equal(s.mode, 'real');
  assert.ok(s.prerequisites.issues.includes('NO_TUNNEL_REGISTERED'));
  assert.equal(s.prerequisites.budgetEnforced, true, 'the limits of the panel reach the factory');
  assert.equal((await s.stop()).ok, true);
});
