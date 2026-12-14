/** Shared synchronous painter for visible bodies and a map-scoped preparation sample. */
export function paintNpcPrepared({data:d,state:s,bitmaps,text,layers,ratio,previous=null}){
  const bodyBounds=d.bodyClip.flipX?{...d.bodyClip.bounds,left:-d.bodyClip.bounds.right,right:-d.bodyClip.bounds.left}:d.bodyClip.bounds;
  const draws=[['body',d.bodyClip.frames[s.bodyFrame],bodyBounds,[0,0],d.bodyClip.flipX]];
  const translate=(b,o)=>({left:b.left+o[0],right:b.right+o[0],top:b.top+o[1],bottom:b.bottom+o[1]});
  if(d.screenPlan){const screen=d.screenPlan,b=screen.banner;draws.push(
    ['media',screen.media.frames[s.mediaFrame],translate(screen.media.bounds,screen.mediaOffset),screen.mediaOffset,false],
    ['banner',b,translate({left:-b.origin[0],top:-b.origin[1],right:b.width-b.origin[0],bottom:b.height-b.origin[1]},screen.bannerOffset),screen.bannerOffset,false]);}
  if(s.markerSemantic!=='none'){const c=d.markerClips[s.markerSemantic],o=[-(c.bounds.left+c.bounds.right)/2,d.bodyClip.bounds.top-8-c.bounds.bottom];
    draws.push(['marker',c.frames[s.markerFrame],translate(c.bounds,o),o,false]);}
  const name=text?.canvas?{left:-text.width/2,top:2,right:text.width/2,bottom:2+text.height}:null;
  for(const b of [...draws.map(d=>d[2]),...(name?[name]:[])]){
    const w=Math.round(Math.ceil(b.right-b.left)*ratio),h=Math.round(Math.ceil(b.bottom-b.top)*ratio);
    if(!Number.isFinite(ratio)||ratio<=0||ratio>4||w<1||h<1||w>2048||h>2048||w*h>4194304)throw new RangeError('RESOURCE_LIMIT NPC Canvas');}
  function surface(key,b){const c=layers[key],w=Math.ceil(b.right-b.left),h=Math.ceil(b.bottom-b.top);
    if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);}
    Object.assign(c.style,{width:w+'px',height:h+'px',left:b.left+'px',top:b.top+'px'});c.hidden=false;
    const ctx=c.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);ctx.imageSmoothingEnabled=false;return ctx;}
  for(const [key,f,b,o,flip] of draws){
    // Previous is supplied only for the same prepared data, font lease and ratio.
    if(previous && (key==='banner' || (key==='body' && previous.bodyFrame===s.bodyFrame)
      || (key==='media' && previous.mediaFrame===s.mediaFrame)
      || (key==='marker' && previous.markerSemantic===s.markerSemantic && previous.markerFrame===s.markerFrame)))continue;
    const bitmap=bitmaps.get(`${f.resource.namespace}/${f.resource.key}/${f.resource.contentVersion}`);if(!bitmap)throw Error('NPC unprepared image');
    const ctx=surface(key,b);ctx.save();ctx.translate(o[0]-b.left,o[1]-b.top);if(flip)ctx.scale(-1,1);ctx.drawImage(bitmap,-f.origin[0],-f.origin[1]);ctx.restore();}
  for(const key of ['media','banner','marker'])if(!layers[key].hidden&&!draws.some(d=>d[0]===key)){layers[key].hidden=true;layers[key].width=layers[key].height=0;}
  if(previous)return;
  if(name)surface('name',name).drawImage(text.canvas,0,0);else{layers.name.hidden=true;layers.name.width=layers.name.height=0;}
}
