import {defineMap,identity,immutableData,requireContract} from './definitions.mjs';

/** Explicit Slot lifecycle. No spawn timers, distribution, HP or death policy. */
export class Population {
  #definition;#instance;#slots;#serial=0;#revision=0;#closed=false;
  constructor(definition,instance) {
    this.#definition=defineMap(definition);this.#instance=identity(instance);
    this.#slots=new Map(this.#definition.slots.map(slot=>[slot.id,{definition:slot,occupant:null}]));
  }
  #open(){requireContract(!this.#closed,'MAP_CLOSED');}
  get definition(){return this.#definition;}
  inspect(){this.#open();return immutableData([...this.#slots.values()]);}
  resolve(target){this.#open();const occupant=this.#slots.get(target.slot)?.occupant;
    return target.map===this.#instance&&occupant?.id===target.life?occupant:null;}
  #candidate(slots,result) {
    const revision=this.#revision;let consumed=false;
    const assertCurrent=()=>{this.#open();requireContract(!consumed&&revision===this.#revision,'STALE_POPULATION');};
    const publish=(callback=()=>{})=>{assertCurrent();callback();this.#slots=slots;this.#revision++;consumed=true;return result;};
    return Object.freeze({result,assertCurrent,publish,commit:()=>publish()});
  }
  prepareSpawn(slotId,create) {
    this.#open();const slot=this.#slots.get(slotId);requireContract(slot&&!slot.occupant,'SLOT_OCCUPIED_OR_UNKNOWN');
    requireContract(this.#serial<Number.MAX_SAFE_INTEGER,'LIFE_EXHAUSTED');
    const id=`${this.#instance}:${++this.#serial}`,target=immutableData({map:this.#instance,slot:slotId,life:id});
    const value=create(slot.definition,target);requireContract(value!=null,'SPAWN_FAILED');
    const occupant=immutableData({id,life:'alive',state:value});
    const slots=new Map(this.#slots);slots.set(slotId,{definition:slot.definition,occupant});
    return this.#candidate(slots,target);
  }
  prepareLife(target,life) {
    const occupant=this.resolve(target);requireContract(occupant,'STALE_LIFE');
    requireContract(life==='retired'||(life==='dying'&&occupant.life==='alive'),'INVALID_LIFE_TRANSITION');
    const slots=new Map(this.#slots),slot=slots.get(target.slot);
    slots.set(target.slot,{definition:slot.definition,occupant:life==='retired'?null:immutableData({...occupant,life})});
    return this.#candidate(slots,target);
  }
  prepareSlot(definition,remove=false) {
    this.#open();requireContract(this.#definition.dynamicSlots,'FIXED_POPULATION');
    const slots=new Map(this.#slots),id=identity(definition.id),old=slots.get(id);
    if(remove){requireContract(old&&!old.occupant,'SLOT_OCCUPIED_OR_UNKNOWN');slots.delete(id);}
    else {requireContract(!old,'DUPLICATE_SLOT');const slot=defineMap({...this.#definition,slots:[definition]}).slots[0];slots.set(id,{definition:slot,occupant:null});}
    return this.#candidate(slots,id);
  }
  snapshot(){this.#open();return immutableData({version:1,definition:this.#definition.id,revision:this.#definition.revision,
    instance:this.#instance,serial:this.#serial,slots:[...this.#slots.values()]});}
  static restore(definition,input) {
    const snapshot=immutableData(input),map=new Population(definition,snapshot.instance);
    requireContract(snapshot.version===1&&snapshot.definition===map.#definition.id&&snapshot.revision===map.#definition.revision,'INCOMPATIBLE_SNAPSHOT');
    requireContract(Number.isSafeInteger(snapshot.serial)&&snapshot.serial>=0&&Array.isArray(snapshot.slots),'INVALID_SNAPSHOT');
    const slots=new Map(),lives=new Set();
    for(const row of snapshot.slots){
      const slot=defineMap({...map.#definition,slots:[row.definition]}).slots[0];
      requireContract(!slots.has(slot.id),'DUPLICATE_SLOT');
      if(!map.#definition.dynamicSlots)requireContract(JSON.stringify(map.#slots.get(slot.id)?.definition)===JSON.stringify(slot),'INCOMPATIBLE_SLOT');
      const occupant=row.occupant;
      if(occupant){
        const prefix=snapshot.instance+':',serial=Number(occupant.id?.slice(prefix.length));
        requireContract(occupant.id?.startsWith(prefix)&&String(serial)===occupant.id.slice(prefix.length)&&Number.isSafeInteger(serial)&&serial>0&&serial<=snapshot.serial
          &&!lives.has(occupant.id)&&['alive','dying'].includes(occupant.life),'INVALID_LIFE');lives.add(occupant.id);
      }
      slots.set(slot.id,{definition:slot,occupant});
    }
    if(!map.#definition.dynamicSlots)requireContract(slots.size===map.#slots.size,'INCOMPLETE_POPULATION');
    map.#slots=slots;map.#serial=snapshot.serial;return map;
  }
  close(){this.#closed=true;this.#revision++;}
}
