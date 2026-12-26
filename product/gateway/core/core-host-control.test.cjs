'use strict';
// LAB_ONLY HTTP tests: control centre wiring in core-host.cjs
// (control-center.cjs + traffic-center.cjs over the existing active
// config and persistent ledger; panel tab via control-view.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('./core-host.cjs');

const tokens = { admin: 'admin-token-123', operator: 'operator-token-123', viewer: 'viewer-token-123' };
const clone = (v) => JSON.parse(JSON.stringify(v));

function baseConfig() {
  return {
    schema: 2,
    wan: { mode: 'failover', weights: [2, 1, 1], enabled: [true, true, false], order: [2, 1, 3] },
    groups: [{ id: 1, name: 'kids', downKbit: 0, upKbit: 0, dailyBytes: 100000, monthlyBytes: 0 }],
    devices: [
      { id: 21, name: 'laptop', ipv4: '10.200.0.10', ipv6: null, group: 1, downKbit: 0, upKbit: 0, dailyBytes: 1000, monthlyBytes: 0, hours: [0, 24], blocked: false },
      { id: 22, name: 'tv', ipv4: '10.200.0.11', ipv6: null, group: null, downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0, hours: [0, 24], blocked: false },
    ],
    unknownDevices: 'allow',
    rules: [{ device: 21, action: 'preferred', wan: 1, tunnels: [], protocol: null, port: null }],
    vpn: { tunnels: [{ id: 1, enabled: true, bond: false }] },
    firewall: { blocks: [], forwards: [] },
    dns: { upstreams: ['1.1.1.1'], blocked: [], enforce: true },
    time: { utcOffsetMinutes: 210 },
    password: 'top-secret-marker',
  };
}

// Mutable guest seam (same as host.test.cjs / usability.e2e.cjs): only
// `status` is served; every other op is recorded and refused, so a
// preview that tried to apply would be visible in `calls`.
async function withServer(fn, { config = baseConfig(), revision = 5, guestDown = false, options = {} } = {}) {
  const calls = [];
  const guest = async (op) => {
    calls.push(op);
    if (guestDown) throw Error('SERIAL_CLOSED');
    if (op !== 'status') return { ok: false, error: 'UNSUPPORTED' };
    return {
      ok: true,
      result: {
        revision, pendingSeconds: null, config: clone(config), history: [],
        wans: [
          { id: 1, healthy: true, rttMs: 12, rxBytes: 1000, txBytes: 500 },
          { id: 2, healthy: null, rttMs: null, rxBytes: null, txBytes: null },
        ],
        tunnels: [], selected: [2], uplink: 2,
      },
    };
  };
  const server = serve(guest, tokens, options);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, role, body) => {
    const res = await fetch(base + p, {
      method,
      headers: {
        ...(role ? { Authorization: `Bearer ${tokens[role]}` } : {}),
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* asset */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  try { await fn(call, calls); } finally { server.closeAllConnections(); server.close(); }
}

test('RBAC: viewer reads internet/traffic, only operator+ previews/validates policy', async () => {
  await withServer(async (call) => {
    assert.equal((await call('GET', '/api/control/internet', null)).status, 401);
    assert.equal((await call('GET', '/api/control/internet', 'viewer')).status, 200);
    assert.equal((await call('GET', '/api/control/traffic', 'viewer')).status, 200);
    for (const p of ['/api/control/policy/preview', '/api/control/policy/validate']) {
      const denied = await call('POST', p, 'viewer', { rules: [] });
      assert.equal(denied.status, 403, p);
      assert.equal(denied.json.error, 'OPERATOR_REQUIRED');
      assert.match(denied.json.messageFa, /اپراتور/);
      assert.equal((await call('POST', p, 'operator', { rules: [] })).status, 200, p);
      assert.equal((await call('POST', p, 'admin', { rules: [] })).status, 200, p);
    }
    // Unexpected fields are refused whole, like every other route.
    const extra = await call('POST', '/api/control/policy/preview', 'operator', { rules: [], apply: true });
    assert.equal(extra.status, 400);
    assert.equal(extra.json.error, 'UNEXPECTED_FIELD');
  });
});

test('internet centre: config order/roles, STALE observations, honest UNAVAILABLE, no secrets', async () => {
  await withServer(async (call) => {
    const r = await call('GET', '/api/control/internet', 'viewer');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.configuredMode, 'failover');
    assert.equal(r.json.revision, 5);
    assert.equal(r.json.primaryWanId, 'wan2'); // config order [2,1,3]
    assert.deepEqual(r.json.backupWanIds, ['wan1']);
    assert.deepEqual(r.json.refs, { wanIds: ['wan1', 'wan2', 'wan3'], deviceIds: ['21', '22'], groupIds: ['1'], vpnIds: ['vpn1'] });
    const [wan1, wan2, wan3] = r.json.wans;
    // Guest status has no observedAt: values kept, provenance STALE, never LIVE.
    assert.equal(wan1.provenance, 'STALE');
    assert.deepEqual(wan1.latencyMs, { value: 12, status: 'STALE' });
    assert.equal(wan1.usage.totalBytes.value, 1500);
    // Health unreported is UNKNOWN; unobserved metrics are
    // UNAVAILABLE/null, never zero or healthy.
    assert.equal(wan2.status, 'UNKNOWN');
    assert.deepEqual(wan2.latencyMs, { value: null, status: 'UNAVAILABLE' });
    assert.equal(wan2.usage.totalBytes.value, null);
    assert.equal(wan3.role, 'disabled');
    assert.equal(r.json.bonding.status, 'UNVERIFIED');
    assert.equal(r.json.bonding.verified, false);
    assert.ok(!r.text.includes('top-secret-marker'));
  });
});

test('internet centre: latency mode is flagged as approximated, missing wan config is UNAVAILABLE', async () => {
  const latency = baseConfig(); latency.wan.mode = 'latency';
  await withServer(async (call) => {
    const r = await call('GET', '/api/control/internet', 'viewer');
    assert.equal(r.json.configuredMode, 'latency');
    assert.ok(r.json.warnings.some((w) => w.code === 'MODE_VIEW_APPROXIMATION' && w.messageFa));
  }, { config: latency });
  const noWan = baseConfig(); delete noWan.wan;
  await withServer(async (call) => {
    const r = await call('GET', '/api/control/internet', 'viewer');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, false);
    assert.equal(r.json.status, 'UNAVAILABLE');
    assert.deepEqual(r.json.wans, []);
    assert.match(r.json.messageFa, /UNAVAILABLE/);
  }, { config: noWan });
});

test('traffic centre without a ledger is UNAVAILABLE, never zero usage', async () => {
  await withServer(async (call) => {
    const r = await call('GET', '/api/control/traffic', 'viewer');
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'UNAVAILABLE');
    assert.equal(r.json.provenance, 'UNAVAILABLE');
    assert.equal(r.json.totals.usage.today, null);
    const laptop = r.json.devices.find((d) => d.id === 21);
    assert.equal(laptop.status, 'UNAVAILABLE');
    assert.equal(laptop.usage.today, null);
    assert.equal(laptop.quota.daily.status, 'unknown');
    assert.equal(laptop.quota.daily.remainingBytes, null);
    assert.match(r.json.noteFa, /UNAVAILABLE/);
    assert.ok(!r.text.includes('top-secret-marker'));
    const bad = await call('GET', '/api/control/traffic?dailyDays=9999', 'viewer');
    assert.equal(bad.status, 400);
    assert.match(bad.json.messageFa, /بازهٔ گزارش مصرف/);
  });
});

