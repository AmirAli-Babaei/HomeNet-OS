// LAB_ONLY: Security guards for untrusted subscriptions, URLs, JSON, and log redaction.
// Pure functions only: zero network calls, zero filesystem access, zero secret echoing.
'use strict';

const net = require('node:net');

const DEFAULT_MAX_INPUT_BYTES = 2 * 1024 * 1024; // 2 MiB
const DEFAULT_MAX_JSON_BYTES = 1024 * 1024; // 1 MiB
const DEFAULT_MAX_NODES = 10_000;
const DEFAULT_MAX_URL_LEN = 4096;

const SECRET_KEY_RE = /^(?:uuid|id|password|passwd|pass|private[_-]?key|preshared[_-]?key|public[_-]?key|pbk|short[_-]?id|sid|token|secret|authorization|apikey|api[_-]?key|raw|url|endpoint_secret|cookie)$/i;
const RAW_LINK_RE = /\b(?:vless|vmess|trojan|ss|ssr|hysteria2|hy2|tuic|wg|wireguard):\/\/\S+/gi;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const LONG_SECRET_RE = /\b[A-Za-z0-9+/_-]{32,}={0,2}\b/g;
// Non-global regexes for stateless .test() checks (avoids lastIndex alternation bug!).
const RAW_LINK_TEST_RE = /\b(?:vless|vmess|trojan|ss|ssr|hysteria2|hy2|tuic|wg|wireguard):\/\/\S+/i;
const UUID_TEST_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

function guardInputSize(text, maxBytes = DEFAULT_MAX_INPUT_BYTES) {
  if (typeof text !== 'string') return { ok: false, error: 'INVALID_INPUT_TYPE' };
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > maxBytes) return { ok: false, error: 'OVERSIZED_INPUT', bytes, maxBytes };
  return { ok: true, bytes };
}

function safeJsonParse(text, maxBytes = DEFAULT_MAX_JSON_BYTES) {
  const sized = guardInputSize(text, maxBytes);
  if (!sized.ok) return sized;
  try {
    const value = JSON.parse(text);
    return { ok: true, value };
  } catch {
    return { ok: false, error: 'MALFORMED_JSON' };
  }
}

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidr4(ipInt, baseStr, prefix) {
  const base = ipv4ToInt(baseStr);
  if (base === null || ipInt === null) return false;
  const mask = prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0);
  return (ipInt & mask) === (base & mask);
}

function isInternalOrUnsafeIp(host) {
  if (typeof host !== 'string') return true;
  let h = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h.includes('%')) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  // Normalize decimal/hex/octal encoded IPv4 forms (e.g. 2130706433, 0x7f000001, 0177.0.0.1).
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(h) || /^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){1,3}$/i.test(h)) {
    try {
      const normalized = new URL(`http://${h}/`).hostname.replace(/^\[|\]$/g, '');
      if (net.isIP(normalized)) h = normalized;
      else return true;
    } catch {
      return true;
    }
  }

  const fam = net.isIP(h);
  if (fam === 4) {
    const n = ipv4ToInt(h);
    return (
      inCidr4(n, '0.0.0.0', 8)
      || inCidr4(n, '10.0.0.0', 8)
      || inCidr4(n, '100.64.0.0', 10)
      || inCidr4(n, '127.0.0.0', 8)
      || inCidr4(n, '169.254.0.0', 16)
      || inCidr4(n, '172.16.0.0', 12)
      || inCidr4(n, '192.0.0.0', 24)
      || inCidr4(n, '192.168.0.0', 16)
      || inCidr4(n, '224.0.0.0', 4)
      || inCidr4(n, '240.0.0.0', 4)
    );
  }
  if (fam === 6) {
    if (h === '::' || h === '::1') return true;
    if (/^::ffff:/i.test(h)) {
      const mapped = h.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isInternalOrUnsafeIp(mapped);
    }
    if (/^fe[89ab][0-9a-f]?:/i.test(h)) return true; // link-local fe80::/10
    if (/^f[cd][0-9a-f]{2}:/i.test(h)) return true; // ULA fc00::/7
    if (/^ff[0-9a-f]{2}:/i.test(h)) return true; // multicast ff00::/8
    return false;
  }
  return false;
}

// Validate a remote subscription URL before any caller ever attempts to fetch it.
// Enforces HTTPS (unless explicitly allowed for lab), blocks SSRF to loopback/private/link-local.
function validateSubscriptionUrl(rawUrl, { allowHttp = false, allowPrivate = false, maxLen = DEFAULT_MAX_URL_LEN } = {}) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return { ok: false, error: 'INVALID_URL' };
  const trimmed = rawUrl.trim();
  if (trimmed.length > maxLen) return { ok: false, error: 'URL_TOO_LONG' };
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return { ok: false, error: 'INVALID_URL' };
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return { ok: false, error: 'INVALID_URL' };
  }
  if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) {
    return { ok: false, error: 'UNSAFE_SCHEME' };
  }
  if (!u.hostname) return { ok: false, error: 'INVALID_URL' };
  if (!allowPrivate && isInternalOrUnsafeIp(u.hostname)) {
    return { ok: false, error: 'SSRF_BLOCKED' };
  }
  return { ok: true, url: u.toString(), host: u.hostname.toLowerCase(), scheme: u.protocol };
}

function validateRedirect(fromUrl, toUrl, opts = {}) {
  try {
    const f = new URL(fromUrl);
    const t = new URL(toUrl);
    if (f.protocol === 'https:' && t.protocol === 'http:' && !opts.allowDowngrade) {
      return { ok: false, error: 'INSECURE_REDIRECT_DOWNGRADE' };
    }
  } catch {
    return { ok: false, error: 'INVALID_URL' };
  }
  return validateSubscriptionUrl(toUrl, opts);
}

function redactText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(RAW_LINK_RE, '[REDACTED_LINK]')
    .replace(UUID_RE, '[REDACTED_UUID]')
    .replace(LONG_SECRET_RE, '[REDACTED_TOKEN]');
}

function redactObject(value, depth = 0) {
  if (depth > 8) return '[MAX_DEPTH]';
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redactObject(item, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = SECRET_KEY_RE.test(key) ? '[REDACTED]' : redactObject(value[key], depth + 1);
    }
    return out;
  }
  return value;
}

function containsPotentialSecret(text) {
  if (typeof text !== 'string') return false;
  return RAW_LINK_TEST_RE.test(text) || UUID_TEST_RE.test(text) || /private[_-]?key|preshared[_-]?key/i.test(text);
}

function sanitizeLabel(value, fallback = 'profile', maxLen = 64) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/[<>"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.includes('://') || containsPotentialSecret(cleaned)) return fallback;
  return Array.from(cleaned).slice(0, maxLen).join('').trim() || fallback;
}

module.exports = {
  DEFAULT_MAX_INPUT_BYTES,
  DEFAULT_MAX_JSON_BYTES,
  DEFAULT_MAX_NODES,
  DEFAULT_MAX_URL_LEN,
  guardInputSize,
  safeJsonParse,
  isInternalOrUnsafeIp,
  validateSubscriptionUrl,
  validateRedirect,
  redactText,
  redactObject,
  containsPotentialSecret,
  sanitizeLabel,
};
