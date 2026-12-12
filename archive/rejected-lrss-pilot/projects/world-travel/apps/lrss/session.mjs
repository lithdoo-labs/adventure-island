/** Product-owned HP, damage and respawn. LRSS remains the spatial/action authority. */
export class GameSession {
  constructor(handler){this.handler=handler;this.hp=100;this.maxHp=100;this.health=new Map();this.hits=new Map();this.respawns=new Map();this.kills=0;this.deaths=0;this.ordinaryHits=0;this.contactHits=0;this.controlHits=0;this.totalHits=0;}
  maxMobHp(templateId){return templateId==='2230108'?90:150;}
  mobHp(mob){return this.health.get(mob.id)??this.maxMobHp(mob.templateId);}
  step(intent){
    const h=this.handler,pending=new Map(),before=h.map.state.mobs;
    const events=h.step(intent,fact=>{
      if(fact.kind==='player-hit'){
        const mob=before.find(m=>m.id===fact.targetId),hp=(pending.get(mob.id)??this.mobHp(mob))-30;pending.set(mob.id,hp);
        return {effect:hp<=0?'retire':'hit'};
      }
      return {effect:this.hp>0?'hit':'none'};
    });
    for(const fact of events){
      if(fact.effect==='none'||!fact.effect)continue;
      if(fact.kind==='player-hit'){
        this.health.set(fact.targetId,pending.get(fact.targetId));this.hits.set(fact.targetId,(this.hits.get(fact.targetId)??0)+1);
        this.totalHits++;if(this.hits.size>64)this.hits.delete(this.hits.keys().next().value);
        if(fact.effect==='retire')this.kills++;
      }
      if(fact.kind==='mob-ordinary-hit'||fact.kind==='mob-contact-hit'){
        this.hp=Math.max(0,this.hp-20);if(fact.kind==='mob-ordinary-hit')this.ordinaryHits++;else this.contactHits++;
      }
      if(fact.kind==='mob-skill-hit')this.controlHits++;
    }
    if(this.hp===0&&h.avatar.state.life==='alive'){this.deaths++;h.setAvatarDead();}
    const map=h.map.state;
    for(const slot of h.map.definition.slots){
      const key=h.map.id+'/'+slot.slotId;
      if(map.mobs.some(m=>m.slotId===slot.slotId)){this.respawns.delete(key);continue;}
      if(!this.respawns.has(key))this.respawns.set(key,map.timeMs+3000);
      if(map.timeMs>=this.respawns.get(key)){h.spawnMob(slot.slotId);this.respawns.delete(key);}
    }
    // Keep long-running sessions bounded; only the current/retiring lives need HP entries.
    const activeIds=new Set(h.map.state.mobs.map(m=>m.id));
    for(const id of this.health.keys())if(id.startsWith(h.map.ownerId+':mob:')&&!activeIds.has(id)&&before.some(m=>m.id===id))this.health.delete(id);
    return events;
  }
  async respawn(){
    if(await this.handler.respawn({mapId:'222000000',position:{x:-45,y:333}})){this.hp=this.maxHp;return true;}return false;
  }
  diagnostics(){return {hp:this.hp,maxHp:this.maxHp,kills:this.kills,deaths:this.deaths,totalHits:this.totalHits,hits:[...this.hits],ordinaryHits:this.ordinaryHits,contactHits:this.contactHits,controlHits:this.controlHits,
    mobs:this.handler.map.state.mobs.map(m=>({id:m.id,hp:this.mobHp(m),maxHp:this.maxMobHp(m.templateId)}))};}
}
