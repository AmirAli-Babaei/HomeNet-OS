// LAB_ONLY tests: DNS policy validation, failover, leak status, safe apply.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateServer, validateDnsConfig, applyDnsConfig, resolveEffectiveDns,
  isBlocked, leakStatus, defaultDnsConfig,
} = require('./dns-policy.cjs');

const ctx = {
  capabilities: { doh: false, dot: false },
  deviceIds: ['dev-1'], groupIds: ['kids'], wanIds: ['wan0'], vpnIds: ['vpn1'],
};
const good = () => ({
  default: { servers: [{ address: '1.1.1.1' }, { address: '2606:4700:4700::1111' }] },
  custom: { servers: [{ address: '9.9.9.9' }] },
  perDevice: { 'dev-1': { servers: [{ address: '8.8.8.8' }] } },
  perGroup: { kids: { servers: [{ address: '1.1.1.3' }] } },
  perWan: { wan0: { servers: [{ address: '8.8.4.4' }] } },
  perVpn: { vpn1: { servers: [{ address: '10.8.0.1' }] } },
  localRules: [{ hostname: 'nas.home.example', ip: '192.168.1.10' }],
  blocking: { enabled: true, categories: ['ads'], allowlist: ['ok.example.com'], denylist: ['bad.example.com'] },
  failover: { enabled: true, maxAttempts: 4 },
});

test('validateDnsConfig accepts full scoped config and normalizes ports', () => {
  const v = validateDnsConfig(good(), ctx);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.equal(v.config.default.servers[0].port, 53);
  assert.equal(v.config.default.servers[0].protocol, 'plain');
  assert.deepEqual(v.config.failover.order,
    ['perDevice', 'perGroup', 'perVpn', 'perWan', 'custom', 'default']);
  assert.equal(validateDnsConfig(defaultDnsConfig(), ctx).ok, true);
});

test('DoH/DoT are capability-gated and strictly validated', () => {
  assert.equal(validateServer({ address: 'https://dns.example.com/dns-query', protocol: 'doh' }).errors[0].code,
    'DOH_NOT_SUPPORTED');
  assert.equal(validateServer({ address: '1.1.1.1', protocol: 'dot', hostname: 'one.one.one.one' }).errors[0].code,
    'DOT_NOT_SUPPORTED');
  const caps = { doh: true, dot: true };
  assert.equal(validateServer({ address: 'https://dns.example.com/dns-query', protocol: 'doh' }, caps).ok, true);
  assert.equal(validateServer({ address: 'http://dns.example.com/dns-query', protocol: 'doh' }, caps).ok, false);
  assert.ok(validateServer({ address: 'https://user:pass@dns.example.com/dns-query', protocol: 'doh' }, caps)
    .errors.some((e) => e.code === 'URL_CREDENTIALS_FORBIDDEN'));
  assert.ok(validateServer({ address: '1.1.1.1', protocol: 'dot' }, caps)
    .errors.some((e) => e.code === 'DOT_REQUIRES_HOSTNAME'));
  assert.equal(validateServer({ address: '1.1.1.1', protocol: 'dot', hostname: 'one.one.one.one' }, caps).server.port, 853);
  assert.ok(validateServer({ address: 'dns.example.com', protocol: 'plain' }, caps)
    .errors.some((e) => e.code === 'INVALID_IP'));
  assert.ok(validateServer({ address: '1.1.1.1', protocol: 'dns-over-foo' }, caps)
    .errors.some((e) => e.code === 'INVALID_PROTOCOL'));
});

test('validation catches duplicates, unknown refs, conflicts, bad local/blocking rules', () => {
  const codes = (mutate) => {
    const c = good(); mutate(c);
    return validateDnsConfig(c, ctx).errors.map((e) => e.code);
  };
  assert.ok(codes((c) => { c.default.servers.push({ address: '1.1.1.1' }); }).includes('DUPLICATE_SERVER'));
  assert.ok(codes((c) => { c.perDevice.ghost = { servers: [{ address: '1.2.3.4' }] }; }).includes('UNKNOWN_REFERENCE'));
  assert.ok(codes((c) => { c.perWan.wan9 = { servers: [{ address: '1.2.3.4' }] }; }).includes('UNKNOWN_REFERENCE'));
  assert.ok(codes((c) => { c.localRules.push({ hostname: 'nas.home.example', ip: '192.168.1.11' }); })
    .includes('CONFLICTING_LOCAL_RULE'));
  assert.ok(codes((c) => { c.localRules.push({ hostname: 'nas.home.example', ip: '192.168.1.10' }); })
    .includes('DUPLICATE_LOCAL_RULE'));
  assert.ok(codes((c) => { c.localRules.push({ hostname: 'not a host', ip: '999.1.1.1' }); }).includes('INVALID_HOSTNAME'));
  assert.ok(codes((c) => { c.blocking.allowlist.push('bad.example.com'); }).includes('ALLOW_DENY_CONFLICT'));
  assert.ok(codes((c) => { c.blocking.denylist.push('nas.home.example'); }).includes('LOCAL_RULE_DENYLISTED'));
  assert.ok(codes((c) => { c.failover.order = ['custom']; }).includes('FAILOVER_MUST_END_AT_DEFAULT'));
  assert.ok(codes((c) => { c.default = { servers: [] }; }).includes('SERVERS_REQUIRED'));
  assert.equal(validateDnsConfig(null, ctx).ok, false);
});

