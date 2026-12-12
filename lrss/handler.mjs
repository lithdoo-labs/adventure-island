import {createMovementStateForMap,stepMovementForMap} from './movement/movement-step.mjs';

const states=new WeakMap(),token=Symbol('LRSS Avatar');
/** Logical Avatar identity and movement; no HP, damage, equipment or product policy. */
export class Avatar {
  constructor(key,id){
    if(key!==token)throw new TypeError('Avatar is owned by a Handler');
    this.id=id;states.set(this,{movement:null});Object.freeze(this);
  }
  get movement(){return states.get(this).movement;}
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
    this.avatar=new Avatar(token,avatarId);Object.freeze(this);
  }
  #open(){if(this.#closed)throw new TypeError('Handler closed');}
  get closed(){return this.#closed;}
  get movement(){return this.avatar.movement;}
  set movement(value){
    this.#open();
    if(!value||!['worldX','worldY','velocityX','velocityY'].every(k=>Number.isFinite(value[k])))throw new TypeError('Invalid Avatar movement');
    // Retain the exact immutable state returned by the original movement/commit
    // functions. FieldState is only a projection, never another movement owner.
    states.get(this.avatar).movement=Object.freeze(value);
  }
  createMovement(input){this.#open();return createMovementStateForMap(input);}
  stepMovement(...args){this.#open();return stepMovementForMap(...args);}
  get maps(){return this.#maps;}
  set maps(driver){
    this.#open();
    if(this.#maps!==null&&driver!==this.#maps)throw new TypeError('Map driver already owned');
    if(!driver||typeof driver.prepare!=='function'||typeof driver.close!=='function')throw new TypeError('Invalid map driver');
    this.#maps=driver;
  }
  get map(){return this.#maps?.active?.runtime??null;}
  get combat(){return this.#combat;}
  set combat(driver){
    this.#open();
    if(driver!==null&&typeof driver.close!=='function')throw new TypeError('Invalid combat driver');
    this.#combat=driver;
  }
  close(now){
    if(this.#closed)return;this.#closed=true;
    try{this.#combat?.close();}finally{this.#combat=null;this.#maps?.close(now);this.#maps=null;}
  }
}
