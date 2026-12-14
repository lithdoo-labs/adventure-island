/** A fixed explicit local face and bounded shared text rasters per viewport Frame. */
const NPC_FONT_SYMBOL=Symbol.for('adventure-island.npc-fonts.v1');
const npcFontRegistry=globalThis[NPC_FONT_SYMBOL]??{frames:new WeakMap(),serial:0};
if(!globalThis[NPC_FONT_SYMBOL])Object.defineProperty(globalThis,NPC_FONT_SYMBOL,{value:npcFontRegistry});
// Android exposes this same Noto SC face by its PostScript name, not its family name.
export const NPC_FONT_FACES=Object.freeze(['Microsoft YaHei','PingFang SC','Noto Sans CJK SC','NotoSansCJKsc-Regular']);
function npcFontError(message){return Object.assign(new Error('NPC_FONT_UNAVAILABLE '+message),{code:'NPC_FONT_UNAVAILABLE'});}
function npcNameLines(plan) {return plan.hideName||plan.sourceName===null?[]:[plan.sourceName+(plan.demoSuffix??''),...(plan.sourceFunc?[plan.sourceFunc]:[])];}
export function createNpcFontContext(document,{loadFace=async(family,local)=>new FontFace(family,`local("${local}")`).load(),
  createCanvas=()=>document.createElement('canvas'),glyphAvailable=null}={}) {
  let chosen=null,loading=null,closed=false,bytes=0;const rasters=new Map();
  async function face() {
    if(closed)throw npcFontError('Frame closed');if(chosen)return chosen;if(loading)return loading;
    if(npcFontRegistry.serial===Number.MAX_SAFE_INTEGER)throw npcFontError('font serial exhausted');
    const family='M87NpcFont'+(++npcFontRegistry.serial);
    loading=(async()=>{for(const local of NPC_FONT_FACES){let value;
      try{value=await loadFace(family,local);}catch{continue;}
      if(closed){document.fonts.delete(value);throw npcFontError('late face after close');}
      document.fonts.add(value);chosen={family,local,value};return chosen;
    }throw npcFontError('no explicit local CJK font');})().finally(()=>{loading=null;});
    return loading;
  }
  function evict(extraBytes=0) {
    for(const [key,r] of rasters){if(r.refs===0&&(rasters.size>=256||bytes+extraBytes>8*1024*1024)){rasters.delete(key);bytes-=r.bytes;r.canvas.width=r.canvas.height=0;}}
    if(rasters.size>=256||bytes+extraBytes>8*1024*1024)throw npcFontError('text raster budget');
  }
  function drawGlyph(canvas,ctx,text,font) {
    canvas.width=64;canvas.height=64;ctx.font=font;ctx.textBaseline='alphabetic';ctx.fillStyle='#fff';ctx.fillText(text,4,40);
    return ctx.getImageData(0,0,64,64).data;
  }
  function checkGlyphs(lines,font) {
    const chars=[...new Set(lines.join(''))].filter(c=>!/^\s$/u.test(c));
    if(glyphAvailable){for(const c of chars)if(!glyphAvailable(c,chosen))throw npcFontError('missing glyph '+c);return;}
    const probe=createCanvas(),ctx=probe.getContext('2d',{willReadFrequently:true});
    const missing=drawGlyph(probe,ctx,'\u{10ffff}',font),replacement=drawGlyph(probe,ctx,'\ufffd',font);
    for(const c of chars){const pixels=drawGlyph(probe,ctx,c,font);
      if(!pixels.some((v,i)=>i%4===3&&v>0)||pixels.every((v,i)=>v===missing[i])||pixels.every((v,i)=>v===replacement[i])){probe.width=probe.height=0;throw npcFontError('missing glyph '+c);}}
    probe.width=probe.height=0;
  }
  return Object.freeze({
    async acquire(plan) {
      const lines=npcNameLines(plan);if(!lines.length)return {canvas:null,width:0,height:0,release(){}};
      const chosenFace=await face();if(closed)throw npcFontError('closed');
      const key=JSON.stringify([chosenFace.family,lines]),font=`12px "${chosenFace.family}"`;
      let raster=rasters.get(key);
      if(!raster) {
        if(lines.some(line=>[...line].length>64))throw npcFontError('name length');
        checkGlyphs(lines,font);const canvas=createCanvas(),ctx=canvas.getContext('2d');ctx.font=font;
        const metrics=lines.map(line=>ctx.measureText(line));
        const width=Math.max(...metrics.map(m=>Math.ceil(m.width)+5));
        const ascent=Math.ceil(Math.max(...metrics.map(m=>m.actualBoundingBoxAscent))),descent=Math.ceil(Math.max(...metrics.map(m=>m.actualBoundingBoxDescent)));
        const lineHeight=ascent+descent+4,height=lines.length*lineHeight+lines.length-1;
        if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>512||height>64)throw npcFontError('name canvas bounds');
        const cost=4*width*height;evict(cost);canvas.width=width;canvas.height=height;ctx.font=font;ctx.textBaseline='alphabetic';
        for(let i=0;i<lines.length;i++){const top=i*(lineHeight+1);ctx.fillStyle='rgba(0,0,0,'+(160/255)+')';ctx.fillRect(0,top,width,lineHeight);
          ctx.fillStyle='#ffff00';ctx.fillText(lines[i],2,top+ascent+2);}
        raster={canvas,width,height,bytes:cost,refs:0};rasters.set(key,raster);bytes+=cost;
      }
      raster.refs++;let released=false;
      return {canvas:raster.canvas,width:raster.width,height:raster.height,release(){if(released)return;released=true;raster.refs--;}};
    },
    diagnostics(){return {face:chosen?.local??null,rasters:rasters.size,refs:[...rasters.values()].reduce((s,r)=>s+r.refs,0),bytes,closed};},
    close(){if(closed)return;closed=true;if(chosen)document.fonts.delete(chosen.value);for(const r of rasters.values())r.canvas.width=r.canvas.height=0;rasters.clear();bytes=0;},
  });
}
export function getNpcFontContext(frame) {
  let context=npcFontRegistry.frames.get(frame);if(!context){context=createNpcFontContext(frame.ownerDocument);npcFontRegistry.frames.set(frame,context);}return context;
}
export function closeNpcFontContext(frame){npcFontRegistry.frames.get(frame)?.close();npcFontRegistry.frames.delete(frame);}
