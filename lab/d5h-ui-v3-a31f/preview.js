// Optional synthetic change preview. No I/O. Only a snapshot returned by
// confirm() can replace a caller's in-memory policy.
'use strict';
const policy=require('./policy.js');
function begin(state,candidate,ttl=30){
  if(!Number.isSafeInteger(ttl)||ttl<=0||!Number.isSafeInteger(state.now+ttl))
    throw new TypeError('مهلت پیش‌نمایش نامعتبر است.');
  const proposal=policy.propose(state,candidate);
  if(!proposal.ok)return {...proposal,preview:null};
  // Keep the draft in an isolated closure. Expose a summary without names or URLs.
  const snapshot=structuredClone(state),draft=proposal.state;
  const summary=Object.freeze({
    from:snapshot.generation,to:draft.generation,created:snapshot.now,expires:snapshot.now+ttl,
    actor:'lab-operator',applied:false
  });
  const result=(current,reason)=>({state:current,reason,ok:false,applied:false});
  function confirm(current,at,local){
    if(!Number.isSafeInteger(at)||at<snapshot.now||typeof local!=='boolean')throw new TypeError('تأیید نامعتبر است.');
    if(current.generation!==snapshot.generation||JSON.stringify(current)!==JSON.stringify(snapshot))
      return result(current,'STALE');
    if(at>=summary.expires)return result(current,'EXPIRED');
    if(!local)return result(current,'NO_LOCAL_CONFIRMATION');
    return {...policy.propose(current,draft),reason:'LAB_ACCEPTED'};
  }
  return {state,preview:summary,confirm,ok:true,applied:false};
}
module.exports={begin};
