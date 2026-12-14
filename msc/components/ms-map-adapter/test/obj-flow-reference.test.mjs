import {worldTravelRoot} from "../../../../tests/helpers/world-travel-fixture.mjs";
import assert from 'node:assert/strict';
import test from 'node:test';
import {buildMapProjection} from '../src/index.mjs';
import {layoutObjFlowView} from '../src/obj-flow.mjs';
import {OBJ_FLOW_POLICY,objRepeatBounds,objFlowMotion,objFlowCopies} from '../src/obj-flow-geometry.mjs';
import {validateMapObjectData} from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import {referenceMotionOffset} from '../src/back-layout.mjs';

function layout(flow,cx=0,cy=0,rx=10,ry=-20){return layoutObjFlowView({bounds:{x:-13,y:-17},placement:{flow,cx,cy,rx,ry,
  policy:OBJ_FLOW_POLICY,repeatBounds:{left:-300,top:-200,right:700,bottom:600}},frameWidth:25,frameHeight:34,
  anchorOffsetX:12,anchorOffsetY:17,cameraX:-31,cameraY:-20,viewport:{width:800,height:600}}).layout;}

test('reference Obj spacing uses the explicit field rectangle, not frame or Back scale',()=>{
 const rect=objRepeatBounds([{x1:-300,y1:-200,x2:700,y2:600}]);assert.deepEqual(rect,{left:-300,top:-200,right:700,bottom:600});
 const l=layout(2);assert.equal(l.tileStepY,800);assert.equal(l.tileStepX,0);assert.equal(l.canvasWidth,25);assert.equal(l.canvasHeight,600);
 const sparse=layout(2,0,5000);assert.equal(sparse.tileStepY,5000);assert.equal(sparse.canvasHeight,600);
 const both=layout(3,300,200);assert.equal(both.tileStepX,300);assert.equal(both.tileStepY,200);
 assert.throws(()=>layout(3,1,1),/copy budget/);
});
test('reference motion selects ry for 2 and rx for 3, with signed 100px initial phase',()=>{
 assert.deepEqual(objFlowMotion(2,10,-20),{initialX:0,initialY:100,pixelsPerMsX:0,pixelsPerMsY:-.1});
 assert.deepEqual(objFlowMotion(3,10,-20),{initialX:-100,initialY:-100,pixelsPerMsX:.05,pixelsPerMsY:.05});
 assert.equal(objFlowMotion(3,0,50).pixelsPerMsY,0);assert.throws(()=>objFlowMotion(2,0,201),/budget/);
 for(let rate=-200;rate<=200;rate++)if(rate!==0){
  const duration=Math.trunc(20000/Math.abs(rate)),motion=objFlowMotion(2,null,rate);
  for(let cycles=1;cycles<=9;cycles++)assert.equal(referenceMotionOffset(motion.pixelsPerMsY,duration*cycles),Math.sign(rate)*100*cycles);
 }
});
test('visible grid follows world camera, time, frame origin and flip without changing periods',()=>{
 const l=layout(3,300,200),frame={width:25,height:34,origin:[12,17],flip:false};
 for(const camera of [{x:-31,y:-20},{x:147,y:-81}])for(const elapsed of [0,1000,123456]){
  const got=objFlowCopies(l,frame,camera.x,camera.y,elapsed);
  const expected=[];
  // Independent bounded world-grid enumeration, not the production range formula.
  for(let j=-50;j<=50;j++)for(let i=-50;i<=50;i++){
   const x=-1-camera.x-100+Math.trunc(elapsed*.05)+i*300-12;
   const y=0-camera.y-100+Math.trunc(elapsed*.05)+j*200-17;
   if(x+25>0&&x<800&&y+34>0&&y<600)expected.push({x,y});
  }
  assert.deepEqual(got,expected);
 }
 const vertical=layout(2,0,200);const plain=objFlowCopies(vertical,frame,0,0,0),flipped=objFlowCopies(vertical,{...frame,flip:true},0,0,0);
 assert.equal(flipped[0].x-plain[0].x,-1);assert.equal(vertical.tileStepY,200);
});
test('all five actual vertical placements project and pass renderer admission, including sparse frame ids',async()=>{
 for(const [mapId,count]of[['230010001',2],['230010200',3]]){
  const p=await buildMapProjection({gameRoot:worldTravelRoot,mapId,viewport:{width:800,height:600}});
  const nodes=p.projection.root.children.filter(n=>n.data.source?.policy===OBJ_FLOW_POLICY);assert.equal(nodes.length,count);
  for(const n of nodes){assert.equal(validateMapObjectData(n.data).ok,true);assert.equal(n.data.source.flow,2);assert.ok(n.data.source.ry<0);
   const wrong=structuredClone(n.data);wrong.layout.tileStepY++;assert.equal(validateMapObjectData(wrong).ok,false);
   for(const mutate of [d=>delete d.source.ry,d=>d.source.policy='unknown',d=>d.source.rx=201,d=>d.source.flow=4,
    d=>d.source.cy=-1,d=>d.source.repeatBounds.bottom=d.source.repeatBounds.top,d=>d.layout.flowMotion.initialY=0,
    d=>d.layout.canvasHeight--,d=>d.frames[0].draw.origin[1]=10000]){
     const invalid=structuredClone(n.data);mutate(invalid);assert.equal(validateMapObjectData(invalid).ok,false);
   }
  }
  if(mapId==='230010001')assert.deepEqual(nodes.find(n=>n.key.endsWith(':22')).data.frames.map(f=>f.frame),[0,1,2,3,5,6]);
  assert.equal(p.scene.diagnostics.filter(d=>d.code==='UNSUPPORTED'&&d.flow===2).length,0);
 }
});
