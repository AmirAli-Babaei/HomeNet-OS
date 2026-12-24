'use strict';
const catalog = require('./catalog.cjs');
const payload = {
  identity:{ProductModel:'D5H-EA62', HardwareVersion:'D5H-EA62', SoftwareVersion:'130.4249.401.051', IMEI:'SYNTHETIC_PRIVATE'},
  network:{Status:'connected', InternetIpAddress:'192.0.2.1'}, cellular:{WorkMode:'4G', IMSI:'SYNTHETIC_PRIVATE'},
  signal:{RSRP:-85,SINR:11}, bands:{}, wifi:{}, lan:{}, dhcp:{}, traffic:{}
};
function mockTransport({endpoint,method,token,body}) {
  const id = Object.keys(catalog).find(k => catalog[k].endpoint === endpoint && catalog[k].method === method);
  if (id === 'login') return {status:200,body:{code:200,data:{Authorization:'synthetic-session'}}};
  if (token !== 'synthetic-session') return {status:401,body:null};
  if (!Object.hasOwn(payload,id)) return {status:404,body:null};
  return {status:200,body:{code:200,data:structuredClone(payload[id])}};
}
module.exports = mockTransport;
