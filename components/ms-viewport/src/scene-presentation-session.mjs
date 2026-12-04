import {SCENE_PRESENTATION_CHANNEL,SCENE_PRESENTATION_EVENT,SCENE_PRESENTATION_REQUEST,validateSceneBinding} from './scene-presentation-contract.mjs';

// One scalar per resource capability and one entry per connected host; no binding history.
const sceneConnections = new WeakMap();
export function sceneConnectionDiagnostics(resources) {
  const entry=sceneConnections.get(resources); return {counter:entry?.counter ?? 0,active:entry?.active.size ?? 0};
}
export class ScenePresentationSession {
  constructor(resources,emit,{newRequestId=()=>globalThis.crypto.randomUUID()}={}) {
    let registry=sceneConnections.get(resources);
    if (!registry) {registry={counter:0,active:new Set()};sceneConnections.set(resources,registry);}
    if (registry.counter === Number.MAX_SAFE_INTEGER) throw new Error('scene connection exhausted');
    this.connection=++registry.counter; this.registry=registry; registry.active.add(this);
    this.emit=emit;this.newRequestId=newRequestId;this.binding=null;this.requestId=null;this.accepted=false;this.closed=false;
    this.attempt=0;this.sequence=0;this.state=null;
  }
  bind(binding) {
    validateSceneBinding(binding);
    if (this.closed) return;
    if (this.binding && ['sceneRootKey','sceneEpoch','bindingId','requestId'].every(k=>binding[k]===this.binding[k])) return;
    const acknowledgement=this.binding && binding.bindingId!==this.binding.bindingId && binding.requestId===this.requestId
      && binding.sceneRootKey===this.binding.sceneRootKey && binding.sceneEpoch===this.binding.sceneEpoch;
    this.binding=binding;this.accepted=Boolean(acknowledgement);this.state=null;this.attempt=0;this.sequence=0;
    if (this.accepted) this.setState('loading'); else this.request();
  }
  request() {
    if (!this.binding || this.closed) return;
    this.accepted=false;this.state=null;this.requestId=this.newRequestId();
    this.emit(SCENE_PRESENTATION_REQUEST,{sceneRootKey:this.binding.sceneRootKey,sceneEpoch:this.binding.sceneEpoch,bindingId:this.binding.bindingId,requestId:this.requestId},
      {broadcast:false,channel:SCENE_PRESENTATION_CHANNEL});
  }
  setState(next,{restart=false,force=false}={}) {
    if (!this.accepted || this.closed) return;
    if (this.sequence>=Number.MAX_SAFE_INTEGER-2 || this.attempt>=Number.MAX_SAFE_INTEGER-1) {this.request();return;}
    if (this.state===next && !restart && !force) return;
    if (this.state==='error' && next==='ready' && !restart) return;
    if (restart || (this.state!==null && (next==='loading' || this.state==='ready' && next==='error'))) {
      this.attempt++;this._send('loading');if(next==='loading')return;
    }
    if (this.state===null) {this._send('loading');if(next==='loading')return;}
    this._send(next);
  }
  _send(state) {
    this.state=state;this.sequence++;
    this.emit(SCENE_PRESENTATION_EVENT,{...this.binding,requestId:this.requestId,connection:this.connection,attempt:this.attempt,sequence:this.sequence,state},
      {broadcast:false,channel:SCENE_PRESENTATION_CHANNEL});
  }
  close() {
    if(this.closed)return;
    try {this.setState('loading',{force:true});} finally {this.closed=true;this.registry.active.delete(this);this.binding=null;this.emit=()=>{};}
  }
}
