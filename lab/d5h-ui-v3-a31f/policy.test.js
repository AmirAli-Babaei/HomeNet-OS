// LAB_ONLY. Each case uses a fresh in-memory fixture and discards it afterwards.
'use strict';
const test = require('node:test');
const a = require('node:assert/strict');
const { initial, modes } = require('./sample.js');
const { decide, status, advance, propose } = require('./policy.js');
const device = (s, id) => s.devices.find(x => x.id === id);
const route = (s, id, fields) => decide(s, { device: id, ...fields });
const pin = ({ wan, tunnel, generation }) => ({ wan, tunnel, generation });
const cellular = s => {
  s.cellAllowed = true;
  device(s, 'desktop').cell = true;
};

test('N038 separate status values, PPP before Internet, tunnel independent', () => {
  const l = initial().links.DSL;
  for (const [patch, expected] of [
    [{}, 'HEALTHY'], [{ enabled: false }, 'DISABLED'], [{ carrier: false }, 'DOWN'],
    [{ ppp: false, internet: true }, 'CONNECTING'], [{ gateway: false }, 'DOWN'],
    [{ internet: null }, 'UNKNOWN'], [{ internet: false }, 'DOWN'], [{ quota: 0 }, 'QUOTA_EXHAUSTED'],
    [{ stable: 29 }, 'RECOVERING'], [{ dns: false }, 'DEGRADED'], [{ tunnel: false }, 'HEALTHY'],
    [{ rtt: 150 }, 'DEGRADED'], [{ jitter: 30 }, 'DEGRADED'], [{ loss: 2 }, 'DEGRADED']
  ]) a.equal(status({ ...l, ...patch }), expected);
});

test('C14 C15 N039 quorum, interrupted recovery and inclusive 30 seconds', () => {
  const s = initial();
  const l = s.links.DSL;
  const step = (count, time) => {
    s.now = time;
    s.links.DSL = advance(s.links.DSL, count, time);
    return status(s.links.DSL, s.now);
  };
  a.deepEqual([2, 1, 0, 1].map((n, i) => step(n, i)), ['HEALTHY', 'DEGRADED', 'DEGRADED', 'DOWN']);
  a.equal(l.internet, true);
  for (let t = 4; t <= 10; t++) a.equal(step(3, t), 'RECOVERING');
  a.equal(step(1, 11), 'DOWN');
  for (let t = 12; t <= 41; t++) {
    a.equal(step(2, t), 'RECOVERING');
    a.equal(route(s, 'phone').decision, 'DENY');
  }
  a.equal(step(2, 42), 'HEALTHY');
  a.equal(s.links.DSL.stable, 30);
  a.equal(s.links.DSL.lastOK, 42);
  a.equal(route(s, 'phone').wan, 'DSL');
  a.throws(() => step(2, 42), TypeError);
  s.links.DSL.ppp = false;
  a.equal(step(3, 43), 'CONNECTING');
  s.links.DSL.ppp = true;
  s.links.DSL.recovery = 0;
  for (let i = 44; i < 48; i++) a.equal(step(3, i), 'RECOVERING');
  a.equal(step(3, 48), 'HEALTHY');
});

test('C01 C02 C03 N042 strict vs limited backup, retained session and generation change', () => {
  const s = initial();
  for (const ip of ['v4', 'v6']) a.equal(route(s, 'phone', { ip }).wan, 'DSL');
  s.links.DSL.ppp = false;
  const blocked = route(s, 'phone');
  a.equal(blocked.decision, 'DENY');
  a.equal(blocked.rejected.length, 3);
  a.match(blocked.rejected.find(x => x.wan === 'DSL').reasons[0], /PPP/);
  a.equal(route(s, 'phone', { destination: 'printer' }).decision, 'LOCAL');
  const d = device(s, 'phone');
  Object.assign(d, { mode: 'PREFERRED', cell: true, allowed: Object.keys(s.links) });
  s.cellAllowed = true;
  const previous = pin(route(s, 'phone'));
  a.equal(previous.wan, 'FIBER');
  s.links.FIBER.internet = false;
  a.equal(route(s, 'phone', { previous }).session, 'INTERRUPTED');
  s.links.FIBER.internet = s.links.DSL.ppp = true;
  a.equal(route(s, 'phone', { previous }).session, 'STICKY');
  a.equal(route(s, 'phone').wan, 'DSL');
  s.generation++;
  a.equal(route(s, 'phone', { previous }).session, 'RECONNECT');
  a.equal(route(s, 'phone', { previous }).wan, 'DSL');
});

