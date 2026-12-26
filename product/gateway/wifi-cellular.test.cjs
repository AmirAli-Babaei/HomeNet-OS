// LAB_ONLY tests: WiFi/cellular schema, validation, preview, signal history.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('./wifi-cellular.cjs');

test('wifi defaults are UNKNOWN capability and never operational', () => {
  const d = m.defaultWifiConfig();
  assert.equal(d.capability, 'UNKNOWN');
  assert.equal(d.operational, false);
  assert.equal(d.band, 'UNKNOWN');
  assert.equal(d.channel, 'UNKNOWN');
  assert.equal(d.security, 'UNKNOWN');
  assert.equal(d.guest.enabled, 'UNKNOWN');
  assert.equal(d.bandSteering.mode, 'UNKNOWN');
  assert.equal(m.validateWifiConfig({}).ok, true);
  assert.equal(m.validateWifiConfig({ operational: true }).ok, false);
  assert.ok(m.validateWifiConfig({ capability: 'supported' }).errors
    .some((e) => e.code === 'UNVERIFIED_CAPABILITY'));
});

test('wifi validation: ssid/band/channel/width/security/guest/steering', () => {
  const ok = m.validateWifiConfig({
    enabled: true, ssid: 'HomeNet', hidden: false, band: '5GHz', channel: 36,
    channelWidthMhz: 80, security: 'wpa3-sae',
    guest: { enabled: true, ssid: 'HomeNet-Guest', clientIsolation: true, bandwidthLimitMbps: 20 },
    bandSteering: { enabled: true, mode: 'prefer-5GHz' },
  });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.equal(ok.value.operational, false);

  const bad = [
    [{ enabled: true }, 'SSID_REQUIRED_WHEN_ENABLED'],
    [{ ssid: 'x'.repeat(33) }, 'INVALID_SSID'],
    [{ ssid: 'bad\nssid' }, 'INVALID_SSID'],
    [{ band: '7GHz' }, 'INVALID_BAND'],
    [{ band: '2.4GHz', channel: 36 }, 'CHANNEL_OUT_OF_RANGE_FOR_BAND'],
    [{ channel: 6 }, 'CHANNEL_REQUIRES_KNOWN_BAND'],
    [{ band: '2.4GHz', channelWidthMhz: 80 }, 'WIDTH_TOO_WIDE_FOR_BAND'],
    [{ band: '5GHz', channelWidthMhz: 30 }, 'INVALID_CHANNEL_WIDTH'],
    [{ security: 'wep' }, 'INVALID_SECURITY_MODE'],
    [{ ssid: 'A', guest: { enabled: true, ssid: 'A' } }, 'GUEST_SSID_MUST_DIFFER'],
    [{ guest: { enabled: true } }, 'SSID_REQUIRED_WHEN_ENABLED'],
    [{ bandSteering: { enabled: true, mode: 'off' } }, 'STEERING_ENABLED_BUT_MODE_OFF'],
    [{ password: 'FAKE_PSK_MARKER' }, 'SECRET_NOT_ALLOWED'],
    [{ guest: { psk: 'FAKE_PSK_MARKER' } }, 'SECRET_NOT_ALLOWED'],
  ];
  for (const [input, code] of bad) {
    const r = m.validateWifiConfig(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.ok(r.errors.some((e) => e.code === code), `${code} in ${JSON.stringify(r.errors)}`);
    assert.ok(!JSON.stringify(r).includes('FAKE_PSK_MARKER'));
  }
  assert.equal(m.validateWifiConfig({ band: '6GHz', channel: 'auto', channelWidthMhz: 320 }).ok, true);
});

test('wifi preview is lab-only, will not apply, diffs fields, warns open', () => {
  const p = m.previewWifiConfig(
    { enabled: true, ssid: 'New', band: '2.4GHz', channel: 6, channelWidthMhz: 20, security: 'open' },
    { enabled: true, ssid: 'Old', band: '2.4GHz', channel: 6, channelWidthMhz: 20, security: 'wpa2-psk' },
  );
  assert.equal(p.ok, true);
  assert.equal(p.willApply, false);
  assert.equal(p.operational, false);
  assert.equal(p.capability, 'UNKNOWN');
  assert.deepEqual(p.changedFields, ['ssid', 'security']);
  assert.ok(p.warnings.includes('OPEN_NETWORK_NO_ENCRYPTION'));
  assert.equal(m.previewWifiConfig({ band: 'nope' }).ok, false);
});

test('cellular defaults UNKNOWN; sample validation + metrics ranges', () => {
  const d = m.defaultCellularStatus();
  assert.equal(d.mode, 'UNKNOWN');
  assert.equal(d.rsrpDbm, null);
  assert.equal(d.signalQuality, 'UNKNOWN');
  assert.equal(d.operational, false);
  assert.equal(d.hardwareVerified, false);

  const ok = m.validateCellularSample({
    mode: '5G-NSA', rsrpDbm: -85, rsrqDb: -11, sinrDb: 12, rssiDbm: -65,
    band: 'n78', operator: 'ExampleTel', cellId: 'cell-1',
    source: 'synthetic', sampledAt: '2026-12-26T00:00:00Z',
  });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.equal(ok.value.signalQuality, 'good');
  assert.equal(ok.value.operational, false);

  for (const [input, code] of [
    [{ mode: '6G' }, 'INVALID_CELLULAR_MODE'],
    [{ rsrpDbm: -200 }, 'METRIC_OUT_OF_RANGE'],
    [{ rsrqDb: 0 }, 'METRIC_OUT_OF_RANGE'],
    [{ sinrDb: 99 }, 'METRIC_OUT_OF_RANGE'],
    [{ rssiDbm: 0 }, 'METRIC_OUT_OF_RANGE'],
    [{ band: 'xyz' }, 'INVALID_CELLULAR_BAND'],
    [{ operator: 'bad\nop' }, 'INVALID_OPERATOR'],
    [{ source: 'guessed' }, 'INVALID_SOURCE'],
    [{ operational: true, hardwareVerified: false }, 'UNVERIFIED_HARDWARE_NOT_OPERATIONAL'],
    [{ operational: true, hardwareVerified: true }, 'UNVERIFIED_HARDWARE_NOT_OPERATIONAL'],
    [{ imei: 'FAKE_IMEI_MARKER' }, 'SECRET_NOT_ALLOWED'],
  ]) {
    const r = m.validateCellularSample(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.ok(r.errors.some((e) => e.code === code), code);
    assert.ok(!JSON.stringify(r).includes('FAKE_IMEI_MARKER'));
  }
  for (const mode of m.CELLULAR_MODES) assert.equal(m.validateCellularSample({ mode }).ok, true);
});

test('classifySignal thresholds and UNKNOWN without RSRP', () => {
  assert.equal(m.classifySignal({}), 'UNKNOWN');
  assert.equal(m.classifySignal({ rsrpDbm: -70, sinrDb: 20 }), 'excellent');
  assert.equal(m.classifySignal({ rsrpDbm: -85, sinrDb: 10 }), 'good');
  assert.equal(m.classifySignal({ rsrpDbm: -95, sinrDb: 5 }), 'fair');
  assert.equal(m.classifySignal({ rsrpDbm: -110, sinrDb: 5 }), 'poor');
  assert.equal(m.classifySignal({ rsrpDbm: -70, sinrDb: -5 }), 'good'); // SINR degrades
});

test('cellular preview labels synthetic/unverified, never operational', () => {
  const p = m.previewCellularStatus({ mode: '4G', rsrpDbm: -90, source: 'synthetic' });
  assert.equal(p.ok, true);
  assert.equal(p.operational, false);
  assert.ok(p.warnings.includes('SYNTHETIC_SAMPLE_NOT_REAL_SIGNAL'));
  assert.ok(p.warnings.includes('HARDWARE_UNVERIFIED'));
  assert.equal(m.previewCellularStatus().status.mode, 'UNKNOWN');
});

test('signal history is bounded, labeled, summarized', () => {
  const h = m.createSignalHistory({ capacity: 3 });
  for (let i = 0; i < 5; i += 1) {
    assert.equal(h.add({ mode: '4G', rsrpDbm: -80 - i, source: i ? 'synthetic' : 'real' }).ok, true);
  }
  assert.equal(h.size, 3);
  assert.equal(h.dropped, 2);
  assert.equal(h.latest().rsrpDbm, -84);
  assert.equal(h.list(2).length, 2);
  const s = h.summary();
  assert.equal(s.bySource.synthetic, 3);
  assert.equal(s.rsrpDbm.min, -84);
  assert.equal(s.operational, false);
  assert.equal(h.add({ rsrpDbm: 0 }).ok, false);
  assert.throws(() => m.createSignalHistory({ capacity: 0 }), /INVALID_CAPACITY/);
  assert.equal(m.createSignalHistory({ capacity: 99999 }).capacity, m.SIGNAL_HISTORY_MAX_CAPACITY);
  h.clear();
  assert.equal(h.summary().latestQuality, 'UNKNOWN');
});
