/** Optional reference reproduction. Executes original pinned local reference;
 * no reference implementation is vendored into the product or fixture. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const root=process.argv[2]??'.work/references/openms',commit='07994de02756356e3e025e3aca9e79433898d2c8';
assert.equal(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),commit);
const path='client/src/rendering/animation.js',text=await readFile(root+'/'+path,'utf8');
assert.equal(execFileSync('git',['-C',root,'diff','HEAD','--',path],{encoding:'utf8'}),'');
const methods={},digests={};
for(const name of ['configureBackground','positionBackground','layoutBackground']){
 const start=text.indexOf('  '+name+'(');assert.ok(start>=0);
 const end=text.indexOf('\n  }',start)+4;assert.ok(end>start);
 const method=text.slice(start,end);digests[name]=createHash('sha256').update(method).digest('hex');
 methods[name]=vm.runInNewContext('({'+method+'})')[name];
}
const cases=[];
for(const viewport of [{width:800,height:600},{width:1078,height:720}])
for(const camera of [{x:-993,y:-210},{x:120,y:40},{x:-42.75,y:18.5}])
for(let type=0;type<=7;type++)for(const elapsedMs of [0,1000,5000]){
 const background={type,rx:type%2?-7:4,ry:type%2?15:-12,cx:0,cy:0,canvas:{width:80,height:60,scale:1}};
 const subject={background,baseX:-400,baseY:28,elapsedMs,repeat:[0,1,2,3,1,2,3,3][type],backgroundLayout:{},
  container:{x:0,y:0,scale:{x:1},position:{set(x,y){subject.container.x=x;subject.container.y=y;}}},
  current:{geometry:[{x:-5,y:-6,width:80,height:60}]},frame:0};
 methods.configureBackground.call(subject);methods.positionBackground.call(subject,camera,viewport);methods.layoutBackground.call(subject,camera,viewport);
 cases.push({background,baseX:subject.baseX,baseY:subject.baseY,geometry:subject.current.geometry[0],viewport,camera,elapsedMs,
  expected:{screenX:subject.container.x-camera.x,screenY:subject.container.y-camera.y,...subject.backgroundLayout}});
}
const output='design/architecture/evidence/issue70-78/openms-background-reference.json';await mkdir(output.slice(0,output.lastIndexOf('/')),{recursive:true});
await writeFile(output,JSON.stringify({reference:{repository:'https://github.com/tensorfish/openms',commit,path,methods:digests},cases},null,2)+'\n');
console.log(JSON.stringify({output,cases:cases.length,methods:digests}));