test('policy validate: conflicts and unknown refs are 422 with FA errors, nothing applied', async () => {
  await withServer(async (call, calls) => {
    const conflict = await call('POST', '/api/control/policy/validate', 'operator', {
      rules: [
        { id: 'a', priority: 100, match: { deviceId: '21' }, action: { wanId: 'wan1' } },
        { id: 'b', priority: 100, match: { deviceId: '21' }, action: { wanId: 'wan2' } },
      ],
    });
    assert.equal(conflict.status, 422);
    assert.equal(conflict.json.error, 'VALIDATION_FAILED');
    assert.equal(conflict.json.applied, false);
    assert.ok(conflict.json.conflicts.some((c) => c.kind === 'SAME_PRIORITY_CONTRADICTION' && /متناقض/.test(c.messageFa)));
    assert.ok(conflict.json.errors.every((e) => e.messageFa));
    const unknown = await call('POST', '/api/control/policy/validate', 'operator', {
      rules: [{ id: 'x', match: { deviceId: '99' }, action: { wanId: 'wan9' } }],
    });
    assert.equal(unknown.status, 422);
    assert.ok(unknown.json.errors.some((e) => e.code === 'UNKNOWN_DEVICE'));
    assert.ok(unknown.json.errors.some((e) => e.code === 'UNKNOWN_WAN'));
    const notArray = await call('POST', '/api/control/policy/validate', 'operator', { rules: {} });
    assert.equal(notArray.status, 400);
    assert.match(notArray.json.messageFa, /فهرست/);
    assert.ok(calls.every((op) => op === 'status'), `guest ops: ${calls}`);
  });
});

