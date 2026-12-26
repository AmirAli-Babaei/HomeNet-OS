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

test('without tunnels nothing is missing but the registration', async () => {
  const start = resolveVpnRuntimeOptions({ env: { HOMENET_VPN_RUNTIME: 'real' }, createStack: () => createRealVpnStack({ xrayBin: '/nowhere/xray' }) });
  assert.equal(start.mode, 'real');
  assert.ok(start.prerequisites.missing.includes('registration'));
  await start.stop();
});
