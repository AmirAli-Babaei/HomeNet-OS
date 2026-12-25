'use strict';
const catalog = require('./catalog.cjs');
const MODEL = 'D5H-EA62';
const RELEASE = '130.4249.401.051';
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
class AdapterError extends Error {
  constructor(code) { super(code); this.name = 'AdapterError'; this.code = code; }
}
const fail = code => { throw new AdapterError(code); };
const text = (value, pattern) => typeof value === 'string' && pattern.test(value) ? value : null;
const scalar = x => typeof x === 'number' && Number.isFinite(x) ? x : null;

function identity(data) {
  if (!record(data) || data.ProductModel !== MODEL || data.SoftwareVersion !== RELEASE || data.HardwareVersion !== MODEL) fail('TARGET_UNVERIFIED');
  return {model: MODEL, release: RELEASE, hardwareVersion: MODEL};
}
function normalizeNetwork(data) {
  if (!record(data)) fail('INVALID_RESPONSE');
  // Status values have not been captured from the real API. Never coerce unknown values.
  return {status: text(data.Status, /^(connected|disconnected|connecting)$/i)?.toLowerCase() ?? null};
}
function normalizeCellular(data) {
  if (!record(data)) fail('INVALID_RESPONSE');
  return {workMode: text(data.WorkMode, /^(4G|5G|LTE|NR|NSA|SA)$/i)};
}
function normalizeSignal(data) {
  if (!record(data)) fail('INVALID_RESPONSE');
  return {rsrp: scalar(data.RSRP), sinr: scalar(data.SINR)};
}
function normalizeUnknown(data) {
  if (!record(data) && !Array.isArray(data)) fail('INVALID_RESPONSE');
  return null;
}
const normalizers = {identity, network: normalizeNetwork, cellular: normalizeCellular, signal: normalizeSignal,
  bands: normalizeUnknown, wifi: normalizeUnknown, lan: normalizeUnknown, dhcp: normalizeUnknown, traffic: normalizeUnknown};

