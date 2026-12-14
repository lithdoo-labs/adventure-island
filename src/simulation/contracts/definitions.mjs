/** Versioned logical data. No resources, product levels, policy or runtime handles. */
export const CONTRACT_VERSION = 1;
export class ContractError extends TypeError {
  constructor(code, detail = '') { super(`${code}${detail ? ': ' + detail : ''}`); this.code = code; }
}
export const requireContract = (condition, code) => { if (!condition) throw new ContractError(code); };
export function immutableData(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') { requireContract(Number.isFinite(value), 'INVALID_NUMBER'); return value; }
  requireContract(value && (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype), 'EXPECTED_DATA');
  return Object.freeze(Array.isArray(value) ? value.map(immutableData) : Object.fromEntries(Object.entries(value).map(([k,v])=>[k,immutableData(v)])));
}
export const identity = value => { requireContract(typeof value === 'string' && value.length > 0, 'INVALID_ID'); return value; };
const natural = value => requireContract(Number.isSafeInteger(value) && value >= 0, 'INVALID_TIME');
function header(kind, input) {
  requireContract(input?.version === CONTRACT_VERSION, 'UNSUPPORTED_VERSION');
  return {kind,version:input.version,id:identity(input.id),revision:identity(input.revision)};
}
export function defineGeometry(input) {
  const {purpose,rect}=input; identity(purpose);
  requireContract(rect && ['left','right','top','bottom'].every(k=>Number.isFinite(rect[k])) && rect.left <= rect.right && rect.top <= rect.bottom, 'INVALID_GEOMETRY');
  return immutableData({purpose,rect:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom}});
}
export function defineAction(input) {
  const result=header('action',input); requireContract(Array.isArray(input.frames) && input.frames.length > 0, 'INVALID_FRAMES');
  requireContract(['once','loop','hold','freeze-first'].includes(input.playback), 'INVALID_PLAYBACK');
  return immutableData({...result,playback:input.playback,frames:input.frames.map(f=>{
    if(input.playback==='freeze-first')requireContract(f.durationMs===null||Number.isSafeInteger(f.durationMs)&&f.durationMs>=0,'INVALID_TIME');else natural(f.durationMs);return {durationMs:f.durationMs,geometry:(f.geometry??[]).map(defineGeometry)};
  })});
}
export function defineBody(input) {
  const result=header('body',input); requireContract(Array.isArray(input.actions), 'INVALID_ACTIONS');
  const actions=input.actions.map(identity);requireContract(new Set(actions).size===actions.length, 'DUPLICATE_ACTION');
  return immutableData({...result,actions,movement:input.movement??{},geometry:(input.geometry??[]).map(defineGeometry)});
}
export function defineMobTemplate(input) {
  const result=header('mob-template',input);
  const skills=(input.skills??[]).map(identity);
  const bindings=(input.bindings??[]).map(b=>({slot:identity(b.slot),skill:identity(b.skill),revision:identity(b.revision),action:identity(b.action)}));
  requireContract(new Set(bindings.map(b=>b.slot)).size===bindings.length,'DUPLICATE_BINDING');
  requireContract(bindings.every(b=>skills.includes(b.skill)),'MISSING_SKILL_BINDING');
  return immutableData({...result,body:identity(input.body),skills,bindings});
}
export function defineMap(input) {
  const result=header('map',input);requireContract(Array.isArray(input.slots), 'INVALID_SLOTS');
  const slots=input.slots.map(s=>({id:identity(s.id),template:identity(s.template),placement:immutableData(s.placement)}));
  requireContract(new Set(slots.map(s=>s.id)).size===slots.length, 'DUPLICATE_SLOT');
  return immutableData({...result,slots,geometry:input.geometry??{},movement:input.movement??{},dynamicSlots:input.dynamicSlots===true});
}
