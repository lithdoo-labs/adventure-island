import {identity,immutableData,requireContract} from './definitions.mjs';

/** Result data, never an HP ledger or a promise of external atomicity. */
export function businessResult({status,facts=[],reactions=[],reason=null}) {
  requireContract(['applied','noop','miss','rejected','cancelled','error'].includes(status),'INVALID_RESULT');
  const ids=new Set();
  for(const fact of facts){identity(fact.id);requireContract(!ids.has(fact.id),'DUPLICATE_FACT');ids.add(fact.id);}
  return immutableData({status,facts,reactions,reason});
}

/** A resolver runs only in the Map's private candidate. Publication retains the Map's original install semantics. */
export function prepareBusiness(map,occurrence,resolve) {
  const input=immutableData(occurrence);identity(input.id);
  let ticket=map.prepare(draft=>businessResult(resolve(draft,input)));
  if(['rejected','cancelled','error'].includes(ticket.result.status)){
    const result=ticket.result;ticket=map.prepare(()=>result);
  }
  return Object.freeze({result:ticket.result,assertCurrent:ticket.assertCurrent,
    publish:callback=>ticket.publish(()=>callback?.(ticket.result)),commit:()=>ticket.commit()});
}
