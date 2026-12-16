import {canonicalJson} from '../../../../../../src/content/identity/canonical-json.mjs';
import {validateMorphData,validateEffectData} from '../../../../../../src/presentation/components/ms-skill-visual/src/validate.mjs';
import {FORM_ATTACKS,FORM_NAMESPACE,FORM_KEY,validateFormConfig} from '../../avatar/form-skills.mjs';
import {buildPlayerContactPlan,contactRectFromPoints} from '../../combat/contact/contact-plan.mjs';
import {freezeDeep,requireMob} from '../../combat/mob/mob-contract.mjs';

const admitted = new WeakSet();
export const isFormPlan = plan => admitted.has(plan);

function effect(frames) {
  const clip = {sourceFacing:'left',playback:{mode:'hold'},frames};
  validateEffectData({clip});
  const durationMs = frames.reduce((total,frame) => total + frame.durationMs,0);
  requireMob(durationMs > 0,'empty attack effect');
  return {clip,durationMs,relation:'after'};
}

/** The initial field pins the whole overlay. The reviewed attack plan remains independently verified. */
export async function loadFormPlan(content,signal,stamp,avatar,base) {
  const {value} = await content.record('adventure',FORM_NAMESPACE,FORM_KEY,{signal});
  const bytes = new TextEncoder().encode(canonicalJson(value));
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  requireMob(stamp === 'sha256:'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),
    'Travel player skills differ from bootstrap');
  const {config,levels,bodies,effects,baseStamp} = value;
  validateFormConfig(config);
  const forms = {}, attacks = {}, use = {...base.effects};
  for (const [name,form] of Object.entries(config.forms)) {
    const actions = {};
    if (name === 'normal') {
      for (const child of avatar.children) if (child.tag === 'ms-action') {
        const {playback,frames} = child.data.clip;
        actions[child.attrs.name] = {playback,frames:frames.map(({durationMs})=>({durationMs}))};
      }
      forms.normal = {...form,actions};
      continue;
    }
    const rows = [], level = levels[form.enterSkill];
    requireMob(String(level.morph + 100) === form.morphId && level.time > 0,'invalid female morph');
    for (const [action,source] of Object.entries(bodies[form.morphId])) {
      const mode = ['stand','walk','prone','fly','sit','ladder','rope'].includes(action) ? 'loop' : 'hold';
      actions[action] = {sourceFacing:'left',playback:{mode},frames:source.map(r=>r.visual)};
      for (const row of source) rows.push({...row,action});
    }
    validateMorphData({actions});
    forms[name] = {...form,actions,contact:buildPlayerContactPlan(rows,actions),
      stats:{timeMs:level.time*1000,speed:level.speed,jump:level.jump}};
  }
  for (const [id,spec] of Object.entries(FORM_ATTACKS)) {
    const row = levels[id], clip = forms[spec.form].actions[spec.action];
    requireMob(row.action === spec.action && clip?.frames.reduce((sum,f)=>sum+f.durationMs,0) >= spec.nodes.at(-1)
      && (row.attackCount ?? 1) === spec.nodes.length,'invalid attack action or timing '+id);
    // Fist has no level bounds. Both CMS079 fist afterimages have this rectangle.
    const range = id === '5121007' ? contactRectFromPoints([-85,-60],[0,10]) : contactRectFromPoints(row.lt,row.rb);
    const maxTargets = id === '5121007' ? 1 : row.mobCount;
    requireMob(Number.isInteger(maxTargets) && maxTargets >= 1 && maxTargets <= 6,'invalid target count');
    const body = spec.form === 'normal' ? 'avatar' : 'morph/'+forms[spec.form].morphId;
    attacks[id] = {level:config.levels[id],sourceFacing:'left',range,maxTargets,body};
    if (spec.form !== 'super') {
      use[id] = effect(effects[id].use);
      if (id === '5111006' && effects[id].effect0) {
        use[id].columns = [0,1,2,3].map(i=>effect(effects[id]['effect'+i]));
      }
      attacks[id].effects = {hit:effect(effects[id].hit)};
      if (id === '5121007') {
        for (const track of ['hit0','hit1']) attacks[id].effects[track] = effect(effects[id][track]);
      }
    }
  }
  const result = freezeDeep({forms,attacks,baseStamp,stamp,effects:use,transformEffects:base.transformEffects,
    damageGlyphs:base.damageGlyphs,contact:forms.super.contact});
  admitted.add(result);
  return result;
}
