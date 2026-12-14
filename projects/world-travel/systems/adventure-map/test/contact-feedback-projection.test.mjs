import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCanonicalAdventureAvatarContent } from '../../../scripts/pwa/read-adventure-fsdb.mjs';
import { projectAvatarFromPlan } from '../../../../../src/presentation/components/ms-avatar/src/plan-projection.mjs';
import { validateWorldItemAttrs, validateWorldAttrs, validateAvatarAttrs, validateWorldItemTree } from '../../../../../src/presentation/components/ms-field/src/validate.mjs';
import { collectRenderResources } from '../../../../../src/presentation/components/ms-field/src/render-preparation.mjs';
import { projectContactFeedbackAttrs } from '../presentation/combat/contact-feedback-projection.mjs';
import { stepContactTick } from '../combat/contact/contact-state.mjs';
import { stateWith, inputFor } from './contact-state-fixture.mjs';
const built = await buildCanonicalAdventureAvatarContent();
const avatar = projectAvatarFromPlan(built.plan, { expressionPlans: built.feedbackPlans });
const actionClips = Object.fromEntries(avatar.children.map(c => [c.attrs.name,c.data.clip]));
const hostAttrs = { 'world-x':'0','world-y':'0','stack-rank':'1',visible:'true' };
function advance(state,n) { for(let i=0;i<n;i++) state=stepContactTick(state,inputFor(state,{candidates:i===0&&state.nextTick===0?inputFor(state).candidates:[]})).state;return state; }
const project = (state,extra={}) => projectContactFeedbackAttrs(state,{bodyKind:'avatar',locomotion:'stand',skillActive:false,bodyAttrs:avatar.attrs,actionClips,...extra});

test('default/hit catalogs and resource closure merge within existing ABI and reject mismatched body plans', () => {
  assert.deepEqual(Object.keys(avatar.data.expressions),['default','hit']);
  assert.equal(collectRenderResources(avatar.data).length,11);
  assert.ok(Buffer.byteLength(JSON.stringify(avatar.data))<262144);
  assert.equal(avatar.children.find(c=>c.attrs.name==='alert').data.clip.playback.mode,'loop');
  const bad=structuredClone(built.feedbackPlans.hit);bad.actions.stand1.frames[0].delay++;
  assert.throws(()=>projectAvatarFromPlan(built.plan,{expressionPlans:{hit:bad}}),/match/);
  assert.throws(()=>projectAvatarFromPlan(built.plan,{expression:'missing'}),/missing expression/);
});

test('body-tint is optional host-only RGB and opacity is optional Avatar 0..255', () => {
  assert.equal(validateWorldItemAttrs(hostAttrs).value.bodyTint,'#ffffff');
  assert.equal(validateWorldItemAttrs({...hostAttrs,'body-tint':'#4080ff'}).ok,true);
  for(const value of ['#FFF','#ABCDEF','red','#12345678',0,null]) assert.equal(validateWorldItemAttrs({...hostAttrs,'body-tint':value}).ok,false);
  assert.equal(validateWorldAttrs({...hostAttrs,'body-tint':'#808080'}).ok,false);
  for(const opacity of ['0','128','255']) assert.equal(validateAvatarAttrs({...avatar.attrs,opacity}).ok,true);
  for(const opacity of ['256','-1','01','0.5',1]) assert.equal(validateAvatarAttrs({...avatar.attrs,opacity}).ok,false);
  assert.equal(validateAvatarAttrs({...avatar.attrs,'body-tint':'#808080'}).ok,false);
});

test('full world subtree rejects a selected expression absent from its catalog', () => {
  const host={key:'host',tag:'ms-world-item',attrs:hostAttrs,data:{actorVisualId:'player',anchor:'feet'},children:[avatar]};
  assert.equal(validateWorldItemTree(host).ok,true);
  assert.equal(validateWorldItemTree({...host,children:[{...avatar,attrs:{...avatar.attrs,expression:'angry'}}]}).ok,false);
});

test('hit/alert/tint use independent business clocks; alert expires into baseline stand', () => {
  let state=advance(stateWith([200]),1);let attrs=project(state);
  assert.equal(attrs.bodyAttrs.expression,'hit');assert.equal(attrs.bodyAttrs.action,'alert');
  assert.equal(attrs.bodyAttrs['elapsed-ms'],'20');assert.equal(attrs.hostAttrs['body-tint'],'#808080');
  state=advance(state,74);attrs=project(state);
  assert.equal(attrs.bodyAttrs.expression,'default');assert.equal(attrs.bodyAttrs.action,'alert');assert.equal(attrs.hostAttrs['body-tint'],'#ffffff');
  state=advance(state,175);attrs=project(state);assert.equal(attrs.bodyAttrs.action,'stand1');
  assert.equal(avatar.attrs.expression,'default');assert.equal(avatar.attrs.action,'stand1');
});

test('skill and moving bodies override alert; Morph receives tint without Avatar expression/action', () => {
  const state=advance(stateWith([1]),1);
  for(const locomotion of ['walk','jump','climb','swim','prone','sit']) assert.equal(project(state,{locomotion,bodyAttrs:{...avatar.attrs,action:locomotion}}).bodyAttrs.action,locomotion);
  assert.equal(project(state,{skillActive:true,bodyAttrs:{...avatar.attrs,action:'dragonstrike'}}).bodyAttrs.action,'dragonstrike');
  const morph=project(state,{bodyKind:'morph',bodyAttrs:{action:'snatch',opacity:'128'}});
  assert.deepEqual(morph.bodyAttrs,{action:'snatch',opacity:'128'});assert.equal(morph.hostAttrs['body-tint'],'#808080');
  assert.throws(()=>project(state,{actionClips:{}}),/prepared alert/);
});

test('MISS leaves baseline action, face and tint, while positive phase carries across repeated projections', () => {
  const miss=project(advance(stateWith([0]),1));assert.equal(miss.bodyAttrs.action,'stand1');assert.equal(miss.bodyAttrs.expression,'default');assert.equal(miss.hostAttrs['body-tint'],'#ffffff');
  const state=advance(stateWith([1]),3);const before=JSON.stringify(state);
  assert.equal(project(state).hostAttrs['body-tint'],'#ffffff');assert.deepEqual(project(state),project(state));assert.equal(JSON.stringify(state),before);
});
