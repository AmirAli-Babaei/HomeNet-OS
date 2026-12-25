'use strict';

const prefix = '/web/v1/';
const entries = {
  identity: ['setting/deviceinfo', 'GET', 'gc / getDeviceinfo', 'ProductModel, HardwareVersion, SoftwareVersion, RunningTime'],
  network: ['dashboard/internetinfo', 'GET', 'W / getInternetinfo', 'Status'],
  cellular: ['dashboard/wirelessinfo', 'GET', 'Yc / getWirelessInfo', 'UNKNOWN'],
  signal: ['startup/radiocellsinfo', 'GET', 'getRadioCellsInfo', 'UNKNOWN'],
  bands: ['setting/network/ltenetworkband', 'GET', 'wrapper only; method candidate', 'UNKNOWN'],
  wifi: ['setting/wifi/wlanapstatus', 'GET', 'ed / getWlanStatus', 'UNKNOWN'],
  lan: ['dashboard/laninfo', 'GET', 'wrapper only', 'UNKNOWN'],
  dhcp: ['setting/network/lansetting', 'GET', 'wrapper only', 'UNKNOWN'],
  apn: ['setting/network/apn/multi', 'GET', 'wrapper only (observed in APN Management)', 'UNKNOWN'],
  routes: ['setting/network/ip/route/rawrouteinfo', 'GET', 'wrapper only (observed in Route Information)', 'UNKNOWN'],
  lockBand: ['setting/network/ltediscretebandsetting', 'GET', 'wrapper only (observed in Lock Band)', 'UNKNOWN'],
  firewall: ['setting/firewall/firewallsetting', 'GET', 'wrapper only (observed in Firewall Settings)', 'UNKNOWN'],
  dmz: ['setting/firewall/dmzsetting', 'GET', 'wrapper only (observed in DMZ settings)', 'UNKNOWN'],
  upnp: ['setting/firewall/upnpsetting', 'GET', 'wrapper only (observed in UPnP)', 'UNKNOWN'],
  wps: ['setting/wifi/wps', 'GET', 'wrapper only (observed in WPS)', 'UNKNOWN'],
  ddns: ['setting/system/ddns', 'GET', 'wrapper only (observed in DDNS)', 'UNKNOWN'],
  tr069: ['setting/system/tr069/config', 'GET', 'wrapper only (observed in TR069)', 'UNKNOWN'],
  traffic: ['status/statistics', 'GET', 'wrapper only', 'UNKNOWN'],
  logs: ['setting/system/syslog/download', 'POST', 'official control', 'UNKNOWN'],
  backup: ['setting/system/maintenance/backupconfig', 'POST', 'official control', 'UNKNOWN'],
  login: ['user/login', 'POST', 'userLogin; chunk-61fad7bc offset 5881', 'Authorization, userrole, FirstLogin']
};

const observed = new Set(['identity', 'network', 'signal', 'wifi', 'dhcp', 'apn', 'routes', 'lockBand', 'firewall', 'dmz', 'upnp', 'wps', 'ddns', 'tr069']);
const observed20261225 = new Set(['dhcp', 'apn', 'routes', 'lockBand', 'firewall', 'dmz', 'upnp', 'wps', 'ddns', 'tr069']);

const catalog = Object.freeze(Object.fromEntries(Object.entries(entries).map(([id, [path, method, caller, response]]) => [id, Object.freeze({
  endpoint: prefix + path, method, caller, response,
  request: id === 'login' ? 'username, password' : id === 'bands' ? 'dynamic URL argument; UNKNOWN' : method === 'GET' ? 'no explicit payload' : 'UNKNOWN',
  authentication: id === 'login' ? 'ordinary login' : 'session header; server policy UNKNOWN',
  classification: id === 'login' ? 'AUTHENTICATION' : method === 'GET' ? 'READ_CANDIDATE' : 'EXPORT_ACTION',
  sideEffects: observed.has(id) ? 'ordinary display GET observed; no configuration action observed; direct replay unverified' : 'UNKNOWN', liveApproved: false,
  observedWebUI: observed.has(id),
  evidence: observed20261225.has(id) ? 'reports/d5h/webui-readonly-2026-12-25.md' : 'reports/d5h/device-readonly-20261221T102108Z/D5H_API_CLASSIFICATION.md'
})])));

module.exports = catalog;
