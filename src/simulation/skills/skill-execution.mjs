/** A persistent execution's node cursor is independent of Actor body/action life.
 * Schedule and validation belong to the adapter; this supplies no skill registry,
 * default clock, target policy, cancellation rule or damage/Reaction schema.
 */
export function executionNodeDue(execution,schedule,age,assert) {
  if (schedule[execution.nextNodeIndex]>age) return false;
  // A birth event belongs to the first transaction. Its cursor advances exactly once.
  const birth=execution.nextNodeIndex===0 && execution.elapsedMs===0 && schedule[0]===0;
  assert(birth || schedule[execution.nextNodeIndex]>execution.elapsedMs,'attack node cursor inconsistent with clock');
  return true;
}
/** Prepare a business response before installation. Failure discards this new
 * node and lets the adapter settle earlier committed facts exactly once. A
 * failing fallback propagates; no live writes or compensating rollback here.
 */
export function prepareExecutionResult(result,prepare,reject) {
  try { return {result,prepared:prepare(result)}; }
  catch(error) { result=reject(error); return {result,prepared:prepare(result)}; }
}

/** Shared execution transaction. Validation, resolution and termination are product ports.
 * Exceptions discard only this occurrence. Termination sees the last committed state.
 */
export function advanceExecution(state,map,input,{stale,validate,resolve,finish,own,result,context,definition,errorCode}) {
  if(stale())return result('stale',state,context.map,state.eventSequenceFloor);
  let atMs=state.atMs,sequence=state.eventSequenceFloor;
  try {
    validate((time,eventSequence)=>{atMs=time;sequence=eventSequence;});
    const base={...state,atMs,eventSequenceFloor:sequence};
    if(input.cancel)return finish(own(base,context));
    if(!state.cast||state.error)return result('stepped',own(base,context),map,sequence);
    const cast=state.cast,age=atMs-cast.startedAtMs;
    const nextCast={...cast,elapsedMs:age,targetSummaries:[...cast.targetSummaries]};
    return resolve({base,cast,nextCast,age,atMs,definition});
  } catch(error) {
    return finish(own({...state,atMs,eventSequenceFloor:sequence,
      error:Object.freeze({code:errorCode,message:String(error.message)})},context),'error');
  }
}