test('C04 C05 C06 label ranking, degraded path, unknown label and hard constraints', () => {
  const s = initial();
  a.equal(route(s, 'desktop', { app: 'download' }).wan, 'FIBER');
  a.equal(route(s, 'desktop', { app: 'game' }).wan, 'DSL');
  s.links.DSL.loss = 3;
  a.equal(route(s, 'desktop', { app: 'game' }).wan, 'FIBER');
  a.equal(route(s, 'phone', { app: 'download' }).wan, 'DSL');
  a.match(route(s, 'phone', { app: 'unknown' }).reason, /نامعلوم/);
  s.groups.home.allowed = ['FIBER'];
  a.equal(route(s, 'phone', { app: 'unknown' }).decision, 'DENY');
});

test('C07 C08 equal, weighted, dynamic distributions within best priority tier', () => {
  const s = initial();
  cellular(s);
  for (const [mode, low, high] of [['EQUAL', 470, 530], ['WEIGHTED', 720, 780], ['DYNAMIC', 955, 1000]]) {
    device(s, 'desktop').mode = mode;
    let count = 0;
    for (let i = 0; i < 1000; i++) {
      const { wan } = route(s, 'desktop', { flow: 'p-' + i });
      a.ok(['FIBER', 'DSL'].includes(wan));
      count += Number(wan === 'FIBER');
    }
    a.ok(count >= low && count <= high, mode + ' ' + count);
    s.links.FIBER.priority = 2;
    a.equal(route(s, 'desktop').wan, 'DSL');
    s.links.FIBER.priority = 1;
  }
});

test('Each remaining selector distinguishes its score or preference', () => {
  const s = initial();
  const d = device(s, 'desktop');
  cellular(s);
  d.preferred = 'DSL';
  d.backup = 'FIBER';
  s.links.FIBER.loss = 1;
  s.links.FIBER.util = 60;
  s.links.DSL.priority = 2;
  s.links.CELLULAR.priority = 0;
  const expected = {
    SINGLE: 'DSL', STRICT: 'DSL', PREFERRED: 'DSL', PRIORITY: 'CELLULAR', LATENCY: 'DSL',
    LOSS: 'CELLULAR', UTILIZATION: 'CELLULAR', COST: 'DSL', GAMING: 'DSL',
    DOWNLOAD: 'FIBER', STREAMING: 'CELLULAR', EMERGENCY: 'FIBER'
  };
  a.equal(Object.keys(expected).length + 3, modes.length);
  for (const [mode, wan] of Object.entries(expected)) {
    d.mode = mode;
    a.equal(route(s, 'desktop').wan, wan, mode);
  }
  s.links.DSL.carrier = s.links.FIBER.carrier = false;
  a.equal(route(s, 'desktop').wan, 'CELLULAR');
});

test('C19 C20 C21 C22 C27 tunnel outage, DNS, IPv6, permitted WAN and local isolation', () => {
  const s = initial();
  device(s, 'desktop').vpn = 'T2';
  const t = s.tunnels[0];
  const previous = pin(route(s, 'tv'));
  a.equal(previous.tunnel, 'T1');
  for (const field of ['dns', 'up', 'v6']) {
    t[field] = false;
    const b = route(s, 'tv', { ip: 'v6', previous });
    a.deepEqual([b.wan, b.tunnel, b.dns, b.session], [null, null, 'BLOCKED', 'INTERRUPTED']);
    a.equal(route(s, 'tv', { destination: 'printer' }).decision, 'LOCAL');
    a.equal(route(s, 'phone').tunnel, null);
    a.equal(route(s, 'desktop').dns, 'T2');
    t[field] = true;
  }
  for (const destination of ['admin', 'printer']) a.equal(route(s, 'guest', { destination }).decision, 'DENY');
  a.equal(route(s, 'tv', { destination: 'admin' }).decision, 'DENY');
  cellular(s);
  Object.assign(device(s, 'tv'), { cell: true, allowed: Object.keys(s.links) });
  s.links.FIBER.tunnel = false;
  a.equal(route(s, 'tv').decision, 'DENY');
  s.links.FIBER.carrier = false;
  a.equal(route(s, 'tv').decision, 'DENY');
});

test('N081 N082 specific, group failover, preferred direct and private destination', () => {
  const s = initial();
  const d = device(s, 'tv');
  const [a1, a2] = s.tunnels;
  a1.up = false;
  d.vpn = 'GROUP';
  a.equal(route(s, 'tv').decision, 'DENY');
  a2.group = a1.group;
  a.equal(route(s, 'tv').tunnel, 'T2');
  d.vpn = 'T1';
  a.equal(route(s, 'tv').decision, 'DENY');
  d.vpn = 'PREFERRED';
  a.equal(route(s, 'tv').tunnel, 'T2');
  a2.up = false;
  a.equal(route(s, 'tv').decision, 'ALLOW');
  a.equal(route(s, 'tv').tunnel, null);
  a.equal(route(s, 'tv', { destination: 'private' }).decision, 'DENY');
  a1.up = true;
  d.vpn = 'AUTO';
  a.equal(route(s, 'tv', { destination: 'private' }).tunnel, 'T1');
  s.links.DSL.dns = s.links.FIBER.dns = false;
  a.equal(route(s, 'tv').decision, 'DENY');
  a.equal(route(s, 'phone').dns, 'BLOCKED');
});

