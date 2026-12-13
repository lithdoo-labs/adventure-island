import {Actor} from '../actor/actor.mjs';
import {createMovementStateForMap,stepMovementForMap} from '../movement/movement-step.mjs';
import {PreparationLifetime} from '../actor/preparation-lifetime.mjs';
import {AvatarResidency} from '../actor/avatar-residency.mjs';
import {createActorQueries} from '../actor/actor-queries.mjs';
import {createActorWrites} from '../actor/actor-writes.mjs';

const states=new WeakMap(),token=Symbol('LRSS Avatar');
function prepareMovement(value){
  if(!value||!['worldX','worldY','velocityX','velocityY'].every(k=>Number.isFinite(value[k])))throw new TypeError('Invalid Avatar movement');
  return Object.freeze(value);
}

/** Logical Avatar identity and movement; no HP, damage, equipment or product policy. */
export class Avatar {
  constructor(key,id){
    if(key!==token)throw new TypeError('Avatar is owned by a Handler');
    this.id=id;states.set(this,{movement:null});Object.freeze(this);
  }
  get movement(){return states.get(this).movement;}
  get body(){return states.get(this).actor.query();}
  get residency(){return states.get(this).residency.current;}
}

/**
 * Host-independent ownership boundary. Domain drivers are supplied by the product
 * adapter so the existing content admission, business candidates and publication
 * order remain intact. A prepared driver is installed only at the original host
 * commit boundary; this coordinator does not manufacture gameplay outcomes.
 */
export class Handler {
  #closed=false;#maps=null;#combat=null;
  constructor({avatarId}={}){
    if(typeof avatarId!=='string'||!avatarId)throw new TypeError('Avatar identity is required');
    this.avatar=new Avatar(token,avatarId);
    this.actor=new Actor();states.get(this.avatar).actor=this.actor;
    states.get(this.avatar).residency=new AvatarResidency(avatarId,()=>this.avatar.movement);
    this.transfers=new PreparationLifetime();Object.freeze(this);
  }
  #open(){if(this.#closed)throw new TypeError('Handler closed');}
  get closed(){return this.#closed;}
  get movement(){return this.avatar.movement;}
  set movement(value){
    this.#open();
    // Retain the exact immutable state returned by the original movement/commit
    // functions. FieldState is only a projection, never another movement owner.
    states.get(this.avatar).movement=prepareMovement(value);
  }
  createMovement(input){this.#open();return createMovementStateForMap(input);}
  stepMovement(...args){this.#open();return stepMovementForMap(...args);}
  #avatarBinding(map,kind,unbound=false){
    this.#open();const residency=states.get(this.avatar).residency,access=residency.current,revision=residency.revision;
    const assertOwner=()=>{
      const valid=access ? access.active&&access.map===map : unbound&&map===null&&this.currentMap===null&&residency.revision===revision;
      if(this.#closed||!valid)throw new TypeError(`Inactive Avatar ${kind} binding`);
    };
    assertOwner();return assertOwner;
  }
  prepareAvatarQueries(map,providers){
    return createActorQueries(map,providers,this.#avatarBinding(map,'query'));
  }
  prepareAvatarWrites(map,providers){
    return createActorWrites(map,providers,this.#avatarBinding(map,'write',true));
  }
  withAvatarWrites(providers,work){
    const map=this.currentMap;
    return this.prepareAvatarWrites(map,providers).use(map,work);
  }
  prepareArrival(map,movement){
    this.#open();
    const value=prepareMovement(movement),state=states.get(this.avatar),ticket=state.residency.prepare(map);
    return Object.freeze({access:ticket.access,assertCurrent:ticket.assertCurrent,
      install(){state.movement=value;ticket.install();}});
  }
  get maps(){return this.#maps;}
  set maps(driver){
    this.#open();
    if(this.#maps!==null&&driver!==this.#maps)throw new TypeError('Map driver already owned');
    if(!driver||typeof driver.prepare!=='function'||typeof driver.close!=='function')throw new TypeError('Invalid map driver');
    this.#maps=driver;
  }
  get map(){return this.#maps?.active?.runtime??null;}
  get currentMap(){return this.#maps?.active?.map??null;}
  get combat(){return this.#combat;}
  set combat(driver){
    this.#open();
    if(driver!==null&&typeof driver.close!=='function')throw new TypeError('Invalid combat driver');
    this.#combat=driver;
  }
  close(now){
    if(this.#closed)return;this.#closed=true;this.transfers.close();this.actor.close();
    try{this.#combat?.close();}finally{this.#combat=null;
      try{this.#maps?.close(now);this.#maps=null;}finally{states.get(this.avatar).residency.close();}}
  }
}
