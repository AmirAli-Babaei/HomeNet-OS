// LAB_ONLY: pure parser for v2ray subscription payloads. No network, no hardware.
'use strict';
const PROTOCOLS = new Set(['vless','vmess','trojan','ss','hysteria2','tuic']);
function decodeMaybeBase64(text){
  const t = String(text||'').trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return t;
  try {
    const d = Buffer.from(t.replace(/\s+/g,''),'base64').toString('utf8');
    if (d.includes('://')) return d;
  } catch {}
  return t;
}
function parseLegacySs(raw, name) {
  const body = raw.slice('ss://'.length).split('#')[0];
  if (!body || body.includes('@')) return null;
  try {
    const decoded = Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
    const at = decoded.lastIndexOf('@');
    if (at <= 0) return { protocol: 'ss', name, host: null, port: null, raw, valid: false, error: 'bad-ss-endpoint' };
    const userinfo = decoded.slice(0, at);
    const endpoint = decoded.slice(at + 1);
    const sep = userinfo.indexOf(':');
    if (sep <= 0 || sep === userinfo.length - 1) {
      return { protocol: 'ss', name, host: null, port: null, raw, valid: false, error: 'missing-credentials' };
    }
    const u = new URL('http://' + endpoint);
    const port = u.port ? Number(u.port) : null;
    const valid = !!(u.hostname && Number.isInteger(port) && port >= 1 && port <= 65535);
    return { protocol: 'ss', name, host: valid ? u.hostname : null, port: valid ? port : null, raw, valid, ...(valid ? {} : { error: 'bad-ss-endpoint' }) };
  } catch {
    return { protocol: 'ss', name, host: null, port: null, raw, valid: false, error: 'bad-ss-base64' };
  }
}
function dedupeNodes(nodes) {
  const seen = new Set();
  const out = [];
  for (const n of nodes || []) {
    if (!n || !n.valid) continue;
    const key = `${n.protocol}|${(n.host || '').toLowerCase()}|${n.port ?? ''}|${n.raw}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(n);
    }
  }
  return out;
}
function parseNode(line){
  const raw = line.trim();
  if (!raw) return null;
  const m = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (!m) return {protocol:null, name:null, host:null, port:null, raw, valid:false, error:'no-scheme'};
  const protocol = m[1].toLowerCase();
  if (!PROTOCOLS.has(protocol)) return {protocol, name:null, host:null, port:null, raw, valid:false, error:'unsupported-protocol'};
  let name = null;
  const hash = raw.indexOf('#');
  if (hash >= 0) { try { name = decodeURIComponent(raw.slice(hash+1)); } catch { name = raw.slice(hash+1); } }
  if (protocol === 'vmess') {
    try {
      const b64 = raw.slice('vmess://'.length).split('#')[0].replace(/\s+/g, '');
      const j = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
      const host = typeof j.add === 'string' && j.add.trim() && !/\s/.test(j.add.trim()) ? j.add.trim() : null;
      const portNum = Number(j.port);
      const port = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : null;
      const valid = !!(host && port);
      return {protocol, name: name || j.ps || null, host, port, raw, valid, ...(valid ? {} : {error:'bad-vmess-endpoint'})};
    } catch { return {protocol, name, host:null, port:null, raw, valid:false, error:'bad-vmess-json'}; }
  }
  if (protocol === 'ss') {
    const legacy = parseLegacySs(raw, name);
    if (legacy) return legacy;
  }
  try {
    const u = new URL(raw);
    const port = u.port ? Number(u.port) : null;
    const validPort = port === null || (Number.isInteger(port) && port >= 1 && port <= 65535);
    const needsUser = protocol === 'trojan' || protocol === 'hysteria2' || protocol === 'ss' || protocol === 'tuic';
    const hasCreds = (!needsUser || !!u.username) && (protocol !== 'tuic' || !!u.password);
    const valid = !!(u.hostname && validPort && hasCreds);
    const error = !u.hostname || !validPort ? 'bad-endpoint' : 'missing-credentials';
    return {protocol, name, host: u.hostname || null, port: validPort ? port : null, raw, valid, ...(valid ? {} : {error})};
  } catch { return {protocol, name, host:null, port:null, raw, valid:false, error:'bad-url'}; }
}
function parseSubscription(text){
  const decoded = decodeMaybeBase64(text);
  const nodes = decoded.split(/\r?\n/).map(parseNode).filter(Boolean);
  return {nodes, valid: nodes.filter(n=>n.valid), invalid: nodes.filter(n=>!n.valid)};
}
module.exports = {parseSubscription, parseNode, dedupeNodes, PROTOCOLS};
