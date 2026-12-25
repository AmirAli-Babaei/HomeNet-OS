'use strict';

/**
 * Synthetic D5H-EA62 mock fixtures (LAB_ONLY).
 *
 * Shape and non-sensitive values mirror the owner WebUI read-only
 * observations in reports/d5h/webui-readonly-2026-12-25.md:
 * simultaneous 5G NSA (N78) + 4G (B3/B7), four Multi-APN profiles,
 * Wi-Fi 6 dual-band, and the ccmni1 / br-lan route interfaces.
 *
 * Every value here is synthetic: documentation-prefix addresses
 * (192.0.2.0/24, 198.51.100.0/24), example APN/SSID names, and no
 * IMEI/IMSI/MSISDN/MAC/serial/cell-id/SSID-of-record/Wi-Fi key,
 * credential, cookie or token from any real device. Radio readings
 * reuse the report's published non-identifying dB/dBm figures.
 *
 * `liveApproved: false` on EVERY entry: these fixtures never approve
 * a live call. Catalog entries stay non-live-approved and the adapter
 * keeps unknown-schema reads blocked / null as before.
 */
const evidence = 'reports/d5h/webui-readonly-2026-12-25.md';
const entry = data => Object.freeze({synthetic: true, liveApproved: false, evidence, data});

const fixtures = Object.freeze({
  identity: entry({
    ProductModel: 'D5H-EA62', HardwareVersion: 'D5H-EA62',
    SoftwareVersion: '130.4249.401.051', RunningTime: '1:30 hour',
  }),
  network: entry({
    Status: 'connected', WorkMode: 'NSA',
    NetworkSelectionMode: 'Auto(NSA/SA)', CellSelection: 'Auto Select',
    InternetIpAddress: '192.0.2.10',
  }),
  cellular: entry({
    WorkMode: 'NSA',
    radios: [
      {mode: '5G', band: 'N78', RSRP: -102, SINR: 17},
      {mode: '4G', bands: ['B3', 'B7'], RSRP: -75, SINR: 10},
    ],
  }),
  signal: entry({
    RSRP: -102, SINR: 17,
    radios: [
      {mode: '5G', band: 'N78', RSRP: -102, SINR: 17},
      {mode: '4G', bands: ['B3', 'B7'], RSRP: -75, SINR: 10},
    ],
  }),
  bands: entry({
    NetworkSelectionMode: 'Auto(NSA/SA)', CellSelection: 'Auto Select',
    lockBand: {'5G': ['N78'], '4G': ['B3', 'B7']},
  }),
  lockBand: entry({
    NetworkSelectionMode: 'Auto(NSA/SA)', CellSelection: 'Auto Select',
    lockBand: {'5G': ['N78'], '4G': ['B3', 'B7']},
  }),
  apn: entry({
    profiles: [
      {classId: 0, vlanId: 0, ipType: 'IPv4v6', lanAccessMode: 'nat', enabled: false, apn: 'synthetic-apn-0.example'},
      {classId: 1, vlanId: 0, ipType: 'IP', lanAccessMode: 'tr069', enabled: false, apn: 'synthetic-apn-1.example'},
      {classId: 7, vlanId: 1, ipType: 'IP', lanAccessMode: 'nat', enabled: false, apn: 'synthetic-apn-7.example'},
      {classId: 8, vlanId: 1, ipType: 'IP', lanAccessMode: 'nat', enabled: true, apn: 'synthetic-apn-8.example'},
    ],
  }),
  wifi: entry({
    wifi6: true, prefer5g: false, wpsEnabled: true,
    radios: [
      {band: '5GHz', enabled: true, mode: '802.11a/n/ac/ax', channel: 48, bandwidth: 'HT80',
       txPowerDbm: 20, rateMbps: 2401, security: 'WPA2-PSK (AES)', ssid: 'SYNTHETIC-D5H-5G'},
      {band: '2.4GHz', enabled: true, mode: '802.11b/g/n/ax', channel: 11, bandwidth: 'HT20',
       txPowerDbm: 20, rateMbps: 573, security: 'WPA2-PSK (AES)', ssid: 'SYNTHETIC-D5H-2G'},
    ],
  }),
  wps: entry({enabled: true}),
  lan: entry({interface: 'br-lan', address: '198.51.100.1', prefixLength: 24}),
  dhcp: entry({enabled: true, leaseTimeSeconds: 86400, leaseRangeSeconds: [3600, 86400],
               poolStart: '198.51.100.100', poolEnd: '198.51.100.199'}),
  routes: entry({
    interfaces: ['ccmni1', 'br-lan'],
    routes: [
      {destination: '0.0.0.0/0', gateway: '192.0.2.1', interface: 'ccmni1'},
      {destination: '198.51.100.0/24', gateway: null, interface: 'br-lan'},
    ],
    staticRoutes: [],
  }),
  firewall: entry({spiEnabled: true, blockAnonymousInternetRequests: false,
                   filterIdentPort113: false,
                   alg: {ipsec: false, l2tp: false, pptp: false, ftp: false, h323: false, sip: false},
                   portForwarding: {maxRules: 16, rules: []}}),
  dmz: entry({enabled: false, excludeWebServerPort: true,
              excludeTelnetSshPort: true, excludePingService: true}),
  upnp: entry({enabled: true, intervalSeconds: 60}),
  ddns: entry({enabled: false}),
  tr069: entry({periodicInformEnabled: false, periodicInformIntervalSeconds: 7200}),
  traffic: entry({}),
  logs: entry(null),
  backup: entry(null),
  login: entry({Authorization: 'synthetic-session'}),
});

module.exports = fixtures;
