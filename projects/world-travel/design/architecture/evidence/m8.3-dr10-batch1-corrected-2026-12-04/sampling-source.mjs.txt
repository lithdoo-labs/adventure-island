/** Serialized into the test page. Uses capture-time geometry and CSS alpha. */
export async function matchForegroundCapture({native,screen,clip,before,after}) {
  const decode=async src=>{
    const bytes=Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0));
    const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
    c.getContext('2d').drawImage(image,0,0);image.close();
    return {width:c.width,height:c.height,data:c.getContext('2d').getImageData(0,0,c.width,c.height).data};
  };
  const source=await decode(native),actual=await decode(screen),samples=[];
  for(let y=1;y<source.height-1;y++)for(let x=1;x<source.width-1;x++){
    const i=(y*source.width+x)*4,rgb=[...source.data.slice(i,i+3)];
    if(source.data[i+3]!==255)continue;
    if([-1,0,1].every(dy=>[-1,0,1].every(dx=>{
      const j=((y+dy)*source.width+x+dx)*4;
      return source.data[j+3]===255&&rgb.every((v,k)=>Math.abs(v-source.data[j+k])<=2);
    })))samples.push({x,y,rgb});
  }
  let greenPixels=0;
  for(let i=0;i<actual.data.length;i+=4)if(actual.data[i]===0&&actual.data[i+1]===255&&actual.data[i+2]===0)greenPixels++;
  const candidates=[before,...after.frames.filter(f=>f.at>=before.at-20&&f.at<=after.snapshot.at),after.snapshot]
    .filter(f=>f.eventId===before.eventId&&f.connected&&f.age<1000&&f.opacity>=0.15);
  let best={matched:0,total:samples.length,score:0};
  for(const frame of candidates)for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
    let matched=0;
    for(const s of samples){
      const x=Math.floor(frame.rect.x-clip.x+s.x)+dx,y=Math.floor(frame.rect.y-clip.y+s.y)+dy;
      if(x<0||y<0||x>=actual.width||y>=actual.height)continue;
      const i=(y*actual.width+x)*4;
      const expected=s.rgb.map((v,j)=>Math.round(v*frame.opacity+(j===1?255:0)*(1-frame.opacity)));
      if(expected.every((v,j)=>Math.abs(v-actual.data[i+j])<=5))matched++;
    }
    const score=matched/samples.length;
    if(score>best.score)best={matched,total:samples.length,score,age:frame.age,opacity:frame.opacity,rect:frame.rect,dx,dy};
  }
  return {best,greenPixels,candidateCount:candidates.length,formula:'sourceRGB * CSS opacity + green * (1 - CSS opacity)'};
}
