'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('./catalog.cjs');
const fixtures = require('./mock-fixtures.cjs');
const mock = require('./mock.cjs');
const {D5HAdapter} = require('./adapter.cjs');

test('every fixture and catalog entry is synthetic and not live-approved', () => {
  assert.deepEqual(Object.keys(fixtures).sort(), Object.keys(catalog).sort());
  for (const [id, fixture] of Object.entries(fixtures)) {
    assert.equal(fixture.synthetic, true, id);
    assert.equal(fixture.liveApproved, false, id);
    assert.equal(fixture.evidence, 'reports/d5h/webui-readonly-2026-12-25.md', id);
    assert.equal(catalog[id].liveApproved, false, id);
  }
});

test('fixtures match 2026-12-25 observations: NSA N78 + B3/B7, Multi-APN, Wi-Fi 6, ccmni1/br-lan', () => {
  assert.equal(fixtures.cellular.data.WorkMode, 'NSA');
  assert.deepEqual(fixtures.lockBand.data.lockBand, {'5G': ['N78'], '4G': ['B3', 'B7']});
  assert.deepEqual(fixtures.bands.data.lockBand, {'5G': ['N78'], '4G': ['B3', 'B7']});
  const profiles = fixtures.apn.data.profiles;
  assert.equal(profiles.length, 4);
  assert.deepEqual(profiles.map(p => p.classId), [0, 1, 7, 8]);
  assert.deepEqual(profiles.map(p => p.vlanId), [0, 0, 1, 1]);
  assert.deepEqual(profiles.map(p => p.ipType), ['IPv4v6', 'IP', 'IP', 'IP']);
  assert.deepEqual(profiles.map(p => p.lanAccessMode), ['nat', 'tr069', 'nat', 'nat']);
  assert.deepEqual(profiles.filter(p => p.enabled).map(p => p.classId), [8]);
  assert.equal(fixtures.wifi.data.wifi6, true);
  assert.deepEqual(fixtures.wifi.data.radios.map(r => [r.band, r.channel, r.bandwidth, r.rateMbps]),
    [['5GHz', 48, 'HT80', 2401], ['2.4GHz', 11, 'HT20', 573]]);
  assert.ok(fixtures.wifi.data.radios.every(r => r.mode.includes('ax') && r.enabled));
  assert.deepEqual(fixtures.routes.data.interfaces, ['ccmni1', 'br-lan']);
  assert.equal(fixtures.dhcp.data.enabled, true);
  assert.equal(fixtures.dhcp.data.leaseTimeSeconds, 86400);
});

test('fixtures contain no real identifiers or secrets', () => {
  const text = JSON.stringify(fixtures);
  assert.doesNotMatch(text, /IMEI|IMSI|MSISDN|SerialNumber|CellId|MAC|password|passwd|cookie/i);
  assert.doesNotMatch(text, /\b(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\b/); // no MAC-shaped value
  for (const ip of text.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) || [])
    assert.match(ip, /^(192\.0\.2\.|198\.51\.100\.|0\.0\.0\.0$)/, ip); // documentation prefixes only
  assert.match(fixtures.wifi.data.radios[0].ssid, /^SYNTHETIC-/);
  assert.ok(fixtures.apn.data.profiles.every(p => p.apn.endsWith('.example')));
});

test('mock transport serves fixtures but adapter keeps unknown-schema reads blocked/null', async () => {
  const a = new D5HAdapter({transport: mock});
  await a.authenticate({username: 'synthetic', password: 'synthetic'});
  await a.discover();
  assert.deepEqual(await a.read('cellular'), {workMode: 'NSA'});
  assert.deepEqual(await a.read('signal'), {rsrp: -102, sinr: 17});
  assert.equal(await a.read('wifi'), null);
  assert.equal(await a.read('dhcp'), null);
  for (const id of ['apn', 'routes', 'lockBand', 'logs', 'backup'])
    await assert.rejects(a.read(id), {code: 'BLOCKED'}, id);
  const snapshot = await a.snapshot();
  assert.equal(snapshot.source, 'd5h-mock');
  assert.equal(snapshot.applied, false);
  assert.doesNotMatch(JSON.stringify(snapshot), /synthetic-session|SYNTHETIC-D5H|192\.0\.2|198\.51\.100/);
});
