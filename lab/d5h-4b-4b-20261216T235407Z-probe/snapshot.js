/* HomeNet OS firmware adapters and snapshot schema. No network requests. */
(function () {
  'use strict';
  const ns = /^[A-Za-z0-9_.:@-]{1,63}$/;
  const maxCounter = 18446744073709551615n;
  const allowedSources = ['linux-iproute2','openwrt-ubus','demo'];
  const keys = ['name','device','linkId','protocol','kind','up','state','mtu','rxBytes','txBytes','defaultV4','defaultV6'];
  const test = (ok, message) => { if (!ok) throw new TypeError(message); };
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function name(v) {
    test(typeof v === 'string' && ns.test(v), 'نام رابط نامعتبر است.');
    return v;
  }
  function label(v) {
    if (v == null) return null;
    test(typeof v === 'string' && v.length <= 160 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v), 'متن وضعیت نامعتبر است.');
    return v;
  }
  function flag(v) {
    test(v == null || typeof v === 'boolean', 'وضعیت منطقی نامعتبر است.');
    return v ?? null;
  }
  function counter(v) {
    if (v == null) return null;
    test(typeof v === 'string' && /^(0|[1-9]\d{0,19})$/.test(v) && BigInt(v) <= maxCounter, 'شمارندهٔ بایت نامعتبر است.');
    return v;
  }
  function interfaceRow(row) {
    test(record(row) && Object.keys(row).every(k=>keys.includes(k)), 'ساختار رابط نامعتبر است.');
    test(row.mtu == null || (Number.isSafeInteger(row.mtu) && row.mtu>=68 && row.mtu<=1000000), 'MTU نامعتبر است.');
    test(row.linkId==null || (Number.isSafeInteger(row.linkId)&&row.linkId>0), 'شناسهٔ رابط نامعتبر است.');
    return {linkId:row.linkId??null,name:name(row.name),device:row.device==null?null:name(row.device),protocol:label(row.protocol),
      kind:label(row.kind),state:label(row.state),mtu:row.mtu??null,up:flag(row.up),
      rxBytes:counter(row.rxBytes),txBytes:counter(row.txBytes),defaultV4:flag(row.defaultV4),defaultV6:flag(row.defaultV6)};
  }
  function normalize(s) {
    test(record(s) && Object.keys(s).every(k=>['schema','source','capturedAt','captureDomain','device','interfaces'].includes(k)) &&
      s.schema===1 && allowedSources.includes(s.source), 'نسخه یا منشأ داده نامعتبر است.');
    test(typeof s.capturedAt==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(s.capturedAt) &&
      Number.isFinite(Date.parse(s.capturedAt)), 'زمان برداشت معتبر نیست.');
    test(Array.isArray(s.interfaces) && s.interfaces.length<=256, 'فهرست رابط‌ها نامعتبر است.');
    const interfaces=s.interfaces.map(interfaceRow);
    test(new Set(interfaces.map(r=>r.name)).size===interfaces.length, 'نام رابط‌ها تکراری است.');
    test(s.captureDomain==null || (typeof s.captureDomain==='string' && /^[a-f0-9]{64}$/.test(s.captureDomain)), 'شناسهٔ محیط برداشت نامعتبر است.');
    const d=s.device;
    test(d==null || (record(d)&&Object.keys(d).every(k=>['model','release'].includes(k))), 'فرادادهٔ دستگاه نامعتبر است.');
    return {schema:1,source:s.source,capturedAt:s.capturedAt,captureDomain:s.captureDomain??null,
      device:d==null?null:{model:label(d.model),release:label(d.release)},interfaces};
  }
  function fromOpenWrt(board,dump,capturedAt) {
    test(record(board)&&record(dump)&&Array.isArray(dump.interface), 'خروجی ubus نامعتبر است.');
    const interfaces=dump.interface.map(x=>{
      test(record(x)&&(x.route==null||Array.isArray(x.route)), 'رابط ubus نامعتبر است.');
      const hasDefault=(address)=>x.route==null?null:x.route.some(r=>record(r)&&r.target===address&&r.mask===0);
      return {name:x.interface,device:x.l3_device??x.device,protocol:x.proto,up:x.up,
        state:x.pending===true?'pending':null,defaultV4:hasDefault('0.0.0.0'),defaultV6:hasDefault('::')};
    });
    return normalize({schema:1,source:'openwrt-ubus',capturedAt,
      device:{model:board.model,release:board.release?.version},interfaces});
  }
  function compare(a,b) {
    a=normalize(a);b=normalize(b);
    const seconds=(Date.parse(b.capturedAt)-Date.parse(a.capturedAt))/1000;
    test(a.source===b.source && a.captureDomain!==null && a.captureDomain===b.captureDomain && JSON.stringify(a.device)===JSON.stringify(b.device) && seconds>0,
      'برداشت‌ها باید از یک منبع و به ترتیب زمان باشند.');
    const byName=new Map(a.interfaces.map(row=>[row.name,row]));
    const delta=(x,y)=>x===null||y===null||BigInt(y)<BigInt(x)?null:(BigInt(y)-BigInt(x)).toString();
    return {seconds,interfaces:b.interfaces.map(row=>{
      const prev=byName.get(row.name);
      const comparable=prev && prev.linkId!==null && prev.linkId===row.linkId && prev.device===row.device && prev.kind===row.kind;
      return {name:row.name,rxBytes:comparable?delta(prev.rxBytes,row.rxBytes):null,
        txBytes:comparable?delta(prev.txBytes,row.txBytes):null};
    })};
  }
  const api=Object.freeze({normalize,fromOpenWrt,compare});
  if(typeof module==='undefined') globalThis.RouterSnapshot=api;
  else module.exports=api;
})();
