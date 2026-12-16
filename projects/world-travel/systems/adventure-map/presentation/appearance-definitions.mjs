import {renderActions} from './mob-images.mjs';
import {defineAppearance} from '../../../../../src/presentation/appearance/appearance.mjs';
import {ordinaryBodyAppearance} from '../combat/mob/mob-ordinary-attack-plan.mjs';
const cache=new WeakMap();
export function mobAppearance(template){
  let value=cache.get(template);if(value)return value;
  const actions=Object.entries(renderActions(template)).map(([id,action])=>({id:`${template.templateId}/${id}`,
    clip:template.skillBindings?.length?ordinaryBodyAppearance(action):action,
    resources:action.frames.map(frame=>frame.resource)}));
  const definition=defineAppearance({version:1,id:template.templateId,revision:JSON.stringify(actions.map(a=>a.resources)),body:template.templateId,actions});
  value=Object.freeze({definition,actions:Object.freeze(Object.fromEntries(definition.actions.map(a=>[a.id.slice(template.templateId.length+1),a.clip])))});
  cache.set(template,value);return value;
}
