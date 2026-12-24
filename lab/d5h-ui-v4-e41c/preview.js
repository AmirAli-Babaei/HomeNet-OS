// Transactions belong to one in-memory scenario. No host clock or persistent store.
(() => {
  'use strict';
  const policy = typeof module === 'undefined' ? globalThis.Policy : require('./policy.js');
  const committed = new WeakSet();
  function begin(state,candidate,ttl=30) {
    if (!Number.isSafeInteger(ttl) || ttl<=0 || !Number.isSafeInteger(state.now+ttl))
      throw new TypeError('مهلت پیش‌نمایش نامعتبر است.');
    const proposal = policy.propose(state,candidate);
    if (!proposal.ok) return {...proposal,preview:null};
    const snapshot = JSON.stringify(state), draft = structuredClone(candidate);
    const summary = Object.freeze({
      from:state.generation,to:proposal.state.generation,created:state.now,expires:state.now+ttl,
      actor:'lab-operator',applied:false
    });
    let closed = false;
    function confirm(current,at,local) {
      const fail = reason => ({state:current,reason,ok:false,applied:false});
      if (!Number.isSafeInteger(at) || at<summary.created || typeof local!=='boolean')
        throw new TypeError('تأیید نامعتبر است.');
      policy.validate(current);
      if (closed || committed.has(state) || committed.has(current) || JSON.stringify(current)!==snapshot) {
        closed = true;
        return fail('STALE');
      }
      if (at>=summary.expires) {
        closed = true;
        return fail('EXPIRED');
      }
      if (!local) return fail('NO_LOCAL_CONFIRMATION');
      closed = true;
      const result = policy.propose(current,draft);
      if (!result.ok) return result;
      committed.add(state);
      committed.add(current);
      return {...result,reason:'LAB_ACCEPTED'};
    }
    return {state,preview:summary,confirm,ok:true,applied:false};
  }
  const api = Object.freeze({begin});
  if (typeof module==='undefined') globalThis.Preview=api;
  else module.exports=api;
})();