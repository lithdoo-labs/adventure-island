/** MSC appearance definitions bind logical actions to display clips and resource identities. */
export function defineAppearance({version,id,revision,body,actions}) {
  if(version!==1||![id,revision,body].every(v=>typeof v==='string'&&v.length)||!Array.isArray(actions))throw new TypeError('Invalid Appearance');
  const value=structuredClone({version,id,revision,body,actions});
  const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
  const names=new Set();
  for(const action of value.actions){
    if(typeof action.id!=='string'||names.has(action.id)||!Array.isArray(action.resources))throw new TypeError('Invalid Appearance action');
    names.add(action.id);
    for(const resource of action.resources)if(!['namespace','key','contentVersion'].every(k=>typeof resource[k]==='string'&&resource[k].length))throw new TypeError('Invalid Appearance resource');
  }
  return freeze(value);
}
