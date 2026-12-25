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
      const j = JSON.parse(Buffer.from(raw.slice('vmess://'.length).split('#')[0],'base64').toString('utf8'));
      return {protocol, name: name || j.ps || null, host: j.add || null, port: Number(j.port)||null, raw, valid: !!(j.add && j.port)};
    } catch { return {protocol, name, host:null, port:null, raw, valid:false, error:'bad-vmess-json'}; }
  }
  try {
    const u = new URL(raw);
    return {protocol, name, host: u.hostname || null, port: u.port ? Number(u.port) : null, raw, valid: !!u.hostname};
  } catch { return {protocol, name, host:null, port:null, raw, valid:false, error:'bad-url'}; }
}
function parseSubscription(text){
  const decoded = decodeMaybeBase64(text);
  const nodes = decoded.split(/\r?\n/).map(parseNode).filter(Boolean);
  return {nodes, valid: nodes.filter(n=>n.valid), invalid: nodes.filter(n=>!n.valid)};
}
module.exports = {parseSubscription, parseNode, PROTOCOLS};
