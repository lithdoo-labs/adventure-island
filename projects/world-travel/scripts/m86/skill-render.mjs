/** Pure projection from a complete isolated skill session to existing Field components. */
import { ordinaryBodyAppearance } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-plan.mjs';
import { bodyNumberAnchor } from '../../systems/adventure-map/presentation/combat/body-visual-plan.mjs';
import { planWorldRanks } from '../../systems/adventure-map/presentation/field/world-rank-plan.mjs';
import { attachedEffectOrderKey, mobWorldOrderKey, playerWorldOrderKey } from '../../../../src/content/map/world-order.mjs';
import { seekClipPresentation } from '../../../../src/presentation/components/ms-avatar/src/presentation-timing.mjs';
import { validateWorldItemTree } from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import { validateEffectData, validateEffectAttrs } from '../../../../src/presentation/components/ms-skill-visual/src/validate.mjs';
import { requireMob } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';
import { mobDecimalAttr } from '../../systems/adventure-map/presentation/field/mob-render-projection.mjs';
import { createHash } from 'node:crypto';

const slotOffset = { seal:-16, stun:0, slow:16 };
const skillKey = b => b.skillId + '/' + b.level;
const imageKey = r => r.namespace + '/' + r.key;

function timing(clip, age, alphaAt) {
  const mode = clip.playback.mode;
  const total = clip.frames.reduce((sum,f) => sum + (f.durationMs ?? 0),0);
  const phase = mode === 'freeze-first' || !total ? 0 : mode === 'loop' ? age % total : Math.min(age,total-1);
  const { frameIndex,elapsedWithinFrame } = mode === 'freeze-first' ? {frameIndex:0,elapsedWithinFrame:0} : seekClipPresentation(clip,phase);
  const frame = clip.frames[frameIndex], alpha = alphaAt(frameIndex);
  const opacity = alpha?.a0 == null && alpha?.a1 == null ? 255 :
    Math.floor((alpha.a0 ?? 255) + ((alpha.a1 ?? 255) - (alpha.a0 ?? 255)) * elapsedWithinFrame / (frame.durationMs || 1));
  return { 'frame-index':String(frameIndex), 'elapsed-ms':String(phase), opacity:String(opacity) };
}

