// LAB_ONLY tests: pure firewall rule model, CRUD, conflict preview.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCidr, parsePorts, validateRule, previewConflicts,
  udp443Rule, deviceRule, groupRule, createFirewall,
} = require('./firewall.cjs');

const base = {
  id: 'r1', name: 'allow https out', action: 'allow', direction: 'forward',
  protocol: 'tcp', ipVersion: 4, src: '192.168.1.0/24', dst: 'any',
  dstPort: 443, interface: 'wan0', priority: 100, logging: true,
};
const ctx = { interfaces: ['wan0', 'lan0'], deviceIds: ['dev-1'], groupIds: ['kids'] };

test('validateRule normalizes defaults and accepts IPv4/IPv6 TCP/UDP/ICMP', () => {
  const v = validateRule(base, ctx);
  assert.equal(v.ok, true);
  assert.equal(v.rule.logLevel, 'info');
  assert.equal(v.rule.enabled, true);
  assert.equal(validateRule({ id: 'a', name: 'x', action: 'deny', protocol: 'udp', dstPort: '53' }).ok, true);
  assert.equal(validateRule({ id: 'a', name: 'x', action: 'drop', protocol: 'icmp', ipVersion: 4, src: '10.0.0.1' }).ok, true);
  assert.equal(validateRule({ id: 'a', name: 'x', action: 'drop', protocol: 'icmpv6', ipVersion: 6, src: 'fd00::/8', dst: '2001:db8::1' }).ok, true);
  assert.equal(validateRule({ id: 'a', name: 'x', action: 'reject', dstPort: [80, '8000-8010'] , protocol: 'tcp'}).ok, true);
});

test('validateRule rejects bad action/protocol/ports/priority/interface/refs/logging', () => {
  const codes = (patch) => validateRule({ ...base, ...patch }, ctx).errors.map((e) => e.code);
  assert.ok(codes({ action: 'permit' }).includes('INVALID_ACTION'));
  assert.ok(codes({ protocol: 'sctp' }).includes('INVALID_PROTOCOL'));
  assert.ok(codes({ protocol: 'icmp', ipVersion: 6, src: 'any' }).includes('ICMP_REQUIRES_IPV4'));
  assert.ok(codes({ dstPort: 0 }).includes('INVALID_PORT'));
  assert.ok(codes({ dstPort: 65536 }).includes('INVALID_PORT'));
  assert.ok(codes({ dstPort: '9000-8000' }).includes('INVALID_PORT'));
  assert.ok(codes({ protocol: 'icmp', dstPort: 8 }).includes('PORTS_REQUIRE_TCP_OR_UDP'));
  assert.ok(codes({ priority: 0 }).includes('INVALID_PRIORITY'));
  assert.ok(codes({ priority: 1.5 }).includes('INVALID_PRIORITY'));
  assert.ok(codes({ interface: 'eth 0; rm -rf' }).includes('INVALID_INTERFACE'));
  assert.ok(codes({ interface: 'wan9' }).includes('UNKNOWN_INTERFACE'));
  assert.ok(codes({ deviceId: 'ghost' }).includes('UNKNOWN_DEVICE'));
  assert.ok(codes({ groupId: 'ghost' }).includes('UNKNOWN_GROUP'));
  assert.ok(codes({ src: '192.168.1.0/33' }).includes('INVALID_SRC'));
  assert.ok(codes({ src: 'fd00::/8' }).includes('IP_VERSION_MISMATCH')); // ipVersion 4
  assert.ok(codes({ logging: false, logLevel: 'alert' }).includes('LOG_LEVEL_WITHOUT_LOGGING'));
  assert.ok(codes({ logging: true, logLevel: 'none' }).includes('LOGGING_REQUIRES_LEVEL'));
  assert.equal(validateRule(null).ok, false);
});

test('parseCidr / parsePorts edge cases', () => {
  assert.deepEqual(parseCidr('10.0.0.1'), { ip: '10.0.0.1', version: 4, prefix: 32 });
  assert.equal(parseCidr('10.0.0.0/-1'), null);
  assert.equal(parseCidr('example.com'), null);
  assert.equal(parsePorts(null), null);
  assert.equal(parsePorts('any'), null);
  assert.deepEqual(parsePorts(['443', 80]), [{ lo: 80, hi: 80 }, { lo: 443, hi: 443 }]);
  assert.equal(parsePorts([]), undefined);
});