class D5HAdapter {
  static fromWebUICapture(capture) { return require('./live.cjs').liveSnapshot(capture); }
  #token = null;
  #verified = false;
  #generation = 0;
  constructor({transport, mode = 'mock', timeoutMs = 3000, retries = 1} = {}) {
    if (typeof transport !== 'function' || !['mock','live'].includes(mode) || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000 || !Number.isInteger(retries) || retries < 0 || retries > 2) fail('INVALID_CONFIGURATION');
    this.transport = transport; this.mode = mode; this.timeoutMs = timeoutMs; this.retries = retries;
    Object.freeze(this);
  }
  clearSession() { this.#generation++; this.#token = null; this.#verified = false; }
  async #dispatch(id, body) {
    const entry = catalog[id];
    if (!entry || entry.classification === 'EXPORT_ACTION' || (this.mode === 'live' && !entry.liveApproved)) fail('BLOCKED');
    const retry = entry.method === 'GET' ? this.retries : 0;
    const generation = this.#generation;
    for (let attempt = 0; ; attempt++) {
      if (generation !== this.#generation) fail('SESSION_EXPIRED');
      const controller = new AbortController(); let timer;
      try {
        const request = Promise.resolve().then(() => this.transport({endpoint: entry.endpoint, method: entry.method, body, token: this.#token, signal: controller.signal}));
        const response = await Promise.race([request, new Promise((_, reject) => {
          timer = setTimeout(() => { reject(new AdapterError('TIMEOUT')); controller.abort(); }, this.timeoutMs);
        })]);
        if (generation !== this.#generation) fail('SESSION_EXPIRED');
        if (!record(response) || !Number.isInteger(response.status)) fail('INVALID_RESPONSE');
        if (response.status === 401 || response.body?.code === 401) { this.clearSession(); fail('SESSION_EXPIRED'); }
        if (response.status === 403) { this.clearSession(); fail('ACCESS_DENIED'); }
        if (response.status >= 500) fail('CONNECTION_ERROR');
        if (response.status !== 200 || !record(response.body) || response.body.code !== 200 || !Object.hasOwn(response.body,'data')) fail('INVALID_RESPONSE');
        return response.body.data;
      } catch (error) {
        const code = error instanceof AdapterError ? error.code : 'CONNECTION_ERROR';
        if (attempt >= retry || !['TIMEOUT','CONNECTION_ERROR'].includes(code)) fail(code);
      } finally { clearTimeout(timer); }
    }
  }
  async authenticate(credentials) {
    this.clearSession();
    const generation = this.#generation;
    if (!record(credentials) || typeof credentials.username !== 'string' || typeof credentials.password !== 'string' || !credentials.username || !credentials.password) fail('INVALID_CREDENTIALS');
    const result = await this.#dispatch('login', {username: credentials.username, password: credentials.password});
    if (generation !== this.#generation) fail('SESSION_EXPIRED');
    if (!record(result) || !text(result.Authorization, /^[\x21-\x7e]{1,2048}$/)) fail('INVALID_RESPONSE');
    this.#token = result.Authorization;
  }
  async discover() {
    if (!this.#token) fail('SESSION_REQUIRED');
    this.#verified = false;
    const generation = this.#generation;
    try { const result = identity(await this.#dispatch('identity')); if (generation !== this.#generation) fail('SESSION_EXPIRED'); this.#verified = true; return result; }
    catch (error) { if (generation === this.#generation) this.clearSession(); throw error; }
  }
  async read(id) {
    if (!Object.hasOwn(normalizers,id) || id === 'identity') fail('BLOCKED');
    if (!this.#verified || !this.#token) fail('SESSION_REQUIRED');
    return normalizers[id](await this.#dispatch(id));
  }
  capabilities() {
    return Object.fromEntries(Object.keys(catalog).map(id => [id, ['backup','logs'].includes(id) ? 'BLOCKED' : this.mode === 'live' ? 'UNVERIFIED' : ['login','identity','network','cellular','signal'].includes(id) ? 'IMPLEMENTED' : 'UNVERIFIED']));
  }
  historicalMetadata() {
    return {source:'recorded-official-exports', status:'CONFIRMED', release:RELEASE,
      backup:{sizeBytes:40633, members:84, format:'tar.gz', restoration:'UNVERIFIED'},
      logs:{sizeBytes:1643542, format:'tar.gz', kernel:'4.19.205'},
      current:false, evidence:'reports/d5h/device-readonly-20261221T102108Z/D5H_BACKUP_STRUCTURE.md and D5H_HARDWARE_ARCHITECTURE.md'};
  }
  async snapshot(capturedAt = new Date().toISOString()) {
    const device = await this.discover();
    const network = await this.read('network');
    const cellular = await this.read('cellular');
    return {schema:1, source:this.mode === 'mock' ? 'd5h-mock' : 'd5h-webui', capturedAt, captureDomain:null,
      device:{model:device.model,release:device.release}, interfaces:[{name:'cellular',kind:'cellular', up:null, state:network.status, protocol:null}],
      cellular, capabilities:this.capabilities(), applied:false};
  }
}

function localTransport(origin, fetcher = globalThis.fetch) {
  let url; try { url = new URL(origin); } catch { fail('INVALID_CONFIGURATION'); }
  if (!['http:','https:'].includes(url.protocol) || url.hostname !== '192.168.0.1' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.port) fail('INVALID_CONFIGURATION');
  return async ({endpoint, method, body, token, signal}) => {
    const entry = Object.values(catalog).find(x => x.endpoint === endpoint && x.method === method);
    if (!entry?.liveApproved) fail('BLOCKED');
    const headers = {accept:'application/json'};
    if (token) headers.authorization = token;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetcher(new URL(endpoint,url), {method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal, redirect:'error', cache:'no-store'});
    if (response.status !== 200) return {status:response.status,body:null};
    if (!response.body || typeof response.body.getReader !== 'function') fail('INVALID_RESPONSE');
    const reader = response.body.getReader(); let total = 0; const chunks = [];
    try { for (;;) { const {done,value} = await reader.read(); if (done) break; total += value.byteLength; if (total > 1048576) { await reader.cancel(); fail('INVALID_RESPONSE'); } chunks.push(Buffer.from(value)); } }
    finally { reader.releaseLock(); }
    try { return {status:response.status,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))}; }
    catch { fail('INVALID_RESPONSE'); }
  };
}
module.exports = {D5HAdapter, AdapterError, localTransport};