test('policy preview: diff + rollback plan against active config, revision conflict, dry run', async () => {
  await withServer(async (call, calls) => {
    const stale = await call('POST', '/api/control/policy/preview', 'operator', { rules: [], revision: 4 });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.error, 'REVISION_CONFLICT');
    assert.equal(stale.json.currentRevision, 5);
    assert.match(stale.json.messageFa, /نسخه/);

    const r = await call('POST', '/api/control/policy/preview', 'operator', {
      revision: 5,
      rules: [
        { id: 'tv-vpn', priority: 50, match: { deviceId: '22', protocol: 'tcp', port: 443 }, action: { vpnId: 'vpn1' } },
        { id: 'rule-1', priority: 100, match: { deviceId: '21' }, action: { wanId: 'wan2' } },
      ],
    });
    assert.equal(r.status, 200, JSON.stringify(r.json.errors));
    assert.equal(r.json.applied, false);
    assert.equal(r.json.dryRun, true);
    assert.deepEqual(r.json.diff.added, ['tv-vpn']);
    assert.deepEqual(r.json.diff.changed.map((c) => c.id), ['rule-1']);
    // Rollback restores the exact current (active-config) rule set.
    assert.equal(r.json.currentRules.length, 1);
    assert.equal(r.json.currentRules[0].action.wanId, 'wan1');
    assert.deepEqual(
      r.json.rollbackPlan.restore.map((x) => [x.id, x.action.wanId]),
      [['rule-1', 'wan1']],
    );
    assert.ok(r.json.rollbackPlan.steps.some((s) => s.action === 'remove-rule' && s.ruleId === 'tv-vpn'));
    assert.ok(r.json.rollbackPlan.steps.some((s) => s.action === 'restore-rule' && s.ruleId === 'rule-1'));
    assert.equal(r.json.rollbackPlan.applied, false);
    assert.match(r.json.noteFa, /Rollback/);
    // Dry run only: the guest saw status reads, never an apply.
    assert.ok(calls.length > 0 && calls.every((op) => op === 'status'), `guest ops: ${calls}`);
  });
});

test('traffic persistence: same ledger as accounting, survives restart, preview does not mutate it', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-control-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const options = { ledgerPath: path.join(dir, 'ledger.json'), ledgerCountInitial: true };
  let seq;
  await withServer(async (call) => {
    const rec = await call('POST', '/api/accounting/record', 'admin', {
      deviceId: 'd21', counters: { down4: 400, up4: 40, down6: 100, up6: 10 }, sampleId: 's1',
    });
    assert.equal(rec.status, 200, JSON.stringify(rec.json));
    const traffic = await call('GET', '/api/control/traffic', 'viewer');
    assert.equal(traffic.json.provenance, 'persistent-ledger');
    const laptop = traffic.json.devices.find((d) => d.id === 21);
    assert.equal(laptop.usage.today.totalBytes, 550);
    assert.equal(traffic.json.totals.usage.today.totalBytes, 550); // counted once
    seq = traffic.json.ledger.seq;
    const preview = await call('POST', '/api/control/policy/preview', 'operator', { rules: [], revision: 5 });
    assert.equal(preview.status, 200);
    const again = await call('GET', '/api/control/traffic', 'viewer');
    assert.equal(again.json.ledger.seq, seq, 'preview must not record traffic');
    assert.equal(again.json.totals.usage.today.totalBytes, 550, 're-read must not double-count');
  }, { options });
  // Restart on the same ledger file: usage and seq are still there.
  await withServer(async (call) => {
    const traffic = await call('GET', '/api/control/traffic', 'viewer');
    assert.equal(traffic.json.ledger.seq, seq);
    assert.equal(traffic.json.devices.find((d) => d.id === 21).usage.today.totalBytes, 550);
    assert.equal(traffic.json.accounting.persistence, 'persistent-file');
    assert.equal(traffic.json.accounting.resetsOnRestart, false);
  }, { options });
});

test('disconnect-ish: backend down is 503 FA for all control endpoints, no fabricated data', async () => {
  await withServer(async (call) => {
    for (const [method, p, role, body] of [
      ['GET', '/api/control/internet', 'viewer', undefined],
      ['GET', '/api/control/traffic', 'viewer', undefined],
      ['POST', '/api/control/policy/preview', 'operator', { rules: [] }],
      ['POST', '/api/control/policy/validate', 'operator', { rules: [] }],
    ]) {
      const r = await call(method, p, role, body);
      assert.equal(r.status, 503, p);
      assert.equal(r.json.error, 'ACTIVE_CONFIG_UNAVAILABLE');
      assert.match(r.json.messageFa, /پیکربندی فعال/);
      assert.equal(r.json.wans, undefined);
      assert.equal(r.json.devices, undefined);
    }
  }, { guestDown: true });
});

test('panel wiring: control-view asset served, loaded before panel.js, control tab present', async () => {
  await withServer(async (call) => {
    const asset = await call('GET', '/control-view.js', null);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type'), /text\/javascript/);
    assert.match(asset.text, /HomeNetControl/);
  });
  const html = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8');
  assert.ok(html.indexOf('/control-view.js') > -1
    && html.indexOf('/control-view.js') < html.indexOf('/panel.js'));
  const panel = fs.readFileSync(path.join(__dirname, 'panel.js'), 'utf8');
  for (const needle of ["control:['مرکز کنترل'", 'HomeNetControl', "api('control/internet')",
    "api('control/traffic')", "api('control/policy/preview'"]) {
    assert.ok(panel.includes(needle), needle);
  }
});