test('C23 C24 C25 quota, permission, counters and clock override previous path', () => {
  for (const revoke of [
    s => s.cellAllowed = false, s => s.groups.home.cell = false, s => device(s, 'desktop').cell = false,
    s => s.links.CELLULAR.quota = 0, s => s.counterOK = false, s => s.clockOK = false,
    s => device(s, 'desktop').daily = 0, s => device(s, 'desktop').monthly = 0
  ]) {
    const s = initial();
    cellular(s);
    s.links.FIBER.carrier = s.links.DSL.carrier = false;
    const previous = pin(route(s, 'desktop'));
    a.equal(previous.wan, 'CELLULAR');
    revoke(s);
    const before = structuredClone(s);
    const out = route(s, 'desktop', { previous });
    a.deepEqual([out.wan, out.down, out.up, out.session, out.applied], [null, 0, 0, 'INTERRUPTED', false]);
    a.deepEqual(s, before);
  }
});

test('C26 N032 conflict rejected, last good state preserved, successful snapshot isolated', () => {
  const s = initial();
  const candidate = structuredClone(s);
  candidate.groups.home.vpn = 'REQUIRED';
  const failed = propose(s, candidate);
  a.equal(failed.ok, false);
  a.equal(failed.state, s);
  a.equal(route(candidate, 'phone').decision, 'DENY');
  a.equal(route(failed.state, 'phone').wan, 'DSL');
  device(candidate, 'phone').vpn = 'AUTO';
  const accepted = propose(s, candidate);
  a.equal(accepted.ok, true);
  candidate.groups.home.vpn = 'DIRECT';
  a.equal(route(accepted.state, 'phone').tunnel, 'T2');
  a.equal(accepted.state.generation, s.generation + 1);
  a.equal(accepted.applied, false);
  a.equal(propose(s, candidate).ok, false);
  a.equal(propose(s, null).ok, false);
});

test('C28 N034 unknown identity, overnight interval, explicit block and IPv6 opt-out', () => {
  const s = initial();
  for (const destination of ['admin', 'printer', 'internet']) {
    a.equal(route(s, 'new', { destination }).policy, 'QUARANTINE');
    a.equal(route(s, 'new', { destination }).decision, 'DENY');
  }
  Object.assign(device(s, 'phone'), { start: 22, end: 6 });
  for (const h of [21, 22, 23, 0, 5, 6]) {
    s.hour = h;
    a.equal(route(s, 'phone').decision, (h === 21 || h === 6) ? 'DENY' : 'ALLOW');
  }
  a.equal(route(s, 'desktop', { destination: 'blocked' }).decision, 'DENY');
  a.equal(route(s, 'iot', { ip: 'v6' }).decision, 'DENY');
});

test('Invalid fields never produce a route or replace the last valid model', () => {
  const s = initial();
  for (const bad of [false, null, [], {}, { device: 'phone', app: 'guess' },
    { device: 'phone', ip: 6 }, { device: 'phone', previous: {} }, { device: 'phone', typo: true }]) {
    a.throws(() => decide(s, bad), TypeError);
  }
  for (const mutate of [
    x => x.devices.push(x.devices[0]), x => x.links.DSL.loss = Infinity, x => x.links.DSL.weight = 0,
    x => x.groups.home.vpn = 'invalid', x => x.devices[0].allowed = ['DSL', 'DSL'],
    x => x.devices[0].vpn = 'constructor', x => x.clockOK = 'yes', x => x.hour = 24
  ]) {
    const bad = initial();
    mutate(bad);
    a.equal(propose(s, bad).ok, false);
    a.throws(() => route(bad, 'phone'), TypeError);
  }
  for (const n of [-1, 0.1, null, '2', 4]) a.throws(() => advance(s.links.FIBER, n, 0), TypeError);
});

test('N040 quality deadband retains only eligible fresh-flow incumbents', () => {
  const s = initial();
  const l = s.links.FIBER;
  for (const mode of ['GAMING', 'LATENCY']) {
    device(s, 'console').mode = mode;
    Object.assign(l, { jitter: 1, rtt: 17, loss: 0 });
    const pick = () => route(s, 'console', { incumbent: 'FIBER' }).wan;
    a.equal(route(s, 'console').wan, 'DSL');
    a.equal(pick(), 'FIBER');
    l.rtt = 17.1;
    a.equal(pick(), 'DSL');
    l.rtt = 13;
    l.loss = 100;
    a.equal(pick(), 'DSL');
  }
});

