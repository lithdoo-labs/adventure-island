/** Conservative retained Canvas estimates, separate from shared image reservations. */
import {batchCanvasTiles,batchSliceSurface,chooseBackCanvas} from '../../components/ms-field/src/elements.mjs';
import {FIELD_CANVAS_LIMITS} from '../../components/ms-field/src/limits.mjs';
import {COMPOSITE_CANVAS_LIMITS} from '../../components/ms-avatar/src/ms-avatar.mjs';
import {composeInternalPaintPlan} from '../../components/ms-avatar/src/compose-internal-plan.mjs';
import {avatarVisualItems,avatarVisualRects} from '../../components/ms-avatar/src/visual-geometry.mjs';
import {projectViewportRelayoutUpdates} from '../../systems/adventure-map/viewport-view-projection.mjs';
import {applyProjectionPatches} from '../../systems/adventure-map/render-node-patches.mjs';
import {ATTACK_PRESENTATIONS,attackClipAtSpeed,PRESENTATION_ATTACK_SPEED} from '../../systems/adventure-map/skill-presentation.mjs';

const clipPixels=clip=>Math.max(...clip.frames.map(f=>f.width*f.height));
const actionPixels=actions=>Math.max(...Object.values(actions).map(clipPixels));
const handoffDefault=300*150;
function avatarPixels(body,ratio) {
  const clips=Object.fromEntries(body.children.map(n=>[n.attrs.name,n.data.clip]));let max=0;
  for(const [name,expression] of Object.entries(body.data.expressions)) {
    const plan=composeInternalPaintPlan({...body.data,expressions:{[name]:expression}},clips);
    for(const clip of Object.values(plan.actions))for(const frame of clip.frames)for(const e of plan.expression.frames)for(const facing of ['left','right']) {
      const {layout,positioned}=avatarVisualItems(frame,plan.zOrder,frame.showFace===false?[]:e.layers);
      const rects=avatarVisualRects(frame,layout,positioned,facing);
      const w=Math.ceil((Math.ceil(Math.max(...rects.map(r=>r.right)))-Math.floor(Math.min(...rects.map(r=>r.left))))*ratio);
      const h=Math.ceil((Math.ceil(Math.max(...rects.map(r=>r.bottom)))-Math.floor(Math.min(...rects.map(r=>r.top))))*ratio);
      if(w>COMPOSITE_CANVAS_LIMITS.maxDeviceWidth||h>COMPOSITE_CANVAS_LIMITS.maxDeviceHeight||w*h>COMPOSITE_CANVAS_LIMITS.maxDevicePixels)throw new RangeError('COMPOSITE_TOO_LARGE');
      max=Math.max(max,w*h);
    }
  }
  return max;
}