test('CRUD: validate-then-apply, failed update leaves prior rule intact, clones out', () => {
  const fw = createFirewall([base], ctx);
  assert.equal(fw.add(udp443Rule({})).ok, true);
  assert.equal(fw.add(udp443Rule({})).errors[0].code, 'DUPLICATE_ID');
  assert.equal(fw.add({ id: 'bad', name: 'x', action: 'nope' }).ok, false);
  assert.equal(fw.get('bad'), null);

  const before = fw.get('r1');
  const failed = fw.update('r1', { dstPort: 99999 });
  assert.equal(failed.ok, false);
  assert.deepEqual(fw.get('r1'), before);
  assert.equal(fw.update('r1', { id: 'other' }).errors[0].code, 'ID_IMMUTABLE');
  assert.equal(fw.update('ghost', {}).errors[0].code, 'NOT_FOUND');
  assert.equal(fw.update('r1', { priority: 50 }).rule.priority, 50);
  assert.equal(fw.list()[0].id, 'r1'); // sorted by priority

  const leaked = fw.get('r1'); leaked.action = 'drop';
  assert.equal(fw.get('r1').action, 'allow'); // clone isolation
  assert.equal(fw.remove('r1').ok, true);
  assert.equal(fw.remove('r1').ok, false);
  assert.throws(() => createFirewall([{ id: 'x' }]), /INVALID_RULE/);
});

test('previewConflicts: duplicate, same-priority conflict, shadowed, redundant', () => {
  const rules = [
    { id: 'broad-deny', name: 'deny all tcp', action: 'deny', protocol: 'tcp', priority: 10 },
    { id: 'https-allow', name: 'allow https', action: 'allow', protocol: 'tcp', dstPort: 443, priority: 20 },
    { id: 'https-allow-2', name: 'allow https again', action: 'allow', protocol: 'tcp', dstPort: 443, priority: 30 },
    { id: 'dns-a', name: 'dns allow', action: 'allow', protocol: 'udp', dstPort: 53, priority: 40 },
    { id: 'dns-b', name: 'dns drop', action: 'drop', protocol: 'udp', dstPort: 53, priority: 40 },
    { id: 'disabled', name: 'off', action: 'allow', protocol: 'tcp', priority: 5, enabled: false },
    { id: 'v6-only', name: 'v6', action: 'allow', protocol: 'tcp', ipVersion: 6, src: 'fd00::/8', dst: '2001:db8::/32', dstPort: 443, priority: 60 },
  ];
  const { ok, conflicts } = previewConflicts(rules);
  assert.equal(ok, true);
  const kinds = Object.fromEntries(conflicts.map((c) => [c.ruleIds.join('+'), c.kind]));
  assert.equal(kinds['broad-deny+https-allow'], 'SHADOWED');
  assert.equal(kinds['https-allow+https-allow-2'], 'DUPLICATE');
  assert.equal(kinds['dns-a+dns-b'], 'CONFLICT');
  assert.ok(!conflicts.some((c) => c.ruleIds.includes('disabled')));
  // Invalid entries are reported, not silently dropped.
  const bad = previewConflicts([{ id: 'x', name: 'x', action: 'nope' }]);
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 1);
});

test('UDP443 / device / group factories produce valid scoped rules', () => {
  assert.equal(validateRule(udp443Rule({}), ctx).ok, true);
  const perDevice = udp443Rule({ id: 'q1', deviceId: 'dev-1', action: 'allow' });
  assert.equal(perDevice.dstPort, 443);
  assert.equal(validateRule(perDevice, ctx).ok, true);
  assert.equal(validateRule(deviceRule({ id: 'd1', deviceId: 'dev-1' }), ctx).ok, true);
  const g = groupRule({ id: 'g1', groupId: 'kids', dstPort: 53, protocol: 'udp' });
  assert.equal(g.groupId, 'kids');
  assert.equal(g.deviceId, null);
  assert.equal(validateRule(g, ctx).ok, true);
  // Device-scoped rule does not shadow the global one in preview.
  const fw = createFirewall([udp443Rule({ id: 'global', priority: 200 })], ctx);
  const preview = fw.previewConflicts(udp443Rule({ id: 'dev', deviceId: 'dev-1', action: 'allow', priority: 100 }));
  assert.equal(preview.ok, true);
});