test('applyDnsConfig: invalid next config cannot corrupt prior config', () => {
  const current = validateDnsConfig(good(), ctx).config;
  const snapshot = structuredClone(current);
  const bad = good(); bad.default.servers = [{ address: 'not-an-ip' }];
  const rejected = applyDnsConfig(current, bad, ctx);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.config, current); // same reference, untouched
  assert.deepEqual(current, snapshot);

  const next = good(); next.custom.servers = [{ address: '94.140.14.14' }];
  const applied = applyDnsConfig(current, next, ctx);
  assert.equal(applied.ok, true);
  assert.equal(applied.changed, true);
  assert.equal(applied.config.custom.servers[0].address, '94.140.14.14');
  assert.deepEqual(current, snapshot); // inputs never mutated
  assert.equal(applyDnsConfig(applied.config, next, ctx).changed, false);
});

test('resolveEffectiveDns: device > group > vpn > wan > custom > default, failover chain', () => {
  const config = validateDnsConfig(good(), ctx).config;
  const full = resolveEffectiveDns(config, { deviceId: 'dev-1', groupId: 'kids', wanId: 'wan0', vpnId: 'vpn1' });
  assert.equal(full.ok, true);
  assert.deepEqual(full.chain.map((s) => s.scope), ['perDevice', 'perGroup', 'perVpn', 'perWan']);
  assert.equal(full.sourceScope, 'perDevice');

  const wanOnly = resolveEffectiveDns(config, { wanId: 'wan0' });
  assert.deepEqual(wanOnly.chain.map((s) => s.address), ['8.8.4.4', '9.9.9.9', '1.1.1.1', '2606:4700:4700::1111']);

  const noFailover = structuredClone(config);
  noFailover.failover.enabled = false;
  const single = resolveEffectiveDns(noFailover, { deviceId: 'dev-1', wanId: 'wan0' });
  assert.deepEqual(single.chain.map((s) => s.scope), ['perDevice']);

  const unknownSubject = resolveEffectiveDns(config, { deviceId: 'ghost' });
  assert.equal(unknownSubject.sourceScope, 'custom'); // falls through, never crashes
});

test('blocking: allowlist wins, denylist covers subdomains', () => {
  const config = validateDnsConfig(good(), ctx).config;
  assert.equal(isBlocked(config, 'bad.example.com'), true);
  assert.equal(isBlocked(config, 'ads.bad.example.com'), true);
  assert.equal(isBlocked(config, 'ok.example.com'), false);
  assert.equal(isBlocked(config, 'unrelated.example.org'), false);
  assert.equal(isBlocked(config, 'not a domain'), false);
});

test('leakStatus defaults to UNKNOWN without probe evidence', () => {
  const config = validateDnsConfig(good(), ctx).config;
  assert.equal(leakStatus(config).status, 'UNKNOWN');
  assert.equal(leakStatus(config, { observedResolvers: [], expectedResolvers: ['1.1.1.1'] }).status, 'UNKNOWN');
  assert.equal(leakStatus(config, {
    observedResolvers: ['1.1.1.1'], expectedResolvers: ['1.1.1.1'], at: '2026-12-26T00:00:00Z',
  }).status, 'NO_LEAK_OBSERVED');
  const leak = leakStatus(config, {
    observedResolvers: ['1.1.1.1', '203.0.113.53'], expectedResolvers: ['1.1.1.1'],
  });
  assert.equal(leak.status, 'LEAK_OBSERVED');
  assert.deepEqual(leak.unexpected, ['203.0.113.53']);
});
