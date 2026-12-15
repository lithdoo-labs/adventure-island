/** Exercise the installed content through the same decoders and attack transactions as the game. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {decodeEntry} from './field-codec.mjs';
import {loadSkillPresentationPlan,skillResourcesRenderNode} from '../../systems/adventure-map/presentation/combat/skill-presentation.mjs';
import {loadFormPlan} from '../../systems/adventure-map/presentation/combat/form-plan.mjs';
import {prepareSkillMap,loadSkillPlayer} from '../../systems/adventure-map/combat/mob/mob-skill-content.mjs';
import {withFormAttacks} from '../../systems/adventure-map/combat/player/player-attack-content-plan.mjs';
import {withAttackResources} from '../../systems/adventure-map/presentation/combat/attack-feedback-projection.mjs';
import {createAttackRandomSequence} from '../../systems/adventure-map/combat/player/player-attack-random.mjs';
import {createAttackMapState,createPlayerAttackState,beginPlayerAttack,stepPlayerAttackTick} from '../../systems/adventure-map/combat/player/player-attack-state.mjs';
import {prepareContactVisuals} from '../../systems/adventure-map/combat/contact/contact-runtime.mjs';
import {playerBodies} from '../../systems/adventure-map/hosts/logical-definitions.mjs';
import {createBodyActionState,admitSkill,applyAdmission} from '../../systems/adventure-map/avatar/avatar-body-action.mjs';

export async function verifyFormSkills(payload) {
  const entries = new Map(payload.content.map(e=>[e.namespace+'/'+e.key,e]));
  const read = (ns,key) => Buffer.from(entries.get(ns+'/'+key).body,'base64');
  const stamp = JSON.parse(read('struct.AdventureFieldPlan','bootstrap')).skillStamp;
  if (!stamp) {
    assert.ok(!entries.has('struct.AdventurePlayerSkillPlan/travel.v1'));
    return null;
  }
  const content = {
    async record(_,ns,key) {return {value:JSON.parse(read(ns,key))};},
    async group(_,ns,key) {return {rows:read(ns,key).toString().trim().split(/\r?\n/).map(JSON.parse)};},
    async resource(_,ns,key) {return {contentVersion:'sha256:'+createHash('sha256').update(read(ns,key)).digest('hex')};},
  };
  const field = decodeEntry(entries.get('struct.AdventureFieldPlan/map200010000'));
  const map = await prepareSkillMap(field.mobPlan);
  const avatar = field.root.children.find(c=>c.key==='player:adventure').children[0];
  const legacy = await loadSkillPresentationPlan(content,null,{includeDamageGlyphs:true});
  const base = await loadSkillPlayer(content,null,map);
  const plan = await loadFormPlan(content,null,stamp,avatar,legacy);
  const attacks = withFormAttacks(base,plan);
  prepareContactVisuals(avatar,plan);
  playerBodies(plan,avatar,stamp);
  for (const [name,form] of Object.entries(plan.forms)) {
    const attackButtons = Object.keys(form.bindings).filter(key=>Object.hasOwn(attacks.skills,form.bindings[key]));
    assert.equal(attackButtons.length,2);
    for (const button of attackButtons) for (const facing of ['left','right']) {
      const body = createBodyActionState(1);
      function press(key) {
        const admission = admitSkill(body,{plan,button:key,locomotion:'stand',facing});
        assert.ok(admission.accepted,JSON.stringify(admission));
        applyAdmission(body,admission,plan,{locomotion:'stand',facing});
      }
      if (name !== 'normal') press(Object.keys(plan.forms.normal.bindings).find(k=>plan.forms.normal.bindings[k]===form.enterSkill));
      press(button);
      const skill = body.activeCast.skillId;
      assert.equal(skill,form.bindings[button]);
      let view = createAttackMapState({plan:map,instanceGeneration:1,attackRngState:createAttackRandomSequence(Array(64).fill(42))});
      const start = createPlayerAttackState({map:view,contentPlan:attacks,sceneEpoch:1});
      let {state} = beginPlayerAttack(start,body.activeCast,{ready:true,crossMapPreparing:false});
      const targets = view.mobs.map((mob,i)=>({instanceId:mob.instanceId,worldX:(facing==='left'?-1:1)*60,
        worldY:0,facing:'left',action:map.placements[i].kind==='free'?'fly':'stand',frameIndex:0}));
      let sequence = 0, nodes = new Set();
      while (state.cast && state.atMs < 4000) {
        const step = stepPlayerAttackTick(state,view,{sceneEpoch:1,mapGeneration:1,atMs:state.atMs+20,
          player:{worldX:0,worldY:0},targets,cancel:null,eventSequence:sequence,numberSlots:8});
        assert.equal(step.kind,'stepped',JSON.stringify(step.state.error));
        state=step.state; view=step.map; sequence=step.eventSequence;
        assert.ok(step.outcomes.length<=attacks.skills[skill].maxTargets);
        for (const hit of step.outcomes) {
          assert.equal(hit.kind,'damage');
          nodes.add(hit.nodeIndex);
        }
      }
      assert.equal(state.cast,null);
      assert.equal(nodes.size,attacks.policy.skills[skill].nodeTimesMs.length,skill+' '+facing);
    }
  }
  const manifest = (p,a) => withAttackResources(skillResourcesRenderNode(p),a).data.resources;
  return {current:manifest(plan,attacks),previous:manifest(legacy,base)};
}