export function createSkillRenderProjection(maps, skillPlan) {
  const bindings = new Map(skillPlan.templates.flatMap(t=>t.bindings.map(b=>[skillKey(b),b])));
  const appearances = new WeakMap(), clips = new WeakMap(), manifests = new WeakMap();
  function appearance(t) {
    if (!appearances.has(t)) appearances.set(t,{
      mirroring:t.mirroring, actions:Object.fromEntries(Object.entries(t.actions).map(([name,a])=>[name,ordinaryBodyAppearance(a)])),
      auxiliaryResources:t.auxiliaryResources, ...(t.skillBindings.length && { skillTemplate:t.templateId }),
    });
    return appearances.get(t);
  }
  function effectClip(raw, loop) {
    let variants = clips.get(raw);
    if (!variants) { variants = new Map(); clips.set(raw,variants); }
    if (!variants.has(loop)) variants.set(loop,{
      sourceFacing:'left', playback:{mode:loop?'loop':'hold'}, frames:raw.frames.map(f=>({
        durationMs:f.durationMs ?? 0, width:f.width,height:f.height,origin:f.origin,resource:f.resource,
      })),
    });
    return variants.get(loop);
  }
  return function project(state, {player, staticUnits = [], otherDynamics = [], bodyPoses = {}}) {
    const map = maps.get(state.mapId), room = state.rooms[state.mapId], epoch = state.contact.sceneEpoch;
    requireMob(state.session?.mapStamp === map.compatibilityStamp && map.skillContentStamp === skillPlan.compatibilityStamp,
      'incompatible skill render plan');
    if (state.movement) requireMob(player.worldX === state.movement.worldX && player.worldY === state.movement.worldY,
      'stale player motion for skill render');
    if (!manifests.has(map)) manifests.set(map,new Map(map.preparedImages.map(d=>[imageKey(d),d])));
    const manifest = manifests.get(map);
    const sessionKey = createHash('sha256').update(state.session.token).digest('hex').slice(0,20);
    const prefix = 'm86:' + sessionKey + ':' + epoch + ':' + room.generation + ':';
    const ownerOrder = new Map([['player',playerWorldOrderKey(player)]]);
    const dynamics = [{ key:'player:adventure',orderKey:ownerOrder.get('player') },...otherDynamics];
    const nodes = [], contactFrames = {}, effectCounts = new Map();
    let top;
    function playerTop() {
      return top ??= bodyNumberAnchor(player.visualPlan,player);
    }
    function addEffect(owner, identity, key, branch, age, x, y, facing='left', loop=false) {
      const raw = bindings.get(key)?.clips[branch];
      requireMob(raw, 'missing adopted skill clip ' + key + '/' + branch);
      const clip = effectClip(raw,loop);
      for (const f of clip.frames) {
        const d = manifest.get(imageKey(f.resource));
        requireMob(d?.contentVersion === f.resource.contentVersion && d.width === f.width && d.height === f.height,
          'effect outside destination preparation');
      }
      const visual = prefix + owner + ':' + identity + (owner === 'player' ? ':v'+state.session.bodyVisualGeneration : '');
      const index = effectCounts.get(owner) ?? 0;
      effectCounts.set(owner,index+1);
      dynamics.push({ key:visual,orderKey:attachedEffectOrderKey(ownerOrder.get(owner),{relation:'after',castSerial:0,componentIndex:index}) });
      const attrs = {...timing(clip,age,i=>raw.frames[i].alpha ?? raw.frames[i].properties),
        facing,visible:'true','world-x':mobDecimalAttr(x),'world-y':mobDecimalAttr(y),'stack-rank':'0'};
      const data = {presentation:{sceneEpoch:epoch,effectKey:visual},clip};
      validateEffectData(data); validateEffectAttrs(attrs,data);
      nodes.push({ key:visual,tag:'ms-effect',attrs,data,children:[] });
    }
    const placements = new Map(map.placements.map(p=>[p.placementId,p]));
    for (const [id,a] of Object.entries(room.actors)) {
      if (!a.alive) continue;
      const t = map.templates.find(t=>t.templateId===a.templateId);
      const p = placements.get(id) ?? placements.get(a.owner);
      const anchor = a.owner ? map.footholdCollisionPlan.segments.find(f=>f.id===a.footholdId) : p.depthAnchor;
      const order = mobWorldOrderKey({...p,placementId:id},anchor);
      ownerOrder.set(id,order);
      const hostKey = prefix + id, presentation = {sceneEpoch:epoch,bodyKey:hostKey+':body'};
      dynamics.push({key:hostKey,orderKey:order});
      const ordinary = a.ordinaryUntil > room.age && t.ordinaryAttacks.at(a.ordinaryCursor-1);
      const cast = a.cast && t.skillBindings[a.cast.bindingIndex], base = bodyPoses[id];
      const action = cast?.action ?? base?.action ?? (ordinary ? ordinary.action : t.actions.stand ? 'stand' : 'fly');
      const age = cast ? room.age - a.cast.start : base?.elapsedMs ?? (ordinary ?
        ordinary.bodyExitAgeMs + room.age - a.ordinaryUntil : room.age - (a.appeared ?? 0));
      const facing = a.cast?.facing ?? base?.facing ?? a.facing;
      const body = appearance(t), selection = timing(body.actions[action],age,i=>t.attack.alpha[action][i]);
      contactFrames[id] = { ...t.contact.actions[action][Number(selection['frame-index'])],facing,eligible:t.contact.eligible };
      nodes.push({key:hostKey,tag:'ms-world-item',attrs:{'world-x':mobDecimalAttr(a.x),'world-y':mobDecimalAttr(a.y),
        'stack-rank':'0',visible:'true'},data:{actorVisualId:hostKey,anchor:'origin',presentation},
        children:[{key:presentation.bodyKey,tag:'ms-mob',attrs:{action,facing,...selection},data:{presentation,...body},children:[]}]});
      if (a.immunity) addEffect(id,'immune:'+a.immunity.until,a.immunity.key,'mob',0,a.x,a.y);
    }
    for (const slot of Object.values(state.session.slots)) if (slot && state.session.bodyReady) {
      const anchor = playerTop();
      addEffect('player','slot:'+slot.sequence,slot.key,'affected',slot.elapsedMs,anchor.worldX+slotOffset[slot.family],anchor.worldY,'left',true);
    }
    for (const e of room.effects) {
      if (e.owner === 'player' && !state.session.bodyReady) continue;
      const actor = room.actors[e.owner], anchor = actor ? {worldX:actor.x,worldY:actor.y} : playerTop();
      addEffect(e.owner,[e.branch,e.key,e.source,e.start].join(':'),e.key,e.branch,room.age-e.start,
        anchor.worldX,anchor.worldY,e.facing);
    }
    for (const area of room.areas) area.tiles.forEach((tile,i)=>
      addEffect(area.owner,'area:'+area.id+':'+i,area.key,'tile/'+tile.variant,room.age-area.start,tile.x,tile.y,'left',true));
    const rankPlan = planWorldRanks({staticUnits,dynamics});
    for (const node of nodes) {
      node.attrs['stack-rank'] = rankPlan.ranks[node.key];
      if (node.tag === 'ms-world-item') {
        const check = validateWorldItemTree(node); requireMob(check.ok,check.detail ?? 'invalid mob body');
      }
    }
    return {mapId:map.mapId,sceneEpoch:epoch,rankPlan,nodes,contactFrames};
  };
}
