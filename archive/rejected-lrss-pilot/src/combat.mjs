import {invariant,worldRect,overlaps} from './contracts.mjs';

export function validateCombat(content){
  for(const [id,skill] of Object.entries(content.mobSkills??{})){
    invariant(id===skill.id&&['seal','stun'].includes(skill.family),'Unsupported MobSkill family');
    invariant(Number.isInteger(skill.durationMs)&&skill.durationMs>0&&skill.durationMs<=60000,'Invalid control duration');
    invariant(Number.isInteger(skill.probabilityPercent)&&skill.probabilityPercent>=0&&skill.probabilityPercent<=100,'Invalid control probability');
  }
  for(const mob of Object.values(content.mobs))for(const b of mob.skills??[]){
    invariant(content.mobSkills?.[b.skillId]&&mob.actions[b.action],'Unprepared MobSkill binding');
    invariant(['left','right'].includes(b.sourceFacing)&&b.range?.length===4&&b.range.every(Number.isFinite)&&b.range[0]<b.range[2]&&b.range[1]<b.range[3],'Invalid skill geometry');
    for(const key of ['releaseMs','bodyMs','cooldownMs','recoveryMs'])invariant(Number.isInteger(b[key])&&b[key]>=20&&b[key]%20===0,'Invalid skill timing');
    invariant(b.bodyMs>b.releaseMs,'Skill body must outlive release');
  }
  if(content.combatPolicy){
    for(const key of ['reactionMs','protectionMs','knockbackX','knockbackY'])invariant(Number.isFinite(content.combatPolicy[key]),'Invalid reaction policy');
    invariant(content.combatPolicy.reactionMs>0&&content.combatPolicy.protectionMs>=content.combatPolicy.reactionMs&&content.combatPolicy.knockbackX>=0&&content.combatPolicy.knockbackY<0,'Invalid reaction policy range');
  }
}

/** Mutates only the prospective step copy. RNG/cooldown/events roll back together. */
export function stepMobSkill(mob,template,avatar,avatarId,avatarRect,definitions,events,resolver){
  const bindings=template.skills??[];
  for(const key of Object.keys(mob.cooldowns))mob.cooldowns[key]=Math.max(0,mob.cooldowns[key]-20);
  if(!bindings.length)return false;
  if(mob.target!==avatarId||avatar.life!=='alive'){mob.skillExecution=null;return false;}
  let fresh=false;
  if(!mob.skillExecution&&!mob.ordinary&&mob.recoveryMs===0&&mob.reactionMs===0){
    const index=bindings.findIndex(b=>!(mob.cooldowns[b.skillId]>0)&&overlaps(worldRect(b.range,{...mob.movement,facing:avatar.movement.worldX<mob.movement.worldX?'left':'right'},b.sourceFacing),avatarRect));
    if(index>=0){
      const b=bindings[index];mob.movement.facing=avatar.movement.worldX<mob.movement.worldX?'left':'right';
      mob.skillExecution={id:`${mob.id}:skill:${++mob.attackSerial}`,bindingIndex:index,elapsedMs:0,resolved:false};
      mob.cooldowns[b.skillId]=b.cooldownMs;mob.action={name:b.action,elapsedMs:0};fresh=true;
      events.push({kind:'mob-skill-start',sourceId:mob.id,executionId:mob.skillExecution.id,skillId:b.skillId});
    }
  }
  if(!mob.skillExecution)return false;
  const cast=mob.skillExecution,b=bindings[cast.bindingIndex],skill=definitions[b.skillId];
  if(!fresh)cast.elapsedMs+=20;mob.action={name:b.action,elapsedMs:cast.elapsedMs};
  if(!cast.resolved&&cast.elapsedMs>=b.releaseMs){
    cast.resolved=true;
    let outcome='geometry-miss';
    if(overlaps(worldRect(b.range,mob.movement,b.sourceFacing),avatarRect)){
      outcome='already-active';
      if(!avatar.controls[skill.family]){
        let pass=skill.probabilityPercent===100;
        if(skill.probabilityPercent>0&&skill.probabilityPercent<100){mob.randomState=(Math.imul(mob.randomState,1664525)+1013904223)>>>0;pass=mob.randomState<Math.floor(skill.probabilityPercent*4294967296/100);}
        outcome='probability-miss';
        if(pass){
          const fact={kind:'mob-skill-hit',sourceId:mob.id,targetId:avatarId,targetKind:'avatar',executionId:cast.id,skillId:b.skillId,family:skill.family,nodeMs:b.releaseMs};
          const effect=resolver(fact);outcome=effect;
          if(effect==='hit')avatar.controls[skill.family]={remainingMs:skill.durationMs,elapsedMs:0,skillId:b.skillId,executionId:cast.id,sourceId:mob.id};
          events.push({...fact,effect});
        }
      }
    }
    events.push({kind:'mob-skill-release',sourceId:mob.id,executionId:cast.id,skillId:b.skillId,outcome});
  }
  if(cast.elapsedMs>=b.bodyMs){mob.skillExecution=null;mob.recoveryMs=b.recoveryMs;mob.action={name:'stand',elapsedMs:0};}
  return true;
}

export function receiveReaction(avatar,source,policy){
  if(!policy||avatar.life!=='alive'||avatar.protectionMs>0)return false;
  avatar.reactionMs=policy.reactionMs;avatar.protectionMs=policy.protectionMs;avatar.execution=null;
  const facing=avatar.movement.facing;
  avatar.movement={...avatar.movement,worldY:avatar.movement.worldY-0.1,grounded:false,contact:null,ropeContact:null,
    mode:'fall',locomotion:'jump',layer:7,platform:0,seat:null,
    velocityX:(avatar.movement.worldX<source.movement.worldX?-1:1)*policy.knockbackX,velocityY:policy.knockbackY,facing};
  avatar.action={name:'jump',elapsedMs:0};return true;
}
