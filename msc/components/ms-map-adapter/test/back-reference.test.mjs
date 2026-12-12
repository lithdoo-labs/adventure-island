import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {layoutBackView,backViewAttrsForCamera,horizontalScreenAnchor,verticalScreenAnchor,referenceMotionOffset} from '../src/back-layout.mjs';
const fixture=JSON.parse(await readFile(new URL('../../../../projects/world-travel/design/architecture/evidence/issue70-78/openms-background-reference.json',import.meta.url)));
test('all Back types match independently captured pinned OpenMS positions and visible copy ranges',()=>{
 assert.equal(fixture.cases.length,144);
 for(const c of fixture.cases){
  const {background:b,geometry:g,camera,viewport,expected:e}=c;
  const {layout:l}=layoutBackView({type:b.type,bounds:{x:c.baseX+g.x,y:c.baseY+g.y},placement:b,
   frameWidth:g.width,frameHeight:g.height,repeatFrameWidth:b.canvas.width,repeatFrameHeight:b.canvas.height,canvasScale:b.canvas.scale,viewport});
  const v=backViewAttrsForCamera(l,camera.x,camera.y),scroll=referenceMotionOffset(l.scroll?.pixelsPerMs??0,c.elapsedMs);
  const x=horizontalScreenAnchor(l,camera.x,scroll)??v.viewX-camera.x;
  const y=verticalScreenAnchor(l,camera.y,scroll)??v.viewY-camera.y;
  assert.equal(x,e.screenX+g.x,JSON.stringify(c));assert.equal(y,e.screenY+g.y,JSON.stringify(c));
  const ranges=(repeat,anchor,size,extent,period)=>{
   if(!repeat)return [0];const indexes=[];
   for(let i=-100;i<=100;i++)if(anchor+i*period+size>0&&anchor+i*period<extent)indexes.push(i);
   return indexes;
  };
  for(const [repeat,anchor,size,extent,period,first,last]of[
   [l.tileHorizontal,x,g.width,viewport.width,e.cx,e.firstX,e.lastX],
   [l.tileVertical,y,g.height,viewport.height,e.cy,e.firstY,e.lastY]]){
    const expected=Array.from({length:Math.max(0,last-first+1)},(_,i)=>first+i);
    assert.deepEqual(ranges(repeat,anchor,size,extent,period),expected);
  }
 }
});
