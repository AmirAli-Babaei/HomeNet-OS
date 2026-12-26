// LAB_ONLY: Safe server-side subscription fetcher reusing security-guard.cjs.
// Enforces server-side source registry only (never accepts client URLs),
// DNS resolution + IP pinning (prevents DNS rebinding), per-hop redirect
// validation (blocks HTTPS->HTTP downgrade & SSRF), strict timeout, and
// streaming byte cap. Never logs or returns raw subscription URLs/secrets.
'use strict';

const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const {
  DEFAULT_MAX_INPUT_BYTES,
  isInternalOrUnsafeIp,
  validateSubscriptionUrl,
  validateRedirect,
  guardInputSize,
} = require('./security-guard.cjs');

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_REDIRECTS = 3;
const DEFAULT_USER_AGENT = 'HomeNetOS-LAB/0.1';

function createSafeSubscriptionFetcher({
  sources = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = DEFAULT_MAX_INPUT_BYTES,
  maxRedirects = DEFAULT_MAX_REDIRECTS,
  allowHttp = false,
  allowPrivate = false,
  allowDowngrade = false,
  dnsLookup = (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true }),
  httpModule = http,
  httpsModule = https,
} = {}) {
  const registry = new Map();
  if (sources instanceof Map) {
    for (const [id, url] of sources.entries()) registry.set(String(id).trim(), url);
  } else if (sources && typeof sources === 'object') {
    for (const [id, url] of Object.entries(sources)) registry.set(String(id).trim(), url);
  }

  const urlOpts = { allowHttp, allowPrivate, allowDowngrade };

  function makeErr(code) {
    const err = new Error(code);
    err.code = code;
    return err;
  }

  async function resolveAndCheckHost(hostname, remainingMs) {
    if (allowPrivate) return null;
    if (isInternalOrUnsafeIp(hostname)) throw makeErr('SSRF_BLOCKED');
    if (remainingMs <= 0) throw makeErr('FETCH_TIMEOUT');
    let addrs;
    let timer = null;
    try {
      addrs = await Promise.race([
        Promise.resolve().then(() => dnsLookup(hostname)),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(makeErr('FETCH_TIMEOUT')), Math.max(10, remainingMs));
        }),
      ]);
    } catch (err) {
      throw makeErr(err && err.code === 'FETCH_TIMEOUT' ? 'FETCH_TIMEOUT' : 'FETCH_FAILED');
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
    if (!Array.isArray(addrs) || !addrs.length) throw makeErr('FETCH_FAILED');
    for (const entry of addrs) {
      const ip = typeof entry === 'string' ? entry : entry && entry.address;
      if (!ip || isInternalOrUnsafeIp(ip)) throw makeErr('SSRF_BLOCKED');
    }
    const first = addrs[0];
    return typeof first === 'string'
      ? { address: first, family: first.includes(':') ? 6 : 4 }
      : { address: first.address, family: first.family || (first.address.includes(':') ? 6 : 4) };
  }

  function requestOnce(targetUrl, pinnedIp, remainingMs) {
    const u = new URL(targetUrl);
    const mod = u.protocol === 'https:' ? httpsModule : httpModule;
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(val);
      };

      const reqOpts = {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: 'GET',
        headers: { 'User-Agent': DEFAULT_USER_AGENT, Accept: 'text/plain, */*' },
      };
      if (u.protocol === 'https:') reqOpts.servername = u.hostname;
      if (pinnedIp) {
        // Pin socket to the validated IP (Node 20/22/24 compatible for opts.all=true and single-address calls).
        reqOpts.lookup = (_host, opts, cb) => {
          const callback = typeof opts === 'function' ? opts : cb;
          if (opts && typeof opts === 'object' && opts.all) {
            return callback(null, [{ address: pinnedIp.address, family: pinnedIp.family }]);
          }
          return callback(null, pinnedIp.address, pinnedIp.family);
        };
      }

      const req = mod.request(reqOpts, (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status)) {
          res.resume();
          const location = res.headers && typeof res.headers.location === 'string' ? res.headers.location : null;
          return done(resolve, { status, location, headers: res.headers || {} });
        }
        if (status < 200 || status >= 300) {
          res.resume();
          return done(reject, makeErr('FETCH_FAILED'));
        }
        const chunks = [];
        let received = 0;
        const clHeader = res.headers && res.headers['content-length'];
        const expectedLen = typeof clHeader === 'string' && /^\d+$/.test(clHeader.trim()) ? Number(clHeader.trim()) : null;
        if (expectedLen !== null && expectedLen > maxBytes) {
          req.destroy();
          return done(reject, makeErr('RESPONSE_TOO_LARGE'));
        }
        res.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          received += buf.length;
          if (received > maxBytes) {
            req.destroy();
            return done(reject, makeErr('RESPONSE_TOO_LARGE'));
          }
          chunks.push(buf);
        });
        res.on('aborted', () => done(reject, makeErr('FETCH_FAILED')));
        res.on('close', () => {
          if (!settled && res.complete === false) done(reject, makeErr('FETCH_FAILED'));
        });
        res.on('end', () => {
          if (res.complete === false) return done(reject, makeErr('FETCH_FAILED'));
          if (expectedLen !== null && received !== expectedLen) return done(reject, makeErr('FETCH_FAILED'));
          const text = Buffer.concat(chunks).toString('utf8');
          const sized = guardInputSize(text, maxBytes);
          if (!sized.ok) return done(reject, makeErr('RESPONSE_TOO_LARGE'));
          done(resolve, { status, text, headers: res.headers || {} });
        });
        res.on('error', () => done(reject, makeErr('FETCH_FAILED')));
      });

      const timer = setTimeout(() => {
        req.destroy();
        done(reject, makeErr('FETCH_TIMEOUT'));
      }, Math.max(10, remainingMs));

      req.on('error', () => done(reject, makeErr('FETCH_FAILED')));
      req.end();
    });
  }

  async function fetchText(sourceId) {
    const id = String(sourceId || '').trim();
    if (!id || !registry.has(id)) throw makeErr('UNKNOWN_SOURCE');

    let currentUrl = registry.get(id);
    const checked = validateSubscriptionUrl(currentUrl, urlOpts);
    if (!checked.ok) throw makeErr(checked.error);
    currentUrl = checked.url;

    const deadline = Date.now() + timeoutMs;
    const visited = new Set();

    for (let hops = 0; hops <= maxRedirects; hops++) {
      if (visited.has(currentUrl)) throw makeErr('REDIRECT_LIMIT');
      visited.add(currentUrl);

      const u = new URL(currentUrl);
      const pinnedIp = await resolveAndCheckHost(u.hostname, deadline - Date.now());
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) throw makeErr('FETCH_TIMEOUT');

      const res = await requestOnce(currentUrl, pinnedIp, remainingMs);
      if (res.location !== undefined) {
        if (hops >= maxRedirects) throw makeErr('REDIRECT_LIMIT');
        if (!res.location) throw makeErr('INVALID_URL');
        let nextUrl;
        try { nextUrl = new URL(res.location, currentUrl).toString(); } catch { throw makeErr('INVALID_URL'); }
        const redir = validateRedirect(currentUrl, nextUrl, urlOpts);
        if (!redir.ok) throw makeErr(redir.error);
        currentUrl = redir.url;
        continue;
      }

      return { text: res.text, headers: res.headers };
    }
    throw makeErr('REDIRECT_LIMIT');
  }

  function registerSource(sourceId, url) {
    const id = String(sourceId || '').trim();
    if (!id) return { ok: false, error: 'INVALID_SOURCE_ID' };
    const checked = validateSubscriptionUrl(url, urlOpts);
    if (!checked.ok) return { ok: false, error: checked.error };
    registry.set(id, checked.url);
    return { ok: true, sourceId: id };
  }

  return Object.freeze({
    fetchText,
    registerSource,
    hasSource: (sourceId) => registry.has(String(sourceId || '').trim()),
    listSourceIds: () => Array.from(registry.keys()),
  });
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_REDIRECTS,
  createSafeSubscriptionFetcher,
};