test('Stale/future samples, full utilization and total loss recheck before retention', () => {
  const s = initial();
  const l = s.links.DSL;
  s.now = l.lastOK - 1;
  a.equal(status(l, s.now), 'UNKNOWN');
  a.equal(route(s, 'phone').decision, 'DENY');
  s.now = l.lastOK;
  a.equal(route(s, 'phone').wan, 'DSL');
  l.maxAge = 30;
  for (const [time, expected] of [[99, 'UNKNOWN'], [100, 'HEALTHY'], [130, 'HEALTHY'], [131, 'UNKNOWN']]) {
    s.now = time;
    a.equal(status(l, time), expected);
    a.equal(route(s, 'phone').decision, expected === 'UNKNOWN' ? 'DENY' : 'ALLOW');
  }
  s.now = 120;
  const previous = pin(route(s, 'phone'));
  l.util = 100;
  a.equal(route(s, 'phone').decision, 'DENY');
  a.equal(route(s, 'phone', { previous }).session, 'STICKY');
  l.loss = 100;
  a.equal(route(s, 'phone', { previous }).decision, 'DENY');
  a.equal(status(l, s.now), 'DOWN');
});

test('Accessors, undeclared data, missing fields and incompatible guarantees rejected', () => {
  let touched = false;
  const getter = { get() { touched = true; return true; }, enumerable: true };
  for (const mutate of [
    x => Object.defineProperty(x.links.DSL, 'gateway', getter),
    x => Object.defineProperty(x.devices, 0, getter),
    x => x.devices[0].typo = true, x => x.groups.home[Symbol()] = 42,
    x => delete x.tunnels[0].dns, x => x.devices[1].minUp = 1000,
    x => x.devices[2].rateDown = 9999, x => x.devices[0].burstSeconds = 1.5
  ]) {
    const s = initial();
    mutate(s);
    a.throws(() => route(s, 'phone'), TypeError);
    a.equal(propose(initial(), s).ok, false);
  }
  a.throws(() => decide(initial(), Object.defineProperty({}, 'device', getter)), TypeError);
  a.equal(touched, false);
});

test('Group ceilings, pinned tunnel mismatch and incompatible group cross-product', () => {
  const s = initial();
  Object.assign(s.groups.home, { shared: true, down: 8, up: 1 });
  const flow = route(s, 'phone');
  a.deepEqual([flow.down, flow.up], [8, 1]);
  device(s, 'phone').vpn = 'T2';
  s.groups.home.vpn = 'T1';
  a.equal(propose(initial(), s).ok, false);
  a.equal(route(s, 'phone').decision, 'DENY');
  s.groups.home.vpn = 'GROUP';
  device(s, 'phone').vpnGroup = 'video';
  a.equal(propose(initial(), s).ok, false);
  a.equal(route(s, 'phone').decision, 'DENY');
});

test('C26 REQUIRED tunnel group intersects a pinned tunnel in either direction', () => {
  for (const [deviceVPN, groupVPN] of [['REQUIRED', 'T2'], ['T2', 'REQUIRED']]) {
    const state = initial(), draft = initial();
    const tv = device(draft, 'tv');
    device(draft, 'phone').vpn = 'AUTO';
    tv.vpn = deviceVPN;
    draft.groups.home.vpn = groupVPN;
    draft.tunnels[0].up = false;
    const outcome = propose(state, draft);
    a.equal(outcome.ok, false);
    a.equal(outcome.state, state);
    const previous = { wan: 'FIBER', tunnel: 'T2', generation: draft.generation };
    for (const ip of ['v4', 'v6']) {
      const blocked = route(draft, 'tv', { ip, previous });
      a.deepEqual([blocked.decision, blocked.wan, blocked.tunnel, blocked.dns],
        ['DENY', null, null, 'BLOCKED']);
    }

    // The same dashboard controls may deliberately select the matching tunnel group.
    tv.vpnGroup = 'work';
    tv.priority = draft.links.DSL.priority = 0;
    tv.mode = 'PRIORITY';
    const valid = propose(state, draft);
    a.equal(valid.ok, true);
    const decision = route(valid.state, 'tv', { flow: 'case-1', app: 'default', ip: 'v4',
      destination: 'internet', previous: null });
    a.deepEqual([decision.wan, decision.tunnel, decision.dns], ['DSL', 'T2', 'T2']);
  }
});
