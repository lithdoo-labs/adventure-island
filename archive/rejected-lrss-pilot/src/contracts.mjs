export function invariant(condition, message) { if (!condition) throw new TypeError(message); }
export function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze); Object.freeze(value);
  }
  return value;
}
export const copy = value => structuredClone(value);
export const observe = value => freeze(copy(value));
export function finite(value, label) { invariant(Number.isFinite(value), `${label} must be finite`); return value; }
export function frameAt(action, elapsed) {
  const duration = action.frames.reduce((n,f)=>n+(f.durationMs??0),0);
  let phase = action.loop && duration>0 ? elapsed%duration : elapsed;
  for(let i=0;i<action.frames.length;i++) {
    const durationMs=action.frames[i].durationMs;
    if(durationMs===null || phase<durationMs || i===action.frames.length-1)return action.frames[i];
    phase-=durationMs;
  }
  throw new TypeError('Empty action');
}
export const durationOf = action => action.frames.reduce((n,f)=>n+(f.durationMs??0),0);
export function worldRect(rect, movement, sourceFacing='left') {
  if(!rect)return null;
  const [l,t,r,b]=rect, x=movement.worldX,y=movement.worldY;
  return movement.facing===sourceFacing ? [x+l,y+t,x+r,y+b] : [x-r,y+t,x-l,y+b];
}
export const overlaps = (a,b) => Boolean(a&&b&&a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]);
