/** Intern repeated immutable resource records; preserve every catalog value and key order. */
export function catalogSource(catalog) {
  const records=[],indices=new Map();
  const encode=value=>{
    if(Array.isArray(value))return '['+value.map(encode).join(',')+']';
    if(value && typeof value==='object'){
      if(typeof value.namespace==='string' && typeof value.key==='string' && typeof value.contentVersion==='string'){
        const text=JSON.stringify(value);let index=indices.get(text);
        if(index===undefined){index=records.length;indices.set(text,index);records.push(text);}
        return `resources[${index}]`;
      }
      return '{'+Object.entries(value).map(([key,child])=>JSON.stringify(key)+':'+encode(child)).join(',')+'}';
    }
    return JSON.stringify(value);
  };
  const body=encode(catalog);
  return '/* Generated from verified DR02 plans; edit scripts/permissions.mjs. */\n'
    +'function npcFreezeCatalog(v){if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.values(v).forEach(npcFreezeCatalog);Object.freeze(v);}return v;}\n'
    +`const resources=[${records.join(',')}];\nexport const NPC_RENDER_CATALOG = npcFreezeCatalog(${body});\n`;
}
