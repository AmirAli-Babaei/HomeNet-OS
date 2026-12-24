// No bytes or file input, no signature verification. Fixed fictitious target and schema.
(() => {
  'use strict';
  const expected={model:'LAB-SAMPLE',revision:'REV-A',build:'BUILD-7',schema:3,integrity:'VERIFIED'};
  function sample(kind){
    if(!['settings','update'].includes(kind))throw new TypeError('نوع نمونه نامعتبر است.');
    return {kind,...expected};
  }
  function check(m){
    const fail=reason=>({ok:false,reason,applied:false});
    if(!m||Object.getPrototypeOf(m)!==Object.prototype||Reflect.ownKeys(m).length!==6||
       !['kind',...Object.keys(expected)].every(k=>Object.getOwnPropertyDescriptor(m,k)?.enumerable&&
       Object.hasOwn(Object.getOwnPropertyDescriptor(m,k),'value')))return fail('فقط فرادادهٔ ساختگی با شش فیلد مجاز است.');
    if(!['settings','update'].includes(m.kind))return fail('نوع ورودی نامعتبر است.');
    const reasons={model:'مدل',revision:'بازبینی',build:'نسخهٔ پایه',schema:'قالب',integrity:'وضعیت صحت'};
    for(const k of Object.keys(expected))if(m[k]!==expected[k])return fail(reasons[k]+' سازگار نیست.');
    return {ok:true,reason:'فقط فرادادهٔ فرضی منطبق است. اصالت بررسی نشده است.',applied:false};
  }
  const api=Object.freeze({sample,check});
  if(typeof module==='undefined')globalThis.Metadata=api;else module.exports=api;
})();
