import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createMobVisualAllocator} from '../../projects/world-travel/systems/adventure-map/presentation/field/mob-visual-identity.mjs';
import {createNpcVisualAllocator} from '../../projects/world-travel/systems/adventure-map/npc/npc-visual-identity.mjs';
import {loadBaselineMapRuntime,root,baselineCommit} from '../helpers/baseline-map-runtime.mjs';
test('shared visual reservation lifetime preserves distinct pinned Mob and NPC contracts',async()=>{
  const outputDirectory=resolve(root,'.work/lrss-mainchain-visual');
  const original=await loadBaselineMapRuntime({outputDirectory,extraModules:['mob-visual-identity','npc-visual-identity']});
  const rows=[];
  for(const [name,current] of [['createMobVisualAllocator',createMobVisualAllocator],['createNpcVisualAllocator',createNpcVisualAllocator]]){
    const exercise=create=>{
      const trace=[],call=fn=>{try{const v=fn();trace.push(v===undefined?null:JSON.parse(JSON.stringify(v)));return v;}
        catch(error){trace.push({name:error.name,message:error.message});}};
      const owner=create(),scene=owner.createScene(0);
      call(()=>owner.createScene(0));call(()=>scene.prepareBindings(['same','same']));call(()=>scene.prepareBindings(['__proto__']));
      const a=scene.prepareBindings(['one']),b=scene.prepareBindings(['one','two']);
      call(()=>scene.commitBindings(a));call(()=>scene.commitBindings(b));call(()=>scene.isCurrent('one',a.bindings.one));
      call(()=>scene.isCurrent('one',{...a.bindings.one}));
      const c=scene.prepareBindings(['one','three']);scene.cancelBindings(c);call(()=>scene.commitBindings(c));
      const d=scene.prepareBindings(['one','three']);call(()=>scene.commitBindings(d));call(()=>scene.getBindings());
      call(()=>scene.isCurrent('one',a.bindings.one));scene.retire();call(()=>scene.getBindings());
      call(()=>scene.prepareBindings([]));call(()=>scene.isCurrent('one',a.bindings.one));call(()=>scene.assertCandidate(d));
      const exhausted=create({lastVisualSerial:Number.MAX_SAFE_INTEGER}).createScene();call(()=>exhausted.prepareBindings(['last']));
      return trace;
    };
    const expected=exercise(original[name]),actual=exercise(current);assert.deepEqual(actual,expected);rows.push({name,checks:actual.length,trace:actual});
  }
  await writeFile(resolve(outputDirectory,'visual-comparison.json'),JSON.stringify({baselineCommit,status:'passed',rows},null,2)+'\n');
});