export function accountSceneCanvases(plans,skillPlan,{viewport={width:1280,height:720},paintRatio=1}={}) {
  const effectSlots=Object.entries(ATTACK_PRESENTATIONS).map(([skillId,p])=>{
    const body=attackClipAtSpeed(skillPlan.morph.actions[p.action],PRESENTATION_ATTACK_SPEED);
    const reuseMs=body.frames.reduce((sum,f)=>sum+f.durationMs,0)+p.extraReuseMs;
    const effect=skillPlan.effects[skillId];
    return {skillId,reuseMs,durationMs:effect.durationMs,slots:Math.ceil(effect.durationMs/reuseMs),pixelsPerCanvas:clipPixels(effect.clip)};
  });
  const morphPixels=actionPixels(skillPlan.morph.actions);
  const transformPixels=Math.max(...Object.values(skillPlan.transformEffects).map(e=>clipPixels(e.clip)));
  const effectsPixels=effectSlots.reduce((sum,e)=>sum+2*e.slots*e.pixelsPerCanvas,0)+2*transformPixels;
  const maps=[];
  for(const plan of plans) {
    const groups={};const rejections=[];
    const add=(name,count,pixels)=>{const g=groups[name]??={canvases:0,rgbaBytes:0};g.canvases+=count;g.rgbaBytes+=pixels*4;};
    let paintScratchPixels=0;
    const checked=(w,h)=>{
      if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1||w>FIELD_CANVAS_LIMITS.maxCanvasWidth||h>FIELD_CANVAS_LIMITS.maxCanvasHeight||w*h>FIELD_CANVAS_LIMITS.maxCanvasPixels)throw new RangeError('RESOURCE_LIMIT field Canvas');
      return w*h;
    };
    const children=applyProjectionPatches(plan.root.children,projectViewportRelayoutUpdates(plan.root.children,viewport,{cameraX:0,cameraY:0}));
    for(const node of children) {
      const d=node.data;
      try {
        if(node.tag==='ms-world-item') {
          const body=node.children.find(n=>n.tag==='ms-avatar');
          if(!body)throw new TypeError('unaccounted world body');
          const ordinary=avatarPixels(body,paintRatio);
          add('playerBody',2,Math.max(ordinary,2*morphPixels));
          add('playerHandoff',1,Math.max(handoffDefault,ordinary,morphPixels));
          continue;
        }
        if(node.tag==='ms-map-batch') {
          const tiles=batchCanvasTiles(d.bounds.w,d.bounds.h,paintRatio);
          if(!tiles)throw new RangeError('RESOURCE_LIMIT batch Canvas');
          const pixels=tiles.map(t=>batchSliceSurface(t,paintRatio)).reduce((sum,s)=>sum+checked(s.deviceW,s.deviceH),0);
          add(node.tag,tiles.length,pixels);paintScratchPixels+=pixels;continue;
        }
        if(!['ms-map-back','ms-map-object','ms-portal-visual'].includes(node.tag))throw new TypeError(`unaccounted paint unit ${node.tag}`);
        const images=[d.image,...(d.frames??[]).map(f=>f.image),...Object.values(d.clips??{}).flatMap(c=>c.map(f=>f.image))].filter(Boolean);
        if(!images.length)throw new TypeError('missing Canvas image');
        const pixels=Math.max(...images.map(image=>{
          if(node.tag==='ms-map-back') {
            const s=chooseBackCanvas(d.layout,image.source.w,image.source.h,paintRatio);
            if(!s)throw new RangeError('RESOURCE_LIMIT back Canvas');
            return checked(s.deviceW,s.deviceH);
          }
          return checked(Math.round((d.layout?.canvasWidth??image.source.w)*paintRatio),Math.round((d.layout?.canvasHeight??image.source.h)*paintRatio));
        }));
        add(node.tag,1,pixels);
        if(node.tag==='ms-map-object')paintScratchPixels+=pixels;
      } catch(error) {
        if(!(error instanceof RangeError))throw error;
        rejections.push({key:node.key,reason:error.message});
      }
    }
    const templates=new Map(plan.mobPlan.templates.map(t=>[t.templateId,t]));
    for(const p of plan.mobPlan.placements) {
      add('mobBody',1,actionPixels(templates.get(p.templateId).actions));
      add('mobHandoff',1,handoffDefault);
    }
    add('effects',2*(effectSlots.reduce((sum,e)=>sum+e.slots,0)+1),effectsPixels);
    add('damageNumbers',8,8*128*64);
    maps.push({mapId:plan.mapId,groups,retainedRgbaBytes:Object.values(groups).reduce((sum,g)=>sum+g.rgbaBytes,0),
      canvases:Object.values(groups).reduce((sum,g)=>sum+g.canvases,0),paintScratchRgbaBytes:paintScratchPixels*4,rejections});
  }
  return {viewport,paintRatio,effectSlots,maps,rejectedMaps:maps.filter(m=>m.rejections.length).map(m=>m.mapId),
    maximumMap:maps.filter(m=>!m.rejections.length).sort((a,b)=>b.retainedRgbaBytes-a.retainedRgbaBytes)[0]??null,
    notes:['RGBA estimates, not measured GPU/JS/heap allocation. No aggregate Canvas hard limit exists.',
      'All frames/expressions/facings; per-instance Mob canvases; hidden handoff defaults; Morph/effect visible plus private stage; eight maximum-size numbers.',
      'Effect concurrency is bounded conservatively per skill by ceil(effect duration / reuse interval), plus one transform slot; body busy rules can only reduce this.',
      'Retained bytes maximize each owner independently. A player has one Avatar or two Morph surfaces, plus one retained handoff.',
      'Scratch sums one repaint worth of all batch/object temporary surfaces; garbage collection and browser buffer duplication are not bounded by this estimate.',
      'Rejected paint-ratio scenarios are partial totals and cannot be used as a successful-scene estimate. Paint ratio is not raw devicePixelRatio.']};
}
