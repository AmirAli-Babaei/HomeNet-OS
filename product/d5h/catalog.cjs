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
  traffic: ['status/statistics', 'GET', 'wrapper only', 'UNKNOWN'],
  logs: ['setting/system/syslog/download', 'POST', 'official control', 'UNKNOWN'],
  backup: ['setting/system/maintenance/backupconfig', 'POST', 'official control', 'UNKNOWN'],
  login: ['user/login', 'POST', 'userLogin; chunk-61fad7bc offset 5881', 'Authorization, userrole, FirstLogin']
};

const catalog = Object.freeze(Object.fromEntries(Object.entries(entries).map(([id, [path, method, caller, response]]) => [id, Object.freeze({
  endpoint: prefix + path, method, caller, response,
  request: id === 'login' ? 'username, password' : id === 'bands' ? 'dynamic URL argument; UNKNOWN' : method === 'GET' ? 'no explicit payload' : 'UNKNOWN',
  authentication: id === 'login' ? 'ordinary login' : 'session header; server policy UNKNOWN',
  classification: id === 'login' ? 'AUTHENTICATION' : method === 'GET' ? 'READ_CANDIDATE' : 'EXPORT_ACTION',
  sideEffects: ['identity','network','signal','wifi'].includes(id) ? 'ordinary display GET observed; no configuration action observed; direct replay unverified' : 'UNKNOWN', liveApproved: false,
  observedWebUI: ['identity','network','signal','wifi'].includes(id),
  evidence: 'reports/d5h/device-readonly-20261221T102108Z/D5H_API_CLASSIFICATION.md'
})])));

module.exports = catalog;
