import { getRenderResourceService } from '../../../resources/render-resource-service.mjs';
import { renderPreparationSuspended } from '../../../rendering/render-preparation.mjs';
import { createPaintCoordinator } from '../../../rendering/paint-coordinator.mjs';
import { validateNpcData,validateNpcAttrs,collectNpcResources,npcMapTask } from './validate.mjs';
import { getNpcFontContext,closeNpcFontContext } from './fonts.mjs';
import { paintNpcPrepared } from './paint.mjs';

const NpcHTMLElement=globalThis.HTMLElement??class {};
const npcBitmapKey=r=>`${r.namespace}/${r.key}/${r.contentVersion}`;
/** Origin body with five local layers. Business time/selection is always supplied by Subsystem. */
export class MsNpc extends NpcHTMLElement {
  static get observedAttributes(){return ['visual-state'];}
  constructor(){super();this._data=null;this._context=null;this._connected=false;this._signature=null;this._attempt=0;
    this._leases=[];this._bitmaps=null;this._text=null;this._state=null;this._error=null;this._painted=null;this._paints=0;this._coordinator=createPaintCoordinator();
    if(this.attachShadow){const shadow=this.attachShadow({mode:'open'}),style=document.createElement('style');
      style.textContent=':host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none}canvas{position:absolute;pointer-events:none;image-rendering:pixelated}';
      this._layers={};shadow.append(style);
      for(const [key,z] of [['body',0],['media',1],['banner',2],['name',3],['marker',4]]){
        const canvas=document.createElement('canvas');canvas.dataset.layer=key;canvas.setAttribute('aria-hidden','true');canvas.style.zIndex=String(z);canvas.hidden=true;canvas.width=canvas.height=0;
        this._layers[key]=canvas;shadow.append(canvas);}
    }
  }
  connectedCallback(){this._connected=true;this._schedule();}
  disconnectedCallback(){this._connected=false;this.cancelRenderPreparation();this._clear();if(this._fontFrame===this)closeNpcFontContext(this);}
  receiveRenderContext(context){if(this._context&&this._context!==context)return;this._context=context;this._schedule();}
  receiveRenderData(data){
    try{validateNpcData(data);const signature=JSON.stringify(data);if(this._signature===signature)return;
      this.cancelRenderPreparation();this._clear();this._data=data;this._signature=signature;this._state=null;this._error=null;
      this.removeAttribute('data-render-error');this.setAttribute('data-render-state','loading');this._schedule();
    }catch(error){this.cancelRenderPreparation();this._data=null;this._signature=null;this._fail(error,'invalid');}
  }
  attributeChangedCallback(_name,oldValue,value){if(oldValue!==value)this._schedule();}
  _selection(){return validateNpcAttrs({'visual-state':this.getAttribute('visual-state')},this._data);}
  getRenderPreparation(){return {state:this.getAttribute('data-render-state'),resources:[],
    tasks:this._data?[npcMapTask(this._data)]:[],error:this._error};}
  cancelRenderPreparation({suspend=false,token}={}){if(suspend)this._renderSuspension=token;
    this._attempt++;this._coordinator.invalidate();for(const l of this._leases)l.release();this._leases=[];
    this._text?.release();this._text=null;this._bitmaps=null;this._preparing=false;this._painted=null;this._lastLayers=null;}
  retryRenderPreparation(){this.cancelRenderPreparation();this._renderSuspension=null;this._error=null;
    this.removeAttribute('data-render-error');this.setAttribute('data-render-state','loading');this._schedule();}
  diagnostics(){return {state:this.getAttribute('data-render-state'),sequence:this._state?.sequence??null,attempt:this._attempt,
    paints:this._paints,refs:this._leases.length,font:this._fontOwner?.diagnostics()??null,error:this._error};}
  _clear(){for(const c of Object.values(this._layers??{})){c.hidden=true;c.width=c.height=0;}}
  _fail(error,state='error'){this.cancelRenderPreparation();this._clear();this._error=error.message??String(error);
    this.setAttribute('data-render-error',this._error);this.setAttribute('data-render-state',state);}
  _schedule(){if(!this._connected||this._error||renderPreparationSuspended(this))return;
    if(!this._data||!this._context){this.setAttribute('data-render-state','loading');return;}
    this._coordinator.request(()=>this._update());}
  _update(){
    if(!this._connected||this._error||renderPreparationSuspended(this))return;
    try{
      const state=this._selection();
      if(this._state&&state.sequence<=this._state.sequence){
        if(state.sequence===this._state.sequence&&JSON.stringify(state)===JSON.stringify(this._state)){
          if(this._bitmaps)this._paint();else if(!this._preparing)this._prepare();return;}
        throw new TypeError('NPC stale/conflicting visual sequence');
      }
      this._state=state;
      if(this._bitmaps)this._paint();else if(!this._preparing)this._prepare();
    }catch(error){this._fail(error,'invalid');}
  }
  _current(attempt,data){return this._connected&&this._attempt===attempt&&this._data===data&&!this._renderSuspension;}
  _prepare(){
    const attempt=++this._attempt,data=this._data;this._preparing=true;this.setAttribute('data-render-state','loading');
    this._fontFrame=this.closest('ms-viewport-frame')??this;this._fontOwner=getNpcFontContext(this._fontFrame);
    const service=getRenderResourceService(this._context.resources),frames=collectNpcResources(data),leases=[];
    try{for(const d of frames)leases.push(service.acquire(d.resource,{width:d.width,height:d.height,exactSize:true,mime:'image/png',priority:true}));
      this._leases=leases;
      const textReady=this._fontOwner.acquire(data.namePlan).then(text=>{if(!this._current(attempt,data)){text.release();throw new DOMException('NPC text cancelled','AbortError');}this._text=text;return text;});
      Promise.all([Promise.all(leases.map(l=>l.ready)),textReady]).then(([bitmaps])=>{
        if(!this._current(attempt,data))return;
        this._bitmaps=new Map(frames.map((d,i)=>[npcBitmapKey(d.resource),bitmaps[i]]));this._preparing=false;
        // Read the latest legal state, not the state that began the asynchronous reads.
        this._update();
      }).catch(error=>{if(this._current(attempt,data))this._fail(error);});
    }catch(error){for(const l of leases)l.release();this._fail(error);}
  }
  _paint(){
    if(!this._bitmaps||!this._state||!this._connected||this._renderSuspension)return;
    try{
      const s=this._state,ratio=globalThis.devicePixelRatio||1;
      const signature=JSON.stringify([s.bodyFrame,s.markerSemantic,s.markerFrame,s.mediaFrame,ratio]);
      if(signature!==this._painted){
        paintNpcPrepared({data:this._data,state:s,bitmaps:this._bitmaps,text:this._text,layers:this._layers,ratio,
          previous:this._lastLayers?.ratio===ratio?this._lastLayers.state:null});
        this._lastLayers={ratio,state:s};
        this._painted=signature;this._paints++;
      }
      if(this.getAttribute('data-render-state')!=='ready')this.setAttribute('data-render-state','ready');
    }catch(error){this._fail(error);}
  }
}
if(globalThis.customElements&&!customElements.get('ms-npc'))customElements.define('ms-npc',MsNpc);
