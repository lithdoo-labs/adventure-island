import { composeInternalPaintPlan } from '../../../../../../src/presentation/components/ms-avatar/src/compose-internal-plan.mjs';
import { avatarVisualItems, avatarVisualRects } from '../../../../../../src/presentation/components/ms-avatar/src/visual-geometry.mjs';
import { validateAvatarRenderData } from '../../../../../../src/presentation/components/ms-avatar/src/avatar-render-data.mjs';
import { validateActionClip } from '../../../../../../src/presentation/components/ms-avatar/src/action-clip.mjs';
import { validateMorphData } from '../../../../../../src/presentation/components/ms-skill-visual/src/validate.mjs';
import { freezeDeep } from '../../combat/mob/mob-contract.mjs';

/** Compile prepared render plans once; never infer height from contact lt/rb or DOM. */
export function buildBodyVisualPlan(body) {
  if (body.tag === 'ms-morph') {
    validateMorphData(body.data);
    return freezeDeep({kind:'morph',actions:Object.fromEntries(Object.entries(body.data.actions).map(([name,clip])=>[name,
      clip.frames.map(f=>({top:-f.origin[1],height:f.height}))]))});
  }
  if (body.tag !== 'ms-avatar') throw new TypeError('missing prepared body visual plan');
  validateAvatarRenderData(body.data);
  const clips = Object.fromEntries(body.children.map(n=>[n.attrs.name,validateActionClip(n.data.clip)]));
  if (!Object.keys(clips).length) throw new TypeError('empty prepared body actions');
  const expressions = {};
  for (const [name,expression] of Object.entries(body.data.expressions)) {
    const plan = composeInternalPaintPlan({...body.data,expressions:{[name]:expression}},clips);
    expressions[name] = Object.fromEntries(Object.entries(plan.actions).map(([action,clip])=>[action,clip.frames.map(frame=>
      plan.expression.frames.map(e=>{
        const {layout,positioned} = avatarVisualItems(frame,plan.zOrder,frame.showFace === false ? [] : e.layers);
        const rects = avatarVisualRects(frame,layout,positioned,'left');
        if (!rects.length) throw new TypeError('empty prepared visual body');
        const top = Math.floor(Math.min(...rects.map(r=>r.top)));
        return {top,height:Math.ceil(Math.max(...rects.map(r=>r.bottom)))-top};
      }))]));
  }
  return freezeDeep({kind:'avatar',expressions});
}

export function bodyNumberAnchor(plan, {action,frameIndex,expression = 'default',expressionFrameIndex = 0,worldX,worldY}) {
  if (![worldX,worldY].every(n=>Number.isFinite(n) && Math.abs(n)<=1000000)
    || !Number.isSafeInteger(frameIndex) || frameIndex < 0 || !Number.isSafeInteger(expressionFrameIndex) || expressionFrameIndex < 0) throw new TypeError('invalid visual anchor selection');
  const box = plan?.kind === 'morph' ? plan.actions[action]?.[frameIndex] : plan?.expressions?.[expression]?.[action]?.[frameIndex]?.[expressionFrameIndex];
  if (!box || !Number.isFinite(box.top) || box.height <= 0 || Math.abs(worldY+box.top)>1000000) throw new TypeError('missing prepared body visual frame');
  return Object.freeze({worldX,worldY:worldY+box.top});
}
